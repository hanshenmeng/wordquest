/* WordQuest 自检：在 iframe 里真点真算，结果写进 #log（供 headless --dump-dom 抓取） */
(function () {
  'use strict';
  var f = document.getElementById('f');
  var log = document.getElementById('log');
  var results = [];
  var jsErrors = [];
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  function W() { return f.contentWindow; }
  function D() { return f.contentDocument; }
  function q(sel) { return D().querySelector(sel); }
  function qa(sel) { return Array.prototype.slice.call(D().querySelectorAll(sel)); }
  function click(sel) { var el = q(sel); if (!el) throw new Error('找不到 ' + sel); el.click(); }
  function check(name, ok, detail) {
    results.push({ name: name, ok: !!ok, detail: detail == null ? '' : String(detail).slice(0, 240) });
  }
  async function waitFor(fn, ms) {
    var t0 = Date.now(); ms = ms || 3000;
    while (Date.now() - t0 < ms) { try { if (fn()) return true; } catch (e) {} await sleep(50); }
    return false;
  }
  function loadFrame(url) {
    return new Promise(function (res) {
      f.onload = function () { res(); };
      f.src = url;
    });
  }
  function hookErrors() {
    try {
      W().addEventListener('error', function (e) { jsErrors.push('error: ' + (e.message || 'unknown')); });
      W().addEventListener('unhandledrejection', function (e) { jsErrors.push('reject: ' + ((e.reason && e.reason.message) || e.reason)); });
    } catch (e) { jsErrors.push('hook failed'); }
  }
  function overflow() {
    var w = W();
    return {
      sw: D().documentElement.scrollWidth,
      iw: w.innerWidth,
      bw: D().body.scrollWidth
    };
  }
  async function checkOverflow(label) {
    await sleep(120);
    var o = overflow();
    check(label + ' 无横向溢出', o.sw <= o.iw + 1 && o.bw <= o.iw + 1, JSON.stringify(o));
  }
  function stored() {
    try { return JSON.parse(W().localStorage.getItem('wordquest_v1') || '{}'); } catch (e) { return {}; }
  }

  async function run() {
    try {
    await loadFrame('index.html?t=' + Date.now());
    try { W().localStorage.clear(); } catch (e) {}
    await loadFrame('index.html?t=' + Date.now());
    hookErrors();
    await waitFor(function () { return q('.hero'); }, 5000);

    /* ---------- 启动 ---------- */
    var terms = W().TERMS || [];
    var decks = W().DECKS || [];
    check('词库 1204 张卡', terms.length === 1204, 'terms=' + terms.length);
    check('词表 19 个', decks.length === 19, 'decks=' + decks.length);
    check('底部 4 个导航', qa('#tabs button').length === 4, qa('#tabs button').length);
    check('词库字段齐（ipa/例句/where）', terms.every(function (t) { return t.ipa && t.ex && t.where; }), '');
    check('存不了进度时有红条（存在即隐藏）', !!q('#storageBanner') && q('#storageBanner').hidden === true, '');
    check('今日有进度环与开始按钮', !!q('.ring') && !!q('[data-act="start-study"]'), '');
    check('首页有记忆曲线面板', !!q('.mem-card') && !!q('.mem-card .curve-svg'), '');
    await checkOverflow('390 今日');

    /* ---------- 背词：翻面 + 评级 ---------- */
    click('[data-act="start-study"]');
    await waitFor(function () { return q('.study-card'); });
    check('开始背词出现卡片', !!q('.study-card') && !!q('[data-act="flip"]'), (q('.cloze-sent') || {}).textContent || '');
    click('[data-act="flip"]');
    await waitFor(function () { return q('.rating'); });
    check('翻面出现释义', !!q('.meaning') && q('.meaning').textContent.length > 0, (q('.meaning') || {}).textContent);
    check('两个评级按钮（不会/会）', qa('.rating button').length === 2 && q('[data-r="again"]') && q('[data-r="good"]'), qa('.rating button').length);
    click('[data-act="rate"][data-r="good"]');
    await sleep(200);
    var s1 = stored();
    check('评级写入 localStorage', Object.keys(s1.cards || {}).length === 1, JSON.stringify(Object.keys(s1.cards || {})).slice(0, 80));
    check('评级加经验', (s1.xp || 0) >= 10, 'xp=' + s1.xp);
    var cs1 = (s1.cards || {})[Object.keys(s1.cards || {})[0]] || {};
    check('会=good 并写入首次间隔', cs1.interval === 1 && cs1.reps === 1, JSON.stringify(cs1));
    check('评级后换到下一张', !q('.rating') && !!q('[data-act="flip"]'), 'next=' + ((q('.cloze-sent') || {}).textContent || '').slice(0, 60));

    /* ---------- 拼写 ---------- */
    click('[data-act="mode"][data-mode="spell"]');
    await waitFor(function () { return q('#spellInput'); });
    var sid = q('.speak') ? q('.speak').getAttribute('data-id') : '';
    var term = terms.filter(function (t) { return t.id === sid; })[0];
    check('拼写模式出现输入框且带词', !!term, 'id=' + sid);
    if (term) {
      var inp = q('#spellInput');
      inp.value = term.en;
      var xpBeforeSpell = stored().xp || 0;
      click('[data-act="check"]');
      await sleep(200);
      check('拼对判定通过', /ok/.test((q('#spellInput') || {}).className || ''), (q('#spellInput') || {}).className);
      check('拼对后出现下一张', !!q('[data-act="next-spell"]'), '');
      check('拼写得分高于背词', (stored().xp || 0) - xpBeforeSpell > 10, xpBeforeSpell + '→' + stored().xp);
      click('[data-act="next-spell"]');
      await sleep(200);
      check('下一张后拼写状态重置', !!q('#spellInput') && !/ok|bad/.test((q('#spellInput') || {}).className || ''), (q('#spellInput') || {}).className);
    }

    /* ---------- 测验 ---------- */
    click('[data-act="tab"][data-tab="quiz"]');
    await waitFor(function () { return q('[data-act="start-quiz-run"]'); });
    click('[data-act="start-quiz-run"]');
    await waitFor(function () { return qa('.opt').length === 4; });
    check('测验出 4 个选项', qa('.opt').length === 4, qa('.opt').length);
    for (var i = 0; i < 12; i++) {
      if (q('.result-big')) break;
      var opts = qa('.opt');
      if (!opts.length) break;
      opts[i % opts.length].click();
      await sleep(120);
      var nb = q('[data-act="next-q"]');
      if (nb) { nb.click(); await sleep(120); }
    }
    check('测验能跑完出结果', !!q('.result-big'), (q('.score') || {}).textContent || '');
    check('结果页有对错统计', qa('.result-big ~ .stat-row .stat').length === 3 || qa('.stat-row .stat').length >= 3, '');

    /* ---------- 我的 ---------- */
    click('[data-act="tab"][data-tab="me"]');
    await waitFor(function () { return q('.ach'); });
    check('成就 17 项', qa('.ach').length === 17, qa('.ach').length);
    check('词表掌握 19 行', qa('.deck-row').length === 19, qa('.deck-row').length);
    check('我的页有 AI 记忆曲线（8 天到期条）', !!q('.mem-card .curve-svg') && qa('.due-day').length === 8, qa('.due-day').length);
    check('等级显示 Lv.', /Lv\.\d/.test((q('.lv-badge') || {}).textContent || ''), (q('.lv-badge') || {}).textContent);
    check('七天柱状 7 根', qa('.week .day').length === 7, qa('.week .day').length);
    check('导出/导入入口', !!q('[data-act="export"]') && !!q('[data-act="import-trigger"]'), '');
    await checkOverflow('390 我的');

    /* ---------- 设置 ---------- */
    var before = Number((q('#newVal') || {}).textContent);
    click('[data-act="new-inc"]');
    await sleep(150);
    var after = Number((q('#newVal') || {}).textContent);
    check('每天新词 +5', after === before + 5, before + '→' + after);
    click('[data-act="new-dec"]');
    await sleep(150);
    check('每天新词 -5', Number((q('#newVal') || {}).textContent) === before, after + '→' + (q('#newVal') || {}).textContent);

    /* ---------- 刷新后进度还在 ---------- */
    var cardsBefore = Object.keys(stored().cards || {}).length;
    await loadFrame('index.html?t=' + Date.now());
    hookErrors();
    await waitFor(function () { return q('.hero'); }, 5000);
    var s2 = stored();
    check('刷新后进度保留', Object.keys(s2.cards || {}).length === cardsBefore && cardsBefore >= 2, cardsBefore + '→' + Object.keys(s2.cards || {}).length);
    check('刷新后今日页正常', !!q('.ring') && !!q('[data-act="start-study"]'), '');

    /* ---------- 1440 桌面档 ---------- */
    f.style.width = '1440px';
    f.style.height = '900px';
    await loadFrame('index.html?t=' + Date.now());
    hookErrors();
    await waitFor(function () { return q('.hero'); }, 5000);
    await checkOverflow('1440 今日');
    var navTop = q('#tabs').getBoundingClientRect();
    check('桌面档导航在顶部', navTop.top < 120, 'top=' + Math.round(navTop.top));
    click('[data-act="tab"][data-tab="me"]');
    await waitFor(function () { return q('.ach'); });
    await checkOverflow('1440 我的');
    click('[data-act="tab"][data-tab="study"]');
    await waitFor(function () { return q('.study-card'); });
    await checkOverflow('1440 背词');
    click('[data-act="tab"][data-tab="quiz"]');
    await sleep(150);
    await checkOverflow('1440 测验');

    /* ---------- 手机导航在底部 ---------- */
    f.style.width = '390px';
    f.style.height = '844px';
    await loadFrame('index.html?t=' + Date.now());
    hookErrors();
    await waitFor(function () { return q('.hero'); }, 5000);
    var navRect = q('#tabs').getBoundingClientRect();
    check('手机档导航在底部', navRect.bottom >= W().innerHeight - 2, 'bottom=' + Math.round(navRect.bottom) + ' vh=' + W().innerHeight);

    check('全程无 JS 报错', jsErrors.length === 0, jsErrors.join(' | '));
  } catch (e) {
    check('自检脚本执行', false, (e && e.stack ? e.stack : e) + '');
  }
  }

  function finish() {
    var pass = results.filter(function (r) { return r.ok; }).length;
    var out = { pass: pass, total: results.length, results: results };
    log.textContent = 'SELFTEST ' + pass + '/' + results.length + '\n' + JSON.stringify(out, null, 1);
    document.title = 'SELFTEST ' + pass + '/' + results.length;
    window.__SELFTEST = out;
    window.__DONE = true;
  }
  run().then(finish, finish);
})();
