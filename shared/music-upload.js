/*
 * グラフ系ツール共通：自分の音楽を BGM にする（N5・2026-12）
 * （バーチャートレース・線グラフレース・円グラフレースで共通）
 *
 * - BGM の欄の最上段に「なし／プリセット／自分の音楽」の3択（#grsBgmSwitchMount）と「いま使っているBGM」を出し、選んだものの設定だけを下に出す
 *   （プリセット＝#grsBgmBuiltin、自分の音楽＝#grsMusicMount、音量＝#grsBgmVolume は「なし」のとき隠す）。
 *   状態の元は今までどおり曲の選択 #bgmTrack（"" ＝ なし、"custom" ＝ 自分の音楽、それ以外 ＝ プリセット）。保存データとの互換はそのまま
 * - 自分の音楽は、音楽ファイルをドロップ／押して選ぶと、その音楽が BGM になる（ドロップダウンの option value="custom" は非表示）。
 *   別の種類に切り替えても、選んだファイルと、最後に選んだプリセットは覚えている
 * - 音のミックス・プレビュー・書き出しは shared/bgm.js（GRSBgm）が行う。ここは「ファイルを選ぶ・覚える・設定欄」だけ
 * - 有料の扱いは有料の曲と同じ（機能 "bgm"。試聴は無料、書き出しで判定）。外すときは各ツールの stripPaidFeatures が曲を「なし」に戻す
 * - 音楽ファイルは重いので、プロジェクトの保存データには入れない。このブラウザの IndexedDB（DB grs-music）に
 *   「最後に使った1つ」だけ覚えて、次に開いたときも自動で使える。別のパソコンで保存データを開いたときは選び直してもらう
 * - 設定欄：ファイルの情報（名前・長さ）、「ファイルを変える」「外す」、
 *   フェードイン #musicFadeIn・フェードアウト #musicFadeOut（各ツールの PROJECT_SETTING_IDS に入れて保存・復元）、
 *   「動画の長さを音楽に合わせる」（動画の長さを「秒数を指定」にして、音楽の長さから「最後に止める」秒数（書き出し画面の設定）を引いた秒数（切り捨て）を入れる）。押すと緑の「✓ 合わせました（0:20）」と「元に戻す」に変わり、
 *   押す前の設定に戻せる（動画の長さを別の値に変えたり、音楽を外すと元のボタンに戻る）
 * - 計測：「自分の音楽」を使う状態になると bgm_select（sound: custom。各ツール側が曲の change で送る）、ファイルを選ぶと file_import（自動）、
 *   フェード・「長さを合わせる」・その「元に戻す」・外す は tool_ui_click（button_id: musicFadeIn / musicFadeOut / musicFit / musicFitUndo / musicRemove）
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
  var NOTE_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>';

  var STYLE = [
    '.grs-music-drop{display:flex;flex-direction:column;align-items:center;gap:6px;padding:20px 14px;border:1.5px dashed var(--panel-border-strong,#C9CCD3);border-radius:12px;',
    'background:var(--panel-surface-2,#F2F3F5);color:var(--text-muted,#6b7280);text-align:center;cursor:pointer;outline:none}',
    '.grs-music-drop:hover,.grs-music-drop:focus-visible,.grs-music-drop.is-over{border-color:var(--accent,#6E62F0);background:var(--accent-soft,rgba(110,98,240,.10));color:var(--accent-strong,#5B4FE0)}',
    '.grs-seg{display:flex;gap:2px;padding:3px;border-radius:9px;background:var(--panel-surface-2,#F2F3F5)}',
    '.grs-seg button{flex:1;min-width:max-content;white-space:nowrap;margin:0;padding:7px 4px;border:0;border-radius:6px;background:transparent;color:var(--text-muted,#6b7280);font-size:13px;line-height:1.2;box-shadow:none;cursor:pointer}',
    '.grs-seg button:hover{transform:none}',
    '.grs-seg button.active{background:#fff;color:var(--text-strong,#1A1B1E);font-weight:600;box-shadow:var(--shadow-soft,0 1px 3px rgba(0,0,0,.12))}',
    '.grs-bgm-now{margin:8px 0 0;font-size:12px;color:var(--text-muted,#6b7280)}',
    '.grs-bgm-now b{color:var(--text-strong,#1A1B1E);font-weight:600}',
    '.grs-music-drop[hidden],.grs-music-card[hidden]{display:none}',
    '.grs-music-drop strong{font-size:14px;color:var(--text-strong,#1A1B1E)}',
    '.grs-music-drop span{font-size:12px;line-height:1.5}',
    '.grs-music-card{display:flex;flex-direction:column;gap:10px;padding:12px;border:1px solid var(--panel-border,#ECEDEF);border-radius:12px;background:var(--panel-surface-2,#F2F3F5)}',
    '.grs-music-card.is-over{border-color:var(--accent,#6E62F0);background:var(--accent-soft,rgba(110,98,240,.10))}',
    '.grs-music-file{display:flex;align-items:center;gap:10px;min-width:0}',
    '.grs-music-file>svg{flex:0 0 auto;color:var(--accent,#6E62F0)}',
    '.grs-music-info{flex:1;min-width:0}',
    '.grs-music-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;font-weight:600;color:var(--text-strong,#1A1B1E)}',
    '.grs-music-meta{font-size:11px;color:var(--text-muted,#6b7280)}',
    '.grs-music-actions{display:flex;flex-wrap:wrap;gap:6px}',
    '.grs-music-actions button{flex:1 1 auto;width:auto;margin:0;padding:7px 10px;white-space:nowrap}',
    '#musicFit{margin:0;width:100%}',
    '.grs-music-fitdone{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:8px;background:#e6f7ee;color:#1f8a4c;font-size:12px;font-weight:600}',
    '.grs-music-fitdone[hidden]{display:none}',
    '.grs-music-fitdone span{flex:1;min-width:0}',
    '.grs-music-fitdone button{flex:0 0 auto;width:auto;margin:0;padding:4px 10px;background:#fff;color:#1f8a4c}',
    '.grs-music-hint{margin:0;font-size:11px;line-height:1.5;color:var(--text-muted,#6b7280)}',
    '.grs-music-pill{display:inline-flex;align-items:center;gap:4px;align-self:flex-start;margin:0 0 8px;padding:3px 10px;border-radius:999px;background:#fff4d6;color:#9a6b00;font-size:12px;font-weight:700;line-height:1.5}',
    '.grs-music-pill[hidden]{display:none}',
    '.grs-music-pill .grs-crown{margin:0;vertical-align:0}',
    '.grs-music-msg{margin:0;font-size:12px;color:#b42318}'
  ].join('');

  function buildUi(mount) {
    var st = document.createElement('style');
    st.textContent = STYLE;
    document.head.appendChild(st);
    mount.innerHTML =
      '<div id="musicPaidPill" class="grs-music-pill">' + (window.GRSPlan && window.GRSPlan.crownHtml ? window.GRSPlan.crownHtml() : '👑') + '有料機能（試聴は無料）</div>' +
      '<div id="musicEmpty" class="grs-music-drop" role="button" tabindex="0" aria-label="音楽ファイルを選ぶ">' +
        NOTE_SVG +
        '<strong id="musicEmptyTitle">音楽ファイルを選ぶ</strong>' +
        '<span id="musicEmptyHint">ドロップ、または押して選ぶ（MP3・M4A・WAV）</span>' +
      '</div>' +
      '<div id="musicLoaded" class="grs-music-card" hidden>' +
        '<div class="grs-music-file">' + NOTE_SVG +
          '<div class="grs-music-info"><div id="musicName" class="grs-music-name"></div><div id="musicMeta" class="grs-music-meta"></div></div>' +
        '</div>' +
        '<div class="grs-music-actions">' +
          '<button type="button" id="musicPick">ファイルを変える</button>' +
          '<button type="button" id="musicRemove">外す</button>' +
        '</div>' +
        '<div class="setting-row">' +
          '<div class="setting-field"><span>フェードイン(秒)</span><input type="number" id="musicFadeIn" value="0" min="0" max="30" step="0.5"></div>' +
          '<div class="setting-field"><span>フェードアウト(秒)</span><input type="number" id="musicFadeOut" value="2" min="0" max="30" step="0.5"></div>' +
        '</div>' +
        '<button type="button" id="musicFit">動画の長さを音楽に合わせる</button>' +
        '<div id="musicFitDone" class="grs-music-fitdone" hidden><span id="musicFitMsg"></span><button type="button" id="musicFitUndo">元に戻す</button></div>' +
      '</div>' +
      '<p class="grs-music-msg" id="musicMsg" hidden></p>' +
      '<p class="grs-music-hint">使う音楽の権利はご自身でご確認ください。</p>';
  }

  function buildSwitch(mount) {
    mount.innerHTML =
      '<div class="grs-seg" role="group" aria-label="BGMの種類">' +
        '<button type="button" id="bgmSrcNone" data-bgm-src="none">なし</button>' +
        '<button type="button" id="bgmSrcBuiltin" data-bgm-src="builtin">プリセット</button>' +
        '<button type="button" id="bgmSrcCustom" data-bgm-src="custom">自分の音楽</button>' +
      '</div>' +
      '<p class="grs-bgm-now">いま使っているBGM：<b id="bgmNowName">なし</b></p>';
  }

  // 曲の選択から「どの種類か」を決める
  function sourceOf(value) { return value === 'custom' ? 'custom' : (value ? 'builtin' : 'none'); }

  // 最後に選んだプリセット（「プリセット」に切り替えたとき、これに戻す。無ければ無料の曲）
  var lastBuiltin = '';

  function setSource(src) {
    var sel = $('bgmTrack');
    if (!sel) return;
    if (src === 'custom') { selectCustom(); return; }
    var next = src === 'builtin' ? (lastBuiltin || 'epic-a') : '';
    if (sel.value === next) { syncUi(); return; }
    sel.value = next;
    fire(sel, 'change');
    syncUi();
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

  function show(id, on) { var el = $(id); if (el) el.hidden = !on; }

  function syncUi() {
    var sel = $('bgmTrack');
    var info = window.GRSBgm && window.GRSBgm.customInfo();
    if (!sel || !info) return;
    var src = sourceOf(sel.value);
    if (src === 'builtin') lastBuiltin = sel.value;

    // 3択・「いま使っているBGM」・選んだ種類の設定だけを出す
    document.querySelectorAll('[data-bgm-src]').forEach(function (b) {
      var on = b.getAttribute('data-bgm-src') === src;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var nowEl = $('bgmNowName');
    if (nowEl) {
      var now = 'なし';
      if (src === 'builtin') now = (window.GRSBgm.label && window.GRSBgm.label(sel.value)) || (sel.options[sel.selectedIndex] || {}).textContent || 'プリセット';
      else if (src === 'custom' && info.has) now = info.name;
      nowEl.textContent = now;
    }
    var builtin = $('grsBgmBuiltin'), music = $('grsMusicMount'), vol = $('grsBgmVolume');
    if (builtin) builtin.hidden = src !== 'builtin';
    if (music) music.hidden = src !== 'custom';
    if (vol) vol.hidden = src === 'none';

    show('musicEmpty', !info.has);
    show('musicLoaded', info.has);
    if (!info.has) {
      var t = $('musicEmptyTitle'), h = $('musicEmptyHint');
      if (t) t.textContent = '音楽ファイルを選ぶ';
      if (h) h.textContent = 'ドロップ、または押して選ぶ（MP3・M4A・WAV）';
    } else {
      var name = $('musicName'), meta = $('musicMeta');
      if (name) { name.textContent = info.name; name.title = info.name; }
      if (meta) meta.textContent = '長さ ' + fmt(info.duration);
      syncFit(info);
    }
    // 有料パスがある人には有料の表示を出さない
    var pill = $('musicPaidPill');
    if (pill) pill.hidden = !(window.GRSPlan && window.GRSPlan.canUse && window.GRSPlan.canUse('bgm') === false);
  }

  // 「動画の長さを音楽に合わせる」を押したあとの状態（押す前の設定を覚えておき、「元に戻す」で戻せる）
  var fitState = null;   // { prevMode, prevSecs, secs, hold }

  // 押した状態が今も続いているか（動画の長さを別の値に変えたり、音楽を外したら終わり）
  function fitActive(info) {
    var mode = $('playbackLengthMode'), secs = $('playbackCustomSeconds');
    return !!(fitState && info.has && mode && secs && mode.value === 'custom' && String(secs.value) === String(fitState.secs));
  }

  function syncFit(info) {
    var active = fitActive(info);
    if (!active) fitState = null;
    var fit = $('musicFit'), done = $('musicFitDone'), msgEl = $('musicFitMsg');
    if (fit) fit.hidden = active;
    if (done) done.hidden = !active;
    if (active && msgEl) msgEl.textContent = '✓ 動画の長さを音楽に合わせました（' + fitState.secs + '秒＋最後に止める' + fitState.hold + '秒）';
  }

  function unfitLength() {
    if (!fitState) return;
    var mode = $('playbackLengthMode'), secs = $('playbackCustomSeconds');
    var prev = fitState;
    fitState = null;
    if (mode && secs) {
      secs.value = prev.prevSecs;
      mode.value = prev.prevMode;
      fire(mode, 'change');
      fire(secs, 'input');
    }
    syncUi();
    track('tool_ui_click', { button_id: 'musicFitUndo', button_label: '動画の長さを元に戻す' });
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

  // 自分の音楽を「使う」状態にする（曲の選択を custom にする）
  function selectCustom() {
    var sel = $('bgmTrack');
    if (!sel || sel.value === 'custom') return;
    sel.value = 'custom';
    fire(sel, 'change');
    syncUi();
  }

  function loadFile(file) {
    if (!file) return Promise.resolve(false);
    if (!/^audio\//.test(file.type || '') && !/\.(mp3|m4a|aac|wav|ogg|flac)$/i.test(file.name || '')) {
      msg('音楽ファイルではありません（MP3・M4A・WAV などをお試しください）');
      return Promise.resolve(false);
    }
    if (file.size > MAX_BYTES) { msg('ファイルが大きすぎます（60MBまで）'); return Promise.resolve(false); }
    return file.arrayBuffer().then(function (ab) {
      // デコードで中身が消えるので、保存用に複製を持っておく
      var keep = ab.slice(0);
      return window.GRSBgm.decode(ab).then(function (buf) {
        if (buf.duration > MAX_SECONDS) { msg('音楽が長すぎます（30分まで）'); return false; }
        useBuffer(buf, file.name);
        idbPut({ name: file.name, type: file.type, data: keep }).catch(function () {});
        selectCustom();   // 選んだ音楽をそのまま使う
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

  function removeFile() {
    var sel = $('bgmTrack');
    window.GRSBgm.setCustom(null, '');
    idbPut(null).catch(function () {});
    if (sel && sel.value === 'custom') { sel.value = ''; fire(sel, 'change'); }
    msg('');
    syncUi();
    track('tool_ui_click', { button_id: 'musicRemove', button_label: '自分の音楽を外す' });
  }

  function fitLength() {
    var info = window.GRSBgm.customInfo();
    if (!info.has) return;
    var mode = $('playbackLengthMode'), secs = $('playbackCustomSeconds');
    if (!mode || !secs) return;
    // 書き出した動画は「動画の長さ」のあとに「最後に止める」秒数が足される（書き出し画面の設定。初期値 2秒）ので、
    // 音楽の長さからそのぶんを引く。音楽より長くならないよう切り捨てる（短いと音楽がくり返されてしまう）
    var hold = 2;
    try {
      var prefs = JSON.parse(localStorage.getItem('grs_export_prefs') || 'null');
      if (prefs && isFinite(prefs.hold) && prefs.hold >= 0) hold = prefs.hold;
    } catch (e) {}
    var next = String(Math.max(3, Math.floor(info.duration - hold)));
    fitState = { prevMode: mode.value, prevSecs: secs.value, secs: next, hold: hold };
    secs.value = next;
    mode.value = 'custom';
    fire(mode, 'change');
    fire(secs, 'input');
    syncUi();
    track('tool_ui_click', { button_id: 'musicFit', button_label: '動画の長さを音楽に合わせる' });
  }

  // ドロップ（空の枠にも、読み込み済みのカードにも）
  function bindDrop(el) {
    if (!el) return;
    ['dragenter', 'dragover'].forEach(function (type) {
      el.addEventListener(type, function (e) {
        e.preventDefault();
        el.classList.add('is-over');
      });
    });
    ['dragleave', 'drop'].forEach(function (type) {
      el.addEventListener(type, function (e) {
        e.preventDefault();
        el.classList.remove('is-over');
      });
    });
    el.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) loadFile(f);
    });
  }

  function init() {
    var sel = $('bgmTrack');
    var mount = $('grsMusicMount');
    if (!sel || !mount || !window.GRSBgm) return;
    if (!sel.querySelector('option[value="custom"]')) return; // 選択肢が無いページでは何もしない
    var swMount = $('grsBgmSwitchMount');
    if (swMount) {
      buildSwitch(swMount);
      swMount.querySelectorAll('[data-bgm-src]').forEach(function (b) {
        b.addEventListener('click', function () { setSource(b.getAttribute('data-bgm-src')); });
      });
    }
    buildUi(mount);

    var empty = $('musicEmpty');
    if (empty) {
      empty.addEventListener('click', function () { pickFile(); });
      empty.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickFile(); }
      });
    }
    bindDrop(empty);
    bindDrop($('musicLoaded'));
    var pick = $('musicPick'), rm = $('musicRemove'), fit = $('musicFit');
    if (pick) pick.addEventListener('click', function () { pickFile(); });
    if (rm) rm.addEventListener('click', removeFile);
    if (fit) fit.addEventListener('click', fitLength);
    var fitUndo = $('musicFitUndo');
    if (fitUndo) fitUndo.addEventListener('click', unfitLength);

    [['musicFadeIn', 'フェードイン'], ['musicFadeOut', 'フェードアウト']].forEach(function (a) {
      var el = $(a[0]);
      if (!el) return;
      el.addEventListener('input', applyFades);
      el.addEventListener('change', function () {
        applyFades();
        track('tool_ui_click', { button_id: a[0], button_label: a[1] });
      });
    });

    sel.addEventListener('change', syncUi);
    sel.addEventListener('input', syncUi);

    applyFades();
    syncUi();
    restoreFromDb();
    // 保存したプロジェクトの読み込みなどで値だけ書き換わったときも追従する
    setInterval(function () { applyFades(); syncUi(); }, 800);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
