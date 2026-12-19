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

function main() {
  const args = process.argv.slice(2);
  const opt = { tool: 'bar-chart-race', name: '', settings: '', lang: '', 'expire-days': '30', base: 'https://graphrace-studio.com' };
  let file = '';
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
    else file = args[i];
  }
  if (!file) { console.error('usage: node make_link.mjs data.csv [--tool bar] [--name ...] [--settings JSON|file] [--lang en] [--expire-days 30] [--base URL]'); process.exit(2); }
  let settings = {};
  if (opt.settings) settings = JSON.parse(fs.existsSync(opt.settings) ? fs.readFileSync(opt.settings, 'utf8') : opt.settings);
  const url = makeLink(fs.readFileSync(file, 'utf8'), { tool: opt.tool, name: opt.name, settings, base: opt.base, lang: opt.lang, expireDays: Number(opt['expire-days']) });
  if (url.length > 8000) console.error(`warning: link is ${url.length} characters; some chat apps cut links over about 8000. Use fewer items/periods.`);
  if (url.length > 60000) { console.error('link is too long (over 60000 characters); the tool will not open it. Reduce the data.'); process.exit(1); }
  console.log(url);
}
if (import.meta.url === `file://${process.argv[1]}`) { try { main(); } catch (e) { console.error('error: ' + e.message); process.exit(1); } }
