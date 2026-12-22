// Idle PM - the start screen's drawings and panel models (release 17.1; design/start-screen.md). Pure functions: strings
// and plain objects only, no DOM, no game state changes. ui.js lays the screen out and puts these into it.
//   lettering(kind)   the drafted 3D "Idle PM" name (inline SVG parts), built from its glyph outlines on a unit grid
//   map(kind)         the looping plant map behind the panels (data in startmap.js)
//   route(kind)       the route line with the five stations
//   sheetFrame / panelLines   the sheet's drafted border and marks; construction lines, backings and panel frames
//   savedModel / lastRun   what the Saved run and Last run panels say
// kind is 'desk' (the 1120 x 740 sheet) or 'phone' (366 wide, scaled to the screen). Every irregularity comes from a hash
// of a fixed id (sheet.js stream), so the screen draws the same lines on every load. Delays are the intro's timeline in
// seconds from the moment the screen appears (styles.css "start screen" block animates the classes).
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const api = isNode ? factory(require('./sheet.js'), require('./startmap.js'), require('./stats.js'))
    : factory(root.IdlePM.sheet, root.IdlePM.startmap, root.IdlePM.stats);
  if (isNode) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.start = api; }
})(typeof self !== 'undefined' ? self : this, function (SH, MAP, ST) {
  'use strict';

  // The intro: about 3 seconds, as on the boards (the last pieces fade in by 3.5 s). Input during it skips to the end.
  const INTRO_MS = 3500;
  // The plant map: four neighbourhoods, each drawn and erased in turn, 32 s apart, on a 128 s cycle (startmap.js delays).
  const MAP_CYCLE_S = 128, MAP_STEP_S = 32, MAP_AREAS = 4;
  const SIZE = { desk: { w: 1120, h: 740 }, phone: { w: 366, h: 820 } };

  const f1 = function (n) { return Number(n).toFixed(1); }; // as the boards wrote their numbers
  const pt = function (p) { return f1(p[0]) + ',' + f1(p[1]); };
  const sec = function (s) { return s.toFixed(2) + 's'; };

  // ---------- the "Idle PM" lettering ----------
  // Glyphs on a grid of u (cap height 10u), x from the I's left edge, y down from the cap line. A contour is a start point
  // and segments: ['L', x, y] or ['A', cx, cy, r, from, to] (degrees on screen, y down; to < from runs anticlockwise).
  // The first contour of a glyph is its outline, any others are holes (filled even-odd).
  const GLYPHS = [
    { ch: 'I', contours: [[[0, 10], ['L', 0, 0], ['L', 2, 0], ['L', 2, 10]]] },
    { ch: 'd', contours: [
      [[10.6, 10], ['L', 10.6, 0], ['L', 8.6, 0], ['L', 8.6, 2], ['L', 6.6, 2], ['A', 6.6, 5, 3, -90, -180], ['L', 3.6, 7], ['A', 6.6, 7, 3, 180, 90]],
      [[8.6, 8], ['L', 6.6, 8], ['A', 6.6, 7, 1, 90, 180], ['L', 5.6, 5], ['A', 6.6, 5, 1, 180, 270], ['L', 8.6, 4]]] },
    { ch: 'l', contours: [[[12.2, 10], ['L', 12.2, 0], ['L', 14.2, 0], ['L', 14.2, 10]]] },
    { ch: 'e', contours: [
      [[22.3, 7], ['L', 22.3, 5], ['A', 19.3, 5, 3, 0, -90], ['L', 18.8, 2], ['A', 18.8, 5, 3, -90, -180], ['L', 15.8, 7], ['A', 18.8, 7, 3, 180, 90],
        ['L', 22.3, 10], ['L', 22.3, 8], ['L', 18.8, 8], ['A', 18.8, 7, 1, 90, 180]],
      [[17.8, 5.6], ['L', 20.3, 5.6], ['L', 20.3, 5], ['A', 19.3, 5, 1, 0, -90], ['L', 18.8, 4], ['A', 18.8, 5, 1, -90, -180]]] },
    { ch: 'P', contours: [
      [[26.3, 10], ['L', 26.3, 0], ['L', 29.8, 0], ['A', 29.8, 3, 3, -90, 0], ['L', 32.8, 4], ['A', 29.8, 4, 3, 0, 90], ['L', 28.3, 7], ['L', 28.3, 10]],
      [[28.3, 5], ['L', 29.8, 5], ['A', 29.8, 4, 1, 90, 0], ['L', 30.8, 3], ['A', 29.8, 3, 1, 0, -90], ['L', 28.3, 2]]] },
    { ch: 'M', contours: [[[34.4, 10], ['L', 34.4, 0], ['L', 36.4, 0], ['L', 38.9, 4.5], ['L', 41.4, 0], ['L', 43.4, 0], ['L', 43.4, 10], ['L', 41.4, 10],
      ['L', 41.4, 3.5], ['L', 39.6, 7], ['L', 38.2, 7], ['L', 36.4, 3.5], ['L', 36.4, 10]]] }
  ];
  const NAME_W = 43.4;                 // the name's width in u (the "43.4" dimension)
  const DEPTH = [1.86, -1.38];         // the extrusion, back and up to the right, in u
  const ARC_STEPS = 14;                // a quarter arc's side faces are cut into 14 strips
  const CENTRES = [[6.6, 5], [6.6, 7], [18.8, 7], [29.8, 3], [29.8, 4]]; // centre marks on the bowls' arc centres
  // Per layout: u in px, the cap line's top-left, strokes, the hatch spacing, a centre mark's half size, the guide lines'
  // reach left and right of the name, the timeline shift, and which dimensions are drawn.
  const LETTERING = {
    desk: { u: 12.2, x: 70, y: 114, face: 1.12, outline: 1.6, hatch: 7, mark: 7, guide: [-30.2, 574.4], shift: 0, dimX: -16.2, dims: true },
    phone: { u: 6.1, x: 34, y: 91, face: 0.84, outline: 1.2, hatch: 5, mark: 4, guide: [-24.1, 292.2], shift: -0.05, dimX: -10.1, dims: false }
  };

  // A contour as a polyline of [x, y, normal-ready] points in px, keeping which segment each piece came from.
  function contourPieces(c, L) {
    const P = function (x, y) { return [L.x + x * L.u, L.y + y * L.u]; };
    const pieces = [];
    let cur = c[0];
    for (let i = 1; i <= c.length; i++) {
      const s = i < c.length ? c[i] : ['L', c[0][0], c[0][1]]; // the closing edge back to the start
      if (s[0] === 'L') { pieces.push({ arc: false, pts: [P(cur[0], cur[1]), P(s[1], s[2])] }); cur = [s[1], s[2]]; continue; }
      const pts = [];
      for (let k = 0; k <= ARC_STEPS; k++) {
        const a = (s[4] + (s[5] - s[4]) * k / ARC_STEPS) * Math.PI / 180;
        pts.push(P(s[1] + s[3] * Math.cos(a), s[2] + s[3] * Math.sin(a)));
      }
      pieces.push({ arc: true, pts: pts, seg: s });
      cur = [s[1] + s[3] * Math.cos(s[5] * Math.PI / 180), s[2] + s[3] * Math.sin(s[5] * Math.PI / 180)];
    }
    return pieces;
  }
  function signedArea(pieces) {
    let a = 0;
    pieces.forEach(function (p) { for (let i = 0; i + 1 < p.pts.length; i++) a += p.pts[i][0] * p.pts[i + 1][1] - p.pts[i + 1][0] * p.pts[i][1]; });
    return a / 2;
  }
  // The outline as SVG path data (arcs as arcs), in px.
  function glyphPath(g, L) {
    const P = function (x, y) { return f1(L.x + x * L.u) + ' ' + f1(L.y + y * L.u); };
    return g.contours.map(function (c) {
      let d = 'M' + P(c[0][0], c[0][1]);
      for (let i = 1; i < c.length; i++) {
        const s = c[i];
        if (s[0] === 'L') { d += ' L' + P(s[1], s[2]); continue; }
        const r = f1(s[3] * L.u), end = s[5] * Math.PI / 180;
        d += ' A' + r + ' ' + r + ' 0 0 ' + (s[5] > s[4] ? 1 : 0) + ' ' + P(s[1] + s[3] * Math.cos(end), s[2] + s[3] * Math.sin(end));
      }
      return d + ' Z';
    }).join(' ');
  }
  // The visible side faces of one glyph: every outline piece whose outward side faces back-and-up (towards the extrusion),
  // a quarter arc in strips, each run of visible strips one face. Faces whose front edge runs more across than up are
  // tops (lighter), the rest sides (darker, with a shade pattern).
  function glyphFaces(g, L, letter) {
    const dx = DEPTH[0] * L.u, dy = DEPTH[1] * L.u;
    const faces = [];
    g.contours.forEach(function (c, ci) {
      const pieces = contourPieces(c, L);
      const sign = (signedArea(pieces) > 0) === (ci === 0) ? 1 : -1;
      pieces.forEach(function (p) {
        let run = null;
        const flush = function () { if (run && run.length > 1) faces.push(run); run = null; };
        for (let i = 0; i + 1 < p.pts.length; i++) {
          const a = p.pts[i], b = p.pts[i + 1];
          const nx = (b[1] - a[1]) * sign, ny = -(b[0] - a[0]) * sign; // outward, away from the letter's material
          if (nx * dx + ny * dy > 0) { if (!run) run = [a]; run.push(b); } else flush();
        }
        flush();
      });
    });
    return faces.map(function (front) {
      const back = front.map(function (q) { return [q[0] + dx, q[1] + dy]; }).reverse();
      const cx = front[front.length - 1][0] - front[0][0], cy = front[front.length - 1][1] - front[0][1];
      let depth = 0;
      front.forEach(function (q) { depth += q[0] * dx + q[1] * dy; });
      return { letter: letter, top: Math.abs(cx) >= Math.abs(cy) - 1e-9, depth: depth / front.length, points: front.concat(back).map(pt).join(' ') };
    });
  }
  // The whole name: guide lines, side faces (farthest first, so nearer ones cover them), the fronts (fill, hatching,
  // the drawn outline), the corner extension lines, centre marks and dimensions. Returns { defs, body } to put in an SVG
  // whose user units are the sheet's px (desk) or the phone sheet's 366-wide units.
  function lettering(kind) {
    const L = LETTERING[kind], id = 'st-' + kind, t = function (s) { return sec(s + L.shift); };
    const u = L.u, x0 = L.x, y0 = L.y, base = y0 + 10 * u, right = x0 + NAME_W * u, dx = DEPTH[0] * u, dy = DEPTH[1] * u;
    const defs = '<pattern id="' + id + '-hatch" width="' + L.hatch + '" height="' + L.hatch + '" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
      '<path d="M0 0 V' + L.hatch + '" stroke="#9B7BFF" stroke-opacity=".5" stroke-width="1"/></pattern>' +
      '<pattern id="' + id + '-shade" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 2 H4" stroke="#F2EEFF" stroke-opacity=".10" stroke-width="1"/></pattern>';
    let s = '';
    const guide = function (y, op, at) {
      s += '<path class="st-ln" pathLength="1" d="M' + f1(x0 + L.guide[0]) + ' ' + f1(y) + ' H' + f1(x0 + L.guide[1]) + '" stroke="#5AB8FF" stroke-opacity="' + op +
        '" stroke-width="1" fill="none" style="animation-delay:' + t(at) + ';animation-duration:.5s"/>';
    };
    guide(base, '0.32', 1.45); guide(y0, '0.32', 1.51); guide(base + dy, '.18', 1.57);
    let faces = [];
    GLYPHS.forEach(function (g, i) { faces = faces.concat(glyphFaces(g, L, i)); });
    faces.sort(function (a, b) { return b.depth - a.depth; });
    faces.forEach(function (f) {
      const at = 'animation-delay:' + t(2.35 + 0.08 * f.letter);
      s += '<polygon class="st-fade" points="' + f.points + '" fill="' + (f.top ? '#2E2650' : '#1A1630') + '" stroke="#F2EEFF" stroke-opacity=".75" stroke-width="' + L.face +
        '" stroke-linejoin="round" style="' + at + '"/>';
      if (!f.top) s += '<polygon class="st-fade" points="' + f.points + '" fill="url(#' + id + '-shade)" style="' + at + '"/>';
    });
    GLYPHS.forEach(function (g, i) {
      const d = glyphPath(g, L);
      s += '<path class="st-fade" d="' + d + '" fill="#120F1C" fill-rule="evenodd" style="animation-delay:' + t(1.65) + '"/>' +
        '<path class="st-fade" d="' + d + '" fill="url(#' + id + '-hatch)" fill-rule="evenodd" style="animation-delay:' + t(2.65 + 0.06 * i) + '"/>' +
        '<path class="st-ln st-glow" pathLength="1" d="' + d + '" fill="none" stroke="#F2EEFF" stroke-width="' + L.outline + '" stroke-linejoin="miter" style="animation-delay:' +
        t(1.70 + 0.12 * i) + ';animation-duration:.5s"/>';
    });
    [[x0, base], [x0, y0], [right, y0], [right, base]].forEach(function (p) {
      s += '<path class="st-fade" d="M' + f1(p[0]) + ' ' + f1(p[1]) + ' l' + f1(1.6 * dx) + ' ' + f1(1.6 * dy) + '" stroke="#5AB8FF" stroke-opacity=".28" stroke-dasharray="5 2 1.5 2" style="animation-delay:' + t(2.75) + '"/>';
    });
    CENTRES.forEach(function (c) {
      const cx = x0 + c[0] * u, cy = y0 + c[1] * u, m = L.mark;
      s += '<path class="st-fade" d="M' + f1(cx - m) + ' ' + f1(cy) + ' H' + f1(cx + m) + ' M' + f1(cx) + ' ' + f1(cy - m) + ' V' + f1(cy + m) +
        '" stroke="#FF8A5C" stroke-opacity=".8" stroke-width="1" style="animation-delay:' + t(2.85) + '"/>';
    });
    // Cap height: a dimension down the left (desktop: with its "10").
    const hx = f1(x0 + L.dimX);
    s += '<g class="st-fade" style="animation-delay:' + t(2.95) + '" stroke="#8A7FB5" stroke-opacity=".75" fill="none"><path d="M' + hx + ' ' + f1(y0) + ' V' + base +
      ' M' + hx + ' ' + f1(y0) + ' l-3 7 M' + hx + ' ' + f1(y0) + ' l3 7 M' + hx + ' ' + base + ' l-3 -7 M' + hx + ' ' + base + ' l3 -7"/></g>';
    if (L.dims) {
      s += '<text class="st-fade st-dimtext" transform="translate(' + f1(x0 - 24.2) + ' ' + f1(y0 + 5 * u) + ') rotate(-90)" text-anchor="middle" style="animation-delay:' + t(2.95) + '">10</text>';
      // Depth: a short dimension off the M's lower right corner.
      const bx = right, by = base;
      s += '<g class="st-fade" style="animation-delay:' + t(3.0) + '" stroke="#8A7FB5" stroke-opacity=".75" fill="none"><path d="M' + f1(bx + 3) + ' ' + f1(by + 2) + ' L' + f1(bx + 18) + ' ' + f1(by + 13) +
        ' M' + f1(bx + dx + 3) + ' ' + f1(by + dy + 2) + ' L' + f1(bx + dx + 18) + ' ' + f1(by + dy + 13) + ' M' + f1(bx + 14) + ' ' + f1(by + 10) + ' L' + f1(bx + dx + 14) + ' ' + f1(by + dy + 10) + '"/></g>' +
        '<text class="st-fade st-dimtext" x="' + f1(bx + 33.3) + '" y="' + f1(by + 13.6) + '" style="animation-delay:' + t(3.0) + '">3</text>';
      // Width: across the top, its ends rising from the I's and the M's tops.
      const wy = y0 - 38.836, top = y0 - 44.836, mid = (x0 + right) / 2;
      s += '<g class="st-fade" style="animation-delay:' + t(3.05) + '" stroke="#8A7FB5" stroke-opacity=".6" fill="none"><path d="M' + f1(x0) + ' ' + f1(top) + ' V' + f1(y0 - 6) + ' M' + f1(right) + ' ' + f1(top) +
        ' V' + f1(y0 + dy - 6) + ' M' + f1(x0) + ' ' + f1(wy) + ' H' + f1(right) + '"/><path d="M' + f1(x0) + ' ' + f1(wy) + ' l7 -3 M' + f1(x0) + ' ' + f1(wy) + ' l7 3 M' + f1(right) + ' ' + f1(wy) +
        ' l-7 -3 M' + f1(right) + ' ' + f1(wy) + ' l-7 3"/></g><rect class="st-fade st-gap" x="' + f1(mid - 22) + '" y="' + f1(wy - 7) + '" width="44" height="14" style="animation-delay:' + t(3.05) + '"/>' +
        '<text class="st-fade st-dimtext" x="' + f1(mid) + '" y="' + f1(wy + 4) + '" text-anchor="middle" style="animation-delay:' + t(3.05) + '">' + NAME_W + '</text>';
    }
    return { defs: defs, body: s, box: { x: x0, y: y0, w: NAME_W * u, h: 10 * u } };
  }

  // ---------- the route line ----------
  const STATIONS = [['ce', 'CAP', 'CAPACITY ENG.', 'cap'], ['design', 'DES', 'DESIGN', 'des'], ['permit', 'PER', 'PERMITTING', 'per'],
    ['construction', 'CON', 'CONSTRUCTION', 'con'], ['activation', 'ACT', 'ACTIVATION', 'act']];
  const ROUTE = {
    desk: { x: 96, step: 124, y: 330, from: 60, to: 612, r: 18, ring: 27, code: 10, names: true, tick: [352, 360], shift: 0 },
    phone: { x: 50, step: 66.5, y: 206, from: 34, to: 332, r: 15, ring: 24, code: 9, names: false, tick: [225, 233], shift: 0 }
  };
  function route(kind) {
    const R = ROUTE[kind];
    // One group, so a narrow phone can move the whole route down (styles.css .st-route) and give the tagline its two lines.
    let s = '<g class="st-route"><path class="st-ln" pathLength="1" d="M' + R.from + ' ' + R.y + ' H' + R.to + '" stroke="#2C2545" stroke-width="14" stroke-linecap="round" fill="none" style="animation-delay:1.45s;animation-duration:.7s"/>' +
      '<path class="st-dashes" d="M' + R.from + ' ' + R.y + ' H' + R.to + '" stroke="#6E58C8" stroke-width="3" stroke-dasharray="2 10" stroke-linecap="round" fill="none" style="animation-delay:2.05s"/>';
    STATIONS.forEach(function (st, i) {
      const x = Math.round(R.x + R.step * i), at = sec(1.6 + 0.1 * i);
      s += '<circle class="st-fade" cx="' + (x + 3) + '" cy="' + (R.y - 2) + '" r="' + R.ring + '" fill="none" stroke="#8A7FB5" stroke-opacity=".22" style="animation-delay:' + at + '"/>' +
        '<g class="st-stn ms-' + st[3] + '" style="animation-delay:' + at + '"><circle cx="' + x + '" cy="' + R.y + '" r="' + R.r + '" fill="#120F1C" stroke-width="3"/>' +
        '<text x="' + x + '" y="' + (R.y + 4) + '" text-anchor="middle" font-size="' + R.code + '">' + st[1] + '</text></g>' +
        (R.names ? '<text class="st-fade st-stname" x="' + x + '" y="' + (R.y + 36) + '" text-anchor="middle" style="animation-delay:' + sec(1.7 + 0.1 * i) + '">' + st[2] + '</text>' : '') +
        '<path class="st-fade" d="M' + x + ' ' + R.tick[0] + ' V' + R.tick[1] + '" stroke="#8A7FB5" stroke-opacity=".5" stroke-dasharray="5 2 1.5 2" style="animation-delay:' + at + '"/>';
    });
    if (R.names) {
      const a = R.x, b = Math.round(R.x + R.step * 4), y = R.y + 64, mid = (a + b) / 2;
      s += '<g class="st-fade" style="animation-delay:2.00s" stroke="#8A7FB5" stroke-opacity=".6" fill="none"><path d="M' + a + ' ' + (y - 10) + ' V' + (y + 5) + ' M' + b + ' ' + (y - 10) + ' V' + (y + 5) +
        ' M' + a + ' ' + y + ' H' + b + '"/><path d="M' + a + ' ' + y + ' l7 -3 M' + a + ' ' + y + ' l7 3 M' + b + ' ' + y + ' l-7 -3 M' + b + ' ' + y + ' l-7 3"/></g>' +
        '<rect class="st-fade st-gap" x="' + (mid - 46) + '" y="' + (y - 7) + '" width="92" height="14" style="animation-delay:2.00s"/>' +
        '<text class="st-fade st-dimtext" x="' + mid + '" y="' + (y + 4) + '" text-anchor="middle" letter-spacing="1" style="animation-delay:2.00s">' + STATIONS.length + ' MILESTONES</text>';
    }
    return s + '</g>';
  }

  // ---------- the plant map ----------
  // Rebuild one path from startmap.js's offsets (tenths of a px) into the boards' absolute coordinates.
  function mapPath(enc) {
    let cx = 0, cy = 0;
    return enc.split('|').map(function (sub) {
      const closed = sub.charAt(sub.length - 1) === 'z';
      const n = (closed ? sub.slice(0, -1) : sub).split(' ').map(Number);
      let d = '', sx = 0, sy = 0;
      for (let i = 0; i + 1 < n.length; i += 2) {
        cx += n[i]; cy += n[i + 1];
        if (i === 0) { sx = cx; sy = cy; }
        d += (i === 0 ? 'M' : ' L') + f1(cx / 10) + ' ' + f1(cy / 10);
      }
      if (closed) { cx = sx; cy = sy; d += ' Z'; }
      return d;
    }).join(' ');
  }
  // The map as one SVG: 1120 x 740 on the desktop sheet; on a phone the 366 x 820 drawing covers the sheet (sliced).
  function map(kind) {
    const m = MAP[kind];
    return '<svg class="st-map" data-test="start-map" viewBox="0 0 ' + m.w + ' ' + m.h + '" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><g opacity=".68">' +
      m.els.map(function (e) {
        const st = MAP.styles[e[0]];
        return '<path class="' + st[0] + '"' + (st[0] === 'mp' ? ' pathLength="1"' : '') + ' d="' + mapPath(e[2]) + '" fill="' + st[1] + '" stroke="' + st[2] + '" stroke-opacity="' + st[3] +
          '" stroke-width="' + st[4] + '" style="animation-delay:' + (e[1] / 10).toFixed(2) + 's"/>';
      }).join('') + '</g></svg>';
  }
  // When each neighbourhood starts drawing (s), from the data: for the unit test and the docs.
  function mapStarts(kind) {
    const starts = [];
    MAP[kind].els.forEach(function (e) { const s = e[1] / 10; if (!starts.some(function (x) { return Math.abs(s - x) < MAP_STEP_S / 2; })) starts.push(s); });
    return starts.sort(function (a, b) { return a - b; });
  }

  // ---------- the sheet's drafted lines ----------
  // One drafted line: its ends overshoot or stop short by a seeded amount, it sits a little off level, with its own
  // pressure. Drawn in by the intro (st-ln) from its delay.
  function draftLine(r, x1, y1, x2, y2, o) {
    const horiz = Math.abs(y2 - y1) < Math.abs(x2 - x1);
    const ux = horiz ? Math.sign(x2 - x1) : 0, uy = horiz ? 0 : Math.sign(y2 - y1);
    const a = r(-3, 8), b = r(-3, 8), tilt = r(-0.6, 0.6);
    const sx = x1 - ux * a + (horiz ? 0 : r(-0.5, 0.5)), sy = y1 - uy * a + (horiz ? r(-0.3, 0.3) : 0);
    const ex = x2 + ux * b + (horiz ? 0 : tilt), ey = y2 + uy * b + (horiz ? tilt : 0);
    return '<path class="st-ln" pathLength="1" d="M' + f1(sx) + ' ' + f1(sy) + ' L' + f1(ex) + ' ' + f1(ey) + '" stroke="' + o.color + '" stroke-width="' + o.width +
      '" stroke-opacity="' + r(0.85, 1).toFixed(2) + '" fill="none" style="animation-delay:' + sec(o.delay) + (o.dur ? ';animation-duration:' + o.dur : '') + '"/>';
  }
  // A box drawn as four lines, clockwise from the top, each starting a little after the last; and, if asked, a faint pencil
  // line just above its top edge.
  function boxLines(id, b, o) {
    const r = SH.stream('start:' + id);
    let s = draftLine(r, b.x, b.y, b.x + b.w, b.y, { color: o.color, width: o.width, delay: o.delay }) +
      draftLine(r, b.x + b.w, b.y, b.x + b.w, b.y + b.h, { color: o.color, width: o.width, delay: o.delay + 0.08 }) +
      draftLine(r, b.x + b.w, b.y + b.h, b.x, b.y + b.h, { color: o.color, width: o.width, delay: o.delay + 0.16 }) +
      draftLine(r, b.x, b.y + b.h, b.x, b.y, { color: o.color, width: o.width, delay: o.delay + 0.24 });
    if (o.pencil) {
      const from = b.x + r(24, 36), len = Math.min(b.w - 40, r(0.45, 0.8) * b.w);
      s += '<path class="st-ln" pathLength="1" d="M' + f1(from) + ' ' + f1(b.y - 6.2) + ' L' + f1(from + len) + ' ' + f1(b.y - 6.2) + '" stroke="#8A7FB5" stroke-width="1" stroke-opacity="0.35" fill="none" style="animation-delay:' +
        sec(o.delay + 0.3) + '"/>';
    }
    return s;
  }
  function regMark(x, y) {
    return '<g class="st-fade" style="animation-delay:1.10s" stroke="#8A7FB5" stroke-opacity=".6" fill="none"><circle cx="' + x + '" cy="' + y + '" r="5"/><path d="M' + (x - 10) + ' ' + y + ' H' + (x + 10) +
      ' M' + x + ' ' + (y - 10) + ' V' + (y + 10) + '"/></g>';
  }
  // The sheet's border (an outer and an inner frame, both drawn in) and registration marks in its corners, for a w x h sheet.
  // A phone's top right corner holds the Menu button instead of a mark (18.0).
  function sheetFrame(kind, w, h) {
    const desk = kind === 'desk', outer = desk ? 12 : 8, inner = desk ? 20 : 13, mark = desk ? 36 : 26;
    return boxLines(kind + ':outer', { x: outer, y: outer, w: w - 2 * outer, h: h - 2 * outer }, { color: '#6E58C8', width: desk ? 2.2 : 1.8, delay: 0.95, pencil: true }) +
      boxLines(kind + ':inner', { x: inner, y: inner, w: w - 2 * inner, h: h - 2 * inner }, { color: '#5A4C93', width: desk ? 1 : 0.9, delay: 1.05 }) +
      regMark(mark, mark) + (desk ? regMark(w - mark, mark) : '') + regMark(mark, h - mark) + regMark(w - mark, h - mark);
  }
  // What lies on the sheet under the panels' text, for boxes measured by ui.js (px on the sheet): faint construction lines
  // (spec.cross: { y, from, to, xs, top, bottom }), a backing behind each box that keeps the plant map out from behind text
  // (spec.backs), and each panel's drafted frame (spec.panels: { id, x, y, w, h, main, pencil, delay, dividers }).
  function panelLines(kind, spec) {
    const desk = kind === 'desk';
    let s = '';
    if (spec.cross) {
      const c = spec.cross;
      s += '<path class="st-ln" pathLength="1" d="M' + f1(c.from) + ' ' + f1(c.y) + ' L' + f1(c.to) + ' ' + f1(c.y) +
        '" stroke="#5AB8FF" stroke-opacity=".16" stroke-width="1" fill="none" style="animation-delay:1.05s;animation-duration:.8s"/>';
      c.xs.forEach(function (x) {
        s += '<path class="st-ln" pathLength="1" d="M' + f1(x) + ' ' + f1(c.top) + ' L' + f1(x) + ' ' + f1(c.bottom) +
          '" stroke="#5AB8FF" stroke-opacity=".16" stroke-width="1" fill="none" style="animation-delay:1.10s;animation-duration:.8s"/>';
      });
    }
    (spec.backs || []).forEach(function (b) {
      s += '<rect class="st-fade st-back" x="' + f1(b.x) + '" y="' + f1(b.y) + '" width="' + f1(b.w) + '" height="' + f1(b.h) + '" style="animation-delay:1.30s"/>';
    });
    (spec.panels || []).forEach(function (p) {
      s += boxLines(kind + ':' + p.id, p, { color: p.main ? '#6E58C8' : '#5A4C93', width: p.main ? (desk ? 1.8 : 1.6) : 1.4, delay: p.delay, pencil: p.pencil });
      (p.dividers || []).forEach(function (x, i) {
        s += '<path class="st-ln" pathLength="1" d="M' + f1(x) + ' ' + f1(p.y) + ' L' + f1(x) + ' ' + f1(p.y + p.h) + '" stroke="#3A3260" stroke-width="1" stroke-opacity="0.90" fill="none" style="animation-delay:' +
          sec(p.delay + 0.15 + 0.05 * i) + '"/>';
      });
    });
    return s;
  }

  // ---------- panel models ----------
  const NT = ST.NOT_TRACKED;
  const usable = function (v) { return typeof v === 'number' && isFinite(v); };
  const en = function (n) { return Number(n).toLocaleString('en-US'); };
  // The Saved run panel from a save's summary (save.js summarize) or the same fields of the live run.
  function savedModel(sum) {
    return { heading: sum.month + ' · Week ' + sum.weekOfMonth, year: sum.year, seed: sum.seed,
      status: sum.runComplete ? 'Year complete' : sum.phase === 'opening' ? 'Opening pick' : 'Paused' };
  }
  // The Last run panel: the most recently played Finished or Abandoned game in the history (entries as history.js keeps
  // them), or null. Raw passings against the year's goal, a stamp, months met, issues and Follow Ups; a value the game
  // could not count (older saves) is NT, and the panel says "Not tracked".
  function lastRun(entries, fmt) {
    fmt = fmt || en;
    const ended = (entries || []).filter(function (e) { return e && (e.status === 'finished' || e.status === 'abandoned'); });
    if (!ended.length) return null;
    const e = ended.slice().sort(function (a, b) { return a.lastPlayed < b.lastPlayed ? 1 : a.lastPlayed > b.lastPlayed ? -1 : 0; })[0];
    const st = e.stats || {}, d = st.delivery || {};
    const raw = usable(d.yearRaw) ? d.yearRaw : null, goal = usable(d.yearTarget) ? d.yearTarget : null;
    let stamp;
    if (e.status === 'abandoned') stamp = { kind: 'abandoned', text: 'ABANDONED' };
    else if (raw !== null && goal !== null) stamp = raw >= goal ? { kind: 'passed', text: 'PASSED BY ' + fmt(raw - goal) } : { kind: 'missed', text: 'MISSED BY ' + fmt(goal - raw) };
    else stamp = { kind: 'abandoned', text: 'FINISHED' };
    return { id: e.id, seed: e.seed, year: e.year || 1, status: e.status, raw: raw, goal: goal,
      share: raw !== null && goal ? Math.max(0, Math.min(1, raw / goal)) : 0, stamp: stamp,
      monthsMet: usable(d.monthsMet) ? d.monthsMet : NT, months: Array.isArray(d.met) ? d.met.length : 12,
      issues: st.issues && usable(st.issues.count) ? st.issues.count : NT,
      followUps: st.clicks && st.clicks !== NT && usable(st.clicks.total) ? st.clicks.total : NT };
  }

  return { INTRO_MS: INTRO_MS, MAP_CYCLE_S: MAP_CYCLE_S, MAP_STEP_S: MAP_STEP_S, MAP_AREAS: MAP_AREAS, SIZE: SIZE, NOT_TRACKED: NT,
    GLYPHS: GLYPHS, LETTERING: LETTERING, STATIONS: STATIONS, ROUTE: ROUTE,
    lettering: lettering, route: route, map: map, mapPath: mapPath, mapStarts: mapStarts, sheetFrame: sheetFrame, panelLines: panelLines, savedModel: savedModel, lastRun: lastRun };
});
