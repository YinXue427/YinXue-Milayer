/* ============================================================
   淡入淡出 / 无缝衔接
   - fade_on：开播淡入、歌尾淡出、暂停轻淡出（都是音量包络）
   - gapless：提前取好下一首地址，并用隐藏 <audio> 预热缓冲；
              歌尾淡完立刻接上，不再等接口 / 等首字节
   - 音量包络直接改 audio.volume，用 40ms 定时器做「指数逼近」：
     每步都向目标靠一段比例，被主线程卡住只会少走几步，
     不会出现「时间到了就一把跳到目标」的突跳。
     （不用 Web Audio 的 MediaElementSource：跨域音源接进去
      在部分环境下会直接变成静音，宁可要听感稳的阶梯。）
   ============================================================ */

var Fade = (function () {
  var on = true;
  var ms = 1200;
  var gapless = true;
  var base = 0.8;

  var timer = 0;
  var target = 0;
  var fadingOutAtEnd = false;

  var preAudio = null;
  var preKey = null;

  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }

  function stopTimer() { if (timer) { clearInterval(timer); timer = 0; } }

  function apply(v) {
    v = Math.max(0, Math.min(1, v));
    try { audio.volume = v; } catch (e) {}
  }

  /* shape: 'in'（ease-out，起步快收尾稳） / 'out'（等速） */
  function ramp(to, dur, shape) {
    to = Math.max(0, Math.min(1, to));
    dur = Math.max(40, dur || 0);
    stopTimer();
    target = to;

    if (Math.abs(audio.volume - to) < 0.004) { apply(to); return; }

    var t0 = now();
    /* 每 40ms 吃掉剩余差距的 k，dur 结束时约走完 98% */
    var k = 1 - Math.pow(0.02, 40 / dur);
    if (shape === 'out') k = Math.min(1, 40 / dur);      /* 淡出走等速，尾巴更干净 */

    timer = setInterval(function () {
      var left = target - audio.volume;
      if (Math.abs(left) < 0.005 || now() - t0 > dur + 500) {
        apply(target);
        stopTimer();
        return;
      }
      apply(audio.volume + left * k);
    }, 40);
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
    fadingOutAtEnd = false;
    if (!on) { stopTimer(); apply(base); return; }

    var dur = quick ? Math.min(260, ms) : ms;
    apply(0);
    ramp(base, dur, 'in');
  }

  function fadeOutPause(cb) {
    readSettings();
    if (!on) { stopTimer(); apply(base); cb && cb(); return; }
    var d = Math.min(220, ms);
    ramp(0, d, 'out');
    setTimeout(function () { cb && cb(); }, d + 15);
  }

  function fadeOutThen(dur, done) {
    readSettings();
    if (!on) { done && done(); return; }
    var d = dur || Math.min(ms, 1500);
    ramp(0, d, 'out');
    setTimeout(function () { done && done(); }, d + 15);
  }

  /* 每帧调用：临近结尾自动淡出（只做一次） */
  function tick(remain) {
    if (!on || fadingOutAtEnd) return;
    if (!(remain > 0) || audio.paused) return;
    if (remain <= ms / 1000) {
      fadingOutAtEnd = true;
      ramp(0, Math.max(120, remain * 1000), 'out');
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
    usingGain: function () { return false; },
    setVolumeNow: function () { readSettings(); stopTimer(); apply(base); }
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
