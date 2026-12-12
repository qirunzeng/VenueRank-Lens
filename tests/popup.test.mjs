import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("manifest.json", root), "utf8"));
const script = await readFile(new URL("WebExtension/popup.js", root), "utf8");
const supportedTab = { id: 7, url: "https://scholar.google.com/scholar?q=example" };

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
    const nodes = new Map();
    const document = {
      documentElement: { lang: "en" },
      querySelector(selector) {
        if (!nodes.has(selector)) {
          nodes.set(selector, { setAttribute(key, value) { this[key] = value; } });
        }
        return nodes.get(selector);
      }
    };
    const messages = [];
    vm.runInNewContext(script, {
      chrome: {
        i18n: uiLanguage ? { getUILanguage: () => uiLanguage } : undefined,
        tabs: {
          query: async () => tab ? [tab] : [],
          sendMessage: async (id, message) => {
            messages.push([id, message.type]);
            return reply?.();
          }
        },
        runtime: { getManifest: () => manifest }
      },
      navigator: { language },
      document,
      URL
    });
    await new Promise(setImmediate);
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
