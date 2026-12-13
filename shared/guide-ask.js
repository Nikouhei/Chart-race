/*
 * 「AIに聞く」のコピー処理（使い方ガイドのページと、ツール画面の「ガイド」パネルで共通）
 *   設計: docs/ai-guide-design.md 第6章
 *
 * 使い方: コピー用のブロックに data-ask・data-doc（AI 資料の bundle id）・data-tool（ツール名）を付ける。
 *   中に .ask-btn[data-kind="text|url"]（コピーのボタン）・.ask-msg（結果の文）・.ask-fallback（textarea）を置く。
 *   .ask-mode[data-mode]（任意）には、前回選んだ方式に is-pref を付ける。
 *   text = 資料の全文＋前置き / url = 資料の URL＋前置き。URL は開いているサイトの origin から作る。
 *   選んだ方式は localStorage（grs-ask-mode）に覚える。初回は text。
 *   計測: ai_guide_copy { file_kind: 資料ID, via: text|url }（GA4 のカスタム項目を増やさないため、既存の項目を使う）
 */
(function () {
  var KEY = 'grs-ask-mode';
  function track(doc, kind) {
    if (typeof window.grsTrack === 'function') window.grsTrack('ai_guide_copy', { file_kind: doc, via: kind });
  }
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return Promise.reject(new Error('no clipboard'));
  }
  function init(box) {
    if (box.__askReady) return;
    box.__askReady = true;
    var doc = box.getAttribute('data-doc'), tool = box.getAttribute('data-tool');
    var msg = box.querySelector('.ask-msg'), fb = box.querySelector('.ask-fallback');
    var pref = 'text';
    try { var s = localStorage.getItem(KEY); if (s === 'url' || s === 'text') pref = s; } catch (e) {}
    function mark() {
      box.querySelectorAll('.ask-mode').forEach(function (m) { m.classList.toggle('is-pref', m.getAttribute('data-mode') === pref); });
      box.querySelectorAll('.ask-btn').forEach(function (b) { b.classList.toggle('is-pref', b.getAttribute('data-kind') === pref); });
    }
    function say(t, err) { if (!msg) return; msg.textContent = t; msg.classList.toggle('is-err', !!err); }
    var HEAD = '以下は GraphRace Studio（' + tool + '）の操作資料です。資料の先頭にある「この資料の使い方（AI へ）」の指示に従い、この資料だけを根拠に、私の質問に答えてください。';
    function done(kind) {
      say('コピーしました。AI の入力欄に貼り付けて、続けて質問を書いてください。');
      if (fb) fb.hidden = true;
      track(doc, kind);
    }
    function fallback(text, kind) {
      if (fb) { fb.value = text; fb.hidden = false; fb.focus(); fb.select(); }
      say('自動でコピーできませんでした。下の文章を選択してコピーしてください。', true);
      track(doc, kind);
    }
    mark();
    box.querySelectorAll('.ask-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var kind = btn.getAttribute('data-kind');
        pref = kind;
        try { localStorage.setItem(KEY, kind); } catch (e) {}
        mark(); say('');
        if (kind === 'url') {
          var t = HEAD + '\n資料: ' + location.origin + '/ai/knowledge/' + doc + '.md\n\n質問：';
          copy(t).then(function () { done('url'); }, function () { fallback(t, 'url'); });
          return;
        }
        say('資料を読み込んでいます…');
        fetch('/ai/knowledge/' + doc + '.md', { cache: 'no-cache' })
          .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
          .then(function (md) {
            var t = HEAD + '\n\n----- 資料ここから -----\n' + md + '\n----- 資料ここまで -----\n\n質問：';
            return copy(t).then(function () { done('text'); }, function () { fallback(t, 'text'); });
          })
          .catch(function () { say('資料を読み込めませんでした。時間をおいてもう一度お試しください。', true); });
      });
    });
  }
  function boot() { document.querySelectorAll('[data-ask]').forEach(init); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
