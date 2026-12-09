/*
 * data-url.js — URL からデータを読み込む（B5）
 *
 * 対応するもの
 *   ・Google スプレッドシート（共有が「リンクを知っている全員」の閲覧者以上のもの。編集画面の URL でも、「ウェブに公開」の URL でも可）
 *   ・GitHub / Gist の CSV（blob の URL を貼っても raw に直す）
 *   ・CSV や JSON の URL（相手のサーバーが他のサイトからの読み込み＝CORS を許していて、_headers の CSP の connect-src にあるもの）
 *   JSON は「配列の中の項目ごとのオブジェクト」「配列の配列」「{columns, rows}」「{項目名: {期間: 値}}」を表にする。
 *
 * 読み込んだ表は、ファイルを選んだときと同じ道（#dataFile の change）に流す。
 * そのため自動整形・読み取り結果・「今のデータを置き換えますか」の確認は、ファイル読み込みと同じように働く。
 *
 * 画面：データのステップの「ほかの入れ方」に「URLから読み込む」ボタン（新しい編集画面）。
 *       旧画面では、ファイル欄の下に同じボタンを出す。ボタンを押すと URL 欄が開く。
 *
 * CSP（_headers）の connect-src に docs.google.com / *.googleusercontent.com / raw.githubusercontent.com / gist.githubusercontent.com が要る。
 * 対応先を増やすときはここの説明と _headers をそろえる。
 */
(function () {
  'use strict';
  if (window.GRSDataUrl) return;

  var TIMEOUT_MS = 15000;
  var MAX_CHARS = 5 * 1024 * 1024;

  function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }

  // ── URL の判定 ───────────────────────────────────────────
  // 戻り値: { kind: 'sheet' | 'github' | 'url', fetchUrl, name }
  function resolve(input) {
    var raw = String(input || '').trim();
    if (!raw) throw new Error('empty');
    var u;
    try { u = new URL(raw); } catch (e) { throw new Error('invalid'); }
    if (u.protocol !== 'https:') throw new Error('https');

    // Google スプレッドシート
    if (u.hostname === 'docs.google.com' && /^\/spreadsheets\//.test(u.pathname)) {
      var gidMatch = (u.search + u.hash).match(/[?#&]gid=(\d+)/);
      var gid = gidMatch ? gidMatch[1] : '';
      // 「ウェブに公開」の URL（/d/e/…/pub…）。pubhtml は CSV 用の pub?output=csv に直す
      var pub = u.pathname.match(/^\/spreadsheets\/d\/e\/([\w-]+)\/pub/);
      if (pub) {
        var p = 'https://docs.google.com/spreadsheets/d/e/' + pub[1] + '/pub?output=csv';
        return { kind: 'sheet', fetchUrl: p + (gid ? '&gid=' + gid + '&single=true' : ''), name: 'Googleスプレッドシート.csv' };
      }
      var id = u.pathname.match(/^\/spreadsheets\/d\/([\w-]+)/);
      if (!id) throw new Error('sheet-id');
      // gviz は公開されている表なら他のサイトからも読める（CORS を許す）。値は画面に見えている表記のまま来る
      return {
        kind: 'sheet',
        fetchUrl: 'https://docs.google.com/spreadsheets/d/' + id[1] + '/gviz/tq?tqx=out:csv' + (gid ? '&gid=' + gid : ''),
        name: 'Googleスプレッドシート.csv'
      };
    }

    // GitHub の blob（画面の URL）は raw に直す
    if (u.hostname === 'github.com') {
      var blob = u.pathname.match(/^\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
      if (blob) {
        return { kind: 'github', fetchUrl: 'https://raw.githubusercontent.com/' + blob[1] + '/' + blob[2] + '/' + blob[3], name: fileNameOf(blob[3]) };
      }
    }
    // Gist の画面の URL は raw に直す
    if (u.hostname === 'gist.github.com') {
      var gist = u.pathname.match(/^\/([^/]+)\/([0-9a-f]+)\/?$/i);
      if (gist) return { kind: 'github', fetchUrl: 'https://gist.githubusercontent.com/' + gist[1] + '/' + gist[2] + '/raw', name: 'gist.csv' };
    }

    return { kind: 'url', fetchUrl: u.href, name: fileNameOf(u.pathname) };
  }

  function fileNameOf(path) {
    var last = decodeURIComponent(String(path).split('/').pop() || '');
    return last || 'data.csv';
  }

  // ── JSON → 表 ───────────────────────────────────────────
  // JavaScript は「2000」のような整数の名前を、書いた順に関係なく先頭に並べる。
  // このツールは列を位置で読むので、名前・カテゴリ・画像のような文字の名前を左に、整数（年など）を右に置く
  function orderKeys(keys) {
    var isInt = function (k) { return /^(0|[1-9]\d*)$/.test(k); };
    var text = keys.filter(function (k) { return !isInt(k); });
    var ints = keys.filter(isInt).sort(function (a, b) { return Number(a) - Number(b); });
    return text.concat(ints);
  }
  function cell(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'object') return JSON.stringify(v);
    return String(v);
  }
  function unionKeys(list) {
    var seen = {}, keys = [];
    list.forEach(function (o) {
      Object.keys(o).forEach(function (k) { if (!seen[k]) { seen[k] = 1; keys.push(k); } });
    });
    return orderKeys(keys);
  }
  function tableFromJson(v, depth) {
    depth = depth || 0;
    if (Array.isArray(v)) {
      if (!v.length) throw new Error('json-empty');
      if (v.every(Array.isArray)) return v.map(function (r) { return r.map(cell); });
      if (v.every(isObj)) {
        var keys = unionKeys(v);
        return [keys].concat(v.map(function (o) { return keys.map(function (k) { return cell(o[k]); }); }));
      }
      throw new Error('json-shape');
    }
    if (isObj(v)) {
      if (Array.isArray(v.columns) && Array.isArray(v.rows) && v.rows.every(Array.isArray)) {
        return [v.columns.map(cell)].concat(v.rows.map(function (r) { return r.map(cell); }));
      }
      var names = Object.keys(v);
      // { "data": [ ... ] } のように配列を1つだけ持つ入れ物は、中を読む
      var holders = names.filter(function (k) { return Array.isArray(v[k]) && v[k].length && typeof v[k][0] === 'object'; });
      if (holders.length === 1 && depth < 2) return tableFromJson(v[holders[0]], depth + 1);
      // { "日本": {"2000": 1, "2001": 2}, ... } は、項目名の列と期間の列にする
      if (names.length && names.every(function (k) { return isObj(v[k]); })) {
        var inner = unionKeys(names.map(function (k) { return v[k]; }));
        return [['Name'].concat(inner)].concat(names.map(function (k) { return [k].concat(inner.map(function (c) { return cell(v[k][c]); })); }));
      }
    }
    throw new Error('json-shape');
  }
  function csvOf(table) {
    return table.map(function (row) {
      return row.map(function (c) { return /[",\n\r]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(',');
    }).join('\n');
  }

  // ── 取得 ────────────────────────────────────────────────
  // 戻り値: Promise<{ csv, name, kind }>。失敗時は Error(message = 種類)
  function fetchTable(input) {
    var target;
    // resolve() は同期で例外を投げる。呼び出し側の .catch に届くよう Promise の失敗にする
    try { target = resolve(input); } catch (e) { return Promise.reject(e); }
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, TIMEOUT_MS);
    return fetch(target.fetchUrl, { credentials: 'omit', redirect: 'follow', signal: ctrl ? ctrl.signal : undefined })
      .then(function (res) {
        if (!res.ok) throw new Error(target.kind === 'sheet' ? 'sheet-private' : 'http-' + res.status);
        var type = String(res.headers.get('content-type') || '').toLowerCase();
        return res.text().then(function (text) { return { text: text, type: type }; });
      })
      .then(function (r) {
        clearTimeout(timer);
        var text = r.text.replace(/^﻿/, '');
        if (text.length > MAX_CHARS) throw new Error('too-big');
        var head = text.replace(/^\s+/, '').slice(0, 20).toLowerCase();
        // 共有していない表などは、ログイン画面の HTML が返ってくる
        if (r.type.indexOf('text/html') >= 0 || head.indexOf('<!doctype') === 0 || head.indexOf('<html') === 0) {
          throw new Error(target.kind === 'sheet' ? 'sheet-private' : 'html');
        }
        var name = target.name;
        var first = text.replace(/^\s+/, '').charAt(0);
        if (r.type.indexOf('json') >= 0 || first === '[' || first === '{') {
          var parsed;
          try { parsed = JSON.parse(text); } catch (e) { throw new Error('json-parse'); }
          text = csvOf(tableFromJson(parsed));
          name = name.replace(/\.json$/i, '') + '.csv';
          return { csv: text, name: /\.csv$/i.test(name) ? name : 'data.csv', kind: 'json' };
        }
        if (!/\.csv$/i.test(name)) name = name.replace(/\.[a-z0-9]+$/i, '') + '.csv';
        if (!text.trim()) throw new Error('csv-empty');
        return { csv: text, name: name, kind: target.kind === 'url' ? 'csv' : target.kind };
      })
      .catch(function (err) {
        clearTimeout(timer);
        if (err && err.name === 'AbortError') throw new Error('timeout');
        // fetch 自体が失敗（ネットワーク・CORS・CSP）は TypeError になる
        if (err instanceof TypeError) throw new Error(target.kind === 'sheet' ? 'sheet-private' : 'blocked');
        throw err;
      });
  }

  // ファイルを選んだときと同じ道に流す（自動整形・読み取り結果・置き換え確認がそのまま働く）
  function feed(csv, name) {
    var input = document.getElementById('dataFile');
    if (!input) throw new Error('no-input');
    var dt = new DataTransfer();
    dt.items.add(new File([csv], name, { type: 'text/csv' }));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  var MESSAGES = {
    empty: 'URLを入れてください',
    invalid: 'URLの形式が正しくありません。https:// から始まるURLを貼ってください',
    https: 'https:// から始まるURLだけ読み込めます',
    'sheet-id': 'Googleスプレッドシートの表のURLではないようです',
    'sheet-private': 'スプレッドシートを読み込めませんでした。共有を「リンクを知っている全員」の閲覧者にして、もう一度試してください',
    blocked: 'このURLからは読み込めませんでした。Googleスプレッドシート・GitHub のCSV・他のサイトからの読み込みを許しているCSV/JSONに対応しています。ほかの場合は、ファイルを保存してドロップしてください',
    html: 'CSV や JSON ではなく、Webページが返ってきました。ファイルそのもののURLを貼ってください',
    timeout: '時間内に読み込めませんでした。URLを確かめてください',
    'too-big': 'データが大きすぎます（5MBまで）',
    'json-parse': 'JSON として読めませんでした',
    'json-empty': 'JSON の中にデータがありません',
    'json-shape': 'この形の JSON は表にできませんでした。項目ごとのオブジェクトの配列、または配列の配列にしてください',
    'csv-empty': 'データが空でした'
  };
  function messageOf(err) {
    var key = err && err.message;
    if (MESSAGES[key]) return MESSAGES[key];
    var m = /^http-(\d+)$/.exec(key || '');
    if (m) return '読み込めませんでした（エラー ' + m[1] + '）。URLを確かめてください';
    return '読み込めませんでした';
  }

  // ── 画面 ────────────────────────────────────────────────
  var root = null;

  function injectCss() {
    if (document.getElementById('grsDataUrlCss')) return;
    var st = document.createElement('style');
    st.id = 'grsDataUrlCss';
    st.textContent =
      '.grs-urlload { box-sizing: border-box; margin: 0 0 12px; }' +
      '.grs-data-ways .grs-urlload { margin: 0; }' +
      '.grs-data-ways .grs-urlload.is-open { flex: 1 1 100%; width: 100%; }' +
      '.grs-url-toggle { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--panel-border, #d9dbe1); background: var(--panel-bg, #fff); font-size: 12.5px; font-weight: 600; color: var(--text-main, #222); cursor: pointer; }' +
      '.grs-url-toggle:hover, .grs-urlload.is-open .grs-url-toggle { border-color: var(--accent, #6E62F0); color: var(--accent-strong, #5B4FE0); }' +
      '.grs-url-toggle:focus-visible { outline: 2px solid var(--accent, #6E62F0); outline-offset: 2px; }' +
      '.grs-url-toggle svg { width: 16px; height: 16px; }' +
      '.grs-url-form { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }' +
      '.grs-url-form[hidden] { display: none; }' +
      '.grs-url-form input { flex: 1 1 180px; min-width: 0; height: 34px; box-sizing: border-box; padding: 0 10px; border: 1px solid var(--panel-border, #d9dbe1); border-radius: 8px; font-size: 13px; background: var(--panel-bg, #fff); color: var(--text-main, #222); }' +
      '.grs-url-form input:focus { outline: 2px solid var(--accent, #6E62F0); outline-offset: 0; border-color: var(--accent, #6E62F0); }' +
      '.grs-url-go { all: unset; box-sizing: border-box; height: 34px; padding: 0 16px; border-radius: 8px; background: var(--accent, #6E62F0); color: #fff; font-size: 13px; font-weight: 700; cursor: pointer; }' +
      '.grs-url-go:hover { background: var(--accent-strong, #5B4FE0); }' +
      '.grs-url-go:focus-visible { outline: 2px solid var(--accent-strong, #5B4FE0); outline-offset: 2px; }' +
      '.grs-url-go[disabled] { opacity: .6; cursor: default; }' +
      '.grs-url-msg { flex: 1 1 100%; margin: 0; font-size: 12px; line-height: 1.6; color: var(--text-muted, #6b7280); }' +
      '.grs-url-msg.is-error { color: #c0392b; }' +
      '.grs-url-msg.is-ok { color: #1e8449; }' +
      '.grs-urlload.is-inline { margin: 0; }' +
      '.grs-urlload.is-inline .grs-url-toggle { display: none; }' +
      '.grs-urlload.is-inline .grs-url-form { margin-top: 0; }' +
      '.grs-urlload.is-inline .grs-url-msg { order: -1; }';
    document.head.appendChild(st);
  }

  var LINK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5"/></svg>';

  function build() {
    injectCss();
    root = document.createElement('div');
    root.className = 'grs-urlload';
    root.id = 'grsUrlLoad';
    root.innerHTML =
      '<button type="button" class="grs-url-toggle" id="grsDataUrl" aria-expanded="false" aria-controls="grsUrlForm">' + LINK_SVG + '<span>URLから読み込む</span></button>' +
      '<form class="grs-url-form" id="grsUrlForm" hidden novalidate>' +
        '<input type="url" id="grsUrlInput" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://docs.google.com/spreadsheets/d/…" aria-label="データのURL">' +
        '<button type="submit" class="grs-url-go">読み込む</button>' +
        '<p class="grs-url-msg" id="grsUrlMsg" role="status">Googleスプレッドシート（リンクを知っている全員が閲覧可）、GitHub の CSV、CSV・JSON のURLを貼ると読み込みます。</p>' +
      '</form>';
    var toggle = root.querySelector('.grs-url-toggle');
    var form = root.querySelector('form');
    var input = root.querySelector('input');
    var msg = root.querySelector('.grs-url-msg');
    var go = root.querySelector('.grs-url-go');
    var DEFAULT_MSG = msg.textContent;

    function setOpen(open) {
      form.hidden = !open;
      root.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) { input.focus(); }
    }
    function say(text, cls) {
      msg.textContent = text;
      msg.className = 'grs-url-msg' + (cls ? ' ' + cls : '');
    }
    toggle.addEventListener('click', function () { setOpen(form.hidden); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (go.disabled) return;
      go.disabled = true;
      say('読み込み中…');
      fetchTable(input.value).then(function (r) {
        try { feed(r.csv, r.name); } catch (e2) { throw e2; }
        if (typeof window.grsTrack === 'function') {
          window.grsTrack('tool_ui_click', { button_id: 'grsDataUrl_' + r.kind, button_label: 'URLから読み込む' });
        }
        say('読み込みました', 'is-ok');
        input.value = '';
        setTimeout(function () { if (msg.classList.contains('is-ok')) { say(DEFAULT_MSG); if (!root.classList.contains('is-inline')) setOpen(false); } }, 1200);
      }).catch(function (err) {
        say(messageOf(err), 'is-error');
      }).then(function () { go.disabled = false; });
    });
    return root;
  }

  // 置き場所：新しい編集画面は「ほかの入れ方」の行、旧画面はファイル欄の下。何度呼んでもよい（置き直すだけ）
  // opts.inline … タブの中に置く形。「URLから読み込む」のボタンは出さず、入力欄をいつも見せる
  function mount(target, opts) {
    // 新しい編集画面は #dataFile がまだ画面に付く前に呼んでくる（置き場所だけ渡される）ので、置き場所があれば存在を問わない
    if (!target && !document.getElementById('dataFile')) return null;
    if (!root) build();
    if (opts && opts.inline && target) {
      root.classList.add('is-inline');
      root.querySelector('form').hidden = false;
      if (root.parentNode !== target) target.appendChild(root);
      return root;
    }
    // 新しい編集画面は、まだ画面に付いていない「ほかの入れ方」の行を直接渡してくる
    var ways = target || document.querySelector('.grs-data-ways');
    if (ways) {
      if (root.parentNode !== ways) {
        var sample = document.getElementById('grsDataSample');
        ways.insertBefore(root, sample ? sample.nextSibling : null);
      }
    } else if (!root.parentNode) {
      var group = document.getElementById('dataFile').closest('.input-group');
      if (group && group.parentNode) group.parentNode.insertBefore(root, group.nextSibling);
    }
    return root;
  }

  window.GRSDataUrl = { mount: mount, fetchTable: fetchTable, resolve: resolve, tableFromJson: tableFromJson };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { mount(); });
  else mount();
})();
