(() => {
  "use strict";

  const api = globalThis.browser ?? globalThis.chrome;
  const language = api?.i18n?.getUILanguage?.() || globalThis.navigator?.language || "en";
  const zh = /^zh(?:-|$)/i.test(language);
  const t = (en, cn) => zh ? cn : en;
  const byId = id => document.querySelector("#" + id);
  const key = "venue.mode";
  const themeKey = "venue.theme";
  const theme = byId("theme");
  const themeError = byId("theme-error");
  const systemDark = globalThis.matchMedia?.("(prefers-color-scheme: dark)");
  let appearance;
  const options = ["rank", "blind", "off"];
  const normalize = mode => options.includes(mode) ? mode : "rank";
  const controls = byId("mode-control");
  const heading = byId("page-status-heading");
  const description = byId("page-status-description");
  const sites = byId("supported-sites");
  const catalogs = byId("catalogs");
  const hide = byId("hide");
  let current;
  let saving = false;
  let revision = 0;

  if (zh) {
    document.documentElement.lang = "zh-Hans";
    byId("scope").textContent = "模式适用于所有支持的网站";
    byId("label-rank").textContent = "显示等级";
    byId("label-blind").textContent = "盲读";
    byId("label-off").textContent = "关闭";
    byId("journal-label").textContent = "阅读日志";
    byId("theme-label").textContent = "外观";
    byId("theme-system").textContent = "跟随系统";
    byId("theme-light").textContent = "浅色";
    byId("theme-dark").textContent = "深色";
    byId("pin-hint").textContent = "在浏览器的「扩展程序」菜单中固定 VenueRank Lens，即可让图标常驻工具栏。";
    hide.textContent = "重新隐藏全部出处";
    sites.setAttribute("aria-label", "支持的网站");
    byId("arxiv").textContent = "arXiv（仅盲读）";
    byId("project-links").setAttribute("aria-label", "项目链接");
    byId("report-link").textContent = "反馈问题";
    byId("privacy-link").textContent = "隐私政策";
    document.querySelector(".privacy").textContent = "设置和评价仅保存在本地。";
  }

  function applyTheme(value) {
    appearance = ["light", "dark"].includes(value) ? value : "system";
    theme.value = appearance;
    document.documentElement.dataset.palette = appearance === "system"
      ? (systemDark?.matches ? "dark" : "light") : appearance;
  }
  systemDark?.addEventListener("change", () => {
    if (appearance === "system") applyTheme(appearance);
  });
  theme.onchange = async () => {
    const previous = appearance;
    applyTheme(theme.value);
    theme.disabled = true;
    themeError.hidden = true;
    try {
      await api.storage.local.set({ [themeKey]: appearance });
    } catch {
      applyTheme(previous);
      themeError.textContent = t("Couldn’t save appearance. Try again.", "无法保存外观设置，请重试。");
      themeError.hidden = false;
    } finally {
      theme.disabled = false;
    }
  };

  async function checkPin() {
    // Only Chromium exposes this setting. Other browsers manage the toolbar differently.
    try {
      const settings = await api?.action?.getUserSettings?.();
      byId("pin-hint").hidden = settings?.isOnToolbar !== false;
    } catch { /* The popup works independently of pin support. */ }
  }

  function show(title, message = "", { links = false, ranks = false, canHide = false } = {}) {
    heading.textContent = title;
    description.textContent = message;
    sites.hidden = !links;
    catalogs.hidden = !ranks;
    hide.hidden = !canHide;
  }

  const checking = () => show(t("Checking this page…", "正在检查当前页面…"));
  const unavailable = () => show(
    t("Page status unavailable", "暂时无法读取页面状态"),
    t("Allow site access and reload this page, especially after an update.",
      "请允许扩展访问该网站并刷新页面。刚更新扩展时也需要刷新。"),
    { links: true }
  );

  function showRankings({ venues, matched, ambiguous }) {
    if (!venues) {
      show(t("No venue information found", "暂未读到会刊信息"),
        t("Try a publication list or search results after the page finishes loading.",
          "请在页面加载完毕后重试，或打开论文列表和搜索结果页。"), { ranks: true });
      return;
    }

    const records = venues === 1 ? "record" : "records";
    if (!matched && !ambiguous) {
      show(t("No rankings matched", "未匹配到等级"),
        t(`Checked ${venues} ${records}. Check the full venue name and paper type on the publication page.`,
          `已检查 ${venues} 条记录。请打开论文详情，核对完整会刊名和论文类型。`), { ranks: true });
      return;
    }

    // Earlier versions didn't separate candidates from confirmed records.
    const title = !zh && ambiguous == null
      ? `${matched} ${matched === 1 ? "venue" : "venues"} matched`
      : t(`${matched} of ${venues} ${records} matched`, `已检查 ${venues} 条记录，匹配 ${matched} 条`);
    const message = ambiguous
      ? t(`${ambiguous} ${ambiguous === 1 ? "record needs" : "records need"} review. Select a badge to compare candidate venues.`,
        `另有 ${ambiguous} 条待确认。选择徽章查看候选会刊，核对名称和类型。`)
      : t("Select a rank badge to see the venue, publication type, and ranking edition.",
        "选择等级徽章查看会刊名称、类型和榜单年份。");
    show(title, message, { ranks: true });
  }

  function showBlind({ count, hidden }, arxiv) {
    if (!count) {
      show(t("No papers found on this page", "暂未识别到论文"),
        t("Try a paper or results page. Blind reading doesn’t apply to PDFs.",
          "请打开论文详情或搜索结果页。盲读不适用于 PDF。"), { links: true });
      return;
    }
    show(t(`Sources hidden for ${hidden} of ${count} ${count === 1 ? "paper" : "papers"}`,
      `已隐藏 ${hidden} / ${count} 篇论文的出处`),
      arxiv ? t("Rate a paper before revealing its source. arXiv supports blind reading only.",
        "先初评，再逐篇揭晓出处。arXiv 仅支持盲读。")
        : t("Rate a paper before revealing its source and any available rankings.",
          "先初评，再逐篇揭晓出处和可用的会刊等级。"),
      { canHide: hidden < count });
  }

  // Invalidate in-flight tab replies and clear any ranking counts immediately.
  async function refresh(mode, hideAgain = false) {
    const request = ++revision;
    if (mode === "off") {
      show(t("VenueRank Lens is off", "已关闭页面功能"),
        t("Pages show their original content. Your reading journal is still available.",
          "页面显示原始内容。你仍可查看和管理阅读日志。"));
      return;
    }
    checking();
    try {
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      if (request !== revision) return;
      if (!tab?.url || tab.id == null) return unavailable();

      const url = new URL(tab.url);
      const supported = api.runtime.getManifest().content_scripts.some(script =>
        script.matches.includes(url.origin + "/*"));
      if (!supported) {
        show(t("This site isn’t supported", "暂不支持当前网站"),
          t("Try a site below. For Google Scholar, use scholar.google.com.",
            "请打开下方网站。Google Scholar 仅支持 scholar.google.com。"), { links: true });
        return;
      }

      const arxiv = ["arxiv.org", "www.arxiv.org"].includes(url.hostname);
      if (arxiv && mode === "rank") {
        show(t("arXiv supports blind reading only", "arXiv 仅支持盲读"),
          t("Select Blind to hide author details on arXiv. PDFs are excluded.",
            "切换到「盲读」可隐藏 arXiv 上的作者等信息。PDF 不适用。"));
        return;
      }

      // Blind reading never requests the page's ranking totals.
      const type = mode === "rank" ? "venuerank:page-status" : hideAgain ? "blind:hide" : "blind:status";
      let response = await api.tabs.sendMessage(tab.id, { type });
      // A mode write can finish just before the page receives its change event.
      if (request === revision && response?.enabled === false && !hideAgain) {
        await new Promise(resolve => setTimeout(resolve, 75));
        if (request !== revision) return;
        response = await api.tabs.sendMessage(tab.id, { type });
      }
      if (request !== revision) return;
      if (!response || response.enabled === false) return unavailable();
      if (mode === "blind") showBlind(response, arxiv);
      else showRankings(response);
    } catch {
      if (request === revision) unavailable();
    }
  }

  function select(mode) {
    current = mode;
    controls.disabled = false;
    for (const option of options) byId("mode-" + option).checked = mode === option;
  }

  async function save(mode) {
    const request = ++revision;
    saving = true;
    checking();
    try {
      await api.storage.local.set({ [key]: mode });
    } catch {
      if (request !== revision) return;
      saving = false;
      select(current);
      show(t("Couldn’t save this mode", "未能保存模式"),
        t("Your previous mode is still selected. Try again.", "已保留原来的模式，请重试。"));
      return;
    }
    if (request !== revision) return;
    saving = false;
    select(mode);
    await refresh(mode);
  }

  for (const mode of options) {
    byId("mode-" + mode).onchange = () => save(mode);
  }
  hide.onclick = () => {
    if (current === "blind" && !saving && !hide.hidden) return refresh(current, true);
  };

  async function start() {
    checking();
    try {
      api.storage.onChanged?.addListener((changes, area) => {
        if (area !== "local") return;
        if (changes[themeKey]) applyTheme(changes[themeKey].newValue);
        if (!changes[key] || saving) return;
        const mode = normalize(changes[key].newValue);
        if (mode === current) return;
        select(mode);
        refresh(mode);
      });
      const saved = await api.storage.local.get([key, themeKey]);
      if (!appearance) applyTheme(saved[themeKey]);
      theme.disabled = false;
      if (current) return;
      select(normalize(saved[key]));
      await refresh(current);
    } catch {
      show(t("Can’t access settings", "无法读取设置"),
        t("Reopen VenueRank Lens to try again.", "请重新打开 VenueRank Lens 后重试。"));
    }
  }
  checkPin();
  start();
})();
