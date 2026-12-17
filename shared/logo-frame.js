/*
 * グラフ系ツール共通：自分のロゴを隅に1つ置く「ロゴ枠」（A1・2026-12）
 * （バーチャートレース・線グラフレース・円グラフレースで共通）
 *
 * - GraphRace の斜めの透かしとは別の機能。画像を1枚選び、4隅のどこに・どの大きさ・どの濃さで置くかを決める
 * - 有料（custom_logo）。選んでプレビューに重ねるところまでは無料、書き出しで判定する（背景画像と同じ）
 * - 画像は長い辺 512px の WebP/PNG（透過を残す）にして #logoData に入れる。位置・大きさ・濃さも hidden/入力欄に持つので、
 *   保存・バックアップ・ツール切替は各ツールの PROJECT_SETTING_IDS に logoData / logoPos / logoSize / logoOpacity を入れて運ぶ
 * - 画面の上にはプレビュー専用の canvas を重ねる（data-grs-skip＝動画の描き写しでは無視）。
 *   動画・PNG の書き出しは shared/video-export.js などが GRSLogo.draw(ctx, W, H) で同じ位置・大きさに描く
 * - 設定欄は、ページに <div id="grsLogoMount"></div> があれば、その中にこのファイルが作る
 * - 計測：ロゴを選ぶ＝feature_toggle（button_id: customLogo）＋ image_upload（via: logo）、位置・大きさ・濃さを変える＝tool_ui_click（button_id: logoPos / logoSize / logoOpacity）
 */
(function () {
  'use strict';

  var MAX_SIDE = 512;
  var POS = { tl: '左上', tr: '右上', bl: '左下', br: '右下' };
  var MARGIN = 0.04; // 短い辺に対する余白

  function $(id) { return document.getElementById(id); }
  function fire(el) {
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function track(name, params) {
    try { if (window.grsTrack) window.grsTrack(name, params || {}); } catch (e) {}
  }
  function num(id, def, min, max) {
    var el = $(id);
    var v = el ? parseFloat(el.value) : NaN;
    if (!isFinite(v)) v = def;
    return Math.max(min, Math.min(max, v));
  }

  // --- いまの設定 --------------------------------------------------------
  function dataUrl() {
    var el = $('logoData');
    return el && el.value ? el.value : '';
  }
  function settings() {
    var pos = $('logoPos') && $('logoPos').value;
    return {
      pos: POS[pos] ? pos : 'tr',
      size: num('logoSize', 12, 4, 40),
      opacity: num('logoOpacity', 100, 10, 100)
    };
  }
  function isOn() { return !!dataUrl(); }

  // --- 画像の読み込み（data URL が変わったときだけ読み直す） --------------
  var cache = { url: '', img: null, promise: Promise.resolve() };
  function load() {
    var url = dataUrl();
    if (url === cache.url) return cache.promise;
    cache.url = url;
    cache.img = null;
    if (!url) { cache.promise = Promise.resolve(); return cache.promise; }
    var img = new Image();
    cache.promise = new Promise(function (resolve) {
      img.onload = function () { if (cache.url === url) cache.img = img; resolve(); };
      img.onerror = function () { resolve(); };
      img.src = url;
    });
    return cache.promise;
  }
  function ready() { return load(); }

  // --- 描く（プレビューも書き出しも同じ関数） ------------------------------
  function draw(ctx, W, H) {
    load();
    var img = cache.img;
    if (!img || !isOn()) return;
    var s = settings();
    var short = Math.min(W, H);
    var box = short * s.size / 100;
    var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    if (!iw || !ih) return;
    var k = box / Math.max(iw, ih);
    var w = iw * k, h = ih * k;
    var m = short * MARGIN;
    var x = s.pos.charAt(1) === 'l' ? m : W - m - w;
    var y = s.pos.charAt(0) === 't' ? m : H - m - h;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = s.opacity / 100;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, x, y, w, h);
    ctx.restore();
  }

  // ロゴが置かれる正方形の場所（ほかの表示が避けるため）。ロゴが無ければ null
  function box(W, H) {
    if (!isOn()) return null;
    var s = settings();
    var short = Math.min(W, H);
    var side = short * s.size / 100;
    var m = short * MARGIN;
    return { x: s.pos.charAt(1) === 'l' ? m : W - m - side, y: s.pos.charAt(0) === 't' ? m : H - m - side, w: side, h: side };
  }

  // --- プレビューに重ねる --------------------------------------------------
  var overlay = null, lastKey = '';
  function ensureOverlay() {
    var stage = $('chartArea');
    if (!stage) return null;
    if (overlay && overlay.parentNode === stage) return overlay;
    overlay = document.createElement('canvas');
    overlay.className = 'grs-preview-logo';
    overlay.setAttribute('aria-hidden', 'true');
    overlay.setAttribute('data-grs-skip', '');
    overlay.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:49';
    if (getComputedStyle(stage).position === 'static') stage.style.position = 'relative';
    stage.appendChild(overlay);
    return overlay;
  }
  function paintOverlay() {
    var stage = $('chartArea');
    var cv = isOn() ? ensureOverlay() : overlay;
    if (!cv || !stage) return;
    var w = stage.offsetWidth, h = stage.offsetHeight;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var cw = Math.max(1, Math.round(w * dpr)), ch = Math.max(1, Math.round(h * dpr));
    var key = [dataUrl().length, dataUrl().slice(-40), JSON.stringify(settings()), cw, ch].join('|');
    if (key === lastKey && cv.width === cw) return;
    lastKey = key;
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    var g = cv.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cw, ch);
    if (!isOn()) return;
    load().then(function () { var g2 = cv.getContext('2d'); g2.clearRect(0, 0, cv.width, cv.height); draw(g2, cv.width, cv.height); });
  }

  // --- 設定欄 -------------------------------------------------------------
  var STYLE = [
    '.grs-logo-row{display:flex;align-items:center;gap:10px}',
    '.grs-logo-thumb{flex:0 0 auto;width:64px;height:40px;border-radius:6px;border:1px solid rgba(127,127,127,.3);',
    'background:#fff center/contain no-repeat;background-color:#fff}',
    '.grs-logo-row button{flex:1;margin:0}',
    '.grs-logo-hint{display:block;margin-top:4px;font-size:11px;line-height:1.5;opacity:.7}'
  ].join('');

  function buildUi(mount) {
    var st = document.createElement('style');
    st.textContent = STYLE;
    document.head.appendChild(st);
    mount.innerHTML =
      '<div class="setting-row"><div class="setting-field" style="flex:1 1 100%;">' +
        '<span>ロゴ（隅に1つ）</span>' +
        '<div class="grs-logo-row">' +
          '<span id="logoThumb" class="grs-logo-thumb" aria-hidden="true"></span>' +
          '<button type="button" id="logoPick" data-paid-feature="custom_logo">ロゴを選ぶ</button>' +
          '<button type="button" id="logoRemove" style="display:none;">外す</button>' +
        '</div>' +
        '<small class="grs-logo-hint">自分のチャンネルや会社のロゴを動画の隅に入れます。透過PNGがきれいです。GraphRace の透かしとは別に付きます。書き出しは有料、プレビューは無料です。</small>' +
      '</div></div>' +
      '<div id="grsLogoOptions" style="display:none;">' +
        '<div class="setting-row">' +
          '<div class="setting-field"><span>位置</span>' +
            '<select id="logoPos"><option value="tr">右上</option><option value="tl">左上</option><option value="br">右下</option><option value="bl">左下</option></select></div>' +
          '<div class="setting-field"><span>大きさ(%)</span>' +
            '<input type="number" id="logoSize" value="12" min="4" max="40" step="1"></div>' +
          '<div class="setting-field"><span>濃さ(%)</span>' +
            '<input type="number" id="logoOpacity" value="100" min="10" max="100" step="5"></div>' +
        '</div>' +
      '</div>' +
      '<input type="hidden" id="logoData" value="">';
    if (window.GRSPlan && window.GRSPlan.decoratePaid) window.GRSPlan.decoratePaid(mount);
  }

  function syncUi() {
    var on = isOn();
    var opts = $('grsLogoOptions'), rm = $('logoRemove'), pick = $('logoPick'), thumb = $('logoThumb');
    if (opts) opts.style.display = on ? '' : 'none';
    if (rm) rm.style.display = on ? '' : 'none';
    if (pick) {
      // 冠などの子要素を壊さないよう、先頭の文字だけ書き換える
      var node = pick.firstChild;
      var label = on ? 'ロゴを変える' : 'ロゴを選ぶ';
      if (node && node.nodeType === 3 && node.nodeValue !== label) node.nodeValue = label;
    }
    if (thumb && thumb.getAttribute('data-src') !== dataUrl()) {
      thumb.setAttribute('data-src', dataUrl());
      thumb.style.backgroundImage = dataUrl() ? 'url("' + dataUrl() + '")' : 'none';
    }
  }

  function pickLogo() {
    var IU = window.GRSImageUpload;
    if (!IU) return;
    IU.pick({ multiple: false }).then(function (files) {
      var file = files[0];
      if (!file) return;
      return IU.toDataUrl(file, { maxSide: MAX_SIDE, quality: 0.9 }).then(function (url) {
        var data = $('logoData');
        if (!data) return;
        data.value = url;
        fire(data);
        track('image_upload', { via: 'logo', file_kind: 'image' });
        refresh();
      });
    }).catch(function () {
      var stEl = $('status');
      if (stEl) stEl.innerText = '✕ ロゴの画像を読み込めませんでした';
    });
  }

  function strip() {
    var data = $('logoData');
    if (data && data.value) { data.value = ''; fire(data); }
    refresh();
  }

  function refresh() { syncUi(); paintOverlay(); }

  function init() {
    var mount = $('grsLogoMount');
    if (mount && !$('logoData')) buildUi(mount);
    if (!$('logoData')) return;

    var pick = $('logoPick'), rm = $('logoRemove');
    if (pick) pick.addEventListener('click', function () {
      track('feature_toggle', { button_id: 'customLogo', button_label: '自分のロゴ' });
      pickLogo();
    });
    if (rm) rm.addEventListener('click', strip);
    [['logoPos', 'change', '位置'], ['logoSize', 'change', '大きさ'], ['logoOpacity', 'change', '濃さ']].forEach(function (a) {
      var el = $(a[0]);
      if (!el) return;
      el.addEventListener('input', refresh);
      el.addEventListener('change', function () {
        refresh();
        track('tool_ui_click', { button_id: a[0], button_label: 'ロゴの' + a[2] });
      });
    });

    window.addEventListener('resize', paintOverlay);
    try { var stage = $('chartArea'); if (stage) new ResizeObserver(paintOverlay).observe(stage); } catch (e) {}
    // 保存したプロジェクトの読み込み・ツール切替などで値だけ書き換わったときも追従する
    setInterval(refresh, 800);
    refresh();
  }

  window.GRSLogo = {
    box: box,
    isOn: isOn,
    ready: ready,
    draw: draw,
    strip: strip
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
