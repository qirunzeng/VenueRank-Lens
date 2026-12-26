(() => {
  "use strict";
  const M = globalThis.BlindModel;
  const sites = globalThis.BlindSites;
  const { t } = M;
  let enabled = false, frame = 0, screen, observer, ready = false;
  let theme = "system", profileBar;
  let previousURL = location.href;
  const entries = new Map();
  const applyTheme = value => {
    theme = value;
    if (screen) screen.host.dataset.venueTheme = theme;
    if (profileBar) profileBar.host.dataset.venueTheme = theme;
    for (const item of entries.values()) item.host.dataset.venueTheme = theme;
  };
  const valid = p => enabled && p.root.isConnected && entries.get(p.root)?.paper === p;
  const details = p => {
    if (!valid(p)) throw Error(t("This result changed. Reopen it on the page.", "页面结果已变化，请重新打开。"));
    const rank = [...p.root.querySelectorAll(".ccf-lens-summary .ccf-lens-badge:not(.ccf-lens-ambiguous)")]
      .map(el => el.textContent.trim()).filter(Boolean).join(" · ");
    return {title:p.title,url:p.url,source:p.source,rank};
  };
  const setRevealed = (p, show) => {
    if (!valid(p)) return;
    p.root.toggleAttribute("data-bs-revealed",show);
    entries.get(p.root).label(show,p.title);
  };
  const refreshProfile = () => {
    const table = profileBar?.table;
    if (!table?.isConnected) return;
    profileBar.update(table.querySelectorAll(".gsc_a_tr").length, !!table.querySelector(".gsc_a_tr[data-bs-revealed]"));
  };
  const reveal = (p, show) => {
    setRevealed(p,show);
    refreshProfile();
  };
  const hideAll = () => {
    for (const {paper} of entries.values()) {
      if (paper.root.hasAttribute("data-bs-revealed")) setRevealed(paper,false);
    }
    refreshProfile();
  };
  const apply = mode => {
    enabled = mode === "blind";
    document.documentElement?.toggleAttribute("data-bs-off", !enabled);
    if (!ready) return;
    if (enabled) {
      observer.observe(document.documentElement, {subtree:true, childList:true, characterData:true,
        attributeFilter:["class","href","hidden","aria-hidden","data-key","data-tab","id","style"]});
      scan();
    } else {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      if (screen.isOpen()) screen.close();
      for (const [root, item] of entries) forget(root,item);
      profileBar?.host.remove();
      profileBar = null;
      screen.floating.hidden = true;
      screen.host.remove();
      sites.clear();
    }
  };
  const forget = (root, item) => {
    root.removeAttribute("data-bs-revealed");
    item.host.remove();
    entries.delete(root);
  };
  const attach = p => {
    const host = document.createElement("span");
    host.setAttribute("data-blind-scholar","paper");
    host.dataset.venueTheme = theme;
    host.style.cssText = "display:inline-block!important;vertical-align:middle!important";
    const item = {host, paper:p};
    item.label = globalThis.BlindUI.makeTrigger(host, async () => {
      if (!valid(item.paper)) return;
      if (item.paper.root.hasAttribute("data-bs-revealed")) reveal(item.paper,false);
      else await screen.review(item.paper);
    },p.root.matches("#gsc_a_t .gsc_a_tr"));
    item.label(false,p.title);
    entries.set(p.root,item);
    return item;
  };

  // Keep the original Scholar links and pagination working across mode changes.
  const updateProfileBar = papers => {
    const table = location.hostname === "scholar.google.com" &&
      papers.find(p => p.root.matches(".gsc_a_tr"))?.root.closest("#gsc_a_t");
    if (!table) {
      profileBar?.host.remove();
      profileBar = null;
      return;
    }
    if (!profileBar) {
      profileBar = globalThis.BlindUI.profileHeader(screen.notebook, hideAll);
      profileBar.host.dataset.venueTheme = theme;
    }
    profileBar.table = table;
    if (table.previousElementSibling !== profileBar.host) table.before(profileBar.host);
    refreshProfile();
  };

  function scan() {
    if (!document.body || !ready) return;
    if (!enabled) return { enabled, count:0, hidden:0 };
    const navigated = previousURL !== location.href;
    previousURL = location.href;
    if (navigated && screen.isOpen()) screen.close();
    const result = sites.scan();
    const papers = result.papers;
    const current = new Set(papers.map(p => p.root));
    for (const [root, item] of entries) {
      if (!current.has(root) || navigated) forget(root,item);
    }
    for (const p of papers) {
      let item = entries.get(p.root);
      if (item && (p.title !== item.paper.title || p.url !== item.paper.url)) {
        forget(p.root,item);
        item = null;
      }
      if (!item) item = attach(p);
      else Object.assign(item.paper,p);
      item.host.toggleAttribute("data-inline-year", !!p.inlineYear);
      if (p.anchor.nextSibling !== item.host) p.anchor.after(item.host);
    }
    if (!screen.host.isConnected) document.body.append(screen.host);
    updateProfileBar(papers);
    screen.floating.hidden = !!profileBar || !(papers.length || result.extra.length);
    observer.takeRecords();
    return { enabled, count: result.papers.length,
      hidden: papers.filter(p => !p.root.hasAttribute("data-bs-revealed")).length };
  }
  function queue() {
    if (enabled && !frame) frame = requestAnimationFrame(() => { frame = 0; scan(); });
  }
  const start = () => {
    if (!document.body || ready) return;
    screen = globalThis.BlindUI.create({reveal,details,valid});
    screen.host.dataset.venueTheme = theme;
    observer = new MutationObserver(changes => {
      if (changes.some(c => !c.target.closest?.("[data-blind-scholar]"))) queue();
    });
    window.addEventListener("pageshow",queue);
    window.addEventListener("popstate",queue);
    window.addEventListener("resize",queue);
    ready = true;
    apply(enabled ? "blind" : "rank");
  };
  const boot = async () => {
    let changed = false;
    M.listen(mode => { changed = true; apply(mode); });
    const [mode] = await Promise.all([M.mode().catch(() => "off"), globalThis.BlindUI.watchTheme(applyTheme)]);
    if (!changed) enabled = mode === "blind";
    if (!document.documentElement) {
      await new Promise(resolve => {
        const wait = new MutationObserver(() => {
          if (document.documentElement) { wait.disconnect(); resolve(); }
        });
        wait.observe(document,{childList:true});
      });
    }
    apply(enabled ? "blind" : "rank");
    if (document.body) start();
    else {
      const wait = new MutationObserver(() => {
        if (document.body) { wait.disconnect(); start(); }
      });
      wait.observe(document.documentElement,{childList:true});
    }
    const openJournal = () => {
      if (!screen) return;
      if (!screen.host.isConnected) document.body.append(screen.host);
      screen.notebook().catch(screen.showError);
    };
    if (M.gm) {
      for (const [choice, label] of [
        ["rank", t("Rankings","显示等级")], ["blind", t("Blind reading","盲读")], ["off", t("Off","关闭")]
      ]) {
        GM_registerMenuCommand("VenueRank Lens · " + label, async () => {
          try { await M.setMode(choice); }
          catch (error) { screen?.showError(error); }
        });
      }
      GM_registerMenuCommand("VenueRank Lens · " + t("Reading journal","阅读日志"),openJournal);
      for (const [choice, label] of [
        ["system", t("System","跟随系统")], ["light", t("Light","浅色")], ["dark", t("Dark","深色")]
      ]) {
        GM_registerMenuCommand("VenueRank Lens · " + t("Appearance","外观") + " · " + label, async () => {
          try { await M.setTheme(choice); }
          catch (error) { screen?.showError(error); }
        });
      }
    } else {
      M.api.runtime.onMessage.addListener((message, sender, reply) => {
        if (sender.id !== M.api.runtime.id || !ready) return;
        if (message.type === "blind:status") reply(scan());
        if (message.type === "blind:journal") {
          openJournal();
          reply(true);
        }
        if (message.type === "blind:hide") {
          hideAll();
          if (screen.isOpen()) screen.close();
          reply(scan());
        }
      });
    }
  };
  boot().catch(() => document.documentElement?.setAttribute("data-bs-off",""));
})();
