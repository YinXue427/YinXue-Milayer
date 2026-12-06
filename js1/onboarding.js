/* ============================================================
   新手引导 + 重置播放器
   ============================================================ */
(function () {

  var TOUR_KEY = 'onboarded';

  /* ---------- 引导步骤 ---------- */
  var STEPS = [
    {
      target: null,
      icon: '<svg viewBox="0 0 24 24"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.6"/><circle cx="16.5" cy="16" r="2.6"/></svg>',
      title: '欢迎来到 YinXue Milayer',
      desc: '一个本地 + 网易云双音源的播放器。首页看推荐，搜索页找歌，我的页面管理歌单和设置。'
    },
    {
      target: ['.sb-nav-item[data-index="1"]', '.nav-tab[data-index="1"]', '#searchInput'],
      icon: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.6"/><path d="M20.2 20.2l-4.3-4.3"/></svg>',
      title: '找歌：搜索或导入',
      desc: '搜索页输入歌名就能听网易云的歌；本地文件可以用「我的 → 导入」直接拖进来，歌词会自动匹配同名 .lrc。'
    },
    {
      target: ['.p-right', '#lyricWrap', '.card', '.rank-card'],
      icon: '<svg viewBox="0 0 24 24"><path d="M4 6h16"/><path d="M4 12h10"/><path d="M4 18h13"/></svg>',
      title: '歌词有两种动效',
      desc: '播放页右半屏是歌词：默认 AMLL（Apple Music 风格，逐字擦除 + 弹性滚动），设置里能一键切回原版滚动。两套字号、行距、弹簧等参数各自独立保存。',
      descAlt: '先从上面点一首歌开始播放，播放页右半屏就是歌词：默认 AMLL（Apple Music 风格，逐字擦除 + 弹性滚动），设置里能一键切回原版滚动。'
    },
    {
      target: ['#openSettingsPlayer', '.sb-nav-item[data-index="2"]'],
      icon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 9 19.4a1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 4.6 9a1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 9 4.6a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/></svg>',
      title: '设置里还能微调',
      desc: '歌词字号、行距、弹簧、模糊、是否显示翻译和音译都在「我的 → 设置」。底部还有「重置播放器」和「重新观看引导」。'
    }
  ];

  var idx = 0, host = null, spot = null, card = null;

  /* 元素是否真的画在屏幕上：只看自身的 display/opacity 不够，
     播放页的 .p-right 在首页是「display:block 但祖先被隐藏」，
     会被误判成可见，高亮框就套在一片空白上。checkVisibility 能沿祖先链判断。 */
  function reallyVisible(n) {
    if (typeof n.checkVisibility === 'function') {
      try { return n.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }); } catch (e) {}
    }
    var el = n;
    while (el && el !== document.documentElement) {
      var cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < .05) return false;
      el = el.parentElement;
    }
    return true;
  }

  function pickVisible(selectors) {
    if (!selectors) return null;
    for (var i = 0; i < selectors.length; i++) {
      var sel = selectors[i];
      var nodes = document.querySelectorAll(sel);
      for (var j = 0; j < nodes.length; j++) {
        var n = nodes[j];
        var r = n.getBoundingClientRect();
        if (r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < window.innerHeight && reallyVisible(n)) {
          return n;
        }
      }
    }
    return null;
  }

  function placeSpot(el) {
    var vw = window.innerWidth, vh = window.innerHeight;
    if (!el) {
      spot.style.left = '0px'; spot.style.top = '0px';
      spot.style.width = vw + 'px'; spot.style.height = vh + 'px';
      spot.style.borderRadius = '0px';
      spot.style.boxShadow = 'none';
      spot.style.background = 'rgba(0,0,0,.74)';
      return;
    }
    var r = el.getBoundingClientRect(), pad = 8;
    var x = Math.max(0, r.left - pad), y = Math.max(0, r.top - pad);
    var w = Math.min(vw - x, r.width + pad * 2), h = Math.min(vh - y, r.height + pad * 2);
    spot.style.left = x + 'px'; spot.style.top = y + 'px';
    spot.style.width = w + 'px'; spot.style.height = h + 'px';
    spot.style.borderRadius = '14px';
    spot.style.boxShadow = '0 0 0 9999px rgba(0,0,0,.74)';
    spot.style.background = 'transparent';
  }

  function render() {
    var st = STEPS[idx];
    document.getElementById('tourStep').textContent = (idx + 1) + ' / ' + STEPS.length;
    document.getElementById('tourIcon').innerHTML = st.icon;
    document.getElementById('tourTitle').textContent = st.title;
    var el = pickVisible(st.target);
    /* 这一步本想指向播放页歌词区，但当前不在播放页（回退到了推荐卡）时，
       文案要换成「先点一首歌」，否则用户看到高亮的是卡片却读「右半屏是歌词」 */
    var onLyricPane = !!(el && el.closest && el.closest('.p-right'));
    document.getElementById('tourDesc').textContent = (st.descAlt && !onLyricPane) ? st.descAlt : st.desc;

    document.getElementById('tourNext').textContent = idx === STEPS.length - 1 ? '开始使用' : '下一步';

    var dots = document.getElementById('tourDots');
    dots.innerHTML = '';
    for (var i = 0; i < STEPS.length; i++) {
      var d = document.createElement('i');
      if (i === idx) d.className = 'on';
      dots.appendChild(d);
    }

    placeSpot(el);

    /* 卡片：贴着目标放，别挡住高亮 */
    var vw = window.innerWidth, vh = window.innerHeight;
    card.style.transform = 'translateX(-50%)';
    card.style.left = '50%';

    if (el) {
      var r = el.getBoundingClientRect();
      card.style.bottom = 'auto';
      /* 侧边栏这类贴左边的目标：卡片放到它右边，而不是跑到屏幕中间 */
      if (r.right < vw * 0.36 && r.right + 460 < vw) {
        card.style.transform = 'none';
        card.style.left = (r.right + 26) + 'px';
        card.style.top = Math.max(20, Math.min(vh - (card.offsetHeight || 260) - 20, r.top - 10)) + 'px';
      } else {
        var cardH = card.offsetHeight || 250;
        if (r.bottom + cardH + 40 < vh) {
          card.style.top = (r.bottom + 22) + 'px';
        } else if (r.top - cardH - 40 > 0) {
          card.style.top = 'auto';
          card.style.bottom = (vh - r.top + 22) + 'px';
        } else {
          card.style.top = 'auto';
          card.style.bottom = '32px';
        }
      }
    } else {
      card.style.top = 'auto';
      card.style.bottom = 'calc(50% - 150px)';
    }
  }

  function open() {
    host = document.getElementById('tour');
    if (!host) return;
    spot = document.getElementById('tourSpot');
    card = document.getElementById('tourCard');
    if (!host || !spot || !card) return;
    idx = 0;
    host.classList.add('on');
    host.setAttribute('aria-hidden', 'false');
    render();
  }

  function close(markDone) {
    if (!host) return;
    host.classList.remove('on');
    host.setAttribute('aria-hidden', 'true');
    if (markDone) Store.set(TOUR_KEY, true);
  }

  function next() {
    if (idx >= STEPS.length - 1) { close(true); return; }
    idx++;
    render();
  }

  function bind() {
    var n = document.getElementById('tourNext');
    var s = document.getElementById('tourSkip');
    if (n) n.addEventListener('click', next);
    if (s) s.addEventListener('click', function () { close(true); });

    var replay = document.getElementById('btnReplayTour');
    if (replay) replay.addEventListener('click', function () {
      if (typeof closeMySubView === 'function') closeMySubView();
      open();
    });

    window.addEventListener('resize', function () {
      if (host && host.classList.contains('on')) render();
    });
    document.addEventListener('keydown', function (e) {
      if (!host || !host.classList.contains('on')) return;
      if (e.key === 'Escape') close(true);
      if (e.key === 'ArrowRight' || e.key === 'Enter') next();
    });

    /* 首次打开：延迟一点，等首页渲染完再引导 */
    if (!Store.get(TOUR_KEY, false)) {
      setTimeout(function () { open(); }, 900);
    }
  }

  /* ---------- 重置播放器 ---------- */
  function resetAll() {
    try { if (typeof audio !== 'undefined' && audio) { audio.pause(); audio.removeAttribute('src'); } } catch (e) {}
    try {
      var keys = [];
      for (var i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        if (key && key.indexOf('yin_') === 0) localStorage.removeItem(key);
      }
      sessionStorage.clear();
    } catch (e) {}
    /* 重新加载：storage 已空，首屏会重新弹引导 */
    location.replace(location.pathname + location.search);
  }

  function bindReset() {
    var btn = document.getElementById('btnResetAll');
    var mask = document.getElementById('resetMask');
    var cancel = document.getElementById('resetCancel');
    var ok = document.getElementById('resetConfirm');
    if (!btn || !mask) return;

    btn.addEventListener('click', function () { mask.classList.add('on'); });
    if (cancel) cancel.addEventListener('click', function () { mask.classList.remove('on'); });
    mask.addEventListener('click', function (e) { if (e.target === mask) mask.classList.remove('on'); });
    if (ok) ok.addEventListener('click', function () {
      ok.disabled = true;
      ok.textContent = '正在重置…';
      resetAll();
    });
  }

  function init() {
    bind();
    bindReset();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.PlayerTour = { open: open, close: close, next: next };

})();
