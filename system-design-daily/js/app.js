/* Daily System Design Quiz: UI layer. Logic lives in logic.js, diagrams in diagram.js. */
(function () {
  'use strict';
  var L = window.SDQLogic, BANK = window.SDQ_BANK || [], CFG = window.SDQ_CONFIG || {}, D = window.SDQDiagram;
  var root = document.getElementById('app');
  if (!root || !L || !BANK.length) return;

  var K_H = 'sdq.history', K_P = 'sdq.progress', K_W = 'sdq.weekly', K_T = 'sdq.theme';
  var mem = {};
  function load(k) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : (mem[k] || null); } catch (e) { return mem[k] || null; } }
  function save(k, v) { mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked: memory only */ } }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  var today = L.dateKey();
  var qs = L.pickDaily(BANK, today);
  var num = L.quizNumber(today);
  var history = L.sanitizeHistory(load(K_H));
  var progress = load(K_P);
  if (!progress || progress.date !== today || !Array.isArray(progress.answers)) progress = { date: today, answers: [] };
  progress.answers = progress.answers.slice(0, 3).filter(function (a) { return a !== null && a !== undefined; });
  var view = 'quiz';          // 'quiz' | 'stats'
  var cur = Math.min(progress.answers.length, 2);
  var revealed = false;       // feedback for question `cur` is on screen
  var copyMsg = '';

  function isDone() { return !!history.days[today]; }
  function resultsFor(answers) { return answers.map(function (a, i) { return { id: qs[i].id, topic: qs[i].topic, ok: L.isCorrect(qs[i], a) }; }); }

  /* ---------- theme ---------- */
  function effectiveTheme() {
    var t = document.documentElement.getAttribute('data-theme');
    if (t) return t;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  (function initTheme() {
    var t = load(K_T);
    if (t === 'dark' || t === 'light') document.documentElement.setAttribute('data-theme', t);
    var btn = document.getElementById('theme-toggle');
    function label() { btn.textContent = effectiveTheme() === 'dark' ? 'Light mode' : 'Dark mode'; }
    if (btn) {
      label();
      btn.addEventListener('click', function () {
        var next = effectiveTheme() === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next); save(K_T, next); label();
      });
    }
  })();

  /* ---------- pieces ---------- */
  var FORMAT_LABEL = { A: 'Concept', B: 'Diagram', C: 'Trade-off' };
  var FORMAT_HINT = { A: 'Pick the best answer.', B: 'Tap the component that answers the question.', C: 'Pick the option that fits the constraints better.' };

  function badges(q) {
    var s = '<ul class="badges" aria-label="Question details"><li class="b-fmt">' + FORMAT_LABEL[q.f] + '</li><li class="b-topic">' + esc(q.topic) + '</li><li class="b-lvl" title="Target level: L4 mid, L5 senior, L6 staff">' + esc(q.lvl) + '</li>';
    if (q.tag) s += '<li class="b-tag">' + esc(q.tag) + '</li>';
    return s + '</ul>';
  }
  function dots() {
    var s = '<ol class="dots" aria-label="Progress">';
    for (var i = 0; i < 3; i++) {
      var c = i < progress.answers.length ? (L.isCorrect(qs[i], progress.answers[i]) ? 'ok' : 'bad') : '';
      if (i === cur && !c) c = 'now';
      s += '<li class="' + c + '"><span class="sr">Question ' + (i + 1) + (c === 'ok' ? ' correct' : c === 'bad' ? ' incorrect' : '') + '</span></li>';
    }
    return s + '</ol>';
  }
  function header() {
    var streak = L.currentStreak(history, today);
    return '<div class="strip"><span class="mono">Quiz #' + num + '</span><span class="mono">' + today + '</span><span class="mono streak" title="Consecutive days played">Streak ' + streak + '</span></div>' +
      '<div class="tabs" role="group" aria-label="Views"><button class="tab" data-tab="quiz"' + (view === 'quiz' ? ' aria-current="page"' : '') + '>Today</button><button class="tab" data-tab="stats"' + (view === 'stats' ? ' aria-current="page"' : '') + '>My stats</button></div>';
  }

  function chart(acc, emptyNote) {
    var any = false, rows = L.TOPICS.map(function (t) {
      var a = acc[t], pct = a.pct;
      if (pct !== null) any = true;
      return '<li><span class="c-name">' + esc(t) + '</span><span class="c-track" aria-hidden="true"><span class="c-fill" style="width:' + (pct === null ? 0 : Math.max(pct, 2)) + '%"></span></span><span class="c-val mono">' + (pct === null ? 'no data' : pct + '% <small>' + a.right + '/' + a.total + '</small>') + '</span></li>';
    }).join('');
    return '<ul class="chart" aria-label="Accuracy by topic">' + rows + '</ul>' + (any ? '' : '<p class="muted">' + emptyNote + '</p>');
  }

  function ctaHref() {
    var c = CFG.cta || {}, u = c.url || '#', q = [];
    Object.keys(c.utm || {}).forEach(function (k) { q.push(encodeURIComponent(k) + '=' + encodeURIComponent(c.utm[k])); });
    return u + (q.length ? (u.indexOf('?') === -1 ? '?' : '&') + q.join('&') : '');
  }
  function ctaBlock(score) {
    var c = CFG.cta || {};
    var lead = score === 3 ? 'Perfect run. Keep the habit going with a full prep kit.' : 'Today\u2019s quiz is a small slice of what interviewers ask. Turn the gaps you just found into a plan.';
    return '<aside class="cta" aria-labelledby="cta-h"><h3 id="cta-h">Ready for the full loop?</h3><p>' + lead + ' The daily quiz stays free; the ' + esc(CFG.brand || 'Valenx') + ' pack is optional.</p>' +
      '<a class="btn primary" id="cta-link" href="' + esc(ctaHref()) + '" target="_blank" rel="noopener">' + esc(c.text || 'Get the Interview Pass Pack') + '</a></aside>';
  }

  /* ---------- question screen ---------- */
  function questionBody(q) {
    var chosen = progress.answers[cur];
    var s = '';
    if (q.f === 'B') {
      s += '<div class="dg-wrap">' + D.render(q, { chosen: revealed ? chosen : null, answered: revealed, answer: q.ans }) + '</div>';
    } else {
      s += '<div class="opts" role="group" aria-label="Answer options">';
      q.opts.forEach(function (o, i) {
        var cls = 'opt', mark = '';
        if (revealed) {
          if (i === q.a) { cls += ' ok'; mark = '<span class="mk">Correct answer</span>'; }
          else if (i === chosen) { cls += ' bad'; mark = '<span class="mk">Your answer</span>'; }
          else cls += ' dim';
        }
        var key = q.f === 'A' ? String.fromCharCode(65 + i) : (i === 0 ? 'A' : 'B');
        s += '<button type="button" class="' + cls + '" data-i="' + i + '"' + (revealed ? ' aria-disabled="true"' : '') + '><span class="k mono">' + (q.f === 'C' ? 'Option ' : '') + key + '</span><span class="t">' + esc(o) + '</span>' + mark + '</button>';
      });
      s += '</div>';
    }
    return s;
  }
  function feedback(q) {
    var chosen = progress.answers[cur], ok = L.isCorrect(q, chosen);
    var last = cur === 2;
    return '<section class="fb ' + (ok ? 'ok' : 'bad') + '" id="fb" tabindex="-1" aria-live="polite"><h3>' + (ok ? 'Correct' : 'Not quite') + '</h3><p>' + esc(q.ex) + '</p><p class="key"><span class="mono">Key takeaway</span> ' + esc(q.key) + '</p>' +
      '<button type="button" class="btn primary" id="next">' + (last ? 'See your results' : 'Next question') + '</button></section>';
  }
  function renderQuestion() {
    var q = qs[cur];
    return header() + '<article class="card" aria-labelledby="qh">' + dots() + badges(q) +
      '<h2 id="qh" tabindex="-1" class="q"><span class="sr">Question ' + (cur + 1) + ' of 3. </span>' + esc(q.q) + '</h2><p class="hint">' + FORMAT_HINT[q.f] + '</p>' +
      questionBody(q) + (revealed ? feedback(q) : '') + '</article>';
  }

  /* ---------- end screen ---------- */
  function renderEnd() {
    var results = history.days[today].results, sc = L.score(results), streak = L.currentStreak(history, today);
    var share = L.shareText(num, results, streak, CFG.shareUrl || '');
    var wk = L.weeklyBreakdown(history, today);
    var review = qs.map(function (q, i) {
      var r = results[i] || { ok: false };
      return '<details class="rv"><summary><span class="rvm ' + (r.ok ? 'ok' : 'bad') + '">' + (r.ok ? '\u2713' : '\u2717') + '</span> ' + esc(q.topic) + ' <span class="mono">' + esc(q.lvl) + '</span></summary><p class="rq">' + esc(q.q) + '</p><p>' + esc(q.ex) + '</p><p class="key"><span class="mono">Key takeaway</span> ' + esc(q.key) + '</p></details>';
    }).join('');
    var weekRows = L.TOPICS.filter(function (t) { return wk.topics[t].total; }).map(function (t) { return esc(t) + ' ' + wk.topics[t].right + '/' + wk.topics[t].total; }).join(' \u00b7 ');
    return header() + '<article class="card end" aria-labelledby="eh"><h2 id="eh" tabindex="-1" class="sr">Results</h2>' +
      '<div class="score"><div class="big mono" aria-label="Score ' + sc + ' out of 3">' + sc + '<span>/3</span></div><div class="sq" aria-hidden="true">' + L.squares(results) + '</div><p class="mono">Streak ' + streak + ' day' + (streak === 1 ? '' : 's') + '</p></div>' +
      '<div class="share"><label for="share-text" class="mono">Your result card</label><textarea id="share-text" readonly rows="' + (share.indexOf('\n') === -1 ? 2 : 3) + '">' + esc(share) + '</textarea>' +
      '<div class="row"><button type="button" class="btn primary" id="copy">Copy result</button><span id="copy-msg" class="muted" role="status">' + esc(copyMsg) + '</span></div></div>' +
      '<h3>Accuracy by topic</h3>' + chart(L.topicAccuracy(history), 'Play a few days to fill this in.') +
      '<p class="muted">This week (Mon start): ' + wk.quizzes + ' quiz' + (wk.quizzes === 1 ? '' : 'zes') + (weekRows ? '. ' + weekRows : '') + '</p>' +
      '<h3>Review today\u2019s answers</h3>' + review +
      '<p class="muted">Today\u2019s quiz is locked. Quiz #' + (num + 1) + ' unlocks at local midnight.</p></article>' + ctaBlock(sc);
  }

  /* ---------- stats ---------- */
  function renderStats() {
    var total = L.totalQuizzes(history), best = L.bestStreak(history), acc = L.overallAccuracy(history), streak = L.currentStreak(history, today);
    var wk = L.weeklyBreakdown(history, today);
    var tiles = '<ul class="tiles"><li><span class="n mono">' + total + '</span>quizzes</li><li><span class="n mono">' + streak + '</span>current streak</li><li><span class="n mono">' + best + '</span>best streak</li><li><span class="n mono">' + (acc === null ? '-' : acc + '%') + '</span>overall</li></ul>';
    var body = total >= 3 ? '<h3>Accuracy by topic</h3>' + chart(L.topicAccuracy(history), '') :
      '<p class="locked">Finish 3 daily quizzes to unlock your topic chart (' + total + '/3 so far).</p>';
    var wkRows = L.TOPICS.filter(function (t) { return wk.topics[t].total; }).map(function (t) { return '<li>' + esc(t) + ' <span class="mono">' + wk.topics[t].right + '/' + wk.topics[t].total + '</span></li>'; }).join('');
    return header() + '<article class="card" aria-labelledby="sh"><h2 id="sh" tabindex="-1">Your stats</h2>' + tiles + body +
      '<h3>This week</h3>' + (wkRows ? '<ul class="wk">' + wkRows + '</ul>' : '<p class="muted">Nothing yet this week.</p>') +
      '<p class="muted">Stats live only in this browser. Clearing site data resets them.</p></article>';
  }

  /* ---------- render + events ---------- */
  function render(focusSel) {
    root.innerHTML = view === 'stats' ? renderStats() : (isDone() && !revealed ? renderEnd() : renderQuestion());
    root.setAttribute('data-view', view === 'stats' ? 'stats' : (isDone() && !revealed ? 'end' : 'quiz'));
    var f = focusSel && root.querySelector(focusSel);
    if (f) { try { f.focus({ preventScroll: false }); } catch (e) { f.focus(); } }
  }
  function answer(choice) {
    if (revealed || isDone()) return;
    progress.answers[cur] = choice;
    progress.answers = progress.answers.slice(0, cur + 1);
    save(K_P, progress);
    if (cur === 2) {
      history = L.recordDay(history, today, resultsFor(progress.answers));
      save(K_H, history);
      save(K_W, L.weeklyBreakdown(history, today));
    }
    revealed = true;
    render('#fb');
  }
  function copyShare() {
    var ta = document.getElementById('share-text'), text = ta ? ta.value : '';
    function done(ok) { copyMsg = ok ? 'Copied to clipboard' : 'Select the text above and copy it'; var m = document.getElementById('copy-msg'); if (m) m.textContent = copyMsg; }
    function fallback() {
      try { ta.focus(); ta.select(); done(document.execCommand('copy')); } catch (e) { done(false); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
    else fallback();
  }

  root.addEventListener('click', function (e) {
    var t = e.target;
    var tab = t.closest && t.closest('[data-tab]');
    if (tab) { view = tab.getAttribute('data-tab'); render(view === 'stats' ? '#sh' : (isDone() ? '#eh' : '#qh')); return; }
    var opt = t.closest && t.closest('.opt');
    if (opt) { answer(parseInt(opt.getAttribute('data-i'), 10)); return; }
    var node = t.closest && t.closest('[data-node]');
    if (node) { answer(node.getAttribute('data-node')); return; }
    if (t.closest && t.closest('#next')) {
      revealed = false;
      if (cur < 2) { cur++; render('#qh'); } else render('#eh');
      return;
    }
    if (t.closest && t.closest('#copy')) copyShare();
  });
  root.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var node = e.target.closest && e.target.closest('[data-node]');
    if (node) { e.preventDefault(); answer(node.getAttribute('data-node')); }
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && L.dateKey() !== today) location.reload(); });

  render();
})();
