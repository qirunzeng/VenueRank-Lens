import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../WebExtension/model.js", import.meta.url), "utf8");
const paper = {
  title: "  A paper about learning  ",
  url: "https://arxiv.org/pdf/2401.01234.pdf?ref=homepage#page=2",
  source: "  A. Author, 2024  ",
  rank: "CCF A",
  abstract: "This should never be saved."
};

// Simulate the two storage APIs, including value copies across storage boundaries.
function load(backend = "chrome", { hostname = "scholar.google.com", data = new Map(), locks } = {}) {
  const listeners = [];
  let now = new Date(2023, 7, 31, 12).getTime();
  const context = {
    URL, location: { hostname },
    Date: class extends Date { static now() { return now; } }
  };
  if (locks) context.navigator = { locks };
  const read = (key, fallback) => structuredClone(data.has(key) ? data.get(key) : fallback);
  const write = (key, value) => {
    const oldValue = read(key);
    data.set(key, structuredClone(value));
    for (const listener of listeners) listener(key, oldValue, value);
  };
  if (backend === "gm") {
    Object.assign(context, {
      GM_getValue: read, GM_setValue: write,
      GM_listValues: () => [...data.keys()],
      GM_deleteValue: key => data.delete(key),
      GM_addValueChangeListener: (name, cb) => listeners.push((key, old, value) => {
        if (name === key) cb(key, old, value, false);
      })
    });
  } else {
    context.chrome = { storage: {
      local: {
        async get(key) {
          return key === null ? structuredClone(Object.fromEntries(data)) : { [key]: read(key) };
        },
        async set(values) {
          for (const [key, value] of Object.entries(values)) write(key, value);
        },
        async remove(key) { data.delete(key); }
      },
      onChanged: {
        addListener: cb => listeners.push((key, oldValue, newValue) =>
          cb({ [key]: { oldValue, newValue } }, "local"))
      }
    }};
  }
  vm.runInNewContext(source, context, { filename: "WebExtension/model.js" });
  return { model: context.BlindModel, data, setTime: value => { now = value; } };
}

for (const backend of ["chrome", "gm"]) {
  test(`${backend}: mode defaults to rankings and only setting changes notify the listener`, async () => {
    const { model, data } = load(backend);
    assert.equal(model.gm, backend === "gm");
    assert.equal(await model.mode(), "rank");
    assert.equal(data.size, 0);
    const changes = [];
    model.listen(value => changes.push(value));
    await model.setMode("off");
    assert.equal(await model.mode(), "off");
    await model.first(paper, { score: 3 });
    await model.setMode("blind");
    assert.deepEqual(changes, ["off", "blind"]);
  });

  test(`${backend}: one initial rating per paper survives an immediate follow-up`, async () => {
    const { model } = load(backend);
    const first = await model.first(paper, { score: 5, ai: 2, field: " ML ", note: " Original " });
    assert.equal(first.title, paper.title.trim());
    assert.equal(first.url, "https://arxiv.org/abs/2401.01234");
    assert.equal(first.source, paper.source.trim());
    assert.equal(first.field, "ML");
    assert.equal(first.note, "Original");
    assert.equal(first.follow, null);
    assert.ok(!("due" in first));
    assert.equal(model.stats(await model.all()).pending, 1);
    assert.ok(!("abstract" in first));
    const samePaper = { title: "New title", url: first.url };
    await assert.rejects(model.first(samePaper, { score: 1 }));
    assert.deepEqual(await model.get(first.id), structuredClone(first));

    const updated = await model.revisit(first.id, { score: 3, note: " Later ", influenced: true });
    const expected = {
      ...first, follow: { saved: first.saved, score: 3, note: "Later", influenced: true }
    };
    assert.equal(model.stats(await model.all()).pending, 0);
    assert.deepEqual(structuredClone(updated), expected);
    await assert.rejects(model.first(paper, { score: 1 }));
    assert.deepEqual(await model.get(first.id), expected);
    await model.remove(first.id);
    assert.equal(await model.get(first.id), null);
    await assert.rejects(model.revisit(first.id, { score: 4 }));
    assert.equal((await model.all()).length, 0);
  });

  test(`${backend}: legacy follow-up dates are ignored without rewriting saved entries`, async () => {
    const { model, data } = load(backend);
    const original = await model.first(paper, { score: 2, note: "Original" });
    const legacy = { ...structuredClone(original), due: original.saved + 180 * 86400000 };
    const key = "paper." + original.id;
    data.set(key, structuredClone(legacy));
    assert.equal(model.stats(await model.all()).pending, 1);
    assert.deepEqual(data.get(key), legacy);
    const updated = await model.revisit(original.id, { score: 4, note: "Now" });
    assert.deepEqual(data.get(key), { ...legacy, follow: structuredClone(updated.follow) });
    assert.equal(updated.follow.score, 4);
    assert.ok(updated.follow.saved < legacy.due);
    assert.equal(model.stats(await model.all()).pending, 0);
  });

  test(`${backend}: simultaneous first ratings for the same article cannot overwrite one another`, async () => {
    const { model } = load(backend);
    const results = await Promise.allSettled([
      model.first(paper, { score: 1 }),
      model.first({ ...paper, url: "https://arxiv.org/abs/2401.01234" }, { score: 5 })
    ]);
    assert.deepEqual(results.map(r => r.status), ["fulfilled", "rejected"]);
    const id = model.keyFor(paper);
    assert.equal((await model.get(id)).score, 1);
    await model.remove(id);
    assert.equal((await model.first(paper, { score: 4 })).score, 4);
  });

  test(`${backend}: invalid scores never alter saved reviews and optional inputs are bounded`, async () => {
    const { model, data } = load(backend);
    for (const score of [0, 6, 2.5, "4", NaN, undefined]) {
      await assert.rejects(model.first(paper, { score }));
    }
    assert.equal(data.size, 0);
    const entry = await model.first(paper, { score: 1, ai: 6, note: "a".repeat(2100), field: "b".repeat(90) });
    assert.equal(entry.ai, null);
    assert.equal(entry.note.length, 2000);
    assert.equal(entry.field.length, 60);
    await assert.rejects(model.revisit(entry.id, { score: 0 }));
    assert.equal((await model.get(entry.id)).follow, null);
  });

  test(`${backend}: notebook ignores unrelated and malformed values and lists newest first`, async () => {
    const { model, data, setTime } = load(backend);
    const old = await model.first(paper, { score: 4 });
    setTime(old.saved + 1);
    const recent = await model.first({ ...paper, url: "https://dblp.org/rec/conf/example/Other" }, { score: 2 });
    data.set("other", old);
    data.set("paper.wrong-id", old);
    data.set("paper.bad", { ...old, id: "bad", saved: "yesterday" });
    assert.deepEqual(Array.from(await model.all(), entry => entry.id), [recent.id, old.id]);
  });
}

test("two tabs use a shared Web Lock without exposing paper identifiers", async () => {
  const data = new Map();
  const queues = new Map();
  const locks = {
    request(name, save) {
      const result = (queues.get(name) ?? Promise.resolve()).then(save);
      queues.set(name, result.catch(() => {}));
      return result;
    }
  };
  const a = load("chrome", { data, locks }).model;
  const b = load("chrome", { data, locks }).model;
  const results = await Promise.allSettled([a.first(paper, { score: 2 }), b.first(paper, { score: 4 })]);
  assert.deepEqual(results.map(r => r.status), ["fulfilled", "rejected"]);
  assert.equal((await b.get(b.keyFor(paper))).score, 2);
  await b.first({ title: "Another paper" }, { score: 3 });
  assert.equal(queues.size, 1);
  assert.doesNotMatch([...queues.keys()][0], /2401\.01234|arxiv|paper about|another paper/i);
});

test("paper links keep stable identifiers and discard query strings and fragments", () => {
  const { model } = load();
  for (const [input, expected] of [
    ["http://arxiv.org/html/2401.01234v2?x=1", "https://arxiv.org/abs/2401.01234v2"],
    ["https://dl.acm.org/doi/10.1145/123?ref=x", "https://dl.acm.org/doi/10.1145/123"],
    ["https://ieeexplore.ieee.org/document/123#abstract", "https://ieeexplore.ieee.org/document/123"],
    ["https://dblp.uni-trier.de/rec/conf/x/y?view=bib", "https://dblp.uni-trier.de/rec/conf/x/y"],
    ["https://doi.org/10.1234/example#ref", "https://doi.org/10.1234/example"],
    ["https://scholar.google.com/citations?hl=en&user=other&citation_for_view=abc-1%3AX_2",
     "https://scholar.google.com/citations?view_op=view_citation&user=abc-1&citation_for_view=abc-1:X_2"]
  ]) assert.equal(model.articleURL(input), expected);
});

test("missing or malformed paper identifiers cannot become shared article keys", () => {
  const { model } = load();
  for (const url of [
    "https://arxiv.org/abs/", "https://arxiv.org/html/", "https://arxiv.org/pdf/",
    "https://dl.acm.org/doi/", "https://dblp.org/rec/", "https://doi.org/10.1234/",
    "https://ieeexplore.ieee.org/document/123other",
    "https://scholar.google.com/citations?citation_for_view=invalid"
  ]) assert.equal(model.articleURL(url), "", url);
});

test("unrecognized links use a normalized, site-scoped title without storing the page address", async () => {
  const { model } = load();
  const fallback = { title: "  Ｆoo    BAR ", url: "https://scholar.google.com/scholar?q=private" };
  for (const input of [
    fallback.url, "not a URL", "javascript:void(0)", "https://arxiv.org.example.com/abs/123",
    "https://foo:bar@arxiv.org/abs/123", "https://arxiv.org:9000/abs/123",
    "https://scholar.google.com/citations?user=abc", "https://dblp.org/search?q=private"
  ]) assert.equal(model.articleURL(input), "");
  const saved = await model.first(fallback, { score: 2 });
  assert.equal(saved.url, "");
  assert.equal(saved.id, "scholar.google.com/foo bar");
  assert.equal(saved.id, model.keyFor({ title: "foo bar" }));
  assert.notEqual(saved.id, load("chrome", { hostname: "arxiv.org" }).model.keyFor(fallback));
});

test("statistics separate pending reviews, follow-ups, tied predictions and differing AI ratings", () => {
  const { model } = load();
  const entries = [
    { score: 5, ai: 1, field: "ML", rank: "A", due: 1, follow: { score: 4, influenced: true } },
    { score: 1, ai: 5, field: "ML", rank: "B", due: 1, follow: { score: 5 } },
    { score: 1, ai: 5, field: "ML", rank: "A", due: 1, follow: { score: 3 } },
    { score: 4, ai: 4, field: "", rank: "A", due: 1, follow: { score: 4 } },
    { score: 2, field: "HCI", due: 10 },
    { score: 5, field: "HCI" }
  ];
  assert.equal(model.stats([]).mean, "–");
  assert.deepEqual(structuredClone(model.stats(entries)), {
    pending: 2, reviewed: 4, impact: 1, mean: "3.0",
    compared: 3, closer: 1, aiCloser: 1,
    fields: [
      { key: "ML", count: 3, average: "2.3", change: "1.7" },
      { key: "HCI", count: 2, average: "3.5", change: "–" }
    ],
    ranks: [
      { key: "A", count: 3, average: "3.3", change: "0.3" },
      { key: "B", count: 1, average: "1.0", change: "4.0" }
    ]
  });
});

test("same paper retains one initial rating across stable article aliases", () => {
  const { model } = load();
  for (const aliases of [
    ["dl.acm.org/doi/full/10.1145/123.456", "dl.acm.org/doi/abs/10.1145/123.456", "doi.org/10.1145/123.456"],
    ["ieeexplore.ieee.org/abstract/document/123", "ieeexplore.ieee.org/document/123/"],
    ["dblp.org/rec/conf/test/paper.html", "dblp.uni-trier.de/rec/conf/test/paper"],
    ["www.arxiv.org/abs/2401.01234", "arxiv.org/pdf/2401.01234.pdf"]
  ]) {
    const keys = aliases.map(url => model.keyFor({...paper, url:"https://" + url}));
    assert.equal(new Set(keys).size,1);
  }
});
