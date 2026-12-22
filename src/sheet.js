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
    const reach = o.reach || 13; // longest corner overshoot in px (small panels set by side use less, so strokes stay out of the next one)
    let html = '<span class="fr" aria-hidden="true">';
    ['t', 'b', 'l', 'r'].forEach(function (side) {
      html += '<span class="ln ' + side + '" style="--o1:' + f1(-r(1.5, reach)) + 'px;--o2:' + f1(-r(1.5, reach)) + 'px;--d:' + f1(r(-0.4, 0.3)) +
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
    // 16.1: a chamfered panel (popups, sheets, the framed HUD panels; opts.cut) gets a line across each cut corner, running
    // past its ends like the edges (the host's --ct / --cb set the top and bottom cuts; the edges stop at them).
    if (o.cut) {
      ['tl', 'tr', 'br', 'bl'].forEach(function (c) {
        html += '<span class="ln c ' + c + '" style="--o1:' + f1(-r(1, 6)) + 'px;--o2:' + f1(-r(1, 6)) + 'px;--a:' + f1(r(1.5, 3)) + 'px;--b:' + f1(r(1.5, 3)) +
          'px;--op:' + r(0.76, 1).toFixed(2) + '"></span>';
      });
    }
    return html + '</span>';
  }

  // A section line across a panel (a popup's header and action-bar lines): it runs out past both edges by its own amounts.
  function rule(id) {
    const r = stream('rule:' + id);
    return '<span class="rule" aria-hidden="true" style="--o1:' + f1(-r(4, 11)) + 'px;--o2:' + f1(-r(4, 11)) + 'px;--op:' + r(0.7, 0.9).toFixed(2) + '"></span>';
  }

  // The little technical drawing in a choice card's window, one per stage (plus Fiscal Close and a generic one).
  // Drawn in the ink colour on a 220 x 104 box: .a1 is the object line, .a2 the thin dimension and centre lines.
  const ART = {
    // Capacity Engineering: a hub feeding two nodes, on a centre line.
    ce: '<path class="a2 cl" d="M20 50 H200"/><circle class="a1" cx="60" cy="50" r="14"/><circle class="a1" cx="160" cy="30" r="10"/><circle class="a1" cx="160" cy="72" r="10"/>' +
      '<path class="a1" d="M74 50 L150 30 M74 50 L150 72"/><text x="60" y="54" text-anchor="middle">N1</text>',
    // Design: a street with three lots and their drops, a dimension under the lots.
    design: '<path class="a1" d="M20 28 H200 M20 44 H200"/><path class="a2 cl" d="M20 36 H200"/>' +
      '<path class="a1" d="M42 58 h34 v24 h-34 z M93 58 h34 v24 h-34 z M144 58 h34 v24 h-34 z M59 44 V58 M110 44 V58 M161 44 V58"/>' +
      '<path class="a2" d="M42 93 H178 M42 89 V97 M178 89 V97"/>',
    // Permitting: a permit sheet with its corner folded and an approval stamp.
    permit: '<path class="a1" d="M72 10 H134 L148 24 V94 H72 Z M134 10 V24 H148"/><path class="a2" d="M82 30 H126 M82 40 H138 M82 50 H138 M82 60 H112"/>' +
      '<circle class="a1" cx="132" cy="76" r="14"/><path class="a1" d="M125 76 l5 5 l9 -10"/>',
    // Construction: poles with the aerial strand, the ground line and a span dimension.
    construction: '<path class="a1" d="M30 78 V22 M24 28 H36 M110 78 V22 M104 28 H116 M190 78 V22 M184 28 H196"/>' +
      '<path class="a1" d="M30 30 Q70 44 110 30 Q150 44 190 30"/><path class="a1" d="M18 78 H202"/><path class="a2" d="M30 90 H110 M30 86 V94 M110 86 V94"/>',
    // Activation: a pedestal on the ground line, lit, with its signal arcs.
    activation: '<path class="a1" d="M60 88 H160 M94 88 V46 L110 36 L126 46 V88"/><circle class="a1" cx="110" cy="58" r="4"/><path class="a2" d="M102 72 H118 M102 78 H118"/>' +
      '<path class="a2" d="M84 30 A30 30 0 0 1 136 30 M74 22 A42 42 0 0 1 146 22"/>',
    // Fiscal Close: a ledger with a tick.
    fiscal: '<path class="a1" d="M40 16 H180 V86 H40 Z"/><path class="a2" d="M40 32 H180 M40 46 H180 M40 60 H180 M40 74 H180 M110 16 V86 M30 94 H190"/>' +
      '<path class="a1" d="M124 70 L132 78 L150 58"/>',
    // Anything else: a square in a circle on crossed centre lines.
    generic: '<path class="a2 cl" d="M66 52 H154 M110 8 V96"/><circle class="a1" cx="110" cy="52" r="32"/><path class="a1" d="M94 36 h32 v32 h-32 z"/>'
  };
  // strip: a thin band through the middle of the drawing (the SVG fills its box and crops top and bottom).
  function art(kind, strip) {
    return '<svg class="art" viewBox="0 0 220 104"' + (strip ? ' preserveAspectRatio="xMidYMid slice"' : '') + ' aria-hidden="true" focusable="false" data-art="' + (ART[kind] ? kind : 'generic') + '">' + (ART[kind] || ART.generic) + '</svg>';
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
  // Phone (design/phone.md): g.layout = 'phone' and g.open = the open stage's station { id, x }. The station lines stop
  // above the stage tabs, and the open stage gets a centre line from under its tab down to its column; the slot dimension
  // is drawn inside the column (it scrolls with the tiles), so there is no g.dim.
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
    const phone = g.layout === 'phone';
    g.stations.forEach(function (st) { s += vline('station:' + st.id, st.x, g.hudBase + 6, phone ? g.routeY - 26 : g.troughTop + 4, -2, 8); });
    s += '</g>';
    if (phone) {
      if (g.open) s += '<g class="sh-center"><path d="M' + half(g.open.x) + ' ' + half(g.routeY + 40) + ' V' + half(g.troughTop - 3) + '"/></g>';
      return s;
    }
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
    // 16.1 grid references, in the side margins between the inner border and the board: five zones, numbered down the
    // left and lettered down the right (the top and bottom margins are too thin for type), with a tick across the border
    // lines at each zone boundary, and a long faint construction line down each margin (seeded ends) behind the references.
    if (g.marginL >= 24) {
      const rr = stream('refs'), xl = 18, xr = w - 18;
      s += '<g class="sh-refs">';
      s += '<path class="sh-faint" d="M' + half(xl) + ' ' + f1(rr(30, 150)) + ' V' + f1(h - rr(30, 150)) + ' M' + half(xr) + ' ' + f1(rr(30, 150)) + ' V' + f1(h - rr(30, 150)) + '"/>';
      for (let k = 1; k < 5; k++) { const y = half(h * k / 5); s += '<path d="M6.5 ' + y + ' H11.5 M' + f1(w - 11.5) + ' ' + y + ' H' + f1(w - 6.5) + '"/>'; }
      for (let k = 0; k < 5; k++) {
        const y = h * (2 * k + 1) / 10;
        s += '<rect x="' + f1(xl - 4.5) + '" y="' + f1(y - 6) + '" width="9" height="12"/><text x="' + f1(xl) + '" y="' + f1(y + 2.5) + '" text-anchor="middle">' + (k + 1) + '</text>' +
          '<rect x="' + f1(xr - 4.5) + '" y="' + f1(y - 6) + '" width="9" height="12"/><text x="' + f1(xr) + '" y="' + f1(y + 2.5) + '" text-anchor="middle">' + 'ABCDE'[k] + '</text>';
      }
      s += '</g>';
    }
    return s;
  }

  // ---------- drafted card frames (16.1, design/design-system.md "Corners") ----------
  // A perk card's frame: chamfered corners, the outline as 8 separate straight lines (4 edges, 4 cuts), each running past
  // its corner or stopping short of it by a seeded amount, a hair off its line, at its own pressure; one edge gone over
  // twice (heavier). A full card face also gets, on about 6 cards in 10, a faint construction line just outside its top or
  // left edge, and 2 drafting marks from the kit, all outside the face. Everything comes from the card's id (family and
  // tier), so a card looks the same wherever it is drawn and after a reload; nothing is random at render.
  // Geometry is in px from the card's edges: the CSS places each piece, so a frame fits any card size without measuring.
  const MARKS = ['dim', 'callout', 'revision', 'centre', 'redrawn', 'registration', 'ticks'];
  const CALLOUTS = ['3', '7', '12', 'B2', 'A1', '4', 'C3', '9'];
  const SIDES = ['t', 'r', 'b', 'l'], CORNERS = ['tl', 'tr', 'br', 'bl'];
  function cardFrameData(id, opts) {
    const o = opts || {}, r = stream('card:' + id), mini = !!o.mini;
    const ext = function () { return +f1(mini ? r(-1, 4) : r(-1.5, 6)); }; // past the corner (+) or short of it (-)
    const line = function () { return { e1: ext(), e2: ext(), dy: +f1(r(-0.6, 0.6)), op: +r(0.85, 1).toFixed(2), w: 2 }; };
    const heavy = Math.floor(r(0, 4));
    const edges = SIDES.map(function (side, i) { const l = line(); l.side = side; if (i === heavy) l.w = 2.6; return l; });
    const cuts = CORNERS.map(function (c) { const l = line(); l.corner = c; return l; });
    const out = { id: String(id), mini: mini, edges: edges, cuts: cuts, cons: null, marks: [] };
    if (mini) return out;
    if (r(0, 1) < 0.6) out.cons = { side: r(0, 1) < 0.5 ? 't' : 'l', o1: +f1(r(10, 20)), o2: +f1(r(10, 20)) };
    // Two different marks. Each records where it sits: its side and how far it reaches into the card (inner, px; the
    // outline is 2px, so up to 2 only touches it; the centre line crosses the edge by 3, into the padding) and out of it.
    const pool = MARKS.slice(), picks = [];
    for (let k = 0; k < 2; k++) picks.push(pool.splice(Math.floor(r(0, pool.length)), 1)[0]);
    picks.forEach(function (kind) {
      const m = { kind: kind };
      if (kind === 'dim') Object.assign(m, { side: 'b', inner: -3, outer: 15 });
      else if (kind === 'callout') Object.assign(m, { side: 'r', at: Math.round(r(22, 68)), label: CALLOUTS[Math.floor(r(0, CALLOUTS.length))], inner: 1.6, outer: 29 });
      else if (kind === 'revision') Object.assign(m, { side: 'l', at: Math.round(r(55, 88)), label: String(1 + Math.floor(r(0, 9))), inner: -7, outer: 21 });
      else if (kind === 'centre') Object.assign(m, { side: 'tb', inner: 3, outer: 9 });
      else if (kind === 'redrawn') { const a = Math.round(r(12, 45)); Object.assign(m, { side: SIDES[Math.floor(r(0, 4))], from: a, to: Math.min(92, a + Math.round(r(25, 50))), inner: -1.5, outer: 2.5 }); }
      else if (kind === 'registration') Object.assign(m, { side: CORNERS[Math.floor(r(0, 4))], inner: -4, outer: 18 });
      else if (kind === 'ticks') Object.assign(m, { side: 'l', at: Math.round(r(14, 62)), inner: -3, outer: 10 });
      out.marks.push(m);
    });
    return out;
  }
  // The frame's HTML: one aria-hidden layer for the fill (clipped to the chamfer; it carries the card's glow) and one for
  // the lines and marks. The host sets --cut and --ring and needs position: relative and isolation.
  function cardFrame(id, opts) {
    const d = cardFrameData(id, opts);
    const vars = function (l) { return '--e1:' + l.e1 + 'px;--e2:' + l.e2 + 'px;--dy:' + l.dy + 'px;--op:' + l.op + ';--w:' + l.w + 'px'; };
    let html = '<span class="cf-fill" aria-hidden="true"><span></span></span><span class="cf" aria-hidden="true" data-frame="' + d.id + '">';
    d.edges.forEach(function (l) { html += '<span class="cf-ln ' + l.side + '" style="' + vars(l) + '"></span>'; });
    d.cuts.forEach(function (l) { html += '<span class="cf-ln c ' + l.corner + '" style="' + vars(l) + '"></span>'; });
    if (d.cons) html += '<span class="cf-cons ' + d.cons.side + '" style="--o1:' + d.cons.o1 + 'px;--o2:' + d.cons.o2 + 'px"></span>';
    d.marks.forEach(function (m) {
      const a = ' data-mark="' + m.kind + '"';
      if (m.kind === 'dim') html += '<span class="mk mk-dim"' + a + '><svg width="100%" height="12" overflow="visible"><path d="M0.5 0 V11"/><svg x="100%" overflow="visible"><path d="M-0.5 0 V11 M-0.5 7 l-5 -2 M-0.5 7 l-5 2"/></svg>' +
        '<line x1="0.5" x2="100%" y1="7" y2="7"/><path d="M0.5 7 l5 -2 M0.5 7 l5 2"/></svg><b class="mk-dimv"></b></span>';
      else if (m.kind === 'callout') html += '<span class="mk mk-call"' + a + ' style="top:calc(' + m.at + '% - 19px)"><svg width="29" height="22" overflow="visible"><path d="M0 19 L13 11"/><circle class="dot" cx="0" cy="19" r="1.6"/>' +
        '<circle class="bal" cx="20" cy="9" r="8"/><text x="20" y="11.7" text-anchor="middle">' + m.label + '</text></svg></span>';
      else if (m.kind === 'revision') html += '<span class="mk mk-rev"' + a + ' style="top:calc(' + m.at + '% - 6px)"><svg width="14" height="12" overflow="visible"><path d="M7 0 L14 12 L0 12 Z"/><text x="7" y="10.5" text-anchor="middle">' + m.label + '</text></svg></span>';
      else if (m.kind === 'centre') html += '<span class="mk mk-cl t"' + a + '></span><span class="mk mk-cl b"' + a + '></span>';
      else if (m.kind === 'redrawn') html += '<span class="mk mk-redo ' + m.side + '"' + a + ' style="--a:' + m.from + '%;--b:' + (100 - m.to) + '%"></span>';
      else if (m.kind === 'registration') html += '<span class="mk mk-reg ' + m.side + '"' + a + '><svg width="14" height="14" overflow="visible"><circle cx="7" cy="7" r="3.5"/><path d="M0 7 H14 M7 0 V14"/></svg></span>';
      else if (m.kind === 'ticks') html += '<span class="mk mk-ticks"' + a + ' style="top:' + m.at + '%"><svg width="7" height="37" overflow="visible"><path d="M7 0.5 h-7 M7 6.5 h-4 M7 12.5 h-4 M7 18.5 h-7 M7 24.5 h-4 M7 30.5 h-4 M7 36.5 h-7"/></svg></span>';
    });
    return html + '</span>';
  }

  // ---------- general notes ----------
  // The live notes, in a fixed order, numbered from 1 over the ones that apply. Only real conditions; none when there is
  // nothing to say. v (each field optional): { neck: { name, queued }, issue: { jobId, title, milestone (a milestone-wide
  // issue: no jobId, Build 18) }, report: { label },
  // goal: { month, raw, target }, tokens: { n, max } }. Reworks (a planned Job type) will slot in as another kind.
  // cards (17.0 step 5): the cards' downsides in effect now, e.g. ['Fax Machine: Permitting jammed today'].
  // effects (Build 18): issues' running slowdowns and stops, e.g. ['Construction stopped: Ice storm'].
  // forecast (Build 18, phone only: the board's flags are hidden there): what Forecast shows, e.g. 'Locate miss in
  // Construction next week.'
  const NOTE_ORDER = ['issue', 'effects', 'neck', 'cards', 'forecast', 'report', 'goal', 'tokens'];
  function fmtN(n) { return Number(n).toLocaleString('en-US'); }
  function notes(v) {
    const text = {
      issue: v.issue && ((v.issue.jobId ? 'OPEN ISSUE ON ' + v.issue.jobId : 'OPEN ISSUE IN ' + String(v.issue.milestone).toUpperCase()) + ': ' + v.issue.title + '. CLOCK STOPPED.'),
      neck: v.neck && (v.neck.name + ' AT CAPACITY, ' + v.neck.queued + ' QUEUED. BOTTLENECK.'),
      effects: v.effects && v.effects.length && (v.effects.join('. ') + '.'),
      cards: v.cards && v.cards.length && (v.cards.join('. ') + '.'),
      forecast: v.forecast && ('FORECAST: ' + v.forecast),
      report: v.report && (v.report.label + ' REPORT WAITING.'),
      goal: v.goal && (v.goal.month + ' GOAL MET: ' + fmtN(v.goal.raw) + ' / ' + fmtN(v.goal.target) + ' raw.'),
      tokens: v.tokens && ('TOKEN BANK FULL (' + v.tokens.n + '/' + v.tokens.max + '). A NEW TOKEN WOULD BE LOST.')
    };
    const out = [];
    NOTE_ORDER.forEach(function (k) { if (text[k]) out.push({ kind: k, n: out.length + 1, text: String(text[k]).toUpperCase() }); });
    return out;
  }

  return { hash: hash, stream: stream, frame: frame, rule: rule, cardFrame: cardFrame, cardFrameData: cardFrameData, MARKS: MARKS, art: art, ART_KINDS: Object.keys(ART), compass: compass, sheetSvg: sheetSvg, notes: notes, NOTE_ORDER: NOTE_ORDER };
});
