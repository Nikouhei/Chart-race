/*
 * GraphRace Studio — 貼り付け・読み込みデータの自動整形（ルールベース。外部には何も送らない）
 *
 * window.GRSDataCleanup
 *   .parseNumber(value)            … 「¥5,000」「１２３」「3.2億」「(1,234)」「1.2M」「45%」なども数値にする。読めなければ null
 *   .cleanTable(rows, opts)        … 値の列のセルを数値に書き直し、合計行を外す。何を直したかを返す
 *   .describe(report)              … 直した内容を1行の文にする（日本語。英語は i18n 辞書で置き換わる）
 *
 * 読み込んだ後のセルは「1234」のような素の数値の文字列になる。
 */
(function () {
  'use strict';

  const KANJI_UNITS = { '千': 1e3, '万': 1e4, '億': 1e8, '兆': 1e12 };
  const NUM_RE = /(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\.\d+)([千万億兆])?/y;
  const CURRENCY_RE = /^(?:[¥$€£₩₹]|US\$|円)/;
  const TOTAL_LABEL_RE = /^(?:合計|総計|小計|計|総数|総額|全体|全国|全世界|世界計|世界全体|total|grand\s*total|sub\s*total|sum|all|world)$/i;

  // 浮動小数の誤差（3.2 * 1e8 = 320000000.00000006）を落とす
  function tidy(number) {
    return Number(number.toPrecision(15));
  }

  // 数値に読み、どんな直しをしたかも返す。読めなければ null
  function analyze(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? { value, kinds: [] } : null;
    const raw = String(value ?? '').trim();
    if (raw === '') return null;

    const kinds = [];
    let text = raw.normalize('NFKC');
    if (text !== raw) kinds.push('fullwidth');

    let negative = false;
    if (/^\(.*\)$/.test(text)) { // 会計の書き方：(1,234) = -1234
      negative = true;
      text = text.slice(1, -1).trim();
      kinds.push('paren');
    }
    text = text
      .replace(/[−‒–—―﹣]/g, '-')
      .replace(/[\s,_]/g, '');

    let sign = 1;
    if (/^[+-]/.test(text)) {
      if (text[0] === '-') sign = -1;
      text = text.slice(1);
    }
    if (CURRENCY_RE.test(text)) {
      text = text.replace(CURRENCY_RE, '');
      kinds.push('currency');
    }
    if (!negative && sign === 1 && text[0] === '-') { // 「¥-500」
      sign = -1;
      text = text.slice(1);
    }

    // 「3億2000万」のように 数字＋漢数字の単位 が続く形をまとめて読む
    let total = 0;
    let pos = 0;
    let matched = false;
    let usedKanji = false;
    for (;;) {
      NUM_RE.lastIndex = pos;
      const m = NUM_RE.exec(text);
      if (!m) break;
      matched = true;
      const number = parseFloat(m[1]);
      pos = NUM_RE.lastIndex;
      if (m[2]) {
        total += number * KANJI_UNITS[m[2]];
        usedKanji = true;
      } else {
        total += number;
        break;
      }
    }
    if (!matched) return null;
    if (usedKanji) kinds.push('unit');

    let rest = text.slice(pos);
    if (!usedKanji) { // 英語圏の書き方：1.2k / 3M / 1.4B / 2bn（「5m」はメートルかもしれないので読まない）
      const suffix = rest.match(/^(k|K|M|mn|B|bn)(?![A-Za-z])/);
      if (suffix) {
        const mult = { k: 1e3, K: 1e3, M: 1e6, mn: 1e6, B: 1e9, bn: 1e9 }[suffix[1]];
        total *= mult;
        rest = rest.slice(suffix[1].length);
        kinds.push('unit');
      }
    }
    if (rest !== '') kinds.push('suffix'); // 「45%」「1234人」などの後ろの文字は外す

    const result = tidy(total * sign * (negative ? -1 : 1));
    return Number.isFinite(result) ? { value: result, kinds } : null;
  }

  function parseNumber(value) {
    const result = analyze(value);
    return result ? result.value : null;
  }

  /**
   * rows: 行オブジェクトの配列（rows[0] は見出し行＝年など。値は rows[1] 以降）
   * opts.valueColumns: 値の列（列名の配列）
   * opts.labelColumn:  項目名の列（合計行の判定に使う）
   * opts.keepTotals:   true なら合計行を外さない
   * 戻り値: { rows（合計行を除いた新しい配列）, report }
   */
  function cleanTable(rows, { valueColumns = [], labelColumn = 'A', keepTotals = false } = {}) {
    const counts = { fullwidth: 0, currency: 0, unit: 0, paren: 0, suffix: 0 };
    let changedCells = 0;

    rows.slice(1).forEach(row => {
      valueColumns.forEach(column => {
        const cell = row[column];
        const text = String(cell ?? '').trim();
        if (text === '') return;
        const result = analyze(text);
        if (!result) return;
        const next = String(result.value);
        if (next === text) return;
        // 「1.50」→「1.5」のような書式だけの違いは直したことにしない（小数の桁数の判定に使うため残す）
        if (result.kinds.length === 0) return;
        row[column] = next;
        changedCells += 1;
        result.kinds.forEach(kind => { counts[kind] += 1; });
      });
    });

    // 合計行：項目名が「合計」「全国」「World」などで、ほとんどの期間で一番大きい行
    const removedTotals = [];
    let kept = rows;
    if (!keepTotals && rows.length > 3) {
      const body = rows.slice(1);
      const totalRows = body.filter(row => {
        if (!TOTAL_LABEL_RE.test(String(row[labelColumn] ?? '').normalize('NFKC').trim())) return false;
        let largest = 0;
        let compared = 0;
        valueColumns.forEach(column => {
          const own = parseNumber(row[column]);
          if (own === null) return;
          const others = body.filter(r => r !== row).map(r => parseNumber(r[column])).filter(v => v !== null);
          if (!others.length) return;
          compared += 1;
          if (own >= Math.max(...others)) largest += 1;
        });
        return compared > 0 && largest / compared >= 0.8;
      });
      if (totalRows.length && totalRows.length < body.length - 1) {
        totalRows.forEach(row => removedTotals.push(String(row[labelColumn] ?? '').trim()));
        kept = rows.filter(row => !totalRows.includes(row));
      }
    }

    return { rows: kept, report: { changedCells, counts, removedTotals } };
  }

  function describe(report) {
    if (!report) return '';
    const parts = [];
    const { counts = {}, removedTotals = [] } = report;
    if (counts.fullwidth) parts.push('全角の数字を半角に');
    if (counts.currency) parts.push('通貨記号を除去');
    if (counts.unit) parts.push('「万・億」などの単位を数値に');
    if (counts.paren) parts.push('(1,234) をマイナスに');
    if (counts.suffix) parts.push('数字の後ろの文字（%・人など）を除去');
    let text = '';
    if (report.roles) {
      text += `列の設定を中身に合わせました: カテゴリ列${report.roles.useCategory ? 'あり' : 'なし'}・画像列${report.roles.useImage ? 'あり' : 'なし'}`;
    }
    if (report.changedCells) {
      if (text) text += ' / ';
      text += `自動で整えた数値: ${report.changedCells}セル（${parts.join('、')}）`;
    }
    if (removedTotals.length) {
      if (text) text += ' / ';
      text += `合計の行を外しました: ${removedTotals.join('、')}`;
    }
    return text;
  }

  // 列の中身から「カテゴリ列・画像列があるか」を推定する（B列・C列を見る）
  // table: 値の配列の配列（table[0] は見出し）。分からなければ null
  function classifyColumn(table, index) {
    const cells = table.slice(1).map(row => String(row[index] ?? '').trim()).filter(Boolean);
    if (!cells.length) return 'empty';
    const ratio = test => cells.filter(test).length / cells.length;
    if (ratio(v => /^(https?:\/\/|data:image\/|\/)/i.test(v)) >= 0.6) return 'url';
    if (ratio(v => parseNumber(v) !== null) >= 0.6) return 'number';
    return 'text';
  }
  function detectColumnRoles(table) {
    if (!Array.isArray(table) || table.length < 2) return null;
    const b = classifyColumn(table, 1);
    const c = classifyColumn(table, 2);
    if (b === 'url') return { useCategory: false, useImage: true };
    if (b === 'text') return { useCategory: true, useImage: c === 'url' || c === 'empty' };
    if (b === 'number') return { useCategory: false, useImage: false };
    return null; // B列が空：画像列（空欄）として今の設定のまま
  }

  window.GRSDataCleanup = { parseNumber, analyze, cleanTable, describe, detectColumnRoles, isTotalLabel: label => TOTAL_LABEL_RE.test(String(label ?? '').normalize('NFKC').trim()) };
})();
