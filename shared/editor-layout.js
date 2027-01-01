/*
 * 新しい編集画面のレイアウト（第4弾：L2 縦ステップ列＋L3 全ツール共通の枠）
 *
 * 2026-12 から標準（既定で有効）。不具合時の逃げ道として ?layout=old で旧画面に戻せる
 * （同じタブの中では sessionStorage で覚える。?layout=new で標準に戻る）。
 * 既存の設定パネルの部品（input・select など）を作り直さず、そのまま「ステップ」ごとのパネルへ移す。
 * 部品のイベント・保存データ・計測はそのまま動く。
 *
 * 構成：
 *   上部バー … ロゴ・ツール切り替え・縦横比・元に戻す／やり直す・最後の場面を画像に・動画を保存
 *   左       … 縦のステップ列（データ・グラフ・レイアウト・色・装飾・モーション・音、下に「保存」）
 *   その右   … 選んだステップの設定パネル（幅は今までどおり変えられる）
 *   中央     … プレビュー＋再生バー（倍速）
 *   スマホ   … 上にプレビュー、下に6つのタブ、設定は下から引き出す
 *
 * 使い方（ツール側。GRSEditorToolbar.init のあとで呼ぶ）：
 *   GRSEditorLayout.init({
 *     toolbar,                         // GRSEditorToolbar.init の戻り値の element
 *     switchTab: switchPanelTab,       // 既存のタブ切替（表を中央に開く／閉じるのに使う）
 *     lockMirror: ['categoryLegendControls'],  // 元の枠のグレーアウトを、移した部品にも写す
 *     steps: { chart: [section...], layout: [...], style: [...], motion: [...], audio: [...] }
 *   });
 *   section = { title: '見出し', items: [item...] }
 *   item    = 'inputのid'            … その部品の .setting-field／.checkbox-group などを丸ごと移す
 *           | '#セレクタ'             … その要素をそのまま移す
 *           | { section: 'inputのid' } … その部品がある折りたたみの中身を全部移す
 *           | { link: 'style', text: '…' } … 別ステップへのリンク
 */
(function () {
  'use strict';
  if (window.GRSEditorLayout) return;

  const KEY = 'grs-layout';
  const STEP_KEY = 'grs-layout-step';
  let enabled = true;
  try {
    const p = new URLSearchParams(location.search).get('layout');
    if (p === 'old') sessionStorage.setItem(KEY, 'old');
    else if (p === 'new') sessionStorage.removeItem(KEY);
    enabled = sessionStorage.getItem(KEY) !== 'old';
  } catch (e) {
    enabled = !/[?&]layout=old\b/.test(location.search);
  }

  const isEnglish = () => !!(window.I18N && window.I18N.isDefault && !window.I18N.isDefault());

  const MOBILE = '(max-width: 900px)';
  const isMobile = () => window.matchMedia(MOBILE).matches;

  const ICON = {
    data: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>',
    chart: '<path d="M4 20V11M10 20V5M16 20v-6M3 20h18"/>',
    sparkle: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 16v4M17 18h4"/>',
    type: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><path d="M13.5 17.25h7.5M17.25 13.5V21"/>',
    elements: '<path d="M4 20V12M10 20V6M16 20v-8M3 20h18"/><circle cx="16" cy="6" r="2.2"/><path d="M17.6 7.6 20 10"/>',
    text: '<path d="M5 6V4.5h14V6M12 4.5V19.5M9 19.5h6"/>',
    canvas: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 16l3.5-4 3 3 2-2.5L19 16"/>',
    layout: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M10 9v12"/>',
    style: '<path d="M12 3a9 9 0 1 0 0 18c1 0 1.6-.7 1.6-1.6 0-.4-.2-.8-.4-1.1-.3-.3-.5-.7-.5-1.2 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5C21 6.4 17 3 12 3z"/><circle cx="7.5" cy="11.5" r="1"/><circle cx="10" cy="7.5" r="1"/><circle cx="15" cy="8" r="1"/>',
    motion: '<path d="M3 7h6M3 12h9M3 17h6"/><path d="m14 7 7 5-7 5z"/>',
    audio: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
    save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>',
    upload: '<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
    table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16M15 4v16"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    next: '<path d="m9 6 6 6-6 6"/>'
  };
  const svg = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`;

  const STEPS = [
    { key: 'data', label: 'データ', desc: '表を読み込む・確かめる' },
    { key: 'type', label: '種類', desc: 'グラフの種類と見せ方' },
    { key: 'elements', label: 'グラフ要素', desc: 'グラフの中の部品（形・色・ラベル・画像・軸）' },
    { key: 'text', label: 'テキスト', desc: 'グラフの外の表示（タイトル・期間・合計値・凡例）' },
    { key: 'canvas', label: 'キャンバス', desc: '画面のサイズ・背景・全体の文字' },
    { key: 'motion', label: 'モーション', desc: '動画の長さ・動き方' },
    { key: 'audio', label: '音', desc: 'BGM' }
  ];
  const SAVE_STEP = { key: 'save', label: '保存データ', desc: '保存済みデータ・バックアップ' };
  // カードを折りたたみにするステップ（開くのは1枚だけ）
  const COLLAPSIBLE = ['elements', 'text', 'canvas'];

  // グラフの種類カード（一覧はツール切り替えの選択肢から作る。ここは見本の絵と一言だけ）
  const CHART_INFO = {
    'bar-chart-race': {
      desc: '順位の入れ替わりを棒で見せる',
      art: '<svg viewBox="0 0 48 34" aria-hidden="true"><rect x="2" y="3" width="40" height="7" rx="1.5" fill="#7F77DD"/><rect x="2" y="13.5" width="29" height="7" rx="1.5" fill="#1D9E75"/><rect x="2" y="24" width="19" height="7" rx="1.5" fill="#D85A30"/></svg>'
    },
    'regular-chart': {
      desc: '推移を線で追いかける',
      art: '<svg viewBox="0 0 48 34" aria-hidden="true"><path d="M3 29 L14 22 L24 24 L34 12 L45 6" fill="none" stroke="#7F77DD" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 31 L14 27 L24 18 L34 20 L45 15" fill="none" stroke="#1D9E75" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    },
    'pie-chart-race': {
      desc: '割合（シェア）の変化を見せる',
      art: '<svg viewBox="0 0 40 40" aria-hidden="true"><g transform="rotate(-90 20 20)"><circle cx="20" cy="20" r="14" fill="none" stroke="#7F77DD" stroke-width="8" stroke-dasharray="40 88"/><circle cx="20" cy="20" r="14" fill="none" stroke="#1D9E75" stroke-width="8" stroke-dasharray="27 88" stroke-dashoffset="-40"/><circle cx="20" cy="20" r="14" fill="none" stroke="#D85A30" stroke-width="8" stroke-dasharray="21 88" stroke-dashoffset="-67"/></g></svg>'
    }
  };
  // 見せ方の2択（バーチャート：データスコア／ランキング、円グラフ：円／ドーナツ）。
  // バーは棒の長さがどちらも数値で、違うのは項目名・数値・順位の置き方
  const STYLE_INFO = {
    pie: {
      desc: '中まで塗りつぶした円',
      art: '<svg viewBox="0 0 120 36" aria-hidden="true"><g transform="rotate(-90 60 18)"><circle cx="60" cy="18" r="8" fill="none" stroke="#7F77DD" stroke-width="16" stroke-dasharray="22 50.3"/><circle cx="60" cy="18" r="8" fill="none" stroke="#1D9E75" stroke-width="16" stroke-dasharray="15 50.3" stroke-dashoffset="-22"/><circle cx="60" cy="18" r="8" fill="none" stroke="#D85A30" stroke-width="16" stroke-dasharray="13.3 50.3" stroke-dashoffset="-37"/></g></svg>'
    },
    donut: {
      desc: '真ん中に穴。期間や合計を中に出せる',
      art: '<svg viewBox="0 0 120 36" aria-hidden="true"><g transform="rotate(-90 60 18)"><circle cx="60" cy="18" r="12" fill="none" stroke="#7F77DD" stroke-width="7" stroke-dasharray="33 75.4"/><circle cx="60" cy="18" r="12" fill="none" stroke="#1D9E75" stroke-width="7" stroke-dasharray="23 75.4" stroke-dashoffset="-33"/><circle cx="60" cy="18" r="12" fill="none" stroke="#D85A30" stroke-width="7" stroke-dasharray="19.4 75.4" stroke-dashoffset="-56"/></g></svg>'
    },
    score: {
      desc: '左に項目名、棒の右に数値',
      art: '<svg viewBox="0 0 120 36" aria-hidden="true"><text x="2" y="9" font-size="7" fill="#5F5E5A">日本</text><rect x="22" y="3" width="70" height="7" rx="1.5" fill="#7F77DD"/><text x="96" y="9" font-size="7" fill="#3C3489">120</text><text x="2" y="21" font-size="7" fill="#5F5E5A">米国</text><rect x="22" y="15" width="48" height="7" rx="1.5" fill="#AFA9EC"/><text x="74" y="21" font-size="7" fill="#3C3489">80</text><text x="2" y="33" font-size="7" fill="#5F5E5A">中国</text><rect x="22" y="27" width="28" height="7" rx="1.5" fill="#CECBF6"/><text x="54" y="33" font-size="7" fill="#3C3489">45</text></svg>'
    },
    ranking: {
      desc: '左に順位、棒の右に項目名・中に数値',
      art: '<svg viewBox="0 0 120 36" aria-hidden="true"><text x="2" y="9" font-size="7" fill="#5F5E5A">1位</text><rect x="16" y="3" width="70" height="7" rx="1.5" fill="#7F77DD"/><text x="80" y="9" font-size="6" fill="#fff" text-anchor="end">120</text><text x="90" y="9" font-size="7" fill="#3C3489">日本</text><text x="2" y="21" font-size="7" fill="#5F5E5A">2位</text><rect x="16" y="15" width="48" height="7" rx="1.5" fill="#AFA9EC"/><text x="58" y="21" font-size="6" fill="#fff" text-anchor="end">80</text><text x="68" y="21" font-size="7" fill="#3C3489">米国</text><text x="2" y="33" font-size="7" fill="#5F5E5A">3位</text><rect x="16" y="27" width="28" height="7" rx="1.5" fill="#CECBF6"/><text x="40" y="33" font-size="6" fill="#3C3489" text-anchor="end">45</text><text x="48" y="33" font-size="7" fill="#3C3489">中国</text></svg>'
    }
  };

  const CSS = `
    html.grs-layout-pending body { visibility: hidden; }

    html.grs-layout-new .control-panel > .panel-header,
    html.grs-layout-new .control-panel > .panel-tabs,
    html.grs-layout-new #settingsTab { display: none !important; }
    html.grs-layout-new #dataTab { display: block !important; }
    html.grs-layout-new .preview-area .grs-toolbar { position: absolute; }
    /* オン／オフなどの切り替えボタンは、横に並ぶセレクト（高さ40px）と高さをそろえる */
    html.grs-layout-new .segmented-control { box-sizing: border-box; height: 40px; min-height: 40px; }
    html.grs-layout-new .segmented-control button { padding-top: 0; padding-bottom: 0; }

    /* ---- 上部バー ---- */
    .grs-appbar { display: flex; align-items: center; gap: 12px; box-sizing: border-box; min-width: 0; padding: 0 14px 0 16px; background: var(--panel-bg, #fff); border-bottom: 1px solid var(--panel-border, #e5e7eb); z-index: 300; }
    .grs-appbar-brand { display: inline-flex; align-items: center; gap: 8px; flex: none; font-weight: 700; font-size: 14px; color: var(--text-strong, #111); text-decoration: none; white-space: nowrap; }
    .grs-appbar-brand img { width: 24px; height: 24px; display: block; }
    .grs-appbar-tool { flex: none; width: auto !important; max-width: 220px; margin: 0 !important; height: 34px; padding: 0 30px 0 10px !important; font-size: 13px !important; font-weight: 600; }
    html.grs-layout-new body.desktop-data-active .grs-appbar .grs-toolbar { display: flex; }
    .grs-appbar .grs-toolbar { position: static; flex: 1 1 auto; min-width: 0; height: auto; padding: 0; background: none; }
    .grs-appbar .grs-toolbar-group { box-shadow: none; }
    @media (max-width: 1360px) { .grs-appbar .grs-toolbar .grs-tb-label { display: none; } }
    @media (max-width: 1100px) { .grs-appbar .grs-toolbar .grs-ratio-shape { display: none; } .grs-appbar-brand span { display: none; } .grs-appbar .grs-toolbar button { padding: 0 7px; } }
    .grs-appbar-spacer { flex: 1 1 auto; }
    .grs-appbar #timelineExportBtn { height: 36px; flex: none; padding: 0 16px; background: var(--accent, #6E62F0); border-color: var(--accent, #6E62F0); color: #fff; }
    .grs-appbar #timelineExportBtn:hover:not(:disabled) { background: var(--accent-strong, #5B4FE0); }
    .grs-appbar #timelineExportBtn:disabled { background: #e6e6ea; border-color: #e6e6ea; color: #a6a6ad; }

    /* ---- ステップ列 ---- */
    .grs-rail { display: flex; flex-direction: column; gap: 2px; box-sizing: border-box; padding: 10px 8px; background: var(--panel-bg, #fff); border-right: 1px solid var(--panel-border, #e5e7eb); overflow-y: auto; z-index: 150; }
    .grs-rail-spacer { flex: 1 1 auto; min-height: 12px; }
    .grs-rail button { all: unset; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; gap: 5px; width: 100%; padding: 9px 2px 8px; border-radius: 12px; font-size: 11px; font-weight: 600; line-height: 1.2; text-align: center; color: var(--text-muted, #6b7280); cursor: pointer; }
    .grs-rail button svg { width: 22px; height: 22px; display: block; }
    .grs-rail button:hover { background: var(--panel-surface-2, #f3f4f6); color: var(--text-main, #222); }
    .grs-rail button:focus-visible { outline: 2px solid var(--accent, #6E62F0); outline-offset: -2px; }
    .grs-rail button.is-active { background: var(--accent-soft, rgba(110,98,240,0.12)); color: var(--accent-strong, #5B4FE0); }
    .grs-rail-save { border-top: 1px solid var(--panel-border, #e5e7eb) !important; border-radius: 0 0 12px 12px !important; padding-top: 12px !important; }

    /* ---- ステップのパネル ---- */
    .grs-step { display: none; }
    .grs-step.is-active { display: block; }
    .grs-step-head { display: flex; align-items: flex-start; gap: 10px; margin: 0 0 6px; }
    .grs-step-head > div { flex: 1; min-width: 0; }
    .grs-step-head h2 { margin: 0; font-size: 17px; font-weight: 700; color: var(--text-strong, #111); letter-spacing: -0.01em; }
    .grs-step-head p { margin: 3px 0 0; font-size: 12px; color: var(--text-muted, #6b7280); }
    .grs-sheet-close { all: unset; display: none; flex: none; width: 32px; height: 32px; border-radius: 50%; align-items: center; justify-content: center; color: var(--text-muted, #6b7280); cursor: pointer; }
    .grs-sheet-close svg { width: 20px; height: 20px; }
    .grs-sec { padding: 14px 0 6px; border-top: 1px solid var(--panel-border, #e5e7eb); }
    .grs-step-head + .grs-sec { border-top: 0; }
    .grs-sec > h3 { margin: 0 0 10px; font-size: 13px; font-weight: 700; color: var(--text-strong, #111); }
    .grs-sec-body > * { margin-bottom: 10px; }
    .grs-sec-body > .setting-row { margin-bottom: 10px; }
    .grs-sec-body > .setting-row:last-child, .grs-sec-body > *:last-child { margin-bottom: 4px; }
    .grs-sec.is-collapsible { padding: 0; border-top: 0; margin-bottom: 8px; border: 1px solid var(--panel-border, #e5e7eb); border-radius: 12px; background: var(--panel-bg, #fff); }
    .grs-sec.is-collapsible > h3 { margin: 0; }
    .grs-card-toggle { all: unset; box-sizing: border-box; display: flex; align-items: center; justify-content: space-between; width: 100%; padding: 12px 14px; font-size: 13px; font-weight: 700; color: var(--text-strong, #111); cursor: pointer; border-radius: 12px; }
    .grs-card-toggle:hover { background: color-mix(in srgb, var(--panel-surface-2, #f3f4f6) 60%, transparent); }
    .grs-card-toggle:focus-visible { outline: 2px solid var(--accent, #6E62F0); outline-offset: -2px; }
    .grs-card-toggle svg { width: 16px; height: 16px; color: var(--text-muted, #6b7280); transition: transform .15s; }
    .grs-sec.is-collapsible.is-open .grs-card-toggle svg { transform: rotate(180deg); }
    .grs-sec.is-collapsible > .grs-sec-body { display: none; padding: 2px 14px 12px; }
    .grs-sec.is-collapsible.is-open > .grs-sec-body { display: block; }
    .grs-step-head + .grs-sec.is-collapsible { margin-top: 10px; }
    .grs-sec-note { margin: 0 0 10px !important; font-size: 11.5px; line-height: 1.6; color: var(--text-muted, #6b7280); }
    .grs-sec-caption { display: block; margin: 4px 0 5px !important; font-size: 11px; color: var(--text-muted, #8a8f98); }
    .grs-sec-caption + input { margin-top: 0 !important; }
    .grs-sec-link { all: unset; display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 600; color: var(--accent-strong, #5B4FE0); cursor: pointer; }
    .grs-sec-link:hover { text-decoration: underline; }
    .grs-sec-link::after { content: "→"; }

    /* ---- グラフの種類 ---- */
    .grs-chart-list { display: flex; flex-direction: column; gap: 8px; }
    .grs-chart-card { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 12px; width: 100%; padding: 10px; border-radius: 12px; border: 1px solid var(--panel-border, #e5e7eb); background: var(--panel-bg, #fff); cursor: pointer; }
    .grs-chart-card:hover { border-color: var(--accent, #6E62F0); }
    .grs-chart-card:focus-visible { outline: 2px solid var(--accent, #6E62F0); outline-offset: 1px; }
    .grs-chart-card.is-current { border: 2px solid var(--accent, #6E62F0); padding: 9px; background: var(--accent-soft, rgba(110,98,240,0.08)); cursor: default; }
    .grs-chart-thumb { flex: none; width: 64px; height: 48px; border-radius: 8px; border: 1px solid var(--panel-border, #e5e7eb); background: #fff; display: flex; align-items: center; justify-content: center; }
    .grs-chart-thumb svg { width: 48px; height: 36px; }
    .grs-chart-name { font-size: 13.5px; font-weight: 700; color: var(--text-strong, #111); }
    .grs-chart-desc { font-size: 11.5px; color: var(--text-muted, #6b7280); margin-top: 2px; }
    .grs-chart-card.is-current .grs-chart-name { color: var(--accent-strong, #5B4FE0); }
    .grs-chart-check { margin-left: auto; flex: none; width: 20px; height: 20px; color: var(--accent, #6E62F0); }
    .grs-style-box { margin: 0 0 4px 12px; padding: 2px 0 4px 12px; border-left: 2px solid color-mix(in srgb, var(--accent, #6E62F0) 40%, transparent); }
    .grs-style-label { font-size: 11px; color: var(--text-muted, #6b7280); margin: 4px 0 6px; }
    .grs-style-opts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .grs-style-opt { all: unset; box-sizing: border-box; display: block; padding: 8px; border-radius: 10px; border: 1px solid var(--panel-border, #e5e7eb); background: var(--panel-bg, #fff); cursor: pointer; }
    .grs-style-opt:hover { border-color: var(--accent, #6E62F0); }
    .grs-style-opt:focus-visible { outline: 2px solid var(--accent, #6E62F0); outline-offset: 1px; }
    .grs-style-opt.is-on { border: 2px solid var(--accent, #6E62F0); padding: 7px; }
    .grs-style-opt svg { display: block; width: 100%; height: auto; }
    .grs-style-name { font-size: 12px; font-weight: 700; margin-top: 6px; color: var(--text-strong, #111); }
    .grs-style-desc { font-size: 10.5px; line-height: 1.5; color: var(--text-muted, #6b7280); }
    .grs-style-extra { margin-top: 10px; }
    .grs-chart-note { display: flex; gap: 6px; align-items: flex-start; margin-top: 10px; font-size: 11px; color: var(--text-muted, #6b7280); }

    /* ---- データのステップ ---- */
    .grs-drop { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; box-sizing: border-box; width: 100%; min-height: 150px; margin: 0; padding: 20px 16px; border: 2px dashed color-mix(in srgb, var(--accent, #6E62F0) 45%, transparent); border-radius: 16px; background: color-mix(in srgb, var(--accent, #6E62F0) 4%, var(--panel-bg, #fff)); text-align: center; cursor: pointer; outline: none; transition: background .15s, border-color .15s; }
    .grs-drop:hover, .grs-drop:focus-visible, .grs-drop.is-over { border-color: var(--accent, #6E62F0); background: var(--accent-soft, rgba(110,98,240,0.10)); }
    .grs-drop > svg { width: 30px; height: 30px; color: var(--accent, #6E62F0); }
    .grs-drop-title { font-size: 14px; font-weight: 700; color: var(--text-strong, #111); }
    .grs-drop-sub { font-size: 11.5px; line-height: 1.6; color: var(--text-muted, #6b7280); }
    .grs-drop .file-picker-row { margin: 4px 0 0; }
    .grs-drop .file-picker-row input[type=file] { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
    /* 日本語以外で shared/i18n.js が作る「Choose file」ボタンは出さない（枠全体がファイル選択のボタン） */
    .grs-drop .grs-file-wrap { display: none; }
    .grs-drop .file-name-display { font-size: 11.5px; color: var(--text-muted, #6b7280); }
    .grs-dtabs { margin: 8px 0 12px; }
    .grs-dtab-list { display: flex; gap: 2px; padding: 3px; margin: 0 0 10px; border-radius: 10px; background: color-mix(in srgb, var(--text-muted, #6b7280) 14%, transparent); }
    .grs-dtab { all: unset; box-sizing: border-box; flex: 1 1 0; min-width: 0; padding: 6px 2px; border-radius: 8px; text-align: center; white-space: nowrap; font-size: 12px; font-weight: 600; color: var(--text-muted, #6b7280); cursor: pointer; }
    .grs-dtab:hover { color: var(--text-strong, #111); }
    .grs-dtab:focus-visible { outline: 2px solid var(--accent, #6E62F0); outline-offset: 1px; }
    .grs-dtab.is-on { background: var(--panel-bg, #fff); color: var(--text-strong, #111); box-shadow: 0 0 0 0.5px var(--panel-border, #d9dbe1), 0 1px 2px rgba(0,0,0,.06); }
    .grs-dtab-panel[hidden] { display: none; }
    .grs-dtab-note { margin: 0 0 10px; font-size: 11.5px; line-height: 1.6; color: var(--text-muted, #6b7280); }
    .grs-or { display: flex; align-items: center; gap: 10px; margin: 14px 0 12px; font-size: 11.5px; color: var(--text-muted, #9ca3af); }
    .grs-or::before, .grs-or::after { content: ''; flex: 1; height: 1px; background: var(--panel-border, #e5e7eb); }
    .grs-ai-entry { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 12px 12px 14px; border: 1.5px solid var(--accent, #6E62F0); border-radius: 12px; background: var(--panel-bg, #fff); cursor: pointer; transition: background .15s; }
    .grs-ai-entry:hover { background: var(--accent-soft, rgba(110,98,240,0.06)); }
    .grs-ai-entry:focus-visible { outline: 2px solid var(--accent, #6E62F0); outline-offset: 2px; }
    .grs-ai-entry > svg:first-child { flex: none; width: 22px; height: 22px; color: var(--accent, #6E62F0); }
    .grs-ai-entry > svg:last-child { flex: none; width: 16px; height: 16px; margin-left: auto; color: var(--accent, #6E62F0); }
    .grs-ai-entry-body { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
    .grs-ai-entry-title { font-size: 13.5px; font-weight: 700; color: var(--text-strong, #111); }
    .grs-ai-entry-sub { font-size: 11.5px; color: var(--text-muted, #6b7280); }
    #dataTab.grs-has-data .grs-or, #dataTab.grs-has-data .grs-ai-entry { display: none; }
    .grs-samples { display: flex; flex-direction: column; gap: 8px; }
    .grs-sample { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 12px 12px 14px; border: 1px solid var(--panel-border, #d9dbe1); border-radius: 12px; background: var(--panel-bg, #fff); cursor: pointer; transition: border-color .15s, background .15s; }
    .grs-sample:hover { border-color: var(--accent, #6E62F0); background: var(--accent-soft, rgba(110,98,240,0.06)); }
    .grs-sample:focus-visible { outline: 2px solid var(--accent, #6E62F0); outline-offset: 1px; }
    .grs-sample > svg:first-child { flex: none; width: 34px; height: 34px; padding: 7px; box-sizing: border-box; border-radius: 9px; background: var(--accent-soft, rgba(110,98,240,0.10)); color: var(--accent, #6E62F0); }
    .grs-sample > svg:last-child { flex: none; width: 16px; height: 16px; margin-left: auto; color: var(--text-muted, #9ca3af); }
    .grs-sample:hover > svg:last-child { color: var(--accent, #6E62F0); }
    .grs-sample-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .grs-sample-title { font-size: 13.5px; font-weight: 700; line-height: 1.4; color: var(--text-strong, #111); }
    .grs-sample-desc { font-size: 12px; line-height: 1.5; color: var(--text-main, #333); }
    .grs-sample-meta { font-size: 11.5px; line-height: 1.5; color: var(--accent-strong, #5B4FE0); font-weight: 600; }
    .grs-sample-src { font-size: 11px; line-height: 1.5; color: var(--text-muted, #6b7280); }
    .grs-dtab-panel .grs-ai-btn, .grs-btn-sub { width: auto !important; margin: 0 !important; }
    .grs-btn-sub { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--panel-border, #d9dbe1); background: var(--panel-bg, #fff); font-size: 12.5px; font-weight: 600; color: var(--text-main, #222); cursor: pointer; }
    .grs-btn-sub:hover { border-color: var(--accent, #6E62F0); color: var(--accent-strong, #5B4FE0); }
    .grs-btn-sub svg { width: 16px; height: 16px; }
    .grs-open-table { all: unset; box-sizing: border-box; display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; height: 40px; margin: 2px 0 12px; border-radius: 999px; background: var(--accent, #6E62F0); color: #fff; font-size: 13px; font-weight: 700; cursor: pointer; }
    .grs-open-table:hover { background: var(--accent-strong, #5B4FE0); }
    .grs-open-table:focus-visible { outline: 2px solid var(--accent, #6E62F0); outline-offset: 2px; }
    .grs-open-table svg { width: 17px; height: 17px; }
    #dataTab:not(.grs-has-data) .grs-open-table { display: none; }
    .grs-drop-change { display: none; }
    .grs-drop-clear { all: unset; display: none; flex: none; box-sizing: border-box; padding: 3px 8px; margin-left: 2px; border-radius: 6px; font-size: 12px; font-weight: 600; color: var(--text-muted, #6b7280); cursor: pointer; }
    .grs-drop-clear:hover { background: rgba(220,38,38,.08); color: #dc2626; }
    .grs-drop-clear:focus-visible { outline: 2px solid var(--accent, #6E62F0); outline-offset: 1px; }
    #dataTab.grs-has-data .grs-drop-clear { display: inline-flex; }
    #dataTab:not(.grs-has-data) .input-group:has(#useCategoryColumn) { display: none; }
    #dataTab.grs-has-data .grs-drop { flex-direction: row; justify-content: flex-start; gap: 8px; min-height: 0; margin: 0; padding: 7px 12px; border-width: 1.5px; border-radius: 10px; }
    #dataTab.grs-has-data .grs-drop > svg { width: 18px; height: 18px; flex: none; }
    #dataTab.grs-has-data .grs-drop-title, #dataTab.grs-has-data .grs-drop-sub { display: none; }
    #dataTab.grs-has-data .grs-drop .file-picker-row { flex: 1; min-width: 0; margin: 0; }
    #dataTab.grs-has-data .grs-drop .file-name-display { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 0; background: none; border: 0; font-size: 12.5px; font-weight: 600; color: var(--text-main, #222); text-align: left; }
    #dataTab.grs-has-data .grs-drop-change { display: inline; flex: none; font-size: 12px; font-weight: 600; color: var(--accent-strong, #5B4FE0); }
    #dataTab.grs-has-data .grs-file-group { margin: 0 0 12px; padding: 0; border: 0; }
    #dataTab.grs-has-data .grs-drop .file-picker-row { background: none; border: 0; padding: 0; box-shadow: none; }
    #dataTab .grs-file-group .data-cleanup-note { margin-top: 0; }
    .grs-data-links { display: flex; flex-wrap: wrap; align-items: baseline; gap: 6px 14px; margin: 2px 0 8px; }
    .grs-data-links .grs-format { margin: 0; }
    .grs-data-links .grs-format[open] { flex-basis: 100%; }
    .grs-open-table.is-open { background: var(--panel-bg, #fff); color: var(--accent-strong, #5B4FE0); border: 1.5px solid var(--accent, #6E62F0); }
    .grs-save-link { display: none; }
    .grs-step-back { display: none; }
    .grs-step-back::after { content: none; }
    html.grs-layout-new #dataTab .grs-file-group > label { display: none; }
    html.grs-layout-new #dataTab .data-hint { display: none !important; }
    .grs-format { margin: 4px 0 12px; font-size: 12px; color: var(--text-muted, #6b7280); }
    .grs-format summary { cursor: pointer; font-weight: 600; }
    .grs-format #dataFormatHint { margin-top: 8px !important; color: var(--text-muted, #6b7280) !important; line-height: 1.7; }
    .grs-step[data-step=save] .storage-panel > label { display: none; }
    .grs-table-close { all: unset; position: absolute; top: 14px; right: 18px; z-index: 30; display: inline-flex; align-items: center; gap: 4px; height: 34px; padding: 0 14px 0 10px; border-radius: 999px; background: var(--panel-bg, #fff); border: 1px solid var(--panel-border, #d9dbe1); font-size: 12.5px; font-weight: 600; color: var(--text-main, #222); cursor: pointer; box-shadow: 0 2px 8px rgba(0,0,0,.08); }
    .grs-table-close svg { width: 16px; height: 16px; }
    .grs-table-close:hover { border-color: var(--accent, #6E62F0); color: var(--accent-strong, #5B4FE0); }
    body:not(.desktop-data-active) .grs-table-close { display: none; }
    #dataStage { position: relative; }

    /* ---- PC ---- */
    @media (min-width: 901px) {
      html.grs-layout-new body { display: grid !important; grid-template-columns: 76px auto auto minmax(0, 1fr); grid-template-rows: 56px minmax(0, 1fr); height: 100vh; height: 100dvh; }
      html.grs-layout-new .grs-appbar { grid-column: 1 / -1; grid-row: 1; }
      html.grs-layout-new .grs-rail { grid-column: 1; grid-row: 2; }
      html.grs-layout-new body .control-panel { grid-column: 2; grid-row: 2; min-height: 0; height: auto; box-shadow: none; max-width: calc(100vw - 76px - 480px); }
      html.grs-layout-new #panelResizer { grid-column: 3; grid-row: 2; }
      html.grs-layout-new body .preview-area { grid-column: 4; grid-row: 2; min-width: 0 !important; }
    }

    /* ---- スマホ ---- */
    @media (max-width: 900px) {
      html.grs-layout-new body { display: flex !important; flex-direction: column; height: 100dvh; }
      html.grs-layout-new .grs-appbar { flex: 0 0 50px; gap: 8px; padding: 0 10px; }
      html.grs-layout-new .grs-appbar-brand span { display: none; }
      html.grs-layout-new .grs-appbar-tool { max-width: 46vw; height: 32px; font-size: 12.5px !important; }
      html.grs-layout-new .grs-appbar #timelineExportBtn { height: 34px; padding: 0 12px; }
      html.grs-layout-new body .preview-area { display: flex !important; flex: 1 1 auto !important; min-height: 0; order: 1; }
      html.grs-layout-new .grs-rail { order: 2; flex: 0 0 auto; flex-direction: row; gap: 2px; padding: 4px 6px calc(4px + env(safe-area-inset-bottom)); border-right: 0; border-top: 1px solid var(--panel-border, #e5e7eb); overflow-x: auto; overflow-y: hidden; scrollbar-width: none; -webkit-overflow-scrolling: touch; scroll-snap-type: x proximity; }
      html.grs-layout-new .grs-rail::-webkit-scrollbar { display: none; }
      html.grs-layout-new .grs-rail button { flex: 0 0 auto; width: auto; min-width: 64px; padding: 6px 6px 5px; font-size: 10.5px; gap: 3px; border-radius: 10px; white-space: nowrap; scroll-snap-align: start; }
      html.grs-layout-new .grs-rail button svg { width: 21px; height: 21px; }
      html.grs-layout-new .grs-rail-spacer, html.grs-layout-new .grs-rail-save { display: none !important; }
      html.grs-layout-new body .control-panel { position: fixed !important; left: 0; right: 0; bottom: var(--grs-tabbar-h, 62px); z-index: 400; height: min(56dvh, 500px) !important; width: auto !important; max-width: none !important; min-width: 0 !important; flex: none !important; padding: 14px 16px 28px !important; overflow-y: auto !important; border-radius: 18px 18px 0 0; border: 1px solid var(--panel-border, #e5e7eb); border-bottom: 0; box-shadow: 0 -10px 30px rgba(0,0,0,.16) !important; transform: translateY(calc(100% + var(--grs-tabbar-h, 62px) + 20px)); transition: transform .24s ease; visibility: hidden; }
      html.grs-layout-new.grs-sheet-open body .control-panel { transform: none; visibility: visible; }
      html.grs-layout-new .grs-sheet-close { display: inline-flex; }
      html.grs-layout-new .grs-open-table { display: none; }
      html.grs-layout-new .grs-save-link { display: inline-flex; margin: 4px 0 8px; }
      html.grs-layout-new .grs-step-back { display: inline-flex; margin: 0 0 6px; }
    }
    /* 右上のメッセージ（#status）を×で消せるようにする。中身はツール側が何度も書き換えるので、×は疑似要素で描く */
    .grs-layout-new #status { padding-right: 34px; }
    .grs-layout-new #status::after { content: '\\00d7'; position: absolute; top: 5px; right: 6px; width: 22px; height: 22px; display: flex; align-items: center; justify-content: center; border-radius: 6px; font-size: 18px; line-height: 1; color: var(--text-muted, #6b7280); cursor: pointer; }
    .grs-layout-new #status:hover::after { background: rgba(0,0,0,.07); color: var(--text-main, #111); }
    .grs-layout-new #status:empty::after { display: none; }
    .grs-layout-new #status.grs-status-dismissed { display: none !important; }
  `;

  if (enabled) {
    const root = document.documentElement;
    root.classList.add('grs-layout-new', 'grs-layout-pending');
    const style = document.createElement('style');
    style.id = 'grsLayoutStyle';
    style.textContent = CSS;
    (document.head || root).appendChild(style);
    // init が呼ばれなかったときでも画面が消えたままにならないように
    setTimeout(() => root.classList.remove('grs-layout-pending'), 4000);
  }

  function el(tag, attrs, html) {
    const node = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (k === 'class') node.className = v;
      else node.setAttribute(k, v);
    });
    if (html != null) node.innerHTML = html;
    return node;
  }

  // 部品の id から、移す単位（ラベル付きの .setting-field など）を探す
  function resolve(spec) {
    if (/^[#.]/.test(spec)) return document.querySelector(spec);
    const node = document.getElementById(spec);
    if (!node) return null;
    const wrap = node.closest('.setting-field, .checkbox-group, .element-toggle-field');
    if (wrap && !wrap.matches('.accordion-content, .input-group')) return wrap;
    const parent = node.parentElement;
    if (parent && !parent.matches('.accordion-content, .input-group, #settingsTab, .tab-panel')) return parent;
    return node;
  }

  function sectionContent(id) {
    const node = document.getElementById(id);
    const group = node && node.closest('.input-group');
    if (!group) return [];
    const box = group.querySelector(':scope > .accordion-content');
    if (box) return Array.from(box.childNodes);
    // 折りたたみになっていない枠：見出しの label だけ除く
    return Array.from(group.childNodes).filter(n => !(n.nodeType === 1 && n.tagName === 'LABEL' && n === group.querySelector(':scope > label')));
  }

  let current = null;
  let api = null;

  // 右上のメッセージを×で閉じる。新しいメッセージが来たら（中身が書き換わったら）また出る
  function setupStatusClose() {
    const status = document.getElementById('status');
    if (!status || status.dataset.grsClose) return;
    status.dataset.grsClose = '1';
    new MutationObserver(() => status.classList.remove('grs-status-dismissed'))
      .observe(status, { childList: true, characterData: true, subtree: true });
    status.addEventListener('click', e => {
      const r = status.getBoundingClientRect();
      // ×（右上 30px 四方）を押したときだけ。文中の「元に戻す」などのボタンはそのまま動く
      if (e.target === status && e.clientX > r.right - 30 && e.clientY < r.top + 30) {
        status.classList.add('grs-status-dismissed');
        window.grsTrack && window.grsTrack('tool_ui_click', { button_id: 'grsStatusClose', button_label: 'メッセージを閉じる' });
      }
    });
  }

  function init(cfg) {
    if (!enabled || api) return api;
    setupStatusClose();
    cfg = cfg || {};
    const root = document.documentElement;
    const body = document.body;
    const panel = document.querySelector('.control-panel');
    const preview = document.querySelector('.preview-area');
    if (!panel || !preview) { root.classList.remove('grs-layout-pending'); return null; }

    const used = new Set();
    const lockFrom = cfg.lockMirror || [];

    // ---------- 上部バー ----------
    const appbar = el('header', { class: 'grs-appbar' });
    const brandSrc = panel.querySelector('.panel-header .brand');
    const brand = el('a', { class: 'grs-appbar-brand', href: brandSrc ? brandSrc.getAttribute('href') : '/' });
    if (brandSrc && brandSrc.hasAttribute('data-i18n-home')) brand.setAttribute('data-i18n-home', '');
    const logo = brandSrc && brandSrc.querySelector('img');
    brand.innerHTML = (logo ? `<img src="${logo.getAttribute('src')}" alt="" width="24" height="24">` : '') + '<span>GraphRace Studio</span>';
    appbar.appendChild(brand);

    const toolSrc = document.getElementById('chartToolSwitcher');
    if (toolSrc) {
      const toolSel = el('select', { class: 'grs-appbar-tool', 'aria-label': 'グラフの種類', title: '別のグラフに切り替え（編集中のデータは引き継がれます）' });
      const syncTool = () => {
        toolSel.innerHTML = toolSrc.innerHTML;
        toolSel.value = toolSrc.value;
      };
      syncTool();
      new MutationObserver(syncTool).observe(toolSrc, { childList: true, subtree: true });
      toolSrc.addEventListener('change', () => { toolSel.value = toolSrc.value; });
      toolSel.addEventListener('change', () => {
        toolSrc.value = toolSel.value;
        toolSrc.dispatchEvent(new Event('change', { bubbles: true }));
      });
      appbar.appendChild(toolSel);
    }

    const toolbar = cfg.toolbar || preview.querySelector('.grs-toolbar');
    const spacer = el('div', { class: 'grs-appbar-spacer' });
    appbar.appendChild(spacer);
    const exportBtn = document.getElementById('timelineExportBtn');
    if (exportBtn) appbar.appendChild(exportBtn);

    // 縦横比などのバーは、PC では上部バーへ、スマホではプレビューの上（今までどおり）に置く
    const placeToolbar = () => {
      if (!toolbar) return;
      if (isMobile()) {
        if (toolbar.parentElement !== preview) {
          preview.insertBefore(toolbar, preview.firstChild);
          preview.classList.add('has-grs-toolbar');
        }
      } else if (toolbar.parentElement !== appbar) {
        appbar.insertBefore(toolbar, spacer);
        preview.classList.remove('has-grs-toolbar');
      }
      spacer.style.display = (toolbar.parentElement === appbar) ? 'none' : '';
    };

    // ---------- ステップ列 ----------
    const rail = el('nav', { class: 'grs-rail', 'aria-label': '編集のステップ' });
    const railBtns = {};
    const addRailBtn = (step, extraClass) => {
      const b = el('button', { type: 'button', id: 'grsStep_' + step.key, class: extraClass || '', title: step.desc }, svg(step.key) + `<span>${step.label}</span>`);
      b.addEventListener('click', () => {
        if (isMobile() && current === step.key && root.classList.contains('grs-sheet-open')) closeSheet();
        else go(step.key, { open: true });
      });
      railBtns[step.key] = b;
      rail.appendChild(b);
    };
    STEPS.forEach(s => addRailBtn(s));
    rail.appendChild(el('div', { class: 'grs-rail-spacer' }));
    addRailBtn(SAVE_STEP, 'grs-rail-save');

    // ---------- ステップのパネル ----------
    const stepsBox = el('div', { class: 'grs-steps' });
    const stepEls = {};
    const makeStep = step => {
      const s = el('section', { class: 'grs-step', 'data-step': step.key, 'aria-label': step.label });
      const head = el('div', { class: 'grs-step-head' }, `<div><h2>${step.label}</h2><p>${step.desc}</p></div>`);
      const close = el('button', { type: 'button', class: 'grs-sheet-close', 'aria-label': '閉じる' }, svg('close'));
      close.addEventListener('click', closeSheet);
      head.appendChild(close);
      s.appendChild(head);
      stepEls[step.key] = s;
      stepsBox.appendChild(s);
      return s;
    };
    STEPS.concat(SAVE_STEP).forEach(makeStep);

    const addSection = (stepKey, sec) => {
      const collapsible = COLLAPSIBLE.includes(stepKey) && !!sec.title;
      const box = el('div', { class: 'grs-sec' + (collapsible ? ' is-collapsible' : ''), 'data-card': sec.title || '' });
      if (collapsible) {
        const h = el('h3', {});
        const t = el('button', { type: 'button', class: 'grs-card-toggle', 'aria-expanded': 'false' },
          '<span></span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>');
        t.querySelector('span').textContent = sec.title;
        t.addEventListener('click', () => toggleCard(box));
        h.appendChild(t);
        box.appendChild(h);
      } else if (sec.title) box.appendChild(el('h3', {}, sec.title));
      const secBody = el('div', { class: 'grs-sec-body' });
      box.appendChild(secBody);
      let row = null;
      (sec.items || []).forEach(item => {
        // 文字列には String.prototype.link があるので、オブジェクトかどうかを先に見る
        const obj = (item && typeof item === 'object') ? item : null;
        if (obj && obj.link) {
          const target = STEPS.concat(SAVE_STEP).find(s => s.key === obj.link);
          const a = el('button', { type: 'button', class: 'grs-sec-link', id: 'grsLink_' + stepKey + '_' + obj.link }, obj.text || (target ? target.label : ''));
          a.addEventListener('click', () => go(obj.link, { open: true }));
          secBody.appendChild(el('div', {})).appendChild(a);
          row = null;
          return;
        }
        // 説明の一文、入力欄の見出し
        if (obj && (obj.note || obj.caption)) {
          secBody.appendChild(el(obj.note ? 'p' : 'span', { class: obj.note ? 'grs-sec-note' : 'grs-sec-caption' }, obj.note || obj.caption));
          row = null;
          return;
        }
        if (obj && obj.section) {
          sectionContent(obj.section).forEach(n => {
            if (n.nodeType === 1) used.add(n);
            secBody.appendChild(n);
          });
          row = null;
          return;
        }
        const id = obj ? obj.id : item;
        const node = id && resolve(id);
        if (!node || used.has(node)) return;
        used.add(node);
        lockFrom.forEach(fromId => {
          const from = document.getElementById(fromId);
          if (from && from !== node && from.contains(node)) node.dataset.grsLockFrom = fromId;
        });
        const isField = node.classList.contains('setting-field') && !(obj && obj.full) && !/100%/.test(node.style.flex || '');
        if (isField) {
          if (!row || row.children.length >= 2) {
            row = el('div', { class: 'setting-row' });
            secBody.appendChild(row);
          }
          row.appendChild(node);
        } else {
          row = null;
          secBody.appendChild(node);
        }
      });
      if (secBody.children.length) stepEls[stepKey].appendChild(box);
    };
    // 折りたたみのカード：いくつでも開ける（ほかを閉じると位置がずれて操作しにくいため）
    function toggleCard(box, forceOpen) {
      setCard(box, forceOpen === true ? true : !box.classList.contains('is-open'));
    }
    function setCard(box, open) {
      box.classList.toggle('is-open', open);
      const t = box.querySelector('.grs-card-toggle');
      if (t) t.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    // 保存（データタブの中にあるので、データのステップを組む前に取り出す）
    const storage = document.querySelector('.storage-panel');
    if (storage) {
      const box = el('div', { class: 'grs-sec' });
      box.appendChild(storage);
      stepEls.save.appendChild(box);
      // スマホでは「保存」はデータのステップからたどるので、戻り先を出す
      const back = el('button', { type: 'button', class: 'grs-sec-link grs-step-back', id: 'grsLink_save_data' }, '← データに戻る');
      back.addEventListener('click', () => go('data', { open: true }));
      stepEls.save.insertBefore(back, stepEls.save.firstChild);
    }

    // データ
    const dataTab = document.getElementById('dataTab');
    if (dataTab) buildDataStep(stepEls.data, dataTab, cfg);

    // そのほかのステップ（ツールごとの振り分け）
    Object.entries(cfg.steps || {}).forEach(([key, sections]) => {
      if (!stepEls[key]) return;
      sections.forEach(sec => addSection(key, sec));
    });

    // 各ステップの最初のカードは開いておく
    COLLAPSIBLE.forEach(k => {
      const firstCard = stepEls[k] && stepEls[k].querySelector('.grs-sec.is-collapsible');
      if (firstCard) setCard(firstCard, true);
    });

    // グラフの種類（カード）。「種類」のステップの一番上に置く
    if (stepEls.type && cfg.chartPicker !== false) buildChartPicker(stepEls.type, cfg.chartPicker || {});

    // 最後に止める時間（書き出し画面の「最後に止める」と同じ設定。書き出し画面を開くとこの値が入っている）
    if (stepEls.motion) addEndHold(stepEls.motion);

    panel.appendChild(stepsBox);
    body.insertBefore(rail, body.firstChild);
    body.insertBefore(appbar, body.firstChild);
    placeToolbar();

    // 元の枠のグレーアウト（カテゴリ凡例など）を、別のステップへ移した部品にも写す
    lockFrom.forEach(fromId => {
      const from = document.getElementById(fromId);
      if (!from) return;
      const mirror = () => {
        const locked = from.classList.contains('settings-locked');
        document.querySelectorAll(`[data-grs-lock-from="${fromId}"]`).forEach(n => {
          n.classList.toggle('settings-locked', locked);
          n.querySelectorAll('input, select, button').forEach(i => { i.disabled = locked; });
        });
      };
      mirror();
      new MutationObserver(mirror).observe(from, { attributes: true, attributeFilter: ['class'] });
    });

    // 置き忘れの部品がないか（開発中だけ console に出す）
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
      const left = Array.from(document.querySelectorAll('#settingsTab input, #settingsTab select, #settingsTab textarea, #settingsTab button'))
        .filter(n => n.type !== 'hidden' && !n.closest('[hidden]') && !n.classList.contains('accordion-toggle')
          && !/display:\s*none/.test((n.closest('.input-group') && n.closest('.input-group').getAttribute('style')) || '')
          && !n.dataset.grsReplaced
          && !['startBtn', 'exportVideoBtn'].includes(n.id));
      if (left.length) console.warn('[layout] ステップに載っていない部品', left.map(n => n.id || n.name || n.outerHTML.slice(0, 60)));
    }

    // スマホの下タブの高さ（引き出しパネルの下端に使う）
    // 再生バーは引き出しパネルの下に見えたままにする（設定を変えながら再生できるように）
    const playbar = preview.querySelector('.timeline-bar');
    const syncTabbar = () => {
      const h = isMobile() ? rail.offsetHeight + (playbar ? playbar.offsetHeight : 0) : 0;
      root.style.setProperty('--grs-tabbar-h', h + 'px');
    };
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(syncTabbar);
      ro.observe(rail);
      if (playbar) ro.observe(playbar);
    }

    // 表は「表を開いて編集」で中央に開く。ふだんは中央をプレビューにしておく
    const switchTab = typeof cfg.switchTab === 'function' ? cfg.switchTab : null;
    const showPreview = () => { if (switchTab) switchTab('previewTab'); };
    // openCard：プレビューの部品を押すとそのカードを開く（案B、今後使う）
    const openCard = (stepKey, title) => {
      go(stepKey, { open: true });
      const box = stepEls[stepKey] && stepEls[stepKey].querySelector(`.grs-sec[data-card="${title}"]`);
      if (box) { if (box.classList.contains('is-collapsible')) toggleCard(box, true); box.scrollIntoView({ block: 'start' }); }
    };
    api = { go, openTable, closeTable, closeSheet, openCard };

    function openTable() {
      if (!switchTab || isMobile()) return;
      if (current !== 'data') go('data');
      switchTab('dataTab');
    }
    function closeTable() {
      if (document.body.classList.contains('desktop-data-active')) showPreview();
    }
    function closeSheet() {
      root.classList.remove('grs-sheet-open');
    }
    function go(key, opts) {
      if (!stepEls[key]) key = 'data';
      if (key !== 'data') closeTable();
      current = key;
      Object.entries(stepEls).forEach(([k, s]) => s.classList.toggle('is-active', k === key));
      Object.entries(railBtns).forEach(([k, b]) => {
        b.classList.toggle('is-active', k === key);
        if (k === key) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      });
      try { sessionStorage.setItem(STEP_KEY, key); } catch (e) {}
      if (isMobile() && railBtns[key] && railBtns[key].scrollIntoView) railBtns[key].scrollIntoView({ block: 'nearest', inline: 'nearest' });
      panel.scrollTop = 0;
      if (opts && opts.open && isMobile()) root.classList.add('grs-sheet-open');
    }

    let startStep = 'data';
    try { startStep = sessionStorage.getItem(STEP_KEY) || 'data'; } catch (e) {}
    showPreview();
    go(startStep);

    const mq = window.matchMedia(MOBILE);
    const onMq = () => { placeToolbar(); syncTabbar(); closeSheet(); showPreview(); };
    if (mq.addEventListener) mq.addEventListener('change', onMq); else mq.addListener(onMq);
    syncTabbar();

    requestAnimationFrame(() => root.classList.remove('grs-layout-pending'));
    return api;
  }

  function buildChartPicker(step, opts) {
    const toolSel = document.getElementById('chartToolSwitcher');
    if (!toolSel) return;
    toolSel.dataset.grsReplaced = '1';
    const box = el('div', { class: 'grs-sec grs-chart-sec' }, '<h3>グラフの種類</h3>');
    const list = el('div', { class: 'grs-chart-list', role: 'radiogroup', 'aria-label': 'グラフの種類' });
    box.appendChild(list);
    const check = '<svg class="grs-chart-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>';
    const styleSel = opts.styleSelect ? document.getElementById(opts.styleSelect) : null;
    // 描き直すたびに一覧を空にするので、ぶら下げる設定は最初に1回だけ取っておく
    const styleExtra = opts.styleExtra ? document.querySelector(opts.styleExtra) : null;
    if (styleExtra) { styleExtra.classList.add('grs-style-extra'); styleExtra.dataset.grsReplaced = '1'; }

    const render = () => {
      list.replaceChildren();
      Array.from(toolSel.options).forEach(o => {
        const info = CHART_INFO[o.value] || {};
        const current = o.value === toolSel.value;
        const card = el('button', { type: 'button', class: 'grs-chart-card' + (current ? ' is-current' : ''), id: 'grsChart_' + o.value, role: 'radio', 'aria-checked': current ? 'true' : 'false' },
          `<span class="grs-chart-thumb">${info.art || ''}</span><span><span class="grs-chart-name"></span>${info.desc ? `<span class="grs-chart-desc" style="display:block">${info.desc}</span>` : ''}</span>` + (current ? check : ''));
        card.querySelector('.grs-chart-name').textContent = o.textContent;
        if (!current) card.addEventListener('click', () => {
          toolSel.value = o.value;
          toolSel.dispatchEvent(new Event('change', { bubbles: true }));
        });
        list.appendChild(card);
        // バーチャートの見せ方（データスコア／ランキング）は、選んでいるカードのすぐ下に出す
        if (current && styleSel && styleSel.tagName === 'SELECT') {
          styleSel.dataset.grsReplaced = '1';
          const sbox = el('div', { class: 'grs-style-box' }, '<div class="grs-style-label">見せ方</div>');
          const grid = el('div', { class: 'grs-style-opts', role: 'radiogroup', 'aria-label': '見せ方' });
          Array.from(styleSel.options).forEach(so => {
            const sinfo = STYLE_INFO[so.value] || {};
            const on = styleSel.value === so.value;
            const b = el('button', { type: 'button', class: 'grs-style-opt' + (on ? ' is-on' : ''), id: 'grsStyle_' + so.value, role: 'radio', 'aria-checked': on ? 'true' : 'false' },
              (sinfo.art || '') + '<div class="grs-style-name"></div>' + (sinfo.desc ? `<div class="grs-style-desc">${sinfo.desc}</div>` : ''));
            b.querySelector('.grs-style-name').textContent = so.textContent;
            b.addEventListener('click', () => {
              if (styleSel.value === so.value) return;
              styleSel.value = so.value;
              styleSel.dispatchEvent(new Event('change', { bubbles: true }));
              render();
            });
            grid.appendChild(b);
          });
          sbox.appendChild(grid);
          // 見せ方にぶら下がる設定（円グラフの「穴の大きさ」など。出し入れはツール側のまま）
          if (styleExtra) sbox.appendChild(styleExtra);
          list.appendChild(sbox);
        }
      });
    };
    render();
    // 保存データの読み込みなどで値が変わったときも合わせる
    new MutationObserver(render).observe(toolSel, { childList: true });
    if (styleSel) {
      styleSel.addEventListener('change', render);
      let last = styleSel.value;
      setInterval(() => { if (styleSel.value !== last) { last = styleSel.value; render(); } }, 800);
    }
    box.appendChild(el('div', { class: 'grs-chart-note' }, '<span>切り替えても、今のデータはそのまま引き継がれます</span>'));
    const head = step.querySelector('.grs-step-head');
    step.insertBefore(box, head ? head.nextSibling : step.firstChild);
  }

  function addEndHold(step) {
    const PREF = 'grs_export_prefs';
    const read = () => { try { return JSON.parse(localStorage.getItem(PREF) || '{}') || {}; } catch (e) { return {}; } };
    const box = el('div', { class: 'grs-sec' }, '<h3>最後に止める時間</h3>');
    const body = el('div', { class: 'grs-sec-body' });
    const field = el('div', { class: 'setting-field' }, '<span>再生し終わったあと、最後の場面を止めて見せる長さ（動画に入ります）</span>');
    const sel = el('select', { id: 'grsEndHold', 'aria-label': '最後に止める時間' },
      '<option value="0">止めない</option><option value="1">1秒</option><option value="2">2秒</option><option value="3">3秒</option><option value="5">5秒</option>');
    const sync = () => { const v = read().hold; sel.value = String(v != null ? v : 2); };
    sync();
    sel.addEventListener('change', () => {
      const prefs = read();
      prefs.hold = Number(sel.value);
      try { localStorage.setItem(PREF, JSON.stringify(prefs)); } catch (e) {}
    });
    // 書き出し画面で変えた値を戻ってきたときに反映する
    window.addEventListener('focus', sync);
    document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#grsStep_motion')) sync(); }, true);
    field.appendChild(sel);
    body.appendChild(field);
    box.appendChild(body);
    const first = step.querySelector('.grs-sec');
    step.insertBefore(box, first ? first.nextSibling : null);
  }

  // データのステップ：大きな受け口1つ＋その下にほかの入れ方、読み取り結果カード、表を開く
  function buildDataStep(step, dataTab, cfg) {
    const fileInput = document.getElementById('dataFile');
    const fileGroup = fileInput && fileInput.closest('.input-group');
    const pickerRow = fileInput && fileInput.closest('.file-picker-row');

    const drop = el('div', { class: 'grs-drop', id: 'grsDataDrop', role: 'button', tabindex: '0', 'aria-label': 'データを読み込む' },
      svg('upload') +
      '<div class="grs-drop-title">CSV・Excel をここにドロップ</div>' +
      '<div class="grs-drop-sub">クリックでファイルを選ぶ／表をコピーしてここで貼り付け（Ctrl+V・⌘V）</div>');
    if (pickerRow) drop.appendChild(pickerRow);
    drop.appendChild(el('span', { class: 'grs-drop-change' }, '別のファイル'));
    // 読み込んだファイルを外して、読み込む前の状態に戻す（ツールが cfg.clearData を渡したときだけ）
    if (typeof cfg.clearData === 'function') {
      const clear = el('button', { type: 'button', class: 'grs-drop-clear', id: 'grsDataClear', 'aria-label': '読み込んだデータを外す' }, '外す');
      clear.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation(); // 枠全体のクリック（ファイルを選ぶ）に流さない
        if (window.confirm('読み込んだデータを外して、読み込む前の状態に戻します。\n（外す前の内容は「保存済みデータ」に残ります）')) cfg.clearData();
      });
      clear.addEventListener('keydown', e => e.stopPropagation());
      drop.appendChild(clear);
    }

    const loadFile = file => {
      if (!fileInput || !file) return;
      try {
        const dt = new DataTransfer();
        dt.items.add(file);
        fileInput.files = dt.files;
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      } catch (e) {}
    };
    drop.addEventListener('click', e => {
      if (e.target === fileInput) return;
      fileInput && fileInput.click();
    });
    drop.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput && fileInput.click(); }
    });
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('is-over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
    drop.addEventListener('drop', e => {
      e.preventDefault();
      drop.classList.remove('is-over');
      const files = (e.dataTransfer && e.dataTransfer.files) || [];
      // 画像ファイルだけなら、表の読み込みではなく項目画像として入れる（shared/image-upload.js）
      const IU = window.GRSImageUpload;
      if (files.length && IU && window.grsHandleImageFiles && Array.prototype.every.call(files, f => IU.isImageFile(f))) {
        window.grsHandleImageFiles(Array.prototype.slice.call(files));
        return;
      }
      const file = files[0];
      if (file) loadFile(file);
    });
    // Excel・スプレッドシートからコピーした表（タブ区切り）や CSV の文字をそのまま読み込む
    drop.addEventListener('paste', e => {
      const files = e.clipboardData && e.clipboardData.files;
      if (files && files.length) { e.preventDefault(); loadFile(files[0]); return; }
      const text = e.clipboardData && e.clipboardData.getData('text/plain');
      if (!text || !text.trim()) return;
      e.preventDefault();
      const csv = text.indexOf('\t') >= 0
        ? text.replace(/\r\n?/g, '\n').split('\n').map(line => line.split('\t').map(cell => /[",\n]/.test(cell) ? '"' + cell.replace(/"/g, '""') + '"' : cell).join(',')).join('\n')
        : text;
      window.grsTrack && window.grsTrack('tool_ui_click', { button_id: 'grsDataPaste', button_label: '貼り付け' });
      loadFile(new File([csv], 'clipboard.csv', { type: 'text/csv' }));
    });

    // データの入れ方はタブで切り替える（ファイル／URL／AIで作る／サンプル）。タブごとに1行の説明を付ける
    const tabs = el('div', { class: 'grs-dtabs', id: 'grsDataTabs' });
    const tabList = el('div', { class: 'grs-dtab-list', role: 'tablist', 'aria-label': 'データの入れ方' });
    tabs.appendChild(tabList);
    const tabBtns = {};
    const tabPanels = {};
    const addTab = (id, label, fill) => {
      const btn = el('button', { type: 'button', class: 'grs-dtab', id: 'grsDataTab_' + id, role: 'tab', 'aria-selected': 'false' }, label);
      const panel = el('div', { class: 'grs-dtab-panel', role: 'tabpanel', 'aria-labelledby': 'grsDataTab_' + id });
      panel.hidden = true;
      fill(panel);
      btn.addEventListener('click', () => selectTab(id));
      tabList.appendChild(btn);
      tabs.appendChild(panel);
      tabBtns[id] = btn;
      tabPanels[id] = panel;
    };
    const selectTab = id => {
      if (!tabPanels[id]) return;
      Object.keys(tabPanels).forEach(k => {
        const on = k === id;
        tabPanels[k].hidden = !on;
        tabBtns[k].classList.toggle('is-on', on);
        tabBtns[k].setAttribute('aria-selected', on ? 'true' : 'false');
      });
    };

    addTab('file', 'ファイル', panel => {
      panel.appendChild(drop);
      // データを持っていない人向けの入り口（空のときだけ表示）。押すとAIのポップアップを直接開く
      if (document.getElementById('aiHelperBtn') && window.GRSAIHelper) {
        panel.appendChild(el('div', { class: 'grs-or' }, 'または'));
        const entry = el('button', { type: 'button', class: 'grs-ai-entry', id: 'grsAiEntry', 'aria-label': 'AIでデータを作る' },
          svg('sparkle') + '<span class="grs-ai-entry-body"><span class="grs-ai-entry-title">AIでデータを作る</span><span class="grs-ai-entry-sub">お題を伝えるだけ</span></span>' + svg('next'));
        entry.addEventListener('click', () => window.GRSAIHelper.open('file_tab'));
        panel.appendChild(entry);
      }
    });

    // URL から読み込む（shared/data-url.js）。入力欄の上の1行が説明になる
    if (window.GRSDataUrl) addTab('url', 'URL', panel => window.GRSDataUrl.mount(panel, { inline: true }));

    const ai = document.getElementById('aiHelperBtn');
    if (ai) addTab('ai', 'AIで作る', panel => {
      panel.appendChild(el('p', { class: 'grs-dtab-note' }, 'AIに頼む文をコピーし、ChatGPT・Claude などに貼ります。返ってきた表を貼り付けて読み込みます。'));
      panel.appendChild(ai);
    });

    // サンプルの一覧（ツールごとに cfg.samples = { ja: [...], en: [...] }）。選ぶとそのデータが自動で読み込まれる。
    // 1件 = { id: 'samples/ の中のファイル名（-en を除く）。?sample=id で開く', title, desc, meta: '期間・件数', source }
    const sampleList = (cfg.samples && (isEnglish() ? cfg.samples.en : cfg.samples.ja)) || [];
    const loadSample = id => {
      const editor = document.getElementById('dataEditor');
      const hasData = (typeof window.hasLoadedData === 'function') ? window.hasLoadedData() : (editor && !editor.classList.contains('empty-data-editor'));
      if (hasData && dataTab.classList.contains('grs-has-data') && !window.confirm('サンプルのデータを読み込みます。今のデータは置き換わります（保存していない変更は消えます）。')) return;
      const url = new URL(location.href);
      url.searchParams.set('sample', id);
      location.href = url.pathname + url.search;
    };
    addTab('sample', 'サンプル', panel => {
      panel.appendChild(el('p', { class: 'grs-dtab-note' }, 'データを選ぶと、そのまま読み込まれます。'));
      const list = el('div', { class: 'grs-samples', role: 'list' });
      sampleList.forEach(item => {
        const b = el('button', { type: 'button', class: 'grs-sample', id: 'grsSample_' + item.id, role: 'listitem', 'aria-label': item.title }, svg('chart') + '<span class="grs-sample-body"></span>' + svg('next'));
        const body = b.querySelector('.grs-sample-body');
        [['grs-sample-title', item.title], ['grs-sample-desc', item.desc], ['grs-sample-meta', item.meta], ['grs-sample-src', item.source]].forEach(([cls, text]) => {
          if (!text) return;
          const row = el('span', { class: cls }, '');
          row.textContent = text;
          body.appendChild(row);
        });
        b.addEventListener('click', () => loadSample(item.id));
        list.appendChild(b);
      });
      panel.appendChild(list);
    });
    selectTab('file');
    // どの入れ方で読み込んでも、読み込んだ結果は「ファイル」のタブに出るので、そちらへ戻す
    if (fileInput) fileInput.addEventListener('change', () => selectTab('file'));

    // 表を中央に開く（PC）
    const openBtn = el('button', { type: 'button', class: 'grs-open-table', id: 'grsOpenTable' }, svg('table') + '<span>表を開いて編集</span>');
    openBtn.addEventListener('click', () => {
      if (!api) return;
      if (document.body.classList.contains('desktop-data-active')) api.closeTable(); else api.openTable();
    });
    // 表を中央に開いている間は、同じボタンを「プレビューを表示」にする
    // body の class は表の操作のたびに書き直される（mouseup で resizing-column を外す など）。
    // 状態が変わらないのに中身を作り直すと、押している最中のボタンの中身が消えてクリックが届かないので、変わったときだけ描き直す
    let lastOpen = null;
    const syncOpenBtn = () => {
      const open = document.body.classList.contains('desktop-data-active');
      if (open === lastOpen) return;
      lastOpen = open;
      openBtn.innerHTML = open ? svg('chart') + '<span>プレビューを表示</span>' : svg('table') + '<span>表を開いて編集</span>';
      openBtn.classList.toggle('is-open', open);
    };
    syncOpenBtn();
    new MutationObserver(syncOpenBtn).observe(document.body, { attributes: true, attributeFilter: ['class'] });

    // データの形式（説明）は折りたたむ
    const hint = document.getElementById('dataFormatHint');
    const format = el('details', { class: 'grs-format' }, '<summary>データの形式</summary>');
    if (hint) format.appendChild(hint);

    // 並び：入れ方のタブ → 読み取り結果（ファイル欄の下のカード）→ 使う列 → 表を開く → 形式
    dataTab.insertBefore(tabs, dataTab.firstChild);
    if (fileGroup) {
      fileGroup.classList.add('grs-file-group');
      dataTab.insertBefore(fileGroup, tabs.nextSibling);
    }
    const cols = document.getElementById('useCategoryColumn');
    const colsGroup = cols && cols.closest('.input-group');
    const after = colsGroup || fileGroup || tabs;
    if (colsGroup && fileGroup) dataTab.insertBefore(colsGroup, fileGroup.nextSibling);
    after.parentNode.insertBefore(openBtn, after.nextSibling);
    openBtn.parentNode.insertBefore(format, openBtn.nextSibling);

    // データの形式・保存済みデータは1行のリンクにまとめる（スマホでは「保存」をタブに出さないので、ここからたどる）
    const links = el('div', { class: 'grs-data-links' });
    format.parentNode.insertBefore(links, format);
    links.appendChild(format);
    const sl = el('button', { type: 'button', class: 'grs-sec-link grs-save-link', id: 'grsLink_data_save' }, '保存済みデータ・バックアップ');
    sl.addEventListener('click', () => api && api.go('save', { open: true }));
    links.parentNode.insertBefore(sl, links.nextSibling);

    // 読み込む前と後で見せ方を変える（後はドロップ枠を1行にして、読み取り結果と「表を開いて編集」を上に）
    const editor = document.getElementById('dataEditor');
    // 空のツールにも直接入力用の空の表があるので、「期間（年）の列が読めたか」で判定する（ツール側の years）。
    // 表の描き直しと、念のため軽い間隔で見に行く
    const hasData = () => {
      try { if (typeof years !== 'undefined' && Array.isArray(years)) return years.length > 0; } catch (e) {}
      return !!editor && !editor.classList.contains('empty-data-editor');
    };
    let hadData = false;
    const syncLoaded = () => {
      const now = hasData();
      dataTab.classList.toggle('grs-has-data', now);
      if (now && !hadData) selectTab('file');
      hadData = now;
    };
    syncLoaded();
    if (editor) new MutationObserver(syncLoaded).observe(editor, { attributes: true, childList: true });
    setInterval(syncLoaded, 700);

    // 中央に開いた表を閉じるボタン
    const stage = document.getElementById('dataStage');
    if (stage) {
      const back = el('button', { type: 'button', class: 'grs-table-close', id: 'grsCloseTable' }, svg('back') + '<span>プレビューに戻る</span>');
      back.addEventListener('click', () => api && api.closeTable());
      stage.insertBefore(back, stage.firstChild);
    }

    step.appendChild(dataTab);
  }

  window.GRSEditorLayout = { init, enabled };
})();
