/*
 * グラフ系ツール共通：自分の音楽を BGM にする（N5・2026-12）
 * （バーチャートレース・線グラフレース・円グラフレースで共通）
 *
 * - BGM の「曲」に選択肢 value="custom"（自分の音楽）がある。選ぶとファイルを選ぶ画面が開き、選んだ音楽が BGM になる
 * - 音のミックス・プレビュー・書き出しは shared/bgm.js（GRSBgm）が行う。ここは「ファイルを選ぶ・覚える・設定欄」だけ
 * - 有料の扱いは有料の曲と同じ（機能 "bgm"。試聴は無料、書き出しで判定）。外すときは各ツールの stripPaidFeatures が曲を「なし」に戻す
 * - 音楽ファイルは重いので、プロジェクトの保存データには入れない。このブラウザの IndexedDB（DB grs-music）に
 *   「最後に使った1つ」だけ覚えて、次に開いたときも自動で使う。別のパソコンで保存データを開いたときは選び直してもらう
 * - 設定欄は、ページに <div id="grsMusicMount"></div> があればその中に作る（BGM の入力グループの中に置く）
 *   フェードの秒数は #musicFadeIn / #musicFadeOut（各ツールの PROJECT_SETTING_IDS に入れて保存・復元）
 * - 「動画の長さを音楽に合わせる」：動画の長さを「秒数を指定」にして、音楽の長さ（切り上げ）を入れる
 * - 計測：曲に「自分の音楽」を選ぶと bgm_select（sound: custom。各ツール側）、ファイルを選ぶと file_import（自動）、
 *   フェード・「長さを合わせる」は tool_ui_click（button_id: musicFadeIn / musicFadeOut / musicFit）
 */
(function () {
  'use strict';

  var DB_NAME = 'grs-music', STORE = 'files', KEY = 'current';
  var MAX_BYTES = 60 * 1024 * 1024; // これより大きいファイルは読まない
  var MAX_SECONDS = 30 * 60;

  function $(id) { return document.getElementById(id); }
  function fire(el, type) { el.dispatchEvent(new Event(type, { bubbles: true })); }
  function track(name, params) {
    try { if (window.grsTrack) window.grsTrack(name, params || {}); } catch (e) {}
  }

  // --- IndexedDB（最後に使った1つだけ）------------------------------------
  function openDb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('no idb')); return; }
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () { req.result.createObjectStore(STORE); };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function idbGet() {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var r = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
        r.onsuccess = function () { resolve(r.result || null); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }
  function idbPut(value) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, 'readwrite');
        if (value) tx.objectStore(STORE).put(value, KEY); else tx.objectStore(STORE).delete(KEY);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  // --- 設定欄 -------------------------------------------------------------
  var STYLE = [
    '.grs-music-row{display:flex;align-items:center;gap:8px}',
    '.grs-music-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px}',
    '.grs-music-row button{flex:0 0 auto;width:auto;margin:0;padding:6px 12px;white-space:nowrap}',
    '#musicFit{margin:0}',
    '#musicFit{width:100%;margin-top:6px}',
    '.grs-music-hint{margin:4px 0 0;font-size:11px;line-height:1.5;opacity:.7}',
    '.grs-music-msg{margin:4px 0 0;font-size:12px;color:#b42318}'
  ].join('');

  function buildUi(mount) {
    var st = document.createElement('style');
    st.textContent = STYLE;
    document.head.appendChild(st);
    mount.innerHTML =
      '<div id="grsMusicBox" style="display:none;margin-top:8px;">' +
        '<div class="grs-music-row">' +
          '<span id="musicName" class="grs-music-name"></span>' +
          '<button type="button" id="musicPick">ファイルを選ぶ</button>' +
        '</div>' +
        '<p class="grs-music-hint" id="musicMeta"></p>' +
        '<p class="grs-music-msg" id="musicMsg" hidden></p>' +
        '<div class="setting-row" style="margin-top:8px;">' +
          '<div class="setting-field"><span>フェードイン(秒)</span><input type="number" id="musicFadeIn" value="0" min="0" max="30" step="0.5"></div>' +
          '<div class="setting-field"><span>フェードアウト(秒)</span><input type="number" id="musicFadeOut" value="2" min="0" max="30" step="0.5"></div>' +
        '</div>' +
        '<button type="button" id="musicFit">動画の長さを音楽に合わせる</button>' +
        '<p class="grs-music-hint">短い音楽はくり返し、長い音楽は動画の終わりで消えます。使ってよい音楽か（著作権・利用規約）はご自身でご確認ください。</p>' +
      '</div>';
  }

  function fmt(sec) {
    sec = Math.round(sec);
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  }

  function msg(text) {
    var el = $('musicMsg');
    if (!el) return;
    el.textContent = text || '';
    el.hidden = !text;
  }

  function syncUi() {
    var sel = $('bgmTrack');
    var on = !!sel && sel.value === 'custom';
    var box = $('grsMusicBox');
    if (box) box.style.display = on ? '' : 'none';
    // しめくくり音は内蔵の曲用なので、自分の音楽のときは隠す
    var ending = $('bgmEnding');
    var endingLabel = ending && ending.closest('label');
    if (endingLabel) endingLabel.style.display = on ? 'none' : '';
    var info = window.GRSBgm && window.GRSBgm.customInfo();
    var name = $('musicName'), meta = $('musicMeta'), pick = $('musicPick'), fit = $('musicFit');
    if (!name || !info) return;
    name.textContent = info.has ? info.name : '（まだ選んでいません）';
    name.title = info.has ? info.name : '';
    if (meta) meta.textContent = info.has ? '音楽の長さ ' + fmt(info.duration) : '';
    if (pick) pick.textContent = info.has ? 'ファイルを変える' : 'ファイルを選ぶ';
    if (fit) fit.disabled = !info.has;
  }

  function applyFades() {
    if (!window.GRSBgm) return;
    var fi = parseFloat(($('musicFadeIn') || {}).value);
    var fo = parseFloat(($('musicFadeOut') || {}).value);
    window.GRSBgm.setCustomFades(isFinite(fi) ? fi : 0, isFinite(fo) ? fo : 2);
  }

  // --- ファイルを選ぶ・読み込む ------------------------------------------
  function useBuffer(buf, name) {
    window.GRSBgm.setCustom(buf, name);
    msg('');
    // 曲の無料／有料ラベルなどを各ツールの側で更新させる
    var sel = $('bgmTrack');
    if (sel) fire(sel, 'input');
    syncUi();
  }

  function loadFile(file) {
    if (!file) return Promise.resolve(false);
    if (file.size > MAX_BYTES) { msg('ファイルが大きすぎます（60MBまで）'); return Promise.resolve(false); }
    return file.arrayBuffer().then(function (ab) {
      // デコードで中身が消えるので、保存用に複製を持っておく
      var keep = ab.slice(0);
      return window.GRSBgm.decode(ab).then(function (buf) {
        if (buf.duration > MAX_SECONDS) { msg('音楽が長すぎます（30分まで）'); return false; }
        useBuffer(buf, file.name);
        idbPut({ name: file.name, type: file.type, data: keep }).catch(function () {});
        return true;
      });
    }).catch(function () {
      msg('この音楽ファイルを読み込めませんでした（MP3・M4A・WAV などをお試しください）');
      return false;
    });
  }

  function pickFile() {
    return new Promise(function (resolve) {
      var input = document.createElement('input');
      input.type = 'file';
      input.accept = 'audio/*,.mp3,.m4a,.aac,.wav,.ogg,.flac';
      input.style.display = 'none';
      var done = false;
      function finish(file) { if (done) return; done = true; input.remove(); resolve(file || null); }
      input.addEventListener('change', function () { finish(input.files && input.files[0]); });
      input.addEventListener('cancel', function () { finish(null); });
      document.body.appendChild(input);
      input.click();
    }).then(loadFile);
  }

  function restoreFromDb() {
    return idbGet().then(function (rec) {
      if (!rec || !rec.data) return;
      return window.GRSBgm.decode(rec.data.slice(0)).then(function (buf) { useBuffer(buf, rec.name || '自分の音楽'); });
    }).catch(function () {});
  }

  function fitLength() {
    var info = window.GRSBgm.customInfo();
    if (!info.has) return;
    var mode = $('playbackLengthMode'), secs = $('playbackCustomSeconds');
    if (!mode || !secs) return;
    secs.value = String(Math.max(3, Math.ceil(info.duration)));
    mode.value = 'custom';
    fire(mode, 'change');
    fire(secs, 'input');
    track('tool_ui_click', { button_id: 'musicFit', button_label: '動画の長さを音楽に合わせる' });
  }

  function init() {
    var sel = $('bgmTrack');
    var mount = $('grsMusicMount');
    if (!sel || !mount || !window.GRSBgm) return;
    if (!sel.querySelector('option[value="custom"]')) return; // 選択肢が無いページでは何もしない
    buildUi(mount);

    var pick = $('musicPick'), fit = $('musicFit');
    if (pick) pick.addEventListener('click', function () { pickFile(); });
    if (fit) fit.addEventListener('click', fitLength);
    [['musicFadeIn', 'フェードイン'], ['musicFadeOut', 'フェードアウト']].forEach(function (a) {
      var el = $(a[0]);
      if (!el) return;
      el.addEventListener('input', applyFades);
      el.addEventListener('change', function () {
        applyFades();
        track('tool_ui_click', { button_id: a[0], button_label: a[1] });
      });
    });

    sel.addEventListener('change', function () {
      syncUi();
      // 「自分の音楽」を選んだのにまだファイルが無いときは、すぐに選んでもらう。選ばなかったら「なし」に戻す
      if (sel.value === 'custom' && !window.GRSBgm.customInfo().has) {
        pickFile().then(function (ok) {
          if (!ok && sel.value === 'custom' && !window.GRSBgm.customInfo().has) {
            sel.value = '';
            fire(sel, 'input');
            syncUi();
          }
        });
      }
    });

    applyFades();
    syncUi();
    restoreFromDb();
    // 保存したプロジェクトの読み込みなどで値だけ書き換わったときも追従する
    setInterval(function () { applyFades(); syncUi(); }, 800);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
