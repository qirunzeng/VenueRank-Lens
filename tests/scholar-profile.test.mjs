// A local reproduction of a Scholar profile. No network or user profile is used.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");
const papers = [
  ["Lower bounds on tree covers", "SIAM Journal on Computing 55 (4), 578-591", 7, 2026],
  ["Private Approximation of Graph Spectra and Cuts via Spectral Amplifiers", "arXiv preprint arXiv:2607.18846", 4, 2026],
  ["Differentially Private Synthetic Graphs Preserving Triangle-Motif Cuts", "The Thirty Eighth Annual Conference on Learning Theory, 2025", 4, 2025],
  ["Polynomial-Time Differentially Private Synthetic Graph Release with Nearly-Linear Additive Error", "arXiv preprint arXiv:2611.06670", 1, 2026],
  ["Improved Lower Bounds on Tree Covers", "arXiv preprint arXiv:2607.27264", 1, 2026]
];
const profile = `<!doctype html><html lang="en"><meta charset="utf-8">
<style>
  body{font:13px/1.3 Arial,sans-serif;margin:20px auto;max-width:1200px}
  #gsc_rsb{float:right;width:300px;height:550px;border-left:1px solid silver}
  #gsc_lwp{margin-right:340px}
  #gsc_prf{min-height:144px}
  #gsc_prf_pu{float:left;width:128px;height:128px;border-radius:50%;background:silver}
  #gsc_prf_btnf{float:right}
  #gsc_a_t{border-collapse:collapse;width:100%;table-layout:fixed}
  th,td{padding:10px;text-align:left}
  .gsc_a_c,.gsc_a_y{width:66px;text-align:right}
  .gsc_a_at{font-size:16px}
  @media(max-width:900px){#gsc_rsb{display:none}#gsc_lwp{margin-right:0}}
</style>
<body><div id="gsc_rsb"><div id="gsc_rsb_st">Cited by 17</div><div id="gsc_rsb_co">Co-authors</div></div>
<div id="gsc_lwp"><div id="gsc_prf">
  <a id="gsc_prf_btnf" role="button" href="#follow">Follow</a>
  <div id="gsc_prf_pu" role="img" aria-label="Profile picture"></div>
  <div id="gsc_prf_i"><div id="gsc_prf_in">Sample researcher</div>Sample university</div>
</div><div id="gsc_a"><table id="gsc_a_t"><thead id="gsc_a_hd"><tr>
  <th class="gsc_a_t">Title</th><th class="gsc_a_c">Cited by</th><th class="gsc_a_y">Year</th>
</tr></thead><tbody id="gsc_a_b">${papers.map(([title,venue,cites,year],i) => `
  <tr class="gsc_a_tr"><td class="gsc_a_t">
    <a class="gsc_a_at" href="/citations?view_op=view_citation&amp;citation_for_view=profile:p${i}">${title}</a>
    <div class="gs_gray">A Author, B Author</div><div class="gs_gray">${venue}<span class="gs_oph">, ${year}</span></div></td>
    <td class="gsc_a_c"><a href="/scholar?cites=${i}">${cites}</a></td>
    <td class="gsc_a_y"><span>${year}</span></td></tr>`).join("")}
</tbody></table></div></div></body></html>`;

test("Scholar profile collapses identifying fields, spaces actions and reveals only the chosen paper", {
  skip: !process.env.BLIND_UI_TEST && "Set BLIND_UI_TEST=1 to run local Playwright checks",
  timeout: 30000
}, async t => {
  const { chromium } = createRequire(import.meta.url)("playwright");
  const browser = await chromium.launch({ headless: true, executablePath: process.env.BLIND_HEADLESS_SHELL });
  t.after(() => browser.close());
  const desktop = { width: 1440, height: 900 };
  const page = await browser.newPage({ viewport: desktop, locale: "zh-CN" });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/*", route => route.fulfill({ contentType: "text/html", body: profile }));
  await page.goto("https://scholar.google.com/citations?user=profile&hl=en");
  await page.evaluate(() => {
    // Expose controls to Playwright only in this isolated test document.
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function() { return attach.call(this, { mode: "open" }); };
    const listeners = [];
    const values = {};
    window.browser = {
      runtime: { id: "test", onMessage: { addListener() {} } },
      storage: {
        onChanged: { addListener(fn) { listeners.push(fn); } },
        local: {
          async get() { return { ...values }; },
          async set(data) {
            Object.assign(values, data);
            for (const fn of listeners) fn({ "venue.mode": { newValue: data["venue.mode"] } }, "local");
          }
        }
      }
    };
  });
  const mode = value => page.evaluate(v => window.browser.storage.local.set({ "venue.mode": v }), value);
  const header = "#gsc_prf, #gsc_prf_i, #gsc_prf_btnf, #gsc_prf_pu, #gsc_rsb";
  const metadata = ".gs_gray, .gsc_a_c, .gsc_a_y, .ccf-lens-details";
  const rows = page.locator(".gsc_a_tr");
  const action = "[data-blind-scholar=paper] button";
  const colt = rows.nth(2);
  const badges = colt.locator(".ccf-lens-badge");
  const geometry = () => page.locator(header + ", #gsc_a_t").evaluateAll(nodes =>
    nodes.map(el => [el.offsetTop, el.offsetWidth, el.offsetHeight]));
  const before = await geometry();
  const manifest = JSON.parse(await read("manifest.json"));
  for (const group of manifest.content_scripts) {
    for (const path of group.css) await page.addStyleTag({ content: await read(path) });
    for (const path of group.js) await page.addScriptTag({ content: await read(path) });
  }
  await badges.first().waitFor();
  const ranks = ["CCF B", "CORE A*", "TH-CPL A"];
  assert.deepEqual(await badges.allTextContents(), ranks);
  assert.ok(await colt.evaluate(row => {
    const venue = row.querySelectorAll(".gs_gray")[1].getBoundingClientRect();
    const badge = row.querySelector(".ccf-lens-badge").getBoundingClientRect();
    return badge.top - venue.bottom >= 8 && Math.abs(venue.left - badge.left) < 1;
  }), "badges should align with the title with a gap below the venue");
  assert.deepEqual(await rows.evaluateAll(list => list.map(r => r.querySelectorAll(".ccf-lens-details").length)),
    [1, 0, 1, 0, 0]);

  await mode("blind");
  await colt.locator(action).waitFor();
  const bar = page.locator("[data-blind-scholar=profile]");
  await bar.getByText("5 篇论文").waitFor();
  await bar.getByRole("button", {name: "阅读日志"}).click();
  await page.locator("dialog[open]").waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(action).count(), papers.length);
  assert.ok(await page.locator(header).evaluateAll(nodes => nodes.every(el => el.offsetHeight === 0)),
    "hidden profile and sidebar should not leave empty columns or a header gap");
  const visible = list => list.filter(el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
    .map(el => el.textContent.trim());
  assert.deepEqual(await page.locator(metadata).evaluateAll(visible), []);
  assert.deepEqual(await rows.locator(".gsc_a_at").evaluateAll(visible), papers.map(([title]) => title));
  assert.equal(await rows.first().evaluate(el => el.offsetHeight), await rows.last().evaluate(el => el.offsetHeight),
    "equally short titles must not disclose which one has hidden ranking badges");
  for (const width of [desktop.width, 390]) {
    await page.setViewportSize({ width, height: desktop.height });
    for (const row of await rows.all()) {
      const button = await row.locator(action).boundingBox();
      assert.ok(button && button.x >= 0 && button.x + button.width <= width);
      assert.ok(await row.locator(".gsc_a_at").evaluate((title, b) => {
        const range = document.createRange();
        range.selectNodeContents(title);
        return [...range.getClientRects()].every(r => r.right + 8 <= b.x || b.x + b.width + 8 <= r.left ||
          r.bottom + 5 <= b.y || b.y + b.height + 5 <= r.top);
      }, button), "the review control needs a gap from every line of the title");
    }
  }
  await page.setViewportSize(desktop);
  await colt.locator(action).click();
  const dialog = page.locator("dialog[open]");
  await dialog.locator("form button.quiet[type=button]").click();
  await colt.locator(".ccf-lens-summary").waitFor();
  assert.equal(((await dialog.innerText()).match(/2025/g) || []).length, 1);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.deepEqual(await badges.evaluateAll(visible), ranks);
  assert.equal((await colt.innerText()).match(/2025/g)?.length, 1);
  assert.ok((await colt.locator(".gs_gray").evaluateAll(visible)).some(text => text.includes(papers[2][1])));
  assert.deepEqual(await page.locator(".gsc_a_tr:not([data-bs-revealed])").locator(metadata).evaluateAll(visible), []);
  await colt.locator(".ccf-lens-summary").click();
  assert.match(await colt.locator(".ccf-lens-rank-list").innerText(), /COLT/);
  await page.setViewportSize({width: 390, height: 844});
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize(desktop);
  await bar.getByRole("button", {name: "全部隐藏"}).click();
  assert.deepEqual(await page.locator(metadata).evaluateAll(visible), []);
  // Scholar appends rows without navigating when the reader selects Show more.
  await page.locator("#gsc_a_b").evaluate(body => {
    body.insertAdjacentHTML("beforeend", '<tr class="gsc_a_tr"><td class="gsc_a_t"><a class="gsc_a_at">Another paper</a><div class="gs_gray">An Author</div></td></tr>');
  });
  await bar.getByText("6 篇论文").waitFor();
  assert.equal(await rows.last().locator(action).count(), 1);
  assert.deepEqual(await rows.last().locator(metadata).evaluateAll(visible), []);
  await rows.last().evaluate(row => row.remove());
  await bar.getByText("5 篇论文").waitFor();
  await mode("off");
  await bar.waitFor({ state: "detached" });
  await page.locator(action).first().waitFor({ state: "detached" });
  assert.equal(await page.locator(".ccf-lens-details, [data-bs-mask], [data-bs-revealed], [inert]").count(), 0);
  assert.deepEqual(await geometry(), before);
  assert.deepEqual(errors, []);
});
