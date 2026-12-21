#!/usr/bin/env python3
"""Build deterministic Chrome, Edge, and Tampermonkey distributions."""

from __future__ import annotations

import argparse
import base64
import json
import re
import zipfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
FIXED_ZIP_TIME = (2026, 1, 1, 0, 0, 0)
REPOSITORY = "qirunzeng/VenueRank-Lens"
HOMEPAGE = f"https://github.com/{REPOSITORY}"
USERSCRIPT = "ccf-lens.user.js"
UPDATE_URL = f"https://raw.githubusercontent.com/{REPOSITORY}/main/dist/{USERSCRIPT}"
GRANTS = (
    "GM_getValue",
    "GM_setValue",
    "GM_deleteValue",
    "GM_listValues",
    "GM_addValueChangeListener",
    "GM_registerMenuCommand",
    "GM_addStyle",
)


def manifest() -> dict:
    return json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))


def write_chromium_zip(destination: Path) -> None:
    # Both the popup and the journal load their own extension resources. Exclude
    # the duplicate source JSON catalogs and the artwork for other platforms.
    names = {"manifest.json", "LICENSE", *manifest()["icons"].values()}
    names.update(
        path.relative_to(ROOT).as_posix()
        for path in (ROOT / "WebExtension").iterdir()
        if path.suffix in {".html", ".js", ".css"} and not path.name.startswith(".")
    )
    with zipfile.ZipFile(destination, "w") as archive:
        for name in sorted(names):
            info = zipfile.ZipInfo(name, FIXED_ZIP_TIME)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(
                info, (ROOT / name).read_bytes(), compress_type=zipfile.ZIP_DEFLATED, compresslevel=9
            )


def content_loader(group: dict) -> str:
    """Run a content-script group on its own hosts and at its own document phase."""
    hosts = []
    for pattern in group["matches"]:
        match = re.fullmatch(r"https://([a-z0-9.-]+)/\*", pattern)
        if not match:
            raise ValueError(f"Unsupported userscript match pattern: {pattern}")
        hosts.append(match.group(1))

    lines = [
        f"  if ({json.dumps(hosts)}.includes(location.hostname)) {{",
        "    const run = () => {",
    ]
    for path in group.get("css", []):
        css = (ROOT / path).read_text(encoding="utf-8")
        lines.append(f"      GM_addStyle({json.dumps(css, ensure_ascii=False)});")
    for path in group.get("js", []):
        source = (ROOT / path).read_text(encoding="utf-8")
        # Keep file boundaries even if an individual script omits its final semicolon.
        lines.extend(["", f"// {path}", source, ";"])
    lines.append("    };")
    if group["run_at"] == "document_start":
        lines.append("    run();")
    elif group["run_at"] == "document_idle":
        lines.extend([
            '    if (document.readyState === "loading") {',
            '      document.addEventListener("DOMContentLoaded", run, { once: true });',
            "    } else {",
            "      run();",
            "    }",
        ])
    else:
        raise ValueError(f"Unsupported content script phase: {group['run_at']}")
    lines.append("  }")
    return "\n".join(lines)


def userscript_text() -> str:
    package = manifest()
    icon = base64.b64encode((ROOT / package["icons"]["32"]).read_bytes()).decode("ascii")
    groups = package["content_scripts"]
    matches = dict.fromkeys(pattern for group in groups for pattern in group["matches"])
    lines = [
        "// ==UserScript==",
        "// @name         VenueRank Lens",
        f"// @namespace    {HOMEPAGE}",
        f"// @version      {package['version']}",
        "// @description  View CCF, ICORE and TH-CPL rankings or read papers blind and keep a private review journal.",
        "// @author       Qirun Zeng",
        f"// @icon         data:image/png;base64,{icon}",
        "// @license      MIT",
        *(f"// @match        {pattern}" for pattern in matches),
        f"// @homepageURL  {HOMEPAGE}",
        f"// @supportURL   {HOMEPAGE}/issues",
        f"// @downloadURL  {UPDATE_URL}",
        f"// @updateURL    {UPDATE_URL}",
        "// @run-at       document-start",
        "// @noframes",
        *(f"// @grant        {grant}" for grant in GRANTS),
        "// ==/UserScript==",
        "",
        "(() => {",
        '  "use strict";',
        *(content_loader(group) for group in groups),
        "",
        '  GM_registerMenuCommand("★ VenueRank Lens by Qirun Zeng — GitHub", () => {',
        f'    window.open("{HOMEPAGE}", "_blank", "noopener,noreferrer");',
        "  });",
        "})();",
        "",
    ]
    return "\n".join(lines)


def build(output_directory: Path) -> list[Path]:
    output_directory.mkdir(parents=True, exist_ok=True)
    version = manifest()["version"]
    outputs = [
        output_directory / f"venuerank-lens-chrome-{version}.zip",
        output_directory / f"venuerank-lens-edge-{version}.zip",
    ]
    for destination in outputs:
        write_chromium_zip(destination)

    userscript = output_directory / USERSCRIPT
    userscript.write_bytes(userscript_text().encode("utf-8"))
    outputs.append(userscript)
    return outputs


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=ROOT / "dist")
    args = parser.parse_args()
    for output in build(args.output.resolve()):
        print(output)


if __name__ == "__main__":
    main()
