/* 縦横比ごとの文字の初期値と、合計値の自動配置（バーチャート・線グラフ・円グラフの画面で共通） */
(function () {
  'use strict';

  // 幅はどの縦横比も 720。横長は短い辺（高さ）が小さいので、短い辺に対する %（タイトル・年など）は大きめ、
  // px で指定する文字（項目名・目盛り）は小さめにして、見た目の大小関係をそろえる
  var TABLE = {
    '16:9': { titleSize: 7, sourceSize: 2.8, labelFontSize: 16, axisTextSize: 14, timeCounterSize: 16, totalCounterSize: 5, telopSize: 5 },
    '4:3':  { titleSize: 6, sourceSize: 2.4, labelFontSize: 19, axisTextSize: 15, timeCounterSize: 14, totalCounterSize: 4.5, telopSize: 4.5 },
    '1:1':  { titleSize: 5, sourceSize: 2, labelFontSize: 21, axisTextSize: 16, timeCounterSize: 12, totalCounterSize: 3.5, telopSize: 4 },
    '4:5':  { titleSize: 5, sourceSize: 2, labelFontSize: 22, axisTextSize: 18, timeCounterSize: 12, totalCounterSize: 3.5, telopSize: 4 },
    '3:4':  { titleSize: 5, sourceSize: 2, labelFontSize: 23, axisTextSize: 18, timeCounterSize: 12, totalCounterSize: 3.5, telopSize: 4 },
    '9:16': { titleSize: 5, sourceSize: 2, labelFontSize: 24, axisTextSize: 20, timeCounterSize: 12, totalCounterSize: 3.5, telopSize: 4 }
  };
  // 以前の初期値。このままの項目は、まだ触っていないとみなす
  var LEGACY = { titleSize: 5, sourceSize: 2, labelFontSize: 18, axisTextSize: 15, timeCounterSize: 12, totalCounterSize: 3.5, telopSize: 4 };

  // 円グラフの扇の中の文字（凡例は大きくすると1列になって逆に縮むので、比率では変えない）
  var PIE = {
    '16:9': { labelFontSize: 22 },
    '4:3':  { labelFontSize: 22 },
    '1:1':  { labelFontSize: 22 },
    '4:5':  { labelFontSize: 28 },
    '3:4':  { labelFontSize: 28 },
    '9:16': { labelFontSize: 30 }
  };
  var PIE_LEGACY = { labelFontSize: 22 };

  function $(id) { return document.getElementById(id); }

  // キャンバスの大きさから縦横比の名前を返す（以前のカスタムサイズは null）
  function ratioOf(width, height) {
    return Object.keys(TABLE).filter(function (name) {
      var parts = name.split(':');
      return +width === 720 && Math.abs(+height - Math.round(720 * parts[1] / parts[0])) <= 1;
    })[0] || null;
  }

  // 縦横比を切り替えたとき、初期値のままの項目だけ、切り替え先の初期値にする
  function apply(from, to, keys, kind) {
    if (!TABLE[to]) return;
    keys.forEach(function (key) {
      var input = $(key);
      if (!input) return;
      var value = parseFloat(input.value);
      var own = kind === 'pie' && PIE[to][key] != null;
      var table = own ? PIE : TABLE;
      var legacy = own ? PIE_LEGACY[key] : LEGACY[key];
      // HTMLの初期値のまま（サンプルを読み込んだ直後など）も、触っていないとみなす
      if (value === legacy || value === parseFloat(input.defaultValue) || (table[from] && value === table[from][key])) input.value = table[to][key];
    });
  }

  // 合計値の位置が初期値のままなら、年のすぐ上（年が上半分にあるときは下）に右端をそろえて置く
  function placeTotal(canvasHeight) {
    var year = $('yearDisplay'), total = $('totalDisplay');
    if (!year || !total) return;
    delete total.dataset.anchorY;
    var x = +$('totalCounterX').value, y = +$('totalCounterY').value;
    if (y !== 89 || (x !== 95 && x !== 98)) return;
    if (!$('showTimeCounter').checked || !$('showTotalCounter').checked) return;
    var yearSize = parseFloat(year.style.fontSize);
    var yearY = parseFloat(year.style.top) / 100;
    var yearX = parseFloat(year.style.left);
    var height = parseFloat(total.style.fontSize) * 1.2;
    var yearTop = canvasHeight * yearY - yearSize * yearY;
    // 数字の字面は行の上下より少し内側なので、そのぶん詰める
    var top = yearY >= 0.5 ? yearTop + yearSize * 0.08 - height : yearTop + yearSize * 0.92;
    total.style.left = year.style.left;
    total.style.top = (top / canvasHeight * 100) + '%';
    total.style.textAlign = year.style.textAlign || (yearX > 66 ? 'right' : (yearX < 34 ? 'left' : 'center'));
    total.style.transform = 'translate(' + (-yearX) + '%, 0)';
    total.dataset.anchorY = '0';
  }

  window.GRSRatioDefaults = { table: TABLE, pieTable: PIE, ratioOf: ratioOf, apply: apply, placeTotal: placeTotal };
})();
