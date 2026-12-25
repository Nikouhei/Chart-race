/* ================= イベントモード(準備・本番・体験版) =================
   景品の抽選や発表会を、会場の大きな画面でそのまま進めるモード。
   ・本番: ステージを全画面にして、設定パネルを隠す(ブラウザの全画面＋画面を覆う表示。iPhone など全画面APIが使えない端末は後者だけ)。
     操作は下の操作バー(タップ・マウス移動で出て、数秒で隠れる)と、スペース/Enter/→/PageDown(スタート)・R(次の抽選)・Esc(終了)。
     走っている間は一時停止しない。ゴール後のキーは無視する(リモコンの押しすぎでやり直さない)。
     結果はイベントパスと同じく固定。「次の抽選」は走り出したあとなら確認を出す
   ・体験版(無料・標準プラン): サンプルの名前(一時データ)で本番まで体験できる。出走馬・保存データには触れず、書き出しはできない
   ・イベントパス: いまの出走馬で本番を始める(順位の決め方は本番の間だけランダムにして、終わったら戻す)
   画面スリープは wakeLock で防ぐ。リハーサル・名簿・組分けはこの上に足していく */
const stageWrap=document.getElementById("stageWrap");
const liveEl={
  ui:document.getElementById("liveUi"),start:document.getElementById("liveStart"),bar:document.getElementById("liveBar"),
  restartConfirm:document.getElementById("liveRestartConfirm"),restartYes:document.getElementById("liveRestartYes"),restartNo:document.getElementById("liveRestartNo"),
  again:document.getElementById("liveAgain"),pause:document.getElementById("livePause"),skip:document.getElementById("liveSkip"),restart:document.getElementById("liveRestart"),redraw:document.getElementById("liveRedraw"),exit:document.getElementById("liveExit"),
  info:document.getElementById("liveInfo"),badge:document.getElementById("liveBadge"),
  next:document.getElementById("liveNext"),replay:document.getElementById("liveReplay"),guide:document.getElementById("liveGuide"),confirm:document.getElementById("liveConfirm"),yes:document.getElementById("liveConfirmYes"),no:document.getElementById("liveConfirmNo"),
};
let guideDone={};   // リハーサルの操作案内で、できたこと
let liveBackup=null,liveTimer=null,liveLastTouch=0,liveFsEntered=false,liveWake=null,liveFresh=true;   // liveFresh … 本番に入ってからまだ走らせていない
/* ---- 結果の発表(重ね表示): 当選カード・ドラムロール・景品つきカード ----
   ゴール後(全画面のとき)に、キャンバスの上へ DOM で重ねる。2D・3D・全画面で共通。
   掲示板(標準)のときは何もしない(いままでの掲示板のまま)。
   発表するのは currentOrder() の上位◯名(1〜5)。 */
const annEl={root:document.getElementById("announce"),body:document.getElementById("annBody"),cf:document.getElementById("annConfetti")};
const ann={shown:false,pending:0,timers:[],raf:0,srcs:[],ac:null};
/* 結果発表のタイトル。既定の「結果発表」のままなら空(各演出の決まった言葉を使う)、変えていればその言葉を見出しに使う */
function annTitle(){
  const t=document.getElementById("boardTitle").value.trim();
  return (!t||t==="結果発表"||t==="Results")?"":t;
}
function annCfg(){
  const q=id=>document.getElementById(id);
  const c={tpl:annTplNow(),n:Math.max(1,Math.min(6,+q("announceCount").value||3)),prize:""};
  /* 「なし（結果掲示板のみ）」を選んでいるときは、景品があっても演出を出さない(選んでいない演出を勝手に出さない)。
     景品の名前・人数を使うのは、当選カード・ドラムロール・表彰台のどれかを選んだときだけ */
  if(c.tpl==="board")return c;
  const rp=rankPrizesHere();
  if(rp){   // 順位ごとの景品: 上位◯人に、それぞれの景品名をつけて出す(6人以上はドラムロール)
    const all=effOrder().length,part=partPrizeHere();
    c.ranks=rp;c.part=part&&all>rp.length?part:"";
    /* 個別に1人ずつ発表するのは、決勝がある予選なら「決勝に進む上位◯人」、それ以外は「個別に発表する人数」。残りは、あとでまとめて同時に出す */
    const adv=hs&&hs.plan.n>=2&&hs.plan.k>=1&&hs.races[hs.idx].kind!=="final"?hs.plan.k:0;
    c.n=Math.max(1,Math.min(adv?Math.min(6,adv):c.n,rp.length||1,all||1));
    if(!rp.slice(0,c.n).some(Boolean)){c.tpl="drum";c.listOnly=true;}   // 個別に出す順位に景品が1つもないときだけは、下の一覧だけを出す
    else if(c.tpl==="prize")c.tpl=c.n>=2?"podium":"card";
  }else if(hs&&hs.mode==="prize"){   // 景品ごとにレース: 演出を選んでいるときは、景品ごとの名前と当選人数を入れる(当選カードは景品つきカードにする)
    const pz=hs.prizes[hs.idx];
    c.n=pz.w;c.prize=pz.name;
    if(c.tpl==="card")c.tpl="prize";
  }
  return c;
}
function syncAnnounceUI(){
  /* 個別に発表する人数は「景品」の画面で決める(announceCount は値の入れ物として隠したまま) */
  const f=document.getElementById("announceCountField");
  if(f)f.hidden=true;
  syncShowPicks();
}
/* 「③ 発表」の見本(ラジオ)とスイッチを、値の入れ物(隠した select)に合わせる。
   出走表を出さない・発表が「なし」のときは、その音の行を出さない */
function syncShowPicks(){
  const q=id=>document.getElementById(id);
  document.querySelectorAll("#setupDlg .pick").forEach(g=>{
    const s=q(g.dataset.for);
    g.querySelectorAll("input").forEach(r=>{r.checked=r.value===s.value;});
  });
  document.querySelectorAll("#setupDlg .sw input").forEach(c=>{
    const s=q(c.dataset.for);c.checked=s.value!=="off";c.disabled=s.disabled;
  });
  const style=q("lineupStyle").value,board=q("announceTpl").value==="board";
  q("lineupSoundRow").hidden=style==="off";
  q("annSoundBox").hidden=board;
  q("annNoteBoard").hidden=!board;
  q("annNotePick").hidden=board;
  const vol=q("lineupVolume").value,off=q("lineupSfx").value==="off";
  q("lineupVolumeValue").textContent=q("lineupVolumeValueL").textContent=vol+"%";
  q("lineupVolWrap").classList.toggle("is-off",off);q("lineupVolume").disabled=off;
  q("lineupVolWrapL").hidden=off||style==="off";
  q("lineupListen").disabled=off||!SOUND_READY;
  q("annSfxWrap").classList.toggle("is-off",q("annSfx").value==="off");
}
document.querySelectorAll("#setupDlg .pick input").forEach(r=>r.addEventListener("change",()=>{
  const s=document.getElementById(r.closest(".pick").dataset.for);
  s.value=r.value;s.dispatchEvent(new Event("change",{bubbles:true}));
}));
document.querySelectorAll("#setupDlg .sw input").forEach(c=>c.addEventListener("change",()=>{
  const s=document.getElementById(c.dataset.for);
  s.value=c.checked?"on":"off";s.dispatchEvent(new Event("change",{bubbles:true}));
}));
document.getElementById("announceTpl").addEventListener("change",()=>{syncAnnounceUI();if(typeof renderEventSummary==="function")renderEventSummary();});
document.getElementById("announceCount").addEventListener("change",()=>{if(typeof renderEventSummary==="function")renderEventSummary();});
["lineupStyle","lineupSfx"].forEach(id=>document.getElementById(id).addEventListener("change",()=>{syncLineupSfx();syncShowPicks();if(typeof renderEventSummary==="function")renderEventSummary();}));
syncLineupSfx();
syncShowPicks();
document.getElementById("lineupVolume").addEventListener("input",()=>syncShowPicks());
document.getElementById("lineupListen").addEventListener("click",()=>{
  if(lineupVol()<=0){document.getElementById("setupMsg").textContent=L("いまは音が出ない設定です（太鼓の音量と全体の音量を上げてください）","Sound is off right now (raise the drum volume and the master volume)");return;}
  annCtx();annPreload();
  const play=()=>annPlay("hit",0,0,.9,.3,lineupVol());
  const d=ANN_SFX.hit;
  if(d.buf)play();else if(d.p)d.p.then(play);
});
document.addEventListener("DOMContentLoaded",syncEventCrowns);   // export-plan.js は defer なので、読み込みのあとで付ける
window.addEventListener("grs-license-change",syncEventCrowns);
/* 発表の設定は、イベントの準備(ポップアップ③)と、左のパネル(結果発表・演出・サウンド)の両方から変えられる。
   値は元の部品(announceTpl など)が持ち、左のパネルの部品は、変えると元の部品へ写して、元が変わると写し直す */
function mirrorControl(srcId,dstId){
  const s=document.getElementById(srcId),d=document.getElementById(dstId);
  if(!s||!d)return;
  const toD=()=>{d.value=s.value;};
  ["input","change"].forEach(t=>{
    d.addEventListener(t,ev=>{s.value=d.value;s.dispatchEvent(new Event(ev.type,{bubbles:true}));});
    s.addEventListener(t,toD);
  });
  toD();
}
["announceTpl:annTplL","announceCount:annCountL","annSfx:annSfxL","annSfxVolume:annSfxVolumeL","lineupStyle:lineupStyleL","lineupSfx:lineupSfxL","lineupVolume:lineupVolumeL"].forEach(p=>{const a=p.split(":");mirrorControl(a[0],a[1]);});
syncAnnounceUI();
/* 発表の音: 効果音の入り切り・音量・試聴(ポップアップ③。左の「演出・サウンド」と同じ値) */
{
  const q=id=>document.getElementById(id);
  const sv=q("annSfxVolume"),sl=q("annSfxVolumeValue"),se=q("annSfx"),wrap=q("annSfxWrap");
  const slL=q("annSfxVolumeValueL"),wrapL=q("annSfxWrapL");
  const syncA=()=>{sl.textContent=slL.textContent=sv.value+"%";wrapL.hidden=se.value==="off";sv.disabled=se.value==="off";q("annListen").disabled=q("annListenL").disabled=se.value==="off";};
  sv.addEventListener("input",syncA);
  se.addEventListener("change",()=>{syncA();syncShowPicks();if(se.value!=="off")annPreload();if(typeof renderEventSummary==="function")renderEventSummary();});
  window.syncAnnSound=syncA;
  const listen=msgEl=>{
    stopAnnounce();
    if(annSfxVol()<=0){msgEl.textContent=L("いまは音が出ない設定です（効果音を「入れる」にして、音量を上げてください）","Sound is off right now (turn the effect on and raise the volume)");return;}
    annRoll(1.2);annT(()=>annTop(),1300);
  };
  q("annListen").addEventListener("click",()=>listen(q("setupMsg")));
  q("annListenL").addEventListener("click",()=>listen(statusEl));
  syncA();
}
function annT(fn,ms){ann.timers.push(setTimeout(fn,ms));}
function annEl_(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
function annCrown(){   // 1位のカードの名前の上に置く、細い線の王冠
  const cr=annEl_("div","ann-crown");
  cr.innerHTML='<svg viewBox="0 0 32 24" aria-hidden="true"><path d="M3.5 19.5 5.5 7l6.5 6.5L16 4l4 9.5L26.5 7l2 12.5Z"/><path d="M4.5 23h23"/></svg>';
  return cr;
}
function annCard(e,i,n,big,pz){
  const c=annEl_("div","ann-card"+(big?" big":""));
  c.style.setProperty("--c",e.color||"#6c5ce7");
  if(n>1)c.appendChild(annEl_("div","ann-rank",IS_I18N?"#"+(i+1):(i+1)+"位"));
  if(e.img&&PAGE_MODE==="classic"){   // 画像を設定した馬だけ丸いアイコンを出す(画像がなければ名前だけ。馬の色はカード下の線で示す)。画像は2Dの出走馬で設定するもので、3Dには設定する場所がないので出さない
    const av=annEl_("div","ann-av");
    av.style.backgroundImage=`url("${String(e.img).replace(/["\\]/g,"")}")`;
    c.appendChild(av);
  }
  c.appendChild(annEl_("div","ann-name",e.name));
  if(pz)c.appendChild(annEl_("div","ann-pz",pz));
  return c;
}
/* 発表の効果音の大きさ: 全体の音量 × 発表の効果音の音量(「入れない」なら 0) */
function annSfxVol(){
  const q=id=>document.getElementById(id);
  if(!q("annSfx")||q("annSfx").value==="off")return 0;
  return soundVolume()*Math.max(0,Math.min(1.5,(+q("annSfxVolume").value||0)/100));
}
/* 効果音: ボタンを押した操作の中で作った AudioContext を使う(スマホは操作なしでは鳴らせない) */
function annCtx(){
  if(!ann.ac){const C=window.AudioContext||window.webkitAudioContext;if(!C)return null;ann.ac=new C();}
  if(ann.ac.state==="suspended")ann.ac.resume().catch(()=>{});
  return ann.ac;
}
function annNoise(ac,sec){
  const b=ac.createBuffer(1,Math.ceil(ac.sampleRate*sec),ac.sampleRate),d=b.getChannelData(0);
  for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
  return b;
}
/* 発表の効果音は、ElevenLabs で作った音源(assets/audio/announce-*.mp3)。読み込めたらそれを鳴らし、
   読み込み前・失敗したときは、従来の合成音で鳴らす(無音にはしない)。各音源の最後の1秒は使わない。 */
const ANN_SFX={roll:{file:"announce-drumroll",gain:.9},hit:{file:"announce-timpani",gain:1},fan:{file:"announce-cymbal",gain:.85}};
const ANN_CUT=1;
function annPreload(){
  Object.keys(ANN_SFX).forEach(k=>{
    const d=ANN_SFX[k];
    if(d.p)return;
    d.p=fetch(SOUND_BASE+d.file+".mp3")
      .then(r=>{if(!r.ok)throw new Error(d.file+": "+r.status);return r.arrayBuffer();})
      .then(ab=>new OfflineAudioContext(2,1,48000).decodeAudioData(ab))
      .then(buf=>{
        const sr=buf.sampleRate,len=Math.max(.2,buf.duration-ANN_CUT),n=Math.floor(len*sr);
        let peak=0,last=0;
        for(let c=0;c<buf.numberOfChannels;c++){const a=buf.getChannelData(c);for(let i=0;i<n;i++){const v=Math.abs(a[i]);if(v>peak)peak=v;}}
        for(let c=0;c<buf.numberOfChannels;c++){const a=buf.getChannelData(c);for(let i=n-1;i>last;i--){if(Math.abs(a[i])>peak*.06){last=i;break;}}}
        d.len=len;d.peak=peak||1;d.end=Math.min(len,last/sr+.06);d.buf=buf;   // end: 音が実際に鳴っている最後(ロールの最後の打ちを、一打に合わせるため)
      })
      .catch(()=>{d.p=null;});   // 失敗したら合成音のまま。次の機会にもう一度読む
  });
}
function annOut(ac){   // 音源が重なって割れないよう、リミッターを通す
  if(!ann.out||ann.out.ctx!==ac){
    const c=ac.createDynamicsCompressor();
    c.threshold.value=-4;c.knee.value=3;c.ratio.value=14;c.attack.value=.002;c.release.value=.2;
    c.connect(ac.destination);c.ctx=ac;ann.out=c;
  }
  return ann.out;
}
/* 音源を鳴らす。鳴らした(または音量0で鳴らさない)なら true、音源がまだなければ false(合成音で代わりに鳴らす) */
function annPlay(k,when,off,dur,fade,volume){
  const d=ANN_SFX[k];
  if(!d||!d.buf)return false;
  const ac=annCtx(),vol=volume==null?annSfxVol():volume;
  if(!ac||vol<=0)return true;
  const t=ac.currentTime+(when||0),o=off||0,L=Math.max(.05,Math.min(d.len-o,dur||d.len-o)),f=Math.min(fade==null?.12:fade,L/2);
  const src=ac.createBufferSource(),g=ac.createGain(),v=d.gain*vol/d.peak;
  src.buffer=d.buf;
  g.gain.setValueAtTime(v,t);g.gain.setValueAtTime(v,t+L-f);g.gain.linearRampToValueAtTime(0,t+L);
  src.connect(g);g.connect(annOut(ac));src.start(t,o,L);
  ann.srcs.push(src);
  return true;
}
setTimeout(()=>{const e=document.getElementById("annSfx");if(e&&e.value!=="off")annPreload();},1500);   // ふだんは使わない人の読み込みは増やさない(効果音が「入れない」なら読まない)
function annRoll(sec){
  const d=ANN_SFX.roll;
  if(d.buf){   // ロールの最後の打ちが、ちょうど次の一打に重なるようにそろえる
    if(sec<=d.end)annPlay("roll",0,d.end-sec,sec,.05);else annPlay("roll",sec-d.end,0,d.end,.05);
    return;
  }
  const ac=annCtx(),vol=annSfxVol();
  if(!ac||vol<=0)return;
  const t=ac.currentTime,src=ac.createBufferSource(),bp=ac.createBiquadFilter(),g=ac.createGain();
  src.buffer=annNoise(ac,sec);bp.type="bandpass";bp.frequency.value=1000;bp.Q.value=.9;
  g.gain.setValueAtTime(.03,t);g.gain.linearRampToValueAtTime(.22*vol,t+sec);
  const lfo=ac.createOscillator(),lg=ac.createGain();   // 音量を細かく揺らして「ロール」に聞かせる
  lfo.frequency.value=24;lg.gain.value=.12*vol;lfo.connect(lg);lg.connect(g.gain);
  src.connect(bp);bp.connect(g);g.connect(ac.destination);
  src.start(t);src.stop(t+sec);lfo.start(t);lfo.stop(t+sec);
  ann.srcs.push(src,lfo);
}
function annHit(){   // 低くやわらかい一打(ティンパニ)。音源がなければ合成音
  if(annPlay("hit"))return;
  const ac=annCtx(),vol=annSfxVol();
  if(!ac||vol<=0)return;
  const t=ac.currentTime,o=ac.createOscillator(),og=ac.createGain(),src=ac.createBufferSource(),lp=ac.createBiquadFilter(),ng=ac.createGain();
  o.type="sine";o.frequency.setValueAtTime(116,t);o.frequency.exponentialRampToValueAtTime(74,t+.5);
  og.gain.setValueAtTime(0,t);og.gain.linearRampToValueAtTime(.5*vol,t+.012);og.gain.exponentialRampToValueAtTime(.001,t+1.5);
  o.connect(og);og.connect(ac.destination);o.start(t);o.stop(t+1.55);
  src.buffer=annNoise(ac,.3);lp.type="lowpass";lp.frequency.value=420;
  ng.gain.setValueAtTime(.16*vol,t);ng.gain.exponentialRampToValueAtTime(.001,t+.28);
  src.connect(lp);lp.connect(ng);ng.connect(ac.destination);src.start(t);src.stop(t+.3);
  ann.srcs.push(src,o);
}
/* 1位の発表の音。大太鼓＋シンバルの音源が1つで一打を兼ねるので、ティンパニは重ねない。
   音源がなければ、ティンパニ＋ゆっくり立ち上がる和音の合成音 */
function annTop(){
  if(ANN_SFX.fan.buf){annPlay("fan");return;}
  annHit();annFan();
}
function annFan(){   // 1位の発表の和音(合成音。音源がないときの代わり)
  if(annPlay("fan"))return;
  const ac=annCtx(),vol=annSfxVol();
  if(!ac||vol<=0)return;
  const t=ac.currentTime,lp=ac.createBiquadFilter();
  lp.type="lowpass";lp.frequency.value=2600;lp.connect(ac.destination);
  [[196,.13],[261.63,.12],[392,.1],[523.25,.1],[659.25,.07],[1046.5,.025]].forEach(([f,a],i)=>{
    const o=ac.createOscillator(),g=ac.createGain(),st=t+i*.07;
    o.type=f<600?"triangle":"sine";o.frequency.value=f;
    g.gain.setValueAtTime(0,st);g.gain.linearRampToValueAtTime(a*vol,st+.12);g.gain.exponentialRampToValueAtTime(.001,st+3.2);
    o.connect(g);g.connect(lp);o.start(st);o.stop(st+3.3);
    ann.srcs.push(o);
  });
}
function annFinale(){annEl.root.classList.add("lit");annConfetti();}
function annConfetti(){
  if(window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const cv=annEl.cf,r=annEl.root.getBoundingClientRect();
  cv.width=Math.max(1,Math.round(r.width));cv.height=Math.max(1,Math.round(r.height));
  const W=cv.width,H=cv.height,cx=cv.getContext("2d"),cols=["#d8c48f","#efe2b8","#a38d55","#f6f1e4"];
  const k=Math.max(.6,Math.min(1.6,H/700));
  const ps=Array.from({length:56},()=>({x:Math.random()*W,y:-20-Math.random()*H*.7,vy:(.9+Math.random()*1.5)*k,
    sw:Math.random()*6.28,sv:.015+Math.random()*.02,sa:(.4+Math.random()*.9)*k,
    w:(4+Math.random()*5)*k,h:(7+Math.random()*7)*k,rot:Math.random()*6,vr:(Math.random()-.5)*.05,fl:Math.random()*6.28,c:cols[Math.floor(Math.random()*cols.length)]}));
  cancelAnimationFrame(ann.raf);
  const t0=performance.now(),DUR=9000;
  const loop=now=>{
    const el=now-t0,fade=el>DUR-1800?Math.max(0,(DUR-el)/1800):1;
    cx.clearRect(0,0,W,H);
    let alive=0;
    for(const p of ps){
      p.y+=p.vy;p.sw+=p.sv;p.x+=Math.sin(p.sw)*p.sa;p.rot+=p.vr;p.fl+=.07;
      if(p.y<H+20)alive++;
      cx.save();cx.globalAlpha=fade*(.55+.45*Math.abs(Math.cos(p.fl)));
      cx.translate(p.x,p.y);cx.rotate(p.rot);cx.scale(1,Math.max(.15,Math.abs(Math.cos(p.fl))));
      cx.fillStyle=p.c;cx.fillRect(-p.w/2,-p.h/2,p.w,p.h);cx.restore();
    }
    if(alive&&el<DUR)ann.raf=requestAnimationFrame(loop);else cx.clearRect(0,0,W,H);
  };
  ann.raf=requestAnimationFrame(loop);
}
function startAnnounce(){
  const cfg=annCfg();
  if(cfg.tpl==="board"||ann.shown)return;
  if(annSfxVol()>0)annPreload();
  if(cfg.tpl==="podium")cfg.n=Math.min(cfg.n,5);   // 表彰台は5位まで
  const top=effOrder().slice(0,cfg.n),n=top.length,rk=cfg.ranks||null;
  const partLab=rk?partPrizeHere():"";
  if(!n)return;
  if(cfg.tpl==="podium"&&n===1)cfg.tpl="card";   // 1名のときは台が1つで寂しいので、当選カードで出す
  ann.shown=true;syncBoardHide();
  if(typeof window.grsTrack==="function")window.grsTrack("announce_show",{announce_template:cfg.tpl});
  annEl.body.textContent="";
  annEl.root.classList.remove("lit");
  annEl.root.hidden=false;
  annEl.root.dataset.n=String(n);
  annEl.root.dataset.tpl=cfg.tpl;
  /* 6位以下の景品と参加賞は、上位の発表が終わったあと、下に小さく出す(場所は最初から空けておき、あとで薄く出す) */
  const rankLab=k=>IS_I18N?"#"+(k+1):(k+1)+"位";
  let restBox=null;
  {
    /* 景品名を見出しにして、その景品の人を札で並べる。同じ景品が続く人は1つにまとめる(参加賞など) */
    const allE=effOrder(),groups=[];
    const add=(prize,r,n)=>{
      const g=groups[groups.length-1];
      if(g&&g.prize===prize)g.items.push({r,n});else groups.push({prize,items:[{r,n}]});
    };
    if(rk){
      const partNames=[];
      for(let k=cfg.listOnly?0:cfg.n;k<rk.length&&k<allE.length;k++){
        if(rk[k])add(rk[k],rankLab(k),allE[k].name);
        else if(partLab)partNames.push(allE[k].name);   // 景品を決めていない順位の人は、参加賞
      }
      if(cfg.part)allE.slice(Math.max(rk.length,cfg.listOnly?0:cfg.n)).forEach(e=>partNames.push(e.name));
      partNames.forEach(n=>add(partLab||cfg.part,"",n));
    }
    if(groups.length){
      restBox=annEl_("div","ann-rest");
      const total=groups.reduce((a,g)=>a+g.items.length,0);
      restBox.classList.add(total<=6?"d1":total<=12?"d2":total<=20?"d3":"d4");   // 人数が多いほど文字を小さく
      const mkGrp=g=>{
        const gr=annEl_("div","ann-rest-grp"+(g.items.length>2?" wide":"")),hd=annEl_("div","ann-rest-hd");
        hd.appendChild(annEl_("span","ann-rest-g",g.prize));
        if(g.items.length>1)hd.appendChild(annEl_("span","ann-rest-c",L(g.items.length+"人",g.items.length+" players")));
        const ch=annEl_("div","ann-rest-chips");
        g.items.forEach(it=>{
          const c=annEl_("span","ann-rest-chip");
          if(it.r)c.appendChild(annEl_("span","ann-rest-r",it.r));
          c.appendChild(annEl_("span","ann-rest-n",it.n));
          ch.appendChild(c);
        });
        gr.append(hd,ch);return gr;
      };
      const isPart=g=>!!partLab&&g.prize===partLab;
      groups.filter(g=>!isPart(g)).forEach(g=>restBox.appendChild(mkGrp(g)));
      const pg=groups.filter(isPart);
      if(pg.length){   // 参加賞は、枠のいちばん下に分けて置く
        const row=annEl_("div","ann-rest-part"+(groups.length>pg.length?" sep":""));
        pg.forEach(g=>row.appendChild(mkGrp(g)));restBox.appendChild(row);
      }
    }
  }
  const showRest=()=>{if(restBox)restBox.classList.add("show");};
  annEl.body.classList.toggle("has-rest",!!restBox);
  clearInterval(ann.fit);ann.fit=setInterval(annFitAll,300);setTimeout(annFitAll,30);   // 下の一覧の場所を空けるため、ほかの部分を少し小さく詰める
  if(cfg.tpl==="drum"){
    const cap=annEl_("div","ann-cap");
    annEl.body.append(annEl_("div","ann-title ann-title-s",annTitle()||_t("当選")));
    annEl.body.append(cap);
    const L2=annBuildLay(top,cfg,rk,partLab,true);
    if(!cfg.listOnly)annEl.body.append(L2.lay);
    if(restBox)annEl.body.append(restBox);
    // 個別の人を、下の順位から1人ずつ(その人の場所でドラムロール)。1位のあと、同時発表の一覧を出す
    const order=cfg.listOnly?[]:top.map((_,k)=>k).reverse();
    const step=i=>{
      const k=order[i],last=i===order.length-1,dur=last?2.2:1.5,sl=L2.slots[k];
      cap.textContent=_t(last?"当選者":"第"+(k+1)+"位");
      sl.slot.classList.add("rolling");
      annRoll(dur);
      annT(()=>{
        sl.slot.classList.remove("rolling");
        if(last)annTop();else annHit();
        sl.card.classList.add("show");
        if(last){cap.textContent="";annT(()=>{annFinale();showRest();},300);return;}
        annT(()=>step(i+1),1500);
      },dur*1000);
    };
    if(!order.length){annT(()=>{annTop();annFinale();showRest();},400);return;}
    annT(()=>step(0),400);
    return;
  }
  if(cfg.tpl==="podium"){
    // 表彰台: 1位を中央に、左右へ2位・3位…と並べる。下の順位の台から順にせり上がり、最後に1位(ロール→紙吹雪)
    const layouts={1:[0],2:[1,0],3:[1,0,2],4:[3,1,0,2],5:[3,1,0,2,4]},hs=[1,.78,.62,.5,.4];
    const title=document.getElementById("boardTitle").value.trim()||_t("結果発表");
    const pod=annEl_("div","ann-podium"),cols=[];
    layouts[n].forEach(i=>{
      const col=annEl_("div","ann-pcol r"+(i+1));
      col.style.setProperty("--k",String(hs[i]));
      const card=annCard(top[i],i,1,false,rk&&rk[i]);
      if(i===0){   // 1位のカードだけ、名前の上に細い線の王冠を置く
        card.insertBefore(annCrown(),card.firstChild);
      }
      col.appendChild(card);
      col.appendChild(annEl_("div","ann-pblock",String(i+1)));
      pod.appendChild(col);cols[i]=col;
    });
    annEl.body.append(annEl_("div","ann-title ann-title-s",title),pod);
    if(restBox)annEl.body.append(restBox);
    let t=300;
    for(let i=n-1;i>=1;i--){const c=cols[i];annT(()=>{c.classList.add("show");annHit();},t);t+=1400;}
    annT(()=>annRoll(2),t);t+=2100;
    annT(()=>{cols[0].classList.add("show");annTop();annFinale();showRest();},t);
    return;
  }
  // 当選カード・景品つきカード: 下の順位から順に出し、最後(1位)で紙吹雪
  const head=annEl_("div","ann-head");
  if(cfg.tpl==="prize"){
    head.appendChild(annEl_("div","ann-sub",annTitle()||_t("景品")));
    head.appendChild(annEl_("div","ann-prize",cfg.prize||_t("景品")));
    const cards=annEl_("div","ann-cards");
    const els=top.map((e,i)=>{const c=annCard(e,i,n,n===1,rk&&rk[i]);cards.appendChild(c);return c;});
    annEl.body.append(head,cards);
    if(restBox)annEl.body.append(restBox);
    els.slice().reverse().forEach((c,j)=>{
      annT(()=>{
        c.classList.add("show");
        if(c===els[0]){annTop();annFinale();showRest();}else annHit();
      },300+j*1300);
    });
    return;
  }
  head.appendChild(annEl_("div","ann-title",annTitle()||_t("当選")));
  const LY=annBuildLay(top,cfg,rk,partLab,false);
  annEl.body.append(head);
  if(!cfg.listOnly)annEl.body.append(LY.lay);
  if(restBox)annEl.body.append(restBox);
  const els=cfg.listOnly?[]:LY.slots.map(x=>x.card);
  if(!els.length){annT(()=>{annTop();annFinale();showRest();},400);return;}
  els.slice().reverse().forEach((c,j)=>{
    annT(()=>{
      c.classList.add("show");
      if(c===els[0]){annTop();annFinale();showRest();}else annHit();
    },300+j*1300);
  });
}
/* 発表の画面が小さい(スマホ・横向きなど)と、中身が入りきらず上下が切れる。はみ出すときだけ、全体を縮めて収める。
   大きな画面では何もしない(縮尺は 1 のまま)。 */
/* 発表の配置: 1位を上に大きく、2〜3位をその下、4位以降はさらに下の小さなカード。同時発表の一覧は、このあとに続く。
   場所は最初から空けておき、カードは下の順位から順に浮かび上がる */
function annBuildLay(top,cfg,rk,partLab,roll){
  const ph=(annEl.root.clientWidth||800)<640,n=top.length,lay=annEl_("div","ann-lay"),slots=[];
  const mk=k=>{
    const slot=annEl_("div","ann-slot");
    const pz=(rk&&rk[k])||(rk&&partLab)||"";
    const c=annCard(top[k],k,n,false,pz);
    c.dataset.tier=k===0?"1":k<3?"2":"3";
    if(k===0)c.insertBefore(annCrown(),c.firstChild);
    slot.appendChild(c);
    if(roll)slot.appendChild(annEl_("div","ann-dots ann-sdots","●●●"));
    slots[k]={slot,card:c};
    return slot;
  };
  const hero=annEl_("div","ann-hero");hero.appendChild(mk(0));lay.appendChild(hero);
  if(n>1){
    const g=annEl_("div","ann-t2");g.style.gridTemplateColumns="repeat("+Math.min(2,n-1)+",1fr)";
    for(let k=1;k<Math.min(3,n);k++)g.appendChild(mk(k));
    lay.appendChild(g);
  }
  if(n>3){
    const g=annEl_("div","ann-t3");g.style.gridTemplateColumns="repeat("+(ph?2:Math.min(n-3,3))+",1fr)";
    for(let k=3;k<n;k++)g.appendChild(mk(k));
    lay.appendChild(g);
  }
  return{lay,slots};
}
/* 名前の長さがばらばらでも、カードの横幅に収まるまで文字を小さくする(それでも入らなければ折り返す) */
function annFitNames(){
  if(annEl.root.hidden)return;
  const W=annEl.root.clientWidth,ph=W<640;
  const mx=ph?{1:W*.085,2:W*.058,3:W*.05}:{1:W*.05,2:W*.03,3:W*.023};
  const lim={1:[28,84],2:[18,46],3:[15,34]};
  const pzmx=ph?{1:W*.045,2:W*.035,3:W*.032}:{1:W*.024,2:W*.018,3:W*.014},pzlim={1:[14,32],2:[12,24],3:[11,18]};
  annEl.body.querySelectorAll(".ann-lay .ann-card").forEach(c=>{
    const t=c.dataset.tier,cs=getComputedStyle(c),avail=c.clientWidth-(parseFloat(cs.paddingLeft)||0)-(parseFloat(cs.paddingRight)||0);
    [[".ann-name",mx,lim],[".ann-pz",pzmx,pzlim]].forEach(a=>{
      const e=c.querySelector(a[0]);if(!e)return;
      let sz=Math.max(a[2][t][0],Math.min(a[2][t][1],a[1][t])),mn=sz*.55;
      e.style.maxWidth="100%";e.style.whiteSpace="nowrap";e.style.fontSize=sz+"px";
      while(e.scrollWidth>avail+1&&sz>mn){sz*=.94;e.style.fontSize=sz+"px";}
      if(e.scrollWidth>avail+1)e.style.whiteSpace="normal";
    });
  });
  /* 表彰台・景品ごとのカード: 決まった大きさ(CSS)から、1行に収まるまで縮める。名前が長くても2行にしない */
  annEl.body.querySelectorAll(".ann-pcol .ann-card, .ann-cards .ann-card").forEach(c=>{
    const cs=getComputedStyle(c),avail=c.clientWidth-(parseFloat(cs.paddingLeft)||0)-(parseFloat(cs.paddingRight)||0);
    [".ann-name",".ann-pz"].forEach(sl=>{
      const e=c.querySelector(sl);if(!e)return;
      e.style.fontSize="";e.style.whiteSpace="nowrap";e.style.maxWidth="100%";
      let sz=parseFloat(getComputedStyle(e).fontSize)||16;const mn=Math.max(9,sz*.4);
      while(e.scrollWidth>avail+1&&sz>mn){sz*=.94;e.style.fontSize=sz+"px";}
      if(e.scrollWidth>avail+1)e.style.whiteSpace="normal";
    });
  });
}
function annFitAll(){annFitReset();annFitNames();annFit();}
function annFitReset(){const b=annEl.body;b.style.transform=b.style.width=b.style.height=b.style.left=b.style.top=b.style.right=b.style.bottom="";}
function annFit(){
  if(annEl.root.hidden)return;
  const b=annEl.body;annFitReset();
  const R=annEl.root.getBoundingClientRect(),cs=getComputedStyle(b);
  const kids=[...b.children].filter(e=>e.getBoundingClientRect().height>0);
  if(!kids.length||!R.height)return;
  let top=1e9,bot=-1e9;
  kids.forEach(e=>{const r=e.getBoundingClientRect();top=Math.min(top,r.top);bot=Math.max(bot,r.bottom);});
  const need=bot-top,avail=R.height-(parseFloat(cs.paddingTop)||0)-(parseFloat(cs.paddingBottom)||0);
  if(need<=avail+1||avail<40)return;
  const k=Math.max(0.4,avail/need);
  b.style.right="auto";b.style.bottom="auto";b.style.left="50%";b.style.top="50%";
  b.style.width=(100/k)+"%";b.style.height=(100/k)+"%";
  b.style.transform="translate(-50%,-50%) scale("+k+")";
}
function stopAnnounce(){
  clearInterval(ann.fit);ann.fit=0;annFitReset();
  clearTimeout(ann.pending);ann.pending=0;
  ann.timers.forEach(clearTimeout);ann.timers=[];
  cancelAnimationFrame(ann.raf);
  ann.srcs.forEach(x=>{try{x.stop();}catch(_){}});ann.srcs=[];
  ann.shown=false;
  annEl.root.hidden=true;annEl.root.classList.remove("lit");
  annEl.body.textContent="";
  const cx=annEl.cf.getContext("2d");cx.clearRect(0,0,annEl.cf.width,annEl.cf.height);
}
/* 掲示板が出る瞬間(全馬ゴール)に、選んだ発表の演出をすぐ出す(掲示板 → 演出の2段階にしない)。
   2D は race.done、3D は全馬ゴール+入線の余韻(0.6秒)で掲示板に入る。走り直し・やり直し・終了で消す */
function annBoardReached(){
  if(toolMode==="real"){
    if(!real3dReady)return false;
    const s=Real3D.state(),m=Real3D.audioMarks&&Real3D.audioMarks();
    return !!(s.ready&&m&&m.allGoal!=null&&s.frame/Real3D.FPS>=m.allGoal+0.5);
  }
  return !!race&&race.done;
}
/* 発表の演出はイベントモード専用(本番・リハーサル・体験版)。通常のプレビューは結果掲示板のまま。
   掲示板の表示は、イベントモードの出入りに合わせて見回って切り替える */
setInterval(syncBoardHide,200);
function annTick(st){
  const reached=st==="ended"||(st==="running"&&annBoardReached());
  if(reached){
    if(!ann.shown&&!ann.pending&&annCfg().tpl!=="board")startAnnounce();
  }else if(ann.shown||ann.pending)stopAnnounce();
}
