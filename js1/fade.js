/* ============================================================
   淡入淡出 / 无缝衔接
   - fade_on：开播淡入、歌尾淡出、暂停轻淡出（音量包络，不动音频数据）
   - gapless：提前取好下一首地址，并用隐藏 <audio> 预热缓冲；
              歌尾淡完立刻接上，不再等接口 / 等首字节
   - 音量包络走 Web Audio 的 GainNode 自动化（音频线程执行），
     切歌瞬间主线程在换封面、重绘网格也不会把淡入卡掉；
     不支持时回退到 audio.volume 的 rAF 渐变
   ============================================================ */

var Fade = (function () {
  var on = true;
  var ms = 1200;
  var gapless = true;
  var base = 0.8;          /* 目标音量（逻辑音量，存 Store） */

  var ctx = null, gain = null, useGain = false;
  var raf = 0;
  var fadingOutAtEnd = false;

  var preAudio = null;
  var preKey = null;

  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  /* ---------- 音量载体 ---------- */
  function ensureGraph() {
    if (useGain) return true;
    if (ctx) return false;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      var src = ctx.createMediaElementSource(audio);
      gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain);
      gain.connect(ctx.destination);
      audio.volume = 1;           /* 总音量交给 gain 控制 */
      useGain = true;
      return true;
    } catch (e) {
      ctx = null; gain = null; useGain = false;
      return false;
    }
  }

  function setVolume(v, rampMs, curve) {
    v = Math.max(0, Math.min(1, v));
    if (useGain && ctx && gain) {
      var t = ctx.currentTime;
      var g = gain.gain;
      var cur = g.value;
      try { g.cancelScheduledValues(t); } catch (e) {}
      g.setValueAtTime(cur, t);
      if (!rampMs) { g.setValueAtTime(v, t); return; }
      if (curve === 'out') { g.linearRampToValueAtTime(v, t + rampMs / 1000); return; }
      /* 淡入：用 8 段折线近似 ease-out */
      var N = 8;
      for (var i = 1; i <= N; i++) {
        var p = i / N;
        var e = 1 - Math.pow(1 - p, 3);
        g.linearRampToValueAtTime(cur + (v - cur) * e, t + (rampMs / 1000) * p);
      }
      return;
    }
    /* 回退：直接赋值 + rAF 渐变 */
    if (!rampMs) { audio.volume = v; return; }
    cancelAnimationFrame(raf);
    var from = audio.volume, t0 = now();
    function step() {
      var p = Math.min(1, (now() - t0) / rampMs);
      var e = curve === 'out' ? p : (1 - Math.pow(1 - p, 3));
      audio.volume = Math.max(0, Math.min(1, from + (v - from) * e));
      if (p < 1) raf = requestAnimationFrame(step);
    }
    raf = requestAnimationFrame(step);
  }

  function readSettings() {
    on = Store.get('fade_on', true) !== false;
    ms = Number(Store.get('fade_ms', 1200)) || 1200;
    if (ms < 300) ms = 300;
    if (ms > 4000) ms = 4000;
    gapless = Store.get('gapless', true) !== false;
    base = Number(Store.get('volume', 0.8));
    if (!(base >= 0.02)) base = 0.8;   /* 旧版淡出会把 0 存进去，这里兜底 */
  }

  /* ---------- 包络 ---------- */
  function fadeIn(quick) {
    readSettings();
    ensureGraph();
    if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
    fadingOutAtEnd = false;

    if (!on) { setVolume(base, 0); return; }

    var dur = quick ? Math.min(260, ms) : ms;
    if (useGain && gain) gain.gain.value = 0;     /* 新的一首从静音起 */
    else if (!quick) audio.volume = 0;
    setVolume(base, dur);
  }

  function fadeOutPause(cb) {
    readSettings();
    if (!on) { setVolume(base, 0); cb && cb(); return; }
    var d = Math.min(220, ms);
    setVolume(0, d, 'out');
    setTimeout(function () { cb && cb(); }, d + 10);
  }

  function fadeOutThen(dur, done) {
    readSettings();
    if (!on) { done && done(); return; }
    var d = dur || Math.min(ms, 1500);
    setVolume(0, d, 'out');
    setTimeout(function () { done && done(); }, d + 10);
  }

  /* 每帧调用：临近结尾自动淡出（只做一次） */
  function tick(remain) {
    if (!on || fadingOutAtEnd) return;
    if (!(remain > 0) || audio.paused) return;
    if (remain <= ms / 1000) {
      fadingOutAtEnd = true;
      setVolume(0, Math.max(80, remain * 1000), 'out');
    }
  }

  /* ---------- 无缝衔接：预取下一首 ---------- */
  function nextIndex() {
    if (!songs.length || cur < 0) return -1;
    if (mode === 'shuffle') {
      if (songs.length < 2) return -1;
      var n, guard = 0;
      do { n = Math.floor(Math.random() * songs.length); guard++; } while (n === cur && guard < 30);
      return n;
    }
    return cur === songs.length - 1 ? 0 : cur + 1;
  }

  function warm(s) {
    if (!preAudio) {
      preAudio = document.createElement('audio');
      preAudio.preload = 'auto';
      preAudio.muted = true;
      preAudio.style.display = 'none';
      preAudio.id = 'preAudio';
      document.body.appendChild(preAudio);
    }
    var key = String(s.nid != null ? s.nid : s.id) + '|' + s.url;
    if (preKey === key) return;
    preKey = key;
    try { preAudio.src = s.url; preAudio.load(); } catch (e) {}
  }

  function preloadNext() {
    readSettings();
    if (!gapless) return;
    var i = nextIndex();
    if (i < 0) return;
    var s = songs[i];
    if (!s) return;

    if (s.source === 'netease' && !s.url && !s.loading) {
      s.loading = true;
      API.fetch(API_BASE + '/song/url/v1?id=' + s.nid + '&level=' + encodeURIComponent(audioLevel || 'exhigh'))
        .then(function (r) { return r.json(); })
        .then(function (j) {
          var info = j && j.data && j.data[0];
          if (info && info.url) {
            s.url = info.url.replace(/^http:/, 'https:');
            s.level = info.level || audioLevel;
            if (info.time) s.dur = info.time / 1000;
            warm(s);
          }
          s.loading = false;
        })
        .catch(function () { s.loading = false; });
      return;
    }
    if (s.url) warm(s);
  }

  return {
    in: fadeIn,
    outPause: fadeOutPause,
    outThen: fadeOutThen,
    tick: tick,
    preloadNext: preloadNext,
    readSettings: readSettings,
    isOn: function () { return on; },
    baseVolume: function () { return base; },
    usingGain: function () { return useGain; },
    gainValue: function () { return useGain && gain ? gain.gain.value : audio.volume; },
    setVolumeNow: function () { readSettings(); setVolume(base, 0); }
  };
})();

/* 设置面板：开关 / 时长 */
(function () {
  function syncUI() {
    var t = document.getElementById('toggleFade');
    var g = document.getElementById('toggleGapless');
    var sl = document.getElementById('sliderFade');
    var out = document.getElementById('valFade');
    var on = Store.get('fade_on', true) !== false;
    var gapless = Store.get('gapless', true) !== false;
    var ms = Number(Store.get('fade_ms', 1200)) || 1200;
    var sec = Math.round(ms / 100) / 10;
    if (t) t.checked = on;
    if (g) g.checked = gapless;
    if (sl) sl.value = sec;
    if (out) out.textContent = sec.toFixed(1) + 's';
  }
  syncUI();

  var t = document.getElementById('toggleFade');
  if (t) t.addEventListener('change', function () {
    Store.set('fade_on', t.checked);
    Fade.readSettings();
    if (t.checked) Fade.in(true); else Fade.setVolumeNow();
    toast(t.checked ? '已开启淡入淡出' : '已关闭淡入淡出');
  });

  var g = document.getElementById('toggleGapless');
  if (g) g.addEventListener('change', function () {
    Store.set('gapless', g.checked);
    Fade.readSettings();
    if (g.checked) Fade.preloadNext();
    toast(g.checked ? '已开启无缝衔接（预加载下一首）' : '已关闭无缝衔接');
  });

  var sl = document.getElementById('sliderFade');
  if (sl) sl.addEventListener('input', function () {
    var v = Math.round(parseFloat(sl.value) * 10) / 10;
    Store.set('fade_ms', Math.round(v * 1000));
    var out = document.getElementById('valFade');
    if (out) out.textContent = v.toFixed(1) + 's';
    Fade.readSettings();
  });
})();
