/* ============================================================
   主页标语（一行大字）
   数据源：一言 hitokoto 的「网易云」分类（c=j）
     —— 句子来自网易云歌曲评论区，返回体里的 from 就是歌名，
        所以它本身就是「关于音乐的文字 API」，不用自己造
   策略：
     1. 同一天缓存一句，避免刷新就变
     2. 并发取 4 句 → 过滤（长度 / 中文占比 / 负能量 / 网感烂梗）→ 打分挑最像一句歌词语感的
     3. 一条都不合格、或请求失败 → 本地克制文案兜底
   ============================================================ */

var HomeQuote = (function () {
  var CACHE_KEY = 'home_quote_v3';    /* { text, from, day } */
  var API = 'https://v1.hitokoto.cn/?c=j&encode=json&charset=utf-8&max_length=40';
  var BATCH = 4;
  var TIMEOUT = 3200;

  /* 本地兜底：不抒情、不上价值，就是一句听歌的话 */
  var LOCAL = [
    '一首歌的长度，刚好够走完一段路。',
    '有些话说不出口，就交给前奏。',
    '先听三分钟，再决定要不要难过。',
    '旋律负责叙述，歌词负责承认。',
    '循环的不是歌，是某一段时间。',
    '安静下来，声音才有形状。',
    '耳机里放什么，今天就是什么天气。',
    '好歌不解释，它只负责出现。',
    '声音比记忆更早抵达。',
    '把今天调成你喜欢的音量。'
  ];

  /* 一票否决：这类句子放首页不合适 */
  var BLOCK = [
    '死', '自杀', '抑郁', '绝望', '永别', '离开世界', '无人问津', '沦为', '崩塌',
    '分手', '眼泪', '哭泣', '后悔', '遗憾', '卑微', '舔狗',
    '摆烂', '躺平', '内卷', '打工', '996', '破防', '泪目', '绝绝子', '爷青回', '冲鸭', '爱了'
  ];

  /* 加分：更像音乐 / 歌词语感 */
  var GOOD = ['歌', '旋律', '耳机', '前奏', '和弦', '唱', '听', '曲', '节奏', '音符', '音乐', '歌词', '演奏', '副歌', '声音', '夏天', '夜', '风', '街', '雨'];

  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }

  function cached() {
    try {
      var o = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      if (o && o.text && o.day === today()) return o;
    } catch (e) {}
    return null;
  }

  function save(text, from) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ text: text, from: from || '', day: today() })); } catch (e) {}
  }

  function clean(t) { return String(t || '').replace(/\s+/g, ' ').trim(); }

  function acceptable(t) {
    if (!t) return false;
    if (t.length < 8 || t.length > 36) return false;
    if (/https?:\/\//.test(t)) return false;
    var cjk = (t.match(/[\u4e00-\u9fa5]/g) || []).length;
    if (cjk < Math.max(6, t.length * 0.5)) return false;   /* 整句日文 / 英文的不要 */
    for (var i = 0; i < BLOCK.length; i++) if (t.indexOf(BLOCK[i]) > -1) return false;
    return true;
  }

  function score(t) {
    var s = 0;
    for (var i = 0; i < GOOD.length; i++) if (t.indexOf(GOOD[i]) > -1) s += 2;
    if (/[。？！…]$/.test(t)) s += 1;
    if (t.length > 28) s -= 1;
    return s;
  }

  function localPick() {
    var seed = new Date().getDate() + new Date().getMonth() * 31;
    return LOCAL[seed % LOCAL.length];
  }

  function setText(el, text, from) {
    if (!el) return;
    el.textContent = text;
    if (from) el.setAttribute('title', text + ' —— 《' + from + '》');
    requestAnimationFrame(function () { el.classList.add('show'); });
  }

  function fetchOne() {
    return new Promise(function (resolve) {
      var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctl) ctl.abort(); resolve(null); }, TIMEOUT);
      fetch(API + '&_=' + Date.now() + Math.random().toString(36).slice(2), { signal: ctl ? ctl.signal : undefined })
        .then(function (r) { return r.json(); })
        .then(function (j) { clearTimeout(timer); resolve(j ? { text: clean(j.hitokoto), from: clean(j.from) } : null); })
        .catch(function () { clearTimeout(timer); resolve(null); });
    });
  }

  function load(el) {
    var hit = cached();
    if (hit) { setText(el, hit.text, hit.from); return; }

    var reqs = [];
    for (var i = 0; i < BATCH; i++) reqs.push(fetchOne());

    Promise.all(reqs).then(function (list) {
      var best = null, bestScore = -1e9;
      list.forEach(function (item) {
        if (!item || !acceptable(item.text)) return;
        var s = score(item.text);
        if (s > bestScore) { bestScore = s; best = item; }
      });
      if (best) { save(best.text, best.from); setText(el, best.text, best.from); }
      else setText(el, localPick(), '');
    });
  }

  return { load: load, localPick: localPick, acceptable: acceptable };
})();
