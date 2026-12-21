import base64
import importlib.util
import json
import re
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    "build_distributions", ROOT / "tools/build_distributions.py"
)
BUILD_DISTRIBUTIONS = importlib.util.module_from_spec(SPEC)
assert SPEC.loader is not None
SPEC.loader.exec_module(BUILD_DISTRIBUTIONS)


class DistributionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        directory = tempfile.TemporaryDirectory()
        cls.addClassCleanup(directory.cleanup)
        cls.output = Path(directory.name)
        cls.artifacts = BUILD_DISTRIBUTIONS.build(cls.output)
        cls.manifest = BUILD_DISTRIBUTIONS.manifest()
        cls.version = cls.manifest["version"]
        cls.groups = cls.manifest["content_scripts"]
        cls.script = (cls.output / "ccf-lens.user.js").read_text(encoding="utf-8")

    def test_builds_separate_chrome_and_edge_packages(self):
        archives = [path for path in self.artifacts if path.suffix == ".zip"]
        self.assertEqual(
            {path.name for path in archives},
            {f"venuerank-lens-chrome-{self.version}.zip", f"venuerank-lens-edge-{self.version}.zip"},
        )
        required = {
            "manifest.json", "LICENSE",
            "WebExtension/popup.html", "WebExtension/popup.js", "WebExtension/popup.css",
            "WebExtension/journal.html", "WebExtension/journal.js",
            "WebExtension/sites.js", "WebExtension/model.js", "WebExtension/ui.js",
            "WebExtension/blind.js", "WebExtension/mask.css",
            "WebExtension/catalog.js", "WebExtension/core_catalog.js", "WebExtension/th_catalog.js",
            "WebExtension/content.js", "WebExtension/content.css",
            *self.manifest["icons"].values(),
        }
        for group in self.groups:
            required.update(group["js"], group["css"])
        for path in archives:
            with self.subTest(archive=path.name), zipfile.ZipFile(path) as archive:
                names = set(archive.namelist())
                self.assertFalse(required - names, f"Missing files: {required - names}")
                self.assertFalse(any(name.endswith("catalog.json") for name in names))
                for name in names:
                    self.assertEqual(archive.read(name), (ROOT / name).read_bytes())
                for page in ["popup.html", "journal.html"]:
                    html = archive.read("WebExtension/" + page).decode()
                    for asset in re.findall(r'''(?:src|href)=["']([^"':#]+)["']''', html):
                        self.assertIn((Path("WebExtension") / asset).as_posix(), names)
                package = json.loads(archive.read("manifest.json"))
                self.assertEqual(package["manifest_version"], 3)
                self.assertEqual(package["name"], "VenueRank Lens")
                self.assertEqual(package["version"], self.version)
                self.assertCountEqual(package["permissions"], ["activeTab", "storage"])
                self.assertEqual(package["action"]["default_popup"], "WebExtension/popup.html")
                self.assertEqual(package["action"]["default_icon"], package["icons"])

    def test_reproducible_outputs(self):
        rebuilt = BUILD_DISTRIBUTIONS.build(self.output / "rebuilt")
        self.assertEqual(
            {p.name: p.read_bytes() for p in self.artifacts},
            {p.name: p.read_bytes() for p in rebuilt},
        )

    def test_userscript_is_self_contained_and_updateable(self):
        header, body = self.script.split("// ==/UserScript==")
        self.assertTrue(header.startswith("// ==UserScript=="))
        self.assertNotIn("@require", header)
        self.assertNotIn("@resource", header)
        self.assertIn("// @noframes", header)
        self.assertIn("★ VenueRank Lens by Qirun Zeng — GitHub", body)

        def fields(key):
            return re.findall(rf"^// @{key}[ \t]+(.+)$", header, re.MULTILINE)

        url = "https://raw.githubusercontent.com/qirunzeng/VenueRank-Lens/main/dist/ccf-lens.user.js"
        self.assertEqual(fields("name"), ["VenueRank Lens"])
        self.assertEqual(fields("namespace"), ["https://github.com/qirunzeng/VenueRank-Lens"])
        self.assertEqual(fields("version"), [self.version])
        self.assertEqual(fields("author"), ["Qirun Zeng"])
        self.assertEqual(len(fields("icon")), 1)
        icon = fields("icon")[0].split("data:image/png;base64,", 1)[1]
        self.assertEqual(base64.b64decode(icon), (ROOT / self.manifest["icons"]["32"]).read_bytes())
        self.assertEqual(fields("downloadURL"), [url])
        self.assertEqual(fields("updateURL"), [url])
        self.assertEqual(fields("run-at"), ["document-start"])
        self.assertCountEqual(fields("grant"), [
            "GM_getValue", "GM_setValue", "GM_deleteValue", "GM_listValues",
            "GM_addValueChangeListener", "GM_registerMenuCommand", "GM_addStyle",
        ])
        matches = {pattern for group in self.groups for pattern in group["matches"]}
        self.assertCountEqual(fields("match"), matches)

    def test_userscript_inlines_each_asset_in_manifest_order(self):
        start, idle = self.groups
        self.assertEqual(start["run_at"], "document_start")
        self.assertEqual(idle["run_at"], "document_idle")
        self.assertIn("WebExtension/mask.css", start["css"])
        self.assertIn("WebExtension/blind.js", start["js"])
        self.assertIn("WebExtension/content.js", idle["js"])
        self.assertIn("https://arxiv.org/*", start["matches"])
        self.assertNotIn("https://arxiv.org/*", idle["matches"])
        offset = 0
        for group in self.groups:
            for name in group["css"]:
                text = (ROOT / name).read_text(encoding="utf-8")
                injection = f"GM_addStyle({json.dumps(text, ensure_ascii=False)});"
                offset = self.script.index(injection, offset) + len(injection)
            for name in group["js"]:
                text = (ROOT / name).read_text(encoding="utf-8")
                offset = self.script.index(text, offset) + len(text)

    def test_userscript_obeys_hosts_and_document_readiness(self):
        # Replace only the assets with probes, leaving the generated loader intact.
        script = self.script
        phases = []
        for group in self.groups:
            phases.append(group["css"] + group["js"])
            for path in group["css"]:
                css = (ROOT / path).read_text(encoding="utf-8")
                script = script.replace(json.dumps(css, ensure_ascii=False), json.dumps(path))
            for path in group["js"]:
                source = (ROOT / path).read_text(encoding="utf-8")
                script = script.replace(source, f"globalThis.trace.push({json.dumps(path)})")

        subprocess.run(
            ["node", "-e", """
            const vm = require("node:vm");
            const assert = require("node:assert/strict");
            const {script, phases: [start, idle]} = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
            function check(hostname, readyState, early, late) {
              const trace = [];
              let ready;
              vm.runInNewContext(script, {
                location: { hostname }, trace,
                GM_addStyle: name => trace.push(name),
                GM_registerMenuCommand() {},
                document: {
                  readyState,
                  addEventListener(name, cb, options) {
                    assert.equal(name, "DOMContentLoaded");
                    assert.equal(options.once, true);
                    ready = cb;
                  }
                }
              });
              assert.deepEqual(trace, early);
              if (late.length) ready();
              else assert.equal(ready, undefined);
              assert.deepEqual(trace, [...early, ...late]);
            }
            check("scholar.google.com", "loading", start, idle);
            check("dblp.org", "complete", [...start, ...idle], []);
            check("arxiv.org", "loading", start, []);
            check("www.arxiv.org", "complete", start, []);
            check("dblp.org.example.org", "loading", [], []);
            """],
            input=json.dumps({"script": script, "phases": phases}),
            text=True,
            check=True,
        )


if __name__ == "__main__":
    unittest.main()
