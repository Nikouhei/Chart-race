/*
 * line-label-mode.mjs — 線グラフの「項目名の見せ方」を選べるようにする描画パッチ。
 *
 *   末端ラベル … 従来どおり線の先に名前・値を出す（右側にラベル分の余白を取る）
 *   凡例       … グラフ上部に「線見本＋名前」をまとめて出し、グラフは横幅いっぱい
 *   表示しない … 名前を出さず、グラフは横幅いっぱい
 *
 * regular-chart 本体には入れていない。本体に取り込んだら（seriesLabelMode が
 * 本体側に存在したら）ここは自動でスキップされる。
 */

export function applyLineLabelMode(html, replaceOnce) {
  if (html.includes('id="seriesLabelMode"')) {
    console.log('項目名の見せ方: 本体に取り込み済みのためスキップ');
    return html;
  }

  // 1. UI: 「末端ラベルを表示」チェックを 3択のセレクトに置き換える。
  //    旧チェックは保存データとの互換のため hidden で残す。
  html = replaceOnce(html,
`      <div class="checkbox-group">
        <input type="checkbox" id="showEndLabel" checked>
        <span>末端ラベル（国旗・名前・値）を表示</span>
      </div>`,
`      <div class="setting-row" style="margin-top:12px;">
        <div class="setting-field" style="flex:1 1 100%;">
          <span>項目名の表示</span>
          <select id="seriesLabelMode">
            <option value="label" selected>末端ラベル（線の先に名前・値）</option>
            <option value="legend">凡例（グラフ上部にまとめて表示）</option>
            <option value="none">表示しない</option>
          </select>
        </div>
      </div>
      <input type="checkbox" id="showEndLabel" checked hidden>`,
    'labelMode:ui');

  // 2. 保存・復元の対象に追加
  html = replaceOnce(html,
    `'lineDash', 'showEndLabel',`,
    `'lineDash', 'showEndLabel', 'seriesLabelMode',`,
    'labelMode:settingIds');

  // 3. 旧データ（showEndLabel だけを持つ保存データ）を読み込んだときは、そこから選択肢を決める
  html = replaceOnce(html,
`      syncAxisFixedMaxVisibility();`,
`      syncAxisFixedMaxVisibility();
      if (!Object.prototype.hasOwnProperty.call(settings, 'seriesLabelMode')
          && Object.prototype.hasOwnProperty.call(settings, 'showEndLabel')) {
        const modeEl = document.getElementById('seriesLabelMode');
        if (modeEl) modeEl.value = settings.showEndLabel ? 'label' : 'none';
      }`,
    'labelMode:compat');

  // 4. 描画設定に labelMode を追加（showEndLabel はここから導く）
  html = replaceOnce(html,
`        showEndLabel: document.getElementById('showEndLabel')?.checked !== false,`,
`        labelMode: getSeriesLabelMode(),
        showEndLabel: getSeriesLabelMode() === 'label',`,
    'labelMode:settings');

  // 5. 変更時に再描画（旧チェックも同期しておく）
  html = replaceOnce(html,
    `'lineDash', 'showEndLabel'].forEach`,
    `'lineDash', 'showEndLabel', 'seriesLabelMode'].forEach`,
    'labelMode:events');

  // 6. 余白計算: 末端ラベル以外では右の余白を取らない。凡例ならその高さぶん上を空ける。
  html = replaceOnce(html,
`      const margin = {
        top: height * 0.10,
        right: endLabelSpace,`,
`      const labelMode = getSeriesLabelMode();
      // 末端ラベルが無いときは、線の太さぶん＋見た目の余白だけ残してグラフを横いっぱいに使う
      const lineWidthForPad = getLineSettings().width;
      const plainRightPad = Math.max(16, width * 0.04, lineWidthForPad * 2);
      const legendLayout = labelMode === 'legend'
        ? layoutSeriesLegend(series, width, height, labelSettings)
        : null;
      const baseTop = height * 0.10;
      const margin = {
        top: legendLayout ? baseTop + legendLayout.height + legendLayout.gap : baseTop,
        right: labelMode === 'label' ? endLabelSpace : plainRightPad,`,
    'labelMode:margin');

  html = replaceOnce(html,
`        globalDomainMin
      };
      return chartMetrics;`,
`        globalDomainMin,
        legendLayout
      };
      return chartMetrics;`,
    'labelMode:metrics');

  // 7. 凡例のレイアウト計算と、選択値の取得（recomputeChartMetrics の直前に定義）
  html = replaceOnce(html,
`    function recomputeChartMetrics() {`,
`    function getSeriesLabelMode() {
      const value = document.getElementById('seriesLabelMode')?.value;
      if (value === 'legend' || value === 'none') return value;
      // セレクトが無い古い画面・保存データでは旧チェックに従う
      if (!document.getElementById('seriesLabelMode')) {
        return document.getElementById('showEndLabel')?.checked === false ? 'none' : 'label';
      }
      return 'label';
    }

    // 凡例: 「線見本＋名前」を横に並べ、入り切らなければ折り返す。
    // 高さを先に確定させて余白計算に使うため、描画ではなくレイアウトだけをここで求める。
    function layoutSeriesLegend(series, width, height, labelSettings) {
      const fontSize = Math.max(10, Math.round(labelSettings.fontSize * 0.85));
      const swatchW = Math.round(fontSize * 1.4);
      const gapInner = Math.round(fontSize * 0.45);
      const gapItem = Math.round(fontSize * 1.2);
      const rowH = Math.round(fontSize * 1.6);
      const sidePad = Math.max(16, width * 0.04);
      const maxRowWidth = Math.max(40, width - sidePad * 2);

      if (!layoutSeriesLegend.ctx) {
        layoutSeriesLegend.ctx = document.createElement('canvas').getContext('2d');
      }
      const ctx = layoutSeriesLegend.ctx;
      ctx.font = \`600 \${fontSize}px \${getLayoutAppearanceSettings().font}\`;

      const rows = [];
      let row = [];
      let rowWidth = 0;
      series.forEach(s => {
        const itemWidth = swatchW + gapInner + ctx.measureText(s.name).width;
        if (row.length && rowWidth + gapItem + itemWidth > maxRowWidth) {
          rows.push({ items: row, width: rowWidth });
          row = [];
          rowWidth = 0;
        }
        rowWidth = row.length ? rowWidth + gapItem + itemWidth : itemWidth;
        row.push({ key: s.key, name: s.name, width: itemWidth });
      });
      if (row.length) rows.push({ items: row, width: rowWidth });

      return {
        rows, fontSize, swatchW, gapInner, gapItem, rowH,
        top: height * 0.10,
        height: rows.length * rowH,
        gap: Math.round(fontSize * 0.9)
      };
    }

    function recomputeChartMetrics() {`,
    'labelMode:layout');

  // 8. 凡例の描画（系列を描き終えた直後）
  html = replaceOnce(html,
`      // --- 背景の年号表示を更新 ---`,
`      // --- 凡例（項目名をグラフ上部にまとめて表示）---
      if (lineSettings.labelMode === 'legend' && metrics.legendLayout) {
        const lg = metrics.legendLayout;
        const byKey = new Map(series.map(s => [s.key, s]));
        const legendGroup = svg.append("g").attr("class", "series-legend");
        const swatchStroke = Math.max(3, Math.min(lineSettings.width, lg.fontSize * 0.35));
        lg.rows.forEach((legendRow, rowIndex) => {
          let x = (layout.width - legendRow.width) / 2;
          const y = lg.top + rowIndex * lg.rowH + lg.rowH / 2;
          legendRow.items.forEach(item => {
            const s = byKey.get(item.key);
            const color = s ? getBarColor(s) : '#888888';
            legendGroup.append("line")
              .attr("x1", x).attr("x2", x + lg.swatchW)
              .attr("y1", y).attr("y2", y)
              .attr("stroke", color)
              .attr("stroke-width", swatchStroke)
              .attr("stroke-linecap", "round");
            legendGroup.append("text")
              .attr("x", x + lg.swatchW + lg.gapInner)
              .attr("y", y)
              .attr("dominant-baseline", "central")
              .style("font-size", lg.fontSize + "px")
              .style("font-weight", "600")
              .style("fill", layoutAppearance.textColor)
              .text(item.name);
            x += item.width + lg.gapItem;
          });
        });
      }

      // --- 背景の年号表示を更新 ---`,
    'labelMode:render');

  // 9. セレクト変更時に旧チェックを同期（保存データの互換用）
  html = replaceOnce(html,
`    document.getElementById('autoHeight').addEventListener('change', () => onLayoutSettingChange('autoHeight'));`,
`    document.getElementById('seriesLabelMode')?.addEventListener('change', event => {
      const legacy = document.getElementById('showEndLabel');
      if (legacy) legacy.checked = event.target.value === 'label';
    });
    document.getElementById('autoHeight').addEventListener('change', () => onLayoutSettingChange('autoHeight'));`,
    'labelMode:sync');

  return html;
}
