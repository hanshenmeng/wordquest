/* 英文闯关 · WordQuest
   数据：terms.js（1204 张卡）+ ctx.js（例句挖空 / 搭配 / 词根拆解）
   进度：localStorage 单键 wordquest_v1；存不了时红条提示 + 可导出。 */
(function () {
  'use strict';

  /* ============ 常量 ============ */
  var KEY = 'wordquest_v1';
  var DAY = 86400000;
  var MASTERED = 21;
  var XP = { again: 3, good: 10, spell: 8, quiz: 8 };
  var LADDER_MS = [10 * 60000, DAY, 3 * DAY]; // 不会：10 分钟 → 1 天 → 3 天
  var LOG_MAX = 3000;

  var SPEAK_SVG = '<svg viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5.4v13.2L7.5 14.5H4z"/><path d="M15.6 9.1a4 4 0 0 1 0 5.8"/><path d="M18.2 6.5a7.6 7.6 0 0 1 0 11"/></svg>';

  var TABS = [
    { id: 'home', label: '今日', icon: '<path d="M3 10.6 12 3.2l9 7.4V21H3z"/><path d="M9.5 21v-6h5v6"/>' },
    { id: 'study', label: '背词', icon: '<rect x="3" y="5" width="14" height="15" rx="2.5"/><path d="M7 5V3.8A1.8 1.8 0 0 1 8.8 2h11.4A1.8 1.8 0 0 1 22 3.8v13.4A1.8 1.8 0 0 1 20.2 19H18"/>' },
    { id: 'quiz', label: '测验', icon: '<circle cx="12" cy="12" r="9"/><path d="m8.6 12.4 2.4 2.4 4.6-4.9"/>' },
    { id: 'me', label: '我的', icon: '<circle cx="12" cy="8.2" r="3.6"/><path d="M4.8 20.4c.7-3.9 3.6-6.2 7.2-6.2s6.5 2.3 7.2 6.2"/>' }
  ];

  var ACH = [
    { id: 'first', ico: '🌱', name: '第一张卡', desc: '完成第一次复习', test: function (s, x) { return x.reviews >= 1; } },
    { id: 'r10', ico: '🔟', name: '开了个头', desc: '累计复习 10 张', test: function (s, x) { return x.reviews >= 10; } },
    { id: 'r50', ico: '📚', name: '五十张', desc: '累计复习 50 张', test: function (s, x) { return x.reviews >= 50; } },
    { id: 'r200', ico: '🧱', name: '两百张', desc: '累计复习 200 张', test: function (s, x) { return x.reviews >= 200; } },
    { id: 's3', ico: '🔥', name: '连三天', desc: '连续学习 3 天', test: function (s, x) { return x.streak >= 3; } },
    { id: 's7', ico: '🔥', name: '连七天', desc: '连续学习 7 天', test: function (s, x) { return x.streak >= 7; } },
    { id: 's30', ico: '🏔️', name: '连三十天', desc: '连续学习 30 天', test: function (s, x) { return x.streak >= 30; } },
    { id: 'm10', ico: '💡', name: '熟词 10', desc: '掌握 10 个词（间隔 ≥21 天）', test: function (s, x) { return x.mastered >= 10; } },
    { id: 'm50', ico: '💎', name: '熟词 50', desc: '掌握 50 个词', test: function (s, x) { return x.mastered >= 50; } },
    { id: 'm100', ico: '👑', name: '熟词 100', desc: '掌握 100 个词', test: function (s, x) { return x.mastered >= 100; } },
    { id: 'spell50', ico: '⌨️', name: '拼对五十', desc: '拼写模式累计拼对 50 张', test: function (s) { return (s.counters.spellOk || 0) >= 50; } },
    { id: 'quiz10', ico: '🎯', name: '满分一轮', desc: '测验 10 题全对', test: function (s) { return (s.counters.quizPerfect || 0) >= 1; } },
    { id: 'quiz100', ico: '🏹', name: '百题命中', desc: '测验累计答对 100 题', test: function (s) { return (s.counters.quizOk || 0) >= 100; } },
    { id: 'day50', ico: '⚡', name: '一天五十', desc: '单日完成 50 张', test: function (s, x) { return x.todayTotal >= 50; } },
    { id: 'audio10', ico: '🔊', name: '听十遍', desc: '使用发音 10 次', test: function (s) { return (s.counters.audio || 0) >= 10; } },
    { id: 'alldecks', ico: '🗺️', name: '全词表打卡', desc: '19 个词表都练过', test: function (s, x) { return x.decksSeen >= window.DECKS.length; } },
    { id: 'lv5', ico: '⭐', name: '五级', desc: '升到 Lv.5', test: function (s, x) { return x.level >= 5; } }
  ];

  /* ============ 工具 ============ */
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function todayKey(d) {
    var t = d || new Date();
    return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  }
  function dayShift(key, n) {
    var p = key.split('-');
    var t = new Date(+p[0], +p[1] - 1, +p[2]);
    t.setDate(t.getDate() + n);
    return todayKey(t);
  }
  function dateOfKey(k) {
    var p = k.split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function shuffleSome(arr, n) { return shuffle(arr).slice(0, n); }
  function dueText(ms) {
    if (ms < 3600000) return Math.max(1, Math.round(ms / 60000)) + ' 分钟后';
    if (ms < 2 * DAY) return Math.max(1, Math.round(ms / DAY)) + ' 天后';
    return Math.round(ms / DAY) + ' 天后';
  }
  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    requestAnimationFrame(function () { el.classList.add('on'); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('on');
      setTimeout(function () { el.hidden = true; }, 220);
    }, 2400);
  }

  /* ============ 数据 ============ */
  var TERMS = (window.TERMS || []).slice();
  var DECKS = window.DECKS || [];
  var CTX = window.CTX || {};
  var BY_ID = {};
  var BY_DECK = {};
  TERMS.forEach(function (t) {
    BY_ID[t.id] = t;
    (t.decks || [t.deck]).forEach(function (d) {
      (BY_DECK[d] = BY_DECK[d] || []).push(t);
    });
  });

  /* ============ 状态 ============ */
  var defaults = {
    v: 1,
    cards: {},
    days: {},
    log: [],
    lastId: '',
    lastAt: 0,
    xp: 0,
    ach: {},
    deckSeen: {},
    counters: { audio: 0, spellOk: 0, quizRounds: 0, quizOk: 0, quizPerfect: 0, reviews: 0 },
    settings: { dailyNew: 20, autoSpeak: true, decks: {} },
    createdAt: Date.now()
  };
  DECKS.forEach(function (d) { defaults.settings.decks[d.id] = true; });

  var storageOk = probe();
  var S = load();

  function probe() {
    try {
      var k = '__wq_probe__';
      localStorage.setItem(k, '1');
      localStorage.removeItem(k);
      return true;
    } catch (e) { return false; }
  }
  function load() {
    var base = JSON.parse(JSON.stringify(defaults));
    if (!storageOk) return base;
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return base;
      var got = JSON.parse(raw);
      return merge(base, got);
    } catch (e) { return base; }
  }
  function merge(base, got) {
    if (!got || typeof got !== 'object') return base;
    base.cards = got.cards && typeof got.cards === 'object' ? got.cards : {};
    base.days = got.days && typeof got.days === 'object' ? got.days : {};
    base.log = Array.isArray(got.log) ? got.log.filter(function (e) { return e && typeof e === 'object'; }).slice(-LOG_MAX) : [];
    base.lastId = typeof got.lastId === 'string' ? got.lastId : '';
    base.lastAt = Number(got.lastAt) || 0;
    base.xp = Number(got.xp) || 0;
    base.ach = got.ach && typeof got.ach === 'object' ? got.ach : {};
    base.deckSeen = got.deckSeen && typeof got.deckSeen === 'object' ? got.deckSeen : {};
    base.counters = Object.assign(base.counters, got.counters || {});
    base.settings = Object.assign(base.settings, got.settings || {});
    base.settings.decks = Object.assign({}, base.settings.decks, (got.settings && got.settings.decks) || {});
    base.createdAt = got.createdAt || base.createdAt;
    return base;
  }
  function save() {
    if (!storageOk) return false;
    try {
      localStorage.setItem(KEY, JSON.stringify(S));
      return true;
    } catch (e) {
      storageOk = false;
      $('#storageBanner').hidden = false;
      toast('进度写不进去了：本地存储已满或被禁用，请导出一份备份');
      return false;
    }
  }

  /* ============ 间隔复习：会 / 不会 两档 + 不会阶梯 ============ */
  function blankCard(now) {
    return { interval: 0, ease: 2.5, due: now, reps: 0, lapses: 0, last: '', seen: 0, status: 'new', stage: -1, longIv: 0, longReps: 0 };
  }
  function statusFor(iv) {
    if (iv >= MASTERED) return 'known';
    if (iv <= 0) return 'learning';
    return 'review';
  }
  function clampEase(v) { return clamp(Math.round(v * 1000) / 1000, 1.3, 3.0); }
  /* rating: 'good' = 会；'again'（旧数据里的 hard 也按没想起处理）= 不会
     不会：第一次进 10 分钟，再错 1 天，再错 3 天，之后停在 3 天；
     在阶梯里答「会」：退出阶梯，回到（略短于遗忘前的）长间隔。 */
  function rateCard(st, rating, now) {
    now = now || Date.now();
    var c = Object.assign(blankCard(now), st || {});
    var iv = Number(c.interval) || 0;
    var ease = Number(c.ease) || 2.5;
    var reps = Number(c.reps) || 0;
    var stage = c.stage == null ? -1 : Number(c.stage);
    var due, last;
    if (rating === 'again' || rating === 'hard' || rating === 'fail') {
      if (stage < 0) {
        c.longIv = iv;
        c.longReps = reps;
        stage = 0;
      } else if (stage < LADDER_MS.length - 1) {
        stage += 1;
      }
      ease = clampEase(ease - 0.2);
      c.lapses = (c.lapses || 0) + 1;
      iv = stage === 0 ? 0 : (stage === 1 ? 1 : 3);
      reps = 0;
      due = now + LADDER_MS[stage];
      last = 'again';
    } else {
      ease = clampEase(ease + 0.05);
      if (stage >= 0) {
        var longIv = Math.max(Number(c.longIv) || 0, 1);
        iv = Math.max(1, Math.round(longIv * (ease / 2.5)));
        reps = Math.max(1, Number(c.longReps) || 0) + 1;
        stage = -1;
        c.longIv = 0;
        c.longReps = 0;
      } else {
        if (reps === 0) iv = 1;
        else if (reps === 1) iv = 3;
        else iv = Math.max(1, Math.round(iv * ease));
        reps += 1;
      }
      due = now + iv * DAY;
      last = 'good';
    }
    return { interval: iv, ease: ease, due: due, reps: reps, lapses: c.lapses || 0, last: last, seen: now, status: statusFor(iv), stage: stage, longIv: c.longIv || 0, longReps: c.longReps || 0 };
  }
  function previewDue(term, r, now) {
    var nxt = rateCard(S.cards[term.id], r, now);
    var ms = nxt.due - now;
    return r === 'again' ? dueText(ms) + '再来' : dueText(ms) + '再复习';
  }

  /* ============ 统计 ============ */
  function enabledDecks() {
    return DECKS.filter(function (d) { return S.settings.decks[d.id] !== false; }).map(function (d) { return d.id; });
  }
  function pool() {
    var on = enabledDecks();
    if (!on.length) return [];
    return TERMS.filter(function (t) {
      var ds = t.decks || [t.deck];
      for (var i = 0; i < ds.length; i++) if (on.indexOf(ds[i]) >= 0) return true;
      return false;
    });
  }
  function dueList(now) {
    return pool().filter(function (t) {
      var c = S.cards[t.id];
      return c && c.status !== 'new' && c.due <= now;
    }).sort(function (a, b) { return S.cards[a.id].due - S.cards[b.id].due; });
  }
  function newLeft() {
    var d = S.days[todayKey()] || { n: 0 };
    return Math.max(0, S.settings.dailyNew - (d.n || 0));
  }
  function freshList() {
    return pool().filter(function (t) { return !S.cards[t.id]; });
  }
  function stats() {
    var now = Date.now();
    var p = pool();
    var mastered = 0, learning = 0, unlearned = 0, due = 0;
    p.forEach(function (t) {
      var c = S.cards[t.id];
      if (!c || c.status === 'new') { unlearned++; return; }
      if (c.interval >= MASTERED) mastered++;
      else learning++;
      if (c.due <= now) due++;
    });
    var reviews = 0, ok = 0, bad = 0, todayTotal = 0, decksSeen = 0;
    Object.keys(S.days).forEach(function (k) {
      var d = S.days[k];
      reviews += d.r || 0;
      ok += d.ok || 0;
      bad += d.bad || 0;
    });
    var td = S.days[todayKey()] || {};
    todayTotal = (td.r || 0) + (td.n || 0);
    Object.keys(S.deckSeen).forEach(function (k) { if (S.deckSeen[k]) decksSeen++; });
    var lv = levelOf(S.xp);
    return {
      total: p.length, mastered: mastered, learning: learning, unlearned: unlearned, due: due,
      reviews: reviews, ok: ok, bad: bad, accuracy: ok + bad ? Math.round((ok / (ok + bad)) * 100) : 0,
      todayTotal: todayTotal, streak: streak(), decksSeen: decksSeen,
      level: lv.level, xp: S.xp, xpIn: lv.xpIn, xpNeed: lv.need, xpPct: lv.pct,
      goal: (td.r || 0) + (td.n || 0) + due + newLeft()
    };
  }
  function streak() {
    var k = todayKey();
    var d = S.days[k];
    var cur = d && (d.r || d.n) ? k : dayShift(k, -1);
    var len = 0;
    for (var i = 0; i < 400; i++) {
      var day = S.days[cur];
      if (day && (day.r || day.n)) { len++; cur = dayShift(cur, -1); }
      else break;
    }
    return len;
  }
  function levelOf(xp) {
    var lv = 1, need = 120, acc = 0;
    while (xp >= acc + need && lv < 99) { acc += need; lv++; need = 120 + (lv - 1) * 80; }
    return { level: lv, xpIn: xp - acc, need: need, pct: Math.round(((xp - acc) / need) * 100) };
  }

  /* ============ 记忆曲线（本机估算，数据来自真实复习记录） ============ */
  function pushLog(ev) {
    if (!Array.isArray(S.log)) S.log = [];
    S.log.push(ev);
    if (S.log.length > LOG_MAX) S.log.splice(0, S.log.length - LOG_MAX);
  }
  function learnedPool() {
    return pool().filter(function (t) { var c = S.cards[t.id]; return c && c.status !== 'new'; });
  }
  function reviewLog() {
    return Array.isArray(S.log) ? S.log.filter(function (e) { return e && typeof e === 'object' && (e.kind === 'read' || e.kind === 'spell' || e.kind === 'quiz'); }) : [];
  }
  /* 用最近 200 次真实答题的正确率微调记忆强度（本机自适应，不联网） */
  function curveFactor() {
    var evs = reviewLog().filter(function (e) { return e.kind !== 'quiz'; }).slice(-200);
    if (evs.length < 5) return 1;
    var ok = 0;
    evs.forEach(function (e) { if (e.ok) ok++; });
    return clamp((ok / evs.length) / 0.9, 0.6, 1.15);
  }
  function stepDays(c) {
    if (c.stage === 0) return LADDER_MS[0] / DAY;
    if (c.stage === 1) return 1;
    if (c.stage === 2) return 3;
    return Math.max(Number(c.interval) || 0, 0.5);
  }
  /* 记忆强度用半衰期（天）表示：到计划复习点，预计约 90% 还能想起 */
  function stabilityDays(c) {
    if (!c || c.status === 'new') return 0;
    var h = stepDays(c) * 6.578;
    h = h / (1 + 0.12 * (Number(c.lapses) || 0));
    return Math.max(0.05, h * curveFactor());
  }
  function retentionAt(c, at) {
    if (!c || c.status === 'new') return null;
    var h = stabilityDays(c);
    var last = Number(c.seen) || 0;
    if (!h || !last) return null;
    var days = Math.max(0, ((at == null ? Date.now() : at) - last) / DAY);
    return Math.exp(-Math.LN2 * days / h);
  }
  function curveForecast(len) {
    len = len == null ? 7 : len;
    var cs = learnedPool().map(function (t) { return S.cards[t.id]; });
    var now = Date.now();
    var out = [];
    for (var d = 0; d <= len; d++) {
      if (!cs.length) { out.push(null); continue; }
      var at = now + d * DAY, sum = 0, n = 0;
      cs.forEach(function (c) { var r = retentionAt(c, at); if (r != null) { sum += r; n++; } });
      out.push(n ? sum / n : null);
    }
    return out;
  }
  function historyAccuracy() {
    var log = reviewLog().filter(function (e) { return e.kind !== 'quiz'; });
    var map = {};
    log.forEach(function (e) { var k = todayKey(new Date(e.t)); var m = map[k] || (map[k] = { n: 0, ok: 0 }); m.n++; if (e.ok) m.ok++; });
    var out = [];
    for (var off = -6; off <= 0; off++) {
      var k = dayShift(todayKey(), off);
      var m = map[k];
      out.push({ off: off, k: k, n: m ? m.n : 0, acc: m ? m.ok / m.n : null });
    }
    return out;
  }
  function dayStart(ts) { var d = new Date(ts); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
  function dueBuckets() {
    var now = Date.now();
    var t0 = dayStart(now);
    var b = [0, 0, 0, 0, 0, 0, 0, 0];
    learnedPool().forEach(function (t) {
      var c = S.cards[t.id];
      var off = Math.round((dayStart(c.due) - t0) / DAY);
      if (off < 0) off = 0;
      if (off <= 7) b[off]++;
    });
    return { buckets: b, today: b[0], tomorrow: b[1], week: b[0] + b[1] + b[2] + b[3] + b[4] + b[5] + b[6] };
  }
  function riskCards(n) {
    var now = Date.now();
    var arr = learnedPool().map(function (t) {
      var c = S.cards[t.id];
      var r = retentionAt(c, now);
      return { t: t, c: c, r: r == null ? 0 : r, overdue: c.due <= now };
    });
    arr.sort(function (a, b) {
      if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
      return a.r - b.r;
    });
    return arr.slice(0, n || 5);
  }
  function positionInfo() {
    var term = S.lastId ? BY_ID[S.lastId] : null;
    if (!term) {
      var best = null;
      Object.keys(S.cards).forEach(function (id) {
        var c = S.cards[id];
        if (BY_ID[id] && c && c.seen && (!best || c.seen > best.seen)) best = { id: id, seen: c.seen };
      });
      if (best) term = BY_ID[best.id];
    }
    if (!term) return null;
    var deckId = (term.decks || [term.deck])[0];
    var deck = DECKS.filter(function (d) { return d.id === deckId; })[0] || null;
    var list = BY_DECK[deckId] || [];
    var seen = 0, known = 0, idx = -1;
    list.forEach(function (t, i) {
      if (t.id === term.id) idx = i;
      var c = S.cards[t.id];
      if (c && c.status !== 'new') seen++;
      if (c && c.interval >= MASTERED) known++;
    });
    return { term: term, deck: deck, seen: seen, known: known, total: list.length, idx: idx };
  }
  function memorySnapshot() {
    return {
      forecast: curveForecast(7), history: historyAccuracy(), due: dueBuckets(),
      risk: riskCards(8), position: positionInfo(), factor: curveFactor()
    };
  }

  /* ============ 成就 ============ */
  function checkAch() {
    var st = stats();
    var unlocked = [];
    ACH.forEach(function (a) {
      if (S.ach[a.id]) return;
      try {
        if (a.test(S, st)) { S.ach[a.id] = Date.now(); unlocked.push(a); }
      } catch (e) { /* 单条成就算错不影响学习 */ }
    });
    if (unlocked.length) {
      save();
      toast('成就解锁：' + unlocked.map(function (a) { return a.name; }).join('、'));
    }
  }

  /* ============ 发音 ============ */
  var voice = null;
  function pickVoice() {
    if (!('speechSynthesis' in window)) return null;
    var vs = speechSynthesis.getVoices() || [];
    var en = vs.filter(function (v) { return /^en/i.test(v.lang); });
    voice = en.filter(function (v) { return /en-US/i.test(v.lang); })[0] || en[0] || null;
    return voice;
  }
  if ('speechSynthesis' in window) {
    pickVoice();
    speechSynthesis.onvoiceschanged = pickVoice;
  }
  function speak(text) {
    if (!('speechSynthesis' in window)) { toast('这台设备的浏览器不支持发音'); return; }
    try {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.rate = 0.9;
      if (voice) u.voice = voice;
      speechSynthesis.speak(u);
      S.counters.audio = (S.counters.audio || 0) + 1;
      save();
      checkAch();
    } catch (e) { toast('发音没发出来，换个浏览器试试'); }
  }

  /* ============ 会话状态 ============ */
  var tab = 'home';
  var study = { ids: [], pos: 0, mode: 'read', flipped: false, hook: { colloc: false, root: false }, spell: { text: '', state: 'idle', answer: '' }, built: false, spokenKey: '' };
  var quiz = null;

  /* 打开卡片就自动念：同一张卡的同一面只念一次，翻面后再念一遍 */
  function maybeAutoSpeak() {
    if (tab !== 'study' || !S.settings.autoSpeak) return;
    var t = currentTerm();
    if (!t) return;
    var face = study.mode === 'read' ? (study.flipped ? 'back' : 'front') : study.mode;
    var key = study.mode + '|' + study.pos + '|' + t.id + '|' + face;
    if (study.spokenKey === key) return;
    study.spokenKey = key;
    speak(t.en);
  }

  function buildStudy(force) {
    if (study.built && !force) return;
    var now = Date.now();
    var due = dueList(now).map(function (t) { return t.id; });
    var fresh = shuffleSome(freshList(), newLeft()).map(function (t) { return t.id; });
    study.ids = due.concat(fresh).slice(0, 60);
    study.pos = 0;
    study.flipped = false;
    study.hook = { colloc: false, root: false };
    study.spell = { text: '', state: 'idle', answer: '' };
    study.spokenKey = '';
    study.built = true;
  }
  function currentTerm() {
    var id = study.ids[study.pos];
    return id ? BY_ID[id] : null;
  }

  /* ============ 记录一次复习 ============ */
  function logReview(term, rating, kind) {
    var now = Date.now();
    var prev = S.cards[term.id];
    S.cards[term.id] = rateCard(prev, rating, now);
    var ok = rating === 'good';
    var dk = todayKey();
    var d = S.days[dk] || (S.days[dk] = { n: 0, r: 0, ok: 0, bad: 0 });
    if (!prev) d.n = (d.n || 0) + 1;
    d.r = (d.r || 0) + 1;
    if (ok) d.ok = (d.ok || 0) + 1; else d.bad = (d.bad || 0) + 1;
    (term.decks || [term.deck]).forEach(function (d2) { S.deckSeen[d2] = true; });
    S.counters.reviews = (S.counters.reviews || 0) + 1;
    if (kind === 'spell' && ok) S.counters.spellOk = (S.counters.spellOk || 0) + 1;
    S.xp += (XP[rating] || 0) + (kind === 'spell' && ok ? XP.spell : 0);
    pushLog({ t: now, id: term.id, ok: ok, kind: kind || 'read' });
    S.lastId = term.id;
    S.lastAt = now;
    save();
    checkAch();
  }

  /* ============ 渲染：公共 ============ */
  function renderTabs() {
    var el = $('#tabs');
    el.innerHTML = TABS.map(function (t) {
      return '<button type="button" data-act="tab" data-tab="' + t.id + '" class="' + (tab === t.id ? 'on' : '') + '" aria-current="' + (tab === t.id ? 'page' : 'false') + '">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true">' + t.icon + '</svg><span>' + t.label + '</span></button>';
    }).join('');
  }
  function renderChips() {
    var st = stats();
    $('#chipStreak').textContent = st.streak + ' 天';
    $('#chipLv').textContent = 'Lv.' + st.level;
    $('#brandSub').textContent = '3D 行业词 · ' + st.total + ' 张';
  }
  function render() {
    renderTabs();
    renderChips();
    var view = $('#view');
    if (tab === 'home') view.innerHTML = viewHome();
    else if (tab === 'study') { view.innerHTML = viewStudy(); maybeAutoSpeak(); }
    else if (tab === 'quiz') view.innerHTML = viewQuiz();
    else view.innerHTML = viewMe();
    if (!storageOk) $('#storageBanner').hidden = false;
  }
  function go(next) {
    tab = next;
    window.scrollTo(0, 0);
    render();
  }

  /* ============ 记忆曲线：图表与卡片 ============ */
  function curveSvg(fc, hist) {
    var W = 360, H = 160, L = 34, R = 8, T = 10, B = 128;
    var X1 = W - R, tMin = -6, tMax = 7;
    function x(t) { return L + (t - tMin) / (tMax - tMin) * (X1 - L); }
    function y(p) { return B - clamp(p, 0, 1) * (B - T); }
    var s = '<svg class="curve-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="记忆曲线：过去 7 天真实正确率与未来 7 天预测留存">';
    [0, 0.25, 0.5, 0.75, 1].forEach(function (p) {
      s += '<line x1="' + L + '" y1="' + y(p).toFixed(1) + '" x2="' + X1 + '" y2="' + y(p).toFixed(1) + '" stroke="#243040" stroke-width="1"' + (p === 0.5 ? ' stroke-dasharray="3 4"' : '') + '/>';
      s += '<text x="' + (L - 6) + '" y="' + (y(p) + 3).toFixed(1) + '" text-anchor="end" class="ax">' + Math.round(p * 100) + '</text>';
    });
    s += '<line x1="' + x(0).toFixed(1) + '" y1="' + T + '" x2="' + x(0).toFixed(1) + '" y2="' + B + '" stroke="#3a4a60" stroke-width="1" stroke-dasharray="2 3"/>';
    var hasFc = fc && fc.some(function (v) { return v != null; });
    if (hasFc) {
      var pts = [];
      for (var d = 0; d <= 7; d++) if (fc[d] != null) pts.push([x(d), y(fc[d])]);
      if (pts.length > 1) {
        var line = pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
        var area = 'M' + pts[0][0].toFixed(1) + ',' + B + ' L' + pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' L') + ' L' + pts[pts.length - 1][0].toFixed(1) + ',' + B + ' Z';
        s += '<path d="' + area + '" fill="rgba(245,181,68,.10)"/>';
        s += '<polyline class="fc-line" points="' + line + '" fill="none" stroke="#f5b544" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>';
        pts.forEach(function (p, i) { s += '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="' + (i === pts.length - 1 ? 3.4 : 2) + '" fill="#f5b544"/>'; });
        var lp = pts[pts.length - 1];
        s += '<text x="' + Math.min(lp[0], X1).toFixed(1) + '" y="' + Math.max(T + 8, lp[1] - 8).toFixed(1) + '" text-anchor="end" class="ax hot">' + Math.round(fc[7] * 100) + '%</text>';
      }
    }
    (hist || []).forEach(function (h) {
      if (h.acc == null) return;
      s += '<circle class="hist-dot" cx="' + x(h.off).toFixed(1) + '" cy="' + y(h.acc).toFixed(1) + '" r="3.4" fill="#4fd1c5"/>';
    });
    [[-6, '6天前', 'start'], [-3, '3天前', 'middle'], [0, '今天', 'middle'], [3, '+3天', 'middle'], [7, '+7天', 'end']].forEach(function (lab) {
      s += '<text x="' + x(lab[0]).toFixed(1) + '" y="' + (B + 17) + '" text-anchor="' + lab[2] + '" class="ax">' + lab[1] + '</text>';
    });
    return s + '</svg>';
  }
  function curveLegend() {
    return '<div class="curve-legend"><span><i class="dot dot-real"></i>过去 7 天真实正确率</span><span><i class="dot dot-pred"></i>未来 7 天预测留存（不复习）</span></div>';
  }
  function positionHtml() {
    var p = positionInfo();
    if (!p) return '<div class="mem-pos"><div class="mem-pos-top"><span class="mem-pos-label">还没开始</span></div><div class="muted" style="margin-top:4px">背完第一张，这里会显示你学到哪个词表、哪一张。</div></div>';
    var deckName = p.deck ? p.deck.cn : p.term.deck;
    return '<div class="mem-pos"><div class="mem-pos-top"><span class="mem-pos-label">现在学到</span><span class="pill">' + esc(deckName) + '</span></div>' +
      '<div class="mem-pos-word"><b>' + esc(p.term.en) + '</b><span>' + esc(p.term.zh) + '</span></div>' +
      '<div class="progress" style="margin-top:8px"><i style="width:' + (p.total ? Math.round(p.seen / p.total * 100) : 0) + '%"></i></div>' +
      '<div class="muted" style="margin-top:5px">这个词表已学 ' + p.seen + ' / ' + p.total + ' 张 · 已掌握 ' + p.known + ' 张' + (p.idx >= 0 ? ' · 最近这张是第 ' + (p.idx + 1) + ' 张' : '') + '</div></div>';
  }
  function riskHtml(n) {
    var list = riskCards(n);
    if (!list.length) return '<div class="mem-empty muted">先背几张卡，这里会列出最容易忘的词。</div>';
    var now = Date.now();
    return '<div class="risk-list">' + list.map(function (x) {
      var r = Math.round(x.r * 100);
      var when = x.c.due <= now ? '已到期' : dueText(x.c.due - now) + '到期';
      var hot = x.r < 0.6 ? ' risk-hot' : x.r < 0.8 ? ' risk-mid' : '';
      return '<div class="risk-row"><div class="risk-word"><b>' + esc(x.t.en) + '</b><span>' + esc(x.t.zh) + '</span></div>' +
        '<div class="risk-meta"><span class="risk-pct' + hot + '">留存 ' + r + '%</span><span class="muted">' + when + '</span></div></div>';
    }).join('') + '</div>';
  }
  function dueBars() {
    var db = dueBuckets();
    var max = Math.max(1, Math.max.apply(null, db.buckets));
    var wd = '日一二三四五六';
    var h = '<div class="due-bars">';
    for (var i = 0; i <= 7; i++) {
      var k = dayShift(todayKey(), i);
      var label = i === 0 ? '今天' : i === 1 ? '明天' : '周' + wd[dateOfKey(k).getDay()];
      var v = db.buckets[i];
      var hgt = Math.round(v / max * 56) + 3;
      h += '<div class="due-day' + (i === 1 ? ' next' : '') + '"><span class="num">' + v + '</span><i style="height:' + hgt + 'px"></i><span>' + label + '</span></div>';
    }
    return h + '</div>';
  }
  function memCardHome() {
    var fc = curveForecast(7), hist = historyAccuracy(), db = dueBuckets();
    var nowPct = fc[0] == null ? '—' : Math.round(fc[0] * 100) + '%';
    return '<div class="card mem-card" id="memCard">' +
      '<div class="card-h"><h2>记忆曲线</h2><button class="mem-link" type="button" data-act="go-me">看完整曲线 ›</button></div>' +
      positionHtml() +
      '<div class="mem-chart">' + curveSvg(fc, hist) + curveLegend() + '</div>' +
      '<div class="mem-pills">' +
        '<span class="pill pill-hot">现在预计还记得 ' + nowPct + '</span>' +
        '<span class="pill">明天到期 ' + db.tomorrow + ' 张</span>' +
        '<span class="pill">未来 7 天 ' + db.week + ' 张</span>' +
      '</div>' +
      '<div class="mem-sub">需重点关注</div>' + riskHtml(3) +
      '</div>';
  }
  function memCardMe() {
    var fc = curveForecast(7), hist = historyAccuracy(), db = dueBuckets();
    var nowPct = fc[0] == null ? '—' : Math.round(fc[0] * 100) + '%';
    return '<div class="card mem-card" id="memCard">' +
      '<div class="card-h"><h2>AI 记忆曲线</h2><span class="sub">本机算法 · 只读你的真实答题</span></div>' +
      positionHtml() +
      '<div class="mem-chart">' + curveSvg(fc, hist) + curveLegend() + '</div>' +
      '<div class="mem-pills">' +
        '<span class="pill pill-hot">现在预计还记得 ' + nowPct + '</span>' +
        '<span class="pill">明天到期 ' + db.tomorrow + ' 张</span>' +
        '<span class="pill">未来 7 天 ' + db.week + ' 张</span>' +
      '</div>' +
      '<div class="hr"></div>' +
      '<div class="card-h" style="margin-bottom:4px"><h2>接下来 8 天到期</h2><span class="sub">每天要复习几张</span></div>' + dueBars() +
      '<div class="card-h" style="margin:14px 0 6px"><h2>需重点关注</h2><span class="sub">越快忘的排越前</span></div>' + riskHtml(8) +
      '<div class="muted mem-note">留存是按每张卡的真实复习历史、遗忘次数和计划间隔估算的「还记得」概率；你答得越准，曲线掉得越慢。数据只算在本机，不上传。</div>' +
      '</div>';
  }

  /* ============ 今日 ============ */
  function viewHome() {
    var st = stats();
    var goal = Math.max(1, st.goal);
    var done = st.todayTotal;
    var pct = clamp(Math.round((done / goal) * 100), 0, 100);
    var R = 42, C = 2 * Math.PI * R;
    var dash = (pct / 100) * C;
    var now = new Date();
    var wd = '日一二三四五六'[now.getDay()];
    var due = st.due;
    var left = due + newLeft();
    var wotd = TERMS.length ? TERMS[(now.getDate() * 37 + now.getMonth() * 11) % TERMS.length] : null;
    var tip = left === 0
      ? '今天的量清完了。想多练就点「背词」，或者去做一轮测验。'
      : (due > 0 ? '先清 ' + due + ' 张到期复习，再上 ' + newLeft() + ' 张新词，二十分钟的事。'
        : '没有到期复习，今天可以放心上 ' + newLeft() + ' 张新词。');

    var h = '';
    var mm = Number(now.getMonth()) + 1, dd = Number(now.getDate());
    h += '<div class="page-head"><div class="eyebrow">' + mm + ' 月 ' + dd + ' 日 · 周' + wd + '</div>' +
      '<h1>' + (done >= goal ? '今天的量清完了。' : '今天还剩 ' + left + ' 张。') + '</h1>' +
      '<p>' + esc(tip) + '</p></div>';

    h += '<div class="card"><div class="hero">' +
      '<div class="ring"><svg width="96" height="96" viewBox="0 0 96 96">' +
      '<circle cx="48" cy="48" r="' + R + '" fill="none" stroke="#1b2532" stroke-width="7"/>' +
      '<circle cx="48" cy="48" r="' + R + '" fill="none" stroke="#f5b544" stroke-width="7" stroke-linecap="round" ' +
      'stroke-dasharray="' + dash.toFixed(1) + ' ' + C.toFixed(1) + '"/></svg>' +
      '<div class="ring-txt"><div><b>' + pct + '</b><span>%</span><br><span>' + done + ' / ' + goal + '</span></div></div></div>' +
      '<div class="hero-copy"><h2>今日进度</h2><p>复习 ' + due + ' 张到期 · 新词还剩 ' + newLeft() + ' 张</p>' +
      '<div class="todo"><span class="pill pill-hot">连续 ' + st.streak + ' 天</span>' +
      '<span class="pill">正确率 ' + (st.ok + st.bad ? st.accuracy + '%' : '—') + '</span>' +
      '<span class="pill' + (st.due === 0 ? ' pill-ok' : '') + '">到期 ' + st.due + '</span></div></div></div>' +
      '<div class="stat-row">' +
      '<div class="stat stat-ok"><b class="num">' + st.mastered + '</b><span>已掌握</span></div>' +
      '<div class="stat"><b class="num">' + st.learning + '</b><span>学习中</span></div>' +
      '<div class="stat stat-hot"><b class="num">' + st.unlearned + '</b><span>没碰过</span></div>' +
      '</div></div>';

    h += '<div class="card"><div class="btn-row" style="margin-top:0">' +
      '<button class="btn btn-primary" data-act="start-study">开始背词</button>' +
      '<button class="btn" data-act="start-spell">去练拼写</button></div>' +
      '<div class="btn-row"><button class="btn btn-ghost" data-act="start-quiz">做一轮测验 · 10 题</button>' +
      '<button class="btn btn-ghost" data-act="go-me">看数据</button></div></div>';

    h += memCardHome();

    if (wotd) {
      h += '<div class="card wotd"><div class="card-h"><h2>每日一词</h2><button class="btn btn-ghost" style="min-height:34px;padding:0 12px;font-size:12.5px" data-act="speak" data-id="' + esc(wotd.id) + '">听发音</button></div>' +
        '<div><span class="en">' + esc(wotd.en) + '</span><span class="ipa">' + esc(wotd.ipa) + '</span></div>' +
        '<div class="zh">' + esc(wotd.zh) + ' · ' + esc(wotd.pos) + '</div>' +
        '<div class="ex">' + esc(wotd.ex) + '<div class="zh">' + esc(wotd.exZh) + '</div></div></div>';
    }

    h += '<div class="card card-tight"><div class="card-h" style="margin-bottom:6px"><h2>怎么用最省事</h2></div>' +
      '<div class="muted">只做三件事：每天点「开始背词」清掉到期的，先看空格猜词，翻面后老实按 不会 / 会；拼写留给碎片时间；测验一周做两三次。越按真实感觉点，复习安排越准。</div></div>';
    return h;
  }

  /* ============ 背词 ============ */
  function maskZh(text, term) {
    var z = term.zh || '';
    if (!text || !z) return text || '';
    var parts = z.split(/[\/／、，,]/).map(function (x) { return x.trim(); }).filter(function (x) { return x.length >= 1; });
    parts.sort(function (a, b) { return b.length - a.length; });
    var out = text;
    parts.forEach(function (p) { if (out.indexOf(p) >= 0) out = out.split(p).join('____'); });
    return out;
  }
  function collocBlock(term, ctx) {
    var cols = (ctx && ctx.collocs) || [];
    if (!cols.length) return '';
    return '<div class="hook-block"><div class="hb-title">常见搭配</div><ul class="colloc-list">' +
      cols.map(function (c) { return '<li><b>' + esc(c.en) + '</b><span>' + esc(c.zh) + '</span></li>'; }).join('') + '</ul></div>';
  }
  function rootBlock(term, ctx) {
    var r = ctx && ctx.roots;
    if (!r) return '';
    return '<div class="hook-block"><div class="hb-title">词根拆解</div><div class="root-text">' + esc(r) + '</div></div>';
  }
  function viewStudy() {
    buildStudy(false);
    var term = currentTerm();
    var st = stats();
    var total = study.ids.length;
    var pos = study.pos;
    var h = '<div class="page-head"><div class="eyebrow">背词</div><h1>' +
      (term ? (study.mode === 'read' ? '认词' : study.mode === 'spell' ? '拼写' : '听写') : '这一轮完了') + '</h1>' +
      '<p>' + (term ? '今日已做 ' + st.todayTotal + ' 张 · 连续 ' + st.streak + ' 天' : '换一轮，或者去测验') + '</p></div>';

    h += '<div class="seg">' +
      '<button data-act="mode" data-mode="read" class="' + (study.mode === 'read' ? 'on' : '') + '">认词</button>' +
      '<button data-act="mode" data-mode="spell" class="' + (study.mode === 'spell' ? 'on' : '') + '">拼写</button>' +
      '<button data-act="mode" data-mode="listen" class="' + (study.mode === 'listen' ? 'on' : '') + '">听写</button></div>';

    if (!term) {
      h += '<div class="card empty" style="margin-top:12px"><div class="big">✅</div><h3>这一轮清完了</h3>' +
        '<p>已经做的不会白做，刚评过的卡已按记忆曲线排到后面去了。要不要再来一轮，或者做套测验？</p>' +
        '<div class="btn-row" style="margin-top:0"><button class="btn btn-primary" data-act="rebuild">再来一轮</button>' +
        '<button class="btn" data-act="start-quiz">做测验</button></div></div>';
      return h;
    }

    var pct = total ? Math.round((pos / total) * 100) : 0;
    h += '<div class="qbar"><div class="progress"><i style="width:' + pct + '%"></i></div>' +
      '<span class="cnt num">' + pos + ' / ' + total + '</span></div>';

    var decks = (term.decks || [term.deck]).map(function (d) {
      var m = DECKS.filter(function (x) { return x.id === d; })[0];
      return '<span class="deck-chip">' + esc(m ? m.cn : d) + '</span>';
    }).join('');

    var cNow = S.cards[term.id] || null;
    var learnedNow = cNow && cNow.status !== 'new';
    var badge = learnedNow ? '复习' : '新词';
    if (learnedNow && study.mode === 'read') {
      var rr = retentionAt(cNow, Date.now());
      if (rr != null) badge += ' · 预计留存 ' + Math.round(rr * 100) + '%';
    }
    h += '<div class="study-card"><div class="study-top"><div class="deck-chips">' + decks + '</div>' +
      '<span class="muted">' + badge + '</span></div>';

    var ctx = CTX[term.id] || null;

    if (study.mode === 'read') {
      if (!study.flipped) {
        var cl = (ctx && ctx.cloze) || null;
        var sent = cl && cl.text ? cl.text : (term.ex || '');
        sent = esc(sent).replace(/____/g, '<span class="blank">____</span>');
        var zhHint = cl && cl.zh ? maskZh(cl.zh, term) : '';
        if (zhHint && zhHint.replace(/_/g, '').trim().length === 0) zhHint = '';
        h += '<div class="study-main hook-main">' +
          '<div class="hook-label">语境钩子 · 先猜空里的词</div>' +
          '<div class="cloze-sent">' + sent + '</div>' +
          (zhHint ? '<div class="cloze-zh">中文提示：' + esc(zhHint) + '</div>' : '') +
          '<div class="hook-btns">' +
            '<button class="btn btn-ghost btn-sm' + (study.hook.colloc ? ' on' : '') + '" data-act="hook" data-kind="colloc">' + (study.hook.colloc ? '收起搭配' : '看搭配') + '</button>' +
            '<button class="btn btn-ghost btn-sm' + (study.hook.root ? ' on' : '') + '" data-act="hook" data-kind="root">' + (study.hook.root ? '收起词根' : '看词根') + '</button>' +
          '</div>' +
          (study.hook.colloc ? collocBlock(term, ctx) : '') +
          (study.hook.root ? rootBlock(term, ctx) : '') +
          '</div>' +
          '<button class="btn btn-primary btn-block" data-act="flip">看答案</button>' +
          '<div class="flip-hint">先在心里想一遍 · 空格也能翻</div>';
      } else {
        h += '<div class="study-main">' +
          '<div class="word">' + esc(term.en) + '</div>' +
          '<div class="ipa">' + esc(term.ipa) + '</div>' +
          '<div class="pos">' + esc(term.pos) + '</div>' +
          '<button class="speak" data-act="speak" data-id="' + esc(term.id) + '" aria-label="听发音">' + SPEAK_SVG + '</button>' +
          '<div class="meaning">' + esc(term.zh) + '</div>' +
          '<div class="where">' + esc(term.where) + '</div>' +
          '<div class="example">' + esc(term.ex) + '<div class="zh">' + esc(term.exZh) + '</div></div>' +
          collocBlock(term, ctx) + rootBlock(term, ctx) +
          '</div>';
        var now = Date.now();
        h += '<div class="rating rating-2">' +
          '<button class="r-again" data-act="rate" data-r="again">不会<small>' + esc(previewDue(term, 'again', now)) + '</small></button>' +
          '<button class="r-good" data-act="rate" data-r="good">会<small>' + esc(previewDue(term, 'good', now)) + '</small></button></div>';
      }
    } else if (study.mode === 'spell' || study.mode === 'listen') {
      var showZh = study.mode === 'spell' || study.spell.state !== 'idle';
      h += '<div class="study-main">' +
        '<div class="word word-sm">' + (showZh ? esc(term.zh) : '听发音，拼出来') + '</div>' +
        '<div class="ipa">' + esc(term.ipa) + '</div>' +
        '<button class="speak" data-act="speak" data-id="' + esc(term.id) + '" aria-label="听发音">' + SPEAK_SVG + '</button>' +
        '<div class="spell-wrap"><input class="spell-input ' + (study.spell.state === 'ok' ? 'ok' : study.spell.state === 'bad' ? 'bad' : '') + '" ' +
        'id="spellInput" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="输入英文单词" value="' + esc(study.spell.text) + '" ' +
        (study.spell.state === 'idle' ? '' : 'disabled') + '>' +
        '<div class="spell-msg">' + spellMsg(term) + '</div></div>' +
        '</div>';
      if (study.spell.state === 'idle') {
        h += '<div class="spell-actions"><button class="btn btn-ghost" data-act="hint">提示首字母</button>' +
          '<button class="btn btn-primary" data-act="check">检查</button></div>';
      } else if (study.spell.state === 'ok') {
        h += '<button class="btn btn-primary btn-block" data-act="next-spell" style="margin-top:8px">下一张（会）</button>';
      } else {
        h += '<button class="btn btn-primary btn-block" data-act="next-spell" style="margin-top:8px">下一张（不会）</button>';
      }
    }
    h += '</div>';
    if (study.mode === 'read') {
      h += '<div class="muted" style="margin-top:10px;text-align:center">键盘：空格翻面 · 1 不会 · 2 会</div>';
    } else {
      h += '<div class="muted" style="margin-top:10px;text-align:center">输入后按 Enter 检查 / 下一张</div>';
    }
    return h;
  }
  function spellMsg(term) {
    if (study.spell.state === 'ok') return '<span class="ok">拼对了</span>';
    if (study.spell.state === 'bad') return '正确写法：<span class="bad">' + esc(term.en) + '</span>' + (study.spell.answer ? '（你写的是 ' + esc(study.spell.answer) + '）' : '');
    return '点发音听一遍，再拼出来';
  }

  function flip() {
    if (tab !== 'study' || study.mode !== 'read') return;
    var t = currentTerm();
    if (!t) return;
    if (study.flipped) return;
    study.flipped = true;
    render();
  }
  function doRate(r) {
    var t = currentTerm();
    if (!t || !study.flipped) return;
    if (r !== 'again' && r !== 'good') return;
    logReview(t, r, 'read');
    study.pos++;
    study.flipped = false;
    study.hook = { colloc: false, root: false };
    render();
  }
  function checkSpell() {
    var t = currentTerm();
    if (!t || study.spell.state !== 'idle') return;
    var input = $('#spellInput');
    var val = (input ? input.value : study.spell.text || '').trim();
    study.spell.text = val;
    study.spell.answer = val;
    var norm = function (s) { return s.toLowerCase().replace(/\s+/g, ' ').trim(); };
    study.spell.state = norm(val) === norm(t.en) ? 'ok' : 'bad';
    if (study.spell.state === 'ok') logReview(t, 'good', 'spell');
    render();
  }
  function nextSpell() {
    var t = currentTerm();
    if (!t) return;
    if (study.spell.state === 'bad') logReview(t, 'again', 'spell');
    study.pos++;
    study.spell = { text: '', state: 'idle', answer: '' };
    render();
  }

  /* ============ 测验 ============ */
  function buildQuiz(scope, len) {
    len = len || 10;
    var base = scope === 'all' ? pool() : (BY_DECK[scope] || []).filter(function (t) {
      var ds = t.decks || [t.deck];
      return ds.some(function (d) { return S.settings.decks[d] !== false; });
    });
    if (base.length < 8) { toast('这个词表太小，换一个'); return null; }
    var picks = shuffleSome(base, Math.min(len, base.length));
    var types = ['en2zh', 'zh2en', 'listen'];
    var items = picks.map(function (t, i) {
      var type = types[i % 3];
      var ansText = type === 'zh2en' ? t.en : t.zh;
      var distract = [];
      var same = (BY_DECK[(t.decks || [t.deck])[0]] || []).filter(function (x) { return x.id !== t.id; });
      var src = same.length >= 8 ? same : base;
      var guard = 0;
      while (distract.length < 3 && guard++ < 400) {
        var cand = src[Math.floor(Math.random() * src.length)];
        var txt = type === 'zh2en' ? cand.en : cand.zh;
        if (txt === ansText) continue;
        if (distract.indexOf(txt) >= 0) continue;
        distract.push(txt);
      }
      var opts = shuffle(distract.concat([ansText]));
      return { id: t.id, type: type, options: opts, answer: opts.indexOf(ansText), picked: -1 };
    });
    return { scope: scope, items: items, i: 0, score: 0, wrong: [], done: false };
  }
  function viewQuiz() {
    var h = '<div class="page-head"><div class="eyebrow">测验</div><h1>' +
      (quiz && !quiz.done ? '第 ' + (quiz.i + 1) + ' / ' + quiz.items.length + ' 题' : quiz && quiz.done ? '这一轮做完了' : '四选一，十道') + '</h1>' +
      '<p>' + (quiz ? '答错不扣分，错题会列出来' : '中英互选加听音，答完给分数和错题') + '</p></div>';

    if (!quiz) {
      var opts = '<option value="all">全部词表</option>' + DECKS.map(function (d) {
        return '<option value="' + d.id + '">' + esc(d.cn) + '（' + d.count + '）</option>';
      }).join('');
      h += '<div class="card"><div class="card-h"><h2>选范围</h2><span class="sub">默认全部</span></div>' +
        '<select id="quizScope" style="width:100%;min-height:46px;border-radius:12px;border:1px solid var(--line-2);background:#0d131b;padding:0 12px">' + opts + '</select>' +
        '<div class="btn-row"><button class="btn btn-primary" data-act="start-quiz-run">开始测验</button>' +
        '<button class="btn btn-ghost" data-act="go-home">回今日</button></div>' +
        '<div class="muted" style="margin-top:10px">10 题，三种题型轮着来：英文选中文、中文选英文、听音选意思。做错会进错题列表，答案就在那。</div></div>';
      return h;
    }

    if (quiz.done) {
      var pct = Math.round((quiz.score / quiz.items.length) * 100);
      var verdict = pct === 100 ? '全对，这轮可以吹。' : pct >= 80 ? '稳，错的记一下就行。' : pct >= 60 ? '及格线附近，错题值得再看一遍。' : '这批词还生，回背词里过一遍更划算。';
      h += '<div class="card"><div class="result-big"><div class="score num">' + pct + '<small>%</small></div>' +
        '<div class="verdict">' + esc(verdict) + '</div></div>' +
        '<div class="stat-row"><div class="stat"><b class="num">' + quiz.score + '</b><span>答对</span></div>' +
        '<div class="stat"><b class="num">' + (quiz.items.length - quiz.score) + '</b><span>答错</span></div>' +
        '<div class="stat stat-hot"><b class="num">' + stats().streak + '</b><span>连续天数</span></div></div>';
      if (quiz.wrong.length) {
        h += '<div class="card-h" style="margin-top:16px"><h2>错题</h2><span class="sub">' + quiz.wrong.length + ' 个</span></div><div class="wrong-list">' +
          quiz.wrong.map(function (w) {
            var t = BY_ID[w.id];
            return '<div class="wrong-item"><b>' + esc(t.en) + '</b> <span>' + esc(t.ipa) + ' · ' + esc(t.zh) + '</span>' +
              '<div class="muted" style="margin-top:3px">' + esc(t.ex) + '</div></div>';
          }).join('') + '</div>';
      }
      h += '<div class="btn-row"><button class="btn btn-primary" data-act="again-quiz">再来一轮</button>' +
        '<button class="btn btn-ghost" data-act="go-study">去背词</button></div></div>';
      return h;
    }

    var item = quiz.items[quiz.i];
    var term = BY_ID[item.id];
    var label = item.type === 'en2zh' ? '选出中文意思' : item.type === 'zh2en' ? '选出对应的英文' : '听发音，选意思';
    var prompt = item.type === 'en2zh' ? '<div class="prompt">' + esc(term.en) + '</div><div class="ipa">' + esc(term.ipa) + '</div>'
      : item.type === 'zh2en' ? '<div class="prompt prompt-sm">' + esc(term.zh) + '</div>'
        : '<div class="prompt prompt-sm" style="font-size:18px;letter-spacing:0">点喇叭再选</div>' +
          '<button class="speak" data-act="speak" data-id="' + esc(term.id) + '" style="margin:10px auto 0">' + SPEAK_SVG + '</button>';

    h += '<div class="card"><div class="card-h"><h2>第 ' + (quiz.i + 1) + ' 题</h2><span class="sub">' + label + '</span></div>' +
      '<div class="quiz-q">' + prompt + '</div><div class="opts">' +
      item.options.map(function (o, i) {
        var cls = 'opt';
        if (item.picked >= 0) {
          if (i === item.answer) cls += ' ok';
          else if (i === item.picked) cls += ' bad';
          else cls += ' dim';
        }
        return '<button class="' + cls + '" data-act="pick" data-i="' + i + '" ' + (item.picked >= 0 ? 'disabled' : '') + '>' +
          '<span class="k">' + 'ABCD'[i] + '</span><span>' + esc(o) + '</span></button>';
      }).join('') + '</div>' +
      (item.picked >= 0 ? '<button class="btn btn-primary btn-block" data-act="next-q" style="margin-top:14px">' +
        (quiz.i === quiz.items.length - 1 ? '看结果' : '下一题') + '</button>' : '') + '</div>';
    return h;
  }
  function pick(i) {
    if (!quiz || quiz.done) return;
    var item = quiz.items[quiz.i];
    if (item.picked >= 0) return;
    item.picked = i;
    var ok = i === item.answer;
    pushLog({ t: Date.now(), id: item.id, ok: ok, kind: 'quiz' });
    if (ok) {
      quiz.score++;
      S.counters.quizOk = (S.counters.quizOk || 0) + 1;
      S.xp += XP.quiz;
      save();
      checkAch();
    } else {
      quiz.wrong.push({ id: item.id });
    }
    render();
  }
  function nextQ() {
    if (!quiz) return;
    if (quiz.i < quiz.items.length - 1) {
      quiz.i++;
      render();
    } else {
      quiz.done = true;
      S.counters.quizRounds = (S.counters.quizRounds || 0) + 1;
      if (quiz.score === quiz.items.length) S.counters.quizPerfect = (S.counters.quizPerfect || 0) + 1;
      save();
      checkAch();
      render();
    }
  }

  /* ============ 我的 ============ */
  function viewMe() {
    var st = stats();
    var decksOn = S.settings.decks;
    var h = '<div class="page-head"><div class="eyebrow">我的</div><h1>练到 Lv.' + st.level + ' 了</h1>' +
      '<p>' + st.xp + ' 点经验 · 再 ' + Math.max(0, st.xpNeed - st.xpIn) + " 点升下一级</p></div>";

    h += '<div class="card"><div class="lv-card"><div class="lv-badge">Lv.' + st.level + '</div>' +
      '<div class="lv-info"><div class="row"><span>' + st.xpIn + ' / ' + st.xpNeed + '</span><span>' + st.xp + ' XP</span></div>' +
      '<div class="progress"><i style="width:' + clamp(st.xpPct, 0, 100) + '%"></i></div>' +
      '<div class="muted" style="margin-top:6px">连续 ' + st.streak + ' 天 · 累计复习 ' + st.reviews + ' 张 · 正确率 ' + (st.ok + st.bad ? st.accuracy + '%' : '还没有数据') + '</div></div></div></div>';

    h += memCardMe();

    h += '<div class="card"><div class="card-h"><h2>数据面板</h2><span class="sub">共 ' + st.total + ' 张</span></div>' +
      '<div class="grid-2">' +
      '<div class="stat stat-ok"><b class="num">' + st.mastered + '</b><span>已掌握</span></div>' +
      '<div class="stat"><b class="num">' + st.learning + '</b><span>学习中</span></div>' +
      '<div class="stat stat-hot"><b class="num">' + st.due + '</b><span>现在到期</span></div>' +
      '<div class="stat"><b class="num">' + st.unlearned + '</b><span>没碰过</span></div></div>' +
      '<div class="hr"></div><div class="card-h" style="margin-bottom:4px"><h2>最近七天</h2><span class="sub">每天复习张数</span></div>' + weekBars() +
      '<div class="hr"></div><div class="card-h" style="margin-bottom:2px"><h2>各词表掌握度</h2><span class="sub">掌握 / 总数</span></div>' +
      DECKS.map(function (d) { return deckRow(d); }).join('') + '</div>';

    h += '<div class="card"><div class="card-h"><h2>成就</h2><span class="sub">' + Object.keys(S.ach).length + ' / ' + ACH.length + '</span></div><div class="ach-grid">' +
      ACH.map(function (a) {
        var on = !!S.ach[a.id];
        return '<div class="ach ' + (on ? 'on' : '') + '"><div class="ico">' + a.ico + '</div><div><b>' + a.name + '</b><span>' + a.desc + '</span></div></div>';
      }).join('') + '</div></div>';

    h += '<div class="card"><div class="card-h"><h2>设置</h2><span class="sub">改完立刻生效</span></div>' +
      '<div class="set-row"><div><div>每天新词</div><div class="desc">复习量另算，不受这个数限制</div></div>' +
      '<div class="stepper"><button data-act="new-dec">−</button><span class="v num" id="newVal">' + S.settings.dailyNew + '</span><button data-act="new-inc">+</button></div></div>' +
      '<div class="set-row"><div><div>卡片自动发音</div><div class="desc">翻面时自动读一遍，公共场合建议关</div></div>' +
      '<label class="switch"><input type="checkbox" id="autoSpeak"' + (S.settings.autoSpeak ? ' checked' : '') + '><i></i></label></div>' +
      '<div class="set-row" style="display:block"><div style="margin-bottom:2px">练哪些词表</div>' +
      '<div class="desc">关掉的词表不会出现在背词和测验里</div>' +
      '<div class="deck-toggle">' + DECKS.map(function (d) {
        return '<button class="' + (decksOn[d.id] !== false ? 'on' : '') + '" data-act="toggle-deck" data-deck="' + d.id + '">' + esc(d.cn) + ' ' + d.count + '</button>';
      }).join('') + '</div></div>' +
      '<div class="hr"></div>' +
      '<div class="btn-row" style="margin-top:0"><button class="btn btn-ghost" data-act="export">导出数据</button>' +
      '<button class="btn btn-ghost" data-act="import-trigger">导入数据</button></div>' +
      '<button class="btn btn-danger btn-block" data-act="reset" style="margin-top:10px">清空本机进度</button>' +
      '<input type="file" id="importFile" accept="application/json,.json" hidden>' +
      '</div>';

    h += '<div class="card card-tight"><div class="muted">数据只存在这台设备的浏览器里（localStorage），不上传。换设备或清缓存前，先点「导出数据」存一份。' +
      (storageOk ? '' : ' <b style="color:#ffb4b4">注意：这台设备现在存不了，进度不会保留。</b>') + '</div></div>';
    return h;
  }
  function weekBars() {
    var days = [];
    for (var i = 6; i >= 0; i--) {
      var k = dayShift(todayKey(), -i);
      var d = S.days[k] || {};
      days.push({ k: k, v: (d.r || 0) + (d.n || 0), label: '日一二三四五六'[dateOfKey(k).getDay()] });
    }
    var max = Math.max(1, Math.max.apply(null, days.map(function (d) { return d.v; })));
    return '<div class="week">' + days.map(function (d) {
      var hgt = Math.round((d.v / max) * 70) + 3;
      return '<div class="day"><span class="num">' + d.v + '</span><i style="height:' + hgt + 'px"></i><span>' + d.label + '</span></div>';
    }).join('') + '</div>';
  }
  function deckRow(d) {
    var list = BY_DECK[d.id] || [];
    var m = list.filter(function (t) { var c = S.cards[t.id]; return c && c.interval >= MASTERED; }).length;
    var pct = list.length ? Math.round((m / list.length) * 100) : 0;
    return '<div class="deck-row"><span class="name">' + esc(d.cn) + '</span>' +
      '<div class="progress"><i style="width:' + pct + '%"></i></div>' +
      '<span class="val num">' + m + '/' + list.length + '</span></div>';
  }

  /* ============ 事件 ============ */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el) return;
    var act = el.getAttribute('data-act');
    if (act === 'tab') { go(el.getAttribute('data-tab')); return; }
    if (act === 'speak') { var t0 = BY_ID[el.getAttribute('data-id')]; if (t0) speak(t0.en); return; }
    if (act === 'start-study') { tab = 'study'; study.mode = 'read'; buildStudy(true); window.scrollTo(0, 0); render(); return; }
    if (act === 'start-spell') { tab = 'study'; study.mode = 'spell'; buildStudy(true); window.scrollTo(0, 0); render(); return; }
    if (act === 'go-me') { go('me'); return; }
    if (act === 'go-home') { go('home'); return; }
    if (act === 'go-study') { go('study'); return; }
    if (act === 'hook') {
      var kind = el.getAttribute('data-kind');
      if (kind === 'colloc' || kind === 'root') study.hook[kind] = !study.hook[kind];
      render();
      return;
    }
    if (act === 'flip') { flip(); return; }
    if (act === 'rate') { doRate(el.getAttribute('data-r')); return; }
    if (act === 'check') { checkSpell(); return; }
    if (act === 'next-spell') { nextSpell(); return; }
    if (act === 'hint') {
      var term = currentTerm();
      if (term) { study.spell.text = term.en.slice(0, 1); study.spell.state = 'idle'; render(); var inp = $('#spellInput'); if (inp) { inp.focus(); inp.setSelectionRange(1, 1); } }
      return;
    }
    if (act === 'mode') {
      study.mode = el.getAttribute('data-mode');
      study.flipped = false;
      study.hook = { colloc: false, root: false };
      study.spell = { text: '', state: 'idle', answer: '' };
      render();
      return;
    }
    if (act === 'rebuild') { buildStudy(true); render(); return; }
    if (act === 'start-quiz') { go('quiz'); return; }
    if (act === 'start-quiz-run') {
      var sel = $('#quizScope');
      quiz = buildQuiz(sel ? sel.value : 'all', 10);
      render();
      return;
    }
    if (act === 'pick') { pick(Number(el.getAttribute('data-i'))); return; }
    if (act === 'next-q') { nextQ(); return; }
    if (act === 'again-quiz') { quiz = null; render(); return; }
    if (act === 'new-dec') { S.settings.dailyNew = clamp(S.settings.dailyNew - 5, 5, 100); save(); study.built = false; render(); return; }
    if (act === 'new-inc') { S.settings.dailyNew = clamp(S.settings.dailyNew + 5, 5, 100); save(); study.built = false; render(); return; }
    if (act === 'toggle-deck') {
      var d = el.getAttribute('data-deck');
      var on = S.settings.decks[d] !== false;
      var onCount = DECKS.filter(function (x) { return S.settings.decks[x.id] !== false; }).length;
      if (on && onCount <= 1) { toast('至少留一个词表'); return; }
      S.settings.decks[d] = !on;
      save(); study.built = false; render(); return;
    }
    if (act === 'export') { exportData(); return; }
    if (act === 'import-trigger') { var f = $('#importFile'); if (f) f.click(); return; }
    if (act === 'reset') {
      if (!confirm('清空本机所有学习进度？成就和连续天数一起没，导出的备份还能导回来。')) return;
      S = JSON.parse(JSON.stringify(defaults));
      DECKS.forEach(function (x) { S.settings.decks[x.id] = true; });
      save(); study.built = false; quiz = null; render(); toast('已清空');
      return;
    }
  });

  document.addEventListener('change', function (e) {
    if (e.target && e.target.id === 'autoSpeak') { S.settings.autoSpeak = e.target.checked; save(); return; }
    if (e.target && e.target.id === 'importFile') {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var fr = new FileReader();
      fr.onload = function () {
        try {
          var got = JSON.parse(String(fr.result));
          if (!got || typeof got !== 'object' || !got.cards) throw new Error('不是本网站的备份');
          S = merge(JSON.parse(JSON.stringify(defaults)), got);
          save(); study.built = false; quiz = null; render();
          toast('导入完成，共 ' + Object.keys(S.cards).length + ' 张卡有记录');
        } catch (err) { toast('导入失败：' + (err && err.message ? err.message : '文件读不出来')); }
      };
      fr.readAsText(file);
      e.target.value = '';
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) {
      if (e.key === 'Enter' && tab === 'study' && study.spell.state === 'idle') { e.preventDefault(); checkSpell(); }
      else if (e.key === 'Enter' && tab === 'study' && study.spell.state !== 'idle') { e.preventDefault(); nextSpell(); }
      return;
    }
    if (tab !== 'study') return;
    if (e.key === ' ' && study.mode === 'read') { e.preventDefault(); if (!study.flipped) flip(); }
    if (study.mode === 'read' && study.flipped) {
      if (e.key === '1') { e.preventDefault(); doRate('again'); }
      if (e.key === '2') { e.preventDefault(); doRate('good'); }
    }
  });

  function exportData() {
    try {
      var blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'wordquest-' + todayKey() + '.json';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      toast('已导出备份');
    } catch (e) { toast('导出失败：' + e.message); }
  }

  /* ============ 启动 ============ */
  /* 深链：#home / #study / #quiz / #me 可直接打开某一页 */
  var hashTab = (location.hash || '').replace(/^#/, '');
  if (TABS.some(function (t) { return t.id === hashTab; })) tab = hashTab;
  if (!storageOk) $('#storageBanner').hidden = false;
  render();
  var api = { rateCard: rateCard, stats: stats, buildQuiz: buildQuiz, speak: speak, rebuild: function () { study.built = false; render(); }, memory: memorySnapshot, retentionAt: retentionAt, stabilityDays: stabilityDays, dueBuckets: dueBuckets, positionInfo: positionInfo };
  Object.defineProperty(api, 'S', { get: function () { return S; } });
  window.__WQ = api;
})();
