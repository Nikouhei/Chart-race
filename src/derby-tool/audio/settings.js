/* ================= サウンド(ファンファーレ・歓声・蹄の音) =================
   音は「動画の時刻表(marks)」から1本の音声に組み立てる(OfflineAudioContext)。
   プレビューはその音声を再生位置に合わせて流し、書き出しは同じ音声を動画に入れる。
   そのため、どちらでも同じ音が同じタイミングで鳴る。
   marks = { intro:出馬表の終わり, start:ゲートが開く, firstGoal:1着の入線, thirdGoal:3頭目の入線(2頭のときは最後の馬),
             allGoal:最後の馬の入線, slowA/slowB:ゴール前スロー, total:動画の長さ } [秒] */
const SOUND_BASE="assets/audio/";
/* ファンファーレの長さ[秒]。出走前シーンの長さをこれで決める(レースを組む時点で
   音声を読み込み終えている必要がないよう、ファイルの実測値を持っておく) */
const FANFARES={
  "grade-1":14.21,"grade-2":13.92,"grade-3":12.59,
  "normal-1":9.43,"normal-2":9.12,"normal-3":8.62,
  "bugle-1":9.17,"bugle-2":8.75,"bugle-3":9.22,"bugle-4":9.69,
};
const FANFARE_TAIL=1.3;      // ファンファーレが終わってからゲートが開くまでの静けさ
const CLASSIC_BOARD_HOLD=2.5; // 競馬風: 全馬ゴール後に結果掲示板を映す秒数(書き出し)
/* スタート前の演出は「なし / カウントダウン / ファンファーレ」から1つ(#countdown)。
   ファンファーレとカウントダウンは重ねない */
function fanfareId(){
  if(!SOUND_READY)return null;
  if(document.getElementById("countdown").value!=="fanfare")return null;
  const v=document.getElementById("fanfare").value;
  return FANFARES[v]?v:null;
}
/* 出走前シーンの秒数。ファンファーレでなければ0 */
function introSecFor(){
  const id=fanfareId();
  return id?FANFARES[id]+FANFARE_TAIL:0;
}
function soundVolume(){ return Math.max(0,Math.min(1,(+document.getElementById("volume").value||0)/100)); }
/* ファンファーレだけの音量。歓声や蹄の音に対する大きさを決める。
   100%でそのまま、150%まで上げられる(この音が鳴るのは歓声が小さい出走前なので割れにくい) */
function fanfareVolume(){ return Math.max(0,Math.min(1.5,(+document.getElementById("fanfareVolume").value||0)/100)); }
function sfxOn(){ return SOUND_READY && document.getElementById("sfx").value==="on"; }
/* 歓声・蹄の音だけの音量(ざわめき・ゲート・蹄・盛り上がり・入線の歓声をまとめて)。100%でそのまま、150%まで */
function sfxVolume(){ const el=document.getElementById("sfxVolume"); return el?Math.max(0,Math.min(1.5,(+el.value||0)/100)):1; }
function soundActive(){ return soundVolume()>0&&(fanfareId()||sfxOn()||bgmId()); }

/* ---- レース中のBGM ----
   ゲートが開いてから3頭目の入線まで流す(入線で歓声に渡すようにフェードアウト)。
   曲は Eleven Music で生成(2026-11-28)。元の mp3 とプロンプトは horse-race-ranking-maker/競馬風音声/bgm/、
   配信用は assets/audio/bgm-<id>.m4a(AAC 128kbps)。
   gain: 曲ごとの大きさをそろえる倍率(平均の大きさ -18dBFS 相当に合わせた値)
   end : くり返しに使う範囲の終わり[秒]。生成した曲は最後が自然に消えていくので、その手前まで。
         レースがこれより長いときは頭からつないで(端を重ねて)流す
   無料の曲は data-paid-feature を付けていない option(BGM_FREE と合わせること) */
/* BGMS・BGM_FREE・BGM_LEVEL は設定の復元(loadState)より前に置いてある(下の「描画基盤」の前を参照) */
function bgmSelect(){ return document.getElementById(toolMode==="real"?"bgm3d":"bgm2d"); }
function bgmId(){
  if(!SOUND_READY)return null;
  const el=bgmSelect(); const v=el&&el.value;
  return BGMS[v]?v:null;
}
function bgmVolume(){ const el=document.getElementById("bgmVolume"); return el?Math.max(0,Math.min(1.5,(+el.value||0)/100)):1; }
function bgmPaid(){ const id=bgmId(); return !!id&&!BGM_FREE[id]; }

