/* ================= 描画基盤 ================= */
const cv=document.getElementById("cv"),ctx=cv.getContext("2d");
let W=cv.width,H=cv.height;
/* 書き出しの画質。描画は W×H の座標のまま、キャンバスの実寸だけ PX 倍にする
   (書き出し中だけ。プレビューは常に1倍) */
let PX=1;
function setCanvasScale(s){
  PX=s;
  cv.width=Math.round(W*s);cv.height=Math.round(H*s);
  ctx.setTransform(s,0,0,s,0,0);
}
const ASPECT_SIZES={"16:9":[1280,720],"3:4":[960,1280],"9:16":[720,1280]};
const stageEl=document.querySelector(".umarace .stage");
const aspectEl=document.getElementById("aspect");
const statusEl=document.getElementById("status");
let real3dReady=false;   // real3d.js を読み込んで init() まで終わったか
/* 設定が変わったので次の「レース開始」で組み直す必要がある、という印。
   3Dのレース生成はコースも馬も作り直すので、入力のたびに走らせると重い */
let realDirty=false;
const isOn=id=>document.getElementById(id).value==="on";

/* アスペクト比は2つのツールで選択肢が食い違う。
   3:4 は競馬風だけ、1:1 はリアル競馬風だけが出せる。
   相手側に無い比率を選んでいた場合は 16:9 へ逃がすが、
   選んでいた値は extras.aspectMemo に覚えておいて、戻ってきたら復元する。
   → どちらのツールでも「前に選んだ画面サイズ」がそのまま残る */
const ASPECT_LABELS={
  "16:9":"16:9 横長",
  "3:4" :"3:4 縦長",
  "1:1" :"1:1 正方形",
  "9:16":"9:16 縦長",
};
const ASPECT_OPTIONS={classic:["16:9","3:4","9:16"], real:["16:9","1:1","9:16"]};
function setAspectOptions(mode,prevMode){
  const allowed=ASPECT_OPTIONS[mode];
  const cur=aspectEl.value;
  if(prevMode&&!allowed.includes(cur))extras.aspectMemo[prevMode]=cur;
  aspectEl.innerHTML=allowed
    .map(v=>`<option value="${v}">${ASPECT_LABELS[v]}</option>`).join("");
  const memo=extras.aspectMemo[mode];
  aspectEl.value=allowed.includes(cur) ? cur
    : (memo&&allowed.includes(memo) ? memo : "16:9");
}
/* 選ばれた比率をステージと描画側の両方に反映する。
   レースの破棄はここでは行わない(初期化時にも呼ぶため) */
function applyAspect(){
  const v=aspectEl.value;
  stageEl.dataset.aspect=v;
  if(toolMode==="real"){
    // リアル側は再生位置を保ったまま比率だけ変えられる
    if(real3dReady)Real3D.setView({aspect:v});
  }else{
    const [w,h]=ASPECT_SIZES[v]||ASPECT_SIZES["16:9"];
    cv.width=W=w;cv.height=H=h;
  }
}
aspectEl.onchange=()=>{
  applyAspect();
  if(toolMode==="classic"){
    race=null; // キャンバスの寸法が変わるのでレースは作り直し
    statusEl.textContent="画面サイズを変更しました。「レース開始」を押してください。";
  }
  saveState();
};

/* 音まわりがまだ使えないビルドでは、選択肢は残したまま操作できなくする。
   「何が増えるのか」が見えるようにしておきたいので、項目ごと隠しはしない */
function lockSoundUI(){
  if(SOUND_READY)return;
  const soon=_t("（準備中）");
  // スタート前の演出: ファンファーレだけ選べない(なし・カウントダウンは今までどおり)
  const cd=document.getElementById("countdown");
  const fan=[...cd.options].find(o=>o.value==="fanfare");
  if(fan){fan.disabled=true;fan.textContent+=soon;}
  if(cd.value==="fanfare")cd.value="on";
  document.getElementById("fanfareField").hidden=true;
  // サウンド: パネルごと操作できなくする。音が鳴らない状態と表示を合わせる
  const sfx=document.getElementById("sfx");
  sfx.value="off";sfx.disabled=true;
  const vol=document.getElementById("volume");
  vol.value=0;vol.disabled=true;
  const volVal=document.getElementById("volumeValue");
  if(volVal)volVal.textContent="0%";
  // パネルは演出と同居しているので、見出しではなく「歓声・蹄の音」の項目名に（準備中）を付ける
  const sfxLabel=sfx.closest(".field")?.querySelector("label");
  if(sfxLabel)sfxLabel.textContent+=soon;
  // 音が鳴らないので「音はプレビューでも流れ…」の説明は出さない
  const hint=document.getElementById("soundHint");
  if(hint)hint.hidden=true;
  const listen=document.getElementById("fanfareListen");
  if(listen)listen.disabled=true;
  // BGM も選べなくする
  ["bgm2d","bgm3d"].forEach(n=>{const el=document.getElementById(n);if(el){el.value="none";el.disabled=true;}});
}

// 前回の設定を復元し、以後は設定変更のたびに自動保存
// (アスペクト比の選択肢は loadState の中でモードに合わせて組み直される)
loadState();
lockSoundUI();
// 自動保存。テキストは打つたび、それ以外は変更時。aspect だけはステージの
// 作り直しが要るので上の onchange で個別に扱っている
{
  const watched=[...SETTING_GROUPS.common,...SETTING_GROUPS.classic,...SETTING_GROUPS.real];
  watched.forEach(id=>{
    const el=document.getElementById(id);
    if(!el||id==="aspect")return;
    const isText=el.tagName==="INPUT"&&(el.type==="text"||el.type==="number");
    // 音量・歓声の有無は展開に関係しない。ファンファーレはスタート前の長さだけが変わるので、
    // 競馬風は今のレースのまま前置きだけ付け替える(下の Sound の設定を参照)
    // 馬上アイコンの大きさも見た目だけなので、レースは組み直さず下で今のレースに直接反映する
    const keep=(id==="annSfx"||id==="annSfxVolume"||id==="volume"||id==="fanfareVolume"||id==="bgm2d"||id==="bgm3d"||id==="bgmVolume"||id==="sfxVolume"||id==="sfx"||id==="fanfare"||id==="countdown"||id==="lineupStyle"||id==="lineupSfx"||id==="lineupVolume"||id==="iconSize"||id==="theme");
    el.addEventListener(isText?"input":"change",()=>saveState(keep));
  });
  /* アイコンサイズはドラッグ中もリアルタイムに反映する。
     大きさはレースを作るときに race.iconScale へ写されるので、表示中のレースにも直接入れる
     (毎コマ描き直しているので、一時停止中・ゴール後でもすぐ見た目が変わる) */
  const iconSizeEl=document.getElementById("iconSize");
  const iconSizeValueEl=document.getElementById("iconSizeValue");
  if(iconSizeEl&&iconSizeValueEl){
    const syncIconSizeLabel=()=>{iconSizeValueEl.textContent=iconSizeEl.value+"%";};
    // race は下のほうで let 宣言しているので、読み込み中(syncIconSizeLabel の初回)には触らない
    iconSizeEl.addEventListener("input",()=>{
      syncIconSizeLabel();
      if(race)race.iconScale=(+iconSizeEl.value||100)/100;
    });
    syncIconSizeLabel();
  }
  /* テーマは見た目だけ。描画は毎コマ currentTheme() を見るので、レースは組み直さない。
     レース名がどれかのテーマの既定のままなら、新しいテーマの既定に入れ替える(自分で付けた名前は触らない) */
  document.getElementById("theme").addEventListener("change",e=>{
    const t=currentTheme();
    const rn=document.getElementById("raceName");
    const defaults=THEMES.flatMap(x=>x.raceName);
    const want=t.raceName[IS_I18N?1:0];
    const next=defaults.includes(rn.value)&&rn.value!==want?want:null;
    syncThemeCards();
    if(next){
      rn.value=next;
      if(race){race.name=next;race.introCard=null;}   // 展開は変えずに名前だけ差し替える
      saveState(true);
    }
    window.grsTrack?.("tool_ui_click",{button_id:"theme",button_label:e.target.value});
  });
  // 描画に使う定数(snowT・REINDEER_BODY など)はこのあとで宣言されるので、スクリプトを読み終えてから描く
  queueMicrotask(buildThemeCards);
  // コース(秒数)を選び直したら計測する（テーマと同じ tool_ui_click。button_label=選んだ値）
  ["duration","coursePreset"].forEach(id=>{
    document.getElementById(id)?.addEventListener("change",e=>{
      window.grsTrack?.("tool_ui_click",{button_id:id,button_label:e.target.value});
    });
  });
  // 見た目だけの設定はレースを組み直さず即座に反映する
  ["showMap","showField"].forEach(id=>{
    document.getElementById(id).addEventListener("change",()=>{
      if(toolMode==="real"&&real3dReady)
        Real3D.setView(realViewConfig());
    });
  });
  /* 毛色パターンも見た目だけの切り替え。
     行のUI(自由な色ピッカー ⇔ 毛色4択)と馬の毛色を同時に入れ替える */
  document.getElementById("palette").addEventListener("change",()=>{
    syncCoatMode();
    pushCoatsToReal();
  });
  syncCoatMode();
}

