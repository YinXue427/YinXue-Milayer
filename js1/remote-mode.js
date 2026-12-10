/* ============================================================
   遥控器模式（电视 / 大屏）
   - 方向键在可交互元素之间按几何方向移动焦点
   - Enter / 空格 = OK，Esc / 退格 = 返回
   - 焦点用一枚跟随移动的光环表示，位移和尺寸都带缓动
   - 开关存本地；开启后方向键不再滚动页面
   ============================================================ */

var RemoteMode = (function () {
  var on = false;
  var ring = null;
  var curEl = null;
  var scrollTimer = null;

  /* 可聚焦的东西：卡片、列表行、导航、按钮、开关行 */
  var SEL = [
    '.card', '.queue-item', '.sb-nav-item', '.nav-tab', '#mini',
    '.artist-song-card', '.rc-row', '.seg-btn', '.qm-tab',
    '.a-album-card', '.a-mv-card', '.my-tool-row', '.table-row',
    '.btn', '.icon-btn', '.my-subview .setting-row', '.search-tab'
  ].join(',');

  function ensureRing() {
    if (ring && ring.isConnected) return ring;
    ring = document.createElement('div');
    ring.className = 'focus-ring';
    document.body.appendChild(ring);
    return ring;
  }

  /* 只看元素自身不够：隐藏视图里的子元素 computed opacity 仍是 1，
     必须一路往上查，父级哪个是透明的就整支都不要 */
  function chainVisible(el) {
    var n = el;
    while (n && n !== document.body) {
      var cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      if (parseFloat(cs.opacity) < 0.06) return false;
      n = n.parentElement;
    }
    return true;
  }

  function visible(el) {
    var r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return false;
    if (el.closest('.zoom-stage') || el.closest('[aria-hidden="true"]')) return false;
    if (!chainVisible(el)) return false;
    return r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
  }

  function candidates() {
    var all = Array.prototype.slice.call(document.querySelectorAll(SEL));
    var out = [];
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      /* 同一张卡片里的操作按钮不参与，否则焦点会卡在角落 */
      if (el.classList.contains('icon-btn') && el.closest('.card-acts')) continue;
      if (el.classList.contains('queue-item-del')) continue;
      if (visible(el)) out.push(el);
    }
    return out;
  }

  function center(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }

  function paint(el) {
    var rg = ensureRing();
    var r = el.getBoundingClientRect();
    var rad = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 12;
    rg.style.width = r.width + 'px';
    rg.style.height = r.height + 'px';
    rg.style.borderRadius = Math.min(rad + 4, 30) + 'px';
    /* 白底元素（侧栏选中项）上光靠描边看不出来，整体放大 4.5%，靠边缘位移辨认 */
    rg.style.transform = 'translate3d(' + r.left + 'px,' + r.top + 'px,0) scale(1.045)';
    rg.classList.add('show');
  }

  function focus(el, silent) {
    if (!el) return;
    curEl = el;
    paint(el);
    if (!silent) {
      try { el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { }
    }
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function () { if (curEl === el) paint(el); }, 260);
  }

  function pick(dir) {
    var list = candidates();
    if (!list.length) return null;
    if (!curEl || !curEl.isConnected || list.indexOf(curEl) < 0) {
      curEl = list[0];
      return list[0];
    }
    var cr = curEl.getBoundingClientRect();
    var c = center(cr);
    var best = null, bestCost = Infinity;

    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el === curEl) continue;
      var r = el.getBoundingClientRect();
      var p = center(r);
      var dx = p.x - c.x, dy = p.y - c.y;

      var main = 0, cross = 0;
      if (dir === 'up') { if (dy > -2) continue; main = -dy; cross = Math.abs(dx); }
      else if (dir === 'down') { if (dy < 2) continue; main = dy; cross = Math.abs(dx); }
      else if (dir === 'left') { if (dx > -2) continue; main = -dx; cross = Math.abs(dy); }
      else { if (dx < 2) continue; main = dx; cross = Math.abs(dy); }

      /* 主方向越近越好，垂直偏移罚重一点，避免跳到隔壁列 */
      var cost = main + cross * 2.2;
      if (cross > 8 && main < cross * 0.35) cost += 900;
      if (cost < bestCost) { bestCost = cost; best = el; }
    }
    return best;
  }

  function move(dir) {
    var next = pick(dir);
    if (next) focus(next);
  }

  function activate() {
    if (!curEl || !curEl.isConnected) return;
    var el = curEl;
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') { el.focus(); return; }
    var box = el.querySelector('input[type="checkbox"]');
    if (box && !el.matches('input')) { box.click(); return; }
    el.click();
  }

  function back() {
    var mask = document.getElementById('queueMask');
    if (mask && mask.classList.contains('on')) { mask.classList.remove('on'); return; }
    var login = document.getElementById('loginMask');
    if (login && login.classList.contains('on')) { login.classList.remove('on'); return; }
    if (typeof MySubView !== 'undefined' && window.closeMySubView) {
      var sub = document.getElementById('mySubView');
      if (sub && sub.classList.contains('on')) { window.closeMySubView(); return; }
    }
    var pv = document.getElementById('playerView');
    if (pv && pv.classList.contains('on')) { window.setView('lib'); return; }
    var dv = document.getElementById('detailView');
    var av = document.getElementById('artistView');
    if ((dv && dv.classList.contains('on')) || (av && av.classList.contains('on'))) {
      window.setView('lib');
      return;
    }
  }

  function onKey(e) {
    if (!on) return;
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;

    var k = e.key;
    if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'ArrowLeft' || k === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      move({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[k]);
      return;
    }
    if (k === 'Enter' || k === ' ' || k === 'Spacebar') {
      e.preventDefault();
      e.stopPropagation();
      activate();
      return;
    }
    if (k === 'Escape' || k === 'Backspace' || k === 'BrowserBack') {
      e.preventDefault();
      e.stopPropagation();
      back();
      return;
    }
  }

  function setEnabled(v, save) {
    on = !!v;
    document.body.classList.toggle('remote-mode', on);
    var sw = document.getElementById('toggleRemote');
    if (sw) sw.checked = on;
    if (save !== false) { try { Store.set('remote_mode', on); } catch (e) { } }

    if (on) {
      ensureRing();
      var list = candidates();
      if (list.length) focus(list[0]);
      if (typeof toast === 'function') toast('遥控器模式：方向键移动，Enter 确认，Esc 返回');
    } else if (ring) {
      ring.classList.remove('show');
      curEl = null;
    }
  }

  function init() {
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('click', function (e) {
      if (!on) return;
      var el = e.target.closest(SEL);
      if (el && el !== curEl) focus(el, true);
    }, true);
    window.addEventListener('resize', function () { if (on && curEl && curEl.isConnected) paint(curEl); });

    /* 滚动时环要跟着走，否则会停在旧坐标上 */
    var scrollRaf = 0;
    window.addEventListener('scroll', function () {
      if (!on || !curEl || !curEl.isConnected) return;
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(function () {
        scrollRaf = 0;
        if (curEl && curEl.isConnected) paint(curEl);
      });
    }, true);

    var saved = false;
    try { saved = Store.get('remote_mode', false) === true; } catch (e) { }
    function bind() {
      var sw = document.getElementById('toggleRemote');
      if (sw && !sw._rbound) {
        sw._rbound = true;
        sw.checked = saved;
        sw.addEventListener('change', function () { setEnabled(this.checked); });
      }
      if (saved) setEnabled(true, false);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
    else bind();
  }

  init();

  return {
    isOn: function () { return on; },
    set: setEnabled,
    move: move,
    back: back,
    activate: activate,
    focusFirst: function () { var l = candidates(); if (l.length) focus(l[0]); }
  };
})();
