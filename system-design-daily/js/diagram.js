/* Inline SVG architecture diagram renderer. Colors come from CSS variables (see style.css). */
(function (root) {
  'use strict';
  var W = 360, NW = 108, NH = 58, PITCH = 88, TOP = 14, CX = [62, 180, 298];

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function wrap(text, max) {
    var words = text.split(' '), lines = [], cur = '';
    words.forEach(function (w) {
      if ((cur + ' ' + w).trim().length > max && cur) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
    });
    if (cur) lines.push(cur);
    return lines.slice(0, 2);
  }
  function icon(kind, x, y) {
    var g = 'transform="translate(' + x + ',' + y + ')" class="ico"';
    switch (kind) {
      case 'db': return '<g ' + g + '><ellipse cx="6" cy="3" rx="5" ry="2.2"/><path d="M1 3v8c0 1.3 2.2 2.2 5 2.2s5-.9 5-2.2V3"/></g>';
      case 'queue': return '<g ' + g + '><rect x="0.5" y="2" width="3" height="9"/><rect x="4.5" y="2" width="3" height="9"/><rect x="8.5" y="2" width="3" height="9"/></g>';
      case 'lb': return '<g ' + g + '><path d="M6 1l5.5 6L6 13 .5 7z"/></g>';
      case 'cdn': return '<g ' + g + '><circle cx="6" cy="7" r="5.2"/><path d="M.8 7h10.4M6 1.8c-2.4 2.6-2.4 7.8 0 10.4M6 1.8c2.4 2.6 2.4 7.8 0 10.4"/></g>';
      case 'client': return '<g ' + g + '><rect x="0.5" y="2" width="11" height="7.5" rx="1"/><path d="M4 12h4"/></g>';
      case 'cache': return '<g ' + g + '><path d="M7 1L2 8h4l-1 5 5-7H6z"/></g>';
      case 'worker': return '<g ' + g + '><circle cx="6" cy="7" r="2.2"/><path d="M6 1v2M6 11v2M1 7h2M9 7h2M2.5 3.5l1.4 1.4M8.1 9.1l1.4 1.4M9.5 3.5L8.1 4.9M3.9 9.1L2.5 10.5"/></g>';
      case 'gateway': return '<g ' + g + '><path d="M6 .8l5 2v4c0 3-2.2 5-5 6.2C3.2 11.800 1 9.800 1 6.800v-4z"/></g>';
      case 'svc': return '<g ' + g + '><path d="M3.500 1.500h5L11.500 7l-3 5.500h-5L.5 7z"/></g>';
      case 'store': return '<g ' + g + '><path d="M1 3h10l-1.300 9H2.300z"/><path d="M1 3c0-1.400 10-1.400 10 0"/></g>';
      case 'monitor': return '<g ' + g + '><path d="M.5 7.500h2.500l1.500-5 3 9 1.500-4h2.500"/></g>';
      default: return '<g ' + g + '><rect x="1" y="1.500" width="10" height="10" rx="1.500"/></g>';
    }
  }
  function layout(dg) {
    var pos = {}, maxRow = 0;
    dg.nodes.forEach(function (n) { pos[n[0]] = { id: n[0], label: n[1], kind: n[2], cx: CX[n[3]], cy: TOP + n[4] * PITCH + NH / 2 }; if (n[4] > maxRow) maxRow = n[4]; });
    return { pos: pos, height: TOP * 2 + maxRow * PITCH + NH };
  }
  function clip(a, b) { // point on a's rectangle border toward b, with 3px gap
    var dx = b.cx - a.cx, dy = b.cy - a.cy;
    var sx = dx === 0 ? Infinity : (NW / 2 + 3) / Math.abs(dx), sy = dy === 0 ? Infinity : (NH / 2 + 3) / Math.abs(dy);
    var s = Math.min(sx, sy);
    return { x: a.cx + dx * s, y: a.cy + dy * s };
  }
  /** Returns SVG markup. state: {chosen:id|null, answered:bool, answer:[ids]} */
  function render(q, state) {
    state = state || {};
    var dg = q.dg, L = layout(dg), notes = dg.notes || {};
    var out = ['<svg class="dg" viewBox="0 0 ' + W + ' ' + L.height + '" role="group" aria-label="Architecture diagram. Tap or press Enter on a component to choose it." xmlns="http://www.w3.org/2000/svg">'];
    out.push('<defs><marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="arrow"/></marker></defs>');
    dg.edges.forEach(function (e) {
      var a = L.pos[e[0]], b = L.pos[e[1]], p1 = clip(a, b), p2 = clip(b, a);
      out.push('<line class="edge" x1="' + p1.x.toFixed(1) + '" y1="' + p1.y.toFixed(1) + '" x2="' + p2.x.toFixed(1) + '" y2="' + p2.y.toFixed(1) + '" marker-end="url(#arr)"/>');
    });
    dg.nodes.forEach(function (n) {
      var p = L.pos[n[0]], x = p.cx - NW / 2, y = p.cy - NH / 2, note = notes[n[0]];
      var lines = note ? wrap(note, 15) : [];
      var cls = 'node';
      var badge = '';
      if (state.answered) {
        var isAns = state.answer.indexOf(n[0]) !== -1;
        if (isAns) { cls += ' ok'; badge = 'ok'; }
        else if (state.chosen === n[0]) { cls += ' bad'; badge = 'bad'; }
        else cls += ' dim';
      } else if (state.chosen === n[0]) cls += ' picked';
      var aria = 'Component: ' + n[1] + (note ? '. ' + note : '') + (state.answered ? (badge === 'ok' ? '. Correct answer.' : badge === 'bad' ? '. Your choice, incorrect.' : '') : '');
      var ly = lines.length ? y + 21 : y + 34;
      var s = '<g class="' + cls + '" data-node="' + esc(n[0]) + '" role="button" tabindex="' + (state.answered ? '-1' : '0') + '" aria-label="' + esc(aria) + '"' + (state.answered ? ' aria-disabled="true"' : '') + '>';
      s += '<rect class="box" x="' + x + '" y="' + y + '" width="' + NW + '" height="' + NH + '" rx="5"/>';
      s += icon(n[2], x + 7, y + 6);
      s += '<text class="lbl" x="' + p.cx + '" y="' + ly + '" text-anchor="middle">' + esc(n[1]) + '</text>';
      lines.forEach(function (t, i) { s += '<text class="note" x="' + p.cx + '" y="' + (y + 36 + i * 13) + '" text-anchor="middle">' + esc(t) + '</text>'; });
      if (badge) s += '<g class="badge ' + badge + '"><circle cx="' + (x + NW - 3) + '" cy="' + (y + 3) + '" r="9"/><text x="' + (x + NW - 3) + '" y="' + (y + 7.500) + '" text-anchor="middle">' + (badge === 'ok' ? '\u2713' : '\u2717') + '</text></g>';
      s += '</g>';
      out.push(s);
    });
    out.push('</svg>');
    return out.join('');
  }
  root.SDQDiagram = { render: render, layout: layout };
  if (typeof module === 'object' && module.exports) module.exports = root.SDQDiagram;
})(typeof self !== 'undefined' ? self : this);
