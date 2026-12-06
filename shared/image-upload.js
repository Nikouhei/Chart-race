/*
 * 項目画像のアップロード（グラフ3ツール共通の部品）
 *
 * - 選んだ画像は長い辺 320px に縮小し、WebP の data URL（文字）にして画像列のセルに入れる。
 *   画像URLと同じように表示・書き出し・保存・バックアップされる（ほかの仕組みはそのまま）。
 * - まとめて選んだときは、ファイル名（拡張子を除く）と項目名が同じ行に入れる（全角半角・大文字小文字・空白は区別しない）。
 * - 画像はどこにも送らない（ブラウザの中で縮小するだけ）。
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

  function toDataUrl(file) {
    if (!isImageFile(file)) return Promise.reject(new Error('画像ではありません'));
    if (file.size > MAX_FILE_BYTES) return Promise.reject(new Error('画像が大きすぎます'));
    return loadImage(file).then(function (loaded) {
      var img = loaded.img;
      var w = img.naturalWidth || img.width || MAX_SIDE;
      var h = img.naturalHeight || img.height || MAX_SIDE;
      var scale = Math.min(1, MAX_SIDE / Math.max(w, h));
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      var ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(loaded.url);
      var out = canvas.toDataURL('image/webp', QUALITY);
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

  // データ表のアップロード画像セル・「画像をまとめて追加」の見た目
  function injectStyle() {
    if (document.getElementById('grs-image-upload-style')) return;
    var st = document.createElement('style');
    st.id = 'grs-image-upload-style';
    st.textContent = [
      '#dataEditorTable td[data-upload] { cursor: pointer; }',
      '.cell-upload { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; white-space: nowrap; overflow: hidden; vertical-align: middle; }',
      '.cell-upload img { width: 20px; height: 20px; object-fit: contain; border-radius: 3px; background: rgba(127,127,127,.15); flex: 0 0 auto; }',
      '.cell-upload span { font-size: 11px; opacity: .7; overflow: hidden; text-overflow: ellipsis; }',
      '#dataEditor.grs-image-over { outline: 2px dashed var(--accent, #6E62F0); outline-offset: -2px; }',
      '.image-upload-row { margin-top: 8px; }',
      '.image-upload-row[hidden] { display: none; }',
      '.image-upload-row button { width: 100%; margin: 0; }',
      '.image-upload-hint { display: block; margin-top: 5px; font-size: 11px; line-height: 1.5; opacity: .7; }'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', injectStyle);
  else injectStyle();

  window.GRSImageUpload = {
    pick: pick,
    toDataUrl: toDataUrl,
    matchFiles: matchFiles,
    isUploaded: isUploaded,
    isImageFile: isImageFile
  };
})();
