#!/usr/bin/env node
/* GraphRace Studio の共有リンクを作る。CSV（＋設定の JSON）→ 開くと同じグラフが再現されるリンク。Node 標準だけで動く（Node 16 以上）。
 * Make a GraphRace Studio share link from a CSV (and optional settings JSON). Node standard library only.
 *
 *   node make_link.mjs data.csv --tool bar-chart-race --name "GDP ranking" \
 *     --settings '{"titleInput":"GDP (USD trillions)","sourceInput":"Source: World Bank","aspectRatioPreset":"16:9"}'
 *
 * CSV: row 1 = header. Columns: name, [Category,] Image URL, period1, period2, ... (oldest -> newest)
 * --tool bar-chart-race | regular-chart | pie-chart-race (bar | line | pie also work)
 * --settings JSON text or a path to a JSON file (setting names from the AI guide). telops / customBarColors /
 *            customCategoryColors may sit in the same object.
 * --lang en  English tool screen.  --expire-days N  validity (default 30, 0 = no expiry).
 * --base     site address (default https://graphrace-studio.com; http://localhost:PORT to test locally).
 * --html FILE  also write a small web page with an "Open in GraphRace Studio" button (and the link to copy).
 *             Use it when the link is over 8,000 characters: chat apps cut long links, but a file keeps it whole.
 * Prints the link on stdout. Nothing is sent anywhere.
 */
import fs from 'node:fs';
import zlib from 'node:zlib';

const TOOLS = { bar: 'bar-chart-race', line: 'regular-chart', pie: 'pie-chart-race' };
const LIFTED = ['telops', 'customBarColors', 'customCategoryColors'];

function columnName(i) {
  let name = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      rows.push(row); row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(c => c.trim())).filter(r => r.some(c => c));
}

// 見出しの行 → [カテゴリ列があるか, 画像列があるか]（期間の見出しは数字で始まる）
function detectRoles(head) {
  const isPeriod = h => /^\s*[0-9０-９]/.test(h || '');
  let lead = 0;
  while (lead < 2 && lead + 1 < head.length && head[lead + 1].trim() && !isPeriod(head[lead + 1])) lead++;
  if (lead === 2) return [true, true];
  if (lead === 1) return /^(カテゴリ|カテゴリー|category)$/i.test(head[1].trim()) ? [true, false] : [false, true];
  return [false, head.length > 1 && !head[1].trim()];
}

export function makeLink(csvText, { tool = 'bar-chart-race', name = '', settings = {}, base = 'https://graphrace-studio.com', lang = '', expireDays = 30 } = {}) {
  tool = TOOLS[tool] || tool;
  if (!Object.values(TOOLS).includes(tool)) throw new Error('tool must be bar-chart-race, regular-chart or pie-chart-race');
  const table = parseCsv(csvText);
  if (table.length < 2 || table[0].length < 3) throw new Error('CSV needs a header row, at least 1 data row and 3 columns');
  const width = Math.max(...table.map(r => r.length));
  const columns = Array.from({ length: width }, (_, i) => columnName(i));
  const rows = table.map(r => Object.fromEntries(columns.map((col, i) => [col, r[i] ?? ''])));
  const [cat, img] = detectRoles(table[0]);
  const merged = { useCategoryColumn: cat, useImageColumn: img };
  if (cat) Object.assign(merged, { barColorMode: 'category', showCategoryLegend: true });
  const extra = {};
  for (const [key, value] of Object.entries(settings)) (LIFTED.includes(key) ? extra : merged)[key] = value;
  const obj = { version: 1, tool, src: 'ai', name: name || merged.titleInput || '', data: { columns, rows }, settings: merged };
  if (expireDays) obj.exp = Math.floor(Date.now() / 1000) + expireDays * 86400;
  Object.assign(obj, extra);
  const token = zlib.deflateSync(Buffer.from(JSON.stringify(obj), 'utf8'), { level: 9 }).toString('base64url');
  return `${base.replace(/\/$/, '')}/${tool}/app/${lang === 'en' ? '?lang=en' : ''}#p=1.${token}`;
}

// 長いリンクを渡すための1枚のページ（開くボタン付き）。文言は lang に合わせる
export function htmlPage(url, { title = '', lang = '', expireDays = 30 } = {}) {
  const en = lang === 'en';
  const esc = x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const t = title || (en ? 'GraphRace Studio chart' : 'GraphRace Studio のグラフ');
  const L = en
    ? { open: 'Open in GraphRace Studio', lead: 'Opens the chart with the data and settings already filled in. Export the video in your browser.', copy: 'Copy link', done: 'Copied', exp: `This link is valid for ${expireDays} days.`, chk: 'AI-made numbers can be wrong. Check the figures against the sources before you publish.' }
    : { open: 'GraphRace Studio で開く', lead: 'データと設定が入った状態でグラフが開きます。動画の書き出しは、開いたブラウザで行います。', copy: 'リンクをコピー', done: 'コピーしました', exp: `このリンクは作成から${expireDays}日間有効です。`, chk: 'AIの数値は間違っていることがあります。公開する前に、必ず出典で数値を確かめてください。' };
  return `<!DOCTYPE html><html lang="${en ? 'en' : 'ja'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${esc(t)}</title><style>body{font-family:system-ui,sans-serif;max-width:640px;margin:48px auto;padding:0 20px;color:#222;line-height:1.6}` +
    `h1{font-size:1.3rem}a.b{display:inline-block;background:#2563eb;color:#fff;text-decoration:none;font-weight:700;padding:14px 28px;border-radius:10px;margin:12px 0}` +
    `textarea{width:100%;height:5em;font-size:12px;word-break:break-all}button{padding:8px 14px;margin-top:6px}.n{font-size:.9rem;color:#555}</style></head><body>` +
    `<h1>${esc(t)}</h1><p>${L.lead}</p><p><a class="b" href="${esc(url)}" target="_blank" rel="noopener">${L.open}</a></p>` +
    `<textarea id="u" readonly>${esc(url)}</textarea><br><button id="c" type="button">${L.copy}</button>` +
    `<p class="n">${expireDays ? L.exp : ''}<br>${L.chk}</p>` +
    `<script>document.getElementById('c').onclick=function(){var u=document.getElementById('u');u.select();` +
    `(navigator.clipboard?navigator.clipboard.writeText(u.value):Promise.reject()).catch(function(){document.execCommand('copy')});this.textContent='${L.done}'}</script></body></html>`;
}

function main() {
  const args = process.argv.slice(2);
  const opt = { tool: 'bar-chart-race', name: '', settings: '', lang: '', 'expire-days': '30', base: 'https://graphrace-studio.com' };
  let file = '';
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
    else file = args[i];
  }
  if (!file) { console.error('usage: node make_link.mjs data.csv [--tool bar] [--name ...] [--settings JSON|file] [--lang en] [--expire-days 30] [--base URL] [--html page.html]'); process.exit(2); }
  let settings = {};
  if (opt.settings) settings = JSON.parse(fs.existsSync(opt.settings) ? fs.readFileSync(opt.settings, 'utf8') : opt.settings);
  const url = makeLink(fs.readFileSync(file, 'utf8'), { tool: opt.tool, name: opt.name, settings, base: opt.base, lang: opt.lang, expireDays: Number(opt['expire-days']) });
  if (url.length > 8000 && !opt.html) console.error(`warning: link is ${url.length} characters; some chat apps cut links over about 8000. Add --html page.html to hand over a page with an open button, or use fewer items/periods.`);
  if (url.length > 60000) { console.error('link is too long (over 60000 characters); the tool will not open it. Reduce the data.'); process.exit(1); }
  if (opt.html) {
    const title = settings.titleInput || opt.name;
    fs.writeFileSync(opt.html, htmlPage(url, { title, lang: opt.lang, expireDays: Number(opt['expire-days']) }));
    console.error(`wrote ${opt.html} (give this file to the user; the link is also printed below)`);
  }
  console.log(url);
}
if (import.meta.url === `file://${process.argv[1]}`) { try { main(); } catch (e) { console.error('error: ' + e.message); process.exit(1); } }
