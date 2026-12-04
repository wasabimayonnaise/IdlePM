// Idle PM - the "drafted sheet" layer: hand-drafted linework under the game pieces (design/boards/drafted-sheet-desktop.html).
// Pure functions: no DOM, no game-state changes, no use of the seeded game RNG streams.
// Every irregularity (overshoot, pen-lift fade, tilt, pencil offsets, uneven line ends) comes from a hash of a stable id
// (a panel name or a stage id), so the same element draws the same lines on every refresh and after a reload.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.sheet = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // FNV-1a over the id, then a small xorshift stream: the same id always gives the same numbers.
  function hash(id) {
    let h = 0x811c9dc5;
    const s = String(id);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
  }
  function stream(id) {
    let x = hash(id) || 0x9e3779b9;
    return function (lo, hi) {
      x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0;
      return lo + (hi - lo) * (x / 4294967296);
    };
  }
  const f1 = function (n) { return (Math.round(n * 10) / 10).toFixed(1); };
  const f3 = function (n) { return (Math.round(n * 1000) / 1000).toFixed(3); };

  // A square-cornered frame drawn as four separate straight strokes (top, bottom, left, right). Each overshoots its corners
  // by its own amount, fades in and out at its ends (pen lift), sits a fraction of a degree off level, and has its own
  // pressure (opacity). Some frames also get faint blue pencil layout lines peeking out past the top and left edges.
  // Returns one aria-hidden span; the host needs position: relative (or absolute/fixed). Colours come from CSS (--lc).
  function frame(id, opts) {
    const r = stream('frame:' + id);
    const o = opts || {};
    let html = '<span class="fr" aria-hidden="true">';
    ['t', 'b', 'l', 'r'].forEach(function (side) {
      html += '<span class="ln ' + side + '" style="--o1:' + f1(-r(1.5, 13)) + 'px;--o2:' + f1(-r(1.5, 13)) + 'px;--d:' + f1(r(-0.4, 0.3)) +
        'px;--a:' + f1(r(3.5, 9)) + 'px;--b:' + f1(r(1, 5)) + 'px;--op:' + r(0.76, 1).toFixed(2) + ';--r:' + f3(r(-0.12, 0.1)) + 'deg"></span>';
    });
    // Pencil underdrawing: on roughly two frames in three (never when opts.pencil is false), one line along the top and one
    // down the left, each starting past the corner and stopping partway along.
    if (o.pencil !== false && (o.pencil === true || r(0, 1) < 0.67)) {
      html += '<span class="ln pt" style="--o1:' + f1(-r(8, 17)) + 'px;--o2:' + f1(r(12, 45)) + '%;--d:' + f1(-r(2.5, 4)) + 'px;--a:' + f1(r(3, 5)) +
        'px;--b:' + f1(r(3, 5)) + 'px;--op:' + r(0.55, 0.9).toFixed(2) + '"></span>';
      html += '<span class="ln pl" style="--o1:' + f1(-r(5, 12.5)) + 'px;--o2:' + f1(r(20, 60)) + '%;--d:' + f1(-r(2.8, 3.8)) + 'px;--a:' + f1(r(3, 7)) +
        'px;--b:' + f1(r(3, 4)) + 'px;--op:' + r(0.55, 0.9).toFixed(2) + '"></span>';
    }
    return html + '</span>';
  }

  // The faint compass circle behind a station badge: a little off-centre, by a fixed amount per station.
  function compass(id) {
    const r = stream('compass:' + id);
    return '<span class="compass" aria-hidden="true" style="--cx:' + f1(r(-1.2, 1.2)) + 'px;--cy:' + f1(r(-1.3, 1.3)) + 'px"></span>';
  }

  // ---------- the sheet layer (one inline SVG behind the page) ----------
  const half = function (n) { return (Math.round(n * 2) / 2).toFixed(1); };
  // A straight line that starts and stops where the drafter's hand did: each end moves out (or in) by its own amount.
  function hline(id, y, x1, x2, lo, hi) {
    const r = stream('h:' + id);
    return '<path d="M' + half(x1 - r(lo, hi)) + ' ' + half(y) + ' H' + half(x2 + r(lo, hi)) + '"/>';
  }
  function vline(id, x, y1, y2, lo, hi) {
    const r = stream('v:' + id);
    return '<path d="M' + half(x) + ' ' + half(y1 - r(lo, hi)) + ' V' + half(y2 + r(lo, hi)) + '"/>';
  }

  // g: measured geometry, in px from the page's top-left (all optional except w and h):
  //   { w, h, hudBase, routeY, troughTop, troughBottom, marginL, marginR, stations: [{ id, x }],
  //     dim: { id, x1, x2, y, label } }   (y = the bottom edge the dimension hangs from)
  // Returns the SVG's inner markup.
  function sheetSvg(g) {
    const w = g.w, h = g.h;
    let s = '';
    // Sheet border: a heavy outer line and a light inner line, four strokes each, corners crossing unevenly.
    s += '<g class="sh-border">';
    [['outer', 6.5, 'sh-heavy'], ['inner', 11.5, 'sh-light']].forEach(function (b) {
      const r = stream('border:' + b[0]), m = b[1];
      s += '<g class="' + b[2] + '">' +
        '<path d="M' + f1(r(1, 9)) + ' ' + f1(m + r(-0.1, 0.1)) + ' H' + f1(w - r(1, 9)) + '"/>' +
        '<path d="M' + f1(r(1, 9)) + ' ' + f1(h - m + r(-0.1, 0.1)) + ' H' + f1(w - r(1, 9)) + '"/>' +
        '<path d="M' + f1(m + r(-0.1, 0.1)) + ' ' + f1(r(1, 9)) + ' V' + f1(h - r(1, 9)) + '"/>' +
        '<path d="M' + f1(w - m + r(-0.1, 0.1)) + ' ' + f1(r(1, 9)) + ' V' + f1(h - r(1, 9)) + '"/></g>';
    });
    s += '</g>';
    // Registration marks at the four sheet corners.
    s += '<g class="sh-reg">';
    [[18, 18], [w - 18, 18], [18, h - 18], [w - 18, h - 18]].forEach(function (p) {
      s += '<circle cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="5"/><path d="M' + f1(p[0] - 10) + ' ' + f1(p[1]) + ' h20 M' + f1(p[0]) + ' ' + f1(p[1] - 10) + ' v20"/>';
    });
    s += '</g>';
    if (g.troughTop === undefined) return s;
    // Construction lines (non-photo blue): across the sheet at the HUD baseline, the route line and the trough tops and
    // bottoms; down the sheet margins; and down through each station, from the HUD baseline to just past the trough tops.
    s += '<g class="sh-construction" data-test="construction-lines">';
    s += hline('hud', g.hudBase, 4, w - 60, -8, 14) + hline('route', g.routeY, 20, w - 40, -6, 12) +
      hline('trough-top', g.troughTop, 46, w - 66, -10, 10) + hline('trough-bottom', g.troughBottom, 54, w - 72, -10, 10);
    s += vline('margin-left', g.marginL, 34, h - 60, -8, 14) + vline('margin-right', g.marginR, 12, h - 40, -8, 14);
    g.stations.forEach(function (st) { s += vline('station:' + st.id, st.x, g.hudBase + 6, g.troughTop + 4, -2, 8); });
    s += '</g>';
    // Centre lines (dash-dot) through each station, below its column.
    s += '<g class="sh-center">';
    g.stations.forEach(function (st) { s += '<path d="M' + half(st.x) + ' ' + half(g.troughBottom + 4) + ' V' + half(g.troughBottom + 26) + '"/>'; });
    s += '</g>';
    // Dimension: extension lines that start a small gap below the edge, a dimension line with open arrowheads that runs a
    // little past them, and the value on a cleared patch of paper in the middle.
    if (g.dim) {
      const d = g.dim, r = stream('dim:' + d.id), y = d.y + 13, mid = (d.x1 + d.x2) / 2, tw = d.label.length * 6.2 + 12;
      s += '<g class="sh-dim" data-test="dimension" data-dim="' + d.id + '">' +
        '<path d="M' + half(d.x1) + ' ' + half(d.y + 4) + ' V' + half(y + 6) + ' M' + half(d.x2) + ' ' + half(d.y + 4) + ' V' + half(y + 6) + '"/>' +
        '<path d="M' + f1(d.x1 - r(1.5, 4)) + ' ' + half(y) + ' H' + f1(d.x2 + r(1.5, 4)) + '"/>' +
        '<path d="M' + half(d.x1) + ' ' + half(y) + ' l7 -3 M' + half(d.x1) + ' ' + half(y) + ' l7 3 M' + half(d.x2) + ' ' + half(y) + ' l-7 -3 M' + half(d.x2) + ' ' + half(y) + ' l-7 3"/>' +
        '<rect x="' + f1(mid - tw / 2) + '" y="' + half(y - 6.5) + '" width="' + f1(tw) + '" height="13"/>' +
        '<text x="' + f1(mid) + '" y="' + half(y + 4) + '" text-anchor="middle">' + d.label + '</text></g>';
    }
    return s;
  }

  // ---------- general notes ----------
  // The live notes, in a fixed order, numbered from 1 over the ones that apply. Only real conditions; none when there is
  // nothing to say. v (each field optional): { neck: { name, queued }, issue: { jobId, title }, report: { label },
  // goal: { month, credit, target }, tokens: { n, max } }. Reworks (a planned Job type) will slot in as another kind.
  const NOTE_ORDER = ['issue', 'neck', 'report', 'goal', 'tokens'];
  function fmtN(n) { return Number(n).toLocaleString('en-US'); }
  function notes(v) {
    const text = {
      issue: v.issue && ('OPEN ISSUE ON ' + v.issue.jobId + ': ' + v.issue.title + '. CLOCK STOPPED.'),
      neck: v.neck && (v.neck.name + ' AT CAPACITY, ' + v.neck.queued + ' QUEUED. BOTTLENECK.'),
      report: v.report && (v.report.label + ' REPORT WAITING.'),
      goal: v.goal && (v.goal.month + ' GOAL MET: ' + fmtN(v.goal.credit) + ' / ' + fmtN(v.goal.target) + '.'),
      tokens: v.tokens && ('TOKEN BANK FULL (' + v.tokens.n + '/' + v.tokens.max + '). A NEW TOKEN WOULD BE LOST.')
    };
    const out = [];
    NOTE_ORDER.forEach(function (k) { if (text[k]) out.push({ kind: k, n: out.length + 1, text: String(text[k]).toUpperCase() }); });
    return out;
  }

  return { hash: hash, stream: stream, frame: frame, compass: compass, sheetSvg: sheetSvg, notes: notes, NOTE_ORDER: NOTE_ORDER };
});
