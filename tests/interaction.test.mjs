// Optional, offline browser test. Install Playwright and its chromium-headless-shell,
// build the packages, then set BLIND_UI_TEST=1. No user profile or live site is used.
import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../",import.meta.url));
const demo = `<!doctype html><html lang="en"><meta charset="utf-8">
<title>Sample papers</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f3f5f9;color:#192442;font:16px/1.5 -apple-system,BlinkMacSystemFont,sans-serif}
header{height:76px;background:white;border-bottom:1px solid #d8dfea;display:flex;align-items:center;justify-content:space-between;padding:0 9%}
header b{font-size:19px}header span{font-size:14px;color:#536282}
article{width:83%;max-width:930px;margin:44px auto}
.row{display:flex;gap:25px;background:#fff;border:1px solid #dce1e9;border-radius:15px;margin:15px 0;padding:25px 34px}
.num{font-size:14px;color:#7582a0;padding-top:5px;font-variant-numeric:tabular-nums}
h1{margin:0 0 24px;font-size:30px;letter-spacing:-1px}h3{font-size:21px;letter-spacing:-.3px;margin:0 0 5px}
.gs_rt a{color:#213c7c;text-decoration:none}.gs_a,.gs_fl{font-size:14px;color:#527264}
.gs_rs{margin-top:1px;font:17px/1.5 Georgia,serif;color:#313c56}.gs_fl{margin-top:9px}
.gs_fl a{color:#2f5098;text-decoration:none;font-weight:500;margin-right:20px}
</style><body><header><b>Research Library</b><span>Sample papers &nbsp; / &nbsp; Interactive demo</span></header>
<article><h1>Learning under uncertainty</h1>` + [
  ["Learning to explore with delayed feedback", "A. Rivera, L. Wong - ICML, 2024 - example.org",
   "Can a learner choose informative actions when feedback arrives out of order? We combine a confidence bound with a queue of pending observations. The analysis separates the cost of waiting from the cost of exploration."],
  ["What can a partial ranking tell us?", "S. Park, D. Silva · Institute for Learning · Sample Journal, 2025",
   "We study how much information remains when only the first few items of a ranked list are observed. A comparison graph connects missing comparisons to uncertainty in the final ordering."],
  ["A geometric view of robust allocation", "L. Smith · Sample Laboratory · Sample Journal, 2023",
   "A geometric construction lets us compare allocations when each observation is noisy and resources are limited."]
].map(([title,source,abstract],i)=>`<section class="gs_r row"><div class="num">0${i+1}</div><div class="gs_ri">
<h3 class="gs_rt"><a href="https://doi.org/10.0000/example${i}">${title}</a></h3>
<div class="gs_a">${source}</div><div class="gs_rs">${abstract}</div>
<div class="gs_fl"><a href="?cites=${i}">Cited by 42</a><a href="#read">Read paper</a><a href="#related">Related articles</a></div>
</div></section>`).join("") + "</article></body></html>";

test("end-to-end reading, reveal, follow-up and data controls", {
  skip: !process.env.BLIND_UI_TEST && "Set BLIND_UI_TEST=1 to run local Playwright checks",
  timeout: 90000
}, async t => {
  const { chromium } = createRequire(import.meta.url)("playwright");
  const dir = await mkdtemp(join(tmpdir(),"blind-ui-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const browser = await chromium.launch({headless:true, executablePath:process.env.BLIND_HEADLESS_SHELL});
  t.after(()=>browser.close());
  const manifest = JSON.parse(await readFile(join(root,"manifest.json"),"utf8"));
  execFileSync("unzip",["-q",join(root,"dist","venuerank-lens-chrome-"+manifest.version+".zip"),"-d",dir]);
  const js = await Promise.all(manifest.content_scripts.flatMap(g=>g.js).map(f=>readFile(join(dir,f),"utf8")));
  const css = (await Promise.all(manifest.content_scripts.flatMap(g=>g.css).map(f=>readFile(join(dir,f),"utf8")))).join("\n");
  const script = await readFile(join(root,"dist/ccf-lens.user.js"),"utf8");
  const images = process.env.BLIND_SCREENSHOTS;
  if (images) await mkdir(images,{recursive:true});
  await t.test("popup can grow from a 66px host and follows or overrides the OS appearance", async () => {
    for (const lang of ["en-US", "zh-CN"]) {
      const page = await browser.newPage({viewport:{width:66,height:600},locale:lang,colorScheme:"dark"});
      page.setDefaultTimeout(3000);
      await page.addInitScript(() => {
        window.browser = {
          action:{getUserSettings:async()=>({isOnToolbar:false})},
          storage:{local:{
            get:async()=>({"venue.theme":localStorage.theme}),
            set:async data=>{localStorage.theme=data["venue.theme"];}
          }},
          tabs:{query:async()=>[]}
        };
      });
      await page.goto(pathToFileURL(join(dir,"WebExtension","popup.html")).href);
      const root = page.locator("html");
      const theme = page.locator("#theme");
      const palette = () => root.evaluate(x=>getComputedStyle(x).colorScheme);
      await page.locator("#pin-hint").waitFor();
      const natural = await root.evaluate(x=>x.scrollWidth);
      assert.ok(natural>=320 && natural<=460, "popup must advertise its natural width to Chrome");
      await page.setViewportSize({width:natural,height:600});
      assert.ok(await page.locator("h1").evaluate(h=>h.offsetHeight < 2*parseFloat(getComputedStyle(h).lineHeight)));
      assert.ok(await root.evaluate(x=>x.scrollWidth===innerWidth && document.body.offsetHeight<=600));
      assert.equal(await palette(),"dark");
      await theme.selectOption("light");
      assert.equal(await palette(),"light");
      await page.reload();
      await page.locator("#theme:enabled").waitFor();
      assert.equal(await palette(),"light");
      await page.emulateMedia({colorScheme:"light"});
      await theme.selectOption("dark");
      assert.equal(await palette(),"dark");
      await theme.selectOption("system");
      assert.equal(await palette(),"light");
      await page.emulateMedia({colorScheme:"dark"});
      await page.waitForFunction(()=>getComputedStyle(document.documentElement).colorScheme==="dark");
      await page.close();
    }
  });
  for (const gm of [false,true]) {
    await t.test(gm ? "userscript" : "extension package",async () => {
      const ctx = await browser.newContext({viewport:{width:1280,height:800}, locale:"en-US"});
      const page = await ctx.newPage();
      page.setDefaultTimeout(4500);
      const errors = [];
      page.on("pageerror",e => errors.push(e.message));
      await page.route("**/*",route=>route.fulfill({contentType:"text/html",body:demo}));
      await page.addInitScript(() => {
        // Make the isolated fixture's shadow tree queryable for test locators.
        const attach = Element.prototype.attachShadow;
        Element.prototype.attachShadow = function(){ return attach.call(this,{mode:"open"}); };
        const state = window.saved = {};
        const prefs = [], menu = window.menu = {};
        window.browser = { storage:{
          onChanged:{addListener(fn){prefs.push(fn);}},
          local:{
            get:async k=>k?{[k]:state[k]}:{...state},
            set:async data=>{Object.assign(state,data);const key=Object.keys(data)[0];for (const f of prefs) f({[key]:{newValue:data[key]}},"local");},
            remove:async k=>delete state[k]
          }
        },runtime:{id:"test",onMessage:{addListener(fn){window.onPopup=fn;}}}};
        window.gmSetup = () => Object.assign(window,{
          GM_getValue:(k,f)=>state[k]??f,GM_setValue:(k,v)=>{state[k]=v;},
          GM_deleteValue:k=>delete state[k],GM_listValues:()=>Object.keys(state),
          GM_addValueChangeListener(){}, GM_registerMenuCommand(label,fn){menu[label]=fn;},
          GM_addStyle(style){const node=document.createElement("style");node.textContent=style;document.head.append(node);}
        });
      });
      await page.goto("https://scholar.google.com/scholar?q=fixture");
      if (gm) {
        await page.evaluate(()=>window.gmSetup());
        await page.addScriptTag({content:script});
      } else {
        await page.addStyleTag({content:css});
        for (const content of js) await page.addScriptTag({content});
      }
      const btn = name => page.getByRole("button",{name,exact:true});
      const shot = async file => { if(images && !gm) await page.screenshot({path:join(images,file+".png")}); };
      const items = page.locator("[data-blind-scholar=paper] button");
      const mask = n=>page.locator(".gs_a").nth(n).evaluate(e=>[getComputedStyle(e).opacity,e.inert]);
      const setMode = mode => page.evaluate(async value => {
        if (window.GM_setValue) {
          const names={rank:"Rankings",blind:"Blind reading",off:"Off"};
          await window.menu["VenueRank Lens · "+names[value]]();
        } else await window.browser.storage.local.set({"venue.mode":value});
      },mode);
      const badge = page.locator(".ccf-lens-details").first();
      await badge.waitFor();
      const opacity = () => badge.evaluate(el=>getComputedStyle(el).opacity);
      assert.equal(await opacity(),"1");
      assert.equal(await items.count(),0);
      await setMode("blind");
      await items.first().waitFor();
      for (const value of ["dark","light","system"]) {
        await page.evaluate(async value => {
          if (window.GM_setValue) {
            const label = value[0].toUpperCase()+value.slice(1);
            await window.menu["VenueRank Lens · Appearance · "+label]();
          } else await window.browser.storage.local.set({"venue.theme":value});
        },value);
        await page.locator(`[data-blind-scholar=paper][data-venue-theme=${value}]`).first().waitFor({state:"attached"});
        assert.equal(await badge.getAttribute("data-venue-theme"),value);
      }
      assert.equal(await opacity(),"0");
      assert.equal(await badge.evaluate(e=>e.inert),true);
      assert.equal(await items.count(),3);
      assert.deepEqual(await mask(0),["0",true]);
      await shot("01-reading");
      await items.first().click();
      assert.equal(await page.locator("dialog").getByText(/A\. Rivera/).count(),0);
      await page.locator(".rating label").nth(3).click();
      await page.locator("textarea").first().fill("I would test whether the queue still helps when delays depend on the chosen action.");
      await page.locator("input[maxlength='60']").fill("Online learning");
      await page.locator("select").first().selectOption("3");
      await shot("02-review");
      await btn("Save & reveal").click();
      await btn("Back to paper").waitFor();
      assert.deepEqual(await mask(0),["1",false]);
      assert.deepEqual(await mask(1),["0",true]);
      assert.equal(await opacity(),"1");
      assert.equal(await badge.evaluate(e=>e.inert),false);
      await shot("03-reveal");
      await btn("Revisit").click();
      await btn("Save follow-up").waitFor();
      await btn("Cancel").click();
      await page.getByRole("combobox",{name:"Filter by status"}).selectOption("1");
      await btn("Revisit").waitFor();
      await btn("Close").click();
      await items.first().click();
      await items.nth(1).click();
      await btn("Reveal without saving").click();
      await btn("Back to paper").click();
      assert.deepEqual(await mask(1),["1",false]);
      await page.locator(".gs_rt a").nth(1).evaluate(a=>a.textContent="A different paper");
      await page.waitForFunction(()=>document.querySelectorAll(".gs_a")[1].inert);
      await btn("Reading journal").click();
      await btn("Revisit").click();
      await page.locator(".rating label").last().click();
      await page.locator("input[type=checkbox]").check();
      await btn("Save follow-up").click();
      await btn("Edit follow-up").waitFor();
      await page.emulateMedia({colorScheme:"dark"});
      await shot("04-journal");
      const download = page.waitForEvent("download");
      await btn("Export all reviews as JSON").click();
      const data = JSON.parse(await readFile(await (await download).path(),"utf8"));
      assert.equal(data.reviews.length,1);
      const [r] = data.reviews;
      assert.ok(r.rank.includes("CCF A"));
      assert.deepEqual([r.score,r.ai,r.follow.score,r.follow.influenced],[4,3,5,true]);
      assert.ok(!JSON.stringify(r).includes("q=fixture"));
      await page.getByText("Review and source",{exact:true}).click();
      await btn("Delete").click();
      await btn("Delete").click();
      await page.getByText("Start with one paper").waitFor();
      await btn("Close").click();
      await setMode("off");
      assert.equal(await page.locator(".ccf-lens-details").count(),0);
      await page.waitForFunction(()=>!document.querySelector(".gs_a").inert);
      assert.equal(await items.count(),0);
      assert.deepEqual(await mask(0),["1",false]);
      assert.equal(await page.locator("[data-bs-mask]").count(),0);
      await setMode("rank");
      await badge.waitFor();
      assert.equal(await opacity(),"1");
      assert.equal(await items.count(),0);
      assert.deepEqual(errors,[]);
      await ctx.close();
    });
  }
});
