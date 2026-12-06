/*
 * GRSBgm — チャートレース（バー・線・円）共通の BGM
 *
 * - 曲は shared/audio/bgm/<mood>-<a|b>.mp3（各約60秒）。動画が長ければ同じ曲をクロスフェードでつないでくり返す
 * - しめくくり音（<mood>-end.mp3）は「音の鳴り終わり」が動画の最後にそろうように置き、
 *   BGM はその少し前から小さくして入れ替える（動画の最後の約5秒）
 * - 書き出し: mix() が AudioBuffer を作り、shared/video-export.js の adapter.getAudio() から渡す
 * - プレビュー: attachPreview() がツールの再生位置を見て、同じミックスを鳴らす
 * - 有料: FREE_TRACKS 以外は shared/export-plan.js の機能 "bgm"
 * - 自分の音楽（N5・2026-12）: 曲ID "custom"。shared/music-upload.js が選ばれたファイルをデコードして setCustom() で渡す。
 *   動画より短ければクロスフェードでくり返し、最初のフェードイン・最後のフェードアウトの秒数は setCustomFades() で決める。
 *   有料の扱いは有料の曲と同じ（機能 "bgm"）。
 * 曲は ElevenLabs（Eleven Music）で生成。
 */
(function () {
  "use strict";

  var BASE = (function () {
    var s = document.currentScript && document.currentScript.src;
    return s ? s.replace(/[^/]*$/, "") + "audio/bgm/" : "/shared/audio/bgm/";
  })();

  // gain: 曲ごとの音量合わせ（RMS ≒ -18dB にそろえる。ピークを超えない範囲）
  // loopEnd: くり返しに使う範囲の終わり（末尾の無音を除く）秒。head: 先頭の小さすぎる部分を飛ばす秒
  // ending.cut: しめくくり音の余韻をここから fade 秒で消す（最後の音のすぐ後）。消え終わりを動画の最後にそろえる
  var MOODS = {
    epic:    { label: "壮大",               ending: { gain: 0.99, cut: 2.1, fade: 0.5 } },
    pop:     { label: "明るいポップ",       ending: { gain: 1.05, cut: 3.3, fade: 0.4 } },
    tech:    { label: "テック・エレクトロ", ending: { gain: 0.98, cut: 3.5, fade: 0.5 } },
    tense:   { label: "緊張感・接戦",       ending: { gain: 1.08, cut: 3.6, fade: 0.5 } },
    comical: { label: "コミカル",           ending: { gain: 1.04, cut: 2.3, fade: 0.4 } }
  };
  var TRACKS = {
    "epic-a":    { gain: 0.85, loopEnd: 59.5 },
    "epic-b":    { gain: 0.79, loopEnd: 59.2 },
    "pop-a":     { gain: 0.92, loopEnd: 59.7 },
    "pop-b":     { gain: 0.71, loopEnd: 59.6 },
    "tech-a":    { gain: 0.87, loopEnd: 59.8 },
    "tech-b":    { gain: 0.79, loopEnd: 59.3 },
    "tense-a":   { gain: 0.97, loopEnd: 47.9, head: 0.1 },
    "tense-b":   { gain: 0.71, loopEnd: 47.8 },
    "comical-a": { gain: 1.12, loopEnd: 59.6 },
    "comical-b": { gain: 0.98, loopEnd: 59.5 }
  };
  // 緊張感・接戦は元の曲を音程そのままで 1.25 倍速にしたもの（AAC）
  var M4A = { "tense-a": true, "tense-b": true };
  var FREE_TRACKS = { "epic-a": true, "comical-a": true, "tense-a": true };
  var ORDER = ["epic-a", "epic-b", "pop-a", "pop-b", "tech-a", "tech-b", "tense-a", "tense-b", "comical-a", "comical-b"];

  var LOOP_XFADE = 1.5;    // くり返しのつなぎ目（秒）
  var BGM_FADE = 1.2;      // しめくくり音の前に BGM を小さくする時間（秒）
  var END_LEAD = 0.03;     // しめくくり音の消え終わりを最後のフレームより少し前に置く（秒）
  var TAIL_FADE = 0.8;     // しめくくり音なしのときの最後のフェードアウト（秒）
  var RATE = 48000;

  function moodOf(id) { return String(id || "").replace(/-[ab]$/, ""); }
  // 自分の音楽（読み込み済みのとき "custom" も曲として扱う）
  var custom = { buf: null, name: "", version: 0, fadeIn: 0, fadeOut: 2 };
  function isTrack(id) { return !!TRACKS[id] || (id === "custom" && !!custom.buf); }
  function isPaid(id) { return isTrack(id) && !FREE_TRACKS[id]; }
  function trackLabel(id) {
    var m = MOODS[moodOf(id)];
    return m ? m.label + " " + id.slice(-1).toUpperCase() : "";
  }

  // ── 読み込み（デコード済みを使い回す）──
  var cache = {};
  function load(name) {
    if (!cache[name]) {
      cache[name] = fetch(BASE + name + (M4A[name] ? ".m4a" : ".mp3"))
        .then(function (r) { if (!r.ok) throw new Error("bgm " + r.status); return r.arrayBuffer(); })
        .then(function (ab) { return new OfflineAudioContext(2, RATE, RATE).decodeAudioData(ab); })
        .catch(function (e) { delete cache[name]; throw e; });
    }
    return cache[name];
  }

  /*
   * totalSec 秒ぶんの音を作る。opts: { volume: 0〜1, ending: true/false }
   */
  async function mix(id, totalSec, opts) {
    if (!isTrack(id) || !(totalSec > 0)) return null;
    opts = opts || {};
    var vol = opts.volume == null ? 0.8 : Math.max(0, Math.min(1, opts.volume));
    if (id === "custom") return mixCustom(totalSec, vol);
    var mood = moodOf(id), meta = TRACKS[id], endMeta = MOODS[mood].ending;
    var useEnding = opts.ending !== false;
    var main = await load(id);
    var end = useEnding ? await load(mood + "-end").catch(function () { return null; }) : null;

    var T = totalSec;
    var ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(T * RATE)), RATE);
    var master = ctx.createGain();
    master.gain.value = vol;
    master.connect(ctx.destination);

    // しめくくり音の位置。動画が短すぎるときはしめくくり音だけ（先頭から）
    var endStart = null;
    if (end) {
      var soundEnd = Math.min(endMeta.cut + endMeta.fade, end.duration);
      endStart = Math.max(0, T - END_LEAD - soundEnd);
    }
    var bgmEnd = endStart == null ? T : endStart + 0.4;   // しめくくり音に少し重ねてから消す

    // BGM 本体：同じ曲をクロスフェードでつなぐ
    var bus = ctx.createGain();
    bus.gain.value = meta.gain;
    bus.connect(master);
    var head = meta.head || 0;
    var seg = Math.min(meta.loopEnd, main.duration) - head;
    var step = seg - LOOP_XFADE;
    if (bgmEnd > 0.05) {
      for (var t = 0, k = 0; t < bgmEnd; t += step, k++) {
        var src = ctx.createBufferSource();
        src.buffer = main;
        var g = ctx.createGain();
        var len = Math.min(seg, bgmEnd - t);
        if (k > 0) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + LOOP_XFADE); }
        else g.gain.setValueAtTime(1, 0);
        if (t + seg < bgmEnd) {   // 次の回とのつなぎ目で消えていく
          g.gain.setValueAtTime(1, t + seg - LOOP_XFADE);
          g.gain.linearRampToValueAtTime(0, t + seg);
        }
        src.connect(g); g.connect(bus);
        src.start(t, head, len);
      }
      // 終わり方：しめくくり音の前にフェード、無いときは最後にフェード
      var fadeLen = endStart == null ? Math.min(TAIL_FADE, T / 4) : Math.min(BGM_FADE, bgmEnd / 2);
      bus.gain.setValueAtTime(meta.gain, Math.max(0, bgmEnd - fadeLen));
      bus.gain.linearRampToValueAtTime(0.0001, bgmEnd);
    }

    if (end) {
      var es = ctx.createBufferSource();
      es.buffer = end;
      var eg = ctx.createGain();
      eg.gain.setValueAtTime(endMeta.gain, 0);
      var cutAt = endStart + endMeta.cut;
      if (cutAt < T) {   // 余韻を短く切る
        eg.gain.setValueAtTime(endMeta.gain, cutAt);
        eg.gain.linearRampToValueAtTime(0.0001, Math.min(T, cutAt + endMeta.fade));
      }
      es.connect(eg); eg.connect(master);
      es.start(endStart, 0, Math.max(0.01, T - endStart));
    }
    return ctx.startRendering();
  }

  // 自分の音楽：頭から鳴らし、短ければくり返す。最初と最後はフェード
  function mixCustom(T, vol) {
    var buf = custom.buf;
    var ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(T * RATE)), RATE);
    var out = ctx.createGain();   // フェード用
    out.connect(ctx.destination);
    var master = ctx.createGain();
    master.gain.value = vol;
    master.connect(out);
    var seg = buf.duration;
    var xf = Math.min(LOOP_XFADE, seg / 4);
    // 動画が音楽より少し長いだけ（0.5秒以内。書き出しは最後の1コマぶん長くなる）なら、くり返さず1回で終える
    var step = T <= seg + 0.5 ? Infinity : Math.max(0.5, seg - xf);
    for (var t = 0, k = 0; t < T; t += step, k++) {
      var src = ctx.createBufferSource();
      src.buffer = buf;
      var g = ctx.createGain();
      var len = Math.min(seg, T - t);
      if (k > 0) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + xf); }
      else g.gain.setValueAtTime(1, 0);
      if (step !== Infinity && t + seg < T) {   // 次の回とのつなぎ目で消えていく
        g.gain.setValueAtTime(1, t + seg - xf);
        g.gain.linearRampToValueAtTime(0, t + seg);
      }
      src.connect(g); g.connect(master);
      src.start(t, 0, len);
    }
    // 最初のフェードイン・最後のフェードアウト（足して動画の長さを超えないようにする）
    var fi = Math.max(0, custom.fadeIn), fo = Math.max(0, custom.fadeOut);
    if (fi + fo > T) { var r = T / (fi + fo); fi *= r; fo *= r; }
    out.gain.setValueAtTime(fi > 0 ? 0.0001 : 1, 0);
    if (fi > 0) out.gain.linearRampToValueAtTime(1, fi);
    if (fo > 0) {
      out.gain.setValueAtTime(1, Math.max(fi, T - fo));
      out.gain.linearRampToValueAtTime(0.0001, T);
    }
    return ctx.startRendering();
  }
  function decodeBuffer(ab) {
    return new OfflineAudioContext(2, RATE, RATE).decodeAudioData(ab);
  }

  // ── プレビュー ──────────────────────────────────────
  /*
   * opts.getState() が { playing, sec, total, rate, trackId, volume, ending } を返す。
   * sec/total は「書き出したときの時間」（倍速の影響なし）。rate は倍速。
   * 倍速は映像の速さだけを変え、音は等速のまま：倍速中の実際の長さ（total / rate）で作り直して鳴らす
   */
  function attachPreview(opts) {
    var actx = null, src = null, gainNode = null, startedAt = 0, startedSec = 0;
    var key = "", buf = null, wanted = "";

    function stop() {
      if (src) { try { src.stop(); } catch (e) {} src.disconnect(); src = null; }
    }
    function curSec() { return startedSec + (actx.currentTime - startedAt); }
    function start(sec) {
      stop();
      if (!buf || sec >= buf.duration) return;
      src = actx.createBufferSource();
      src.buffer = buf;
      src.connect(gainNode);
      startedAt = actx.currentTime; startedSec = sec;
      src.start(0, Math.max(0, sec));
    }
    function tick() {
      requestAnimationFrame(tick);
      var s;
      try { s = opts.getState(); } catch (e) { return; }
      if (!s || !isTrack(s.trackId) || !(s.total > 0)) { stop(); return; }
      var rate = s.rate > 0 ? s.rate : 1;
      var total = s.total / rate, sec = s.sec / rate;
      var k = [s.trackId, total.toFixed(2), s.volume, s.ending, s.trackId === "custom" ? [custom.version, custom.fadeIn, custom.fadeOut].join(",") : ""].join("|");
      // 再生前から作っておく（押してから作ると、そのぶん音の出だしが遅れる）
      if (k !== key && wanted !== k) {
        wanted = k;
        mix(s.trackId, total, { volume: s.volume, ending: s.ending }).then(function (b) {
          if (wanted === k) { buf = b; key = k; if (src) start(curSec()); }
        }).catch(function (e) { console.warn("[bgm]", e); });
      }
      if (!s.playing) { stop(); return; }
      if (!actx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        actx = new AC();
        gainNode = actx.createGain();
        gainNode.connect(actx.destination);
      }
      if (actx.state === "suspended") actx.resume();
      if (k !== key) { stop(); return; }
      // 鳴らし始め直後は音声側の時計が進み出すまで少し遅れるので、ずれの判定を待つ
      var settling = src && actx.currentTime - startedAt < 0.6;
      if (!src || (!settling && Math.abs(curSec() - sec) > 0.25)) start(sec);
    }
    requestAnimationFrame(tick);
    return { stop: stop };
  }

  window.GRSBgm = {
    TRACKS: ORDER.slice(),
    isTrack: isTrack,
    isPaid: isPaid,
    isFree: function (id) { return !!FREE_TRACKS[id]; },
    label: trackLabel,
    load: load,
    mix: mix,
    attachPreview: attachPreview,
    // 自分の音楽（shared/music-upload.js が使う）
    decode: decodeBuffer,
    setCustom: function (buf, name) { custom.buf = buf || null; custom.name = name || ""; custom.version++; },
    setCustomFades: function (fadeIn, fadeOut) {
      custom.fadeIn = isFinite(fadeIn) ? Math.max(0, Math.min(30, fadeIn)) : 0;
      custom.fadeOut = isFinite(fadeOut) ? Math.max(0, Math.min(30, fadeOut)) : 0;
    },
    customInfo: function () { return { has: !!custom.buf, name: custom.name, duration: custom.buf ? custom.buf.duration : 0 }; }
  };
})();
