(function () {
  'use strict';
  var C = window.StarCore, CFG = window.SITE_CONFIG || {};
  var $ = function (id) { return document.getElementById(id); };

  var state = { tag: C.COMPETENCIES[0], editingId: null, filter: 'all', sort: 'newest', bank: [], dur: 90, timer: null, valueShown: false };
  var storage = null;
  try { storage = window.localStorage; storage.getItem('x'); } catch (e) { storage = null; }

  /* ---- CTA wiring from config ---- */
  var ctaUrl = C.buildCtaUrl(CFG.ctaUrl || 'https://valenx.org/go/pass-y', CFG.utm);
  ['ctaLink'].forEach(function (id) {
    var a = $(id); if (!a) return; a.href = ctaUrl; if (CFG.ctaText) a.textContent = CFG.ctaText;
  });

  function showValue() {
    state.valueShown = true;
    $('ctaBlock').hidden = false;
  }

  /* ---- helpers ---- */
  function parts() {
    var o = {};
    C.SECTIONS.forEach(function (k) { o[k] = document.querySelector('[data-key="' + k + '"]').value; });
    return o;
  }
  function say(msg) { $('status').textContent = msg; }
  function meterText(w) { return w + ' word' + (w === 1 ? '' : 's') + ' · ' + C.formatDuration(C.speakingSeconds(w)); }

  /* ---- tag chips ---- */
  function buildChips() {
    var box = $('tagChips'); box.innerHTML = '';
    C.COMPETENCIES.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.setAttribute('role', 'radio'); b.dataset.tag = c; b.textContent = c;
      b.addEventListener('click', function () { setTag(c); });
      b.addEventListener('keydown', function (e) {
        var i = C.COMPETENCIES.indexOf(state.tag), n = C.COMPETENCIES.length, j = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % n;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i + n - 1) % n;
        if (j !== null) { e.preventDefault(); setTag(C.COMPETENCIES[j]); box.children[j].focus(); }
      });
      box.appendChild(b);
    });
    setTag(state.tag);
  }
  function setTag(tag) {
    state.tag = tag;
    Array.prototype.forEach.call($('tagChips').children, function (b) {
      var on = b.dataset.tag === tag;
      b.setAttribute('aria-checked', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
  }

  /* ---- live update ---- */
  function update() {
    var p = parts(), st = C.sectionStats(p);
    C.SECTIONS.forEach(function (k) { $('m-' + k).textContent = meterText(st[k].words); });
    $('totalBadge').textContent = meterText(st.total.words);
    var v = C.timeVerdict(st.total.seconds);
    var ve = $('verdict'); ve.textContent = v.text; ve.dataset.level = v.level;
    $('gaugeFill').style.width = Math.min(100, (st.total.seconds / 150) * 100) + '%';
    var text = C.assembleAnswer(p), pv = $('preview');
    if (text) { pv.textContent = text; } else {
      pv.innerHTML = '<span class="ghost-text">Your four boxes will combine here into one natural paragraph you can read aloud.</span>';
    }
    if (!state.timer) resetClock();
  }

  /* ---- bank ---- */
  function persist() { return !!storage && C.saveBank(storage, state.bank); }
  function loadAll() { state.bank = storage ? C.loadBank(storage) : []; }

  function renderBank() {
    var counts = C.tagCounts(state.bank);
    var fl = $('filters'); fl.innerHTML = '';
    ['all'].concat(C.COMPETENCIES).forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'chip small'; b.dataset.tag = t;
      b.setAttribute('aria-pressed', state.filter === t ? 'true' : 'false');
      b.textContent = (t === 'all' ? 'All' : t) + ' (' + counts[t] + ')';
      b.addEventListener('click', function () { state.filter = t; renderBank(); });
      fl.appendChild(b);
    });
    var list = C.sortBank(C.filterBank(state.bank, state.filter), state.sort);
    var ul = $('bankList'); ul.innerHTML = '';
    list.forEach(function (e) {
      var li = document.createElement('li'); li.className = 'item'; li.dataset.id = e.id;
      var verdict = C.timeVerdict(e.seconds).level;
      li.innerHTML =
        '<div class="item-head"><span class="tag">' + C.escapeHtml(e.tag) + '</span>' +
        '<span class="time" data-level="' + verdict + '">' + e.words + ' words &middot; ~' + C.formatDuration(e.seconds) + '</span></div>' +
        '<h3>' + C.escapeHtml(e.title || 'Untitled answer') + '</h3>' +
        '<p class="item-text">' + C.escapeHtml(e.text) + '</p>' +
        '<div class="item-foot"><time datetime="' + C.escapeHtml(e.createdAt) + '">' + new Date(e.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) + '</time>' +
        '<span class="item-btns">' +
        '<button type="button" class="btn small" data-act="edit">Edit</button>' +
        '<button type="button" class="btn small" data-act="copy">Copy</button>' +
        '<button type="button" class="btn small" data-act="png">PNG</button>' +
        '<button type="button" class="btn small danger" data-act="delete">Delete</button></span></div>';
      ul.appendChild(li);
    });
    $('bankEmpty').hidden = list.length > 0;
    $('bankEmpty').textContent = state.bank.length ? 'No answers with this tag yet.' : 'Saved answers appear here. Write one above and press Save to Bank.';
    var tot = state.bank.reduce(function (n, e) { return n + e.seconds; }, 0);
    $('bankSummary').textContent = state.bank.length
      ? state.bank.length + ' answer' + (state.bank.length === 1 ? '' : 's') + ' · ' + C.formatDuration(tot) + ' total speaking time'
      : 'No answers saved yet.';
    $('btnPdf').disabled = $('btnPrint').disabled = !state.bank.length;
    if (state.bank.length) showValue();
  }

  function save() {
    var p = parts();
    if (!C.hasContent(p)) { say('Write something in at least one box first.'); $('f-situation').focus(); return; }
    var entry = C.createEntry(p, state.tag, { title: $('f-title').value, id: state.editingId || undefined });
    var editing = !!state.editingId;
    state.bank = C.upsert(state.bank, entry);
    var stored = persist();
    say((editing ? 'Updated' : 'Saved') + ' in your bank under ' + entry.tag + (stored ? '.' : ' (this session only: browser storage is unavailable or full, so it will be lost on reload. Use Export Bank as PDF to keep a copy).'));
    exitEdit(true);
    renderBank();
  }

  function exitEdit(clear) {
    state.editingId = null;
    $('btnSave').textContent = 'Save to Bank';
    $('btnCancelEdit').hidden = true;
    if (clear) clearForm();
  }
  function clearForm() {
    C.SECTIONS.forEach(function (k) { document.querySelector('[data-key="' + k + '"]').value = ''; });
    $('f-title').value = '';
    update();
  }

  function startEdit(id) {
    var e = state.bank.filter(function (x) { return x.id === id; })[0]; if (!e) return;
    C.SECTIONS.forEach(function (k) { document.querySelector('[data-key="' + k + '"]').value = e.parts[k] || ''; });
    $('f-title').value = e.title || '';
    setTag(e.tag);
    state.editingId = id;
    $('btnSave').textContent = 'Update answer';
    $('btnCancelEdit').hidden = false;
    update();
    say('Editing. Change the boxes and press Update answer.');
    $('builder').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('f-situation').focus({ preventScroll: true });
  }

  function del(id) {
    var e = state.bank.filter(function (x) { return x.id === id; })[0]; if (!e) return;
    if (!window.confirm('Delete "' + (e.title || 'this answer') + '" from your bank?')) return;
    state.bank = C.removeEntry(state.bank, id);
    if (state.editingId === id) exitEdit(false);
    var kept = persist(); renderBank(); say(kept || !storage ? 'Answer deleted.' : 'Answer deleted from this session, but browser storage is full or blocked so it may reappear on reload.');
  }

  /* ---- share: copy / png / pdf ---- */
  function copyText(text, okMsg) {
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta); say(ok ? okMsg : 'Copy blocked by the browser. Select the preview text and copy it manually.');
      if (ok) showValue();
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { say(okMsg); showValue(); }, fallback);
    } else fallback();
  }

  function currentEntry() {
    var p = parts(); if (!C.hasContent(p)) return null;
    return C.createEntry(p, state.tag, { title: $('f-title').value, id: 'draft' });
  }

  function wrapCanvas(ctx, text, x, y, maxW, lh, maxLines) {
    var words = text.split(/\s+/), line = '', n = 0;
    for (var i = 0; i < words.length; i++) {
      var test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxW && line) {
        n++; if (n >= maxLines) { ctx.fillText(line.replace(/\s+\S*$/, '') + '…', x, y); return y + lh; }
        ctx.fillText(line, x, y); y += lh; line = words[i];
      } else line = test;
    }
    if (line) { ctx.fillText(line, x, y); y += lh; }
    return y;
  }

  function downloadPng(entry) {
    var W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var x = cv.getContext('2d');
    x.fillStyle = '#f4ecd8'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#14213d'; x.fillRect(0, 0, W, 18);
    x.fillStyle = '#14213d'; x.font = '700 30px Georgia, serif'; x.fillText('STAR ANSWER CARD', 70, 90);
    x.fillStyle = '#ffd23f'; x.fillRect(70, 112, 120, 8);
    x.fillStyle = '#14213d'; x.font = '600 26px Consolas, monospace';
    x.fillText(entry.tag.toUpperCase() + '  |  ' + entry.words + ' words  |  ~' + C.formatDuration(entry.seconds), 70, 170);
    if (entry.title) { x.font = '700 44px Georgia, serif'; wrapCanvas(x, entry.title, 70, 240, W - 140, 54, 2); }
    var cols = { situation: '#2a6f97', task: '#7a5195', action: '#c8553d', result: '#2d6a4f' };
    var y = entry.title ? 330 : 260;
    C.SECTIONS.forEach(function (k) {
      if (!entry.parts[k]) return;
      x.fillStyle = cols[k]; x.font = '700 26px Consolas, monospace'; x.fillText(k.toUpperCase(), 70, y); y += 38;
      x.fillStyle = '#14213d'; x.font = '400 29px Georgia, serif';
      y = wrapCanvas(x, entry.parts[k], 70, y, W - 140, 40, 6) + 22;
    });
    x.fillStyle = '#14213d'; x.fillRect(0, H - 90, W, 90);
    x.fillStyle = '#f4ecd8'; x.font = '600 26px Georgia, serif';
    x.fillText('Made with the Valenx STAR Method Answer Builder', 70, H - 36);
    cv.toBlob(function (blob) {
      if (!blob) { say('Could not create the image in this browser.'); return; }
      saveBlob(blob, 'star-answer-card.png'); say('Answer card downloaded.'); showValue();
    }, 'image/png');
  }

  function saveBlob(blob, name) {
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 500);
  }

  function exportPdf() {
    var pdf = C.buildPdf(state.bank, { dateStr: new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) });
    var bytes = new Uint8Array(pdf.length);
    for (var i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 255;
    saveBlob(new Blob([bytes], { type: 'application/pdf' }), 'star-answer-bank.pdf');
    say('Study sheet PDF downloaded.'); showValue();
  }

  function printBank() {
    var pa = $('printArea'), html = '<h1>STAR Answer Bank - Study Sheet</h1>';
    C.groupByTag(state.bank).forEach(function (g) {
      html += '<h2>' + C.escapeHtml(g.tag) + '</h2>';
      g.items.forEach(function (e) {
        html += '<div class="pe"><h3>' + C.escapeHtml(e.title || 'Answer') + ' <small>' + e.words + ' words, ~' + C.formatDuration(e.seconds) + '</small></h3>' +
          C.SECTIONS.map(function (k) { return e.parts[k] ? '<p><b>' + k.charAt(0).toUpperCase() + k.slice(1) + ':</b> ' + C.escapeHtml(e.parts[k]) + '</p>' : ''; }).join('') + '</div>';
      });
    });
    html += '<p class="pf">Made with the Valenx STAR Method Answer Builder</p>';
    pa.innerHTML = html; window.print(); showValue();
  }

  /* ---- practice timer ---- */
  function resetClock() { $('clock').textContent = C.formatDuration(state.dur); $('clockBar').style.width = '0%'; $('clock').classList.remove('low', 'done'); }
  function stopTimer(msg) {
    if (state.timer) { clearInterval(state.timer); state.timer = null; }
    $('btnPractice').textContent = 'Practice'; $('btnPractice').setAttribute('aria-pressed', 'false');
    $('preview').classList.remove('reading');
    if (msg) $('practiceHint').textContent = msg;
    $('durSeg').querySelectorAll('button').forEach(function (b) { b.disabled = false; });
  }
  function startTimer() {
    var total = state.dur, end = Date.now() + total * 1000;
    $('btnPractice').textContent = 'Stop'; $('btnPractice').setAttribute('aria-pressed', 'true');
    $('practiceHint').textContent = 'Reading time. Say it aloud at a steady pace.';
    $('preview').classList.add('reading');
    $('durSeg').querySelectorAll('button').forEach(function (b) { b.disabled = true; });
    $('clock').classList.remove('done');
    function tick() {
      var left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      $('clock').textContent = C.formatDuration(left);
      $('clock').classList.toggle('low', left <= 10);
      $('clockBar').style.width = ((total - left) / total * 100) + '%';
      if (left <= 0) {
        stopTimer('Time. If you ran out before the Result, trim the Situation or Action.');
        $('clock').classList.add('done'); $('clock').textContent = '0:00';
      }
    }
    tick(); state.timer = setInterval(tick, 250);
  }

  /* ---- events ---- */
  document.querySelectorAll('[data-key]').forEach(function (t) { t.addEventListener('input', update); });
  $('btnSave').addEventListener('click', save);
  $('btnClear').addEventListener('click', function () { clearForm(); say('Form cleared.'); });
  $('btnCancelEdit').addEventListener('click', function () { exitEdit(true); say('Edit cancelled.'); });
  $('btnCopy').addEventListener('click', function () {
    var e = currentEntry(); if (!e) { say('Nothing to copy yet.'); return; }
    copyText(C.formatCopyText(e), 'Formatted answer copied.');
  });
  $('btnPng').addEventListener('click', function () {
    var e = currentEntry(); if (!e) { say('Write an answer first to make a card.'); return; }
    downloadPng(e);
  });
  $('btnPdf').addEventListener('click', exportPdf);
  $('btnPrint').addEventListener('click', printBank);
  $('sortSel').addEventListener('change', function (e) { state.sort = e.target.value; renderBank(); });
  $('bankList').addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-act]'); if (!b) return;
    var id = b.closest('li').dataset.id, e = state.bank.filter(function (x) { return x.id === id; })[0]; if (!e) return;
    var act = b.dataset.act;
    if (act === 'edit') startEdit(id);
    else if (act === 'delete') del(id);
    else if (act === 'copy') copyText(C.formatCopyText(e), 'Answer copied.');
    else if (act === 'png') downloadPng(e);
  });
  $('durSeg').addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-sec]'); if (!b || state.timer) return;
    state.dur = parseInt(b.dataset.sec, 10);
    $('durSeg').querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-checked', x === b ? 'true' : 'false'); });
    resetClock();
  });
  $('btnPractice').addEventListener('click', function () {
    if (state.timer) stopTimer('Stopped. Press Practice to try again.');
    else {
      if (!C.hasContent(parts())) { $('practiceHint').textContent = 'Write at least one section first, then practice reading it.'; return; }
      startTimer();
    }
  });

  loadAll(); buildChips(); update(); renderBank();
  window.__star = { state: state }; // read-only debug handle for QA
})();
