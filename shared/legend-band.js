/*
 * グラフ系ツール共通：カテゴリの凡例を「上の帯」「下の帯」に置く（2026-12）
 * （バーチャートレース・線グラフレース・円グラフレースで共通）
 *
 * - 凡例はこれまでグラフの上に重ねて置くだけで、どの位置でもグラフに重なっていた。
 *   ここで凡例の高さを実際に測り、各ツールが「グラフの上下の余白」にその高さを足せるようにする
 * - 上（top-*）はタイトルの下、下（bottom-*）は出典の上。左右（*-left / *-right）は帯の中での寄せだけを表す
 * - 「自由（free）」は X・Y（キャンバスに対する%）で左上の角を指定。余白は確保しない
 * - 使い方：GRSLegendBand.place({ width, height, topEdge, bottomEdge, gap }) が { top, bottom }（足す高さ px）を返す。
 *   topEdge は「上端から凡例の上までの距離」、bottomEdge は「下端から凡例の下までの距離」（どちらも px）
 * - 高さは凡例の中身・大きさ・向き・キャンバス幅が同じ間は使い回す（毎フレーム測らない）
 * - 帯は高さの 1/4 まで（縦に長い凡例が小さなグラフをつぶさないよう、それ以上は重ねる）
 */
(function () {
  'use strict';

  var cache = { key: '', height: 0 };

  function place(o) {
    var legend = document.getElementById('categoryLegend');
    var none = { top: 0, bottom: 0 };
    if (!legend || !legend.classList.contains('active')) return none;
    var pos = legend.dataset.pos || 'top-right';
    // 「自由」：左上の角を X・Y（キャンバスに対する%）で指定する。余白は確保しない（置く場所は利用者の判断）
    if (pos === 'free') {
      var fx = parseFloat((document.getElementById('categoryLegendX') || {}).value);
      var fy = parseFloat((document.getElementById('categoryLegendY') || {}).value);
      legend.style.left = (isFinite(fx) ? fx : 2) + '%';
      legend.style.top = (isFinite(fy) ? fy : 10) + '%';
      legend.style.right = 'auto';
      legend.style.bottom = 'auto';
      return none;
    }
    legend.style.left = '';
    legend.style.right = '';
    var atTop = pos.indexOf('top') === 0;
    var key = [legend.style.fontSize, legend.dataset.layout, legend.dataset.bg, legend.dataset.swatch,
      legend.childElementCount, legend.textContent.length, o.width].join('|');
    if (cache.key !== key) {
      // 位置の指定に左右されず高さを測る
      legend.style.top = 'auto';
      legend.style.bottom = 'auto';
      cache = { key: key, height: legend.offsetHeight };
    }
    var height = Math.min(cache.height, o.height * 0.25);
    if (atTop) { legend.style.top = o.topEdge + 'px'; legend.style.bottom = 'auto'; }
    else { legend.style.bottom = o.bottomEdge + 'px'; legend.style.top = 'auto'; }
    return atTop ? { top: height + o.gap, bottom: 0 } : { top: 0, bottom: height + o.gap };
  }

  window.GRSLegendBand = { place: place };
})();
