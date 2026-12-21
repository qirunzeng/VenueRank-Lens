import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("manifest.json", root), "utf8"));
const script = await readFile(new URL("WebExtension/popup.js", root), "utf8");
const supportedTab = { id: 7, url: "https://scholar.google.com/scholar?q=example" };

const html = await readFile(new URL("WebExtension/popup.html", root), "utf8");
const rankStatus = { venues: 99, matched: 63, ambiguous: 15, enabled: true };
const blindStatus = { count: 8, hidden: 5, enabled: true };
const modes = ["rank", "blind", "off"];
const settle = () => new Promise(setImmediate);

async function popup({ mode, theme, isOnToolbar, tab, reply, language, uiLanguage, failRead, failSave } = {}) {
  const nodes = new Map();
  for (const match of html.matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
    nodes.set("#" + match[1], {
      hidden: match[0].includes(" hidden"),
      disabled: match[0].includes(" disabled"),
      setAttribute(key, value) { this[key] = value; }
    });
  }
  nodes.set(".privacy", {});
  const document = {
    documentElement: { lang: "en", dataset: {} },
    querySelector: selector => nodes.get(selector)
  };
  const messages = [];
  const writes = [];
  const reads = [];
  let notify;
  const local = {
    async get(key) {
      reads.push(...key);
      if (failRead) throw Error("unavailable");
      return { "venue.mode": mode, "venue.theme": theme };
    },
    async set(record) {
      if (failSave) throw Error("unavailable");
      writes.push({ ...record });
      for (const [k, newValue] of Object.entries(record)) notify({ [k]: { newValue } }, "local");
    }
  };
  const chrome = {
    action: { getUserSettings: async () => ({ isOnToolbar }) },
    i18n: uiLanguage ? { getUILanguage: () => uiLanguage } : undefined,
    storage: { local, onChanged: { addListener(fn) { notify = fn; } } },
    tabs: {
      query: async () => tab ? [tab] : [],
      sendMessage: async (id, message) => {
        messages.push([id, message.type]);
        return reply?.(message.type);
      }
    },
    runtime: { getManifest: () => manifest }
  };
  vm.runInNewContext(script, { chrome, navigator: { language }, document, URL, setTimeout });
  await settle();
  const selected = () => modes.filter(m => nodes.get("#mode-" + m).checked);
  const select = m => {
    for (const name of modes) nodes.get("#mode-" + name).checked = m === name;
    return nodes.get("#mode-" + m).onchange();
  };
  return { nodes, document, messages, reads, writes, select, selected, notify };
}

for (const { name, tab, reply, expectMessage, title, detail, showSites, language, uiLanguage } of [
  {
    name: "unavailable tab",
    showSites: true,
    title: "Page status unavailable"
  },
  {
    name: "unsupported host",
    showSites: true,
    tab: { id: 7, url: "https://scholar.google.co.uk/" },
    title: "This site isn’t supported"
  },
  {
    name: "supported host with no responding script",
    showSites: true,
    tab: supportedTab,
    expectMessage: true,
    reply: () => { throw new Error("No receiving end"); },
    title: "Page status unavailable"
  },
  {
    name: "no venue fields",
    tab: supportedTab,
    expectMessage: true,
    reply: () => ({ venues: 0, matched: 0 }),
    title: "No venue information found"
  },
  {
    name: "venues found without a ranking",
    tab: supportedTab,
    expectMessage: true,
    reply: () => ({ venues: 2, matched: 0 }),
    title: "No rankings matched"
  },
  {
    name: "legacy page without ambiguity counts",
    tab: supportedTab,
    expectMessage: true,
    reply: () => ({ venues: 3, matched: 2 }),
    title: "2 venues matched"
  },
  {
    name: "confirmed records separate from candidates",
    tab: supportedTab,
    expectMessage: true,
    reply: () => ({ venues: 6, matched: 2, ambiguous: 1 }),
    title: "2 of 6 records matched",
    detail: /1 record needs review/
  },
  {
    name: "candidates even when no records are confirmed",
    tab: supportedTab,
    expectMessage: true,
    reply: () => ({ venues: 3, matched: 0, ambiguous: 2 }),
    title: "0 of 3 records matched",
    detail: /2 records need review/
  },
  {
    name: "one result without ambiguities",
    tab: supportedTab,
    expectMessage: true,
    reply: () => ({ venues: 1, matched: 1, ambiguous: 0 }),
    title: "1 of 1 record matched",
    detail: /rank badge/
  },
  {
    name: "Chinese UI language takes precedence over navigator",
    tab: supportedTab,
    expectMessage: true,
    language: "en-US",
    uiLanguage: "zh-CN",
    reply: () => ({ venues: 100, matched: 40, ambiguous: 3 }),
    title: "已检查 100 条记录，匹配 40 条",
    detail: /另有 3 条待确认/
  },
  {
    name: "Chinese fallback from navigator on unsupported site",
    tab: { id: 7, url: "https://scholar.google.co.uk/" },
    language: "zh-Hans",
    showSites: true,
    title: "暂不支持当前网站",
    detail: /scholar\.google\.com/
  },
  {
    name: "no ranking guidance with the inspected count",
    tab: supportedTab,
    expectMessage: true,
    language: "zh",
    reply: () => ({ venues: 2, matched: 0, ambiguous: 0 }),
    title: "未匹配到等级",
    detail: /已检查 2 条记录/
  }
]) {
  test(`popup reports ${name}`, async () => {
    const { nodes, document, messages, selected, reads } = await popup({ tab, reply, language, uiLanguage });
    assert.deepEqual(reads, ["venue.mode", "venue.theme"]);
    assert.deepEqual(selected(), ["rank"]);
    assert.equal(nodes.get("#page-status-heading").textContent, title);
    const message = nodes.get("#page-status-description").textContent;
    assert.ok(message);
    if (detail) assert.match(message, detail);
    assert.equal(nodes.get("#supported-sites").hidden, !showSites);
    if ((uiLanguage ?? language)?.startsWith("zh")) {
      assert.equal(document.documentElement.lang, "zh-Hans");
      assert.equal(nodes.get("#project-links")["aria-label"], "项目链接");
      assert.equal(nodes.get("#report-link").textContent, "反馈问题");
      assert.match(nodes.get(".privacy").textContent, /本地/);
    }
    assert.deepEqual(messages, expectMessage ? [[7, "venuerank:page-status"]] : []);
  });
}

test("appearance persists independently, handles external updates, and rolls back a failed save", async () => {
  const p = await popup({ theme: "dark", mode: "blind", language: "zh-CN" });
  const choice = p.nodes.get("#theme");
  assert.equal(p.document.documentElement.dataset.palette, "dark");
  assert.equal(p.nodes.get("#theme-system").textContent, "跟随系统");
  choice.value = "light";
  await choice.onchange();
  assert.deepEqual(p.writes, [{ "venue.theme": "light" }]);
  assert.deepEqual(p.selected(), ["blind"]);
  assert.equal(p.document.documentElement.dataset.palette, "light");
  p.notify({ "venue.theme": { newValue: "invalid" } }, "local");
  assert.equal(choice.value, "system");
  const f = await popup({ failSave: true, theme: "light" });
  f.nodes.get("#theme").value = "dark";
  await f.nodes.get("#theme").onchange();
  assert.equal(f.nodes.get("#theme").value, "light");
  assert.equal(f.nodes.get("#theme-error").hidden, false);
});

test("the pin hint is shown only when Chrome reports an unpinned icon", async () => {
  for (const isOnToolbar of [true, false, undefined]) {
    const p = await popup({ isOnToolbar });
    assert.equal(p.nodes.get("#pin-hint").hidden, isOnToolbar !== false);
  }
});

test("three native mode choices share one group and the journal opens in its own tab", () => {
  const radios = [...html.matchAll(/<input type="radio" name="mode" value="([^"]+)"/g)];
  assert.deepEqual(radios.map(m => m[1]), modes);
  assert.match(html, /id="journal" href="journal.html" target="_blank" rel="noopener"/);
  assert.match(html, /href="https:\/\/arxiv.org\/"/);
});

test("changing modes requests only the safe status and hides revealed sources on demand", async () => {
  const { nodes, messages, writes, selected, select } = await popup({
    tab: supportedTab, language: "zh-CN",
    reply: type => ({
      "venuerank:page-status": rankStatus,
      "blind:status": blindStatus,
      "blind:hide": { ...blindStatus, hidden: 8 }
    })[type]
  });
  const heading = nodes.get("#page-status-heading");
  const hide = nodes.get("#hide");
  assert.match(heading.textContent, /99.*63/);
  assert.equal(nodes.get("#catalogs").hidden, false);
  assert.deepEqual(modes.map(mode => nodes.get("#label-" + mode).textContent), ["显示等级","盲读","关闭"]);

  const entering = select("blind");
  assert.doesNotMatch(heading.textContent, /99|63/);
  assert.doesNotMatch(nodes.get("#page-status-description").textContent, /15/);
  await entering;
  assert.deepEqual(selected(), ["blind"]);
  assert.equal(heading.textContent, "已隐藏 5 / 8 篇论文的出处");
  assert.equal(nodes.get("#catalogs").hidden, true);
  assert.equal(hide.hidden, false);
  await hide.onclick();
  assert.equal(heading.textContent, "已隐藏 8 / 8 篇论文的出处");
  assert.equal(hide.hidden, true);
  await select("off");
  assert.deepEqual(selected(), ["off"]);
  assert.match(heading.textContent, /关闭/);
  assert.equal(nodes.get("#catalogs").hidden, true);
  await select("rank");
  assert.deepEqual(selected(), ["rank"]);
  assert.match(heading.textContent, /99.*63/);
  assert.deepEqual(messages.map(([, type]) => type),
    ["venuerank:page-status", "blind:status", "blind:hide", "venuerank:page-status"]);
  assert.deepEqual(writes, ["blind","off","rank"].map(mode => ({ "venue.mode": mode })));
});

test("each stored mode remains independent of the active page", async () => {
  for (const mode of modes) {
    const { selected, messages, writes } = await popup({ mode, tab: supportedTab,
      reply: type => type === "blind:status" ? blindStatus : rankStatus });
    assert.deepEqual(selected(), [mode]);
    assert.deepEqual(messages, mode === "off" ? [] : [[7, mode === "blind" ? "blind:status" : "venuerank:page-status"]]);
    assert.deepEqual(writes, []);
  }
});

test("blind reading on an old page requests a reload without asking for ranks", async () => {
  const { nodes, messages } = await popup({
    tab: supportedTab, mode: "blind", reply: () => { throw Error("No receiving end"); }
  });
  assert.deepEqual(messages, [[7, "blind:status"]]);
  assert.match(nodes.get("#page-status-description").textContent, /reload/i);
  assert.equal(nodes.get("#catalogs").hidden, true);
  assert.equal(nodes.get("#hide").hidden, true);
});

test("blind empty states explain PDFs without disclosing ranking results", async () => {
  const { nodes, messages } = await popup({ tab: supportedTab, mode: "blind",
    reply: () => ({ count: 0, hidden: 0, enabled: true }) });
  assert.match(nodes.get("#page-status-description").textContent, /PDF/);
  assert.equal(nodes.get("#hide").hidden, true);
  assert.deepEqual(messages, [[7, "blind:status"]]);
});

test("both arXiv hosts support only blind reading", async () => {
  for (const hostname of ["arxiv.org", "www.arxiv.org"]) {
    const tab = { id: 19, url: "https://" + hostname + "/abs/1234.12345" };
    const { nodes, messages, select } = await popup({ tab, reply: () => blindStatus });
    assert.match(nodes.get("#page-status-heading").textContent, /arXiv supports blind reading only/);
    assert.deepEqual(messages, []);
    await select("blind");
    assert.match(nodes.get("#page-status-heading").textContent, /5 of 8/);
    assert.doesNotMatch(nodes.get("#page-status-description").textContent, /rank/i);
    assert.deepEqual(messages, [[19, "blind:status"]]);
  }
});

test("a delayed ranking reply cannot overwrite blind results, even for external mode changes", async () => {
  let finish;
  const slow = new Promise(resolve => { finish = resolve; });
  const { nodes, notify, selected } = await popup({
    tab: supportedTab, reply: type => type === "blind:status" ? blindStatus : slow
  });
  notify({ "venue.mode": { newValue: "blind" } }, "local");
  await settle();
  finish(rankStatus);
  await settle();
  assert.deepEqual(selected(), ["blind"]);
  assert.match(nodes.get("#page-status-heading").textContent, /5 of 8/);
  assert.equal(nodes.get("#catalogs").hidden, true);
  assert.doesNotMatch(nodes.get("#page-status-description").textContent, /15/);
});

test("storage errors leave no speculative ranking counts", async () => {
  const failed = await popup({ tab: supportedTab, failRead: true });
  assert.deepEqual(failed.messages, []);
  assert.equal(failed.nodes.get("#mode-control").disabled, true);
  assert.match(failed.nodes.get("#page-status-heading").textContent, /settings/);

  const previous = await popup({ tab: supportedTab, mode: "blind", failSave: true, reply: () => blindStatus });
  await previous.select("rank");
  assert.deepEqual(previous.selected(), ["blind"]);
  assert.deepEqual(previous.messages, [[7, "blind:status"]]);
  assert.match(previous.nodes.get("#page-status-heading").textContent, /save/);
});
