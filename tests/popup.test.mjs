import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("manifest.json", root), "utf8"));
const script = await readFile(new URL("WebExtension/popup.js", root), "utf8");
const supportedTab = { id: 7, url: "https://scholar.google.com/scholar?q=example" };

for (const { name, tab, reply, expectMessage, title } of [
  {
    name: "unavailable tab",
    title: "Page status unavailable"
  },
  {
    name: "unsupported host",
    tab: { id: 7, url: "https://scholar.google.co.uk/" },
    title: "This site isn’t supported"
  },
  {
    name: "supported host with no responding script",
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
    name: "matched venues counted rather than individual badges",
    tab: supportedTab,
    expectMessage: true,
    reply: () => ({ venues: 3, matched: 2 }),
    title: "2 venues matched"
  }
]) {
  test(`popup reports ${name}`, async () => {
    const heading = {};
    const description = {};
    const messages = [];
    vm.runInNewContext(script, {
      chrome: {
        tabs: {
          query: async () => tab ? [tab] : [],
          sendMessage: async (id, message) => {
            messages.push([id, message.type]);
            return reply?.();
          }
        },
        runtime: { getManifest: () => manifest }
      },
      document: { querySelector: (selector) => selector.endsWith("heading") ? heading : description },
      URL
    });
    await new Promise(setImmediate);
    assert.equal(heading.textContent, title);
    assert.ok(description.textContent);
    assert.deepEqual(messages, expectMessage ? [[7, "venuerank:page-status"]] : []);
  });
}
