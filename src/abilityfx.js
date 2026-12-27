// Idle PM - the abilities' effects (24.0; design/big-abilities.md): one full-board scene per ability, drawn like the game's
// drafted sheet. Pictures only: nothing here changes a rule, and nothing is read out (aria-hidden, inert). Layers, back to
// front: a dimmed sheet, copies of the tiles that move, robots, then one canvas for lines, light and lettering. Math.random
// only places things on screen; the game's seeded streams are never used. At most one flash of light per effect, and
// nothing flickers.
// The page (ui.js) says what happened and where things are, and holds the week still from start to over. While an effect
// plays, this file takes every press on the page: before SKIP_MS it does nothing, after that it ends the effect, and
// either way it never reaches the board, a button or a popup.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.abilityfx = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SKIP_MS = 500; // a press ends the effect once it has played this long
  const TAU = Math.PI * 2, MONO = '"Space Mono", monospace', DISPLAY = '"Space Grotesk", sans-serif';
  const HUE = { ce: '#5AB8FF', design: '#B8E86A', permit: '#FF8FC0', construction: '#FFB547', activation: '#39F2C3' };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), part = (t, from, ms) => clamp((t - from) / ms, 0, 1);
  const out = p => 1 - Math.pow(1 - p, 3), back = p => 1 + 2.7 * Math.pow(p - 1, 3) + 1.7 * Math.pow(p - 1, 2), mix = (a, b, p) => a + (b - a) * p;
  const rnd = (a, b) => a + Math.random() * (b - a), mid = r => [r.left + r.width / 2, r.top + r.height / 2];
  const LENGTH = { 'forecast': 2500, 'node-split': 2500, 'reroute': 2700, 'redesign': 2600, 'pre-submittal-meeting': 2700, 'blanket-permit': 2900, 'spare-crew': 2700,
    'night-shift': 3000, 'emergency-locate': 2500, 're-splice': 2700, 'launch-party': 3200, 'escalate': 2600, 'second-look': 2700, 'fast-resubmit': 2800, 'rollback': 2700 };

  // o: { robot(n) (its drawing), sparks, shake, flash (specialfx.js), start(ms) and over(): the week stands still between them }
  function create(o) {
    let root = null, raf = 0, hush = [], press = false, fingers = () => {};
    const later = (ms, f) => hush.push(setTimeout(f, ms));
    function clear() {
      cancelAnimationFrame(raf); hush.forEach(clearTimeout); hush = [];
      const was = root; if (root) root.remove(); root = null; document.body.classList.remove('abx-popup-on');
      const bd = document.getElementById('board'); if (bd.getAnimations) bd.getAnimations().forEach(a => { if (a.id === 'abx-rewind') a.cancel(); });
      const s = document.getElementById('abx-hide'); if (s) s.remove();
      if (was) { if (!press) fingers(false); o.over(); }
    }
    const div = (cls, css, html) => { const e = document.createElement('div'); e.className = cls; e.style.cssText = css || ''; if (html) e.innerHTML = html; return e; };
    // Real tiles stay hidden until their copy has landed.
    function hide(ids) {
      const s = document.createElement('style'); s.id = 'abx-hide';
      s.textContent = ids.map(i => '#board [data-job="' + i + '"]').join(',') + '{opacity:0!important}';
      if (ids.length) document.head.append(s);
    }
    function show(id) { const s = document.getElementById('abx-hide'); if (s) { const r = s.textContent.split('{')[0].split(',').filter(x => x.indexOf('"' + id + '"') < 0); if (r.length) s.textContent = r.join(',') + '{opacity:0!important}'; else s.remove(); } }
    // A copy of a piece of the page that is only a picture: no ids, no hooks, nothing to press or focus.
    function still(el) {
      const c = el.cloneNode(true);
      [c].concat(Array.from(c.querySelectorAll('*'))).forEach(e => Array.from(e.attributes).forEach(a => { if (/^(id|name|for|tabindex|role|data-test.*|data-job|data-choice|data-follow-up|data-info|aria-.*)$/.test(a.name)) e.removeAttribute(a.name); }));
      return c;
    }
    function copy(tile, stage) {
      const r = tile.rect, e = div('abx-tile ms-' + stage, 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px');
      e.append(still(tile.el)); root.tiles.append(e); return e;
    }
    // Moves a copy to a box along points (x, y of its middle), shrinking or growing to fit, then lets the real tile show.
    function fly(e, from, pts, to, at, ms, id) {
      const [cx, cy] = mid(from), last = pts.length - 1, sc = clamp(to.width / from.width, .3, 1.4);
      e.animate(pts.map((p, i) => ({ transform: 'translate(' + (p[0] - cx) + 'px,' + (p[1] - cy) + 'px) scale(' + mix(1, sc, i / last) + ')' })), { duration: ms, delay: at, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'both' });
      e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, delay: at + ms, fill: 'forwards' });
      later(at + ms, () => { show(id); o.sparks(to.left + to.width / 2, to.top + Math.min(20, to.height / 2), 8, root.hue, 70); });
    }
    // The issue popup as it was, over the one that shows the result (which stays hidden until reveal).
    function popup(p) {
      const e = div('abx-popup', 'left:' + p.rect.left + 'px;top:' + p.rect.top + 'px;width:' + p.rect.width + 'px;height:' + p.rect.height + 'px');
      p.el.classList.add('dialog-copy'); e.append(p.el); root.tiles.append(e); const body = p.el.querySelector('.pf-body'); if (body) body.scrollTop = p.scroll || 0; document.body.classList.add('abx-popup-on'); return e;
    }
    const reveal = () => document.body.classList.remove('abx-popup-on');
    // An arc between two points, lifted by `up`.
    const arc = (a, b, up) => Array.from({ length: 15 }, (_, i) => { const p = i / 14; return [mix(a[0], b[0], p), mix(a[1], b[1], p) - Math.sin(p * Math.PI) * up]; });

    // x: { id, name, line, stage, before, after ({ Job id: { rect, el (its tile), stage } }), ids (the Jobs it acted on), copies ({ Job id:
    //   its copy's id }), gain ({ Job id: passings }), to ({ Job id: its milestone now }), area(stage, anchor) -> box,
    //   popup ({ rect, card, el, scroll }: a picture of the issue popup), top (the page's top edge) }. Returns how long it plays.
    function play(x) {
      clear();
      const W = document.documentElement.clientWidth, H = window.innerHeight, dpr = Math.min(2, window.devicePixelRatio || 1), hue = HUE[x.stage], total = LENGTH[x.id], B = x.area('board');
      root = div('abx', '--h:' + hue); root.dataset.test = 'ability-fx'; root.dataset.ability = x.id; root.setAttribute('aria-hidden', 'true'); root.inert = true; root.hue = hue;
      const sheet = div('abx-sheet' + (x.id === 'night-shift' ? ' night' : '')), cv = document.createElement('canvas'), c = cv.getContext('2d');
      root.tiles = div('abx-tiles'); cv.width = W * dpr; cv.height = H * dpr; c.scale(dpr, dpr);
      root.append(sheet, root.tiles, cv); document.body.append(root); root.born = performance.now(); fingers(true); o.start(total); later(total + 300, clear); // (the timer: a page that draws no frames)
      // The sheet's grid is drawn once: as two repeating CSS gradients it halved Firefox's frame rate on a desktop.
      const grid = document.createElement('canvas'), gc = grid.getContext('2d'); grid.width = W; grid.height = H;
      gc.globalAlpha = .13; gc.fillStyle = hue; for (let y = 0; y < H; y += 28) gc.fillRect(0, y, W, 1); for (let q = 0; q < W; q += 28) gc.fillRect(q, 0, 1, H);
      if (x.id !== 'night-shift') sheet.append(grid);
      sheet.animate([{ opacity: 0 }, { opacity: 1, offset: .07 }, { opacity: 1, offset: .74 }, { opacity: 0 }], { duration: total, fill: 'both' });
      const small = W < 760, A = x.area(x.stage), ctx = { c, W, H, B, A, hue, small, x, total, titleY: small ? Math.max(120, x.top + 88) : x.top + 105 };
      const draw = SCENES[x.id](ctx) || (() => {}), t0 = performance.now(), me = root;
      (function frame(now) {
        if (root !== me) return;
        const t = Math.max(0, now - t0);
        c.clearRect(0, 0, W, H); c.save(); c.globalAlpha = 1 - part(t, total - 420, 420);
        draw(t); c.restore(); title(ctx, t);
        if (t < total) raf = requestAnimationFrame(frame); else clear();
      })(t0);
      return total;
    }

    // ---------- drawing helpers ----------
    function stroke(c, col, w, glow, dash) { c.strokeStyle = col; c.lineWidth = w; c.shadowColor = col; c.shadowBlur = glow || 0; c.setLineDash(dash || []); }
    function path(c, pts, p) { // the first share p of a line through points
      p = Math.min(1, p); if (!(p > 0)) return pts[0]; const n = (pts.length - 1) * p, k = Math.floor(n);
      c.beginPath(); c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i <= k; i++) c.lineTo(pts[i][0], pts[i][1]);
      let e = pts[k]; if (k < pts.length - 1) { const q = n - k; e = [mix(pts[k][0], pts[k + 1][0], q), mix(pts[k][1], pts[k + 1][1], q)]; c.lineTo(e[0], e[1]); }
      c.stroke(); return e;
    }
    function text(c, s, x, y, font, col, align) { c.font = font; c.textAlign = align || 'center'; c.textBaseline = 'middle'; c.fillStyle = col; c.fillText(s, x, y); }
    function ink(c, s, x, y, font, col) { c.font = font; c.textAlign = 'center'; c.textBaseline = 'middle'; c.setLineDash([]); c.shadowBlur = 0; c.lineJoin = 'round'; c.lineWidth = 7; c.strokeStyle = '#120F1C'; c.strokeText(s, x, y); c.fillStyle = col; c.fillText(s, x, y); }
    // The ability's name, lettered like a drawing title between two dimension lines.
    function title(k, t) {
      const { c, W, H, B, hue, small, x, total } = k, a = Math.min(part(t, 60, 120), 1 - part(t, total - 380, 380)); if (a <= 0) return;
      const name = x.name.toUpperCase(), words = small && name.length > 14 ? name.split(' ').reduce((l, w) => (l.length && (l[l.length - 1] + ' ' + w).length < 14 ? l[l.length - 1] += ' ' + w : l.push(w), l), []) : [name];
      let size = small ? 44 : 84; c.save(); c.font = '700 ' + size + 'px ' + DISPLAY;
      const wide = Math.max(...words.map(w => c.measureText(w).width)); size = Math.min(size, size * (W - 40) / wide * .96);
      const tw = Math.min(wide, W - 40) / 2 + 18, th = size * .98 * words.length, cx = W / 2, cy = k.titleY, p = out(part(t, 60, 380));
      c.globalAlpha = a * .9; c.fillStyle = '#120F1C'; const pad = small ? 8 : 12; c.fillRect(0, cy - th / 2 - pad, W * p, th + pad * 2 + 30);
      c.globalAlpha = a; stroke(c, hue, 2, 8);
      [cy - th / 2 - pad, cy + th / 2 + pad + 30].forEach((y, i) => { const w = W * p; c.beginPath(); c.moveTo(i ? W : 0, y); c.lineTo(i ? W - w : w, y); c.stroke(); });
      stroke(c, hue, 1.2); [-tw, tw].forEach(d => { const e = cx + d * p; c.beginPath(); c.moveTo(e, cy - th / 2 - pad - 9); c.lineTo(e, cy + th / 2 + pad + 39); c.stroke(); });
      words.forEach((w, i) => {
        const y = cy - th / 2 + size * .98 * (i + .5), s = mix(1.5, 1, back(part(t, 120, 260)));
        c.save(); c.translate(cx, y); c.scale(s, s); c.font = '700 ' + size + 'px ' + DISPLAY; c.textAlign = 'center'; c.textBaseline = 'middle';
        const f = part(t, 330, 260); stroke(c, hue, 2, 10, f < 1 ? [6, 4] : []); c.strokeText(w, 0, 0);
        c.globalAlpha = a * f; c.shadowBlur = 0; c.fillStyle = hue; c.fillText(w, 0, 0); c.restore();
      });
      c.globalAlpha = a * part(t, 420, 200); c.shadowBlur = 0; let fs = small ? 13 : 17; c.font = '700 ' + fs + 'px ' + MONO; fs = Math.min(fs, fs * (W - 24) / c.measureText(x.line).width);
      text(c, x.line, cx, cy + th / 2 + pad + 12, '700 ' + fs + 'px ' + MONO, '#F2EEFF'); c.restore();
    }
    const grown = (r, by) => ({ left: r.left - by, top: r.top - by, width: r.width + by * 2, height: r.height + by * 2 });
    const target = (k, id, stage) => (k.x.after[id] ? k.x.after[id].rect : (r => ({ left: r.left + r.width * .1, top: r.top + r.height * .55, width: r.width * .8, height: 60 }))(k.x.area(stage)));
    const seen = k => k.x.ids.filter(i => k.x.before[i]);

    // ---------- the scenes: each sets its pieces up and returns what the canvas draws ----------
    const SCENES = {
      // A weather map: a scan line crosses the sheet, leaves isobars behind it and checks off every milestone.
      'forecast'(k) {
        const { c, B, hue, small, x } = k, cols = ['ce', 'design', 'permit', 'construction', 'activation'].map((s, i) => small ? [B.left + B.width * (.1 + .2 * i), 0] : mid(x.area(s, true)));
        const bars = Array.from({ length: small ? 7 : 9 }, (_, i) => Array.from({ length: 60 }, (_, j) => { const q = j / 59; return [B.left + B.width * q, B.top + B.height * (.02 + i * .085) + Math.sin(q * 7 + i * .7) * 24 + Math.sin(q * 15 + i) * 9]; }));
        return t => {
          const p = part(t, 120, 1300), sx = mix(B.left, B.left + B.width, p);
          bars.forEach((b, i) => { stroke(c, hue, i % 3 ? 1.2 : 2.4, i % 3 ? 0 : 6); path(c, b, p); });
          if (p < 1) { const gr = c.createLinearGradient(sx - 150, 0, sx, 0); gr.addColorStop(0, 'rgba(90,184,255,0)'); gr.addColorStop(1, 'rgba(90,184,255,.42)'); c.fillStyle = gr; c.shadowBlur = 0; c.fillRect(sx - 150, B.top, 150, B.height); stroke(c, '#fff', 3, 22); c.beginPath(); c.moveTo(sx, B.top - 20); c.lineTo(sx, B.top + B.height); c.stroke(); }
          cols.forEach(([cx], i) => {
            const at = 120 + 1300 * clamp((cx - B.left) / B.width, 0, 1), q = part(t, at, 260); if (!q) return;
            const y = B.top + (small ? 74 + (i % 2) * 66 : 90), s = back(q), r = small ? 23 : 38; c.save(); c.translate(cx, y); c.scale(s, s);
            c.fillStyle = '#120F1C'; c.shadowBlur = 0; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill(); stroke(c, '#FFD54A', 3, 14); c.stroke();
            for (let n = 0; n < 12; n++) { const a = n / 12 * TAU + t / 1400; c.beginPath(); c.moveTo(Math.cos(a) * (r + 6), Math.sin(a) * (r + 6)); c.lineTo(Math.cos(a) * (r + 15), Math.sin(a) * (r + 15)); c.stroke(); }
            stroke(c, '#5BE38A', 5, 10); path(c, [[-r * .42, 0], [-r * .1, r * .34], [r * .46, -r * .34]], part(t, at + 160, 240)); c.restore();
          });
        };
      },
      // Every Job is cut down the middle; the halves pull apart and each grows back whole.
      'node-split'(k) {
        const { c, x, hue } = k, list = seen(k), born = list.map(i => x.copies[i]); hide(list.concat(born));
        list.forEach((id, n) => {
          const b = x.before[id], at = 620 + n * 110, r = b.rect;
          [[id, 'inset(-30px 50% -30px -30px)', -1], [born[n], 'inset(-30px -30px -30px 50%)', 1]].forEach(([to, clip, dir]) => {
            const e = copy(b, 'ce'), d = target(k, to, 'ce'), [cx, cy] = mid(r), [dx, dy] = mid(d);
            e.animate([{ clipPath: clip, transform: 'none' }, { clipPath: clip, transform: 'translateX(' + dir * 46 + 'px) rotate(' + dir * 5 + 'deg)', offset: .32 }, { clipPath: 'inset(-30px)', transform: 'translate(' + (dir * 90) + 'px,-10px) scale(1.06)', offset: .55 },
              { clipPath: 'inset(-30px)', transform: 'translate(' + (dx - cx) + 'px,' + (dy - cy) + 'px)' }], { duration: 1050, delay: at, easing: 'cubic-bezier(.3,0,.2,1)', fill: 'both' });
            e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, delay: at + 1050, fill: 'forwards' }); later(at + 1050, () => show(to));
          });
          later(at, () => { o.sparks(r.left + r.width / 2, r.top + r.height / 2, 18, hue, 170); o.shake(6); });
        });
        const cuts = list.map(id => { const r = x.before[id].rect, m = r.left + r.width / 2, n = 9; return Array.from({ length: n + 1 }, (_, i) => [m + (i % 2 ? 7 : -7), r.top - 16 + (r.height + 32) * i / n]); });
        return t => cuts.forEach((z, n) => { const p = part(t, 280 + n * 110, 330), f = 1 - part(t, 620 + n * 110, 260); if (!p || !f) return; c.save(); c.globalAlpha *= f; stroke(c, '#fff', 4, 24); const e = path(c, z, p); stroke(c, hue, 2, 14); c.beginPath(); c.arc(e[0], e[1], 12, 0, TAU); c.stroke(); c.restore(); });
      },
      // A detour: the route is redrawn over Permitting, and the Jobs drive along it.
      'reroute'(k) {
        const { c, x, small, B } = k, F = x.area('design', true), P = x.area('permit', true), T = x.area('construction', true), list = seen(k), up = small ? 110 : B.height * .3, y0 = small ? B.top + 190 : B.top + B.height * .5;
        const g0 = small ? B.left + B.width * .1 : mid(F)[0], g1 = small ? B.left + B.width * .9 : mid(T)[0], road = arc([g0, y0], [g1, y0], up), sign = [small ? B.left + B.width / 2 : mid(P)[0], y0 - up - (small ? 0 : 6)]; hide(list);
        list.forEach((id, n) => { const r = x.before[id].rect, d = target(k, id, 'construction'), m = mid(r), e = copy(x.before[id], 'design'), a = road; fly(e, r, [m].concat(a, [mid(d)]), d, 760 + n * 130, 900, id); });
        later(520, () => o.shake(8));
        return t => {
          const p = out(part(t, 160, 520)); stroke(c, '#FFB547', small ? 26 : 40, 0); c.globalAlpha *= .28; path(c, road, p); c.globalAlpha /= .28; stroke(c, '#FFB547', 3, 10, [16, 12]); c.lineDashOffset = -t / 12; path(c, road, p); c.lineDashOffset = 0;
          for (let n = 0; n < 5; n++) { const q = ((t / 1100 + n / 5) % 1); if (q > p) continue; const i = Math.min(13, Math.floor(q * 14)), a = road[i], b = road[i + 1], z = Math.atan2(b[1] - a[1], b[0] - a[0]); c.save(); c.translate(mix(a[0], b[0], q * 14 - i), mix(a[1], b[1], q * 14 - i)); c.rotate(z); stroke(c, '#fff', 4, 8); c.beginPath(); c.moveTo(-8, -10); c.lineTo(4, 0); c.lineTo(-8, 10); c.stroke(); c.restore(); }
          const s = back(part(t, 420, 240)), R = small ? 40 : 62; if (part(t, 420, 240)) { c.save(); c.translate(sign[0], sign[1]); c.rotate(Math.PI / 4 + Math.sin(t / 90) * .05 * (1 - part(t, 500, 700))); c.scale(s, s); c.shadowBlur = 0; c.fillStyle = '#FFB547'; c.fillRect(-R * .72, -R * .72, R * 1.44, R * 1.44); stroke(c, '#120F1C', 4); c.strokeRect(-R * .62, -R * .62, R * 1.24, R * 1.24); c.rotate(-Math.PI / 4); text(c, 'DETOUR', 0, -2, '700 ' + (small ? 14 : 22) + 'px ' + DISPLAY, '#120F1C'); stroke(c, '#120F1C', 4); c.beginPath(); c.moveTo(-R * .3, R * .34); c.lineTo(R * .3, R * .34); c.moveTo(R * .12, R * .2); c.lineTo(R * .32, R * .34); c.lineTo(R * .12, R * .48); c.stroke(); c.restore(); }
        };
      },
      // Red-pencil revision clouds drawn round every Job, a revision triangle, and the new passings.
      'redesign'(k) {
        const { c, x, small, hue } = k, list = seen(k), all = list.map(id => {
          const r = grown(x.before[id].rect, 7), n = [], nx = Math.max(6, Math.round(r.width / 26)), ny = Math.max(2, Math.round(r.height / 26));
          for (let i = 0; i < nx; i++) n.push([r.left + r.width * (i + .5) / nx, r.top, Math.PI, r.width / nx / 2]); for (let i = 0; i < ny; i++) n.push([r.left + r.width, r.top + r.height * (i + .5) / ny, -Math.PI / 2, r.height / ny / 2]);
          for (let i = nx - 1; i >= 0; i--) n.push([r.left + r.width * (i + .5) / nx, r.top + r.height, 0, r.width / nx / 2]); for (let i = ny - 1; i >= 0; i--) n.push([r.left, r.top + r.height * (i + .5) / ny, Math.PI / 2, r.height / ny / 2]); return { id, r, n };
        });
        list.forEach(id => copy(x.before[id], 'design').animate([{ opacity: 0 }, { opacity: 1, offset: .08 }, { opacity: 1, offset: .82 }, { opacity: 0 }], { duration: k.total, fill: 'both' }));
        all.forEach((a, n) => later(900 + n * 130, () => { o.sparks(a.r.left + a.r.width - 30, a.r.top + 20, 14, hue, 110); o.shake(4); }));
        return t => all.forEach((a, n) => {
          const p = part(t, 220 + n * 130, 640), m = a.n.length * p; stroke(c, '#FF6B7A', 3, 8); let e = null;
          for (let i = 0; i < m; i++) { const q = a.n[i], f = Math.min(1, m - i); c.beginPath(); c.arc(q[0], q[1], q[3], q[2], q[2] + Math.PI * f); c.stroke(); e = [q[0] + Math.cos(q[2] + Math.PI * f) * q[3], q[1] + Math.sin(q[2] + Math.PI * f) * q[3]]; }
          if (e && p < 1) { c.save(); c.translate(e[0], e[1]); c.rotate(-.7 + Math.sin(t / 40) * .12); c.shadowBlur = 0; c.fillStyle = '#FFE3C2'; c.beginPath(); c.moveTo(0, 0); c.lineTo(15, -7); c.lineTo(15, 7); c.fill(); c.fillStyle = '#FF4D6D'; c.fillRect(15, -7, 58, 14); c.fillStyle = '#ffd0d8'; c.fillRect(73, -7, 11, 14); c.fillStyle = '#120F1C'; c.beginPath(); c.moveTo(0, 0); c.lineTo(5, -2.4); c.lineTo(5, 2.4); c.fill(); c.restore(); }
          const s = part(t, 900 + n * 130, 240); if (s) { const z = back(s), cx = a.r.left + a.r.width * .5, cy = a.r.top + a.r.height * .5; c.save(); c.translate(cx, cy); c.scale(z, z); ink(c, '+' + x.gain[a.id], 0, 0, '700 ' + (small || a.r.height < 70 ? 34 : 46) + 'px ' + MONO, hue); c.restore(); }
        });
      },
      // A rubber stamp slams APPROVED on every Job; they leave for Construction with the ink still on them.
      'pre-submittal-meeting'(k) {
        const { x } = k, list = seen(k); hide(list);
        list.forEach((id, n) => {
          const b = x.before[id], e = copy(b, 'permit'), at = 260 + n * 170, s = div('abx-stamp', 'font-size:' + (b.rect.height < 70 ? 17 : Math.min(30, b.rect.width / 8)) + 'px', 'APPROVED'); e.append(s);
          s.animate([{ transform: 'translate(-50%,-50%) rotate(-20deg) scale(4)', opacity: 0 }, { transform: 'translate(-50%,-50%) rotate(-9deg) scale(.92)', opacity: 1, offset: .7 }, { transform: 'translate(-50%,-50%) rotate(-9deg) scale(1)', opacity: 1 }], { duration: 210, delay: at, easing: 'cubic-bezier(.6,0,1,.6)', fill: 'both' });
          e.animate([{ transform: 'none' }, { transform: 'translateY(5px) scale(.96)' }, { transform: 'none' }], { duration: 150, delay: at + 150 });
          later(at + 150, () => { const [cx, cy] = mid(b.rect); o.shake(9); o.sparks(cx, cy, 16, '#FF8FC0', 130); });
          const d = target(k, id, 'construction'); fly(e, b.rect, arc(mid(b.rect), mid(d), 50), d, Math.max(1150, at + 420), 640, id);
        });
      },
      // One huge permit unrolls down the milestone, is sealed, and everything walks through.
      'blanket-permit'(k) {
        const { c, x, A, hue } = k, list = seen(k), S = { left: A.left - 14, top: A.top - 14, width: A.width + 28, height: Math.min(A.height, k.H - A.top - 30) }; hide(list);
        list.forEach((id, n) => { const b = x.before[id], e = copy(b, 'permit'), d = target(k, id, 'construction'); fly(e, b.rect, arc(mid(b.rect), mid(d), 30), d, 1450 + n * 90, 620, id); });
        later(1130, () => { o.shake(14); o.sparks(S.left + S.width / 2, S.top + S.height * .3, 40, hue, 260); });
        return t => {
          const p = out(part(t, 140, 760)), h = S.height * p, fade = 1 - part(t, 1450, 500) * .75; c.save(); c.globalAlpha *= fade; c.beginPath(); c.rect(S.left - 20, S.top - 6, S.width + 40, h + 30); c.clip();
          c.shadowBlur = 0; c.fillStyle = '#FBE6F0'; c.fillRect(S.left, S.top, S.width, h); stroke(c, '#C2548A', 2); c.strokeRect(S.left + 9, S.top + 9, S.width - 18, S.height - 18); c.strokeRect(S.left + 14, S.top + 14, S.width - 28, S.height - 28);
          text(c, 'PERMIT', S.left + S.width / 2, S.top + 50, '700 ' + Math.min(46, S.width / 5) + 'px ' + DISPLAY, '#7A2A55'); text(c, 'ALL WORK · 1 WEEK', S.left + S.width / 2, S.top + 86, '700 ' + Math.min(15, S.width / 15) + 'px ' + MONO, '#7A2A55');
          for (let y = S.top + 118, i = 0; y < S.top + S.height - 30; y += 22, i++) { c.fillStyle = 'rgba(122,42,85,.28)'; c.fillRect(S.left + 34, y, (S.width - 68) * (.62 + .38 * Math.abs(Math.sin(i * 2.3))), 3); }
          if (p < 1) { const g2 = c.createLinearGradient(0, S.top + h, 0, S.top + h + 24); g2.addColorStop(0, '#8a4a6a'); g2.addColorStop(.4, '#fff'); g2.addColorStop(1, '#a9688a'); c.fillStyle = g2; c.fillRect(S.left - 8, S.top + h, S.width + 16, 24); } c.restore();
          const q = part(t, 980, 180); if (q) { const R = Math.min(64, S.width * .27), s = mix(3, 1, q * q); c.save(); c.globalAlpha *= Math.min(1, q * 2) * (1 - part(t, 1700, 400) * .6); c.translate(S.left + S.width / 2, S.top + S.height * .3 + 20); c.rotate(-.18); c.scale(s, s); c.shadowBlur = 0; c.fillStyle = '#E0457F'; c.beginPath(); for (let i = 0; i <= 48; i++) { const a = i / 48 * TAU, rr = R * (i % 2 ? 1 : .91); c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } c.fill(); stroke(c, '#fff', 2); c.beginPath(); c.arc(0, 0, R * .74, 0, TAU); c.stroke(); text(c, 'OPEN', 0, 1, '700 ' + R * .44 + 'px ' + DISPLAY, '#fff'); c.restore(); }
        };
      },
      // Rivets drop in by parachute, one on every Job in Construction.
      'spare-crew'(k) {
        const { x, A, B, c, hue, small } = k, spots = Object.keys(x.after).filter(i => x.after[i].stage === 'construction').map(i => x.after[i].rect).filter(r => r.top < k.H - 40).slice(0, 9);
        while (spots.length < (small ? 5 : 7)) spots.push({ left: A.left + rnd(0, A.width - 70), top: A.top + rnd(.2, .7) * A.height, width: 70, height: 60 });
        spots.forEach((r, n) => {
          const e = div('abx-bot', 'left:' + (r.left + r.width * (n % 2 ? .3 : .68) - 36) + 'px;top:' + (r.top - 40) + 'px', '<svg class="chute" viewBox="0 0 90 60"><path d="M5 34C5-6 85-6 85 34C76 27 66 27 58 34C52 27 38 27 32 34C24 27 14 27 5 34Z"/><path d="M5 34L45 60L85 34M32 34L45 60L58 34" class="cord"/></svg>' + o.robot(n));
          root.tiles.append(e); const at = 220 + n * 120, ms = 760, sway = n % 2 ? 1 : -1;
          e.animate([{ transform: 'translate(' + sway * 60 + 'px,' + (-(r.top + 120)) + 'px) rotate(' + sway * 14 + 'deg)' }, { transform: 'translate(' + -sway * 24 + 'px,' + -(r.top + 120) * .4 + 'px) rotate(' + -sway * 11 + 'deg)', offset: .55 }, { transform: 'none' }], { duration: ms, delay: at, easing: 'linear', fill: 'both' });
          e.querySelector('.chute').animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translate(' + sway * 50 + 'px,-60px) rotate(' + sway * 40 + 'deg)' }], { duration: 420, delay: at + ms, fill: 'both' });
          e.animate([{ transform: 'scale(1.25,.7)' }, { transform: 'scale(.92,1.12)' }, { transform: 'none' }], { duration: 260, delay: at + ms });
          later(at + ms, () => { o.shake(5); o.sparks(r.left + r.width * (n % 2 ? .3 : .68), r.top + 8, 14, '#FFE04A', 90); });
          for (let h = 0; h < 4; h++) { const arm = e.querySelector('.bot-arm'); if (arm) arm.animate([{ transform: 'none' }, { transform: 'rotate(-48deg)' }, { transform: 'rotate(10deg)' }, { transform: 'none' }], { duration: 240, delay: at + ms + 280 + h * 250 }); }
          e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, delay: 2380, fill: 'forwards' });
        });
        return t => { const y = B.top - 4; stroke(c, hue, 2, 8, [14, 10]); c.lineDashOffset = -t / 10; const p = out(part(t, 80, 420)); c.beginPath(); c.moveTo(A.left - 30, y); c.lineTo(A.left - 30 + (A.width + 60) * p, y); c.stroke(); c.lineDashOffset = 0; };
      },
      // Night falls on the sheet; the moon is drawn with a compass and work lights swing over Construction.
      'night-shift'(k) {
        const { c, W, H, B, A, small } = k, stars = Array.from({ length: 90 }, () => [rnd(0, W), rnd(0, H * .8), rnd(.6, 2), rnd(0, 9)]), M = small ? [W - 74, B.top + 50, 38] : [A.left - Math.min(230, A.left * .3), B.top + 78, 62];
        later(620, () => o.flash('#FFE28A', .35)); later(620, () => o.shake(6));
        return t => {
          stars.forEach(s => { c.globalAlpha = (1 - part(t, k.total - 420, 420)) * part(t, 100 + s[3] * 60, 300) * (.45 + .55 * Math.abs(Math.sin(t / 300 + s[3]))); c.fillStyle = '#fff'; c.shadowBlur = 0; c.fillRect(s[0], s[1], s[2], s[2]); });
          c.globalAlpha = 1 - part(t, k.total - 420, 420); const p = out(part(t, 160, 620)), R = M[2];
          stroke(c, '#FFE28A', 1, 0, [5, 5]); c.beginPath(); c.moveTo(M[0] - R * 1.6 * p, M[1]); c.lineTo(M[0] + R * 1.6 * p, M[1]); c.moveTo(M[0], M[1] - R * 1.6 * p); c.lineTo(M[0], M[1] + R * 1.6 * p); c.stroke();
          stroke(c, '#FFE28A', 3, 22); c.beginPath(); c.arc(M[0], M[1], R, -.9, -.9 + TAU * p); c.stroke();
          if (p > .98) { c.save(); c.globalAlpha *= part(t, 760, 300) * .95; c.beginPath(); c.arc(M[0], M[1], R, 0, TAU); c.clip(); c.shadowBlur = 0; c.fillStyle = '#FFE28A'; c.fillRect(M[0] - R, M[1] - R, R * 2, R * 2); c.fillStyle = '#141029'; c.beginPath(); c.arc(M[0] + R * .5, M[1] - R * .22, R * .92, 0, TAU); c.fill(); c.restore(); }
          const on = part(t, 600, 160); if (on) [0, 1].forEach(i => {
            const lx = i ? A.left + A.width + 6 : A.left - 6, ly = A.top - 24, sw = Math.sin(t / 420 + i * 1.7) * .2, a = Math.PI / 2 + (i ? .34 : -.34) + sw, L = A.height * 1.05;
            c.save(); c.globalAlpha *= on * .55; const gr = c.createRadialGradient(lx, ly, 6, lx, ly, L); gr.addColorStop(0, 'rgba(255,240,190,.95)'); gr.addColorStop(1, 'rgba(255,200,90,0)'); c.fillStyle = gr; c.beginPath(); c.moveTo(lx, ly); c.arc(lx, ly, L, a - .2, a + .2); c.fill(); c.restore();
            c.fillStyle = '#fff'; c.shadowColor = '#FFE28A'; c.shadowBlur = 26; c.beginPath(); c.arc(lx, ly, 9, 0, TAU); c.fill(); c.shadowBlur = 0; });
          const s = part(t, 900, 240); if (s) { const z = back(s) * (1 + .05 * Math.sin(t / 80)); c.save(); c.translate(A.left + A.width / 2, A.top + A.height * .24); c.scale(z, z); ink(c, '×3', 0, 0, '700 ' + (small ? 90 : 108) + 'px ' + DISPLAY, '#FFE28A'); c.restore(); }
        };
      },
      // Locate paint: coloured lines and arrows sprayed across the whole sheet, then a wave that wipes every problem away.
      'emergency-locate'(k) {
        const { c, B, x, small } = k, col = ['#FF4D6D', '#FFD54A', '#FF8A5C', '#5AB8FF', '#5BE38A'], mist = Array.from({ length: 170 }, () => [Math.random(), Math.floor(rnd(0, 5)), rnd(-16, 16), rnd(.8, 2.6)]), y = i => B.top + B.height * (.09 + i * .115), O = [B.left + B.width / 2, B.top + B.height * .32];
        later(1050, () => { o.flash('#ffffff', .4); o.shake(15); });
        return t => {
          const gone = 1 - part(t, 1080, 380);
          col.forEach((h, i) => { const p = out(part(t, 140 + i * 90, 560)), dir = i % 2, w = B.width * p; if (!p) return; c.save(); c.globalAlpha *= gone; c.lineCap = 'round'; stroke(c, h, small ? 9 : 13, 10, [B.width * .055, B.width * .035]); const a = dir ? B.left + B.width : B.left, b = dir ? a - w : a + w; c.beginPath(); c.moveTo(a, y(i)); c.lineTo(b, y(i)); c.stroke(); stroke(c, h, small ? 8 : 11, 8); const d = dir ? 1 : -1; c.beginPath(); c.moveTo(b + d * 24, y(i) - 18); c.lineTo(b, y(i)); c.lineTo(b + d * 24, y(i) + 18); c.stroke(); c.shadowBlur = 0; mist.filter(m => m[1] === i && m[0] < p).forEach(m => { c.fillStyle = h; c.beginPath(); c.arc(dir ? a - m[0] * B.width : a + m[0] * B.width, y(i) + m[2], m[3], 0, TAU); c.fill(); }); c.restore(); });
          const q = part(t, 1050, 620); if (q && q < 1) [0, .12, .24].forEach((d, i) => { const r = Math.max(0, out(q) - d) * B.width * .75; c.save(); c.globalAlpha *= 1 - q; stroke(c, i ? '#5BE38A' : '#fff', 9 - i * 3, 24); c.beginPath(); c.arc(O[0], O[1], r, 0, TAU); c.stroke(); c.restore(); });
          const s = part(t, 1150, 260); if (s) { const z = back(s); c.save(); c.translate(O[0], O[1]); c.scale(z, z); c.rotate(-.06); ink(c, 'ALL CLEAR', 0, 0, '700 ' + (small ? 46 : 80) + 'px ' + DISPLAY, '#5BE38A'); c.restore(); }
        };
      },
      // Glass strands join every Job to the finish; the splice arcs, light runs through, and the Jobs go with it.
      're-splice'(k) {
        const { c, x, small, A } = k, list = seen(k), D = x.area('cleared', true), end = small ? mid(D) : [D.left + D.width / 2, D.top + D.height * .3], hues = ['#5AB8FF', '#FFB547', '#5BE38A', '#FF8FC0', '#fff', '#FFD54A']; hide(list);
        const src = list.map(i => x.before[i].rect), lines = []; src.forEach((r, n) => { for (let j = 0; j < 3; j++) { const a = [r.left + r.width * (small ? .5 : .9), r.top + r.height * (.3 + j * .2)], w = rnd(.6, 1.4); lines.push({ h: hues[(n * 3 + j) % 6], n, p: Array.from({ length: 30 }, (_, i) => { const q = i / 29; return [mix(a[0], end[0], q) + (small ? Math.sin(q * 6 + j * 2) * 26 * Math.sin(q * Math.PI) : 0), mix(a[1], end[1], q * q * (3 - 2 * q)) + Math.sin(q * 9 * w + j * 2.1) * 20 * Math.sin(q * Math.PI)]; }) }); } });
        later(760, () => { o.flash('#d8fff4', .55); o.shake(10); for (let i = 0; i < 3; i++) o.sparks(end[0], end[1], 22, hues[i * 2], 260); });
        const arcs = Array.from({ length: 14 }, (_, n) => { const a = n / 14 * TAU + rnd(-.1, .1), R = rnd(50, small ? 70 : 130); return [[Math.cos(a) * R * .5 + rnd(-8, 8), Math.sin(a) * R * .5 + rnd(-8, 8)], [Math.cos(a) * R, Math.sin(a) * R]]; }); // each drawn once: they grow and fade, never flicker
        list.forEach((id, n) => { const r = x.before[id].rect, e = copy(x.before[id], 'activation'), d = x.after[id] ? x.after[id].rect : { left: end[0] - 30, top: end[1], width: 60, height: 40 }; fly(e, r, [mid(r), end, mid(d)], d, 980 + n * 110, 560, id); });
        return t => {
          lines.forEach((l, i) => { const p = out(part(t, 160 + i * 14, 560)); c.save(); c.globalAlpha *= .8; stroke(c, l.h, 2.4, 8); path(c, l.p, p); c.restore(); if (t > 760) for (let u = 0; u < 2; u++) { const q = ((t - 760) / 520 + u / 2 + i * .13) % 1, a = l.p[Math.floor(q * 29)]; c.fillStyle = '#fff'; c.shadowColor = l.h; c.shadowBlur = 18; c.beginPath(); c.arc(a[0], a[1], 5, 0, TAU); c.fill(); } });
          const f = part(t, 640, 120) * (1 - part(t, 1000, 700)); if (f) { c.save(); c.globalAlpha *= f; const g = .5 + .5 * out(part(t, 640, 500)); arcs.forEach((q, n) => { stroke(c, n % 2 ? '#fff' : '#39F2C3', 2.5, 20); c.beginPath(); c.moveTo(end[0], end[1]); q.forEach(z => c.lineTo(end[0] + z[0] * g, end[1] + z[1] * g)); c.stroke(); }); c.restore(); }
        };
      },
      // The red phone rings, a crane hook comes down, and the issue card is yanked off the sheet.
      'escalate'(k) {
        const { c, x, W, H, small } = k, P = x.popup.rect, e = popup(x.popup), cx = P.left + P.width / 2, py = Math.min(H * .56, P.top + P.height * .5), z = small ? .8 : 1.25;
        [330, 560, 790].forEach(a => later(a, () => o.shake(4)));
        e.animate([{ transform: 'none', offset: 0 }, { transform: 'none', offset: .55 }, { transform: 'translateY(14px) rotate(-2deg)', offset: .62 }, { transform: 'translateY(-40px) rotate(5deg)', offset: .74, easing: 'ease-in' }, { transform: 'translateY(' + -(P.top + P.height + 200) + 'px) rotate(13deg)' }], { duration: 1980, fill: 'both' });
        later(1230, () => { o.shake(12); o.sparks(cx, P.top + 10, 26, '#FFD54A', 190); reveal(); });
        const bell = (w, h, q) => { c.beginPath(); c.moveTo(-w * .5, h * .5); c.quadraticCurveTo(-w * .5, h * .1, -w * .24, -h * .5); c.lineTo(w * .24, -h * .5); c.quadraticCurveTo(w * .5, h * .1, w * .5, h * .5); c.closePath(); };
        return t => {
          const a = back(part(t, 60, 260)) * (1 - part(t, 1250, 220)), ring = Math.sin(t / 230 * Math.PI) > -.2 && t > 260 && t < 1150;
          if (a > 0) { c.save(); c.translate(cx, py); c.scale(a * z, a * z); if (ring) c.rotate(Math.sin(t / 13) * .06);
            c.shadowColor = '#FF4D6D'; c.shadowBlur = 40; c.fillStyle = '#E02B50'; bell(200, 118); c.fill(); stroke(c, '#120F1C', 6); bell(200, 118); c.stroke();
            c.fillStyle = '#F2EEFF'; c.beginPath(); c.arc(0, 10, 38, 0, TAU); c.fill(); stroke(c, '#120F1C', 5); c.stroke(); for (let i = 0; i < 9; i++) { const q = i / 11 * TAU - 1.2 + (ring ? t / 700 : 0); c.fillStyle = '#120F1C'; c.beginPath(); c.arc(Math.cos(q) * 26, 10 + Math.sin(q) * 26, 5, 0, TAU); c.fill(); } c.fillStyle = '#FFD54A'; c.beginPath(); c.arc(0, 10, 11, 0, TAU); c.fill();
            c.save(); if (ring) c.translate(rnd(-3, 3), -16 + rnd(-4, 2)); c.beginPath(); c.moveTo(-118, -52); c.quadraticCurveTo(0, -122, 118, -52); c.lineTo(104, -26); c.lineTo(62, -40); c.quadraticCurveTo(0, -72, -62, -40); c.lineTo(-104, -26); c.closePath(); c.fillStyle = '#FF4D6D'; c.fill(); stroke(c, '#120F1C', 6); c.stroke(); c.restore();
            if (ring) [-1, 1].forEach(d => [0, 1, 2].forEach(i => { stroke(c, '#FFD54A', 6, 10); c.beginPath(); c.arc(d * 112, -70, 26 + i * 20, d > 0 ? -1.1 : Math.PI + .1, d > 0 ? -.1 : Math.PI + 1.1); c.stroke(); })); c.restore(); }
          const g1 = out(part(t, 880, 300)), up = part(t, 1330, 640), hy = mix(-90, P.top - 4, g1) - up * up * (P.top + P.height + 260); if (g1) { stroke(c, '#F2EEFF', 5); c.beginPath(); c.moveTo(cx, -10); c.lineTo(cx, hy - 46); c.stroke(); c.shadowBlur = 0; c.fillStyle = '#FFB547'; c.fillRect(cx - 26, hy - 60, 52, 30); stroke(c, '#120F1C', 4); c.strokeRect(cx - 26, hy - 60, 52, 30); stroke(c, '#FFB547', 12, 8); c.lineCap = 'round'; c.beginPath(); c.moveTo(cx, hy - 30); c.lineTo(cx, hy - 8); c.arc(cx - 13, hy + 2, 15, -.5, Math.PI * .95); c.stroke(); c.lineCap = 'butt'; }
        };
      },
      // A magnifying glass slides over the result; under the lens DENIED flips to APPROVED.
      'second-look'(k) {
        const { c, x, W, H, small } = k, C = x.popup.card || x.popup.rect, e = popup(x.popup), T = [C.left + C.width / 2, clamp(C.top + C.height / 2, 220, H - 170)], R = small ? 104 : 142;
        e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, delay: 1640, fill: 'forwards' }); later(1640, reveal);
        later(1210, () => { o.flash('#5BE38A', .32); o.shake(10); o.sparks(T[0], T[1], 34, '#5BE38A', 260); });
        return t => {
          const p = out(part(t, 100, 720)), q = part(t, 1750, 460), w = t > 820 && t < 1100 ? Math.sin(t / 45) * 7 : 0, px = mix(W + 200, T[0], p) + q * q * (W * .7) + w, py = mix(H * .95, T[1], p) - q * q * 240;
          c.save(); c.translate(px, py); c.shadowBlur = 0; c.save(); c.rotate(.75); stroke(c, '#120F1C', 40); c.beginPath(); c.moveTo(R + 4, 0); c.lineTo(R * 2.1, 0); c.stroke(); stroke(c, '#B8E86A', 26, 12); c.stroke(); stroke(c, 'rgba(255,255,255,.5)', 5); c.beginPath(); c.moveTo(R + 14, -6); c.lineTo(R * 2.04, -6); c.stroke(); c.restore();
          c.beginPath(); c.arc(0, 0, R, 0, TAU); c.fillStyle = 'rgba(27,23,41,.97)'; c.fill(); c.save(); c.clip(); stroke(c, 'rgba(184,232,106,.22)', 1); for (let i = -R; i < R; i += 18) { c.beginPath(); c.moveTo(i, -R); c.lineTo(i, R); c.moveTo(-R, i); c.lineTo(R, i); c.stroke(); }
          const f = part(t, 1090, 260), ok = f > .5, sy = Math.abs(Math.cos(f * Math.PI)), col = ok ? '#5BE38A' : '#FF4D6D'; c.rotate(-.12); c.scale(1, Math.max(.03, sy)); const fs = R * (ok ? .3 : .38); c.font = '700 ' + fs + 'px ' + DISPLAY; const tw = c.measureText(ok ? 'APPROVED' : 'DENIED').width; stroke(c, col, 6); c.strokeRect(-tw / 2 - 14, -fs * .8, tw + 28, fs * 1.6); text(c, ok ? 'APPROVED' : 'DENIED', 0, 3, c.font, col); c.restore();
          stroke(c, '#120F1C', 20); c.beginPath(); c.arc(0, 0, R, 0, TAU); c.stroke(); stroke(c, '#B8E86A', 11, 18); c.stroke(); stroke(c, 'rgba(255,255,255,.75)', 6); c.beginPath(); c.arc(0, 0, R * .8, -2.5, -1.8); c.stroke(); c.restore();
        };
      },
      // Every Job sent back is folded into a paper plane and flown up the line to where it was.
      'fast-resubmit'(k) {
        const { c, x, B, small } = k, planes = x.ids.map((id, n) => {
          const from = x.before[id] ? x.before[id].rect : null, a = mid(from || x.area('design', true)), d = x.after[id] ? x.after[id].rect : target(k, id, x.to[id]), dst = x.after[id] ? d : x.area(x.to[id], true), b = mid(dst);
          if (from) { const e = copy(x.before[id], 'permit'), at = 200 + n * 130; e.animate([{ clipPath: 'polygon(0 0,100% 0,100% 50%,100% 100%,0 100%)', transform: 'none' }, { clipPath: 'polygon(0 0,60% 0,100% 50%,60% 100%,0 100%)', transform: 'scale(.8)', offset: .4 }, { clipPath: 'polygon(0 10%,0 10%,100% 50%,0 90%,25% 50%)', transform: 'scale(.36,.5)' }], { duration: 430, delay: at, fill: 'both', easing: 'ease-in-out' }); e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 60, delay: at + 420, fill: 'forwards' }); }
          const at = 620 + n * 130, ms = 1150, up = small ? 90 : 120 + n * 14, r0 = small ? 34 : 58, p = [];
          for (let i = 0; i <= 90; i++) { const q = i / 90, m = q < .4 ? q / .4 * .5 : q < .65 ? .5 : .5 + (q - .65) / .35 * .5, l = part(q, .4, .25) * TAU; p.push([mix(a[0], b[0], m) + Math.sin(l) * r0, mix(a[1], b[1], m) - Math.sin(m * Math.PI) * up - (1 - Math.cos(l)) * r0]); }
          later(at + ms, () => { show(id); o.sparks(b[0], b[1], 14, '#FF8FC0', 110); o.shake(4); });
          return { p, at, ms };
        }); hide(x.ids);
        return t => planes.forEach(f => {
          const q = part(t, f.at, f.ms); if (!q) return; const e = q < .5 ? 2 * q * q : 1 - 2 * (1 - q) * (1 - q), i = Math.min(89, Math.floor(e * 90)), a = f.p[i], b = f.p[i + 1], fade = 1 - part(t, f.at + f.ms, 250);
          c.save(); c.globalAlpha *= .75 * fade; stroke(c, '#FF8FC0', 2, 4, [8, 8]); path(c, f.p, e); c.restore(); if (q >= 1) return;
          c.save(); c.translate(a[0], a[1]); c.rotate(Math.atan2(b[1] - a[1], b[0] - a[0])); const s = small ? 1 : 1.35; c.scale(s, s); c.shadowColor = '#FF8FC0'; c.shadowBlur = 16; c.fillStyle = '#F2EEFF'; c.beginPath(); c.moveTo(34, 0); c.lineTo(-28, -22); c.lineTo(-16, 0); c.lineTo(-28, 22); c.closePath(); c.fill(); c.shadowBlur = 0; c.fillStyle = '#C9A9D8'; c.beginPath(); c.moveTo(34, 0); c.lineTo(-16, 0); c.lineTo(-22, 11); c.closePath(); c.fill(); stroke(c, '#120F1C', 1.6); c.beginPath(); c.moveTo(34, 0); c.lineTo(-28, -22); c.lineTo(-16, 0); c.lineTo(-28, 22); c.closePath(); c.moveTo(34, 0); c.lineTo(-16, 0); c.stroke(); c.restore();
        });
      },
      // The sheet rewinds like an old tape: reels spin backwards, the picture tears, the clock runs back.
      'rollback'(k) {
        const { c, x, W, H, B, small } = k, bd = document.getElementById('board'), z = small ? .62 : 1, cx = B.left + B.width / 2, cy = B.top + Math.min(B.height * .4, small ? 170 : 250), lit = x.ids.filter(i => x.after[i]).map(i => x.after[i].rect).filter(r => r.top + r.height < B.top + B.height + 4);
        if (bd.animate) bd.animate(Array.from({ length: 13 }, (_, i) => ({ transform: i % 12 ? 'translateX(' + rnd(-16, 16) + 'px) skewX(' + rnd(-2.4, 2.4) + 'deg)' : 'none' })), { duration: 1150, delay: 200, easing: 'steps(1)', id: 'abx-rewind' });
        const specks = Array.from({ length: 112 }, () => [Math.random(), Math.random(), rnd(8, 46)]); // the tape's scratches, carried along by the picture
        later(1450, () => { o.flash('#d8fff4', .4); o.shake(12); lit.forEach(r => o.sparks(r.left + r.width / 2, r.top + 16, 12, '#39F2C3', 110)); });
        return t => {
          const go = part(t, 120, 200) * (1 - part(t, 1400, 160)), spin = -Math.pow(Math.min(t, 1400) / 1400, 1.7) * 34;
          if (go) { c.save(); c.globalAlpha *= go; c.shadowBlur = 0; for (let i = 0; i < 7; i++) { const y = B.top + ((i * 137 - t * .9) % B.height + B.height) % B.height, h = 5 + i * 5 % 22; c.fillStyle = 'rgba(200,255,240,' + (.07 + i % 3 * .06) + ')'; c.fillRect(B.left, y, B.width, h); c.fillStyle = 'rgba(255,255,255,.55)'; for (let j = 0; j < 16; j++) { const s = specks[i * 16 + j]; c.fillRect(B.left + ((s[0] + t / 2600) % 1) * B.width, y + s[1] * h, s[2], 1.500); } } c.restore(); }
          const a = back(part(t, 80, 300)) * (1 - part(t, 1560, 260)); if (a > 0) { c.save(); c.translate(cx, cy); c.scale(a * z, a * z); c.shadowBlur = 0; c.fillStyle = 'rgba(18,15,28,.94)'; c.fillRect(-250, -132, 500, 264); stroke(c, '#39F2C3', 4, 14); c.strokeRect(-250, -132, 500, 264); stroke(c, '#39F2C3', 1.4); c.strokeRect(-240, -122, 480, 244);
            [-1, 1].forEach(d => { const R = 66, tape = d < 0 ? mix(58, 34, part(t, 200, 1200)) : mix(34, 58, part(t, 200, 1200)); c.save(); c.translate(d * 128, -28); c.fillStyle = '#5A3A2C'; c.beginPath(); c.arc(0, 0, tape + 8, 0, TAU); c.fill(); stroke(c, '#F2EEFF', 4); c.beginPath(); c.arc(0, 0, R + 6, 0, TAU); c.stroke(); c.rotate(spin); for (let i = 0; i < 3; i++) { c.rotate(TAU / 3); c.fillStyle = '#39F2C3'; c.beginPath(); c.moveTo(-7, 0); c.lineTo(-11, -R); c.lineTo(11, -R); c.lineTo(7, 0); c.fill(); } c.fillStyle = '#120F1C'; c.beginPath(); c.arc(0, 0, 12, 0, TAU); c.fill(); stroke(c, '#39F2C3', 4); c.stroke(); c.restore(); });
            stroke(c, '#8a5a42', 6); c.beginPath(); c.moveTo(-186, 10); c.lineTo(-120, 76); c.lineTo(120, 76); c.lineTo(186, 10); c.stroke(); const n = Math.max(0, Math.round(mix(47, 0, part(t, 200, 1200)))); text(c, '◀◀ −' + String(n).padStart(2, '0') + ':' + String(Math.floor(t * 7 % 60)).padStart(2, '0'), 0, 103, '700 24px ' + MONO, '#FFD54A'); c.restore(); }
          const u = part(t, 1450, 260); if (u) { const s = back(u); lit.forEach(r => { stroke(c, '#39F2C3', 3, 18); c.strokeRect(r.left - 3, r.top - 3, r.width + 6, r.height + 6); }); c.save(); c.translate(cx, cy); c.scale(s, s); c.rotate(-.06); ink(c, 'UNDONE', 0, 0, '700 ' + (small ? 56 : 96) + 'px ' + DISPLAY, '#39F2C3'); c.restore(); }
        };
      },
      // Fireworks with construction lines, bunting, and drafting-table confetti.
      'launch-party'(k) {
        const { c, W, H, B, small } = k, hues = Object.values(HUE).concat('#FFD54A'), bang = Array.from({ length: small ? 6 : 9 }, (_, i) => ({ x: B.left + B.width * [.2, .75, .48, .1, .9, .32, .64, .84, .16][i], y: B.top + B.height * [.2, .14, .3, .38, .36, .1, .22, .5, .56][i], at: 260 + i * 190, h: hues[i % 6], r: rnd(70, small ? 100 : 160) }));
        const bits = Array.from({ length: small ? 70 : 150 }, () => ({ x: rnd(0, W), v: rnd(.16, .42), y: rnd(-H * .7, -10), r: rnd(0, TAU), s: rnd(6, 13), h: hues[Math.floor(rnd(0, 6))], k: Math.floor(rnd(0, 4)), w: rnd(0, 9) }));
        bang.forEach(b => later(b.at + 330, () => o.shake(4)));
        return t => {
          const p = out(part(t, 80, 600)), n = small ? 9 : 20, yy = i => B.top - 6 + Math.abs(Math.sin(i / n * Math.PI * 3)) * 26; stroke(c, '#F2EEFF', 2); path(c, Array.from({ length: n * 3 + 1 }, (_, i) => [W * i / (n * 3), yy(i / 3)]), p);
          for (let i = 0; i < n; i++) if (i / n < p) { const x0 = W * (i + .2) / n, x1 = W * (i + .8) / n; c.shadowBlur = 0; c.fillStyle = hues[i % 6]; c.beginPath(); c.moveTo(x0, yy(i + .2)); c.lineTo(x1, yy(i + .8)); c.lineTo((x0 + x1) / 2 + Math.sin(t / 160 + i) * 4, yy(i + .5) + (small ? 26 : 38)); c.fill(); }
          bang.forEach(b => { const up = part(t, b.at, 330), q = part(t, b.at + 330, 900); if (up && up < 1) { stroke(c, b.h, 3, 10, [8, 6]); const y0 = mix(B.top + B.height, b.y, out(up)); c.beginPath(); c.moveTo(b.x, y0 + 60); c.lineTo(b.x, y0); c.stroke(); } if (q && q < 1) { const R = b.r * out(q); c.save(); c.globalAlpha *= 1 - q * q; stroke(c, b.h, 1, 0, [4, 6]); c.beginPath(); c.arc(b.x, b.y, R, 0, TAU); c.stroke(); for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; stroke(c, i % 2 ? b.h : '#fff', 3, 12); c.beginPath(); c.moveTo(b.x + Math.cos(a) * R * .55, b.y + Math.sin(a) * R * .55 + q * q * 26); c.lineTo(b.x + Math.cos(a) * R, b.y + Math.sin(a) * R + q * q * 40); c.stroke(); } c.restore(); } });
          c.shadowBlur = 0; bits.forEach(b => { const y = b.y + t * b.v, xx = b.x + Math.sin(t / 380 + b.w) * 24; if (y < -20 || y > H + 20) return; c.save(); c.translate(xx, y); c.rotate(b.r + t / 400 * (b.k % 2 ? 1 : -1)); c.scale(1, Math.cos(t / 170 + b.w)); c.fillStyle = b.h; stroke(c, b.h, 2); if (b.k === 0) c.fillRect(-b.s / 2, -b.s / 3, b.s, b.s / 1.5); else if (b.k === 1) { c.beginPath(); c.moveTo(-b.s / 2, b.s / 2); c.lineTo(b.s / 2, b.s / 2); c.lineTo(-b.s / 2, -b.s / 2); c.closePath(); c.stroke(); } else if (b.k === 2) { c.beginPath(); c.arc(0, 0, b.s / 2.4, 0, TAU); c.stroke(); } else c.fillRect(-b.s, -1.500, b.s * 2, 3); c.restore(); });
        };
      }
    };
    // A small burst on the finish line for a Job that clears during Launch Party.
    function pop(r) { ['#FFD54A', '#39F2C3', '#FF8FC0', '#5AB8FF'].forEach((h, i) => setTimeout(() => o.sparks(r.left + r.width * rnd(.2, .8), r.top + r.height * rnd(.15, .5), 16, h, 130), i * 90)); }
    // Every press while an effect plays is taken here, on the window and before any other handler: a press's own later events
    // too (its release, its click), however long it is held. Reloading, zooming and the browser's own keys stay the browser's.
    let keys = {};
    const take = ev => { ev.stopImmediatePropagation(); if (ev.cancelable) ev.preventDefault(); };
    const skip = () => { if (root && performance.now() - root.born >= SKIP_MS) clear(); };
    const on = (names, f) => names.forEach(n => window.addEventListener(n, f, { capture: true, passive: false }));
    on(['pointerdown'], ev => { if (!root) { if (ev.isPrimary !== false) { press = false; fingers(false); } return; } press = true; take(ev); skip(); });
    on(['mousedown', 'pointerup', 'mouseup', 'contextmenu', 'dblclick'], ev => { if (press) take(ev); });
    // Touches and the wheel are taken only from an effect's start to the end of the press that ended it: a listener that can
    // stop scrolling slows it down, so there is none in ordinary play.
    const FINGER = ['touchstart', 'touchmove', 'touchend', 'wheel'], full = { capture: true, passive: false }, finger = ev => { if (root || press) take(ev); };
    fingers = yes => FINGER.forEach(n => window[yes ? 'addEventListener' : 'removeEventListener'](n, finger, full));
    // A click with no press before it is a key's or an assistive tool's.
    on(['click'], ev => { if (press) { take(ev); if (!root) press = false; } else if (root && ev.isTrusted) { take(ev); skip(); } });
    on(['keydown'], ev => {
      if (!root) { if (ev.repeat && keys[ev.key]) take(ev); else delete keys[ev.key]; return; }
      if (ev.ctrlKey || ev.metaKey || ev.altKey || /^(Control|Shift|Alt|AltGraph|Meta|CapsLock|F\d+)$/.test(ev.key)) return;
      take(ev);
      if (!ev.repeat) { keys[ev.key] = true; skip(); }
    });
    on(['keyup'], ev => { if (keys[ev.key]) { delete keys[ev.key]; take(ev); } });
    window.addEventListener('blur', () => { keys = {}; });
    return { play, clear, pop, still, playing: () => !!root };
  }
  return { create, LENGTH, SKIP_MS };
});
