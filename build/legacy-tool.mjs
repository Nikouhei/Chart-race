/*
 * 格付けダービー（競馬風ランキング動画メーカー）のツール部分を、4ページ（日本語/英語 × 2D/3D）に埋め込むための部品。
 *
 * ツールの HTML・CSS・JS の正（マスター）は src/derby-tool/。
 *   tool.css  … ページ全体の見た目（LP とツール）
 *   tool.html … <section id="tool"> … </section>。{{MODE}} などの置き換え箇所がある
 *   *.js      … ツールのスクリプト（<script is:inline> の中身）。下の TOOL_PARTS の順に1本へ連結する
 *               race/（画面に依存しないレース計算） draw/（キャンバス描画） audio/（音） ui/（画面の操作）
 * 2D と 3D は別ページ（2D: /horse-race-2d-ranking-maker/、3D: /horse-race-ranking-maker/）。
 * ページが違っても同じファイルを使い、モードは <section id="tool" data-tool-mode> で固定する。
 *   ・日本語ページ … そのまま
 *   ・英語ページ  … ツール本体（HTML）の文言をビルド時に英語へ置き換える（スクリプトの文言は実行時に shared/i18n.js が置き換える）
 * 相対パス（assets/・vendor/・real3d.js・real3d-sim.js・../shared/）は /horse-race-ranking-maker/（素材の置き場）を指す絶対パスに直す。
 */
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './legacy-files.mjs';
import { createTranslator, translateHtml } from './i18n-node.mjs';
import { PAGES } from '../src/i18n/routes.mjs';
import { includeDrafts } from '../src/i18n/utils.mjs';

// ツール本体のスクリプト。上から順に連結して1本にする（あとの部品は前の部品の変数・関数を使うので、順番を変えない）
const TOOL_PARTS = [
  'config.js',
  'ui/entries.js',
  'ui/draw-state.js',
  'ui/order.js',
  'ui/coat.js',
  'ui/settings-store.js',
  'draw/canvas.js',
  'draw/runners.js',
  'race/pace-curves.js',
  'race/sim.js',
  'ui/race-engine.js',
  'draw/scene.js',
  'ui/theme-cards.js',
  'draw/themes.js',
  'audio/settings.js',
  'draw/intro-card.js',
  'audio/sound.js',
  'ui/playback.js',
  'ui/real3d-bridge.js',
  'ui/panel.js',
  'ui/announce.js',
  'ui/roster.js',
  'ui/prize.js',
  'ui/result-log.js',
  'ui/event-resume.js',
  'ui/event-setup.js',
  'ui/live.js',
  'ui/export.js',
  'init.js',
];

function between(src, startRe, endStr, from = 0) {
  const m = startRe.exec(src.slice(from));
  if (!m) return null;
  const start = from + m.index;
  const end = src.indexOf(endStr, start);
  if (end < 0) return null;
  return { start, end: end + endStr.length, text: src.slice(start, end + endStr.length) };
}

// スクリプトの中の相対パス
function rewriteJsPaths(code, base) {
  return code
    .replace(/(["'`])\.\.\/shared\//g, '$1/shared/')
    .replace(/(["'`])(vendor\/|assets\/|real3d(?:-sim)?\.js)/g, `$1${base}$2`)
    .replace(/assetsBase\s*:\s*"assets"/g, `assetsBase:"${base}assets"`);
}

// HTML の属性の相対パス（${...} で組み立てているものは触らない）
function rewriteHtmlPaths(html, base) {
  return html
    .replace(/(src|href|srcset|poster)="\.\.\/shared\//g, '$1="/shared/')
    .replace(/(src|href|srcset|poster)="(?!https?:|\/|#|data:|mailto:|blob:|\$\{)([^"]+)"/g, `$1="${base}$2"`);
}

/**
 * @param {string} locale 'ja' | 'en'
 * @param {'classic'|'real'} mode classic=2D（競馬風）/ real=3D（リアル競馬風）
 */
export function horseRaceParts(locale, mode) {
  if (mode !== 'classic' && mode !== 'real') throw new Error(`horseRaceParts: mode が不正です: ${mode}`);
  const dir = 'horse-race-ranking-maker';
  const base = `/${dir}/`;   // 素材（assets/・vendor/・real3d.js）の置き場。2D のページからも同じ場所を使う
  const toolDir = path.join(ROOT, 'src', 'derby-tool');
  const read = (f) => fs.readFileSync(path.join(toolDir, f), 'utf-8');

  const urlOf = (id) => {
    const p = PAGES.find((x) => x.id === id);
    const u = p && (p.paths[locale] || p.paths.ja);
    if (!u) throw new Error(`routes.mjs に ${id} がありません`);
    return u;
  };

  // lottery.js（抽選の部分）・heats.js（名簿と組分け）・lineup.js（レース前の出走表）をツール本体の前に連結して、同じスクリプトとして埋め込む
  const tool = TOOL_PARTS.map(read).join('');
  let script = rewriteJsPaths(read('lottery.js') + '\n' + read('heats.js') + '\n' + read('lineup.js') + '\n' + tool, base);
  // 相対パスが残っていたら、ページの場所によっては読み込めないのでビルドを止める
  const leftover = script.match(/["'`](\.\/)?(assets|vendor)\/[^"'`]*/);
  if (leftover) throw new Error(`${dir} のスクリプトに相対パスが残っています: ${leftover[0]}`);

  // ツール本体。モード・別ページへのリンクを差し込んでから、英語なら文言を置き換える
  let html = read('tool.html')
    .replace(/\{\{MODE\}\}/g, mode)
    .replace(/\{\{URL_2D\}\}/g, urlOf('horse-race-2d'))
    .replace(/\{\{URL_3D\}\}/g, urlOf('horse-race'))
    .replace(/\{\{CUR_2D\}\}/g, mode === 'classic' ? ' aria-current="page"' : '')
    .replace(/\{\{CUR_3D\}\}/g, mode === 'real' ? ' aria-current="page"' : '');
  // 使い方ガイドの入口（レール下のタブ＋パネル）。日本語で、ガイドのページが出力されるときだけ入れる（英語・下書きのときは取り除く）
  const guideId = mode === 'classic' ? 'horse-race-2d-guide' : 'horse-race-guide';
  const guidePage = PAGES.find((x) => x.id === guideId);
  const guideOn = locale === 'ja' && !!(guidePage && guidePage.paths.ja) && (!(guidePage.drafts || []).includes('ja') || includeDrafts());
  if (guideOn) {
    html = html
      .replace(/\{\{GUIDE_URL\}\}/g, guidePage.paths.ja)
      .replace(/\{\{AI_DOC\}\}/g, mode === 'classic' ? 'horse-race-2d' : 'horse-race-3d')
      .replace(/\{\{AI_TOOL\}\}/g, mode === 'classic' ? '格付けダービー（2D）' : '格付けダービー（3D）');
    // ガイドのパネルは、そのモードに無い項目（2D に無い「コース・展開・脚質」など）のリンクを出さない（飛び先の節がないため）
    html = html.replace(mode === 'classic' ? /<li class="mode-real">[\s\S]*?<\/li>\s*/g : /<li class="mode-classic">[\s\S]*?<\/li>\s*/g, '');
  } else {
    html = html
      .replace(/<!--GUIDE-RAIL-->[\s\S]*?<!--\/GUIDE-RAIL-->/, '')
      .replace(/<!--GUIDE-PANEL-->[\s\S]*?<!--\/GUIDE-PANEL-->/, '');
  }
  html = rewriteHtmlPaths(html, base);
  if (locale !== 'ja') {
    const translate = createTranslator(locale, ['common', 'horse-race']);
    const tool = translateHtml(html, translate);
    if (tool.missing.length) {
      console.warn(`[i18n] ${dir} (${mode}) のツール部分に訳がない文言 ${tool.missing.length} 件:`, tool.missing);
    }
    html = tool.html;
  }

  // <style> の中の url(相対パス) も直す
  const css = read('tool.css')
    .replace(/url\((["']?)(?!https?:|\/|data:)([^"')]+)\1\)/g, `url($1${base}$2$1)`);

  return { css, toolHtml: html, script };
}

// 日本語版ページの最初の <style> を取り出す（英語版で同じ見た目を使うため）。url(相対) はそのページの場所を基準に直す
export function legacyCss(relFile) {
  // 日本語版LPを Astro に移したあとは src/pages/<ツール>/index.astro を読む
  const astro = path.join('src', 'pages', relFile.replace(/\.html$/, '.astro'));
  const file = fs.existsSync(path.join(ROOT, relFile)) ? relFile : astro;
  const src = fs.readFileSync(path.join(ROOT, file), 'utf-8');
  const style = between(src, /<style(?: is:inline)?>/, '</style>');
  if (!style) throw new Error(`${relFile} に <style> がありません`);
  const base = '/' + path.posix.dirname(relFile).replace(/^\.$/, '') + '/';
  return style.text
    .replace(/^<style[^>]*>/, '').replace(/<\/style>$/, '')
    .replace(/url\((["']?)(?!https?:|\/|data:)([^"')]+)\1\)/g, (m, q, p) => `url(${q}${path.posix.normalize(base + p)}${q})`);
}
