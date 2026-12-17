/*!
 * analytics.js — GraphRace Studio の行動計測（GA4 カスタムイベント）
 *
 * 各ページの gtag スニペットの「後」に読み込むだけで動く。HTML 側の個別改修は不要。
 *   <script src="../shared/analytics.js?v=2026121503" defer></script>
 *
 * ── 送るイベント（GA4 のイベント名）──────────────────────────
 *   tool_open        ツール画面を開いた            （/app/ や単体ツールページ）
 *   tool_engaged     ツール画面で最初に操作した    （1ページ表示につき1回）
 *   tool_link_click  LP・ブログ・トップからツールへのリンクを押した
 *   ai_guide_copy    使い方ガイドの「AIに聞く」でコピーした（file_kind=資料ID、via=text|url。コピー処理はガイドのページ内）
 *   tool_ui_click    ツール内のボタン操作（下の SEMANTIC に無いもの全部）
 *   preview_start    再生プレビュー／レース開始
 *   export_start     書き出し・録画ボタンを押した
 *   export_complete  動画／画像ファイルが実際に保存された
 *   file_save        CSV・Excel・バックアップ等のデータ保存
 *   file_import      CSV／Excel／画像などをファイル選択で読み込んだ
 *   project_save / project_backup / project_import / data_download / stock_fetch
 *   js_error         このサイトのスクリプトで起きたエラー（1ページ3件まで）
 *
 * ── 今後ボタンを足すとき ─────────────────────────────────
 *   HTML に data-track を付けるだけで、そのイベント名で送られる。
 *     <button data-track="upgrade_click" data-track-plan="lifetime">透かしなしで書き出す</button>
 *     → gtag('event','upgrade_click',{ plan:'lifetime', tool_name:..., ... })
 *   JS から直接送る場合は window.grsTrack('survey_submit', { price:'1980' })
 *
 * ── 全イベント共通のパラメータ ────────────────────────────
 *   ページ側で window.grsDefaultParams = function(){ return { tool_mode:'3d' }; } を定義すると、
 *   送るたびに呼ばれ、その値が全イベントに付く（個別に渡した同名の値が優先）。
 *   格付けダービーが2D/3Dのモード（tool_mode）を全イベントに付けるのに使う。
 *
 * ── 本番以外では送信しない ───────────────────────────────
 *   graphrace-studio.com 以外（localhost・*.pages.dev）では送信せず console に出すだけ。
 *   本番で DebugView に流したいときは URL に ?grs_debug=1 を付ける（以後そのブラウザで有効）。
 */
(function () {
  "use strict";
  if (window.__grsAnalytics) return;
  window.__grsAnalytics = true;

  var HOST = location.hostname;
  var IS_PROD = /(^|\.)graphrace-studio\.com$/.test(HOST);
  var DEBUG = false;
  try {
    if (/[?&]grs_debug=1/.test(location.search)) localStorage.setItem("grs_debug", "1");
    if (/[?&]grs_debug=0/.test(location.search)) localStorage.removeItem("grs_debug");
    DEBUG = localStorage.getItem("grs_debug") === "1";
  } catch (e) {}

  // ── ページの分類 ──────────────────────────────────────
  var TOOLS = [
    [/^\/bar-chart-race(\/|$)/, "bar_chart_race"],
    [/^\/regular-chart(\/|$)/, "line_chart_race"],
    [/^\/pie-chart-race(\/|$)/, "pie_chart_race"],
    [/^\/stock-race\/app-bar(\/|$)/, "stock_race_bar"],
    [/^\/stock-race(\/|$)/, "stock_race_line"],
    [/^\/horse-race(-2d)?-ranking-maker(\/|$)/, "horse_race"],   // 2D・3D は別ページだが同じツール（違いは tool_mode）
    [/^\/ranking-video-maker(\/|$)/, "ranking_video"],
    [/^\/tournament-bracket-animator(\/|$)/, "tournament_bracket"],
    [/^\/amidakuji-maker(\/|$)/, "amidakuji"]
  ];
  // LP とツールが1ページに同居しているもの
  var SINGLE_PAGE_TOOLS = { horse_race: 1, amidakuji: 1 };

  function classify(pathname) {
    var tool = "";
    for (var i = 0; i < TOOLS.length; i++) {
      if (TOOLS[i][0].test(pathname)) { tool = TOOLS[i][1]; break; }
    }
    var type;
    if (/^\/blog(\/|$)/.test(pathname)) type = "blog";
    else if (pathname === "/" || pathname === "/index.html") type = "home";
    else if (tool && /\/app(-bar)?(\/|$)/.test(pathname)) type = "app";
    else if (tool && /\/guide(\/|$)/.test(pathname)) type = "guide";   // 使い方ガイド（ツール画面ではないので tool_open は出さない）
    else if (tool && SINGLE_PAGE_TOOLS[tool]) type = "tool_page";
    else if (tool) type = "lp";
    else type = "other";
    return { tool: tool, type: type };
  }

  // 表示言語。SEOページは URL の先頭（/en/ など。無ければ日本語）、ツール画面は ?lang=（shared/i18n.js）
  var LANG_PREFIX = /^\/([a-z]{2})(?=\/)/;
  function siteLanguage() {
    if (window.I18N && window.I18N.getLocale && !LANG_PREFIX.test(location.pathname)) return window.I18N.getLocale();
    var m = location.pathname.match(LANG_PREFIX);
    return m ? m[1] : "ja";
  }
  // 言語の接頭辞を外してから分類する（/en/bar-chart-race/ も bar_chart_race の LP として数える）
  function stripLang(pathname) {
    var m = pathname.match(LANG_PREFIX);
    if (!m) return pathname;
    var rest = pathname.slice(m[0].length);
    return rest || "/";
  }

  var PAGE = classify(stripLang(location.pathname));
  var IS_TOOL_SCREEN = PAGE.type === "app" || PAGE.type === "tool_page";

  // 購入の集計用：最後に見たツールの slug を覚えておく（料金ページで referrer が無いとき＝新しいタブ・直接アクセス・言語切替の補い）。
  // 個人情報は入らない（URL の1階層目だけ）。料金ページ（src/components/PricingPage.astro の readSource）が読む
  if (PAGE.tool && PAGE.type !== "other") {
    try {
      var seg0 = stripLang(location.pathname).split("/")[1] || "";
      if (/^[a-z0-9-]{1,40}$/.test(seg0)) localStorage.setItem("grs_last_tool", JSON.stringify({ s: seg0, t: Date.now() }));
    } catch (e) {}
  }
  var OPENED_AT = Date.now();

  // ── 送信 ──────────────────────────────────────────────
  function track(name, params) {
    var p = { tool_name: PAGE.tool || "none", page_type: PAGE.type, site_language: siteLanguage() };
    // ページ側が window.grsDefaultParams を定義していれば、その値を全イベントに足す（例：格付けダービーの tool_mode）
    if (typeof window.grsDefaultParams === "function") {
      try {
        var dp = window.grsDefaultParams() || {};
        for (var dk in dp) if (dp[dk] !== undefined && dp[dk] !== null && dp[dk] !== "") p[dk] = dp[dk];
      } catch (e) {}
    }
    if (params) for (var k in params) if (params[k] !== undefined && params[k] !== null && params[k] !== "") p[k] = params[k];
    if (DEBUG && IS_PROD) p.debug_mode = true;
    if (!IS_PROD || DEBUG) { try { console.log("[grs-analytics]", name, p); } catch (e) {} }
    if (!IS_PROD) return;
    if (typeof window.gtag === "function") window.gtag("event", name, p);
  }
  window.grsTrack = track;

  // ── ユーザーのプラン（GA4 ユーザープロパティ plan_tier）──────────────
  // free=ライセンスなし / pass7・event30・monthly・yearly=有効なライセンス / expired=保存済みだが失効・返金などで無効
  // GA4 では「ユーザー」スコープのカスタムディメンションに登録する（イベント単位の上限50とは別枠）。個人情報（キー・メール）は送らない。
  var LS_LICENSE_KEY = "grs_license_v1", lastTier = null;
  function currentTier() {
    var lic = null;
    try { var raw = localStorage.getItem(LS_LICENSE_KEY); lic = raw ? JSON.parse(raw) : null; } catch (e) {}
    if (!lic || !lic.key) return "free";
    if (!lic.valid) return "expired";
    var p = String(lic.plan || "");
    return /yearly/.test(p) ? "yearly" : /monthly/.test(p) ? "monthly" : /pass7/.test(p) ? "pass7" : /event30/.test(p) ? "event30" : "paid";
  }
  function refreshTier() {
    var t = currentTier();
    if (t === lastTier) return;
    lastTier = t;
    if (IS_PROD && typeof window.gtag === "function") window.gtag("set", "user_properties", { plan_tier: t });
    if (!IS_PROD || DEBUG) { try { console.log("[grs-analytics] plan_tier", t); } catch (e) {} }
  }
  window.grsRefreshTier = refreshTier; // 購入完了ページ・ライセンス確認後に呼ぶ
  window.addEventListener("grs-license-change", refreshTier);
  window.addEventListener("storage", function (e) { if (e.key === null || e.key === LS_LICENSE_KEY) refreshTier(); });
  refreshTier();

  function clip(s, n) {
    s = String(s || "").replace(/\s+/g, " ").trim();
    return s.length > n ? s.slice(0, n) : s;
  }
  function secSinceOpen() { return Math.round((Date.now() - OPENED_AT) / 1000); }

  // ── ツール画面を開いた／最初に操作した ─────────────────────
  if (IS_TOOL_SCREEN) {
    track("tool_open", { from_sample: /[?&]sample=[^&]/.test(location.search) ? "yes" : "no" });
  }
  var engaged = false;
  function markEngaged(how) {
    if (engaged || !IS_TOOL_SCREEN) return;
    engaged = true;
    track("tool_engaged", { engage_action: how, seconds_to_engage: secSinceOpen() });
  }

  // ── ボタンID → 意味のあるイベント名 ───────────────────────
  // 値が関数なら tool_name を見て出し分け。ここに無いボタンは tool_ui_click で送る。
  var SEMANTIC = {
    startBtn: "preview_start",
    "rv-play": "preview_start",
    "tt-play": "preview_start",
    btnAllStart: "preview_start",
    timelinePlayBtn: "preview_start", // バーチャート・線グラフのタイムライン再生ボタン（再生／一時停止を兼ねる）
    recBtn: ["export_start", { export_format: "webm" }],
    btnConfirmDownloadImage: ["export_start", { export_format: "png" }],
    saveProjectBtn: "project_save",
    exportProjectBtn: "project_backup",
    importProjectBtn: "project_import",
    stockFetchBtn: "stock_fetch"
  };
  // data-corner-action などの属性値 → イベント名
  var SEMANTIC_ACTION = {
    "download-csv": ["data_download", { file_ext: "csv" }],
    "download-excel": ["data_download", { file_ext: "xlsx" }]
  };

  // 連打（再生／一時停止の往復など）で同じボタンを短時間に何度も送らない
  var lastSent = {};
  function throttled(key, ms) {
    var now = Date.now();
    if (lastSent[key] && now - lastSent[key] < ms) return true;
    lastSent[key] = now;
    return false;
  }

  function buttonKey(el) {
    return el.getAttribute("data-track-id") || el.id ||
      el.getAttribute("data-corner-action") || el.getAttribute("data-action") ||
      el.getAttribute("data-mode") || el.getAttribute("data-tab") || el.getAttribute("name") || "";
  }
  function dataTrackParams(el) {
    var out = {};
    for (var i = 0; i < el.attributes.length; i++) {
      var a = el.attributes[i];
      if (a.name.indexOf("data-track-") === 0 && a.name !== "data-track-id") {
        out[a.name.slice(11).replace(/-/g, "_")] = clip(a.value, 100);
      }
    }
    return out;
  }

  function extOf(name) {
    var m = /\.([a-z0-9]{2,5})(?:$|\?)/i.exec(String(name || ""));
    return m ? m[1].toLowerCase() : "";
  }
  function kindOf(ext) {
    if (/^(webm|mp4|mov|gif)$/.test(ext)) return "video";
    if (/^(png|jpe?g|webp|svg)$/.test(ext)) return "image";
    if (/^(csv|xlsx?|tsv)$/.test(ext)) return "data";
    if (/^(json|grs)$/.test(ext)) return "project";
    return "other";
  }
  // ファイル名から日時などの数字を落として、集計しやすくする
  function normalizeFileName(name) {
    return clip(String(name || "").replace(/[_-]?\d{6,}/g, "").replace(/\d{4}-\d{2}-\d{2}[T_ ]?[\d:.-]*/g, ""), 60);
  }

  function trackDownload(fileName, via) {
    var ext = extOf(fileName);
    var kind = kindOf(ext);
    var p = { file_ext: ext, file_kind: kind, file_name: normalizeFileName(fileName), via: via, seconds_since_open: secSinceOpen() };
    track(kind === "video" || kind === "image" ? "export_complete" : "file_save", p);
  }

  // クリック時点（ボタンの処理より前）に一時停止の表示になっているか
  function isPauseClick(btn) {
    var label = (btn.getAttribute("aria-label") || "") + " " + (btn.textContent || "");
    if (/一時停止|pause/i.test(label)) return true;
    // アイコンだけのボタン：一時停止アイコン（縦棒2本の rect）が出ていれば再生中
    return !!btn.querySelector("svg rect") && !btn.querySelector("svg path");
  }

  // ── クリックの委譲 ─────────────────────────────────────
  document.addEventListener("click", function (ev) {
    var t = ev.target;
    if (!t || !t.closest) return;

    // 1) data-track 指定（最優先）
    var tracked = t.closest("[data-track]");
    if (tracked) {
      var name = tracked.getAttribute("data-track");
      if (name && !throttled("dt:" + name + buttonKey(tracked), 500)) {
        var p1 = dataTrackParams(tracked);
        p1.button_id = buttonKey(tracked) || undefined;
        p1.button_label = clip(tracked.textContent, 40) || undefined;
        track(name, p1);
      }
      markEngaged("click");
      return;
    }

    // 2) リンク
    var a = t.closest("a[href]");
    if (a) {
      if (a.hasAttribute("download")) {
        trackDownload(a.getAttribute("download") || a.href, "link");
        markEngaged("download");
        return;
      }
      var url;
      try { url = new URL(a.href, location.href); } catch (e) { return; }
      if (url.origin !== location.origin) return;
      var dest = classify(stripLang(url.pathname));
      if (!dest.tool) return;
      if (url.pathname === location.pathname) return;
      // ツール間の切替（app → 別app）も、LP→app の遷移もここで拾える
      track("tool_link_click", {
        target_tool: dest.tool,
        target_page_type: dest.type,
        link_text: clip(a.textContent, 40),
        link_url: clip(url.pathname + url.search, 100)
      });
      return;
    }

    // 3) ツール画面のボタン
    if (!IS_TOOL_SCREEN) return;
    var btn = t.closest("button, [role='button'], [role='tab'], input[type='button'], input[type='submit']");
    if (!btn) return;
    var key = buttonKey(btn);
    var label = clip(btn.getAttribute("aria-label") || btn.textContent || btn.value, 40);
    markEngaged("click");

    var sem = SEMANTIC[btn.id] || SEMANTIC_ACTION[btn.getAttribute("data-corner-action")];
    // 再生／一時停止を兼ねるボタンで「一時停止」を押したときは preview_start にしない
    if (sem === "preview_start" && isPauseClick(btn)) {
      if (throttled("b:pause" + key, 1000)) return;
      track("tool_ui_click", { button_id: key || "(no-id)", button_label: "一時停止" });
      return;
    }
    if (sem) {
      var evName = typeof sem === "string" ? sem : sem[0];
      var extra = typeof sem === "string" ? {} : sem[1];
      if (throttled("s:" + evName + key, 1500)) return;
      var p2 = { button_id: key, button_label: label, seconds_since_open: secSinceOpen() };
      for (var k in extra) p2[k] = extra[k];
      if (evName === "stock_fetch") {
        var q = document.getElementById("stockRangePreset");
        if (q && q.value) p2.stock_range = clip(q.value, 30);
      }
      track(evName, p2);
      return;
    }
    if (throttled("b:" + (key || label), 1000)) return;
    track("tool_ui_click", { button_id: key || "(no-id)", button_label: label });
  }, true);

  // ── プログラムから a.click() される保存（動画書き出し・PNG・CSV など）──
  // DOM に挿入されていない <a download> の click() はドキュメントまで伝播しないため、ここで拾う
  try {
    var origClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      try {
        if (this.hasAttribute("download") && !this.isConnected) {
          trackDownload(this.getAttribute("download") || this.download, "script");
        }
      } catch (e) {}
      return origClick.apply(this, arguments);
    };
  } catch (e) {}

  // ── ファイル読み込み ──────────────────────────────────
  document.addEventListener("change", function (ev) {
    var el = ev.target;
    // アスペクト比のプリセット（select）を変えたとき
    if (el && el.tagName === "SELECT" && el.id === "aspectRatioPreset") {
      track("tool_ui_click", { button_id: el.id, button_label: clip(el.value, 40) });
      markEngaged("input");
      return;
    }
    // 空欄の年の扱い（その年は出さない／前後の値をつなぐ）
    if (el && el.tagName === "SELECT" && el.id === "emptyCellMode") {
      track("tool_ui_click", { button_id: el.id, button_label: el.value });
      markEngaged("input");
      return;
    }
    // テロップの表示場所（グラフの上／下）
    if (el && el.tagName === "SELECT" && el.id === "telopPosition") {
      track("tool_ui_click", { button_id: el.id, button_label: el.value });
      markEngaged("input");
      return;
    }
    // 数字の幅をそろえる（チェックボックス）
    if (el && el.tagName === "INPUT" && el.id === "fixedDigitWidth") {
      track("tool_ui_click", { button_id: el.id, button_label: el.checked ? "on" : "off" });
      markEngaged("input");
      return;
    }
    if (!el || el.tagName !== "INPUT") return;
    if (el.type === "file") {
      if (!el.files || !el.files.length) return;
      var f = el.files[0];
      var ext = extOf(f.name);
      track("file_import", { input_id: el.id || el.name || "(no-id)", file_ext: ext, file_kind: kindOf(ext), file_count: el.files.length });
      markEngaged("file_import");
    } else if (IS_TOOL_SCREEN) {
      markEngaged("input");
    }
  }, true);
  document.addEventListener("paste", function () { markEngaged("paste"); }, true);

  // ── このサイトのスクリプトで起きたエラー（書き出し失敗の発見用）──
  // 同じエラーが描画ループなどで繰り返し起きても、同じ内容は1セッション1回だけ送る（sessionStorage で覚える）
  var errCount = 0, errSeen = {};
  try { errSeen = JSON.parse(sessionStorage.getItem("grs_err_seen") || "{}") || {}; } catch (e) {}
  window.addEventListener("error", function (ev) {
    if (errCount >= 3) return;
    var src = ev && ev.filename ? String(ev.filename) : "";
    if (src && src.indexOf(location.origin) !== 0) return; // 拡張機能などは除外
    var key = location.pathname + "|" + clip(ev && ev.message, 100);
    if (errSeen[key]) return;
    errSeen[key] = 1;
    try { sessionStorage.setItem("grs_err_seen", JSON.stringify(errSeen)); } catch (e) {}
    errCount++;
    track("js_error", { error_message: clip(ev && ev.message, 100), error_source: clip(src.replace(location.origin, ""), 80), error_line: ev && ev.lineno });
  });
})();
