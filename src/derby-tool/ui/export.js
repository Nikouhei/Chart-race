/* ================= 動画の書き出し(shared/video-export.js) =================
   以前はキャンバスを captureStream で実時間に録画していたため、端末が重いと
   コマ落ちがそのまま動画に残り、形式も WebM だけだった。
   いまはバーチャートレースと同じく「時刻を1コマずつ進めて描く → WebCodecs で
   エンコード」する。実時間に追われないので、遅い端末でもカクつかない。
   - 競馬風(2D): レースの乱数は buildRace() の時点で決まっているので、
     頭から固定の刻みで進めれば同じ展開になる。最後に結果掲示板を2.5秒映す(以前の録画と同じ)。
   - リアル競馬風(3D): real3d.js はフレーム番号で絵が決まるので、renderAtFrame(f) で任意のコマを描ける。
   透かしはツール自身のもの(競馬風=流れる文字、リアル=ロゴ)を使い、有無は書き出し画面の選択に従う。 */
(function setupVideoExport(){
  const EXPORT_FPS=30;
  const BOARD_HOLD_SEC=CLASSIC_BOARD_HOLD;
  const btn=document.getElementById("exportVideoBtn");
  const isReal=()=>toolMode==="real";
  let saved=null;

  function resetClassic(R){
    R.t=R.t0;R.vt=0;R.goalOrder=[];R.slowmo=1;R.done=false;R.doneAt=null;R.cam=null;
    for(const h of R.horses){h.pos=0;h.v=0;delete h.goalTime;}
  }
  /* 競馬風のレースを用意して、頭から最後まで走らせたときの実時間[秒]を返す。
     設定が変わっていれば今の設定で組み直す(プレビューした直後なら同じレース)。
     測るためにいったん走らせるので、終わったら元の再生位置に戻す */
  function prepareClassic(){
    commitDraw();   // 結果を決める前に書き出したときも、ここで抽選して固定する
    if(!race||classicDirty){
      race=buildRace();classicDirty=false;paused=true; // 組んだだけでは走らせない
      timeline.disabled=false;updateStartBtn();
    }
    const R=race;
    if(R.exportSec==null)measureClassic(R);
    return R.exportSec;
  }
  function ensureReal(){
    commitDraw();
    const s=Real3D.state();
    if(!s.ready||realDirty)applyRealRace();
    return Real3D.state();
  }

  const adapter={
    /* 有料化後、書き出しボタンを押したときに使われている有料機能を申告する(shared/export-plan.js の gate) */
    getPaidFeatures(){
      const used=[];
      if(fanfareId())used.push("derby_fanfare");
      if(sfxOn()&&soundVolume()>0&&sfxVolume()>0)used.push("derby_sound");
      if(bgmPaid()&&soundVolume()>0&&bgmVolume()>0)used.push("bgm");
      // ランダムな結果の書き出しはイベントパスだけ(7日・月額・年額では使えない)。標準に戻す選択肢は出ない
      if(isRandomOrder())used.push("random_export");
      return used;
    },
    /* 「有料機能を外して書き出す」を選んだとき、ファンファーレはカウントダウンに戻し、歓声・蹄の音は切る */
    stripPaidFeatures(locked){
      if(locked.includes("derby_fanfare")){
        const cd=document.getElementById("countdown"); cd.value="on"; cd.dispatchEvent(new Event("change",{bubbles:true}));
      }
      if(locked.includes("derby_sound")){
        const sfx=document.getElementById("sfx"); sfx.value="off"; sfx.dispatchEvent(new Event("change",{bubbles:true}));
      }
      // 有料のBGMは「なし」にする(無料の曲に勝手に差し替えない)
      if(locked.includes("bgm")){
        const el=bgmSelect(); el.value="none"; el.dispatchEvent(new Event("change",{bubbles:true}));
      }
    },
    ownWatermark:true,
    isReady(){ return isReal()?real3dReady:entries.length>=2; },
    getStage(){ return isReal()?Real3D.canvas():cv; },
    getSize(){ return isReal()?Real3D.exportSize():{width:W,height:H}; },
    /* 動画に入れる音。プレビューと同じ時刻表から作る(長さだけ書き出しの尺に合わせる) */
    async getAudio(sec){
      if(!soundActive())return null;
      let m;
      if(isReal()){ensureReal();m=Real3D.audioMarks();}
      else{prepareClassic();m=race.marks;}
      if(!m)return null;
      Sound.stop();
      return Sound.mix(Object.assign({},m,{total:sec}),
        {fanfare:fanfareId(),sfx:sfxOn(),vol:soundVolume(),fanVol:fanfareVolume(),sfxVol:sfxVolume(),bgm:bgmId(),bgmVol:bgmVolume()});
    },
    getDurationMs(){
      if(isReal()){const s=ensureReal();return Math.max(0,s.totalFrames-1)/Real3D.FPS*1000;}
      return (prepareClassic()+BOARD_HOLD_SEC)*1000;
    },
    beginExport(opts){
      if(isReal()){
        const s=ensureReal();
        saved={frame:s.frame};
        Real3D.pause();
        exportActive=true;
        boardHideSent=false;
        Real3D.setView({showMark:!!opts.watermark,hideBoard:false});
        Real3D.setExportMode(true,opts.size);
        Real3D.renderAtFrame(0);
      }else{
        prepareClassic();
        saved={t:race.t};
        exportActive=true;
        paused=true;
        resetClassic(race);
        setCanvasScale(opts.size.width/W);
        exportNoMark=!opts.watermark;
        exportClockMs=0;
        wmX=null;
      }
      if(window.GRSExportCTA)GRSExportCTA.hideEnd();
      statusEl.textContent="動画を書き出しています…";
    },
    renderAt(tMs,dtMs){
      if(isReal()){Real3D.renderAtFrame(tMs/1000*Real3D.FPS);return;}
      const dt=dtMs/1000;
      exportClockMs=tMs;
      if(dt>0&&race&&!race.done)stepRace(dt);
      draw(dt);
    },
    paintFrame(g,w,h,opts){
      if(opts&&opts.preview){
        // 書き出し画面の見本: 今のコマを、選んだ透かしの有無で描いてから元に戻す
        if(isReal()){
          Real3D.setView({showMark:!!opts.watermark});
          g.drawImage(Real3D.canvas(),0,0,w,h);
          Real3D.setView(realViewConfig());
        }else{
          const keep=exportNoMark;
          exportNoMark=!opts.watermark;
          draw(0);
          g.drawImage(cv,0,0,w,h);
          exportNoMark=keep;
          draw(0);
        }
        return;
      }
      g.drawImage(isReal()?Real3D.canvas():cv,0,0,w,h);
    },
    endExport(){
      if(isReal()){
        Real3D.setExportMode(false);
        Real3D.setView(realViewConfig());
        exportActive=false;
        syncBoardHide();
        if(saved)Real3D.seekFrame(saved.frame);
        updateStartBtnReal();
      }else{
        exportActive=false;
        exportNoMark=null;
        setCanvasScale(1);
        if(saved&&race)seekTo(saved.t);
        paused=true;
        updateStartBtn();
        if(race)syncTimeline();
      }
      statusEl.textContent="書き出しが終わりました。";
      saved=null;
    }
  };

  const attach=()=>{
    if(!window.GRSVideoExport)return;
    const cfg={
      button:btn,
      adapter,
      fileBase:"kakuzuke-derby",
      scales:[0.75,1.5],   // 標準(540p)・高画質(1080p)。描画解像度ごと変える。プレビューは常に720p
      paidScales:[1.5],    // 有料化後は高画質(1080p)が有料。パスなしは標準に戻す
      fpsOptions:[EXPORT_FPS],
      previewMark:false,   // 透かしはツール自身が描く
      surveyId:"derby_v3", // 3問だけの短いアンケート
      // 音の設定。ファンファーレの種類(none=ファンファーレなし)。歓声なしは -nosfx、音量0は mute、BGMは +bgm-曲ID
      trackParams:()=>({sound:soundVolume()===0?"mute":((fanfareId()||"none")+(sfxOn()&&sfxVolume()>0?"":"-nosfx")+(bgmId()?"+bgm-"+bgmId():""))}),
      onNotReady:()=>{
        statusEl.textContent=isReal()?"3Dの読み込みが終わってから書き出してください。":"出走馬は2頭以上必要です。";
      }
    };
    GRSVideoExport.attach(cfg);
    // レースが終わったときに出す「この動画を保存」カード(shared/export-cta.js)
    if(window.GRSExportCTA){
      GRSExportCTA.init({cardHost:stageEl}).forEach(b=>GRSVideoExport.attach(Object.assign({},cfg,{button:b})));
    }
  };
  if(window.GRSVideoExport)attach();
  else document.addEventListener("DOMContentLoaded",attach,{once:true});
})();

