(() => {
  "use strict";

  const dblp = {
    fields: "cite a [itemprop='isPartOf'] > [itemprop='name'], cite a[itemprop='isPartOf'] > [itemprop='name']",
    record: "cite"
  };
  const selectorsByHost = {
    "scholar.google.com": {
      fields: ".gs_ri .gs_a, .gsc_a_t .gs_gray + .gs_gray, #gsc_oci_table .gsc_oci_field + .gsc_oci_value",
      record: ".gs_ri, .gsc_a_tr, #gsc_oci_table"
    },
    "ieeexplore.ieee.org": {
      fields: ".description a[href*='/xpl/']",
      record: "xpl-results-item, .List-results-items, .description",
      detailPage: /^\/(?:abstract\/)?document\//,
      detailFields: "a[href*='/xpl/']"
    },
    "dblp.org": dblp,
    "dblp.uni-trier.de": dblp,
    "dl.acm.org": {
      fields: ".issue-item__detail .epub-section__title, .source > span:nth-child(2), " +
        ".issue-item__detail a[href*='/journal/'], a[href*='/doi/proceedings/']",
      record: ".issue-item, .search__item, .issue-item-container, .toc__item",
      detailPage: /^\/doi\//,
      detailFields: ".epub-section__title, .publication-header__title a, .article__pub a[href*='/journal/']"
    }
  };

  const catalogs = {
    ccf: globalThis.CCFLensCatalog?.entries ?? [],
    core: globalThis.CORELensCatalog?.entries ?? [],
    th: globalThis.THCPLLensCatalog?.entries ?? []
  };

  const canonicalName = (value) => String(value ?? "")
    .normalize("NFKC")
    .toLocaleLowerCase("en")
    .replace(/\b(?:19|20)\d{2}\b/g, " ")
    .replace(/\b(?:conference paper|journal article)\b/g, " ")
    .replace(/\btrans\b/g, "transactions")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim().replace(/\s+/g, " ");

  // Do not strip arbitrary digits, volume numbers, or words like "Proc."
  // from an acronym. "ACL (2)" and "IEEE" have very different meanings.
  const canonicalAbbreviation = (value) => canonicalName(value).replace(/[^\p{L}\p{N}]/gu, "");
  const primary = (entry) => entry.abbreviation.replace(/[（(].*$/u, "").trim();
  const withoutHistory = (value) => value.replace(
    /\s*[（(](?:(?:was|previously|formerly|merged|amalgamation|changed|duplicate)\b|原).*$/iu, ""
  ).trim();
  // PMLR and Scholar spell out editions, sometimes with a hyphen. The
  // canonical name already folds that hyphen into a space. Strip only a
  // leading ordinal so that the remaining venue still has to match.
  const edition = new RegExp("^(?:the )?((?:ieee cvf|ieee acm|acm ieee|acm sig[a-z]+|ieee|acm) )?(?:" + [
    String.raw`\d+(?:st|nd|rd|th)`,
    "(?:(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety) )?" +
      "(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)",
    "tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth",
    "twentieth|thirtieth|fortieth|fiftieth|sixtieth|seventieth|eightieth|ninetieth"
  ].join("|") + ") ", "u");
  const proceedingsName = (key) => key
    .replace(/^(?:proceedings|proc) (?:of )?(?:the )?/u, "")
    .replace(/^(?:of|in) the /u, "")
    .replace(edition, "$1");

  // Compare whole names after bibliographic normalization. Retain all
  // colliding IDs instead of picking the first catalog to contain a name.
  const variantKey = key => proceedingsName(key)
    .replace(/^the /u, "").replace(/^annual /u, "");

  const names = new Map();
  const variants = new Map();
  const abbreviations = new Map();
  const venues = new Map();
  const paths = new Map();
  const prefixes = new Map();

  const add = (index, key, id) => {
    if (!key) return;
    if (!index.has(key)) index.set(key, new Set());
    index.get(key).add(id);
  };

  // Names and short forms from all three catalogs point to the same venue
  // before any ranking is read. Keep homonyms separate, including within a kind.
  const equivalentKeys = new Map([
    ["ieeesse", "sse"], ["usenixatc", "acmsigopsatc"], ["eg", "eurographics"],
    ["sigkdd", "kdd"], ["tomccap", "tomm"], ["acmwisec", "wisec"],
    ["ieeebigdata", "bigdata"], ["ieeecloud", "cloud"], ["speechcom", "specom"],
    ["expertsystappl", "eswa"], ["itcsics", "itcs"],
    ["usenix", "acmsigopsatc"], ["jstrategicinfsys", "jsis"],
    ["computer speech language", "computer speech and language"]
  ]);
  const identity = (entry) => {
    const key = canonicalAbbreviation(primary(entry));
    const name = canonicalName(withoutHistory(entry.name));
    if (key === "fse" || key === "fseesec") {
      return name.includes("fast software encryption") ? "fse-crypto" : "fse-software";
    }
    if (["cc", "sec", "isc", "gi", "ace", "iccsa", "icec", "ie"].includes(key)) {
      return name;
    }
    return equivalentKeys.get(key || name) || key || name;
  };

  const dblpPath = (href) => String(href ?? "").match(
    /^(?:https?:\/\/(?:www\.)?dblp\.(?:org|uni-trier\.de))?\/(?:db|rec)\/((?:conf|journals)\/[\w.-]+)(?:\/|$)/iu
  )?.[1].toLowerCase();

  const addName = (value, id) => {
    const name = canonicalName(value);
    add(names, name, id);
    const variant = variantKey(name);
    if (variant.length >= 12) add(variants, variant, id);
    const tokens = variant.split(" ");
    // Register whole-word prefixes once. An ambiguous prefix stays ambiguous
    // even if a particular ranking happens to list only one of the venues.
    for (let i = 3; i <= tokens.length; i++) {
      const prefix = tokens.slice(0, i).join(" ");
      if (prefix.length >= 20) add(prefixes, prefix, id);
    }
  };

  const idsByName = new Map();
  for (const entries of Object.values(catalogs)) {
    for (const entry of entries) {
      if (!primary(entry)) continue;
      const name = entry.kind + ":" + canonicalName(entry.name);
      if (!idsByName.has(name)) idsByName.set(name, identity(entry));
    }
  }
  for (const [source, entries] of Object.entries(catalogs)) {
    for (const entry of entries) {
      const key = idsByName.get(entry.kind + ":" + canonicalName(entry.name)) || identity(entry);
      const id = entry.kind + ":" + key;
      if (!venues.has(id)) venues.set(id, { ccf: [], core: [], th: [] });
      venues.get(id)[source].push(entry);
      addName(entry.name, id);
      const base = withoutHistory(entry.name);
      if (base !== entry.name) addName(base, id);
      add(abbreviations, canonicalAbbreviation(primary(entry)), id);
      const former = entry.abbreviation.match(/(?:原|formerly|was)\s*([^）)]+)/i)?.[1];
      if (former) add(abbreviations, canonicalAbbreviation(former), id);
      if (source === "ccf") add(paths, dblpPath(entry.url), id);
    }
  }

  // Only verified alternatives. A parenthesized acronym alone cannot establish
  // that an unfamiliar proceedings title belongs to a main conference.
  const alternativeNames = {
    "conference:colt": ["Annual Conference on Learning Theory", "Conference on Computational Learning Theory"],
    "conference:cvpr": [
      "Computer Vision and Pattern Recognition",
      "Conference on Computer Vision and Pattern Recognition",
      "IEEE/CVF Conference on Computer Vision and Pattern Recognition",
      "IEEE Computer Society Conference on Computer Vision and Pattern Recognition"
    ],
    "conference:iccv": ["IEEE/CVF International Conference on Computer Vision"],
    "conference:infocom": ["IEEE INFOCOM - IEEE Conference on Computer Communications"],
    "conference:neurips": ["Neural Information Processing Systems", "Advances in Neural Information Processing Systems"],
    "conference:chi": ["CHI Conference on Human Factors in Computing Systems", "ACM CHI Conference on Human Factors in Computing Systems",
      "SIGCHI Conference on Human Factors in Computing Systems"],
    "conference:cikm": ["ACM Conference on Information and Knowledge Management"],
    "conference:sensys": ["International Conference on Embedded Networked Sensor Systems"],
    "conference:hpdc": ["IEEE International Symposium on High Performance Distributed Computing"],
    "conference:siggraph": ["ACM SIGGRAPH Conference Papers", "ACM SIGGRAPH Papers", "ACM SIGGRAPH Conference Proceedings"],
    "conference:siggrapha": ["SIGGRAPH Asia Conference", "SIGGRAPH Asia Conference Papers"],
    "conference:asplos": ["ACM International Conference on Architectural Support for Programming Languages and Operating Systems"],
    "conference:ipdps": ["IEEE International Symposium on Parallel and Distributed Processing"],
    "conference:hotnets": ["ACM Workshop on Hot Topics in Networks"],
    "conference:hotstorage": ["USENIX Workshop on Hot Topics in Storage and File Systems"],
    "conference:imc": ["ACM SIGCOMM Conference on Internet Measurement"],
    "conference:ndss": ["Network & Distributed System Security Symposium"],
    "conference:ec": ["ACM Conference on Electronic Commerce"],
    "conference:fc": ["International Conference on Financial Cryptography and Data Security"],
    "conference:acmsigopsatc": ["USENIX ATC, General Track"],
    "conference:www": ["The ACM Web Conference", "ACM Web Conference", "International Conference on World Wide Web"],
    "conference:sigmod": [
      "ACM SIGMOD International Conference on Management of Data",
      "ACM International Conference on Management of Data", "International Conference on Management of Data"
    ],
    "conference:pods": ["ACM SIGACT-SIGMOD-SIGART Symposium on Principles of Database Systems",
      "ACM SIGMOD-SIGACT-SIGART Symposium on Principles of Database Systems"],
    "conference:sigcomm": ["ACM SIGCOMM Conference", "ACM SIGCOMM Conference on Data Communication",
      "ACM SIGCOMM Conference on SIGCOMM", "Conference of the ACM Special Interest Group on Data Communication"],
    "conference:ccs": ["ACM SIGSAC Conference on Computer and Communications Security"],
    "conference:nsdi": ["USENIX Symposium on Networked Systems Design and Implementation",
      "Symposium on Networked Systems Design and Implementation"],
    "conference:mobicom": ["International Conference on Mobile Computing and Networking"],
    "conference:icfp": ["ACM SIGPLAN International Conference on Functional Programming"],
    "conference:icse": ["IEEE/ACM International Conference on Software Engineering", "ACM/IEEE International Conference on Software Engineering"],
    "conference:ase": ["IEEE/ACM International Conference on Automated Software Engineering", "ACM/IEEE International Conference on Automated Software Engineering"],
    "conference:fse-software": ["ACM Joint Meeting on European Software Engineering Conference and Symposium on the Foundations of Software Engineering",
      "ACM Joint European Software Engineering Conference and Symposium on the Foundations of Software Engineering",
      "Joint Meeting on Foundations of Software Engineering", "ACM SIGSOFT International Symposium on Foundations of Software Engineering"],
    "conference:msr": ["International Conference on Mining Software Repositories"],
    "conference:rss": ["Robotics: Science and Systems"],
    "conference:naacl": ["Conference of the North American Chapter of the Association for Computational Linguistics"],
    "conference:focs": ["Symposium on Foundations of Computer Science"],
    "conference:secon": ["Annual IEEE International Conference on Sensing Communication and Networking"],
    "conference:sigmetrics": ["Proceedings of the ACM on Measurement and Analysis of Computing Systems"],
    "conference:kdd": ["ACM SIGKDD International Conference on Knowledge Discovery and Data Mining"],
    "conference:models": ["ACM/IEEE International Conference on Model Driven Engineering Languages and Systems"],
    "journal:tpami": ["IEEE Trans. Pattern Anal. Mach. Intell."],
    "journal:tip": ["IEEE Trans. Image Process."],
    "journal:ijcv": ["Int. J. Comput. Vis."],
    "journal:jmlr": ["J. Mach. Learn. Res."],
    "journal:tnnls": ["IEEE Trans. Neural Networks Learn. Syst."],
    "journal:tkde": ["IEEE Trans. Knowl. Data Eng."],
    "journal:tse": ["IEEE Trans. Software Eng.", "IEEE Trans. Softw. Eng."],
    "journal:tog": ["ACM Trans. Graph."],
    "journal:tvcg": ["IEEE Trans. Vis. Comput. Graph."],
    "journal:tifs": ["IEEE Trans. Inf. Forensics Secur."],
    "journal:tmm": ["IEEE Trans. Multim."]
  };
  for (const [id, aliases] of Object.entries(alternativeNames)) {
    if (venues.has(id)) for (const name of aliases) addName(name, id);
  }
  add(abbreviations, "nips", "conference:neurips");
  add(abbreviations, "esecfse", "conference:fse-software");

  const cleanVenue = (text) => text.normalize("NFKC")
    .replace(/[−–—]/gu, "-")
    .replace(/^[\s.…·]+|[\s.…·]+$/gu, "")
    .replace(/^(?:19|20)\d{2}\s+/u, "")
    // Scholar appends a mobile-only year even after a truncation mark.
    // Strip numeric tails only. A textual suffix can designate another track.
    .replace(/[,;]\s*(?:19|20)\d{2}$/u, "")
    .replace(/[,;]\s*(?:19|20)\d{2}(?=,\s*\d+(?:\s*-\s*\d+)?$)/u, "")
    .replace(/\s+\d+\s*(?:\(\d+(?:\s*-\s*\d+)?\))?\s*,\s*\d+(?:\s*-\s*\d+)?$/u, "")
    .replace(/\s*(?:…|\.{3})$/u, "")
    .replace(/,\s*(?:\d+:)?\d+(?:\s*-\s*(?:\d+:)?\d+)?\s*$/u, "")
    .replace(/\s*(?:…|\.{3})$/u, "")
    .replace(/\s*\(\s*(?:long paper|spotlight|highlight)\s*\)/iu, "")
    .replace(/\s+(?:19|20)\d{2}$/u, "")
    .trim();

  const isSecondaryTrack = (text) =>
    /\b(?:findings?|workshops?|short(?:[ -]+papers?)?|demos?|demonstrations?|technical[ -]+briefs?|summar(?:y|ies)|companion|extended abstracts?|student abstracts?|industry[ -]+track|tutorials?|cvprw|iccvw|chi ea)\b/iu.test(text);

  const excludedPublication = (href, path) => {
    const url = href.split(/[?#]/u)[0];
    if (path) {
      // DBLP uses conf/semweb for the Semantic Web conference. conf/iswc
      // is the separately organized Symposium on Wearable Computers.
      if (path === "conf/iswc") return true;
      if (path === "conf/acl" && /acl20\d{2}[-_]2\.html$/i.test(url)) return true;
      return /(?:short|findings|workshop|demo|companion)/i.test(url);
    }
    if (/^https?:\/\/(?:www\.)?aclanthology\.org\//i.test(url)) {
      return /[./-](?:short|findings|demo|industry|tutorials?|workshops?|srw)[./-]/i.test(url);
    }
    return /^https?:\/\/(?:openaccess\.thecvf\.com|(?:www\.)?cv-foundation\.org)\/(?:openaccess\/)?content[_/]?(?:cvpr|iccv|wacv)(?:_?20\d{2}w|w_?20\d{2})\//i.test(url);
  };

  const intersect = (a, b) => [...(a ?? [])].filter(id => b?.has(id));
  const named = (value) => {
    const key = canonicalName(value);
    const normalized = proceedingsName(key);
    return names.get(key) ?? names.get(normalized) ?? variants.get(variantKey(key)) ??
      names.get(normalized.replace(/^ieee(?: cvf)? /, ""));
  };
  // The catalog may only contain one continuation for boilerplate shared
  // with unlisted events. Do not treat those prefixes as evidence.
  const prefixMatches = (value) => {
    const prefix = variantKey(canonicalName(value));
    if (/(?:\badvances in|special interest group on|sigsoft international symposium on|symposium on empirical software)$/u.test(prefix)) return;
    return prefixes.get(prefix);
  };
  const eventCode = suffix => abbreviations.get(canonicalAbbreviation(suffix.replace(/(?:['’]|\s)\d{2}$/u, "")));

  const resolveText = (raw, scholar) => {
    if (/^ACL\s+(?:[2-9]|\d{2,3})\s*,/iu.test(raw)) return [];
    const candidate = cleanVenue(raw);
    const truncated = scholar && /(?:…|\.{3})/u.test(raw);
    // The visible text can be a complete name AND the beginning of a
    // different one. In that case the ellipsis invalidates exact matching.
    if (truncated && prefixMatches(candidate)?.size > 1) return [];
    if (scholar && /^(?:usenix|image)$/iu.test(candidate)) return [];
    // Check the complete input before removing bibliographic metadata.
    // "..., 2025, Short Papers" must not be reduced to the main venue.
    if (isSecondaryTrack(raw) && !isSecondaryTrack(candidate)) return [];
    const exact = names.get(canonicalName(raw)) ?? names.get(canonicalName(candidate)) ??
      names.get(proceedingsName(canonicalName(candidate)));
    if (exact) return [...exact];

    // Independently ranked workshops are allowed by exact name, including
    // a corroborating acronym, before excluding secondary tracks.
    // Google Scholar can cut off a closing parenthesis or the two-digit
    // event year. Require the complete name AND a matching acronym.
    const qualified = candidate.match(/^(.+?)\s*\(([^()]+)\)$/u) ||
      (truncated && candidate.match(/^(.+?)\s*\(([^()]+)$/u));
    if (qualified) {
      const stem = canonicalName(qualified[1]);
      const ids = intersect(names.get(stem) ?? names.get(proceedingsName(stem)),
        eventCode(qualified[2]));
      if (ids.length) return ids;
    }
    if (isSecondaryTrack(raw)) return [];

    // Scholar profile rows can end inside a volume, issue or page range,
    // e.g. "… Systems 7 (3 …, 2023". Require a complete venue name before
    // the numeric suffix. Never turn short labels like "ACL 2" into a match.
    if (scholar) {
      // Some journals use e.g. 8 (OOPSLA2) as an issue. Never promote an
      // issue label, a preprint or an abbreviated title to a conference.
      const issue = candidate.match(/^(.+?)\s+\d{1,4}(?:\s*\((?:\d+(?:\s*-\s*\d+)?|[a-z][a-z0-9-]*)\))?$/iu);
      if (issue) {
        const journal = names.get(canonicalName(issue[1]));
        if (journal && [...journal].every(id => id.startsWith("journal:"))) return [...journal];
      }
      const volume = candidate.match(/^(.{20,}?)\s+\d{1,3}(?:\s*\(\d{1,3}\)?)?(?:,\s*\d+(?:[-–—]\d*)?)?\s*(?:\.{3}|…)?$/u);
      if (volume) {
        const full = named(volume[1]);
        if (full) return [...full];
      }
    }

    // ACM DL and Scholar can put a code/year before the proceedings name.
    const branded = candidate.match(/^([\w&/ .-]+?)(?:\s*['’]\d{2}|\s+(?:19|20)\d{2})\s*:\s*(.+)$/u);
    if (branded) {
      const label = abbreviations.get(canonicalAbbreviation(branded[1]));
      return intersect(named(branded[2]) ?? (truncated ? prefixMatches(branded[2]) : null), label);
    }

    const direct = named(candidate);
    if (direct) return [...direct];
    if (qualified) {
      const [, stem, suffix] = qualified;
      if (/^ICLR$/i.test(stem) && /^(?:poster|oral|spotlight)$/i.test(suffix)) return ["conference:iclr"];
      if (/^(?:ECCV|ACL)$/i.test(stem) && /^\d+$/.test(suffix)) {
        if (/^ACL$/i.test(stem) && suffix !== "1") return [];
        return [...(abbreviations.get(canonicalAbbreviation(stem)) ?? [])];
      }
      return intersect(named(stem), eventCode(suffix));
    }

    const short = canonicalAbbreviation(candidate.replace(/['’]\d{2}$/u, ""));
    const acronym = abbreviations.get(short) ??
      abbreviations.get(canonicalAbbreviation(candidate.replace(/^ACM\s+/iu, "")));
    if (acronym) return [...acronym];

    if (truncated) {
      const possible = prefixMatches(candidate);
      if (possible?.size === 1) return [...possible];
    }
    return [];
  };

  const resolve = (raw, scholar, { href = "" }) => {
    const path = dblpPath(href);
    if (excludedPublication(href, path)) return [];
    let text = raw;
    if (scholar && !names.has(proceedingsName(canonicalName(raw))) &&
        !names.has(canonicalName(cleanVenue(raw)))) {
      // A dash can also be part of an official venue name.
      const parts = raw.split(/\s+[-–—]\s+/u);
      if (parts.length >= 3) text = parts.slice(1, -1).join(" - ");
      if (parts.length === 2) text = parts[1];
    }
    // A track marker in any segment takes precedence over a partial match.
    if (isSecondaryTrack(raw) && !isSecondaryTrack(text)) return [];
    let ids = resolveText(text, scholar);
    const linked = paths.get(path);
    if (path) {
      const kind = path.startsWith("journals/") ? "journal:" : "conference:";
      if (ids.length) {
        ids = ids.filter(id => id.startsWith(kind));
        if (!ids.length) return [];
      }
      if (linked?.size === 1) {
        if (ids.length) return intersect(ids, linked);
        if (kind === "journal:" && text.trim() && !isSecondaryTrack(text)) return [...linked];
      }
    }
    if (!ids.length && scholar && !isSecondaryTrack(text) && /…|\.{3}/.test(text) &&
        /vision and pattern recognition/i.test(text) &&
        /^https?:\/\/(?:openaccess\.thecvf\.com|(?:www\.)?cv-foundation\.org)\/(?:openaccess\/)?content[_/]?cvpr_?20\d{2}\//i.test(href)) {
      return ["conference:cvpr"];
    }
    return ids;
  };

  const findRankings = (rawText, scholar = false, context = {}) => {
    const ids = resolve(String(rawText ?? "").trim(), scholar, context).filter(id => venues.has(id));
    const result = { ccf: [], core: [], th: [], ambiguous: ids.length > 1,
      truncated: scholar && /(?:…|\.{3})/u.test(rawText) };
    for (const id of ids) {
      for (const key of Object.keys(catalogs)) result[key].push(...venues.get(id)[key]);
    }
    return result;
  };

  const findMatches = (text) => findRankings(text).ccf;
  const findCoreMatches = (text) => findRankings(text).core;
  const findThMatches = (text) => findRankings(text).th;
  const findScholarMatches = (text) => findRankings(text, true).ccf;
  const findCoreScholarMatches = (text) => findRankings(text, true).core;
  const findThScholarMatches = (text) => findRankings(text, true).th;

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

  const language = (globalThis.browser ?? globalThis.chrome)?.i18n?.getUILanguage?.() ||
    globalThis.navigator?.language || "en";
  const chinese = /^zh(?:-|$)/i.test(language);
  const rankSources = [
    ["ccf", "CCF", "CCF 2026"],
    ["core", "CORE", "ICORE 2026"],
    ["th", "TH-CPL", "TH-CPL 2019"]
  ];
  const rankClass = (rank) => rank.replace("A*", "a-star").replace("Australasian ", "au-").toLowerCase();
  const rankLabel = (rank) => rank.replace(/^Australasian (.)$/, "$1 (AU)");
  let theme = "system";

  const renderBadges = (rankings) => {
    const groups = rankSources.filter(([source]) => rankings[source].length);
    if (!groups.length) return null;

    const details = document.createElement("details");
    details.className = "ccf-lens-details";
    details.setAttribute("data-venue-theme", theme);
    details.lang = chinese ? "zh-Hans" : "en";
    const summary = document.createElement("summary");
    summary.className = "ccf-lens-summary";
    const list = document.createElement("ul");
    list.className = "ccf-lens-rank-list";
    if (rankings.truncated) {
      const note = document.createElement("li");
      note.textContent = chinese ? "Scholar 省略了部分信息，请在论文详情中核对出处。" :
        "Scholar shortened this listing. Check the full venue in the paper details.";
      list.append(note);
    }
    const labels = [];
    const badge = (label, style) => {
      const span = document.createElement("span");
      span.className = "ccf-lens-badge " + style;
      span.textContent = label;
      summary.append(span);
      labels.push(label);
    };
    if (rankings.ambiguous) {
      badge(chinese ? "会刊待确认" : "Check venue", "ccf-lens-ambiguous");
    }
    for (const [source, label, edition] of groups) {
      const entries = rankings[source];
      if (!rankings.ambiguous) {
        const rank = entries[0].rank;
        badge(label + " " + rankLabel(rank),
          "ccf-lens-source-" + source + " ccf-lens-" + source + "-rank-" + rankClass(rank));
      }
      for (const entry of entries) {
        const item = document.createElement("li");
        const kind = entry.kind === "journal" ? (chinese ? "期刊" : "Journal") : (chinese ? "会议" : "Conference");
        item.textContent = [edition + " " + entry.rank, kind, primary(entry), entry.name, entry.domain]
          .filter(Boolean).join(" · ");
        list.append(item);
      }
    }
    const first = rankings[groups[0][0]][0];
    const subject = rankings.ambiguous ? "" : (primary(first) || first.name);
    summary.setAttribute("aria-label", [subject, ...labels].filter(Boolean).join(", "));
    const chevron = document.createElement("span");
    chevron.className = "ccf-lens-chevron";
    chevron.setAttribute("aria-hidden", "true");
    summary.append(chevron);
    details.append(summary, list);
    return details;
  };

  const venueDisplays = new Map();
  const site = selectorsByHost[location.hostname];
  if (!site) return;

  // The first storage read is asynchronous. Until it resolves, do not decorate
  // the page and keep early popup requests open for the actual mode.
  let enabled;
  const pendingReplies = [];
  const scholar = location.hostname === "scholar.google.com";
  const ieee = location.hostname === "ieeexplore.ieee.org";
  const excluded = [
    "[hidden]", "[aria-hidden='true']", "nav", "[role='navigation']", ".breadcrumb",
    "[role='doc-bibliography']", "[role='doc-biblioentry']", "#references", "#sec-ref",
    ".references", ".ref-list", ".ref-lbody", ".references__list", ".references-container",
    "xpl-references", "xpl-document-references", ".ccf-lens-details"
  ].join(", ");

  const visible = (element) => {
    if (element.closest(excluded)) return false;
    if (element.checkVisibility) return element.checkVisibility({ checkVisibilityCSS: true });
    return element.getClientRects().length > 0 && getComputedStyle(element).visibility === "visible";
  };

  const readVenue = (element, detail) => {
    if (!visible(element)) return null;
    const text = element.textContent.trim().replace(/\s+/gu, " ");
    if (!text) return null;

    const anchor = element.closest("a, button, summary, [role='link'], [role='button']") ?? element;
    const row = element.closest(site.record);
    // A standalone ACM result can have a selected wrapper AND a selected link.
    // Give both the same key even on pages without a full .issue-item card.
    const record = row ?? (detail ? document : element.closest(".issue-item__detail, .source")) ?? anchor;
    let link = element.closest("a[href]") ?? element.querySelector("a[href]");
    let yearText = link?.textContent ?? text;
    if (scholar) {
      if (element.classList.contains("gsc_oci_value")) {
        // Only the labeled publication field, never the article title or description.
        const label = element.previousElementSibling?.textContent.trim();
        if (!/^(?:conference|journal|publication|会议|期刊|出版物|會議)$/iu.test(label)) return null;
        link = document.querySelector("#gsc_oci_title_link");
      } else {
        link = row?.querySelector(".gs_rt a[href], a.gsc_a_at[href]") ??
          row?.closest(".gs_r")?.querySelector(".gs_or_ggsm a[href]");
        yearText = row?.querySelector(".gsc_a_y")?.textContent ?? text;
      }
    } else if (ieee && detail) {
      // The same /xpl/ URL can also appear in breadcrumbs and reference lists.
      const published = element.closest("[class*='publishedin' i], [class*='published-in' i]") ||
        [element.previousElementSibling, element.parentElement, element.parentElement?.previousElementSibling]
          .some(node => /^\s*Published\s+in\s*:/iu.test(node?.textContent ?? ""));
      if (!published) return null;
    } else if (location.hostname === "dl.acm.org") {
      // ACM also uses .source for citations. Keep it inside a result or article header.
      if (!row && element.matches(".source > span") && !element.closest(".article-header, .citation")) return null;
      if (element.closest(".article-body, .article__body, .recommendations")) return null;
    }
    const year = Number(yearText.match(/\b(?:19|20)\d{2}\b/u)?.[0]) || undefined;
    return { record, anchor, text, href: link?.href ?? "", year };
  };

  const collectVenues = () => {
    const detail = site.detailPage?.test(location.pathname);
    const fields = detail ? [site.fields, site.detailFields].join(", ") : site.fields;
    const records = new Map();
    for (const element of document.querySelectorAll(fields)) {
      const venue = readVenue(element, detail);
      if (!venue) continue;
      // One record may repeat a short code and a complete proceedings title.
      // Prefer the complete field, including any track qualifiers, even if unranked.
      const existing = records.get(venue.record);
      if (!existing || existing.text.length < venue.text.length) records.set(venue.record, venue);
    }
    return records;
  };

  const scan = () => {
    if (!enabled) return { venues: 0, matched: 0, ambiguous: 0, enabled: false };
    const records = collectVenues();
    let matched = 0;
    let ambiguous = 0;
    for (const [record, display] of venueDisplays) {
      if (records.has(record)) continue;
      display.badges?.remove();
      venueDisplays.delete(record);
    }

    for (const [record, { anchor, text, href, year }] of records) {
      let display = venueDisplays.get(record);
      if (display?.text !== text || display.href !== href || display.year !== year) {
        display?.badges?.remove();
        const rankings = findRankings(text, scholar, { href, year });
        display = { text, href, year, badges: renderBadges(rankings), ambiguous: rankings.ambiguous };
        venueDisplays.set(record, display);
      }
      if (!display.badges) continue;
      // If both controls use the same anchor, the blind-review trigger gets
      // the first position. Neither observer should keep moving the other.
      const after = anchor.nextSibling?.matches?.("[data-blind-scholar='paper']") ? anchor.nextSibling : anchor;
      if (after.nextSibling !== display.badges) after.after(display.badges);
      if (display.ambiguous) ambiguous++;
      else matched++;
    }
    // This scan covers all fields. Discard the mutations from our own writes.
    observer.takeRecords();
    return { venues: records.size, matched, ambiguous, enabled: true };
  };

  let frame = null;
  const queueScan = () => {
    if (!enabled || frame !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      scan();
    });
  };

  const runtime = (globalThis.browser ?? globalThis.chrome)?.runtime;
  runtime?.onMessage?.addListener((message, sender, reply) => {
    if (message?.type === "venuerank:page-status" && sender.id === runtime.id) {
      if (enabled === undefined) {
        pendingReplies.push(reply);
        return true;
      }
      reply(scan());
    }
  });

  const watched = [site.fields, site.detailFields, site.record].filter(Boolean).join(", ");
  const touchesVenue = (mutation) => {
    const target = mutation.target.nodeType === 1 ? mutation.target : mutation.target.parentElement;
    if (target?.closest(".ccf-lens-details")) return false;
    if (target?.closest(watched)) return true;
    if (mutation.type === "attributes") {
      // A formerly matching element may just have lost its class or href.
      return mutation.attributeName === "href" || venueDisplays.has(target) ||
        !!target?.querySelector(watched);
    }
    if (mutation.type !== "childList") return false;
    return [...mutation.addedNodes, ...mutation.removedNodes].some(node =>
      node.nodeType === 1 && (node.matches(watched) || node.matches(".ccf-lens-details") ||
        node.querySelector(watched) || venueDisplays.has(node))
    );
  };
  const observer = new MutationObserver((mutations) => {
    if (mutations.some(touchesVenue)) queueScan();
  });
  const applyMode = mode => {
    const active = mode === "rank" || mode === "blind";
    if (enabled === active) return;
    enabled = active;
    if (enabled) {
      // DBLP hides bare text in cite. Its venue link becomes measurable when
      // the blind reader adds data-bs-mask, even if that happens after us.
      const attributeFilter = ["href", "hidden", "aria-hidden", "class", "style", "itemprop"];
      if (site === dblp) attributeFilter.push("data-bs-mask", "data-bs-revealed", "data-bs-off");
      observer.observe(document, { childList: true, subtree: true, characterData: true, attributeFilter });
      globalThis.addEventListener("resize", queueScan);
    } else {
      observer.disconnect();
      globalThis.removeEventListener("resize", queueScan);
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      for (const display of venueDisplays.values()) display.badges?.remove();
      venueDisplays.clear();
    }
    const status = scan();
    for (const reply of pendingReplies.splice(0)) reply(status);
  };

  const model = globalThis.BlindModel;
  if (!model) {
    applyMode("rank");
    return;
  }
  if (model.theme && model.listenTheme) {
    // Preserve focus and disclosure state when the user changes appearance.
    const applyTheme = value => {
      theme = value === "dark" || value === "light" ? value : "system";
      for (const { badges } of venueDisplays.values()) {
        badges?.setAttribute("data-venue-theme", theme);
      }
    };
    let changed = false;
    model.listenTheme(value => {
      changed = true;
      applyTheme(value);
    });
    model.theme().catch(() => "system").then(value => {
      if (!changed) applyTheme(value);
    });
  }
  model.listen(applyMode);
  // A mode change received during startup takes priority over the old read.
  model.mode().then(mode => {
    if (enabled === undefined) applyMode(mode);
  }, () => {
    if (enabled === undefined) applyMode("off");
  });
})();
