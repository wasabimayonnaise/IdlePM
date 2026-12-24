// Idle PM - the robot helpers (Build 22; design/hold-and-robots.md, section 4): one robot per milestone, a look per Job, and
// where on its tile a robot can be. Pure functions: no DOM, no game state changes; ui.js places the drawings and moves them.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.robots = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- the drawings (46 x 46; the feet stand at y 37.5) ----------
  const SIZE = 46, INK = '#15101f';
  const eyes = function (d, c, w) { return '<path d="' + d + '" stroke="' + c + '" stroke-width="' + (w || 1.7) + '" fill="none"/>'; };
  const eye = function (x, c) { return '<rect x="' + x + '" y="11.5" width="3.6" height="5" rx="1" fill="' + c + '"/>'; };
  // [the eyes, which blink; the mouth]
  const FACES = {
    plain: function (c) { return [eye(14, c) + eye(22.4, c), 'M18 17.2h4']; },
    happy: function (c) { return [eyes('M13.5 15l2.3-3 2.3 3M21.9 15l2.3-3 2.3 3', c), 'M17.5 16.4l1.2 1.2h2.6l1.2-1.2']; },
    wink: function (c) { return [eye(14, c) + eyes('M22 14h4.2', c), 'M18.5 17.4h3l1-1']; },
    sleepy: function (c) { return [eyes('M13.7 13.8h4.2M22.1 13.8h4.2', c) + eyes('M14.5 15.5h2.6M22.9 15.5h2.6', c, 1), 'M19.2 17.3h1.6']; },
    determined: function (c) { return ['<path d="M13.6 11.2l4.4 1.8v3h-4.4zM26.4 11.2L22 13v3h4.4z" fill="' + c + '"/>', 'M17.8 17.6h4.4']; }
  };
  const ON_HEAD = {
    headphones: '<path d="M6.5 11h3v7h-3zM30.5 11h3v7h-3z" fill="#f1ecff"/>',
    flower: '<path d="M25.5 4.5h2.2V2.3h2.2v2.2h2.2v2.2h-2.2v2.2h-2.2V6.7h-2.2z" fill="#fff"/><rect x="27.7" y="4.5" width="2.2" height="2.2" fill="#ffd24a" stroke="none"/>'
  };
  const ON_NECK = {
    scarf: '<path d="M12.5 21.5h15v2.6h-15z" fill="#ff5c7a"/><path class="bot-below" d="M14 24h3v5h-3z" fill="#ff5c7a"/>',
    bow: '<path d="M16 21.5l4 1.8 4-1.8v4l-4-1.8-4 1.8z" fill="#ffd24a"/>'
  };
  const LAMP = '<path d="M9 7.5h22" stroke="#6a5a2a" stroke-width="2.2"/><path d="M17 4.8h6v5h-6z" fill="#fff6b0"/><path d="M31.5 1.5L23.5 6v2.5l8 4z" fill="#fff6b0" opacity=".28" stroke="none"/>';
  const HARNESS = '<path d="M15 22l5 5 5-5M20 27v4M13 27.5h14" stroke="#ff6a3d" stroke-width="1.9" fill="none"/><circle cx="20" cy="27" r="1.7" fill="#fff"/>';
  // shades: the milestone's colour, lighter, deeper; dark: the body; mast: behind the head; hat, chest, tool; spark: the hit's.
  const BOTS = {
    ce: { name: 'Tally', shades: ['#5ab8ff', '#a4dcff', '#3a8df0'], dark: '#2b6da6',
      mast: '<path d="M20 6V1.5" stroke-width="1.6" stroke="#5ab8ff"/><circle cx="20" cy="1.5" r="2" fill="#fff"/>',
      chest: '<path d="M15.5 29v-2.5M18.5 29v-4.5M21.5 29v-3M24.5 29v-5.5" stroke="#bfe4ff" stroke-width="1.7"/>',
      tool: '<path d="M35 29l4.5 4" stroke="#fff" stroke-width="1.8"/><circle cx="36" cy="30" r="2" fill="#5ab8ff"/>' },
    design: { name: 'Dot', shades: ['#b6ea5f', '#dcffa0', '#7fcf4a'], dark: '#5f8a2a',
      hat: '<path d="M9 6.5L27 6.5 9 -4z" fill="#e6ffc0"/><path d="M12 4.5h7.5L12 0z" fill="' + INK + '" stroke="none"/>',
      chest: '<path d="M14 27h12M17 27v2M20 27v2M23 27v2" stroke="#e6ffc0" fill="none"/>',
      tool: '<path d="M34 26.5l3-2 4 6.5 0 3-3-1z" fill="#ffd24a"/><path d="M38 33l3 1-.2-2.6z" fill="#fff" stroke-width=".6"/>' },
    permit: { name: 'Stamp', shades: ['#ff8fc4', '#ffc2e0', '#f0639f'], dark: '#a1457a',
      hat: '<path d="M7 9h26l3 2.5H6z" fill="#ffd6ea"/><path d="M11 6h18v3H11z" fill="#d1609c"/>',
      chest: '<path d="M16 24.5h8v5h-8z" fill="#fff"/><path d="M17.5 26.5h5M17.5 28h3" stroke="#a1457a" stroke-width=".9"/>',
      tool: '<path d="M35 25.5h4v4h-4z" fill="#ffd6ea"/><path d="M32.5 29.5h9V33h-9z" fill="#d1609c"/>' },
    construction: { name: 'Rivet', shades: ['#ffb04d', '#ffd08c', '#ff8a3a'], dark: '#9c5c1c',
      hat: '<path d="M10 7.5C10 -2 30 -2 30 7.5z" fill="#ffe04a"/><path d="M6.5 7h27v2.5h-27z" fill="#ffe04a"/><path d="M18.5 .5h3V7h-3z" fill="#fff3b0"/>',
      chest: '<path d="M11.5 24.5l5 6M28.5 24.5l-5 6" stroke="#ffe04a" stroke-width="2"/>',
      tool: '<path d="M35 31l3.5-7" stroke="#e9d3b0" stroke-width="2"/><path d="M36 30h7v4h-7z" fill="#cfc6e6"/>' },
    activation: { name: 'Blink', shades: ['#36efc0', '#a2ffe6', '#1fc7b0'], dark: '#1b8069', eye: '#d8fff4', spark: '#fff',
      mast: '<path d="M20 6V3" stroke="#36efc0" stroke-width="2"/><path class="bot-bulb" d="M16 -1l2-3h4l2 3-1.5 4h-5z"/>',
      chest: '<path d="M21 23.5l-3.5 3.5h3l-1.5 3 4-4h-3z" fill="#fff" stroke="none"/>',
      tool: '<path d="M34 27.5h5v4h-5z" fill="#d8fff4"/><path d="M35.5 31.5v2.5M37.7 31.5v2.5" stroke="#fff" stroke-width="1.2"/>' }
  };
  // The drawing of a milestone's robot with a Job's look (see look). behind: only what shows over an edge (peeking).
  function svg(stage, look, behind) {
    const b = BOTS[stage], c = b.shades[look.shade], face = FACES[look.face](b.eye || '#fff');
    const legs = '<path class="bot-leg a" d="M14.5 30h3v5h1.5v2.5h-5.5V35h1z" fill="' + b.dark + '"/><path class="bot-leg b" d="M22.5 30h3v5h1.5v2.5h-5.5V35h1z" fill="' + b.dark + '"/>';
    const low = behind ? '<path d="M13 22h14l2 2.5H11z" fill="' + b.dark + '"/><path d="M8 22.5h4V26H8z" fill="' + c + '"/>'
      : legs + '<path d="M13 22h14l2 2v7H11v-7z" fill="' + b.dark + '"/>' + (look.gear === 'harness' ? HARNESS : b.chest) +
        '<path d="M12 25l-4 3v3" fill="none" stroke="' + INK + '" stroke-width="4"/><path d="M12 25l-4 3v3" fill="none" stroke="' + c + '" stroke-width="2.2"/>';
    const head = '<g class="bot-head">' + (b.mast || '') + '<path d="M11 6h18l3 3v10l-3 3H11l-3-3V9z" fill="' + c + '"/><path d="M12.5 9h15l1.5 1.5v7L27.5 19h-15L11 17.5v-7z" fill="' + INK + '" stroke="none"/>' +
      '<g class="bot-eyes" stroke="none">' + face[0] + '</g><path d="' + face[1] + '" stroke="' + (b.eye || '#fff') + '" stroke-width="1.2" fill="none"/>' + (b.hat || '') + (look.gear === 'headlamp' ? LAMP : '') + (ON_HEAD[look.extra] || '') + '</g>';
    const arm = '<g class="bot-arm"><path d="M29 25l7 5" stroke="' + INK + '" stroke-width="4.2" fill="none"/><path d="M29 25l7 5" stroke="' + c + '" stroke-width="2.4" fill="none"/>' + b.tool + '</g>';
    return '<svg class="bot" viewBox="0 0 46 46" aria-hidden="true" focusable="false"><g stroke="' + INK + '" stroke-width="1.2" stroke-linejoin="round">' + low + head + (behind ? '' : ON_NECK[look.extra] || '') + arm + '</g>' +
      '<path class="bot-spark" d="M34 33l-3-3M37 31.5V28M40.5 33l3-3" stroke="' + (b.spark || c) + '" stroke-width="1.6" fill="none"/></svg>';
  }

  // ---------- a Job's look ----------
  // From the Job alone, so its robot looks the same in every milestone. Gear needs `lines`: the Job's lines, given only once
  // Design has found them.
  function mix(x) { x = Math.imul(x ^ x >>> 15, 0x85ebca6b); x = Math.imul(x ^ x >>> 13, 0xc2b2ae35); return (x ^ x >>> 16) >>> 0; }
  function numberOf(id) { return Number(String(id).replace(/\D/g, '')) || 1; }
  function look(id, passings, lines, bigJob) {
    const n = numberOf(id), h = mix(n * 7919 + 13);
    return { shade: h % 3, face: passings > bigJob ? 'determined' : ['plain', 'happy', 'wink', 'sleepy', 'happy'][(h >>> 4) % 5], extra: ['none', 'scarf', 'bow', 'headphones', 'flower', 'none'][(h >>> 9) % 6],
      gear: !lines || !lines.length ? 'none' : lines.some(function (l) { return l !== 'aerial'; }) ? 'headlamp' : n % 2 ? 'harness' : 'none' };
  }

  // ---------- where it can be ----------
  // The room a robot takes in its own 46 px box, drawn at rest or mid-swing: head and body, legs, the tool with its whole swing,
  // the headlamp or flower any Job's robot may wear, and what its milestone puts on its head (HATS). Everything it draws is inside
  // these boxes (the browser flow robot-outline measures the drawings).
  const HEAD = [5, 5, 35, 22], BODY = [5, 21, 31, 34], LEGS = [12, 30, 29, 39], TOOL = [27, 9, 47, 36], HANDS = [6, 21, 31, 28], GEAR = [8, 0, 34, 6];
  const HATS = { ce: [16, -3, 24, 6], design: [6, -6, 29, 7], permit: [4, 4, 36, 13], construction: [5, -2, 35, 10], activation: [13, -6, 27, 6] };
  const FLIP = {
    in: function (r) { return [SIZE - r[2], r[1], SIZE - r[0], r[3]]; },
    wall: function (r) { return [SIZE - r[3], r[0], SIZE - r[1], r[2]]; },
    'wall-left': function (r) { return [r[1], SIZE - r[2], r[3], SIZE - r[0]]; },
    under: function (r) { return [SIZE - r[2], SIZE - r[3], SIZE - r[0], SIZE - r[1]]; }
  };
  // What a milestone's robot at x, y (its box's corner, from the tile's) covers.
  function covers(at, x, y, stage) {
    return [HATS[stage], GEAR, HEAD, TOOL].concat(at === 'peek' ? [HANDS] : [BODY, LEGS]).map(function (r) { const t = (FLIP[at] || function (q) { return q; })(r); return [t[0] + x, t[1] + y, t[2] + x, t[3] + y]; });
  }
  function hits(a, b) { return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]; }
  // Every place on a tile where its robot fits: [{ at, places: [[x, y], ...], spare (only if nothing else will do) }]. No part of it
  // may touch a box in text or go past the room round the tile. t: { stage, w, h (the tile), phone, first, last (the last working
  // tile, with an open slot below), special, one (at most one housing known), ground (y of the drawing's ground line, or null), foot
  // (y where the words at the tile's foot begin), text (every text in reach, on this tile and round it, and the tile's buttons),
  // drawing (the middle of the drawing, which the ground line's robot keeps clear of), left, right, up (px free beside and above the tile) }.
  function spots(t) {
    const out = [], across = [], down = [];
    for (let x = 0; x <= t.w - SIZE; x += 2) across.push(x);
    for (let y = Math.round(t.h * 0.18); y <= t.h - SIZE + 4; y += 2) down.push(y);
    const fits = function (at, p, also) {
      return covers(at, p[0], p[1], t.stage).every(function (r) { return r[0] >= -t.left && r[2] <= t.w + t.right && r[1] >= -t.up && !t.text.concat(also || []).some(function (k) { return hits(r, k); }); });
    };
    // rows: the places to try, the best first: only the first of them that has room anywhere counts.
    const add = function (at, rows, also, spare) {
      const places = rows.reduce(function (a, r) { return a.length ? a : r.filter(function (p) { return fits(at, p, also); }); }, []);
      if (places.length) out.push(Object.assign({ at: at, places: places }, spare ? { spare: true } : {}));
    };
    const row = function (y) { return across.map(function (x) { return [x, y]; }); }, col = function (x) { return down.map(function (y) { return [x, y]; }); };
    if (!t.special && t.one && t.ground !== null) add('in', [row(t.ground - 34), row(t.ground - 32)], t.drawing);
    // A phone's column scrolls: nothing may stand out above its first tile, so there it sits a little lower if its hat needs it.
    add('sit', t.phone ? [row(-6), row(-4), row(-2)] : [row(-20)]);
    if (!(t.phone && t.first)) add('peek', [row((t.phone ? -23 : -24) - (t.special ? 4 : 0))]); // a phone's tiles stand 1px closer, a Special Job's 4px further apart
    if (!t.phone) {
      // Feet on the tile's side; a tall hat moves it in, a few px, so that it ends before the next column's tiles.
      const side = [0, 2, 4, 6, 8, 10];
      add('wall', side.map(function (d) { return col(t.w - 13 - d); }));
      if (t.stage === 'ce') add('wall-left', side.map(function (d) { return col(d - 32); }));
      if (t.first) add('top', [row(-35)]);
      if (t.last) add('under', [row(t.h - 9)]);
    }
    // Narrow tiles can be full of words at the top and the foot: then it stands in front of the
    // drawing or the work bar, wherever on the tile it has room, the nearest to the ground line first.
    const high = []; for (let y = 0; y <= t.h - 40; y += 2) high.push(y);
    high.sort(function (a, b) { return Math.abs(a - t.ground + 34) - Math.abs(b - t.ground + 34); });
    if (t.ground !== null && !out.some(function (o) { return o.at === 'in'; })) add('in', [t.ground - 34, t.ground - 30, t.foot - 40].concat(high).map(row), null, true);
    return out;
  }
  function family(at) { return at === 'wall-left' ? 'wall' : at; }
  // The spots of one milestone's robots, top tile first: [{ at, x, y }] or null where a tile has none. list: null for a tile
  // without a robot, else { id (the Job's), t (as in spots), was (its spot now, or undefined) }. A robot stays where it is while
  // that fits; two neighbours never have the same spot as long as there is a way; the rest comes from the Job and the milestone.
  const SAME = 1000, SPARE = 100, MOVE = 10;
  function column(list) {
    const rows = list.map(function (o) {
      if (!o) return [{ cost: 0 }];
      const h = mix(numberOf(o.id) * 31 + o.t.stage.length * 1709 + o.t.stage.charCodeAt(0) * 7), all = spots(o.t), n = all.length;
      return all.map(function (s, i) {
        const kept = !!o.was && o.was.at === s.at, p = !kept ? s.places[(h >>> 8) % s.places.length]
          : s.places.reduce(function (a, q) { return Math.abs(q[0] - o.was.x) + Math.abs(q[1] - o.was.y) < Math.abs(a[0] - o.was.x) + Math.abs(a[1] - o.was.y) ? q : a; });
        return { spot: { at: s.at, x: p[0], y: p[1] }, family: s.at === 'wall-left' ? 'wall' : s.at, cost: (s.spare ? SPARE : 0) + (o.was && !kept ? MOVE : 0) + ((i + h) % n) / n };
      }).concat(n ? [] : [{ cost: 0 }]);
    });
    // The cheapest way down the column: best holds, for each choice on this tile, the cost up to here and the choices made.
    let best = [{ cost: 0, way: [] }];
    rows.forEach(function (row) {
      best = row.map(function (c) {
        return best.reduce(function (a, b) {
          const last = b.way[b.way.length - 1], cost = b.cost + c.cost + (last && c.family && last.family === c.family ? SAME : 0);
          return !a || cost < a.cost ? { cost: cost, way: b.way.concat(c) } : a;
        }, null);
      });
    });
    return best.reduce(function (a, b) { return b.cost < a.cost ? b : a; }).way.map(function (c) { return c.spot || null; });
  }

  return { SIZE: SIZE, BOTS: BOTS, nameOf: function (stage) { return BOTS[stage].name; }, svg: svg, look: look, covers: covers, hits: hits, spots: spots, column: column };
});
