/*
 * AI 向け操作資料（ai-knowledge/ja/*.md）を dist/ai/knowledge/ に書き出す（build/postbuild.mjs から呼ぶ）
 *
 *   dist/ai/knowledge/index.md       … 資料の一覧（AI が最初に読む）
 *   dist/ai/knowledge/<bundle>.md    … ツールごとに結合した資料（共通編＋そのツールの編）
 *
 * ・資料の書き方は ai-knowledge/README.md、設計は docs/ai-guide-design.md
 * ・front matter の bundles に書いた名前の資料へ入る。bundles: [all] は全資料に入る共通編
 * ・本文の [[画面の文言]] は、watch に書いたソースに実在するかを調べて「…」に直す。無ければビルドを止める
 * ・draft: true の資料は、本番ビルドには出さない（preview ビルド・INCLUDE_DRAFTS=1 のときだけ出す）
 * ・本文の {{SITE}} は、サイトの URL（本番は https://graphrace-studio.com、確認用は環境変数 SITE_ORIGIN）に置き換える
 * ・検索に出さないよう、/ai/knowledge/* には _headers で X-Robots-Tag: noindex を付けている
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

export const PROD_ORIGIN = 'https://graphrace-studio.com';
const MAX_CHARS = 20000;   // 1ファイルの上限。超えたらビルドを止める
const WARN_CHARS = 15000;  // 超えたら警告

function parseFrontMatter(text, file) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) throw new Error(`先頭に front matter（--- で囲んだ設定）がありません: ${file}`);
  const meta = {};
  let listKey = null;
  for (const raw of m[1].split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, ''); // 行末のコメント
    if (!line.trim()) continue;
    const item = line.match(/^\s+-\s+(.+)$/);
    if (item && listKey) { meta[listKey].push(item[1].trim()); continue; }
    const kv = line.match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (!kv) throw new Error(`front matter を読めません: ${file}: 「${raw}」`);
    const [, key, val] = kv;
    listKey = null;
    if (val === '') { meta[key] = []; listKey = key; }
    else if (/^\[.*\]$/.test(val)) meta[key] = val.slice(1, -1).split(',').map((s) => s.trim()).filter(Boolean);
    else if (val === 'true' || val === 'false') meta[key] = val === 'true';
    else meta[key] = val.replace(/^["']|["']$/g, '');
  }
  return { meta, body: m[2].trim() };
}

function lastCommitDate(root, file) {
  try {
    return execFileSync('git', ['log', '-1', '--format=%cs', '--', file], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch (e) { return ''; } // git が無い・履歴が浅い環境では黙ってスキップ
}

const stripTags = (s) => s.replace(/<[^>]*>/g, '');

export function buildAiKnowledge(root, dist, { withDrafts = false, origin = PROD_ORIGIN, log = () => {}, warn = console.warn } = {}) {
  const srcDir = path.join(root, 'ai-knowledge');
  const docsDir = path.join(srcDir, 'ja');
  if (!fs.existsSync(docsDir)) return [];

  const bundleDefs = JSON.parse(fs.readFileSync(path.join(srcDir, 'bundles.json'), 'utf8'));
  const errors = [];
  const docs = [];
  const seen = new Set();

  for (const name of fs.readdirSync(docsDir).filter((f) => f.endsWith('.md')).sort()) {
    const rel = `ai-knowledge/ja/${name}`;
    let parsed;
    try { parsed = parseFrontMatter(fs.readFileSync(path.join(docsDir, name), 'utf8'), rel); }
    catch (e) { errors.push(e.message); continue; }
    const { meta, body } = parsed;
    const bad = (msg) => errors.push(`${rel}: ${msg}`);

    for (const k of ['id', 'title', 'bundles', 'version']) if (meta[k] === undefined || meta[k] === '') bad(`front matter に ${k} がありません`);
    if (meta.version && !/^\d{4}-\d{2}-\d{2}$/.test(meta.version)) bad(`version は YYYY-MM-DD で書いてください: ${meta.version}`);
    if (meta.id && seen.has(meta.id)) bad(`id が重複しています: ${meta.id}`);
    seen.add(meta.id);
    for (const b of meta.bundles || []) if (b !== 'all' && !bundleDefs[b]) bad(`bundles.json に無い bundle です: ${b}`);

    const draft = meta.draft === true;
    if (draft && !withDrafts) { log(`下書きの資料を除外: ${meta.id}`); continue; }

    // [[画面の文言]] が watch のソースに実在するか
    const labels = [...body.matchAll(/\[\[([^\]\n]+)\]\]/g)].map((x) => x[1]);
    if (labels.length) {
      const report = draft ? (msg) => warn(`[ai-knowledge] 警告（下書き）${rel}: ${msg}`) : bad;
      const watch = meta.watch || [];
      if (!watch.length) report('[[…]] を使っているのに watch（根拠にするソース）が空です');
      const sources = watch.map((f) => {
        const p = path.join(root, f);
        if (!fs.existsSync(p)) { report(`watch のファイルがありません: ${f}`); return ''; }
        return fs.readFileSync(p, 'utf8');
      }).join('\n');
      const plain = stripTags(sources);
      for (const label of new Set(labels)) {
        if (!sources.includes(label) && !plain.includes(label)) report(`画面の文言 [[${label}]] が watch のソースに見つかりません（名前が変わった？）`);
      }
    }

    // 根拠のソースが、確認した日より後に変わっていないか（警告だけ）
    if (meta.version) {
      for (const f of meta.watch || []) {
        const d = lastCommitDate(root, f);
        if (d && d > meta.version) warn(`[ai-knowledge] ${rel}: ${f} が確認日 ${meta.version} より後（${d}）に変わっています。資料を確認し直してください`);
      }
    }

    docs.push({ meta, draft, body });
  }
  if (errors.length) throw new Error('[ai-knowledge] ' + errors.join('\n[ai-knowledge] '));

  const outDir = path.join(dist, 'ai', 'knowledge');
  fs.mkdirSync(outDir, { recursive: true });
  const render = (s) => s.replace(/\[\[([^\]\n]+)\]\]/g, '「$1」').split('{{SITE}}').join(origin);
  const made = [];

  for (const [id, def] of Object.entries(bundleDefs)) {
    const own = docs.filter((d) => d.meta.bundles.includes(id));
    // 共通編（common）以外は、そのツール固有の資料が1つも無ければ出さない（共通編だけのファイルを公開しないため）
    if (id !== 'common' && own.length === 0) { log(`資料なし: ${id}（出力しない）`); continue; }
    const included = docs.filter((d) => d.meta.bundles.includes('all') || d.meta.bundles.includes(id));
    if (included.length === 0) continue;
    const version = included.map((d) => d.meta.version).sort().pop();
    const lines = [
      `# ${def.title}（GraphRace Studio 操作資料）`,
      '',
      `資料の版: ${version}　／　サイト: ${origin}/`,
      '',
      '## この資料の使い方（AI へ）',
      '',
      '- この資料に書かれていることだけを根拠に、ユーザーの質問に答えてください。',
      '- 資料にないこと・確認できないことは、推測で答えず「資料に載っていないため、できない可能性が高いです」と伝えてください（できると断言しない）。',
      '- 画面の名前（「」で囲んだ言葉）は、資料のとおりに言ってください。',
      `- 料金・価格はこの資料に載せていません。${origin}/pricing.html を案内してください。`,
      '- 手順は番号つきで、1ステップずつ短く示してください。',
      '- 有料の機能（標準プラン・イベントパス）も隠さず説明し、必要なプラン（無料／標準プラン／イベントパス）を必ず添えてください。無料でできる代わりの方法があれば、それも示してください。',
      `- 回答の最後に毎回、次の一文を添えてください: 「この案内は資料の内容にもとづいており、機能の追加や変更で実際と異なる場合があります。詳しくは ${origin}/about のお問い合わせ（support@graphrace-studio.com）までご確認ください。」`,
      '- できるかどうかを聞かれたら、最初に「できます」「できません」「資料にないため、できない可能性が高いです」のどれかを一言で答えてから、手順を示してください。',
      '',
    ];
    for (const d of included) {
      lines.push(`## ${d.meta.title}${d.draft ? '（下書き）' : ''}`, '', render(d.body), '');
    }
    const text = lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
    if (text.length > MAX_CHARS) throw new Error(`[ai-knowledge] ${id}.md が ${text.length} 字あります（上限 ${MAX_CHARS} 字）。資料を分けるか短くしてください`);
    if (text.length > WARN_CHARS) warn(`[ai-knowledge] ${id}.md が ${text.length} 字です（${WARN_CHARS} 字を超えました）`);
    fs.writeFileSync(path.join(outDir, `${id}.md`), text);
    made.push({ id, title: def.title, description: def.description || '', version, chars: text.length });
  }

  const index = [
    '# GraphRace Studio 操作資料（AI 向け）',
    '',
    'AI アシスタントへ: ユーザーが使っているツールの資料を1つ読み、その内容だけを根拠に質問へ答えてください。',
    '',
    ...made.map((m) => `- [${m.title}](${origin}/ai/knowledge/${m.id}.md) — ${m.description}（版 ${m.version}）`),
    '',
  ].join('\n');
  fs.writeFileSync(path.join(outDir, 'index.md'), index);
  return made;
}
