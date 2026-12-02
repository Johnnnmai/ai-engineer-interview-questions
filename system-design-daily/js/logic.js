/* Pure logic for Daily System Design Quiz. No DOM access, testable in Node. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SDQLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TOPICS = ['Load Balancing', 'Caching', 'Database Sharding', 'Message Queues', 'CDN', 'Microservices', 'Consistency Models', 'Rate Limiting', 'API Design', 'Monitoring'];
  var EPOCH = Date.UTC(2026, 0, 1); // quiz #1 is 2026-01-01

  function hashString(s) {
    var x = 2166136261;
    for (var i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); }
    return x >>> 0;
  }
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateKey(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function keyToUTC(key) { var p = key.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function addDays(key, n) { var d = new Date(keyToUTC(key) + n * 86400000); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function quizNumber(key) { return Math.floor((keyToUTC(key) - EPOCH) / 86400000) + 1; }
  function weekStart(key) { var d = new Date(keyToUTC(key)); var dow = (d.getUTCDay() + 6) % 7; return addDays(key, -dow); }

  function shuffle(arr, rnd) { var a = arr.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  /** Same date key -> same 3 questions for everyone. One of each format, three distinct topics. */
  function pickDaily(bank, key) {
    var rnd = mulberry32(hashString('sdq:' + key));
    var topics = shuffle(TOPICS, rnd).slice(0, 3);
    var formats = shuffle(['A', 'B', 'C'], rnd);
    var picked = [];
    for (var i = 0; i < 3; i++) {
      var pool = bank.filter(function (q) { return q.topic === topics[i] && q.f === formats[i]; });
      if (!pool.length) pool = bank.filter(function (q) { return q.topic === topics[i]; });
      picked.push(pool[Math.floor(rnd() * pool.length)]);
    }
    return picked;
  }

  function isCorrect(q, choice) {
    if (q.f === 'B') return q.ans.indexOf(choice) !== -1;
    return choice === q.a;
  }

  function emptyHistory() { return { days: {} }; }
  function sanitizeHistory(h) {
    var out = emptyHistory();
    if (!h || typeof h !== 'object' || !h.days || typeof h.days !== 'object') return out;
    Object.keys(h.days).forEach(function (k) {
      var d = h.days[k];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !d || !Array.isArray(d.results)) return;
      var res = d.results.filter(function (r) { return r && TOPICS.indexOf(r.topic) !== -1; }).map(function (r) { return { id: String(r.id), topic: r.topic, ok: !!r.ok }; });
      if (res.length) out.days[k] = { results: res };
    });
    return out;
  }
  function recordDay(history, key, results) {
    var h = sanitizeHistory(history);
    h.days[key] = { results: results.map(function (r) { return { id: r.id, topic: r.topic, ok: !!r.ok }; }) };
    return h;
  }
  function score(results) { return results.filter(function (r) { return r.ok; }).length; }

  function currentStreak(history, todayKey) {
    var h = history && history.days ? history.days : {};
    var k = h[todayKey] ? todayKey : addDays(todayKey, -1);
    var n = 0;
    while (h[k]) { n++; k = addDays(k, -1); }
    return n;
  }
  function bestStreak(history) {
    var keys = Object.keys((history && history.days) || {}).sort();
    var best = 0, run = 0, prev = null;
    keys.forEach(function (k) {
      run = (prev && addDays(prev, 1) === k) ? run + 1 : 1;
      if (run > best) best = run;
      prev = k;
    });
    return best;
  }
  function totalQuizzes(history) { return Object.keys((history && history.days) || {}).length; }

  function accuracyFor(days) {
    var acc = {};
    TOPICS.forEach(function (t) { acc[t] = { right: 0, total: 0, pct: null }; });
    days.forEach(function (d) {
      d.results.forEach(function (r) { if (acc[r.topic]) { acc[r.topic].total++; if (r.ok) acc[r.topic].right++; } });
    });
    TOPICS.forEach(function (t) { if (acc[t].total) acc[t].pct = Math.round(100 * acc[t].right / acc[t].total); });
    return acc;
  }
  function topicAccuracy(history) {
    var days = Object.keys((history && history.days) || {}).map(function (k) { return history.days[k]; });
    return accuracyFor(days);
  }
  function weeklyBreakdown(history, key) {
    var ws = weekStart(key), days = [];
    for (var i = 0; i < 7; i++) { var k = addDays(ws, i); if (history.days[k]) days.push(history.days[k]); }
    return { weekStart: ws, quizzes: days.length, topics: accuracyFor(days) };
  }
  function overallAccuracy(history) {
    var r = 0, t = 0;
    Object.keys((history && history.days) || {}).forEach(function (k) { history.days[k].results.forEach(function (x) { t++; if (x.ok) r++; }); });
    return t ? Math.round(100 * r / t) : null;
  }

  function squares(results) { return results.map(function (r) { return r.ok ? '🟩' : '🟥'; }).join(''); }
  function shareText(num, results, streak, url) {
    var line = 'System Design Quiz #' + num + ': ' + score(results) + '/3 🔥' + streak + ' ' + squares(results);
    return url ? line + '\n' + url : line;
  }

  return {
    TOPICS: TOPICS, hashString: hashString, mulberry32: mulberry32, dateKey: dateKey, addDays: addDays,
    quizNumber: quizNumber, weekStart: weekStart, pickDaily: pickDaily, isCorrect: isCorrect,
    emptyHistory: emptyHistory, sanitizeHistory: sanitizeHistory, recordDay: recordDay, score: score,
    currentStreak: currentStreak, bestStreak: bestStreak, totalQuizzes: totalQuizzes,
    topicAccuracy: topicAccuracy, weeklyBreakdown: weeklyBreakdown, overallAccuracy: overallAccuracy,
    squares: squares, shareText: shareText
  };
});
