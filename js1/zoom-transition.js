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

  /* 视口矩形 → 目标元素的 inset 裁切（圆角随起点走） */
  function insetFromRect(r, outer, radius) {
    var c = function (v) { return Math.max(0, Math.round(v)); };
    return 'inset(' + c(r.top - outer.top) + 'px ' + c(outer.right - r.right) + 'px '
      + c(outer.bottom - r.bottom) + 'px ' + c(r.left - outer.left) + 'px round '
      + Math.max(0, Math.round(radius || 0)) + 'px)';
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

  /* =========================================================
     通用二级页转场：卡片 / 列表行 → 整页（detail / artist / 设置 / 关于 / 开发者）
     与播放器同一套思路：裁可见区域（clip-path），不缩放内容，
     所以是从被点的那个方块"长成"整页，文字不会被拉糊。
     ========================================================= */
  var SRC_SEL = '.card, .my-tool-row, .a-album-card, .a-mv-card';
  var srcEl = null, srcRect = null, srcRadius = 18, lastSrc = null;

  function captureFrom(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var el = t.closest(SRC_SEL);
    if (!el) return;
    var r = el.getBoundingClientRect();
    if (r.width < 12 || r.height < 12) return;
    var rad = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 18;
    srcEl = el;
    srcRect = { left: r.left, top: r.top, width: r.width, height: r.height };
    srcRadius = Math.min(rad, 28);
  }
  if (document.addEventListener) document.addEventListener('pointerdown', captureFrom, true);

  /* 起点：本次点击的方块；没有就用上一次（返回时复用） */
  function snapSource(useLast) {
    if (srcRect) {
      var s0 = { left: srcRect.left, top: srcRect.top, width: srcRect.width, height: srcRect.height, radius: srcRadius, el: srcEl };
      return s0;
    }
    if (!useLast || !lastSrc) return null;
    /* 列表可能滚动过：优先用元素当前真实位置 */
    var el = lastSrc.el;
    if (el && el.isConnected) {
      var r = el.getBoundingClientRect();
      if (r.width > 12 && r.height > 12 && r.bottom > 0 && r.top < window.innerHeight) {
        return { left: r.left, top: r.top, width: r.width, height: r.height, radius: lastSrc.radius, el: el };
      }
    }
    return { left: lastSrc.left, top: lastSrc.top, width: lastSrc.width, height: lastSrc.height, radius: lastSrc.radius, el: el };
  }

  function pickFade(el, sel) {
    var out = [];
    (sel || []).forEach(function (q) {
      var n = el.querySelector(q);
      if (n) out.push(n);
    });
    return out;
  }

  function killShells(el) {
    var shells = el.querySelectorAll('.zoom-shell');
    for (var i = 0; i < shells.length; i++) shells[i].remove();
  }

  function releasePanel(el, fade, after) {
    el.style.transition = '';
    el.style.clipPath = '';
    el.style.transform = '';
    el.style.opacity = '';
    el.style.visibility = '';
    killShells(el);
    (fade || []).forEach(function (n) {
      n.style.transition = '';
      n.style.opacity = '';
      n.style.transform = '';
    });
    busy = false;
    document.body.classList.remove('zoom-playing');
    if (typeof after === 'function') { try { after(); } catch (e) { } }
  }

  /* 封面飞行：把被点卡片里的封面提出来，一路放大到新页面的大封面位置。
     挂在新页面内部（不是 body），所以会被页面 clip 一起裁切，只在已经张开的那块窗口里可见，
     不会浮在外面飘过整屏；卡片同时隐藏，观感是"这张封面本身变成了那一页"。 */
  function flyCover(cardEl, targetEl, dur, host) {
    if (!cardEl || !targetEl) return null;
    var sc = cardEl.querySelector('.card-cover') || cardEl;
    var img = sc.querySelector('img');
    if (!img) return null;
    var sr = sc.getBoundingClientRect();
    var tr = targetEl.getBoundingClientRect();
    if (sr.width < 8 || tr.width < 8) return null;

    var rad = function (el2, rect) {
      var v = getComputedStyle(el2).borderTopLeftRadius || '0';
      if (v.indexOf('%') >= 0) return rect.width / 2;
      return parseFloat(v) || 0;
    };

    var hostEl = host || document.body;
    var hr = hostEl.getBoundingClientRect();

    var fly = document.createElement('div');
    fly.className = 'zoom-cover-fly';
    var im = document.createElement('img');
    im.src = img.currentSrc || img.src;
    im.alt = '';
    fly.appendChild(im);

    fly.style.left = (sr.left - hr.left) + 'px';
    fly.style.top = (sr.top - hr.top) + 'px';
    fly.style.width = sr.width + 'px';
    fly.style.height = sr.height + 'px';
    fly.style.borderRadius = rad(sc, sr) + 'px';
    hostEl.appendChild(fly);

    cardEl.classList.add('is-zooming');
    targetEl.style.transition = 'none';
    targetEl.style.opacity = '0';

    void fly.offsetWidth;
    requestAnimationFrame(function () {
      fly.style.transition = 'left ' + dur + 'ms ' + EASE + ', top ' + dur + 'ms ' + EASE
        + ', width ' + dur + 'ms ' + EASE + ', height ' + dur + 'ms ' + EASE
        + ', border-radius ' + dur + 'ms ' + EASE;
      fly.style.left = (tr.left - hr.left) + 'px';
      fly.style.top = (tr.top - hr.top) + 'px';
      fly.style.width = tr.width + 'px';
      fly.style.height = tr.height + 'px';
      fly.style.borderRadius = rad(targetEl, tr) + 'px';
    });

    setTimeout(function () {
      fly.remove();
      cardEl.classList.remove('is-zooming');
      targetEl.style.transition = '';
      targetEl.style.opacity = '';
    }, dur + 20);
    return fly;
  }

  /* opts: { prepare:fn, fade:[selector], radius, dur, after:fn } */
  function openPanel(el, opts) {
    opts = opts || {};
    if (!el) return false;
    var s = snapSource(false);
    if (!s) return false;
    if (!ready()) return false;
    if (!clipSupported()) return false;

    srcEl = null; srcRect = null;
    lastSrc = s;
    busy = true;
    document.body.classList.add('zoom-playing');

    /* 先摆成一个"藏着"的状态，prepare 里加 .on 也不会闪 */
    el.style.transition = 'none';
    el.style.transform = 'none';
    el.style.opacity = '0';
    el.style.visibility = 'visible';

    var fade = pickFade(el, opts.fade);
    fade.forEach(function (n) { n.style.transition = 'none'; n.style.opacity = '0'; });

    if (typeof opts.prepare === 'function') opts.prepare();

    var tr = el.getBoundingClientRect();

    /* 封面飞行要在页面布局就位后量目标位置 */
    if (opts.flyTo) { try { flyCover(s.el, opts.flyTo, opts.dur || DUR, el); } catch (e) { } }
    var radius = opts.radius != null ? opts.radius : s.radius;
    el.style.opacity = '1';
    el.style.clipPath = insetFromRect(s, tr, radius);

    var shell = makeShell(el);
    shell.style.transition = 'none';
    shell.style.opacity = '1';
    shell.style.borderRadius = radius + 'px';

    void el.offsetWidth;

    var dur = opts.dur || DUR;
    requestAnimationFrame(function () {
      el.style.transition = 'clip-path ' + dur + 'ms ' + EASE;
      requestAnimationFrame(function () {
        el.style.clipPath = 'inset(0px 0px 0px 0px round 0px)';

        shell.style.transition = 'border-radius ' + dur + 'ms ' + EASE + ', opacity 280ms ease 150ms';
        shell.style.borderRadius = '0px';
        shell.style.opacity = '0';

        fade.forEach(function (n) {
          n.style.transition = 'opacity 240ms ease ' + (opts.fadeDelay || 130) + 'ms';
          n.style.opacity = '1';
        });

        setTimeout(function () { releasePanel(el, fade, opts.after); }, dur + 80);
      });
    });
    return true;
  }

  /* opts: { finalize:fn, fade:[selector], hide:'hidden'|'', dur } */
  function closePanel(el, opts) {
    opts = opts || {};
    if (!el) return false;
    if (el.style.display === 'none') return false;
    if (!clipSupported() || reduced()) return false;
    var live = (el.classList.contains('on')) || el.style.visibility === 'visible';
    if (!live) return false;

    var s = snapSource(true);
    if (!s) return false;

    busy = true;
    document.body.classList.add('zoom-playing');

    el.style.transition = 'none';
    el.style.transform = 'none';
    el.style.opacity = '1';
    el.style.visibility = 'visible';
    el.style.clipPath = 'inset(0px 0px 0px 0px round 0px)';

    var fade = pickFade(el, opts.fade);
    fade.forEach(function (n) { n.style.transition = 'opacity 200ms ease'; n.style.opacity = '0'; });

    var shell = makeShell(el);
    shell.style.transition = 'none';
    shell.style.opacity = '0';
    shell.style.borderRadius = '0px';

    void el.offsetWidth;

    var dur = opts.dur || DUR;
    requestAnimationFrame(function () {
      el.style.transition = 'clip-path ' + dur + 'ms ' + EASE;
      requestAnimationFrame(function () {
        var tr = el.getBoundingClientRect();
        el.style.clipPath = insetFromRect(s, tr, s.radius);

        shell.style.transition = 'border-radius ' + dur + 'ms ' + EASE + ', opacity 240ms ease 90ms';
        shell.style.borderRadius = s.radius + 'px';
        shell.style.opacity = '1';

        setTimeout(function () {
          /* 先压成不可见再切状态，避免清 clip 时闪一帧全屏 */
          el.style.transition = 'none';
          el.style.opacity = '0';
          if (opts.hide === 'hidden') el.style.visibility = 'hidden';
          if (typeof opts.finalize === 'function') opts.finalize();
          releasePanel(el, fade, opts.after);
        }, dur);
      });
    });
    return true;
  }

  return { open: open, close: close, canAnimate: ready, openPanel: openPanel, closePanel: closePanel, capture: captureFrom };
})();
