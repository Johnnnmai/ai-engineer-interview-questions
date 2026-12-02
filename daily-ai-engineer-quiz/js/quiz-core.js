/* Pure quiz logic. No DOM access. Works in browsers (window.QuizCore) and Node (require). */
(function (g) {
  'use strict';

  function hashString(s) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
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

  function shuffle(arr, rnd) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  /* Local calendar date as YYYY-MM-DD. */
  function dateKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function keyToUTC(key) {
    var p = key.split('-');
    return Date.UTC(+p[0], +p[1] - 1, +p[2]);
  }

  function addDays(key, n) {
    var d = new Date(keyToUTC(key) + n * 86400000);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  function dayNumber(key, launchKey) {
    return Math.round((keyToUTC(key) - keyToUTC(launchKey)) / 86400000) + 1;
  }

  /* Same date key + same bank => same 5 questions, in the same order, for everyone.
     Picks 5 distinct topics (one question each) so the end screen breakdown is meaningful. */
  function pickDaily(bank, key, count) {
    count = count || 5;
    var rnd = mulberry32(hashString('aie-quiz|' + key));
    var codes = bank.topics.map(function (t) { return t.code; });
    var chosen = shuffle(codes, rnd).slice(0, count);
    return chosen.map(function (code) {
      var pool = bank.questions.filter(function (q) { return q.t === code; });
      return pool[Math.floor(rnd() * pool.length)];
    });
  }

  function validateBank(bank) {
    var errs = [], ids = {}, texts = {};
    var codes = {};
    bank.topics.forEach(function (t) { codes[t.code] = 1; });
    bank.questions.forEach(function (q) {
      if (ids[q.id]) errs.push('duplicate id ' + q.id);
      ids[q.id] = 1;
      var tk = q.q + '||' + q.o.join('|');
      if (texts[tk]) errs.push('duplicate question ' + q.id);
      texts[tk] = 1;
      if (!codes[q.t]) errs.push('bad topic ' + q.id);
      if (!Array.isArray(q.o) || q.o.length !== 4) errs.push('need 4 options ' + q.id);
      else {
        var uniq = {};
        q.o.forEach(function (o) { uniq[o] = 1; });
        if (Object.keys(uniq).length !== 4) errs.push('duplicate options ' + q.id);
      }
      if (!(q.a >= 0 && q.a < 4)) errs.push('bad answer index ' + q.id);
      if (!q.e || q.e.length < 40) errs.push('missing explanation ' + q.id);
    });
    return errs;
  }

  function scoreEmoji(score) {
    if (score >= 5) return '🏆';      // trophy
    if (score === 4) return '🎯';     // bullseye
    if (score === 3) return '👍';     // thumbs up
    if (score === 2) return '🧠';     // brain
    return '📚';                      // books
  }

  function streakEmoji(streak) {
    if (streak >= 100) return '💎';   // diamond
    if (streak >= 30) return '⭐';          // star
    if (streak >= 7) return '🔥';     // fire
    return '🌱';                      // seedling
  }

  function streakBadgeName(streak) {
    if (streak >= 100) return 'Diamond';
    if (streak >= 30) return 'Star';
    if (streak >= 7) return 'Fire';
    return 'Seedling';
  }

  function squares(results) {
    return results.map(function (r) { return r ? '🟩' : '🟥'; }).join('');
  }

  /* Format: AI Engineer Quiz #<day> <score-emoji> <score>/5 <streak-emoji><streak> <5 squares> */
  function buildShareText(o) {
    var total = o.results.length;
    var score = o.results.filter(Boolean).length;
    var line = 'AI Engineer Quiz #' + o.day + ' ' + scoreEmoji(score) + ' ' + score + '/' + total +
      ' ' + streakEmoji(o.streak) + o.streak + ' ' + squares(o.results);
    if (o.url) line += '\n' + o.url;
    return line;
  }

  /* completed: { 'YYYY-MM-DD': {...} }. Returns consecutive-day streak ending today (if done today)
     or yesterday (if today not done yet). A skipped day resets it to 0. */
  function computeStreak(completed, todayKey) {
    var k = completed[todayKey] ? todayKey : addDays(todayKey, -1);
    var n = 0;
    while (completed[k]) { n++; k = addDays(k, -1); }
    return n;
  }

  function longestStreak(completed) {
    var keys = Object.keys(completed).sort();
    var best = 0, run = 0, prev = null;
    keys.forEach(function (k) {
      run = (prev && addDays(prev, 1) === k) ? run + 1 : 1;
      if (run > best) best = run;
      prev = k;
    });
    return best;
  }

  /* Share of previously completed days (excluding today) on which you scored at or below today's score. */
  function percentile(pastScores, score) {
    if (!pastScores.length) return null;
    var le = pastScores.filter(function (s) { return s <= score; }).length;
    return Math.round((le / pastScores.length) * 100);
  }

  function applyTally(tally, topics, results) {
    var out = JSON.parse(JSON.stringify(tally || {}));
    topics.forEach(function (code, i) {
      var t = out[code] || { c: 0, t: 0 };
      t.t += 1;
      if (results[i]) t.c += 1;
      out[code] = t;
    });
    return out;
  }

  function topicAccuracy(tally, code) {
    var t = tally && tally[code];
    if (!t || !t.t) return null;
    return t.c / t.t;
  }

  var api = {
    hashString: hashString, mulberry32: mulberry32, shuffle: shuffle,
    dateKey: dateKey, addDays: addDays, dayNumber: dayNumber,
    pickDaily: pickDaily, validateBank: validateBank,
    scoreEmoji: scoreEmoji, streakEmoji: streakEmoji, streakBadgeName: streakBadgeName,
    squares: squares, buildShareText: buildShareText,
    computeStreak: computeStreak, longestStreak: longestStreak,
    percentile: percentile, applyTally: applyTally, topicAccuracy: topicAccuracy
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else g.QuizCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
