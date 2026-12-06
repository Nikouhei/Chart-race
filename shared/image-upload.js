/*
 * 項目画像のアップロード（グラフ3ツール共通の部品）
 *
 * - 選んだ画像は長い辺 320px に縮小し、WebP の data URL（文字）にして画像列のセルに入れる。
 *   画像URLと同じように表示・書き出し・保存・バックアップされる（ほかの仕組みはそのまま）。
 * - まとめて選んだときは、ファイル名（拡張子を除く）と項目名が同じ行に入れる（全角半角・大文字小文字・空白は区別しない）。
 * - 画像はどこにも送らない（ブラウザの中で縮小するだけ）。
 *
 * 「項目の画像」一覧（GRSItemImages）：データのステップの一番下に、項目ごとの画像の枠を並べる。
 *   枠を押す・ドロップでアップロード、URLを貼る、… から 差し替え／URLにする／外す。
 *   表の画像セルにも「＋ 画像を選ぶ」と … を出す（cellHtml / handleCellClick）。
 *
 * 使い方:
 *   GRSImageUpload.pick({ multiple })     … ファイル選択を開き、File の配列を返す Promise
 *   GRSImageUpload.toDataUrl(file)        … 縮小した data URL を返す Promise
 *   GRSImageUpload.matchFiles(files, names) … { matches: [{ rowIndex, file }], unmatched: [file] }（names[i] が null の行は対象外）
 *   GRSImageUpload.isUploaded(value) / isImageFile(file)
 */
(function () {
  'use strict';

  var MAX_SIDE = 320;
  var QUALITY = 0.85;
  var MAX_FILE_BYTES = 20 * 1024 * 1024; // 元のファイルがこれより大きいものは読まない

  function isUploaded(value) {
    return typeof value === 'string' && value.slice(0, 11) === 'data:image/';
  }

  function isImageFile(file) {
    if (!file) return false;
    if (file.type) return /^image\//.test(file.type);
    return /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i.test(file.name || '');
  }

  function normalizeName(value) {
    var s = String(value == null ? '' : value);
    try { s = s.normalize('NFKC'); } catch (e) {}
    return s.toLowerCase().replace(/\s+/g, '');
  }

  function baseName(file) {
    return String((file && file.name) || '').replace(/\.[^.]+$/, '');
  }

  function matchFiles(files, names) {
    var index = {};
    (names || []).forEach(function (name, i) {
      if (name == null) return;
      var key = normalizeName(name);
      if (key && !(key in index)) index[key] = i;
    });
    var matches = [];
    var unmatched = [];
    var used = {};
    Array.prototype.forEach.call(files || [], function (file) {
      var key = normalizeName(baseName(file));
      if (key in index && !used[key]) {
        used[key] = true;
        matches.push({ rowIndex: index[key], file: file });
      } else {
        unmatched.push(file);
      }
    });
    return { matches: matches, unmatched: unmatched };
  }

  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { resolve({ img: img, url: url }); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('画像を読み込めませんでした')); };
      img.src = url;
    });
  }

  // opts: { maxSide, quality, type }（背景画像は大きめに縮小する。既定は項目画像用の 320px・WebP）
  function toDataUrl(file, opts) {
    opts = opts || {};
    var maxSide = opts.maxSide || MAX_SIDE;
    var quality = opts.quality || QUALITY;
    if (!isImageFile(file)) return Promise.reject(new Error('画像ではありません'));
    if (file.size > MAX_FILE_BYTES) return Promise.reject(new Error('画像が大きすぎます'));
    return loadImage(file).then(function (loaded) {
      var img = loaded.img;
      var w = img.naturalWidth || img.width || MAX_SIDE;
      var h = img.naturalHeight || img.height || MAX_SIDE;
      var scale = Math.min(1, maxSide / Math.max(w, h));
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      var ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(loaded.url);
      var out = canvas.toDataURL('image/webp', quality);
      // WebP で書き出せないブラウザでは PNG になる（透過を残すため JPEG にはしない）
      if (out.slice(0, 15) !== 'data:image/webp') out = canvas.toDataURL('image/png');
      return out;
    });
  }

  function pick(opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.multiple = !!opts.multiple;
      input.style.display = 'none';
      input.addEventListener('change', function () {
        var files = Array.prototype.slice.call(input.files || []);
        input.remove();
        resolve(files);
      });
      document.body.appendChild(input);
      input.click();
    });
  }

  // データ表の画像セル・「項目の画像」一覧・操作メニューの見た目
  // CSS の content で出す文字は変数にしておき、英語辞書で差し替える（--grs-img-pick-label）
  function injectStyle() {
    if (document.getElementById('grs-image-upload-style')) return;
    var st = document.createElement('style');
    st.id = 'grs-image-upload-style';
    st.textContent = [
      '#dataEditorTable td[data-upload] { cursor: pointer; }',
      '.cell-upload { display: inline-flex; align-items: center; gap: 6px; max-width: calc(100% - 22px); white-space: nowrap; overflow: hidden; vertical-align: middle; }',
      '.cell-upload img { width: 20px; height: 20px; object-fit: contain; border-radius: 3px; background: rgba(127,127,127,.15); flex: 0 0 auto; }',
      '.cell-upload span { font-size: 11px; overflow: hidden; text-overflow: ellipsis; }',
      '.cell-upload.is-file span { opacity: .7; }',
      '.cell-upload.is-url span { opacity: .65; }',
      '#dataEditorTable td .cell-img-btn { all: unset; box-sizing: border-box; cursor: pointer; font-size: 11px; line-height: 1; border-radius: 4px; }',
      '#dataEditorTable td .cell-img-pick { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; color: var(--accent, #6E62F0); opacity: .55; border: 1px dashed currentColor; }',
      '#dataEditorTable td .cell-img-pick::before { content: var(--grs-img-pick-label, "＋ 画像を選ぶ"); }',
      '#dataEditorTable td:hover .cell-img-pick, #dataEditorTable td .cell-img-pick:focus-visible { opacity: 1; }',
      '#dataEditorTable td .cell-img-menu { float: right; width: 18px; height: 20px; text-align: center; opacity: .55; }',
      '#dataEditorTable td .cell-img-menu::before { content: "⋯"; font-size: 14px; line-height: 20px; }',
      '#dataEditorTable td .cell-img-menu:hover { opacity: 1; background: rgba(127,127,127,.15); }',
      '#dataEditor.grs-image-over { outline: 2px dashed var(--accent, #6E62F0); outline-offset: -2px; }',
      '.grs-item-images { margin: 18px 0 8px; padding: 12px; border: 1px solid var(--border-color, rgba(127,127,127,.25)); border-radius: 12px; background: var(--panel-bg, transparent); }',
      '.grs-item-images[hidden] { display: none; }',
      '.grs-ii-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }',
      '.grs-ii-title { font-size: 13px; font-weight: 700; color: var(--text-strong, inherit); }',
      '.grs-ii-link { all: unset; cursor: pointer; font-size: 12px; color: var(--accent, #6E62F0); }',
      '.grs-ii-link:hover { text-decoration: underline; }',
      '.grs-ii-sub { margin: 2px 0 8px; font-size: 11px; opacity: .65; line-height: 1.5; }',
      '.grs-ii-row { display: flex; align-items: center; gap: 10px; padding: 6px 0; border-top: 1px solid var(--border-color, rgba(127,127,127,.18)); }',
      '.grs-ii-row.is-over { background: var(--accent-soft, rgba(110,98,240,.10)); }',
      '.grs-ii-slot { all: unset; box-sizing: border-box; cursor: pointer; flex: 0 0 auto; width: 36px; height: 36px; border-radius: 6px; overflow: hidden; display: flex; align-items: center; justify-content: center; background: rgba(127,127,127,.12); }',
      '.grs-ii-slot img { width: 100%; height: 100%; object-fit: contain; display: block; }',
      '.grs-ii-slot.is-empty { background: transparent; border: 1.5px dashed var(--accent, #6E62F0); color: var(--accent, #6E62F0); font-size: 20px; }',
      '.grs-ii-slot:focus-visible { outline: 2px solid var(--accent, #6E62F0); outline-offset: 2px; }',
      '.grs-ii-name { flex: 1; min-width: 0; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
      '.grs-ii-kind { font-size: 11px; opacity: .6; }',
      '.grs-ii-menu { all: unset; cursor: pointer; width: 24px; height: 24px; border-radius: 6px; text-align: center; line-height: 24px; font-size: 16px; opacity: .6; }',
      '.grs-ii-menu:hover { opacity: 1; background: rgba(127,127,127,.15); }',
      '.grs-ii-more { all: unset; cursor: pointer; display: block; width: 100%; padding-top: 8px; border-top: 1px solid var(--border-color, rgba(127,127,127,.18)); text-align: center; font-size: 12px; color: var(--accent, #6E62F0); }',
      '.grs-ii-enable { width: 100%; margin: 6px 0 0; }',
      '.grs-img-menu { position: fixed; z-index: 3000; min-width: 170px; padding: 4px; border-radius: 8px; background: var(--panel-bg, #fff); color: var(--text-strong, #111); border: 1px solid rgba(127,127,127,.3); box-shadow: 0 8px 24px rgba(0,0,0,.14); }',
      '.grs-img-menu button { all: unset; box-sizing: border-box; display: block; width: 100%; padding: 8px 10px; border-radius: 6px; font-size: 13px; cursor: pointer; }',
      '.grs-img-menu button:hover, .grs-img-menu button:focus-visible { background: rgba(127,127,127,.14); }',
      '.grs-img-menu button.danger { color: #C2383C; }'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);
  }

  // 表の中は自動翻訳の対象外（ユーザーのデータ）なので、ツールが出す文字はここで訳す
  function t(text) {
    try { return (window.I18N && window.I18N.translate) ? window.I18N.translate(text) : text; } catch (e) { return text; }
  }

  function isUrl(value) {
    return typeof value === 'string' && /^https?:\/\//i.test(value.trim());
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // --- 画像の操作メニュー（差し替え／URLにする／外す）---------------------
  var menuEl = null;
  function closeMenu() {
    if (menuEl) { menuEl.remove(); menuEl = null; }
    document.removeEventListener('mousedown', onDocDown, true);
    document.removeEventListener('keydown', onMenuKey, true);
  }
  function onDocDown(e) { if (menuEl && !menuEl.contains(e.target)) closeMenu(); }
  function onMenuKey(e) { if (e.key === 'Escape') closeMenu(); }

  // actions: [{ label, id, danger, run }]
  function openMenu(anchor, actions) {
    closeMenu();
    menuEl = document.createElement('div');
    menuEl.className = 'grs-img-menu';
    menuEl.setAttribute('role', 'menu');
    actions.forEach(function (a) {
      var b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('role', 'menuitem');
      b.textContent = a.label;
      if (a.danger) b.className = 'danger';
      if (a.id) { b.setAttribute('data-track', 'tool_ui_click'); b.setAttribute('data-track-id', a.id); }
      b.addEventListener('click', function () { closeMenu(); a.run(); });
      menuEl.appendChild(b);
    });
    document.body.appendChild(menuEl);
    var r = anchor.getBoundingClientRect();
    var w = menuEl.offsetWidth, h = menuEl.offsetHeight;
    var left = Math.min(window.innerWidth - w - 8, Math.max(8, r.right - w));
    var top = r.bottom + 4 + h > window.innerHeight ? Math.max(8, r.top - h - 4) : r.bottom + 4;
    menuEl.style.left = left + 'px';
    menuEl.style.top = top + 'px';
    var first = menuEl.querySelector('button');
    if (first) first.focus();
    setTimeout(function () {
      document.addEventListener('mousedown', onDocDown, true);
      document.addEventListener('keydown', onMenuKey, true);
    }, 0);
  }

  // --- 「項目の画像」一覧（データのステップの一番下）-------------------------
  // tool: {
  //   getState(): { loaded, enabled, items: [{ rowIndex, name, value }] }
  //   applyFiles(files, { rowIndex, via })  … 画像ファイルを入れる（rowIndex なしならファイル名で合わせる）
  //   setValue(rowIndex, value)            … URL を入れる・'' で外す（元に戻すの対象）
  //   enableImageColumn()                  … 画像列を作る
  // }
  var tool = null;
  var panel = null;
  var showAll = false;
  var LIST_LIMIT = 10;
  var refreshTimer = null;

  function rowActions(item) {
    var acts = [{
      label: item.value ? '画像を差し替える' : '画像を選ぶ', id: 'item_image_pick',
      run: function () { pickFor(item.rowIndex); }
    }, {
      label: isUrl(item.value) ? 'URLを変える' : 'URLにする', id: 'item_image_url',
      run: function () { askUrl(item); }
    }];
    if (item.value) acts.push({ label: '画像を外す', id: 'item_image_remove', danger: true, run: function () { tool.setValue(item.rowIndex, ''); } });
    return acts;
  }

  function pickFor(rowIndex) {
    pick({ multiple: false }).then(function (files) {
      if (files.length) tool.applyFiles(files, { rowIndex: rowIndex, via: 'row' });
    });
  }

  function askUrl(item) {
    var current = isUrl(item.value) ? item.value : '';
    var url = window.prompt('画像のURLを入力してください（https:// から始まるもの）', current);
    if (url === null) return; // キャンセル：何も変えない
    url = url.trim();
    if (!url || url === current) return; // 空のまま OK も何も変えない（外すときは「画像を外す」）
    if (!isUrl(url)) { window.alert('https:// から始まるURLを入力してください'); return; }
    tool.setValue(item.rowIndex, url);
  }

  function slotHtml(item) {
    if (!item.value) return '<button type="button" class="grs-ii-slot is-empty" data-ii-pick="' + item.rowIndex + '" aria-label="画像を選ぶ">＋</button>';
    return '<button type="button" class="grs-ii-slot" data-ii-pick="' + item.rowIndex + '" aria-label="画像を差し替える"><img src="' + escapeHtml(item.value) + '" alt="" loading="lazy" decoding="async"></button>';
  }

  function render() {
    if (!panel || !tool) return;
    var state;
    try { state = tool.getState(); } catch (e) { return; }
    if (!state || !state.loaded) { panel.hidden = true; return; }
    panel.hidden = false;
    var head = '<div class="grs-ii-head"><span class="grs-ii-title">項目の画像</span>' +
      (state.enabled ? '<button type="button" class="grs-ii-link" data-ii-bulk="1" data-track="tool_ui_click" data-track-id="item_image_bulk">まとめて追加</button>' : '') +
      '</div>';
    if (!state.enabled) {
      panel.innerHTML = head +
        '<p class="grs-ii-sub">項目ごとに画像（国旗・ロゴ・写真など）を付けられます。</p>' +
        '<button type="button" class="grs-ii-enable" data-ii-enable="1" data-track="tool_ui_click" data-track-id="item_image_enable">画像を付ける</button>';
      return;
    }
    var items = state.items.filter(function (it) { return String(it.name || '').trim(); });
    var visible = (showAll || items.length <= LIST_LIMIT) ? items : items.slice(0, LIST_LIMIT);
    var rows = visible.map(function (it) {
      var kind = isUploaded(it.value) ? 'アップロード' : (it.value ? 'URL' : '');
      return '<div class="grs-ii-row" data-ii-row="' + it.rowIndex + '">' + slotHtml(it) +
        '<span class="grs-ii-name">' + escapeHtml(it.name) + '</span>' +
        (kind ? '<span class="grs-ii-kind">' + kind + '</span>' : '<button type="button" class="grs-ii-link" data-ii-url="' + it.rowIndex + '" data-track="tool_ui_click" data-track-id="item_image_url">URLを貼る</button>') +
        (it.value ? '<button type="button" class="grs-ii-menu" data-ii-menu="' + it.rowIndex + '" aria-label="画像の操作">⋯</button>' : '') +
        '</div>';
    }).join('');
    var more = items.length > LIST_LIMIT
      ? '<button type="button" class="grs-ii-more" data-ii-more="1">' + (showAll ? '少なく表示' : '全部表示（' + items.length + '件）') + '</button>'
      : '';
    panel.innerHTML = head + '<p class="grs-ii-sub">枠を押すか、画像をドロップ</p>' + rows + more;
  }

  // 表の描き直しなどから何度も呼ばれるので、まとめて1回だけ描く
  function refresh() {
    if (refreshTimer) return;
    refreshTimer = setTimeout(function () { refreshTimer = null; render(); }, 60);
  }

  function findItem(rowIndex) {
    var state = tool.getState();
    return (state.items || []).filter(function (it) { return it.rowIndex === rowIndex; })[0] || { rowIndex: rowIndex, value: '' };
  }

  function mount(options) {
    tool = options;
    injectStyle();
    var host = options.container || document.getElementById('dataTab');
    if (!host) return;
    panel = document.createElement('section');
    panel.className = 'grs-item-images';
    panel.id = 'grsItemImages';
    panel.hidden = true;
    host.appendChild(panel);

    panel.addEventListener('click', function (e) {
      var t = e.target.closest('button');
      if (!t) return;
      if (t.hasAttribute('data-ii-pick')) pickFor(+t.getAttribute('data-ii-pick'));
      else if (t.hasAttribute('data-ii-url')) askUrl(findItem(+t.getAttribute('data-ii-url')));
      else if (t.hasAttribute('data-ii-menu')) openMenu(t, rowActions(findItem(+t.getAttribute('data-ii-menu'))));
      else if (t.hasAttribute('data-ii-bulk')) {
        pick({ multiple: true }).then(function (files) { if (files.length) tool.applyFiles(files, { via: 'bulk' }); });
      } else if (t.hasAttribute('data-ii-enable')) tool.enableImageColumn();
      else if (t.hasAttribute('data-ii-more')) { showAll = !showAll; render(); }
    });
    // 行に画像をドロップ（1枚ならその行、複数ならファイル名で合わせる）
    panel.addEventListener('dragover', function (e) {
      if (!(e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0)) return;
      e.preventDefault();
      var row = e.target.closest('.grs-ii-row');
      panel.querySelectorAll('.grs-ii-row.is-over').forEach(function (r) { if (r !== row) r.classList.remove('is-over'); });
      if (row) row.classList.add('is-over');
    });
    panel.addEventListener('dragleave', function (e) {
      if (!panel.contains(e.relatedTarget)) panel.querySelectorAll('.grs-ii-row.is-over').forEach(function (r) { r.classList.remove('is-over'); });
    });
    panel.addEventListener('drop', function (e) {
      var files = Array.prototype.slice.call((e.dataTransfer && e.dataTransfer.files) || []).filter(isImageFile);
      panel.querySelectorAll('.grs-ii-row.is-over').forEach(function (r) { r.classList.remove('is-over'); });
      if (!files.length) return;
      e.preventDefault();
      var row = e.target.closest('.grs-ii-row');
      tool.applyFiles(files, { rowIndex: row ? +row.getAttribute('data-ii-row') : null, via: 'drop' });
    });
    render();
  }

  // 表の画像セルの中身（アップロード／URL／空）。innerText に余計な文字が入らないよう、ボタンの文字は CSS で出す
  function cellHtml(value, rowIndex) {
    if (isUploaded(value)) {
      return '<span class="cell-upload is-file"><img src="' + escapeHtml(value) + '" alt=""><span>' + escapeHtml(t('アップロード画像')) + '</span></span>' +
        '<button type="button" class="cell-img-btn cell-img-menu" data-cell-img-menu="' + rowIndex + '" aria-label="' + escapeHtml(t('画像の操作')) + '"></button>';
    }
    if (isUrl(value)) {
      return '<span class="cell-upload is-url"><img src="' + escapeHtml(value) + '" alt="" loading="lazy" decoding="async"><span>' + escapeHtml(value) + '</span></span>' +
        '<button type="button" class="cell-img-btn cell-img-menu" data-cell-img-menu="' + rowIndex + '" aria-label="' + escapeHtml(t('画像の操作')) + '"></button>';
    }
    if (!String(value == null ? '' : value).trim()) {
      return '<button type="button" class="cell-img-btn cell-img-pick" data-cell-img-pick="' + rowIndex + '" aria-label="' + escapeHtml(t('画像を選ぶ')) + '"></button>';
    }
    return null; // 画像以外の文字はそのまま
  }

  // 表のセルのボタンが押されたとき（ツールの click から呼ぶ）。処理したら true
  function handleCellClick(e) {
    var t = e.target.closest && e.target.closest('.cell-img-btn');
    if (!t || !tool) return false;
    e.preventDefault();
    e.stopPropagation();
    if (t.hasAttribute('data-cell-img-pick')) pickFor(+t.getAttribute('data-cell-img-pick'));
    else openMenu(t, rowActions(findItem(+t.getAttribute('data-cell-img-menu'))));
    return true;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', injectStyle);
  else injectStyle();

  window.GRSItemImages = {
    mount: mount,
    refresh: refresh,
    cellHtml: cellHtml,
    handleCellClick: handleCellClick,
    openMenu: openMenu
  };

  window.GRSImageUpload = {
    isUrl: isUrl,
    pick: pick,
    toDataUrl: toDataUrl,
    matchFiles: matchFiles,
    isUploaded: isUploaded,
    isImageFile: isImageFile
  };
})();
