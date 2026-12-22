// Idle PM - how a Rework moves over the board (19.0 step 5): it drifts in straight lines, turns on each hit and dashes away
// after every 4th. Numbers in, numbers out: no DOM, no game state. The rules (hits, countdown) are the engine's, and chance
// here is the page's own (rand is Math.random), so nothing a Rework does on screen can change a run or its seeded streams.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.rework = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const DRIFT = 270, DRIFT_PHONE = 170; // px a second
  const FLAT = 40; // an area with less room than this up and down: it only drifts sideways
  const DASH_EVERY = 4, DASH_MS = 320, TURN = 0.9; // hits between dashes; a dash's time; the most it turns on a hit (radians)

  // How far a body reaches from the top left corner of its sheet, turned by deg around the sheet's middle.
  // boxes: [{ l, t, r, b }], the sheet first, then the skull and hands, all measured from that corner.
  function extents(boxes, deg) {
    const s = boxes[0], cx = (s.l + s.r) / 2, cy = (s.t + s.b) / 2, a = deg * Math.PI / 180, c = Math.cos(a), n = Math.sin(a);
    const e = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
    boxes.forEach(function (x) {
      [[x.l, x.t], [x.r, x.t], [x.l, x.b], [x.r, x.b]].forEach(function (p) {
        const px = cx + (p[0] - cx) * c - (p[1] - cy) * n, py = cy + (p[0] - cx) * n + (p[1] - cy) * c;
        e.l = Math.min(e.l, px); e.r = Math.max(e.r, px); e.t = Math.min(e.t, py); e.b = Math.max(e.b, py);
      });
    });
    return e;
  }
  // Where the sheet's corner may be so that the whole body stays inside an area. Too small an area: its middle.
  function range(area, ext) {
    const r = { l: area.l - ext.l, r: area.r - ext.r, t: area.t - ext.t, b: area.b - ext.b };
    if (r.r < r.l) r.l = r.r = (r.l + r.r) / 2;
    if (r.b < r.t) r.t = r.b = (r.t + r.b) / 2;
    return r;
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // One Rework on its way: { x, y, dashing(), step(ms, range, speed), hit(hits, range, speed), keep(range) }.
  function create(rng, rand) {
    let a = (rand() < 0.5 ? 0 : Math.PI) + (rand() * 0.6 + 0.3) * (rand() < 0.5 ? 1 : -1), dash = null;
    const m = { x: (rng.l + rng.r) / 2, y: (rng.t + rng.b) / 2, dashing: function () { return !!dash; } };
    // The area changed (a scroll, another window size): back inside it at once.
    m.keep = function (r) {
      m.x = clamp(m.x, r.l, r.r); m.y = clamp(m.y, r.t, r.b);
      if (dash) { dash.x0 = clamp(dash.x0, r.l, r.r); dash.y0 = clamp(dash.y0, r.t, r.b); dash.x = clamp(dash.x, r.l, r.r); dash.y = clamp(dash.y, r.t, r.b); }
    };
    m.step = function (ms, r, speed) {
      if (dash) {
        dash.ms += ms;
        const k = Math.min(1, dash.ms / DASH_MS), e = 1 - Math.pow(1 - k, 3);
        m.x = dash.x0 + (dash.x - dash.x0) * e; m.y = dash.y0 + (dash.y - dash.y0) * e;
        if (k >= 1) dash = null;
      } else {
        const flat = r.b - r.t < FLAT;
        m.x += (flat ? (Math.cos(a) < 0 ? -1 : 1) : Math.cos(a)) * speed * ms / 1000;
        if (!flat) m.y += Math.sin(a) * speed * ms / 1000;
        if (m.x <= r.l || m.x >= r.r) a = Math.atan2(Math.sin(a), (m.x <= r.l ? 1 : -1) * Math.abs(Math.cos(a)));
        if (!flat && (m.y <= r.t || m.y >= r.b)) a = Math.atan2((m.y <= r.t ? 1 : -1) * Math.abs(Math.sin(a)), Math.cos(a));
      }
      m.keep(r);
    };
    // After a hit (hits: how many it has taken): it turns, and after every 4th it dashes to the farthest of a dozen places.
    m.hit = function (hits, r) {
      a += r.b - r.t < FLAT ? (rand() < 0.5 ? Math.PI : 0) : (rand() * 2 - 1) * TURN;
      if (hits % DASH_EVERY) return false;
      let best = -1; dash = { ms: 0, x0: m.x, y0: m.y, x: m.x, y: m.y };
      for (let i = 0; i < 12; i++) {
        const x = r.l + rand() * (r.r - r.l), y = r.t + rand() * (r.b - r.t), d = Math.hypot(x - m.x, y - m.y);
        if (d > best) { best = d; dash.x = x; dash.y = y; }
      }
      return true;
    };
    return m;
  }
  return { create: create, extents: extents, range: range, DRIFT: DRIFT, DRIFT_PHONE: DRIFT_PHONE, DASH_EVERY: DASH_EVERY, DASH_MS: DASH_MS };
});
