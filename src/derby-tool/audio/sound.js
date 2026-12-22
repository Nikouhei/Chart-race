const Sound=(()=>{
  const RATE=48000;
  const files={};          // 名前 → Promise<AudioBuffer>
  let decoder=null;        // デコード専用。ユーザー操作の前でも使える
  let ac=null, master=null;
  const live={src:null,t0:0,buf:null,key:null,building:null,buildingKey:null,failedKey:null};
  let listen=null;         // 試聴中の音

  function load(name){
    if(!files[name]){
      files[name]=fetch(SOUND_BASE+name+(name.startsWith("bgm-")?".m4a":".mp3"))
        .then(r=>{if(!r.ok)throw new Error(name+": "+r.status);return r.arrayBuffer();})
        .then(ab=>{
          if(!decoder)decoder=new OfflineAudioContext(2,1,RATE);
          return decoder.decodeAudioData(ab);
        })
        .catch(e=>{delete files[name];throw e;});
    }
    return files[name];
  }
  function liveCtx(){
    if(!ac){
      const C=window.AudioContext||window.webkitAudioContext;
      if(!C)return null;
      ac=new C();
      master=ac.createGain();master.connect(ac.destination);
    }
    master.gain.value=soundVolume();
    if(ac.state==="suspended")ac.resume().catch(()=>{});
    return ac;
  }
  /* 今の設定で要る音を先に読んでおく(ツールに触れたときに呼ぶ) */
  function prefetch(){
    const f=fanfareId();
    if(f)load("fanfare-"+f).catch(()=>{});
    if(sfxOn())["crowd-ambient-loop","gate","hooves-loop","crowd-rise","crowd-finish"].forEach(n=>load(n).catch(()=>{}));
    const b=bgmId();
    if(b)load("bgm-"+b).catch(()=>{});
  }

  /* つなぎ目が鳴らないよう、ループ素材は端を少し重ねて並べる */
  function loopTo(oc,buf,from,to,dest,len){
    const XF=0.35,L=Math.min(len||buf.duration,buf.duration);
    let t=from,first=true;
    while(t<to-0.05){
      const end=Math.min(to,t+L);
      const s=oc.createBufferSource();s.buffer=buf;
      const g=oc.createGain();s.connect(g);g.connect(dest);
      g.gain.setValueAtTime(first?1:0,t);
      if(!first)g.gain.linearRampToValueAtTime(1,t+XF);
      g.gain.setValueAtTime(1,Math.max(t+XF,end-XF));
      g.gain.linearRampToValueAtTime(0,end);
      s.start(t);s.stop(end+0.02);
      if(end>=to)break;
      first=false;t=end-XF;
    }
  }
  function one(oc,buf,at,dest,gain,offset){
    if(at<0){offset=(offset||0)-at;at=0;}
    if(offset>=buf.duration)return null;
    const s=oc.createBufferSource();s.buffer=buf;
    const g=oc.createGain();g.gain.value=gain;
    s.connect(g);g.connect(dest);s.start(at,offset||0);
    return g;
  }
  /* 時刻表から1本の音声を作る。vol は書き出し用(プレビューは再生側の音量で鳴らす) */
  async function mix(m,opt){
    const f=opt.fanfare, sfx=opt.sfx;
    const need={};
    if(f&&m.intro>0)need.fan=load("fanfare-"+f);
    if(sfx){
      need.amb=load("crowd-ambient-loop");need.gate=load("gate");need.hoof=load("hooves-loop");
      need.rise=load("crowd-rise");need.fin=load("crowd-finish");
    }
    if(opt.bgm&&BGMS[opt.bgm])need.bgm=load("bgm-"+opt.bgm);
    const B={};
    for(const k in need)B[k]=await need[k];
    const T=Math.max(0.5,m.total);
    const oc=new OfflineAudioContext(2,Math.ceil(T*RATE),RATE);
    const out=oc.createGain();out.connect(oc.destination);
    const vol=opt.vol==null?1:opt.vol;
    out.gain.setValueAtTime(vol,0);
    out.gain.setValueAtTime(vol,Math.max(0,T-0.8));
    out.gain.linearRampToValueAtTime(0,T);   // 最後は静かに終わる
    if(B.fan)one(oc,B.fan,0.15,out,opt.fanVol==null?1:opt.fanVol);
    if(B.bgm){
      // レース中のBGM: ゲートが開く直前にふわっと入り、3頭目の入線で歓声に渡すように消える(2頭のレースは最後の馬)
      const S=m.start, G=m.thirdGoal!=null?m.thirdGoal:(m.firstGoal!=null?m.firstGoal:S+10);
      const lv=BGM_LEVEL*BGMS[opt.bgm].gain*(opt.bgmVol==null?1:opt.bgmVol);
      const from=Math.max(0,S-0.15), to=Math.min(T,Math.max(from+0.6,G+1.2));
      const bg=oc.createGain();bg.connect(out);
      bg.gain.setValueAtTime(0,from);
      bg.gain.linearRampToValueAtTime(lv,from+0.3);
      bg.gain.setValueAtTime(lv,Math.max(from+0.3,G-0.1));
      bg.gain.linearRampToValueAtTime(0,to);
      loopTo(oc,B.bgm,from,to,bg,BGMS[opt.bgm].end);
    }
    if(sfx){
      const sx=oc.createGain();sx.gain.value=opt.sfxVol==null?1:opt.sfxVol;sx.connect(out);
      const S=m.start, G=m.firstGoal!=null?m.firstGoal:S+10, A=m.allGoal!=null?m.allGoal:G+1;
      // スタンドのざわめき: ファンファーレ中は控えめ、レースが進むほど大きく
      const amb=oc.createGain();amb.connect(sx);
      amb.gain.setValueAtTime(m.intro>0?0.22:0.32,0);
      amb.gain.setValueAtTime(m.intro>0?0.22:0.32,Math.max(0,S-1));
      amb.gain.linearRampToValueAtTime(0.42,S+0.3);
      amb.gain.linearRampToValueAtTime(0.55,Math.max(S+0.4,G-1));
      amb.gain.linearRampToValueAtTime(0.4,G+4);
      loopTo(oc,B.amb,0,T,amb);
      // ゲートが開く音
      one(oc,B.gate,S-0.12,sx,0.9);
      // 蹄の音: ゴール前スローのあいだは低くこもらせる
      const lp=oc.createBiquadFilter();lp.type="lowpass";lp.frequency.setValueAtTime(16000,0);
      const hoof=oc.createGain();lp.connect(hoof);hoof.connect(sx);
      hoof.gain.setValueAtTime(0,0);
      hoof.gain.setValueAtTime(0,S);
      hoof.gain.linearRampToValueAtTime(0.75,S+0.5);
      hoof.gain.setValueAtTime(0.75,Math.max(S+0.5,G-3));
      hoof.gain.linearRampToValueAtTime(0.9,Math.max(S+0.6,G-0.5));
      hoof.gain.setValueAtTime(0.9,Math.max(S+0.7,A));
      hoof.gain.linearRampToValueAtTime(0,Math.max(S+0.8,A)+1.5);
      if(m.slowA!=null&&m.slowB!=null&&m.slowB>m.slowA){
        lp.frequency.setValueAtTime(16000,m.slowA);
        lp.frequency.exponentialRampToValueAtTime(700,m.slowA+0.4);
        lp.frequency.setValueAtTime(700,Math.max(m.slowA+0.4,m.slowB));
        lp.frequency.exponentialRampToValueAtTime(16000,Math.max(m.slowA+0.5,m.slowB+0.5));
      }
      loopTo(oc,B.hoof,Math.max(0,S-0.05),Math.min(T,Math.max(S+0.8,A)+1.6),lp);
      // 直線での盛り上がり: 素材の終わり(ピーク)が1着の入線に来るように置く
      const riseAt=G-B.rise.duration+0.4;
      const from=Math.max(S+1,riseAt);
      const rg=one(oc,B.rise,from,sx,0.85,from-riseAt);
      if(rg){
        // 素材の途中から入るとき(短いレース)は、いきなり大きくならないようにふわっと入れる
        if(from>riseAt+0.1){rg.gain.setValueAtTime(0,from);rg.gain.linearRampToValueAtTime(0.85,Math.min(G,from+1.5));}
        rg.gain.setValueAtTime(0.85,G);rg.gain.linearRampToValueAtTime(0,G+0.6);
      }
      // 入線の大歓声
      one(oc,B.fin,G-0.05,sx,1.0);
    }
    return oc.startRendering();
  }
  function keyOf(m){
    const r=x=>x==null?null:Math.round(x*100)/100;
    return JSON.stringify([r(m.intro),r(m.start),r(m.firstGoal),r(m.thirdGoal),r(m.allGoal),r(m.slowA),r(m.slowB),r(m.total),
      fanfareId(),fanfareVolume(),sfxOn(),sfxVolume(),bgmId(),bgmVolume()]);
  }
  function stop(){
    if(live.src){try{live.src.stop();}catch(_){} live.src.disconnect();live.src=null;}
  }
  function ensureMix(m){
    const key=keyOf(m);
    if(live.key===key&&live.buf)return live.buf;
    if(live.failedKey===key)return null;   // 読み込めなかった設定は、設定が変わるまで再挑戦しない
    if(live.buildingKey!==key){
      live.buildingKey=key;
      live.building=mix(m,{fanfare:fanfareId(),sfx:sfxOn(),vol:1,fanVol:fanfareVolume(),sfxVol:sfxVolume(),bgm:bgmId(),bgmVol:bgmVolume()}).then(b=>{
        if(live.buildingKey===key){live.buf=b;live.key=key;}
      }).catch(e=>{console.warn("[格付けダービー] 音を用意できませんでした",e);
        if(live.buildingKey===key){live.buildingKey=null;live.failedKey=key;}});
      if(live.key!==key)live.buf=null;
    }
    return null;
  }
  /* プレビューの再生位置に音を合わせる。毎フレーム呼ばれる。
     running=動画が進んでいる / ended=最後まで再生した(余韻はそのまま流す) */
  function sync(o){
    if(!o.marks||!soundActive()){stop();return;}
    if(!o.running){ if(!o.ended)stop(); return; }
    const c=liveCtx(); if(!c)return;
    const buf=ensureMix(o.marks);
    if(!buf){stop();return;}
    const pos=c.currentTime-live.t0;
    if(live.src&&live.src.buffer===buf&&Math.abs(pos-o.sec)<0.15)return;
    stop();
    if(o.sec>=buf.duration)return;
    const s=c.createBufferSource();s.buffer=buf;s.connect(master);
    s.start(0,Math.max(0,o.sec));
    live.src=s;live.t0=c.currentTime-o.sec;
  }
  function setVolume(){ if(master)master.gain.value=soundVolume(); }
  /* 試聴。kind="fanfare"=ファンファーレ / "bgm"=レース中のBGM。もう一度押すと止まる。
     別の試聴ボタンを押したときは、鳴っているほうを止めてから鳴らす */
  let listenBtn=null;
  function resetListen(){
    if(listen){try{listen.stop();}catch(_){} listen=null;}
    if(listenBtn){listenBtn.classList.remove("playing");listenBtn.textContent=_t("▶ 試聴");listenBtn=null;}
  }
  async function toggleListen(btn,kind){
    const same=listenBtn===btn;
    resetListen();
    if(same)return;
    const isBgm=kind==="bgm";
    const id=isBgm?bgmId():fanfareId(); if(!id)return;
    const c=liveCtx(); if(!c)return;
    btn.classList.add("playing");btn.textContent=_t("■ 停止");listenBtn=btn;
    try{
      const buf=await load((isBgm?"bgm-":"fanfare-")+id);
      if(listenBtn!==btn)return;
      const s=c.createBufferSource();s.buffer=buf;
      // 本番と同じ大きさで聴けるように
      const g=c.createGain();g.gain.value=isBgm?BGM_LEVEL*BGMS[id].gain*bgmVolume():fanfareVolume();
      s.connect(g);g.connect(master);s.start();
      listen=s;
      s.onended=()=>{if(listen===s)resetListen();};
    }catch(e){
      resetListen();
      statusEl.textContent=_t("音を読み込めませんでした。通信環境をご確認ください。");
    }
  }
  return {load,prefetch,mix,sync,stop,setVolume,toggleListen,stopListen:resetListen,RATE};
})();
{
  const volEl=document.getElementById("volume"), volVal=document.getElementById("volumeValue");
  const fanEl=document.getElementById("fanfare"), listenBtn=document.getElementById("fanfareListen");
  const syncVol=()=>{volVal.textContent=volEl.value+"%";Sound.setVolume();};
  volEl.addEventListener("input",syncVol);syncVol();
  // ファンファーレの音量。尺は変わらないので、表示を直すだけでよい
  const fanVolEl=document.getElementById("fanfareVolume"), fanVolVal=document.getElementById("fanfareVolumeValue");
  const syncFanVol=()=>{fanVolVal.textContent=fanVolEl.value+"%";};
  fanVolEl.addEventListener("input",syncFanVol);syncFanVol();
  const cdEl=document.getElementById("countdown"), fanField=document.getElementById("fanfareField");
  const syncFan=()=>{
    fanField.hidden=cdEl.value!=="fanfare";   // 種類はファンファーレを選んだときだけ出す
    listenBtn.setAttribute("data-track-sound",fanEl.value);
  };
  const retime=()=>{
    syncFan();Sound.prefetch();prefetchDecor();
    realDirty=true;   // 3Dは次の再生で組み直す(展開はシードで決まるので同じになる)
    if(race){
      // 競馬風: 展開はそのままに、スタート前の長さだけ付け替えて測り直す
      race.cd=cdEl.value==="on"?3:0;
      race.introSec=introSecFor();
      race.t0=-(race.cd+race.introSec);
      race.introCard=null;
      measureClassic(race);
      updateStartBtn();
    }
  };
  fanEl.addEventListener("change",retime);
  cdEl.addEventListener("change",retime);
  document.getElementById("sfx").addEventListener("change",()=>{syncSfxField();Sound.prefetch();});
  syncSfxField();
  syncFan();
  listenBtn.addEventListener("click",()=>Sound.toggleListen(listenBtn,"fanfare"));
  // レース中のBGM。曲を変えても展開は変わらないので、組み直さずに音だけ作り直す(Sound.sync が設定の変化で作り直す)
  const bgmListen=document.getElementById("bgmListen");
  const bgmVolEl=document.getElementById("bgmVolume"), bgmVolVal=document.getElementById("bgmVolumeValue");
  const syncBgm=()=>{
    const id=bgmId();
    document.getElementById("bgmVolumeWrap").hidden=!id;
    bgmListen.disabled=!id;
    bgmListen.setAttribute("data-track-sound","bgm-"+(id||"none"));
    syncSfxField();
  };
  ["bgm2d","bgm3d"].forEach(n=>document.getElementById(n).addEventListener("change",e=>{
    Sound.stopListen();syncBgm();Sound.prefetch();
    // 計測: チャートレースと同じ bgm_select(sound=曲ID)。「なし」は送らない
    if(e.target.value!=="none")window.grsTrack?.("bgm_select",{sound:"bgm-"+e.target.value});
  }));
  bgmVolEl.addEventListener("input",()=>{bgmVolVal.textContent=bgmVolEl.value+"%";});
  const sfxVolEl=document.getElementById("sfxVolume"), sfxVolVal=document.getElementById("sfxVolumeValue");
  const syncSfxVol=()=>{sfxVolVal.textContent=sfxVolEl.value+"%";};
  sfxVolEl.addEventListener("input",syncSfxVol);syncSfxVol();
  bgmVolVal.textContent=bgmVolEl.value+"%";
  bgmListen.addEventListener("click",()=>Sound.toggleListen(bgmListen,"bgm"));
  window.grsSyncBgm=syncBgm;   // モード切替(switchMode)で、表示するBGMの欄が変わったときに呼ぶ
  syncBgm();
  // ツールに触れたら、今の設定で鳴らす音を先に読み込んでおく(初期表示は軽いまま)
  document.getElementById("tool").addEventListener("pointerdown",()=>{Sound.prefetch();prefetchDecor();},{once:true});
}
/* 競馬風: レースを頭から最後まで流して、音の時刻表と書き出しの尺を測る。
   乱数は buildRace() の時点で決まっているので、何度流しても同じになる */
function measureClassic(R){
  const prevT=R.t;
  R.t=R.t0;R.vt=0;R.goalOrder=[];R.slowmo=1;R.done=false;R.doneAt=null;R.cam=null;
  for(const h of R.horses){h.pos=0;h.v=0;delete h.goalTime;}
  const dt=1/30;let sec=0;
  const m={intro:R.introSec,start:-R.t0,firstGoal:null,thirdGoal:null,allGoal:null,slowA:null,slowB:null,total:0};
  R.seeking=true;
  while(!R.done&&sec<600){
    stepRace(dt);sec+=dt;
    if(m.slowA==null&&R.slowmo<0.999)m.slowA=sec;
    if(m.firstGoal==null&&R.goalOrder.length)m.firstGoal=sec;
    if(m.thirdGoal==null&&R.goalOrder.length>=Math.min(3,R.horses.length))m.thirdGoal=sec;
    if(m.slowA!=null&&m.slowB==null&&R.goalOrder.length&&R.slowmo>=0.999)m.slowB=sec;
  }
  R.seeking=false;
  m.allGoal=sec;
  if(m.slowA!=null&&m.slowB==null)m.slowB=sec;
  m.total=sec+CLASSIC_BOARD_HOLD;
  R.exportSec=sec;
  R.marks=m;
  seekTo(prevT);
  if(R.t<=R.t0+1e-9){
    R.t=R.t0;R.vt=0;R.goalOrder=[];R.slowmo=1;R.done=false;R.doneAt=null;R.cam=null;
    for(const h of R.horses){h.pos=0;h.v=0;delete h.goalTime;}
  }
  return m;
}

