(() => {
  "use strict";

  const api = globalThis.browser ?? globalThis.chrome;
  const language = api?.i18n?.getUILanguage?.() || globalThis.navigator?.language || "en";
  const chinese = /^zh(?:-|$)/i.test(language);
  const heading = document.querySelector("#page-status-heading");
  const description = document.querySelector("#page-status-description");
  const sites = document.querySelector("#supported-sites");

  if (chinese) {
    document.documentElement.lang = "zh-Hans";
    heading.textContent = "正在检查当前页面…";
    sites.setAttribute("aria-label", "支持的网站");
    document.querySelector("#project-links").setAttribute("aria-label", "项目链接");
    document.querySelector("#report-link").textContent = "反馈问题";
    document.querySelector("#privacy-link").textContent = "隐私政策";
    document.querySelector(".privacy").textContent = "仅在本地匹配，不收集分析数据，不跟踪浏览行为。";
  }

  const show = (title, message, showSites = false) => {
    heading.textContent = title;
    description.textContent = message;
    sites.hidden = !showSites;
  };

  const unavailable = () => show(
    chinese ? "暂时无法读取页面状态" : "Page status unavailable",
    chinese ? "请打开下方网站的论文页面。若已打开，请允许扩展访问该网站并刷新页面。"
      : "Open a publication page on a site below. If it’s already open, allow site access and reload the page.",
    true
  );

  const showResults = ({ venues, matched, ambiguous }) => {
    if (!venues) {
      show(
        chinese ? "暂未读到会刊信息" : "No venue information found",
        chinese ? "请等待页面加载完成后重新打开扩展，或试试论文列表和搜索结果页。"
          : "Reopen the extension after the page loads, or try a publication list or search results."
      );
      return;
    }

    const records = venues === 1 ? "record" : "records";
    if (!matched && !ambiguous) {
      show(
        chinese ? "未匹配到等级" : "No rankings matched",
        chinese ? `已检查 ${venues} 条记录。请打开论文详情，核对完整会刊名和论文类型。`
          : `Checked ${venues} ${records}. Open the paper’s details to check the full venue name and publication type.`
      );
      return;
    }

    let title = chinese ? `已检查 ${venues} 条记录，匹配 ${matched} 条`
      : `${matched} of ${venues} ${records} matched`;
    // A page opened before an extension update may still return the legacy counts.
    if (ambiguous == null && !chinese) {
      title = `${matched} ${matched === 1 ? "venue" : "venues"} matched`;
    }
    if (ambiguous) {
      show(title, chinese ? `另有 ${ambiguous} 条待确认。选择徽章查看候选会刊，核对名称和类型。`
        : `${ambiguous} ${ambiguous === 1 ? "record needs" : "records need"} review. Select a badge to compare candidate venues.`);
    } else {
      show(title, chinese ? "选择等级徽章查看会刊名称、类型和榜单年份。"
        : "Select a rank badge to see the venue, publication type, and ranking edition.");
    }
  };

  const update = async () => {
    const [tab] = await api.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url || tab.id == null) {
      unavailable();
      return;
    }

    const url = new URL(tab.url);
    const supported = api.runtime.getManifest().content_scripts.some(
      (script) => script.matches.includes(url.origin + "/*")
    );
    if (!supported) {
      show(
        chinese ? "暂不支持当前网站" : "This site isn’t supported",
        chinese ? "请在下方网站查看等级。Google Scholar 仅支持 scholar.google.com。"
          : "Open a site below to see rankings. Google Scholar is supported at scholar.google.com only.",
        true
      );
      return;
    }

    const status = await api.tabs.sendMessage(tab.id, { type: "venuerank:page-status" });
    if (!status) {
      unavailable();
    } else {
      showResults(status);
    }
  };

  update().catch(unavailable);
})();
