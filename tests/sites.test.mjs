import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

// Optional, no npm dependencies. Set VENUE_RANK_CHROME to a Chromium executable.
// The fixtures use the real browser DOM, CSS selectors and MutationObserver, with
// no site requests, no extension installation and a disposable browser profile.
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
  }
];

async function runFixture({ expected, check }) {
  const one = selector => document.querySelector(selector);
  const count = selector => document.querySelectorAll(selector).length;
  const expect = (condition, label) => { if (!condition) throw Error(label); };
  const flush = () => new Promise(resolve => setTimeout(resolve, 20));
  const status = () => {
    let result;
    window.report({ type: "venuerank:page-status" }, { id: "test" }, value => {
      result = [value.venues, value.matched, value.ambiguous];
    });
    return result;
  };
  const values = status();
  expect(String(values) === String(expected), "status " + values + " expected " + expected);
  expect(count("details") === expected[1] + expected[2], "one badge group per publication");
  const first = one("details");
  status();
  expect(first === one("details"), "stable after rescan");
  await check({ one, count, flush, expect });
}

test("offline site adapters in Chrome", { skip: !chrome && "Set VENUE_RANK_CHROME to run" }, async t => {
  const dir = await mkdtemp(join(tmpdir(), "venuerank-sites-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = (await Promise.all(["catalog", "core_catalog", "th_catalog", "content"].map(
    file => readFile(new URL("../WebExtension/" + file + ".js", import.meta.url), "utf8")
  ))).join("\n");
  for (const fixture of cases) {
    await t.test(fixture.name, async () => {
      const file = join(dir, "case.html");
      const html = `<!doctype html><meta charset="utf-8"><base href="${fixture.url}">
        <body>${fixture.html}<script>
        window.browser = { runtime: { id: "test", onMessage: { addListener(fn) { window.report = fn; } } } };
        window.requestAnimationFrame = callback => setTimeout(callback, 0);
        (function(location) { ${source} })(new URL(document.baseURI));
        (${runFixture})({ expected: ${JSON.stringify(fixture.expected)}, ${fixture.check} })
          .then(() => document.body.dataset.result = "pass")
          .catch(error => document.body.dataset.result = String(error));
        </script>`;
      await writeFile(file, html);
      const result = spawnSync(chrome, [
        "--headless", "--no-first-run", "--disable-background-networking", "--disable-sync",
        "--user-data-dir=" + join(dir, "profile"), "--virtual-time-budget=1000",
        "--dump-dom", pathToFileURL(file).href
      ], { encoding: "utf8", timeout: 20000, maxBuffer: 5_000_000 });
      assert.ifError(result.error);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout.match(/<body data-result="([^"]+)"/)?.[1], "pass");
    });
  }
});
