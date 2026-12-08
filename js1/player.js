/* ============================================================
   播放核心 playSong
   ============================================================ */

async function playSong(i, openUI, startAt, noFade) {
  if (i < 0 || i >= songs.length) return;
  if (!noFade && window.Fade) Fade.cancelCross();   /* 手动切歌：把交叉中的副元素收掉 */
  const song = songs[i];
  cur = i;
  
  if (bgMode === 'random') currentRandomBgUrl = `https://api.yppp.net/pc.php?t=${Date.now()}`;
  updateNowPlaying();
  if (openUI) setView('player');
  renderLyrics(); refreshAllGrids();

  if (song.source === 'netease' && !song.url) {
    if (song.loading) return; 
    song.loading = true;
    lyricInner.innerHTML = '<div class="lyric-empty">正在获取播放链接...</div>';

    try {
      const res = await API.fetch(`${API_BASE}/song/url/v1?id=${song.nid}&level=${encodeURIComponent(audioLevel || 'exhigh')}`);
      const data = await res.json();
      if (cur !== i) { song.loading = false; return; }

      const info = data && data.data && data.data[0];
      if (!info || !info.url) {
        toast('该歌曲暂不可播放'); lyricInner.innerHTML = '<div class="lyric-empty">该歌曲暂不可播放</div>'; song.loading = false;
        Store.savePlaylist();
        return;
      }
      song.url = info.url.replace(/^http:/, 'https:');
      song.level = info.level || audioLevel;
      if (info.time) song.dur = info.time / 1000;
      song.loading = false;
      loadNeteaseLyric(song).then(() => { if (songs[cur] === song) renderLyrics(); });
    } catch (e) {
      if (cur !== i) return;
      toast('获取播放链接失败：' + e.message); lyricInner.innerHTML = '<div class="lyric-empty">加载失败</div>'; song.loading = false;
      Store.savePlaylist();
      return;
    }
  }

  if (cur !== i) return;
  audio.src = song.url;
  if (startAt) seekWhenReady(startAt);
  /* 启动后的第一首歌：若命中上次进度，等元数据就绪先定位再播 */
  if (_launchResume) {
    var sameSong = (song.nid != null && _launchResume.nid != null)
      ? String(song.nid) === String(_launchResume.nid)
      : (!!song.name && song.name === _launchResume.name);
    if (sameSong) seekWhenReady(_launchResume.pos);
    _launchResume = null;
  }
  _advancing = false;
  audio.play().catch(()=>{});
  if (window.Fade && !noFade) { Fade.in(); Fade.preloadNext(); }
  updateNowPlaying();
  /* 重绘所有卡片网格要几十毫秒，放到切歌后的空闲帧里做：
     否则会卡住淡入的 rAF，开头出现一段"没声音"的空档 */
  scheduleGridRefresh();
  Store.savePlaylist();
}

var _gridRefreshTimer = null;
function scheduleGridRefresh() {
  if (_gridRefreshTimer) clearTimeout(_gridRefreshTimer);
  _gridRefreshTimer = setTimeout(function () {
    _gridRefreshTimer = null;
    refreshAllGrids();
  }, 90);
}

function updateNowPlaying(){
  const s = (cur >= 0 && cur < songs.length) ? songs[cur] : null;
  const name = s ? s.name : '未播放';
  const artist = s ? s.artist : '网易云音乐';
  const cov = s && s.cover;

  $('sideName').textContent = name;
  $('sideArtist').textContent = artist;
  $('miniName').textContent = name;
  $('miniArtist').textContent = artist;
  $('outroCredit').textContent = s ? `${s.name} - ${s.artist}` : '';

  updateGlobalBg(cov);
  $('coverImg').style.backgroundImage = cov ? `url("${cov}")` : '';
  $('coverFallback').style.display = cov ? 'none' : 'grid';

  const mc = $('miniCover');
  mc.style.backgroundImage = cov ? `url("${cov}")` : '';
  mc.innerHTML = cov ? '' : '<svg class="ic" viewBox="0 0 24 24"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
  if (!playerView.classList.contains('on') && s) mini.classList.add('show');
  
  updateResumeCard();
  MediaSession.update(s);
  if (typeof syncLikeBtn === 'function') syncLikeBtn();
}

function syncPlayIcon(){
  const playing = !audio.paused && audio.src;
  const icon = playing ? ICON.pause : ICON.play;
  $('playBtn').innerHTML = icon;
  $('miniPlay').innerHTML = icon;
  MediaSession.setPlayState(playing);
}

function togglePlay(){
  if(cur < 0){ if(songs.length) playSong(0,false); return; }
  if(!audio.src){ playSong(cur,false); return; }
  if (audio.paused) {
    audio.play().catch(()=>{});
    if (window.Fade) Fade.in(true);      /* 恢复播放：快速淡入 */
  } else {
    if (window.Fade) Fade.outPause(function () { audio.pause(); });
    else audio.pause();
  }
}

function step(dir){
  if(!songs.length) return;
  if(mode==='shuffle'){
    if(dir > 0){
      if(songs.length===1){ playSong(cur,false); return; }
      let n; do { n = Math.floor(Math.random()*songs.length); } while(n===cur);
      playHistory.push(cur);
      if (playHistory.length > 100) playHistory.shift();
      playSong(n,false);
    } else {
      const prev = playHistory.pop();
      if (prev != null && prev >= 0 && prev < songs.length) playSong(prev, false);
      else playSong(cur, false);
    }
    return;
  }
  let n = cur + dir;
  if(n >= songs.length) n = 0;
  if(n < 0) n = songs.length - 1;
  playSong(n,false);
}

/* ============================================================
   每帧盯一次剩余时间：
   - 驱动尾端淡出（比 timeupdate 的 4Hz 准得多）
   - 在剩最后 ~40ms 就先切下一首，把 "ended → 载入新源" 的静音缝压到最小
   ============================================================ */
var _endWatch = null;
var _advancing = false;

function stopEndWatch() {
  if (_endWatch) { cancelAnimationFrame(_endWatch); _endWatch = null; }
}

function startEndWatch() {
  stopEndWatch();
  _advancing = false;
  function loop() {
    if (!audio.paused && audio.duration) {
      var remain = audio.duration - audio.currentTime;
      if (window.Fade) Fade.tick(remain);
      if (remain <= 0.045 && !_advancing) { _advancing = true; onEnded(); return; }
    }
    _endWatch = requestAnimationFrame(loop);
  }
  _endWatch = requestAnimationFrame(loop);
}

audio.addEventListener('play', startEndWatch);
audio.addEventListener('ended', function () { _advancing = false; stopEndWatch(); });

function onEnded(){
  /* 正在交叉淡化：由交接流程换源 + seek 到副元素位置，两路互补推完 */
  if (window.Fade && Fade.isCrossing()) { Fade.handover(); return; }
  if(mode==='one'){
    audio.currentTime=0; audio.play().catch(()=>{});
    if (window.Fade) Fade.in(true);
    return;
  }
  if(!songs.length) return;
  /* 插播进来的歌：播完就摘掉，顺位回到原来的下一首（不参与随机） */
  if (songs[cur] && songs[cur]._insert) {
    songs.splice(cur, 1);
    if (!songs.length) { cur = -1; updateNowPlaying(); renderQueue(); syncPlayIcon(); refreshAllGrids(); Store.savePlaylist(); return; }
    var n = cur >= songs.length ? 0 : cur;
    cur = -1;
    renderQueue();
    playSong(n, false);
    Store.savePlaylist();
    return;
  }
  if(mode==='shuffle'){ step(1); return; }
  playSong(cur===songs.length-1?0:cur+1,false);
}

function updateProgress(){
  const d=audio.duration||0,t=audio.currentTime||0,p=d?Math.min(1,t/d):0;
  if(!dragging){ barFill.style.width=(p*100)+'%'; barDot.style.left=(p*100)+'%'; }
  $('curTime').textContent = fmt(t);
  $('durTime').textContent = d ? fmt(d) : '0:00';
  if (window.Fade && d && !audio.paused) Fade.tick(d - t);
  savePlayProgress();
}


/* ============================================================
   播放进度记忆：每秒节流写入，启动时恢复并继续播放
   ============================================================ */

var _progressSavedAt = 0;

function savePlayProgress(force) {
  if (typeof cur !== 'number' || cur < 0 || !songs[cur]) return;
  var s = songs[cur];
  var pos = audio.currentTime || 0;
  if (pos < 3) return;                      /* 片头几秒不记账，避免一打开就"恢复"到 0.5s */
  var total = audio.duration || s.dur || 0;
  if (total && pos > total - 5) return;     /* 已经播到尾了，下次从头开始 */
  var now = Date.now();
  if (!force && now - _progressSavedAt < 3000) return;
  _progressSavedAt = now;
  Store.set('last_progress', {
    nid: s.nid != null ? String(s.nid) : null,
    name: s.name || '',
    pos: Math.round(pos * 10) / 10,
    dur: Math.round((audio.duration || s.dur || 0) * 10) / 10,
    at: now
  });
}

/* 启动时预先“装填”上次进度；用户点播放时才真正定位（自动播放由设置开关决定） */
var _launchResume = null;

function armLaunchResume() {
  var last = Store.get('last_progress', null);
  if (!last || !(last.pos > 0) || cur < 0 || !songs[cur]) { _launchResume = null; return; }
  var s = songs[cur];
  var same = (last.nid != null && s.nid != null)
    ? String(s.nid) === String(last.nid)
    : (!!s.name && s.name === last.name);
  _launchResume = same ? { nid: last.nid, name: last.name, pos: last.pos } : null;
}

function seekWhenReady(pos) {
  function apply() { try { audio.currentTime = pos; } catch (e) {} }
  if (audio.readyState >= 1) { apply(); return; }
  var once = function () { audio.removeEventListener('loadedmetadata', once); apply(); };
  audio.addEventListener('loadedmetadata', once);
}

/* 自动播放开启时，启动后取回链接并接着上次进度播 */
async function resumeLastPlayback() {
  if (!audio.paused || (audio.currentTime || 0) > 0) return;   /* 用户已经手动开播就别抢 */
  armLaunchResume();
  if (!_launchResume) return;

  var last = Store.get('last_progress', null);
  var i = -1;
  if (last.nid != null) i = songs.findIndex(function (x) { return String(x.nid) === String(last.nid); });
  if (i < 0 && last.name) i = songs.findIndex(function (x) { return x.name === last.name; });
  if (i < 0) { _launchResume = null; return; }

  await playSong(i, false);
}

audio.addEventListener('pause', function () { savePlayProgress(true); });
window.addEventListener('pagehide', function () { savePlayProgress(true); });
