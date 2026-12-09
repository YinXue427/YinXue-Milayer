/* ============================================================
   随心听（Radio）
   - 推荐 5 首做起点；点一首后 → 以它为种子取 5 首相似歌曲接在后面
   - 播到链尾时，以链尾那首为种子再取 5 首，一直延伸下去
   - 队列里的每首打 _radio 标记：只有随心听自己建的链才会自动延伸，
     用户在别处点的歌不会莫名其妙被续上
   ============================================================ */

var radioChain = Store.get('radio_chain', false) === true;
var radioSeeds = [];
var _radioLoading = false;
var _radioBusy = false;
var _radioRetried = false;

/* ---- 网易云歌曲对象 → 播放器歌曲对象（与搜索页同一套字段） ---- */
function radioMapSong(s) {
  const artists = (s.ar || s.artists || []).map(a => a.name).join(' / ') || '未知';
  const alb = s.al || s.album || {};
  const pic = normalizePic(alb.picUrl || s.picUrl || '');
  return {
    id: ++uid,
    nid: s.id,
    name: s.name || '未知歌曲',
    artist: alb.name ? `${artists} · ${alb.name}` : artists,
    url: null,
    cover: pic || null,
    hasExternalCover: !!pic,
    lyrics: [],
    dur: (s.dt || s.duration || 0) / 1000,
    base: '',
    source: 'netease'
  };
}

/* ---- 推荐 5 首 ---- */
async function loadRadioSeeds(force) {
  if (_radioLoading && !force) return;
  if (radioSeeds.length && !force) { renderRadio(); return; }
  _radioLoading = true;
  const empty = $('radioSeedEmpty');
  if (empty) { empty.style.display = 'flex'; empty.textContent = '正在取推荐…'; }
  try {
    const res = await API.fetch(`${API_BASE}/personalized/newsong?limit=5`);
    const j = await res.json();
    const arr = (j.result || []).slice(0, 5).map(x => x.song || x.songInfo || x);
    radioSeeds = arr.filter(x => x && x.id).map(radioMapSong);
    if (!radioSeeds.length) throw new Error('empty');
  } catch (e) {
    if (empty) { empty.style.display = 'flex'; empty.textContent = '推荐没取到，点右上角「换一批」再试'; }
    /* 网络抖动：静默重试一次 */
    if (!_radioRetried) {
      _radioRetried = true;
      _radioLoading = false;
      setTimeout(function () { loadRadioSeeds(true); }, 1200);
      return;
    }
  }
  _radioRetried = false;
  _radioLoading = false;
  renderRadio();
}

/* ---- 取相似 5 首 ---- */
async function radioFetchSimi(nid) {
  const res = await API.fetch(`${API_BASE}/simi/song?id=${nid}&limit=5`);
  const j = await res.json();
  return (j.songs || []).map(radioMapSong);
}

function radioDedupe(list, pool) {
  const seen = new Set(pool.map(s => String(s.nid)));
  return list.filter(s => {
    if (!s || !s.nid) return false;
    const k = String(s.nid);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/* ---- 开始一条链 ---- */
async function radioStart(seed) {
  if (!seed || !seed.nid) return;
  if (window.Fade) Fade.cancelCross();
  const start = Object.assign({}, seed, { _radio: true });
  songs = [start];
  cur = -1;
  radioChain = true;
  Store.set('radio_chain', true);
  playSong(0, false);        /* 留在随心听页看链路，不强行跳全屏播放页 */
  toast('随心听开始：' + start.name);

  try {
    const simi = await radioFetchSimi(seed.nid);
    const add = radioDedupe(simi, songs).slice(0, 5).map(s => Object.assign(s, { _radio: true }));
    songs = songs.concat(add);
  } catch (e) {}
  renderQueue();
  renderRadio();
  Store.savePlaylist();
}

/* ---- 链尾续接：以链尾那首为种子再取 5 首 ---- */
function radioNext(cb) {
  if (_radioBusy) return;
  const tail = songs[songs.length - 1];
  if (!tail || !tail.nid) { cb && cb(-1); return; }
  _radioBusy = true;
  radioFetchSimi(tail.nid).then(list => {
    const add = radioDedupe(list, songs).slice(0, 5).map(s => Object.assign(s, { _radio: true }));
    songs = songs.concat(add);
    renderQueue();
    renderRadio();
    Store.savePlaylist();
    _radioBusy = false;
    cb && cb(add.length ? songs.length - add.length : -1);
  }).catch(() => {
    _radioBusy = false;
    cb && cb(-1);
  });
}

/* 提前补齐：播到倒数第二首时就去取下一批，播完不用等接口 */
function radioMaybeExtend() {
  if (!radioChain || _radioBusy) return;
  if (cur < 0 || !songs[cur] || !songs[cur]._radio) return;
  if (songs.length - 1 - cur > 1) return;
  radioNext(null);
}

function radioStop() {
  radioChain = false;
  Store.set('radio_chain', false);
  renderRadio();
  toast('已停止随心听');
}

/* ---- 渲染 ---- */
function renderRadio() {
  const grid = $('radioSeeds');
  if (grid && typeof renderCards === 'function') renderCards(grid, radioSeeds, true);
  const empty = $('radioSeedEmpty');
  if (empty) {
    empty.style.display = radioSeeds.length ? 'none' : 'flex';
    if (!radioSeeds.length && !_radioLoading) empty.textContent = '点右上角「换一批」取推荐';
  }

  const block = $('radioChainBlock');
  const listEl = $('radioChainList');
  if (!block || !listEl) return;

  const inChain = radioChain && cur >= 0 && songs[cur] && songs[cur]._radio;
  block.style.display = inChain ? '' : 'none';
  if (!inChain) { listEl.innerHTML = ''; return; }

  /* 从当前这首开始往后展示一屏 */
  const from = Math.max(0, cur);
  const view = songs.slice(from, from + 12);
  listEl.innerHTML = view.map((s, k) => {
    const idx = from + k;
    return `<div class="rc-row${idx === cur ? ' on' : ''}" data-idx="${idx}">
      <div class="rc-no">${idx === cur ? '<span class="rc-eq"><i></i><i></i><i></i></span>' : (k + 1)}</div>
      <div class="rc-cover" style="${s.cover ? `background-image:url(&quot;${s.cover}&quot;)` : ''}"></div>
      <div class="rc-meta">
        <div class="rc-name">${esc(s.name)}</div>
        <div class="rc-artist">${esc(s.artist)}</div>
      </div>
      <div class="rc-dur">${s.dur ? fmt(s.dur) : ''}</div>
    </div>`;
  }).join('');
}

/* ---- 交互 ---- */
(function () {
  const grid = $('radioSeeds');
  if (grid) grid.addEventListener('click', e => {
    const card = e.target.closest('.card');
    if (!card) return;
    const item = radioSeeds[+card.dataset.i];
    if (item) radioStart(item);
  });

  const refresh = $('radioRefresh');
  if (refresh) refresh.addEventListener('click', () => { radioSeeds = []; loadRadioSeeds(true); });

  const stop = $('radioStop');
  if (stop) stop.addEventListener('click', radioStop);

  const listEl = $('radioChainList');
  if (listEl) listEl.addEventListener('click', e => {
    const row = e.target.closest('.rc-row');
    if (!row) return;
    const idx = +row.dataset.idx;
    if (idx >= 0 && idx < songs.length) playSong(idx, true);
  });
})();

var Radio = {
  start: radioStart,
  next: radioNext,
  maybeExtend: radioMaybeExtend,
  stop: radioStop,
  render: renderRadio,
  reload: function () { radioSeeds = []; loadRadioSeeds(true); }
};
