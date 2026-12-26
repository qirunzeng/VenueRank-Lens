import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

// The executable is opt-in. Load all fixtures in one local page, in one
// isolated headless session. They use inline CSS and scripts and no remote pages.
const chrome = process.env.VENUE_RANK_CHROME;
const fixtures = [
  {
    name: "Scholar page with two results and dynamic rank badges",
    url: "https://scholar.google.com/scholar?q=example",
    html: `<div class="gs_r"><div class="gs_ri"><h3 class="gs_rt"><a href="https://doi.org/10.1000/p">Idea</a></h3>
      <div class="gs_a" id="early">Researcher - ICML, 2026</div><div class="gs_rs" id="abstract">Summary</div>
      <div class="gs_fl"><a href="?cites=12" id="citation">Cited by 12</a><a href="#save" id="keep">Save</a></div></div></div>
      <div class="gs_r"><div class="gs_ri"><h3 class="gs_rt"><a href="javascript:void(0)">Two</a></h3>
      <div class="gs_a" id="other">Other</div></div></div>`,
    count: 2
  },
  {
    name: "Scholar profile",
    url: "https://scholar.google.com/citations?user=person",
    html: `<div id="gsc_prf"><a id="gsc_prf_btnf">Follow</a><div id="gsc_prf_i">Profile name</div></div><div id="gsc_rsb_st">h-index</div>
      <table><tr class="gsc_a_tr"><td class="gsc_a_t">
      <a class="gsc_a_at" href="/citations?citation_for_view=person:paper">Idea</a>
      <div id="early" class="gs_gray">Researcher</div><div class="gs_gray">ICML</div></td>
      <td id="citation" class="gsc_a_c">12</td><td class="gsc_a_y">2026</td></tr></table>`,
    extra: "#gsc_prf_i"
  },
  {
    name: "Scholar detail has a visible description",
    url: "https://scholar.google.com/citations?citation_for_view=person:paper",
    html: `<div id="gsc_oci"><div id="gsc_oci_title"><a href="https://doi.org/10.1000/p">Idea</a></div>
      <div id="gsc_oci_table"><div class="gsc_oci_field">作者</div><div id="early" class="gsc_oci_value">Researcher</div>
      <div class="gsc_oci_field">说明</div><div class="gsc_oci_value" id="abstract">Summary</div></div></div>`
  },
  {
    name: "arXiv search keeps the abstract and PDF link",
    url: "https://arxiv.org/search/",
    html: `<li class="arxiv-result"><p class="list-title"><a href="/abs/2401.01234">arXiv</a>
      <a id="keep" href="/pdf/2401.01234">PDF</a></p><p class="title">Idea</p>
      <p id="early" class="authors">Researcher</p><p class="abstract" id="abstract">
      <span class="abstract-short">Summ…</span><span class="abstract-full">Summary<a class="is-size-7">Less</a></span></p>
      <p class="is-size-7" id="citation">Submitted 2026</p></li>`
  },
  {
    name: "arXiv taxonomy list with dt/dd pairs",
    url: "https://www.arxiv.org/list/cs.AI/recent",
    html: `<dl><dt><span class="list-identifier"><a id="keep" href="/abs/2401.01234">arXiv</a></span></dt>
      <dd><div class="meta"><div class="list-title"><span class="descriptor">Title:</span> Idea</div>
      <div class="list-authors" id="early">Researcher</div><div class="list-journal-ref" id="citation">ICML</div>
      <p class="mathjax" id="abstract">Summary</p></div></dd></dl>`
  },
  {
    name: "arXiv abstract",
    url: "https://arxiv.org/abs/2401.01234",
    html: `<div id="abs-outer"><div class="leftcolumn"><div id="abs"><h1 class="title">Title: Idea</h1>
      <div class="authors" id="early">Researcher</div><div class="dateline">March 2026</div>
      <blockquote class="abstract" id="abstract">Abstract: Summary</blockquote></div>
      <div class="submission-history" id="citation">Submitted by Researcher</div></div>
      <div class="extra-services"><div id="download-button-info" hidden>PDF by Researcher</div>
      <a href="/pdf/2401.01234" aria-describedby="download-button-info" id="keep">PDF</a></div></div>`
  },
  {
    name: "DBLP bare names, rankable link and author profile",
    url: "https://dblp.org/pid/12/34.html",
    html: `<div id="headline"><h1>Profile name</h1></div><ul class="publ-list"><li class="entry" id="conf/icml/Paper26">
      <nav><a id="keep" href="https://doi.org/10.1000/p">PDF</a></nav>
      <cite class="data" id="raw">Researcher, <span itemprop="author">Other</span>:
      <span class="title" itemprop="name">Idea</span> <a href="/db/conf/icml/icml2026.html" id="early">
      <span itemprop="isPartOf"><span itemprop="name">ICML</span></span></a>: 2026</cite></li></ul>`,
    extra: "#headline h1"
  },
  {
    name: "ACM results and author line",
    url: "https://dl.acm.org/action/doSearch",
    html: `<div class="issue-item"><h5 class="issue-item__title"><a href="/doi/10.1145/1234">Idea</a></h5>
      <ul id="early" class="loa"><li>Researcher</li></ul><div class="issue-item__detail" id="citation">ICML, 2026</div>
      <div class="issue-item__abstract" id="abstract">Summary</div></div>`
  },
  {
    name: "ACM article",
    url: "https://dl.acm.org/doi/10.1145/1234",
    html: `<main><div class="citation"><h1 class="citation__title">Idea</h1>
      <div class="loa" id="early">Researcher</div><a id="citation" href="/doi/proceedings/10.1145/1">CHI</a></div>
      <section class="abstractSection" id="abstract">Summary</section></main>`
  },
  {
    name: "IEEE list",
    url: "https://ieeexplore.ieee.org/search/searchresult.jsp",
    html: `<xpl-results-item><div class="List-results-items"><h2><a href="/document/1234">Idea</a></h2>
      <div class="authors-info" id="early">Researcher</div><div id="citation" class="description">ICML, 2026</div>
      <div class="abstract-text" id="abstract">Summary</div></div></xpl-results-item>`
  },
  {
    name: "IEEE article",
    url: "https://ieeexplore.ieee.org/document/1234",
    html: `<main><xpl-document-header><h1 class="document-title">Idea</h1>
      <div class="authors-container" id="early">Researcher</div></xpl-document-header>
      <div class="doc-abstract-publishedIn" id="citation">Published in: ICML</div>
      <div class="abstract-text" id="abstract">Summary</div></main>`
  },
  {
    name: "Non-paper content and ordinary controls remain available",
    url: "https://dl.acm.org/about",
    count: 0,
    html: `<main><h1>About</h1><section class="author">Editor</section><button class="metrics">About metrics</button></main>`
  }
];

async function check(expected, extra) {
  const one = s => document.querySelector(s);
  const hidden = node => {
    for (let item = node; item; item = item.parentElement) {
      if (getComputedStyle(item).opacity === "0" || getComputedStyle(item).display === "none") return true;
    }
    return getComputedStyle(node).visibility === "hidden";
  };
  const expect = (value, label) => { if (!value) throw new Error(label); };
  if (!expected) {
    const { papers, extra } = BlindSites.scan();
    expect(!papers.length && !extra.length, "no records or global masks");
    expect(!hidden(one(".author")) && !hidden(one("button")) && !one("[inert]"), "ordinary page intact");
    return;
  }
  const early = one("#early");
  expect(hidden(early), "metadata before scan");
  const { papers } = BlindSites.scan();
  expect(papers.length === expected, "record count " + papers.length);
  const { title, url, source, root, anchor, abstract } = papers[0];
  expect(title === "Idea", "paper title " + title);
  expect(url.startsWith("https://"), "direct article link");
  expect(source.includes("Researcher"), "source metadata");
  expect(root !== anchor && root.contains(anchor), "control belongs to one paper");
  expect(!hidden(anchor) || one("#raw"), "anchor visible");
  expect(early.inert && hidden(early), "metadata hidden and inert");
  if (one("#citation")) expect(hidden(one("#citation")), "citation or publication hidden");
  if (one("#abstract")) expect(abstract === "Summary" && !hidden(one("#abstract")), "abstract " + abstract);
  if (one("#keep")) expect(!hidden(one("#keep")) && !one("#keep").closest("[inert]"), "reading action");
  if (one("#download-button-info")) expect(!one("#keep").hasAttribute("aria-describedby"), "author description disconnected");
  if (one("#raw")) expect(hidden(one("#raw")) && !hidden(one(".title")), "bare DBLP text");
  if (extra) expect(hidden(one(extra)), "profile metadata");
  if (one("#gsc_prf_btnf")) expect(hidden(one("#gsc_prf_btnf")), "follow action collapsed");
  if (papers[1]) expect(!papers[1].url, "unsafe URL dropped");

  const action = document.createElement("span");
  action.textContent = "Review";
  anchor.after(action);
  expect(!hidden(action), "review remains accessible");
  const badge = document.createElement("details");
  badge.className = "ccf-lens-details";
  badge.textContent = "Rank";
  early.after(badge);
  expect(hidden(badge), "no rank flash");
  const again = BlindSites.scan().papers[0];
  expect(again.title === title && again.source === source, "stable extraction after insertions");
  expect(badge.inert, "rank inert");
  root.setAttribute("data-bs-revealed", "");
  await Promise.resolve();
  expect(!hidden(early) && !early.inert && !hidden(badge) && !badge.inert, "one paper revealed");
  if (one("#citation")) expect(!hidden(one("#citation")), "restore publication metadata");
  if (one("#download-button-info")) expect(one("#keep").getAttribute("aria-describedby") === "download-button-info", "original description restored");
  if (one("#other")) expect(hidden(one("#other")), "other paper stays hidden");
  if (one("#raw")) expect(!hidden(one("#raw")), "bare DBLP text restored");
  root.removeAttribute("data-bs-revealed");
  await Promise.resolve();
  expect(hidden(early) && early.inert, "mask again");
  const existing = document.createElement("details");
  existing.className = "ccf-lens-details";
  existing.inert = true;
  root.append(existing);
  BlindSites.scan();
  document.documentElement.setAttribute("data-bs-off", "");
  await Promise.resolve();
  expect(!early.inert && !hidden(early) && existing.inert, "off preserves pre-existing inert");
  if (extra) expect(!hidden(one(extra)), "profile restored");
  if (one("#gsc_prf_btnf")) expect(!hidden(one("#gsc_prf_btnf")), "follow action restored");
  root.remove();
  BlindSites.scan();
  expect(!early.hasAttribute("data-bs-mask") && !early.inert, "detached fields released");
}

test("site masks in isolated Chrome", { skip: !chrome && "Set VENUE_RANK_CHROME to run" }, async t => {
  const dir = await mkdtemp(join(tmpdir(), "blind-scholar-sites-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const read = name => readFile(new URL("../WebExtension/" + name, import.meta.url), "utf8");
  const [css, js] = await Promise.all([read("mask.css"), read("sites.js")]);
  const file = join(dir, "cases.html");
  const pages = fixtures.map((fixture, i) => `<!doctype html><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
    <base href="${fixture.url}"><style>${css}</style>
    <script>(function(location){${js}})(new URL(document.baseURI));</script>
    <body>${fixture.html}<script>
    (${check})(${fixture.count ?? 1}, ${JSON.stringify(fixture.extra)})
      .then(() => parent.report(${i}, "pass"))
      .catch(e => parent.report(${i}, String(e)));
    </script>`);
  await writeFile(file, `<!doctype html><meta charset="utf-8"><body><script>
    const pages = ${JSON.stringify(pages).replaceAll("<", "\\u003c")};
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
  for (const [index, fixture] of fixtures.entries()) {
    await t.test(fixture.name, () => assert.equal(results[index], "pass"));
  }
});
