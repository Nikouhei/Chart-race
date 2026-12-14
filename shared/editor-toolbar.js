/*!
 * editor-toolbar.js — 編集画面のプレビュー上部バー（グラフ3ツール共通。全ツール共通の枠づくりの第一歩）
 *
 * 置くもの（左から）:
 *   縦横比ボタン … 既存の <select id="aspectRatioPreset"> を操作する（選んだら change を送るので、
 *                   ツール側の applyAspectRatioPreset がそのまま動く）。幅・高さを手で変えると「カスタム」になり、
 *                   ボタンはどれも選ばれていない表示になる
 *   元に戻す／やり直す … ツールの undo / redo を呼ぶ（押せるかは canUndo / canRedo で判定）
 *   最後の場面をPNGで保存 … サムネイル用。動画の書き出しと同じ描き写し（GRSVideoExport.paintStage）で
 *                   最後の期間の絵を1枚にする。透かし・有料機能の判定も動画と同じ（GRSPlan）
 *
 * 使い方（ツール側）:
 *   GRSEditorToolbar.init({
 *     host: document.querySelector('.preview-area'),   // この先頭にバーを置く
 *     aspectSelect: document.getElementById('aspectRatioPreset'),
 *     canUndo: () => undoStack.length > 0, undo: undoEdit,
 *     canRedo: () => redoStack.length > 0, redo: redoEdit,
 *     adapter,            // video-export.js と同じ adapter（PNG 保存に使う）
 *     fileBase: 'bar-chart-race',
 *     onLayoutChange: fitToScreen,  // プレビュー枠の大きさが変わったときに縮尺を計算し直す
 *   });
 *
 * 計測:
 *   縦横比・元に戻す・やり直す … tool_ui_click（button_id = grsTbAspect_9x16 / grsTbUndo / grsTbRedo）
 *   PNG 保存 … export_start（export_format=png_frame）。保存は a.click() なので export_complete は自動
 *   有料機能で止めたとき … export_blocked（GRSPlan.gate が送る。upgrade_from=png_frame）
 */
(function () {
  'use strict';
  if (window.GRSEditorToolbar) return;

  const RATIOS = ['16:9', '9:16', '1:1', '4:5', '3:4', '4:3'];
  const ICON = {
    undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg>',
    redo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/></svg>',
    image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/></svg>'
  };

  const CSS = `
    .grs-toolbar { position: absolute; top: 0; left: 0; right: 0; display: flex; align-items: center; gap: 10px; box-sizing: border-box; height: 52px; padding: 0 18px; z-index: 20; }
    .has-grs-toolbar #chartAreaWrapper { height: calc(100% - 92px - 52px); margin-top: 52px; }
    .has-grs-toolbar #status { top: 62px; }
    body.desktop-data-active .grs-toolbar { display: none; }
    body.desktop-data-active .has-grs-toolbar #chartAreaWrapper { margin-top: 0; }
    .grs-toolbar-group { display: inline-flex; align-items: center; gap: 2px; padding: 3px; border-radius: 10px; background: rgba(255,255,255,0.85); border: 1px solid var(--panel-border, #e5e7eb); box-shadow: var(--shadow-soft, none); }
    .grs-toolbar button { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; min-width: 30px; padding: 0 10px; border-radius: 7px; font-size: 12.5px; font-weight: 600; color: var(--text-main, #222); cursor: pointer; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .grs-toolbar button:hover:not(:disabled) { background: rgba(0,0,0,0.06); }
    .grs-toolbar button:focus-visible { outline: 2px solid var(--accent, #6d5efc); outline-offset: 1px; }
    .grs-toolbar button.is-active { background: var(--accent, #6d5efc); color: #fff; }
    .grs-toolbar button:disabled { opacity: 0.35; cursor: default; }
    .grs-toolbar button svg { width: 16px; height: 16px; flex: none; }
    .grs-toolbar .grs-ratio-shape { display: inline-block; border: 1.6px solid currentColor; border-radius: 2px; box-sizing: border-box; }
    .grs-toolbar-spacer { flex: 1; }
    body.light-mode .grs-toolbar-group, .grs-toolbar-group { background: rgba(255,255,255,0.9); }
    @media (max-width: 767px) {
      .grs-toolbar { height: 46px; padding: 0 10px; gap: 6px; overflow-x: auto; scrollbar-width: none; }
      .grs-toolbar::-webkit-scrollbar { display: none; }
      .grs-toolbar button { padding: 0 6px; min-width: 28px; font-size: 12px; }
      .grs-toolbar .grs-ratio-shape { display: none; }
      .grs-toolbar-spacer { flex: 0 0 0; }
      .grs-toolbar .grs-tb-label { display: none; }
    }
  `;

  function el(tag, attrs, html) {
    const node = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => node.setAttribute(k, v));
    if (html != null) node.innerHTML = html;
    return node;
  }

  // 比率を小さな四角で見せる（文字だけより一目で分かる）
  function ratioShape(ratio) {
    const [w, h] = ratio.split(':').map(Number);
    const scale = 12 / Math.max(w, h);
    return `<span class="grs-ratio-shape" style="width:${Math.round(w * scale)}px;height:${Math.round(h * scale)}px" aria-hidden="true"></span>`;
  }

  const nextFrame = () => new Promise(requestAnimationFrame);

  // 最後の場面を PNG にする
  async function saveLastFrame(cfg, button) {
    const adapter = cfg.adapter;
    const VE = window.GRSVideoExport;
    if (!adapter || !VE || VE.busy) return;
    if (!adapter.isReady()) { if (adapter.onNotReady) adapter.onNotReady(); return; }

    // 有料機能・透かしの判定は動画と同じ（BGM は画像に関係ないので外す）
    const stage = adapter.getStage();
    const features = ((adapter.getPaidFeatures ? adapter.getPaidFeatures() : null) || []).filter(f => f !== 'bgm');
    if (stage.classList.contains('grs-transparent')) features.push('transparent_export');
    if (window.GRSBackground && window.GRSBackground.isImage()) features.push('background_image');
    if (window.GRSLogo && window.GRSLogo.isOn()) features.push('custom_logo');
    if (window.GRSFonts && window.GRSFonts.isPremium()) features.push('premium_font');
    if (window.GRSPlan) {
      const result = await window.GRSPlan.gate(features, { from: 'png_frame' });
      if (result === 'cancel') return;
      if (result === 'strip') {
        if (adapter.stripPaidFeatures) adapter.stripPaidFeatures(features);
        if (window.GRSLogo && window.GRSLogo.isOn() && window.GRSPlan.lockedOf(features).includes('custom_logo')) window.GRSLogo.strip();
        if (window.GRSPlan.lockedOf(features).includes('premium_font') && window.GRSFonts) window.GRSFonts.strip();
      }
    }
    const watermark = window.GRSPlan ? !window.GRSPlan.canUse('no_watermark') : true;

    button.disabled = true;
    try { if (window.GRSFonts) await window.GRSFonts.ready(stage); } catch (e) {}
    const size = adapter.getSize();
    try {
      await adapter.beginExport({ watermark, fps: 30, size });
      // 最後の期間まで進め、順位の入れ替わりが落ち着くまで（約3秒ぶん）動かしてから描き写す
      const duration = adapter.getDurationMs();
      const frameMs = 1000 / 30;
      await adapter.renderAt(0, 0);
      await adapter.renderAt(duration, duration);
      for (let i = 0; i < 90; i++) await adapter.renderAt(duration, frameMs);
      await nextFrame();
      const waiting = VE.ensureImages(stage);
      if (waiting) await waiting;

      const canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext('2d');
      VE.paintStage(ctx, stage, size.width);
      if (watermark) VE.drawWatermark(ctx, size.width, size.height, 0);
      if (window.GRSLogo) { await window.GRSLogo.ready(); window.GRSLogo.draw(ctx, size.width, size.height); }

      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG を作れませんでした');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${cfg.fileBase || 'graphrace'}-last-frame.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) {
      // 外部画像が CORS を許可していないと canvas が汚れて toBlob が失敗する
      const message = err && err.name === 'SecurityError'
        ? '画像の一部が保存を許可していないため、PNG を作れませんでした'
        : 'PNG の保存に失敗しました';
      window.alert(message);
      if (window.grsTrack) window.grsTrack('js_error', { error_source: 'editor-toolbar', error_message: String(err && err.message || err).slice(0, 100) });
    } finally {
      try { await adapter.endExport(); } catch (e) {}
      button.disabled = false;
    }
  }

  function init(cfg) {
    if (!cfg || !cfg.host) return null;
    if (!document.getElementById('grsToolbarStyle')) {
      const style = el('style', { id: 'grsToolbarStyle' });
      style.textContent = CSS;
      document.head.appendChild(style);
    }

    const bar = el('div', { class: 'grs-toolbar', role: 'toolbar', 'aria-label': '編集ツールバー' });

    // 縦横比
    const select = cfg.aspectSelect;
    const ratioButtons = [];
    if (select) {
      const group = el('div', { class: 'grs-toolbar-group', role: 'group', 'aria-label': '縦横比' });
      RATIOS.forEach(ratio => {
        if (![...select.options].some(o => o.value === ratio)) return;
        const id = 'grsTbAspect_' + ratio.replace(':', 'x');
        const b = el('button', { type: 'button', id, 'data-track': 'tool_ui_click', 'aria-pressed': 'false', title: '縦横比 ' + ratio },
          ratioShape(ratio) + `<span>${ratio}</span>`);
        b.addEventListener('click', () => {
          select.value = ratio;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          sync();
        });
        b.dataset.ratio = ratio;
        ratioButtons.push(b);
        group.appendChild(b);
      });
      bar.appendChild(group);
    }

    bar.appendChild(el('div', { class: 'grs-toolbar-spacer' }));

    // 元に戻す・やり直す
    let undoBtn = null;
    let redoBtn = null;
    if (cfg.undo && cfg.redo) {
      const group = el('div', { class: 'grs-toolbar-group', role: 'group', 'aria-label': '編集の履歴' });
      undoBtn = el('button', { type: 'button', id: 'grsTbUndo', 'data-track': 'tool_ui_click', title: '元に戻す（⌘Z / Ctrl+Z）', 'aria-label': '元に戻す' }, ICON.undo);
      redoBtn = el('button', { type: 'button', id: 'grsTbRedo', 'data-track': 'tool_ui_click', title: 'やり直す（⇧⌘Z / Ctrl+Y）', 'aria-label': 'やり直す' }, ICON.redo);
      undoBtn.addEventListener('click', () => { cfg.undo(); sync(); });
      redoBtn.addEventListener('click', () => { cfg.redo(); sync(); });
      group.append(undoBtn, redoBtn);
      bar.appendChild(group);
    }

    // 最後の場面を PNG で保存
    let pngBtn = null;
    if (cfg.adapter) {
      const group = el('div', { class: 'grs-toolbar-group' });
      pngBtn = el('button', {
        type: 'button', id: 'grsTbPng', 'data-track': 'export_start', 'data-track-export-format': 'png_frame',
        title: '最後の場面を PNG 画像で保存（サムネイル用）'
      }, ICON.image + '<span class="grs-tb-label">最後の場面を画像に</span>');
      pngBtn.addEventListener('click', () => saveLastFrame(cfg, pngBtn));
      group.appendChild(pngBtn);
      bar.appendChild(group);
    }

    cfg.host.insertBefore(bar, cfg.host.firstChild);
    cfg.host.classList.add('has-grs-toolbar');
    // バーを差し込むとプレビュー枠が低くなる。ツールは読み込み直後にキャンバスの縮尺を決めているので、
    // 枠の大きさが変わったら縮尺を計算し直してもらう（他ツールから移ってきた直後に大きく表示される不具合の対策）
    if (typeof cfg.onLayoutChange === 'function') {
      const wrapper = cfg.host.querySelector('#chartAreaWrapper') || cfg.host;
      let last = '';
      let frame = 0;
      const refit = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => { try { cfg.onLayoutChange(); } catch (e) {} });
      };
      refit();
      if (typeof ResizeObserver !== 'undefined') {
        new ResizeObserver(entries => {
          const r = entries[0] && entries[0].contentRect;
          const key = r ? Math.round(r.width) + 'x' + Math.round(r.height) : '';
          if (key === last) return;
          last = key;
          refit();
        }).observe(wrapper);
      }
    }

    // 状態の同期：縦横比はツール側のコードが value を直接書き換えることがある（幅を手で変えると custom、
    // 保存データの復元など）ので、軽い間隔で見に行く
    function sync() {
      if (select) {
        ratioButtons.forEach(b => {
          const on = select.value === b.dataset.ratio;
          b.classList.toggle('is-active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      }
      if (undoBtn) undoBtn.disabled = !(cfg.canUndo && cfg.canUndo());
      if (redoBtn) redoBtn.disabled = !(cfg.canRedo && cfg.canRedo());
      if (pngBtn && !(window.GRSVideoExport && window.GRSVideoExport.busy)) pngBtn.disabled = !cfg.adapter.isReady();
    }
    sync();
    setInterval(sync, 400);
    document.addEventListener('input', () => setTimeout(sync, 0), true);
    document.addEventListener('change', () => setTimeout(sync, 0), true);
    document.addEventListener('keyup', () => setTimeout(sync, 0), true);

    return { element: bar, sync };
  }

  window.GRSEditorToolbar = { init };
})();
