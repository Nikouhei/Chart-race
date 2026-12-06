/*
 * PWA（ホーム画面・デスクトップに追加）の準備。全ページで読み込む。
 *
 * - /sw.js を登録する（キャッシュはしない。中身は public/sw.js）
 * - ツール画面（URL は言語で分けず ?lang=en で切り替え）では、英語表示のとき manifest を英語版に差し替える
 * - 計測：アプリとして追加された → pwa_install、アプリとして開かれた（standalone 表示）→ pwa_launch（タブ1つにつき1回）
 */
(function () {
  'use strict';

  function track(name) {
    try { if (window.grsTrack) window.grsTrack(name, {}); } catch (e) {}
  }

  // 英語表示なら英語の manifest（ホーム画面の名前・開くページが英語になる）
  try {
    var lang = (window.I18N && window.I18N.getLocale) ? window.I18N.getLocale() : (new URLSearchParams(location.search).get('lang') || '');
    var link = document.querySelector('link[rel="manifest"]');
    if (link && lang === 'en' && link.getAttribute('href') === '/manifest.webmanifest') link.setAttribute('href', '/en/manifest.webmanifest');
  } catch (e) {}

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', function () {
      try { navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () {}); } catch (e) {}
    });
  }

  window.addEventListener('appinstalled', function () { track('pwa_install'); });

  try {
    var standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
    if (standalone && !sessionStorage.getItem('grsPwaLaunch')) {
      sessionStorage.setItem('grsPwaLaunch', '1');
      // analytics.js（defer）の準備を待つ
      window.addEventListener('load', function () { setTimeout(function () { track('pwa_launch'); }, 500); });
    }
  } catch (e) {}
})();
