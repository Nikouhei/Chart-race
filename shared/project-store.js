/*
 * 保存済みデータ（グラフ3ツール共通の「保存」一覧）を IndexedDB に置く。
 *
 * - 以前は localStorage の chartToolSavedProjects（配列のJSON）に入れていた。
 *   localStorage は 5MB 前後で、行数の多いデータを何件か保存すると満杯になる。
 *   IndexedDB はブラウザの空き容量に応じて大きく使える（今後の画像アップロードもここに置く）。
 * - 初めて開いたときに localStorage の分を IndexedDB へ移し、移せたら localStorage から消す。
 * - IndexedDB が使えないブラウザ（一部のプライベートモードなど）では、これまでどおり localStorage を使う。
 * - 同じサイトの3ツールで同じデータベースを使うので、どのツールで保存しても一覧は共通。
 *
 * 使い方（どれも Promise を返す）:
 *   GRSProjectStore.list()        … 新しい順の配列
 *   GRSProjectStore.get(id)       … 1件（なければ null）
 *   GRSProjectStore.add(project)  … 1件追加。同じ id があれば上書き（project.id が必要）
 *   GRSProjectStore.remove(id)    … 1件削除
 */
(function () {
  'use strict';

  var DB_NAME = 'grs-projects';
  var DB_VERSION = 1;
  var STORE = 'projects';
  var LEGACY_KEY = 'chartToolSavedProjects';

  var dbPromise = null;
  var useLegacy = false;

  function reqToPromise(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function txDone(tx) {
    return new Promise(function (resolve, reject) {
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
      tx.onabort = function () { reject(tx.error || new Error('aborted')); };
    });
  }

  // --- localStorage（移行元・使えないときの代わり）---------------------
  function readLegacy() {
    try {
      var parsed = JSON.parse(localStorage.getItem(LEGACY_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function writeLegacy(projects) {
    localStorage.setItem(LEGACY_KEY, JSON.stringify(projects));
  }

  function sortNewestFirst(projects) {
    return projects
      .map(function (p, i) { return { p: p, i: i }; })
      .sort(function (a, b) {
        var ta = Date.parse(a.p.savedAt) || 0;
        var tb = Date.parse(b.p.savedAt) || 0;
        return (tb - ta) || (a.i - b.i);
      })
      .map(function (x) { return x.p; });
  }

  // --- IndexedDB ---------------------------------------------------------
  function openDb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('IndexedDB なし')); return; }
      var req;
      try { req = indexedDB.open(DB_NAME, DB_VERSION); }
      catch (e) { reject(e); return; }
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
      req.onblocked = function () { reject(new Error('IndexedDB blocked')); };
    });
  }

  // localStorage に残っている分を IndexedDB へ移す。全部移せたときだけ localStorage から消す。
  function migrateLegacy(db) {
    var legacy = readLegacy().filter(function (p) { return p && p.id; });
    if (!legacy.length) return Promise.resolve(db);
    var tx = db.transaction(STORE, 'readwrite');
    var store = tx.objectStore(STORE);
    legacy.forEach(function (p) { store.put(p); });
    return txDone(tx).then(function () {
      try { localStorage.removeItem(LEGACY_KEY); } catch (e) {}
      return db;
    }, function () {
      // 移せなかったときは localStorage を残したまま、次回また試す
      return db;
    });
  }

  function getDb() {
    if (!dbPromise) {
      dbPromise = openDb().then(migrateLegacy).catch(function (err) {
        useLegacy = true;
        if (window.console) console.warn('[project-store] IndexedDB が使えないため localStorage に保存します', err);
        return null;
      });
    }
    return dbPromise;
  }

  function list() {
    return getDb().then(function (db) {
      if (!db) return sortNewestFirst(readLegacy());
      var tx = db.transaction(STORE, 'readonly');
      return reqToPromise(tx.objectStore(STORE).getAll()).then(function (rows) {
        // 移行に失敗して localStorage に残っている分も見えるようにする
        var seen = {};
        rows.forEach(function (p) { seen[p.id] = true; });
        var rest = readLegacy().filter(function (p) { return p && p.id && !seen[p.id]; });
        return sortNewestFirst(rows.concat(rest));
      });
    });
  }

  function get(id) {
    return getDb().then(function (db) {
      var legacy = readLegacy().filter(function (p) { return p && p.id === id; })[0] || null;
      if (!db) return legacy;
      var tx = db.transaction(STORE, 'readonly');
      return reqToPromise(tx.objectStore(STORE).get(id)).then(function (row) { return row || legacy; });
    });
  }

  function add(project) {
    if (!project || !project.id) return Promise.reject(new Error('id がありません'));
    return getDb().then(function (db) {
      if (!db) {
        // localStorage には画像（サムネイルの Blob）を入れられないので外す。同じ id があれば置き換える
        var plain = {};
        Object.keys(project).forEach(function (k) { if (k !== 'thumb') plain[k] = project[k]; });
        var projects = readLegacy().filter(function (p) { return p && p.id !== project.id; });
        projects.unshift(plain);
        writeLegacy(projects);
        return;
      }
      var tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(project);
      return txDone(tx);
    });
  }

  function remove(id) {
    return getDb().then(function (db) {
      var legacy = readLegacy();
      if (legacy.some(function (p) { return p && p.id === id; })) {
        writeLegacy(legacy.filter(function (p) { return p && p.id !== id; }));
      }
      if (!db) return;
      var tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      return txDone(tx);
    });
  }

  window.GRSProjectStore = {
    list: list,
    get: get,
    add: add,
    remove: remove,
    isFallback: function () { return useLegacy; }
  };
})();
