/*
 * share-link.js — 共有リンク（N11）。グラフ3ツール共通
 *
 * データと設定（保存データと同じ形の JSON）を圧縮して URL の `#` 以降に入れ、開くと同じ状態を再現する。
 * サーバーには何も送らない・保存しない（`#` 以降はブラウザがサーバーへ送らない）。
 *
 * リンクの形:   https://graphrace-studio.com/bar-chart-race/app/#p=1.<base64url(zlib(JSON))>
 *   ・1 … リンクの形式のバージョン。将来形式を変えるときは数字を上げ、古いリンクも読み替える
 *   ・zlib（Python の zlib.compress / Node の zlib.deflateSync）で圧縮し、base64url（パディングなし。+ / = も読める）にする
 *     壊れた・途中で切れたリンクは、zlib 内蔵の Adler-32 で見つけて「リンクが壊れています」と出す
 *   ・JSON は保存データ（makeProjectPayload）と同じ形に `tool`（bar-chart-race / regular-chart / pie-chart-race）を足したもの
 *     AI が作るときの最小形: { "tool":"bar-chart-race", "name":"…", "data":{ "columns":[…], "rows":[{…}] }, "settings":{ "titleInput":"…" } }
 *   ・settings の aspectRatioPreset だけ書けば（canvasHeight なし）、高さと文字の大きさは縦横比の初期値で補う（AI 向けの近道）
 *
 * もう1つの軽い形（コードを動かせない AI 向け）: https://graphrace-studio.com/bar-chart-race/app/#t=<行>&title=…&source=…&unit=…&ratio=16:9&palette=vivid&top=10
 *   ・<行> は CSV の行を `~` でつなぎ、セルを `,` でつなぎ、各セルを encodeURIComponent したもの（日本語をそのまま書いてもよい。`%0A` も行の区切りに読む）
 *     1行目が見出し。列は 項目名,[カテゴリ,]画像URL,期間1,期間2,…（AI 向け資料の CSV と同じ）。画像列のない形も、中身から見分けて読む
 *   ・title / source / unit / prefix / ratio / palette / top / decimals / name / tool（bar・line・pie）。ほかの設定は初期値。期限は付かない
 *   ・読み込んだあとは `#p=` と同じ洗浄を通る（受け口の安全対策は共通）
 *
 * 受け口（開く側）の安全対策
 *   ・展開後は 1MB まで（圧縮爆弾）・行・列・文字数に上限。超えたら開かずに案内する
 *   ・中身は必要なキーだけ取り出して作り直す（id・保存日時などは受け取らない）。__proto__ などのキーは捨てる
 *   ・javascript: / data: で始まる文字（画像のURL欄に入りうる）は空にする。背景画像・ロゴは受け取らない
 *   ・文字は textContent でだけ画面に出す（HTML として解釈しない）
 *   ・編集中のデータがあるときは、置き換える前に確認する。開いた直後に history.replaceState で `#` を消す
 *   ・別ツール用のリンクは、そのツールの画面へ `#` ごと移す
 *
 * 作る側: 「共有リンクをコピー」ボタン（#shareLinkBtn）。背景画像・ロゴ・アップロードした画像・ライセンスキーは入れない。
 *
 * ツール側の呼び出し（project-manager の init のあとに1回）:
 *   window.GRSShareLink.init({ toolId, hasContent, makePayload(name), loadPayload(project, source), getName, afterLoad, resetSettings })
 *   resetSettings … 共有リンクを開く直前に、設定を初期値へ戻す（任意。リンクに無い設定が前の作品の値のまま残らないように）
 *   window.GRSShareLink.hasLink() … 開いたURLに共有リンクが付いているか（サンプル・前回の続きより優先するために使う）
 *
 * 計測（shared/analytics.js の grsTrack）: share_link_copy（ボタンの data-track）/ share_link_open / share_link_error。
 *   パラメータは share_result だけ（#t= で開いたときは loaded_text、JSON に src:"ai" があれば loaded_ai）。リンクの中身は送らない。
 */
(function () {
  'use strict';
  if (window.GRSShareLink) return;

  var VERSION = 1;
  var EXPIRE_DAYS = 30; // 作ってからこの日数を過ぎたリンクは開かない（親切のための期限。サーバーで消すものではない）
  var MAX_INFLATED = 1024 * 1024;        // 展開後の最大バイト数
  var MAX_ENCODED = 300 * 1024;          // 開くリンクの最大文字数
  var MAX_ROWS = 2000, MAX_COLS = 400, MAX_CELLS = 100000;
  var MAX_STRING = 2000;                 // 1つの文字列の最大長
  var MAX_NAME = 80;
  var SOFT_URL_LENGTH = 8000;            // これを超えるリンクは、メッセージアプリで切れることがある
  var HARD_URL_LENGTH = 60000;           // これを超えるときはリンクにしない
  var TOOLS = ['bar-chart-race', 'regular-chart', 'pie-chart-race'];
  var TOOL_ALIAS = { bar: 'bar-chart-race', line: 'regular-chart', pie: 'pie-chart-race' };
  var TOP_KEY = { 'bar-chart-race': 'topN', 'regular-chart': 'lineCount', 'pie-chart-race': 'pieMaxItems' }; // 「表示する数」の設定キー
  var PALETTES = ['standard', 'light', 'dark', 'vivid', 'pastel', 'earth', 'ocean', 'sunset', 'forest', 'mono'];
  var RATIOS = { '1:1': 1, '9:16': 1, '16:9': 1, '4:5': 1, '3:4': 1, '4:3': 1 };
  var RATIO_TEXT_KEYS = ['titleSize', 'sourceSize', 'labelFontSize', 'axisTextSize', 'timeCounterSize', 'totalCounterSize', 'telopSize'];
  var FORBIDDEN_KEYS = { '__proto__': 1, 'constructor': 1, 'prototype': 1 };
  var NO_IMAGE_SETTINGS = ['bgImageData', 'logoData']; // 画像そのもの（data URL）は入れない・受け取らない
  var UNSAFE_URL = /^\s*(javascript:|vbscript:|data:[\w.+-]+\/)/i;

  // ページを開いた時点の # を覚える（開いたらすぐ消すので）
  var initialHash = location.hash || '';
  function isShareHash(hash) { return /^#p=\d+\.[A-Za-z0-9_\-+\/=]+/.test(hash || '') || /^#t=[^\s]/.test(hash || ''); }
  function hasLink() { return isShareHash(initialHash); }

  function track(name, result) {
    try { if (window.grsTrack) window.grsTrack(name, { share_result: result }); } catch (e) {}
  }
  function supported() {
    return typeof CompressionStream === 'function' && typeof DecompressionStream === 'function' && typeof Blob === 'function';
  }

  // ── base64url ───────────────────────────────────────────
  function toBase64Url(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function fromBase64Url(text) {
    var s = String(text).replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
    while (s.length % 4) s += '=';
    var bin = atob(s);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  // ── 圧縮・展開（zlib）─────────────────────────────────────
  function readAll(stream, limit) {
    var reader = stream.getReader();
    var chunks = [];
    var total = 0;
    function pump() {
      return reader.read().then(function (r) {
        if (r.done) return chunks;
        total += r.value.length;
        if (limit && total > limit) {
          try { reader.cancel(); } catch (e) {}
          var err = new Error('too_large');
          err.code = 'too_large';
          throw err;
        }
        chunks.push(r.value);
        return pump();
      });
    }
    return pump().then(function (list) {
      var out = new Uint8Array(total);
      var pos = 0;
      list.forEach(function (c) { out.set(c, pos); pos += c.length; });
      return out;
    });
  }
  function deflate(bytes) {
    return readAll(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate')), 0);
  }
  function inflate(bytes) {
    return readAll(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate')), MAX_INFLATED);
  }

  // ── 作る側 ──────────────────────────────────────────────
  // 保存データから、共有に向かないものを外した JSON を作る。返り値: { json, skippedImages }
  function buildShareObject(payload, toolId) {
    var skipped = 0;
    var data = payload.data || {};
    var rows = (data.rows || []).map(function (row) {
      var out = {};
      Object.keys(row || {}).forEach(function (key) {
        var v = row[key];
        if (typeof v === 'string' && /^\s*data:/i.test(v)) { skipped++; v = ''; }
        out[key] = v;
      });
      return out;
    });
    var settings = {};
    Object.keys(payload.settings || {}).forEach(function (key) { settings[key] = payload.settings[key]; });
    NO_IMAGE_SETTINGS.forEach(function (key) {
      if (typeof settings[key] === 'string' && settings[key]) skipped++;
      if (key in settings) settings[key] = '';
    });
    if ('enableBgImage' in settings) settings.enableBgImage = false;
    var obj = {
      version: VERSION,
      exp: Math.floor(Date.now() / 1000) + EXPIRE_DAYS * 86400,
      tool: toolId,
      name: payload.name || '',
      data: { columns: (data.columns || []).slice(), rows: rows },
      columnWidths: payload.columnWidths || [],
      settings: settings
    };
    if (payload.customBarColors && Object.keys(payload.customBarColors).length) obj.customBarColors = payload.customBarColors;
    if (payload.customCategoryColors && Object.keys(payload.customCategoryColors).length) obj.customCategoryColors = payload.customCategoryColors;
    if (Array.isArray(payload.telops) && payload.telops.length) obj.telops = payload.telops;
    return { obj: obj, skippedImages: skipped };
  }

  function langQuery() {
    return /[?&]lang=en\b/.test(location.search) ? '?lang=en' : '';
  }

  function createLink(payload, toolId) {
    var built = buildShareObject(payload, toolId);
    var bytes = new TextEncoder().encode(JSON.stringify(built.obj));
    return deflate(bytes).then(function (zipped) {
      var url = location.origin + location.pathname.replace(/index\.html$/, '') + langQuery() + '#p=' + VERSION + '.' + toBase64Url(zipped);
      return { url: url, length: url.length, skippedImages: built.skippedImages };
    });
  }

  // ── 受け取る側：中身の洗浄 ──────────────────────────────────
  function clean(value, depth) {
    if (depth > 8) return null;
    if (typeof value === 'string') {
      if (UNSAFE_URL.test(value)) return '';
      return value.length > MAX_STRING ? value.slice(0, MAX_STRING) : value;
    }
    if (typeof value === 'number') return isFinite(value) ? value : 0;
    if (typeof value === 'boolean' || value === null) return value;
    if (Array.isArray(value)) {
      return value.slice(0, MAX_ROWS).map(function (v) { return clean(v, depth + 1); });
    }
    if (typeof value === 'object') {
      var out = {};
      Object.keys(value).slice(0, MAX_COLS * 2).forEach(function (key) {
        if (FORBIDDEN_KEYS[key]) return;
        out[key] = clean(value[key], depth + 1);
      });
      return out;
    }
    return null;
  }

  function isPlainObject(v) { return v && typeof v === 'object' && !Array.isArray(v); }

  // settings に縦横比（aspectRatioPreset）だけがあるとき、キャンバスの大きさと文字の大きさを、その縦横比の初期値で補う。
  // （画面の縦横比のプルダウンは、キャンバスの大きさから決まるため、比率の名前だけでは切り替わらない）
  function fillRatioDefaults(settings, toolId) {
    var ratio = settings.aspectRatioPreset;
    if (typeof ratio !== 'string' || !RATIOS[ratio]) { delete settings.aspectRatioPreset; return; }
    if (settings.canvasWidth != null || settings.canvasHeight != null) return;
    var parts = ratio.split(':');
    settings.canvasWidth = 720;
    settings.canvasHeight = Math.round(720 * (+parts[1]) / (+parts[0]));
    var rd = window.GRSRatioDefaults;
    var table = rd && rd.table && rd.table[ratio];
    if (!table) return;
    // 円グラフは扇の中の文字だけ別の表（先に入れる）
    if (toolId === 'pie-chart-race' && settings.labelFontSize == null && rd.pieTable && rd.pieTable[ratio]) settings.labelFontSize = rd.pieTable[ratio].labelFontSize;
    RATIO_TEXT_KEYS.forEach(function (key) {
      if (settings[key] == null && table[key] != null) settings[key] = table[key];
    });
  }

  // 展開した JSON → ツールに渡す保存データ。形が違えば Error('invalid')
  function toProject(raw) {
    if (!isPlainObject(raw) || !isPlainObject(raw.data)) throw codeError('invalid');
    var columns = raw.data.columns, rows = raw.data.rows;
    if (!Array.isArray(columns) || !Array.isArray(rows) || columns.length < 2 || !rows.length) throw codeError('invalid');
    if (columns.length > MAX_COLS || rows.length > MAX_ROWS || columns.length * rows.length > MAX_CELLS) throw codeError('too_large');
    var cleanColumns = columns.map(function (c) { return String(c == null ? '' : c).slice(0, MAX_STRING); });
    var cleanRows = rows.map(function (row) {
      if (!isPlainObject(row)) throw codeError('invalid');
      var out = {};
      // 列の見出しにあるキーだけ受け取る（余計なキーは捨てる）
      cleanColumns.forEach(function (col, i) {
        if (FORBIDDEN_KEYS[col]) return;
        if (Object.prototype.hasOwnProperty.call(row, columns[i])) out[col] = clean(row[columns[i]], 1);
      });
      return out;
    });
    var settings = {};
    if (isPlainObject(raw.settings)) {
      Object.keys(raw.settings).forEach(function (key) {
        if (FORBIDDEN_KEYS[key]) return;
        var v = raw.settings[key];
        if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') settings[key] = clean(v, 1);
      });
    }
    fillRatioDefaults(settings, typeof raw.tool === 'string' && raw.tool ? raw.tool : (cfg ? cfg.toolId : ''));
    NO_IMAGE_SETTINGS.forEach(function (key) { settings[key] = ''; }); // 画像は受け取らない（前に開いていた画像も残さない）
    settings.enableBgImage = false;
    var project = {
      version: 1,
      name: String(raw.name == null ? '' : raw.name).slice(0, MAX_NAME),
      data: { columns: cleanColumns, rows: cleanRows },
      columnWidths: Array.isArray(raw.columnWidths)
        ? raw.columnWidths.slice(0, cleanColumns.length).map(function (w) { return isFinite(+w) ? Math.max(0, Math.min(2000, +w)) : 112; })
        : undefined,
      settings: settings,
      customBarColors: isPlainObject(raw.customBarColors) ? clean(raw.customBarColors, 1) : {},
      customCategoryColors: isPlainObject(raw.customCategoryColors) ? clean(raw.customCategoryColors, 1) : {}
    };
    if (Array.isArray(raw.telops)) project.telops = clean(raw.telops.slice(0, 500), 1);
    if (!project.columnWidths) delete project.columnWidths;
    return {
      project: project,
      tool: typeof raw.tool === 'string' ? raw.tool : '',
      src: raw.src === 'ai' ? 'ai' : '', // AI（スクリプト・資料）が作ったリンク。計測だけに使う
      exp: typeof raw.exp === 'number' && isFinite(raw.exp) ? raw.exp : 0 // 0 ＝期限なし（手や AI が作った簡易リンク）
    };
  }

  function codeError(code) { var e = new Error(code); e.code = code; return e; }

  // ── 軽い形（#t=）：CSV の行をそのまま URL に書く形 ───────────────
  function safeDecode(text) {
    try { return decodeURIComponent(text); } catch (e) { return text; }
  }
  function columnName(i) {
    var name = '';
    for (var n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name;
    return name;
  }
  function parseNumberText(text) { var n = parseFloat(String(text).replace(/[,\s]/g, '')); return isFinite(n) ? n : null; }

  // 列の役割（カテゴリ列・画像列があるか）。ツールの CSV 読み込みと同じ見分け方を使い、決められないときは見出しで決める
  function detectRoles(table) {
    var du = window.GRSDataCleanup;
    var byContent = du && du.detectColumnRoles ? du.detectColumnRoles(table) : null;
    if (byContent) return { cat: !!byContent.useCategory, img: !!byContent.useImage };
    var head = table[0];
    var isPeriod = function (h) { return /^\s*[0-9０-９]/.test(String(h == null ? '' : h)); }; // 期間の見出しは数字で始まる（2000・2024-01）
    var lead = 0;
    while (lead < 2 && head[1 + lead] != null && head[1 + lead] !== '' && !isPeriod(head[1 + lead])) lead++;
    if (lead === 2) return { cat: true, img: true };
    if (lead === 1) return /^(カテゴリ|カテゴリー|category)$/i.test(String(head[1]).trim()) ? { cat: true, img: false } : { cat: false, img: true };
    return { cat: false, img: head[1] === '' || head[1] == null ? true : false };
  }

  function decodeText(hash) {
    var rest = String(hash).replace(/^#t=/, '');
    if (rest.length > MAX_ENCODED) return Promise.reject(codeError('too_large'));
    var parts = rest.split('&');
    var params = {};
    parts.slice(1).forEach(function (part) {
      var at = part.indexOf('=');
      if (at > 0) params[part.slice(0, at).toLowerCase()] = safeDecode(part.slice(at + 1).replace(/\+/g, ' '));
    });
    var lines = parts[0].split(/~|%0[dD]%0[aA]|%0[aA]/);
    var table = lines.map(function (line) { return line.split(',').map(function (cell) { return safeDecode(cell).trim(); }); });
    while (table.length && table[table.length - 1].every(function (c) { return c === ''; })) table.pop();
    if (table.length < 2 || table[0].length < 3) return Promise.reject(codeError('invalid'));
    var width = Math.max.apply(null, table.map(function (r) { return r.length; }));
    if (width > MAX_COLS || table.length > MAX_ROWS || width * table.length > MAX_CELLS) return Promise.reject(codeError('too_large'));
    var columns = [];
    for (var i = 0; i < width; i++) columns.push(columnName(i));
    var rows = table.map(function (r) {
      var o = {};
      columns.forEach(function (col, i) { o[col] = r[i] == null ? '' : r[i]; });
      return o;
    });
    var roles = detectRoles(table);
    var tool = params.tool ? (TOOL_ALIAS[params.tool.toLowerCase()] || params.tool) : '';
    var toolId = TOOLS.indexOf(tool) >= 0 ? tool : (cfg ? cfg.toolId : '');
    var settings = { useCategoryColumn: roles.cat, useImageColumn: roles.img };
    if (roles.cat) { settings.barColorMode = 'category'; settings.showCategoryLegend = true; }
    if (params.title) settings.titleInput = params.title;
    if (params.source) settings.sourceInput = params.source;
    if (params.unit) settings.valueSuffix = params.unit;
    if (params.prefix) settings.valuePrefix = params.prefix;
    if (RATIOS[params.ratio]) settings.aspectRatioPreset = params.ratio;
    if (PALETTES.indexOf(params.palette) >= 0) settings.barColorPalette = params.palette; // カテゴリ色分けのときも、この色の組み合わせから色を取る
    var top = parseNumberText(params.top);
    if (top != null && TOP_KEY[toolId]) settings[TOP_KEY[toolId]] = Math.max(1, Math.min(100, Math.round(top)));
    var dec = parseNumberText(params.decimals);
    if (dec != null) settings.decimalPlaces = Math.max(0, Math.min(8, Math.round(dec)));
    var raw = { tool: tool, name: params.name || params.title || '', data: { columns: columns, rows: rows }, settings: settings };
    try { return Promise.resolve(toProject(raw)); } catch (e) { return Promise.reject(e && e.code ? e : codeError('invalid')); }
  }

  // '#p=1.xxxx' / '#t=…' → { project, tool }（Promise）
  function decode(hash) {
    if (/^#t=/.test(hash || '')) return decodeText(hash);
    var m = /^#p=(\d+)\.([A-Za-z0-9_\-+\/=]+)/.exec(hash || '');
    if (!m) return Promise.reject(codeError('broken'));
    if (+m[1] > VERSION) return Promise.reject(codeError('newer'));
    if (m[2].length > MAX_ENCODED) return Promise.reject(codeError('too_large'));
    if (!supported()) return Promise.reject(codeError('unsupported'));
    var zipped;
    try { zipped = fromBase64Url(m[2]); } catch (e) { return Promise.reject(codeError('broken')); }
    return inflate(zipped).then(function (bytes) {
      var raw;
      try { raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch (e) { throw codeError('broken'); }
      var result = toProject(raw);
      if (result.exp && result.exp * 1000 < Date.now()) throw codeError('expired');
      return result;
    }).catch(function (err) {
      if (err && err.code) throw err;
      throw codeError('broken'); // 展開に失敗＝途中で切れた・書き換えられた
    });
  }

  // ── 画面（案内バー）──────────────────────────────────────
  var ERROR_TEXT = {
    broken: '共有リンクを開けませんでした。リンクが途中で切れているか、壊れています。リンクを最後まで全部コピーして、もう一度開いてください。',
    too_large: '共有リンクのデータが大きすぎるため、開けませんでした。',
    invalid: '共有リンクの中身の形式が正しくありません。',
    newer: 'このリンクは新しい形式で作られています。ページを再読み込みしてから、もう一度開いてください。',
    unsupported: 'このブラウザでは共有リンクを開けません。Chrome・Edge・Safari・Firefox の新しいバージョンでお試しください。',
    expired: 'この共有リンクは有効期限（作ってから30日間）が過ぎています。作った人に、新しいリンクを作ってもらってください。'
  };

  function injectStyle() {
    if (document.getElementById('grs-share-style')) return;
    var st = document.createElement('style');
    st.id = 'grs-share-style';
    st.textContent =
      '.grs-share-bar{position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:2600;display:flex;align-items:center;gap:14px;' +
      'max-width:min(560px,calc(100vw - 32px));padding:12px 14px 12px 18px;background:#1f2430;color:#eef1f6;border:1px solid #3a4150;' +
      'border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.38);font-size:13px;line-height:1.55;font-family:inherit}' +
      '.grs-share-bar.is-error{border-color:#b4505a}' +
      '.grs-share-bar span{flex:1;min-width:0;white-space:pre-line}' +
      '.grs-share-bar .grs-share-btns{display:flex;gap:10px;flex:0 0 auto}' +
      '.grs-share-bar button{flex:0 0 auto;width:auto;margin:0;padding:7px 14px;border:none;border-radius:6px;cursor:pointer;font-size:13px;font-weight:bold;' +
      'background:#39404e;color:#cfd6e2}' +
      '.grs-share-bar button.is-primary{background:var(--accent,#6E62F0);color:#fff}' +
      '@media (max-width:480px){.grs-share-bar{flex-direction:column;align-items:stretch;gap:10px}.grs-share-bar .grs-share-btns button{flex:1 1 0}}';
    document.head.appendChild(st);
  }

  // buttons: [{ label, primary, onClick }]。どのボタンでも閉じる
  function showBar(message, buttons, isError) {
    injectStyle();
    var old = document.querySelector('.grs-share-bar');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var bar = document.createElement('div');
    bar.className = 'grs-share-bar' + (isError ? ' is-error' : '');
    bar.setAttribute('role', isError ? 'alert' : 'status');
    var msg = document.createElement('span');
    msg.textContent = message;
    var box = document.createElement('div');
    box.className = 'grs-share-btns';
    buttons.forEach(function (b) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = b.label;
      if (b.primary) btn.className = 'is-primary';
      btn.addEventListener('click', function () {
        if (bar.parentNode) bar.parentNode.removeChild(bar);
        if (b.onClick) { try { b.onClick(); } catch (e) {} }
      });
      box.appendChild(btn);
    });
    bar.appendChild(msg);
    bar.appendChild(box);
    document.body.appendChild(bar);
    return bar;
  }

  function setStatus(text) {
    var el = document.getElementById('status');
    if (el) el.innerText = text;
  }

  // ── ツールとのつなぎ ─────────────────────────────────────
  var cfg = null;

  function clearHash() {
    try { history.replaceState(history.state, '', location.pathname + location.search); } catch (e) {}
  }

  function showError(code) {
    var text = ERROR_TEXT[code] || ERROR_TEXT.broken;
    setStatus('✕ ' + text);
    showBar(text, [{ label: '閉じる', primary: true }], true);
    track('share_link_error', code);
  }

  function applyProject(project, format, src) {
    try {
      // リンクに書かれていない設定は初期値にそろえる（前に開いていた作品の色・文字の大きさが混ざらないように）
      if (cfg.resetSettings) { try { cfg.resetSettings(); } catch (e) {} }
      cfg.loadPayload(project, 'share');
    } catch (err) {
      showError('invalid');
      return;
    }
    if (cfg.afterLoad) { try { cfg.afterLoad(); } catch (e) {} }
    track('share_link_open', format === 't' ? 'loaded_text' : (src === 'ai' ? 'loaded_ai' : 'loaded'));
    setStatus('✓ 共有リンクのデータを開きました');
    showBar('共有リンクから開きました。数値と出典は作成者が入力したものです（AI が作ったデータは誤りを含むことがあります）。公開する前に、出典と数値を確かめてください。',
      [{ label: 'OK', primary: true }], false);
  }

  function handleHash(hash) {
    if (!cfg || !isShareHash(hash)) return;
    clearHash(); // 開いた直後に消す（リロードで同じデータを読み直して編集が消えるのを防ぐ）
    var format = /^#t=/.test(hash) ? 't' : 'p';
    decode(hash).then(function (result) {
      if (result.tool && TOOLS.indexOf(result.tool) >= 0 && result.tool !== cfg.toolId) {
        // 別ツール用のリンク：そのツールの画面へ # ごと移す（# はサーバーに送られない）
        track('share_link_open', 'redirect');
        location.replace(new URL('../../' + result.tool + '/app/', location.href).pathname + langQuery() + hash);
        return;
      }
      var has = false;
      try { has = cfg.hasContent(); } catch (e) {}
      if (!has) { applyProject(result.project, format, result.src); return; }
      showBar('共有リンクのデータを開きますか？ いま編集中のデータは置き換わります。', [
        { label: '開く', primary: true, onClick: function () { applyProject(result.project, format, result.src); } },
        { label: 'やめる', onClick: function () { track('share_link_open', 'cancelled'); } }
      ], false);
    }).catch(function (err) {
      showError(err && err.code ? err.code : 'broken');
    });
  }

  // ── 「共有リンクをコピー」ボタン ───────────────────────────
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return Promise.reject(new Error('no clipboard'));
  }

  var copyTimer = null;
  function flashButton(btn, label) {
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    btn.textContent = label;
    clearTimeout(copyTimer);
    copyTimer = setTimeout(function () { btn.textContent = btn.dataset.label; delete btn.dataset.label; }, 2200);
  }

  function onCopyClick(btn) {
    if (!supported()) {
      setStatus('✕ ' + ERROR_TEXT.unsupported);
      track('share_link_error', 'unsupported');
      return;
    }
    var payload;
    try {
      var name = cfg.getName ? cfg.getName() : '';
      payload = cfg.makePayload(name || '');
    } catch (e) { return; }
    createLink(payload, cfg.toolId).then(function (made) {
      if (made.length > HARD_URL_LENGTH) {
        var tooBig = 'データが大きすぎて、リンクにできません。「バックアップ」のファイルで共有してください。';
        setStatus('✕ ' + tooBig);
        showBar(tooBig, [{ label: '閉じる', primary: true }], true);
        track('share_link_error', 'too_large_create');
        return;
      }
      var notes = [];
      if (made.length > SOFT_URL_LENGTH) notes.push('リンクが長いので、アプリによっては途中で切れることがあります。切れるときは「バックアップ」のファイルで共有してください。');
      if (made.skippedImages) notes.push('背景画像・ロゴ・アップロードした画像はリンクに入りません。');
      return copyText(made.url).then(function () {
        flashButton(btn, 'コピーしました');
        setStatus('✓ 共有リンクをコピーしました（30日間有効）。開いた人は同じグラフを見られます（データはサーバーに保存されません）');
        if (notes.length) showBar(notes.join(' '), [{ label: 'OK', primary: true }], false);
      }, function () {
        // クリップボードが使えないとき：リンクを表示して手でコピーしてもらう
        window.prompt('共有リンクです。コピーして使ってください', made.url);
        setStatus('✓ 共有リンクを作りました（30日間有効）');
      });
    }).catch(function () {
      setStatus('✕ 共有リンクを作れませんでした');
      track('share_link_error', 'create_failed');
    });
  }

  function refreshButton() {
    var btn = document.getElementById('shareLinkBtn');
    if (!btn || !cfg) return;
    var has = false;
    try { has = cfg.hasContent(); } catch (e) {}
    btn.disabled = !has;
  }

  function init(options) {
    cfg = options;
    var btn = document.getElementById('shareLinkBtn');
    if (btn) {
      btn.addEventListener('click', function () { onCopyClick(btn); });
      setInterval(refreshButton, 1500); // データの読み込み・外したときに、押せる・押せないを合わせる
      refreshButton();
    }
    window.addEventListener('hashchange', function () { handleHash(location.hash); });
    if (hasLink()) handleHash(initialHash);
  }

  window.GRSShareLink = {
    init: init,
    hasLink: hasLink,
    refresh: refreshButton,
    // 資料・検証用（ブラウザの console から使える）
    _createLink: createLink,
    _decode: decode,
    _decodeText: decodeText
  };
})();
