/*
 * グラフ系ツール共通：背景を「白／黒／透過」から選ぶ
 * （バーチャートレース・線グラフレース・円グラフレースで共通）
 *
 * - 白・黒を選ぶと、背景色とあわせて文字・軸などの色を自動で切り替える
 *   （白のときの色は、各ツールの HTML に書いてある初期値）
 * - 「透過」は背景色をオフにする。重ねる映像の明るさは分からないので、文字を白＋黒フチにして
 *   どの映像の上でも読めるようにする（どちらも設定で変えられる）。明るい映像には「文字色」で
 *   黒＋白フチに切り替える（透過のときだけ出る。計測は id がそのまま tool_ui_click の button_id）。プレビューは市松模様で見せ、
 *   書き出し（shared/video-export.js）は #chartArea の .grs-transparent を見て透過で書き出す
 *     押す → feature_toggle（button_id: transparentExport）※HTML の data-track で送る
 *   透かし（shared/video-export.js）の色は透過のとき白に固定。文字色を変えても透かしは変わらない
 *   「テキスト色」を自分で変えると、タイトル・ラベル・軸などの個別の文字色にも同じ色が入る（白・黒のとき）
 *   今後 Polar で有料化するときは、ここに課金判定を入れる
 * - 文字のフチ（textOutlineWidth / textOutlineColor）と影（textShadowStrength）は #chartArea の .grs-outlined と CSS 変数で付ける。
 *   計測：太さを変えると tool_ui_click（button_id: textOutlineWidth）、影の強さを変えると tool_ui_click（button_id: textShadowStrength）
 * - 計測：白・黒のボタンは id（bgWhite / bgBlack）がそのまま tool_ui_click の button_id になる
 * - 「画像」（N7・2026-12）：アップロードした画像を背景にする。有料（背景画像 background_image。選んでプレビューまでは無料、書き出しで判定）。
 *   画像は長い辺 1920px の WebP にして #bgImageData に入れる（保存・バックアップ・ツール切替は設定と一緒に運ばれる）。
 *   文字は透過と同じ白＋黒フチ（「文字色」で黒にもできる）。「暗さ」で画像の上に黒を重ねて文字を読みやすくする。
 *   暗さは画像そのものに焼き込んだ絵を作って background-image にする（書き出しはステージの背景画像をそのまま描くため）。
 *   2026-10 に廃止した古い「背景画像」（enableBackgroundImage / backgroundImageDataUrl）とは別の項目なので、古い保存データは今も使わない。
 *   計測：「画像」ボタンは feature_toggle（button_id: backgroundImage）、画像を選んだら image_upload（via: background）
 */
(function () {
  'use strict';

  // 黒背景のときの色（白背景のときは HTML の初期値に戻す）
  var DARK = {
    layoutTextColor: '#f2f2f2',
    titleColor: '#f2f2f2',
    sourceColor: '#a8a8a8',
    telopColor: '#f2f2f2',
    nameLabelColor: '#eeeeee',
    valueLabelColor: '#eeeeee',
    legendColor: '#eeeeee',
    categoryLegendColor: '#f2f2f2',
    timeCounterColor: '#ffffff',
    axisTextColor: '#a0a0a0',
    axisLineColor: '#555555',
    pieGapColor: '#000000',
    pieCenterColor: '#f2f2f2'
  };
  var BG = { white: '#ffffff', black: '#000000' };
  // 透過のときの色（フチを付けるので文字はすべて白）
  var OVERLAY = {
    layoutTextColor: '#ffffff',
    titleColor: '#ffffff',
    sourceColor: '#ffffff',
    telopColor: '#ffffff',
    nameLabelColor: '#ffffff',
    valueLabelColor: '#ffffff',
    legendColor: '#ffffff',
    categoryLegendColor: '#ffffff',
    timeCounterColor: '#ffffff',
    axisTextColor: '#ffffff',
    axisLineColor: '#888888',
    pieGapColor: '#000000',
    pieCenterColor: '#ffffff'
  };
  // 透過で文字を黒にするときの色（明るい映像の上で使う。縁と影は白にする）
  var OVERLAY_DARK = {
    layoutTextColor: '#111111',
    titleColor: '#111111',
    sourceColor: '#111111',
    telopColor: '#111111',
    nameLabelColor: '#111111',
    valueLabelColor: '#111111',
    legendColor: '#111111',
    categoryLegendColor: '#111111',
    timeCounterColor: '#111111',
    axisTextColor: '#111111',
    axisLineColor: '#777777',
    pieGapColor: '#ffffff',
    pieCenterColor: '#111111'
  };
  var OVERLAY_OUTLINE = 3; // px
  var OVERLAY_SHADOW = 50; // %

  var STYLE = [
    '.grs-bg-mode{display:flex;gap:2px;padding:3px;border-radius:9px;background:var(--panel-surface-2,#eef0f3)}',
    '.grs-bg-mode button{flex:1;min-width:0;margin:0;padding:7px 6px;border:0;border-radius:6px;background:transparent;color:var(--text-muted,#6b7280);font-size:13px;line-height:1.2;box-shadow:none;cursor:pointer}',
    '.grs-bg-mode button:hover{transform:none}',
    '.grs-bg-mode button.active{background:#fff;color:var(--text-strong,#111);box-shadow:var(--shadow-soft,0 1px 3px rgba(0,0,0,.12))}',
    '.grs-bg-mode small{display:block;font-size:10px;opacity:.75;margin-top:1px}',
    '.grs-bg-image{display:flex;align-items:center;gap:10px}',
    '.grs-bg-image-thumb{flex:0 0 auto;width:64px;height:40px;border-radius:6px;background:#000 center/cover no-repeat;border:1px solid rgba(127,127,127,.3)}',
    '.grs-bg-image button{flex:1;margin:0}',
    // 透過のプレビュー用の市松模様（style 属性の background-* より優先する）。書き出しには写らない
    '#chartArea.grs-transparent{background-image:repeating-conic-gradient(#ccc 0 25%,#fff 0 50%)!important;background-size:16px 16px!important;background-position:0 0!important;background-repeat:repeat!important}',
    // 文字のフチ。線を文字の後ろに描くので、太くしても文字は細らない。
    // 太さは文字サイズに比例（大きい年号は太く、小さい軸の数字は細く）。フチは半透明
    '#chartArea.grs-outlined{--grs-outline-px:clamp(1px,calc(var(--grs-outline-scale) * .04em),calc(var(--grs-outline-scale) * 1.5px));-webkit-text-stroke:var(--grs-outline-px) var(--grs-outline-color);paint-order:stroke fill}',
    '#chartArea.grs-outlined text{-webkit-text-stroke:0;stroke:var(--grs-outline-color);stroke-width:var(--grs-outline-px);stroke-linejoin:round;paint-order:stroke fill}',
    // 影（フチとは別に付けられる）。HTML は text-shadow、SVG の文字は filter: drop-shadow
    '#chartArea.grs-shadowed{text-shadow:0 .05em .15em var(--grs-shadow-color)}',
    '#chartArea.grs-shadowed text{text-shadow:none;filter:drop-shadow(0 .05em .15em var(--grs-shadow-color))}'
  ].join('');

  function $(id) { return document.getElementById(id); }

  function fire(el) {
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function setValue(el, next) {
    if (String(el.value).toLowerCase() !== String(next).toLowerCase()) { el.value = next; fire(el); }
  }

  function isDark(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return false;
    var n = parseInt(m[1], 16);
    var r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) < 128;
  }

  function imageOn() {
    var on = $('enableBgImage');
    var data = $('bgImageData');
    return !!(on && on.checked && data && data.value);
  }

  function currentMode() {
    if (imageOn()) return 'image';
    var bg = $('layoutBackgroundColor');
    var useBg = $('enableBackgroundColor');
    if (useBg && !useBg.checked) return 'transparent';
    return bg && isDark(bg.value) ? 'black' : 'white';
  }

  function syncButtons() {
    var mode = currentMode();
    document.querySelectorAll('.grs-bg-mode [data-bg-mode]').forEach(function (b) {
      var on = b.getAttribute('data-bg-mode') === mode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    // 透過のときは下の「文字色」（白／黒）で決めるので、テキスト色の欄は隠す
    var textInput = $('layoutTextColor');
    var textField = textInput && textInput.closest('.setting-field');
    var overlay = mode === 'transparent' || mode === 'image';
    if (textField) textField.style.display = overlay ? 'none' : '';
    var imgRow = $('grsBgImageRow');
    if (imgRow) imgRow.style.display = mode === 'image' ? '' : 'none';
    var thumb = $('bgImageThumb');
    var data = $('bgImageData');
    if (thumb && data && thumb.getAttribute('data-src') !== data.value) {
      thumb.setAttribute('data-src', data.value);
      thumb.style.backgroundImage = data.value ? 'url("' + data.value + '")' : 'none';
    }
    var tone = $('grsTextTone');
    if (tone) {
      tone.style.display = overlay ? '' : 'none';
      var text = $('layoutTextColor');
      var current = text && isDark(text.value) ? 'dark' : 'light';
      tone.querySelectorAll('[data-text-tone]').forEach(function (b) {
        var on = b.getAttribute('data-text-tone') === current;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
  }

  // 透過のときの文字色（白＋黒フチ／黒＋白フチ）。太さなど自分で変えた設定は戻さない
  function applyTone(tone) {
    var colors = tone === 'dark' ? OVERLAY_DARK : OVERLAY;
    Object.keys(colors).forEach(function (id) {
      var el = $(id);
      if (el) setValue(el, colors[id]);
    });
    var outlineC = $('textOutlineColor');
    if (outlineC) setValue(outlineC, tone === 'dark' ? '#ffffff' : '#000000');
    syncButtons();
  }

  function applyMode(mode) {
    var bg = $('layoutBackgroundColor');
    var useBg = $('enableBackgroundColor');
    if (!bg) return;

    // 透過・画像のまま押し直しても、自分で変えた色やフチは戻さない
    if ((mode === 'transparent' || mode === 'image') && currentMode() === mode) return;

    // 画像：まだ選んでいなければ先に選んでもらう（選ばなければ何も変えない）
    if (mode === 'image' && !($('bgImageData') && $('bgImageData').value)) {
      pickBackground(function () { applyMode('image'); });
      return;
    }
    var imgOn = $('enableBgImage');
    var wasImage = currentMode() === 'image';
    if (imgOn && imgOn.checked !== (mode === 'image')) { imgOn.checked = mode === 'image'; fire(imgOn); }
    if (mode === 'image' && wasImage) { syncButtons(); return; }

    // 文字・軸などの色（画像の上は透過と同じ白＋黒フチ）
    var overlay = mode === 'transparent' || mode === 'image';
    var colors = overlay ? OVERLAY : mode === 'black' ? DARK : null;
    Object.keys(DARK).forEach(function (id) {
      var el = $(id);
      if (!el) return;
      var next = colors ? colors[id] : el.defaultValue;
      setValue(el, next);
    });

    // 黒系の背景で「ダーク」パターンだと見えにくいのでスタンダードへ
    var palette = $('barColorPalette');
    if (palette && mode !== 'white' && palette.value === 'dark') { palette.value = 'standard'; fire(palette); }

    // 線グラフの右端のラベル。線の色のままだと黒フチに沈むので、透過では白文字にする
    var useLineColor = $('labelUseLineColor');
    if (useLineColor) {
      var wantLineColor = overlay ? false : useLineColor.defaultChecked;
      if (useLineColor.checked !== wantLineColor) { useLineColor.checked = wantLineColor; fire(useLineColor); }
    }

    // 文字のフチ
    var outlineW = $('textOutlineWidth'), outlineC = $('textOutlineColor'), shadowS = $('textShadowStrength');
    if (outlineW) setValue(outlineW, overlay ? OVERLAY_OUTLINE : 0);
    if (shadowS) setValue(shadowS, overlay ? OVERLAY_SHADOW : 0);
    if (outlineC) setValue(outlineC, '#000000');

    if (mode === 'transparent') {
      if (useBg && useBg.checked) { useBg.checked = false; fire(useBg); }
      syncButtons();
      return;
    }

    if (useBg && !useBg.checked) { useBg.checked = true; fire(useBg); }
    // 画像のときの背景色は黒（「全体を見せる」で画像の外に出る帯の色）
    bg.value = mode === 'image' ? BG.black : BG[mode];
    fire(bg);
    syncButtons();
  }

  // --- 背景画像 ---------------------------------------------------------
  function pickBackground(done) {
    var IU = window.GRSImageUpload;
    if (!IU) return;
    IU.pick({ multiple: false }).then(function (files) {
      var file = files[0];
      if (!file) return;
      return IU.toDataUrl(file, { maxSide: 1920, quality: 0.85 }).then(function (url) {
        var data = $('bgImageData');
        if (!data) return;
        data.value = url;
        fire(data);
        if (window.grsTrack) window.grsTrack('image_upload', { via: 'background', file_kind: 'image' });
        syncButtons();
        if (done) done();
      });
    }).catch(function () {
      var st = $('status');
      if (st) st.innerText = '✕ 背景の画像を読み込めませんでした';
    });
  }

  // 暗さを焼き込んだ絵（data URL）を作って覚えておく
  var composed = { key: '', url: '' };
  var composing = null;
  function compose(src, dim) {
    var key = dim + '|' + src.length + '|' + src.slice(-64);
    if (composed.key === key) return Promise.resolve(composed.url);
    if (!dim) { composed = { key: key, url: src }; return Promise.resolve(src); }
    if (composing && composing.key === key) return composing.p;
    var p = new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        var c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        var ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        ctx.fillStyle = 'rgba(0,0,0,' + (dim / 100) + ')';
        ctx.fillRect(0, 0, c.width, c.height);
        var url = c.toDataURL('image/jpeg', 0.9);
        composed = { key: key, url: url };
        resolve(url);
      };
      img.onerror = function () { resolve(src); };
      img.src = src;
    });
    composing = { key: key, p: p };
    return p;
  }

  // ツールの applyLayoutAppearance から呼ぶ：#chartArea に背景画像を付ける（画像でなければ外す）
  var applySeq = 0;
  function applyTo(chart) {
    if (!chart) return;
    var seq = ++applySeq;
    var fit = ($('bgImageFit') && $('bgImageFit').value) === 'contain' ? 'contain' : 'cover';
    chart.style.backgroundSize = fit;
    chart.style.backgroundPosition = 'center';
    chart.style.backgroundRepeat = 'no-repeat';
    if (!imageOn()) { chart.style.backgroundImage = 'none'; return; }
    var dim = Math.max(0, Math.min(80, parseFloat(($('bgImageDim') || {}).value) || 0));
    compose($('bgImageData').value, dim).then(function (url) {
      if (seq !== applySeq) return;
      chart.style.backgroundImage = 'url("' + url + '")';
    });
  }

  window.GRSBackground = {
    applyTo: applyTo,
    isImage: imageOn,
    // 「有料機能を外して書き出す」：白に戻す
    strip: function () { applyMode('white'); }
  };

  function init() {
    if (!document.querySelector('.grs-bg-mode')) return;
    var st = document.createElement('style');
    st.textContent = STYLE;
    document.head.appendChild(st);

    document.querySelectorAll('.grs-bg-mode [data-bg-mode]').forEach(function (b) {
      b.addEventListener('click', function () {
        applyMode(b.getAttribute('data-bg-mode'));
      });
    });

    // 透過のときだけ出す「文字色」（背景の3択の下に差し込む）
    var bgRow = document.querySelector('.grs-bg-mode');
    bgRow = bgRow && bgRow.closest('.setting-row');
    if (bgRow && !$('grsTextTone')) {
      var row = document.createElement('div');
      row.className = 'setting-row';
      row.id = 'grsTextTone';
      row.style.display = 'none';
      row.innerHTML = '<div class="setting-field" style="flex:1 1 100%;"><span>文字色</span>' +
        '<div class="grs-bg-mode" role="group" aria-label="文字色">' +
        '<button type="button" id="textToneLight" data-text-tone="light">白</button>' +
        '<button type="button" id="textToneDark" data-text-tone="dark">黒</button>' +
        '</div></div>';
      bgRow.parentNode.insertBefore(row, bgRow.nextSibling);
      row.querySelectorAll('[data-text-tone]').forEach(function (b) {
        b.addEventListener('click', function () { applyTone(b.getAttribute('data-text-tone')); });
      });
    }

    // 「テキスト色」を自分で変えたら、タイトル・ラベル・軸など個別の文字色にも同じ色を入れる
    // （個別の色は背景を選んだときに入る値で、そのままだとテキスト色を変えても見た目が変わらない）。
    // 読み込みや背景切り替えがコードから起こす変更（isTrusted が false）では何もしない
    var layoutText = $('layoutTextColor');
    if (layoutText) layoutText.addEventListener('input', function (e) {
      if (!e.isTrusted) return;
      Object.keys(DARK).forEach(function (id) {
        if (id === 'layoutTextColor' || id === 'axisLineColor' || id === 'pieGapColor') return;
        var el = $(id);
        if (el) setValue(el, layoutText.value);
      });
    });

    var change = $('bgImageChange');
    if (change) change.addEventListener('click', function () { pickBackground(); });

    var outline = $('textOutlineWidth');
    if (outline) outline.addEventListener('change', function () {
      if (window.grsTrack) window.grsTrack('tool_ui_click', { button_id: 'textOutlineWidth', button_label: '文字のフチ' });
    });

    var shadow = $('textShadowStrength');
    if (shadow) shadow.addEventListener('change', function () {
      if (window.grsTrack) window.grsTrack('tool_ui_click', { button_id: 'textShadowStrength', button_label: '影の強さ' });
    });

    syncButtons();
    // 保存したプロジェクトの読み込みなどで背景色が変わったときもボタンの表示を合わせる
    setInterval(function () {
      syncButtons();
    }, 1000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
