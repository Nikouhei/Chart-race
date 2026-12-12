/*
 * patch.mjs — 汎用ツールから株価レースの2ページを生成する。
 *
 *   regular-chart/app/index.html  ─→ stock-race/app/index.html      （線グラフ）
 *   bar-chart-race/app/index.html ─→ stock-race/app-bar/index.html  （バーチャート）
 *
 * LP は /stock-race/ に置く想定（未作成）。
 *
 * 元ファイルは変更せず、株価パネルの CSS / HTML / JS などを差し込むだけ。
 * 描画などの修正は汎用ツール側に入れ、このスクリプトを再実行すれば両方に反映される。
 * `npm run build` の最初にも自動で実行される（build/build.js）。
 *
 * 株価ページどうしだけを行き来させるため、ツール一覧（window.CHART_TOOLS）は
 * 生成したページの中だけで差し替える。shared/registry.js やサイトのトップには何も足さない。
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyLineLabelMode } from './line-label-mode.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');

// 株価レースの中で切り替えられるビュー。label はツール内の切替ボタン・プルダウンの表示名
const TARGETS = [
  {
    view: 'line',
    id: 'stock-race-line',
    label: '線グラフ',
    hostId: 'regular-chart',
    src: 'regular-chart/app/index.html',
    out: 'stock-race/app/index.html',
    path: '../app/'
  },
  {
    view: 'bar',
    id: 'stock-race-bar',
    label: 'バーチャート',
    hostId: 'bar-chart-race',
    src: 'bar-chart-race/app/index.html',
    out: 'stock-race/app-bar/index.html',
    path: '../app-bar/'
  }
];

const panelCss = readFileSync(resolve(here, 'panel.css'), 'utf8');
const panelHtml = readFileSync(resolve(here, 'panel.html'), 'utf8');
const panelJs = readFileSync(resolve(here, 'panel.js'), 'utf8');
const uiCss = readFileSync(resolve(here, 'stock-ui.css'), 'utf8');
const uiJs = readFileSync(resolve(here, 'stock-ui.js'), 'utf8');

// stock-ui.js が参照する汎用ツールのID。H(…)=両方 / HL(…)=線グラフ / HB(…)=バーチャート
const uiIds = kind => [...uiJs.matchAll(new RegExp(`\\b${kind}\\('([A-Za-z0-9_-]+)'\\)`, 'g'))].map(m => m[1]);
const UI_IDS = { line: [...uiIds('H'), ...uiIds('HL')], bar: [...uiIds('H'), ...uiIds('HB')] };

function replaceOnce(haystack, needle, replacement, label) {
  const index = haystack.indexOf(needle);
  if (index === -1) throw new Error(`差し込み位置が見つかりません: ${label}`);
  if (haystack.indexOf(needle, index + needle.length) !== -1) {
    throw new Error(`差し込み位置が複数あります: ${label}`);
  }
  return haystack.slice(0, index) + replacement + haystack.slice(index + needle.length);
}

function build(target) {
  let html = readFileSync(resolve(root, target.src), 'utf8');
  const tag = `[${target.view}]`;

  // 1. CSS（</style> の直前）
  html = replaceOnce(html, '\n  </style>', `\n${panelCss}${uiCss}  </style>`, `${tag} style`);

  // 0. 株価レースUIが動かす汎用ツールの要素が、すべてそろっているか（ID変更・削除の検知）
  const missing = [...new Set(UI_IDS[target.view])].filter(id => !html.includes(`id="${id}"`));
  if (missing.length) {
    throw new Error(`${tag} 株価レースUIが使う要素が ${target.src} に見つかりません: ${missing.join(', ')}\n` +
      '→ 汎用ツール側でIDを変えた・消した場合は stock-race/_inject/stock-ui.js を合わせてください');
  }

  // 2. パネル HTML（データタブの先頭）
  const dataTabAnchor = '<div id="dataTab" class="tab-panel">';
  html = replaceOnce(html, dataTabAnchor, `${dataTabAnchor}\n${panelHtml}`, `${tag} dataTab`);

  // 3. パネル JS（末尾 </script> の直前＝全関数が定義済みの位置）
  html = replaceOnce(html, '\n  </script>\n</body>', `\n${panelJs}\n${uiJs}\n  </script>\n</body>`, `${tag} script`);

  // 4. ツール一覧を株価ページだけに差し替える（registry.js の直後で上書き）
  const tools = TARGETS.map(t => ({ id: t.id, label: `株価レース（${t.label}）`, path: t.path, view: t.view }));
  html = replaceOnce(html,
    '<script src="../../shared/registry.js"></script>',
    `<script src="../../shared/registry.js"></script>
  <script>
    // 株価レース専用: 切り替え先は株価レースの線グラフ／バーチャートだけ（汎用ツールへは出さない）
    window.CHART_TOOLS = ${JSON.stringify(tools)};
    window.STOCK_RACE_VIEW = ${JSON.stringify(target.view)};
    window.STOCK_RACE_TOOL_ID = ${JSON.stringify(target.id)};
  </script>`,
    `${tag} toolList`);
  html = replaceOnce(html,
    `window.populateChartToolSwitcher(switcher, '${target.hostId}');`,
    `window.populateChartToolSwitcher(switcher, '${target.id}');`,
    `${tag} switcherCurrent`);
  html = replaceOnce(html,
    `if (targetId === '${target.hostId}') return;`,
    `if (targetId === '${target.id}') return;`,
    `${tag} switcherSelf`);

  // 5. 線グラフだけの描画調整
  if (target.view === 'line') {
    // Y軸が動的なとき、開始直後にレンジが潰れて線が跳ねるのを防ぐ（本体取り込み済みならスキップ）
    if (!html.includes('DYNAMIC_MIN_SPAN_RATIO')) {
      throw new Error(`${tag} Y軸レンジ下限が本体に見当たりません（regular-chart を確認してください）`);
    }
    // 項目名の見せ方（本体取り込み済みなら自動でスキップされる）
    html = applyLineLabelMode(html, replaceOnce);
  }

  // 6. 株価レース用の初期値（軸を読みやすく・動画の長さ30秒）
  //    本体側ですでに同じ値になっていればスキップ
  const defaults = [
    ['<input type="color" id="axisTextColor" value="#999999">', '<input type="color" id="axisTextColor" value="#4f4f4f">'],
    ['<input type="number" id="axisTextSize" value="11" min="1" max="80">', '<input type="number" id="axisTextSize" value="16" min="1" max="80">'],
    ['<input type="color" id="axisLineColor" value="#d2d2d2">', '<input type="color" id="axisLineColor" value="#a6a6a6">'],
    ['<option value="auto" selected>自動（1期間 1.2秒）</option>', '<option value="auto">自動（1期間 1.2秒）</option>'],
    ['<option value="30">30秒</option>', '<option value="30" selected>30秒</option>']
  ];
  for (const [from, to] of defaults) {
    if (!html.includes(from) && html.includes(to)) continue;
    html = replaceOnce(html, from, to, `${tag} default:${from.slice(0, 40)}`);
  }

  // 7. ページのメタ情報（検証中は検索に出さない）
  html = html.replace(/<title>[^<]*<\/title>/, `<title>株価レース（${target.label}）｜検証用</title>`);
  html = html.replace(/<meta name="description" content="[^"]*">/,
    '<meta name="description" content="銘柄と期間を選ぶだけで、株価の推移をレース動画にできる検証用ツール。">');
  html = html.replace(/<meta property="og:title" content="[^"]*">/,
    `<meta property="og:title" content="株価レース（${target.label}）｜検証用">`);
  html = html.replace(/<meta property="og:description" content="[^"]*">/,
    '<meta property="og:description" content="銘柄と期間を選ぶだけで株価の推移をレース動画にできる検証用ツール。">');
  // canonical は外し、robots は1つだけ（noindex, nofollow）にする
  html = html.replace(/\s*<link rel="canonical" href="[^"]*">/, '');
  html = html.replace(/\s*<meta name="robots" content="[^"]*">/g, '');
  html = replaceOnce(html, '<meta charset="UTF-8">', '<meta charset="UTF-8">\n  <meta name="robots" content="noindex, nofollow">', `${tag} robots`);

  // 8. 初期メッセージ
  html = html.replace(
    '準備中... CSV または Excel ファイルを選択してください。',
    '「データ」タブで銘柄と期間を選ぶと、株価の推移を読み込みます。'
  );

  const out = resolve(root, target.out);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html, 'utf8');
  console.log(`生成しました: ${target.out} (${html.length.toLocaleString()} 文字)`);
}

for (const target of TARGETS) build(target);
