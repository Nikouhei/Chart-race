/*
 * グラフ系ツール共通：カテゴリの凡例の置き場所（2026-12）
 * （バーチャートレース・線グラフレース・円グラフレースで共通）
 *
 * - 凡例はこれまでグラフの上に重ねて置くだけで、どの位置でもグラフに重なっていた。
 *   ここで凡例の高さを実際に測り、各ツールが「グラフの上下の余白」にその高さを足せるようにする
 * - 4隅の位置（右上・左上・右下・左下）は、簡易的に置くためのもの。
 *   上（top-*）はタイトルの下、下（bottom-*）は出典の上の「帯」に置く。
 *   左右（*-left / *-right）は帯の中での寄せで、右なら右揃え・左なら左揃えの凡例になる
 * - 4隅は置き始めの目安。位置を選び直すと、ずらした分（下の2つ）は 0 に戻る（各ツールの位置の change で）
 * - そこから「横にずらす(%)」「縦にずらす(%)」（#categoryLegendX / #categoryLegendY。キャンバスの幅・高さに対する%、右・下がプラス）で
 *   自由に動かせる。縦にずらした分は、グラフが押される（上の帯を下へずらすとグラフも下がる）。凡例はいつもグラフにくっついたまま
 * - 使い方：GRSLegendBand.place({ width, height, topEdge, bottomEdge, gap, leftEdge, rightEdge }) が { top, bottom }（足す高さ px）を返す。
 *   topEdge は「上端から凡例の上までの距離」、bottomEdge は「下端から凡例の下までの距離」（どちらも px）
 *   leftEdge / rightEdge は「グラフの左端・右端」の位置（左端は左から、右端は右からの距離 px）。左揃えの凡例はグラフの左端に、
 *   右揃えの凡例はグラフの右端に揃うので、グラフの位置（開始位置・終了位置など）を動かすと凡例もついていく。省略すると端から2%
 *   グラフの寸法があとで決まるツールは、place() のあとに align({ width, leftEdge, rightEdge }) で横位置だけ決め直せる
 * - 高さは凡例の中身・大きさ・向き・キャンバス幅が同じ間は使い回す（毎フレーム測らない）
 * - 帯は高さの 1/4 まで（縦に長い凡例が小さなグラフをつぶさないよう、それ以上は重ねる）
 */
(function () {
  'use strict';

  var SIDE = 0.02; // CSS の left / right: 2% と同じ
  var cache = { key: '', height: 0 };

  function offset(id) {
    var v = parseFloat((document.getElementById(id) || {}).value);
    return isFinite(v) ? Math.max(-100, Math.min(100, v)) : 0;
  }

  // 横：右揃えなら右端から、左揃えなら左端からの距離を決める（グラフの端に揃え、「ずらす」ぶんを足す）
  function horizontal(legend, atRight, o) {
    var dx = offset('categoryLegendX') / 100 * o.width;
    var side = o.width * SIDE;
    var left = Math.max(side, isFinite(o.leftEdge) ? o.leftEdge : side);
    var right = Math.max(side, isFinite(o.rightEdge) ? o.rightEdge : side);
    if (atRight) { legend.style.right = (right - dx) + 'px'; legend.style.left = 'auto'; }
    else { legend.style.left = (left + dx) + 'px'; legend.style.right = 'auto'; }
  }

  function align(o) {
    var legend = document.getElementById('categoryLegend');
    if (!legend || !legend.classList.contains('active')) return;
    var pos = legend.dataset.pos || 'top-right';
    horizontal(legend, pos.slice(-5) === 'right', o);
  }

  function place(o) {
    var legend = document.getElementById('categoryLegend');
    var none = { top: 0, bottom: 0 };
    if (!legend || !legend.classList.contains('active')) return none;
    var pos = legend.dataset.pos || 'top-right';
    var atTop = pos.indexOf('top') === 0;
    var atRight = pos.slice(-5) === 'right';
    var key = [legend.style.fontSize, legend.dataset.layout, legend.dataset.bg, legend.dataset.swatch,
      legend.childElementCount, legend.textContent.length, o.width].join('|');
    if (cache.key !== key) {
      // 位置の指定に左右されず高さを測る
      legend.style.top = 'auto';
      legend.style.bottom = 'auto';
      legend.style.left = '';
      legend.style.right = '';
      cache = { key: key, height: legend.offsetHeight };
    }
    var height = Math.min(cache.height, o.height * 0.25);
    var dx = offset('categoryLegendX') / 100 * o.width;
    var dy = offset('categoryLegendY') / 100 * o.height;

    horizontal(legend, atRight, o);
    // 縦：帯の位置を基準にずらす（ずらし始めても凡例が飛ばない）
    if (atTop) { legend.style.top = (o.topEdge + dy) + 'px'; legend.style.bottom = 'auto'; }
    else { legend.style.bottom = (o.bottomEdge - dy) + 'px'; legend.style.top = 'auto'; }

    // 縦にずらしたぶんも、グラフがよける（凡例は常にグラフの上／下にくっついたまま）。
    // t はグラフに近づく向きのずらし量。上の帯は下へ、下の帯は上へずらすと、グラフがその分だけ押される。
    // 端に寄せる向きにずらすと、その分だけ余白が減る。押される量は画面の高さの30%まで（それ以上は重ねる）
    var t = atTop ? dy : -dy;
    var reserve = Math.max(0, Math.min(o.height * 0.3, height + o.gap + t));
    return atTop ? { top: reserve, bottom: 0 } : { top: 0, bottom: reserve };
  }

  window.GRSLegendBand = { place: place, align: align };
})();
