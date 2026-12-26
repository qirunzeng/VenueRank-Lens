(() => {
  "use strict";

  const host = location.hostname;
  const isArxiv = host === "arxiv.org" || host === "www.arxiv.org";
  const isDblp = host === "dblp.org" || host === "dblp.uni-trier.de";
  const masks = new Set();
  const readable = new Set();
  const madeInert = new WeakSet();
  const descriptions = new Set();
  const all = (root, selector) => Array.from(root.querySelectorAll(selector));
  const clean = text => text.replace(/\s+/gu, " ").trim();

  // Read only the selected field, excluding labels and badges added by other tools.
  const text = node => {
    if (!node) return "";
    const pieces = [];
    const read = child => {
      if (child.nodeType === 3) pieces.push(child.data);
      if (child.nodeType !== 1 || child.localName.startsWith("blind-scholar-") ||
          child.matches("[data-blind-scholar], .ccf-lens-details, .descriptor, .gs_ctc, .gs_oph, " +
            ".abstract-full > a.is-size-7, script, style, noscript")) return;
      for (const item of child.childNodes) read(item);
    };
    read(node);
    return clean(pieces.join(""));
  };

  const directURL = value => {
    if (!value || /^\s*#/u.test(value)) return "";
    try {
      let url = new URL(value, location.href);
      if (url.hostname === "scholar.google.com" && url.pathname === "/scholar_url") {
        url = new URL(url.searchParams.get("url"));
      }
      return /^https?:$/u.test(url.protocol) && !url.username && !url.password ? url.href : "";
    } catch {
      return "";
    }
  };

  const setInert = (node, enabled) => {
    if (enabled && !node.hasAttribute("inert")) {
      node.setAttribute("inert", "");
      madeInert.add(node);
    } else if (!enabled && madeInert.has(node)) {
      node.removeAttribute("inert");
      madeInert.delete(node);
    }
  };
  const sync = () => {
    const enabled = !document.documentElement.hasAttribute("data-bs-off");
    for (const node of masks) setInert(node, enabled && !node.closest("[data-bs-revealed]"));
    if (!isArxiv) return;
    // arXiv describes the PDF link with a hidden sentence naming the authors.
    // Keep the link's accessible name, and detach only that extra description.
    for (const link of descriptions) {
      if (enabled && link.isConnected && link.closest("#abs-outer") && !link.closest("[data-bs-revealed]")) continue;
      if (!link.hasAttribute("aria-describedby")) link.setAttribute("aria-describedby", "download-button-info");
      descriptions.delete(link);
    }
    if (enabled) {
      for (const link of all(document, "#abs-outer a[aria-describedby='download-button-info']")) {
        if (link.closest("[data-bs-revealed]")) continue;
        descriptions.add(link);
        link.removeAttribute("aria-describedby");
      }
    }
  };
  const start = () => {
    const html = document.documentElement;
    if (!html) {
      const wait = new MutationObserver(() => {
        if (!document.documentElement) return;
        wait.disconnect();
        start();
      });
      wait.observe(document, { childList: true });
      return;
    }
    html.setAttribute("data-bs-site", host);
    new MutationObserver(sync).observe(html, {
      subtree: true, attributeFilter: ["data-bs-off", "data-bs-revealed"]
    });
  };

  const scan = () => {
    const papers = [];
    const extra = [];
    const next = new Set();
    const nextReadable = new Set();
    const seen = new Set();
    const globalFields = selector => {
      for (const node of all(document, selector)) {
        if (next.has(node)) continue;
        next.add(node);
        extra.push(node);
      }
    };
    const paper = (root, titleNode, { anchor, link, abstract, fields, source, inlineYear } = {}) => {
      if (!root || !titleNode || seen.has(root) || titleNode.closest("[hidden], [aria-hidden='true']")) return;
      if (titleNode.checkVisibility && !titleNode.checkVisibility({ checkVisibilityCSS: true })) return;
      const title = isArxiv ? text(titleNode).replace(/^Title:\s*/iu, "") : text(titleNode);
      if (!title) return;
      anchor ??= titleNode.closest("a, button, [role='link'], [role='button']") ?? titleNode;
      if (!root.contains(anchor) || root === anchor) return;
      seen.add(root);
      const metadata = typeof fields === "string" ? all(root, fields) : fields;
      const parts = new Set();
      for (const node of metadata) {
        if (node.contains(titleNode) || titleNode.contains(node) || node.contains(anchor) ||
            (abstract && (node.contains(abstract) || abstract.contains(node)))) continue;
        next.add(node);
        if (!source && !node.matches(".ccf-lens-details") && !next.has(node.parentElement)) {
          const value = text(node);
          if (value) parts.add(value);
        }
      }
      const target = link ?? titleNode.closest("a[href]") ?? titleNode.querySelector("a[href]");
      const url = directURL(typeof target === "string" ? target : target?.getAttribute("href"));
      papers.push({
        root, anchor, title, url, inlineYear,
        abstract: text(abstract).replace(/^Abstract:\s*/iu, ""),
        source: source || [...parts].join(" · ")
      });
    };

    if (host === "scholar.google.com") {
      for (const item of all(document, ".gs_ri")) {
        const root = item.closest(".gs_r") ?? item;
        const heading = item.querySelector(".gs_rt");
        paper(root, heading?.querySelector("a") ?? heading, {
          anchor: heading,
          link: heading?.querySelector("a[href]") ?? root.querySelector(".gs_or_ggsm a[href]"),
          abstract: item.querySelector(".gs_rs"),
          fields: ".gs_a, .gs_fl a[href*='cites='], .gs_fl .gs_or_cit_count, .ccf-lens-details"
        });
      }
      for (const root of all(document, ".gsc_a_tr")) {
        // Scholar may print the year in the venue, a mobile-only span and a
        // dedicated column. Keep one copy in the journal and the revealed row.
        const lines = all(root, ".gsc_a_t .gs_gray").map(text);
        const year = text(root.querySelector(".gsc_a_y"));
        const inlineYear = /^\d{4}$/u.test(year) && lines.at(-1)?.endsWith(", " + year);
        const cited = text(root.querySelector(".gsc_a_c"));
        const source = [...lines, !inlineYear && year,
          cited && (globalThis.BlindModel?.zh ? "被引 " : "Cited by ") + cited].filter(Boolean).join(" · ");
        paper(root, root.querySelector(".gsc_a_at"), {
          source, inlineYear,
          fields: ".gsc_a_t .gs_gray, .gsc_a_c, .gsc_a_y, .ccf-lens-details"
        });
      }
      const table = document.querySelector("#gsc_oci_table");
      const heading = document.querySelector("#gsc_oci_title");
      if (table && heading) {
        let root = heading.parentElement;
        while (root && !root.contains(table)) root = root.parentElement;
        const fields = [];
        let abstract;
        for (const value of all(table, ".gsc_oci_value")) {
          const label = text(value.previousElementSibling);
          if (value.querySelector("#gsc_oci_descr") || /^(?:description|abstract|摘要|说明|簡介|简介)$/iu.test(label)) {
            abstract = value;
          } else if (!/^(?:pdf|full text|全文)$/iu.test(label)) {
            fields.push(value);
            continue;
          }
          nextReadable.add(value);
        }
        fields.push(...all(table, ".ccf-lens-details"));
        paper(root, heading, { fields, abstract, link: heading.querySelector("a[href]") ?? location.href });
      }
      if (papers.length) globalFields("#gsc_prf_i, #gsc_prf_pu, #gsc_prf:not(:has(#gsc_prf_i)), " +
        "#gsc_rsb_st, #gsc_rsb_cit, #gsc_rsb_co, #gsc_rsb_mnd");
    } else if (isArxiv) {
      for (const root of all(document, "li.arxiv-result")) {
        paper(root, root.querySelector("p.title, .title"), {
          link: root.querySelector("a[href*='/abs/']") ?? root.querySelector("a[href*='/pdf/']"),
          abstract: root.querySelector(".abstract-full") ?? root.querySelector(".abstract"),
          fields: ".authors, .comments, .journal-ref, .doi, p.is-size-7:not(.abstract, .list-title)"
        });
      }
      // arXiv uses dt for reading links and a sibling dd for the paper metadata.
      for (const root of all(document, "dl > dd")) {
        const heading = root.querySelector(".list-title");
        if (!heading) continue;
        const links = root.previousElementSibling;
        paper(root, heading, {
          link: links?.querySelector("a[href*='/abs/']") ?? links?.querySelector("a[href*='/pdf/']"),
          abstract: root.querySelector("p.mathjax, .list-abstract, .abstract"),
          fields: ".list-authors, .list-comments, .list-journal-ref, .list-doi, .list-dateline"
        });
      }
      if (/^\/(?:abs|html)\//u.test(location.pathname)) {
        const heading = document.querySelector("h1.title, h1.ltx_title_document");
        const root = heading?.closest("#abs-outer") ?? heading?.closest("#abs, article, main") ?? heading?.parentElement;
        if (root) paper(root, heading, {
          link: location.href,
          abstract: root.querySelector("blockquote.abstract, .ltx_abstract"),
          source: all(root, ".authors, .dateline, .comments, .jref, .journal-ref, .ltx_authors, .ltx_dates")
            .map(text).filter(Boolean).join(" · "),
          fields: ".authors, .dateline, .submission-history, .ltx_authors, .ltx_dates, .ltx_header, " +
            ".metatable tr:has(.comments, .jref, .doi, .journal-ref, .arxivid, .arxivdoi), .journal-ref, " +
            ".doi, .header-breadcrumbs-mobile, .trackback-link, .context-id"
        });
      }
      if (papers.length) {
        globalFields(".submission-history, .extra-services .bookmarks, #articles > h3");
        if (/^\/a\//u.test(location.pathname)) globalFields("#content > h1, #content > h2");
      }
    } else if (isDblp) {
      for (const cite of all(document, "cite.data, .entry cite")) {
        const root = cite.closest(".entry, li, .record") ?? cite.parentElement;
        const heading = cite.querySelector(".title, :scope > [itemprop='name']");
        const key = root.dataset.key || root.id;
        const recordLink = root.querySelector("a[href*='/rec/'][href$='.html']");
        const link = /^(?:conf|journals|books|series|phd|reference|informal)\/[\w./+-]+$/u.test(key)
          ? "/rec/" + key + ".html" : recordLink ?? root.querySelector("a[href*='doi.org/']");
        paper(root, heading, {
          anchor: cite, link: link ?? (/^\/rec\//u.test(location.pathname) ? location.href : ""),
          source: text(cite),
          fields: "cite > :is(a, span, time, i, em, b):not(.title, [itemprop='name']), " +
            ".ccf-lens-details, .nr, .cited-by, .citation-count"
        });
      }
      if (papers.length) {
        globalFields(".publ-list .year, .publ-list > .year-header, #publ-section > h2");
        if (/^\/(?:pid|pers|db\/(?:conf|journals))\//u.test(location.pathname)) {
          globalFields("#headline h1, #headline .person, #info-section, #person-info, #publ-section .head");
        }
      }
    } else if (host === "dl.acm.org") {
      const fields = ".loa, .author, .authors, .author-info, .affiliations, .issue-item__authors, " +
        ".issue-item__detail, .issue-item__citation, .issue-item__publication-date, .epub-section__title, " +
        ".source, .citation-count, .metrics, .article__metrics, .article__pub, .publication-header__title, " +
        ".publication-date, .pub-date, .published, .citation__subtitle, .ccf-lens-details, a[href*='/doi/proceedings/']";
      for (const title of all(document, ".issue-item__title")) {
        const root = title.closest(".issue-item, .issue-item-container, .search__item, .toc__item");
        if (root) paper(root, title, {
          fields, abstract: root.querySelector(".issue-item__abstract, .abstract, .abstractSection")
        });
      }
      if (/^\/doi\/(?:full\/|abs\/)?10\./u.test(location.pathname)) {
        const title = document.querySelector("h1.citation__title, .article-header h1, article h1, main h1");
        const root = title?.closest("main, [role='main']") ?? title?.closest("article") ?? title?.parentElement;
        if (root) paper(root, title, {
          fields, link: location.href, abstract: root.querySelector(".abstractSection, .article__abstract, #abstract")
        });
      }
      if (papers.length) globalFields(".author-profile__header, .author-profile__metrics, .profile__metrics");
    } else if (host === "ieeexplore.ieee.org") {
      const fields = ".author, .authors, .authors-info, .author-info, .author-container, .authors-container, " +
        ".description, .publisher-info, .publisher, .citation-count, .stats, .document-header-meta, " +
        "xpl-author, xpl-document-authors, xpl-document-metrics, .ccf-lens-details, " +
        "[class*='publishedin' i], [class*='published-in' i], a[href*='/xpl/'], a[href*='/author/']";
      for (const root of all(document, "xpl-results-item, .List-results-items:not(xpl-results-item *, :has(xpl-results-item))")) {
        const title = root.querySelector(".result-item-title, h2, h3, a[href*='/document/']");
        paper(root, title, {
          fields, abstract: root.querySelector(".abstract-text, .result-item-abstract, .abstract"),
          link: root.querySelector("a[href*='/document/']")
        });
      }
      if (/^\/(?:abstract\/)?document\//u.test(location.pathname)) {
        const title = document.querySelector(".document-title, h1.doc-title, xpl-document-header h1, main h1");
        const root = title?.closest("main, [role='main'], .document-main-content-container, xpl-document-details") ??
          title?.closest("article") ?? title?.parentElement;
        if (root) paper(root, title, {
          fields, link: location.href, abstract: root.querySelector(".abstract-text, .abstract, #abstract")
        });
      }
      if (papers.length) globalFields("xpl-author-profile-header, .author-profile-header, .author-metrics");
    }

    globalFields(".ccf-lens-details");
    for (const node of readable) {
      if (!nextReadable.has(node)) {
        node.removeAttribute("data-bs-readable");
        readable.delete(node);
      }
    }
    for (const node of nextReadable) {
      if (!node.hasAttribute("data-bs-readable")) node.setAttribute("data-bs-readable", "");
      readable.add(node);
    }
    for (const node of masks) {
      if (next.has(node)) continue;
      node.removeAttribute("data-bs-mask");
      setInert(node, false);
      masks.delete(node);
    }
    for (const node of next) {
      if (!node.hasAttribute("data-bs-mask")) node.setAttribute("data-bs-mask", "");
      masks.add(node);
    }
    sync();
    return { papers, extra };
  };

  const clear = () => {
    for (const node of masks) {
      node.removeAttribute("data-bs-mask");
      setInert(node,false);
    }
    masks.clear();
    for (const node of readable) node.removeAttribute("data-bs-readable");
    readable.clear();
    sync();
  };
  start();
  globalThis.BlindSites = Object.freeze({ scan, clear });
})();
