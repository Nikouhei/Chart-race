/**
 * フォントの追加（第7弾 N1／N6・2026-12）
 * - 「フォント」欄（#mainFont）で選ばれた Google Fonts を、選ばれたときだけ読み込む
 * - N1 無料: M PLUS Rounded 1c・Noto Serif JP・Zen Kaku Gothic New・BIZ UDPGothic
 * - N6 有料（premium_font）: Dela Gothic One・Yusei Magic・DotGothic16・Yuji Syuku
 *   選んでプレビューまでは無料、書き出しで判定（背景画像・自分のロゴと同じ）
 * - 英字フォント（2026-12-08 追加）: 無料 Montserrat・Poppins・Roboto Slab・Playfair Display、
 *   有料 Bebas Neue・Pacifico・Press Start 2P・Lobster。英語表示（?lang=en）では英字フォントを日本語フォントより上に並べる
 * - 選択肢は各ツールの HTML に直接書く（保存データの復元に間に合わせるため）。
 *   有料の選択肢には data-premium を付ける
 * - 書き出し前に ready(stage) で、画面に出ている文字の分まで読み込み終わるのを待つ
 */
(function () {
  "use strict";

  // CSS の font-family 名 → Google Fonts の family 指定
  var GOOGLE = {
    "M PLUS Rounded 1c": "M+PLUS+Rounded+1c:wght@400;700",
    "Noto Serif JP": "Noto+Serif+JP:wght@400;700",
    "Zen Kaku Gothic New": "Zen+Kaku+Gothic+New:wght@400;700",
    "BIZ UDPGothic": "BIZ+UDPGothic:wght@400;700",
    "Dela Gothic One": "Dela+Gothic+One",
    "Yusei Magic": "Yusei+Magic",
    "DotGothic16": "DotGothic16",
    "Yuji Syuku": "Yuji+Syuku",
    // 英字フォント（日本語の文字は入っていないので、日本語は標準の書体で出る）
    "Montserrat": "Montserrat:wght@400;700",
    "Poppins": "Poppins:wght@400;700",
    "Roboto Slab": "Roboto+Slab:wght@400;700",
    "Playfair Display": "Playfair+Display:wght@400;700",
    "Bebas Neue": "Bebas+Neue",
    "Pacifico": "Pacifico",
    "Press Start 2P": "Press+Start+2P",
    "Lobster": "Lobster"
  };
  var DEFAULT = "'Helvetica Neue', Arial, sans-serif";
  var loaded = {};

  function sel() { return document.getElementById("mainFont"); }
  // "'Dela Gothic One', sans-serif" → "Dela Gothic One"
  function familyOf(value) {
    var m = String(value || "").match(/^\s*'?([^',]+)'?/);
    return m ? m[1].trim() : "";
  }

  function load(family) {
    if (!GOOGLE[family] || loaded[family]) return;
    loaded[family] = true;
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=" + GOOGLE[family] + "&display=swap";
    document.head.appendChild(link);
  }

  function current() { var s = sel(); return s ? s.value : ""; }

  function isPremium() {
    var s = sel();
    var o = s && s.options[s.selectedIndex];
    return !!(o && o.hasAttribute("data-premium"));
  }

  // 有料フォントを標準に戻す（「有料機能を外して書き出す」）
  function strip() {
    var s = sel();
    if (!s || !isPremium()) return;
    s.value = DEFAULT;
    s.dispatchEvent(new Event("input", { bubbles: true }));
    s.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // 書き出し前：選ばれたフォントを、画面に出ている文字の分まで読み込む
  // （Google Fonts の日本語は文字ごとに分割されているので、使う文字を渡して読み込ませる）
  function ready(stage) {
    var family = familyOf(current());
    if (!GOOGLE[family] || !document.fonts || !document.fonts.load) return Promise.resolve();
    load(family);
    var text = ((stage && stage.textContent) || "") + "0123456789年月日位";
    // 長すぎると遅いので、使われている文字を重複なしで渡す
    var uniq = Array.from(new Set(Array.from(text.replace(/\s+/g, "")))).join("").slice(0, 3000);
    var q = "'" + family + "'";
    var wait = Promise.all([
      document.fonts.load("400 32px " + q, uniq),
      document.fonts.load("700 32px " + q, uniq)
    ]).catch(function () {});
    // 回線が遅くても書き出しが止まらないよう、8秒で先に進む
    return Promise.race([wait, new Promise(function (r) { setTimeout(r, 8000); })]);
  }

  function onChange() {
    var family = familyOf(current());
    load(family);
    if (GOOGLE[family] && document.fonts && document.fonts.load) {
      // 読み込み終わったら描き直してもらう（文字幅が変わるため）
      document.fonts.load("400 32px '" + family + "'", "あア亜Aa1").then(function () {
        window.dispatchEvent(new Event("resize"));
      }).catch(function () {});
    }
    if (isPremium() && typeof window.grsTrack === "function") {
      try { window.grsTrack("feature_toggle", { button_id: "premiumFont", button_label: family }); } catch (e) {}
    }
  }

  // 英語表示では英字フォントのグループを日本語フォントより上に出す
  function orderGroups(s) {
    var lang = (window.I18N && window.I18N.lang) || new URLSearchParams(location.search).get("lang") || document.documentElement.lang || "ja";
    if (String(lang).indexOf("ja") === 0) return;
    var groups = s.querySelectorAll("optgroup");
    var firstJa = null;
    // 標準（端末のフォント）は先頭のまま、英字フォントを日本語フォントの前へ
    for (var i = 0; i < groups.length; i++) if (!groups[i].hasAttribute("data-font-group")) { firstJa = groups[i]; break; }
    if (!firstJa) return;
    for (var j = 0; j < groups.length; j++) if (groups[j].getAttribute("data-font-group") === "latin") s.insertBefore(groups[j], firstJa);
  }

  function init() {
    var s = sel();
    if (!s) return;
    orderGroups(s);
    s.addEventListener("change", onChange);
    // 保存データの復元などで値が入ったとき用（change が飛ばない場合がある）
    load(familyOf(s.value));
    setTimeout(function () { load(familyOf(s.value)); }, 1500);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  window.GRSFonts = { isPremium: isPremium, strip: strip, ready: ready, load: load };
})();
