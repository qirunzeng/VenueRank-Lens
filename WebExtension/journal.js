(async () => {
  const { t, zh } = globalThis.BlindModel;
  document.documentElement.lang = zh ? "zh-Hans" : "en";
  document.title = t("Reading journal","阅读日志") + " · VenueRank Lens";
  const btn = document.querySelector("button");
  btn.textContent = t("Open reading journal","打开阅读日志");
  const showError = () => { document.querySelector("p").textContent = t("Local storage unavailable. Reload to retry.","无法访问本机存储，请刷新后重试。"); };
  try {
    const view = globalThis.BlindUI.create({});
    await globalThis.BlindUI.watchTheme(value => {
      document.documentElement.dataset.venueTheme = value;
      view.host.dataset.venueTheme = value;
    });
    view.floating.hidden = true;
    document.body.append(view.host);
    btn.addEventListener("click",()=>view.notebook().catch(showError));
    await view.notebook();
  } catch { showError(); }
})();
