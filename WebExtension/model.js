(() => {
  "use strict";
  const gm = typeof GM_getValue === "function" && typeof GM_setValue === "function";
  const api = gm ? null : (globalThis.browser ?? globalThis.chrome);
  const lang = api?.i18n?.getUILanguage?.() || globalThis.navigator?.language || "en";
  const zh = /^zh\b/i.test(lang);
  const t = (english, chinese) => zh ? chinese : english;

  const prefix = "paper.";
  const read = async (key, fallback) => gm ? GM_getValue(key, fallback)
    : (await api.storage.local.get(key))[key] ?? fallback;
  const write = async (key, value) => gm ? GM_setValue(key, value)
    : api.storage.local.set({ [key]: value });
  const remove = async id => gm ? GM_deleteValue(prefix + id) : api.storage.local.remove(prefix + id);
  const get = id => read(prefix + id, null);
  const all = async () => {
    const raw = gm ? Object.fromEntries(GM_listValues().filter(k => k.startsWith(prefix))
      .map(k => [k, GM_getValue(k)])) : await api.storage.local.get(null);
    return Object.entries(raw).filter(([key, r]) => key.startsWith(prefix) &&
      r && key === prefix + r.id && typeof r.title === "string" && Number.isFinite(r.saved))
      .map(([, r]) => r).sort((a, b) => b.saved - a.saved);
  };

  // The notebook holds only reviews explicitly saved by the reader. No page URL,
  // query string, account identifier or abstract is used as a storage key.
  const normalized = title => title.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
  const articleURL = value => {
    try {
      const u = new URL(value);
      if (!["https:", "http:"].includes(u.protocol) || u.username || u.password || u.port) return "";
      const h = u.hostname, path = u.pathname;
      if (h === "scholar.google.com" && path === "/citations") {
        const id = u.searchParams.get("citation_for_view");
        if (id && /^[\w-]+:[\w-]+$/.test(id)) return "https://scholar.google.com/citations?view_op=view_citation&user=" +
          id.split(":")[0] + "&citation_for_view=" + id;
      }
      const trusted =
        (/^(?:www\.)?arxiv\.org$/.test(h) && /^\/(?:abs|html|pdf)\/[\w.-]+(?:\/[\w.-]+)?$/.test(path)) ||
        (h === "dl.acm.org" && /^\/doi\/(?:(?:abs|full|pdf|epdf)\/)?10\.\d+\/[^/]+/.test(path)) ||
        (h === "ieeexplore.ieee.org" && /^\/(?:abstract\/)?document\/\d+\/?$/.test(path)) ||
        (/^dblp\.(?:org|uni-trier\.de)$/.test(h) && /^\/rec\/[^/]+\/[^/]+/.test(path)) ||
        (h === "doi.org" && /^\/10\.\d+\/[^/]+/.test(path));
      return trusted ? "https://" + h + path.replace(/^\/(?:html|pdf)\//, "/abs/").replace(/\.pdf$/, "") : "";
    } catch { return ""; }
  };
  const keyFor = paper => {
    const url = articleURL(paper.url);
    // Distinguish equal titles with stable paper links. The fallback is
    // site-scoped so an incomplete record never absorbs a different site's notes.
    if (!url) return location.hostname + "/" + normalized(paper.title).slice(0, 500);
    return url
      .replace(/^https:\/\/dl\.acm\.org\/doi\/(?:(?:abs|full|pdf|epdf)\/)?/, "https://doi.org/")
      .replace(/^https:\/\/ieeexplore\.ieee\.org\/(?:abstract\/)?document\/(\d+)\/?$/, "https://ieeexplore.ieee.org/document/$1")
      .replace(/^https:\/\/dblp\.(?:org|uni-trier\.de)\/rec\/(.+?)(?:\.html)?$/, "https://dblp.org/rec/$1")
      .replace(/^https:\/\/www\.arxiv\.org\//, "https://arxiv.org/");
  };
  const dueDate = saved => {
    const d = new Date(saved);
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + 6);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return d.getTime();
  };
  const score = n => Number.isInteger(n) && n >= 1 && n <= 5;
  const clean = (s, limit) => String(s || "").trim().slice(0, limit);
  const writing = new Set();
  const first = async (paper, review) => {
    const id = keyFor(paper);
    if (writing.has(id)) throw Error(t("Saving this paper…", "正在保存这篇论文…"));
    writing.add(id);
    try {
      // Web Locks serialize saves across same-origin tabs. A single lock
      // name avoids disclosing a paper title in the site's lock manager.
      const save = () => persistFirst(id, paper, review);
      return await (globalThis.navigator?.locks?.request
        ? navigator.locks.request("blind-scholar-initial", save) : save());
    } finally {
      writing.delete(id);
    }
  };
  const persistFirst = async (id, paper, review) => {
    if (await get(id)) throw Error(t("Already saved. Reopen this paper.", "已有初评，请重新打开这篇论文。"));
    if (!score(review.score) || !paper.title) throw Error(t("Choose a rating first.", "请先选择评分。"));
    const saved = Date.now();
    const entry = {
      id, title: clean(paper.title, 500), url: articleURL(paper.url), saved, due: dueDate(saved),
      score: review.score, note: clean(review.note, 2000), field: clean(review.field, 60),
      ai: score(review.ai) ? review.ai : null, source: clean(paper.source, 2500),
      rank: clean(paper.rank, 120), follow: null
    };
    await write(prefix + id, entry);
    return entry;
  };
  const revisit = async (id, follow) => {
    const entry = await get(id);
    if (!entry || !score(follow.score)) throw Error(t("Reopen this entry and choose a rating.", "请重新打开记录并选择评分。"));
    const updated = { ...entry, follow: {
      saved: Date.now(), score: follow.score, note: clean(follow.note, 2000), influenced: !!follow.influenced
    }};
    await write(prefix + id, updated);
    return updated;
  };
  // A script manager may only notify other tabs. Deliver local choices
  // immediately, while retaining notifications from other pages.
  const preference = (key, fallback, choices) => {
    const normalize = value => choices.includes(value) ? value : fallback;
    const subscribers = new Set();
    const notify = value => {
      const choice = normalize(value);
      for (const cb of subscribers) cb(choice);
    };
    const listen = cb => {
      const first = !subscribers.size;
      subscribers.add(cb);
      if (!first) return;
      if (gm) {
        if (typeof GM_addValueChangeListener === "function") GM_addValueChangeListener(key, (_k, _v, v, remote) => {
          if (remote) notify(v);
        });
      } else api.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && changes[key]) notify(changes[key].newValue);
      });
    };
    const set = async value => {
      const choice = normalize(value);
      await write(key, choice);
      if (gm) notify(choice);
    };
    return { get: async () => normalize(await read(key, fallback)), set, listen };
  };
  const mode = preference("venue.mode", "rank", ["rank", "blind", "off"]);
  const theme = preference("venue.theme", "system", ["system", "light", "dark"]);
  const stats = (items, now = Date.now()) => {
    const mean = values => values.length ? (values.reduce((a, b) => a + b, 0) / values.length).toFixed(1) : "–";
    const reviewed = items.filter(r => r.follow);
    const fields = new Map(), ranks = new Map();
    const add = (map, name, entry) => {
      if (!name) return;
      if (!map.has(name)) map.set(name, []);
      map.get(name).push(entry);
    };
    for (const row of items) {
      add(fields, row.field, row);
      add(ranks, row.rank, row);
    }
    const summary = map => Array.from(map, ([key, group]) => ({
      key, count: group.length, average: mean(group.map(r => r.score)),
      change: mean(group.filter(r => r.follow).map(r => r.follow.score - r.score))
    })).sort((a,b) => b.count - a.count);
    const comparison = reviewed.filter(e => e.ai && e.ai !== e.score);
    const distance = (e, k) => Math.abs(e.follow.score - e[k]);
    return {
      due: items.filter(e => !e.follow && e.due <= now).length,
      reviewed: reviewed.length, impact: reviewed.filter(e => e.follow.influenced).length,
      mean: mean(items.map(e => e.score)), fields: summary(fields), ranks: summary(ranks),
      compared: comparison.length, closer: comparison.filter(e => distance(e,"score") < distance(e,"ai")).length,
      aiCloser: comparison.filter(e => distance(e,"ai") < distance(e,"score")).length
    };
  };
  globalThis.BlindModel = Object.freeze({ gm, api, zh, t,
    mode: mode.get, setMode: mode.set, listen: mode.listen,
    theme: theme.get, setTheme: theme.set, listenTheme: theme.listen,
    keyFor, articleURL, dueDate, all, get, first, revisit, remove, stats });
})();
