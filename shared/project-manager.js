/*
 * 保存済みデータ（プロジェクト）の一覧・自動保存・続きから（グラフ3ツール共通）
 *
 * - データを読み込むと、そのデータは自動で一覧に入り、以後の編集は数秒ごとに同じ項目へ上書き保存される。
 *   サンプル（?sample=）と、一覧から開いた直後は「何か変えたとき」だけ保存する。
 * - 保存先は shared/project-store.js（IndexedDB）。一覧にはプレビューの小さな画像（サムネイル）を付ける。
 * - ページを閉じる瞬間は IndexedDB の書き込みが終わらないことがあるので、そのときだけ
 *   これまでの下書き（registry.js の saveSessionDraft、localStorage）に書き、次に開いたときに一覧へ戻す。
 * - 起動時（サンプル・ツール切替の引き継ぎがないとき）は、最近の項目を「前回の続き」として開けるバナーを出す。
 *
 * ツール側の呼び出し:
 *   GRSProjects.init({ toolId, hasContent, makePayload(name), loadPayload(project), getStage, getDefaultName, offerContinue })
 *   GRSProjects.onDataLoaded({ keep })          … ファイル・貼り付け・AI でデータを読み込んだとき（keep: 同じデータの読み直し）
 *   GRSProjects.onProjectLoaded(project, source) … loadProjectPayload の最後。source: project / sample / handoff / import
 *   GRSProjects.handoffInfo()                    … ツール切替の引き継ぎに足す情報
 *   GRSProjects.persistDraft()                   … pagehide / 非表示になったとき
 *
 * 計測: 一覧のボタンは data-track="project_action"（button_id で 開く/名前変更/複製/削除 を区別）。
 *       「前回の続き」バナーから開いたときは project_action（button_id=project_continue）。
 */
(function () {
  'use strict';

  var TICK_MS = 2500;          // 変更を確かめる間隔
  var THUMB_INTERVAL = 15000;  // サムネイルを撮り直す最短間隔
  var THUMB_WIDTH = 320;
  var CONTINUE_DAYS = 7;       // 「前回の続き」を出すのは、この日数以内に保存したものだけ
  var VISIBLE_ITEMS = 2;       // パネルに並べる件数（それ以上は「全て表示」）

  var cfg = null;
  var store = null;
  var current = { id: null, name: '', autoName: true, createdAt: null };
  var suspended = false;       // 編集中の項目を削除した直後は、次に読み込むまで保存しない
  var baselinePending = false; // 次の確認で「今の状態」を基準にするだけ（保存しない）
  var forceSave = false;       // 次の確認で必ず保存する（新しく読み込んだとき）
  var lastFingerprint = null;
  var saving = false;
  var lastThumb = null;
  var lastThumbAt = 0;
  var lastSavedAt = null;
  var persistRequested = false;
  var thumbUrls = [];
  var timer = null;
  var loadedAt = 0;            // 最後にデータを読み込んだ時刻（直後はまだ描き終わっていないことがある）
  var thumbTimer = null;

  function $(id) { return document.getElementById(id); }

  function setStatus(text) {
    var el = $('status');
    if (el) el.innerText = text;
  }

  function track(buttonId) {
    try { if (window.grsTrack) window.grsTrack('project_action', { button_id: buttonId }); } catch (e) {}
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // 保存データに入る文字（名前の既定値・コピーの印）は、表示言語で入れる
  function t(text) {
    try { return (window.I18N && window.I18N.translate) ? window.I18N.translate(text) : text; } catch (e) { return text; }
  }

  function newId() {
    return 'project-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  }

  function formatDateTime(value) {
    var d = new Date(value);
    if (isNaN(d.getTime())) return '';
    var loc = (window.I18N && window.I18N.formatLocale) ? window.I18N.formatLocale() : 'ja-JP';
    return d.toLocaleString(loc, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  function formatTime(value) {
    var d = new Date(value);
    if (isNaN(d.getTime())) return '';
    var loc = (window.I18N && window.I18N.formatLocale) ? window.I18N.formatLocale() : 'ja-JP';
    return d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' });
  }

  // 保存するかどうかを決めるための「中身」の比較用文字列（id・名前・日時は除く）
  function fingerprint(payload) {
    var copy = {};
    Object.keys(payload).forEach(function (k) {
      if (k !== 'id' && k !== 'name' && k !== 'savedAt' && k !== 'version') copy[k] = payload[k];
    });
    try { return JSON.stringify(copy); } catch (e) { return String(Math.random()); }
  }

  function autoNameNow() {
    var name = '';
    try { name = (cfg.getDefaultName && cfg.getDefaultName()) || ''; } catch (e) {}
    return String(name).trim() || t('無題のデータ');
  }

  function currentName() {
    return current.autoName ? autoNameNow() : (current.name || autoNameNow());
  }

  function makeCurrentPayload() {
    var payload = cfg.makePayload(currentName());
    return payload;
  }

  // --- サムネイル（プレビューを小さく描き写す）-------------------------
  function makeThumb() {
    var VE = window.GRSVideoExport;
    var stage = cfg.getStage && cfg.getStage();
    if (!VE || !VE.paintStage || VE.busy || !stage || !stage.offsetWidth) return Promise.resolve(null);
    var rect = stage.getBoundingClientRect();
    if (!rect.width) return Promise.resolve(null); // スマホで設定を開いているなど、プレビューが見えていない
    try {
      var ratio = stage.offsetHeight / stage.offsetWidth;
      var w = ratio > 1 ? Math.round(THUMB_WIDTH / ratio) : THUMB_WIDTH;
      var canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = Math.max(1, Math.round(w * ratio));
      VE.paintStage(canvas.getContext('2d'), stage, w);
      return new Promise(function (resolve) {
        try {
          canvas.toBlob(function (blob) { resolve(blob || null); }, 'image/webp', 0.75);
        } catch (e) {
          resolve(null); // 外部画像が保存を許可していない（canvas が汚れた）とき
        }
      });
    } catch (e) {
      return Promise.resolve(null);
    }
  }

  // --- 自動保存 --------------------------------------------------------
  function tick() {
    if (!cfg || saving || suspended) return;
    var has = false;
    try { has = cfg.hasContent(); } catch (e) {}
    if (!has) return;
    var payload;
    try { payload = makeCurrentPayload(); } catch (e) { return; }
    var fp = fingerprint(payload);
    if (baselinePending && !forceSave) {
      baselinePending = false;
      lastFingerprint = fp;
      return;
    }
    if (!forceSave && fp === lastFingerprint) return;
    save(payload, fp);
  }

  function save(payload, fp) {
    saving = true;
    forceSave = false;
    baselinePending = false;
    var now = new Date().toISOString();
    if (!current.id) {
      current.id = newId();
      current.createdAt = now;
    }
    var justLoaded = Date.now() - loadedAt < 2500;
    var needThumb = !justLoaded && (!lastThumb || (Date.now() - lastThumbAt > THUMB_INTERVAL));
    if (justLoaded) refreshThumbLater(3000);
    var thumbPromise = needThumb ? makeThumb() : Promise.resolve(lastThumb);
    return thumbPromise.then(function (thumb) {
      if (needThumb && thumb) { lastThumb = thumb; lastThumbAt = Date.now(); }
      var project = payload;
      project.id = current.id;
      project.name = currentName();
      project.autoName = current.autoName;
      project.createdAt = current.createdAt || now;
      project.savedAt = now;
      project.tool = cfg.toolId;
      if (lastThumb) project.thumb = lastThumb;
      return store.add(project).then(function () {
        lastFingerprint = fp;
        lastSavedAt = now;
        requestPersist();
        render();
      });
    }).catch(function () {
      setStatus('✕ 自動保存できませんでした。バックアップ書き出しを使ってください');
    }).then(function () {
      saving = false;
    });
  }

  // 読み込んだ直後は描き終わるのを待ってから、サムネイルだけ撮り直す
  function refreshThumbLater(ms) {
    if (thumbTimer) clearTimeout(thumbTimer);
    thumbTimer = setTimeout(function () {
      thumbTimer = null;
      var id = current.id;
      if (!id || saving) return;
      makeThumb().then(function (blob) {
        if (!blob || id !== current.id) return;
        lastThumb = blob;
        lastThumbAt = Date.now();
        return store.get(id).then(function (project) {
          if (!project || id !== current.id) return;
          project.thumb = blob;
          return store.add(project).then(render);
        });
      }).catch(function () {});
    }, ms);
  }

  // いまの編集を今すぐ保存する（別の項目を開く前など）
  function saveNow() {
    if (!cfg || suspended) return Promise.resolve();
    var has = false;
    try { has = cfg.hasContent(); } catch (e) {}
    if (!has || saving) return Promise.resolve();
    var payload;
    try { payload = makeCurrentPayload(); } catch (e) { return Promise.resolve(); }
    var fp = fingerprint(payload);
    if (!forceSave && (baselinePending || fp === lastFingerprint)) return Promise.resolve();
    return save(payload, fp);
  }

  // ブラウザに「容量が足りなくなっても消さないで」と頼む（許可されるかはブラウザ次第）
  function requestPersist() {
    if (persistRequested) return;
    persistRequested = true;
    try {
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    } catch (e) {}
  }

  function resetForNewData() {
    current = { id: null, name: '', autoName: true, createdAt: null };
    suspended = false;
    lastThumb = null;
    lastThumbAt = 0;
    lastFingerprint = null;
    lastSavedAt = null;
  }

  // ファイル・貼り付け・AI で読み込んだとき。少し待って（描き終わってから）保存する
  function onDataLoaded(opts) {
    loadedAt = Date.now();
    if (opts && opts.keep) return; // 同じデータの読み直し（合計行を戻す など）は、いまの項目のまま
    resetForNewData();
    baselinePending = false;
    forceSave = true;
    render();
    setTimeout(tick, 800);
  }

  // 読み込んだデータを外したとき。外す前の内容は一覧に残し、次に読み込むまで自動保存しない
  function onDataCleared() {
    resetForNewData();
    suspended = true;
    baselinePending = false;
    forceSave = false;
    if (cfg && window.clearSessionDraft) window.clearSessionDraft(cfg.toolId);
    render();
  }

  function onProjectLoaded(project, source) {
    project = project || {};
    loadedAt = Date.now();
    if (source === 'project') {
      current = {
        id: project.id,
        name: project.name || '',
        autoName: project.autoName === true,
        createdAt: project.createdAt || project.savedAt || null
      };
      suspended = false;
      lastThumb = project.thumb || null;
      lastThumbAt = 0;
      lastSavedAt = project.savedAt || null;
      forceSave = false;
      baselinePending = true;
      refreshThumbLater(3000); // 開いたツールの見た目でサムネイルを撮り直す（保存日時は変えない）
    } else if (source === 'handoff' && project.projectId) {
      current = {
        id: project.projectId,
        name: project.projectName || '',
        autoName: project.projectAutoName !== false,
        createdAt: project.projectCreatedAt || null
      };
      suspended = false;
      lastThumb = null;
      lastThumbAt = 0;
      forceSave = true; // このツールで描いたサムネイルと、切り替え直前の編集を保存する
      baselinePending = false;
      setTimeout(tick, 800);
    } else if (source === 'import') {
      resetForNewData();
      current.name = project.name || '';
      current.autoName = !project.name;
      forceSave = true;
      baselinePending = false;
      setTimeout(tick, 800);
    } else {
      // sample・名前のない引き継ぎ：何か変えるまでは一覧に入れない
      resetForNewData();
      forceSave = false;
      baselinePending = true;
    }
    render();
  }

  function handoffInfo() {
    return {
      projectId: current.id,
      projectName: current.name,
      projectAutoName: current.autoName,
      projectCreatedAt: current.createdAt
    };
  }

  // ページを閉じる・隠れるとき。変更が保存し終わっていなければ下書き（localStorage）に残す
  function persistDraft() {
    if (!cfg || suspended || !window.saveSessionDraft) return;
    var has = false;
    try { has = cfg.hasContent(); } catch (e) {}
    if (!has) return;
    var payload;
    try { payload = makeCurrentPayload(); } catch (e) { return; }
    var fp = fingerprint(payload);
    if (!forceSave && (baselinePending || fp === lastFingerprint)) {
      if (window.clearSessionDraft) window.clearSessionDraft(cfg.toolId);
      return;
    }
    if (!current.id) {
      current.id = newId();
      current.createdAt = new Date().toISOString();
    }
    payload.id = current.id;
    payload.name = currentName();
    payload.autoName = current.autoName;
    payload.createdAt = current.createdAt;
    payload.savedAt = new Date().toISOString();
    payload.tool = cfg.toolId;
    window.saveSessionDraft(cfg.toolId, payload);
  }

  // 前回ページを閉じたときの下書きを一覧へ戻す（グラフ3ツールどれの下書きでも）
  function flushDrafts() {
    if (!window.loadSessionDraft) return Promise.resolve();
    var ids = (window.CHART_TOOLS || []).map(function (t) { return t.id; });
    if (ids.indexOf(cfg.toolId) < 0) ids.push(cfg.toolId);
    return ids.reduce(function (chain, toolId) {
      return chain.then(function () {
        var draft = window.loadSessionDraft(toolId);
        if (!draft || !draft.payload || !draft.payload.data) return;
        var p = draft.payload;
        if (!p.id || p.name === '前回の続き') {
          // 以前の形の下書き（どの項目のものか分からない）は、新しい項目として入れる
          p.id = p.id || newId();
          p.name = '前回の続き';
          p.autoName = false;
        }
        p.savedAt = p.savedAt || draft.savedAt || new Date().toISOString();
        p.createdAt = p.createdAt || p.savedAt;
        p.tool = p.tool || toolId;
        return store.get(p.id).then(function (existing) {
          if (existing && (Date.parse(existing.savedAt) || 0) >= (Date.parse(p.savedAt) || 0)) return;
          if (existing && existing.thumb) p.thumb = existing.thumb;
          return store.add(p);
        }).then(function () {
          window.clearSessionDraft(toolId);
        }).catch(function () {});
      });
    }, Promise.resolve());
  }

  // --- 一覧の表示 ------------------------------------------------------
  function injectStyle() {
    if ($('grs-projects-style')) return;
    var st = document.createElement('style');
    st.id = 'grs-projects-style';
    st.textContent = [
      '.storage-item.grs-project{display:grid;grid-template-columns:76px minmax(0,1fr);gap:8px 10px;align-items:center}',
      '.storage-item.grs-project .storage-item-actions{grid-column:1/-1;grid-template-columns:repeat(4,1fr);margin-top:0}',
      '.storage-item.grs-project .storage-item-actions button{padding:7px 4px;font-size:11px}',
      '.grs-project-thumb{width:76px;height:48px;border-radius:4px;background:rgba(127,127,127,.18);overflow:hidden;display:flex;align-items:center;justify-content:center}',
      '.grs-project-thumb img{width:100%;height:100%;object-fit:contain;display:block}',
      '.grs-project-thumb span{font-size:10px;opacity:.55}',
      '.grs-project-badge{display:inline-block;margin-left:6px;padding:1px 6px;border-radius:999px;background:var(--accent,#6E62F0);color:#fff;font-size:10px;font-weight:700;vertical-align:1px}',
      '.storage-item.grs-project.is-current{border-color:var(--accent,#6E62F0)}',
      '.grs-project-note{margin:8px 0 0;font-size:11px;line-height:1.55;opacity:.75}',
      '.grs-project-saved{margin:6px 0 0;font-size:11px;opacity:.75;min-height:1em}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(st);
  }

  function itemHtml(project) {
    var rows = project.data && project.data.rows ? project.data.rows.length : 0;
    var rowCount = Math.max(0, rows ? rows - 1 : 0);
    var yearCount = Math.max(0, ((project.data && project.data.columns && project.data.columns.length) || 0) - 2);
    var isCurrent = project.id === current.id;
    var thumb = '<span>' + escapeHtml('画像なし') + '</span>';
    if (project.thumb instanceof Blob) {
      var url = URL.createObjectURL(project.thumb);
      thumbUrls.push(url);
      thumb = '<img src="' + url + '" alt="" loading="lazy" decoding="async">';
    }
    return '' +
      '<div class="storage-item grs-project' + (isCurrent ? ' is-current' : '') + '" data-project-id="' + escapeHtml(project.id) + '">' +
        '<div class="grs-project-thumb">' + thumb + '</div>' +
        '<div style="min-width:0">' +
          '<div class="storage-item-title">' + escapeHtml(project.name || '無題のデータ') +
            (isCurrent ? '<span class="grs-project-badge">編集中</span>' : '') + '</div>' +
          '<div class="storage-item-meta">' + escapeHtml(formatDateTime(project.savedAt)) + ' / ' + rowCount + '行 / ' + yearCount + '期間</div>' +
        '</div>' +
        '<div class="storage-item-actions">' +
          '<button type="button" data-storage-action="load" data-track="project_action" data-track-id="project_open"' + (isCurrent ? ' disabled' : '') + '>開く</button>' +
          '<button type="button" data-storage-action="rename" data-track="project_action" data-track-id="project_rename">名前変更</button>' +
          '<button type="button" data-storage-action="duplicate" data-track="project_action" data-track-id="project_duplicate">複製</button>' +
          '<button type="button" class="danger" data-storage-action="delete" data-track="project_action" data-track-id="project_delete">削除</button>' +
        '</div>' +
      '</div>';
  }

  var renderSeq = 0;
  function render() {
    if (!cfg) return Promise.resolve();
    var seq = ++renderSeq;
    return store.list().catch(function () { return []; }).then(function (projects) {
      if (seq !== renderSeq) return;
      thumbUrls.forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} });
      thumbUrls = [];
      var list = $('storageList');
      if (list) {
        if (!projects.length) {
          list.innerHTML = '<div class="storage-empty">' + escapeHtml('データを読み込むと、ここに自動で保存されます。') + '</div>';
        } else {
          var visible = projects.length > VISIBLE_ITEMS ? projects.slice(0, VISIBLE_ITEMS) : projects;
          var more = projects.length > visible.length
            ? '<button type="button" class="storage-show-all" id="storageShowAllBtn">全て表示（' + projects.length + '件）</button>'
            : '';
          list.innerHTML = visible.map(itemHtml).join('') + more;
        }
      }
      var modalList = $('storageModalList');
      if (modalList && $('storageSelectModal') && $('storageSelectModal').classList.contains('active')) {
        modalList.innerHTML = projects.length ? projects.map(itemHtml).join('') : '<div class="storage-empty">まだ保存されていません。</div>';
      }
      var saved = $('grsProjectSaved');
      if (saved) saved.textContent = (current.id && lastSavedAt) ? '✓ 自動保存 ' + formatTime(lastSavedAt) : '';
    });
  }

  function openModal() {
    var modal = $('storageSelectModal');
    if (!modal) return;
    modal.classList.add('active');
    render();
  }

  function closeModal() {
    var modal = $('storageSelectModal');
    if (modal) modal.classList.remove('active');
  }

  function openProject(id) {
    return saveNow().then(function () { return store.get(id); }).then(function (project) {
      if (!project) return;
      try {
        cfg.loadPayload(project);
        closeModal();
      } catch (err) {
        setStatus('✕ 復元失敗: ' + err.message);
      }
    });
  }

  function renameProject(id) {
    return store.get(id).then(function (project) {
      if (!project) return;
      var name = window.prompt('新しい名前を入力してください', project.name || '');
      if (name === null) return;
      name = name.trim();
      if (!name) return;
      project.name = name;
      project.autoName = false;
      if (id === current.id) { current.name = name; current.autoName = false; }
      return store.add(project).then(function () {
        setStatus('✓ 名前を「' + name + '」に変えました');
        return render();
      });
    }).catch(function () { setStatus('✕ 保存できませんでした。バックアップ書き出しを使ってください'); });
  }

  function duplicateProject(id) {
    var before = id === current.id ? saveNow() : Promise.resolve();
    return before.then(function () { return store.get(id); }).then(function (project) {
      if (!project) return;
      var now = new Date().toISOString();
      var copy = {};
      Object.keys(project).forEach(function (k) { copy[k] = project[k]; });
      copy.id = newId();
      copy.name = (project.name || t('無題のデータ')) + ' ' + t('のコピー');
      copy.autoName = false;
      copy.createdAt = now;
      copy.savedAt = now;
      return store.add(copy).then(function () {
        setStatus('✓ 「' + copy.name + '」を作りました');
        return render();
      });
    }).catch(function () { setStatus('✕ 保存できませんでした。バックアップ書き出しを使ってください'); });
  }

  function deleteProject(id) {
    return store.get(id).then(function (project) {
      if (!project) return;
      if (!window.confirm('「' + (project.name || '無題のデータ') + '」を削除しますか？')) return;
      return store.remove(id).then(function () {
        if (id === current.id) {
          // 編集中の項目を消したときは、次に読み込むまで自動保存しない（すぐ作り直さないため）
          resetForNewData();
          suspended = true;
          if (window.clearSessionDraft) window.clearSessionDraft(cfg.toolId);
        }
        setStatus('✓ 保存済みデータを削除しました');
        return render().then(function () {
          return store.list().then(function (rest) { if (!rest.length) closeModal(); });
        });
      });
    }).catch(function () { setStatus('✕ 削除できませんでした'); });
  }

  // 「名前を付ける」ボタン：編集中の項目に名前を付ける（まだ一覧にないときはここで保存する）
  function nameCurrent() {
    var has = false;
    try { has = cfg.hasContent(); } catch (e) {}
    if (!has) return;
    var name = window.prompt('保存名を入力してください', currentName());
    if (name === null) return;
    name = name.trim() || currentName();
    current.name = name;
    current.autoName = false;
    suspended = false;
    forceSave = true;
    var payload;
    try { payload = makeCurrentPayload(); } catch (e) { return; }
    var wait = saving ? new Promise(function (r) { setTimeout(r, 300); }) : Promise.resolve();
    wait.then(function () { return save(payload, fingerprint(payload)); }).then(function () {
      setStatus('✓ 「' + name + '」を保存しました');
    });
  }

  function handleAction(button) {
    var item = button.closest('.storage-item');
    var id = item && item.getAttribute('data-project-id');
    if (!id) return;
    var action = button.getAttribute('data-storage-action');
    if (action === 'load') openProject(id);
    else if (action === 'rename') renameProject(id);
    else if (action === 'duplicate') duplicateProject(id);
    else if (action === 'delete') deleteProject(id);
  }

  function offerContinue() {
    return store.list().then(function (projects) {
      var latest = projects[0];
      if (!latest || !window.showContinueBar) return;
      var age = Date.now() - (Date.parse(latest.savedAt) || 0);
      if (age > CONTINUE_DAYS * 86400000) return;
      // バナーが出る前に自分で何か読み込んだら出さない
      var has = false;
      try { has = cfg.hasContent(); } catch (e) {}
      if (has) return;
      var when = window.formatShortDateTime ? window.formatShortDateTime(latest.savedAt) : '';
      window.showContinueBar({
        message: '前回の続き「' + (latest.name || '無題のデータ') + '」（' + when + '）を開きますか？',
        primaryLabel: '開く',
        secondaryLabel: '閉じる',
        onPrimary: function () {
          track('project_continue');
          openProject(latest.id);
        }
      });
    }).catch(function () {});
  }

  function setupPanel() {
    injectStyle();
    var saveBtn = $('saveProjectBtn');
    if (saveBtn) {
      saveBtn.textContent = '名前を付ける';
      saveBtn.addEventListener('click', nameCurrent);
    }
    var actions = document.querySelector('.storage-panel .storage-actions');
    if (actions && !$('grsProjectSaved')) {
      var saved = document.createElement('div');
      saved.id = 'grsProjectSaved';
      saved.className = 'grs-project-saved';
      saved.setAttribute('role', 'status');
      actions.parentNode.insertBefore(saved, actions.nextSibling);
      var note = document.createElement('p');
      note.className = 'grs-project-note';
      note.textContent = '編集内容は自動で保存されます。保存先はこのブラウザの中だけなので、別の端末で使うときや控えには「バックアップ」を使ってください。';
      var list = $('storageList');
      if (list && list.parentNode) list.parentNode.insertBefore(note, list.nextSibling);
    }
    var list = $('storageList');
    if (list) list.addEventListener('click', function (e) {
      if (e.target.closest('#storageShowAllBtn')) { openModal(); return; }
      var button = e.target.closest('button[data-storage-action]');
      if (button) handleAction(button);
    });
    var modalList = $('storageModalList');
    if (modalList) modalList.addEventListener('click', function (e) {
      var button = e.target.closest('button[data-storage-action]');
      if (button) handleAction(button);
    });
    var closeBtn = $('storageSelectClose');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    var modal = $('storageSelectModal');
    if (modal) modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
  }

  function init(options) {
    cfg = options;
    store = window.GRSProjectStore;
    if (!store) return;
    setupPanel();
    flushDrafts().then(function () {
      render();
      if (cfg.offerContinue) offerContinue();
    });
    if (timer) clearInterval(timer);
    timer = setInterval(tick, TICK_MS);
  }

  window.GRSProjects = {
    init: init,
    onDataLoaded: onDataLoaded,
    onDataCleared: onDataCleared,
    onProjectLoaded: onProjectLoaded,
    handoffInfo: handoffInfo,
    persistDraft: persistDraft,
    saveNow: saveNow,
    render: render
  };
})();
