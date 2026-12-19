/*!
 * ai-helper.js — 「AIでデータを作る」ポップアップ（ツール画面共通）
 *
 * ユーザーがテーマを入れ →「頼む文をコピー」→ ChatGPT・Claude・Gemini などに貼る →
 * AI の返事をそのまま貼り付けて読み込む、までをツールの中で済ませるための部品。
 * AI には何も送らない（コピーと貼り付けだけ。データは外に出ない）。
 *
 * 使い方（ツール側）:
 *   GRSAIHelper.init({
 *     button: document.getElementById('aiHelperBtn'),   // 開くボタン（文言は HTML 側に日本語で書く）
 *     prompt: { ja: (theme, cols) => '…', en: (theme, cols) => '…' },   // 頼む文（表示言語で切り替える）。cols = 選んだ列の指定（CSVの形式の見出しの行に入れる）
 *     onImport: table => { … },                         // 2次元配列（1行目が見出し）。失敗時は Error を投げる
 *   });
 *   ?ai=1 で開かれたときは自動でポップアップを開き、URL から ai だけを消す（?sample= があるときは開かない）。
 *
 * 計測:
 *   ai_helper_open  { via: tool | file_tab | lp | skill } … ポップアップを開いた（skill = スキルを入れた AI が案内した ?ai=1&ref=skill）
 *   スキル（/ai/graphrace-studio-data.zip・SKILL.md）のダウンロードは analytics.js が自動で file_save にする
 *   ai_prompt_copy  { via: tool | lp }   … 頼む文をコピーした
 *   file_import     { via: ai_paste, file_ext: csv|tsv|md } … 貼り付けで読み込んだ
 */
(function () {
  "use strict";
  if (window.GRSAIHelper) return;

  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg>';
  var cfg = null, overlay = null, via = "tool";

  // 配布スキル（ai-skill/graphrace-studio-data/SKILL.md）の版。スキルを直したらここも更新する。
  // SKILL.md の見出し「（YYYY-MM-DD 版）」と違うと build/skill-zip.mjs がビルドを止める。
  var SKILL_VERSION = "2026-12-19";
  var SKILL_CHANGE = "前に入れた方へ：コードを動かせる環境なら、開くだけの共有リンクを作って渡せるようになりました（長いときは「開く」ボタンつきのページで）。入れ直すと反映されます。"; // 何が変わったかを1行で
  var SKILL_NEW_DAYS = 30; // 更新から何日のあいだバッジを目立たせるか

  function track(name, params) { if (window.grsTrack) window.grsTrack(name, params || {}); }
  function isEn() { return !!(window.I18N && !window.I18N.isDefault()); }
  function t(s) { return (window.I18N && window.I18N.translate) ? window.I18N.translate(s) : s; }

  function ensureStyles() {
    if (document.getElementById("grs-ai-style")) return;
    var s = document.createElement("style");
    s.id = "grs-ai-style";
    s.textContent =
      ".grs-ai-btn{display:inline-flex;align-items:center;gap:5px;width:auto;min-width:0;margin:0;padding:5px 10px;border-radius:999px;" +
        "border:1.5px solid var(--accent,#6E62F0);background:#fff;color:var(--accent,#6E62F0);font-size:12px;font-weight:700;line-height:1.2;cursor:pointer;white-space:nowrap}" +
      ".grs-ai-btn:hover{background:color-mix(in srgb,var(--accent,#6E62F0) 10%,#fff)}" +
      ".grs-ai-btn svg{width:14px;height:14px;display:block}" +
      ".grs-ai-ov{position:fixed;inset:0;z-index:5000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(16,18,22,.45)}" +
      ".grs-ai-ov[hidden]{display:none}" +
      ".grs-ai-box{position:relative;width:520px;max-width:100%;max-height:calc(100vh - 32px);overflow:auto;box-sizing:border-box;padding:22px 22px 18px;" +
        "border-radius:14px;background:#fff;color:#1b1f27;box-shadow:0 16px 40px rgba(16,18,22,.25);font-size:13px;line-height:1.6}" +
      ".grs-ai-box h2{margin:0 30px 4px 0;font-size:17px;display:flex;align-items:center;gap:6px}" +
      ".grs-ai-box h2 svg{width:18px;height:18px;color:var(--accent,#6E62F0)}" +
      ".grs-ai-lead{margin:0 0 14px;color:#5b6270;font-size:12px}" +
      ".grs-ai-step{margin:0 0 14px;padding:12px;border:1px solid #e6e7ea;border-radius:10px}" +
      ".grs-ai-step h3{margin:0 0 8px;font-size:13px;display:flex;gap:8px;align-items:center}" +
      ".grs-ai-num{flex:none;width:20px;height:20px;border-radius:50%;background:var(--accent,#6E62F0);color:#fff;font-size:12px;display:flex;align-items:center;justify-content:center}" +
      ".grs-ai-box input[type=text],.grs-ai-box textarea{width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid #cfd2d8;border-radius:8px;background:#fff;color:#1b1f27;font-size:13px;font-family:inherit}" +
      ".grs-ai-box textarea{min-height:110px;resize:vertical;font-family:ui-monospace,Menlo,monospace;font-size:12px}" +
      ".grs-ai-row{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}" +
      ".grs-ai-main{flex:1 1 auto;min-height:38px;margin:0;border:0;border-radius:8px;background:var(--accent,#6E62F0);color:#fff;font-size:13px;font-weight:700;cursor:pointer}" +
      ".grs-ai-main:hover{background:var(--accent-strong,#5A4FE0)}" +
      ".grs-ai-note{margin:6px 0 0;font-size:11px;color:#5b6270}" +
      ".grs-ai-msg{margin:6px 0 0;font-size:12px;min-height:1em}" +
      ".grs-ai-msg.is-ok{color:#1a7f37}.grs-ai-msg.is-err{color:#c62828}" +
      ".grs-ai-box details{margin-top:8px;font-size:11px;color:#5b6270}" +
      ".grs-ai-box details pre{white-space:pre-wrap;margin:6px 0 0;padding:8px;background:#f5f6f8;border-radius:6px;max-height:160px;overflow:auto}" +
      ".grs-ai-x{position:absolute;top:10px;right:10px;width:30px;height:30px;min-width:0;margin:0;padding:0;border:0;border-radius:6px;background:transparent;color:#5b6270;font-size:20px;line-height:1;cursor:pointer}" +
      ".grs-ai-x:hover{background:#f0f1f3}" +
      ".grs-ai-toast{position:fixed;left:50%;bottom:120px;transform:translate(-50%,8px);z-index:100000;background:#111827;color:#fff;padding:12px 20px;border-radius:10px;font-size:15px;font-weight:600;box-shadow:0 8px 24px rgba(0,0,0,.2);opacity:0;transition:opacity .25s,transform .25s;pointer-events:none}" +
      ".grs-ai-toast.show{opacity:1;transform:translate(-50%,0)}" +
      ".grs-ai-skill{margin-top:14px;padding-top:12px;border-top:1px dashed #d8dae0}" +
      ".grs-ai-skill-t{margin:0 0 4px;font-size:12px;font-weight:700}" +
      ".grs-ai-ver{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:999px;font-size:10.5px;font-weight:600;color:#6b7280;background:#f1f2f5;vertical-align:1px}" +
      ".grs-ai-ver.is-new{color:#fff;background:var(--accent,#6E62F0)}" +
      ".grs-ai-dl{flex:1 1 auto;display:flex;align-items:center;justify-content:center;min-height:34px;padding:0 10px;border:1.5px solid var(--accent,#6E62F0);border-radius:8px;" +
        "color:var(--accent,#6E62F0);background:#fff;font-size:12px;font-weight:700;text-decoration:none}" +
      ".grs-ai-dl:hover{background:color-mix(in srgb,var(--accent,#6E62F0) 10%,#fff)}" +
      ".grs-ai-opts{margin-top:10px;display:grid;grid-template-columns:auto 1fr;gap:8px 10px;align-items:start}" +
      ".grs-ai-opt-l{padding-top:5px;font-size:12px;font-weight:700;color:#3a404c;white-space:nowrap}" +
      ".grs-ai-seg{display:flex;flex-wrap:wrap;gap:6px}" +
      ".grs-ai-seg label{position:relative;display:inline-flex;align-items:center;margin:0;padding:4px 11px;text-transform:none;letter-spacing:normal;border:1.5px solid #d4d7dd;border-radius:999px;background:#fff;color:#3a404c;font-size:12px;font-weight:600;line-height:1.4;cursor:pointer}" +
      ".grs-ai-seg input{position:absolute;opacity:0;pointer-events:none}" +
      ".grs-ai-seg label:has(input:checked){border-color:var(--accent,#6E62F0);background:color-mix(in srgb,var(--accent,#6E62F0) 10%,#fff);color:var(--accent,#6E62F0)}" +
      ".grs-ai-seg label:has(input:focus-visible){outline:2px solid var(--accent,#6E62F0);outline-offset:1px}" +
      ".grs-ai-box input.grs-ai-cat-in{grid-column:2;padding:6px 10px;font-size:12px}" +
      ".grs-ai-box input.grs-ai-cat-in[hidden]{display:none}" +
      ".grs-ai-opts .grs-ai-note{grid-column:2;margin:-4px 0 0}";
    document.head.appendChild(s);
  }

  // 「更新 2026/11/29」バッジ。更新から SKILL_NEW_DAYS 日は色付き、それ以降は灰色
  function skillBadge() {
    var d = new Date(SKILL_VERSION + "T00:00:00");
    var fresh = (Date.now() - d.getTime()) < SKILL_NEW_DAYS * 86400000;
    return ' <span class="grs-ai-ver' + (fresh ? ' is-new' : '') + '">' + t("更新") + ' ' + SKILL_VERSION.replace(/-/g, "/") + '</span>';
  }

  // ポップアップで選んだ列の指定（カテゴリ・画像）を、頼む文の「CSVの形式」の行にする。
  // ツール側の頼む文は (theme, cols) => `…${cols}…` の形で、見出しの行の位置に cols を入れる。
  // 画像URL列は「付けない」でも消さない（読み込み時に 項目名,(カテゴリ,)画像URL,期間… を前提にしているため）。
  function columnSpec(en) {
    var cat = overlay ? overlay.querySelector('input[name="grsAiCat"]:checked').value : "auto";
    var catText = overlay ? overlay.querySelector("#grsAiCatText").value.trim().replace(/[\r\n]+/g, " ") : "";
    var img = overlay ? overlay.querySelector('input[name="grsAiImg"]:checked').value : "flag";
    var L = [];
    if (en) {
      L.push(cat === "custom"
        ? '- Row 1 is the header: "Name,Category,Image URL,period1,period2,..." (for years, just the number, e.g. 2000)'
        : '- Row 1 is the header: "Name,Image URL,period1,period2,..." (for years, just the number, e.g. 2000)');
      if (cat === "custom") L.push(catText
        ? '- Category column: the group each item belongs to, grouped by "' + catText + '". Spell each group name the same way every time'
        : '- Category column: pick one natural way to group the items for colouring (e.g. continent, league, industry) and put each item\'s group name. Spell each group name the same way every time');
      if (cat === "auto") L.push('- Category column: if the items have a natural grouping for colouring (e.g. continent, league, industry), add a column with the header "Category" as column 2 ("Name,Category,Image URL,period1,...") and put each item\'s group name. If there is no natural grouping, do not add this column');
      if (img === "flag") L.push("- Image URL column: if the items are countries/territories, use flags (https://flagcdn.com/w320/<lowercase ISO code>.png, e.g. jp, us). Otherwise leave it empty (no logos or photos you cannot confirm are free to use)");
      if (img === "own") L.push("- Image URL column: leave every cell empty (the user will add their own images later). Do not look for logo or photo URLs. Keep the column itself");
      if (img === "none") L.push("- Image URL column: leave every cell empty (no images). Keep the column itself");
    } else {
      L.push(cat === "custom"
        ? "- 1行目は見出しで「項目名,カテゴリ,画像URL,期間1,期間2,…」とする（期間は年なら 2000 のように数字だけ）"
        : "- 1行目は見出しで「項目名,画像URL,期間1,期間2,…」とする（期間は年なら 2000 のように数字だけ）");
      if (cat === "custom") L.push(catText
        ? "- カテゴリの列: 各項目を「" + catText + "」で分けたときのグループ名を入れる（同じグループは同じ書き方にそろえる）"
        : "- カテゴリの列: 色分けに使える分け方（大陸・リーグ・業種など）を1つ決めて、各項目のグループ名を入れる（同じグループは同じ書き方にそろえる）");
      if (cat === "auto") L.push("- カテゴリの列: 項目を色分けできる自然な分け方（大陸・リーグ・業種など）があれば、2列目に見出し「カテゴリ」の列を足して「項目名,カテゴリ,画像URL,期間1,…」とし、各項目のグループ名を入れる。自然な分け方がなければこの列は作らない");
      if (img === "flag") L.push("- 画像URLの列: 項目が国・地域なら国旗（https://flagcdn.com/w320/国コード小文字.png 例: jp, us）を入れる。それ以外は空欄にする（ロゴや写真など、使ってよいか分からない画像は入れない）");
      if (img === "own") L.push("- 画像URLの列: すべて空欄にする（画像はユーザーが後で入れる。ロゴや写真のURLを探して入れない）。列そのものは残す");
      if (img === "none") L.push("- 画像URLの列: すべて空欄にする（画像は使わない）。列そのものは残す");
    }
    return L.join("\n");
  }

  // 頼む文の最後に足す「開くだけのリンク」の作り方（#t= の軽い形。shared/share-link.js が受ける）。
  // ChatGPT・Gemini などコードを動かせない AI が多いので、組み立て方の短い仕様と例を入れる。
  // 作れないとき・長すぎるときは CSV だけに戻れるようにしてある（貼り付けの手順は今までどおり）。
  // リンクは「コードブロックの中に1行」で書かせる（長い URL を無効扱いにする・途中で切る・Markdown で壊す、を避けるため）。作らないときは理由を1行書かせる。
  // 行の区切りは「~」でなく「%0A」（チャットの表示で ~ が取り消し線の記号に化けるのを避ける）。
  function linkSpec(en) {
    var m = /\/(bar-chart-race|regular-chart|pie-chart-race)\//.exec(location.pathname);
    if (!m) return "";
    var base = location.origin + "/" + m[1] + "/app/" + (en ? "?lang=en" : "") + "#t=";
    if (en) {
      return "\n\n# Link that opens the chart\n" +
        "After the CSV (and before the final note sentence), write a link that opens this data in the tool. If the data is small enough to build it (up to about 15 items x 15 periods), always write it.\n" +
        "- How to write it: put the URL alone on one line inside a code block (``` fences). Do not break the line, do not shorten it with \"...\", do not use [text](URL), and do not write it outside the code block\n" +
        "- If you cannot make it (for example, the data is larger than that), do not write a link; instead write one line \"I did not make a link (reason: ...)\" and return only the CSV\n" +
        "- Form: " + base + "<data>&title=<title>&source=<source>&unit=<unit>&ratio=16:9\n" +
        "- <data>: the CSV rows joined with %0A, cells joined with a comma. URL-encode each cell's text (space %20, comma %2C, & %26, # %23, % %25; : / . - can stay as they are). Row 1 is the header\n" +
        "- Values are plain numbers only (same as the CSV)\n" +
        "- title, source and unit repeat the three lines above, URL-encoded. ratio is one of 16:9, 9:16, 1:1, 4:5, 3:4, 4:3 (default 9:16)\n" +
        "- Example: " + base + "Name,Image%20URL,2000,2001%0AJapan,,100,120%0AUSA,,200,230&title=GDP&unit=billion%20USD&ratio=16:9";
    }
    return "\n\n# 開くだけのリンク\n" +
      "CSVのあと（最後の1文の前）に、このツールでそのまま開けるリンクを書く。作れる大きさ（目安：15項目×15期間まで）なら、必ず書く。\n" +
      "- 書き方: コードブロック（```で囲む）の中に、URL だけを1行で書く。途中で改行しない・「…」で省略しない・[文字](URL) の形にしない・コードブロックの外には書かない\n" +
      "- 作れないとき（15項目×15期間より大きいなど）は、リンクを書かず、代わりに1行「リンクは作りませんでした（理由：…）」と書いて、CSVだけ返す\n" +
      "- 形: " + base + "<データ>&title=<タイトル>&source=<出典>&unit=<単位>&ratio=16:9\n" +
      "- <データ>: CSVの行を「%0A」でつなぎ、セルは「,」でつなぐ。セルの文字は URL エンコードする（空白は %20、「,」は %2C、「&」は %26、「#」は %23、「%」は %25。日本語はそのまま書いてよい。「:」「/」「.」「-」もそのままでよい）。1行目は見出し\n" +
      "- 数値は半角数字だけ（CSVと同じ）\n" +
      "- title・source・unit は上の3行と同じ内容を URL エンコードして入れる。ratio は 16:9 / 9:16 / 1:1 / 4:5 / 3:4 / 4:3 のどれか（省略は 9:16）\n" +
      "- 例: " + base + "項目名,画像URL,2000,2001%0A日本,,100,120%0A米国,,200,230&title=GDPの推移&unit=億ドル&ratio=16:9";
  }

  function buildPrompt(theme) {
    var en = isEn() && !!cfg.prompt.en;
    var fn = en ? cfg.prompt.en : cfg.prompt.ja;
    return fn(theme, columnSpec(en)) + linkSpec(en);
  }

  function build() {
    ensureStyles();
    overlay = document.createElement("div");
    overlay.className = "grs-ai-ov";
    overlay.hidden = true;
    overlay.innerHTML =
      '<div class="grs-ai-box" role="dialog" aria-modal="true" aria-labelledby="grsAiTitle">' +
        '<button type="button" class="grs-ai-x" aria-label="閉じる">×</button>' +
        '<h2 id="grsAiTitle">' + ICON + '<span>AIでデータを作る</span></h2>' +
        '<p class="grs-ai-lead">ChatGPT・Claude・Gemini などのAIに、このツールで読み込める形でデータを作ってもらえます。</p>' +
        '<div class="grs-ai-step"><h3><span class="grs-ai-num">1</span><span>テーマを入れて、頼む文をコピー</span></h3>' +
          '<input type="text" id="grsAiTheme" maxlength="200" placeholder="例：世界の人口ランキングの推移（1960〜2020年）">' +
          '<div class="grs-ai-opts">' +
            '<span class="grs-ai-opt-l">カテゴリ</span>' +
            '<div class="grs-ai-seg" role="radiogroup" aria-label="カテゴリ">' +
              '<label><input type="radio" name="grsAiCat" value="none">付けない</label>' +
              '<label><input type="radio" name="grsAiCat" value="auto" checked>AIにおまかせ</label>' +
              '<label><input type="radio" name="grsAiCat" value="custom">指定する</label>' +
            '</div>' +
            '<input type="text" class="grs-ai-cat-in" id="grsAiCatText" maxlength="60" placeholder="例：大陸別、リーグ別" hidden>' +
            '<p class="grs-ai-note">項目をグループに分けて色分け・凡例に使います</p>' +
            '<span class="grs-ai-opt-l">画像</span>' +
            '<div class="grs-ai-seg" role="radiogroup" aria-label="画像">' +
              '<label><input type="radio" name="grsAiImg" value="flag" checked>国旗</label>' +
              '<label><input type="radio" name="grsAiImg" value="own">自分で入れる</label>' +
              '<label><input type="radio" name="grsAiImg" value="none">付けない</label>' +
            '</div>' +
            '<p class="grs-ai-note" id="grsAiImgNote"></p>' +
          '</div>' +
          '<div class="grs-ai-row"><button type="button" class="grs-ai-main" id="grsAiCopy">頼む文をコピー</button></div>' +
          '<p class="grs-ai-msg" id="grsAiCopyMsg" aria-live="polite"></p>' +
          '<details><summary>コピーされる文を見る</summary><pre id="grsAiPreview"></pre></details>' +
        '</div>' +
        '<div class="grs-ai-step"><h3><span class="grs-ai-num">2</span><span>AIに貼り付けて送信</span></h3>' +
          '<p class="grs-ai-note" style="margin:0">お使いのAIのチャット欄に貼り付けて送ってください。開くだけのリンクが返ってきたら、そのリンクを開けば読み込めます（3は不要です）。リンクが無効と表示されたり開けなかったりしたら、返事を3の欄に貼ってください。AIの数値は間違っていることがあります。公開する前に、必ず公式のデータで数値を確かめてください。</p>' +
        '</div>' +
        '<div class="grs-ai-step" style="margin-bottom:0"><h3><span class="grs-ai-num">3</span><span>AIの返事を貼り付けて読み込む</span></h3>' +
          '<textarea id="grsAiPaste" placeholder="AIの返事をそのまま貼り付けてください（説明文が入っていても大丈夫です）"></textarea>' +
          '<div class="grs-ai-row"><button type="button" class="grs-ai-main" id="grsAiImport">読み込む</button></div>' +
          '<p class="grs-ai-msg" id="grsAiImportMsg" aria-live="polite"></p>' +
        '</div>' +
        '<div class="grs-ai-skill"><p class="grs-ai-skill-t">' + t("毎回コピーしたくない方へ：スキルを入れておく") + skillBadge() + '</p>' +
          '<p class="grs-ai-note grs-ai-skill-chg" style="margin:0 0 4px">' + t(SKILL_CHANGE) + '</p>' +
          '<p class="grs-ai-note" style="margin:0 0 8px">AIに一度入れておけば、次からは「〇〇の推移をバーチャートレース用に」と頼むだけで、この形のデータが返ってきます。</p>' +
          '<div class="grs-ai-row" style="margin-top:0">' +
            '<a class="grs-ai-dl" href="/ai/graphrace-studio-data.zip" download="graphrace-studio-data.zip">Claude・Codex 用（zip）</a>' +
            '<a class="grs-ai-dl" href="/ai/graphrace-studio-data/SKILL.md" download="SKILL.md">Gemini 用（SKILL.md）</a>' +
          '</div>' +
          '<p class="grs-ai-note">Claude：設定 → 機能 → スキル からアップロード。Gemini：パソコンの gemini.google.com で カスタマイズ → スキル → 上の「作成」→ アップロードを選び、SKILL.md を選ぶ。</p>' +
        '</div>' +
      '</div>';
    document.body.appendChild(overlay);

    var theme = overlay.querySelector("#grsAiTheme");
    var preview = overlay.querySelector("#grsAiPreview");
    function refreshPreview() { preview.textContent = buildPrompt(theme.value.trim() || t("（ここにテーマ）")); }
    theme.addEventListener("input", refreshPreview);
    var catText = overlay.querySelector("#grsAiCatText");
    var IMG_NOTES = {
      flag: "項目が国・地域のときに国旗を入れます。それ以外は空欄になります",
      own: "画像URLの列を空欄で作ります。読み込んだあと、使ってよい画像（ロゴなど）のURLを入れてください",
      none: "画像は付けません"
    };
    var imgNote = overlay.querySelector("#grsAiImgNote");
    function refreshImgNote() { imgNote.textContent = t(IMG_NOTES[overlay.querySelector('input[name="grsAiImg"]:checked').value]); }
    refreshImgNote();
    overlay.querySelectorAll('input[name="grsAiCat"],input[name="grsAiImg"]').forEach(function (r) {
      r.addEventListener("change", function () {
        catText.hidden = overlay.querySelector('input[name="grsAiCat"]:checked').value !== "custom";
        refreshImgNote();
        if (!catText.hidden && r.name === "grsAiCat") catText.focus();
        refreshPreview();
      });
    });
    catText.addEventListener("input", refreshPreview);
    refreshPreview();

    overlay.addEventListener("click", function (e) { if (e.target === overlay) close(); });
    overlay.querySelector(".grs-ai-x").addEventListener("click", close);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !overlay.hidden) close(); });

    overlay.querySelector("#grsAiCopy").addEventListener("click", function () {
      var msg = overlay.querySelector("#grsAiCopyMsg");
      var v = theme.value.trim();
      if (!v) { setMsg(msg, "テーマを入れてください", false); theme.focus(); return; }
      copyText(buildPrompt(v)).then(function () {
        setMsg(msg, "コピーしました。AIに貼り付けて送信してください", true);
        track("ai_prompt_copy", { via: via });
      }, function () {
        setMsg(msg, "コピーできませんでした。下の「コピーされる文を見る」から手でコピーしてください", false);
        overlay.querySelector("details").open = true;
      });
    });

    overlay.querySelector("#grsAiImport").addEventListener("click", function () {
      var msg = overlay.querySelector("#grsAiImportMsg");
      var raw = overlay.querySelector("#grsAiPaste").value;
      var res = extractTable(raw);
      if (!res) { setMsg(msg, "表のデータが見つかりませんでした。AIの返事全体を貼り付けてください", false); return; }
      var meta = extractMeta(raw);
      try {
        cfg.onImport(res.table);
        applyMeta(meta);
      } catch (err) {
        setMsg(msg, t("読み込めませんでした：") + (err && err.message ? err.message : ""), false);
        return;
      }
      track("file_import", { via: "ai_paste", input_id: "grsAiPaste", file_ext: res.format, file_kind: "data"});
      overlay.querySelector("#grsAiPaste").value = "";
      setMsg(msg, "", true);
      close();
      toast("✓ " + t("AIのデータを読み込みました"));
      // 推測値を含むと AI が書いてきたときは、はっきり知らせる（出典欄の注意書きは動画にも出る）
      if (ESTIMATE_RE.test(raw)) {
        window.alert(t("このデータにはAIによる推測値が含まれています。公式のデータではありません。出典欄の注意書きは消さずに、公開する前に公式の統計で数値を確かめてください。"));
      }
    });
  }

  function setMsg(el, text, ok) {
    el.textContent = text ? t(text) : "";
    el.className = "grs-ai-msg " + (ok ? "is-ok" : "is-err");
  }

  function copyText(text) {
    // Clipboard API が許可されない環境（アプリ内ブラウザなど）では execCommand でやり直す
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return legacyCopy(text);
  }
  function legacyCopy(text) {
    return new Promise(function (resolve, reject) {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand("copy"); } catch (e) {}
      document.body.removeChild(ta);
      ok ? resolve() : reject();
    });
  }

  // AI の返事が「推測データを含む」と書いているか（頼む文・スキルで書かせている文言）
  var ESTIMATE_RE = /推測値|推測データ|AI estimates|Estimated data/i;

  // ── AI の返事から表を取り出す ─────────────────────────
  // 優先順: ```コードブロック → Markdown の表（| 区切り）→ カンマ／タブ区切りの連続した行
  // 返事の「タイトル: …」「出典: …」「単位: …」（英語は Title / Source / Unit）を拾う
  function extractMeta(raw) {
    var text = String(raw || "").replace(/```[\s\S]*?```/g, "");
    var keys = { title: /^(タイトル|title)$/i, source: /^(出典|source|sources)$/i, unit: /^(単位|unit)$/i };
    var meta = {};
    text.split(/\r?\n/).forEach(function (line) {
      var m = line.replace(/^[\s>*\-・#]+/, "").replace(/\*\*/g, "").match(/^([^:：]{1,10})\s*[:：]\s*(.+)$/);
      if (!m) return;
      Object.keys(keys).forEach(function (k) {
        if (!meta[k] && keys[k].test(m[1].trim())) meta[k] = m[2].trim().slice(0, 200);
      });
    });
    return meta;
  }

  // ツール画面のタイトル・出典・単位（数値の後ろに付ける文字）の欄に入れる
  function applyMeta(meta) {
    [["title", "titleInput"], ["source", "sourceInput"], ["unit", "valueSuffix"]].forEach(function (p) {
      var el = document.getElementById(p[1]);
      if (!meta[p[0]] || !el) return;
      el.value = meta[p[0]];
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }

  function extractTable(raw) {
    var text = String(raw || "").replace(/^﻿/, "").replace(/\r\n?/g, "\n");
    if (!text.trim()) return null;
    // コードブロックを順に見る。共有リンク（#t= / #p=）だけのブロックは表ではないので飛ばす
    var re = /```[^\n]*\n([\s\S]*?)```/g, m;
    while ((m = re.exec(text))) {
      if (/^\s*https?:\/\/\S*#[tp]=/.test(m[1])) continue;
      var r = parseDelimited(m[1]); if (r) return r;
    }
    var md = parseMarkdownTable(text);
    if (md) return md;
    return parseDelimited(text);
  }

  function parseMarkdownTable(text) {
    var lines = text.split("\n"), block = [], best = [];
    lines.forEach(function (l) {
      if (/^\s*\|.*\|\s*$/.test(l)) block.push(l);
      else { if (block.length > best.length) best = block; block = []; }
    });
    if (block.length > best.length) best = block;
    if (best.length < 2) return null;
    var table = best
      .filter(function (l) { return !/^\s*\|?[\s:|-]+\|?\s*$/.test(l); }) // 区切り行 |---|---|
      .map(function (l) {
        return l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(function (c) { return cleanCell(c); });
      });
    return table.length >= 2 ? { table: table, format: "md" } : null;
  }

  function parseDelimited(text) {
    var lines = text.split("\n");
    var tab = lines.filter(function (l) { return l.indexOf("\t") >= 0; }).length;
    var comma = lines.filter(function (l) { return l.indexOf(",") >= 0; }).length;
    var delim = tab > comma ? "\t" : ",";
    // 区切り文字を含む連続した行のうち、一番長いかたまりを表とみなす（前後の説明文を除く）
    var block = [], best = [];
    lines.forEach(function (l) {
      if (l.indexOf(delim) >= 0) block.push(l);
      else if (l.trim() === "" && block.length && delim === ",") { /* 空行は区切りとして扱う */ if (block.length > best.length) best = block; block = []; }
      else { if (block.length > best.length) best = block; block = []; }
    });
    if (block.length > best.length) best = block;
    if (best.length < 2) return null;
    var table = parseCSV(best.join("\n"), delim).map(function (row) { return row.map(cleanCell); });
    return { table: table, format: delim === "\t" ? "tsv" : "csv" };
  }

  // ダブルクォート対応の CSV パーサ（"a,b" や "" のエスケープを扱う）
  function parseCSV(text, delim) {
    var rows = [], row = [], cell = "", q = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"' && cell === "") q = true;
      else if (c === delim) { row.push(cell); cell = ""; }
      else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += c;
    }
    row.push(cell); rows.push(row);
    return rows.filter(function (r) { return r.some(function (x) { return String(x).trim() !== ""; }); });
  }

  function cleanCell(c) {
    return String(c == null ? "" : c).trim().replace(/^\*\*(.*)\*\*$/, "$1");
  }

  function open(how) {
    if (!overlay) build();
    via = how || "tool";
    overlay.hidden = false;
    track("ai_helper_open", { via: via });
    setTimeout(function () { var el = overlay.querySelector("#grsAiTheme"); if (el) el.focus(); }, 30);
  }
  // 読み込み完了を数秒だけ知らせる（自動で消える）
  function toast(text) {
    var el = document.createElement("div");
    el.className = "grs-ai-toast";
    el.setAttribute("role", "status");
    el.textContent = text;
    document.body.appendChild(el);
    requestAnimationFrame(function () { el.classList.add("show"); });
    setTimeout(function () { el.classList.remove("show"); }, 2500);
    setTimeout(function () { el.remove(); }, 2900);
  }

  function close() { if (overlay) overlay.hidden = true; }

  function init(options) {
    cfg = options;
    ensureStyles();
    if (cfg.button) {
      if (!cfg.button.querySelector("svg")) cfg.button.insertAdjacentHTML("afterbegin", ICON);
      cfg.button.addEventListener("click", function () { open("tool"); });
    }
    // LP の「AIで作る」リンク（?ai=1）から来たとき
    // URL から ai を消すのは load の後（page_view・tool_open が ?ai=1 付きの URL で記録されるように）
    if (new URLSearchParams(location.search).get("ai") === "1") {
      var go = function () {
        var params = new URLSearchParams(location.search);
        params.delete("ai");
        var qs = params.toString();
        history.replaceState(history.state, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
        // スキル入りの AI が案内するリンクには ref=skill が付く（どこから開いたかを via で区別）
        var from = params.get("ref") === "skill" ? "skill" : "lp";
        params.delete("ref");
        qs = params.toString();
        history.replaceState(history.state, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
        if (!params.get("sample")) open(from);
      };
      if (document.readyState === "complete") go();
      else window.addEventListener("load", go);
    }
  }

  window.GRSAIHelper = { init: init, open: open, extractTable: extractTable };
})();
