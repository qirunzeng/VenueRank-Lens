(() => {
  "use strict";

  const ccfCatalog = globalThis.CCFLensCatalog?.entries ?? [];
  const coreCatalog = globalThis.CORELensCatalog?.entries ?? [];
  const thCatalog = globalThis.THCPLLensCatalog?.entries ?? [];
  const nameIndex = new Map();
  const abbreviationIndex = new Map();
  const coreNameIndex = new Map();
  const coreAbbreviationIndex = new Map();
  const thNameIndex = new Map();
  const thAbbreviationIndex = new Map();
  const abbreviationAliases = new Map([
    ["sigkdd", ["kdd"]]
  ]);
  const venueAliases = new Map([
    ["advances in neural information processing systems", "neurips"],
    ["acm on measurement and analysis of computing systems", "sigmetrics"],
    ["conference on computer vision and pattern recognition", "cvpr"],
    ["international conference on computer vision", "iccv"],
    ["international conference on data mining", "icdm"],
    ["acm international conference on information and knowledge management", "cikm"],
    ["acm sigkdd conference on knowledge discovery and data mining", "sigkdd"],
    ["international symposium on theory algorithmic foundations and protocol design for mobile networks and mobile computing", "mobihoc"],
    ["annual ieee international conference on sensing communication and networking", "secon"]
  ]);

  const canonicalName = (value) => String(value ?? "")
    .normalize("NFKC")
    .toLocaleLowerCase("en")
    .replace(/[’‘]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/\b(19|20)\d{2}\b/g, " ")
    .replace(/\b(proceedings|proc\.?|volume|vol\.?|conference paper|journal article)\b/g, " ")
    .replace(/\btrans\b/g, "transactions")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");

  const canonicalAbbreviation = (value) => canonicalName(value).replace(/[^a-z0-9]/g, "");

  const addToIndex = (index, key, entry) => {
    if (!key) return;
    const matches = index.get(key) ?? [];
    matches.push(entry);
    index.set(key, matches);
  };

  const indexCatalog = (catalog, names, abbreviations, includeAliases = false) => {
    for (const entry of catalog) {
      addToIndex(names, canonicalName(entry.name), entry);
      const nameWithoutHistory = entry.name
        .replace(/\s*\((?:was|previously|formerly|merged|amalgamation|changed|duplicate)\b.*$/iu, "")
        .trim();
      if (nameWithoutHistory !== entry.name) {
        addToIndex(names, canonicalName(nameWithoutHistory), entry);
      }

      const primaryAbbreviation = entry.abbreviation.replace(/[（(].*$/u, "").trim();
      const candidates = [primaryAbbreviation];
      const previousName = entry.abbreviation.match(/(?:原|formerly)\s*([^）)]+)/i)?.[1];
      if (previousName) candidates.push(previousName);
      for (const abbreviation of candidates) {
        const key = canonicalAbbreviation(abbreviation);
        addToIndex(abbreviations, key, entry);
        if (!includeAliases) continue;
        for (const alias of abbreviationAliases.get(key) ?? []) {
          addToIndex(abbreviations, alias, entry);
        }
      }
    }
  };

  indexCatalog(ccfCatalog, nameIndex, abbreviationIndex, true);
  indexCatalog(coreCatalog, coreNameIndex, coreAbbreviationIndex);
  indexCatalog(thCatalog, thNameIndex, thAbbreviationIndex, true);

  const selectorsByHost = {
    "scholar.google.com": [".gs_ri .gs_a", ".gsc_a_t .gs_gray + .gs_gray"],
    "ieeexplore.ieee.org": [".description > a[href*='/xpl/']"],
    "dblp.org": ["cite a span[itemprop='isPartOf'] > span[itemprop='name']"],
    "dblp.uni-trier.de": ["cite a span[itemprop='isPartOf'] > span[itemprop='name']"],
    "dl.acm.org": [".issue-item__detail .epub-section__title", ".source > span:nth-child(2)"]
  };

  const unique = (entries) => [...new Map(entries.map((entry) => [
    `${entry.id ?? ""}|${entry.rank}|${entry.kind}|${entry.domain ?? ""}|${entry.name}`,
    entry
  ])).values()];

  const cleanVenue = (text) => text
    .normalize("NFKC")
    .replace(/^[\s.…·]+|[\s.…·]+$/gu, "")
    .replace(/^(?:19|20)\d{2}\s+/u, "")
    .replace(/[,;]\s*(?:19|20)\d{2}\s*(?:[,;].*)?$/u, "")
    .replace(/\s+\d+\s*(?:\(\d+\))?\s*,\s*\d+(?:\s*[-–—]\s*\d+)?\s*$/u, "")
    .replace(/,\s*\d+(?:\s*[-–—]\s*\d+)?\s*$/u, "")
    .trim();

  const isSecondaryTrack = (text) =>
    /\b(?:findings?|workshops?|short\s+papers?|demos?|technical\s+briefs?|summar(?:y|ies))\b|\bcompanion\s+proceedings\b/iu.test(text);

  const venueName = (text) => canonicalName(text)
    .replace(/^(?:of|in) the\s+/u, "")
    .replace(/^(?:\d+(?:st|nd|rd|th)|twenty third)\s+/u, "")
    .replace(/^ieee(?: cvf)?\s+/u, "");

  const aliasMatches = (key, abbreviations) => unique(
    (abbreviations.get(key) ?? []).filter((entry) => entry.kind === "conference")
  );

  const findMatchesIn = (rawText, names, abbreviations) => {
    const raw = String(rawText ?? "");
    const candidate = cleanVenue(raw);
    const withoutQualifier = candidate.replace(/\s*\([^()]+\)\s*$/u, "").trim();
    const exact = names.get(canonicalName(raw)) ?? names.get(canonicalName(candidate));
    if (exact?.length) return unique(exact);

    // An acronym in parentheses is evidence only when the preceding name
    // also identifies that venue. A different track can reuse its acronym.
    const exactStem = names.get(canonicalName(withoutQualifier));
    if (exactStem?.length && withoutQualifier !== candidate) {
      const suffix = candidate.slice(withoutQualifier.length);
      if (!isSecondaryTrack(suffix)) {
        const suffixMatches = abbreviations.get(canonicalAbbreviation(suffix)) ?? [];
        const corroborated = exactStem.filter((entry) => suffixMatches.includes(entry));
        if (corroborated.length) return unique(corroborated);
      }
    }

    if (isSecondaryTrack(raw)) return [];
    const alias = venueAliases.get(venueName(withoutQualifier));
    if (alias) return aliasMatches(alias, abbreviations);

    const abbreviation = canonicalAbbreviation(candidate);
    return unique(abbreviations.get(abbreviation) ??
      abbreviations.get(abbreviation.replace(/\d+$/g, "")) ?? []);
  };

  const findMatches = (rawText) => findMatchesIn(rawText, nameIndex, abbreviationIndex);
  const findCoreMatches = (rawText) => findMatchesIn(rawText, coreNameIndex, coreAbbreviationIndex);
  const findThMatches = (rawText) => findMatchesIn(rawText, thNameIndex, thAbbreviationIndex);

  const findScholarMatchesIn = (rawText, catalog, names, abbreviations) => {
    const parts = String(rawText ?? "").split(/\s+[-–—]\s+/u);
    const venueParts = parts.length >= 3 ? parts.slice(1, -1) : [rawText];

    for (const venuePart of venueParts) {
      const rawCandidate = String(venuePart ?? "")
        .replace(/^[\s.…·]+|[\s.…·]+$/gu, "")
        .trim();
      if (!rawCandidate) continue;

      const exact = findMatchesIn(venuePart, names, abbreviations);
      if (exact.length) return exact;
      if (isSecondaryTrack(rawCandidate)) continue;

      const qualified = rawCandidate.replace(
        /\s*\(\s*(?:long paper|spotlight|highlight)\s*\)/iu, ""
      ).replace(/^ACM\s+/u, "");
      if (qualified !== rawCandidate) {
        const matches = findMatchesIn(qualified, names, abbreviations);
        if (matches.length) return matches;
      }

      if (!/(?:…|\.\.\.)/u.test(venuePart)) continue;
      const normalized = venueName(cleanVenue(rawCandidate));
      if (normalized.length < 20 || normalized.split(" ").length < 3) continue;

      const isPrefix = (name) => name === normalized || name.startsWith(normalized + " ");
      const aliasEntries = [...venueAliases]
        .filter(([name]) => isPrefix(name))
        .flatMap(([, key]) => aliasMatches(key, abbreviations));
      const partial = unique([
        ...catalog.filter((entry) => isPrefix(venueName(entry.name))),
        ...aliasEntries
      ]);
      const distinctNames = new Set(partial.map((entry) => venueName(entry.name)));
      if (distinctNames.size === 1) return partial;
    }
    return [];
  };

  const findScholarMatches = (rawText) => findScholarMatchesIn(
    rawText, ccfCatalog, nameIndex, abbreviationIndex
  );
  const findCoreScholarMatches = (rawText) => findScholarMatchesIn(
    rawText, coreCatalog, coreNameIndex, coreAbbreviationIndex
  );
  const findThScholarMatches = (rawText) => findScholarMatchesIn(
    rawText, thCatalog, thNameIndex, thAbbreviationIndex
  );

  const findRankings = (rawText, scholar = false) => ({
    ccf: scholar ? findScholarMatches(rawText) : findMatches(rawText),
    core: scholar ? findCoreScholarMatches(rawText) : findCoreMatches(rawText),
    th: scholar ? findThScholarMatches(rawText) : findThMatches(rawText)
  });

  if (globalThis.__CCF_LENS_TEST__) {
    globalThis.__CCF_LENS_API__ = Object.freeze({
      canonicalName,
      canonicalAbbreviation,
      findMatches,
      findScholarMatches,
      findCoreMatches,
      findCoreScholarMatches,
      findThMatches,
      findThScholarMatches,
      findRankings
    });
  }

  const rankOrder = new Map([
    ["A*", 0], ["A", 1], ["B", 2], ["Australasian B", 3],
    ["C", 4], ["Australasian C", 5]
  ]);
  const coreRankLabel = (rank) => rank
    .replace("Australasian B", "B (AU)")
    .replace("Australasian C", "C (AU)");
  const coreRankClass = (rank) => rank
    .replace("A*", "a-star")
    .replace("Australasian ", "au-")
    .toLowerCase();

  const renderBadges = (rankings) => {
    const groups = [
      {
        source: "ccf",
        label: "CCF",
        matches: rankings.ccf,
        rankLabel: (rank) => rank,
        rankClass: (rank) => rank.toLowerCase(),
        title: (entry) => `${entry.name} · ${entry.domain} · CCF 2026 ${entry.rank}`
      },
      {
        source: "core",
        label: "CORE",
        matches: rankings.core,
        rankLabel: coreRankLabel,
        rankClass: coreRankClass,
        title: (entry) => `${entry.name} · ICORE 2026 · ${entry.rank}`
      },
      {
        source: "th",
        label: "TH-CPL",
        matches: rankings.th,
        rankLabel: (rank) => rank,
        rankClass: (rank) => rank.toLowerCase(),
        title: (entry) => `${entry.name} · ${entry.domain} · TH-CPL 2019 ${entry.rank}`
      }
    ];

    const matchedGroups = groups.filter((group) => group.matches.length);
    if (!matchedGroups.length) return null;

    const details = document.createElement("details");
    details.className = "ccf-lens-details";
    const summary = document.createElement("summary");
    summary.className = "ccf-lens-summary";
    const list = document.createElement("ul");
    list.className = "ccf-lens-rank-list";
    for (const group of matchedGroups) {
      const ranks = [...new Set(group.matches.map((entry) => entry.rank))]
        .sort((left, right) => (rankOrder.get(left) ?? 99) - (rankOrder.get(right) ?? 99));
      const badge = document.createElement("span");
      badge.className = [
        "ccf-lens-badge",
        `ccf-lens-source-${group.source}`,
        `ccf-lens-${group.source}-rank-${group.rankClass(ranks[0])}`
      ].join(" ");
      badge.textContent = `${group.label} ${ranks.map(group.rankLabel).join("/")}`;
      summary.append(badge);
      for (const entry of group.matches) {
        const item = document.createElement("li");
        item.textContent = group.title(entry);
        list.append(item);
      }
    }
    const chevron = document.createElement("span");
    chevron.className = "ccf-lens-chevron";
    chevron.setAttribute("aria-hidden", "true");
    summary.append(chevron);
    details.append(summary, list);
    return details;
  };

  const venueDisplays = new Map();
  const selectors = selectorsByHost[location.hostname] ?? [];
  const scan = () => {
    let venues = 0;
    let matched = 0;
    if (!selectors.length) return { venues, matched };

    const elements = new Set(document.querySelectorAll(selectors.join(",")));
    for (const [element, display] of venueDisplays) {
      if (elements.has(element)) continue;
      display.badges?.remove();
      venueDisplays.delete(element);
    }

    for (const element of elements) {
      const text = element.textContent?.trim() ?? "";
      const anchor = element.closest("a, button, summary, [role='link'], [role='button']") ?? element;
      let display = venueDisplays.get(element);
      if (display?.text !== text) {
        display?.badges?.remove();
        const rankings = text ? findRankings(text, location.hostname === "scholar.google.com") : null;
        display = { text, badges: rankings ? renderBadges(rankings) : null };
        venueDisplays.set(element, display);
      }
      if (text) venues++;
      if (!display.badges) continue;
      if (display.anchor !== anchor || !display.badges.isConnected ||
          display.badges.parentElement !== anchor.parentElement) {
        anchor.after(display.badges);
        display.anchor = anchor;
      }
      matched++;
    }
    return { venues, matched };
  };

  let scanQueued = false;
  const queueScan = () => {
    if (scanQueued) return;
    scanQueued = true;
    requestAnimationFrame(() => {
      scanQueued = false;
      scan();
    });
  };

  const runtime = (globalThis.browser ?? globalThis.chrome)?.runtime;
  runtime?.onMessage?.addListener((message, sender, reply) => {
    if (message?.type === "venuerank:page-status" && sender.id === runtime.id) {
      reply(scan());
    }
  });

  scan();
  new MutationObserver(queueScan).observe(document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true
  });
})();
