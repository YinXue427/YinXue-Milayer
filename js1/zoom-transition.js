/* ============================================================
   mini → 全屏播放器：一镜到底的 zoom 转场

   思路（对应 WWDC24 的 zoom transition，不依赖 View Transition API）：
   · 面板：clip-path: inset(...) 从迷你播放条的矩形扩张到全屏。
     裁的是"可见区域"，不是缩放内容，所以文字不会被拉伸或糊掉，
     观感是"这条玻璃面板长成整页"。
   · 封面：FLIP。先读出播放器封面的最终矩形，再把封面逆向摆到
     迷你封面的矩形上，下一帧归零，于是它一路飞到该去的位置。
     两段动画同一个缓动、同一个时长，所以是一镜到底。
   · 关闭反向：面板收成条、封面飞回条上的封面位，落定后才把 mini 显示出来。

   降级：不支持 clip-path / 开了「减弱动态效果」/ 没有可展开的迷你条 → 直接切视图。
   ============================================================ */

var ZoomTransition = (function () {
  var DUR = 460;                                  /* 与 --spring-smooth 的落定时间同量级 */
  var EASE = 'cubic-bezier(.22,1,.36,1)';
  var busy = false;

  function clipSupported() {
    return !!(window.CSS && CSS.supports && CSS.supports('clip-path', 'inset(0px round 0px)'));
  }
  function reduced() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function ready() { return !busy && clipSupported() && !reduced(); }
  /* 上一次动画被打断（快速连点）时先复位，避免残留内联样式 */
  function recover() { if (busy) clearStyles(); }

  /* 迷你条矩形 → 相对播放器的 inset（起点） */
  function insetFor(inner, outer) {
    var t = Math.max(0, Math.round(inner.top - outer.top));
    var r = Math.max(0, Math.round(outer.right - inner.right));
    var b = Math.max(0, Math.round(outer.bottom - inner.bottom));
    var l = Math.max(0, Math.round(inner.left - outer.left));
    return 'inset(' + t + 'px ' + r + 'px ' + b + 'px ' + l + 'px round 24px)';
  }

  /* 把 el 逆推到 from（from/to 都是视口坐标） */
  function flipTo(el, from, to) {
    var sx = from.width / to.width;
    var sy = from.height / to.height;
    el.style.transformOrigin = '0 0';
    el.style.transform = 'translate(' + (from.left - to.left) + 'px,' + (from.top - to.top) + 'px)'
      + ' scale(' + sx + ',' + sy + ')';
  }

  /* 一块"玻璃壳"：起手时与迷你播放条同形（24 圆角、1px 内描边、半透明底），
     随面板扩张同时化开，于是看到的是"这条玻璃长成整页"，而不是内容凭空出现 */
  function makeShell(pv) {
    var sh = document.createElement('div');
    sh.className = 'zoom-shell';
    pv.insertBefore(sh, pv.firstChild);
    return sh;
  }

  function raw(name) {
    if (typeof window.setViewRaw === 'function') window.setViewRaw(name);
    else if (typeof window.setView === 'function') window.setView(name);
  }

  function clearStyles() {
    var pv = document.getElementById('playerView');
    if (pv) {
      pv.style.transition = '';
      pv.style.clipPath = '';
      pv.style.transform = '';
      pv.style.opacity = '';
      var body = pv.querySelector('.p-body');
      if (body) { body.style.transition = ''; body.style.opacity = ''; }
      var card = pv.querySelector('.cover-card');
      if (card) { card.style.transition = ''; card.style.transform = ''; card.style.transformOrigin = ''; }
      var shells = pv.querySelectorAll('.zoom-shell');
      for (var i = 0; i < shells.length; i++) shells[i].remove();
    }
    busy = false;
    document.body.classList.remove('zoom-playing');
  }

  /* ---------- 打开 ---------- */
  function open() {
    var pv = document.getElementById('playerView');
    var mini = document.getElementById('mini');
    if (!pv || !mini) return false;
    if (pv.classList.contains('on')) return false;
    if (!mini.classList.contains('show')) return false;   /* 没有条可以从哪儿长大 */
    if (!ready()) return false;

    var mcover = document.getElementById('miniCover');
    var mr = mini.getBoundingClientRect();
    var cr = mcover ? mcover.getBoundingClientRect() : null;

    busy = true;
    document.body.classList.add('zoom-playing');

    raw('player');                     /* 状态、背景、歌词定位都按原逻辑走 */

    pv.style.transition = 'none';
    pv.style.transform = 'none';
    pv.style.opacity = '1';

    var pr = pv.getBoundingClientRect();
    pv.style.clipPath = insetFor(mr, pr);

    var shell = makeShell(pv);
    shell.style.transition = 'none';
    shell.style.opacity = '1';
    shell.style.borderRadius = '24px';

    var card = pv.querySelector('.cover-card');
    var body = pv.querySelector('.p-body');
    var tr = null;
    if (card && cr && cr.width > 0) {
      tr = card.getBoundingClientRect();
      card.style.transition = 'none';
      flipTo(card, cr, tr);
    }
    if (body) { body.style.transition = 'none'; body.style.opacity = '0'; }

    void pv.offsetWidth;               /* 强制一帧，让起点真的落地 */

    requestAnimationFrame(function () {
      pv.style.transition = 'clip-path ' + DUR + 'ms ' + EASE;
      if (card && tr) card.style.transition = 'transform ' + DUR + 'ms ' + EASE;
      requestAnimationFrame(function () {
      pv.style.clipPath = 'inset(0px 0px 0px 0px round 0px)';

      shell.style.transition = 'border-radius ' + DUR + 'ms ' + EASE + ', opacity 300ms ease 140ms';
      shell.style.borderRadius = '0px';
      shell.style.opacity = '0';

      if (card && tr) {
        card.style.transition = 'transform ' + DUR + 'ms ' + EASE;
        card.style.transform = '';
        /* 落定后把 3D 倾斜柔和地接回来，避免一帧跳变 */
        setTimeout(function () {
          card.style.transition = 'transform .32s ' + EASE;
          card.style.transformOrigin = '';
          setTimeout(function () { card.style.transition = ''; }, 360);
        }, DUR);
      }
      if (body) {
        body.style.transition = 'opacity 260ms ease 130ms';
        body.style.opacity = '1';
      }
      setTimeout(clearStyles, DUR + 420);
      });
    });
    return true;
  }

  /* ---------- 关闭 ---------- */
  function close(target) {
    var pv = document.getElementById('playerView');
    var mini = document.getElementById('mini');
    if (!pv || !mini) return false;
    recover();
    if (target === 'player') return false;
    if (!pv.classList.contains('on')) return false;
    if (typeof cur !== 'undefined' && cur < 0) return false;
    if (!ready()) return false;

    /* 量 mini 的落点：临时显示但不占视觉 */
    mini.style.transition = 'none';
    mini.classList.add('show');
    mini.style.opacity = '0';
    mini.style.pointerEvents = 'none';
    var mcover = document.getElementById('miniCover');
    var mr = mini.getBoundingClientRect();
    var cr = mcover ? mcover.getBoundingClientRect() : null;
    mini.classList.remove('show');
    mini.style.opacity = '';
    mini.style.pointerEvents = '';

    var card = pv.querySelector('.cover-card');
    var body = pv.querySelector('.p-body');
    var pr = pv.getBoundingClientRect();
    var tr = card ? card.getBoundingClientRect() : null;

    busy = true;
    document.body.classList.add('zoom-playing');

    pv.style.transition = 'none';
    pv.style.transform = 'none';
    pv.style.opacity = '1';
    pv.style.clipPath = 'inset(0px 0px 0px 0px round 0px)';
    var shell = makeShell(pv);
    shell.style.transition = 'none';
    shell.style.opacity = '0';
    shell.style.borderRadius = '0px';

    if (card && tr) {
      card.style.transition = 'none';
      card.style.transform = '';
      card.style.transformOrigin = '0 0';
      card.style.transform = 'rotateY(0deg) rotateX(0deg)';
    }
    void pv.offsetWidth;

    requestAnimationFrame(function () {
      pv.style.transition = 'clip-path ' + DUR + 'ms ' + EASE;
      if (card && tr && cr && cr.width > 0) card.style.transition = 'transform ' + DUR + 'ms ' + EASE;
      requestAnimationFrame(function () {
      pv.style.clipPath = insetFor(mr, pr);

      shell.style.transition = 'border-radius ' + DUR + 'ms ' + EASE + ', opacity 260ms ease 60ms';
      shell.style.borderRadius = '24px';
      shell.style.opacity = '1';

      if (card && tr && cr && cr.width > 0) {
        flipTo(card, cr, tr);
      }
      if (body) {
        body.style.transition = 'opacity 200ms ease';
        body.style.opacity = '0';
      }

      setTimeout(function () {
        /* 先把播放器压成不可见再切视图，避免清 clip 时闪一帧全屏 */
        pv.style.transition = 'none';
        pv.style.opacity = '0';
        raw(target || 'lib');

        /* mini 立刻落到最终位置，不要它从下方再滑一次 */
        mini.style.transition = 'none';
        mini.classList.add('show');
        void mini.offsetWidth;
        setTimeout(function () { mini.style.transition = ''; }, 30);

        clearStyles();
      }, DUR);
      });
    });
    return true;
  }

  return { open: open, close: close, canAnimate: ready };
})();
