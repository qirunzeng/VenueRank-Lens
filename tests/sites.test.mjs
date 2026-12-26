import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import vm from "node:vm";

// Exercise teardown in CI even when the optional browser is unavailable.
test("off disconnects observers, cancels frames and keeps the status listener", async () => {
  let change, message, resize, observing = false, pending = false, reads = 0;
  const context = vm.createContext({
    location: new URL("https://scholar.google.com/scholar"),
    document: { querySelectorAll() { reads++; return []; } },
    browser: { runtime: { id: "test", onMessage: { addListener(fn) { message = fn; } } } },
    BlindModel: { listen(fn) { change = fn; }, mode: async () => "rank" },
    addEventListener(type, fn) { if (type === "resize") resize = fn; },
    removeEventListener(type, fn) { if (type === "resize" && resize === fn) resize = undefined; },
    requestAnimationFrame() { pending = true; return 0; },
    cancelAnimationFrame(id) { if (id === 0) pending = false; },
    MutationObserver: class {
      observe() { observing = true; }
      disconnect() { observing = false; }
      takeRecords() {}
    }
  });
  const source = await readFile(new URL("../WebExtension/content.js", import.meta.url), "utf8");
  vm.runInContext(source, context);
  const status = () => new Promise(resolve =>
    message({ type: "venuerank:page-status" }, { id: "test" }, resolve));
  assert.equal((await status()).enabled, true);
  change("blind");
  assert.equal(observing, true);
  resize();
  assert.equal(pending, true);
  change("off");
  assert.equal(observing, false);
  assert.equal(pending, false);
  assert.equal(resize, undefined);
  const before = reads;
  assert.deepEqual({ ...await status() }, { enabled: false, venues: 0, matched: 0, ambiguous: 0 });
  assert.equal(reads, before);
  change("rank");
  assert.equal(observing, true);
  assert.equal((await status()).enabled, true);
});

// Optional, no npm dependencies. Set VENUE_RANK_CHROME to chrome-headless-shell
// or a Chromium executable. One isolated browser page hosts all local fixtures.
const chrome = process.env.VENUE_RANK_CHROME;
const cases = [
  {
    name: "Scholar search, profile, article metadata and visibility",
    url: "https://scholar.google.com/scholar",
    html: `
      <div class="gs_ri"><h3 class="gs_rt"><a href="https://openaccess.thecvf.com/content_cvpr_2016/html/resnet.html">Paper</a></h3>
        <div class="gs_a">A Author - … vision and pattern recognition, 2016 - example.org</div></div>
      <div class="gsc_a_tr"><div class="gsc_a_t"><div class="gs_gray">A Author</div>
        <div class="gs_gray">Neural Information Processing Systems (NeurIPS)</div></div><div class="gsc_a_y">2024</div></div>
      <div id="gsc_oci_table"><div class="gsc_oci_field">Conference</div><div class="gsc_oci_value">ICML</div>
        <div class="gsc_oci_field">Description</div><div class="gsc_oci_value">ICCV</div></div>
      <div class="gs_ri" id="hide" style="display:none"><div class="gs_a">ICLR</div></div>
      <div class="gs_ri" aria-hidden="true"><div class="gs_a">ACL</div></div>
      <div class="gs_ri" hidden><div class="gs_a">KDD</div></div>
      <div class="gs_ri"><div class="gs_a">Computational Visual Media</div></div>`,
    expected: [4, 3, 1],
    async check({ one, count, flush, expect }) {
      expect(count(".gs_ri .ccf-lens-ambiguous") === 1, "one unconfirmed venue");
      expect(count(".gsc_a_t .ccf-lens-badge") === 3, "NeurIPS on profile");
      expect(one(".gs_ri .ccf-lens-rank-list").textContent.includes("Scholar"), "explain abbreviated listings");
      expect(!one(".gsc_a_t .ccf-lens-rank-list").textContent.includes("Scholar"), "no warning on complete profile text");
      one(".gs_rt a").setAttribute("href", "https://example.org/");
      one("#hide").style.display = "block";
      await flush();
      expect(!one(".gs_rt + .gs_a + details"), "article href invalidates partial title");
      expect(one("#hide details"), "visible after style update");
      one("#hide").hidden = true;
      one(".gs_a").firstChild.data = "A Author - ICML, 2026 - example.org";
      await flush();
      expect(!one("#hide details") && one(".gs_rt + .gs_a + details"), "hide and edit text");
    }
  },
  {
    name: "IEEE result updates, reordering and disconnected anchors",
    url: "https://ieeexplore.ieee.org/search/searchresult.jsp",
    html: `<div class="description"><a id="a" href="/xpl/conhome/1">ICML</a></div>
           <div class="description"><a id="b" href="/xpl/conhome/2">ACL</a></div>`,
    expected: [2, 2, 0],
    async check({ one, count, flush, expect }) {
      const first = one("#a + details");
      first.open = true;
      one("#a").before(document.createElement("span"));
      one("#a").after(document.createElement("span"));
      await flush();
      expect(first === one("#a + details") && first.open, "reposition without losing open state");
      one("#b").setAttribute("href", "/removed");
      await flush();
      expect(!one("#b + details"), "stop matching on href change");
      one("#b").setAttribute("href", "/xpl/conhome/3");
      await flush();
      expect(one("#b + details"), "new venue link");
      one("#a").remove();
      await flush();
      expect(count("details") === 1, "orphan badge removed");
    }
  },
  {
    name: "IEEE details use Published in, excluding navigation and references",
    url: "https://ieeexplore.ieee.org/document/7780459",
    html: `
      <a href="/xpl/conhome/1">2016 IEEE Conference on Computer Vision ...</a>
      <div><strong>Published in:</strong> <a id="publication" href="/xpl/conhome/1">2016 IEEE Conference on Computer Vision and Pattern Recognition (CVPR)</a></div>
      <xpl-references><div>Published in: <a href="/xpl/conhome/2">ICML</a></div></xpl-references>`,
    expected: [1, 1, 0],
    check({ one, expect }) {
      expect(one("#publication + details")?.textContent.includes("CVPR"), "full IEEE proceedings");
    }
  },
  {
    name: "ACM details choose the full proceedings field",
    url: "https://dl.acm.org/doi/10.1145/3613904.3642472",
    html: `
      <a href="/doi/proceedings/10.1145/3613904">CHI '24</a>
      <a id="full" href="/doi/proceedings/10.1145/3613904">CHI '24: Proceedings of the CHI Conference on Human Factors in Computing Systems</a>
      <div class="references"><a href="/doi/proceedings/10.1145/1">ICML</a></div>`,
    expected: [1, 1, 0],
    check({ one, expect }) {
      expect(one("#full + details"), "badge attached to full ACM link");
    }
  },
  {
    name: "ACM list with nested links, distinct papers and Extended Abstracts",
    url: "https://dl.acm.org/action/doSearch",
    html: `
      <div class="issue-item"><div class="issue-item__detail">
        <span class="epub-section__title"><a href="/doi/proceedings/10.1145/3613904">CHI '24: Proceedings of the CHI Conference on Human Factors in Computing Systems</a></span>
      </div></div>
      <div class="issue-item"><a href="/doi/proceedings/10.1145/3613904">CHI '24: Proceedings of the CHI Conference on Human Factors in Computing Systems</a></div>
      <div class="issue-item"><a href="/doi/proceedings/10.1145/1">CHI</a>
        <a href="/doi/proceedings/10.1145/1">CHI EA '24: Extended Abstracts of the CHI Conference on Human Factors in Computing Systems</a></div>
      <div class="issue-item__detail"><span class="epub-section__title"><a href="/doi/proceedings/10.1145/42">ICML</a></span></div>
      <div class="ref-list"><div class="issue-item"><a href="/doi/proceedings/10.1145/2">ICML</a></div></div>`,
    expected: [4, 3, 0],
    async check({ one, count, flush, expect }) {
      expect(!one(".epub-section__title details"), "no injected text inside matching wrapper");
      one(".issue-item__detail a").textContent = "ICML";
      await flush();
      expect(count("details") === 3 && one(".issue-item details").textContent.includes("ICML"), "refresh nested title once");
    }
  },
  {
    name: "DBLP journal link context and ACL short papers",
    url: "https://dblp.org/pid/198/3907.html",
    html: `
      <cite><a id="journal" href="/db/journals/pami/pami48.html"><span itemprop="isPartOf">
        <span itemprop="name">IEEE Trans. Pattern Anal. Mach. Intell.</span> 48(7)</span></a></cite>
      <cite><a href="/db/conf/acl/acl2025short.html"><span itemprop="isPartOf"><span itemprop="name">ACL (2)</span> 2025</span></a></cite>
      <cite><a href="/db/conf/acl/acl2025-1.html"><span itemprop="isPartOf"><span itemprop="name">ACL (1)</span> 2025</span></a></cite>`,
    expected: [3, 2, 0],
    async check({ one, count, flush, expect }) {
      expect(count("#journal + details .ccf-lens-badge") === 2, "journal has no CORE");
      one("#journal").href = "/db/conf/acl/acl2025short.html";
      await flush();
      expect(!one("#journal + details"), "changed DBLP context re-evaluated");
    }
  },
  {
    name: "Mode switches preserve DBLP rankings behind the mask and stop all scans when off",
    url: "https://dblp.org/pid/1/test.html",
    mode: "off",
    html: `
      <cite class="data"><span class="title">A paper</span><a href="/db/conf/icml/icml2026.html"><span itemprop="isPartOf">
        <span itemprop="name">ICML</span></span></a></cite>`,
    expected: [0, 0, 0],
    async check({ one, count, flush, expect, status }) {
      const link = one("cite a");
      window.setMode("rank");
      const first = one("details");
      expect(first && (await status()).matched === 1, "active rank mode");
      window.setMode("blind");
      link.setAttribute("data-bs-mask", "");
      link.inert = true;
      await flush();
      expect(one("details") === first && getComputedStyle(first).opacity === "0", "masked badge retained");
      expect((await status()).enabled && count(".ccf-lens-badge") === 3, "inert venue counted");

      const trigger = document.createElement("span");
      trigger.setAttribute("data-blind-scholar", "paper");
      link.after(trigger);
      await flush();
      expect(link.nextSibling === trigger && trigger.nextSibling === first, "stable shared anchor");
      window.dispatchEvent(new Event("resize"));
      window.setMode("off");
      expect(!one("details") && trigger.isConnected, "only rank markup removed");
      const select = document.querySelectorAll.bind(document);
      let scans = 0;
      document.querySelectorAll = selector => {
        if (selector.includes("isPartOf")) scans++;
        return select(selector);
      };
      link.removeAttribute("data-bs-mask");
      link.inert = false;
      link.querySelector("[itemprop=name]").textContent = "ICCV";
      link.href = "/db/conf/iccv/iccv2025.html";
      window.dispatchEvent(new Event("resize"));
      await flush();
      const off = await status();
      expect(!off.enabled && !off.venues && !one("details") && scans === 0, "no work while off");

      window.setMode("blind");
      expect(!one("details"), "venue still inherits hidden visibility before masking");
      link.setAttribute("data-bs-mask", "");
      link.inert = true;
      await flush();
      expect(one("details")?.textContent.includes("ICCV"), "late masking activates venue without popup");
      window.setMode("rank");
      link.removeAttribute("data-bs-mask");
      link.inert = false;
      await flush();
      expect(count("details") === 1 && getComputedStyle(one("details")).opacity === "1", "rank mode restored");
    }
  },
  {
    name: "A switch to off wins over a late startup read",
    url: "https://scholar.google.com/scholar",
    mode: "delayed",
    html: '<div class="gs_ri"><div class="gs_a">ICML</div></div>',
    expected: [0, 0, 0],
    async check({ one, flush, expect }) {
      await flush();
      expect(!one("details"), "stale startup mode ignored");
      window.setMode("rank");
      expect(one("details"), "listener remains active");
    }
  }
];

function prepare(mode) {
  window.browser = { runtime: { id: "test", onMessage: { addListener(fn) { window.report = fn; } } } };
  window.requestAnimationFrame = callback => setTimeout(callback, 0);
  window.cancelAnimationFrame = clearTimeout;
  if (!mode) return;
  document.documentElement.dataset.bsSite = new URL(document.baseURI).hostname;
  document.documentElement.toggleAttribute("data-bs-off", mode !== "blind");
  window.BlindModel = {
    mode: () => mode === "delayed"
      ? new Promise(resolve => { window.finishRead = resolve; }) : Promise.resolve(mode),
    listen(callback) {
      window.setMode = value => {
        document.documentElement.toggleAttribute("data-bs-off", value !== "blind");
        callback(value);
      };
    }
  };
}

async function runFixture({ expected, check, mode }) {
  const one = selector => document.querySelector(selector);
  const count = selector => document.querySelectorAll(selector).length;
  const expect = (condition, label) => { if (!condition) throw Error(label); };
  const flush = () => new Promise(resolve => setTimeout(resolve, 20));
  const status = () => new Promise(resolve => {
    let sent = false;
    const pending = window.report({ type: "venuerank:page-status" }, { id: "test" }, value => {
      sent = true;
      resolve(value);
    });
    expect(sent || (mode && pending === true), "early popup response channel");
  });
  const startup = status();
  if (mode === "delayed") {
    window.setMode("off");
    window.finishRead("rank");
  }
  const initial = await startup;
  expect(initial.enabled === (mode !== "off" && mode !== "delayed"), "initial mode");
  const values = [initial.venues, initial.matched, initial.ambiguous];
  expect(String(values) === String(expected), "status " + values + " expected " + expected);
  expect(count("details") === expected[1] + expected[2], "one badge group per publication");
  const first = one("details");
  await status();
  expect(first === one("details"), "stable after rescan");
  await check({ one, count, flush, expect, status });
}

test("offline site adapters in Chrome", { skip: !chrome && "Set VENUE_RANK_CHROME to run" }, async t => {
  const dir = await mkdtemp(join(tmpdir(), "venuerank-sites-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = (await Promise.all(["catalog", "core_catalog", "th_catalog", "content"].map(
    file => readFile(new URL("../WebExtension/" + file + ".js", import.meta.url), "utf8")
  ))).join("\n");
  const mask = await readFile(new URL("../WebExtension/mask.css", import.meta.url), "utf8");
  const file = join(dir, "cases.html");
  const pages = cases.map((fixture, i) => `<!doctype html><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
    <base href="${fixture.url}"><style>${fixture.mode ? mask : ""}</style><body>${fixture.html}<script>
    (${prepare})(${JSON.stringify(fixture.mode)});
    const script = document.createElement("script");
    script.textContent = parent.extension;
    document.head.append(script);
    script.remove();
    (${runFixture})({ expected: ${JSON.stringify(fixture.expected)}, mode: ${JSON.stringify(fixture.mode)}, ${fixture.check} })
      .then(() => parent.report(${i}, "pass"))
      .catch(error => parent.report(${i}, String(error)));
    </script>`);
  const inline = value => JSON.stringify(value).replaceAll("<", "\\u003c");
  await writeFile(file, `<!doctype html><meta charset="utf-8"><body><script>
    window.extension = "(function(location) {" + ${inline(source)} + "\\n})(new URL(document.baseURI));";
    const pages = ${inline(pages)};
    const results = Array(pages.length).fill("Fixture did not finish");
    window.report = (index, value) => {
      results[index] = value;
      document.body.dataset.results = encodeURIComponent(JSON.stringify(results));
    };
    for (const page of pages) {
      const frame = document.createElement("iframe");
      frame.srcdoc = page;
      document.body.append(frame);
    }
    document.currentScript.remove();
    </script>`);
  const result = spawnSync(chrome, [
    "--headless", "--no-first-run", "--disable-background-networking", "--disable-sync",
    "--user-data-dir=" + join(dir, "profile"), "--virtual-time-budget=2000",
    "--dump-dom", pathToFileURL(file).href
  ], { encoding: "utf8", timeout: 30000, maxBuffer: 4_000_000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const report = result.stdout.match(/<body data-results="([^"]+)"/)?.[1];
  assert.ok(report, "The isolated browser did not return any fixture results");
  const results = JSON.parse(decodeURIComponent(report));
  for (const [index, fixture] of cases.entries()) {
    await t.test(fixture.name, () => assert.equal(results[index], "pass"));
  }
});
