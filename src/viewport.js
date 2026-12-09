// Idle PM - viewport check: what the page is laid out at, and anything that reaches past the screen's sides.
//
// IdlePM.viewport.measure() is used by the browser tests. With ?debug=viewport in the URL a small readout shows the same
// values on screen (for checking a real phone); without it nothing is drawn and nothing runs.
//
// Why it matters: iOS WebKit lays a page that is wider than the screen out wider still ("shrink to fit"), and past 600px
// (on a mouse, or a touch screen held sideways) the phone layout gives way to the narrow board. So nothing on a phone may
// reach past the screen's sides. It also holds the phone condition itself (below).
(function (root) {
  'use strict';
  // ---------- the phone condition (the one definition for the code) ----------
  // The phone layout (design/phone.md) applies when EITHER rule matches:
  //   width:          600px or less (every phone in portrait at normal settings);
  //   touch-portrait: the main input is touch and the screen is held upright, up to 760px wide (a phone whose zoom or
  //                   display-size setting lays pages out wider than usual, a small tablet held upright).
  // A mouse at any width and a touch screen held sideways keep the board for their width. styles.css's phone block uses
  // exactly PHONE_QUERY as its media query (a unit test checks the two texts match), so the CSS and the code never disagree.
  const PHONE_RULES = [
    ['width', '(max-width: 600px)'],
    ['touch-portrait', '(pointer: coarse) and (orientation: portrait) and (max-width: 760px)']
  ];
  const PHONE_QUERY = PHONE_RULES.map(function (r) { return r[1]; }).join(', ');
  const phoneMQ = root.matchMedia(PHONE_QUERY);
  // Which rule turns the phone layout on: 'width', 'touch-portrait' or 'none'.
  function phoneRule() {
    for (let i = 0; i < PHONE_RULES.length; i++) if (root.matchMedia(PHONE_RULES[i][1]).matches) return PHONE_RULES[i][0];
    return 'none';
  }
  // A short readable name for an element: #id, else tag.first-class, with its data-test hook.
  function label(e) {
    if (e.id) return '#' + e.id;
    const cls = typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/)[0] : '';
    const hook = e.getAttribute('data-test');
    return e.tagName.toLowerCase() + cls + (hook ? '[' + hook + ']' : '');
  }
  // The frames' overshooting pencil strokes are decoration and meant to be clipped by their panel; screen-reader-only text
  // is 1px; the drawing inside an <svg> is clipped by the svg.
  function decoration(e) {
    if (e.closest('.sr-only')) return true;
    if (e.classList && (e.classList.contains('ln') || e.classList.contains('rule'))) return true; // strokes (sheet.js); a phone sheet's run past the screen (15.1)
    return !!(e.ownerSVGElement);
  }
  // True when an ancestor between e and the page cuts it off at the screen (clips sideways and sits inside the screen).
  function clipped(e, vw) {
    if (getComputedStyle(e).position === 'fixed') return false;
    for (let p = e.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowX !== 'visible') { const r = p.getBoundingClientRect(); if (r.left >= -0.5 && r.right <= vw + 0.5) return true; }
      if (cs.position === 'fixed') return false;
    }
    return false;
  }
  function measure() {
    const de = document.documentElement, vw = de.clientWidth;
    const out = [];
    let widest = null;
    document.body.querySelectorAll('*').forEach(function (e) {
      if (!e.getClientRects().length || getComputedStyle(e).visibility === 'hidden') return;
      const r = e.getBoundingClientRect();
      if (!r.width) return;
      const past = Math.max(r.right - vw, -r.left);
      if (past <= 0.5) return;
      const deco = decoration(e), clip = clipped(e, vw);
      if (deco && clip) return; // a clipped stroke: as designed
      out.push({ el: e, past: past, clip: clip, text: label(e) + ' ' + Math.round(r.left) + '..' + Math.round(r.right) + (clip ? ' (clipped)' : '') });
      if (!widest || past > widest.past) widest = { past: past, text: label(e) + ' ' + Math.round(r.width) + 'px, ' + Math.round(r.left) + '..' + Math.round(r.right) };
    });
    // Report the outermost elements only (a wide panel, not each of its children).
    const top = out.filter(function (o) { return !out.some(function (p) { return p !== o && p.el.contains(o.el); }); });
    const vv = root.visualViewport;
    return {
      innerWidth: root.innerWidth, clientWidth: vw, visualWidth: vv ? Math.round(vv.width * 10) / 10 : null,
      visualScale: vv ? Math.round(vv.scale * 100) / 100 : null, screenWidth: root.screen ? root.screen.width : null, dpr: root.devicePixelRatio,
      phone: phoneMQ.matches, phoneRule: phoneRule(),
      pointer: root.matchMedia('(pointer: coarse)').matches ? 'coarse' : root.matchMedia('(pointer: fine)').matches ? 'fine' : 'none',
      orientation: root.matchMedia('(orientation: portrait)').matches ? 'portrait' : 'landscape', pageWidth: Math.max(de.scrollWidth, document.body.scrollWidth),
      wide: top.map(function (o) { return o.text; }), // past a side, clipped or not
      escaping: top.filter(function (o) { return !o.clip; }).map(function (o) { return o.text; }), // past a side and nothing clips it
      widest: widest ? widest.text : null
    };
  }
  root.IdlePM = root.IdlePM || {};
  root.IdlePM.viewport = { measure: measure, PHONE_RULES: PHONE_RULES, PHONE_QUERY: PHONE_QUERY, phoneMQ: phoneMQ, phoneRule: phoneRule };

  if (!/[?&]debug=viewport(&|$)/.test(root.location.search)) return;
  // ---------- the readout (?debug=viewport only) ----------
  const box = document.createElement('div');
  box.setAttribute('data-test', 'viewport-readout');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:fixed;left:4px;top:4px;z-index:100;max-width:calc(100vw - 8px);box-sizing:border-box;padding:4px 6px;' +
    'font:400 10px/1.35 ui-monospace,monospace;color:#fff;background:rgba(0,0,0,.82);border:1px solid #f5c542;pointer-events:none;' +
    'white-space:pre-wrap;overflow-wrap:anywhere';
  // The first sample (at page load) stays on screen beside the current one, with every change of layout width since: if a
  // phone widens the page after it loads, the first line shows what was widest before it did.
  let first = null, lastW = null;
  const changes = [];
  const t0 = Date.now();
  function line(m) {
    return 'innerWidth ' + m.innerWidth + ' · clientWidth ' + m.clientWidth + ' · visualViewport ' + m.visualWidth + ' (×' + m.visualScale + ')\n' +
      '  pointer ' + m.pointer + ' · ' + m.orientation + ' · phone layout: ' + (m.phone ? 'ON by ' + m.phoneRule : 'off (none)') + ' · page ' + m.pageWidth + '\n' +
      '  widest: ' + (m.widest || 'nothing past the sides') + (m.wide.length > 1 ? ' (+' + (m.wide.length - 1) + ' more)' : '');
  }
  function update() {
    if (!box.isConnected) document.body.appendChild(box);
    box.style.display = 'none'; // never measure the readout itself
    const m = measure();
    box.style.display = '';
    if (!first) first = m;
    if (m.innerWidth !== lastW) { changes.push(((Date.now() - t0) / 1000).toFixed(1) + 's ' + m.innerWidth); lastW = m.innerWidth; }
    box.textContent = 'release ' + (root.IDLEPM_RELEASE || '?') + ' · screen ' + m.screenWidth + ' · dpr ' + m.dpr + ' · widths: ' + changes.slice(-4).join(', ') + '\n' +
      'AT LOAD ' + line(first) + '\nNOW ' + line(m);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', update); else update();
  root.addEventListener('resize', update);
  if (root.visualViewport) root.visualViewport.addEventListener('resize', update);
  root.setInterval(update, 1000);
})(window);
