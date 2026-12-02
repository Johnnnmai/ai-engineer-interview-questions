/* UI layer. All scoring/selection logic lives in quiz-core.js. */
(function () {
  'use strict';
  var C = window.QuizCore, CFG = window.SITE_CONFIG, BANK = window.QUIZ_BANK;
  var KEY = 'aieq.v1';
  var $ = function (id) { return document.getElementById(id); };
  var LETTERS = ['A', 'B', 'C', 'D'];

  /* ---------- storage (every access guarded) ---------- */
  var memory = null;
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) { var s = JSON.parse(raw); if (s && typeof s === 'object') return fill(s); }
    } catch (e) {}
    return memory || fill({});
  }
  function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }
  function fill(s) {
    s.completed = isObj(s.completed) ? s.completed : {};
    s.progress = isObj(s.progress) ? s.progress : {};
    s.tally = isObj(s.tally) ? s.tally : {};
    // drop malformed day records so corrupt storage can never crash the page
    Object.keys(s.completed).forEach(function (k) {
      var r = s.completed[k];
      if (!isObj(r) || !Array.isArray(r.results) || !Array.isArray(r.topics) || typeof r.score !== 'number') delete s.completed[k];
    });
    Object.keys(s.progress).forEach(function (k) {
      var p = s.progress[k];
      if (!isObj(p) || !Array.isArray(p.answers)) { delete s.progress[k]; return; }
      p.answers = p.answers.filter(function (a) { return typeof a === 'number' && a >= 0 && a <= 3; }).slice(0, 10);
    });
    return s;
  }
  function save() {
    memory = state;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  var state = load();
  var today = C.dateKey(new Date());
  var daily = C.pickDaily(BANK, today, CFG.questionsPerDay);
  var dayNo = Math.max(1, C.dayNumber(today, CFG.launchDate));
  var topicName = {};
  BANK.topics.forEach(function (t) { topicName[t.code] = t.name; });

  var prog = state.progress[today] || { answers: [], pending: false };
  var locked = !!state.completed[today];
  var lastResult = null;

  function ctaUrl(content) {
    var u = new URL(CFG.ctaUrl);
    u.searchParams.set('utm_source', CFG.utm.utm_source);
    u.searchParams.set('utm_medium', CFG.utm.utm_medium);
    if (content) u.searchParams.set('utm_content', content);
    return u.toString();
  }

  /* ---------- header chrome ---------- */
  function fmtDate(key) {
    var p = key.split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  }
  function renderChrome() {
    $('heroDate').textContent = fmtDate(today);
    $('quizNum').textContent = 'Quiz #' + dayNo;
    var s = C.computeStreak(state.completed, today);
    $('streakEmoji').textContent = C.streakEmoji(s);
    $('streakText').textContent = s + '-day streak';
    $('brandName').textContent = CFG.brand;
  }

  function renderProgress(curIdx, results) {
    var el = $('progressSteps');
    el.innerHTML = '';
    for (var i = 0; i < daily.length; i++) {
      var sp = document.createElement('span');
      if (i < results.length) sp.className = results[i] ? 'ok' : 'no';
      else if (i === curIdx) sp.className = 'cur';
      el.appendChild(sp);
    }
    var shown = Math.min(curIdx + 1, daily.length);
    var pb = $('progress');
    pb.setAttribute('aria-valuenow', String(shown));
    pb.setAttribute('aria-valuetext', 'Question ' + shown + ' of ' + daily.length);
    $('qcount').textContent = curIdx >= daily.length ? 'Quiz complete' : 'Question ' + shown + ' of ' + daily.length;
  }

  function resultsSoFar() {
    return prog.answers.map(function (a, i) { return a === daily[i].a; });
  }

  /* ---------- question view ---------- */
  var cur = 0, answered = false;

  function renderQuestion(i, pickedIdx) {
    cur = i;
    answered = pickedIdx !== undefined && pickedIdx !== null;
    var q = daily[i];
    $('questionView').hidden = false;
    $('resultView').hidden = true;
    var res = resultsSoFar().slice(0, answered ? i + 1 : i);
    renderProgress(i, res);
    $('qTopic').textContent = topicName[q.t];
    $('qText').textContent = q.q;
    var box = $('opts');
    box.innerHTML = '';
    q.o.forEach(function (text, k) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'opt'; b.setAttribute('data-i', k);
      b.innerHTML = '<span class="bubble" aria-hidden="true">' + LETTERS[k] + '</span><span class="txt"></span><span class="tag"></span>';
      b.querySelector('.txt').textContent = text;
      b.setAttribute('aria-label', 'Option ' + LETTERS[k] + ': ' + text);
      b.addEventListener('click', function () { choose(k); });
      box.appendChild(b);
    });
    $('feedback').hidden = true;
    $('nextBtn').hidden = true;
    $('keyHint').hidden = false;
    if (answered) reveal(pickedIdx, false);
    else { try { $('qText').focus({ preventScroll: true }); } catch (e) {} }
  }

  function choose(k) {
    if (answered || locked) return;
    answered = true;
    prog.answers[cur] = k;
    prog.pending = true;
    state.progress[today] = prog;
    save();
    reveal(k, true);
  }

  function reveal(k, moveFocus) {
    var q = daily[cur];
    var ok = k === q.a;
    var btns = $('opts').querySelectorAll('.opt');
    btns.forEach(function (b, idx) {
      b.disabled = true;
      b.setAttribute('aria-disabled', 'true');
      var tag = b.querySelector('.tag');
      if (idx === q.a) { b.classList.add('correct'); tag.textContent = 'Correct'; }
      else if (idx === k) { b.classList.add('wrong'); tag.textContent = 'Your pick'; }
      else b.classList.add('dim');
    });
    var v = $('verdict');
    v.className = 'verdict ' + (ok ? 'ok' : 'no');
    v.textContent = ok ? 'Correct' : 'Not quite. The answer is ' + LETTERS[q.a] + '.';
    $('lesson').textContent = q.e;
    $('feedback').hidden = false;
    var last = cur === daily.length - 1;
    var nb = $('nextBtn');
    nb.textContent = last ? 'See my results' : 'Next question';
    nb.hidden = false;
    $('keyHint').hidden = true;
    renderProgress(cur, resultsSoFar().slice(0, cur + 1));
    if (moveFocus) nb.focus({ preventScroll: false });
  }

  function next() {
    if (!answered) return;
    if (cur >= daily.length - 1) { finish(); return; }
    prog.pending = false; save();
    renderQuestion(cur + 1);
    $('quiz').scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  /* ---------- finish + results ---------- */
  function finish() {
    var results = resultsSoFar();
    var score = results.filter(Boolean).length;
    var past = Object.keys(state.completed).map(function (k) { return state.completed[k].score; });
    state.completed[today] = {
      score: score, results: results,
      topics: daily.map(function (q) { return q.t; }),
      qids: daily.map(function (q) { return q.id; })
    };
    state.tally = C.applyTally(state.tally, daily.map(function (q) { return q.t; }), results);
    delete state.progress[today];
    locked = true;
    save();
    renderChrome();
    showResults(past);
  }

  function showResults(pastScores) {
    var rec = state.completed[today];
    if (!pastScores) {
      pastScores = Object.keys(state.completed).filter(function (k) { return k !== today; })
        .map(function (k) { return state.completed[k].score; });
    }
    var streak = C.computeStreak(state.completed, today);
    var results = rec.results;
    renderProgress(daily.length, results);
    $('questionView').hidden = true;
    $('resultView').hidden = false;
    $('scoreBig').textContent = rec.score + '/' + results.length;
    var msgs = ['Rough day. The explanations are the win.', 'A start. Review the misses and come back tomorrow.', 'Solid base. A few gaps to close.', 'Good. Most of it is already in your head.', 'Sharp. One slip from perfect.', 'Perfect card. Flawless.'];
    $('scoreLine').textContent = C.scoreEmoji(rec.score) + ' ' + msgs[rec.score];
    var pc = C.percentile(pastScores, rec.score);
    $('percentileLine').textContent = pc === null
      ? 'First quiz on this device. Come back tomorrow to see how you compare with your own history.'
      : 'You scored at or above ' + pc + '% of your previous ' + pastScores.length + ' day' + (pastScores.length === 1 ? '' : 's') + '.';
    $('squaresRow').textContent = C.squares(results);
    var bd = $('breakdown'); bd.innerHTML = '';
    rec.topics.forEach(function (code, i) {
      var li = document.createElement('li');
      li.className = results[i] ? 'ok' : 'no';
      li.innerHTML = '<span class="b" aria-hidden="true">' + (results[i] ? '&#10003;' : '&#10005;') + '</span><span class="n"></span><span class="w"></span>';
      li.querySelector('.n').textContent = topicName[code];
      li.querySelector('.w').textContent = results[i] ? 'Correct' : 'Missed';
      bd.appendChild(li);
    });
    var url = CFG.canonicalBase || '';
    lastResult = { day: dayNo, results: results, streak: streak, score: rec.score, pc: pc, url: url };
    $('shareText').textContent = C.buildShareText(lastResult);
    var cta = $('ctaLink');
    cta.href = ctaUrl('cta');
    cta.textContent = CFG.ctaText;
    $('shareStatus').textContent = '';
    startCountdown();
  }

  /* ---------- share ---------- */
  function setStatus(msg) { $('shareStatus').textContent = msg; }

  function copyText() {
    var text = $('shareText').textContent;
    var done = function () { setStatus('Copied. Paste it anywhere.'); };
    var fallback = function () {
      var ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      if (ok) done(); else setStatus('Copy blocked. Select the text above and copy it manually.');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  }

  function drawCard() {
    var cv = $('cardCanvas'), x = cv.getContext('2d'), W = 1200, H = 630;
    var ink = '#14182b', paper = '#f2e8d0', acc = '#ff5a3c', good = '#3fcf8e', bad = '#ff6a55';
    x.fillStyle = ink; x.fillRect(0, 0, W, H);
    x.fillStyle = 'rgba(242,232,208,.07)';
    for (var gx = 20; gx < W; gx += 26) for (var gy = 20; gy < H; gy += 26) x.fillRect(gx, gy, 2, 2);
    x.fillStyle = paper; for (var m = 30; m < H - 30; m += 18) x.fillRect(36, m, 14, 8);
    x.textBaseline = 'alphabetic';
    x.fillStyle = paper; x.font = '700 30px ui-monospace, Consolas, monospace';
    x.fillText('AI ENGINEER QUIZ  #' + lastResult.day, 90, 90);
    x.fillStyle = 'rgba(242,232,208,.65)'; x.font = '500 26px ui-monospace, Consolas, monospace';
    x.fillText(fmtDate(today), 90, 130);
    x.fillStyle = acc; x.font = '900 230px Georgia, "Times New Roman", serif';
    x.fillText(lastResult.score + '/' + lastResult.results.length, 84, 360);
    for (var i = 0; i < lastResult.results.length; i++) {
      x.fillStyle = lastResult.results[i] ? good : bad;
      x.beginPath(); roundRect(x, 90 + i * 98, 420, 84, 84, 14); x.fill();
      x.fillStyle = ink; x.font = '900 46px sans-serif'; x.textAlign = 'center';
      x.fillText(lastResult.results[i] ? '✓' : '✕', 90 + i * 98 + 42, 420 + 58);
      x.textAlign = 'left';
    }
    x.fillStyle = paper; x.font = '800 70px Georgia, serif'; x.textAlign = 'right';
    x.fillText(lastResult.streak + '-day streak', W - 70, 210);
    x.font = '600 34px ui-monospace, Consolas, monospace'; x.fillStyle = acc;
    x.fillText(C.streakBadgeName(lastResult.streak) + ' badge', W - 70, 262);
    if (lastResult.pc !== null) {
      x.fillStyle = 'rgba(242,232,208,.8)'; x.font = '500 30px ui-monospace, Consolas, monospace';
      x.fillText('At or above ' + lastResult.pc + '% of my past days', W - 70, 330);
    }
    x.textAlign = 'left';
    x.fillStyle = 'rgba(242,232,208,.7)'; x.font = '500 26px ui-monospace, Consolas, monospace';
    x.fillText('Daily AI Engineer Quiz  |  5 questions, new every day', 90, 585);
    return cv;
  }
  function roundRect(x, px, py, w, h, r) {
    x.moveTo(px + r, py); x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r);
    x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath();
  }
  function cardBlob(cb) { drawCard().toBlob(cb, 'image/png'); }

  function copyImage() {
    if (!(navigator.clipboard && window.ClipboardItem)) { setStatus('Image copy is not supported here. Use Download card instead.'); return; }
    cardBlob(function (blob) {
      navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
        .then(function () { setStatus('Card image copied.'); })
        .catch(function () { setStatus('Image copy was blocked. Use Download card instead.'); });
    });
  }
  function downloadImage() {
    cardBlob(function (blob) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'ai-engineer-quiz-' + today + '.png';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      setStatus('Card saved as PNG.');
    });
  }

  /* ---------- countdown ---------- */
  var timer = null;
  function startCountdown() {
    if (timer) clearInterval(timer);
    var tick = function () {
      var n = new Date(), t = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 0, 0, 0);
      var s = Math.max(0, Math.floor((t - n) / 1000));
      if (C.dateKey(n) !== today) { location.reload(); return; }
      var p = function (v) { return v < 10 ? '0' + v : '' + v; };
      $('countdown').textContent = p(Math.floor(s / 3600)) + ':' + p(Math.floor(s % 3600 / 60)) + ':' + p(s % 60);
    };
    tick(); timer = setInterval(tick, 1000);
  }

  /* ---------- stats ---------- */
  function renderStats() {
    var tally = state.tally;
    var days = Object.keys(state.completed).length;
    var total = 0, correct = 0;
    BANK.topics.forEach(function (t) { var v = tally[t.code]; if (v) { total += v.t; correct += v.c; } });
    $('statsSummary').textContent = days
      ? days + (days === 1 ? ' quiz' : ' quizzes') + ' completed, ' + correct + ' of ' + total + ' answers correct. Best streak: ' + C.longestStreak(state.completed) + '.'
      : 'No data yet. Finish a quiz and your topic accuracy appears here.';
    drawRadar();
    var ul = $('heat'); ul.innerHTML = '';
    BANK.topics.forEach(function (t) {
      var acc = C.topicAccuracy(tally, t.code), v = tally[t.code];
      var li = document.createElement('li');
      li.innerHTML = '<span class="n"></span><span class="bar" aria-hidden="true"><i></i></span><span class="pctv"></span>';
      li.querySelector('.n').textContent = t.name;
      var bar = li.querySelector('i');
      if (acc === null) { bar.style.width = '0'; li.querySelector('.pctv').textContent = 'no data'; }
      else {
        bar.style.width = Math.round(acc * 100) + '%';
        bar.className = acc >= 0.75 ? '' : acc >= 0.5 ? 'mid' : 'low';
        li.querySelector('.pctv').textContent = Math.round(acc * 100) + '% (' + v.c + '/' + v.t + ')';
      }
      ul.appendChild(li);
    });
  }
  function drawRadar() {
    var svg = $('radar'), NS = 'http://www.w3.org/2000/svg';
    svg.innerHTML = '';
    var cx = 210, cy = 180, R = 110, n = BANK.topics.length;
    var mk = function (tag, attrs, text) {
      var e = document.createElementNS(NS, tag);
      Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
      if (text) e.textContent = text; svg.appendChild(e); return e;
    };
    var pt = function (i, r) { var a = -Math.PI / 2 + i * 2 * Math.PI / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; };
    [0.25, 0.5, 0.75, 1].forEach(function (f) {
      var pts = BANK.topics.map(function (_, i) { return pt(i, R * f).join(','); }).join(' ');
      mk('polygon', { points: pts, 'class': 'ring' });
    });
    BANK.topics.forEach(function (t, i) {
      var p = pt(i, R); mk('line', { x1: cx, y1: cy, x2: p[0], y2: p[1], 'class': 'axis' });
      var l = pt(i, R + 22);
      var anchor = Math.abs(l[0] - cx) < 8 ? 'middle' : (l[0] > cx ? 'start' : 'end');
      mk('text', { x: l[0], y: l[1] + 4, 'text-anchor': anchor }, t.code);
    });
    var vals = BANK.topics.map(function (t) { var a = C.topicAccuracy(state.tally, t.code); return a === null ? 0 : a; });
    var shape = vals.map(function (v, i) { return pt(i, Math.max(R * v, 2)).join(','); }).join(' ');
    mk('polygon', { points: shape, 'class': 'shape' });
    vals.forEach(function (v, i) { var p = pt(i, Math.max(R * v, 2)); mk('circle', { cx: p[0], cy: p[1], r: 4, 'class': 'dot' }); });
  }

  /* ---------- tabs, theme, keys ---------- */
  function selectTab(name) {
    ['quiz', 'stats'].forEach(function (t) {
      var on = t === name;
      $('tab-' + t).setAttribute('aria-selected', on ? 'true' : 'false');
      $('tab-' + t).tabIndex = on ? 0 : -1;
      $('panel-' + t).hidden = !on;
    });
    if (name === 'stats') renderStats();
  }
  function bindTabs() {
    var tabs = [$('tab-quiz'), $('tab-stats')];
    tabs.forEach(function (b, i) {
      b.addEventListener('click', function () { selectTab(b.getAttribute('data-tab')); });
      b.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          var o = tabs[(i + 1) % 2]; o.focus(); selectTab(o.getAttribute('data-tab')); e.preventDefault();
        }
      });
    });
  }
  function bindTheme() {
    var btn = $('themeBtn');
    btn.addEventListener('click', function () {
      var root = document.documentElement;
      var cur = root.getAttribute('data-theme') ||
        (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
      var nx = cur === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', nx);
      try { localStorage.setItem('aieq.theme', nx); } catch (e) {}
    });
  }
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if ($('panel-quiz').hidden || $('questionView').hidden || locked) return;
    var tag = (document.activeElement && document.activeElement.tagName) || '';
    if (!answered) {
      var idx = '1234'.indexOf(e.key);
      if (idx < 0) idx = 'abcd'.indexOf(e.key.toLowerCase());
      if (idx >= 0 && e.key.length === 1) { e.preventDefault(); choose(idx); }
    } else if (e.key === 'Enter' && tag !== 'BUTTON' && tag !== 'A') { next(); }
  });

  /* ---------- init ---------- */
  function init() {
    renderChrome();
    bindTabs(); bindTheme();
    $('nextBtn').addEventListener('click', next);
    $('copyTextBtn').addEventListener('click', copyText);
    $('copyImgBtn').addEventListener('click', copyImage);
    $('dlImgBtn').addEventListener('click', downloadImage);
    if (locked) { showResults(); return; }
    if (prog.pending && prog.answers.length > 0) renderQuestion(prog.answers.length - 1, prog.answers[prog.answers.length - 1]);
    else if (prog.answers.length >= daily.length) finish();
    else renderQuestion(prog.answers.length);
  }
  init();
})();
