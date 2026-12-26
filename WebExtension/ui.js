(() => {
  "use strict";
  const M = globalThis.BlindModel;
  const { t, zh } = M;
  const language = zh ? "zh-Hans" : "en";
  const element = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text != null) el.textContent = text;
    return el;
  };
  const watchTheme = async update => {
    // Ignore a startup read if a newer preference arrived in the meantime.
    let changed = false;
    M.listenTheme(value => { changed = true; update(value); });
    const value = await M.theme().catch(() => "system");
    if (!changed) update(value);
  };
  const darkPalette = `
    color-scheme:dark;--surface:#191d2b;--soft:#242c3c;--ink:#f1f4ff;--muted:#bac6df;--line:#45506a;
    --accent:#bfcbff;--on:#15224c;--hint:#293054;--mint:#16463c;--green:#a8f0dc;
    --danger:#ffb7b5;--hover:1.15;--float:var(--accent)`;
  const style = `
    :host{all:initial;color-scheme:light;--surface:#fff;--soft:#f3f5fa;--ink:#171f3d;--muted:#536080;
      --line:#d7deeb;--accent:#303972;--on:#fff;--hint:#e9edff;--mint:#def8ee;--green:#135843;
      --danger:#ae2529;--hover:.94;--float:#293267;
      color:var(--ink);font:400 14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;direction:ltr}
    :host([data-venue-theme=dark]){${darkPalette}}
    @media(prefers-color-scheme:dark){:host([data-venue-theme=system]){${darkPalette}}}
    *{box-sizing:border-box} [hidden]{display:none!important}
    button,select,input,textarea{font:inherit;color:inherit}button,summary{cursor:pointer}
    :focus-visible{outline:3px solid #4587e7;outline-offset:3px}
    button{display:inline-flex;gap:7px;align-items:center;justify-content:center;min-height:36px;font-weight:600;
      border:1px solid transparent;background:var(--soft);border-radius:10px;padding:7px 13px;line-height:1.3}
    button:hover{filter:brightness(var(--hover));border-color:var(--muted)}
    button:disabled{cursor:wait;opacity:.7}
    button.primary{background:var(--accent);color:var(--on)}
    .small{font-size:13px;min-height:30px;padding:5px 10px}
    .quiet{background:none;color:var(--accent)} .danger{color:var(--danger)}
    .trigger{font-size:13px;color:var(--accent);background:var(--soft);
      min-height:32px;border-radius:9px;padding:6px 11px;vertical-align:middle;white-space:nowrap}
    .trigger:hover{background:var(--hint);border-color:var(--line);filter:none}
    .trigger::after{content:"";width:6px;height:6px;border-top:1.5px solid;border-right:1.5px solid;
      transform:rotate(45deg);margin:0 2px 0 1px}
    .trigger.shown::after{transform:rotate(-45deg);margin-top:3px}
    .shown{background:var(--mint);color:var(--green)}
    :host([data-blind-scholar=profile]){display:block;margin:clamp(15px,4vh,42px) 0 0}
    .profile{display:flex;align-items:center;justify-content:space-between;gap:12px;
      flex-wrap:wrap;background:var(--surface);border-radius:14px 14px 0 0;padding:18px}
    .profile .brand{gap:12px}
    .profile .brand i{width:38px;height:38px}
    .profile h2{font-size:21px;letter-spacing:0}
    .profile .minor{font-weight:400;letter-spacing:0;margin-top:2px}
    .journal-link{color:var(--accent);background:var(--surface);border-color:var(--line)}
    .journal-link svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-linecap:round;stroke-linejoin:round;stroke-width:1.8}
    @media(max-width:600px){.profile{padding:14px 8px}.profile .brand i{width:32px;height:32px}
      .profile .brand{gap:8px}.trigger{padding:6px 9px}.profile button{font-size:13px;padding:6px 9px}}
    /* Generated from brand/icon.svg by brand/render-icons.cjs. */
    :host{--book-icon:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%22512%22%20height%3D%22512%22%20viewBox%3D%220%200%20512%20512%22%20role%3D%22img%22%20aria-labelledby%3D%22title%22%3E%3Ctitle%20id%3D%22title%22%3EVenueRank%20Lens%3C%2Ftitle%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22indigo%22%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%22.4%22%20y2%3D%221%22%3E%3Cstop%20stop-color%3D%22%23505fa3%22%2F%3E%3Cstop%20offset%3D%22.6%22%20stop-color%3D%22%23303972%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23222855%22%2F%3E%3C%2FlinearGradient%3E%3ClinearGradient%20id%3D%22paper%22%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%221%22%20y2%3D%22.25%22%3E%3Cstop%20stop-color%3D%22%23fff%22%2F%3E%3Cstop%20offset%3D%22.72%22%20stop-color%3D%22%23f0faff%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23d1e7f7%22%2F%3E%3C%2FlinearGradient%3E%3ClinearGradient%20id%3D%22mint%22%20x1%3D%220%22%20y1%3D%22.4%22%20x2%3D%221%22%20y2%3D%22.05%22%3E%3Cstop%20stop-color%3D%22%2377d9c7%22%2F%3E%3Cstop%20offset%3D%22.35%22%20stop-color%3D%22%23a8f0dc%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23cbfce6%22%2F%3E%3C%2FlinearGradient%3E%3C%2Fdefs%3E%3Cpath%20id%3D%22tile%22%20fill%3D%22url(%23indigo)%22%20d%3D%22M173%206H339C402%206%20434%2010%20463%2037S506%20101%20506%20173V339C506%20411%20492%20448%20463%20475S402%20506%20339%20506H173C110%20506%2078%20502%2049%20475S6%20411%206%20339V173C6%20101%2020%2064%2049%2037S110%206%20173%206Z%22%2F%3E%3Cg%20id%3D%22book%22%3E%3Cpath%20fill%3D%22%2383dfcd%22%20d%3D%22M92%20164V344C151%20341%20205%20352%20256%20380C307%20352%20361%20341%20420%20344V164Q437%20164%20437%20183V351Q437%20371%20417%20370C355%20366%20311%20380%20276%20397Q256%20407%20236%20397C201%20380%20157%20366%2095%20370Q75%20371%2075%20351V183Q75%20164%2092%20164Z%22%2F%3E%3Cpath%20fill%3D%22url(%23paper)%22%20d%3D%22M109%20137Q109%20118%20128%20118C176%20117%20219%20130%20248%20153V358C217%20337%20174%20326%20127%20326Q109%20326%20109%20308Z%22%2F%3E%3Cpath%20fill%3D%22url(%23mint)%22%20d%3D%22M403%20137Q403%20118%20384%20118C336%20117%20293%20130%20264%20153V358C295%20337%20338%20326%20385%20326Q403%20326%20403%20308Z%22%2F%3E%3Crect%20fill%3D%22%23303972%22%20x%3D%22135%22%20y%3D%22202%22%20width%3D%22242%22%20height%3D%2256%22%20rx%3D%2216%22%20transform%3D%22rotate(-7%20256%20230)%22%2F%3E%3C%2Fg%3E%3C%2Fsvg%3E")}
    .brand i,.float i{display:inline-block;flex:none;height:17px;width:17px;
      background:var(--book-icon) center/contain no-repeat}
    .float{background:var(--float);color:var(--on);padding:10px 15px;font-size:13px;min-height:40px;
      border-radius:32px;box-shadow:0 4px 18px #14204e30,0 0 0 1px #ffffff40}
    .float i{width:21px;height:21px}
    dialog{margin:auto;width:min(570px,calc(100vw - 24px));max-width:none;padding:0;border:1px solid var(--line);
      max-height:min(90vh,900px);border-radius:21px;box-shadow:0 28px 100px #09103538;overflow:auto;
      background:var(--surface);color:var(--ink);overscroll-behavior:contain;text-align:start}
    dialog::backdrop{background:#0d14365e;backdrop-filter:blur(4px)}
    header{position:sticky;top:0;z-index:1;display:flex;align-items:center;justify-content:space-between;
      padding:12px 23px;background:var(--surface);border-bottom:1px solid var(--line)}
    .brand{display:flex;gap:9px;font-size:15px;font-weight:750;align-items:center;letter-spacing:-.3px}
    .brand i{width:28px;height:28px}
    .close{background:none;font-size:24px;padding:0;width:34px;height:34px;font-weight:400}
    main{padding:22px 25px;overflow-wrap:anywhere}
    h2,h3,p,fieldset,summary{margin:0}
    h2{font-size:22px;font-weight:700;line-height:1.32;letter-spacing:-.45px;text-wrap:pretty}
    h3{font-size:15px;line-height:1.4}
    p{white-space:pre-line}small,.minor{color:var(--muted);font-size:13px}
    .kicker{display:inline-flex;align-items:center;gap:6px;border-radius:6px;padding:3px 8px;background:var(--mint);
      color:var(--green);font-size:12px;font-weight:650;margin-bottom:12px}
    .paper{font:400 15px/1.6 Georgia,"Times New Roman",serif;max-height:24vh;overflow:auto;margin-top:12px;white-space:pre-line}
    .card{background:var(--soft);border-radius:13px;padding:14px 16px}
    .block,form,.stack,details[open]>.stack{display:grid;grid-template-columns:minmax(0,1fr);gap:14px}
    .stack{gap:9px}.block{gap:19px}
    .row{display:flex;gap:9px;align-items:center;flex-wrap:wrap}.spread{justify-content:space-between}
    .actions{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:8px}
    .rail{border-top:1px solid var(--line);padding-top:15px}
    .grow{flex:1 1 175px;min-width:0}
    fieldset,legend{padding:0;border:0;min-width:0}legend,label{font-weight:600;font-size:14px}
    label{display:grid;gap:6px}label.check{display:flex;align-items:center;font-weight:500}
    select,textarea,input:not([type=checkbox]){border:1px solid var(--line);color:var(--ink);border-radius:9px;
      font-size:14px;font-weight:400;padding:9px 11px;width:100%;background:var(--surface);min-width:0}
    textarea{resize:vertical;min-height:74px;max-height:38vh}
    input[type=checkbox]{accent-color:var(--accent);width:18px;height:18px}
    .rating{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin:9px 0 3px}
    .rating label{position:relative;cursor:pointer}
    .rating input{position:absolute;inset:0;margin:0;opacity:0;cursor:pointer}
    .rating span{display:grid;place-items:center;min-height:43px;border:1px solid var(--line);
      border-radius:10px;font-size:17px;background:var(--soft)}
    .rating input:checked+span{background:var(--accent);border-color:var(--accent);color:var(--on)}
    .rating input:focus-visible+span{outline:3px solid #4587e7;outline-offset:2px}
    .rating label:hover span{border-color:var(--accent)}
    details{font-size:13px;color:var(--muted)}summary{font-weight:650;color:var(--accent)}
    .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:9px}
    .stats div{display:flex;flex-direction:column;gap:4px;border-radius:13px;background:var(--soft);padding:11px}
    .stats strong{font-size:22px;line-height:1.25;font-variant-numeric:tabular-nums}
    .entry{border-top:1px solid var(--line);padding:14px 0}
    a{color:var(--accent);font-weight:600}
    #error{background:var(--soft);color:var(--ink);padding:12px;border-radius:8px}
    @media(max-width:480px){main{padding:17px}header{padding:9px 16px}h2{font-size:19px}.stats{gap:5px}
      .stats div{padding:8px}.primary{flex:1 1 auto}}
    @media(forced-colors:active){.rating input:checked+span{outline:3px solid Highlight}button{border:1px solid ButtonText}}
  `;
  let css;
  const mount = (host, ...nodes) => {
    const root = host.attachShadow({ mode: "closed" });
    host.lang = language;
    if ("adoptedStyleSheets" in root && typeof CSSStyleSheet !== "undefined" && CSSStyleSheet.prototype.replaceSync) {
      if (!css) { css = new CSSStyleSheet(); css.replaceSync(style); }
      root.adoptedStyleSheets = [css];
    } else root.append(element("style", "", style));
    root.append(...nodes);
    return root;
  };

  const fmt = n => new Date(n).toLocaleDateString(zh ? "zh-CN" : "en", {year:"numeric",month:"short",day:"numeric"});
  const wrap = (cls, ...nodes) => {
    const div = element("div", cls);
    div.append(...nodes.filter(Boolean));
    return div;
  };
  const text = s => element("p", "", s);
  const minor = s => element("p", "minor", s);
  const h = s => element("h2", "", s);
  const tag = s => element("span", "kicker", s);
  const field = (caption, input) => {
    const label = element("label", "", caption);
    label.append(input);
    return label;
  };
  const details = (caption, ...nodes) => {
    const box = element("details");
    box.append(element("summary", "", caption), wrap("stack", ...nodes));
    return box;
  };
  const error = element("p");
  let openError;
  error.setAttribute("role", "alert");
  error.id = "error";
  error.hidden = true;
  const showError = e => {
    if (!error.isConnected) openError?.();
    error.textContent = t("Couldn’t complete this action. ", "操作未完成。") +
      (e?.message || t("Check local storage and retry.", "请检查本地存储后重试。"));
    error.hidden = false;
    if (error.isConnected) error.scrollIntoView({block:"nearest"});
  };
  const button = (caption, fn, cls = "") => {
    const btn = element("button", cls, caption);
    btn.type = "button";
    btn.addEventListener("click", async event => {
      event.preventDefault();
      event.stopPropagation();
      if (!event.isTrusted) return;
      try { await fn(); } catch (e) { showError(e); }
    });
    return btn;
  };
  const makeTrigger = (host, fn, compact) => {
    const btn = button("", fn, "trigger");
    const name = element("span");
    btn.append(name);
    mount(host, btn);
    return (revealed, title) => {
      const label = revealed ? t("Hide again", "重新隐藏") : t("Blind review", "盲读初评");
      btn.classList.toggle("shown", revealed);
      name.textContent = compact ? (revealed ? t("Hide","隐藏") : t("Review", "初评")) : label;
      btn.setAttribute("aria-label", label + " · " + title);
    };
  };
  const profileHeader = (notebook, hideAll) => {
    const host = element("div");
    host.setAttribute("data-blind-scholar","profile");
    const count = minor("");
    const heading = wrap("brand",element("i"),wrap("",h(t("Blind reading","盲读")),count));
    const hide = button(t("Hide all","全部隐藏"),hideAll,"quiet small");
    const journal = button(t("Reading journal","阅读日志"),notebook,"journal-link");
    const icon = document.createElementNS("http://www.w3.org/2000/svg","svg");
    icon.setAttribute("viewBox","0 0 24 24");
    icon.setAttribute("aria-hidden","true");
    const path = document.createElementNS(icon.namespaceURI,"path");
    path.setAttribute("d","M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14");
    icon.append(path);
    journal.prepend(icon);
    mount(host,wrap("profile",heading,wrap("row",hide,journal)));
    return {host, update:(n,revealed) => {
      count.textContent = zh ? n + " 篇论文" : n + (n === 1 ? " paper" : " papers");
      hide.hidden = !revealed;
    }};
  };
  const exportFile = items => {
    const a = element("a");
    const file = new Blob([JSON.stringify({version:1, reviews:items}, null, 2)], {type:"application/json"});
    a.href = URL.createObjectURL(file);
    a.download = "venuerank-journal-" + new Date().toISOString().slice(0,10) + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  };

  function create(controls) {
    const host = element("div");
    host.setAttribute("data-blind-scholar", "panel");
    host.style.cssText = "position:fixed!important;right:16px!important;bottom:16px!important;z-index:2147483647!important;display:block!important";
    const dialog = element("dialog");
    dialog.setAttribute("aria-label", "VenueRank Lens");
    const close = () => { dialog.close(); main.replaceChildren(); };
    const cross = button("×", close, "close");
    cross.setAttribute("aria-label", t("Close", "关闭"));
    const header = element("header");
    header.append(wrap("brand",element("i"), "VenueRank Lens"), cross);
    const main = element("main", "block");
    dialog.append(header, main);
    const floating = button("", () => notebook(), "float");
    floating.append(element("i"), element("span", "", t("Reading journal","阅读日志")));
    floating.title = t("Open reading journal", "打开阅读日志");
    const root = mount(host, floating, dialog);
    for (const event of ["keydown","keyup","input","change","paste","copy","click"]) {
      root.addEventListener(event, e => e.stopPropagation());
    }
    dialog.addEventListener("cancel", () => main.replaceChildren());
    const show = (...nodes) => {
      error.hidden = true;
      main.replaceChildren(...nodes, error);
      if (!dialog.open) dialog.showModal();
      dialog.scrollTop = 0;
      const heading = main.querySelector("h2");
      if (heading) { heading.tabIndex = -1; heading.focus({preventScroll:true}); }
    };
    openError = () => show(h(t("Please try again", "请重试")), button(t("Close","关闭"),close));

    const scoring = (prior, follow = false) => {
      const ratings = element("fieldset");
      const choices = wrap("rating");
      for (let i = 1; i <= 5; i++) {
        const label = element("label");
        const radio = element("input");
        radio.type = "radio";
        radio.required = true;
        radio.name = "score";
        radio.value = String(i);
        radio.checked = prior?.score === i;
        label.append(radio, element("span", "", String(i)));
        choices.append(label);
      }
      ratings.append(element("legend", "", follow ? t("How useful is it now?", "现在看，这篇论文有多大价值？")
        : t("How promising is the idea?", "你认为这个想法有多大价值？")), choices,
        wrap("row spread", minor(t("Limited", "有限")), minor(t("Exceptional", "很高"))));
      const note = element("textarea");
      note.maxLength = 2000;
      note.rows = 2;
      note.value = prior?.note || "";
      note.placeholder = follow ? t("What changed your mind?", "什么改变了你的判断？") :
        t("What is the insight? What would you test?", "核心思路是什么？你想验证什么？");
      const form = element("form");
      form.autocomplete = "off";
      note.spellcheck = false;
      form.append(ratings, field(t("Notes (optional)", "笔记（选填）"), note));
      const fieldName = element("input");
      fieldName.maxLength = 60;
      fieldName.placeholder = t("e.g. Optimization", "例如，优化理论");
      const ai = element("select");
      ai.append(new Option(t("No comparison", "不比较"),""));
      for (let i = 1; i <= 5; i++) ai.append(new Option(String(i),String(i)));
      const influence = element("input");
      influence.type = "checkbox";
      influence.checked = !!prior?.influenced;
      if (follow) {
        const check = field(t("This paper influenced my research", "这篇论文影响了我的研究"), influence);
        check.className = "check";
        check.prepend(influence);
        form.append(check);
      } else {
        const a = field(t("Field (optional)", "领域（选填）"), fieldName);
        const b = field(t("Manual AI score (optional)", "手填 AI 评分（选填）"), ai);
        a.className = b.className = "grow";
        form.append(wrap("row",a,b));
      }
      const save = element("button","primary",follow ? t("Save follow-up","保存回访") : t("Save & reveal","保存并揭晓"));
      save.type = "submit";
      const submit = async (fn, e) => {
        e.preventDefault();
        if (save.disabled || !e.isTrusted) return;
        save.disabled = true;
        try {
          await fn({score:Number(form.elements.namedItem("score").value), note:note.value, field:fieldName.value,
            ai:Number(ai.value), influenced:influence.checked});
        } catch (err) { showError(err); }
        finally { save.disabled = false; }
      };
      return {form,save, handle: fn => form.addEventListener("submit", e => submit(fn,e))};
    };

    const entrySummary = r => wrap("card stack",
      element("h3", "", t("First impression · ", "初评 · ") + r.score + "/5" + (r.field ? " · " + r.field : "")),
      r.note && text(r.note),
      minor([fmt(r.saved), r.ai && t("AI score ", "AI 评分 ") + r.ai + "/5"].filter(Boolean).join(" · ")));
    const revisitButton = r => button(r.follow ? t("Edit follow-up","编辑回访") : t("Revisit","立即回访"),
      ()=>revisit(r),"small");
    const sourceInfo = r => wrap("stack", element("h3", "", t("Source", "论文出处")),
      text(r.source || t("See the original page for publication details.", "请在原网页查看出版信息。")),
      r.rank && minor(r.rank));
    const after = (paper, entry, detail) => {
      if (!controls.valid(paper)) { close(); return; }
      controls.reveal(paper, true);
      show(wrap("", tag(t("Source revealed", "已揭晓出处")), h(paper.title)),
        sourceInfo(detail), entry ? entrySummary(entry) : minor(t("No review was saved.", "本次未保存评分。")),
        wrap("row spread rail", button(t("Hide again","重新隐藏"), () => { controls.reveal(paper,false); close(); },"quiet"),
          entry && revisitButton(entry),button(t("Back to paper","返回论文"),close,"primary")));
    };
    const review = async paper => {
      if (!controls.valid(paper)) return;
      const entry = await M.get(M.keyFor(paper));
      if (!controls.valid(paper)) return;
      const intro = wrap("", tag(t("First impression","盲读初评")), h(paper.title),
        paper.abstract && element("p","paper",paper.abstract));
      if (entry) {
        show(intro, entrySummary(entry), wrap("actions",button(t("View journal","阅读日志"),notebook),revisitButton(entry),
          button(t("Reveal source","揭晓出处"),()=>after(paper,entry,controls.details(paper)),"primary")));
        return;
      }
      const {form,save,handle} = scoring();
      form.append(minor(t("Saved on this device. Revisit anytime in your reading journal. Avoid sensitive notes on web pages.",
        "仅保存在本机，可随时在阅读日志中查看和回访。请勿在网页内输入敏感内容。")),
        wrap("row spread rail",button(t("Reveal without saving","只看出处，不保存"),
          () => after(paper,null,controls.details(paper)),"quiet"),save));
      handle(async values => {
        const detail = controls.details(paper);
        const record = await M.first(detail, values);
        if (dialog.open && form.isConnected) after(paper,record,detail);
      });
      show(intro, form);
    };

    const revisit = r => {
      const {form,save,handle} = scoring(r.follow, true);
      form.append(minor(t("Your first impression stays unchanged. Saving replaces any previous follow-up.",
        "初评会原样保留。保存后会更新这次回访。")),wrap("actions",button(t("Cancel","取消"),notebook),save));
      handle(async follow => { await M.revisit(r.id,follow); if (dialog.open && form.isConnected) await notebook(); });
      show(wrap("",tag(t("Follow-up","回访")),h(r.title)),form,details(t("Check first impression and source","查看初评及出处"),
        entrySummary(r),sourceInfo(r)));
    };
    const confirmRemove = r => {
      show(h(t("Delete this review?", "删除这条记录？")),text(r.title),
        minor(t("This removes your first impression and any follow-up from this device. This cannot be undone.",
          "将从本机删除这篇论文的初评与回访，删除后无法恢复。")),
        wrap("actions",button(t("Cancel","取消"),notebook),button(t("Delete","确认删除"),async()=>{
          await M.remove(r.id);
          await notebook();
        },"danger")));
    };
    const journalItem = r => {
      const link = element("a","",t("Open paper","打开原文"));
      link.href = r.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      return wrap("entry stack",
        minor([fmt(r.saved),r.field,t("Initial ","初评 ") + r.score + "/5",
          r.follow && t("Follow-up ","回访 ") + r.follow.score + "/5"].filter(Boolean).join(" · ")),
        element("h3","",r.title),
        details(t("Review and source","查看评价和出处"),entrySummary(r),sourceInfo(r),
          r.follow && wrap("card stack",element("h3","", t("Follow-up · ","回访 · ") + r.follow.score + "/5"),
            r.follow.note && text(r.follow.note),minor(fmt(r.follow.saved) + (r.follow.influenced ? t(" · Influenced my research"," · 影响了我的研究") : ""))),
          wrap("row",button(t("Delete","删除记录"),()=>confirmRemove(r),"quiet small danger"))),
        wrap("row spread",M.articleURL(r.url) && link,revisitButton(r)));
    };
    const weekly = () => {
      const topic = element("input");
      topic.autocomplete = "off";
      topic.spellcheck = false;
      topic.placeholder = t("A research problem or mathematical structure", "研究问题或数学结构");
      topic.maxLength = 300;
      const preview = element("textarea");
      preview.readOnly = true;
      preview.rows = 6;
      const update = () => {
        const day = new Date();
        day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
        const focus = topic.value.trim() || t("[my question]", "[我的问题]");
        preview.value = zh ?
          "本周（" + fmt(day) + " 起），请从三个与「" + focus + "」表面不同的领域，各推荐一篇在数学结构上相通的真实论文。逐篇给出问题、假设、核心方法和一个关键结果，先隐去作者、年份、刊会、引用、链接及结构对应关系，留给我自己找联系。待我回答后，再给出可核验的标题、出处和链接，解释联系与局限。无法核验的论文不要推荐。" :
          "For the week of " + fmt(day) + ", find three verified papers from different, seemingly unrelated fields sharing a mathematical structure with " + focus + ". First show only each problem, assumptions, idea and one result. Let me find the connections. After I respond, reveal titles, sources and links, explain the mapping and its limits. Omit unverifiable references.";
      };
      update();
      topic.addEventListener("input",update);
      const copy = button(t("Copy prompt","复制提示词"),async()=>{
        preview.select();
        try {
          await navigator.clipboard.writeText(preview.value);
          copy.textContent = t("Copied","已复制");
        } catch { copy.textContent = t("Select and copy manually","请手动复制选中文本"); }
      },"small");
      topic.addEventListener("input",()=>{ copy.textContent = t("Copy prompt","复制提示词"); });
      preview.setAttribute("aria-label",t("Weekly prompt","本周提示词"));
      return details(t("Weekly cross-field reading prompt","本周跨领域阅读提示词"),
        minor(t("Use a non-sensitive example. Copy it to an AI tool of your choice. VenueRank Lens sends nothing and does not schedule requests.",
          "请使用不含敏感信息的示例，再复制到你选择的 AI 工具。插件不会自动发送或定时请求。")),field(t("Research question","研究问题"),topic),preview,copy);
    };
    const notebook = async () => {
      const rows = await M.all();
      const s = M.stats(rows);
      const number = (caption, value) => wrap("",element("strong","",value),minor(caption));
      const group = (caption,groups) => groups.length && wrap("stack",element("h3","",caption),
        ...groups.map(g => text(g.key + " · " + g.count + t(" papers · avg ", " 篇 · 初评均值 ") +
          g.average + t(" · change ", " · 回访变化 ") + g.change)));
      const stats = details(t("Compare your judgments","查看判断变化"),
        text(t("Revisited ", "已回访 ") + s.reviewed + t(" · Influenced research ", " · 影响研究 ") + s.impact),
        group(t("By research field","按研究领域"),s.fields),group(t("By visible rank at reveal","按揭晓时读取到的等级"),s.ranks),
        s.compared && text(t("When your first rating differed from AI, the follow-up was closer to you / AI / tied: ",
          "初评与 AI 评分有分歧时，回访更接近你、AI 和持平的篇数依次为 ") +
          [s.closer, s.aiCloser, s.compared-s.closer-s.aiCloser].join(" / ")),
        minor(t("Change is the mean follow-up minus initial score for revisited papers. Ranks reflect available badges at reveal. AI scores are entered manually.",
          "变化为已回访论文的回访分减初评分的平均值。等级来自揭晓时可识别的会刊。AI 评分需手动填写。")));
      const query = element("input");
      query.type = "search";
      query.placeholder = t("Search titles, notes, fields…", "搜索标题、笔记、领域…");
      query.setAttribute("aria-label",query.placeholder);
      const filter = element("select");
      filter.setAttribute("aria-label",t("Filter by status","按状态筛选"));
      [t("All papers","全部记录"),t("Not revisited","未回访"),t("Revisited","已回访"),t("Influenced me","影响了我")].forEach((name,i)=>filter.append(new Option(name,String(i))));
      const list = wrap("");
      const refreshList = () => {
        const q = query.value.trim().toLowerCase();
        const relevant = rows.filter(r => [true,!r.follow,!!r.follow,r.follow?.influenced][filter.value] &&
          [r.title,r.note,r.field,r.rank,r.source,r.follow?.note].join(" ").toLowerCase().includes(q));
        list.replaceChildren();
        if (!relevant.length) list.append(minor(t("No matching reviews.","没有符合条件的记录。")));
        let end = 0;
        const more = button(t("Load more","加载更多"),()=>render(),"small");
        function render() {
          more.remove();
          for (const item of relevant.slice(end,end+20)) list.append(journalItem(item));
          end += 20;
          if (end < relevant.length) list.append(more);
        }
        render();
      };
      query.addEventListener("input",refreshList);
      filter.addEventListener("change",refreshList);
      refreshList();
      show(h(t("Reading journal","阅读日志")),
        wrap("stats",number(t("Saved","已记录"),rows.length),number(t("Not revisited","未回访"),s.pending),number(t("Mean rating","初评均值"),s.mean)),
        minor(t("Revisit anytime. Your initial rating stays unchanged on this device.",
          "随时查看或回访，初评会原样保存在本机。")),
        rows.length ? wrap("stack",wrap("row",wrap("grow",query),wrap("",filter)),list,
          button(t("Export all reviews as JSON","导出所有记录为 JSON"),()=>exportFile(rows),"quiet")) :
          wrap("card stack",element("h3","",t("Start with one paper","从一篇论文开始")),
            text(t("Switch to Blind, then choose Blind review beside a paper title.",
              "切换到「盲读」，点击论文旁的初评按钮。"))),
        wrap("stack rail",rows.length && stats,weekly()));
    };
    return {host, floating, notebook, review, close, isOpen: () => dialog.open, showError};
  }
  globalThis.BlindUI = Object.freeze({create, makeTrigger, profileHeader, watchTheme});
})();
