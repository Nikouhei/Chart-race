// 結果発表の効果音の候補を ElevenLabs の Sound Effects API で作る(開発用。サイトには載せない)。
//
//   node build/gen-announce-sfx.mjs            … 作るものの一覧だけ表示(API は呼ばない・クレジットも減らない)
//   node build/gen-announce-sfx.mjs --go       … 実際に作る(クレジットを使う)
//   node build/gen-announce-sfx.mjs --go --only=drumroll --variants=2
//
// API キーは、環境変数 ELEVENLABS_API_KEY か、ホームの ~/.elevenlabs_key(1行・自分だけ読める権限。BGM 生成と共通)から読む。
// リポジトリには置かない。画面やログにも出さない。
// 候補は ~/Desktop/announce-sfx-candidates/ に書き出す(リポジトリの外。聴いて選ぶ用)。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SPECS = [
  { id: 'drumroll', sec: 3, text: 'Orchestral snare drum roll, steadily building in intensity from quiet to loud, dry close-mic sound, awards ceremony suspense, no music, no other sounds' },
  { id: 'timpani', sec: 2.5, text: 'A single deep orchestral timpani hit with a natural concert hall reverb tail, cinematic, no other sounds' },
  { id: 'timpani2', sec: 2.5, text: 'Loud, powerful single timpani strike, full-bodied deep boom with strong punchy attack, close-miked, big concert hall reverb tail, cinematic impact, maximum volume, no other sounds' },
  { id: 'cymbal', sec: 4, text: 'A single big orchestral crash cymbal hit, bright and full, with a long shimmering decay, awards ceremony reveal accent, close-miked, no other sounds' },
  { id: 'cymbal2', sec: 4, text: 'Dramatic concert bass drum and crash cymbal hit together, big impact, long ringing cymbal tail, game show winner reveal, no music, no other sounds' },
  { id: 'fanfare', sec: 4, text: 'Short elegant brass fanfare played by trumpets and French horns, major key, formal awards ceremony reveal, ending on a held triumphant chord, no drums' },
  { id: 'shimmer', sec: 3, text: 'Soft rising shimmer of glass bells and gentle chimes, elegant and refined, a quiet sparkle for a winner reveal, no melody' },
  { id: 'applause', sec: 6, text: 'Polite applause from a medium-sized banquet hall, steady and warm, no cheering, no whistling' },
];

const args = process.argv.slice(2);
const go = args.includes('--go');
const only = (args.find(a => a.startsWith('--only=')) || '').slice(7);
const variants = Math.max(1, Math.min(6, +(args.find(a => a.startsWith('--variants=')) || '--variants=3').slice(11) || 3));
const from = Math.max(1, +(args.find(a => a.startsWith('--from=')) || '--from=1').slice(7) || 1);   // 続きから作る(例: --from=2 は2案目から)
const outDir = path.join(os.homedir(), 'Desktop', 'announce-sfx-candidates');
const list = SPECS.filter(s => !only || s.id === only);

function readKey() {
  // 既存の ~/.elevenlabs_key(BGM 生成と同じ。gen-derby-bgm.mjs)を優先。API キー本体は sk_ で始まる(キーIDは使えない)
  const cands = [process.env.ELEVENLABS_API_KEY, ...['.elevenlabs_key', '.elevenlabs-key'].map(n => {
    const f = path.join(os.homedir(), n);
    return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  })];
  return cands.map(x => (x || '').trim()).find(x => x.startsWith('sk_')) || '';
}

console.log(`作る効果音: ${list.map(s => s.id).join(', ')} × ${variants} 案 = ${list.length * variants} 本`);
list.forEach(s => console.log(`  - ${s.id} (${s.sec}秒): ${s.text}`));
if (!go) { console.log('\n(確認のみ。作るには --go を付ける)'); process.exit(0); }

const key = readKey();
if (!key) { console.error('API キー(sk_ で始まるもの)がありません。~/.elevenlabs_key に1行で置くか、ELEVENLABS_API_KEY を設定してください。'); process.exit(1); }
fs.mkdirSync(outDir, { recursive: true });

for (const s of list) {
  for (let v = from; v <= variants; v++) {
    const res = await fetch('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128', {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: s.text, duration_seconds: s.sec, prompt_influence: 0.6 }),
    });
    if (!res.ok) {
      const body = (await res.text()).slice(0, 300).replace(key, '[MASKED]');
      console.error(`× ${s.id}-${v}: ${res.status} ${body}`);
      if (res.status === 401 || res.status === 402 || res.status === 429) process.exit(1);   // キー不正・クレジット不足・上限は、続けても同じ
      continue;
    }
    const file = path.join(outDir, `${s.id}-${v}.mp3`);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    console.log(`○ ${file}`);
  }
}
console.log('\n聴いて、気に入ったものを教えてください。');
