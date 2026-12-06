/* ============================================================
   audio 事件 & 全屏
   ============================================================ */

function updateFsIcon(){
  const on = !!document.fullscreenElement;
  $('fsBtn').innerHTML = on ? ICON.fsExit : ICON.fs;
}
function isFs(){
  return !!(document.fullscreenElement || document.webkitFullscreenElement);
}
function syncLyricsFull(){
  const pv = $('playerView');
  if (pv) pv.classList.toggle('lyrics-full', isFs());
}
function toggleFullscreen(){
  if(!isFs()){
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
    if (req) {
      Promise.resolve(req.call(el)).catch(()=>{});
    }
    // 无论原生全屏是否成功，都让播放器铺满并盖住侧边栏
    syncLyricsFull();
  } else {
    const ex = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
    if (ex) Promise.resolve(ex.call(document)).catch(()=>{});
    const pv = $('playerView');
    if (pv) pv.classList.remove('lyrics-full');
  }
}
$('fsBtn').addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', () => { updateFsIcon(); syncLyricsFull(); });
document.addEventListener('webkitfullscreenchange', () => { updateFsIcon(); syncLyricsFull(); });
updateFsIcon();

var rafId = null;
audio.addEventListener('timeupdate', () => {
  if (rafId) return;
  rafId = requestAnimationFrame(() => { updateProgress(); updateLyric(); rafId = null; });
});
audio.addEventListener('loadedmetadata',()=>{$('durTime').textContent=fmt(audio.duration);});
audio.addEventListener('play',()=>{ syncPlayIcon(); });
audio.addEventListener('pause',()=>{ syncPlayIcon(); });
audio.addEventListener('ended',onEnded);
audio.addEventListener('error', () => {
  const s = (cur >= 0 && cur < songs.length) ? songs[cur] : null;
  if (s && s.source === 'netease' && audio.src) {
    toast('音频加载失败，1 秒后自动跳过');
    setTimeout(() => { if (songs[cur] === s) step(1); }, 1000);
  }
});
