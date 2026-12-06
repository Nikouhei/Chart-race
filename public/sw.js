/*
 * GraphRace Studio の Service Worker（PWA としてホーム画面・デスクトップに追加できるようにするためだけのもの）
 *
 * - ページやファイルをキャッシュしない（fetch を扱わない）。いつも通りネットから読むので、
 *   /shared/*.js の ?v= による更新や preview / 本番の切り替えに影響しない。
 * - オフラインで使えるようにする場合は、ここに fetch の処理を足す（キャッシュの更新方法を決めてから）。
 */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (event) { event.waitUntil(self.clients.claim()); });
