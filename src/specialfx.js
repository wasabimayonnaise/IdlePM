// Idle PM - the Special Jobs' effects (19.0): sparks, flying pieces, jolts, the band, the stamp, the slide into the queue.
// Drawn in the page's effect layer (aria-hidden, pointer-events: none), so nothing here can take a click, change a rule or
// hold up the week. Math.random only places things on screen; the game's seeded streams are never used.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.specialfx = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MAX_FX = 90, MAX_FX_PHONE = 45; // effect pieces on screen at once; big words always get in
  const CELLS = 12;                     // pieces of an Escalation's HP bar
  const SHAKE_MS = 420, STAMP_MS = 2600, SINK_MS = 480, BAND_MS = 1750; // a band stands still for a second (0.15 to 0.74 of it)
  // HP pieces still showing: a piece stays until its last bit of HP is gone.
  function cellsLeft(left, max) { return max > 0 && left > 0 ? Math.min(CELLS, Math.ceil(left / max * CELLS - 1e-9)) : 0; }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  // layer: the effect layer. board: what a shake moves. calm(): reduced motion. phone(): the phone layout.
  function create(layer, board, calm, phone) {
    let shakeUntil = 0, timers = [];
    function live() { return layer.querySelectorAll('.sfx').length; }
    function make(cls, css, html) {
      const e = document.createElement('div');
      e.className = 'sfx ' + cls; e.style.cssText = css || '';
      if (html) e.innerHTML = html;
      return e;
    }
    // Shows an element for one animation, then removes it (the timer is for a page whose animations never run).
    function play(e, frames, ms, easing) {
      layer.appendChild(e);
      const done = function () { e.remove(); };
      if (e.animate) e.animate(frames, { duration: ms, easing: easing || 'linear', fill: 'forwards' }).onfinish = done;
      setTimeout(done, ms + 400);
    }
    function sparks(x, y, n, colour, far) {
      if (calm()) return;
      n = Math.min(n, (phone() ? MAX_FX_PHONE : MAX_FX) - live());
      for (let i = 0; i < n; i++) {
        const a = rnd(0, 360).toFixed(0), d = (rnd(0.4, 1) * far).toFixed(0);
        play(make('sfx-spark', 'left:' + x + 'px;top:' + y + 'px;width:' + rnd(8, 26).toFixed(0) + 'px;background:' + colour),
          [{ transform: 'rotate(' + a + 'deg) translateX(6px)', opacity: 1 }, { transform: 'rotate(' + a + 'deg) translateX(' + d + 'px) scaleX(.2)', opacity: 0 }], rnd(260, 620), 'cubic-bezier(.1,.7,.3,1)');
      }
    }
    function jolt(el, p) {
      if (calm() || !el || !el.animate) return;
      const x = rnd(-p, p), y = rnd(-p, p) * 0.6, r = rnd(-1, 1) * p * 0.22;
      el.animate([{ transform: 'translate(' + x + 'px,' + y + 'px) rotate(' + r + 'deg) scale(.98)' }, { transform: 'translate(' + -x / 2 + 'px,' + -y / 2 + 'px)' }, { transform: 'none' }], { duration: 130 });
    }
    // A piece of the HP bar breaks off where it was (r: its box).
    function chunk(r) {
      if (calm() || !r.width || live() >= (phone() ? MAX_FX_PHONE : MAX_FX)) return;
      play(make('sfx-chunk', 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px'), [{ transform: 'none', opacity: 1 },
        { transform: 'translate(' + rnd(10, 40) + 'px,-26px) rotate(60deg)', offset: 0.3 }, { transform: 'translate(' + rnd(30, 90) + 'px,190px) rotate(300deg)', opacity: 0 }], 750, 'ease-in');
    }
    // A Rework's bones: knocked off at a point, or all of them when it is laid to rest.
    function bones(x, y, n, far) {
      if (calm()) return;
      n = Math.min(n, (phone() ? MAX_FX_PHONE : MAX_FX) - live());
      for (let i = 0; i < n; i++) {
        const dx = rnd(-far, far);
        play(make('sfx-bone', 'left:' + (x - 6) + 'px;top:' + (y - 15) + 'px'), [{ transform: 'none' }, { transform: 'translate(' + dx * 0.6 + 'px,' + -rnd(40, 130) + 'px) rotate(' + rnd(120, 300) + 'deg)', offset: 0.4, easing: 'ease-in' },
          { transform: 'translate(' + dx + 'px,260px) rotate(' + rnd(400, 800) + 'deg)', opacity: 0 }], rnd(700, 1100), 'ease-out');
      }
    }
    // The crack in the board a Rework comes out of and drops back into (x, y: its middle).
    function crack(x, y) {
      if (calm()) return;
      const e = make('sfx-crack', 'left:' + x + 'px;top:' + y + 'px', '<svg viewBox="0 0 320 40"><path d="M0 22L38 16L62 27L104 12L140 25L178 14L214 28L252 15L284 24L320 18M104 12L92 0M214 28L228 40M62 27L50 38"/></svg>');
      e.dataset.test = 'rework-crack';
      play(e, [{ opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], 900);
    }
    // A missed Rework drops back: a still copy of it (g: { html, cls, css, h }) sinks behind the line at its feet.
    function sink(g) {
      if (calm()) return;
      const e = make('sfx-sink', '', '<div class="' + g.cls + '" style="' + g.css + ';clip-path:inset(-130px -260px 0)">' + g.html + '</div>');
      e.dataset.test = 'rework-sink';
      play(e, [{ opacity: 1 }, { opacity: 1 }], SINK_MS);
      const body = e.querySelector('.rw-body');
      if (body.animate) body.animate([{ transform: 'none' }, { transform: 'translateY(-14px)', offset: 0.2, easing: 'ease-in' }, { transform: 'translateY(' + (g.h + 110) + 'px)' }], { duration: SINK_MS, fill: 'forwards' });
    }
    // Only the board moves: the dock and the perk hand are fixed, and stay where they are.
    function shake(p) {
      if (calm() || !board.animate) return;
      const k = [];
      for (let i = 0; i < 9; i++) { const f = p * (1 - i / 9); k.push({ transform: 'translate(' + rnd(-f, f) + 'px,' + rnd(-f, f) + 'px)' }); }
      k.push({ transform: 'none' });
      shakeUntil = Date.now() + SHAKE_MS + 40;
      board.animate(k, { duration: SHAKE_MS, id: 'sfx-shake' });
    }
    function flash(colour, o) { if (!calm()) play(make('sfx-flash', 'background:' + colour), [{ opacity: o }, { opacity: 0 }], 320); }
    // A word where something happened ("BROKEN!", "BONUS MISSED"): it rises, or only fades with reduced motion.
    function word(x, y, text, colour, size, ms, test) {
      const e = make('sfx-word', 'left:' + x + 'px;top:' + y + 'px;color:' + colour + ';font-size:' + size + 'px', text), at = 'translate(-50%,-50%)';
      if (test) e.dataset.test = test;
      play(e, calm() ? [{ transform: at, opacity: 1 }, { transform: at, opacity: 1, offset: 0.6 }, { transform: at, opacity: 0 }]
        : [{ transform: at + ' scale(1.5)', opacity: 1 }, { transform: at + ' translateY(-34px)', opacity: 1, offset: 0.5 }, { transform: at + ' translateY(-70px) scale(.9)', opacity: 0 }], calm() ? Math.max(ms, 1200) : ms, 'ease-out');
      const half = e.offsetWidth / 2 + 6, vw = document.documentElement.clientWidth; // whole on screen
      e.style.left = Math.round(Math.max(half, Math.min(vw - half, x))) + 'px';
    }
    function band(text, small, gold) {
      const e = make('sfx-band' + (gold ? ' gold' : ''), '', text + '<small>' + small + '</small>'), r = ' rotate(-4deg)';
      e.dataset.test = gold ? 'gold-band' : 'boss-band';
      play(e, calm() ? [{ transform: r, opacity: 0 }, { transform: r, opacity: 1, offset: 0.1 }, { transform: r, opacity: 1, offset: 0.85 }, { transform: r, opacity: 0 }]
        : [{ transform: 'translateX(-110%)' + r, easing: 'cubic-bezier(.1,.8,.2,1)' }, { transform: 'translateX(0)' + r, offset: 0.15 }, { transform: 'translateX(0)' + r, offset: 0.74, easing: 'ease-in' }, { transform: 'translateX(110%)' + r }], BAND_MS);
    }
    // Returns how long it plays.
    function stamp(text, small, colour, colour2, test) {
      const e = make('sfx-stamp', '--k:' + colour, text + '<small>' + small + '</small>'), at = 'translate(-50%,-50%) rotate(-7deg)';
      e.dataset.test = test || 'boss-stamp';
      play(e, calm() ? [{ transform: at, opacity: 0 }, { transform: at, opacity: 1, offset: 0.08 }, { transform: at, opacity: 1, offset: 0.9 }, { transform: at, opacity: 0 }]
        : [{ transform: at + ' scale(3.2)', opacity: 0 }, { transform: at + ' scale(.94)', opacity: 1, offset: 0.08 }, { transform: at, offset: 0.12 }, { transform: at, opacity: 1, offset: 0.9 }, { transform: at + ' scale(1.05)', opacity: 0 }], STAMP_MS);
      if (calm()) return STAMP_MS;
      timers.push(setTimeout(function () { // it lands
        shake(phone() ? 8 : 16); flash(colour, 0.35);
        for (let i = 0; i < 4; i++) sparks(window.innerWidth / 2 + rnd(-200, 200) * (phone() ? 0.5 : 1), window.innerHeight * 0.48, 14, i % 2 ? colour : colour2, phone() ? 220 : 420);
      }, 200));
      return STAMP_MS;
    }
    // The Job that made room: a copy of its queue tile slides from its slot to its new place, which is outlined for a
    // moment. Reduced motion: the outline only.
    function slide(html, from, to) {
      const box = function (r) { return 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px'; };
      const ring = make('sfx-ring', box(to)); ring.dataset.test = 'bump-ring';
      play(ring, [{ opacity: 0 }, { opacity: calm() ? 1 : 0, offset: 0.3 }, { opacity: 1, offset: 0.35 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], 1600);
      if (calm() || !html || !from) return;
      const e = make('sfx-slide', 'left:' + from.left + 'px;top:' + from.top + 'px;width:' + from.width + 'px', html);
      e.dataset.test = 'bump-slide';
      const d = 'translate(' + (to.left - from.left) + 'px,' + (to.top - from.top) + 'px)';
      play(e, [{ transform: 'none', opacity: 1 }, { transform: 'none', opacity: 1, offset: 0.2, easing: 'cubic-bezier(.4,0,.2,1)' }, { transform: d, opacity: 1, offset: 0.85 }, { transform: d, opacity: 0 }], 800);
    }
    // A tile that just took its slot.
    function enter(el) {
      if (calm() || !el || !el.animate) return;
      el.animate([{ transform: 'translateX(-60px) scale(.9)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,1.4,.4,1)' });
    }
    // Everything off the screen at once (a popup, the end of the run). keepStamp: a pause leaves a stamp playing.
    function clear(keepStamp) {
      timers.forEach(clearTimeout); timers = [];
      layer.querySelectorAll('.sfx, .fx-bubble.hit').forEach(function (e) { if (!keepStamp || !e.classList.contains('sfx-stamp')) e.remove(); });
      if (board.getAnimations) board.getAnimations().forEach(function (a) { if (a.id === 'sfx-shake') a.cancel(); });
      shakeUntil = 0;
    }
    return { sparks: sparks, flash: flash, jolt: jolt, chunk: chunk, bones: bones, crack: crack, sink: sink, shake: shake, word: word, band: band, stamp: stamp, slide: slide, enter: enter, clear: clear,
      // While the board shakes its boxes are off by a few pixels: the page must not measure its layout from them.
      shaking: function () { return Date.now() < shakeUntil; } };
  }
  return { create: create, cellsLeft: cellsLeft, CELLS: CELLS, SINK_MS: SINK_MS, MAX_FX: MAX_FX, MAX_FX_PHONE: MAX_FX_PHONE };
});
