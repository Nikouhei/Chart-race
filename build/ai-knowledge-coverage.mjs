// ツール画面の部品（ラベル・ボタン・見出し・選択肢）のうち、ai-knowledge の資料に1度も出てこないものを一覧する。
// 使い方: node build/ai-knowledge-coverage.mjs   （機能を足したあと「資料に書き漏れがないか」の確認用。ビルドは止めない）
// 数字違いの選択肢（「重賞風 2」など）や画面移動だけのボタンは、ai-knowledge/coverage-ignore.txt に書くと除外できる。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const norm = (s) => s.replace(/[\s　]+/g, '');

const html = fs.readFileSync(path.join(root, 'src/derby-tool/tool.html'), 'utf8')
  .replace(/<svg[\s\S]*?<\/svg>/g, '')
  .replace(/<!--[\s\S]*?-->/g, '');

const dir = path.join(root, 'ai-knowledge/ja');
const docs = fs.readdirSync(dir).filter((f) => f.endsWith('.md'))
  .map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n')
  .replace(/\[\[|\]\]/g, '');
const D = norm(docs);

const ignoreFile = path.join(root, 'ai-knowledge/coverage-ignore.txt');
const ignore = new Set(fs.existsSync(ignoreFile)
  ? fs.readFileSync(ignoreFile, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  : []);

const seen = new Set();
const missing = [];
const re = /<(label|summary|button|h3|h4|option|legend|a)\b[^>]*>([\s\S]*?)<\/\1>/g;
let m;
while ((m = re.exec(html))) {
  let t = m[2].replace(/<span class="info-tip"[\s\S]*?<\/span><\/span>/g, '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  t = t.replace(/🔒\s*イベントパス$/u, '').replace(/^[\p{Extended_Pictographic}⬇✓✕▶↻↺⏸⏭\s]+/u, '').trim();   // 🔒の印と、先頭の絵文字は比べない
  if (t.length < 2 || /^[\d%.\s]+$/.test(t) || seen.has(t)) continue;
  seen.add(t);
  if (ignore.has(t)) continue;
  const key = norm(t);
  const key2 = key.replace(/[（(].*?[）)]/g, '');
  if (!D.includes(key) && !(key2.length >= 2 && D.includes(key2))) missing.push(`${m[1].padEnd(8)} ${t.slice(0, 70)}`);
}
console.log(`画面の部品 ${seen.size} 件のうち、資料にないもの ${missing.length} 件`);
missing.forEach((l) => console.log(l));
