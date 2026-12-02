/* STAR core: pure, testable logic. No DOM access here. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StarCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var WPM = 130;
  var STORAGE_KEY = 'valenx.star.bank.v1';
  var SECTIONS = ['situation', 'task', 'action', 'result'];
  var COMPETENCIES = [
    'Leadership', 'Teamwork', 'Conflict Resolution', 'Problem Solving',
    'Achievement', 'Failure/Learning', 'Communication', 'Initiative'
  ];

  function countWords(text) {
    if (typeof text !== 'string') return 0;
    var m = text.trim().match(/\S+/g);
    return m ? m.length : 0;
  }

  function speakingSeconds(words, wpm) {
    var rate = wpm || WPM;
    if (!words || words < 0) return 0;
    return Math.round((words / rate) * 60);
  }

  function formatDuration(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function sentence(text) {
    var t = (text || '').trim().replace(/\s+/g, ' ');
    if (!t) return '';
    return /[.!?…]["')\]]?$/.test(t) ? t : t + '.';
  }

  /* Lower-case a sentence's first word only when it is clearly an ordinary word
     (article, pronoun, common starter, or verb-like), never a name such as "Maria" or "Google". */
  function lowerFirst(s) {
    var m = s.match(/^([A-Z][a-z]+)\b/);
    if (!m) return s;
    // "Maria Lopez ...", "Google Cloud ..." : two capitalised words in a row read as a name, keep it.
    if (/^[A-Z][a-z]+\s+[A-Z][a-z]+/.test(s)) return s;
    return m[1].toLowerCase() + s.slice(m[1].length);
  }

  function softLower(s) {
    if (/^I(\b|')/.test(s)) return s;
    return lowerFirst(s);
  }

  var PRONOUN =/^(I|I'm|I've|We|We're|My|Our|They|He|She|It)\b/;

  /* Known limit: a single-word proper noun opening Task/Action/Result (e.g. "Maria asked...") is lower-cased. */
  /* Natural spoken paragraph. Sections with no text are skipped. */
  function assembleAnswer(parts) {
    parts = parts || {};
    var s = sentence(parts.situation);
    var t = sentence(parts.task);
    var a = sentence(parts.action);
    var r = sentence(parts.result);
    var out = [];
    if (s) out.push(s);
    if (t) {
      var tl = t.replace(/^(my task was to|my goal was to)\s+/i, '');
      if (tl !== t) out.push('My task was to ' + tl);
      else if (PRONOUN.test(t)) out.push(t);
      else out.push('My task was to ' + lowerFirst(t));
    }
    if (a) out.push(/^(to|in order to)\s/i.test(a) ? a : 'To make that happen, ' + softLower(a));
    if (r) out.push(/^as a result/i.test(r) ? r : 'As a result, ' + softLower(r));
    return out.join(' ');
  }

  function sectionStats(parts) {
    var res = {}, total = 0;
    SECTIONS.forEach(function (k) {
      var w = countWords((parts || {})[k]);
      total += w;
      res[k] = { words: w, seconds: speakingSeconds(w) };
    });
    var assembled = countWords(assembleAnswer(parts));
    res.total = { words: assembled, seconds: speakingSeconds(assembled), raw: total };
    return res;
  }

  /* Rough guidance: 60-120 s target. */
  function timeVerdict(seconds) {
    if (seconds === 0) return { level: 'empty', text: 'Start writing to see your speaking time.' };
    if (seconds < 60) return { level: 'short', text: 'Under 60 seconds. Add detail to your Action or Result.' };
    if (seconds <= 120) return { level: 'good', text: 'In the 60-120 second sweet spot.' };
    return { level: 'long', text: 'Over 120 seconds. Trim the Situation or tighten the Action.' };
  }

  function isValidTag(tag) { return COMPETENCIES.indexOf(tag) !== -1; }

  function makeId(now, rnd) {
    return 'a' + (now || Date.now()).toString(36) + (rnd || Math.random().toString(36).slice(2, 7));
  }

  function createEntry(parts, tag, opts) {
    opts = opts || {};
    var clean = {};
    SECTIONS.forEach(function (k) { clean[k] = String((parts || {})[k] || '').trim(); });
    var text = assembleAnswer(clean);
    var words = countWords(text);
    return {
      id: opts.id || makeId(opts.now, opts.rnd),
      tag: isValidTag(tag) ? tag : COMPETENCIES[0],
      title: String(opts.title || '').trim(),
      parts: clean,
      text: text,
      words: words,
      seconds: speakingSeconds(words),
      createdAt: opts.createdAt || new Date(opts.now || Date.now()).toISOString(),
      updatedAt: new Date(opts.now || Date.now()).toISOString()
    };
  }

  function hasContent(parts) {
    return SECTIONS.some(function (k) { return countWords((parts || {})[k]) > 0; });
  }

  function normalizeBank(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.filter(function (e) {
      return e && typeof e === 'object' && typeof e.id === 'string' && e.parts && typeof e.parts === 'object';
    }).map(function (e) {
      var created = isFinite(Date.parse(e.createdAt)) ? e.createdAt : new Date().toISOString();
      var rebuilt = createEntry(e.parts, e.tag, { id: e.id, createdAt: created, now: Date.parse(e.updatedAt) || Date.now(), title: e.title });
      rebuilt.updatedAt = isFinite(Date.parse(e.updatedAt)) ? e.updatedAt : rebuilt.updatedAt;
      return rebuilt;
    });
  }

  function loadBank(storage) {
    try {
      var s = storage.getItem(STORAGE_KEY);
      if (!s) return [];
      return normalizeBank(JSON.parse(s));
    } catch (e) { return []; }
  }

  function saveBank(storage, bank) {
    try { storage.setItem(STORAGE_KEY, JSON.stringify(bank)); return true; }
    catch (e) { return false; }
  }

  function upsert(bank, entry) {
    var out = bank.slice(), i = -1;
    for (var k = 0; k < out.length; k++) if (out[k].id === entry.id) { i = k; break; }
    if (i >= 0) { entry.createdAt = out[i].createdAt; out[i] = entry; }
    else out.push(entry);
    return out;
  }

  function removeEntry(bank, id) {
    return bank.filter(function (e) { return e.id !== id; });
  }

  function filterBank(bank, tag) {
    if (!tag || tag === 'all') return bank.slice();
    return bank.filter(function (e) { return e.tag === tag; });
  }

  function sortBank(bank, mode) {
    var out = bank.slice();
    var by = {
      'newest': function (a, b) { return Date.parse(b.createdAt) - Date.parse(a.createdAt); },
      'oldest': function (a, b) { return Date.parse(a.createdAt) - Date.parse(b.createdAt); },
      'longest': function (a, b) { return b.words - a.words; },
      'shortest': function (a, b) { return a.words - b.words; }
    };
    out.sort(by[mode] || by.newest);
    return out;
  }

  function groupByTag(bank) {
    var groups = [];
    COMPETENCIES.forEach(function (c) {
      var items = bank.filter(function (e) { return e.tag === c; });
      if (items.length) groups.push({ tag: c, items: sortBank(items, 'oldest') });
    });
    return groups;
  }

  function tagCounts(bank) {
    var c = { all: bank.length };
    COMPETENCIES.forEach(function (t) { c[t] = 0; });
    bank.forEach(function (e) { if (c[e.tag] !== undefined) c[e.tag]++; });
    return c;
  }

  function formatCopyText(entry) {
    var p = entry.parts;
    var head = (entry.title ? entry.title + ' ' : '') + '[' + entry.tag + '] (about ' + formatDuration(entry.seconds) + ' spoken, ' + entry.words + ' words)';
    return [
      head,
      '',
      'Situation: ' + (p.situation || '-'),
      'Task: ' + (p.task || '-'),
      'Action: ' + (p.action || '-'),
      'Result: ' + (p.result || '-'),
      '',
      'Spoken version:',
      entry.text
    ].join('\n');
  }

  /* ---------- minimal PDF writer (Helvetica, text only, A4) ---------- */

  function toLatin(s) {
    var map = { '‘': "'", '’': "'", '“': '"', '”': '"', '–': '-', '—': '-', '…': '...', ' ': ' ' };
    return String(s).replace(/[‘’“”–—… ]/g, function (c) { return map[c]; })
      .replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
  }
  function pdfEsc(s) { return toLatin(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'); }

  /* Helvetica advance widths (1/1000 em) for ASCII 32..126; other Latin-1 chars use 556. */
  var HELV = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,
    556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,
    1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,
    667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,
    333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,
    556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  function textWidth(s, size, bold) {
    var w = 0;
    for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); w += (c >= 32 && c <= 126) ? HELV[c - 32] : 556; }
    return w * size / 1000 * (bold ? 1.12 : 1); // bold is ~12% wider; deliberately conservative
  }

  /* Wrap by measured width (points), so capitals / wide glyphs never run off the page. */
  function wrapText(text, maxWidth, size, bold) {
    size = size || 9.5;
    var words = toLatin(text).split(/\s+/).filter(Boolean), lines = [], cur = '';
    function fits(s) { return textWidth(s, size, bold) <= maxWidth; }
    words.forEach(function (w) {
      while (!fits(w)) { // hard-split overlong tokens by measured width
        var n = w.length; while (n > 1 && !fits(w.slice(0, n))) n--;
        if (cur) { lines.push(cur); cur = ''; }
        lines.push(w.slice(0, n)); w = w.slice(n);
      }
      if (!cur) cur = w;
      else if (fits(cur + ' ' + w)) cur += ' ' + w;
      else { lines.push(cur); cur = w; }
    });
    if (cur) lines.push(cur);
    return lines;
  }

  /* Build a layout of drawing ops per page from the bank. */
  function layoutStudySheet(bank, opts) {
    opts = opts || {};
    var footer = opts.footer || 'Made with the Valenx STAR Method Answer Builder';
    var dateStr = opts.dateStr || '';
    var W = 595, H = 842, M = 54, top = H - 60, bottom = 70;
    var pages = [[]], y = top;
    function page() { pages.push([]); y = top; }
    function need(h) { if (y - h < bottom) page(); }
    function put(txt, size, font, x) {
      pages[pages.length - 1].push({ t: txt, size: size, font: font || 'F1', x: x == null ? M : x, y: y });
    }
    // title
    put('STAR Answer Bank - Interview Study Sheet', 18, 'F2'); y -= 22;
    put(bank.length + ' answers' + (dateStr ? '  |  ' + dateStr : '') + '  |  Target: 60-120 seconds each', 9, 'F1'); y -= 26;
    if (!bank.length) { put('No answers saved yet.', 11, 'F1'); y -= 16; }
    groupByTag(bank).forEach(function (g) {
      need(60);
      put(g.tag.toUpperCase() + '  (' + g.items.length + ')', 12, 'F2'); y -= 18;
      g.items.forEach(function (e, idx) {
        need(70);
        wrapText((idx + 1) + '. ' + (e.title || 'Answer') + '  -  ' + e.words + ' words, ~' + formatDuration(e.seconds) + ' spoken', W - 2 * M, 10, true).forEach(function (ln, li) {
          need(15); put(ln, 10, 'F2', li ? M + 12 : M); y -= 15;
        });
        [['Situation', e.parts.situation], ['Task', e.parts.task], ['Action', e.parts.action], ['Result', e.parts.result]].forEach(function (pair) {
          if (!pair[1]) return;
          var lines = wrapText(pair[0] + ': ' + pair[1], W - 2 * M - 14, 9.5, false);
          lines.forEach(function (ln) { need(13); put(ln, 9.5, 'F1', M + 12); y -= 13; });
          y -= 2;
        });
        y -= 8;
      });
      y -= 6;
    });
    // footers
    pages.forEach(function (p, i) {
      p.push({ t: footer, size: 8, font: 'F1', x: M, y: 40 });
      p.push({ t: 'Page ' + (i + 1) + ' of ' + pages.length, size: 8, font: 'F1', x: W - M - 52, y: 40 });
      p.push({ line: true, x1: M, x2: W - M, y: 54 });
    });
    return { width: W, height: H, pages: pages };
  }

  function buildPdf(bank, opts) {
    var lay = layoutStudySheet(bank, opts);
    var objs = [];
    function add(s) { objs.push(s); return objs.length; }
    // 1 catalog, 2 pages, 3 F1, 4 F2 ; pages from 5
    add('<< /Type /Catalog /Pages 2 0 R >>');
    add('<< >>'); // replaced with the real Pages object below
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    var kids = [];
    lay.pages.forEach(function (ops) {
      var c = '';
      ops.forEach(function (o) {
        if (o.line) c += '0.6 w 0.7 G ' + o.x1 + ' ' + o.y + ' m ' + o.x2 + ' ' + o.y + ' l S\n';
        else c += 'BT /' + o.font + ' ' + o.size + ' Tf 0.08 0.13 0.24 rg ' + o.x.toFixed(1) + ' ' + o.y.toFixed(1) + ' Td (' + pdfEsc(o.t) + ') Tj ET\n';
      });
      var cid = add('<< /Length ' + c.length + ' >>\nstream\n' + c + 'endstream');
      var pid = add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + lay.width + ' ' + lay.height + '] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ' + cid + ' 0 R >>');
      kids.push(pid + ' 0 R');
    });
    objs[1] = '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + kids.length + ' >>';
    var out = '%PDF-1.4\n', offs = [];
    objs.forEach(function (o, i) { offs.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
    var xref = out.length;
    out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n';
    offs.forEach(function (o) { out += ('0000000000' + o).slice(-10) + ' 00000 n \n'; });
    out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';
    return out; // all ASCII/latin1 -> char count == byte count
  }

  /* CTA url with UTM */
  function buildCtaUrl(base, utm) {
    var u = String(base || '');
    var q = Object.keys(utm || {}).map(function (k) { return encodeURIComponent(k) + '=' + encodeURIComponent(utm[k]); }).join('&');
    if (!q) return u;
    return u + (u.indexOf('?') === -1 ? '?' : '&') + q;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  return {
    WPM: WPM, STORAGE_KEY: STORAGE_KEY, SECTIONS: SECTIONS, COMPETENCIES: COMPETENCIES,
    countWords: countWords, speakingSeconds: speakingSeconds, formatDuration: formatDuration,
    assembleAnswer: assembleAnswer, sectionStats: sectionStats, timeVerdict: timeVerdict,
    isValidTag: isValidTag, createEntry: createEntry, hasContent: hasContent,
    normalizeBank: normalizeBank, loadBank: loadBank, saveBank: saveBank,
    upsert: upsert, removeEntry: removeEntry, filterBank: filterBank, sortBank: sortBank,
    groupByTag: groupByTag, tagCounts: tagCounts, formatCopyText: formatCopyText,
    wrapText: wrapText, textWidth: textWidth, layoutStudySheet: layoutStudySheet, buildPdf: buildPdf,
    buildCtaUrl: buildCtaUrl, escapeHtml: escapeHtml
  };
});
