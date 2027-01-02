// Browser flows. Elements are found ONLY through data-test hooks (see README.md) and game state is read through the
// dev-console handle window.idlePMState, so the restyle can change classes, colors and layout freely.
'use strict';
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { sleep, fnExpr, firstDiff } = require('./util');

const ROOT = path.resolve(__dirname, '..', '..');
const fileUrl = (name, query) => pathToFileURL(path.join(ROOT, name)).href + (query ? '?' + query : '');
const STAGES = ['stage-ce', 'stage-design', 'stage-permit', 'stage-construction', 'stage-activation', 'stage-cleared'];

// ---------- in-page helpers (run inside the page; they may not use outside variables) ----------
// 27.0: what an older record had already earned is said once, in a popup. Flows about something else close it (not with g.keepOld).
function pageCloseOld() { const b = document.querySelector('[data-test="ach-old-close"]'); if (b) b.click(); return !!b; }
function pageStatus() {
  const s = window.idlePMState, d = document.querySelector('[data-test="dialog"]');
  return { loaded: !!s, phase: s && s.phase, week: s && s.week, paused: s && s.paused, issue: !!(s && s.issue), simMs: s && s.simMs,
    speed: s && window.IdlePM.engine.speedName(s), tokens: s && s.tokens, screen: d ? d.getAttribute('data-test-screen') : null };
}
// 17.1: is the start screen showing (and on top, not under a popup)? 'running' while its intro plays, else 'done'.
function pageStartState() {
  const el = document.getElementById('start');
  return el && !el.hidden && !el.classList.contains('st-off') ? el.dataset.intro : null;
}
// Scroll a hooked element into view and return a point where a real click lands on it, or why it can't be clicked.
function pagePoint(hook, index, within) {
  const root = within ? document.querySelector('[data-test="' + within + '"]') : document;
  const all = root ? Array.from(root.querySelectorAll('[data-test="' + hook + '"]')) : [];
  const el = all[index || 0];
  if (!el) return { error: 'no element [data-test="' + hook + '"]' + (index ? ' #' + index : '') + (within ? ' in ' + within : '') + ' (found ' + all.length + ')' };
  el.scrollIntoView({ block: 'center', inline: 'center' });
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return { error: hook + ' is not visible' };
  if (el.disabled || el.getAttribute('aria-disabled') === 'true') return { error: hook + ' is disabled' };
  if (el.closest('[inert]')) return { error: hook + ' is inert (behind a dialog)' };
  for (const [fx, fy] of [[0.5, 0.5], [0.5, 0.25], [0.25, 0.5], [0.75, 0.75]]) {
    const x = r.left + r.width * fx, y = r.top + r.height * fy;
    const at = document.elementFromPoint(x, y);
    if (at && (at === el || el.contains(at))) return { x: Math.round(x), y: Math.round(y) };
  }
  const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { error: hook + ' is covered by ' + (at ? (at.getAttribute('data-test') || at.tagName + '.' + at.className) : 'nothing') };
}
// The popup frame's size (rounded to whole px) and the viewport.
// The tech tree and Abilities picker frame on a desktop (styles.css, Build 15.0): as tall as the window allows up to 900px,
// as wide as keeps its map area at 1.65 : 1 (214px of header, tabs and footer; 310px of side column and padding).
function treeFrame(vw, vh) {
  const h = Math.min(900, vh - 24), w = Math.min(vw - 24, (h - 214) * 1.65 + 310);
  return Math.round(w) + 'x' + Math.round(h);
}
function pageFrame() {
  const d = document.querySelector('[data-test="dialog"]'), r = d.getBoundingClientRect();
  // 15.1: how much empty room the body leaves under its content (0 when it fits its content), and whether it scrolls.
  const body = d.querySelector('[data-test="popup-body"]');
  let free = 0, scrolls = false;
  if (body) {
    const br = body.getBoundingClientRect(), cs = getComputedStyle(body);
    const kids = Array.from(body.children).filter(function (k) { return k.getClientRects().length && getComputedStyle(k).position !== 'absolute'; });
    const bottom = kids.length ? Math.max.apply(null, kids.map(function (k) { return k.getBoundingClientRect().bottom; })) : br.top + parseFloat(cs.paddingTop);
    free = Math.round(br.bottom - parseFloat(cs.paddingBottom) - bottom);
    const stack = body.querySelector('.report-panel');
    scrolls = body.scrollHeight > body.clientHeight + 1 || (!!stack && stack.scrollHeight > stack.clientHeight + 1);
  }
  // Build 16: a draft of 4 or 5 cards (or with a reserved card) is wider, so its cards stay in one row; "Replace your
  // reserved card?" is narrower (design-system.md, "Popups").
  const width = d.querySelector('.offers.wider') ? 1200 : d.querySelector('.offers.wide') ? 1040 : d.querySelector('.rr-swap') ? 560 : d.querySelector('.pm-side.alone') ? 520 : 880;
  return { size: Math.round(r.width) + 'x' + Math.round(r.height), w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), y: Math.round(r.top), bottom: Math.round(r.bottom),
    vw: innerWidth, vh: innerHeight, free: free, scrolls: scrolls, screen: d.getAttribute('data-test-screen'), width: width };
}
// Scrolling inside the popup (15.1): a popup as tall as the screen scrolls its body (or a tabbed report its tab stack)
// up and down, never sideways; the Stats / history / Menu panels scroll in their own panel; nothing else may scroll.
function pageScroll() {
  const b = document.querySelector('[data-test="popup-body"]');
  if (!b) return null;
  const allowed = '.report-panel, .tab-sizer, [data-test="stats-panel"], [data-test="history-panel"], [data-test="ach-panel"], #menu-panel';
  const over = [];
  if (b.scrollWidth > b.clientWidth + 1) over.push('popup-body scrolls sideways ' + b.scrollWidth + '>' + b.clientWidth);
  b.querySelectorAll(".report-panel").forEach(function (e) { if (e.scrollWidth > e.clientWidth + 1) over.push('report-stack scrolls sideways'); });
  b.querySelectorAll('*').forEach(function (e) {
    if (e.matches(allowed) || e.closest(allowed)) return;
    const cs = getComputedStyle(e);
    if (/(auto|scroll)/.test(cs.overflowY + cs.overflowX) && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1)) over.push((e.getAttribute('data-test') || e.className) + ' ' + e.scrollHeight + '>' + e.clientHeight + ', ' + e.scrollWidth + '>' + e.clientWidth);
  });
  return { over: over, vw: innerWidth, vh: innerHeight, screen: document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen') };
}
// The sizes where popups are checked. 15.1: a popup is as tall as its content, up to the screen (desktop: less 12px a
// side, centred, 880 wide; phone, up to 760px wide: a sheet at the bottom, the screen's width, up to the screen less 40px),
// then its body scrolls. The tabbed screens (Menu, Stats, history) keep a fixed frame: 880 x 620 on the desktop, the
// screen's width by the screen less 40px on a phone.
const CHECKED = ['1440x900', '390x844', '360x800', '375x667', '430x932', '612x1300', '744x1133'];
const FIXED = ['menu', 'stats', 'history', 'achievements'];
function frameRule(f) {
  const phone = f.vw <= 760, maxH = phone ? f.vh - 40 : f.vh - 24;
  const problems = [];
  if (phone) {
    if (f.w !== f.vw) problems.push('width ' + f.w + ', not the screen\'s ' + f.vw);
    if (Math.abs(f.bottom - f.vh) > 1) problems.push('not at the bottom of the screen (bottom ' + f.bottom + ' of ' + f.vh + ')');
  } else if (f.w !== Math.min(f.width || 880, f.vw - 24)) problems.push('width ' + f.w + ', not ' + Math.min(f.width || 880, f.vw - 24));
  if (FIXED.indexOf(f.screen) >= 0) {
    const h = phone ? f.vh - 40 : Math.min(620, f.vh - 24);
    if (Math.abs(f.h - h) > 1) problems.push('height ' + f.h + ', not the fixed ' + h);
    return problems;
  }
  if (f.h > maxH + 1) problems.push('taller than the screen allows (' + f.h + ' > ' + maxH + ')');
  if (f.scrolls && Math.abs(f.h - maxH) > 1) problems.push('scrolls at ' + f.h + ' tall, below the ' + maxH + ' it may grow to');
  if (!f.scrolls && f.free > 3) problems.push(f.free + 'px empty under the content');
  return problems;
}
// The selected choice card: is its Selected tab fully visible (points across it hit-test to the tab: nothing clips or covers it),
// and does every card's own content stay inside the card (so only the tab hangs out)?
function pageSelectedTab() {
  const d = document.querySelector('[data-test="dialog"]');
  const sel = d.querySelector('.choices > [role="radio"][aria-checked="true"]');
  const out = { selected: !!sel, tab: null, spill: [] };
  d.querySelectorAll('.choices > [role="radio"]').forEach(function (c) {
    const r = c.getBoundingClientRect();
    c.querySelectorAll('*').forEach(function (e) {
      // The drafted frame (16.1: its lines run past the corners) and its marks sit outside the card by design.
      if (e.closest('.selt, .stamp, .strike, .cf, .cf-fill, svg.years') /* the picture clips its own line */ || !e.getClientRects().length) return;
      const b = e.getBoundingClientRect();
      if (b.width && b.height && (b.left < r.left - 1 || b.right > r.right + 1 || b.top < r.top - 1 || b.bottom > r.bottom + 1)) out.spill.push((c.getAttribute('data-test') || '') + ' ' + (e.getAttribute('class') || e.tagName));
    });
  });
  if (!sel) return out;
  const t = sel.querySelector('.selt'), b = t.getBoundingClientRect(), cr = sel.getBoundingClientRect();
  // Points across the pill, inside its rounded ends (the selected card may also tilt a little).
  const pts = [0.2, 0.5, 0.8].flatMap(function (fx) { return [0.25, 0.5, 0.75].map(function (fy) { return [b.left + b.width * fx, b.top + b.height * fy]; }); });
  out.tab = { h: Math.round(b.height), below: Math.round(b.bottom - cr.bottom), seen: pts.every(function (p) { const at = document.elementFromPoint(p[0], p[1]); return !!at && (at === t || t.contains(at)); }), text: t.textContent };
  return out;
}
// Popups that must fit their frame with no scrolling at 1440 x 900 and at 390 x 844 (only Stats, Game history and the Menu may scroll).
// Build 15.0, the phone issue popup (before and after choosing): its cards are full-width rows in the order Safe, Risky,
// ability; every text in a row and the stamp show in full inside the row (nothing clamped or cut); the body may scroll
// up and down inside the popup, never sideways. The stamp's slam is finished first so it is measured at rest.
function pageIssueRows() {
  const d = document.querySelector('[data-test="dialog"]'), body = d.querySelector('[data-test="popup-body"]'), ch = d.querySelector('.choices');
  d.querySelectorAll('.istamp').forEach((e) => e.getAnimations().forEach((a) => a.finish()));
  const cards = Array.from(ch.children).filter((c) => c.classList.contains('ocard')), cr = ch.getBoundingClientRect(), problems = [];
  const order = cards.map((c) => c.getAttribute('data-test').replace('issue-', ''));
  // 18.0 step 4: a covered issue has its one card (spec 5.3).
  if (order.join() !== 'covered' && order.join() !== ['safe', 'risky'].concat(cards.length === 3 ? ['ability'] : []).join()) problems.push('order ' + order.join());
  let prev = -Infinity;
  cards.forEach((c) => {
    const r = c.getBoundingClientRect(), name = c.getAttribute('data-test');
    if (Math.abs(r.left - cr.left) > 1 || Math.abs(r.right - cr.right) > 1 || r.width < cr.width - 2) problems.push(name + ' is not a full-width row');
    if (r.top < prev - 0.5) problems.push(name + ' is not below the row before it');
    prev = r.bottom;
    // Every line of text inside its row (3px allowed for a glyph's overhang), and none under the stamp (its tilted box).
    const stamp = c.querySelector('.istamp'), sr = stamp ? stamp.getBoundingClientRect() : null;
    const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!n.textContent.trim() || n.parentElement.closest('.selt, .istamp')) continue;
      const rg = document.createRange(); rg.selectNodeContents(n);
      for (const q of rg.getClientRects()) {
        if (!q.width) continue;
        if (q.left < r.left - 3 || q.right > r.right + 3 || q.top < r.top - 3 || q.bottom > r.bottom + 3) { problems.push(name + ' text "' + n.textContent.trim().slice(0, 24) + '" is outside its row'); break; }
        if (sr && q.left < sr.right && q.right > sr.left && q.top + 2 < sr.bottom && q.bottom - 2 > sr.top) { problems.push(name + ' text "' + n.textContent.trim().slice(0, 24) + '" is under the stamp'); break; }
      }
    }
    c.querySelectorAll('.ohead, .otitle, .orow, .opct, .otext, .ofoot, .istamp, .istamp-ink').forEach((e) => {
      if (!e.getClientRects().length) { if (!e.closest('.ohead .label')) problems.push(name + ' ' + e.className + ' is not shown'); return; }
      const b = e.getBoundingClientRect();
      if (b.left < r.left - 1 || b.right > r.right + 1 || b.top < r.top - 1 || b.bottom > r.bottom + 1) problems.push(name + ' ' + e.className + ' is outside its row');
      const cs = getComputedStyle(e), clips = cs.overflowX !== 'visible' || cs.overflowY !== 'visible' || (cs.webkitLineClamp && cs.webkitLineClamp !== 'none');
      if (clips && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1)) problems.push(name + ' ' + e.className + ' is cut (' + e.scrollWidth + 'x' + e.scrollHeight + ' in ' + e.clientWidth + 'x' + e.clientHeight + ')');
      if (e.dataset.fit === 'clamp') problems.push(name + ' ' + e.className + ' is clamped');
    });
  });
  if (body.scrollWidth > body.clientWidth + 1) problems.push('the body scrolls sideways');
  const scrolls = body.scrollHeight > body.clientHeight + 1;
  if (scrolls && !/(auto|scroll)/.test(getComputedStyle(body).overflowY)) problems.push('the body overflows without scrolling');
  return { problems: problems, order: order.join(), scrolls: scrolls, text: ch.textContent, stamps: Array.from(d.querySelectorAll('.istamp-ink'), (e) => e.textContent) };
}
const NO_SCROLL = ['opening', 'draft', 'week-ready', 'upgrade', 'replace', 'issue', 'issue-result', 'recap', 'newrun', 'confirm-new', 'confirm-import', 'confirm-clear', 'passive'];
// Text that had to step down one size (sm) or clamp (clamp) to fit a fixed card, by card name.
function pageFit() {
  return Array.from(document.querySelectorAll('[data-test="dialog"] [data-fit]'), function (e) {
    const c = e.closest('.pcard, .ocard, .mcard');
    return (c.querySelector('.pc-name, .otitle, .perk-name').textContent) + (c.classList.contains('mcard') ? ' (mini)' : '') + (c.classList.contains('ocard') ? ' (' + c.getAttribute('data-test') + ')' : ' [' + (c.getAttribute('data-perk') || '') + ' ' + (c.getAttribute('data-rarity') || 'FC') + ']') + ': ' + e.dataset.fit;
  });
}
// 18.0: an issue's cards (desktop, before and after choosing) never shrink or cut their text: no smaller size, no clamp, nothing overflowing a card,
// and every card in the row as tall as the tallest.
function pageIssueCards() {
  const problems = [], cards = Array.from(document.querySelectorAll('[data-test="dialog"] .choices.issue-choices > .ocard'));
  // The result's stamp comes down from 1.4 times its size, past its card's edge. What counts is where it lands: its animation is put at
  // its end while the cards are measured, and back again, all in one go, so nothing has to be waited for. Chrome can go on reporting the
  // height from the stamp's first, large moment until the card is laid out again (283 with everything inside 258): so each card is.
  const landing = [];
  document.querySelectorAll('[data-test="dialog"] .istamp').forEach(function (e) { e.getAnimations().forEach(function (a) { landing.push([a, a.currentTime]); a.currentTime = a.effect.getComputedTiming().endTime; }); });
  if (landing.length) cards.forEach(function (c) { const was = c.style.paddingBottom; c.style.paddingBottom = '17px'; void c.offsetHeight; c.style.paddingBottom = was; });
  cards.forEach(function (c) {
    const name = c.getAttribute('data-test');
    if (c.querySelector('.eff-clamp')) problems.push(name + ' clamps its text');
    if (c.querySelector('.eff-sm, [data-fit]')) problems.push(name + ' shrinks its text');
    if (c.scrollHeight > c.clientHeight + 1) problems.push(name + ' overflows (' + c.scrollHeight + ' > ' + c.clientHeight + ')');
    c.querySelectorAll('.otext, .otitle').forEach(function (t) { if (t.scrollHeight > t.clientHeight + 1 || t.scrollWidth > t.clientWidth + 1) problems.push(name + ' cuts "' + t.textContent.slice(0, 40) + '"'); });
  });
  const hs = cards.map(function (c) { return Math.round(c.getBoundingClientRect().height); });
  if (hs.length && Math.max.apply(null, hs) - Math.min.apply(null, hs) > 1) problems.push('cards of different heights: ' + hs.join(', '));
  landing.forEach(function (x) { x[0].currentTime = x[1]; });
  return { problems: problems, heights: hs };
}
// The full game state minus fields that keep changing while a page is merely open.
function pageFingerprint() {
  return JSON.parse(JSON.stringify(window.idlePMState, function (k, v) { return k === 'visibleMs' || k === 'lastRealMs' ? undefined : v; }));
}
// Progress of every active unit (job-level or housing), keyed by job.
function pageProgress() {
  const out = {};
  window.idlePMState.jobs.forEach(function (j) {
    const units = j.cur ? [j.cur] : j.h || [];
    out[j.id] = units.map(function (u) { return u.progress || 0; });
  });
  return out;
}

const PM_TILES = ['none', 'dana', 'theo', 'jules', 'hank', 'priya', 'rosalind', 'mina', 'vic', 'gordon', 'peg', 'random'];
// ---------- a game page driven through hooks ----------
class Game {
  constructor(env, page) { this.env = env; this.page = page; }
  run(fn, ...args) { return this.page.js(fnExpr(fn, args)); }
  status() { return this.run(pageStatus); }
  // 17.1: every page load opens on the start screen. goto skips its intro and, with nothing saved, presses New run (the
  // seed field holds ?seed=, so the run starts as a page load used to); with a save it stays on the start screen.
  // { stay: true } stays on it either way; { intro: true } does not skip the intro either.
  async goto(query, opts) {
    opts = opts || {};
    await this.page.goto(fileUrl('index.html', query));
    await this.waitFor(() => !!window.IdlePM, [], 10000, 'game scripts loaded');
    if (opts.intro) return;
    await this.waitStart();
    if (!opts.stay && !(await this.count('start-continue'))) { await this.press('start-newrun'); await this.pickLength(opts.length, opts.pm); await this.waitFor(() => !!window.idlePMState, [], 10000, 'the new run'); }
  }
  // 25.0: the length cards are up: choose one (1, 3, 5 or 0, Endless, which is how every run before lengths played).
  // 26.0: then who runs it (No PM unless one is named).
  async pickLength(years, pm) {
    await this.waitScreen('lengths');
    await this.pick('length-pick', [1, 3, 5, 0].indexOf(years || 0), 'length-choose');
    await this.pressPast('length-choose', 'lengths');
    await this.pickPm(pm);
  }
  async pickLengthOnly(years) { await this.waitScreen('lengths'); await this.pick('length-pick', [1, 3, 5, 0].indexOf(years), 'length-choose'); await this.pressPast('length-choose', 'lengths'); await this.waitScreen('pms'); }
  async pickPm(pm) {
    await this.waitScreen('pms');
    await this.press('pm-pick', PM_TILES.indexOf(pm || 'none'), 'dialog');
    await this.pressPast('pm-choose', 'pms');
  }
  // 17.1: the start screen is up; its intro is skipped (a press on the dimmed board beside the sheet, which only skips) and
  // it has finished drawing. A phone flow (this.touch) skips with a tap.
  async waitStart(timeout) {
    await this.waitFor(pageStartState, [], timeout || 10000, 'the start screen');
    if (await this.run(() => document.getElementById('start').dataset.intro === 'running')) {
      const p = await this.run(() => { const r = document.querySelector('[data-test="start-sheet"]').getBoundingClientRect(); return { x: Math.max(2, Math.round(r.left / 2)), y: Math.max(2, Math.round(r.top / 2)) }; });
      if (this.touch) await this.page.tap(p.x, p.y); else await this.page.click(p.x, p.y);
    }
    await this.waitFor(() => document.getElementById('start').dataset.intro === 'done', [], 5000, 'the start screen\'s intro done');
    if (this.keepOld) return;
    await this.run(pageCloseOld);
    // Firefox, for some 40 ms after a reload that restores a scrolled page, finds nothing under the pointer there.
    await this.waitFor(() => { const a = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return !!a && !!a.closest('#start'); }, [], 2000, 'the start screen under the pointer');
  }
  press(hook, index, within) { return this.touch ? this.tap(hook, index, within) : this.click(hook, index, within); }
  async waitFor(fn, args, timeout, label) {
    const end = Date.now() + (timeout || 10000);
    let last;
    while (Date.now() < end) {
      last = await this.run(fn, ...(args || []));
      if (last) return last;
      await sleep(80);
    }
    throw new Error('timed out waiting for ' + (label || fn.name) + (last !== undefined ? ' (last: ' + JSON.stringify(last).slice(0, 120) + ')' : ''));
  }
  // Wait for a popup, then check its frame: at the 1440 x 900 desktop size every popup is exactly 880 x 620 (PopupFrame),
  // except the tech tree and the Abilities picker, which share a larger frame since Build 15.0 (treeFrame).
  async waitScreen(screen, timeout) {
    await this.pressedPast(screen);
    if (!this.keepOld && screen !== 'ach-old') await this.run(pageCloseOld);
    await this.waitFor((s, keep) => { const d = document.querySelector('[data-test="dialog"]'), at = d && d.getAttribute('data-test-screen'); if (at === 'ach-old' && at !== s && !keep) document.querySelector('[data-test="ach-old-close"]').click(); return at === s; }, [screen, !!this.keepOld], timeout, 'popup "' + screen + '"');
    const f = await this.run(pageFrame), vp = f.vw + 'x' + f.vh, tree = screen === 'tree' || screen === 'tree-abilities';
    if (tree && f.vw > 760) { const want = treeFrame(f.vw, f.vh); if (f.size !== want) throw new Error('popup "' + screen + '" frame is ' + f.size + ' at ' + vp + ', not ' + want); }
    else if (!tree && CHECKED.indexOf(vp) >= 0) {
      // A frame that grows with content can still be settling (fonts, the stamp): look again before failing.
      let bad = frameRule(f);
      if (bad.length) {
        await sleep(250);
        // A phone's popup slides up (sheet-up): on a busy computer it can still be on its way.
        await this.waitFor(() => !document.querySelector('[data-test="dialog"]').getAnimations().some((a) => a.animationName === 'sheet-up' && a.playState === 'running'), [], 3000, 'the popup in its place');
        bad = frameRule(await this.run(pageFrame));
      }
      if (bad.length) throw new Error('popup "' + screen + '" frame at ' + vp + ' (' + f.size + '): ' + bad.join('; '));
    }
    if (this.env.frames) this.env.frames.add(screen + ' ' + f.size + ' @' + f.vw + 'x' + f.vh);
    await this.noScroll();
    await this.waitFor(() => !document.querySelector('[data-test="dialog"][data-test-guard]'), [], 2000, 'the popup guard over'); // 18.1: presses count from here
    return f;
  }
  // At 1440 x 900 and at 390 x 844 a choice popup must fit its frame: no scrollbar in the body or in anything inside it.
  async noScroll() {
    const r = await this.run(pageScroll);
    const size = r && r.vw + 'x' + r.vh;
    if (!r || CHECKED.indexOf(size) < 0 || NO_SCROLL.indexOf(r.screen) < 0) return;
    if (r.vw <= 760 && (r.screen === 'issue' || r.screen === 'issue-result')) {
      const rows = await this.run(pageIssueRows);
      if (rows.problems.length) throw new Error('phone popup "' + r.screen + '" at ' + size + ': ' + rows.problems.join('; '));
      if (this.env.scrollChecked) this.env.scrollChecked.add(r.screen + ' rows @' + size + (rows.scrolls ? ' (body scrolls)' : ''));
      return;
    }
    if (r.screen === 'issue' || r.screen === 'issue-result') {
      const ic = await this.run(pageIssueCards);
      if (ic.problems.length) throw new Error('popup "' + r.screen + '" at ' + size + ': ' + ic.problems.join('; '));
    }
    if (r.over.length) throw new Error('popup "' + r.screen + '" scrolls at ' + size + ': ' + r.over.join('; '));
    if (this.env.scrollChecked) this.env.scrollChecked.add(r.screen + (size === '1440x900' ? '' : ' @' + size));
    const fit = await this.run(pageFit);
    if (this.env.fitSeen) fit.forEach((x) => this.env.fitSeen.add(x));
  }
  // Select-then-confirm: click a choice card (it selects), then the popup's primary (it confirms).
  async choose(card, index, confirm) {
    for (let i = 0; i < 3; i++) { // again if a slow page lost the first press
      await this.click(card, index || 0, 'dialog');
      if (!/ is disabled$/.test((await this.run(pagePoint, confirm, 0, null)).error || '')) break;
      await sleep(600); if (!/ is disabled$/.test((await this.run(pagePoint, confirm, 0, null)).error || '')) break;
    }
    await this.click(confirm);
    if (confirm === 'issue-confirm') await this.skipResult();
  }
  // Release 13.1: a confirmed issue shows its result (the stamp on the chosen card) until it closes by itself; flows that only
  // play on skip it with a click (or a tap), as a player may. The flow issue-stamp checks the wait itself.
  async skipResult(tap) {
    await this.waitScreen('issue-result');
    await (tap ? this.tap('issue-result-continue') : this.click('issue-result-continue'));
    await this.waitFor(() => document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen') !== 'issue-result', [], 3000, 'the issue result closed');
  }
  // Another tab took control while this one was behind it; then the player switches to this one and sees the passive popup.
  async waitPassive() {
    await this.waitFor(() => document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen') === 'passive', [], 8000, 'the passive popup');
    await this.page.front();
    return this.waitScreen('passive');
  }
  async waitNoScreen(timeout) {
    await this.pressedPast(null);
    if (!this.keepOld) await this.run(pageCloseOld);
    return this.waitFor(() => !document.querySelector('[data-test="dialog"]').hasAttribute('data-test-screen') && (document.getElementById('start').hidden || document.getElementById('start').classList.contains('st-off')), [], timeout, 'no popup');
  }
  count(hook, within) { return this.run((h, w) => { const r = w ? document.querySelector('[data-test="' + w + '"]') : document; return r ? r.querySelectorAll('[data-test="' + h + '"]').length : 0; }, hook, within || null); }
  text(hook) { return this.run((h) => { const el = document.querySelector('[data-test="' + h + '"]'); return el ? el.textContent : null; }, hook); }
  // A real mouse click (pointer events from the browser) on a hooked element.
  // 15.1: a phone popup slides up as a sheet (0.2 s); a player's finger lands once it has stopped, so the point is taken then.
  async settled() {
    await this.waitFor(() => { const d = document.getElementById('dialog'); return !d || (!d.hasAttribute('data-test-guard') && (!d.getAnimations || d.getAnimations().every((a) => a.playState !== 'running'))); }, [], 2000, 'the popup settled');
  }
  // Where to press. A control that is still disabled gets up to 5 s: a slow computer draws the press before it later.
  async point(hook, index, within) {
    const before = this.last, half = Date.now() + 2500; let again = false; this.last = [hook, index || 0, within || null]; this.lastScreen = (await this.status()).screen;
    for (const end = Date.now() + 6000; ;) {
      await this.settled(); const p = await this.run(pagePoint, hook, index || 0, within || null);
      if (!p.error || !/ is disabled$/.test(p.error) || Date.now() > end) return p;
      // A card selected just before this, whose press was lost: selected again.
      if (!again && before && Date.now() > half) { again = true; const c = await this.run(pagePoint, before[0], before[1], before[2]); if (!c.error && await this.run((h, i, w) => { const e = (w ? document.querySelector('[data-test="' + w + '"]') : document).querySelectorAll('[data-test="' + h + '"]')[i]; return !!e && e.getAttribute('role') === 'radio' && e.getAttribute('aria-checked') !== 'true'; }, ...before)) { this.env.note(before[0] + ' pressed again: nothing was selected'); if (this.touch) await this.page.tap(c.x, c.y); else await this.page.click(c.x, c.y); } }
      await sleep(80);
    }
  }
  // Selects a card until its popup's button can be pressed; again after 3 s (as above).
  // A slow page can lose the press that closes a popup or leads to the next one: with the same popup still open after 4 s, and the
  // button still there, the same press once more. `want`: the popup to come, null for none.
  async pressedPast(want) {
    const last = this.last, from = this.lastScreen, stuck = async () => { const now = (await this.status()).screen || null; return now !== want && now === from; };
    if (!last || !from || from === want) return;
    for (const end = Date.now() + 4000; Date.now() < end;) { if (!(await stuck())) return; await sleep(80); }
    const p = await this.run(pagePoint, last[0], last[1], last[2]); if (p.error) return;
    this.env.note(last[0] + ' pressed again: the popup was still open'); if (this.touch) await this.page.tap(p.x, p.y); else await this.page.click(p.x, p.y);
  }
  async pick(hook, index, confirm) {
    for (let i = 0; i < 3; i++) {
      await this.press(hook, index, 'dialog');
      for (const end = Date.now() + 3000; Date.now() < end;) { if (!/ is disabled$/.test((await this.run(pagePoint, confirm, 0, null)).error || '')) return; await sleep(80); }
      this.env.note(hook + ' pressed again: nothing was selected');
    }
  }
  // Presses a popup's button that closes it; again if it is still open after 4 s (a press that found the popup still moving).
  async pressPast(hook, screen) {
    for (let i = 0; i < 3; i++) {
      await this.press(hook);
      for (const end = Date.now() + 4000; Date.now() < end;) { if ((await this.status()).screen !== screen) return; await sleep(80); }
      this.env.note(hook + ' pressed again: the popup was still open');
    }
  }
  async click(hook, index, within) {
    const p = await this.point(hook, index, within);
    if (p.error) throw new Error('cannot click: ' + p.error);
    await this.page.click(p.x, p.y);
    await sleep(60);
  }
  // The one speed button (every layout): click it until the speed is v ('slow', 'medium' or 'fast').
  async speed(v) {
    for (let i = 0; i < 5 && (await this.status()).speed !== v; i++) await this.click('speed-cycle');
    if ((await this.status()).speed !== v) throw new Error('speed-cycle did not reach ' + v);
  }
  // Touch (phone flows): a tap or a double tap on a hooked element, and a finger pressed at a point.
  async tap(hook, index, within) {
    const p = await this.point(hook, index, within);
    if (p.error) throw new Error('cannot tap: ' + p.error);
    await this.page.tap(p.x, p.y);
    await sleep(80);
  }
  async doubleTap(hook, index, within) {
    const p = await this.point(hook, index, within);
    if (p.error) throw new Error('cannot double tap: ' + p.error);
    await this.page.doubleTap(p.x, p.y);
    await sleep(120);
  }
  // A finger moved from one point to another in steps (each step a separate move, as a real finger reports them).
  async swipe(x0, y0, x1, y1, steps, holdMs) {
    await this.page.touchDown(x0, y0);
    if (holdMs) await sleep(holdMs);
    for (let i = 1; i <= steps; i++) { await this.page.touchMove(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); await sleep(16); }
    await this.page.touchUp();
    await sleep(120);
  }
  // Phone: the one speed button cycles; tap it until the speed is v.
  async phoneSpeed(v) {
    for (let i = 0; i < 5 && (await this.status()).speed !== v; i++) await this.tap('speed-cycle');
    if ((await this.status()).speed !== v) throw new Error('speed-cycle did not reach ' + v);
  }
  // New game at the opening pick: take the first perk and start Week 1.
  async startWeek1(query) {
    await this.goto(query);
    await this.waitScreen('opening');
    await this.choose('opening-pick', 0, 'opening-take');
    await this.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
    await this.click('main-action');
    await this.waitFor(() => window.idlePMState.phase === 'running', [], 5000, 'week running');
  }
  // Play on (Safe issues, first draft card, Start, Continue) until `done` returns true in the page.
  async playUntil(done, args, opts) {
    opts = opts || {};
    const end = Date.now() + (opts.timeout || 60000);
    while (Date.now() < end) {
      // Read the popup first, then the goal: an open popup waits for input, so the goal can't slip past between the two reads.
      const s = await this.status();
      if (s.screen) await this.noScroll(); // every popup met in play fits its frame
      if (await this.run(done, ...(args || []))) return;
      if (!s.screen && await this.run(() => { const r = document.querySelector('[data-test="rework"]'); return !!r && !r.hidden; })) for (let i = 0; i < 8 && await this.run(() => !document.querySelector('[data-test="rework"]').hidden); i++) { await this.page.type('rrrr'); await sleep(420); } // 20 hits, a dash after every 4: a week can't end before it
      if (s.screen === 'issue' && !opts.stopAtIssue) await this.choose('issue-safe', 0, 'issue-confirm');
      else if (s.screen === 'issue-result') await this.click('issue-result-continue');
      else if (s.screen === 'opening') await this.choose('opening-pick', 0, 'opening-take');
      else if (s.screen === 'draft') await this.choose('draft-pick', 0, 'draft-take');
      else if (s.screen === 'replace') await this.choose('replace-pick', 0, 'replace-confirm');
      else if (s.screen === 'week-ready') await this.click('report-start'); // the chosen speed carries over to the next week
      else if (s.screen === 'recap') await this.click('recap-continue');
      else if (s.screen === 'tree') await this.click('tree-back'); // the tech tree at a quarter close
      else if (!s.screen && s.phase === 'ready') await this.click('main-action');
      await sleep(100);
    }
    throw new Error('timed out playing until ' + (opts.label || done.name));
  }
}

// ---------- flows ----------
const flows = {};

flows['unit-tests'] = async function (env) {
  const page = await env.page();
  await page.goto(fileUrl('tests.html'), 280000); // the unit tests run while the page loads (Firefox's goto has no limit)
  const g = new Game(env, page);
  const text = await g.waitFor(() => { const t = document.getElementById('summary').textContent; return t !== 'running...' && t; }, [], 280000, 'unit test summary');
  const m = /(\d+)\/(\d+) passed/.exec(text);
  env.check(m && m[1] === m[2], 'tests.html reports ' + text);
  env.note(text);
};
flows['unit-tests'].timeout = 900000; // 400 tests, among them whole years: 93 s in Firefox on a quiet machine

flows['load'] = async function (env) {
  const g = await env.game();
  await g.goto('seed=4');
  await sleep(1200);
  env.check(g.page.errors.length === 0, 'no console errors on load: ' + g.page.errors.join(' | '));
  const stages = await g.run(() => Array.from(document.querySelectorAll('[data-test="board"] [data-test^="stage-"]'), (el) => el.getAttribute('data-test')));
  env.check(JSON.stringify(stages) === JSON.stringify(STAGES), 'board columns in order ' + STAGES.join(', ') + ', got ' + stages.join(', '));
  const names = await g.run(() => Array.from(document.querySelectorAll('[data-test="board"] [data-test^="stage-"]'), (el) => el.textContent));
  ['Capacity Engineering', 'Design', 'Permitting', 'Construction', 'Activation', 'Cleared this week'].forEach((n, i) => env.check(names[i].indexOf(n) >= 0, 'column ' + (i + 1) + ' is ' + n));
  env.check((await g.status()).screen === 'opening', 'a fresh page starts at the opening pick');
  // Fonts: the local Space Grotesk and Space Mono files load. Icons: every symbol the fonts lack draws as SVG.
  const fonts = await g.run(() => document.fonts.ready.then(() => ['400 14px "Space Grotesk"', '700 14px "Space Grotesk"', '400 12px "Space Mono"', '700 12px "Space Mono"']
    .filter((f) => !document.fonts.check(f) || !Array.from(document.fonts).some((ff) => ff.status === 'loaded' && f.indexOf(ff.family) >= 0))));
  env.check(fonts.length === 0, 'local fonts loaded (missing: ' + fonts.join(', ') + ')');
  const icons = await g.run(() => {
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:0;top:0;font-size:16px';
    box.innerHTML = window.IdlePM.feedback.ICON_NAMES.map((n) => window.IdlePM.feedback.icon(n)).join('');
    document.body.appendChild(box);
    const bad = Array.from(box.querySelectorAll('svg')).filter((sv) => { const r = sv.getBoundingClientRect(); const b = sv.getBBox(); return !(r.width >= 12 && b.width > 4 && b.height > 4); })
      .map((sv) => sv.getAttribute('class'));
    const n = box.querySelectorAll('svg').length;
    box.remove();
    return { n, bad };
  });
  env.check(icons.n >= 9 && icons.bad.length === 0, 'all ' + icons.n + ' icons render (◆ ★ ▶ ❚❚ ● ○ ◎ ✓ ✗); bad: ' + icons.bad.join(', '));
  env.check(await g.count('opening-pick') === 3, 'three opening perks offered');
};

flows['new-run'] = async function (env) {
  const g = await env.game();
  await g.goto('seed=4');
  await g.waitScreen('opening');
  // 25.0: Back goes to the length cards, and from there to the start screen; Menu > New Project has the seed field too.
  await g.click('opening-back'); await g.waitScreen('pms'); await g.click('dialog-back'); await g.waitScreen('lengths'); await g.click('dialog-back'); await g.waitStart();
  await g.click('start-menu-button'); await g.waitScreen('menu'); await g.click('run-newrun');
  await g.waitScreen('newrun');
  env.check(await g.run(() => document.querySelector('[data-test="seed-input"]').value) === '4', 'seed field prefilled from ?seed=4');
  await g.click('seed-input');
  await g.run(() => document.querySelector('[data-test="seed-input"]').select());
  await g.page.type('777');
  const typed = await g.run(() => document.querySelector('[data-test="seed-input"]').value);
  if (typed !== '777') {
    if (env.browser.hasFocus) env.check(false, 'typing into the seed field gave "' + typed + '"');
    env.hand('typing a seed into New Run (headless typing gave "' + typed + '"; value set by script instead)');
    await g.run(() => { const i = document.querySelector('[data-test="seed-input"]'); i.value = '777'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  }
  await g.click('newrun-submit');
  await g.pickLength(3);
  await g.waitScreen('opening');
  env.check(await g.run(() => window.idlePMState.seeds.arrivals) === 777, 'New Run started with seed 777');
  const offers = await g.count('opening-pick');
  env.check(offers === 3, 'three opening perks offered');
  await g.choose('opening-pick', 1, 'opening-take');
  await g.waitNoScreen();
  const s = await g.status();
  env.check(s.phase === 'ready' && await g.run(() => window.idlePMState.equipped.length) === 1, 'the starting perk is equipped and the week waits for Start');
  env.check(/Start January Week 1/.test(await g.text('main-action')), 'main action offers Start January Week 1');
  await sleep(400);
  env.check((await g.status()).simMs === 0, 'the clock does not start before Start');
  const clock0 = await g.text('hud-clock');
  await g.click('main-action');
  await sleep(1500);
  const s2 = await g.status();
  env.check(s2.phase === 'running' && s2.simMs > 500, 'clock advances after Start (simMs ' + s2.simMs + ')');
  env.check(await g.text('hud-clock') !== clock0, 'HUD clock text changed');
};

flows['follow-up'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=6000'); // long week: natural progress in a moment is tiny next to one click 
  // An active Job whose nearest unit has plenty of work left, so one click cannot finish it.
  const pick = await g.waitFor(() => {
    const s = window.idlePMState;
    const btns = Array.from(document.querySelectorAll('[data-test="job-follow"]')).filter((b) => !b.disabled && b.getAttribute('aria-disabled') !== 'true');
    for (let i = 0; i < btns.length; i++) {
      const id = btns[i].closest('[data-test="job"]').getAttribute('data-job');
      const j = s.jobs.find((x) => x.id === id);
      const units = (j.cur ? [j.cur] : j.h || []).filter((u) => u.active);
      if (units.length && Math.min.apply(null, units.map((u) => u.work - u.progress)) > 0.2) {
        const all = Array.from(document.querySelectorAll('[data-test="job-follow"]'));
        return { index: all.indexOf(btns[i]), id: id };
      }
    }
    return null;
  }, [], 15000, 'an active Job to follow up');
  // A click is worth the 1x value times the speed (clicks count in game time); the bubble shows it in work minutes.
  const per = await g.run(() => window.idlePMState.config.followUp.workDaysPerClickAt1x * window.idlePMState.timeSpeed);
  const perLabel = await g.run((w) => window.IdlePM.feedback.creditLabel(w), per);
  const before = { p: await g.run(pageProgress), s: await g.status(), mouse: await g.run(() => window.idlePMState.stats.input.mouse),
    bubbles: await g.run(() => document.querySelector('[data-test="fx-layer"]').children.length) };
  await g.click('job-follow', pick.index);
  const after = { p: await g.run(pageProgress), s: await g.status(), mouse: await g.run(() => window.idlePMState.stats.input.mouse) };
  const bubble = await g.run(() => Array.from(document.querySelector('[data-test="fx-layer"]').children, (b) => b.textContent));
  const delta = (id) => Math.max.apply(null, (after.p[id] || [0]).map((v, i) => v - ((before.p[id] || [])[i] || 0)).concat([0]));
  env.check(after.mouse === before.mouse + 1, 'one mouse Follow Up counted (' + before.mouse + ' -> ' + after.mouse + ')');
  env.check(delta(pick.id) >= per * 0.95, pick.id + ' gained one click of work (' + delta(pick.id).toFixed(4) + ' >= ' + per + ' workdays)');
  const others = Object.keys(after.p).filter((id) => id !== pick.id).map((id) => [id, delta(id)]).filter((x) => x[1] >= per * 0.5);
  env.check(others.length === 0, 'no other Job got the credit: ' + JSON.stringify(others));
  env.check(after.s.phase === 'running' && !after.s.paused && !after.s.screen && after.s.week === before.s.week && after.s.speed === before.s.speed,
    'nothing else started: still running, no popup, same week and speed');
  env.check(after.s.simMs - before.s.simMs < 2000, 'the clock did not jump (' + (after.s.simMs - before.s.simMs) + ' ms)');
  env.check(bubble.length > before.bubbles && bubble.indexOf(perLabel) >= 0, 'a time-credited bubble appeared with the click\'s value at ' + after.s.speed + ' (' + perLabel + '): ' + bubble.join(', '));
  // Keyboard Follow Up: Space on the focused Job.
  if (!env.browser.hasFocus) { env.hand('keyboard Follow Up (Space/Enter on a focused Job, and a held Enter/Space counting once): headless Firefox gives the page no focus'); return; }
  const k0 = await g.run(() => window.idlePMState.stats.input.keyboard);
  await g.run((i) => document.querySelectorAll('[data-test="job-follow"]')[i].focus(), pick.index);
  await g.page.key('Space');
  await sleep(150);
  env.check(await g.run(() => window.idlePMState.stats.input.keyboard) === k0 + 1, 'Space on a focused Job counts one keyboard Follow Up');
  // Held keys (release 11.3): a key held down with 12 auto-repeats is still one Follow Up, for Enter and for Space.
  if (!g.page.holdKey) { env.hand('held Enter / Space on a Job counts one Follow Up (this driver cannot send auto-repeat keys)'); return; }
  for (const name of ['Enter', 'Space']) {
    const before = await g.run(() => window.idlePMState.stats.input.keyboard);
    await g.run((i) => document.querySelectorAll('[data-test="job-follow"]')[i].focus(), pick.index);
    await g.page.holdKey(name, 12);
    await sleep(150);
    const after = await g.run(() => window.idlePMState.stats.input.keyboard);
    env.check(after === before + 1, 'holding ' + name + ' on a focused Job counts one keyboard Follow Up (' + before + ' -> ' + after + ')');
  }
};

flows['pause-speed'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=600');
  await g.click('pause');
  let s = await g.status();
  env.check(s.paused, 'Pause pauses');
  env.check((await g.text('pause')).trim() === 'Play' && /PAUSED/.test(await g.text('hud-clock')), 'the button says Play and the clock says PAUSED');
  await sleep(700);
  env.check((await g.status()).simMs === s.simMs, 'the clock stands still while paused');
  await g.click('pause');
  await sleep(600);
  const s2 = await g.status();
  env.check(!s2.paused && s2.simMs > s.simMs && (await g.text('pause')).trim() === 'Pause', 'Play runs the clock again and the button says Pause');
  // Two controls, Play/Pause and one speed button that cycles slow -> medium -> fast -> slow: one, two or three arrows filled,
  // no text and no multiplier (Build 19); its name and tooltip say the speed and how long a week lasts.
  env.check(await g.count('speed-1x') === 0 && await g.count('speed-cycle') === 1, 'one speed button (no row of four)');
  const seen = [];
  const WEEK = { slow: 600, medium: 450, fast: 225 };
  for (const v of ['medium', 'fast', 'slow']) {
    await g.click('speed-cycle');
    const b = await g.run(() => { const e = document.querySelector('[data-test="speed-cycle"]'); return { text: e.textContent.trim(), arrows: e.querySelectorAll('svg path').length, on: e.querySelectorAll('svg path.on').length, label: e.getAttribute('aria-label'), tip: e.getAttribute('data-tip-title') + '|' + e.getAttribute('data-tip') }; });
    seen.push((await g.status()).speed);
    env.check((await g.status()).speed === v && b.text === '' && b.arrows === 3 && b.on === Object.keys(WEEK).indexOf(v) + 1 && b.label === 'Speed: ' + v &&
      b.tip.indexOf('Speed: ' + v + '|A week lasts ' + WEEK[v] + ' seconds') === 0 && !/×/.test(b.tip), 'a click moves to ' + v + ' and the button shows it (' + JSON.stringify(b) + ')');
  }
  env.check(seen.join() === 'medium,fast,slow', 'the cycle: ' + seen.join(' -> '));
  if (env.browser.name !== 'firefox') {
    await g.run(() => document.querySelector('[data-test="speed-cycle"]').focus());
    await g.page.key('Enter');
    await sleep(100);
    env.check((await g.status()).speed === 'medium', 'Enter on the focused speed button cycles too');
  } else env.hand('Enter or Space on the focused speed button cycles the speed (headless Firefox gives the page no focus; checked in Brave)');
  for (const [v, x] of [['slow', 1], ['medium', 4 / 3], ['fast', 8 / 3]]) {
    await g.speed(v);
    env.check((await g.status()).speed === v, 'the speed button sets speed ' + v);
    const a = await g.run(() => [window.idlePMState.simMs, Date.now()]);
    await sleep(1000);
    const b = await g.run(() => [window.idlePMState.simMs, Date.now()]);
    const rate = (b[0] - a[0]) / (b[1] - a[1]);
    env.check(rate > x * 0.82 && rate < x * 1.18, 'the clock runs at ' + v + ' speed (' + rate.toFixed(2) + ' game seconds a second, ' + x.toFixed(2) + ' expected)');
  }
};

flows['week-report'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=4');
  await g.speed('fast');
  await g.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]'), [], { label: 'the week report with its draft' });
  const s = await g.status();
  env.check(s.week === 1 && s.phase === 'draft', 'Week 1 closed and the report with the draft opened by itself');
  env.check(/January Week 1 report/.test(await g.run(() => document.getElementById('dlg-title').textContent)), 'report title is January Week 1 report');
  env.check(await g.count('draft-pick', 'dialog') === 3, 'three draft cards offered');
  // Fixture: tokens are only earned at month close, so grant one through the dev handle to exercise Reroll.
  await g.run(() => { window.idlePMState.tokens = 1; });
  env.note('Reroll uses a token granted through window.idlePMState (fixture)');
  await g.waitFor(() => !document.querySelector('[data-test="draft-reroll"]').disabled, [], 3000, 'Reroll enabled');
  const offers = () => window.idlePMState.draft.offered.map((c) => c.familyId + ':' + c.rarity).join();
  const o1 = await g.run(offers);
  await g.click('draft-reroll');
  await sleep(150);
  const o2 = await g.run(offers);
  env.check(o2 !== o1 && await g.run(() => window.idlePMState.tokens) === 0 && await g.run(() => window.idlePMState.draft.rerolled), 'Reroll replaced the offers and spent the token');
  env.check(await g.run(() => document.querySelector('[data-test="draft-reroll"]').disabled), 'Reroll is disabled after one use');
  await g.click('report-minimize');
  await g.waitNoScreen();
  env.check(/Open week report/.test(await g.text('main-action')), 'minimized: the main action offers Open week report');
  env.check((await g.status()).phase === 'draft', 'minimizing does not resolve the draft');
  await g.click('main-action');
  await g.waitScreen('draft');
  env.check(await g.run(offers) === o2, 'reopened report shows the same offers');
  const equipped = await g.run(() => window.idlePMState.equipped.length + window.idlePMState.nextWeekCards.length);
  await g.choose('draft-pick', 0, 'draft-take');
  await g.waitScreen('week-ready');
  env.check(await g.run(() => window.idlePMState.equipped.length + window.idlePMState.nextWeekCards.length) === equipped + 1, 'taking a card adds it to the build');
  env.check((await g.status()).simMs === 0 && (await g.status()).phase === 'ready', 'taking a card does not start the week');
  await g.click('report-start');
  await g.waitNoScreen();
  const s3 = await g.status();
  env.check(s3.week === 2 && s3.phase === 'running', 'Start begins Week 2');
};

flows['issue'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=6&issueChance=1');
  await g.speed('fast');
  const atIssue = () => !!document.querySelector('[data-test="dialog"][data-test-screen="issue"]');
  for (const kind of ['safe', 'risky']) {
    await g.playUntil(atIssue, [], { stopAtIssue: true, timeout: 60000, label: 'an issue (' + kind + ')' });
    env.check(await g.count('issue-safe', 'dialog') === 1 && await g.count('issue-risky', 'dialog') === 1, 'the issue offers Safe and Risky');
    const t0 = (await g.status()).simMs;
    await sleep(500);
    env.check((await g.status()).simMs === t0, 'the board is frozen while the issue waits');
    const n = await g.run(() => window.idlePMState.issueLog.length);
    await g.choose('issue-' + kind, 0, 'issue-confirm');
    await g.waitFor(() => !window.idlePMState.issue, [], 3000, 'issue resolved');
    const r = await g.run(() => ({ n: window.idlePMState.issueLog.length, kind: window.idlePMState.lastIssueResult.outcome.kind }));
    env.check(r.n === n + 1 && r.kind === kind, kind + ' choice recorded (' + r.kind + ')');
    const notice = await g.run(() => { const el = document.querySelector('[data-test="issue-result"]'); return el.hidden ? '' : el.textContent; });
    env.check(new RegExp(kind === 'safe' ? 'Safe choice' : 'Risky choice: (SUCCESS|FAILURE)').test(notice), 'result notice shows the ' + kind + ' outcome');
    const toast = await g.run(() => { const n = document.querySelector('[data-test="issue-result"]'); const r = window.idlePMState.lastIssueResult.outcome;
      return { outcome: n.getAttribute('data-outcome'), badge: n.querySelector('[data-test="issue-result-badge"]').textContent.trim(), icon: !!n.querySelector('[data-test="issue-result-badge"] svg'),
        want: r.kind === 'safe' ? 'safe' : r.success ? 'success' : 'failed', ring: getComputedStyle(n).borderTopColor }; });
    const badgeText = { safe: 'SAFE', success: 'RISKY · SUCCESS', failed: 'RISKY · FAILED' }[toast.want];
    env.check(toast.outcome === toast.want && toast.badge === badgeText && toast.icon === (toast.want !== 'safe'), 'the toast is coloured and labelled by outcome: ' + JSON.stringify(toast));
    await g.click('issue-result-dismiss');
  }
};

flows['month-close'] = async function (env) {
  // In normal play the month closes inside the Week 4 report: the month result, the token line, then next month's draft.
  // (The separate recap popup appears only at year end.)
  const g = await env.game();
  await g.startWeek1('seed=4&week=3');
  await g.speed('fast');
  await g.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]') && window.idlePMState.draft.rollover, [], { label: 'the January close' });
  const line = await g.text('month-result');
  env.check(/^JANUARY CLOSED · (MET|MISSED)/.test((line || '').trim()), 'the Week 4 report shows the January result: ' + (line || 'none'));
  env.check(/January Week 4 report/.test(await g.run(() => document.getElementById('dlg-title').textContent)), 'it is the January Week 4 report');
  env.check(await g.run(() => window.idlePMState.monthResults.length) === 1, 'one month result recorded');
  env.check(/token/i.test(await g.text('token-line') || ''), 'the token award (or its absence) is explained');
  env.check(await g.run(() => /February Week 1/.test(document.querySelector('[data-test="dialog"]').textContent)), 'the draft is for February Week 1');
  await g.choose('draft-pick', 0, 'draft-take');
  await g.waitScreen('week-ready');
  await g.click('report-start');
  await g.waitNoScreen();
  const s = await g.status();
  env.check(s.week === 5 && s.phase === 'running' && /February - Week 1/.test(await g.text('hud-week')), 'February Week 1 starts');
};

// A whole year of 2-second weeks at fast (Safe issues, first card each draft): the year-end recap popup and its stats.
flows['year-end'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=2');
  await g.speed('fast');
  await g.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="recap"]'), [], { timeout: 200000, label: 'the year-end recap' });
  const r = await g.run(() => ({ done: window.idlePMState.runComplete, months: window.idlePMState.monthResults.length, title: document.getElementById('dlg-title').textContent }));
  env.check(r.done && r.months === 12 && /^(Year 1 complete|The Project ends in Year 1)$/.test(r.title), 'December closed the year: ' + r.title + ', ' + r.months + ' months');
  env.check(await g.count('draft-pick', 'dialog') === 0, 'no final draft after December');
  await g.waitScreen('recap'); // fits its frame without scrolling
  await g.click('recap-breakdown');
  const bd = await g.run(() => { const v = document.querySelector('[data-test="breakdown-view"]'); return { view: !!v, months: v ? v.querySelectorAll('table')[0].rows.length : 0 }; });
  env.check(bd.view && bd.months === 14, 'Breakdown shows the twelve months (' + bd.months + ' rows), the last week and the unfinished Jobs');
  await g.click('report-back');
  env.check(await g.run(() => !!document.querySelector('[data-test="year-result"]')), 'Back returns to the year result');
  await g.click('recap-year-stats');
  await g.waitScreen('stats');
  env.check(/Year stats/.test(await g.run(() => document.getElementById('dlg-title').textContent)), 'View year stats opens Year stats');
  await g.click('dialog-close');
  await g.waitScreen('recap');
  env.check(true, 'closing the stats returns to the year recap');
  // Start Year 2. If this play missed the year (a missed year ends the Project: no Start Year 2, New Run instead), the
  // year's raw passings are raised past the goal so the won-year recap can be checked too.
  const lost = await g.run(() => ({ won: window.IdlePM.engine.fiscalYearView(window.idlePMState).won, next: !!document.querySelector('[data-test="recap-next-year"]'),
    ended: !!document.querySelector('[data-test="project-ended"]'), newRun: !!document.querySelector('[data-test="recap-newrun"]') }));
  env.check(lost.won ? lost.next && !lost.ended : !lost.next && lost.ended && lost.newRun, (lost.won ? 'won: Start Year 2 offered' : 'missed: the Project ends, New Run offered, no Start Year 2'));
  if (!lost.won) {
    await g.run(() => { const s = window.idlePMState; s.runTotals.rawPassings = window.IdlePM.engine.fiscalYearView(s).target + 6000; });
    await g.click('recap-breakdown'); await g.click('report-back'); // redraw the recap
  }
  const ny = await g.run(() => { const s = window.idlePMState, y = window.IdlePM.engine.fiscalYearView(s);
    const q = (h) => { const e = document.querySelector('[data-test="' + h + '"]'); return e ? e.textContent.trim() : null; };
    return { goal: y.nextGoal, bank: s.bonusBank, tokens: s.tokens, perks: s.equipped.length, shown: q('next-year-goal'), button: q('recap-next-year'), text: q('next-year'),
      stats: !!document.querySelector('[data-test="recap-year-stats"]') }; });
  env.check(ny.button === 'Start Year 2' && ny.shown === ny.goal.toLocaleString('en-US') && ny.stats, 'the won-year recap offers Start Year 2 with its goal ' + ny.shown + ' (Year stats still there)');
  env.check(ny.goal === 61990 && /53,900 × 1\.15, rounded to 10/.test(ny.text) && !/beat it by/.test(ny.text), 'the goal is explained: last goal × 1.15, nothing for the overshoot');
  env.check(/12% more scheduled Jobs than this year, with 18% more passings in all/.test(ny.text) && /More work comes in too/.test(ny.text), 'and so is the extra work');
  env.check(/Perks reset/.test(ny.text) && /opening draft follows/.test(ny.text), 'the Start Year 2 box says perks reset and an opening draft follows');
  // Q4 close: Start Year 2 opens the tech tree first (once), over the year result.
  env.check(!!(await g.run(() => document.querySelector('[data-test="recap-tree"]'))), 'the won year\'s result has a Tech tree button');
  await g.click('recap-next-year');
  await g.waitScreen('tree');
  const q4 = await g.run(pageTree);
  env.check(/Year-end close · Q4 · Year 1/.test(q4.label) && q4.back === 'Back to year result' && !q4.buyDisabled, 'Start Year 2 first opens the tree at the Q4 close: "' + q4.label + '", "' + q4.back + '", buying open');
  await g.click('tree-back');
  await g.waitScreen('recap');
  await g.click('recap-next-year');
  await g.waitScreen('opening'); // fits its frame without scrolling
  const op = await g.run(() => ({ title: document.getElementById('dlg-title').textContent, perks: window.idlePMState.equipped.length, tokens: window.idlePMState.tokens,
    offers: document.querySelectorAll('[data-test="dialog"] [data-test="opening-pick"]').length, newSeed: !!document.querySelector('[data-test="opening-back"]') }));
  env.check(op.perks === 0 && op.offers === 3 && /Year 2: pick your starting perk/.test(op.title) && op.tokens === ny.tokens && !op.newSeed,
    'Year 2 opens with the opening draft: perks reset (' + ny.perks + ' -> ' + op.perks + '), 3 offers, tokens kept (' + op.tokens + '), no Back: ' + op.title);
  await g.choose('opening-pick', 0, 'opening-take');
  await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready after the Year 2 opening pick');
  const y2 = await g.run(() => { const s = window.idlePMState, E = window.IdlePM.engine;
    const q = (h) => { const e = document.querySelector('[data-test="' + h + '"]'); return e ? e.textContent.trim() : null; };
    const hist = JSON.parse(localStorage.getItem('idlepm:history') || '{"entries":[]}').entries;
    return { year: s.year, week: s.week, phase: s.phase, bank: s.bonusBank, goal: E.fiscalYearView(s).target, label: q('score-year'), yearGoal: q('year-goal'), counter: q('bonus-bank'),
      months: s.monthResults.length, perks: s.equipped.length, hist: hist.map((e) => e.status + ':' + e.year), screen: (document.querySelector('[data-test="dialog"]:not([hidden])') || { getAttribute() { return null; } }).getAttribute('data-test-screen') }; });
  env.note('after Start Year 2 the screen is ' + y2.screen);
  env.check(y2.year === 2 && y2.week === 1 && y2.phase === 'ready' && y2.months === 0 && y2.goal === ny.goal && y2.perks === 1, 'Year 2 starts at week 1 with the new goal ' + y2.goal + ' and the one opening perk (' + y2.phase + ')');
  env.check(y2.bank === ny.bank && y2.counter === ny.bank.toLocaleString('en-US'), 'the bonus bank carries over and shows in the Bonus counter: ' + y2.counter);
  env.check(/^Year 2 · January$/.test(y2.label) && y2.yearGoal === ny.goal.toLocaleString('en-US'), 'the score panel names Year 2 and its goal: ' + y2.label + ', ' + y2.yearGoal);
  env.check(y2.hist.indexOf('finished:1') >= 0 && y2.hist.indexOf('in progress:2') >= 0, 'history keeps Year 1 as finished and adds Year 2 in progress: ' + y2.hist.join(', '));
};
flows['year-end'].timeout = 240000;

// Queues: queued tiles in queue order; one card per Job; while paused a grip on each queued tile (same height) that reorders by
// dragging with the real mouse or with Up / Down / Home; the QUEUE +N deck lists the Jobs that don't fit, with grips too.
const STAGE_IDS = ['ce', 'design', 'permit', 'construction', 'activation'];
function pageQueue(st) {
  const order = window.IdlePM.engine.queueOrder(window.idlePMState, st).map((j) => j.id);
  const col = document.querySelector('[data-test="stage-' + st + '"]');
  const tiles = Array.from(col.querySelectorAll('.queue-tiles [data-test="queue-job"]'), (r) => r.getAttribute('data-job'));
  const listed = Array.from(col.querySelectorAll('.queue-list [data-test="queue-job"]'), (r) => r.getAttribute('data-job'));
  const waiting = order.filter((id) => window.IdlePM.engine.activeCount(window.IdlePM.engine.jobById(window.idlePMState, id)) === 0);
  return { order, tiles, listed, waiting, grips: Array.from(col.querySelectorAll('[data-test="queue-grip"]'), (b) => b.getAttribute('data-grip')) };
}
// Centre of a Job's grip, or of a queued tile (fy: 0 = top edge, 1 = bottom edge), after scrolling it into view.
function pageGripPoint(st, id) {
  const g = document.querySelector('[data-test="stage-' + st + '"] [data-test="queue-grip"][data-grip="' + id + '"]');
  if (!g) return null;
  g.scrollIntoView({ block: 'center' });
  const r = g.getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
}
function pageItemPoint(st, id, fy) {
  const el = document.querySelector('[data-test="stage-' + st + '"] [data-queue-item="' + id + '"]');
  const r = el.getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height * fy) };
}
function pageOneCard() {
  const seen = {};
  const dup = [];
  document.querySelectorAll('[data-test="board"] [data-test="job"], [data-test="board"] [data-test="queue-job"]').forEach((el) => {
    const id = el.getAttribute('data-job');
    if (el.closest('.drag-ghost')) return;
    if (seen[id]) dup.push(id);
    seen[id] = true;
  });
  return dup;
}
async function dragTo(g, from, to) {
  await g.page.down(from.x, from.y);
  const steps = 6;
  for (let k = 1; k <= steps; k++) { await g.page.move(from.x + (to.x - from.x) * k / steps, from.y + (to.y - from.y) * k / steps); await sleep(25); }
}
flows['queue'] = async function (env) {
  const g = await env.game();
  await g.page.viewport(1440, 1200); // room for three queued tiles under the working ones (Build 20's tiles have a drawing)
  await g.startWeek1('seed=4&week=600');
  await g.waitFor((ids) => ids.some((x) => document.querySelectorAll('[data-test="stage-' + x + '"] .queue-tiles [data-test="queue-job"]').length >= 3), [STAGE_IDS], 15000, 'a stage with 3+ queued tiles');
  await sleep(300);
  const stage = await g.run((ids) => ids.map((x) => [x, document.querySelectorAll('[data-test="stage-' + x + '"] .queue-tiles [data-test="queue-job"]').length]).sort((p, q) => q[1] - p[1])[0][0], STAGE_IDS);
  const scope = 'stage-' + stage;
  let q = await g.run(pageQueue, stage);
  env.check(q.tiles.join() === q.waiting.slice(0, q.tiles.length).join(), 'queued tiles show the waiting Jobs in queue order (' + q.tiles.length + ' of ' + q.waiting.length + ')');
  env.check((await g.run(pageOneCard)).length === 0, 'no Job appears as two cards');
  env.check(await g.count('queue-grip') === 0, 'no grips while the week runs');
  env.check(await g.run((ids) => ids.every((x) => document.querySelectorAll('[data-test="stage-' + x + '"] [data-test="queue-divider"]').length === 1) &&
    !/Queue empty/i.test(document.querySelector('[data-test="board"]').textContent), STAGE_IDS), 'every stage has one queue divider and no "Queue empty" box');
  const h1 = await g.run((st) => document.querySelector('[data-test="stage-' + st + '"] .qtile').offsetHeight, stage);
  // Paused: grips, same height.
  await g.click('pause');
  await sleep(300);
  q = await g.run(pageQueue, stage);
  const h2 = await g.run((st) => document.querySelector('[data-test="stage-' + st + '"] .qtile').offsetHeight, stage);
  env.check(q.tiles.every((id) => q.grips.indexOf(id) >= 0), 'paused: every queued tile has a grip');
  env.check(Math.abs(h2 - h1) <= 2, 'queued tiles keep their height when paused (' + h1 + ' -> ' + h2 + ' px)');
  env.note(stage + ': ' + q.tiles.length + ' queued tiles visible while paused at 1440x900');
  // Drag up with the real mouse: the last visible queued tile onto the top half of the first one.
  const movedUp = q.tiles[q.tiles.length - 1], firstTile = q.tiles[0];
  await dragTo(g, await g.run(pageGripPoint, stage, movedUp), await g.run(pageItemPoint, stage, firstTile, 0.2));
  const mid = await g.run(() => ({ ghost: !!document.querySelector('.drag-ghost'), line: !!document.querySelector('.drop-line:not([hidden])'), dim: !!document.querySelector('.drag-source') }));
  env.check(mid.ghost && mid.line && mid.dim, 'while dragging: the lifted tile, the drop line and the dimmed original show (' + JSON.stringify(mid) + ')');
  await g.page.up();
  await sleep(150);
  let o = (await g.run(pageQueue, stage)).order;
  env.check(o.indexOf(movedUp) === o.indexOf(firstTile) - 1, 'dragging ' + movedUp + ' above ' + firstTile + ' moves it there (' + o.join(',') + ')');
  env.check(await g.run(() => !document.querySelector('.drag-ghost, .drop-line, .drag-source')), 'the drag leaves nothing behind');
  // Drag down: the first queued tile below the second one.
  q = await g.run(pageQueue, stage);
  const a = q.tiles[0], b = q.tiles[1];
  await dragTo(g, await g.run(pageGripPoint, stage, a), await g.run(pageItemPoint, stage, b, 0.85));
  await g.page.up();
  await sleep(150);
  o = (await g.run(pageQueue, stage)).order;
  env.check(o.indexOf(a) === o.indexOf(b) + 1, 'dragging ' + a + ' below ' + b + ' moves it there');
  // Dropped outside the stage: nothing changes.
  const before = o.join();
  const far = await g.run(pageGripPoint, stage, o.find((id) => q.tiles.indexOf(id) >= 0));
  await dragTo(g, far, { x: far.x + 600, y: far.y });
  await g.page.up();
  await sleep(150);
  env.check((await g.run(pageQueue, stage)).order.join() === before, 'a drop outside the stage changes nothing');
  // Plays next: a drop anywhere above the divider (over the active area) moves the Job to the front; nothing starts early.
  const active = () => { const E = window.IdlePM.engine, st = window.idlePMState; return st.jobs.map((j) => j.id + ':' + E.activeCount(j)).join() + '@' + st.simMs; };
  q = await g.run(pageQueue, stage);
  const pn = q.tiles[q.tiles.length - 1];
  const pnFrom = await g.run(pageGripPoint, stage, pn);
  const dv = await g.run((st) => { const r = document.querySelector('[data-test="stage-' + st + '"] [data-test="queue-divider"]').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), top: Math.round(r.top), bottom: Math.round(r.bottom) }; }, stage);
  const act0 = await g.run(active);
  await dragTo(g, pnFrom, { x: dv.x, y: dv.top - 60 });
  const ind = await g.run(() => { const l = document.querySelector('.drop-line'); return l && !l.hidden ? { label: l.getAttribute('data-label'), top: l.getBoundingClientRect().top } : null; });
  env.check(ind && ind.label === 'plays next' && ind.top >= dv.bottom, 'over the active area the indicator snaps under the divider and says "plays next" (' + JSON.stringify(ind) + ')');
  await g.page.up();
  await sleep(150);
  o = (await g.run(pageQueue, stage)).order;
  env.check(o[0] === pn, 'dropping it there makes ' + pn + ' queue position 1');
  env.check(await g.run(active) === act0, 'no Job started or stopped, and the clock did not move');
  // Drops that would change nothing show no indicator: the first Job onto the active area, a tile onto its own place.
  await dragTo(g, await g.run(pageGripPoint, stage, pn), { x: dv.x, y: dv.top - 60 });
  const none1 = await g.run(() => { const l = document.querySelector('.drop-line'); return !l || l.hidden; });
  await g.page.up();
  q = await g.run(pageQueue, stage);
  const self = q.tiles[1];
  const sp = await g.run(pageGripPoint, stage, self);
  await dragTo(g, sp, { x: sp.x + 30, y: sp.y + 3 });
  const none2 = await g.run(() => { const l = document.querySelector('.drop-line'); return !l || l.hidden; });
  await g.page.up();
  await sleep(150);
  env.check(none1 && none2 && (await g.run(pageQueue, stage)).order.join() === q.order.join(), 'drops that change nothing show no indicator and change nothing');
  // Keyboard: Up moves one place, Home to the top, announced politely.
  q = await g.run(pageQueue, stage);
  const kid = q.tiles[q.tiles.length - 1], kpos = q.order.indexOf(kid);
  await g.run((st, id) => document.querySelector('[data-test="stage-' + st + '"] [data-grip="' + id + '"]').focus(), stage, kid);
  await g.page.key('ArrowUp');
  await sleep(150);
  const k1 = (await g.run(pageQueue, stage)).order.indexOf(kid);
  if (k1 === kpos && !env.browser.hasFocus) env.hand('reordering with Up / Down / Home on a focused grip (headless Firefox gives the page no focus)');
  else {
    env.check(k1 === kpos - 1, 'Up on a focused grip moves the Job up one place');
    await g.page.key('Home');
    await sleep(150);
    env.check((await g.run(pageQueue, stage)).order[0] === kid, 'Home moves it to the top');
    env.check(/number 1 of/.test(await g.run(() => document.querySelector('[data-test="queue-status"]').textContent)), 'the new position is announced');
    env.check(await g.run((id) => document.activeElement && document.activeElement.getAttribute('data-grip') === id, kid), 'focus stays on the moved Job\'s grip');
  }
  // A short window: the Jobs that don't fit wait in the deck, which lists them with grips (Pause to reorder while running).
  await g.click('pause'); // resume
  await g.page.viewport(1440, 560, false);
  await sleep(600);
  q = await g.run(pageQueue, stage);
  const deck = await g.run((st) => { const d = document.querySelector('[data-test="stage-' + st + '"] [data-queue-toggle]'); return d ? d.textContent : null; }, stage);
  env.check(deck && new RegExp('QUEUE \\+' + (q.waiting.length - q.tiles.length) + '$').test(deck), 'the deck counts the hidden Jobs: ' + deck);
  await g.click('queue-deck', await g.run((st) => Array.from(document.querySelectorAll('[data-test="queue-deck"]')).findIndex((d) => d.getAttribute('data-queue-toggle') === st), stage));
  for (let i = 0; i < 50; i++) { q = await g.run(pageQueue, stage); if (q.listed.length && q.listed.join() === q.waiting.slice(q.tiles.length).join()) break; await sleep(100); } // the week runs: a Job may just have moved
  env.check(q.listed.join() === q.waiting.slice(q.tiles.length).join(), 'the expanded deck lists the hidden Jobs in order');
  await g.click('queue-pause', 0, scope);
  env.check((await g.status()).paused, 'Pause to reorder pauses the week');
  await sleep(300);
  q = await g.run(pageQueue, stage);
  env.check(q.listed.length >= 2 && q.listed.every((id) => q.grips.indexOf(id) >= 0), 'deck rows have grips');
  const r2 = q.listed[1], r1 = q.listed[0];
  await dragTo(g, await g.run(pageGripPoint, stage, r2), await g.run(pageItemPoint, stage, r1, 0.2));
  await g.page.up();
  await sleep(150);
  o = (await g.run(pageQueue, stage)).order;
  env.check(o.indexOf(r2) === o.indexOf(r1) - 1, 'dragging inside the deck list reorders too');
  await g.page.viewport(1440, 900, false);
  // One card per Job: a partly active Job is one tile with its waiting housings as dimmed segments, a status and a grip.
  // The page plays the week on to the first one (about half a week, which took two minutes to watch).
  const part = await g.run(() => {
    const E = window.IdlePM.engine, s = window.idlePMState, find = () => s.jobs.find((x) => x.h && E.activeCount(x) > 0 && E.jobView(s, x).queued > 0);
    E.resume(s, Date.now());
    while (s.phase === 'running' && !find()) { E.advance(s, E.weekMs(s) / 400); if (s.issue) E.resolveIssue(s, 0, Date.now()); }
    const j = find(); if (!j || s.phase !== 'running') return null;
    E.pause(s, Date.now()); return j.id;
  });
  env.check(!!part, 'a partly active Job during the week: ' + part);
  await sleep(600);
  const pv = await g.run((id) => {
    const E = window.IdlePM.engine, s = window.idlePMState, j = E.jobById(s, id), v = E.jobView(s, j);
    const card = document.querySelector('[data-test="job"][data-job="' + id + '"]');
    return { stage: j.stage, housings: j.housings, queued: v.queued, pos: E.queueOrder(s, j.stage).indexOf(j) + 1,
      segs: card.querySelectorAll('.seg').length, idle: card.querySelectorAll('.seg.idle').length, status: card.querySelector('.t-status').textContent,
      cut: card.querySelector('.t-status').scrollWidth > card.querySelector('.t-status').clientWidth + 1,
      grip: !!card.querySelector('[data-test="queue-grip"]'), queuedTile: !!document.querySelector('[data-test="queue-job"][data-job="' + id + '"]') };
  }, part);
  env.check(!pv.queuedTile && (await g.run(pageOneCard)).length === 0, part + ' shows as one card only');
  env.check(pv.segs === pv.housings && pv.idle === pv.queued, 'one segment per housing, the ' + pv.queued + ' waiting one(s) dimmed (' + pv.segs + ' segments)');
  env.check(new RegExp('^Queue #' + pv.pos + '$').test(pv.status), 'its status line: ' + pv.status);
  env.check(pv.grip, 'while paused it has the grip');
  env.check(!pv.cut, 'its status line fits beside the grip (not cut off)');
};

// Queued tiles (20.0): each is as tall as its words, and as many stand in the trough as fit; the deck holds the rest. The deck is
// opened to see how tall the first hidden Job's tile is: it must not have fitted. Running and paused give the same tiles.
function pageQueueFit() {
  return Array.from(document.querySelectorAll('.col .trough')).map((t) => {
    const col = t.closest('.col'), tiles = Array.from(t.querySelectorAll('.queue-tiles .qtile')), deck = t.querySelector('[data-test="queue-deck"]'), next = t.querySelector('.queue-list .qtile');
    // room: between the last tile and what follows it (the deck at the trough's foot, else the foot), without the gap.
    const box = t.getBoundingClientRect(), H = parseFloat(document.getElementById('board').style.getPropertyValue('--trough-h')), over = Math.round((box.height - H) * 10) / 10;
    const last = tiles[tiles.length - 1], from = last && last.getBoundingClientRect().bottom, room = !last ? null : Math.round((deck ? deck.getBoundingClientRect().top - 8 - from : box.top + H - 10 - from) * 10) / 10;
    const under = tiles.map((q) => { const x = document.createRange(); x.selectNodeContents(q.querySelector('.t-name')); return Math.round((q.getBoundingClientRect().bottom - x.getBoundingClientRect().bottom) * 10) / 10; });
    const cut = tiles.filter((q) => { const e = q.querySelector('.t-name'), j = window.IdlePM.engine.jobById(window.idlePMState, q.dataset.job); return e.scrollWidth > e.clientWidth + 1 || e.textContent !== j.name + ' · ' + j.hub; }).length;
    return { stage: col.dataset.stage, ids: tiles.map((q) => q.dataset.job).join(), heights: tiles.map((q) => q.offsetHeight), under, cut, over, room, deck: !!deck, next: next ? next.offsetHeight : 0 };
  }).filter((c) => c.ids || c.deck);
}
flows['queue-fit'] = async function (env) {
  const saved = [], g = await env.game();
  await g.page.viewport(1600, 950);
  await g.startWeek1('seed=4&week=600&issueChance=0&special=0');
  await g.run(() => { const s = window.idlePMState, E = window.IdlePM.engine; while (s.phase === 'running' && s.simMs < 0.6 * E.weekMs(s)) E.advance(s, E.weekMs(s) / 400); s.lastRealMs = Date.now(); });
  await sleep(700);
  if (env.shots) await abShot(env, g, saved, 'queue-desktop');
  // Fixture: twelve more Jobs in Design's queue, with short and long names.
  await g.run(() => {
    const s = window.idlePMState, E = window.IdlePM.engine, from = s.jobs.find((j) => j.stage === 'design' && !E.activeCount(j));
    for (let i = 0; i < 12; i++) s.jobs.push(Object.assign(JSON.parse(JSON.stringify(from)), { id: 'JOB-259' + (10 + i), name: i % 3 === 1 ? 'Sparrow Hill Ct Extension' : 'Elm Spur', hub: i % 3 === 1 ? 'North Yard' : 'West Gate' }));
  });
  const lines = {}; let more = 0;
  for (const [w, h] of [[1600, 950], [1440, 900], [1280, 1000], [1101, 1200], [1920, 1080]]) {
    await g.page.viewport(w, h); await sleep(700);
    const at = w + 'x' + h + ': ', run = await g.run(pageQueueFit);
    env.check(run.length >= 1 && run.some((c) => c.heights.length), at + 'queued tiles show ' + JSON.stringify(run.map((c) => c.stage + ' ' + c.heights.join('/'))));
    await g.click('pause'); await sleep(400);
    const still = await g.run(pageQueueFit);
    env.check(still.every((c, i) => c.ids === run[i].ids && c.heights.join() === run[i].heights.join()), at + 'pausing changes no tile and no count');
    const decks = await g.count('queue-deck'); more += decks; for (let i = 0; i < decks; i++) await g.click('queue-deck', i);
    await sleep(300);
    const open = await g.run(pageQueueFit);
    open.forEach((c, i) => {
      c.heights.forEach((x) => { lines[x] = 1; });
      env.check(c.under.every((u) => u >= 6 && u <= 10) && !c.cut, at + c.stage + ': every queued tile ends right under its name, in full (' + c.under.join() + ')');
      env.check(!c.heights.length || run[i].room >= 0 && run[i].over <= 1, at + c.stage + ': the shown ones fit (' + run[i].room + 'px left, trough ' + run[i].over + ')');
      env.check(!c.deck || !c.heights.length || run[i].room < c.next + 8, at + c.stage + ': and one more would not (' + run[i].room + 'px left, the next is ' + c.next + 'px)');
    });
    for (let i = 0; i < decks; i++) await g.click('queue-deck', i);
    await g.click('pause'); await sleep(200);
  }
  env.check(more >= 5, 'queues too long for their column were seen (' + more + ' decks)');
  env.check(Object.keys(lines).length >= 2, 'names of one and of two lines were seen (' + Object.keys(lines).join(', ') + 'px)');
  if (saved.length) env.note('saved: ' + saved.join(', '));
};
flows['queue-fit'].timeout = 180000;

// A board with three, four and five working tiles in every column, a full hand, week cards with their tags and long queues
// (fixtures): scrolled to the bottom, everything in the columns, their Queue lines and the slot dimension stand clear of the
// perk cards, the title block and the dock; scrolled to the top, everything is whole; no tile shrinks.
const pageClear = () => {
  const box = (e) => e.getBoundingClientRect(), seen = (r) => r.width > 0 && r.height > 0;
  const over = Array.from(document.querySelectorAll('#perks .tcard, #perks [class*="card"], #perks .hand-info, #perks .hand-info *, #titleblock, .titleblock, .titleblock *, #dock, #dock *')).filter((e) => !e.closest('.sr-only')).map((e) => [e.className || e.id || e.tagName, box(e)]).filter((x) => seen(x[1]));
  const under = Array.from(document.querySelectorAll('.trough, .trough .job, .trough .q-divider, .trough .qtile, .trough .slot-open, .trough .deck, .bin')).map((e) => [(e.closest('.col') || e).id + ' ' + e.className, box(e)]).concat(Array.from(document.querySelectorAll('#sheet .sh-dim text, #sheet .sh-dim rect, #sheet .sh-dim path, #sheet .sh-dim line')).map((e) => ['slot dimension ' + (e.textContent || e.tagName), box(e)])).filter((x) => x[1].width > 0 || x[1].height > 0);
  const hits = []; let gap = 1e9, top = 1e9; over.forEach(([, a]) => { top = Math.min(top, a.top); });
  under.forEach(([n, b]) => over.forEach(([m, a]) => { if (b.left < a.right && a.left < b.right) { gap = Math.min(gap, a.top - b.bottom); if (b.bottom > a.top) hits.push(n + ' under ' + String(m) + ' by ' + (b.bottom - a.top).toFixed(1)); } }));
  const cut = []; document.querySelectorAll('.trough .job').forEach((j) => { const t = box(j.closest('.trough')), b = box(j); if (b.bottom > t.bottom + .5 || b.top < t.top - .5) cut.push(j.dataset.job); });
  const s = window.idlePMState, E = window.IdlePM.engine;
  return { hits: hits.slice(0, 6), n: hits.length, gap: +gap.toFixed(1), coverTop: +top.toFixed(1), cut, y: window.scrollY, max: document.documentElement.scrollHeight - innerHeight, wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    dim: (document.querySelector('#sheet .sh-dim text') || {}).textContent, tiles: s.config.stages.map((x) => document.querySelectorAll('#col-' + x.id + ' .trough > .job').length), slots: s.config.stages.map((x) => E.stageSlots(s, x.id)), heights: Array.from(new Set(Array.from(document.querySelectorAll('.trough .tile:not(.sp)'), (t) => +box(t).height.toFixed(1)))) };
};
flows['many-slots'] = async function (env) {
  const saved = [], g = await env.game(); await g.page.viewport(1440, 900);
  await g.startWeek1('seed=4&week=600&issueChance=0&special=0');
  await g.run(() => { const s = window.idlePMState, E = window.IdlePM.engine; while (s.phase === 'running' && s.simMs < 0.6 * E.weekMs(s)) E.advance(s, E.weekMs(s) / 400); s.lastRealMs = Date.now(); });
  // A full hand and two week cards.
  await g.run(() => { const s = window.idlePMState, fams = s.config.cardFamilies, plain = fams.filter((f) => f.kind !== 'week' && f.kind !== 'fiscal' && f.effects && !f.effects.some((e) => /slot/i.test(e.type + e.hook)));
    while (s.equipped.length < s.config.maxPermanentPerks) { const f = plain.find((x) => !s.equipped.some((c) => c.familyId === x.id)); s.equipped.push({ familyId: f.id, rarity: 'C' }); }
    s.activeWeekCards = [{ familyId: 'permit-holiday', rarity: 'C', weeks: 2, week: 1 }]; });
  await g.click('pause'); await sleep(300);
  const sizes = {};
  for (const n of [3, 4, 5]) {
    await g.run((n) => { const s = window.idlePMState, from = s.jobs.find((j) => j.stage === 'construction' && j.h) || s.jobs.find((j) => j.stage === 'design'); s.config.stages.forEach((x) => { x.slots = n; });
      // Each milestone gets Jobs until its slots are full and seven wait; the first ones are set to work.
      s.config.stages.forEach((x) => { const mine = () => s.jobs.filter((j) => j.stage === x.id), src = mine()[0]; for (let i = 0; src && mine().length < n + 7; i++) s.jobs.push(Object.assign(JSON.parse(JSON.stringify(src)), { id: 'Job-9' + x.id.length + n + (10 + s.jobs.length), seq: 1000 + s.jobs.length }));
        mine().slice(0, 40).forEach((j, i) => { const on = i < n; if (j.cur) j.cur.active = on; if (j.h) j.h.forEach((h, k) => { h.done = false; h.active = on && k === 0; }); }); }); }, n);
    for (const [w, h] of [[1366, 768], [1440, 900], [1600, 950]]) {
      const at = w + 'x' + h + ', ' + n + ' slots: '; await g.page.viewport(w, h); await g.run(() => window.scrollTo(0, 0)); await sleep(700);
      const top = await g.run(pageClear); await g.run(() => window.scrollTo(0, 1e6)); await sleep(400); const end = await g.run(pageClear);
      (sizes[w] = sizes[w] || []).push(...end.heights);
      env.note(at + JSON.stringify(end));
      env.check(end.tiles.filter((t) => t >= n).length >= 3, at + 'working tiles by milestone ' + end.tiles.join());
      env.check(!end.n && end.gap >= (n > 3 ? 20 : 5), at + 'scrolled down, the columns, the Queue lines and "' + end.dim + '" clear the cards and the title block by ' + end.gap + 'px ' + JSON.stringify(end.hits));
      env.check(!end.cut.length && !top.cut.length && end.wide <= 0, at + 'every tile is whole in its column, the page no wider than the window ' + JSON.stringify([end.cut, end.wide]));
      if (n === 4 && w === 1440) await abShot(env, g, saved, 'four-slots');
    }
  }
  Object.keys(sizes).forEach((w) => env.check(new Set(sizes[w]).size === 1, w + ' wide: the tiles stay the same height with 3, 4 and 5 slots ' + JSON.stringify(sizes[w])));
  if (saved.length) env.note('saved: ' + saved.join(', '));
};
flows['many-slots'].timeout = 180000;

// Saves without the page's own setting (config.autoWeekReport: the page closes every week by itself), as a script makes them.
// The page used to stay on Friday close for ever. One in the last hours of its week, one already stuck on Friday.
function flaglessSave(dir, stuck) {
  const E = require(path.join(ROOT, 'src/engine.js')), SV = require(path.join(ROOT, 'src/save.js'));
  const cfg = JSON.parse(JSON.stringify(require(path.join(ROOT, 'src/config.js')))); cfg.issues.chance = 0; cfg.special.on = false;
  const s = E.newRun(cfg, { seed: 12 }); let t = 1e6; E.pickOpening(s, 0); E.startWeek(s, t);
  E.syncClock(s, t += E.weekMs(s) - 1500); if (stuck) E.syncClock(s, t += 5000); else E.pause(s, t);
  if (s.phase !== (stuck ? 'friday' : 'running') || 'autoWeekReport' in s.config) throw new Error('flaglessSave: ' + s.phase);
  const iso = new Date().toISOString(), file = path.join(dir, 'flagless-' + (stuck ? 'friday-' : 'week-') + Date.now() + '.json');
  fs.writeFileSync(file, SV.stringify(SV.makeSave(s, { id: 'flagless-' + Date.now(), build: SV.BUILD, seed: 12, seedSource: 'chosen', custom: false, customOptions: [], startedAt: iso }, null, iso)));
  return file;
}
async function importSave(g, file) {
  await g.goto('seed=9'); await g.waitScreen('opening'); await g.choose('opening-pick', 0, 'opening-take'); await g.waitNoScreen();
  await g.click('menu-button'); await g.waitScreen('menu'); await g.click('run-panel-toggle');
  await g.page.setFiles('[data-test="import-file"]', file);
  await g.waitScreen('confirm-import'); await g.click('confirm-replace'); await g.run(pageCloseOld);
}
flows['save-week-close'] = async function (env) {
  let g = await env.game(); const dir = path.dirname(g.page.ctx.downloadDir || require('os').tmpdir());
  const report = async (what) => {
    await g.waitScreen('draft', 8000);
    const r = await g.run(() => ({ week: window.idlePMState.week, settled: window.idlePMState.settlements.length, on: window.idlePMState.config.autoWeekReport, title: document.getElementById('dlg-title').textContent }));
    env.check(r.week === 1 && r.settled === 1 && r.on === true && /January Week 1 report/.test(r.title), what + ': the week closed once and its report opened ' + JSON.stringify(r));
  };
  await importSave(g, flaglessSave(dir, false)); await g.waitNoScreen();
  env.check((await g.status()).paused, 'the imported week waits, paused');
  await g.click('pause'); await report('imported without the setting');
  g = await env.game(); await importSave(g, flaglessSave(dir, true)); await report('imported while stuck on Friday');
  // The same stuck run as this browser's own save: Continue on the start screen.
  const text = fs.readFileSync(flaglessSave(dir, true), 'utf8');
  const g2 = await env.game(); await g2.page.goto(fileUrl('index.html')); await g2.waitStart();
  await g2.run((text) => { localStorage.setItem('idlepm:run', text); }, text);
  await g2.page.reload(); await g2.waitStart(); await g2.click('start-continue'); await g2.waitScreen('draft', 8000);
  env.check(await g2.run(() => window.idlePMState.settlements.length === 1 && /January Week 1 report/.test(document.getElementById('dlg-title').textContent)), 'a saved run stuck on Friday recovers on Continue');
};

// ---------- Build 21: the "Bring in a Job" pad ----------
// A backup made by playing: three months and a little, then a moment in a running week when Capacity Engineering is empty, so the
// other milestones have their Jobs. Nothing more arrives that week and no issue comes (fixtures), so the pad stays open.
function padBackup(env, g, o) {
  const E = require(path.join(ROOT, 'src/engine.js')), SV = require(path.join(ROOT, 'src/save.js')), AP = require(path.join(ROOT, 'tests/autoplay.js'));
  const cfg = JSON.parse(JSON.stringify(require(path.join(ROOT, 'src/config.js')))); cfg.autoWeekReport = true; cfg.testOffer = PLAIN_CARDS; cfg.special.on = false;
  const s = AP.playMonth(E, cfg, { seed: 3, strategy: 'good', months: 3 }).state; let t = 1e12; delete s.config.testOffer;
  if (s.phase === 'recap') E.continueToNextMonth(s); if (s.phase === 'draft') E.pickCard(s, 0);
  Object.assign(s.tree.levels, { 'ce-start': 1, 'ce-load-study-templates': 1, 'ce-intake-calls': 4 }, o.levels); s.nextIssuePlan = null; s.config.issues.chance = 0;
  E.startWeek(s, t); s.intake.meter = o.meter || 0;
  for (let i = 0; !E.padView(s); i++) { if (i > 400) throw new Error('padBackup: Capacity Engineering is never empty'); E.syncClock(s, t += 500); }
  s.schedule[s.week] = s.schedule[s.week].slice(0, s.arrivalCursor); s.reserveCheckMs = Infinity; E.pause(s, t);
  const iso = new Date().toISOString(), dir = path.dirname(g.page.ctx.downloadDir || require('os').tmpdir()), file = path.join(dir, 'pad-' + Date.now() + '.json');
  const run = { id: 'pad-flow-' + Date.now(), build: SV.BUILD, seed: 3, seedSource: 'chosen', custom: false, customOptions: [], startedAt: iso };
  fs.writeFileSync(file, SV.stringify(SV.makeSave(s, run, null, iso)));
  return file;
}
async function openPad(env, g, o) {
  const go = (h, i, w) => g.touch ? g.tap(h, i, w) : g.click(h, i, w);
  await g.waitScreen('opening'); await go('opening-pick', 0, 'dialog'); await go('opening-take'); await g.waitNoScreen();
  await go('menu-button'); await g.waitScreen('menu'); await go('run-panel-toggle');
  await g.page.setFiles('[data-test="import-file"]', padBackup(env, g, o)); await g.waitScreen('confirm-import'); await go('confirm-replace'); await g.waitNoScreen();
}
function pagePad() {
  const st = window.idlePMState, pad = document.querySelector('[data-test="intake-pad"]'), used = document.querySelector('[data-test="intake-pad-used"]'), e = pad || used;
  const r = e && e.getBoundingClientRect(), col = document.querySelector('[data-test="stage-ce"]').getBoundingClientRect();
  // A text that leaves the pad, or its own box.
  const cut = e ? Array.from(e.querySelectorAll('b, .label')).filter((x) => { const q = document.createRange(); q.selectNodeContents(x); const t = q.getBoundingClientRect(); return t.left < r.left || t.right > r.right || t.top < r.top || t.bottom > r.bottom || x.scrollWidth > x.clientWidth + 1; }).length : 0;
  return { open: !!pad, used: !!used, meter: st.intake.meter, on: e ? e.querySelectorAll('.cp-segs i.on').length : 0, segs: e ? e.querySelectorAll('.cp-segs i').length : 0, text: e ? e.innerText.replace(/\s+/g, ' ').trim() : '', aria: pad ? pad.getAttribute('aria-label') : '',
    ce: st.jobs.filter((j) => j.stage === 'ce').length, came: st.jobs.filter((j) => j.padJob).length, x: r ? r.left + r.width / 2 : 0, y: r ? r.top + r.height / 2 : 0, w: r ? r.width : 0,
    inside: !!r && r.left >= col.left - 0.5 && r.right <= col.right + 0.5 && r.left >= 0 && r.right <= window.innerWidth + 0.5, cut: cut, slots: document.querySelectorAll('[data-test="stage-ce"] .slot-open').length,
    mark: !!document.querySelector('[data-test="tab-intake"]'), tab: document.querySelector('[data-test="stage-tab"][data-stage="ce"]').getAttribute('aria-label'), focus: document.activeElement.dataset.followUp || document.activeElement.getAttribute('data-test') || '' };
}
// The Jobs in Capacity Engineering are gone (a fixture: they would take minutes), and the pad is open again.
const clearCe = (g) => g.run(() => { const s = window.idlePMState; s.jobs = s.jobs.filter((j) => j.stage !== 'ce' || (j.stage = 'cleared', j.cur = null, j.clearedWeek = 1, j.clearedAtMs = 0, j.settledWeek = 1, true)); });
const PAD_BANNED = /\b(taps?|amplifiers?|splitters?|fiber nodes?|legs?|terminators?|end of line|plant maps?|stages?|milestone credits?|add(s|ed)? work|load)\b/i;
flows['intake-pad'] = async function (env) {
  const g = await env.game(); await g.goto('seed=9'); await openPad(env, g, { meter: 4 });
  const see = async () => { await sleep(150); return g.run(pagePad); };
  let p = await see(); env.check(!p.open && !p.used && p.slots > 0, 'paused: open slots, no pad ' + JSON.stringify(p));
  await g.click('pause'); await g.waitFor(() => !!document.querySelector('[data-test="intake-pad"]'), [], 5000, 'the pad');
  p = await see(); env.check(p.open && p.on === 4 && p.segs === 10 && p.slots === 0 && p.inside && !p.cut && /^\+ Bring in a Job 2 left this week$/i.test(p.text), 'running, Capacity Engineering empty: the pad in place of the open slots, 4 of 10, 2 left ' + JSON.stringify(p));
  env.check(p.aria === 'Bring in a Job: 4 of 10 clicks, 2 left this week' && !PAD_BANNED.test(p.aria + ' ' + p.text), 'its label: ' + p.aria);
  await g.page.down(p.x, p.y); let q = await see(); env.check(q.meter === 5, 'a press counts when it lands');
  await g.page.up(); q = await see(); env.check(q.meter === 5, 'and not again when it is let go');
  if (env.shots) { fs.mkdirSync(path.join(ROOT, 'screenshots'), { recursive: true }); await sleep(700); await g.page.move(5, 400); await sleep(300); await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-pad-desktop.png')); }
  await g.run(() => { window.padWas = document.querySelector('[data-test="intake-pad"]'); });
  for (let i = 0; i < 4; i++) await g.page.click(p.x, p.y);
  q = await see(); env.check(q.meter === 9 && q.on === 9 && await g.run(() => window.padWas === document.querySelector('[data-test="intake-pad"]')), 'four quick clicks: 9 of 10, on the same button');
  await g.page.click(p.x, p.y); q = await see(); env.check(!q.open && q.came === 1 && q.ce === 1 && q.meter === 0, 'the tenth brings in one Job and the pad makes room for it ' + JSON.stringify(q));
  await clearCe(g); await g.waitFor(() => !!document.querySelector('[data-test="intake-pad"]'), [], 5000, 'the pad again');
  await g.run(() => document.querySelector('[data-test="intake-pad"]').focus());
  await g.page.key('Enter'); q = await see(); env.check(q.meter === 1 && q.focus === 'intake-pad' && /1 left this week/i.test(q.text), 'Enter is a click, and the pad keeps the focus ' + JSON.stringify(q));
  if (g.page.holdKey) await g.page.holdKey('Enter', 6); else { await g.page.key('Enter'); env.hand('a held Enter on the pad counts one click (this driver cannot send auto-repeat keys)'); }
  q = await see(); env.check(q.meter === 2, 'a held key is one click (' + q.meter + ')');
  for (let i = 0; i < 8; i++) await g.page.key(i % 2 ? 'Enter' : 'Space');
  q = await see(); env.check(q.came === 2 && /^Job-/.test(q.focus), 'Space too; the focus goes on to the new Job (' + q.focus + ')');
  await clearCe(g); await g.waitFor(() => !!document.querySelector('[data-test="intake-pad-used"]'), [], 5000, 'the note');
  q = await see(); env.check(!q.open && q.used && /^All caught up No more extra Jobs this week$/i.test(q.text) && !q.mark && !q.cut, 'none left: it says so quietly (' + q.text + ')');
  await g.page.click(q.x, q.y); q = await see(); env.check(q.meter === 0 && q.came === 2, 'and does nothing');
  // Standing Intake: it fills by itself.
  await g.run(() => { const s = window.idlePMState; s.tree.levels['ce-standing-intake'] = 1; s.intake.used = []; }); await g.speed('fast');
  await g.waitFor(() => window.idlePMState.intake.meter > 2, [], 8000, 'it fills'); q = await see(); env.check(q.open && q.on >= 2 && /Fills by itself$/.test(q.aria), 'Standing Intake fills it ' + JSON.stringify(q));
  await g.waitFor(() => window.idlePMState.jobs.filter((j) => j.padJob).length === 3, [], 15000, 'the Job by itself'); env.check(true, 'and brings the Job in');
  await g.click('menu-button'); await g.waitScreen('menu'); await g.click('menu-stats'); await g.waitScreen('stats');
  if (await g.count('stats-tab-jobs')) await g.click('stats-tab-jobs');
  const row = await g.run(() => { const d = document.querySelector('[data-test="dialog"]'); d.querySelectorAll('details').forEach((x) => { x.open = true; }); const m = /Jobs brought in with the pad\s*(\d+)/.exec(d.textContent); return m && m[1]; });
  env.check(row === '3', 'Year stats count them: ' + row);
};
flows['intake-pad'].timeout = 120000;
flows['intake-pad-phone'] = async function (env) {
  for (const size of [[390, 844], [320, 640]]) {
    const at = ' at ' + size.join('x'), g = await mobileGame(env, size, 'seed=9'); g.touch = true;
    await openPad(env, g, { meter: 4 }); const see = async () => { await sleep(150); return g.run(pagePad); };
    await g.tap('stage-tab', 2); await g.tap('pause'); await g.waitFor(() => !!document.querySelector('[data-test="tab-intake"]'), [], 5000, 'the + on the tab');
    let p = await see(); env.check(p.mark && /you can bring in a Job/.test(p.tab) && !PAD_BANNED.test(p.tab), 'from another column, the CAP tab shows a "+"' + at + ': ' + p.tab);
    const m = await g.run(() => { const r = document.querySelector('[data-test="tab-intake"]').getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, w: r.width }; });
    env.check(m.left >= 0 && m.right <= size[0] && m.top >= 0 && m.w > 10, 'the "+" is on the screen' + at + ' ' + JSON.stringify(m));
    await g.tap('stage-tab', 0); await sleep(400); p = await see(); env.check(p.open && p.on === 4 && p.inside && !p.cut && p.slots === 0 && p.w > 200, 'the pad fits its column' + at + ' ' + JSON.stringify(p));
    const L = [p.x - 60, p.y], R = [p.x + 60, p.y];
    await g.page.fingerDown(0, L[0], L[1]); await g.page.fingerDown(1, R[0], R[1]); let q = await see(); env.check(q.meter === 6, 'two fingers at once count as two, as they land' + at + ' (' + q.meter + ')');
    await g.page.fingerUp(1); await g.page.fingerUp(0); q = await see(); env.check(q.meter === 6, 'lifting them adds nothing' + at);
    if (env.shots && size[0] === 390) { await sleep(700); await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-pad-phone-390.png')); }
    for (let i = 0; i < 4; i++) await g.page.tap(i % 2 ? L[0] : R[0], p.y);
    q = await see(); env.check(q.came === 1 && !q.open && !q.mark, 'the tenth brings in the Job, and the "+" goes' + at + ' ' + JSON.stringify(q));
    await g.run(() => { window.idlePMState.intake.used = [window.idlePMState.week, window.idlePMState.week]; }); await clearCe(g); await g.waitFor(() => !!document.querySelector('[data-test="intake-pad-used"]'), [], 5000, 'the note');
    q = await see(); env.check(q.used && q.inside && !q.cut && !q.mark, 'none left: a quiet note and no "+"' + at + ' (' + q.text + ')');
    await fitCheck(env, g, size, 'the pad\'s column');
  }
};
flows['intake-pad-phone'].timeout = 120000;

// The Capacity Engineering map with its side branch, on desktop and on phones 390 and 320 wide: the drawing rules on the real
// text, the two unlocks picked, read and bought.
flows['tree-split'] = async function (env) {
  const T = treeModule(), pick = (g, id) => g.run((id) => document.querySelector('[data-tree-node="' + id + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true })), id);
  for (const size of [[1440, 900], [390, 844], [320, 640]]) {
    const wide = size[0] > 1000, at = ' at ' + size.join('x'), g = wide ? await env.game() : await env.touchGame();
    if (!wide) { g.touch = true; await g.page.mobileViewport(size[0], size[1]); }
    await importTreeBackup(env, g, 'seed=9', 5000000); await g.waitScreen('tree');
    const go = (h) => g.touch ? g.tap(h) : g.click(h), read = () => g.run(pageTree);
    await go('tree-tab-ce'); for (const id of ['ce-start', 'ce-load-study-templates']) { await pick(g, id); await go('tree-buy'); }
    const m = await g.run(pageTreeBoxes), d = T.drawingOf('ce', wide ? 'wide' : 'phone');
    if (size[0] !== 320) { d.shapes = m.shapes.concat(d.shapes.filter((x) => /^split/.test(x.id))); d.labels = m.labels.concat(m.band).concat(m.decor); }
    const bad = T.checkDrawing(d); env.check(!bad.length && m.splitters.length === 2 && m.splitters.every((x) => !x.filled) && m.shapes.length === 29, 'the map with its two splits follows the drawing rules' + at + (bad.length ? ': ' + bad.join('; ') : ''));
    const off = await g.run((w) => { const b = document.querySelector('[data-test="dialog"]'); return Array.from(b.querySelectorAll('[data-test="tree-node"] text, [data-test="tree-node"] path, [data-test="tree-node"] circle')).filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -0.5 || r.right > w + 0.5); }).length; }, size[0]);
    env.check(off === 0, 'nothing of it leaves the screen' + at);
    await pick(g, 'ce-intake-calls'); let t = await read();
    env.check(t.name === 'Intake Calls' && /Level 1: 1 Job every other week\. Level 2: 1 Job a week\. Level 3: 3 Jobs every two weeks\. Level 4: 2 Jobs a week\./.test(t.effect) && /Buy .*1,\d{3}/.test(t.buy) && !t.buyDisabled, 'Intake Calls opens after Load Study Templates' + at + ': ' + t.buy + ' | ' + t.effect);
    for (let i = 0; i < 4; i++) await go('tree-buy');
    t = await read(); const lv = await g.run(() => window.idlePMState.tree.levels['ce-intake-calls']); env.check(lv === 4 && (t.buy === null || t.buyDisabled || !/Buy/.test(t.buy)), 'four levels, never more' + at + ' (' + lv + ', ' + t.buy + ')');
    await pick(g, 'ce-standing-intake'); t = await read(); env.check(t.name === 'Standing Intake' && /fills by itself in about a workday/.test(t.effect), 'Standing Intake at its end' + at); await go('tree-buy');
    env.check(await g.run(() => window.idlePMState.tree.levels['ce-standing-intake']) === 1, 'bought' + at); const text = await g.run(() => document.querySelector('[data-test="dialog"]').innerText); env.check(/side branch/i.test(text) && !TREE_FORBIDDEN.test(text), 'the details name the line\'s side branch' + at);
    if (env.shots && size[0] !== 320) {
      if (!wide) await g.page.mobileViewport(390, 1400); await sleep(700);
      await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + (wide ? '-tree-ce.png' : '-tree-ce-phone.png'))); }
  }
};
flows['tree-split'].timeout = 120000;
// The same on Construction's map (Build 22): the split right after Check-In Radio on line D (23.0; until then on line A), with Steady Hand and Next in Line.
flows['tree-split-hold'] = async function (env) {
  const T = treeModule(), pick = (g, id) => g.run((id) => document.querySelector('[data-tree-node="' + id + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true })), id);
  for (const size of [[1440, 900], [390, 844], [320, 640]]) {
    const wide = size[0] > 1000, at = ' at ' + size.join('x'), g = wide ? await env.game() : await env.touchGame();
    if (!wide) { g.touch = true; await g.page.mobileViewport(size[0], size[1]); }
    await importTreeBackup(env, g, 'seed=9', 5000000); await g.waitScreen('tree');
    const go = (h) => g.touch ? g.tap(h) : g.click(h), read = () => g.run(pageTree);
    await go('tree-tab-construction'); for (const id of ['construction-start', 'construction-check-in-radio']) { await pick(g, id); await go('tree-buy'); }
    const m = await g.run(pageTreeBoxes), d = T.drawingOf('construction', wide ? 'wide' : 'phone');
    if (size[0] !== 320) { d.shapes = m.shapes.concat(d.shapes.filter((x) => /^split/.test(x.id))); d.labels = m.labels.concat(m.band).concat(m.decor); }
    const bad = T.checkDrawing(d); env.check(!bad.length && m.splitters.length === 2 && m.splitters.every((x) => !x.filled) && m.shapes.length === 29, 'the map with its two splits follows the drawing rules' + at + (bad.length ? ': ' + bad.join('; ') : ''));
    await pick(g, 'construction-steady-hand'); let t = await read();
    env.check(t.name === 'Steady Hand' && /keep clicking it: 2, 3, 4, then 5 times a second\. A held click counts for half a click\./.test(t.effect) && !t.buyDisabled, 'Steady Hand opens after Check-In Radio alone' + at + ': ' + t.buy + ' | ' + t.effect);
    await go('tree-buy'); await pick(g, 'construction-next-in-line'); t = await read(); env.check(/2,500/.test(t.buy) && !t.buyDisabled, 'Next in Line can be bought after one level of it, for 2,500' + at + ': ' + t.buy); await pick(g, 'construction-steady-hand');
    for (let i = 0; i < 3; i++) await go('tree-buy');
    t = await read(); const lv = await g.run(() => window.idlePMState.tree.levels['construction-steady-hand']); env.check(lv === 4 && (t.buy === null || t.buyDisabled || !/Buy/.test(t.buy)), 'four levels, never more' + at + ' (' + lv + ', ' + t.buy + ')');
    await pick(g, 'construction-next-in-line'); t = await read(); env.check(t.name === 'Next in Line' && /your hold moves on to the next working Job there/.test(t.effect), 'Next in Line at its end' + at); await go('tree-buy');
    env.check(await g.run(() => window.idlePMState.tree.levels['construction-next-in-line']) === 1, 'bought' + at); const text = await g.run(() => document.querySelector('[data-test="dialog"]').innerText); env.check(/side branch/i.test(text) && !TREE_FORBIDDEN.test(text), 'the details name the line\'s side branch' + at);
    await pick(g, 'construction-tool-trailer'); t = await read(); env.check(t.name === 'Tool Trailer' && /Construction works 3% faster per level\./.test(t.effect), 'Tool Trailer says 3%' + at + ': ' + t.effect);
    if (env.shots && size[0] !== 320) {
      await pick(g, 'construction-steady-hand'); if (!wide) await g.page.mobileViewport(390, 1440); await sleep(700);
      await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + (wide ? '-tree-con.png' : '-tree-con-phone.png'))); }
  }
};
flows['tree-split-hold'].timeout = 120000;
// A save of the real 21.0 page (tests/make-page-save.js 21.0) with Construction unlocks bought: they stay where they are, the new
// ones start unbought, and once Steady Hand is there a held press works in the imported run.
flows['save-21-year'] = async function (env) {
  const file = path.join(ROOT, 'tests/saves/21.0-mid-year.json'), was = JSON.parse(fs.readFileSync(file, 'utf8')), lv = was.state.tree.levels;
  env.check(was.build === '21' && was.version === 12 && lv['construction-start'] && lv['construction-tool-trailer'] && lv['construction-foreman-calls'], 'made by the 21.0 page, with Construction upgrades ' + JSON.stringify(lv));
  const g = await env.game(); await importSave(g, file); await g.waitNoScreen();
  const look = () => g.run(() => { const s = window.idlePMState; return { week: s.week, bank: s.bonusBank, levels: JSON.stringify(s.tree.levels), jobs: s.jobs.map((j) => j.id + j.stage).join(), goal: window.IdlePM.engine.fiscalYearView(s).target, held: s.stats.input.held, hold: window.IdlePM.engine.holdRules(s) }; });
  const a = await look(); env.check(a.week === was.state.week && a.bank === was.state.bonusBank && a.levels === JSON.stringify(lv) && a.jobs === was.state.jobs.map((j) => j.id + j.stage).join() && a.held === 0 && a.hold === null, 'the same week, bank, Jobs and unlocks, and no holding yet ' + JSON.stringify([a.week, a.bank, a.levels]));
  await g.click('tree-button'); await g.waitScreen('tree'); await g.click('tree-tab-construction');
  const t = await g.run(pageTree), n = Object.keys(lv).filter((id) => /^construction-/.test(id) && lv[id] > 0).length; env.check(t.counts[3] === n + ' / 29' && t.nodes.length === 29, 'the map shows its ' + n + ' owned unlocks: ' + t.counts[3]);
  await g.click('tree-back'); await g.waitNoScreen();
  await g.run(pageOwn, 4, 0); if ((await g.status()).paused) await g.click('pause'); await g.waitFor(() => document.querySelectorAll('[data-test="job-follow"]:not([aria-disabled])').length > 0, [], 8000, 'a working tile');
  const p = await g.run(() => { const r = Array.from(document.querySelectorAll('[data-test="job-follow"]:not([aria-disabled])')).find((e) => !e.dataset.special).getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; });
  await g.page.down(p.x, p.y); await sleep(1500); await g.page.up(); const b = await look(); env.check(b.held >= 3, 'a held press works in it (' + b.held + ' held clicks)');
};

// Saves of the real 22.0 page (tests/make-page-save.js 22.0-holding and 22.0), from before the holding upgrades moved to line D:
// one owns both and no Check-In Radio, the other neither, but Check-In Radio.
flows['save-22-holding'] = async function (env) {
  const S = 'construction-steady-hand', N = 'construction-next-in-line', R = 'construction-check-in-radio', pick = (g, id) => g.run((id) => document.querySelector('[data-tree-node="' + id + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true })), id);
  for (const name of ['22.0-holding', '22.0']) {
    const file = path.join(ROOT, 'tests/saves/' + name + '-mid-year.json'), was = JSON.parse(fs.readFileSync(file, 'utf8')), lv = was.state.tree.levels, has = name === '22.0-holding', at = ' (' + name + ')';
    env.check(was.build === '22' && was.version === 13 && (has ? lv[S] === 2 && lv[N] === 1 && !lv[R] : !lv[S] && !lv[N] && lv[R] === 1), 'made by the 22.0 page' + at + ' ' + JSON.stringify(lv));
    const g = await env.game(); await importSave(g, file); await g.waitNoScreen();
    const look = () => g.run(() => { const s = window.idlePMState; return { week: s.week, bank: s.bonusBank, levels: JSON.stringify(s.tree.levels), jobs: s.jobs.map((j) => j.id + j.stage).join(), held: s.stats.input.held, hold: window.IdlePM.engine.holdRules(s), growth: s.config.years.passingsGrowth }; });
    const a = await look(); env.check(was.state.config.years.passingsGrowth === 1.235 && String(a.growth) === String(require(path.join(ROOT, 'src/config.js')).years.passingsGrowth), 'its next years grow as a new run\'s do' + at); env.check(a.week === was.state.week && a.bank === was.state.bonusBank && a.levels === JSON.stringify(lv) && a.jobs === was.state.jobs.map((j) => j.id + j.stage).join() && (has ? a.hold.perSecond === 3 && a.hold.next : a.hold === null), 'the same week, bank, Jobs and levels' + at + ' ' + JSON.stringify([a.week, a.bank, a.levels, a.hold]));
    await g.click('tree-button'); await g.waitScreen('tree'); await g.click('tree-tab-construction'); await pick(g, S);
    const look2 = await g.run((id) => { const e = document.querySelector('[data-tree-node="' + id + '"]'); return e.dataset.look + ' | ' + document.querySelector('[data-test="tree-details"]').innerText.replace(/\s+/g, ' '); }, S);
    env.check(has ? /^owned/.test(look2) && /2 \/ 4/.test(look2) && /Needs Already owned ✓/.test(look2) : /^buyable/.test(look2) && /0 \/ 4/.test(look2) && /Needs Check-In Radio ✓/.test(look2), 'the tree shows it ' + (has ? 'owned, needing nothing' : 'open after Check-In Radio') + at + ': ' + look2);
    await g.click('tree-back'); await g.waitNoScreen();
    if ((await g.status()).paused) await g.click('pause'); await g.waitFor(() => document.querySelectorAll('[data-test="job-follow"]:not([aria-disabled])').length > 0, [], 8000, 'a working tile');
    const p = await g.run(() => { const r = Array.from(document.querySelectorAll('[data-test="job-follow"]:not([aria-disabled])')).find((e) => !e.dataset.special).getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; });
    await g.page.down(p.x, p.y); await sleep(1500); await g.page.up(); const b = await look(); env.check(has ? b.held >= 2 : b.held === 0, 'a held press ' + (has ? 'goes on clicking' : 'is one click') + at + ' (' + b.held + ' held clicks)');
    env.check(!g.page.errors.length, 'no page errors' + at + ' ' + g.page.errors.join(' | '));
  }
};
// 24.0: saves of the real 22.0 and 23.0 pages with an old ability running (Spare Crew), one armed (Pre-Submittal Meeting) and one
// recharging (Forecast): all three stay owned and equipped, the first two are ready again, the third keeps its remaining time.
flows['save-24-abilities'] = async function (env) {
  for (const name of ['22.0', '23.0']) {
    const file = path.join(ROOT, 'tests/saves/' + name + '-abilities-mid-year.json'), was = JSON.parse(fs.readFileSync(file, 'utf8')).state, at = ' (' + name + ')';
    env.check(was.phase === 'running' && was.abilities.effects.length === 1 && was.abilities.armed['pre-submittal-meeting'] > 0, 'made with one running and one armed' + at);
    const g = await env.game(); await importSave(g, file); await g.waitNoScreen();
    const left = was.abilities.readyAt.forecast - (was.week - 1 + was.simMs / (was.config.weekSeconds * 1000));
    const r = await g.run(() => { const s = window.idlePMState; return { bank: s.bonusBank, levels: JSON.stringify(s.tree.levels), cool: window.IdlePM.engine.cooldownLeft(s, 'forecast'), jobs: s.jobs.map((j) => j.id + j.stage).join() }; });
    const d = await g.run(pageDock);
    env.check(r.bank === was.bonusBank && r.levels === JSON.stringify(was.tree.levels) && r.jobs === was.jobs.map((j) => j.id + j.stage).join(), 'the bank (no refund), the tree and the Jobs as they were' + at);
    env.check(d.slots.map((s) => s.id).join() === 'spare-crew,pre-submittal-meeting,forecast' && d.slots[0].status === 'ready' && ['ready', 'waiting'].includes(d.slots[1].status) && d.slots[2].status === 'cooling' && Math.abs(r.cool - left) < 0.05,
      'equipped as before; Spare Crew and Pre-Submittal Meeting ready, Forecast ' + r.cool.toFixed(2) + ' weeks (was ' + left.toFixed(2) + ')' + at + ': ' + d.slots.map((s) => s.status).join());
    await g.click('ability-slot', 0);
    env.check(await g.run(fxOn) === 'spare-crew', 'Spare Crew fires, the new way' + at);
    await fxEnd(g);
    env.check(!g.page.errors.length, 'no page errors' + at + ' ' + g.page.errors.join(' | '));
  }
};
// And a save of this release's first version (made by tests/make-page-save.js 24.0-first), with Spare Crew and Forecast running and
// Pre-Submittal Meeting recharging: what runs keeps its own end, everything new has the new prices and texts, no refund.
flows['save-24-first'] = async function (env) {
  const file = path.join(ROOT, 'tests/saves/24.0-first-mid-year.json'), was = JSON.parse(fs.readFileSync(file, 'utf8')).state, G = String(require(path.join(ROOT, 'src/config.js')).years.passingsGrowth);
  env.check(was.phase === 'running' && was.abilities.effects.map((f) => f.id).sort().join() === 'forecast,spare-crew' && was.config.years.passingsGrowth === 1.26, 'made with two running');
  const g = await env.game(); await importSave(g, file); await g.waitNoScreen();
  const look = () => g.run(() => { const s = window.idlePMState, E = window.IdlePM.engine; return { bank: s.bonusBank, levels: JSON.stringify(s.tree.levels), jobs: s.jobs.map((j) => j.id + j.stage).join(), until: s.abilities.effects.map((f) => f.id + f.until).join(), ready: JSON.stringify(s.abilities.readyAt), growth: String(s.config.years.passingsGrowth), week: s.week, text: E.abilities.text(s, 'spare-crew') }; });
  const r = await look(), d = await g.run(pageDock);
  env.check(r.week === was.week && r.bank === was.bonusBank && r.levels === JSON.stringify(was.tree.levels) && r.jobs === was.jobs.map((j) => j.id + j.stage).join(), 'the week, the bank (no refund), the tree and the Jobs as they were');
  env.check(r.until === was.abilities.effects.map((f) => f.id + f.until).join() && r.ready === JSON.stringify(was.abilities.readyAt), 'what runs keeps its end, what recharges its time: ' + r.until);
  env.check(d.slots.map((s) => s.status).join() === 'running,cooling,running' && r.growth === G && /^For \d workdays, .*; then the extra crews go home$/.test(r.text), 'the dock: ' + d.slots.map((s) => s.id + ' ' + s.status).join(', ') + '; ' + r.text + '; next years ' + r.growth);
  await g.click('pause'); await g.playUntil(() => window.idlePMState.phase !== 'running' || !!window.idlePMState.issue, [], { timeout: 120000, label: 'the week plays on' });
  env.check(!g.page.errors.length, 'no page errors ' + g.page.errors.join(' | '));
};
// And a save of 24.0 itself, made while Spare Crew runs: it goes on after loading, and when its time is up the extra crews go home:
// no more housings worked on than the normal slots, the rest back in the old order with their work.
flows['save-24-crew'] = async function (env) {
  const file = path.join(ROOT, 'tests/saves/24.0-spare-crew-mid-year.json'), was = JSON.parse(fs.readFileSync(file, 'utf8')).state;
  const g = await env.game(); await importSave(g, file); await g.waitNoScreen();
  const look = () => g.run(() => { const s = window.idlePMState, E = window.IdlePM.engine; return { runs: !!E.abilityRunning(s, 'spare-crew'), week: s.week, bank: s.bonusBank, slots: E.stageSlots(s, 'construction', true), had: (s.abilities.effects[0] || {}).had,
    jobs: E.stageJobs(s, 'construction').map((j) => ({ id: j.id, on: E.activeCount(j), wait: E.queuedCount(j), done: j.h.reduce((n, h) => n + h.progress, 0), said: j.notes.some((n) => /extra crews went home/.test(n.text || n)) })) }; });
  const a = await look(), on = (q) => q.jobs.reduce((n, j) => n + j.on, 0);
  env.check(a.runs && a.week === was.week && a.bank === was.bonusBank && on(a) > a.slots && a.jobs.every((j) => !j.wait) && Object.keys(a.had).length > 0, 'still running: ' + on(a) + ' housings worked on, ' + a.slots + ' normal slots');
  await g.click('pause'); await g.playUntil(() => !window.IdlePM.engine.abilityRunning(window.idlePMState, 'spare-crew'), [], { timeout: 120000, label: 'Spare Crew ends' });
  const b = await look(), old = a.jobs.map((j) => j.id), stay = b.jobs.filter((j) => old.includes(j.id)), first = Object.keys(a.had).filter((id) => b.jobs.some((j) => j.id === id));
  env.check(on(b) === b.slots && b.jobs.some((j) => j.wait > 0 && j.said), 'the extra crews went home: ' + on(b) + ' of ' + b.slots + ' slots, waiting: ' + b.jobs.filter((j) => j.wait).map((j) => j.id).join());
  env.check(stay.map((j) => j.id).join() === old.filter((id) => stay.some((j) => j.id === id)).join() && stay.every((j) => j.done >= a.jobs.find((x) => x.id === j.id).done - 1e-6), 'the old order, all their progress kept');
  env.check(first.every((id) => b.jobs.find((j) => j.id === id).on > 0), 'those from before it keep their slots: ' + (first.join() || 'all done by now'));
  env.check(await g.run(() => /QUEUE \+\d/.test(document.querySelector('#col-construction').innerText) || !!document.querySelector('#col-construction [data-test="queue-job"]')) && !(await g.count('ability-chip')), 'the board shows the queue again and no chip');
  env.check(!g.page.errors.length, 'no page errors ' + g.page.errors.join(' | '));
};
// A save of the real 20.0 page (tests/saves, made by tests/make-page-save.js 20.0) with unlocks on both sides of the new split,
// played on through the page: its year ends on its own goal and Jobs, Intake Calls is bought at the year's end, and Year 2 has the
// new goal, 12% more Jobs, 18% more passings and the pad.
flows['save-20-year'] = async function (env) {
  const file = path.join(ROOT, 'tests/saves/20.0-mid-year.json'), was = JSON.parse(fs.readFileSync(file, 'utf8')).state;
  const g = await env.game(); await importSave(g, file); await g.waitNoScreen();
  const look = () => g.run(() => { const s = window.idlePMState, l = [].concat(...Object.values(s.schedule).map((w) => [].concat(...w.map((b) => b.jobs)))); return { year: s.year, week: s.week, levels: JSON.stringify(s.tree.levels), goal: window.IdlePM.engine.fiscalYearView(s).target, jobs: l.length, passings: l.reduce((t, d) => t + d.passings, 0), schedule: JSON.stringify(s.schedule).length }; });
  const a = await look();
  env.check(a.week === 30 && a.goal === 53900 && a.passings === 46500 && a.levels === JSON.stringify(was.tree.levels) && /ce-load-study-templates.*ce-desk-follow-ups/.test(a.levels), 'Week 30 with its goal, its Jobs and its unlocks ' + JSON.stringify(a));
  await g.run(() => { window.idlePMState.config.months.forEach((m) => { m.target = 1000; }); window.idlePMState.monthResults.forEach((r) => { r.met = true; }); const real = Date.now.bind(Date); let off = 0; setInterval(() => { off += 20000; }, 200); Date.now = () => real() + off; });
  await g.click('pause');
  await g.playUntil(() => window.idlePMState.runComplete && !!document.querySelector('[data-test="dialog"][data-test-screen="recap"]'), [], { timeout: 260000, label: 'the year\'s end' });
  const goal = await g.run(() => document.querySelector('[data-test="next-year-goal"]').textContent); env.check(goal === '13,800', 'the next goal is the last one × 1.15: ' + goal);
  await g.run(() => { window.idlePMState.bonusBank = 20000; }); await g.click('recap-next-year'); await g.waitScreen('tree'); await g.click('tree-tab-ce');
  await g.run(() => document.querySelector('[data-tree-node="ce-intake-calls"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))); await g.click('tree-buy');
  await g.click('tree-back'); await g.waitScreen('recap'); await g.click('recap-next-year'); await g.waitScreen('opening');
  const b = await look();
  env.check(b.year === 2 && b.goal === 13800 && b.passings === 54870 && b.jobs === Math.round(a.jobs * 1.12), 'Year 2: the new goal, ' + b.jobs + ' Jobs (' + a.jobs + ' before) and ' + b.passings + ' passings');
  env.check(b.levels === JSON.stringify(Object.assign({}, was.tree.levels, { 'ce-intake-calls': 1 })), 'the old unlocks where they were, and Intake Calls ' + b.levels);
  await g.playUntil(() => !!document.querySelector('[data-test="intake-pad"]'), [], { timeout: 60000, label: 'the pad in Year 2' });
  await g.run(() => { const p = document.querySelector('[data-test="intake-pad"]'); for (let i = 0; i < 10; i++) { const e = document.querySelector('[data-test="intake-pad"]'); if (e) e.click(); } });
  env.check(await g.run(() => window.idlePMState.jobs.filter((j) => j.padJob).length) === 1, 'the pad brings in its Job in Year 2');
  env.check(!g.page.errors.length, 'no page errors ' + g.page.errors.join(' | '));
};
flows['save-20-year'].timeout = 420000;

// Year 2 as a good player sees it: a first year won and seventeen weeks played by the autoplay, buying from the tech tree, then
// the page plays into the next week.
flows['year2-board'] = async function (env) {
  const E = require(path.join(ROOT, 'src/engine.js')), SV = require(path.join(ROOT, 'src/save.js')), AP = require(path.join(ROOT, 'tests/autoplay.js'));
  const cfg = JSON.parse(JSON.stringify(require(path.join(ROOT, 'src/config.js')))), iso = new Date().toISOString(); cfg.autoWeekReport = true;
  const run = { id: 'year2-' + Date.now(), build: SV.BUILD, seed: 7, seedSource: 'chosen', custom: false, customOptions: [], startedAt: iso }; let text = null;
  try { AP.playYears(E, cfg, { seed: 7, policy: AP.PRESETS.good, clicker: 'distracted', years: 2, tree: 'pad', beforeWeek: (s) => { if (s.year === 2 && s.week === 18) { text = SV.stringify(SV.makeSave(s, run, null, iso)); throw new Error('there'); } } }); } catch (e) { if (e.message !== 'there') throw e; }
  if (!text) throw new Error('year2-board: seed 7 does not reach Year 2');
  const g = await env.game(), file = path.join(path.dirname(g.page.ctx.downloadDir || require('os').tmpdir()), 'year2-' + Date.now() + '.json'); fs.writeFileSync(file, text);
  await importSave(g, file); await g.playUntil(() => window.idlePMState.phase === 'ready' && !document.querySelector('[data-test="dialog"]:not([hidden])') || window.idlePMState.phase === 'running', [], { timeout: 20000, label: 'the board' });
  const a = await g.run(() => ({ year: window.idlePMState.year, week: window.idlePMState.week, phase: window.idlePMState.phase, goal: window.IdlePM.engine.fiscalYearView(window.idlePMState).target, label: document.querySelector('[data-test="score-year"]').textContent }));
  env.check(a.year === 2 && a.week === 18 && a.goal === 61990 && /^Year 2/.test(a.label), 'Year 2, Week 18, with its goal of 61,990 ' + JSON.stringify(a));
  await g.playUntil(() => window.idlePMState.phase === 'running', [], { timeout: 20000, label: 'the week to start' });
  await g.playUntil(() => { const s = window.idlePMState; return s.phase === 'running' && !s.issue && s.simMs > 50000 && s.jobs.filter((j) => j.stage !== 'cleared').length >= 8; }, [], { timeout: 60000, label: 'the middle of the week' });
  await g.click('pause'); await sleep(1500);
  const n = await g.run(() => ({ jobs: window.idlePMState.jobs.filter((j) => j.stage !== 'cleared').length, over: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
  env.check(n.jobs >= 8 && n.over <= 0, 'a busy board of ' + n.jobs + ' Jobs that fits the window');
  if (env.shots) await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-year2-board.png'));
};
flows['year2-board'].timeout = 120000;

// A save of the real 19.0 page (tests/saves, made by tests/make-page-save.js), played on through the page with a quick
// wall clock: Week 22 to the June and Q2 close, the year's end and into Year 2, where the new Jobs start.
flows['save-19-year'] = async function (env) {
  const file = path.join(ROOT, 'tests/saves/19.0-mid-year.json');
  const g = await env.game(); await importSave(g, file); await g.waitNoScreen();
  const a = await g.run(() => { const s = window.idlePMState; return { week: s.week, paused: s.paused, months: s.monthResults.length, next: !!s.config.nextYear, rules: !!s.config.jobRules, dots: document.querySelectorAll('[data-test="job"] .t-dots').length, tiles: document.querySelectorAll('[data-test="job"] [data-test="job-drawing"]').length }; });
  env.check(a.week === 22 && a.paused && a.months === 5 && a.next && !a.rules && a.dots > 0 && a.dots === a.tiles, 'Week 22, paused, on the old Job rules, its Jobs with their dots ' + JSON.stringify(a));
  // Fixture: goals any play beats (a missed year ends the Project), and a wall clock that runs quickly.
  await g.run(() => { window.idlePMState.config.months.forEach((m) => { m.target = 100; }); const real = Date.now.bind(Date); let off = 0; Date.now = () => real() + off; setInterval(() => { off += 20000; }, 200); });
  await g.click('pause');
  await g.playUntil(() => window.idlePMState.settlements.length && window.idlePMState.phase === 'draft', [], { label: 'the Week 22 report' });
  env.check(await g.run(() => window.idlePMState.week === 22 && /June Week 2 report/.test(document.getElementById('dlg-title').textContent)), 'Week 22 closes with its report');
  await g.playUntil(() => window.idlePMState.monthResults.length === 6 && window.idlePMState.phase === 'draft', [], { label: 'the June close' });
  const j = await g.run(() => { const r = window.idlePMState.monthResults[5]; return { week: window.idlePMState.week, q: r.quarter && r.quarter.quarter, line: document.querySelector('[data-test="month-result"]').textContent, budget: !!document.querySelector('[data-test="quarter-budget"]') }; });
  env.check(j.week === 24 && j.q === 2 && /^JUNE CLOSED/.test(j.line) && j.budget, 'Week 24 closes June and the second quarter ' + JSON.stringify(j));
  await g.playUntil(() => window.idlePMState.runComplete && !!document.querySelector('[data-test="dialog"][data-test-screen="recap"]'), [], { timeout: 260000, label: 'the year\'s end' });
  const won = await g.run(() => ({ view: window.IdlePM.engine.fiscalYearView(window.idlePMState), next: !!document.querySelector('[data-test="recap-next-year"]') }));
  env.check(won.view.won && won.next, 'the year is won and offers Year 2 ' + JSON.stringify(won));
  const y = await g.run(() => { const s = window.idlePMState; return { months: s.monthResults.length, weeks: s.settlements.map((x) => x.week).join() , fresh: s.jobs.filter((x) => x.load).length, rules: !!s.config.jobRules }; });
  env.check(y.months === 12 && !y.fresh && !y.rules, 'the year ends on the old Job rules, with no new Job in it ' + JSON.stringify(y));
  await g.click('recap-next-year'); await g.waitScreen('tree'); await g.click('tree-back'); await g.waitScreen('recap'); // the Q4 tree first, once
  await g.click('recap-next-year'); await g.waitScreen('opening');
  await g.playUntil(() => window.idlePMState.year === 2 && window.idlePMState.week === 2 && window.idlePMState.phase === 'running', [], { label: 'Year 2, Week 2' });
  const n = await g.run(() => { const s = window.idlePMState; return { on: s.config.autoWeekReport, next: !!s.config.nextYear, rules: !!s.config.jobRules, total: [].concat(...Object.values(s.schedule).map((w) => [].concat(...w.map((b) => b.jobs)))).reduce((t, d) => t + d.passings, 0), fresh: s.jobs.filter((x) => x.load).length }; });
  env.check(n.on === true && !n.next && n.rules && n.fresh > 0 && n.total === 54870, 'Year 2 has the new Jobs, 18% more passings than a first year, and its first week closed by itself ' + JSON.stringify(n));
  env.check(!g.page.errors.length, 'no page errors ' + g.page.errors.join(' | '));
};
flows['save-19-year'].timeout = 420000;

// Board details the restyle added: tooltips (tile, perk, goal bar), the Menu popup, focus rings, the bottleneck, 390px width.
flows['board-ui'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=600');
  const tip = () => { const t = document.getElementById('perk-tip'); return t.hidden ? '' : t.textContent; };
  const point = async (hook, i) => { const p = await g.run(pagePoint, hook, i || 0, null); if (p.error) throw new Error(p.error); return p; };
  const hover = async (hook, i) => { const p = await point(hook, i); await g.page.move(p.x, p.y); return p; };
  await g.waitFor(() => !!document.querySelector('[data-test="job-follow"]:not([aria-disabled="true"])'), [], 10000, 'an active tile');
  // Tile tooltip: only after resting ~600 ms; a press hides it until the pointer leaves and comes back.
  await g.page.move(5, 5);
  const tp = await hover('job-follow', 0);
  await sleep(250);
  env.check(await g.run(tip) === '', 'no tile tooltip right after the pointer arrives');
  await sleep(600);
  const t1 = await g.run(tip);
  env.check(/passings/.test(t1) && /Tags|housing/.test(t1), 'resting on a tile shows its details tooltip: ' + t1.slice(0, 80));
  await g.page.click(tp.x, tp.y);
  await sleep(100);
  env.check(await g.run(tip) === '', 'pressing the tile hides the tooltip');
  await sleep(900);
  env.check(await g.run(tip) === '', 'it stays hidden while the pointer stays on the tile');
  await g.page.move(5, 5);
  await sleep(100);
  await g.page.move(tp.x, tp.y);
  await sleep(900);
  env.check(/passings/.test(await g.run(tip)), 'leaving and coming back shows it again after the delay');
  await g.page.move(5, 5);
  // Dock: Play/Pause (a text button) and the speed button, its icon centred over its speed.
  env.check(/^(Pause|Play)$/.test((await g.text('pause')).trim()), 'the pause button is a text button');
  const sc = await g.run(() => { const b = document.querySelector('[data-test="speed-cycle"]'), r = b.getBoundingClientRect(), i = b.querySelector('svg').getBoundingClientRect();
    return { dx: Math.abs((i.left + i.width / 2) - (r.left + r.width / 2)), text: b.textContent.trim() }; });
  env.check(sc.dx <= 0.75 && sc.text === '', 'the speed button: its arrows centred, no text (' + sc.text + ', ' + sc.dx.toFixed(1) + ')');
  // No text selection on the playfield, even after a triple click.
  for (const hk of ['stage-design', 'hud-week', 'dock']) {
    const p = await g.run((h) => { const el = document.querySelector('[data-test="' + h + '"] h2, [data-test="' + h + '"]'); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + 12), y: Math.round(r.top + Math.min(r.height / 2, 60)) }; }, hk);
    await g.page.click(p.x, p.y); await g.page.click(p.x, p.y); await g.page.click(p.x, p.y);
    await g.page.tripleClick(p.x, p.y);
  }
  await g.page.tripleClick(tp.x, tp.y);
  env.check(await g.run(() => String(window.getSelection())) === '', 'triple clicks on a column, the HUD, the dock and a tile select no text');
  env.check(await g.run(() => ['hud', 'board', 'perks', 'dock'].every((h) => { const cs = getComputedStyle(document.querySelector('[data-test="' + h + '"]')); return (cs.userSelect || cs.webkitUserSelect) === 'none'; })), 'user-select is none on the HUD, board, perks and dock');
  env.check(await g.run(() => { const us = (e) => { const c = getComputedStyle(e); return c.userSelect || c.webkitUserSelect; }; const i = document.createElement('input'); document.body.append(i);
    const ok = us(document.body) === 'none' && us(document.getElementById('dialog')) === 'none' && us(i) === 'text'; i.remove(); return ok; }),
    'Build 14.0: no game text is selectable anywhere (popups included); a typing field stays selectable');
  // Troughs reach down to just above the perk hand and dock.
  const fill = await g.run(() => { const t = document.querySelector('.trough').getBoundingClientRect(); const h = document.querySelector('[data-test="perks"]').getBoundingClientRect(); const d = document.querySelector('[data-test="dock"]').getBoundingClientRect();
    return { bottom: Math.round(t.bottom), limit: Math.round(Math.min(h.top, d.top)) }; });
  env.check(fill.bottom <= fill.limit && fill.limit - fill.bottom <= 40, 'troughs end just above the perk hand and dock (' + JSON.stringify(fill) + ')');
  env.check(await g.count('job-follow') > 0 && await g.run(() => !document.querySelector('.job-follow-label')), 'no separate "Click to follow up" label');
  const permPerk = await g.run(() => document.querySelectorAll('[data-test="perks"] .chip[data-perk]').length);
  env.check(permPerk >= 1, 'the perk hand shows the starting perk');
  const pp = await g.run(() => { const c = document.querySelector('[data-test="perks"] .chip[data-perk]'); const r = c.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; });
  await g.page.move(pp.x, pp.y);
  await sleep(150);
  // 15.1: the hand stays mini; its tooltip is the full card face (name, description, Lasts), not a text tooltip.
  const handTip = await g.run(() => { const t = document.getElementById('perk-tip'); const f = t.hidden ? null : t.querySelector('[data-test="tip-card"]');
    const c = document.querySelector('[data-test="perks"] .chip[data-perk]');
    return f ? { name: (f.querySelector('.pc-name') || {}).textContent, eff: !!(f.querySelector('.pc-eff') || {}).textContent, lasts: /Lasts/i.test(f.textContent), art: !!f.querySelector('.pc-win svg'),
      own: c.textContent.indexOf((f.querySelector('.pc-name') || {}).textContent) >= 0, w: Math.round(f.getBoundingClientRect().width), h: Math.round(f.getBoundingClientRect().height) } : null; });
  env.check(!!handTip && handTip.eff && handTip.lasts && handTip.art && handTip.own && handTip.h * 13 >= handTip.w * 17 - 13,
    'hovering a hand card shows its full card face (name, drawing, description, Lasts; 13:17 or taller): ' + JSON.stringify(handTip));
  await hover('goal-bar');
  await sleep(150);
  env.check(/Raw plan/.test(await g.run(tip)), 'the goal bar tooltip holds the raw plan');
  // Menu: a popup in the shared frame; Year results, Run and backup, Stage settings are its tabs. It pauses a running week.
  await g.click('menu-button');
  await g.waitScreen('menu');
  env.check((await g.status()).paused && await g.count('menu', 'dialog') === 1, 'Menu opens the Menu popup and pauses the running week');
  for (const h of ['run-panel-toggle', 'settings-panel-toggle', 'year-results-toggle']) {
    await g.click(h);
    const panel = h.replace('-toggle', '');
    env.check(await g.run((t, p) => document.querySelector('[data-test="' + t + '"]').getAttribute('aria-selected') === 'true' && !!document.querySelector('[data-test="dialog"] [data-test="' + p + '"]'), h, panel),
      h + ' shows ' + panel + ' inside the Menu popup');
  }
  env.check(await g.run(() => !document.querySelector('[data-test="board"] details, [data-test="board"] ~ details, #app [data-test="menu"]')), 'no testing panels on the board');
  await g.click('menu-close');
  await g.waitNoScreen();
  env.check(!(await g.status()).paused, 'Close shuts the Menu and the week runs again');
  if (env.browser.hasFocus) {
    await g.click('menu-button');
    await g.waitScreen('menu');
    await g.page.key('Escape');
    await g.waitNoScreen();
    env.check(await g.run(() => document.activeElement.getAttribute('data-test') === 'menu-button'), 'Escape closes the Menu and returns focus to Menu');
    // Keyboard focus: a 2px ring and the tooltip on a tile.
    await g.run(() => document.querySelector('[data-test="job-follow"]').focus());
    await g.page.key('Tab'); await g.page.key('Tab');
    const ring = await g.run(() => { const el = document.activeElement; const cs = getComputedStyle(el); return { hook: el.getAttribute('data-test') || el.tagName, w: cs.outlineWidth, s: cs.outlineStyle }; });
    env.check(ring.w === '2px' && ring.s === 'solid', 'keyboard focus shows a 2px ring (' + JSON.stringify(ring) + ')');
  } else env.hand('Escape closes the Menu popup and returns focus to Menu, focus rings and tile tooltips on keyboard focus (headless Firefox gives the page no focus)');
  // Bottleneck: a full stage with the longest queue gets the gold ring.
  const neck = await g.run(() => Array.from(document.querySelectorAll('[data-test^="stage-"].bottleneck'), (c) => c.getAttribute('data-test')));
  env.check(neck.length <= 1, 'at most one bottleneck stage: ' + neck.join());
  // 800px (narrow, between the phone and the desktop): the page fits and the six columns scroll sideways.
  await g.page.viewport(800, 900, false);
  await sleep(300);
  const narrow = await g.run(() => ({ page: document.documentElement.scrollWidth, vw: document.documentElement.clientWidth,
    board: getComputedStyle(document.querySelector('[data-test="board"]')).overflowX, tabs: !!document.querySelector('[data-test="stage-tabs"]').offsetParent }));
  env.check(narrow.page <= narrow.vw && narrow.board === 'auto' && !narrow.tabs, 'at 800px the page fits and the board scrolls sideways, no stage tabs (' + JSON.stringify(narrow) + ')');
  // 390px (phone): the page fits the screen with no page scroll; stage tabs and one stage column (see the phone flows).
  await g.page.viewport(390, 844, true);
  await sleep(300);
  const wide = await g.run(() => ({ page: document.documentElement.scrollWidth, vw: document.documentElement.clientWidth, h: document.documentElement.scrollHeight, vh: innerHeight,
    tabs: document.querySelectorAll('[data-test="stage-tab"]').length, cols: Array.from(document.querySelectorAll('[data-test^="stage-"]')).filter((c) => /^stage-(ce|design|permit|construction|activation|cleared)$/.test(c.getAttribute('data-test')) && c.offsetParent).length }));
  env.check(wide.page <= wide.vw && wide.h <= wide.vh && wide.tabs === 6 && wide.cols === 1, 'at 390px the page fits the screen, with six stage tabs and one column (' + JSON.stringify(wide) + ')');
  await g.page.viewport(1440, 900, false);
};

// Crew Check-In (15.1): an auto-clicker on the oldest active Construction Job, no hover. The column's stopwatch shows
// it, and each click raises a time-off number over the Job; clicks within 0.4 s merge (fixture: the perk is equipped
// through the dev handle).
flows['crew'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=200');
  await g.run(() => { window.idlePMState.equipped.push({ familyId: 'construction-hoverFollowUp', rarity: 'S' }); });
  env.note('Crew Check-In equipped through window.idlePMState (fixture)');
  await g.speed('fast');
  await g.waitFor(() => Array.from(document.querySelectorAll('[data-test="job-follow"]')).some((b) => b.getAttribute('data-follow-stage') === 'construction' && b.getAttribute('aria-disabled') !== 'true'),
    [], 40000, 'an active Construction tile');
  await g.page.move(5, 5);  // the pointer is nowhere near a Job: nothing depends on it any more
  const icon = await g.run(() => { const i = document.querySelector('[data-test="auto-icon"][data-stage="construction"]'); return i ? { title: i.getAttribute('title'), n: +i.getAttribute('data-clicks') } : null; });
  env.check(!!icon && /Crew Check-In/.test(icon.title), 'Construction shows the stopwatch, titled Crew Check-In (' + JSON.stringify(icon) + ')');
  env.check(await g.run(() => !Array.from(document.querySelectorAll('[data-test="job-follow"]')).some((b) => /Crew \d/.test(b.textContent))), 'no tile shows a "Crew x/s" status any more');
  const c0 = await g.run(() => window.idlePMState.stats.input.crew);
  await sleep(2000);
  const after = await g.run(() => {
    const i = document.querySelector('[data-test="auto-icon"][data-stage="construction"]');
    const b = Array.from(document.querySelectorAll('[data-test="auto-bubble"]'));
    return { crew: window.idlePMState.stats.input.crew, n: i ? +i.getAttribute('data-clicks') : -1, pulse: i ? i.className : '',
      bubbles: b.length, merged: b.some((e) => +e.getAttribute('data-clicks') > 1), text: b.length ? b[0].textContent : '' };
  });
  env.check(after.crew - c0 >= 10, 'Crew Check-In S auto-clicks with no pointer on any Job (' + (after.crew - c0) + ' in 2 s at fast)');
  env.check(after.n > icon.n, 'the stopwatch ticks with each click (' + icon.n + ' -> ' + after.n + ')');
  env.check(after.bubbles >= 1 && /^[-\u2212].* min$/.test(after.text), 'automatic clicks show a time-off number over the Job (' + after.bubbles + ', "' + after.text + '")');
  // Which Job is the oldest changes as Jobs finish, and that starts a new number: a merged one within three seconds.
  const merged = after.merged || await g.waitFor(() => Array.from(document.querySelectorAll('[data-test="auto-bubble"]')).some((e) => +e.getAttribute('data-clicks') > 1), [], 3000, 'a merged number');
  env.check(merged, 'clicks on one Job within 0.4 s merge into one bigger number (6.7 clicks a second at fast)');
  env.check(await g.run(() => !Array.from(document.querySelectorAll('[data-test="auto-bubble"]')).some((e) => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; })), 'the numbers stay on screen');
  const where = await g.run(() => { const c = document.getElementById('col-construction').getBoundingClientRect();
    return Array.from(document.querySelectorAll('[data-test="auto-bubble"]'), (e) => parseFloat(e.style.left)).filter((x) => x < c.left || x > c.right).length; });
  env.check(where === 0, 'every number sits over the Construction column (a Job that just moved in is not marked in its old column)' + (where ? ': ' + where + ' outside' : ''));
  await g.click('pause');
  const c1 = await g.run(() => window.idlePMState.stats.input.crew);
  await sleep(1000);
  env.check(await g.run(() => window.idlePMState.stats.input.crew) === c1, 'no auto-clicks while paused');
  await g.click('pause');
};

flows['autosave'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=600');
  await sleep(1500);
  // A: manually paused mid-week, reload, Continue: identical state.
  await g.click('pause');
  const fp = await g.run(pageFingerprint);
  await g.page.reload();
  await g.waitStart();
  env.check(await g.run(() => window.idlePMState === undefined), 'after reload the start screen waits; no run loaded yet');
  await g.click('start-continue');
  await g.waitNoScreen();
  const d = firstDiff(fp, await g.run(pageFingerprint));
  env.check(!d, 'Continue restores the paused run exactly' + (d ? ': ' + d : ''));
  // B: reload while the week runs: comes back paused at (or just after) the same moment.
  await g.click('pause');
  await sleep(1000);
  const s0 = await g.status();
  env.check(!s0.paused, 'resumed before the second reload');
  await g.page.reload();
  await g.waitStart();
  await g.click('start-continue');
  await g.waitNoScreen();
  const s1 = await g.status();
  env.check(s1.paused && s1.phase === 'running' && s1.week === s0.week, 'a running week comes back paused in the same week');
  env.check(s1.simMs >= s0.simMs && s1.simMs - s0.simMs < 2000, 'no time lost or added across the reload (' + s0.simMs + ' -> ' + s1.simMs + ')');
  env.check((await g.text('pause')).trim() === 'Play', 'the pause button offers Play');
};

// Stats lives in the Menu since Build 15.0 (the Tech tree button took its place in the top bar): open the Menu, then Stats,
// which takes the Menu's place (Close goes back to the board).
async function openStats(g, tap) {
  const press = (h) => (tap ? g.tap(h) : g.click(h));
  await press('menu-button');
  await g.waitScreen('menu');
  await press('menu-stats');
}
flows['stats'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=600');
  await sleep(800);
  // The desktop top bar since Build 15.0: Tech tree where Stats was, then Menu; Stats is in the Menu.
  const bar = await g.run(() => Array.from(document.querySelectorAll('.hud-buttons button'), (b) => b.offsetParent ? b.getAttribute('data-test') : null).filter(Boolean).join());
  env.check(/tree-button,menu-button$/.test(bar) && !/stats-button/.test(bar), 'the top bar ends with Tech tree and Menu; no Stats button (' + bar + ')');
  if (env.shots) {
    const dir = path.join(ROOT, 'screenshots'); fs.mkdirSync(dir, { recursive: true });
    await g.page.screenshot(path.join(dir, env.shotPrefix + '-desktop-topbar.png'));
    env.note('saved ' + env.shotPrefix + '-desktop-topbar.png');
  }
  await openStats(g);
  await g.waitScreen('stats');
  env.check((await g.status()).paused, 'opening Stats so far (Menu, then Stats) pauses the running week');
  const tabs = await g.run(() => Array.from(document.querySelectorAll('[data-test^="stats-tab-"]'), (t) => t.getAttribute('data-test')));
  env.check(tabs.length >= 2, 'stats tabs: ' + tabs.join(', '));
  for (const t of tabs.slice(1).concat(tabs[0])) {
    await g.click(t);
    const r = await g.run((h) => { const tab = document.querySelector('[data-test="' + h + '"]'); const p = document.querySelector('[data-test="stats-panel"]');
      return { sel: tab.getAttribute('aria-selected'), panel: p.getAttribute('aria-labelledby') === tab.id, text: p.textContent.length }; }, t);
    env.check(r.sel === 'true' && r.panel && r.text > 0, t + ' selects its panel');
  }
  await g.click('dialog-close');
  await g.waitNoScreen();
  env.check(!(await g.status()).paused, 'closing the stats screen resumes the week');
};

flows['two-tab'] = async function (env) {
  const ctx = await env.context();
  const a = new Game(env, await env.page(ctx));
  await a.startWeek1('seed=4&week=600');
  await sleep(1200);
  const b = new Game(env, await env.page(ctx));
  await b.goto('seed=4');
  await b.waitStart();
  await b.waitFor(() => !!document.querySelector('[data-test="owner-warning"]'), [], 8000, 'the "open in another tab" warning');
  env.check(await b.run(() => window.idlePMState === undefined), 'the second tab has not loaded or written the run');
  const sa = await a.status();
  env.check(sa.phase === 'running' && !sa.paused && sa.screen === null, 'the first tab keeps running in control');
  await b.click('start-continue');
  await b.waitNoScreen();
  await a.waitPassive();
  env.check((await a.status()).paused, 'continuing in the second tab stops the first tab (paused, passive)');
  await a.click('take-control');
  await a.waitNoScreen();
  await b.waitPassive();
  env.check(true, 'Take control here moves control back to the first tab');
};

flows['backup'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=600');
  await sleep(1500);
  await g.click('pause');
  await g.click('menu-button');
  await g.waitScreen('menu');
  await g.click('run-panel-toggle');
  await g.click('run-export');
  const downloaded = await waitDownload(g.page.ctx.downloadDir, 10000);
  // Keep a copy outside the downloads folder (Firefox shares one folder per browser and a new context empties it).
  const file = path.join(path.dirname(g.page.ctx.downloadDir), 'backup-' + path.basename(downloaded));
  fs.copyFileSync(downloaded, file);
  const env1 = JSON.parse(fs.readFileSync(file, 'utf8'));
  env.check(env1.format === 'idlepm-save' && env1.history && env1.history.entries.length >= 1, 'export wrote a save envelope with history (' + path.basename(file) + ')');
  const fp = await g.run(pageFingerprint);
  // A fresh browser context: empty storage, a different run in progress.
  const g2 = await env.game();
  await g2.goto('seed=9');
  await g2.waitScreen('opening');
  await g2.choose('opening-pick', 0, 'opening-take');
  await g2.waitNoScreen();
  await g2.click('menu-button');
  await g2.waitScreen('menu');
  await g2.click('run-panel-toggle');
  env.check((await g2.run(pagePoint, 'run-import', 0, null)).x !== undefined, 'Import backup button is visible and enabled');
  env.hand('the native file picker opened by Import backup (the test hands the file to the input directly)');
  await g2.page.setFiles('[data-test="import-file"]', file);
  await g2.waitScreen('confirm-import');
  await g2.click('confirm-replace');
  await g2.waitNoScreen();
  const d = firstDiff(fp, await g2.run(pageFingerprint));
  env.check(!d, 'the imported run matches the exported one' + (d ? ': ' + d : ''));
  const hist = await g2.run(() => JSON.parse(localStorage.getItem('idlepm:history')).entries.map((e) => e.id));
  env.check(hist.indexOf(env1.run.id) >= 0, 'the backup\'s game is in the new page\'s history');
};

async function waitDownload(dir, timeout) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
    if (files.length) {
      const f = path.join(dir, files[0]);
      const size = fs.statSync(f).size;
      await sleep(300);
      if (size > 0 && fs.statSync(f).size === size) return f;
    }
    await sleep(100);
  }
  throw new Error('no download appeared in ' + dir);
}

// ---------- drafted sheet: linework, notes, dimension, title block; nothing moves between refreshes ----------
// A snapshot of every drafted line: each frame's strokes (markup, and positions relative to their panel) and the sheet SVG's
// fixed linework (border, registration marks, construction and centre lines).
function sheetSnapshot() {
  const frames = {};
  document.querySelectorAll('.fr').forEach(function (fr) {
    const host = fr.parentElement, hr = host.getBoundingClientRect();
    const key = (host.closest('[data-stage]') ? host.closest('[data-stage]').dataset.stage + ':' : '') + (host.id || host.className.split(' ')[0]);
    frames[key] = { html: fr.innerHTML, size: Math.round(hr.width * 100) / 100 + 'x' + Math.round(hr.height * 100) / 100,
      lines: Array.from(fr.children, function (l) { const r = l.getBoundingClientRect(); return [r.left - hr.left, r.top - hr.top, r.width, r.height].map(function (n) { return Math.round(n * 100) / 100; }).join(','); }).join(' ') };
  });
  const sheet = document.querySelector('[data-test="sheet"]');
  const fixed = Array.from(sheet.querySelectorAll('.sh-border, .sh-reg, .sh-construction, .sh-center'), function (g) { return g.outerHTML; }).join('');
  return { frames: frames, sheet: fixed, w: innerWidth, h: innerHeight };
}
flows['sheet'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&issueChance=0&week=120'); // 45 s weeks at fast: the whole 10 s check runs inside one week
  await g.speed('fast');
  await sleep(600);
  // The sheet: border, registration marks and construction lines; frames on the clock, score, troughs, dock and title block.
  const sh = await g.run(() => {
    const sv = document.querySelector('[data-test="sheet"]');
    return { border: sv.querySelectorAll('.sh-border path').length, reg: sv.querySelectorAll('.sh-reg circle').length, construction: sv.querySelectorAll('[data-test="construction-lines"] path').length,
      center: sv.querySelectorAll('.sh-center path').length, hidden: sv.getAttribute('aria-hidden'),
      framed: ['.clock-hud', '#h-score', '[data-test="dock"]', '[data-test="title-block"]', '[data-test="stage-design"] .trough', '[data-test="stage-cleared"] .bin']
        .filter((q) => { const el = document.querySelector(q); return !el || el.querySelectorAll(':scope > .fr > .ln.t, :scope > .fr > .ln.b, :scope > .fr > .ln.l, :scope > .fr > .ln.r').length !== 4; }),
      troughRadius: getComputedStyle(document.querySelector('.trough')).borderTopLeftRadius, tileRadius: getComputedStyle(document.querySelector('.tile')).borderTopLeftRadius };
  });
  env.check(sh.border === 8 && sh.reg === 4 && sh.hidden === 'true', 'the sheet has a two-line border (8 strokes) and 4 registration marks, hidden from assistive tech (' + JSON.stringify(sh) + ')');
  env.check(sh.construction === 4 + 2 + 6 && sh.center === 6, 'construction lines: 4 across, 2 margins, 6 stations; 6 centre lines (' + sh.construction + ', ' + sh.center + ')');
  env.check(sh.framed.length === 0, 'clock, score, dock, title block and troughs are drawn as four-stroke frames' + (sh.framed.length ? ' (missing: ' + sh.framed.join(', ') + ')' : ''));
  // 17.0 step 6: 16.1 squared every corner but true circles and the 2px chips (design-system.md "Nothing is rounded"):
  // tiles are square too. This check predated 16.1 and still wanted rounded tiles.
  env.check(sh.troughRadius === '0px' && sh.tileRadius === '0px', 'troughs and tiles are square (16.1) (' + sh.troughRadius + ' / ' + sh.tileRadius + ')');
  const hidden = await g.run(() => {
    const slot = document.querySelector('.slot-open'), empty = document.querySelector('[data-test="perks"] .chip.empty');
    return { slot: slot ? getComputedStyle(slot).borderTopStyle : 'none shown', empty: empty ? getComputedStyle(empty).borderTopStyle : 'none shown' };
  });
  env.check(['dashed', 'none shown'].includes(hidden.slot) && ['dashed', 'none shown'].includes(hidden.empty), 'open slots and empty perk slots are dashed hidden lines (' + JSON.stringify(hidden) + ')');
  // Title block: real fields only.
  const tb = await g.run(() => {
    const t = (h) => document.querySelector('[data-test="' + h + '"]').textContent;
    const m = window.IdlePM.engine.monthView(window.idlePMState);
    const r = document.querySelector('[data-test="title-block"]').getBoundingClientRect(), d = document.querySelector('[data-test="dock"]').getBoundingClientRect(), p = document.querySelector('[data-test="perks"]').getBoundingClientRect();
    return { sheet: t('title-sheet'), scale: t('title-scale'), build: t('title-build'), want: m.name.slice(0, 3).toUpperCase() + '·' + m.weekOfMonth, speed: '1:1',
      build0: window.IdlePM.save.BUILD, clear: r.right <= d.left && r.left >= p.right, visible: getComputedStyle(document.querySelector('[data-test="title-block"]')).visibility };
  });
  env.check(tb.sheet === tb.want && tb.scale === tb.speed && tb.build === tb.build0, 'title block: sheet ' + tb.sheet + ', scale ' + tb.scale + ', build ' + tb.build);
  env.check(tb.visible === 'visible' && tb.clear, 'the title block sits between the perk hand and the dock without touching either');
  // General notes: every note's number also sits beside what it refers to; the bottleneck has its slot dimension.
  const nb = await g.run(() => {
    const notes = Array.from(document.querySelectorAll('[data-test="note"]'), (n) => n.dataset.note + n.querySelector('.balloon').textContent);
    const balloons = Array.from(document.querySelectorAll('[data-test="note-balloon"]:not([hidden])'), (b) => b.dataset.note + b.textContent);
    const neck = document.querySelector('[data-test^="stage-"].bottleneck');
    const dim = document.querySelector('[data-test="dimension"]');
    const st = neck && window.idlePMState.config.stages.find((s) => s.id === neck.dataset.stage);
    return { notes, balloons, panel: !document.querySelector('[data-test="general-notes"]').hidden, neck: neck && neck.dataset.stage,
      inNeck: neck ? !!neck.querySelector('.badge [data-test="note-balloon"][data-note="neck"]') : null,
      dim: dim && dim.textContent, dimFor: dim && dim.getAttribute('data-dim'), slots: st ? window.IdlePM.engine.stageSlots(window.idlePMState, st.id) : null };
  });
  env.check(nb.notes.join() === nb.balloons.slice().sort((a, b) => a.slice(-1) - b.slice(-1)).join() && nb.panel === nb.notes.length > 0,
    'each note has its numbered balloon on the board (notes ' + nb.notes.join() + ' / balloons ' + nb.balloons.join() + ')');
  if (nb.neck) {
    env.check(nb.inNeck && nb.notes.some((n) => /^neck/.test(n)), 'the bottleneck (' + nb.neck + ') has a note and its balloon on the badge');
    env.check(nb.dimFor === 'slots-' + nb.neck && nb.dim === nb.slots + (nb.slots === 1 ? ' SLOT' : ' SLOTS'), 'the bottleneck dimension shows its real slot count: ' + nb.dim);
  } else env.check(!nb.dim && !nb.notes.some((n) => /^neck/.test(n)), 'no bottleneck: no bottleneck note and no dimension');
  // No jitter: at fast for 10 seconds, sampled every refresh (~200 ms), no stroke moves or changes.
  const first = await g.run(sheetSnapshot);
  const day0 = await g.text('hud-clock');
  let samples = 0, moved = [];
  const end = Date.now() + 10000;
  while (Date.now() < end) {
    await sleep(200);
    const s = await g.run(sheetSnapshot);
    samples++;
    if (s.sheet !== first.sheet) moved.push('sheet linework @' + samples);
    Object.keys(first.frames).forEach((k) => {
      const a = first.frames[k], b = s.frames[k];
      if (!b) return; // a panel that left the page (none expected while the week runs)
      if (a.html !== b.html) moved.push(k + ' strokes changed @' + samples);
      else if (a.size === b.size && a.lines !== b.lines) moved.push(k + ' strokes moved @' + samples);
    });
  }
  const st = await g.status(), day1 = await g.text('hud-clock');
  env.check(st.phase === 'running' && st.speed === 'fast', 'the week ran at fast for the whole check (' + st.phase + ', ' + st.speed + ')');
  env.check(moved.length === 0, 'no frame line or sheet line moved across ' + samples + ' refreshes at fast (' + Object.keys(first.frames).length + ' frames)' + (moved.length ? ': ' + moved.slice(0, 6).join('; ') : ''));
  env.note('no-jitter: ' + samples + ' samples over 10 s at fast (' + day0 + ' to ' + day1 + '), ' + Object.keys(first.frames).length + ' frames + sheet linework, 0 moved');
  // Deterministic per element: a reload draws the very same strokes.
  await g.page.reload();
  await g.waitStart();
  await g.click('start-continue');
  await g.waitNoScreen();
  await g.waitFor(() => !!window.idlePMState && document.querySelectorAll('.fr').length > 8, [], 10000, 'board after reload');
  await sleep(400);
  const again = await g.run(sheetSnapshot);
  const differ = Object.keys(first.frames).filter((k) => again.frames[k] && again.frames[k].html !== first.frames[k].html);
  env.check(differ.length === 0 && again.sheet === first.sheet, 'after a reload every frame and sheet line is identical' + (differ.length ? ' (changed: ' + differ.join(', ') + ')' : again.sheet === first.sheet ? '' : ' (sheet linework changed at ' + firstDiff(first.sheet.split('<'), again.sheet.split('<')) + ')'));
};

// ---------- popups: one frame, select-then-confirm, Escape, the month banner ----------
// The open popup's choice cards (the children of the "choices" hook) and its primary action.
function pageChoices() {
  const d = document.querySelector('[data-test="dialog"]');
  const cards = Array.from(d.querySelectorAll('[data-test="choices"] > *'));
  const p = d.querySelector('[data-test-primary]');
  return { n: cards.length, hooks: cards.map((c) => c.getAttribute('data-test')), checked: cards.map((c) => c.getAttribute('aria-checked') === 'true'),
    opacity: cards.map((c) => Math.round(Number(getComputedStyle(c).opacity) * 100) / 100), saturate: cards.map((c) => /saturate/.test(getComputedStyle(c).filter)),
    top: cards.map((c) => Math.round(c.getBoundingClientRect().top)), tab: cards.map((c) => getComputedStyle(c.querySelector('[data-test="selected-tab"]')).display !== 'none'),
    names: cards.map((c) => c.getAttribute('data-action')), primary: p ? { hook: p.getAttribute('data-test'), text: p.textContent.trim(), disabled: p.disabled } : null };
}
// Records what the score panel and the week report's raw number show, per settlement: every value the raw passings total
// passes through, and the raw / bonus chip pulses (the count-up). Installed once per page.
function pageRecordCount() {
  const rec = window.__countRec = { credit: [], raw: [], pulse: { 'score-raw': 0, 'score-bonus': 0 } };
  const n = () => window.idlePMState.settlements.length;
  const c = document.querySelector('[data-test="score-raw"]');
  new MutationObserver(() => rec.credit.push({ n: n(), t: c.textContent, counting: c.hasAttribute('data-counting') })).observe(c, { childList: true, characterData: true, subtree: true });
  new MutationObserver(() => { const r = document.querySelector('[data-test="dialog"] [data-test="report-raw"]'); if (!r) return;
    const last = rec.raw[rec.raw.length - 1]; if (!last || last.t !== r.textContent || last.n !== n()) rec.raw.push({ n: n(), t: r.textContent }); })
    .observe(document.querySelector('[data-test="dialog"]'), { childList: true, characterData: true, subtree: true });
  ['score-raw', 'score-bonus'].forEach((h) => { const el = document.querySelector('[data-test="' + h + '"]');
    new MutationObserver(() => { if (el.classList.contains('pulse')) rec.pulse[h]++; }).observe(el, { attributes: true, attributeFilter: ['class'] }); });
  return true;
}
// Pretend the system asks for reduced motion (matchMedia), or stop pretending.
function pageReducedMotion(on) {
  if (!window.__realMatchMedia) window.__realMatchMedia = window.matchMedia.bind(window);
  window.matchMedia = on ? (q) => /prefers-reduced-motion/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : window.__realMatchMedia(q)
    : window.__realMatchMedia;
  return true;
}
// Contrast of each rarity's corner letter on its card grounds (tokens), and of every corner letter now shown in the popup.
function pageRarityContrast() {
  const rgb = (c) => { const m = c.match(/[\d.]+/g).map(Number); return m.slice(0, 3); };
  const hex = (h) => { h = h.trim().replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
  const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const v = (n) => hex(getComputedStyle(document.documentElement).getPropertyValue('--' + n));
  const pairs = [['common', ['bg-200', 'bg-300']], ['uncommon', ['bg-200', 'bg-300']], ['rare', ['bg-200', 'bg-300']], ['superior', ['gold-deep', 'gold-shine']], ['scoring', ['warn-deep', 'bg-300']]];
  const tokens = [];
  pairs.forEach((p) => p[1].forEach((g) => tokens.push({ what: p[0] + ' on ' + g, r: Math.round(ratio(v('rarity-' + p[0] + '-text'), v(g)) * 100) / 100 })));
  const shown = Array.from(document.querySelectorAll('[data-test="dialog"] .pcard, [data-test="dialog"] .mcard:not(.empty)'), (c) => {
    const l = c.querySelector('.ix-l');
    return { what: (c.getAttribute('data-rarity') || 'FC') + ' ' + (c.classList.contains('mcard') ? 'mini' : 'pcard'), r: Math.round(ratio(rgb(getComputedStyle(l).color), rgb(getComputedStyle(c).backgroundColor)) * 100) / 100 };
  });
  return { tokens, shown };
}
// Perk cards (15.1: one card face). Every perk card in a popup is the full face (.pcard): on desktop at least 13:17
// (taller when its text needs it; on a phone no ratio, 16.3), every name at one size and every description whole (nothing shrinks or clamps). The hands keep the
// mini (.mcard), exactly 13:17 at one size. Card grids: two columns on a phone, each card leaning by its own fixed angle
// (straight when selected); no lean on the desktop; an odd last card on a phone sits centred on its row. Measured
// untransformed (offset sizes).
function pageCardShapes() {
  const vis = (e) => !!e.offsetParent && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.tab-sizer');
  const phone = innerWidth <= 760;
  const faces = Array.from(document.querySelectorAll('[data-test="dialog"] .pcard')).filter(vis);
  const minis = Array.from(document.querySelectorAll('[data-test="dialog"] .mcard, [data-test="perks"] .mcard')).filter(vis);
  const bad = [];
  faces.forEach((c) => {
    const name = (c.querySelector('.pc-name') || {}).textContent || '?';
    // 17.0 step 6: at least 13:17 on desktop only. On a phone a face has no ratio (16.3; design-system.md "Perk cards"): it
    // is as tall as its text, so a short-text card alone on its row (Design Fast Track) is rightly shorter.
    if (!phone && c.offsetHeight * 13 < c.offsetWidth * 17 - 13) bad.push(name + ' face ' + c.offsetWidth + 'x' + c.offsetHeight + ' is shorter than 13:17');
    // 17.0: a name's box may be passed below by a descender's ink (one line of "Tribal Knowledge" at line-height 1.15: its
    // "g" reaches 2px past the box, drawn whole: the name's overflow is visible), up to a quarter of its font size.
    c.querySelectorAll('.pc-name, .pc-eff').forEach((t) => { const ink = t.classList.contains('pc-name') && getComputedStyle(t).overflowY === 'visible' ? parseFloat(getComputedStyle(t).fontSize) / 4 : 1;
      if (t.scrollHeight > t.clientHeight + ink || t.scrollWidth > t.clientWidth + 1 || t.dataset.fit) bad.push(name + ' ' + t.className + ' is cut or shrunk (' + t.scrollWidth + 'x' + t.scrollHeight + ' in ' + t.clientWidth + 'x' + t.clientHeight + (t.dataset.fit ? ', fit ' + t.dataset.fit : '') + ': ' + JSON.stringify(t.textContent) + ')'); });
    if (!c.matches('[data-perk-face]')) bad.push(name + ' is not the shared card face');
    const rot = getComputedStyle(c).rotate, sel = c.getAttribute('aria-checked') === 'true';
    const leans = rot && rot !== 'none' && Math.abs(parseFloat(rot)) > 0.01;
    if (!phone && leans) bad.push(name + ' leans on the desktop (' + rot + ')');
    if (phone && c.closest('.face-grid') && !sel && !c.matches(':active, :focus-visible') && !leans) bad.push(name + ' does not lean on a phone');
    if (phone && sel && leans) bad.push(name + ' is selected but still leans');
    if (phone && leans && Math.abs(parseFloat(rot)) > 2.01) bad.push(name + ' leans more than 2deg (' + rot + ')');
  });
  minis.forEach((c) => { if (Math.abs(c.offsetHeight / c.offsetWidth - 17 / 13) > 0.03) bad.push('mini ' + c.offsetWidth + 'x' + c.offsetHeight); });
  const nameSizes = Array.from(new Set(faces.map((c) => getComputedStyle(c.querySelector('.pc-name')).fontSize)));
  const grids = Array.from(document.querySelectorAll('[data-test="dialog"] .face-grid')).filter(vis).map((g) => {
    const kids = Array.from(g.children).filter(vis);
    const tops = Array.from(new Set(kids.map((k) => k.offsetTop)));
    const perRow = tops.map((t) => kids.filter((k) => k.offsetTop === t).length);
    const last = kids[kids.length - 1], lastAlone = kids.length > 1 && perRow[perRow.length - 1] === 1;
    const gr = g.getBoundingClientRect(), lr = last ? last.getBoundingClientRect() : null;
    const centred = !lastAlone || Math.abs((lr.left + lr.right) / 2 - (gr.left + gr.right) / 2) <= 3;
    const first = kids[0];
    return { cols: Math.max.apply(null, perRow.concat([0])), rows: perRow.length, centred: centred, gap: first ? Math.round(first.offsetTop - g.offsetTop - parseFloat(getComputedStyle(g).paddingTop)) : 0 };
  });
  if (phone) grids.forEach((x, i) => { if (x.cols > 2) bad.push('grid ' + i + ' has ' + x.cols + ' columns on a phone'); if (!x.centred) bad.push('grid ' + i + ': the odd last card is not centred'); });
  return { n: faces.length + minis.length, full: faces.length, mini: minis.length, bad: bad, minis: Array.from(new Set(minis.map((c) => c.offsetWidth + 'x' + c.offsetHeight))),
    nameSizes: nameSizes, grids: grids, gridGaps: grids.map((x) => x.gap) };
}
async function checkCardShapes(env, g, where, want) {
  await sleep(200); // a selected card straightens and lifts over 0.12 s
  const r = await g.run(pageCardShapes);
  env.check(r.n > 0 && r.bad.length === 0 && r.minis.length <= 1 && (!want || !r.minis.length || r.minis[0] === want) && r.nameSizes.length <= 1 && r.gridGaps.every((x) => Math.abs(x) <= 1),
    where + ': ' + r.full + ' card faces (names at ' + (r.nameSizes.join(', ') || '-') + ', grids ' + r.grids.map((x) => x.cols + 'x' + x.rows).join(' ') + '), ' + r.mini + ' minis' +
    (r.minis.length ? ' at ' + r.minis.join(', ') : '') + (r.bad.length ? '; off: ' + r.bad.join(', ') : '') + (r.gridGaps.some((x) => Math.abs(x) > 1) ? '; a grid does not start at its top: ' + r.gridGaps.join(', ') : ''));
  return r;
}
flows['popups'] = async function (env) {
  // The selected card's Selected tab shows in full (nothing clips or covers it) and no card spills its own content.
  const selectedTab = async (where) => {
    await sleep(200); // the lift transition
    const r = await g.run(pageSelectedTab); // g: the flow's game, declared below (set before any call)
    env.check(r.tab && r.tab.seen && r.tab.below > 0 && r.spill.length === 0, where + ': the Selected tab shows in full below the card (' + JSON.stringify(r.tab) + '), no card content outside its card' + (r.spill.length ? ': ' + r.spill.join('; ') : ''));
  };
  const g = await env.game();
  const frames = [];
  const frame = async (label) => { const f = await g.run(pageFrame); frames.push(label + ' ' + f.size + '@' + f.x + ',' + f.y); return f; };
  // Keys go to the focused element. Headless Firefox gives the page no focus, so there the same keydown is sent by script.
  const key = async (name) => {
    if (env.browser.hasFocus) await g.page.key(name);
    else await g.run((k) => { const d = document.querySelector('[data-test="dialog"]'); const t = d.contains(document.activeElement) ? document.activeElement : d;
      t.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); }, name);
    await sleep(250);
  };
  if (!env.browser.hasFocus) env.hand('arrow keys, Enter and Escape in popups by real keyboard (sent as script keydown events: headless Firefox gives the page no focus)');
  const choices = async () => { await sleep(250); return g.run(pageChoices); }; // after the 120 ms lift / dim transition
  const reopen = async (screen) => { await g.click('report-minimize'); await g.waitNoScreen(); await g.click('main-action'); await g.waitScreen(screen); };

  // Opening pick: nothing selected, primary disabled; arrows select (the others dim), Enter on the selected card takes it.
  await g.goto('seed=4&week=3&issueChance=1');
  await g.waitScreen('opening');
  const f0 = await frame('opening');
  let c = await choices();
  env.check(c.n === 3 && c.checked.every((x) => !x) && c.primary.disabled && c.primary.hook === 'opening-take', 'opening: three cards, none selected, primary disabled (' + JSON.stringify(c.primary) + ')');
  await key('ArrowRight');
  await key('ArrowRight');
  c = await choices();
  env.check(c.checked.join() === 'false,true,false' && c.primary.text === c.names[1] && !c.primary.disabled, 'arrow keys move the selection to the second card and the primary names it: ' + c.primary.text);
  env.check(c.opacity[0] <= 0.55 && c.opacity[2] <= 0.55 && c.saturate[0] && c.saturate[2] && c.opacity[1] === 1 && c.tab[1] && !c.tab[0] && c.top[1] < c.top[0] - 5,
    'the selected card lifts with a Selected tab; the others dim and desaturate (' + JSON.stringify({ o: c.opacity, t: c.top }) + ')');
  env.check((await frame('opening selected')).size === f0.size, 'selecting does not change the frame size');
  await selectedTab('opening');
  const want = await g.run(() => window.idlePMState.opening.offered[1].familyId);
  await key('Enter');
  await g.waitNoScreen();
  env.check(await g.run((w) => window.idlePMState.phase === 'ready' && window.idlePMState.equipped[0].familyId === w, want), 'Enter on the selected card takes it (' + want + ')');
  await g.run(pageRecordCount);
  await g.click('main-action');
  await g.speed('fast');

  // Issue: Escape does nothing; mouse selection switches; a double click only selects (18.1), the primary takes it.
  await g.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="issue"]'), [], { stopAtIssue: true, timeout: 60000, label: 'an issue' });
  await frame('issue');
  c = await choices();
  env.check(c.hooks.join() === 'issue-safe,issue-risky' && c.checked.every((x) => !x) && c.primary.disabled, 'issue: Safe and Risky cards, none selected, primary disabled');
  await key('Escape');
  env.check((await g.status()).screen === 'issue', 'Escape does nothing during an issue');
  await g.click('issue-risky', 0, 'dialog');
  c = await choices();
  env.check(c.checked.join() === 'false,true' && c.primary.text === 'Choose Risky · roll' && c.opacity[0] <= 0.55, 'selecting Risky dims Safe and the primary reads "Choose Risky · roll"');
  await selectedTab('issue (Risky)');
  const odds = await g.run(() => { const r = document.querySelector('[data-test="issue-risky"]'); const o = window.idlePMState.issue.options.find((x) => x.kind === 'risky');
    return { text: r.textContent, pct: Math.round(o.chance * 100) }; });
  env.check(odds.text.indexOf(odds.pct + '%') >= 0 && odds.text.indexOf((100 - odds.pct) + '%') >= 0, 'the Risky card shows its real odds (' + odds.pct + '% / ' + (100 - odds.pct) + '%)');
  const n = await g.run(() => window.idlePMState.issueLog.length);
  const sp = await g.run(pagePoint, 'issue-safe', 0, 'dialog');
  await g.page.doubleClick(sp.x, sp.y);
  c = await choices();
  env.check(c.checked.join() === 'true,false' && await g.run((k) => !!window.idlePMState.issue && window.idlePMState.issueLog.length === k, n), 'a double click on Safe only selects it');
  await g.click('issue-confirm');
  env.check(await g.run((k) => !window.idlePMState.issue && window.idlePMState.issueLog.length === k + 1 && window.idlePMState.lastIssueResult.outcome.kind === 'safe', n), 'the primary takes Safe');
  await g.skipResult();
  // The result toast: one line, clear of the station badges and the route line, full text in its tooltip.
  const toast = await g.run(() => {
    const t = document.querySelector('[data-test="issue-result"]'), r = t.getBoundingClientRect();
    const badges = Array.from(document.querySelectorAll('[data-test^="stage-"] [data-test="station-badge"]'), (b) => b.getBoundingClientRect());
    const txt = t.querySelector('[data-test="issue-result-text"]');
    return { h: Math.round(r.height), bottom: Math.round(r.bottom), badgeTop: Math.min.apply(null, badges.map((b) => b.top)), badges: badges.length,
      hit: badges.some((b) => r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top), tip: txt.getAttribute('data-tip') };
  });
  env.check(toast.badges === 6 && !toast.hit && toast.bottom < toast.badgeTop && toast.h <= 34, 'the result toast is one line (' + toast.h + 'px) and ends above the station badges and route line (' + toast.bottom + ' < ' + toast.badgeTop + ')');
  env.check(/Safe choice/.test(toast.tip), 'the full result is in the toast tooltip');
  await g.click('issue-result-dismiss');

  // Week report and draft: Escape minimizes, reopening starts with nothing selected; Upgrade and Replace in the same frame.
  await g.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]'), [], { label: 'a week report with its draft' });
  await frame('draft');
  // Score count-up: raw passings counted from the old value to the new one (the raw total, then the bonus chip, pulsed), and
  // the report's raw passings counted up from 0. Display only: the final values are the engine's.
  // While the report is open the board keeps its old values; minimizing it plays the count-up on the visible board.
  await sleep(1200);
  const held = await g.run(() => ({ credit: document.querySelector('[data-test="score-raw"]').textContent, n: window.__countRec.credit.filter((e) => e.n === 1).length }));
  env.check(held.credit === '0' && held.n === 0, 'while the report is open the score panel still shows the old raw passings (' + held.credit + ')');
  await g.click('report-minimize');
  await g.waitNoScreen();
  await sleep(1400);
  const cnt = await g.run(() => { const r = window.__countRec, s = window.idlePMState, last = s.settlements[0];
    const num = (t) => Number(String(t).replace(/[^0-9]/g, ''));
    const credit = r.credit.filter((e) => e.n === 1).map((e) => num(e.t)), raw = r.raw.filter((e) => e.n === 1).map((e) => num(e.t));
    return { credit, raw, pulse: r.pulse, finalCredit: s.totals.rawPassings, finalRaw: last.rawPassings, bonus: s.totals.bonusPassings,
      shown: num(document.querySelector('[data-test="score-raw"]').textContent), shownRaw: raw[raw.length - 1] }; });
  const rising = (a) => a.every((x, i) => i === 0 || x >= a[i - 1]);
  env.check(cnt.credit.length >= 4 && rising(cnt.credit) && cnt.credit[cnt.credit.length - 1] === cnt.finalCredit && cnt.shown === cnt.finalCredit,
    'after Minimize the score panel counts raw passings up to ' + cnt.finalCredit + ' through ' + cnt.credit.length + ' values (' + cnt.credit.slice(0, 4).join(', ') + ' ...)');
  env.check(cnt.pulse['score-raw'] >= 1 && (cnt.bonus > 0 ? cnt.pulse['score-bonus'] >= 1 : cnt.pulse['score-bonus'] === 0),
    'the raw total pulses as it counts, the bonus chip only when bonus passings were paid (bonus ' + cnt.bonus + ', ' + JSON.stringify(cnt.pulse) + ')');
  env.check(cnt.raw.length >= 4 && cnt.raw[0] < cnt.finalRaw && rising(cnt.raw) && cnt.shownRaw === cnt.finalRaw,
    'the report\'s raw passings count up to ' + cnt.finalRaw + ' (' + cnt.raw.slice(0, 3).join(', ') + ' ...)');
  await g.click('main-action');
  await g.waitScreen('draft');
  const again = await g.run(() => window.__countRec.credit.filter((e) => e.n === 1).length);
  await g.click('report-minimize');
  await g.waitNoScreen();
  await sleep(600);
  env.check(await g.run((k) => window.__countRec.credit.filter((e) => e.n === 1).length === k, again), 'reopening and closing the report does not count up again (once per settlement)');
  await g.click('main-action');
  await g.waitScreen('draft');
  await g.run(() => { window.idlePMState.tokens = 3; });
  env.note('the draft checks grant 3 tokens and fill the perk slots through window.idlePMState (fixtures)');
  await reopen('draft');
  await g.click('draft-pick', 0, 'dialog');
  await key('Escape');
  await g.waitNoScreen();
  env.check((await g.status()).phase === 'draft', 'Escape minimizes the week report without resolving the draft');
  await g.click('main-action');
  await g.waitScreen('draft');
  c = await choices();
  env.check(c.checked.every((x) => !x) && c.primary.disabled && c.primary.hook === 'draft-take', 'a reopened report starts with nothing selected');
  await g.click('draft-upgrade');
  await g.waitScreen('upgrade');
  await frame('upgrade');
  c = await choices();
  env.check(c.n >= 1 && c.primary.disabled && c.primary.hook === 'upgrade-confirm', 'upgrade: perk cards, primary disabled until one is selected');
  await key('Escape');
  await g.waitScreen('draft');
  env.check(await g.run(() => window.idlePMState.tokens) === 3, 'Escape goes back from Upgrade to the offers without spending tokens');
  // Fixtures: the six perk slots filled with the perks whose real effect text is longest (below Superior, so they can be
  // upgraded), and the three longest permanent perks offered. Every popup must still fit its frame without scrolling.
  const permIndex = await g.run(() => {
    const s = window.idlePMState, E = window.IdlePM.engine;
    const all = [];
    s.config.cardFamilies.filter((f) => f.kind !== 'week').forEach((f) => (f.kind === 'fiscal' ? [null] : ['S', 'A', 'B', 'C']).forEach((r) =>
      all.push({ familyId: f.id, rarity: r, n: E.describeCard(s, { familyId: f.id, rarity: r }).effect.length + E.describeCard(s, { familyId: f.id, rarity: r }).name.length / 100 })));
    all.sort((a, b) => b.n - a.n);
    const taken = new Set();
    const pick = (k, ok) => { const out = []; for (const c of all) { if (out.length < k && ok(c) && !taken.has(c.familyId)) { taken.add(c.familyId); out.push({ familyId: c.familyId, rarity: c.rarity }); } } return out; };
    s.draft.offered = pick(3, () => true);
    s.equipped = pick(s.config.maxPermanentPerks, (c) => c.rarity !== 'S' && c.rarity !== null);
    s.equipped[1].rarity = 'C'; s.equipped[2].rarity = 'B'; // every ring colour shows (A, C, B)
    return 0;
  });
  env.note('fixtures: the longest real perk texts offered (' + (await g.run(() => window.idlePMState.draft.offered.map((c) => c.familyId + ' ' + c.rarity).join(', '))) + ') and equipped');
  await reopen('draft');
  const fd = await frame('draft (longest texts)');
  env.check((await g.run(pageScroll)).over.length === 0, 'with the longest perk texts and six perks nothing in the draft scrolls but the report itself');
  // The header views: Equipped and Settlement swap the body inside the same frame; Back (and Escape) returns to the cards.
  await g.click('draft-pick', 1, 'dialog');
  await selectedTab('draft (longest texts)');
  await checkCardShapes(env, g, 'draft and the board\'s perk hand', '78x102');
  const grd = await g.run(pageGrainOnly);
  env.check(grd.withGrain.join() === 'body,#dialog' && grd.seeThrough.length === 0, 'draft: the grain stops at the cards, the stat strip, the details box and the buttons (nothing on the popup is see-through' + (grd.seeThrough.length ? ': ' + grd.seeThrough.join(', ') : '') + ')');
  const tabs0 = await g.run(() => Array.from(document.querySelectorAll('[data-test="report-tabs"] [role="tab"]'), (t) => t.getAttribute('data-test') + (t.getAttribute('aria-selected') === 'true' ? '*' : '')));
  env.check(tabs0.join() === 'report-tab-report*,report-equipped,report-settlement,report-issues', 'the report has a tab row: Report (active), Equipped, Settlement, Issues (' + tabs0.join(', ') + ')');
  await g.click('report-equipped');
  const eq = await g.run(() => ({ view: !!document.querySelector('[data-test="equipped-view"]'), cards: document.querySelectorAll('[data-test="equipped-view"] [data-test="equipped-card"]').length,
    choices: !!document.querySelector('[data-test="choices"]'), selected: document.querySelector('[data-test="report-equipped"]').getAttribute('aria-selected'),
    back: (document.querySelector('[data-test="action-bar"] .pf-left [data-test="report-back"]') || {}).textContent,
    primary: document.querySelector('[data-test-primary]').getAttribute('data-test'), ptext: document.querySelector('[data-test-primary]').textContent, pdis: document.querySelector('[data-test-primary]').disabled }));
  env.check(eq.view && eq.cards === 6 && !eq.choices && eq.selected === 'true' && eq.back === 'Back to report' && eq.primary === 'draft-take' && !eq.pdis && /^Take /.test(eq.ptext),
    'the Equipped tab shows the six perks in place of the cards; the bar\'s left side is Back to report and the primary still takes the selection (' + JSON.stringify(eq) + ')');
  await checkCardShapes(env, g, 'the Equipped tab (card faces from the top)', '78x102');
  const eqCols = await g.run(() => { const c = Array.from(document.querySelectorAll('[data-test="equipped-card"]')); return c.filter((x) => x.offsetTop === c[0].offsetTop).length; });
  env.check(eqCols === 3 || eqCols === 6, 'desktop Equipped tab: the six faces sit in ' + (eqCols === 6 ? 'one row of six' : 'two rows of three'));
  await g.click('report-equipped');
  env.check(await g.run(() => !!document.querySelector('[data-test="equipped-view"]')), 'clicking the active tab does nothing');
  env.check((await frame('draft equipped')).size === fd.size && (await g.run(pageScroll)).over.length === 0, 'the Equipped view keeps the frame (a tabbed popup is as tall as its tallest tab): ' + fd.size);
  await key('Escape');
  c = await choices();
  env.check(c.n === 3 && c.checked.join() === 'false,true,false', 'Escape returns from Equipped to the cards, the selection kept');
  await g.click('report-settlement');
  env.check(await g.run(() => !!document.querySelector('[data-test="settlement-view"]') && /Settlement/.test(document.querySelector('[data-test="settlement-view"]').textContent)), 'Settlement shows the week\'s settlement');
  await g.click('report-back');
  env.check((await choices()).n === 3, 'Back to report returns to the cards');
  await g.click('draft-upgrade');
  await g.waitScreen('upgrade');
  const up0 = await g.run(() => ({ n: document.querySelectorAll('[data-test="upgrade-select"]').length, preview: Array.from(document.querySelectorAll('[data-test="upgrade-preview"]')).filter((e) => e.offsetParent).length }));
  await g.click('upgrade-select', 2, 'dialog');
  await selectedTab('upgrade (longest texts)');
  const up1 = await g.run(() => { const sel = document.querySelector('[data-test="upgrade-select"][aria-checked="true"]'); const shown = Array.from(document.querySelectorAll('[data-test="upgrade-preview"]')).filter((e) => e.offsetParent);
    const s = window.idlePMState, E = window.IdlePM.engine, cur = s.equipped.find((x) => x.familyId === sel.getAttribute('data-choice'));
    return { shown: shown.length, perk: shown[0] && shown[0].getAttribute('data-perk-face'), rarity: shown[0] && shown[0].getAttribute('data-rarity'), want: E.nextRarity(cur.rarity), fam: cur.familyId }; });
  env.check(up0.n === 6 && up0.preview === 0 && up1.shown === 1 && up1.perk === up1.fam && up1.rarity === up1.want,
    'Upgrade: six card faces; selecting one shows it one tier up as a card face (' + up1.fam + ' ' + up1.rarity + ')');
  await checkCardShapes(env, g, 'Upgrade', '78x102');
  await key('Escape');
  await g.waitScreen('draft');
  if (permIndex >= 0) {
    await g.click('draft-pick', permIndex, 'dialog');
    c = await choices();
    env.check(/· replace a perk$/.test(c.primary.text), 'with six perks the primary says the take replaces one: ' + c.primary.text);
    await g.click('draft-take');
    await g.waitScreen('replace');
    await frame('replace');
    c = await choices();
    env.check(c.n === 6 && c.primary.disabled && c.primary.hook === 'replace-confirm', 'replace: the six equipped perks as cards, nothing selected');
    await key('Escape');
    await g.waitScreen('draft');
    await g.choose('draft-pick', permIndex, 'draft-take');
    await g.waitScreen('replace');
    await g.click('replace-pick', 2, 'dialog');
    c = await choices();
    env.check(c.primary.text === c.names[2] && /^Replace /.test(c.primary.text), 'the primary names the perk to replace: ' + c.primary.text);
    const rp = await g.run(() => ({ taking: document.querySelector('[data-test="taking-card"]').getAttribute('data-perk-face'), want: window.idlePMState.draft.offered[0].familyId,
      stamps: Array.from(document.querySelectorAll('[data-test="replaced-stamp"]'), (e) => getComputedStyle(e).display !== 'none'), intro: !!document.querySelector('[data-test="dialog"] .pf-intro') }));
    env.check(rp.taking === rp.want && rp.stamps.join() === 'false,false,true,false,false,false' && c.opacity[0] <= 0.55 && !rp.intro,
      'Replace: the incoming perk as the Taking card; only the selected perk is stamped REPLACED, the others dim; no intro sentence');
    const sc = await g.run(() => { const s = window.idlePMState, E = window.IdlePM.engine;
      const cards = Array.from(document.querySelectorAll('[data-test="replace-pick"]')), sel = cards.find((c) => c.getAttribute('aria-checked') === 'true');
      return { mini: cards.every((c) => c.matches('.pcard[data-perk-face]') && !!c.querySelector('.ix-l') && !!c.querySelector('.ix-n') && !!c.querySelector('.pc-name')),
        detail: sel.querySelector('.pc-eff').textContent === E.describeCard(s, s.equipped.find((x) => x.familyId === sel.getAttribute('data-choice'))).effect && !document.querySelector('[data-test="choice-detail"]'),
        // 16.1: the ring is the drafted frame's lines, the glow the filter on the card's fill layer.
        rings: cards.filter((c) => c.getAttribute('aria-checked') !== 'true').map((c) => c.getAttribute('data-rarity') + ' ' + getComputedStyle(c.querySelector('.cf-ln')).backgroundColor + ' ' + getComputedStyle(c.querySelector('.cf-fill')).filter) }; });
    env.check(sc.mini && sc.detail, 'Replace: the equipped perks are card faces (tier, rarity, name, whole effect); no details box');
    await checkCardShapes(env, g, 'Replace', '78x102');
    const ring = (r) => sc.rings.filter((x) => x.startsWith(r + ' '));
    env.check(ring('A').every((x) => /rgb\(155, 123, 255\)/.test(x) && /drop-shadow/.test(x)) && ring('A').length > 0 && ring('C').length > 0 && ring('C').every((x) => /rgb\(110, 106, 126\)/.test(x) && / none$/.test(x)) &&
      ring('B').every((x) => /rgb\(90, 184, 255\)/.test(x)), 'card faces take the rarity rings: A violet with its glow, C neutral grey without, B blue (' + sc.rings.map((x) => x.slice(0, 1)).join(' ') + ')');
    const con = await g.run(pageRarityContrast);
    const low = con.tokens.concat(con.shown).filter((x) => x.r < 4.5);
    env.check(low.length === 0, 'every rarity corner letter is at least 4.5:1 on its card ground (lowest ' + Math.min.apply(null, con.tokens.concat(con.shown).map((x) => x.r)) + ')');
    env.note('contrast: ' + con.tokens.map((x) => x.what + ' ' + x.r).join(', '));
    await g.click('replace-confirm');
  } else {
    env.note('no permanent card among the offers: Replace not exercised here');
    await g.choose('draft-pick', 0, 'draft-take');
  }
  await g.waitScreen('week-ready');
  await frame('week-ready');
  const br = await g.run(() => { const s = window.idlePMState, E = window.IdlePM.engine, m = E.monthView(s);
    const need = Math.max(0, m.target - s.totals.rawPassings), left = Math.max(1, m.weeksInMonth - m.weekOfMonth + 1);
    const q = (h) => { const e = document.querySelector('[data-test="' + h + '"]'); return e ? e.textContent : null; };
    return { added: (document.querySelector('[data-test="briefing-added"]') || {}).getAttribute && document.querySelector('[data-test="briefing-added"]').getAttribute('data-perk-face'), label: q('briefing-added-label'),
      goal: q('briefing-goal'), per: Math.ceil(need / left), neck: q('briefing-neck'), slots: q('briefing-slots'), next: q('briefing-next'),
      hand: Array.from(document.querySelectorAll('[data-test="brief-hand-card"]'), (c) => c.className.match(/r-[A-Z]/)[0]).length, eq: s.equipped.length,
      hint: !!document.querySelector('[data-test="action-bar"] .pf-left [data-test="ready-hint"]'), nextCards: s.nextWeekCards.length }; });
  env.check(br.label === 'Added' && br.added === await g.run(() => window.idlePMState.equipped.find((c) => c.familyId === window.idlePMState.stats.perks.slice(-1)[0].f).familyId),
    'week ready: the perk just taken is the Added card (' + br.added + ')');
  env.check((br.per === 0 ? /Base goal made/.test(br.goal) : br.goal.indexOf(br.per.toLocaleString('en-US') + ' raw per week') >= 0) && /Bottleneck/i.test(br.neck) && /Open slots/i.test(br.slots) &&
    (br.nextCards ? !/None$/.test(br.next) : /None$/.test(br.next)), 'the briefing shows raw per week (' + br.per + '), the bottleneck, open slots and next-week-only perks: ' + [br.neck, br.slots, br.next].join(' | '));
  env.check(br.hand === br.eq && br.hint && (await g.run(pageScroll)).over.length === 0, 'the equipped perks are card faces with rarity rings, the hint sits by Minimize, and nothing scrolls but the report');
  await checkCardShapes(env, g, 'week ready (the Added card, the Equipped faces)', '78x102');
  await key('Escape');
  await g.waitNoScreen();
  await g.click('main-action');
  await g.waitScreen('week-ready');
  await g.run(pageReducedMotion, true);
  env.note('reduced motion is checked by replacing window.matchMedia in the page (no real system setting)');
  await g.click('report-start');

  // Month close: the Week 4 report opens with the month banner (met or missed, from the real result); a fixture flips it.
  await g.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]') && window.idlePMState.draft.rollover, [], { label: 'the January close', timeout: 90000 });
  const banner = () => { const b = document.querySelector('[data-test="month-banner"]'); const r = window.idlePMState.monthResults[0];
    return { met: b.getAttribute('data-met'), want: String(r.met), badge: b.querySelector('[data-test="month-result"]').textContent.trim(), bg: getComputedStyle(b.querySelector('[data-test="month-result"]')).backgroundColor,
      token: b.querySelector('[data-test="token-line"]').textContent, first: b === document.querySelector('#report-panel').firstElementChild }; };
  const rm = await g.run(() => { const r = window.__countRec; const later = (a) => a.filter((e) => e.n >= 2);
    const per = (a) => { const m = {}; later(a).forEach((e) => { m[e.n] = (m[e.n] || 0) + 1; }); return Object.values(m); };
    return { counting: later(r.credit).some((e) => e.counting), credit: per(r.credit), raw: per(r.raw) }; });
  env.check(!rm.counting && rm.credit.every((k) => k <= 1) && rm.raw.every((k) => k <= 1), 'with reduced motion the final values show at once (one change per settlement: ' + JSON.stringify(rm) + ')');
  await g.run(pageReducedMotion, false);
  const b1 = await g.run(banner);
  const gold = 'rgb(255, 213, 74)', warn = 'rgb(255, 138, 92)';
  const ok = (b) => b.met === b.want && b.first && (b.want === 'true' ? b.badge === 'JANUARY CLOSED · MET' && b.bg === gold : b.badge === 'JANUARY CLOSED · MISSED' && b.bg === warn) && /token/i.test(b.token);
  env.check(ok(b1), 'the January banner tops the Week 4 report: ' + b1.badge + ' (' + b1.bg + '), ' + b1.token);
  await g.run(() => { const s = window.idlePMState; s.monthResults[0] = Object.assign({}, s.monthResults[0], { met: !s.monthResults[0].met }); });
  await reopen('draft');
  const b2 = await g.run(banner);
  env.check(ok(b2) && b2.met !== b1.met, 'flipped by a fixture, the banner shows the other state: ' + b2.badge + ' (' + b2.bg + ')');
  env.note('month banner: ' + b1.badge + ' from play, ' + b2.badge + ' from the fixture');
  await g.click('draft-skip');
  await g.waitScreen('week-ready');
  env.check(await g.text('briefing-added-label') === 'No perk taken' && await g.count('briefing-added', 'dialog') === 1, 'after Skip draft the briefing shows an empty card: No perk taken');
  await g.click('report-settlement');
  env.check(await g.run(() => !!document.querySelector('[data-test="settlement-view"] [data-test="month-banner"]')), 'in week ready the closed month\'s banner is in the Settlement tab');
  await key('Escape');
  env.check(await g.run(() => !!document.querySelector('[data-test="briefing"]')), 'Escape returns from the Settlement tab to the briefing');
  await g.click('report-minimize');
  await g.waitNoScreen();

  // Stats, Menu, history, New Run and its confirmation: the same frame; Escape is Close / Back / Cancel.
  await openStats(g);
  await g.waitScreen('stats');
  await frame('stats');
  await key('Escape');
  await g.waitNoScreen();
  await g.click('menu-button');
  await g.waitScreen('menu');
  await frame('menu');
  await g.click('run-panel-toggle');
  await g.click('run-history');
  await g.waitScreen('history');
  await frame('history');
  await key('Escape');
  await g.waitScreen('menu');
  await g.click('run-panel-toggle');
  await g.click('run-newrun');
  await g.waitScreen('newrun');
  await frame('newrun');
  await g.click('newrun-submit');
  await g.pickLength(0);
  await g.waitScreen('confirm-new');
  await frame('confirm-new');
  await key('Escape');
  await g.waitScreen('pms');
  await frame('pms');
  await key('Escape');
  await g.waitScreen('lengths');
  await key('Escape');
  await g.waitScreen('newrun');
  await key('Escape');
  await g.waitScreen('menu');
  await key('Escape');
  await g.waitNoScreen();
  env.check(true, 'Escape: Close on Stats and Menu, Back on History, the length cards and New Project, Cancel on the confirmation');
  // 15.1: every popup is 880 wide and centred; its height follows its content (Menu, Stats and history: 620).
  const off = frames.filter((x) => { const m = x.match(/(\d+)x(\d+)@(-?\d+),(-?\d+)$/); return !m || +m[1] !== 880 || +m[3] !== 280 || Math.abs(+m[4] - (900 - +m[2]) / 2) > 1 ||
    (/^(menu|stats|history)\b/.test(x) && +m[2] !== 620); });
  env.check(!off.length, 'every popup is 880 wide and centred, as tall as its content (Menu, Stats and history 620)' + (off.length ? '; off: ' + off.join('; ') : ''));
  env.note('frames: ' + frames.join('; '));
};

// ---------- baseline screenshots (opt-in: --screenshots) ----------
flows['screenshots'] = async function (env) {
  const dir = path.join(ROOT, 'screenshots');
  fs.mkdirSync(dir, { recursive: true });
  const saved = [];
  for (const [label, w, h, mobile] of [['desktop', 1440, 900, false], ['phone', 390, 844, true]]) {
    const shot = async (g, what) => {
      await sleep(400);
      const name = env.shotPrefix + '-' + env.browser.name + '-' + label + '-' + what + '.png';
      await g.page.screenshot(path.join(dir, name));
      saved.push(name);
    };
    const g = await env.game();
    await g.page.viewport(w, h, mobile);
    await g.startWeek1('seed=4&issueChance=0');
    await g.speed('fast');
    await g.waitFor(() => window.idlePMState.simMs > window.idlePMState.config.weekSeconds * 400, [], 20000, 'mid-week');
    await g.run(() => window.scrollTo(0, 0));
    await shot(g, 'board'); // running mid-week (no grips)
    await g.waitScreen('draft', 30000);
    await shot(g, 'report-draft');
    await g.choose('draft-pick', 0, 'draft-take');
    await g.click('report-start');
    await g.waitNoScreen();
    await sleep(1500);
    await openStats(g);
    await g.waitScreen('stats');
    await shot(g, 'stats');
    if (!mobile) {
      // A long Design queue, so queued tiles and the deck both show.
      const gq = await env.game();
      await gq.page.viewport(w, h, mobile);
      await gq.startWeek1('seed=4&week=8&issueChance=0');
      await gq.speed('fast');
      const longQueue = () => window.idlePMState.phase === 'running' && !window.idlePMState.issue && window.idlePMState.simMs > 0 &&
        document.querySelectorAll('[data-test="stage-design"] .queue-tiles [data-test="queue-job"]').length >= 2 && !!document.querySelector('[data-test="stage-design"] [data-queue-toggle]');
      // Short weeks get there quickly at fast; then to slow for the pictures. If a week ends in between, play on and retry.
      for (let tries = 0; ; tries++) {
        await gq.speed('fast').catch(() => {});
        await gq.playUntil(longQueue, [], { timeout: 120000, label: 'a long Design queue (queued tiles and the deck)' });
        try {
          await gq.speed('slow');
          await gq.run(() => window.scrollTo(0, 0));
          await shot(gq, 'board-queue'); // running: queued tiles and the deck
          await gq.click('pause');
          await shot(gq, 'board-paused'); // paused: the drag grips
          break;
        } catch (e) { if (tries >= 3) throw e; }
      }
    }
    if (!mobile) {
      // The issue toast after a Risky roll that succeeds and one that fails (play on with Risky choices until both happen).
      const gt = await env.game();
      await gt.page.viewport(w, h, mobile);
      await gt.startWeek1('seed=4&week=6&issueChance=1');
      await gt.speed('fast');
      const got = {};
      for (let n = 0; n < 12 && !(got.success && got.failed); n++) {
        await gt.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="issue"]'), [], { stopAtIssue: true, timeout: 60000, label: 'an issue' });
        await gt.choose('issue-risky', 0, 'issue-confirm');
        await gt.waitFor(() => !window.idlePMState.issue, [], 3000, 'issue resolved');
        const outcome = await gt.run(() => document.querySelector('[data-test="issue-result"]').getAttribute('data-outcome'));
        if (!got[outcome]) { await gt.click('pause'); await gt.run(() => window.scrollTo(0, 0)); await shot(gt, outcome === 'success' ? 'toast-success' : 'toast-fail'); await gt.click('pause'); got[outcome] = true; }
      }
    }
    const gi = await env.game();
    await gi.page.viewport(w, h, mobile);
    await gi.startWeek1('seed=4&issueChance=1');
    await gi.speed('fast');
    await gi.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="issue"]'), [], { stopAtIssue: true, label: 'an issue' });
    await shot(gi, 'issue');
  }
  env.note('saved ' + saved.join(', '));
};

// ---------- phone (design/phone.md): 390 x 844, touch ----------
// Brave: CDP touch emulation and Input.dispatchTouchEvent (the browser's own touch handling, native scrolling included).
// Firefox: WebDriver BiDi pointer actions of type touch (pointer, touch and click events; Firefox does not scroll the page
// from them and sends no dblclick for a double tap).
async function phoneGame(env, query) {
  const g = await env.game();
  await g.page.viewport(390, 844, true);
  await g.goto(query);
  return g;
}
// The stage columns that show (on a phone: exactly one) and the selected stage tab.
function pagePhoneStage() {
  const cols = Array.from(document.querySelectorAll('[data-test="board"] > [data-stage]')).filter((c) => c.offsetParent).map((c) => c.getAttribute('data-stage'));
  const tab = document.querySelector('[data-test="stage-tab"][aria-selected="true"]');
  return { cols: cols, tab: tab && tab.getAttribute('data-stage') };
}
// The open column's scrolling area, in viewport px.
function pageOpenColumn() {
  const t = document.querySelector('[data-test="board"] > [data-stage]:not([hidden]) .trough, [data-test="board"] > [data-stage] .bin');
  const col = Array.from(document.querySelectorAll('[data-test="board"] > [data-stage]')).find((c) => c.offsetParent);
  const tr = col.querySelector('.trough, .bin'), r = tr.getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right),
    scrollTop: tr.scrollTop, scrollMax: tr.scrollHeight - tr.clientHeight, stage: col.getAttribute('data-stage'), t: !!t };
}
// Follow Ups counted so far (a tap counts as 'mouse', like a click).
const inputCount = () => { const i = window.idlePMState.stats.input; return i.mouse + i.keyboard + i.crew; };

// 19.0: this flow also makes phone-fit-board's fit checks at 390x844 (fit below), in the states it passes through anyway;
// phone-fit-board plays the other five sizes. Until then both played this board at 390x844.
flows['phone-board'] = async function (env) {
  const size = [390, 844], fit = (what) => fitCheck(env, g, size, what);
  const g = await mobileGame(env, size, 'seed=4&week=600&issueChance=0');
  await g.waitScreen('opening');
  await fit('at load (starting perk)');
  await g.tap('opening-pick', 0, 'dialog');
  await fit('starting perk selected');
  await g.tap('opening-take');
  await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await fit('board');
  // The layout: six stage tabs, one stage column, the phone dock and a one-line title block; the page never scrolls.
  const lay = await g.run(() => {
    const vis = (h) => { const e = document.querySelector('[data-test="' + h + '"]'); return !!(e && e.offsetParent); };
    const tb = Array.from(document.querySelectorAll('[data-test="title-block"] .tb'), (e) => e.getBoundingClientRect().top);
    const labels = Array.from(document.querySelectorAll('[data-test="title-block"] .tb-k'), (e) => e.textContent.trim());
    return { tabs: document.querySelectorAll('[data-test="stage-tab"]').length, cycle: vis('speed-cycle'), perks: vis('perks-button'), fourSpeeds: vis('speed-1x'),
      sheet: vis('perk-sheet'), tbOneLine: tb.length === 4 && tb.every((y) => Math.abs(y - tb[0]) < 2), build: labels[labels.length - 1],
      pageW: document.documentElement.scrollWidth, pageH: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight };
  });
  env.check(lay.tabs === 6 && lay.cycle && lay.perks && !lay.fourSpeeds && !lay.sheet, 'phone layout: six stage tabs, one speed button, a Perks button, the hand closed (' + JSON.stringify(lay) + ')');
  env.check(lay.tbOneLine && /build/i.test(lay.build), 'the title block is one line and its last field is labelled Build (' + lay.build + ')');
  env.check(lay.pageW <= lay.vw && lay.pageH <= lay.vh, 'the page fits 390 x 844 with no page scroll (' + lay.pageW + 'x' + lay.pageH + ')');
  let st = await g.run(pagePhoneStage);
  env.check(st.cols.length === 1 && st.cols[0] === 'ce' && st.tab === 'ce', 'one column shows, Capacity Engineering, and its tab is selected: ' + JSON.stringify(st));
  await g.tap('main-action');
  await g.waitFor(() => window.idlePMState.phase === 'running', [], 5000, 'week running');
  for (let i = 0; i < 6; i++) { await g.tap('stage-tab', i); await fit('board, stage tab ' + (i + 1)); }
  await g.tap('notes-toggle'); await fit('notes open'); await g.tap('notes-toggle');
  // Tab tap switches the stage.
  await g.tap('stage-tab', 3);
  st = await g.run(pagePhoneStage);
  env.check(st.cols.join() === 'construction' && st.tab === 'construction', 'tapping the Construction tab shows its column only: ' + JSON.stringify(st));
  // Swipe: left = next stage, right = previous; up and down, or a short move, does not switch.
  let c = await g.run(pageOpenColumn);
  await g.swipe(c.x + 110, c.y, c.x - 110, c.y + 10, 8);
  st = await g.run(pagePhoneStage);
  env.check(st.cols.join() === 'activation' && st.tab === 'activation', 'a swipe to the left opens the next stage (Activation): ' + JSON.stringify(st));
  await g.swipe(c.x - 110, c.y, c.x + 110, c.y - 6, 8);
  st = await g.run(pagePhoneStage);
  env.check(st.cols.join() === 'construction', 'a swipe to the right opens the previous stage: ' + JSON.stringify(st));
  await g.swipe(c.x + 20, c.y + 90, c.x - 20, c.y - 90, 8);
  await g.swipe(c.x + 20, c.y, c.x - 20, c.y, 4);
  st = await g.run(pagePhoneStage);
  env.check(st.cols.join() === 'construction', 'a mostly vertical move and a short sideways move do not switch the stage: ' + JSON.stringify(st));
  await g.tap('stage-tab', 0);
  c = await g.run(pageOpenColumn);
  await g.swipe(c.x - 110, c.y, c.x + 110, c.y, 8);
  env.check((await g.run(pagePhoneStage)).cols.join() === 'ce', 'swiping right on the first stage stays there');
  await sleep(400); // a tap right after a swipe can be taken as stopping a fling
  // The one speed button cycles slow, medium, fast, back to slow.
  const speeds = [];
  for (let i = 0; i < 3; i++) { await g.tap('speed-cycle'); speeds.push((await g.status()).speed); }
  env.check(speeds.join() === 'medium,fast,slow', 'the speed button cycles: ' + speeds.join());
  env.check(await g.run(() => document.querySelectorAll('[data-test="speed-cycle"] svg path.on').length) === 1 && (await g.text('speed-cycle')).trim() === '', 'slow shows one filled arrow and no text');
  // The perk hand opens as a bottom sheet, shows a card's details, closes, and the week keeps running.
  const s0 = await g.status();
  await g.tap('perks-button');
  await g.waitFor(() => { const e = document.querySelector('[data-test="perk-sheet"]'); return !!(e && e.offsetParent); }, [], 3000, 'perk hand open');
  const name = await g.run(() => window.IdlePM.engine.describeCard(window.idlePMState, window.idlePMState.equipped[0]).name);
  env.check(/Week keeps running/.test(await g.text('perk-sheet')) && await g.count('perk-card', 'perk-sheet') >= 1, 'the Perks button opens the perk hand with the equipped card');
  await fit('perk hand');
  await g.tap('perk-card', 0, 'perk-sheet');
  await fit('perk hand, card details');
  const detail = await g.text('perk-detail');
  const face = await g.run(() => { const f = document.querySelector('[data-test="perk-detail"] [data-test="perk-detail-card"]'); return !!f && f.matches('.pcard[data-perk-face]') && !!f.querySelector('.pc-win svg') && !!f.querySelector('.pc-eff').textContent; });
  env.check(face && detail.indexOf(name) >= 0 && /Lasts/.test(detail), '15.1: tapping a card shows its full card face in the details box (' + detail.slice(0, 90) + ')');
  env.check(await g.run(() => document.querySelector('[data-test="perk-card"]').getAttribute('aria-pressed')) === 'true', 'the tapped card shows as selected');
  await checkCardShapes(env, g, 'phone perk hand (minis from the top)', '70x92');
  await sleep(700);
  const s1 = await g.status();
  env.check(s1.phase === 'running' && !s1.paused && !s1.screen && s1.simMs > s0.simMs, 'with the hand open the week keeps running (' + s0.simMs + ' -> ' + s1.simMs + ' ms)');
  await g.tap('perks-close');
  await g.waitFor(() => { const e = document.querySelector('[data-test="perk-sheet"]'); return !e || !e.offsetParent; }, [], 3000, 'perk hand closed');
  const s2 = await g.status();
  env.check(s2.phase === 'running' && !s2.paused, 'Close closes the hand; the week is still running');
  // Long-press an active tile: its details, and no Follow Up.
  const tile = await g.run(() => {
    const b = Array.from(document.querySelectorAll('[data-test="stage-ce"] [data-test="job-follow"]')).find((e) => e.offsetParent);
    const r = b.getBoundingClientRect();
    return { x: Math.round(r.left + r.width * 0.6), y: Math.round(r.top + r.height / 2), id: b.closest('[data-test="job"]').getAttribute('data-job') };
  });
  const n0 = await g.run(inputCount), p0 = (await g.run(pageProgress))[tile.id];
  await g.page.touchDown(tile.x, tile.y);
  await sleep(750);
  const tip = await g.run(() => { const t = document.querySelector('[data-test="tooltip"]'); return { shown: !t.hidden, text: t.textContent }; });
  await g.page.touchUp();
  await sleep(250);
  const n1 = await g.run(inputCount), p1 = (await g.run(pageProgress))[tile.id];
  env.check(tip.shown && tip.text.length > 10, 'a long press on a tile shows its details (' + tip.text.slice(0, 70) + ')');
  env.check(n1 === n0 + 1, 'the long press counts once, as it lands (Build 20), and not again when it is let go (inputs ' + n0 + ' -> ' + n1 + ')');
  env.check(!(await g.run(() => document.querySelector('[data-test="tooltip"]').hidden)), 'the details stay up after the finger lifts');
  await g.tap('stage-tab', 0);
  env.check(await g.run(() => document.querySelector('[data-test="tooltip"]').hidden), 'the next touch puts the details away');
  // A plain tap on the tile is a Follow Up.
  await g.page.tap(tile.x, tile.y);
  await sleep(150);
  env.check(await g.run(inputCount) === n1 + 1, 'a tap on a tile is one Follow Up');
  // Touch drag of a queued tile: only while paused; hold, then drag; the column scrolls near its edges.
  await g.tap('pause');
  await g.waitFor(() => window.idlePMState.paused, [], 3000, 'paused');
  if (await g.count('queue-deck', 'stage-ce')) await g.tap('queue-deck', 0, 'stage-ce');
  const q = await g.run(() => {
    const tiles = Array.from(document.querySelectorAll('[data-test="stage-ce"] [data-test="queue-job"]'));
    return tiles.map((t) => { const r = t.getBoundingClientRect(); return { id: t.getAttribute('data-job'), x: Math.round(r.left + r.width * 0.65), y: Math.round(r.top + r.height / 2), top: Math.round(r.top) }; });
  });
  env.check(q.length >= 2, 'the paused Capacity Engineering column shows queued tiles (' + q.length + ')');
  const queueIds = () => Array.from(document.querySelectorAll('[data-test="stage-ce"] [data-test="queue-job"]'), (t) => t.getAttribute('data-job'));
  const before = await g.run(queueIds);
  // Scroll the column so the last queued tile is in view, then hold it and drag it above the first queued tile.
  await g.run((id) => document.querySelector('[data-test="stage-ce"] [data-test="queue-job"][data-job="' + id + '"]').scrollIntoView({ block: 'center' }), before[before.length - 1]);
  const last = await g.run((id) => { const r = document.querySelector('[data-test="stage-ce"] [data-test="queue-job"][data-job="' + id + '"]').getBoundingClientRect(); return { x: Math.round(r.left + r.width * 0.65), y: Math.round(r.top + r.height / 2) }; }, before[before.length - 1]);
  const first = await g.run((id) => { const r = document.querySelector('[data-test="stage-ce"] [data-test="queue-job"][data-job="' + id + '"]').getBoundingClientRect(); return { y: Math.round(r.top + 4) }; }, before[0]);
  await g.run(() => { window.__ev = []; ['pointerdown','pointerup','pointercancel','pointermove','lostpointercapture','touchcancel'].forEach((t) => document.addEventListener(t, (e) => { const l = window.__ev[window.__ev.length - 1], k = t + ':' + (e.target.className || e.target.tagName); if (l && l.k === k) l.n++; else window.__ev.push({ k: k, n: 1, line: document.querySelector('.drop-line') && !document.querySelector('.drop-line').hidden }); }, true)); });
  await g.page.touchDown(last.x, last.y);
  await sleep(600); // the hold
  const lifted = await g.run(() => !!document.querySelector('.drag-ghost'));
  if (!lifted) env.note('DEBUG ' + JSON.stringify(last) + ' ' + JSON.stringify(await g.run(() => window.__ev)) + ' ' + JSON.stringify(await g.status()));
  for (let i = 1; i <= 8; i++) { await g.page.touchMove(last.x, last.y + (first.y - last.y) * i / 10); await sleep(30); }
  // Aim at the first queued tile where it is now (the column may have scrolled while the finger moved).
  const aim = await g.run((id) => Math.round(document.querySelector('[data-test="stage-ce"] [data-test="queue-job"][data-job="' + id + '"]').getBoundingClientRect().top + 4), before[0]);
  await g.page.touchMove(last.x, aim);
  await sleep(60);
  await g.page.touchUp();
  await sleep(250);
  const after = await g.run(queueIds);
  if (after[0] !== before[before.length - 1]) env.note('DEBUG ' + JSON.stringify(last) + JSON.stringify(first) + ' ' + JSON.stringify(await g.run(() => window.__ev)));
  env.check(lifted, 'holding a queued tile lifts it (the drag ghost shows)');
  env.check(after[0] === before[before.length - 1] && after.length === before.length, 'the held tile, dragged above the first queued tile, moved up the queue: ' + before.join(' ') + ' -> ' + after.join(' '));
  // Auto-scroll: holding a dragged tile near the column's top edge scrolls the column up.
  c = await g.run(pageOpenColumn);
  if (c.scrollMax > 20) {
    await g.run(() => { const t = Array.from(document.querySelectorAll('[data-test="board"] > [data-stage]')).find((x) => x.offsetParent).querySelector('.trough'); t.scrollTop = t.scrollHeight; });
    const qq = await g.run(() => { const t = Array.from(document.querySelectorAll('[data-test="stage-ce"] [data-test="queue-job"]')).filter((e) => e.getBoundingClientRect().bottom < innerHeight).pop(); const r = t.getBoundingClientRect(); return { x: Math.round(r.left + r.width * 0.65), y: Math.round(r.top + r.height / 2) }; });
    const top0 = (await g.run(pageOpenColumn)).scrollTop;
    await g.page.touchDown(qq.x, qq.y);
    await sleep(600);
    for (let i = 1; i <= 8; i++) { await g.page.touchMove(qq.x, qq.y + (c.top + 8 - qq.y) * i / 8); await sleep(30); }
    await sleep(500);
    const top1 = (await g.run(pageOpenColumn)).scrollTop;
    await g.page.touchUp();
    await sleep(200);
    env.check(top1 < top0, 'dragging near the column\'s top edge scrolls the column up (' + top0 + ' -> ' + top1 + ')');
  } else env.note('auto-scroll not checked: the open column does not scroll (' + JSON.stringify(c) + ')');
  // While running, holding a queued tile does not lift it.
  await g.tap('pause');
  await g.waitFor(() => !window.idlePMState.paused, [], 3000, 'running again');
  const rq = await g.run(() => { const t = document.querySelector('[data-test="stage-ce"] [data-test="queue-job"]'); if (!t) return null; t.scrollIntoView({ block: 'center' }); const r = t.getBoundingClientRect(); return { x: Math.round(r.left + r.width * 0.65), y: Math.round(r.top + r.height / 2) }; });
  if (rq) {
    await g.page.touchDown(rq.x, rq.y);
    await sleep(600);
    const ghost = await g.run(() => !!document.querySelector('.drag-ghost'));
    await g.page.touchUp();
    env.check(!ghost, 'while the week runs, holding a queued tile does not lift it');
  }
  if (env.browser.name === 'firefox') env.hand('native touch scrolling of the open column (headless Firefox does not scroll from synthetic touch; checked in Brave)');
  else {
    // Brave: a real vertical finger pan scrolls the open column (native scrolling), and is not a swipe.
    await g.tap('stage-tab', 0);
    await g.run(() => { const t = Array.from(document.querySelectorAll('[data-test="board"] > [data-stage]')).find((x) => x.offsetParent).querySelector('.trough'); t.scrollTop = 0; });
    c = await g.run(pageOpenColumn);
    if (c.scrollMax > 20) {
      await g.swipe(c.x, c.y + 120, c.x, c.y - 120, 12);
      await sleep(300);
      const c2 = await g.run(pageOpenColumn);
      env.check(c2.scrollTop > 0 && c2.stage === 'ce', 'a vertical finger pan scrolls the open column (scrollTop ' + c2.scrollTop + ') and stays on its stage');
    }
  }
  await fitEdges(env, g, size);
};
flows['phone-board'].timeout = 200000;

// Phone popups: they fit 390 x 844 with no scrolling; tap selects, the primary confirms; a double tap never takes a card.
// ---------- popup guard and no double-click-to-take (18.1) ----------
// Every press is logged in the page with whether the guard was on, so a slow machine cannot pass a check by missing it.
function pageGuardLog() {
  window.__presses = [];
  window.addEventListener('pointerdown', () => { const d = document.querySelector('[data-test="dialog"]'); window.__presses.push(d.hasAttribute('data-test-guard') ? 'guard' : d.hasAttribute('data-test-screen') ? 'open' : 'board'); }, true);
}
function pageGuardState() {
  const d = document.querySelector('[data-test="dialog"]'), s = window.idlePMState, p = window.__presses.splice(0);
  return { screen: d.getAttribute('data-test-screen'), checked: Array.from(d.querySelectorAll('[data-choice]'), (e) => e.getAttribute('aria-checked') === 'true'),
    phase: s.phase, issue: !!s.issue, log: s.issueLog.length, equipped: s.equipped.length, week: s.week, presses: p.join() };
}
async function guardFlow(env, w, h) {
  const touch = !!w, g = await env.game(), at = w ? ' @' + w : '';
  if (w) await g.page.viewport(w, h, true);
  const point = async (hook, i) => { const p = await g.run(pagePoint, hook, i || 0, null); if (p.error) throw new Error(p.error); return { x: p.x, y: p.y }; };
  const look = async () => { await sleep(150); return g.run(pageGuardState); };
  const none = (r) => r.checked.every((x) => !x);
  const press = (hook, i) => (touch ? g.tap(hook, i, 'dialog') : g.click(hook, i, 'dialog'));
  await g.goto('seed=4&week=3&issueChance=1');
  await g.run(pageGuardLog);
  await g.waitScreen('opening');
  await g.choose('opening-pick', 0, 'opening-take');
  await g.waitNoScreen();

  // The issue: a press on the board held until the popup is open and past its guard does nothing when released.
  await g.click('main-action');
  await g.speed('slow');
  const mid = { x: Math.round((w || 1440) / 2), y: Math.round((h || 900) / 2) };
  await g.run(() => window.__presses.splice(0));
  if (touch) await g.page.touchDown(mid.x, mid.y); else await g.page.down(mid.x, mid.y);
  await g.waitScreen('issue', 60000);
  await sleep(200);
  if (touch) await g.page.touchUp(); else await g.page.up();
  let r = await look();
  env.check(r.screen === 'issue' && r.presses === 'board' && none(r) && r.issue, 'a press begun on the board and released in the open issue does nothing' + at + ' (' + JSON.stringify(r) + ')');
  // A double click or tap on Risky, then Safe: only selected, not taken.
  for (const [i, hook] of [[1, 'issue-risky'], [0, 'issue-safe']]) {
    const log = r.log, p = await point(hook);
    await g.settled();
    if (touch) await g.page.doubleTap(p.x, p.y); else await g.page.doubleClick(p.x, p.y);
    r = await look();
    env.check(r.screen === 'issue' && r.issue && r.log === log && r.checked[i] && !r.checked[1 - i], 'a double ' + (touch ? 'tap' : 'click') + ' on ' + hook + ' only selects it' + at);
  }
  // Confirm, then a quick press where Continue comes up: the result stays. After the guard it closes.
  const conf = await point('issue-confirm');
  await g.page.chain([conf, { pause: 80 }, conf], touch);
  r = await look();
  env.check(r.screen === 'issue-result' && r.presses === 'open,guard', 'a second quick press on Confirm does not press Continue on the result' + at + ' (' + r.presses + ', ' + r.screen + ')');
  await g.waitScreen('issue-result');
  await press('issue-result-continue');
  env.check((await look()).screen !== 'issue-result', 'Continue works after the guard' + at);

  // The draft, opened again from the board: its cards' places are known, so the presses can be timed.
  await g.playUntil(() => window.idlePMState.phase === 'draft', [], { timeout: 60000, label: 'the draft' });
  await g.waitScreen('draft');
  await g.settled();
  const card = await point('draft-pick', 0);
  await press('report-minimize');
  await g.waitNoScreen();
  const open = await point('main-action');
  await g.run(() => window.__presses.splice(0));
  const equipped = (await g.run(pageGuardState)).equipped;
  await g.page.chain([open, { pause: 60 }, card, { pause: 30 }, card], touch);
  r = await look();
  env.check(r.screen === 'draft' && r.presses === 'board,guard,guard' && none(r) && r.equipped === equipped, 'two quick presses on a card as the draft opens select nothing' + at + ' (' + r.presses + ')');
  await press('report-minimize'); await g.waitNoScreen(); await g.run(() => window.__presses.splice(0));
  await g.page.chain([open, { pause: 60 }, Object.assign({ hold: 700 }, card)], touch);
  r = await look();
  env.check(r.screen === 'draft' && r.presses === 'board,guard' && none(r), 'a press begun in the guard and released after it does nothing' + at + ' (' + r.presses + ')');
  if (touch) await g.page.tap(card.x, card.y); else await g.page.click(card.x, card.y);
  r = await look();
  env.check(r.presses === 'open' && r.checked[0] && r.phase === 'draft', 'the same press after the guard selects the card' + at);
  if (touch) await g.page.doubleTap(card.x, card.y); else await g.page.doubleClick(card.x, card.y);
  r = await look();
  env.check(r.screen === 'draft' && r.checked[0] && r.phase === 'draft' && r.equipped === equipped, 'a double ' + (touch ? 'tap' : 'click') + ' on a draft card only selects it' + at);

  // Enter and Space (script key events: headless Firefox gives the page no focus), the popup opened in the same task.
  await press('report-minimize'); await g.waitNoScreen();
  const keys = await g.run(async () => {
    const d = document.querySelector('[data-test="dialog"]'), wait = (ms) => new Promise((f) => setTimeout(f, ms));
    const key = (el, k, rep) => { const ev = new KeyboardEvent('keydown', { key: k, repeat: !!rep, bubbles: true, cancelable: true }); el.dispatchEvent(ev); return ev.defaultPrevented; };
    const up = (el, k) => el.dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true, cancelable: true }));
    const picked = () => Array.from(d.querySelectorAll('[data-choice]')).some((e) => e.getAttribute('aria-checked') === 'true');
    const act = document.querySelector('[data-test="main-action"]'), out = {};
    key(act, 'Enter'); act.click();
    const c = d.querySelector('[data-choice]');
    out.on = d.hasAttribute('data-test-guard'); out.screen = d.getAttribute('data-test-screen');
    out.held = key(c, 'Enter', true); out.space = key(c, ' '); up(c, ' ');
    out.early = picked();
    await wait(550);
    out.off = !d.hasAttribute('data-test-guard');
    key(c, 'Enter', true); out.heldLate = picked(); up(c, 'Enter');
    key(c, 'Enter'); up(c, 'Enter'); out.after = picked();
    return out;
  });
  env.check(keys.on && keys.screen === 'draft' && keys.space && !keys.early && keys.off && !keys.heldLate && keys.after, 'Enter and Space do nothing in the guard, a held Enter not even after it; a new Enter selects' + at + ' (' + JSON.stringify(keys) + ')');
  await press('draft-take');
  env.check((await look()).equipped === equipped + 1, 'the primary takes the card' + at);
}
flows['popup-guard'] = (env) => guardFlow(env);
[[320, 640], [375, 667], [390, 844], [412, 915]].forEach(([w, h]) => { flows['phone-popup-guard-' + w] = (env) => guardFlow(env, w, h); });

flows['phone-popups'] = async function (env) {
  // 17.0 step 6: fixed cards: the opening deals these three (Design Fast Track, short text, alone on its row).
  const g = await phoneGame(env, 'seed=4&week=4&issueChance=1&offer=boring-machine,overbuilt-node,design-fast-track');
  await g.waitScreen('opening'); // waitScreen checks the phone frame (366 x 820) and that nothing scrolls
  // A double tap on a card selects it and takes nothing.
  await g.doubleTap('opening-pick', 1, 'dialog');
  await sleep(300);
  let o = await g.run(() => ({ screen: document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen'), eq: window.idlePMState.equipped.length,
    sel: Array.from(document.querySelectorAll('[data-test="opening-pick"]'), (c) => c.getAttribute('aria-checked')).join() }));
  env.check(o.screen === 'opening' && o.eq === 0 && o.sel === 'false,true,false', 'a double tap selects the card and takes nothing (' + JSON.stringify(o) + ')');
  // 15.1: the starting perks are full card faces in two columns (the odd third centred), each leaning; a tap selects one
  // and straightens it; the primary confirms. No details box: the face holds the whole text.
  await g.tap('opening-pick', 0, 'dialog');
  await sleep(250);
  const op = await g.run(() => { const c = document.querySelector('[data-test="opening-pick"]'), E = window.IdlePM.engine, d = E.describeCard(window.idlePMState, { familyId: c.getAttribute('data-perk-face'), rarity: c.getAttribute('data-rarity') || null });
    return { whole: c.querySelector('.pc-eff').textContent === d.effect && c.querySelector('.pc-name').textContent.replace(/\u00AD/g, '') === d.name, lasts: /Lasts/.test(c.textContent), box: !!document.querySelector('[data-test="choice-detail"]') }; });
  env.check(op.whole && op.lasts && !op.box, 'a tap selects the card; its face holds the whole text, and there is no details box (' + JSON.stringify(op) + ')');
  await checkCardShapes(env, g, 'phone starting perk (two columns, leaning, the selected one straight)');
  const st = await g.run(pageSelectedTab);
  env.check(st.tab && st.tab.seen && st.spill.length === 0, 'the Selected tab shows in full below the card (' + JSON.stringify(st.tab) + ')');
  env.check(await g.run(() => window.idlePMState.equipped.length) === 0, 'the tap alone takes nothing');
  await g.tap('opening-take');
  await g.waitFor(() => window.idlePMState.phase === 'ready' && window.idlePMState.equipped.length === 1, [], 5000, 'perk taken by the primary');
  env.check(true, 'the primary confirms the selected card');
  await g.tap('main-action');
  await g.phoneSpeed('fast');
  // The issue popup: Safe / Risky cards, no scrolling, tap then confirm.
  await g.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="issue"]'), [], { stopAtIssue: true, label: 'an issue' });
  await g.doubleTap('issue-risky', 0, 'dialog');
  await sleep(200);
  env.check(!!(await g.status()).issue && await g.run(() => document.querySelector('[data-test="issue-risky"]').getAttribute('aria-checked')) === 'true', 'a double tap on Risky only selects it; the issue stays open');
  const rows = await g.run(pageIssueRows);
  env.check(!rows.problems.length && /%/.test(rows.text), 'the issue cards are full-width rows (' + rows.order + ') with their outcomes in full; the details box is not needed (' + (rows.problems.join('; ') || 'ok') + ')');
  await g.tap('issue-safe', 0, 'dialog');
  await g.tap('issue-confirm');
  await g.waitFor(() => !window.idlePMState.issue, [], 3000, 'issue resolved');
  await g.skipResult(true);
  // The draft: short labels on a phone, the cards in two columns (15.1); then Upgrade and Replace.
  await g.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]'), [], { label: 'the week report' });
  const labels = await g.run(() => ({ skip: (document.querySelector('[data-test="draft-skip"]') || {}).textContent || null, reroll: document.querySelector('[data-test="draft-reroll"]').textContent,
    row: new Set(Array.from(document.querySelectorAll('[data-test="draft-pick"]'), (c) => c.offsetTop)).size }));
  env.check(labels.reroll === 'Reroll · 1' && labels.row === 2, 'the draft uses the short phone labels and its three cards sit in two rows (' + JSON.stringify(labels) + ')');
  await checkCardShapes(env, g, 'phone draft');
  await g.run(() => {
    const s = window.idlePMState, E = window.IdlePM.engine;
    s.tokens = 3;
    const used = new Set(s.equipped.map((c) => c.familyId).concat(s.draft.offered.map((c) => c.familyId)));
    const fams = s.config.cardFamilies.filter((f) => f.kind === 'year' && !used.has(f.id));
    ['B', 'A', 'C', 'S', 'B'].slice(0, s.config.maxPermanentPerks - s.equipped.length).forEach((r, i) => s.equipped.push({ familyId: fams[i * 3].id, rarity: r }));
    if (E.describeCard(s, s.draft.offered[0]).duration !== 'Permanent perk') s.draft.offered[0] = { familyId: fams[1].id, rarity: 'A' };
  });
  env.note('Upgrade and Replace use six perks and 3 tokens granted through window.idlePMState (fixture)');
  await g.tap('report-minimize');
  await g.waitNoScreen();
  await g.tap('main-action');
  await g.waitScreen('draft');
  env.check(/^Upgrade · \d$/.test(await g.text('draft-upgrade')) && await g.text('draft-skip') === 'Skip', 'with a full hand: Skip and Upgrade · n (short labels)');
  await g.tap('report-equipped');
  await g.noScroll();
  await checkCardShapes(env, g, 'phone Equipped tab (two columns of faces)');
  await g.tap('report-back');
  await g.tap('draft-upgrade');
  await g.waitScreen('upgrade');
  await g.tap('upgrade-select', 1, 'dialog');
  env.check(/After/.test(await g.text('choice-detail')), 'Upgrade: the details box shows the perk now and after the upgrade');
  await checkCardShapes(env, g, 'phone Upgrade');
  env.check(await g.run(() => { const c = Array.from(document.querySelectorAll('[data-test="upgrade-select"]')); return new Set(c.map((x) => x.offsetTop)).size === 3 && c.filter((x) => x.offsetTop === c[0].offsetTop).length === 2; }),
    'phone Upgrade: the six faces sit in three rows of two');
  await g.noScroll();
  await g.tap('dialog-back');
  await g.waitScreen('draft');
  await g.doubleTap('draft-pick', 0, 'dialog');
  await sleep(200);
  env.check((await g.status()).screen === 'draft', 'a double tap on a draft card does not take it');
  await g.tap('draft-take');
  await g.waitScreen('replace');
  await g.tap('replace-pick', 2, 'dialog');
  await g.noScroll();
  await sleep(200);
  await checkCardShapes(env, g, 'phone Replace');
  await g.tap('replace-confirm');
  await g.waitScreen('week-ready');
  await checkCardShapes(env, g, 'phone week ready');
  env.check(await g.run(() => { const c = Array.from(document.querySelectorAll('[data-test="brief-hand-card"]')); return c.length === 6 && new Set(c.map((x) => x.offsetTop)).size === 3; }),
    'phone week ready: the six equipped faces in three rows of two');
  await g.tap('report-start');
  await g.waitNoScreen();
  env.check((await g.status()).phase === 'running', 'the next week starts from the phone briefing');
};
flows['phone-popups'].timeout = 150000;

// ---------- phone fit: true mobile emulation ----------
// A real phone lays a page that is wider than its screen out wider still (iOS WebKit), and past 600px the phone layout gives
// way to the narrow board: the Build 11 iPhone bug. So at these phone sizes, with true mobile emulation (Brave: the page's
// viewport meta, device pixel ratio 3, touch; Firefox: the size and DPR 3 in its own instance with a coarse main pointer,
// see bidi.js mobileViewport and run.js touchGame), the phone layout must show and nothing may reach past the screen's
// sides, in every state. IdlePM.viewport.measure (src/viewport.js) is the same check the ?debug=viewport readout shows.
// TOUCH_PORTRAIT_SIZES: upright touch screens wider than 600px, where the touch-portrait rule turns the phone layout on (an
// Android phone whose display-size setting lays pages out 612px wide; a small tablet held upright).
const PHONE_SIZES = [[360, 800], [375, 667], [390, 844], [430, 932]];
const TOUCH_PORTRAIT_SIZES = [[612, 1300], [744, 1133]];
const FIT_SIZES = PHONE_SIZES.concat(TOUCH_PORTRAIT_SIZES);
async function mobileGame(env, size, query) {
  const g = await env.touchGame();
  await g.page.mobileViewport(size[0], size[1]);
  await g.goto(query);
  return g;
}
async function fitCheck(env, g, size, what) {
  await sleep(200);
  const m = await g.run(() => window.IdlePM.viewport.measure());
  const at = size.join('x') + ' ' + what, rule = size[0] <= 600 ? 'width' : 'touch-portrait';
  env.check(m.phone && m.phoneRule === rule && m.innerWidth === size[0] && m.clientWidth === size[0] && m.pageWidth <= size[0],
    at + ': phone layout (by ' + rule + ') at the screen width (innerWidth ' + m.innerWidth + ', clientWidth ' + m.clientWidth + ', visualViewport ' + m.visualWidth + ', page ' + m.pageWidth + ', phone ' + m.phone + ' by ' + m.phoneRule + ', pointer ' + m.pointer + ')');
  env.check(!m.wide.length, at + ': nothing past the screen\'s sides, found ' + m.wide.join(', '));
}
// The rest of a size's fit checks, from the running board: long-press details, Follow Up floats and a dragged queued tile at the
// screen's right edge, then the Menu and every Stats tab. Used by phone-board (390x844) and phone-fit-board (the other sizes).
async function fitEdges(env, g, size) {
  await g.tap('stage-tab', 0);
  // Near the right edge: long-press details, Follow Up floats, a dragged queued tile pulled sideways.
  const edge = await g.run(() => { const b = Array.from(document.querySelectorAll('[data-test="job-follow"]')).filter((e) => e.offsetParent).pop(); const r = b.getBoundingClientRect(); return { x: Math.round(r.right - 6), y: Math.round(r.top + r.height / 2) }; });
  await g.page.touchDown(edge.x, edge.y); await sleep(700);
  await fitCheck(env, g, size, 'long-press details');
  await g.page.touchUp(); await g.tap('stage-tab', 0);
  for (let i = 0; i < 10; i++) { await g.page.tap(edge.x, edge.y); await sleep(30); }
  await fitCheck(env, g, size, 'Follow Up floats at the edge');
  await g.tap('pause');
  await g.waitFor(() => window.idlePMState.paused, [], 3000, 'paused');
  if (await g.count('queue-deck', 'stage-ce') && !(await g.run(() => !!document.querySelector('[data-test="stage-ce"] [data-queue-toggle][aria-expanded="true"]')))) await g.tap('queue-deck', 0, 'stage-ce');
  const q = await g.run(() => { const t = Array.from(document.querySelectorAll('[data-test="stage-ce"] [data-test="queue-job"]')).pop(); t.scrollIntoView({ block: 'center' }); const r = t.getBoundingClientRect(); return { x: Math.round(r.right - 10), y: Math.round(r.top + r.height / 2) }; });
  await g.page.touchDown(q.x, q.y); await sleep(600);
  for (let i = 1; i <= 5; i++) { await g.page.touchMove(Math.min(q.x + i * 8, size[0] - 2), q.y - i * 10); await sleep(40); } // to the screen's edge (Firefox refuses a move outside it)
  env.check(await g.run(() => !!document.querySelector('.drag-ghost')), size.join('x') + ': the held queued tile lifted');
  await fitCheck(env, g, size, 'dragging a tile pulled to the right');
  await g.page.touchUp(); await sleep(200);
  await g.tap('menu-button'); await sleep(300); await fitCheck(env, g, size, 'Menu');
  await g.tap('menu-close'); await g.waitNoScreen();
  await openStats(g, true); await sleep(300);
  const tabs = await g.run(() => document.querySelectorAll('#dialog [role="tab"]').length);
  await fitCheck(env, g, size, 'Stats');
  for (let i = 1; i < tabs; i++) { await g.run((n) => document.querySelectorAll('#dialog [role="tab"]')[n].click(), i); await fitCheck(env, g, size, 'Stats tab ' + (i + 1)); }
}
flows['phone-fit-board'] = async function (env) {
  for (const size of FIT_SIZES.filter((x) => x[0] !== 390)) { // 390x844: phone-board makes these checks
    const g = await mobileGame(env, size, 'seed=4&week=600&issueChance=0');
    await g.waitScreen('opening');
    await fitCheck(env, g, size, 'at load (starting perk)');
    await g.tap('opening-pick', 0, 'dialog');
    await fitCheck(env, g, size, 'starting perk selected');
    await g.tap('opening-take');
    await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
    await fitCheck(env, g, size, 'board');
    await g.tap('main-action');
    for (let i = 0; i < 6; i++) { await g.tap('stage-tab', i); await fitCheck(env, g, size, 'board, stage tab ' + (i + 1)); }
    await g.tap('stage-tab', 0);
    await g.tap('notes-toggle'); await fitCheck(env, g, size, 'notes open'); await g.tap('notes-toggle');
    await g.tap('perks-button');
    await g.waitFor(() => { const e = document.querySelector('[data-test="perk-sheet"]'); return !!(e && e.offsetParent); }, [], 3000, 'perk hand open');
    await fitCheck(env, g, size, 'perk hand');
    await g.tap('perk-card', 0, 'perk-sheet'); await fitCheck(env, g, size, 'perk hand, card details');
    await g.tap('perks-close');
    await fitEdges(env, g, size);
  }
  if (env.browser.name === 'firefox') env.note('Firefox: size, DPR 3 and a coarse main pointer (prefs); it does not apply the viewport meta headless (Brave does)');
};
flows['phone-fit-board'].timeout = 360000;

// Six equipped perks and three tokens (for Upgrade and Replace), and a permanent perk first in the draft.
function pageFullHand() {
  const s = window.idlePMState, E = window.IdlePM.engine;
  s.tokens = 3;
  const used = new Set(s.equipped.map((c) => c.familyId).concat(s.draft.offered.map((c) => c.familyId)));
  const fams = s.config.cardFamilies.filter((f) => f.kind === 'year' && !used.has(f.id));
  ['B', 'A', 'C', 'S', 'B'].slice(0, s.config.maxPermanentPerks - s.equipped.length).forEach((r, i) => s.equipped.push({ familyId: fams[i * 3].id, rarity: r }));
  if (E.describeCard(s, s.draft.offered[0]).duration !== 'Permanent perk') s.draft.offered[0] = { familyId: fams[1].id, rarity: 'A' };
}
flows['phone-fit-popups'] = async function (env) {
  for (const size of FIT_SIZES) {
    const g = await mobileGame(env, size, 'seed=4&week=4&issueChance=1');
    await g.waitScreen('opening');
    await g.tap('opening-pick', 0, 'dialog'); await g.tap('opening-take');
    await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
    await g.tap('main-action'); await g.phoneSpeed('fast');
    await g.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="issue"]'), [], { stopAtIssue: true, label: 'an issue' });
    await fitCheck(env, g, size, 'issue');
    await g.tap('issue-risky', 0, 'dialog'); await fitCheck(env, g, size, 'issue, Risky selected');
    await g.tap('issue-safe', 0, 'dialog'); await g.tap('issue-confirm');
    await g.waitFor(() => !window.idlePMState.issue, [], 3000, 'issue resolved');
    await g.waitScreen('issue-result'); await fitCheck(env, g, size, 'issue result popup');
    await g.skipResult(true);
    await fitCheck(env, g, size, 'issue result');
    await g.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]'), [], { label: 'the week report' });
    for (let i = 0; i < 3; i++) { await g.tap('draft-pick', i, 'dialog'); await fitCheck(env, g, size, 'draft, card ' + (i + 1)); }
    await g.tap('report-equipped'); await fitCheck(env, g, size, 'report, Equipped'); await g.tap('report-back');
    await g.tap('report-settlement'); await fitCheck(env, g, size, 'report, Settlement'); await g.tap('report-back');
    await g.run(pageFullHand);
    await g.tap('report-minimize'); await g.waitNoScreen();
    await g.tap('main-action'); await g.waitScreen('draft');
    await g.tap('draft-upgrade'); await g.waitScreen('upgrade');
    for (let i = 0; i < await g.count('upgrade-select', 'dialog'); i++) { await g.tap('upgrade-select', i, 'dialog'); await fitCheck(env, g, size, 'upgrade, perk ' + (i + 1)); }
    await g.tap('dialog-back'); await g.waitScreen('draft');
    await g.tap('draft-pick', 0, 'dialog'); await g.tap('draft-take'); await g.waitScreen('replace');
    for (let i = 0; i < 6; i++) { await g.tap('replace-pick', i, 'dialog'); await fitCheck(env, g, size, 'replace, perk ' + (i + 1)); }
    await g.tap('replace-confirm'); await g.waitScreen('week-ready');
    await fitCheck(env, g, size, 'week ready');
  }
  env.note('Upgrade and Replace use six perks and 3 tokens granted through window.idlePMState (fixture)');
};
flows['phone-fit-popups'].timeout = 450000;

// The details box under the choice cards: for the longest perk texts and the longest issue options in the game, every line
// is on screen, inside the box and above the action bar, with no scrolling (the box's scroll is a last resort for screens
// shorter than these), at every phone size. Texts are swapped into a real card of the open popup and the card tapped.
function pageDetailLines() {
  const box = document.querySelector('[data-test="choice-detail"]'), bar = document.querySelector('[data-test="action-bar"]');
  const body = box.querySelector('.cd-body'), b = body.getBoundingClientRect(), a = bar.getBoundingClientRect();
  const limit = Math.min(a.top, innerHeight, b.bottom);
  let lines = 0;
  const cut = [];
  const w = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (!n.textContent.trim()) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    // A glyph box can overhang its line box by a pixel or two (the font's ascent and descent): 3px is allowed for that.
    for (const q of r.getClientRects()) { if (!q.width) continue; lines++; if (q.bottom > limit + 3 || q.top < b.top - 3) cut.push(n.textContent.trim().slice(0, 30) + ' (' + Math.round(q.top - b.top) + '/' + Math.round(q.bottom - limit) + 'px)'); }
  }
  return { lines: lines, cut: cut, fit: box.dataset.detailFit, text: body.textContent, boxBottom: Math.round(box.getBoundingClientRect().bottom), barTop: Math.round(a.top) };
}
// The perks with the most details text (name, effect, Trigger, Lasts; Upgrade: the effect now and after), longest first.
function pageLongestPerks(n, upgrade) {
  const s = window.idlePMState, E = window.IdlePM.engine, all = [];
  s.config.cardFamilies.forEach((f) => (f.kind === 'fiscal' ? [null] : E.RARITIES).forEach((r) => {
    if (upgrade && !E.nextRarity(r)) return;
    const c = { familyId: f.id, rarity: r }, d = E.describeCard(s, c);
    const len = d.name.length + d.effect.length + d.trigger.length + (upgrade ? E.describeCard(s, { familyId: f.id, rarity: E.nextRarity(r) }).effect.length : 0);
    all.push({ c: c, len: len, name: d.name });
  }));
  return all.sort((x, y) => y.len - x.len).slice(0, n);
}
function pageLoadPerk(c) {
  const card = document.querySelector('#dialog [data-perk-face][data-choice]');
  card.dataset.perkFace = c.familyId;
  if (c.rarity) card.dataset.rarity = c.rarity; else delete card.dataset.rarity;
  card.dataset.choice = card.dataset.choice; // unchanged: the tap below selects it and the box is redrawn from these attributes
}
// 15.1: the card faces show their whole text (no details box on the perk choices). The longest names and descriptions are
// written into the open popup's real faces (through the engine's own text), then every face is measured.
function pageLoadFaces(list) {
  const s = window.idlePMState, E = window.IdlePM.engine;
  const faces = Array.from(document.querySelectorAll('#dialog .pcard[data-perk-face]')).filter((f) => f.offsetParent && !f.closest('.tab-sizer'));
  // 17.0: the name drawn as the game draws it: its hyphenation points (FB.nameBreaks), kept only in a word that cannot
  // fit on a line by itself at this face's size (FB.fitNameBreaks), so a long word ("Knowledge") may break as it does in play.
  const FB = window.IdlePM.feedback, probe = document.createElement('span');
  probe.style.cssText = 'position:fixed;left:-9999px;top:0;visibility:hidden;white-space:pre';
  document.body.appendChild(probe);
  faces.forEach((f, i) => { const it = list[i % list.length], d = E.describeCard(s, it.c), el = f.querySelector('.pc-name');
    el.textContent = d.name; delete el.dataset.nameSrc;
    const cs = getComputedStyle(el), room = parseFloat(cs.width);
    ['fontFamily', 'fontSize', 'fontWeight', 'letterSpacing'].forEach((k) => { probe.style[k] = cs[k]; });
    el.textContent = FB.fitNameBreaks(FB.nameBreaks(d.name), (w) => { probe.textContent = w; return probe.getBoundingClientRect().width <= room + 0.25; });
    f.querySelector('.pc-eff').textContent = d.effect; });
  probe.remove();
  return faces.length;
}
// Every issue option in the game (each template, and its fallback options), through the engine's own text, longest first.
function pageLongestIssueOptions(n) {
  const s = window.idlePMState, E = window.IdlePM.engine, job = s.jobs.find((j) => j.id === s.issue.jobId), all = [];
  s.config.issues.templates.forEach((tpl) => [false, true].forEach((alt) => {
    if (alt && !tpl.options.some((o) => o.fallback)) return;
    const t = alt ? Object.assign({}, tpl, { options: tpl.options.map((o) => o.fallback ? Object.assign({ kind: o.kind }, o.fallback) : o) }) : tpl;
    E.buildIssue(s, t, job).options.forEach((o) => {
      const pct = Math.round((o.chance || 1) * 100);
      const full = o.kind === 'risky' ? [pct + '% ' + o.success.label + ': ' + o.success.consequences.join(' '), (100 - pct) + '% ' + o.failure.label + ': ' + o.failure.consequences.join(' ')]
        : ['100%: ' + o.consequences.join(' ')];
      all.push({ kind: o.kind, title: o.label, full: full.join('|'), len: o.label.length + full.join(' ').length, id: tpl.id + (alt ? ' (fallback)' : '') });
    });
  }));
  return all.sort((x, y) => y.len - x.len).slice(0, n);
}
// Since Build 15.0 the phone issue rows carry their own text: the option's title and outcome lines go into the row itself.
function pageLoadIssue(o) {
  const card = document.querySelector('#dialog [data-test="issue-' + o.kind + '"]');
  card.dataset.fullTitle = o.title; card.dataset.full = o.full;
  card.querySelector('.otitle').textContent = o.title;
  const texts = card.querySelectorAll('.otext');
  o.full.split('|').forEach((l, i) => { if (texts[i]) texts[i].textContent = l.replace(/^\d+%:? /, ''); });
}
flows['phone-details'] = async function (env) {
  const tapFirst = async (g) => { await g.run(() => { document.querySelector('[data-test="dialog"] .choices > [data-choice], [data-test="dialog"] .choices [data-choice]').click(); }); };
  // The faces (opening, draft, Replace): the longest texts written into them, then every face measured (whole text, at
  // least 13:17, within the screen's sides) and the popup checked (it may scroll up and down past the screen's height).
  const faces = async (g, size, screen, items) => {
    const n = await g.run(pageLoadFaces, items);
    await sleep(100);
    const r = await g.run(pageCardShapes);
    const side = await g.run(() => Array.from(document.querySelectorAll('#dialog .pcard[data-perk-face]')).filter((f) => f.offsetParent && !f.closest('.tab-sizer'))
      .filter((f) => { const q = f.getBoundingClientRect(); return q.left < -1 || q.right > innerWidth + 1; }).length);
    env.check(n > 0 && !r.bad.length && !side && r.nameSizes.length === 1, size.join('x') + ' ' + screen + ', the longest texts on ' + n + ' faces: every name and description shows whole, inside the screen' +
      (r.bad.length ? '; off: ' + r.bad.join(', ') : '') + (side ? '; ' + side + ' past a side' : '') + ' (names at ' + r.nameSizes.join(', ') + ')');
    await g.noScroll();
  };
  const sweep = async (g, size, screen, items, load, label) => {
    for (const it of items) {
      await g.run(load, it.c || it);
      if (screen === 'issue') {
        await g.run((k) => document.querySelector('#dialog [data-test="issue-' + k + '"]').click(), it.kind);
        const r = await g.run(pageIssueRows), what = size.join('x') + ' issue, ' + label(it);
        env.check(!r.problems.length && r.text.indexOf(it.title) >= 0, what + ': the row shows its whole text (' + (r.problems.join('; ') || (r.scrolls ? 'the body scrolls' : 'no scrolling')) + ')');
        continue;
      }
      await tapFirst(g);
      const r = await g.run(pageDetailLines);
      const what = size.join('x') + ' ' + screen + ', ' + label(it);
      env.check(!r.cut.length && r.fit !== 'scroll' && r.boxBottom <= r.barTop, what + ': every line of the details box shows above the action bar (' + r.lines + ' lines, ' + r.fit + (r.cut.length ? '; cut: ' + r.cut.join(', ') : '') + ')');
      env.check(r.text.indexOf(it.name || it.title) >= 0 && (/Trigger/.test(r.text) || screen === 'issue'), what + ': the box shows this text, with its Trigger line for a perk');
    }
    await g.noScroll();
  };
  const perkLabel = (it) => it.name + ' ' + (it.c.rarity || 'FC');
  for (const size of FIT_SIZES) {
    const g = await mobileGame(env, size, 'seed=4&week=4&issueChance=1');
    await g.waitScreen('opening');
    const longest = await g.run(pageLongestPerks, 6, false), longestUp = await g.run(pageLongestPerks, 6, true);
    await faces(g, size, 'opening', longest);
    await g.tap('opening-pick', 0, 'dialog'); await g.tap('opening-take');
    await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
    await g.tap('main-action'); await g.phoneSpeed('fast');
    await g.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="issue"]'), [], { stopAtIssue: true, label: 'an issue' });
    const options = await g.run(pageLongestIssueOptions, 6);
    await sweep(g, size, 'issue', options, pageLoadIssue, (o) => o.id + ' ' + o.kind);
    await g.tap('issue-safe', 0, 'dialog'); await g.tap('issue-confirm');
    await g.waitFor(() => !window.idlePMState.issue, [], 3000, 'issue resolved');
    await g.skipResult(true);
    await g.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]'), [], { label: 'the week report' });
    await g.run(pageFullHand);
    await g.tap('report-minimize'); await g.waitNoScreen();
    await g.tap('main-action'); await g.waitScreen('draft');
    await faces(g, size, 'draft', longest);
    await g.tap('draft-upgrade'); await g.waitScreen('upgrade');
    await sweep(g, size, 'upgrade', longestUp, pageLoadPerk, perkLabel);
    await g.tap('dialog-back'); await g.waitScreen('draft');
    await g.tap('draft-pick', 0, 'dialog'); await g.tap('draft-take'); await g.waitScreen('replace');
    await faces(g, size, 'replace', longest);
  }
  env.note('the longest texts are written into the real faces of the open popup (Upgrade: swapped into a card\'s data attributes, then the card tapped)');
};
flows['phone-details'].timeout = 450000;

// The phone layout's two rules (src/viewport.js PHONE_RULES): 600px or less, or an upright touch screen up to 760px. A touch
// screen held sideways and a mouse at any width keep the board for their width (six columns; geometry compared with main
// by hand, see README). Turning a touch screen switches layout cleanly: the open stage, an open popup (and its selected
// card) and the perk sheet survive portrait -> landscape -> portrait.
function pageLayout() {
  const m = window.IdlePM.viewport.measure(), vis = (e) => !!(e && e.getClientRects().length && e.getBoundingClientRect().width);
  const d = document.querySelector('[data-test="dialog"]'), on = document.querySelector('.stab.on');
  return {
    phone: m.phone, rule: m.phoneRule, pointer: m.pointer, orientation: m.orientation, w: innerWidth, h: innerHeight,
    tabs: vis(document.querySelector('.stage-tabs')), cols: Array.from(document.querySelectorAll('#board .col')).filter(vis).length,
    stage: on ? on.dataset.stage : null,
    sheet: document.querySelector('#perks').hasAttribute('data-open') && vis(document.querySelector('[data-test="perk-sheet"]')),
    hand: vis(document.querySelector('#perks .hand')),
    screen: d && !document.querySelector('#overlay').hidden ? d.getAttribute('data-test-screen') : null,
    selected: d ? (d.querySelector('[aria-checked="true"][data-choice]') || { dataset: {} }).dataset.choice || null : null,
    escaping: m.escaping
  };
}
// The phone top row at portrait touch widths (320 to 612), with a 999,999 bonus bank and a five-figure month: the clock
// block's three lines (month; week; day and status) stay inside the block and clear of Stats, in every status the clock can
// show (not started, running, PAUSED, Friday close, paused at the close; the ISSUE tag is shorter than PAUSED and takes the
// same wordings, and a made-up issue would break the issue popup, so it is not set here). The Bonus counter sits in the score
// panel's number row beside the raw total and the month's bonus, none overlapping; the title block's cells and the main
// button keep their text inside. Wordings may shorten on the narrowest screens (the full one is then the title).
flows['phone-title-fit'] = async function (env) {
  const CASES = [['not started', 'ready', false, null, 0], ['running', 'running', false, null, 0.5], ['PAUSED', 'running', true, null, 0.62],
    ['Fri close', 'friday', false, null, 1], ['Fri close, paused', 'friday', true, null, 1]];
  for (const size of [[320, 700], [360, 800], [390, 844], [412, 915], [612, 1300]]) {
    const g = await mobileGame(env, size, 'seed=4&issueChance=0');
    await g.waitScreen('opening');
    await g.tap('opening-pick', 0, 'dialog');
    await g.tap('opening-take');
    await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
    await g.run(() => { const s = window.idlePMState; s.bonusBank = 999999; s.totals.rawPassings = 12345; s.totals.bonusPassings = 1234; });
    const shown = [];
    for (const c of CASES) {
      await g.run((phase, paused, issue, frac) => {
        const s = window.idlePMState; Object.assign(s, { phase, paused, issue, week: 33 + (frac >= 1 ? 3 : Math.floor(frac * 3)), simMs: frac * s.config.weekSeconds * 1000 });
      }, c[1], c[2], c[3], c[4]);
      await sleep(450);
      const m = await g.run(() => {
        const R = (e) => e.getBoundingClientRect(), fits = (e) => e.scrollWidth <= e.clientWidth + 0.5;
        const box = document.querySelector('.clock-hud'), b = R(box), inner = b.right - parseFloat(getComputedStyle(box).paddingRight);
        const stats = R(document.querySelector('[data-test="tree-button"]'));
        const lines = ['h-month', 'h-weekline', 'h-day'].map((id) => { const e = document.getElementById(id), rg = document.createRange(); rg.selectNodeContents(e);
          return { text: e.textContent, right: R(rg).right, fits: fits(e) }; });
        const sc = R(document.querySelector('#h-score')), bank = document.querySelector('[data-test="bonus-counter"]');
        const row = ['#h-raw', '#h-bonus', '#h-bank-box'].map((q) => R(document.querySelector(q)));
        const tb = [...document.querySelectorAll('#titleblock .tb')].filter((cell) => { const r = R(cell);
          return [...cell.querySelectorAll('.tb-k, .tb-v')].some((x) => { const q = R(x); return q.width && (q.left < r.left - 0.5 || q.right > r.right + 0.5); }); }).map((cell) => cell.textContent);
        const act = document.getElementById('h-action');
        return { lines, inner, boxRight: b.right, statsLeft: stats.left, height: b.height, inRow: bank.parentNode.classList.contains('score-row'),
          rowOk: row.every((r) => r.left >= sc.left + 4 && r.right <= sc.right - 4) && row[0].right <= row[1].left && row[1].right <= row[2].left,
          bank: document.querySelector('[data-test="bonus-bank"]').textContent, bankFits: fits(document.querySelector('[data-test="bonus-bank"]')),
          tb, act: act.textContent, actFits: fits(act) };
      });
      const at = size.join('x') + ' ' + c[0];
      const out = m.lines.filter((l) => !l.fits || l.right > m.inner + 0.5 || l.right > m.statsLeft - 0.5);
      env.check(!out.length && m.boxRight <= m.statsLeft && m.height <= 54.5, at + ': the clock lines stay in their block, clear of the Tech tree button: ' + m.lines.map((l) => '"' + l.text + '" to ' + Math.round(l.right)).join(', ') + ' (block ends ' + Math.round(m.inner) + ', Tech tree at ' + Math.round(m.statsLeft) + ')');
      env.check(m.inRow && m.rowOk && m.bank === '999,999' && m.bankFits, at + ': the Bonus counter (' + m.bank + ') sits in the score row beside the raw total and the month bonus, nothing overlapping');
      env.check(!m.tb.length && m.actFits, at + ': the title block cells and the main button ("' + m.act + '") keep their text inside' + (m.tb.length ? ', overflowing: ' + m.tb.join(' / ') : ''));
      shown.push(m.lines.map((l) => l.text).join(' / '));
    }
    env.note(size[0] + 'px: ' + shown.join(' | '));
  }
};
flows['phone-title-fit'].timeout = 240000;

flows['phone-touch-switch'] = async function (env) {
  const today = async (g, at) => {
    const l = await g.run(pageLayout);
    env.check(!l.phone && l.rule === 'none' && !l.tabs && l.cols === 6, at + ': today\'s board, six columns and no stage tabs (phone ' + l.phone + ' by ' + l.rule + ', pointer ' + l.pointer + ', ' + l.orientation + ', ' + l.cols + ' columns)');
    env.check(!l.escaping.length, at + ': nothing escapes the screen, found ' + l.escaping.join(', '));
    return l;
  };
  // A touch screen held sideways, and a mouse at any width: no phone layout.
  for (const size of [[760, 360], [844, 390]]) {
    const g = await mobileGame(env, size, 'seed=4&week=600&issueChance=0');
    await g.waitScreen('opening');
    await today(g, size.join('x') + ' touch, landscape');
  }
  for (const size of [[612, 900], [760, 900], [1024, 768], [1440, 900]]) {
    const g = await env.game();
    await g.page.viewport(size[0], size[1]);
    await g.goto('seed=4&week=600&issueChance=0');
    await g.waitScreen('opening');
    const l = await today(g, size.join('x') + ' mouse');
    env.check(l.pointer !== 'coarse', size.join('x') + ' mouse: the main pointer is not coarse (' + l.pointer + ')');
  }
  // Turning a touch screen: 390x844 (the width rule) and 612x1300 (the touch-portrait rule), each to landscape and back.
  for (const size of [[390, 844], [612, 1300]]) {
    const at = size.join('x'), turn = async (g, w, h) => { await g.page.mobileViewport(w, h); await sleep(400); return g.run(pageLayout); };
    const g = await mobileGame(env, size, 'seed=4&week=600&issueChance=0');
    await g.waitScreen('opening');
    await g.tap('opening-pick', 1, 'dialog');
    let l = await g.run(pageLayout);
    const chosen = l.selected;
    env.check(l.phone && l.screen === 'opening' && chosen, at + ': phone layout, starting perk ' + chosen + ' selected');
    l = await turn(g, size[1], size[0]);
    env.check(!l.phone && l.screen === 'opening' && l.selected === chosen, at + ' turned sideways: today\'s layout, the popup still open with the same card selected (' + l.screen + ', ' + l.selected + ')');
    l = await turn(g, size[0], size[1]);
    env.check(l.phone && l.screen === 'opening' && l.selected === chosen, at + ' turned back: phone layout, the popup still open with the same card selected (' + l.screen + ', ' + l.selected + ')');
    await g.tap('opening-take');
    await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
    await g.tap('main-action');
    await g.tap('stage-tab', 3);
    const stage = (await g.run(pageLayout)).stage;
    env.check(!!stage, at + ': stage tab 4 open (' + stage + ')');
    await g.tap('perks-button');
    await g.waitFor(() => { const e = document.querySelector('[data-test="perk-sheet"]'); return !!(e && e.offsetParent); }, [], 3000, 'perk hand open');
    l = await turn(g, size[1], size[0]);
    env.check(!l.phone && l.cols === 6 && !l.sheet && l.hand, at + ' turned sideways: six columns, the hand on the board (columns ' + l.cols + ', sheet ' + l.sheet + ', hand ' + l.hand + ')');
    env.check(!l.escaping.length, at + ' turned sideways: nothing escapes the screen, found ' + l.escaping.join(', '));
    l = await turn(g, size[0], size[1]);
    env.check(l.phone && l.stage === stage && l.sheet, at + ' turned back: the same stage open (' + l.stage + ') and the perk sheet open again (' + l.sheet + ')');
    await g.tap('perks-close');
    await g.tap('menu-button'); await g.waitScreen('menu');
    l = await turn(g, size[1], size[0]);
    env.check(l.screen === 'menu', at + ' turned sideways: the Menu popup still open (' + l.screen + ')');
    l = await turn(g, size[0], size[1]);
    env.check(l.phone && l.screen === 'menu' && l.stage === stage, at + ' turned back: the Menu popup still open over the same stage (' + l.screen + ', ' + l.stage + ')');
    await fitCheck(env, g, size, 'after turning');
  }
  if (env.browser.name === 'firefox') env.note('Firefox: touch screens in their own instance with a coarse main pointer (prefs); turning is a resize (no orientation event)');
};
flows['phone-touch-switch'].timeout = 240000;

// ---------- popup screenshots (opt-in: --flow=popup-shots --screenshots=p2) ----------
// Every popup at 1440 x 900 in both browsers, and at 390 x 844 (mobile emulation) in Brave, from real play.
flows['popup-shots'] = async function (env) {
  const dir = path.join(ROOT, 'screenshots');
  fs.mkdirSync(dir, { recursive: true });
  const saved = [];
  const phone = env.browser.name === 'brave';
  const shot = async (g, what) => {
    await sleep(450);
    await g.page.screenshot(path.join(dir, env.shotPrefix + '-' + env.browser.name + '-desktop-' + what + '.png'));
    saved.push('desktop-' + what);
    if (!phone) return;
    await g.page.viewport(390, 844, true);
    await sleep(500);
    await g.page.screenshot(path.join(dir, env.shotPrefix + '-' + env.browser.name + '-phone-' + what + '.png'));
    saved.push('phone-' + what);
    await g.page.viewport(1440, 900, false);
    await sleep(300);
  };
  const g = await env.game();
  await g.goto('seed=4&week=3&issueChance=1');
  await g.waitScreen('opening');
  await shot(g, 'starting-perk');
  await g.choose('opening-pick', 0, 'opening-take');
  await g.click('main-action');
  await g.speed('fast');
  await g.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="issue"]'), [], { stopAtIssue: true, label: 'an issue' });
  await g.click('issue-risky', 0, 'dialog');
  await shot(g, 'issue');
  await g.click('issue-confirm');
  await g.skipResult();
  await g.waitNoScreen();
  await g.click('pause');
  await g.run(() => window.scrollTo(0, 0));
  await shot(g, 'issue-toast'); // the one-line result toast under the clock
  await g.click('pause');
  // The first settlement: the report is minimized and the score panel counts up on the board (shot mid count-up, desktop only).
  await g.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]'), [], { label: 'a week report' });
  await g.click('report-minimize');
  await g.waitNoScreen();
  await sleep(380);
  const counting = await g.run(() => document.querySelector('[data-test="score-raw"]').hasAttribute('data-counting'));
  await g.page.screenshot(path.join(dir, env.shotPrefix + '-' + env.browser.name + '-desktop-board-countup.png'), { countUp: true });
  saved.push('desktop-board-countup' + (counting ? '' : ' (count-up already over)'));
  await sleep(900);
  await g.click('main-action');
  await g.waitScreen('draft');
  // Fixtures for the Upgrade and Replace shots: 3 tokens, six perks of mixed rarity, a permanent card offered first.
  await g.run(() => {
    const s = window.idlePMState, E = window.IdlePM.engine;
    s.tokens = 3;
    const used = new Set(s.equipped.map((c) => c.familyId).concat(s.draft.offered.map((c) => c.familyId)));
    const fams = s.config.cardFamilies.filter((f) => f.kind === 'year' && !used.has(f.id));
    ['B', 'A', 'C', 'S', 'B'].slice(0, s.config.maxPermanentPerks - s.equipped.length).forEach((r, i) => s.equipped.push({ familyId: fams[i * 3].id, rarity: r }));
    if (E.describeCard(s, s.draft.offered[0]).duration !== 'Permanent perk') s.draft.offered[0] = { familyId: fams[1].id, rarity: 'A' };
  });
  await g.click('report-minimize');
  await g.waitNoScreen();
  await g.click('main-action');
  await g.waitScreen('draft');
  await g.click('draft-pick', 1, 'dialog');
  await shot(g, 'report-draft');
  await g.click('report-equipped');
  await shot(g, 'draft-equipped');
  await g.click('report-settlement');
  await shot(g, 'draft-settlement');
  await g.click('report-back');
  await g.click('draft-upgrade');
  await g.waitScreen('upgrade');
  await g.click('upgrade-select', 1, 'dialog');
  await shot(g, 'upgrade');
  await g.click('dialog-back');
  await g.waitScreen('draft');
  await g.choose('draft-pick', 0, 'draft-take');
  await g.waitScreen('replace');
  await g.click('replace-pick', 2, 'dialog');
  await shot(g, 'replace');
  await g.click('replace-confirm');
  await g.waitScreen('week-ready');
  await shot(g, 'week-ready');
  await g.click('report-equipped');
  await shot(g, 'week-ready-equipped');
  await g.click('report-settlement');
  await shot(g, 'week-ready-settlement');
  await g.click('report-back');
  await g.click('report-start');
  await g.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]') && window.idlePMState.draft.rollover, [], { label: 'the January close', timeout: 90000 });
  // The Week 4 report with the month banner: the real result, then the other one (a fixture flips January's result).
  const met = await g.run(() => window.idlePMState.monthResults[0].met);
  await shot(g, 'month-close-' + (met ? 'met' : 'missed'));
  await g.run(() => { const s = window.idlePMState; s.monthResults[0] = Object.assign({}, s.monthResults[0], { met: !s.monthResults[0].met }); });
  await g.click('report-minimize');
  await g.waitNoScreen();
  await g.click('main-action');
  await g.waitScreen('draft');
  await shot(g, 'month-close-' + (met ? 'missed' : 'met') + '-fixture');
  await g.click('report-minimize');
  await g.waitNoScreen();
  await openStats(g);
  await g.waitScreen('stats');
  await shot(g, 'stats');
  await g.click('dialog-close');
  await g.waitNoScreen();
  await g.click('menu-button');
  await g.waitScreen('menu');
  await shot(g, 'menu');
  await g.click('run-panel-toggle');
  await g.click('run-history');
  await g.waitScreen('history');
  await shot(g, 'history');
  await g.click('dialog-close');
  await g.waitScreen('menu');
  await g.click('run-panel-toggle');
  await g.click('run-newrun');
  await g.waitScreen('newrun');
  await shot(g, 'newrun');
  await g.page.reload();
  await g.waitStart();
  await shot(g, 'start');
  // The year-end popup: a whole year of 2-second weeks at fast.
  const gy = await env.game();
  await gy.startWeek1('seed=4&week=2');
  await gy.speed('fast');
  await gy.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="recap"]'), [], { timeout: 200000, label: 'the year-end recap' });
  await shot(gy, 'year-closed');
  await gy.click('recap-breakdown');
  await shot(gy, 'year-closed-breakdown');
  env.note('saved ' + saved.length + ': ' + saved.join(', '));
};
flows['popup-shots'].timeout = 400000;

// ---------- board screenshots (15.1, opt-in: --flow=board-shots --screenshots=15.1 --browser=brave) ----------
// The desktop board: the Construction column with Crew Check-In's stopwatch and an auto-click's time-off number over the
// oldest Job, then the perk hand with a card hovered (its full card face as the tooltip). Fixture: Crew Check-In S and
// two more perks equipped through window.idlePMState.
flows['board-shots'] = async function (env) {
  const dir = path.join(ROOT, 'screenshots');
  fs.mkdirSync(dir, { recursive: true });
  const file = (what) => path.join(dir, env.shotPrefix + '-' + what + '.png');
  const g = await env.game();
  await g.startWeek1('seed=4&week=200');
  await g.run(() => { const s = window.idlePMState; s.equipped.push({ familyId: 'construction-hoverFollowUp', rarity: 'S' });
    const more = s.config.cardFamilies.filter((f) => f.kind === 'year' && !s.equipped.some((c) => c.familyId === f.id));
    s.equipped.push({ familyId: more[0].id, rarity: 'A' }, { familyId: more[5].id, rarity: 'B' }); });
  env.note('Crew Check-In S and two more perks equipped through window.idlePMState (fixture)');
  await g.speed('fast');
  await g.waitFor(() => Array.from(document.querySelectorAll('[data-test="job-follow"]')).some((b) => b.getAttribute('data-follow-stage') === 'construction' && b.getAttribute('aria-disabled') !== 'true'),
    [], 40000, 'an active Construction tile');
  await g.speed('slow');
  await g.page.move(5, 5);
  await g.waitFor(() => { const b = document.querySelector('[data-test="auto-bubble"]'); if (!b) return false; const r = b.getBoundingClientRect(); return r.top > 0 && +getComputedStyle(b).opacity > 0.8; }, [], 8000, 'an auto-click number');
  await g.page.screenshot(file('desktop-autoclick-stopwatch'));
  const p = await g.run(() => { const c = Array.from(document.querySelectorAll('[data-test="perks"] .chip[data-perk]')).pop(); const r = c.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; });
  await g.page.move(p.x, p.y);
  await g.waitFor(() => !!document.querySelector('#perk-tip:not([hidden]) [data-test="tip-card"]'), [], 3000, 'the hand card\'s face');
  await sleep(300);
  await g.page.screenshot(file('desktop-hand-hover-face'));
  env.note('saved: ' + env.shotPrefix + '-desktop-autoclick-stopwatch, ' + env.shotPrefix + '-desktop-hand-hover-face');
};

// ---------- phone screenshots (opt-in: --flow=phone-shots --screenshots=p3 --browser=brave) ----------
// At 390 x 844 with touch: the board on each stage tab, the perk hand, the draft, an issue, Upgrade, Replace, the report on
// each tab, the week briefing, Menu and Stats; one desktop board at 1440 x 900 (<prefix>-desktop-check.png); and a draft with
// a card selected at both sizes (<prefix>-selected-desktop.png, <prefix>-selected-phone.png).
flows['phone-shots'] = async function (env) {
  const dir = path.join(ROOT, 'screenshots');
  fs.mkdirSync(dir, { recursive: true });
  const saved = [];
  const shot = async (g, what, wait) => {
    await sleep(wait || 450);
    await g.page.screenshot(path.join(dir, env.shotPrefix + '-' + what + '.png'));
    saved.push(env.shotPrefix + '-' + what + '.png');
  };
  // The board mid-month with work in every stage, paused (so the queue shows "hold to drag").
  const g = await phoneGame(env, 'seed=4&week=8&issueChance=0');
  await g.waitScreen('opening');
  await g.tap('opening-pick', 0, 'dialog');
  await g.tap('opening-take');
  await g.tap('main-action');
  await g.phoneSpeed('fast');
  await g.playUntil(() => { const s = window.idlePMState; return s.phase === 'running' && s.week >= 3 && s.simMs > s.config.weekSeconds * 450 && !s.issue; }, [], { timeout: 120000, label: 'mid-week 3' });
  await g.phoneSpeed('slow');
  await g.tap('pause');
  const stages = ['ce', 'design', 'permit', 'construction', 'activation', 'cleared'];
  for (let i = 0; i < stages.length; i++) { await g.tap('stage-tab', i); await shot(g, 'board-' + stages[i]); }
  await g.tap('stage-tab', 1);
  await g.tap('perks-button');
  await g.tap('perk-card', 0, 'perk-sheet');
  await shot(g, 'perk-hand');
  await g.tap('perks-close');
  await g.tap('notes-toggle');
  await shot(g, 'notes-open');
  await g.tap('notes-toggle');
  await openStats(g, true);
  await g.waitScreen('stats');
  await shot(g, 'stats');
  await g.tap('dialog-close');
  await g.waitNoScreen();
  await g.tap('menu-button');
  await g.waitScreen('menu');
  await shot(g, 'menu');
  await g.tap('menu-close');
  await g.waitNoScreen();
  // The week report and its draft, with fixtures for Upgrade and Replace (six perks, 3 tokens, a permanent card first).
  await g.tap('pause');
  await g.phoneSpeed('fast');
  await g.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]'), [], { label: 'a week report', timeout: 90000 });
  await g.run(() => {
    const s = window.idlePMState, E = window.IdlePM.engine;
    s.tokens = 3;
    const used = new Set(s.equipped.map((c) => c.familyId).concat(s.draft.offered.map((c) => c.familyId)));
    const fams = s.config.cardFamilies.filter((f) => f.kind === 'year' && !used.has(f.id));
    ['B', 'A', 'C', 'S', 'B', 'A'].slice(0, s.config.maxPermanentPerks - s.equipped.length).forEach((r, i) => s.equipped.push({ familyId: fams[i * 3].id, rarity: r }));
    if (E.describeCard(s, s.draft.offered[0]).duration !== 'Permanent perk') s.draft.offered[0] = { familyId: fams[1].id, rarity: 'A' };
  });
  await g.tap('report-minimize');
  await g.waitNoScreen();
  await g.tap('main-action');
  await g.waitScreen('draft');
  await g.tap('draft-pick', 1, 'dialog');
  await shot(g, 'draft');
  await g.tap('report-equipped');
  await shot(g, 'report-equipped');
  await g.tap('report-settlement');
  await shot(g, 'report-settlement');
  await g.tap('report-back');
  await g.tap('draft-upgrade');
  await g.waitScreen('upgrade');
  await g.tap('upgrade-select', 1, 'dialog');
  await shot(g, 'upgrade');
  await g.tap('dialog-back');
  await g.waitScreen('draft');
  await g.tap('draft-pick', 0, 'dialog');
  await g.tap('draft-take');
  await g.waitScreen('replace');
  await g.tap('replace-pick', 2, 'dialog');
  await shot(g, 'replace');
  await g.tap('replace-confirm');
  await g.waitScreen('week-ready');
  await shot(g, 'week-ready');
  // An issue, Risky selected.
  const gi = await phoneGame(env, 'seed=4&issueChance=1');
  await gi.waitScreen('opening');
  await gi.tap('opening-pick', 0, 'dialog');
  await gi.tap('opening-take');
  await gi.tap('main-action');
  await gi.phoneSpeed('fast');
  await gi.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="issue"]'), [], { stopAtIssue: true, label: 'an issue' });
  await gi.tap('issue-risky', 0, 'dialog');
  await shot(gi, 'issue');
  // The desktop, unchanged: the board mid-week at 1440 x 900.
  const gd = await env.game();
  await gd.startWeek1('seed=4&week=8&issueChance=0');
  await gd.speed('fast');
  await gd.playUntil(() => { const s = window.idlePMState; return s.phase === 'running' && s.week >= 3 && s.simMs > s.config.weekSeconds * 450 && !s.issue; }, [], { timeout: 120000, label: 'mid-week 3 (desktop)' });
  await gd.speed('slow');
  await gd.click('pause');
  await shot(gd, 'desktop-check');
  // A draft with a card selected, its Selected tab in full: at 1440 x 900 and on the phone.
  for (const [what, phone] of [['selected-desktop', false], ['selected-phone', true]]) {
    const gs = phone ? await phoneGame(env, 'seed=4&week=4&issueChance=0') : await env.game();
    if (phone) { await gs.waitScreen('opening'); await gs.tap('opening-pick', 0, 'dialog'); await gs.tap('opening-take'); await gs.tap('main-action'); await gs.phoneSpeed('fast'); }
    else { await gs.startWeek1('seed=4&week=4&issueChance=0'); await gs.speed('fast'); }
    await gs.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]'), [], { label: 'a week report' });
    await sleep(1500); // the raw count-up
    if (phone) await gs.tap('draft-pick', 1, 'dialog'); else await gs.click('draft-pick', 1, 'dialog');
    await shot(gs, what);
  }
  env.note('saved ' + saved.length + ': ' + saved.join(', '));
};
flows['phone-shots'].timeout = 400000;

// ---------- tech tree (Build 13) ----------
// A Year 1 save at the Q1 close (week 12 settled, its draft taken, week 13 ready), made in Node by the autoplay "good"
// player (seed 3), with the bonus bank set to `bank`. Written next to the browser's downloads and loaded through the real
// Import backup input, as a player would.
// 17.0 step 6: the tree backup plays its three months with these plain cards dealt first in every draft (config.testOffer,
// the engine side of ?offer=), so new cards cannot change its hand or its Jobs' progress. (The abilities backup instead
// fixes the issue it waits for; the ends backup's flows accept any deal.)
const PLAIN_CARDS = ['ce-speed', 'design-speed', 'permit-speed', 'construction-speed', 'activation-speed', 'ce-slots', 'design-slots', 'permit-slots', 'construction-slots'];
function treeBackupFile(dir, bank, atRecap, build14) {
  const E = require(path.join(ROOT, 'src/engine.js')), SV = require(path.join(ROOT, 'src/save.js')), H = require(path.join(ROOT, 'src/history.js'));
  const AP = require(path.join(ROOT, 'tests/autoplay.js'));
  const cfg = JSON.parse(JSON.stringify(require(path.join(ROOT, 'src/config.js')))); cfg.autoWeekReport = !atRecap; // atRecap: stop at March's recap
  cfg.testOffer = PLAIN_CARDS; // 17.0 step 6: fixed cards (see PLAIN_CARDS)
  const s = AP.playMonth(E, cfg, { seed: 3, strategy: 'good', months: 3 }).state;
  delete s.config.testOffer;
  if (!atRecap && s.phase === 'recap') E.continueToNextMonth(s);
  if (!atRecap && s.phase === 'draft') E.pickCard(s, 0);
  if (bank !== null) s.bonusBank = bank;
  const iso = new Date().toISOString();
  const run = { id: 'tree-flow-' + Date.now(), build: SV.BUILD, seed: 3, seedSource: 'chosen', custom: false, customOptions: [], startedAt: iso };
  const file = path.join(dir, 'tree-backup-' + Date.now() + '.json');
  let text = SV.stringify(SV.makeSave(s, run, { reportMinimized: !atRecap }, iso, [H.entry(s, run, null, iso)]));
  if (build14) text = asBuild14(text, build14);
  fs.writeFileSync(file, text);
  return file;
}
// A Build 14 (save version 5) backup of the same game: Build 14's tree config (circle 3, square 4, octagon 5, no node
// levels) and the given Build 14 levels, as Build 14 wrote them (the same envelope; tests/tests.js builds its v5 saves alike).
function asBuild14(text, levels) {
  const e = JSON.parse(text);
  e.version = 5; e.build = '14'; e.run.build = '14';
  e.state.config.tree.baseCaps = { circle: 3, square: 4, octagon: 5 };
  ['startLevels', 'startGrowth', 'capPerStartLevel'].forEach((k) => { delete e.state.config.tree[k]; });
  delete e.state.abilities.auto.acc;
  e.state.tree.levels = levels;
  return JSON.stringify(e);
}
// Import a backup file into a fresh game page (the start screen's New Run is not needed: Menu works from the opening).
async function importTreeBackup(env, g, query, bank, atRecap, build14) {
  await g.goto(query || 'seed=9');
  await g.waitScreen('opening');
  if (g.touch) { await g.tap('opening-pick', 0, 'dialog'); await g.tap('opening-take'); } else await g.choose('opening-pick', 0, 'opening-take');
  await g.waitNoScreen();
  const file = treeBackupFile(path.dirname(g.page.ctx.downloadDir || require('os').tmpdir()), bank, atRecap, build14);
  const touch = !!g.touch;
  await (touch ? g.tap('menu-button') : g.click('menu-button'));
  await g.waitScreen('menu');
  await (touch ? g.tap('run-panel-toggle') : g.click('run-panel-toggle'));
  await g.page.setFiles('[data-test="import-file"]', file);
  await g.waitScreen('confirm-import');
  await (touch ? g.tap('confirm-replace') : g.click('confirm-replace')); await g.run(pageCloseOld);
  return file;
}
// The open tree, read through its hooks.
function pageTree() {
  const d = document.querySelector('[data-test="dialog"]');
  const q = (h) => { const e = d.querySelector('[data-test="' + h + '"]'); return e ? e.textContent.trim() : null; };
  const buy = d.querySelector('[data-test="tree-buy"]');
  const sel = d.querySelector('[data-test="tree-node"][aria-current="true"]');
  const label = d.querySelector('.pf-label');
  const tab = d.querySelector('[role="tab"][aria-selected="true"]');
  return { screen: d.getAttribute('data-test-screen'), label: label ? label.textContent : '', bank: q('tree-bank'), buy: buy ? buy.textContent.trim() : null, buyDisabled: buy ? buy.disabled : null,
    sel: sel ? sel.getAttribute('data-tree-node') : null, nodes: Array.from(d.querySelectorAll('[data-test="tree-node"]'), (e) => e.getAttribute('data-tree-node')),
    tab: tab ? tab.getAttribute('data-arg') : null, counts: Array.from(d.querySelectorAll('[data-test="tree-count"]'), (e) => e.textContent.trim()),
    name: q('tree-detail-name'), effect: q('tree-detail-effect'), more: q('tree-detail-more'), caps: q('tree-detail-caps'), capsLabel: q('tree-caps'), raises: q('tree-detail-raises'),
    level: q('tree-detail-level'), title: q('tree-titleblock'), leader: !!d.querySelector('[data-test="tree-caps-leader"]'),
    raised: Array.from(d.querySelectorAll('[data-test="tree-raised"]'), (e) => e.getAttribute('data-raised')),
    tags: d.querySelectorAll('.tt-raised text, .tt-raised rect').length,
    back: (d.querySelector('[data-test="tree-back"]') || {}).innerText, active: document.activeElement ? (document.activeElement.getAttribute('data-tree-node') || document.activeElement.getAttribute('data-test')) : null,
    text: d.textContent + ' ' + Array.from(d.querySelectorAll('[aria-label]'), (e) => e.getAttribute('aria-label')).join(' ') };
}
const TREE_FORBIDDEN = /\b(taps?|amplifiers?|splitters?|terminators?|fiber nodes?|spans?|plant maps?|octagons?|hexagons?|bullseyes?)\b/i;
async function treeKey(g, key) { await g.page.key(key); await sleep(120); }

// The affordable rings (Build 15.0): which unlocks on the open map carry a ring, which the rules say can be bought now
// (needs met, below its cap, the bank covers the price; the quarter window aside), the milestone tabs with a dot and the
// tabs that should have one, and the ring's animation.
function pageAfford() {
  const T = window.IdlePM.tree, s = window.idlePMState, map = document.querySelector('[data-test="dialog"] [data-test="tree-map"]');
  const stage = T.node(map.querySelector('[data-tree-node]').getAttribute('data-tree-node')).stage;
  const rings = Array.from(map.querySelectorAll('[data-test="tree-afford"]'));
  return { stage: stage, rings: rings.map((e) => e.getAttribute('data-afford')).sort(),
    want: T.nodes(stage).filter((n) => T.canBuy(s, n.id).ok).map((n) => n.id).sort(),
    dots: T.STAGES.filter((st) => !!document.querySelector('[data-test="tree-tab-' + st + '"] [data-test="tree-dot"]')),
    wantDots: T.STAGES.filter((st) => T.nodes(st).some((n) => T.canBuy(s, n.id).ok)),
    anim: rings.length ? getComputedStyle(rings[0]).animationName + ' ' + getComputedStyle(rings[0]).animationDuration : '', fill: rings.map((e) => e.getAttribute('fill')).join(',') };
}
async function checkAfford(env, g, when) {
  const a = await g.run(pageAfford);
  env.check(a.rings.join(',') === a.want.join(',') && a.rings.length > 0, when + ': a ring on exactly the ' + a.want.length + ' affordable unlocks of ' + a.stage + ' (' + a.rings.join(', ') + ')');
  env.check(a.dots.join(',') === a.wantDots.join(','), when + ': a dot on the tabs with something affordable: ' + (a.dots.join(', ') || 'none'));
  env.check(/^tt-breathe 2s$/.test(a.anim) && /^(none,?)+$/.test(a.fill), when + ': the ring is an outline (no fill) breathing over 2s: ' + a.anim);
  return a;
}
flows['tree'] = async function (env) {
  const g = await env.game();
  await importTreeBackup(env, g, 'seed=9', 20000);
  // Q1 close: the import lands on week 13, ready, so the tree opens on its own.
  await g.waitScreen('tree');
  let t = await g.run(pageTree);
  env.check(/Quarter close · Q1 · Year 1/.test(t.label) && t.bank === '20,000', 'the tree opens on its own at the Q1 close: "' + t.label + '", bank ' + t.bank);
  env.check(t.counts.length === 5 && t.counts.join() === '0 / 29,0 / 27,0 / 27,0 / 29,0 / 27' && t.tab === 'ce' && t.nodes.length === 29, 'five milestone tabs at 0 of their unlocks, the CE map with 29: ' + t.counts.join(', '));
  env.check(t.title === 'SHEET CE-1CAPACITY ENGINEERINGUNLOCKS 0/29 · REV ' + await g.run(() => window.IDLEPM_RELEASE), 'the title block under the details: "' + t.title + '"');
  const order = await g.run(() => window.IdlePM.tree.nodes('ce').map((n) => n.id));
  env.check(JSON.stringify(t.nodes) === JSON.stringify(order), 'every unlock is in the map in line order (the node, line A, line B with branch 1 then 2, line C, line D)');
  env.check(!TREE_FORBIDDEN.test(t.text), 'the tree never says tap, amplifier, splitter, terminator, fiber node, span or plant map' + (TREE_FORBIDDEN.test(t.text) ? ': found "' + t.text.match(TREE_FORBIDDEN)[0] + '"' : ''));
  const sc = await g.run(pageScroll);
  env.check(!sc.over.length, 'the tree fits its ' + treeFrame(1440, 900).replace('x', ' x ') + ' frame without scrolling at 1440 x 900' + (sc.over.length ? ': ' + sc.over.join('; ') : ''));
  env.check(t.sel === 'ce-start' && /^Buy Capacity Desk · 1,000$/.test(t.buy) && !t.buyDisabled, 'the node is selected first; the primary reads "' + t.buy + '"');
  const feeds = await g.run(() => window.IdlePM.tree.feeds('ce'));
  env.check(t.raises === 'Raisesthe first upgrades on every line' && t.raised.length === 4 && t.raised.join(' ') === feeds.join(' ') && !t.capsLabel && t.level === 'Level0 / 3',
    'the node selected: "Raises: the first upgrades on every line", one dashed boundary per line round the eight upgrades it feeds, level 0 / 3 (' + t.raises + ', ' + t.raised.join(' | ') + ')');
  // Buy the start node with the primary button.
  await g.click('tree-buy');
  t = await g.run(pageTree);
  const lv = await g.run(() => Object.assign({}, window.idlePMState.tree.levels));
  env.check(lv['ce-start'] === 1 && t.bank === '19,000' && t.counts[0] === '1 / 29', 'buying spends bonus passings: bank ' + t.bank + ', CE ' + t.counts[0]);
  env.check(/^Buy Capacity Desk level 2 · 3,300$/.test(t.buy) && t.level === 'Level1 / 3', 'the node has levels: the primary now reads "' + t.buy + '"');
  await checkAfford(env, g, 'at the Q1 close');
  // Click upgrades on the map: Templates twice, Follow-Ups once.
  for (const [id, n] of [['ce-load-study-templates', 2], ['ce-desk-follow-ups', 1]]) {
    await g.run((id) => document.querySelector('[data-tree-node="' + id + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true })), id);
    await sleep(100);
    for (let i = 0; i < n; i++) await g.click('tree-buy');
  }
  t = await g.run(pageTree);
  env.check(t.sel === 'ce-desk-follow-ups' && /1\/4|1 \/ 4/.test(await g.text('tree-details')), 'a clicked upgrade is selected and bought level by level (Follow-Ups at 1 / 4)');
  // Keyboard: focus the triangle (Tab moves through the map in line order) and select it with Enter.
  await g.run(() => document.querySelector('[data-tree-node="ce-desk-follow-ups"]').focus());
  await treeKey(g, 'Tab');
  t = await g.run(pageTree);
  env.check(t.active === 'ce-second-analyst', 'Tab moves to the next unlock in line order: ' + t.active);
  await treeKey(g, 'Enter');
  t = await g.run(pageTree);
  const span = treeModule().node('ce-second-analyst').span;
  env.check(t.sel === 'ce-second-analyst' && t.capsLabel === 'CAPS +3' && t.leader && t.raised.length === 1 && t.raised[0] === span.join(' ') && t.tags === 0,
    'a selected triangle draws one dashed boundary round exactly the upgrades after it (' + t.raised.join(' | ') + '), with no tag (' + t.tags + ' tag parts), and shows CAPS +3 on a leader beside it');
  env.check(t.raises === 'RaisesSingle-Drop Path, Queue Sweep', 'its details have a Raises row: ' + t.raises);
  env.check(/Single-Drop Path\s*0\/8 → 0\/11/.test(t.caps) && /Queue Sweep\s*0\/2 → 0\/5/.test(t.caps) && !/Follow-Ups/.test(t.caps), 'and list old → new level caps, nothing before it: ' + t.caps.replace(/\s+/g, ' '));
  env.check(t.active === 'ce-second-analyst', 'focus stays on the selected unlock after Enter');
  await g.click('tree-buy');
  const cap = await g.run(() => [window.IdlePM.tree.cap(window.idlePMState, 'ce-single-drop-path'), window.IdlePM.tree.cap(window.idlePMState, 'ce-desk-follow-ups')].join());
  env.check(cap === '11,4', 'owning the triangle raises Single-Drop Path\'s cap to 11 and leaves Follow-Ups at 4 (got ' + cap + ')');
  // An ability triangle (Build 14: its real effect) and an end reward (Build 16: buyable once its line is owned).
  await g.run(() => document.querySelector('[data-tree-node="ce-utilization-dashboard"]').dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await sleep(100);
  t = await g.run(pageTree);
  env.check(/^Ability: Forecast \(every 12 weeks\): no issue hits any milestone for 2 weeks/i.test(t.effect || ''), 'an ability triangle states its ability: "' + t.effect + '"');
  await g.run(() => document.querySelector('[data-tree-node="ce-capacity-lead"]').dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await sleep(100);
  t = await g.run(pageTree);
  env.check(/^Drafts offer 4 cards/.test(t.effect || '') && /5 cards/.test(t.more || '') && t.buyDisabled && /^Locked · [\d,]+$/.test(t.buy || '') && !/next update/i.test(t.text),
    'an end states its reward and its further levels, and is locked until its line is owned ("' + t.effect + '" / "' + t.buy + '")');
  // Tabs: arrow keys move between milestones.
  await g.run(() => document.querySelector('[data-test="tree-tab-ce"]').focus());
  await treeKey(g, 'ArrowRight');
  t = await g.run(pageTree);
  env.check(t.tab === 'design' && t.nodes[0] === 'design-start' && t.active === 'tree-tab-design', 'ArrowRight moves to the Design tab (focus on it)');
  // Abilities: none bought yet, 0 / 3; the picker opens with three empty slots.
  await g.click('tree-abilities');
  await g.waitScreen('tree-abilities');
  const pk = await g.run(pagePicker);
  env.check(pk.bought === '0 / 15' && pk.equipped === '0 / 3' && pk.slots.every((x) => x.empty) && pk.cards.length === 15 && pk.cards.every((c) => !c.owned), 'Abilities opens the picker: 0 / 15 bought, three empty slots, 15 locked cards');
  await g.click('abilities-back');
  await g.waitScreen('tree');
  // Back to board: the board, not the week report; Start Week is there.
  env.check((await g.run(pageTree)).back === 'Back to board', 'the footer\'s left button reads Back to board');
  await g.click('tree-back');
  await g.waitNoScreen();
  const hud = await g.run(() => ({ open: document.querySelector('[data-test="tree-button"]').classList.contains('tt-open'), phase: window.idlePMState.phase, bank: document.querySelector('[data-test="bonus-bank"]').textContent }));
  env.check(hud.open && hud.phase === 'ready', 'back on the board, week 13 ready; the Tech tree button is lit while buying is open');
  // A reload at the same close does not open the tree again.
  await g.page.reload();
  await g.waitStart();
  await g.click('start-continue');
  await sleep(600);
  env.check(!(await g.status()).screen, 'after a reload at the same close the tree stays closed');
  // The button opens it again (buying still open), then start the week: view-only, the week paused while it is open.
  await g.click('tree-button');
  await g.waitScreen('tree');
  t = await g.run(pageTree);
  env.check(/Quarter close · Q1/.test(t.label) && t.bank === (await g.text('bonus-bank')), 'the Tech tree button opens the tree at the close (buying still open): "' + t.label + '"');
  await g.click('tree-back');
  await g.waitNoScreen();
  await g.click('main-action'); // the minimized week report, then Start
  await g.waitScreen('week-ready');
  await g.click('report-start');
  await g.waitFor(() => window.idlePMState.phase === 'running', [], 5000, 'week 13 running');
  await g.click('tree-button');
  await g.waitScreen('tree');
  t = await g.run(pageTree);
  const run = await g.run(() => ({ paused: window.idlePMState.paused }));
  env.check(t.buyDisabled && t.buy === 'Opens at Q2 close (week 24)' && /View only · Year 1/.test(t.label), 'between closes the tree is view-only: "' + t.buy + '"');
  await g.run(() => document.querySelector('[data-tree-node="ce-queue-sweep"]').dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await sleep(100);
  t = await g.run(pageTree);
  env.check(t.sel === 'ce-queue-sweep' && t.name === 'Queue Sweep', 'the details still work view-only');
  await checkAfford(env, g, 'view-only between closes');
  await treeKey(g, 'Escape');
  await g.waitNoScreen();
  const after = await g.run(() => ({ paused: window.idlePMState.paused, phase: window.idlePMState.phase }));
  env.check(after.phase === 'running' && !after.paused, 'Escape closes it and the week runs on (it was stopped while open: ' + run.paused + ')');
  // The Bonus counter opens the tree too.
  await g.click('bonus-counter');
  await g.waitScreen('tree');
  env.check((await g.status()).screen === 'tree', 'the Bonus counter opens the tech tree');
  await treeKey(g, 'Escape');
  await g.waitNoScreen();
};
flows['tree'].timeout = 180000;

// The phone tree: the Bonus counter opens it; columns down, details below; the footer's Board / Abilities row and the
// full-width primary.
// The tree's details panel on a phone (since 13.1 pinned above the footer; only the map scrolls): the panel's last text
// against the top of the action bar. clipped counts text inside the panel cut off by the body or by its own box.
function pageTreeDetailsFit() {
  const d = document.querySelector('[data-test="dialog"]'), det = d.querySelector('[data-test="tree-details"]');
  const body = det.closest('.pf-body'), bar = d.querySelector('[data-test="action-bar"]');
  const before = { scroll: body.scrollHeight - body.clientHeight, top: body.scrollTop };
  const mw = d.querySelector('.tt-mapwrap');
  const R = (e) => e.getBoundingClientRect(), barTop = R(bar).top, bodyR = R(body);
  const texts = Array.from(det.querySelectorAll('*')).filter((e) => e.children.length === 0 && e.textContent.trim() && e.offsetParent);
  // Clipped: a text that ends below the body, or that overflows a box that hides it (Firefox gives a mono label a glyph box
  // a little taller than its 12px line, which shows in full and is not clipped).
  let clipped = 0, endBottom = 0; const what = [];
  texts.forEach((e) => { const r = R(e); endBottom = Math.max(endBottom, r.bottom); if (r.bottom > bodyR.bottom + 0.5 || (e.scrollHeight > e.clientHeight + 1 && getComputedStyle(e).overflowY !== 'visible')) { clipped++; what.push(e.tagName + '.' + e.className + ' "' + e.textContent.slice(0, 20) + '" ' + e.scrollHeight + '/' + e.clientHeight + ' ' + getComputedStyle(e).display); } });
  const out = { bodyScrolls: before.scroll, endBottom: Math.round(endBottom * 10) / 10, barTop: Math.round(barTop * 10) / 10, bodyBottom: Math.round(bodyR.bottom), clipped: clipped, what: what,
    overflow: getComputedStyle(body).overflowY, detH: Math.round(R(det).height), detScroll: det.scrollHeight - det.clientHeight, mapScrolls: mw.scrollHeight - mw.clientHeight };
  return out;
}
// 17.0 step 8: every line of the selected unlock's details can be reached: each one, scrolled into view (nearest; the
// panel or the popup body scrolls where the screen is short), lies inside every box that clips it and above the footer.
// Only a box a person can scroll (overflow auto or scroll) may scroll for it. The scroll positions are put back after. rows: lines checked; scrolled: the boxes that had to scroll; bad: lines out of reach.
function pageTreeDetailsReach() {
  const d = document.querySelector('[data-test="dialog"]'), det = d.querySelector('[data-test="tree-details"]'), bar = d.querySelector('[data-test="action-bar"]');
  const R = (e) => e.getBoundingClientRect(), shown = (o) => o !== 'visible';
  const texts = Array.from(det.querySelectorAll('*')).filter((e) => e.children.length === 0 && e.textContent.trim() && e.offsetParent);
  const boxes = []; for (let p = det; p && p !== document.documentElement; p = p.parentElement) boxes.push(p);
  const saved = boxes.map((b) => b.scrollTop), scrolled = new Set(), bad = [];
  texts.forEach((e) => {
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    // A box that had to scroll must be one a person can scroll (a script can scroll an overflow: hidden box too).
    let ok = true;
    boxes.forEach((b, i) => {
      if (b.scrollTop === saved[i]) return;
      scrolled.add(b.getAttribute('data-test') || b.className || b.tagName);
      if (!/^(auto|scroll)$/.test(getComputedStyle(b).overflowY)) ok = false;
    });
    const r = R(e);
    if (r.bottom > R(bar).top + 1.5) ok = false;
    for (let p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      if (!shown(getComputedStyle(p).overflowY)) continue;
      const pr = R(p); if (r.top < pr.top - 1.5 || r.bottom > pr.bottom + 1.5) { ok = false; break; }
    }
    if (!ok) bad.push('"' + e.textContent.trim().slice(0, 24) + '"');
  });
  boxes.forEach((b, i) => { b.scrollTop = saved[i]; });
  return { rows: texts.length, scrolled: Array.from(scrolled), bad: bad };
}
flows['phone-tree'] = async function (env) {
  const g = await env.touchGame();
  g.touch = true;
  await g.page.mobileViewport(390, 844);
  await importTreeBackup(env, g, 'seed=9', 20000);
  await g.waitScreen('tree');
  let t = await g.run(pageTree);
  env.check(/Q1 close · Year 1/.test(t.label) && t.counts.join() === '0/29,0/27,0/27,0/29,0/27' && t.nodes.length === 29, 'the phone tree opens at the Q1 close: "' + t.label + '", counts ' + t.counts.join(' '));
  const lay = await g.run(() => {
    const d = document.querySelector('[data-test="dialog"]'), R = (e) => e.getBoundingClientRect();
    const map = R(d.querySelector('[data-test="tree-map"]')), det = R(d.querySelector('[data-test="tree-details"]')), dr = R(d);
    const buy = R(d.querySelector('[data-test="tree-buy"]')), back = R(d.querySelector('[data-test="tree-back"]')), ab = R(d.querySelector('[data-test="tree-abilities"]'));
    const area = R(d.querySelector('.tt-mapwrap')); // the map scrolls in this area (since 13.1)
    return { below: det.top >= area.bottom - 1, mapIn: map.left >= dr.left && map.right <= dr.right, full: buy.width > dr.width - 40, row: Math.abs(back.top - ab.top) < 2 && back.bottom <= buy.top,
      backText: d.querySelector('[data-test="tree-back"]').innerText.trim(), abil: getComputedStyle(d.querySelector('.tt-abil')).display };
  });
  env.check(lay.below && lay.mapIn, 'the details sit below the map\'s scroll area, the map inside the frame');
  env.check(lay.full && lay.row && lay.backText === 'Board' && lay.abil === 'none', 'footer: "Board" and Abilities in a row over the full-width primary; no Abilities count in the header');
  // The details panel can be read in full: with the body scrolled to its end, its last line ends above the action bar.
  await g.run((src) => { window.__treeFit = new Function('return (' + src + ')()'); }, pageTreeDetailsFit.toString());
  const det = await g.run(pageTreeDetailsFit);
  env.note('tree details on the phone: ' + JSON.stringify(det));
  env.check(det.bodyScrolls === 0 && det.endBottom <= det.barTop + 0.5 && det.clipped === 0 && det.detScroll === 0 && det.mapScrolls > 0,
    'the tree details panel shows in full above the footer without scrolling; the map scrolls in its own area (' + JSON.stringify(det) + ')');
  // Every node's details fit too: select each, on every tab, and check again.
  const worst = await g.run(async () => {
    const out = [];
    const tabs = Array.from(document.querySelectorAll('[data-test^="tree-tab-"]'), (t) => t.getAttribute('data-test'));
    for (const tab of tabs) {
      document.querySelector('[data-test="' + tab + '"]').click(); await new Promise((r) => setTimeout(r, 30));
      if (document.querySelector('[data-test="' + tab + '"]').getAttribute('aria-selected') !== 'true') { out.push(tab + ' did not open'); continue; }
      const ids = Array.from(document.querySelectorAll('[data-test="tree-node"]'), (n) => n.getAttribute('data-tree-node'));
      for (const id of ids) {
        document.querySelector('[data-tree-node="' + id + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 0));
        const f = window.__treeFit();
        if (f.bodyScrolls || f.clipped || f.detScroll || f.endBottom > f.barTop + 0.5) out.push(id + ' ' + JSON.stringify(f));
      }
    }
    return out;
  });
  env.check(worst.length === 0, 'every unlock\'s details show in full on the phone (' + (worst.slice(0, 3).join('; ') || 'all 139, 5 tabs') + ')');
  // 17.0 step 8: at 320, 375, 390 and 412 wide every line of every unlock's details is reachable (by scrolling where the
  // screen is short: at 320 and 375 the Needs and Cost rows sit below the panel's fold).
  await g.run((src) => { window.__treeReach = new Function('return (' + src + ')()'); }, pageTreeDetailsReach.toString());
  for (const [w, h] of PHONE_CHECK) {
    await g.page.mobileViewport(w, h); await sleep(300);
    const r = await g.run(async () => {
      const out = { nodes: 0, rows: 0, scrolled: {}, bad: [] };
      const tabs = Array.from(document.querySelectorAll('[data-test^="tree-tab-"]'), (t) => t.getAttribute('data-test'));
      for (const tab of tabs) {
        document.querySelector('[data-test="' + tab + '"]').click(); await new Promise((res) => setTimeout(res, 30));
        const ids = Array.from(document.querySelectorAll('[data-test="tree-node"]'), (n) => n.getAttribute('data-tree-node'));
        for (const id of ids) {
          document.querySelector('[data-tree-node="' + id + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
          await new Promise((res) => setTimeout(res, 0));
          const f = window.__treeReach();
          out.nodes++; out.rows += f.rows;
          f.scrolled.forEach((b) => { out.scrolled[b] = (out.scrolled[b] || 0) + 1; });
          if (f.bad.length) out.bad.push(id + ' ' + f.bad.join(', '));
        }
      }
      return out;
    });
    env.note('tree details at ' + w + 'x' + h + ': ' + r.nodes + ' unlocks, ' + r.rows + ' lines; scrolled to reach a line: ' + (JSON.stringify(r.scrolled) === '{}' ? 'none' : JSON.stringify(r.scrolled)));
    env.check(r.nodes === 139 && r.bad.length === 0, w + 'x' + h + ': every line of every unlock\'s details is reachable (' + (r.bad.slice(0, 3).join('; ') || r.nodes + ' unlocks') + ')');
  }
  await g.page.mobileViewport(390, 844); await sleep(300);
  await g.tap('tree-tab-ce');
  await g.tap('tree-buy');
  await g.tap('tree-tab-permit');
  t = await g.run(pageTree);
  env.check(t.tab === 'permit' && t.counts[0] === '1/29' && t.nodes[0] === 'permit-start', 'buying on the phone works and a tap switches milestones (CAP ' + t.counts[0] + ')');
  env.check(!TREE_FORBIDDEN.test(t.text), 'no design-only words on the phone tree');
  await g.tap('tree-back');
  await g.waitNoScreen();
  await g.tap('bonus-counter');
  await g.waitScreen('tree');
  env.check((await g.status()).screen === 'tree', 'on the phone the Bonus counter opens the tree');
  // Build 15.0: the map area ends just above the details panel (no empty band between them), also on a tall screen where
  // the map is shorter than the room there is.
  for (const h of [844, 1400]) {
    await g.page.mobileViewport(390, h); await sleep(300);
    const gap = await g.run(() => {
      const wrap = document.querySelector('[data-test="dialog"] [data-test="tree-map"]').parentElement.getBoundingClientRect();
      const det = document.querySelector('[data-test="tree-details"]').getBoundingClientRect();
      return { gap: det.top - wrap.bottom, wrap: wrap.height, map: document.querySelector('[data-test="dialog"] [data-test="tree-map"]').getBoundingClientRect().height };
    });
    env.check(gap.gap >= 0 && gap.gap <= 6.5 && gap.wrap <= gap.map + 0.5, '390 x ' + h + ': the map area ends just above the details panel (' + gap.gap.toFixed(1) + 'px; area ' + Math.round(gap.wrap) + ', map ' + Math.round(gap.map) + ')');
  }
  await g.page.mobileViewport(390, 844); await sleep(200);
  await g.tap('tree-back');
  await g.waitNoScreen();
  // The top bar: Tech tree and Menu (Stats moved into the Menu in Build 15.0); Tech tree opens the tree on the phone too.
  const bar = await g.run(() => ({ tree: !!document.querySelector('[data-test="tree-button"]') && document.querySelector('[data-test="tree-button"]').getBoundingClientRect().width > 0,
    menu: document.querySelector('[data-test="menu-button"]').getBoundingClientRect().width > 0, stats: !!document.querySelector('[data-test="stats-button"]') }));
  env.check(bar.tree && bar.menu && !bar.stats, 'the phone top bar shows Tech tree and Menu, and no Stats button');
  await g.tap('tree-button');
  await g.waitScreen('tree');
  env.check((await g.status()).screen === 'tree', 'on the phone the Tech tree button opens the tree');
  await g.tap('tree-back');
  await g.waitNoScreen();
  await openStats(g, true);
  await g.waitScreen('stats');
  env.check((await g.status()).screen === 'stats', 'Stats opens from the Menu on the phone');
};
flows['phone-tree'].timeout = 120000;

// Screenshots (opt-in: --flow=tree-shots --screenshots=15.0 --browser=brave): the desktop CE map with the node selected
// after a few buys (its boundaries round the eight upgrades it feeds, the Raises row). The maps with a triangle selected come from
// tree-maps, the migration notice from tree-migration.
flows['tree-shots'] = async function (env) {
  const dir = path.join(ROOT, 'screenshots');
  fs.mkdirSync(dir, { recursive: true });
  const saved = [];
  const shot = async (g, what) => { await sleep(500); await g.page.screenshot(path.join(dir, env.shotPrefix + '-' + what + '.png')); saved.push(env.shotPrefix + '-' + what + '.png'); };
  const pick = (g, id) => g.run((id) => document.querySelector('[data-tree-node="' + id + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true })), id);
  const buy = async (g, list) => { for (const [id, n] of list) { await pick(g, id); await sleep(80); for (let i = 0; i < n; i++) await g.click('tree-buy'); } };
  const g = await env.game();
  await importTreeBackup(env, g, 'seed=9', 40000);
  await g.waitScreen('tree');
  await buy(g, [['ce-start', 2], ['ce-load-study-templates', 2], ['ce-desk-follow-ups', 1], ['ce-survey-margin', 1], ['ce-desk-autopilot', 1]]);
  await pick(g, 'ce-start');
  const t = await g.run(pageTree);
  env.check(t.raised.join(' ').split(' ').length === 8 && /Raises/.test(t.raises || ''), 'the node selected: its boundaries hold eight upgrades, the Raises row shows');
  await shot(g, 'desktop-tree-node');
  env.note('saved ' + saved.length + ': ' + saved.join(', '));
};
flows['tree-shots'].timeout = 240000;

// Build 15 (design/tree-v2.md section 6): a Build 14 backup imported through Menu → Import backup. Its tree is redrawn:
// levels over a new cap are refunded to the bank, the old auto-clicker triangle is owned under its new name and line D's
// circle starts at level 2, and the board shows the one-time notice. After a reload the notice is gone. With
// --screenshots=PREFIX it saves PREFIX-migration-notice.png.
const B14_LEVELS = { 'ce-start': 1, 'ce-load-study-templates': 4, 'ce-desk-follow-ups': 3, 'ce-second-analyst': 1, 'ce-single-drop-path': 1, 'ce-queue-sweep': 1,
  'ce-desk-autopilot': 1, 'ce-survey-margin': 4, 'ce-closeout-push': 4, 'ce-data-hygiene': 3, 'ce-sign-off-pay': 3 };
flows['tree-migration'] = async function (env) {
  const g = await env.game();
  await importTreeBackup(env, g, 'seed=9', 5000, false, B14_LEVELS);
  await g.waitScreen('tree'); // the Q1 close: the tree opens on its own, over the notice
  const r = await g.run(() => {
    const n = document.querySelector('[data-test="save-notice"]'), s = window.idlePMState, T = window.IdlePM.tree;
    return { shown: !n.hidden, kind: n.dataset.kind, text: n.textContent, flag: s.tree.redrawn === undefined, bank: s.bonusBank,
      lv: ['ce-load-study-templates', 'ce-data-hygiene', 'ce-sign-off-pay', 'ce-desk-follow-ups', 'ce-closeout-push', 'ce-capacity-planner', 'ce-desk-autopilot'].map((id) => T.level(s, id)).join(),
      over: T.nodes().filter((x) => T.level(s, x.id) > T.cap(s, x.id)).length };
  });
  env.check(r.shown && r.kind === 'redrawn' && /^The tech tree was redrawn\. Your upgrades carried over; any levels above a new cap were refunded\./.test(r.text),
    'a Build 14 backup shows the notice once: "' + r.text.replace(/Dismiss$/, '') + '"');
  env.check(r.lv === '2,2,2,3,4,1,2' && r.over === 0, 'circles over their new cap of 2 come down; the rest are kept; the old auto-clicker triangle is owned as Capacity Planner and Desk Autopilot is at level 2 (' + r.lv + ')');
  // The four removed levels at their plain prices (no ownedGrowth): Templates levels 3 and 4 (2,300 + 3,690), Data Hygiene
  // and Sign-off Pay level 3 (3,460 each) = 12,910 on top of the 5,000 bank.
  env.check(r.bank === 17910 && r.flag, 'the removed levels are refunded to the bank at their plain prices: 5,000 + 12,910 = ' + Math.round(r.bank) + '; the flag is gone from the game');
  const counts = await g.run(pageTree);
  env.check(counts.counts[0] === '12 / 29', 'the CE tab counts the migrated unlocks: ' + counts.counts[0]);
  if (env.shots) {
    await g.click('tree-back');
    await g.waitNoScreen();
    const dir = path.join(ROOT, 'screenshots'); fs.mkdirSync(dir, { recursive: true });
    const f = env.shotPrefix + '-migration-notice.png';
    await sleep(400);
    await g.page.screenshot(path.join(dir, f));
    env.note('saved ' + f);
  }
  // Saved without the flag: a reload says nothing.
  await g.page.reload();
  await g.waitStart();
  await g.click('start-continue');
  await sleep(600);
  const again = await g.run(() => { const n = document.querySelector('[data-test="save-notice"]'); return { shown: !n.hidden, kind: n.dataset.kind || '' }; });
  env.check(!(again.shown && again.kind === 'redrawn'), 'after a reload the notice does not come back');
};
flows['tree-migration'].timeout = 120000;

// Every milestone's map, desktop and phone, measured in the browser (real text and shape boxes, src/tree.js checkDrawing):
// only straight and 45 degree lines, no crossings, no label touching a label, shape or line, everything inside the map;
// with each triangle selected, its CAPS +3 label touches nothing either. Something is owned on every tab. With
// --screenshots=PREFIX it saves PREFIX-desktop-tree-<stage>.png and PREFIX-phone-tree-<stage>.png (390 x 1200, so the whole
// map shows; at 390 x 844 the popup body scrolls).
function pageTreeBoxes() {
  const map = document.querySelector('[data-test="dialog"] [data-test="tree-map"]');
  const box = (e) => { const b = e.getBBox(); return [b.x, b.y, b.x + b.width, b.y + b.height]; };
  // The letters themselves (a text's box has the font's room above and below them): each text's own ascent and descent.
  const pen = document.createElement('canvas').getContext('2d');
  const rows = (e) => Array.from(e.matches('text') ? [e] : e.querySelectorAll('text'), ink); // each line of text by itself
  const ink = (e) => Array.from(e.matches('text') ? [e] : e.querySelectorAll('text')).filter((t) => !t.closest('[transform*="rotate"]')).map((t) => { const c = getComputedStyle(t), b = t.getBBox(), y = parseFloat(t.getAttribute('y')); pen.font = c.fontWeight + ' ' + c.fontSize + ' ' + c.fontFamily; const m = pen.measureText(t.textContent); return [b.x, y - m.actualBoundingBoxAscent, b.x + b.width, y + m.actualBoundingBoxDescent]; })
    .reduce((a, b) => a ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] : b, null) || undefined;
  // The drawing's own size on screen (the SVG fills the map area; its viewBox is scaled to fit, centred).
  const vb = map.viewBox.baseVal, wrap = map.parentElement.getBoundingClientRect(), ctm = map.getScreenCTM(), r = { width: vb.width * ctm.a, height: vb.height * ctm.d };
  // Rendered text sizes in CSS pixels: the font size in map units times the map's scale.
  const px = (sel) => Math.min.apply(null, Array.from(map.querySelectorAll(sel), (e) => parseFloat(getComputedStyle(e).fontSize) * map.getScreenCTM().a));
  const splits = Array.from(map.querySelectorAll('[data-test="tree-splitter"]'));
  return { route: map.getAttribute('data-route'), x0: vb.x, y0: vb.y, w: vb.width, h: vb.height,
    size: { map: [r.width, r.height], wrap: [wrap.width, wrap.height], name: px('text.tt-name'), lv: px('text.tt-lv'), line: px('text.tt-line') },
    splitters: splits.map((e) => ({ filled: getComputedStyle(e.querySelector('circle')).fill !== 'none', ways: +e.getAttribute('data-ways'), focusable: e.hasAttribute('tabindex') || !!e.querySelector('[tabindex]'), hidden: e.getAttribute('aria-hidden') === 'true' })),
    raised: Array.from(map.querySelectorAll('[data-test="tree-raised"]'), (e) => e.getAttribute('data-raised')),
    shapes: Array.from(map.querySelectorAll('.tt-shape'), (e) => ({ id: e.getAttribute('data-shape'), box: box(e) })),
    labels: Array.from(map.querySelectorAll('.tt-lab'), (e) => ({ id: e.getAttribute('data-lab'), box: box(e), ink: ink(e), rows: rows(e) }))
      .concat(Array.from(map.querySelectorAll('text.tt-line'), (e) => ({ id: e.textContent + ' (line name)', box: box(e), ink: ink(e), rows: rows(e), heading: true }))),
    band: Array.from(map.querySelectorAll('text.tt-caps'), (e) => ({ id: 'CAPS +3', box: box(e), ink: ink(e) })),
    leaders: map.querySelectorAll('[data-test="tree-caps-leader"]').length,
    // The drafting texts (dimension, sheet numbers), measured on screen and mapped back to map units (the dimension may be
    // rotated, which getBBox does not include).
    decor: Array.from(map.querySelectorAll('.tt-decor text'), (e) => {
      const inv = map.getScreenCTM().inverse(), r = e.getBoundingClientRect();
      const a = new DOMPoint(r.left, r.top).matrixTransform(inv), b = new DOMPoint(r.right, r.bottom).matrixTransform(inv);
      return { id: e.getAttribute('data-decor'), box: [a.x, a.y, b.x, b.y], ink: ink(e) };
    }),
    dash: Array.from(map.querySelectorAll('path[data-seg]'), (e) => e.getAttribute('stroke-dasharray') || '') };
}
const treeModule = () => require(path.join(ROOT, 'src/tree.js'));
const TREE_BUYS = (st) => [[st + '-start', 1]].concat(treeModule().nodes(st).filter((n) => n.kind === 'upgrade' && n.pos === 0).map((n) => [n.id, 1]))
  .concat([[treeModule().nodes(st).find((n) => n.line === 0 && n.pos === 1).id, 1]]);
flows['tree-maps'] = async function (env) {
  const T = treeModule();
  const dir = path.join(ROOT, 'screenshots');
  if (env.shots) fs.mkdirSync(dir, { recursive: true });
  const saved = [];
  const pick = (g, id) => g.run((id) => document.querySelector('[data-tree-node="' + id + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true })), id);
  const routes = { ce: 'corners', design: 'staircase', permit: 'fan', construction: 'grid', activation: 'uturn' };
  for (const kind of ['wide', 'phone']) {
    const g = kind === 'wide' ? await env.game() : await env.touchGame();
    if (kind === 'phone') { g.touch = true; await g.page.mobileViewport(390, 844); }
    await importTreeBackup(env, g, 'seed=9', 5000000); // a large bank: the flow buys a few unlocks on every tab
    await g.waitScreen('tree');
    for (const st of T.STAGES) {
      await (g.touch ? g.tap('tree-tab-' + st) : g.click('tree-tab-' + st));
      for (const [id, n] of TREE_BUYS(st)) { await pick(g, id); for (let i = 0; i < n; i++) await g.click('tree-buy'); }
      const problems = [];
      const check = (m, sel) => {
        const d = T.drawingOf(st, kind);
        d.shapes = m.shapes.concat(d.shapes.filter((x) => /^split/.test(x.id))); d.labels = m.labels.concat(m.band).concat(m.decor);
        T.checkDrawing(d).forEach((p) => problems.push((sel ? '[' + sel + ' selected] ' : '') + p));
      };
      const m = await g.run(pageTreeBoxes);
      const total = T.nodes(st).length, splits = T.nodes(st).some((n) => n.branch === 'S') ? '2,2' : '2';
      env.check(total === (st === 'ce' || st === 'construction' ? 29 : 27) && m.route === routes[st] && m.shapes.length === total && m.labels.length === total + 4, kind + ' ' + st + ': the "' + m.route + '" layout, ' + total + ' unlocks with their labels and 4 line names');
      env.check((st === 'ce' || st === 'construction') === (splits === '2,2') && m.splitters.map((x) => x.ways).join(',') === splits && m.splitters.every((x) => x.hidden && !x.focusable && !x.filled),
        kind + ' ' + st + ': a 2-way splitter at each split (' + splits + '), an outline only, never filled (not focusable)');
      env.check(m.dash.length && m.dash.every((x) => /^(9 5|12 4 2 4|5 4|2 4 8 4)$/.test(x)), kind + ' ' + st + ': no solid lines: every line in its dashes');
      env.check(kind === 'phone' || (m.decor.some((x) => x.id === 'dimension') && m.decor.filter((x) => /^sheet /.test(x.id)).length === 5),
        kind + ' ' + st + ': the drafting details (a dimension and five sheet numbers) are drawn and measured');
      const sz = m.size;
      if (kind === 'wide') {
        env.check(sz.name >= 11.99 && sz.lv >= 9.99 && sz.line >= 9.99, kind + ' ' + st + ': names show at ' + sz.name.toFixed(2) + 'px, levels ' + sz.lv.toFixed(2) + 'px, line names ' + sz.line.toFixed(2) + 'px');
        env.check(sz.map[0] <= sz.wrap[0] + 0.5 && sz.map[1] <= sz.wrap[1] + 0.5 && (sz.map[0] >= sz.wrap[0] - 2 || sz.map[1] >= sz.wrap[1] - 2),
          kind + ' ' + st + ': the map fills its area (' + sz.map.map(Math.round).join(' x ') + ' in ' + sz.wrap.map(Math.round).join(' x ') + ')');
      }
      check(m, '');
      await pick(g, st + '-start');
      const mn = await g.run(pageTreeBoxes);
      if (mn.raised.join(' ') !== T.feeds(st).join(' ') || mn.raised.length !== 4 || mn.band.length) problems.push('the node selected: its boundaries hold ' + mn.raised.join(' | '));
      check(mn, st + '-start');
      for (const tri of T.nodes(st).filter((n) => n.kind === 'tri')) {
        await pick(g, tri.id);
        const mb = await g.run(pageTreeBoxes);
        if (mb.band.length !== 1 || mb.leaders !== 1) problems.push('no CAPS +3 label on a leader with ' + tri.id + ' selected');
        if (mb.raised.length !== 1 || mb.raised[0] !== tri.span.join(' ')) problems.push(tri.id + ' selected: its boundary holds ' + mb.raised.join(' | ') + ', not ' + tri.span.join(', '));
        check(mb, tri.id);
      }
      env.check(!problems.length, kind + ' ' + st + ': the map follows the drawing rules' + (problems.length ? ': ' + [...new Set(problems)].slice(0, 12).join('; ') : ''));
      const owned = await g.run(() => document.querySelectorAll('[data-test="dialog"] [data-look="owned"]').length);
      env.check(owned >= 3, kind + ' ' + st + ': something is owned (' + owned + ' unlocks)');
      // Shots: the five desktop maps; on the phone Capacity Engineering and Activation (the first and the longest).
      if (env.shots && (kind === 'wide' || st === 'ce' || st === 'activation')) {
        await pick(g, T.nodes(st).find((n) => n.kind === 'tri' && n.line === 0).id);
        await sleep(400);
        const f = env.shotPrefix + '-' + (kind === 'wide' ? 'desktop' : 'phone') + '-tree-' + st + '.png';
        // On a phone the map is taller than the popup body (it scrolls): the shot uses a taller screen of the same width.
        if (kind === 'phone') { await g.page.mobileViewport(390, 1400); await sleep(400); }
        await g.page.screenshot(path.join(dir, f));
        if (kind === 'phone') { await g.page.mobileViewport(390, 844); await sleep(200); }
        saved.push(f);
      }
    }
    // The smallest desktop window the tree is made for (Build 15.0): at 1366 x 768 the frame fits without scrolling the page,
    // and every map still shows names at 12px or more and levels at 10px or more.
    if (kind === 'wide') {
      await g.page.viewport(1366, 768, false);
      await sleep(300);
      const f = await g.run(pageFrame);
      const page = await g.run(() => { const r = document.querySelector('[data-test="dialog"]').getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: innerWidth, h: innerHeight, sx: scrollX, sy: scrollY }; });
      env.check(f.size === treeFrame(1366, 768) && page.l >= 0 && page.t >= 0 && page.r <= page.w && page.b <= page.h && !page.sx && !page.sy,
        '1366 x 768: the tree frame is ' + f.size + ', wholly inside the window, the page not scrolled (' + JSON.stringify(page) + ')');
      for (const st of T.STAGES) {
        await g.click('tree-tab-' + st);
        const sz = (await g.run(pageTreeBoxes)).size;
        env.check(sz.name >= 11.99 && sz.lv >= 9.99 && sz.line >= 9.99 && (sz.map[0] >= sz.wrap[0] - 2 || sz.map[1] >= sz.wrap[1] - 2),
          '1366 x 768 ' + st + ': names ' + sz.name.toFixed(2) + 'px, levels ' + sz.lv.toFixed(2) + 'px, the map ' + sz.map.map(Math.round).join(' x ') + ' in ' + sz.wrap.map(Math.round).join(' x '));
      }
      await g.page.viewport(1440, 900, false);
      await sleep(200);
    }
  }
  if (saved.length) env.note('saved ' + saved.length + ': ' + saved.join(', '));
};
flows['tree-maps'].timeout = 300000;
// Every unlock of a map selected in turn, with everything affordable: the ring round it and the rings round the others as they
// are drawn, and the letters of every text: a clear gap between them, on all five maps. Nothing is cut off or shortened.
async function treeRings(env, size) {
  const T = treeModule(), phone = size[0] <= 600, kind = phone ? 'phone' : 'wide', g = phone ? await env.touchGame() : await env.game(), at = kind + ' '; let n = 0, least = 99, who = ''; const near = [[999, ''], [999, '']];
  if (phone) { g.touch = true; await g.page.mobileViewport(size[0], size[1]); }
  await importTreeBackup(env, g, 'seed=9', 5000000); await g.waitScreen('tree');
  for (const st of T.STAGES) { const bad = [];
    await (phone ? g.tap('tree-tab-' + st) : g.click('tree-tab-' + st));
    for (const own of [0, 1, 2]) { // nothing owned; each line's first ones; all of it, at two-figure levels
      await g.run((st, own) => { const s = window.idlePMState, T = window.IdlePM.tree; T.nodes(st).forEach((x) => { s.tree.levels[x.id] = own === 2 ? T.cap(s, x.id) : own && x.pos === 0 ? 1 : 0; }); if (own) s.tree.levels[st + '-start'] = 1; if (own === 2) T.nodes(st).forEach((x) => { s.tree.levels[x.id] = T.cap(s, x.id); }); }, st, own);
      for (const node of T.nodes(st)) {
        await g.run((id) => document.querySelector('[data-tree-node="' + id + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true })), node.id);
        const m = await g.run(pageTreeBoxes), v = await g.run(() => { const map = document.querySelector('[data-test="dialog"] [data-test="tree-map"]'), half = (e) => parseFloat(getComputedStyle(e).strokeWidth) / 2;
          return { sel: map.querySelectorAll('[data-test="tree-selected"]').length, names: Array.from(map.querySelectorAll('.tt-lab'), (e) => [e.dataset.lab, Array.from(e.querySelectorAll('.tt-name'), (t) => t.textContent).join(' ').replace(/- /g, '-')]), rings: Array.from(map.querySelectorAll('[data-test="tree-selected"], .tt-afford')).map((e) => { const id = e.closest('.tt-node').dataset.treeNode, k = half(e), a = (q) => parseFloat(e.getAttribute(q)); return e.tagName === 'circle' ? { id, x: a('cx'), y: a('cy'), r: a('r') + k } : { id, box: [a('x') - k, a('y') - k, a('x') + a('width') + k, a('y') + a('height') + k] }; }) }; });
        n++; if (v.sel !== 1) bad.push(node.id + ': ' + v.sel + ' selected rings');
        v.names.forEach(([id, t]) => { if (t !== T.node(id).name) bad.push(id + ' reads "' + t + '"'); });
        const side = T.drawingOf(st, kind).side, scale = T.layout(st, kind).scale; // two texts on one row never read as one, the selected (bold) name included
        m.labels.forEach((l, i) => m.labels.slice(i + 1).forEach((o) => { const q = T.sideGap(l.rows, o.rows), h = l.heading || o.heading; if (h ? q * scale < near[1][0] : q * scale < near[0][0]) near[h ? 1 : 0] = [q * scale, l.id + ' and ' + o.id]; if (q < (h ? side.heading : side.name)) bad.push(l.id + ' and ' + o.id + ' read as one line: ' + (q * scale).toFixed(1) + 'px'); }));
        m.labels.concat(m.band, m.decor).forEach((l) => { v.rings.forEach((o) => { const d = T.ringGap(l.ink || l.box, o); if (d < least) { least = d; who = l.id + ' at the ring of ' + o.id; } if (d < (phone ? 1.5 : 2)) bad.push(l.id + ' is ' + d.toFixed(1) + ' from the ring of ' + o.id); });
          if (l.box[0] < m.x0 || l.box[2] > m.x0 + m.w || (l.ink || l.box)[1] < m.y0 || (l.ink || l.box)[3] > m.y0 + m.h) bad.push(l.id + ' leaves the map'); });
      } }
    env.check(!bad.length, at + st + ': every text keeps clear of every ring ' + JSON.stringify([bad.length, [...new Set(bad)].slice(0, 8)])); }
  env.note(at + n + ' selections; the least gap to a ring ' + least.toFixed(1) + ' (' + who + '); side by side ' + near.map((x) => x[0].toFixed(1) + 'px (' + x[1] + ')').join(', beside a heading '));
}
flows['tree-rings-1440'] = (env) => treeRings(env, [1440, 900]); flows['tree-rings-1440'].timeout = 240000;
flows['tree-rings-390'] = (env) => treeRings(env, [390, 844]); flows['tree-rings-390'].timeout = 240000;

// The quarterly budget: a backup at the Q1 close's March recap; the month banner shows "Quarterly budget +X" (3% of the
// quarter's raw passings) beside the month-end payout. With --screenshots=PREFIX it saves PREFIX-recap-quarterly-budget.png.
flows['quarter-budget'] = async function (env) {
  const g = await env.game();
  await importTreeBackup(env, g, 'seed=9', null, true);
  await g.waitScreen('recap');
  const r = await g.run(() => {
    const s = window.idlePMState, d = document.querySelector('[data-test="dialog"]'), b = d.querySelector('[data-test="quarter-budget"]');
    return { budget: s.recap.quarter, text: b ? b.textContent : null, tip: b ? b.getAttribute('data-tip') : null, bank: s.bonusBank, payout: s.recap.payout };
  });
  const want = r.budget ? 'Quarterly budget +' + r.budget.budget.toLocaleString('en-US') : '(none)';
  env.check(!!r.budget && r.budget.quarter === 1 && r.budget.budget === Math.round(r.budget.rawPassings * 0.03) && r.budget.budget > 0,
    'the Q1 close pays 3% of the quarter\'s ' + (r.budget ? r.budget.rawPassings : '?') + ' raw passings: ' + (r.budget ? r.budget.budget : '?'));
  env.check(r.text && r.text.indexOf(want) === 0 && /whether or not the goals were met/.test(r.tip), 'the March recap shows "' + (r.text || '').replace(/\..*/, '') + '" with its tooltip');
  if (env.shots) {
    const dir = path.join(ROOT, 'screenshots'); fs.mkdirSync(dir, { recursive: true });
    const f = env.shotPrefix + '-recap-quarterly-budget.png';
    await g.page.screenshot(path.join(dir, f));
    env.note('saved ' + f);
  }
};

// ---------- release 13.1: the look (milestone colours, textures) and the issue result stamp ----------
const MS_COLORS = { ce: '90, 184, 255', design: '184, 232, 106', permit: '255, 143, 192', construction: '255, 181, 71', activation: '57, 242, 195' };
// The stamp popup as it shows: which word, where, how it moves, what dims, what is announced, and whether time stands still.
function pageStamp() {
  const d = document.querySelector('[data-test="dialog"]'), st = d.querySelector('[data-test="issue-stamp"]');
  const chosen = d.querySelector('[data-result="chosen"]'), other = d.querySelector('[data-result="other"]');
  const ink = st && getComputedStyle(st.firstElementChild);
  const live = d.querySelector('[data-test="issue-result-live"]');
  const sr = st && st.getBoundingClientRect(), cr = chosen && chosen.getBoundingClientRect();
  // The outcome box under the cards (desktop since the 13.1 follow-up, phone since 13.1): what happened in bold, and on
  // Risky what did not happen, dimmed under it.
  const box = d.querySelector('[data-test="choice-detail"]'), row = d.querySelector('[data-test="choices"]');
  const bb = box && box.offsetParent ? box.getBoundingClientRect() : null, nm = box && box.querySelector('.pd-name'), offs = box ? Array.from(box.querySelectorAll('.pd-eff.off')) : [];
  const bar = d.querySelector('[data-test="action-bar"]');
  // Above the action bar, or (the phone's stacked rows, Build 15.0) further down the popup body, which then scrolls to it.
  const body = d.querySelector('[data-test="popup-body"]'), scrolls = !!body && body.scrollHeight > body.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(body).overflowY);
  const outcome = { shown: !!bb, below: !!(bb && row && bb.top >= row.getBoundingClientRect().bottom - 0.5 && (bb.bottom <= bar.getBoundingClientRect().top + 0.5 || scrolls)),
    name: nm ? nm.textContent : '', bold: nm ? +getComputedStyle(nm).fontWeight >= 700 : false, offs: offs.length, offOpacity: offs.length ? +getComputedStyle(offs[0]).opacity : null };
  const seen = !!(sr && sr.width > 40 && getComputedStyle(st).display !== 'none' && getComputedStyle(st).opacity === '1' &&
    sr.left + sr.width / 2 > cr.left && sr.left + sr.width / 2 < cr.right && sr.top + sr.height / 2 > cr.top && sr.top + sr.height / 2 < cr.bottom);
  return { seen: seen, size: sr ? Math.round(sr.width) + 'x' + Math.round(sr.height) : '', screen: d.getAttribute('data-test-screen'), word: st ? st.textContent : null, kind: st && st.getAttribute('data-stamp'), motion: st && st.getAttribute('data-motion'),
    anim: st && getComputedStyle(st).animationName, inChosen: !!(chosen && st && chosen.contains(st)), chosen: chosen && chosen.getAttribute('data-test'),
    otherOpacity: other ? +getComputedStyle(other).opacity : null, off: d.querySelectorAll('[data-test="issue-row-off"]').length,
    live: live ? live.textContent : null, liveRole: live && live.getAttribute('aria-live'), mask: ink ? (ink.maskImage || ink.webkitMaskImage || '') : '',
    font: ink ? ink.fontFamily + ' ' + ink.fontWeight + ' ' + ink.fontSize : '', outcome: outcome, paused: window.idlePMState.paused, simMs: window.idlePMState.simMs,
    phase: window.idlePMState.phase, issues: window.idlePMState.issueLog.length, focus: document.activeElement && document.activeElement.getAttribute('data-test') };
}
// A fresh run at Week 1 on a phone (taps only).
async function phoneWeek1(env, query) {
  const g = await phoneGame(env, query);
  g.touch = true;
  await g.waitScreen('opening');
  await g.tap('opening-pick', 0, 'dialog'); await g.tap('opening-take');
  await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await g.tap('main-action');
  await g.waitFor(() => window.idlePMState.phase === 'running', [], 5000, 'week running');
  return g;
}
// The result of an issue: confirming Safe or Risky keeps the popup open with a stamp on the chosen card (FILED, APPROVED,
// DENIED), the other card faded, the outcome that did not happen dimmed, the board paused. Build 14.0: it stays up until
// Continue (no automatic close): Continue has focus, so Enter, Space or Escape close it; a click on a card or a held key
// that confirmed does not; reduced motion fades the stamp in.
// Fixtures: the Risky odds are set to 100% or 0% through window.idlePMState so each stamp shows.
const STAY_MS = 2600; // longer than the 13.1 automatic close (1.2 s after the stamp)
async function resultKey(g, key) {
  // A key on the focused element (Continue): a real key in Brave, a dispatched one in headless Firefox (no window focus).
  if (g.env.browser.name !== 'firefox') return g.page.key(key);
  await g.run((k) => { const t = document.activeElement || document.body; t.dispatchEvent(new KeyboardEvent('keydown', { key: k === 'Space' ? ' ' : k, bubbles: true, cancelable: true })); }, key);
}
flows['issue-stamp'] = async function (env) {
  const dir = path.join(ROOT, 'screenshots');
  if (env.shots) fs.mkdirSync(dir, { recursive: true });
  const saved = [];
  env.note('fixtures: Risky odds set to 100% / 0% through window.idlePMState');
  const closed = (g) => g.waitFor(() => document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen') !== 'issue-result', [], 3000, 'the result closed');
  for (const kind of ['wide', 'phone']) {
    const phone = kind === 'phone';
    const g = phone ? await phoneWeek1(env, 'seed=4&week=6&issueChance=1') : await env.game();
    if (!phone) await g.startWeek1('seed=4&week=6&issueChance=1');
    await (phone ? g.phoneSpeed('fast') : g.speed('fast'));
    const press = (hook, i, w) => phone ? g.tap(hook, i, w) : g.click(hook, i, w);
    const atIssue = () => !!document.querySelector('[data-test="dialog"][data-test-screen="issue"]');
    // [the card, Risky odds (null: Safe), the stamp, how it is closed]
    const rounds = [['issue-safe', null, 'filed', 'continue'], ['issue-risky', 1, 'approved', 'Escape'], ['issue-risky', 0, 'denied', 'Enter']];
    for (const [card, odds, want, how] of rounds) {
      await g.playUntil(atIssue, [], { stopAtIssue: true, timeout: 60000, label: 'an issue (' + want + ')' });
      if (odds !== null) await g.run((p) => { window.idlePMState.issue.options.find((o) => o.kind === 'risky').chance = p; }, odds);
      const motion = how === 'Enter'; // the third round runs with reduced motion
      if (motion) await g.run(pageReducedMotion, true);
      await press(card, 0, 'dialog'); await press('issue-confirm');
      await g.waitScreen('issue-result');
      await sleep(450);
      const a = await g.run(pageStamp);
      const word = { filed: 'FILED', approved: 'APPROVED', denied: 'DENIED' }[want];
      env.check(a.word === word && a.kind === want && a.inChosen && a.chosen === card && a.seen, kind + ': the ' + word + ' stamp shows across the middle of the chosen card (' + JSON.stringify({ word: a.word, chosen: a.chosen, size: a.size, seen: a.seen }) + ')');
      env.check(a.otherOpacity !== null && a.otherOpacity <= 0.4 && a.off === (odds === null ? 0 : 1), kind + ' ' + want + ': the other card fades (' + a.otherOpacity + ') and the outcome that did not happen dims (' + a.off + ' row)');
      const ob = a.outcome;
      env.check(ob.shown && ob.below && ob.bold && ob.name.length > 0 && ob.offs === (odds === null ? 0 : 1) && (odds === null || ob.offOpacity <= 0.5),
        kind + ' ' + want + ': the outcome box under the cards: "' + ob.name + '" in bold' + (odds === null ? '' : ', the other outcome dimmed under it (' + ob.offOpacity + ')'));
      env.check(new RegExp('^' + word.charAt(0) + word.slice(1).toLowerCase() + ': ').test(a.live) && a.liveRole === 'polite', kind + ' ' + want + ': announced once, politely: "' + a.live + '"');
      env.check(/data:image\/png;base64,iVBOR/.test(a.mask) && /Space Mono/.test(a.font) && /700/.test(a.font), kind + ' ' + want + ': inked (an inline PNG mask, ' + a.mask.length + ' chars), ' + a.font);
      env.check(a.focus === 'issue-result-continue', kind + ' ' + want + ': Continue has focus (' + a.focus + ')');
      if (motion) {
        env.check(a.motion === 'fade' && a.anim === 'stamp-fade', kind + ': with reduced motion the stamp fades in (' + a.motion + ', ' + a.anim + ')');
        await g.run(pageReducedMotion, false);
      } else env.check(a.motion === 'slam' && a.anim === (phone ? 'stamp-slam-row' : 'stamp-slam'), kind + ' ' + want + ': the stamp slams in (' + (phone ? 'in its own band in the row, ' : '') + a.anim + ')');
      if (env.shots) { const f = env.shotPrefix + '-' + (phone ? 'phone' : 'desktop') + '-issue-' + want + '.png'; await g.page.screenshot(path.join(dir, f)); saved.push(f); }
      // A click or tap on a card does not close it; nor does waiting.
      await press(card, 0, 'dialog');
      await sleep(STAY_MS);
      const b = await g.run(pageStamp);
      env.check(b.screen === 'issue-result' && b.paused && b.simMs === a.simMs, kind + ' ' + want + ': it stays up (a ' + (phone ? 'tap' : 'click') + ' on the card, then ' + STAY_MS + 'ms) and the board stays paused');
      if (!phone) await g.page.move(4, 4); // off the card: a card's tooltip would take the first Escape
      await sleep(150);
      const t0 = Date.now();
      if (how === 'continue') await press('issue-result-continue'); else await resultKey(g, how);
      await closed(g);
      const c = await g.run(pageStamp);
      env.check(Date.now() - t0 < 900 && !c.paused && c.phase === 'running', kind + ' ' + want + ': ' + (how === 'continue' ? (phone ? 'a tap' : 'a click') + ' on Continue' : how) + ' closes it and the week runs on (' + (Date.now() - t0) + 'ms)');
    }
    // In Brave, Enter held down on Confirm confirms once and does not close the result; Space then closes it.
    if (!phone && g.env.browser.name !== 'firefox') {
      await g.playUntil(atIssue, [], { stopAtIssue: true, timeout: 60000, label: 'an issue (held Enter)' });
      await press('issue-safe', 0, 'dialog');
      await g.run(() => document.querySelector('[data-test="issue-confirm"]').focus());
      await g.page.holdKey('Enter', 8);
      await g.waitScreen('issue-result');
      await sleep(400);
      env.check((await g.run(pageStamp)).screen === 'issue-result', kind + ': a held Enter confirms once and does not close the result');
      await g.page.key('Space');
      await closed(g);
      env.check(!(await g.run(pageStamp)).paused, kind + ': Space on Continue closes it');
    } else if (!phone) env.hand('a held Enter on Confirm does not also close the issue result (headless Firefox gives the page no focus; checked in Brave)');
  }
  if (saved.length) env.note('saved ' + saved.length + ': ' + saved.join(', '));
};
flows['issue-stamp'].timeout = 240000;

// The look: milestone colours on the desktop column headers, the phone stage tabs and the tech tree tabs; the vellum grain
// under the board sheet and the popups; the section hatch on locked tree unlocks. With --screenshots=PREFIX it saves
// PREFIX-desktop-board.png, PREFIX-phone-board.png, PREFIX-desktop-tree-tabs.png, PREFIX-phone-tree-tabs.png and
// PREFIX-desktop-tree-locked.png (a locked unlock selected) and PREFIX-phone-tree-details.png (Capacity Desk selected).
function pageLook() {
  const css = (el, p) => el ? getComputedStyle(el)[p] : '';
  const heads = Array.from(document.querySelectorAll('[data-test="board"] > [data-stage]')).filter((c) => c.getAttribute('data-stage') !== 'cleared').map((c) => {
    const b = c.querySelector('[data-test="station-badge"]'), h = c.querySelector('.col-head h2');
    return { stage: c.getAttribute('data-stage'), ring: css(b, 'borderTopColor'), code: css(b, 'color'), line: css(h, 'boxShadow'), neck: c.classList.contains('bottleneck'), shown: !!c.offsetParent };
  });
  const tabs = Array.from(document.querySelectorAll('[data-test="stage-tab"]')).filter((t) => t.getAttribute('data-stage') !== 'cleared').map((t) => {
    const b = t.querySelector('.badge');
    return { stage: t.getAttribute('data-stage'), on: t.getAttribute('aria-selected') === 'true', ring: css(b, 'borderTopColor'), code: css(b, 'color'), fill: css(b, 'backgroundColor'), neck: t.classList.contains('neck'), shown: !!t.offsetParent };
  });
  const tree = Array.from(document.querySelectorAll('[data-test^="tree-tab-"]')).map((t) => {
    const b = t.querySelector('.tt-badge');
    return { stage: t.getAttribute('data-test').slice(9), on: t.getAttribute('aria-selected') === 'true', code: css(b, 'color'), fill: css(b, 'backgroundColor'), ring: css(b, 'borderTopColor') };
  });
  const locked = Array.from(document.querySelectorAll('[data-test="tree-node"][data-look="locked"]'));
  return { heads, tabs, tree, body: css(document.body, 'backgroundImage'), dialog: getComputedStyle(document.querySelector('[data-test="dialog"]'), '::before').backgroundImage, // 16.1: the fill is on ::before
    locked: locked.length, hatched: locked.filter((n) => { const sh = n.querySelector('.tt-shape'); return sh.getAttribute('data-texture') === 'hatch' && /url\(.*#tt-hatch/.test(sh.firstElementChild.getAttribute('fill') || ''); }).length,
    unhatched: document.querySelectorAll('[data-test="tree-node"]:not([data-look="locked"]) [data-texture]').length, pattern: !!document.querySelector('[data-test="tree-map"] pattern#tt-hatch') };
}
// The grain (since the 13.1 follow-up) is on two surfaces only: the board sheet (body) and the popup background (#dialog).
// Every panel, card, strip and button of some size that is shown on them has a solid fill (no fill at all is fine: it shows
// the surface it sits on, like the popup's text), so the grain never shows through a part-opaque fill.
function pageGrainOnly() {
  const withGrain = [], seeThrough = {};
  document.querySelectorAll('body, body *').forEach((e) => {
    const cs = getComputedStyle(e);
    // Since 16.1 a popup's fill (and its grain) is on its ::before, clipped to the chamfered corners: it counts as the popup's.
    if (/grain\.png/.test(cs.backgroundImage) || /grain\.png/.test(getComputedStyle(e, '::before').backgroundImage)) withGrain.push(e === document.body ? 'body' : e.id ? '#' + e.id : e.tagName);
    if (e === document.body || !e.offsetParent) return;
    const r = e.getBoundingClientRect(); if (r.width < 30 || r.height < 14) return;
    const m = cs.backgroundColor.match(/rgba\(([^)]+)\)/), a = m ? +m[1].split(',')[3] : 1;
    if (a > 0 && a < 1) { const k = (typeof e.className === 'string' && e.className ? e.className.split(' ')[0] : e.tagName) + ' ' + cs.backgroundColor; seeThrough[k] = 1; }
  });
  return { withGrain: withGrain, seeThrough: Object.keys(seeThrough) };
}
// The bottleneck (since the 13.1 follow-up), desktop column or phone stage tab: the badge keeps its milestone colour, a
// white ring sits outside it with a gap, glowing white and pulsing every 2 s; the label under it is BOTTLENECK in white; the
// column's frame is white. The reduced-motion rule stops the pulse and keeps a glow: a page opened from file:// may not read
// its own style sheet's rules, so neckStill reads styles.css from disk instead.
function pageNeck(phone) {
  const host = phone ? document.querySelector('[data-test="stage-tab"].neck') : document.querySelector('[data-test="board"] > .col.bottleneck');
  if (!host) return null;
  const b = host.querySelector('.badge'), a = getComputedStyle(b, '::after'), bs = getComputedStyle(b), lab = host.querySelector('[data-test="neck-label"]');
  const col = document.querySelector('[data-test="board"] > .col.bottleneck'), fr = col && col.querySelector(phone ? '.col-frame > .fr' : '.trough > .fr');
  const labels = phone ? Array.from(document.querySelectorAll('[data-test="stage-tab"] .stab-n')).map((e) => e.getBoundingClientRect()) : [];
  const lr = lab && lab.getBoundingClientRect(), overlap = labels.filter((r) => lr && r !== lr && r.left < lr.right - 0.5 && r.right > lr.left + 0.5 && Math.abs(r.top - lr.top) < 4).length - 1;
  const ms = getComputedStyle(host).getPropertyValue('--ms').trim();
  const hexRgb = (h) => { h = h.replace('#', ''); return 'rgb(' + [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ') + ')'; };
  return { stage: host.getAttribute('data-stage'), ring: bs.borderTopColor, want: hexRgb(ms), shadow: bs.boxShadow, after: a.content !== 'none' && a.content !== 'normal', afterColor: a.borderTopColor, afterW: a.borderTopWidth,
    gap: -parseFloat(a.top) - parseFloat(bs.borderTopWidth) - parseFloat(a.borderTopWidth), glow: /rgba\(255, 255, 255/.test(a.boxShadow), anim: a.animationName, dur: a.animationDuration,
    label: lab ? lab.textContent : '', labelColor: lab ? getComputedStyle(lab).color : '', frame: fr ? getComputedStyle(fr).getPropertyValue('--lc').trim() : '',
    labelOverlap: Math.max(0, overlap), labelInside: !lr || (lr.left >= 0 && lr.right <= innerWidth) };
}
function neckStill() {
  const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8'), at = css.indexOf('@media (prefers-reduced-motion: reduce) {');
  if (at < 0) return false;
  let depth = 0, end = at;
  for (let i = css.indexOf('{', at); i < css.length; i++) { if (css[i] === '{') depth++; else if (css[i] === '}' && --depth === 0) { end = i; break; } }
  return /\.badge\.neck-ring::after\s*\{[^}]*animation:\s*none;[^}]*box-shadow:[^}]*rgba\(255,\s*255,\s*255/.test(css.slice(at, end));
}
flows['look'] = async function (env) {
  const dir = path.join(ROOT, 'screenshots');
  if (env.shots) fs.mkdirSync(dir, { recursive: true });
  const saved = [];
  const shot = async (g, name) => { if (!env.shots) return; const f = env.shotPrefix + '-' + name + '.png'; await g.page.screenshot(path.join(dir, f)); saved.push(f); };
  const rgb = (st) => 'rgb(' + MS_COLORS[st] + ')';
  for (const kind of ['wide', 'phone']) {
    const phone = kind === 'phone';
    const g = phone ? await env.touchGame() : await env.game();
    if (phone) { g.touch = true; await g.page.mobileViewport(390, 844); }
    await importTreeBackup(env, g, 'seed=9', null);
    await g.waitScreen('tree');
    let m = await g.run(pageLook);
    env.check(m.tree.length === 5 && m.tree.every((t) => t.code === (t.on ? 'rgb(18, 15, 28)' : rgb(t.stage)) && (!t.on || t.fill === rgb(t.stage))),
      kind + ': tree tabs in their milestone colours, the current one filled (' + m.tree.map((t) => t.stage + ' ' + t.code + (t.on ? ' on ' + t.fill : '')).join('; ') + ')');
    env.check(/grain\.png/.test(m.dialog), kind + ': the popup body has the vellum grain (' + m.dialog.slice(0, 60) + ')');
    let gr = await g.run(pageGrainOnly);
    env.check(gr.withGrain.join() === 'body,#dialog' && gr.seeThrough.length === 0, kind + ', tree popup: grain on the sheet and the popup background only, and nothing on them is see-through (' + gr.withGrain.join(', ') + (gr.seeThrough.length ? '; see-through: ' + gr.seeThrough.join(', ') : '') + ')');
    env.check(m.pattern && m.locked > 0 && m.hatched === m.locked && m.unhatched === 0, kind + ': every locked tree unlock is hatched and nothing else (' + m.hatched + ' of ' + m.locked + ')');
    await shot(g, (phone ? 'phone' : 'desktop') + '-tree-tabs');
    if (phone && env.shots) {
      // The details panel with a two-line description (Capacity Desk, if the map has it): shown in full above the bar.
      const i = await g.run(() => { const n = Array.from(document.querySelectorAll('[data-test="tree-node"]')); const k = n.findIndex((e) => /Capacity Desk/.test(e.getAttribute('aria-label') || e.textContent)); return k < 0 ? 0 : k; });
      await g.tap('tree-node', i);
      await sleep(300);
      await shot(g, 'phone-tree-details');
    }
    if (!phone) {
      // A locked unlock selected: its hatch shows beside the details panel.
      const id = await g.run(() => document.querySelector('[data-test="tree-node"][data-look="locked"]:not([data-kind="end"])').getAttribute('data-tree-node'));
      await g.run((i) => document.querySelector('[data-tree-node="' + i + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true })), id);
      await sleep(300);
      await shot(g, 'desktop-tree-locked');
    }
    await (phone ? g.tap('tree-back') : g.click('tree-back'));
    await g.waitNoScreen();
    await sleep(300);
    m = await g.run(pageLook);
    env.check(/grain\.png/.test(m.body), kind + ': the board sheet has the vellum grain');
    const nk = await g.run(pageNeck, phone);
    env.check(!!nk && nk.ring === nk.want && !/255, 213, 74/.test(nk.shadow) && nk.after && nk.afterColor === 'rgb(255, 255, 255)' && parseFloat(nk.afterW) >= 3 && Math.abs(nk.gap - 3) < 0.6 && nk.glow,
      kind + ': the bottleneck badge keeps its milestone colour, with a thicker white ring 3px outside it and a white glow (' + JSON.stringify(nk) + ')');
    env.check(!!nk && nk.anim === 'neck-glow' && nk.dur === '2s' && neckStill(), kind + ': the bottleneck glow pulses every 2 s, and stays as a still glow under reduced motion (' + (nk && [nk.anim, nk.dur, neckStill() ? 'still glow' : 'no still glow'].join(', ')) + ')');
    env.check(!!nk && nk.label === 'BOTTLENECK' && nk.labelColor === 'rgb(255, 255, 255)' && /255, ?255, ?255/.test(nk.frame) && nk.labelOverlap === 0 && nk.labelInside,
      kind + ': BOTTLENECK in white under the badge (no overlap with the next label), and the column frame is white (' + nk.label + ', ' + nk.frame + ')');
    gr = await g.run(pageGrainOnly);
    env.check(gr.withGrain.join() === 'body,#dialog' && gr.seeThrough.length === 0, kind + ', board: nothing on the sheet is see-through (' + (gr.seeThrough.join(', ') || 'none') + ')');
    if (!phone) {
      env.check(m.heads.length === 5 && m.heads.every((h) => h.code === rgb(h.stage) && h.ring === rgb(h.stage) && h.line.indexOf(rgb(h.stage)) >= 0 && /-3px/.test(h.line)),
        'desktop: each column header has its code in the milestone colour and a 3px underline in it (' + m.heads.map((h) => h.stage + ' ' + h.code).join('; ') + ')');
      await shot(g, 'desktop-board');
    } else {
      env.check(m.tabs.length === 5 && m.tabs.every((t) => t.on ? t.fill === rgb(t.stage) && t.code === 'rgb(18, 15, 28)' : t.code === rgb(t.stage) && t.ring === rgb(t.stage)),
        'phone: stage tabs in their milestone colours, the current one filled with dark text (' + m.tabs.map((t) => t.stage + (t.on ? ' on ' + t.fill : ' ' + t.code)).join('; ') + ')');
      await shot(g, 'phone-board');
    }
  }
  if (saved.length) env.note('saved ' + saved.length + ': ' + saved.join(', '));
};

// ---------- Build 14: abilities (design/abilities.md) ----------
// Build 14: a backup at Q1 close (week 13 ready, seed 3) owning the given abilities and auto-clickers, with the given slots.
// issueIn: start the week and play on (Safe on other issues) until an issue opens in one of these milestones; the save then
// holds that open issue (up to 8 weeks on). running: start the week and play `running` workdays, then pause.
function abilityBackupFile(dir, opts) {
  if (opts.board) return require(path.join(ROOT, 'tests/ability-board.js')).file(dir, opts.board); // 24.0: a busy board, every ability owned
  const E = require(path.join(ROOT, 'src/engine.js')), SV = require(path.join(ROOT, 'src/save.js')), H = require(path.join(ROOT, 'src/history.js'));
  const AP = require(path.join(ROOT, 'tests/autoplay.js')), AB = require(path.join(ROOT, 'src/abilities.js'));
  const cfg = JSON.parse(JSON.stringify(require(path.join(ROOT, 'src/config.js')))); cfg.autoWeekReport = true;
  const s = AP.playMonth(E, cfg, { seed: 3, strategy: 'good', months: 3 }).state;
  if (s.phase === 'recap') E.continueToNextMonth(s);
  if (s.phase === 'draft') E.pickCard(s, 0);
  (opts.own || []).forEach((id) => { s.tree.levels[AB.get(id).node] = 1; });
  (opts.autos || []).forEach((st) => { s.tree.levels[AB.AUTOS.find((a) => a.stage === st).node] = 1; });
  // 17.0 step 5: with its own auto-clickers or a set hand size (the layout checks), no auto-clicking perk card: the played
  // months deal differently as cards are added, and since Construction's cards they deal Auto-Dialer, a second stopwatch.
  if (opts.autos || opts.perks !== undefined) s.equipped = s.equipped.filter((c) => !E.cardDef(s, c.familyId).effects.some((e) => e.hook === 'auto'));
  s.abilities.slots = (opts.slots || [null, null, null]).slice();
  // 18.0 step 4: Ready cards held before it plays on ([[id, rarity]]), so the issue drawn is built with them.
  (opts.ready || []).forEach((r) => { s.readyCards.push({ familyId: r[0], rarity: r[1] }); });
  if (opts.perks !== undefined) { s.equipped = s.equipped.slice(0, opts.perks); s.nextWeekCards = []; } // a smaller perk hand (layout checks)
  if (opts.chance !== undefined) s.config.issues.chance = opts.chance;
  // Build 18: the address bar's test options (?issue=, ?offer=), as a new run would record them; a shorter week.
  if (opts.issue) s.config.testIssue = opts.issue.slice();
  if (opts.offer) s.config.testOffer = opts.offer.slice();
  if (opts.weekSeconds) s.config.weekSeconds = opts.weekSeconds;
  if (opts.issueIn || opts.running) {
    // 17.0 step 6: only the asked-for milestones' issues while it plays on, so the cards dealt cannot decide whether one comes.
    const allIssues = s.config.issues.templates;
    // opts.templates (18.0): only these issues among those milestones'.
    if (opts.issueIn) { s.config.issues.chance = 1; s.config.issues.templates = allIssues.filter((t) => opts.issueIn.indexOf(t.stage) >= 0 && (!opts.templates || opts.templates.indexOf(t.id) >= 0)); }
    let t = 0;
    for (let w = 0; w < 8 && !(opts.issueIn && s.issue); w++) {
      if (w) { E.endWeek(s); if (s.phase === 'recap') E.continueToNextMonth(s); if (s.phase === 'draft') { const r = E.pickCard(s, 0); if (r.needsReplace) E.skipDraft ? E.skipDraft(s) : null; } }
      E.startWeek(s, t);
      const step = E.dayMs(s) / 20, end = opts.running ? t + opts.running * E.dayMs(s) : Infinity;
      while (s.phase === 'running' && t < end) {
        t += step; E.syncClock(s, t);
        if (s.issue) { if (opts.issueIn && opts.issueIn.indexOf(s.issue.stage) >= 0) break; E.resolveIssue(s, 0, t); }
      }
      if (opts.running) break;
    }
    Object.keys(opts.cooling || {}).forEach((id) => { s.abilities.readyAt[id] = E.gameWeeks(s) + opts.cooling[id]; });
    if (opts.issueIn && !s.issue) throw new Error('abilityBackupFile: no issue in ' + opts.issueIn.join('/') + ' this week');
    s.config.issues.templates = allIssues;
    if (!s.issue && s.phase === 'running') E.pause(s, t);
  }
  const iso = new Date().toISOString();
  const run = { id: 'ability-flow-' + Date.now(), build: SV.BUILD, seed: 3, seedSource: 'chosen', custom: false, customOptions: [], startedAt: iso };
  const file = path.join(dir, 'ability-backup-' + Date.now() + '-' + Math.floor(Math.random() * 1e6) + '.json');
  fs.writeFileSync(file, SV.stringify(SV.makeSave(s, run, { reportMinimized: true }, iso, [H.entry(s, run, null, iso)])));
  return { file, state: s };
}
async function importAbilityBackup(env, g, opts) {
  await g.goto('seed=9');
  await g.waitScreen('opening');
  if (g.touch) { await g.tap('opening-pick', 0, 'dialog'); await g.tap('opening-take'); } else await g.choose('opening-pick', 0, 'opening-take');
  await g.waitNoScreen();
  const b = abilityBackupFile(path.dirname(g.page.ctx.downloadDir || require('os').tmpdir()), opts);
  const touch = !!g.touch;
  await (touch ? g.tap('menu-button') : g.click('menu-button'));
  await g.waitScreen('menu');
  await (touch ? g.tap('run-panel-toggle') : g.click('run-panel-toggle'));
  await g.page.setFiles('[data-test="import-file"]', b.file);
  await g.waitScreen('confirm-import');
  await (touch ? g.tap('confirm-replace') : g.click('confirm-replace')); await g.run(pageCloseOld);
  return b;
}
// The dock's ability buttons, read through their hooks.
function pageDock() {
  const pause = document.querySelector('[data-test="pause"]').getBoundingClientRect();
  return { shown: !document.querySelector('[data-test="ability-dock"]').hidden, pause: { left: pause.left, top: pause.top },
    slots: Array.from(document.querySelectorAll('[data-test="ability-slot"]'), (b) => { const r = b.getBoundingClientRect(); return { slot: +b.dataset.slot, id: b.dataset.ability || null, status: b.dataset.status,
      sub: (b.querySelector('.abtn-s') || {}).textContent, label: b.getAttribute('aria-label'), tip: b.getAttribute('data-tip'), key: b.getAttribute('aria-keyshortcuts'),
      left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: Math.round(r.width) }; }),
    log: (document.querySelector('[data-test="ability-log"]') || {}).textContent, logShown: !document.querySelector('[data-test="ability-log"]').hidden,
    live: document.querySelector('[data-test="ability-live"]').textContent, msg: document.querySelector('[data-test="hud-message"]').textContent };
}
// The picker, read through its hooks.
function pagePicker() {
  const d = document.querySelector('[data-test="dialog"]');
  const q = (h) => { const e = d.querySelector('[data-test="' + h + '"]'); return e ? e.textContent.trim() : null; };
  const p = d.querySelector('[data-test="picker-equip"]'), label = d.querySelector('.pf-label');
  return { screen: d.getAttribute('data-test-screen'), label: label ? label.textContent : '', bought: q('picker-bought'), equipped: q('picker-equipped'), live: q('picker-live'),
    slots: Array.from(d.querySelectorAll('[data-test="picker-slot"]'), (e) => { const r = e.getBoundingClientRect(), un = e.querySelector('[data-test="picker-unequip"]'), sw = e.querySelector('[data-test="picker-swap"]'), dot = e.querySelector('.abtn-i');
      return { id: e.dataset.ability || null, empty: !e.dataset.ability, text: e.textContent, unequip: un ? un.textContent : null, unequipDisabled: un ? un.disabled : null, swap: sw ? sw.textContent : null,
        dot: dot ? (getComputedStyle(dot).backgroundColor === 'rgba(0, 0, 0, 0)' ? 'hollow' : 'filled') : e.querySelector('.abtn-pie') ? 'pie' : null, left: Math.round(r.left), top: Math.round(r.top) }; }),
    cards: Array.from(d.querySelectorAll('[data-test="picker-card"]'), (c) => ({ id: c.dataset.ability, owned: c.dataset.owned === 'true', equipped: c.classList.contains('equipped'), sel: c.getAttribute('aria-pressed') === 'true', text: c.textContent, tag: c.tagName })),
    tabs: Array.from(d.querySelectorAll('[data-test="picker-tab"]'), (t) => t.textContent),
    primary: p ? p.textContent.trim() : null, disabled: p ? p.disabled : null, active: document.activeElement ? (document.activeElement.dataset.test === 'picker-unequip' ? 'unequip-' + document.activeElement.dataset.slot : document.activeElement.dataset.ability || document.activeElement.getAttribute('data-test')) : null,
    text: d.textContent + ' ' + Array.from(d.querySelectorAll('[aria-label]'), (e) => e.getAttribute('aria-label')).join(' ') };
}
const abIndex = (g, hook, id) => g.run((h, i) => Array.from(document.querySelectorAll('[data-test="' + h + '"]')).findIndex((e) => e.dataset.ability === i), hook, id);
function pageFired(stage) {
  const st = document.querySelector('[data-test="ability-stamp"]'), col = document.getElementById('col-' + stage), tabs = document.getElementById('stage-tabs');
  const r = st && st.getBoundingClientRect(), c = col && col.offsetParent ? col.getBoundingClientRect() : tabs.getBoundingClientRect();
  return { stamp: !!st, ability: st && st.dataset.ability, flat: !!(st && st.classList.contains('flat')), word: st && st.textContent,
    onColumn: !!(r && r.left + r.width / 2 > c.left && r.left + r.width / 2 < c.right && r.bottom > c.top && r.top < c.bottom),
    // Phone, another stage open (Build 14.0): a small stamp inside the badge row, centred on the milestone's badge.
    mini: !!(st && st.classList.contains('mini')),
    onBadge: (() => { const b = document.querySelector('#sttab-' + stage + ' .badge'); if (!b || !r) return false; const br = b.getBoundingClientRect();
      return Math.abs((r.left + r.right) / 2 - (br.left + br.right) / 2) <= 2 && Math.abs((r.top + r.bottom) / 2 - (br.top + br.bottom) / 2) <= 2; })(),
    inRow: !!(r && r.top >= tabs.getBoundingClientRect().top - 1 && r.bottom <= tabs.getBoundingClientRect().bottom + 1),
    stampBox: r ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] : null,
    rot: st ? getComputedStyle(st).transform : '', chips: Array.from(document.querySelectorAll('#col-' + stage + ' [data-test="ability-chip"]'), (e) => e.textContent),
    tabLabel: (document.querySelector('[data-test="stage-tab"][data-stage="' + stage + '"] [data-test="stage-tab-ability"]') || {}).textContent || null,
    targets: document.querySelectorAll('#col-' + stage + ' .job.ab-target').length, active: window.IdlePM.engine.stageJobs(window.idlePMState, stage).filter((j) => window.IdlePM.engine.activeCount(j) > 0).length };
}
async function abShot(env, g, saved, name, opts) {
  if (!env.shots) return;
  const dir = path.join(ROOT, 'screenshots');
  fs.mkdirSync(dir, { recursive: true });
  const f = env.shotPrefix + '-' + name + '.png';
  await g.page.screenshot(path.join(dir, f), opts);
  saved.push(f);
}
const abSlot = (d, id) => d.slots.find((s) => s.id === id);
// Start the week from the board: the main button, or (its report minimized) the report's Start.
async function abStartWeek(g) {
  await (g.touch ? g.tap('main-action') : g.click('main-action'));
  await sleep(200);
  if ((await g.status()).screen === 'week-ready') await (g.touch ? g.tap('report-start') : g.click('report-start'));
  await g.waitFor(() => window.idlePMState.phase === 'running', [], 5000, 'week running');
}

// Desktop: equip at a quarter close, view-only between closes, the dock's states, firing from a button and from a key, the
// stamp, chip, outlines and log line, Forecast's flag, the hover line, reduced motion.
flows['abilities'] = async function (env) {
  const saved = [];
  const g = await env.game();
  await importAbilityBackup(env, g, { own: ['night-shift', 'forecast', 'second-look', 'redesign'], slots: ['night-shift', 'forecast', null], chance: 1 });
  await g.waitScreen('tree');
  env.check(/^Abilities · 2 \/ 3$/.test((await g.text('tree-abilities')).trim()) && (await g.text('tree-abilities-count')).trim() === '2 / 3', 'the tree footer and header count equipped abilities: 2 / 3');
  await g.click('tree-abilities');
  await g.waitScreen('tree-abilities');
  let p = await g.run(pagePicker);
  env.check(p.label === 'Quarter close · Q1 · Year 1' && p.bought === '4 / 15' && p.equipped === '2 / 3', 'the picker header: ' + [p.label, p.bought, p.equipped].join(', '));
  env.check(p.slots.map((s) => s.id || '-').join() === 'night-shift,forecast,-' && p.cards.length === 15 && p.cards.filter((c) => c.owned).length === 4 && p.cards.filter((c) => c.tag === 'BUTTON').length === 4,
    'three slots (Night Shift, Forecast, empty) and a 5 x 3 grid of 15 cards, 4 owned (real buttons)');
  const locked = p.cards.find((c) => c.id === 'escalate');
  env.check(!locked.owned && /Escalation Desk · /.test(locked.text) || /·/.test(locked.text), 'a card not owned names its triangle and line: ' + locked.text.replace(/\s+/g, ' '));
  env.check(p.disabled && p.primary === 'Select an ability', 'nothing selected: the primary reads "' + p.primary + '"');
  env.check(!TREE_FORBIDDEN.test(p.text), 'the picker never uses a plant-map word');
  const sc = await g.run(pageScroll);
  env.check(!sc.over.length, 'the picker fits the tree\'s ' + treeFrame(1440, 900).replace('x', ' x ') + ' frame at 1440 x 900' + (sc.over.length ? ': ' + sc.over.join('; ') : ''));
  await g.click('picker-card', await abIndex(g, 'picker-card', 'redesign'));
  p = await g.run(pagePicker);
  env.check(p.cards.find((c) => c.id === 'redesign').sel && p.primary === 'Equip Redesign · slot 3' && !p.disabled && /Redesign goes here/.test(p.slots[2].text), 'selecting Redesign: "' + p.primary + '", slot 3 shows where it goes');
  await abShot(env, g, saved, 'desktop-picker');
  await g.click('picker-equip');
  p = await g.run(pagePicker);
  env.check(p.slots[2].id === 'redesign' && p.equipped === '3 / 3' && /Redesign equipped in slot 3/.test(p.live) && p.active === 'unequip-2', 'equipped in slot 3 (announced; focus on the slot\'s Unequip): ' + p.live + ' (focus: ' + p.active + ')');
  // Build 14.0: each filled slot has its own Unequip button; the slot itself does nothing; ready shows a filled dot.
  env.check(p.slots.filter((s) => !s.empty).every((s) => s.unequip === 'Unequip' && !s.unequipDisabled) && p.slots.filter((s) => !s.empty).every((s) => s.dot === 'filled'),
    'each filled slot: an Unequip button on its right, a filled dot beside the name when ready (' + p.slots.map((s) => (s.id || '-') + ':' + s.unequip + ':' + s.dot).join(', ') + ')');
  env.check(!/select a slot to empty it/i.test(p.text), 'no "select a slot to empty it" hint');
  await g.run(() => document.querySelector('[data-test="picker-slot"][data-slot="0"] .abp-st').click());
  p = await g.run(pagePicker);
  env.check(p.slots[0].id === 'night-shift', 'clicking the slot itself does not empty it');
  // Keyboard: Enter on Unequip empties the slot (focus goes to its card); Enter on a card selects it; the primary equips.
  await g.run(() => document.querySelector('[data-test="picker-unequip"][data-slot="0"]').focus());
  await treeKey(g, 'Enter');
  p = await g.run(pagePicker);
  env.check(p.slots[0].empty && p.equipped === '2 / 3' && /Night Shift taken out of slot 1/.test(p.live) && p.active === 'night-shift', 'Enter on Unequip empties slot 1: ' + p.live + ' (focus: ' + p.active + ')');
  await g.run(() => document.querySelector('[data-test="picker-card"][data-ability="night-shift"]').focus());
  await treeKey(g, 'Enter');
  p = await g.run(pagePicker);
  env.check(p.primary === 'Equip Night Shift · slot 1', 'Enter on a card selects it: "' + p.primary + '"');
  await g.click('picker-equip');
  // All three full: selecting an unequipped ability turns each slot's button into Swap in; one click swaps.
  await g.click('picker-card', await abIndex(g, 'picker-card', 'second-look'));
  p = await g.run(pagePicker);
  env.check(p.slots.map((s) => s.id).join() === 'night-shift,forecast,redesign' && p.disabled && p.primary === 'Pick a slot to swap into' && p.slots.every((s) => s.swap === 'Swap in'),
    'all three full: every slot offers Swap in, the primary reads "' + p.primary + '"');
  const swapFit = await g.run(pageScroll);
  env.check(!swapFit.over.length, 'the picker with Swap in fits its frame' + (swapFit.over.length ? ': ' + swapFit.over.join('; ') : ''));
  const swapBox = await g.run(() => Array.from(document.querySelectorAll('[data-test="picker-swap"]'), (b) => { const r = b.getBoundingClientRect(), s = b.closest('[data-test="picker-slot"]').getBoundingClientRect(), n = b.closest('[data-test="picker-slot"]').querySelector('.abp-sn');
    return r.left >= s.left && r.right <= s.right && r.top >= s.top && r.bottom <= s.bottom && r.width < s.width / 2 && (!n || n.getBoundingClientRect().right <= r.left) && (!n || n.scrollWidth > 0); }));
  env.check(swapBox.length === 3 && swapBox.every(Boolean), 'each Swap in button sits on its slot\'s right, inside it and clear of the name');
  await abShot(env, g, saved, 'desktop-picker-swap');
  await g.click('picker-swap', 1);
  p = await g.run(pagePicker);
  env.check(p.slots.map((s) => s.id).join() === 'night-shift,second-look,redesign' && /Second Look swapped in for Forecast in slot 2/.test(p.live) && !p.slots.some((s) => s.swap),
    'Swap in on slot 2: Second Look in, Forecast out, in one step (' + p.live + ')');
  await g.click('picker-card', await abIndex(g, 'picker-card', 'forecast'));
  await g.click('picker-swap', 1);
  p = await g.run(pagePicker);
  env.check(p.slots.map((s) => s.id).join() === 'night-shift,forecast,redesign', 'and back: Forecast swapped in for Second Look');
  await g.click('abilities-back');
  await g.waitScreen('tree');
  env.check(/3 \/ 3/.test(await g.text('tree-abilities')), 'back in the tree: Abilities · 3 / 3');
  await g.click('tree-back');
  await g.waitNoScreen();
  // The dock: three buttons left of Pause. Instants can fire before Start Week too (the effect starts with the week).
  let d = await g.run(pageDock);
  env.check(d.shown && d.slots.length === 3 && d.slots.every((s) => s.right <= d.pause.left) && d.slots.map((s) => s.key).join() === '1,2,3', 'the dock shows three ability buttons left of Pause, keys 1, 2, 3');
  env.check(d.slots.map((s) => s.status).join() === 'ready,ready,ready' || abSlot(d, 'redesign').status === 'waiting', 'before Start Week the Instants are ready: ' + d.slots.map((s) => s.sub).join(', '));
  await abStartWeek(g);
  await g.click('pause');
  d = await g.run(pageDock);
  env.check(abSlot(d, 'night-shift').status === 'ready' && abSlot(d, 'forecast').status === 'ready' && /^1 · READY$/.test(abSlot(d, 'night-shift').sub), 'paused, Night Shift and Forecast are ready (' + d.slots.map((s) => s.status + ' ' + s.sub).join('; ') + ')');
  // Hover: the effect in one line, the key and the cooldown.
  const hp = await g.run(pagePoint, 'ability-slot', 1, null);
  await g.page.move(hp.x, hp.y);
  await sleep(300);
  const tip = await g.run(() => { const t = document.getElementById('perk-tip'); return t.hidden ? '' : t.textContent; });
  env.check(/^Forecast/.test(tip) && /No issue hits any milestone for 2 weeks/.test(tip) && /Key 2 · every 12 weeks/.test(tip), 'hovering Forecast shows its line: ' + tip);
  // Forecast from a click: its effect plays, and next week's planned issue is called off.
  // (Whether a week has an issue is up to the seed: next week gets one here.)
  await g.run(() => { const s = window.idlePMState, p = s.nextIssuePlan; if (p && p.atMs === null) Object.assign(p, { atMs: window.IdlePM.engine.weekMs(s) * 0.5, stage: 'construction', templateId: 'cons-locate-miss' }); });
  await g.click('ability-slot', 1);
  d = await g.run(pageDock);
  const fc = await g.run(() => { const p = window.idlePMState.nextIssuePlan; return { off: p.off && p.off.by, fx: (document.querySelector('[data-test="ability-fx"]') || { dataset: {} }).dataset.ability }; });
  env.check(abSlot(d, 'forecast').status === 'fired' && fc.fx === 'forecast', 'Forecast fired from its button (' + abSlot(d, 'forecast').status + '), and its effect plays');
  env.check(fc.off === 'Forecast' && !(await g.count('ability-stamp')) && d.log === 'Apr · Wk 1 · Mon 08:00 · Forecast: no issue hits any milestone for 2 weeks, and every milestone works 25% faster.' && d.logShown, 'next week\'s issue is called off by Forecast; the log line: ' + d.log);
  await fxEnd(g);
  d = await g.run(pageDock);
  env.check(abSlot(d, 'forecast').status === 'running' && /^2 · 10\.0d$/.test(abSlot(d, 'forecast').sub), 'then it runs for two weeks: ' + abSlot(d, 'forecast').sub);
  // Night Shift from key 1: the button flashes, its effect plays, a chip, outlines on its active Jobs, the log.
  await g.page.type('1');
  await sleep(120);
  d = await g.run(pageDock);
  const f = await g.run(pageFired, 'construction');
  env.check(abSlot(d, 'night-shift').status === 'fired', 'key 1 fires Night Shift; its button flashes');
  env.check(!f.stamp && await g.run(fxOn) === 'night-shift', 'the effect plays, with no stamp under it');
  env.check(f.chips.length === 2 && /^×3 · 5\.0d$/.test(f.chips[0]) && /^\+25% · /.test(f.chips[1]) && f.targets === f.active, 'its chip on the column head, then Forecast\'s (' + f.chips.join() + ') and an outline on each active Job (' + f.targets + ' of ' + f.active + ')');
  env.check(/^Night Shift fired: /.test(d.live) && /^Apr · Wk 1 · Mon 08:00 · Night Shift: construction works at three times the speed for a week\.$/.test(d.log), 'announced politely ("' + d.live + '"), logged: ' + d.log);
  await abShot(env, g, saved, 'desktop-night-shift');
  await fxEnd(g);
  env.check(await g.run(() => document.body.dataset.run) === 'forecast night-shift', 'the board keeps Night Shift\'s glow while it runs');
  d = await g.run(pageDock);
  env.check(abSlot(d, 'night-shift').status === 'running' && /^1 · 5\.0d$/.test(abSlot(d, 'night-shift').sub), 'then Night Shift runs (paused: the time does not tick down): ' + abSlot(d, 'night-shift').sub);
  await g.page.type('1');
  await sleep(150);
  d = await g.run(pageDock);
  env.check(abSlot(d, 'night-shift').status === 'running' && /Night Shift: /.test(d.msg), 'key 1 again does nothing while it runs: ' + d.msg);
  env.check(new Set(d.slots.map((s) => s.status)).size === 2, 'the dock shows two running and one that can wait: ' + d.slots.map((s) => s.status).join(', '));
  await abShot(env, g, saved, 'desktop-dock');
  // Keys do nothing under a popup.
  await g.click('tree-button');
  await g.waitScreen('tree');
  const before = await g.run(() => window.idlePMState.abilities.log.length);
  await g.page.type('3');
  await sleep(150);
  env.check(await g.run(() => window.idlePMState.abilities.log.length) === before, 'key 3 does nothing while a popup is open');
  // View-only between closes.
  await g.click('tree-abilities');
  await g.waitScreen('tree-abilities');
  p = await g.run(pagePicker);
  env.check(p.disabled && p.primary === 'Change at Q2 close (week 24).' && /^View only/.test(p.label), 'between closes the picker is view-only: "' + p.primary + '"');
  const dis = await g.run(() => { const b = document.querySelector('[data-test="picker-unequip"][data-slot="0"]'); b.click(); return b.disabled; });
  p = await g.run(pagePicker);
  env.check(dis === true && p.slots[0].id === 'night-shift' && p.slots.filter((s) => !s.empty).every((s) => s.unequip === 'Unequip' && s.unequipDisabled), 'between closes the Unequip buttons show, disabled; a slot cannot be emptied');
  await g.click('abilities-back');
  await g.waitScreen('tree');
  await g.click('tree-back');
  await g.waitNoScreen();
  // Reduced motion: Redesign from key 3 (once a Job is in Design): no flash, the stamp fades in flat.
  await g.run(pageReducedMotion, true);
  await g.click('pause');
  await g.waitFor(() => { const b = document.querySelector('[data-test="ability-slot"][data-ability="redesign"]'); return b.dataset.status === 'ready' || !!window.idlePMState.issue; }, [], 30000, 'Redesign ready');
  if (await g.run(() => !!window.idlePMState.issue)) { await g.choose('issue-safe', 0, 'issue-confirm'); }
  await g.click('pause');
  const reduced = await g.run(fxStill);
  await g.page.type('3');
  await sleep(60);
  d = await g.run(pageDock);
  const rf = await g.run(pageFired, 'design');
  env.check(abSlot(d, 'redesign').status === 'cooling' && rf.stamp && rf.flat && !await g.run(fxOn) && reduced.clock, 'reduced motion: no flash (' + abSlot(d, 'redesign').status + '), no effect, the stamp fades in flat');
  await g.run(pageReducedMotion, false);
  env.check(g.page.errors.length === 0, 'no console errors: ' + g.page.errors.join(' | '));
  if (saved.length) env.note('saved ' + saved.length + ': ' + saved.join(', '));
};

// Desktop: the issue popup's third card (ready, then cooling), the result with an ability stamp, issue-added work on a bar,
// Second Look holding a loss and rolling again, Accept keeping it ready, and an auto-clicker's ticking icon.
flows['ability-issue'] = async function (env) {
  const saved = [];
  let g = await env.game();
  // Build 18 step 3: Locate miss (fixed: a Safe that sends the Job back adds no work to a bar here).
  await importAbilityBackup(env, g, { own: ['escalate', 'second-look'], slots: ['escalate', 'second-look', null], issueIn: ['construction'], templates: ['cons-locate-miss'] });
  await g.waitScreen('issue');
  let c = await g.run(() => { const d = document.querySelector('[data-test="dialog"]'), a = d.querySelector('[data-test="issue-ability"]'), p = d.querySelector('[data-test="issue-confirm"]');
    return { n: d.querySelectorAll('.ocard').length, ready: a && a.dataset.ready, role: a && a.getAttribute('role'), text: a && a.textContent, primary: p.textContent.trim() }; });
  env.check(c.n === 3 && c.ready === 'true' && c.role === 'radio' && /CAP ABILITY/.test(c.text) && /Escalate/.test(c.text) && /settled as a win, no roll/i.test(c.text) && /starts its \d+-week cooldown/.test(c.text),
    'a Construction issue offers Escalate as a third card: ' + c.text.replace(/\s+/g, ' '));
  await abShot(env, g, saved, 'desktop-issue-card-ready');
  await g.click('issue-ability', 0, 'dialog');
  env.check((await g.text('issue-confirm')).trim() === 'Use Escalate', 'selecting it: the primary reads "Use Escalate"');
  await g.click('issue-confirm');
  env.check(await g.run(fxOn) === 'escalate', 'its effect plays over the popup');
  await fxEnd(g);
  await g.waitScreen('issue-result');
  const st = await g.run(() => { const s = document.querySelector('[data-test="issue-stamp"]'); return { kind: s.dataset.stamp, word: s.dataset.word, inCard: !!s.closest('[data-test="issue-ability"]'), color: getComputedStyle(s.firstElementChild).color }; });
  env.check(st.kind === 'ability' && st.word === 'ESCALATE' && st.inCard && st.color === 'rgb(' + MS_COLORS.ce + ')', 'the result stamps ESCALATE on the ability card in the Capacity Engineering colour (' + st.color + ')');
  await sleep(1500);
  env.check((await g.status()).screen === 'issue-result', 'the result stays up until Continue (1.5 s later)');
  await g.click('issue-result-continue');
  await g.waitFor(() => !document.querySelector('[data-test="dialog"]').hasAttribute('data-test-screen'), [], 3000, 'the result closes on Continue');
  const d = await g.run(pageDock);
  env.check(abSlot(d, 'escalate').status === 'cooling', 'Escalate is cooling');
  // The same issue with Escalate cooling: the third card is hatched, "Ready in", and cannot be chosen.
  g = await env.game();
  const b = await importAbilityBackup(env, g, { own: ['escalate', 'second-look'], slots: ['escalate', 'second-look', null], issueIn: ['construction'], templates: ['cons-locate-miss'], cooling: { escalate: 2.5 } });
  await g.waitScreen('issue');
  c = await g.run(() => { const a = document.querySelector('[data-test="issue-ability"]'); return { ready: a.dataset.ready, role: a.getAttribute('role'), text: a.textContent, bg: getComputedStyle(a).backgroundImage }; });
  env.check(c.ready === 'false' && c.role !== 'radio' && /Ready in 3w/.test(c.text) && /repeating-linear-gradient/.test(c.bg), 'cooling, the third card is hatched and reads "Ready in 3w"; it is not a choice');
  await abShot(env, g, saved, 'desktop-issue-card-cooling');
  // Safe adds work: the Job's bar shows the issue work as a hatched piece at its end.
  const job = b.state.issue.jobId;
  await g.choose('issue-safe', 0, 'issue-confirm');
  await g.waitNoScreen();
  const iw = await g.run((id) => { const j = document.querySelector('[data-test="job"][data-job="' + id + '"]'); const e = j && j.querySelector('[data-test="issue-work"]');
    const u = window.IdlePM.engine.jobIssueLeft(window.IdlePM.engine.jobById(window.idlePMState, id)); return { shown: !!e, left: u, bg: e ? getComputedStyle(e).backgroundImage : '' }; }, job);
  env.check(iw.left > 0 ? iw.shown && /repeating-linear-gradient/.test(iw.bg) : !iw.shown, 'issue-added work shows on ' + job + '\'s bar (' + iw.left + ' days left)');
  if (iw.shown) await abShot(env, g, saved, 'desktop-issue-work');
  // Second Look: a Risky loss is held with the offer; Enter does not skip it; it turns into the win.
  g = await env.game();
  await importAbilityBackup(env, g, { own: ['second-look'], slots: ['second-look', null, null], issueIn: ['design'], autos: ['design'] });
  await g.waitScreen('issue');
  await g.run(() => { window.idlePMState.issue.options[1].chance = 0; });
  await g.click('issue-risky', 0, 'dialog');
  await g.click('issue-confirm');
  await g.waitScreen('issue-result');
  await sleep(2600);
  let h = await g.run(() => { const d = document.querySelector('[data-test="dialog"]'), o = d.querySelector('[data-test="ability-offer"]');
    return { screen: d.getAttribute('data-test-screen'), offer: o && o.textContent, accept: (d.querySelector('[data-test="issue-accept"]') || {}).textContent, use: (d.querySelector('[data-test="issue-use-ability"]') || {}).textContent,
      label: d.querySelector('.pf-label').textContent, stamp: d.querySelector('[data-test="issue-stamp"]').dataset.stamp, pending: !!(window.idlePMState.issue && window.idlePMState.issue.pending) }; });
  env.check(h.screen === 'issue-result' && h.pending && h.stamp === 'denied', 'a Risky loss in Design is held (still open after 2.6 s): DENIED');
  env.check(/^DES ABILITY · SLOT 1/.test(h.offer) && /Second Look is ready: turn this loss into a win\./.test(h.offer) && /Starts its \d+-week cooldown/.test(h.offer), 'the offer strip: ' + h.offer);
  env.check(h.accept === 'Accept result' && h.use === 'Second Look · make it a win', 'its buttons: "' + h.accept + '" and "' + h.use + '"');
  await abShot(env, g, saved, 'desktop-second-look-offer');
  await treeKey(g, 'Enter');
  env.check(await g.run(() => !!(window.idlePMState.issue && window.idlePMState.issue.pending)), 'Enter does not skip a held result');
  await g.click('issue-use-ability');
  env.check(await g.run(fxOn) === 'second-look', 'its effect plays over the popup');
  await fxEnd(g);
  h = await g.run(() => { const d = document.querySelector('[data-test="dialog"]'), s = d.querySelector('[data-test="issue-stamp"]'), ch = d.querySelector('[data-result="chosen"]');
    return { screen: d.getAttribute('data-test-screen'), stamp: s && s.dataset.stamp, again: d.querySelector('[data-test="choices"]').dataset.again, chosen: ch && ch.textContent, issue: !!window.idlePMState.issue,
      out: window.idlePMState.lastIssueResult.outcome }; });
  env.check(h.screen === 'issue-result' && h.stamp === 'approved' && h.again === '1' && /rolled/.test(h.chosen) && !/rolled again/.test(h.chosen) && !h.issue && h.out.success && h.out.ability === 'second-look' && !!h.out.first, 'the loss is a win: APPROVED, with no second roll (its chance is still 0); the issue is resolved: ' + JSON.stringify([h.screen, h.stamp, h.again, h.chosen]));
  await sleep(1500);
  env.check((await g.status()).screen === 'issue-result', 'the result stays up until Continue (1.5 s later)');
  await g.click('issue-result-continue');
  await g.waitFor(() => !document.querySelector('[data-test="dialog"]').hasAttribute('data-test-screen'), [], 3000, 'the result closes on Continue');
  env.check(abSlot(await g.run(pageDock), 'second-look').status === 'cooling', 'Second Look is cooling');
  // The toast gives no odds: no roll decided it.
  const toastTip = await g.run(() => (document.querySelector('[data-test="issue-result-text"]') || {}).dataset.tip || '');
  env.check(/^Risky choice: SUCCESS \(Second Look\)/.test(toastTip), 'the toast names what made it a win: ' + toastTip.split('|')[0]);
  // The auto-clicker's ticking icon in the Design head clicks while the week runs (the loaded backup starts paused).
  if (await g.run(() => window.idlePMState.paused)) await g.click('pause');
  const a0 = await g.run(() => { const i = document.querySelector('[data-test="auto-icon"][data-stage="design"]'); return i ? +i.dataset.clicks : -1; });
  // 18.0 step 4: up to 8 s for a click (2.5 s was too short with other flows running at the same time).
  let a1 = a0;
  for (let k = 0; k < 16 && a1 <= a0; k++) {
    await sleep(500);
    a1 = await g.run(() => { const i = document.querySelector('#col-design [data-test="auto-icon"]'); return i ? +i.dataset.clicks : -1; });
  }
  env.check(a0 >= 0 && a1 > a0, 'the Design auto-clicker\'s icon is in its column head and counts clicks (' + a0 + ' → ' + a1 + ')');
  await abShot(env, g, saved, 'desktop-auto-clicker');
  // Accept: Escape takes the loss and Second Look stays ready.
  g = await env.game();
  await importAbilityBackup(env, g, { own: ['second-look'], slots: ['second-look', null, null], issueIn: ['design'] });
  await g.waitScreen('issue');
  await g.run(() => { window.idlePMState.issue.options[1].chance = 0; });
  await g.click('issue-risky', 0, 'dialog');
  await g.click('issue-confirm');
  await g.waitScreen('issue-result');
  await sleep(200);
  await treeKey(g, 'Escape');
  await g.waitNoScreen(3000);
  h = await g.run(() => ({ issue: !!window.idlePMState.issue, ready: window.IdlePM.engine.cooldownLeft(window.idlePMState, 'second-look'), out: window.idlePMState.lastIssueResult.outcome.success }));
  env.check(!h.issue && h.ready === 0 && h.out === false, 'Escape accepts the loss; Second Look keeps no cooldown');
  // 24.0: Second Look works on a loss of any milestone, here in Permitting; and no card cuts its text (waitScreen checks the
  // cards: no clamp, no overflow, one height).
  g = await env.game();
  await importAbilityBackup(env, g, { own: ['second-look'], slots: ['second-look', null, null], issueIn: ['permit'], templates: ['permit-drawings'] });
  await g.waitScreen('issue');
  await g.run(() => { window.idlePMState.issue.options[1].chance = 0; });
  await g.click('issue-risky', 0, 'dialog');
  await g.click('issue-confirm');
  await g.waitScreen('issue-result');
  await g.click('issue-use-ability');
  await fxEnd(g); await sleep(300); // the stamp has landed
  await g.waitScreen('issue-result');
  h = await g.run(() => { const d = document.querySelector('[data-test="dialog"]'), ch = d.querySelector('[data-result="chosen"]');
    return { label: ch && ch.querySelector('.ohead .label').textContent, detail: d.querySelector('.iss-result-detail').textContent, out: window.idlePMState.lastIssueResult.outcome,
      cut: Array.from(d.querySelectorAll('.ocard .otext')).filter((t) => /…$/.test(t.textContent) || t.classList.contains('eff-clamp')).length }; });
  env.check(h.out.ability === 'second-look' && h.label === 'rolled' && /Roll: City rejects/.test(h.detail) && h.cut === 0,
    'Second Look in Permitting: the card says "' + h.label + '" (no new roll), the detail "' + h.detail.slice(0, 80) + '…", no text cut');
  await abShot(env, g, saved, 'desktop-second-look-permit-result');
  env.check(g.page.errors.length === 0, 'no console errors: ' + g.page.errors.join(' | '));
  // The same result on the four phone widths: DENIED (held), then Second Look's; every row whole, no text cut.
  const cutText = () => Array.from(document.querySelectorAll('[data-test="dialog"] .ocard .otext, [data-test="dialog"] .ocard .otitle'))
    .filter((t) => t.classList.contains('eff-clamp') || /…$/.test(t.textContent) || (getComputedStyle(t).webkitLineClamp || 'none') !== 'none' || t.scrollHeight > t.clientHeight + 1).map((t) => t.textContent.slice(0, 30));
  for (const [w, ht] of PHONE_CHECK) {
    const pg = await env.touchGame();
    await pg.page.mobileViewport(w, ht);
    pg.touch = true;
    await importAbilityBackup(env, pg, { own: ['second-look'], slots: ['second-look', null, null], issueIn: ['permit'], templates: ['permit-drawings'] });
    await pg.waitScreen('issue');
    await pg.run(() => { window.idlePMState.issue.options[1].chance = 0; });
    await pg.tap('issue-risky', 0, 'dialog');
    await pg.tap('issue-confirm');
    await pg.waitScreen('issue-result');
    await sleep(1500);
    let rows = await pg.run(pageIssueRows), cut = await pg.run(cutText);
    env.check(!rows.problems.length && !cut.length, w + ' wide, DENIED: every row whole, no text cut' + (rows.problems.length || cut.length ? ' (' + rows.problems.concat(cut).join('; ') + ')' : ''));
    await abShot(env, pg, saved, 'phone-' + w + '-permit-denied');
    await pg.tap('issue-use-ability');
    await fxEnd(pg); await sleep(300);
    rows = await pg.run(pageIssueRows); cut = await pg.run(cutText);
    const lab = await pg.run(() => document.querySelector('[data-test="dialog"] [data-result="chosen"] .ohead .label').textContent);
    env.check(!rows.problems.length && !cut.length && lab === 'rolled', w + ' wide, Second Look: "' + lab + '", every row whole, no text cut' + (rows.problems.length || cut.length ? ' (' + rows.problems.concat(cut).join('; ') + ')' : ''));
    await abShot(env, pg, saved, 'phone-' + w + '-second-look');
    env.check(pg.page.errors.length === 0, w + ' wide: no console errors: ' + pg.page.errors.join(' | '));
  }
  // 18.0 step 4 (spec 5.3): a covered issue. Crew on Standby (Ready, B) held and Escalate equipped: one card,
  // "Covered by Crew on Standby", no ability card, Continue ready at once; no roll, CLEARED in violet; the toast says COVERED.
  const covOpts = { own: ['escalate'], slots: ['escalate', null, null], issueIn: ['construction'], templates: ['cons-crew-no-show'], ready: [['construction-standby', 'B']] };
  const brandColor = () => { const t = document.createElement('span'); t.style.color = 'var(--brand)'; document.body.appendChild(t); const c = getComputedStyle(t).color; t.remove(); return c; };
  const covIssue = () => { const d = document.querySelector('[data-test="dialog"]'), p = d.querySelector('[data-test="issue-confirm"]');
    return { cards: Array.from(d.querySelectorAll('[data-test="choices"] > .ocard'), (c) => c.getAttribute('data-test')), text: (d.querySelector('[data-test="issue-covered"]') || {}).textContent || '',
      primary: p ? p.textContent : null, disabled: p ? p.disabled : null, risk: window.idlePMState.rng.risk }; };
  const covResult = (brand) => { const d = document.querySelector('[data-test="dialog"]'), st = d.querySelector('[data-test="issue-stamp"]'), r = window.idlePMState.lastIssueResult;
    return { cards: Array.from(d.querySelectorAll('[data-test="choices"] > .ocard'), (c) => c.getAttribute('data-test')), stamp: st && st.dataset.stamp, word: st && st.dataset.word,
      violet: !!st && getComputedStyle(st.querySelector('.istamp-ink')).color === brand, kind: r && r.outcome.kind, ready: window.idlePMState.readyCards.length, risk: window.idlePMState.rng.risk,
      label: (d.querySelector('[data-result="chosen"] .ohead .label') || {}).textContent }; };
  g = await env.game();
  await importAbilityBackup(env, g, covOpts);
  await g.waitScreen('issue');
  h = await g.run(covIssue);
  env.check(h.cards.join() === 'issue-covered' && /^COVERED/.test(h.text) && /Covered by Crew on Standby/.test(h.text) && /No delay\. Pays 35 bonus passings\./.test(h.text) && h.primary === 'Continue' && h.disabled === false,
    'covered: one card (' + h.cards.join() + '), "' + h.text.slice(0, 70) + '", no Escalate card, "' + h.primary + '" ready at once');
  await abShot(env, g, saved, 'desktop-covered');
  const risk0 = h.risk;
  await g.click('issue-confirm');
  await g.waitScreen('issue-result');
  await sleep(1500); // the stamp has landed
  h = await g.run(covResult, await g.run(brandColor));
  env.check(h.cards.join() === 'issue-covered' && h.stamp === 'cleared' && h.word === 'CLEARED' && h.violet && h.kind === 'covered' && h.ready === 0 && h.risk === risk0 && h.label === 'cleared',
    'covered result: CLEARED in violet, no roll, the card used (' + JSON.stringify(h) + ')');
  const over = await g.run(() => {
    const c = document.querySelector('[data-test="issue-covered"]'), s = c.querySelector('.istamp').getBoundingClientRect(), b = c.getBoundingClientRect(), out = [];
    const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      if (!w.currentNode.data.trim() || w.currentNode.parentElement.closest('.istamp, .sr-only')) continue;
      const r = document.createRange(); r.selectNodeContents(w.currentNode);
      if (Array.from(r.getClientRects()).some((t) => t.left < s.right && t.right > s.left && t.top < s.bottom && t.bottom > s.top)) out.push(w.currentNode.data);
    }
    return s.bottom > b.bottom ? out.concat('past the card') : out;
  });
  env.check(!over.length, 'covered result: the stamp covers none of the card\'s text (' + over.join(' | ') + ')');
  await abShot(env, g, saved, 'desktop-covered-cleared');
  await g.click('issue-result-continue');
  await g.waitNoScreen(3000);
  const badge = await g.run(() => (document.querySelector('[data-test="issue-result-badge"]') || {}).textContent || '');
  env.check(badge === 'COVERED', 'the toast says "' + badge + '"');
  env.check(g.page.errors.length === 0, 'covered: no console errors: ' + g.page.errors.join(' | '));
  for (const [w, ht] of PHONE_CHECK) {
    const pg = await env.touchGame();
    await pg.page.mobileViewport(w, ht);
    pg.touch = true;
    await importAbilityBackup(env, pg, covOpts);
    await pg.waitScreen('issue');
    let rows = await pg.run(pageIssueRows), cut = await pg.run(cutText);
    const ci = await pg.run(covIssue);
    env.check(!rows.problems.length && !cut.length && ci.cards.join() === 'issue-covered' && ci.primary === 'Continue' && ci.disabled === false,
      w + ' wide, covered: one whole row, Continue ready' + (rows.problems.length || cut.length ? ' (' + rows.problems.concat(cut).join('; ') + ')' : ''));
    await abShot(env, pg, saved, 'phone-' + w + '-covered');
    await pg.tap('issue-confirm');
    await pg.waitScreen('issue-result');
    await sleep(1500);
    rows = await pg.run(pageIssueRows); cut = await pg.run(cutText);
    const cr = await pg.run(covResult, await pg.run(brandColor));
    env.check(!rows.problems.length && !cut.length && cr.stamp === 'cleared' && cr.violet, w + ' wide, CLEARED in violet, every row whole' + (rows.problems.length || cut.length ? ' (' + rows.problems.concat(cut).join('; ') + ')' : ''));
    await abShot(env, pg, saved, 'phone-' + w + '-covered-cleared');
    env.check(pg.page.errors.length === 0, w + ' wide, covered: no console errors: ' + pg.page.errors.join(' | '));
  }
  if (saved.length) env.note('saved ' + saved.length + ': ' + saved.join(', '));
};

// ---------- 24.0: the abilities' effects (src/abilityfx.js, design/big-abilities.md) ----------
// What each ability needs on the board to be fired, when its picture is taken (ms), and a word of what it does.
const FX_ABILITIES = [
  { id: 'forecast', at: 1100 }, { id: 'node-split', at: 1100 }, { id: 'reroute', at: 1200 }, { id: 'redesign', at: 1300 }, { id: 'pre-submittal-meeting', at: 1300 },
  { id: 'blanket-permit', at: 1300 }, { id: 'spare-crew', at: 1100 }, { id: 'night-shift', at: 1300 }, { id: 'emergency-locate', at: 1100, board: { trouble: true } },
  { id: 're-splice', at: 1150 }, { id: 'launch-party', at: 1400 }, { id: 'fast-resubmit', at: 1200, board: { sentBack: true } }, { id: 'rollback', at: 1500, board: { harm: true } },
  { id: 'escalate', at: 1150, board: { issue: 'permit-pole-owner' } }, { id: 'second-look', at: 1100, board: { issue: 'permit-railroad', lose: true } }];
async function fxBoard(env, g, id, more) {
  const f = FX_ABILITIES.find((x) => x.id === id);
  await importAbilityBackup(env, g, { board: Object.assign({ slots: [id, null, null] }, f.board, more) });
  await sleep(500);
  return f;
}
// Fires it as a player does: its button, or on the issue popup its card (Escalate) or its button on the lost result (Second Look).
async function fxFire(g, id) {
  const press = (h, i, w) => (g.touch ? g.tap(h, i, w) : g.click(h, i, w));
  if (id === 'escalate') { await g.waitScreen('issue'); await press('issue-ability', 0, 'dialog'); await press('issue-confirm'); return; }
  if (id === 'second-look') { await g.waitScreen('issue'); await press('issue-risky', 0, 'dialog'); await press('issue-confirm'); await g.waitScreen('issue-result'); await sleep(900); await press('issue-use-ability'); return; }
  await press('ability-slot', 0);
}
const fxOn = () => { const e = document.querySelector('[data-test="ability-fx"]'); return e ? e.dataset.ability : null; };
// All that must stand still while an effect plays: the clock, work, arrivals, due dates, timers, recharge and clicks.
const fxStill = () => { const s = window.idlePMState, E = window.IdlePM.engine, o = { clock: s.simMs, jobs: s.jobs, arrivals: s.arrivalCursor, timers: s.tempMods, auto: s.abilities.auto, recharge: s.abilities.readyAt, weeks: E.gameWeeks(s), totals: s.totals, run: s.runTotals, bank: s.bonusBank, stats: s.stats, special: s.special, issue: s.issue, phase: s.phase };
  Object.keys(o).forEach((k) => { o[k] = JSON.stringify(o[k]) || ''; }); return o; };
// The parts that differ, with where they first do ('' when none).
const fxMoved = (a, b) => Object.keys(a).filter((k) => a[k] !== b[k]).map((k) => { let i = 0; while (a[k][i] === b[k][i]) i++; return k + ': ' + a[k].slice(Math.max(0, i - 40), i + 20) + ' -> ' + b[k].slice(Math.max(0, i - 10), i + 20); }).join('; ');
// Lets an effect play out (or none).
async function fxEnd(g) { await g.waitFor(() => !document.querySelector('[data-test="ability-fx"]') && !window.idlePMState.still, [], 6000, 'the effect ends'); }
async function fxShots(env, phone, saved, names, ids) {
  for (const id of ids) {
    const g = phone ? await env.touchGame() : await env.game(); // a new page each: a saved game would be offered first
    if (phone) { g.touch = true; await g.page.mobileViewport(390, 844); }
    const f = await fxBoard(env, g, id);
    await fxFire(g, id);
    const t0 = Date.now();
    env.check(await g.run(fxOn) === id, id + ': its effect plays');
    const before = await g.run(fxStill);
    await sleep(Math.max(0, f.at - (Date.now() - t0)));
    await abShot(env, g, saved, names(id), { midAnimation: true });
    env.check(await g.run(fxOn) === id, id + ': still playing at its picture');
    const moved = fxMoved(before, await g.run(fxStill));
    env.check(!moved, id + ': nothing in the week moves while it plays' + (moved ? ' (' + moved + ')' : ''));
    await fxEnd(g);
    const left = await g.run(() => ({ fx: document.querySelectorAll('.abx, .abx-tile, #abx-hide').length, cls: document.body.classList.contains('abx-popup-on'), ids: document.querySelectorAll('#dialog').length }));
    env.check(!left.fx && !left.cls && left.ids === 1, id + ': nothing of it is left on the page: ' + JSON.stringify(left));
    env.check(g.page.errors.length === 0, id + ': no console errors: ' + g.page.errors.join(' | '));
  }
}
[0, 1, 2].forEach((part) => {
  const ids = FX_ABILITIES.map((f) => f.id).filter((x, i) => i % 3 === part);
  flows['ability-effects-' + (part + 1)] = async function (env) {
    const saved = [];
    await fxShots(env, false, saved, (id) => id, ids);
    if (saved.length) env.note('saved ' + saved.length + ': ' + saved.join(', '));
  };
  flows['phone-ability-effects-' + (part + 1)] = async function (env) {
    const saved = [];
    await fxShots(env, true, saved, (id) => 'phone-ability-' + id, ids);
    if (saved.length) env.note('saved ' + saved.length + ': ' + saved.join(', '));
  };
  flows['ability-effects-' + (part + 1)].timeout = flows['phone-ability-effects-' + (part + 1)].timeout = 300000;
});

// 24.0: the issue result on small phones, with Second Look on offer and long outcome texts: every part of the popup under the last
// one, all text at its full size inside its own box, and the same in the picture of the popup that the effect carries (Escalate's too).
const pagePopupParts = (sel) => {
  const b = document.querySelector(sel + ' .pf-body'), bad = [], parts = Array.from(b.children).filter((e) => e.offsetHeight > 1 && !e.classList.contains('sr-only'));
  parts.forEach((e, i) => { const n = parts[i + 1]; if (n && e.offsetTop + e.offsetHeight > n.offsetTop + 0.5) bad.push((e.className || e.tagName) + ' runs ' + (e.offsetTop + e.offsetHeight - n.offsetTop) + 'px into ' + (n.className || n.tagName)); });
  b.querySelectorAll('.choice-detail, .cd-body, .pd-eff, .pd-name, .ab-offer, .ab-offer-t, .iss-text, .ocard, .otitle, .otext').forEach((e) => { if (!e.offsetHeight) return; const s = getComputedStyle(e); if (s.display !== 'inline' && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1) && !e.matches('.ocard')) bad.push(e.className + ' text is ' + e.scrollHeight + 'px in a box of ' + e.clientHeight); if (s.webkitLineClamp !== 'none' && s.webkitLineClamp) bad.push(e.className + ' is clamped'); });
  return { bad, sizes: Array.from(b.querySelectorAll('.pd-eff, .ab-offer-t, .pd-name')).map((e) => getComputedStyle(e).fontSize).join(), tops: parts.map((e) => e.offsetTop + '+' + e.offsetHeight).join() };
};
flows['phone-second-look-text'] = async function (env) {
  const saved = [], LONG = 'The city rejects the drawings and wants every sheet redrawn to the new standard, with a fresh survey of both sides of the road. The Job goes back to Design at the front of the queue, and Permitting starts over. +2.3 workdays of Construction work later, for every housing.';
  for (const [w, h] of [[320, 568], [360, 640], [390, 844], [844, 390]]) for (const long of [false, true]) {
    const at = w + ' x ' + h + (long ? ', a longer text' : '') + ': ';
    const g = await env.touchGame(); g.touch = true; await g.page.mobileViewport(w, h);
    await importAbilityBackup(env, g, { own: ['second-look'], slots: ['second-look', null, null], issueIn: ['permit'], templates: ['permit-drawings'] });
    await g.waitScreen('issue'); await g.run(() => { window.idlePMState.issue.options[1].chance = 0; });
    await g.tap('issue-risky', 0, 'dialog'); await g.tap('issue-confirm'); await g.waitScreen('issue-result'); await sleep(1200);
    if (long) await g.run((t) => { document.querySelector('[data-test="dialog"] .iss-result-detail .pd-eff').textContent = t; }, LONG);
    const now = await g.run(pagePopupParts, '#dialog');
    env.check(!now.bad.length && now.sizes.split(',').every((s) => parseFloat(s) >= 12), at + 'nothing overlaps, shrinks or is cut in the popup' + (now.bad.length ? ' (' + now.bad.join('; ') + ')' : '') + ' ' + now.sizes);
    if (long && w === 390) { await g.run(() => { const b = document.querySelector('#dialog .pf-body'); b.scrollTop = b.scrollHeight; }); if (env.shots) await g.page.screenshot(path.join(ROOT, 'screenshots/24.0b-second-look-phone.png')); }
    await g.tap('issue-use-ability');
    const copy = await g.run(pagePopupParts, '.dialog-copy');
    env.check(!copy.bad.length && copy.sizes === now.sizes && copy.tops === now.tops, at + 'the effect\'s picture of it is the same' + (copy.bad.length ? ' (' + copy.bad.join('; ') + ')' : '') + (copy.tops === now.tops ? '' : ' ' + now.tops + ' -> ' + copy.tops));
    await fxEnd(g); await sleep(200); const after = await g.run(pagePopupParts, '#dialog'); env.check(!after.bad.length, at + 'and the win after it' + (after.bad.length ? ' (' + after.bad.join('; ') + ')' : ''));
    env.check(g.page.errors.length === 0, at + 'no console errors: ' + g.page.errors.join(' | '));
  }
  for (const [w, h] of [[320, 568], [390, 844]]) {
    const g = await env.touchGame(); g.touch = true; await g.page.mobileViewport(w, h); await fxBoard(env, g, 'escalate'); await g.waitScreen('issue');
    await g.tap('issue-ability', 0, 'dialog'); await sleep(200); const now = await g.run(pagePopupParts, '#dialog'); await g.tap('issue-confirm'); const copy = await g.run(pagePopupParts, '.dialog-copy');
    env.check(!now.bad.length && !copy.bad.length && now.tops === copy.tops, w + ' x ' + h + ', Escalate: the popup and its picture ' + now.bad.concat(copy.bad).join('; ') + (now.tops === copy.tops ? '' : now.tops + ' -> ' + copy.tops)); await fxEnd(g);
  }
  if (saved.length) env.note(saved.join());
};
flows['phone-second-look-text'].timeout = 300000;

// 24.0: the dashed outline round what an ability raises stops a little before every label and goes on after it: all 15 abilities,
// measured against the real text, on a desktop and a phone.
const pageOutline = () => {
  const map = document.querySelector('[data-test="tree-map"]'), m = map.getScreenCTM(), k = m.a, gaps = Array.from(map.querySelectorAll('#tt-gaps rect[rx]')).map((e) => ['x', 'y', 'width', 'height'].map((a) => +e.getAttribute(a)));
  const texts = Array.from(map.querySelectorAll('text')).filter((t) => t.textContent.trim()).map((t) => { const b = t.getBBox(), fs = parseFloat(getComputedStyle(t).fontSize), y = +t.getAttribute('y'); return { s: t.textContent, x0: b.x, x1: b.x + b.width, y0: y - fs * 0.74, y1: y + fs * 0.22 }; });
  const out = { near: [], met: {}, off: 0, n: 0, least: 99 };
  map.querySelectorAll('.tt-band').forEach((p) => { const L = p.getTotalLength(); for (let s = 0; s < L; s += 0.5) {
    const q = p.getPointAtLength(s), cut = gaps.some((g) => q.x >= g[0] && q.x <= g[0] + g[2] && q.y >= g[1] && q.y <= g[1] + g[3]); out.n++; if (cut) out.off++;
    texts.forEach((t) => { const d = Math.hypot(Math.max(t.x0 - q.x, q.x - t.x1, 0), Math.max(t.y0 - q.y, q.y - t.y1, 0)) * k; if (d < 0.5) out.met[t.s] = 1; if (!cut) { out.least = Math.min(out.least, d); if (d < 3 && out.near.indexOf(t.s) < 0) out.near.push(t.s); } });
  } });
  return { near: out.near, met: Object.keys(out.met), least: Math.round(out.least * 10) / 10, share: Math.round(100 * out.off / out.n), n: out.n };
};
flows['tree-ability-outline'] = async function (env) {
  const T = treeModule();
  for (const [w, h] of [[1440, 900], [1366, 768], [390, 844], [320, 568]]) {
    const phone = w < 760, g = phone ? await env.touchGame() : await env.game(); if (phone) { g.touch = true; await g.page.mobileViewport(w, h); } else await g.page.viewport(w, h);
    await importTreeBackup(env, g, 'seed=9', 5000000); await g.waitScreen('tree'); let met = 0, n = 0;
    for (const st of T.STAGES) {
      if (phone) await g.tap('tree-tab-' + st); else await g.click('tree-tab-' + st);
      for (const node of T.nodes(st).filter((x) => x.effect.type === 'ability')) {
        await g.run((id) => document.querySelector('[data-tree-node="' + id + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true })), node.id); await sleep(60);
        const o = await g.run(pageOutline); n++; met += o.met.length;
        env.check(o.n > 100 && !o.near.length && o.share < 45, w + ' x ' + h + ', ' + node.effect.ability + ': the outline keeps clear of every label (nearest ' + o.least + 'px, ' + o.share + '% left out' + (o.met.length ? '; it would meet ' + o.met.join(', ') : '') + ')' + (o.near.length ? ': too near ' + o.near.join(', ') : ''));
      }
    }
    env.check(n === 15 && met > 0, w + ' x ' + h + ': all 15 abilities looked at, ' + met + ' labels in the way');
    env.check(g.page.errors.length === 0, 'no console errors: ' + g.page.errors.join(' | '));
  }
};
flows['tree-ability-outline'].timeout = 300000;

// The week stands still during an effect, whatever would move it: an auto-clicker, a held press, a hidden tab, a reload.
const FX_RUN = { levels: { 'construction-check-in-radio': 3, 'construction-steady-hand': 3 }, trouble: false };
flows['ability-freeze'] = async function (env) {
  const g = await env.keyGame();
  await fxBoard(env, g, 'night-shift', Object.assign({ slots: ['night-shift', 'forecast', 're-splice'] }, FX_RUN));
  await g.click('pause');
  await g.run(() => { window.__clicks = 0; window.IdlePM.engine.onAutoClick && 0; });
  const still = async (say, ms) => { const a = await g.run(fxStill); await sleep(ms); const m = fxMoved(a, await g.run(fxStill)); env.check(!m, say + (m ? ' (' + m + ')' : '')); };
  const moves = async (say) => { const a = await g.run(fxStill); await sleep(1700); /* an auto-click comes every 1.3 s */  const b = await g.run(fxStill); env.check(a.clock !== b.clock && a.auto !== b.auto, say + (a.clock !== b.clock && a.auto !== b.auto ? '' : ' (clock ' + a.clock + ' -> ' + b.clock + ', auto ' + a.auto + ' -> ' + b.auto + ', ' + b.phase + ', issue ' + b.issue.slice(0, 60) + ', screen ' + await g.run(() => { const d = document.querySelector('[data-test="dialog"]'); return d && d.offsetHeight ? d.dataset.testScreen : 'none'; }) + ')')); };
  await moves('the week runs and the auto-clicker clicks');
  // A held press on a Construction Job, and an ability fired by its key while it is down.
  const p = await g.run(() => { const e = document.querySelector('#col-construction .job[data-job]'), r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await g.page.down(p.x, p.y);
  await sleep(900);
  const held = await g.run(() => window.idlePMState.stats.input.held);
  env.check(held > 0, 'a held press clicks (' + held + ')');
  await g.page.type('1');
  await g.waitFor(() => !!document.querySelector('[data-test="ability-fx"]'), [], 2000, 'the effect');
  await still('no work, clicks (automatic or held), arrivals or timers while Night Shift\'s effect plays', 1500);
  await fxEnd(g);
  await sleep(900);
  const more = await g.run(() => window.idlePMState.stats.input.held);
  env.check(more >= held, 'then the held press goes on, or has ended (' + held + ' -> ' + more + ')');
  await g.page.up(p.x, p.y);
  await moves('after the effect the week goes on');
  // A second ability cannot start while one plays.
  await g.page.type('2');
  await g.waitFor(() => !!document.querySelector('[data-test="ability-fx"]'), [], 2000, 'the effect');
  await g.page.type('3');
  await sleep(100);
  env.check(await g.run(fxOn) === 'forecast' && await g.run(() => window.idlePMState.abilities.readyAt['re-splice'] === undefined), 'key 3 does nothing during Forecast\'s effect');
  await fxEnd(g);
  // A hidden tab: still, and over in its time.
  const hide = (on) => g.run((on) => { if (on) Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); else delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); return document.hidden; }, on);
  await g.page.type('3');
  await g.waitFor(() => !!document.querySelector('[data-test="ability-fx"]'), [], 2000, 'the effect');
  await hide(true);
  await still('still with the tab hidden', 1200);
  await hide(false);
  await fxEnd(g);
  await moves('and the week goes on after it');
  env.check(g.page.errors.length === 0, 'no console errors: ' + g.page.errors.join(' | '));
  // Reloaded halfway: what the ability did is there, once; the recharge too; no effect, and the week has not moved.
  const h = await env.game();
  await fxBoard(env, h, 're-splice');
  await h.click('pause');
  await h.click('ability-slot', 0);
  await sleep(700);
  env.check(await h.run(fxOn) === 're-splice', 'Re-Splice plays');
  const look = () => { const s = window.idlePMState; return JSON.stringify([s.simMs, s.jobs.map((j) => [j.id, j.stage]), s.runTotals.rawPassings, s.abilities.readyAt, s.abilities.log.length]); };
  const was = await h.run(look);
  await h.page.reload();
  await h.waitStart();
  await h.click('start-continue');
  await h.waitFor(() => !!window.idlePMState, [], 5000, 'the game back');
  const now = await h.run(() => { const s = window.idlePMState; return JSON.stringify([s.simMs, s.jobs.map((j) => [j.id, j.stage]), s.runTotals.rawPassings, s.abilities.readyAt, s.abilities.log.length]); });
  const near = (a, b) => { a = JSON.parse(a); b = JSON.parse(b); const ms = Math.abs(a.shift() - b.shift()); return JSON.stringify(a) === JSON.stringify(b) && ms < 1500; };
  env.check(near(was, now) && !await h.run(fxOn) && !await h.run(() => !!window.idlePMState.still), 'reloaded halfway: the Jobs, passings, recharge and log as they were, no effect: ' + now.slice(0, 60));
  env.check(h.page.errors.length === 0, 'no console errors: ' + h.page.errors.join(' | '));
};
// A press ends an effect from half a second on, and never reaches what is under it: a Job, a button, a key's job, the popup.
flows['ability-skip'] = async function (env) {
  const seen = () => { const s = window.idlePMState, d = document.querySelector('[data-test="dialog"]'); return JSON.stringify([s.stats.input, s.paused, s.timeSpeed, s.abilities.log.length, s.jobs, d.getAttribute('data-test-screen')]).replace(/"visibleMs":\d+/, ''); };
  const fresh = async (id, more, touch) => { const g = touch ? await env.touchGame() : await env.keyGame(); if (touch) { g.touch = true; await g.page.mobileViewport(390, 844); } await fxBoard(env, g, id, more); return g; };
  const fire = async (g, id) => { await g.run(() => { window.idlePMState.abilities.readyAt = {}; window.idlePMState.abilities.effects = []; }); await sleep(700); await fxFire(g, id); await g.waitFor(() => !!document.querySelector('[data-test="ability-fx"]'), [], 2000, 'the effect'); return Date.now(); };
  const mid = (sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
  let g = await fresh('forecast', { slots: ['forecast', 'night-shift', null] });
  for (const [what, sel] of [['a Job', '#col-ce .job[data-job]'], ['the Tech tree button', '[data-test="tree-button"]'], ['Pause', '[data-test="pause"]']]) {
    const p = await g.run(mid, sel);
    await fire(g, 'forecast');
    const was = await g.run(seen);
    await g.page.click(p.x, p.y);
    await sleep(60);
    env.check(await g.run(fxOn) === 'forecast' && await g.run(seen) === was, 'a click on ' + what + ' at once does nothing: the effect goes on');
    await sleep(600);
    await g.page.click(p.x, p.y);
    await sleep(150);
    env.check(!await g.run(fxOn) && !await g.run(() => !!window.idlePMState.still) && await g.run(seen) === was, 'after half a second a click there ends it, and does nothing to ' + what);
  }
  const job = await g.run(mid, '#col-ce .job[data-job]'), n = await g.run(() => JSON.stringify(window.idlePMState.stats.input));
  await g.click('pause'); await sleep(200); await g.page.click(job.x, job.y); await sleep(100);
  env.check(await g.run(() => JSON.stringify(window.idlePMState.stats.input)) !== n, 'the next click counts as ever');
  await g.click('pause');
  // Keys: Enter with the focus on a button, Escape, a number.
  for (const k of ['Enter', 'Escape', '2']) {
    await fire(g, 'forecast');
    await g.run(() => document.querySelector('[data-test="tree-button"]').focus());
    const was = await g.run(seen);
    await sleep(600);
    if (k === '2') await g.page.type('2'); else await treeKey(g, k);
    await sleep(150);
    env.check(!await g.run(fxOn) && await g.run(seen) === was, k + ' ends it and does nothing else');
  }
  env.check(g.page.errors.length === 0, 'no console errors: ' + g.page.errors.join(' | '));
  // Over the popup: a click where Continue is ends the effect and leaves the result up; the next one closes it.
  g = await fresh('escalate');
  await fxFire(g, 'escalate');
  const c = await g.run(mid, '[data-test="issue-result-continue"]');
  await sleep(700);
  await g.page.click(c.x, c.y);
  await sleep(150);
  env.check(!await g.run(fxOn) && (await g.status()).screen === 'issue-result', 'over the issue popup: the effect ends, the result stays up');
  await g.click('issue-result-continue');
  await g.waitNoScreen(3000);
  env.check(g.page.errors.length === 0, 'no console errors: ' + g.page.errors.join(' | '));
  // A finger on a phone.
  g = await fresh('night-shift', {}, true);
  await fxFire(g, 'night-shift');
  const q = await g.run(mid, '#col-construction .job[data-job]');
  const was = await g.run(seen);
  await g.page.tap(q.x, q.y); await sleep(60);
  env.check(await g.run(fxOn) === 'night-shift' && await g.run(seen) === was, 'phone: a tap at once does nothing');
  await sleep(600);
  await g.page.tap(q.x, q.y); await sleep(200);
  env.check(!await g.run(fxOn) && await g.run(seen) === was, 'phone: a tap after half a second ends it, and is no Follow Up');
  await g.tap('pause'); await sleep(200); await g.page.tap(q.x, q.y); await sleep(150);
  env.check(await g.run(seen) !== was, 'phone: the next tap counts');
  env.check(g.page.errors.length === 0, 'no console errors: ' + g.page.errors.join(' | '));
};
// Low motion: every ability does the same at once, with a stamp and no effect, and the week goes on.
flows['ability-low-motion'] = async function (env) {
  const bad = [];
  for (const f of FX_ABILITIES) {
    const g = await env.calmGame();
    await fxBoard(env, g, f.id);
    await fxFire(g, f.id);
    const r = await g.run((id) => { const s = window.idlePMState, st = document.querySelector('[data-test="ability-stamp"]'); return { fx: !!document.querySelector('[data-test="ability-fx"]'), still: !!s.still, stamp: st && st.dataset.ability, flat: st && st.classList.contains('flat'), cool: window.IdlePM.engine.cooldownLeft(s, id) > 11 || window.IdlePM.engine.abilityRunning(s, id) !== null, glow: getComputedStyle(document.querySelector('#col-permit .trough') || document.body).animationName, live: document.querySelector('[data-test="ability-live"]').textContent }; }, f.id);
    const popup = f.id === 'escalate' || f.id === 'second-look';
    if (r.fx || r.still || !r.cool || r.glow !== 'none' || (!popup && (r.stamp !== f.id || !r.flat))) bad.push(f.id + ': ' + JSON.stringify(r));
    await g.page.close().catch(() => {});
  }
  env.check(!bad.length, 'all ' + FX_ABILITIES.length + ' abilities, low motion: no effect, no standstill, a still stamp: ' + bad.join(' | '));
};
flows['ability-low-motion'].timeout = 300000;

// Forecast (24.0): fired in one week, it calls off the next week's issue (?issue= decides that one), and the week report says so.
// FC_OPTS also deals Paint Marks Week first (?offer=), the card that calls the same issue off in issues-ui.
const FC_OPTS = { own: ['forecast'], slots: ['forecast', null, null], issue: ['cons-locate-miss'], offer: ['construction-paintMarks'], weekSeconds: 10 };
flows['forecast-called-off'] = async function (env) {
  const saved = [], g = await env.game();
  await importAbilityBackup(env, g, Object.assign({}, FC_OPTS, { offer: null }));
  await g.waitScreen('tree'); await g.click('tree-back'); await g.waitNoScreen();
  await abStartWeek(g);
  const plan = await g.run(() => ({ id: window.idlePMState.nextIssuePlan.templateId, week: window.idlePMState.nextIssuePlan.week }));
  await g.click('ability-slot', 0);
  await fxEnd(g);
  env.check(plan.id === 'cons-locate-miss' && await g.run(() => window.idlePMState.nextIssuePlan.off.by) === 'Forecast', 'Locate miss, planned for week ' + plan.week + ', is called off by Forecast');
  const seen = await g.run(() => window.idlePMState.issueLog.length);
  for (let w = 0; w < 2; w++) {
    await g.waitFor(() => window.idlePMState.phase === 'draft', [], 40000, 'the Friday draft, with no issue in the way');
    if (w) break;
    await g.waitScreen('draft');
    await g.choose('draft-pick', 0, 'draft-take');
    await sleep(300);
    if ((await g.status()).screen === 'replace') await g.choose('replace-pick', 0, 'replace-confirm');
    await g.waitFor(() => window.idlePMState.phase !== 'draft', [], 5000, 'the pick');
    await sleep(300);
    if ((await g.status()).screen === 'week-ready') await g.click('report-start'); else await abStartWeek(g);
  }
  env.check(await g.run(() => window.idlePMState.issueLog.length) === seen, 'no issue in either week');
  await sleep(300);
  if (await g.count('report-minimize')) await g.click('report-minimize');
  const rep = await g.run(() => window.IdlePM.engine.weekIssues(window.idlePMState, window.idlePMState.week));
  env.check(JSON.stringify(rep).indexOf('Forecast') >= 0, 'the week\'s issues say so: ' + JSON.stringify(rep.off));
  env.check(g.page.errors.length === 0, 'no console errors: ' + g.page.errors.join(' | '));
  if (saved.length) env.note('saved ' + saved.length + ': ' + saved.join(', '));
};

// ---------- Build 18 step 5: issues on the board, in the popup, in the week report and in the stats ----------
// One run (seed 8, `?issue=` and `?offer=`): License lapsed (CE slower) in Week 1, Rubber Stamp drafted, Stale usage data in
// Week 2 (Rubber Stamp's note), Ice storm in Week 3 (Construction stopped), Property manager says no (a send-back). Then
// a called-off issue in a week report (the Q1-close backup of FC_OPTS, its Forecast not used).
const IU_QUERY = 'seed=8&week=20&offer=rubber-stamp&issue=ce-license-lapsed,ce-survey-gap,wx-ice-storm,cons-property-manager';
function pageIssuesUi() {
  const q = (s, r) => (r || document).querySelector(s), all = (s, r) => Array.from((r || document).querySelectorAll(s)), vis = (e) => !!(e && e.offsetParent);
  const box = (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; };
  // Text cut inside its own box, or past the screen's sides.
  const cut = all('[data-test="effect-tag"], [data-test="stage-tab-effect"], [data-test="issue-note"], .kind-tag, [data-test="report-issue"] *, [data-test="report-issue-off"] *, .report-tabs [role="tab"], .notes[data-open] [data-test="note"]')
    .filter(vis).filter((e) => !e.closest('.tab-sizer') && !e.classList.contains('sr-only')).filter((e) => { const r = e.getBoundingClientRect(); return e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 || r.left < -1 || r.right > innerWidth + 1; }).map((e) => (e.dataset.test || e.className) + ':' + e.textContent.slice(0, 30));
  const item = (e) => ({ title: q('.ir-title', e).textContent, word: q('[data-test="report-issue-word"]', e).textContent, rows: all('.ir-row', e).map((r) => r.children[0].textContent + ' ' + r.children[1].textContent), size: parseFloat(getComputedStyle(q('.ir-row', e)).fontSize) });
  const live = (h) => all('[data-test="' + h + '"]').filter((e) => !e.closest('.tab-sizer'));
  return { cut,
    tags: all('[data-test="effect-tag"]').map((e) => ({ stage: e.closest('[data-stage]').dataset.stage, kind: e.dataset.kind, text: q('[aria-hidden]', e).textContent, title: e.title, shown: vis(e), size: parseFloat(getComputedStyle(e).fontSize), box: box(e) })),
    tabs: all('[data-test="stage-tab"]').map((e) => ({ stage: e.dataset.stage, fx: (q('[data-test="stage-tab-effect"]', e) || {}).textContent || null, balloon: (q('[data-test="tab-issue-balloon"]', e) || {}).textContent || null, say: e.getAttribute('aria-label'), box: box(e) })),
    notes: all('[data-test="note"]').map((e) => e.dataset.note + ': ' + e.textContent),
    pins: all('.badge [data-test="note-balloon"][data-note="issue"]').map((e) => e.closest('[data-stage]').dataset.stage), tilePins: all('.tile [data-test="note-balloon"][data-note="issue"]').length,
    popup: { screen: (q('[data-test="dialog"]') || { getAttribute() {} }).getAttribute('data-test-screen'), kind: live('issue-kind').map((e) => e.textContent).join(), text: (q('[data-test="dialog"]') || {}).textContent,
      notes: ['safe', 'risky'].map((k) => all('[data-test="issue-' + k + '"] [data-test="issue-note"]').map((e) => e.textContent)) },
    happened: live('report-issue').map(item), off: live('report-issue-off').map(item), panel: live('issues-view').map((e) => e.textContent).join() };
}
async function iuWalk(env, g, at, shot) {
  const press = (h, i, w) => (g.touch ? g.tap(h, i, w) : g.click(h, i, w));
  const phone = !!g.touch, see = () => g.run(pageIssuesUi);
  const pick = async (card, i, confirm) => { await press(card, i, 'dialog'); await press(confirm); };
  const fits = async (u, what) => { const wide = phone ? await g.run(() => window.IdlePM.viewport.measure().wide) : []; env.check(!u.cut.length && !wide.length, at + ' ' + what + ': nothing cut or past the sides' + (u.cut.length || wide.length ? ': ' + u.cut.concat(wide).join(' | ') : '')); };
  const untilIssue = (label) => g.waitFor(() => window.idlePMState.issue && document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen') === 'issue', [], 45000, label);
  const safe = async () => { await pick('issue-safe', 0, 'issue-confirm'); await g.skipResult(phone); await g.waitFor(() => !window.idlePMState.issue, [], 5000, 'the issue done'); };
  const toReport = async () => { await (phone ? g.phoneSpeed('fast') : g.speed('fast')); await g.waitFor(() => window.idlePMState.phase === 'draft' && document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen') === 'draft', [], 45000, 'the week report'); };
  await g.goto(IU_QUERY);
  await g.waitScreen('opening');
  await pick('opening-pick', 0, 'opening-take');
  await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await press('main-action');
  // Week 1: a milestone-wide issue; its balloon is on the column's badge, no tile.
  await untilIssue('License lapsed');
  let u = await see();
  env.check(phone ? u.tabs[0].balloon === '1' && u.tabs.filter((t) => t.balloon).length === 1 && /open issue/.test(u.tabs[0].say) : u.pins.join() === 'ce' && !u.tilePins, at + ': the milestone-wide issue\'s balloon is on Capacity Engineering\'s badge: ' + JSON.stringify(phone ? u.tabs[0] : u.pins));
  env.check(/\(\d+ Jobs? active\)/.test(u.popup.text) && /Whole milestone · \d+ Jobs? active/.test(u.popup.text), at + ': the popup names the whole milestone and how many Jobs the slowdown affects');
  await fits(u, 'milestone-wide popup'); await shot('wide-popup');
  await safe();
  await press('pause'); await sleep(200);
  u = await see();
  const slow = u.tags[0] || {};
  env.check(u.tags.length === 1 && slow.stage === 'ce' && slow.shown && slow.size >= 10 && /^SLOW 40% · (1|1\.\d) DAYS?$/.test(slow.text), at + ': the SLOW tag: ' + JSON.stringify(u.tags));
  env.check(u.notes.some((n) => /^effects: .*CAPACITY ENGINEERING 40% SLOWER: LICENSE LAPSED\.$/i.test(n)), at + ': the general note names the issue: ' + u.notes.join(' / '));
  if (phone) env.check(u.tabs[0].fx === 'SLOW 40%' && /40% slower by an issue/.test(u.tabs[0].say), at + ': the tab says SLOW 40%');
  await fits(u, 'SLOW tag'); await shot('slow-tag');
  await press('pause');
  await toReport();
  await press('report-issues'); await sleep(150);
  u = await see();
  env.check(u.happened.length === 1 && u.happened[0].title === 'License lapsed' && u.happened[0].word === 'FILED' && !u.off.length && /^Where Capacity Engineering \(whole milestone\)$/.test(u.happened[0].rows[0]) && /^Choice Safe: Use the old backup tool$/.test(u.happened[0].rows[1]) &&
    /^Result .*40% slower/.test(u.happened[0].rows[2]) && u.happened[0].size >= 13, at + ': the report\'s Issues tab: ' + JSON.stringify(u.happened));
  await fits(u, 'Issues tab'); await shot('report-issues');
  await press('report-tab-report');
  await pick('draft-pick', 0, 'draft-take');
  await g.waitScreen('week-ready');
  await press('report-issues'); await sleep(150);
  u = await see();
  env.check(u.happened.length === 1, at + ': the week-ready popup has the Issues tab too'); await fits(u, 'week-ready Issues tab');
  await press('report-start'); await (phone ? g.phoneSpeed('slow') : g.speed('slow'));
  // Week 2: Rubber Stamp's note, under the Risky choice only.
  await untilIssue('Stale usage data');
  u = await see();
  env.check(!u.popup.notes[0].length && u.popup.notes[1].length === 1 && /^Rubber Stamp: the Risky choice wins for sure/.test(u.popup.notes[1][0]) && !u.popup.kind, at + ': Rubber Stamp\'s note is under Risky: ' + JSON.stringify(u.popup.notes));
  await fits(u, 'popup note'); await shot('popup-note');
  await safe();
  await toReport(); await pick('draft-pick', 0, 'draft-take'); await g.waitScreen('week-ready'); await press('report-start'); await (phone ? g.phoneSpeed('slow') : g.speed('slow'));
  // Week 3: weather, STOPPED.
  await untilIssue('Ice storm');
  u = await see();
  env.check(u.popup.kind === 'WEATHER', at + ': the grey WEATHER tag'); await fits(u, 'weather popup'); await shot('weather-popup');
  await safe();
  await press('pause');
  if (phone) await press('stage-tab', 3);
  await sleep(300);
  u = await see();
  env.check(u.tags.length === 1 && u.tags[0].stage === 'construction' && u.tags[0].shown && /^STOPPED · (1|2|1\.\d) DAYS?$/.test(u.tags[0].text) && u.notes.some((n) => /CONSTRUCTION STOPPED: ICE STORM/i.test(n)), at + ': the STOPPED tag: ' + JSON.stringify(u.tags));
  if (phone) env.check(u.tabs[3].fx === 'STOPPED', at + ': the tab says STOPPED');
  await fits(u, 'STOPPED tag'); await shot('stopped-tag');
  await press('pause');
  // Week 4 or 5: the send-back and its Job note.
  const end = Date.now() + 90000;
  await (phone ? g.phoneSpeed('fast') : g.speed('fast'));
  let back = null;
  while (Date.now() < end && !back) {
    const s = await g.status();
    if (s.screen === 'issue') { const id = await g.run(() => window.idlePMState.issue.templateId === 'cons-property-manager' && window.idlePMState.issue.jobId); await safe(); if (id) back = id; }
    else if (s.screen === 'draft') await pick('draft-pick', 0, 'draft-take');
    else if (s.screen === 'replace') await pick('replace-pick', 0, 'replace-confirm');
    else if (s.screen === 'week-ready') await press('report-start');
    else if (s.screen === 'recap') await press('recap-continue');
    else if (!s.screen && s.phase === 'ready') await press('main-action');
    await sleep(80);
  }
  env.check(!!back, at + ': Property manager says no came');
  // Its details: hovered (desktop, paused), or long-pressed (phone, the week running) with its tab and queue open.
  if (phone) { await g.phoneSpeed('slow'); await press('stage-tab', 1); } else await press('pause');
  await sleep(200);
  const spot = () => g.run((id) => {
    const t = document.querySelector('#board [data-job="' + id + '"][data-tip], #board [data-job="' + id + '"] [data-tip]'); if (!t || !t.offsetParent) return null;
    // Only the column itself scrolls, as under a finger (scrollIntoView would move the clipped board too).
    const tr = t.closest('.trough'), below = t.getBoundingClientRect().bottom + 12 - tr.getBoundingClientRect().bottom;
    if (below > 0) tr.scrollTop += below;
    const r = t.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; }, back);
  // The test's own taps scroll the clipped board (pagePoint); a finger cannot.
  const unscroll = () => g.run(() => { const b = document.getElementById('board'); b.scrollLeft = 0; b.scrollTop = 0; });
  await unscroll();
  let at1 = await spot();
  if (!at1 && await g.count('queue-deck', 'stage-design')) { await press('queue-deck', 0, 'stage-design'); await unscroll(); at1 = await spot(); }
  env.check(!!at1, at + ': the sent-back Job is on the board');
  if (phone) await g.page.touchDown(at1.x, at1.y); else await g.page.move(at1.x, at1.y);
  await sleep(phone ? 600 : 900);
  if (phone) await g.run(() => { window.IdlePM.engine.pause(window.idlePMState, Date.now()); }); // the clock held, so the Job stays while it is looked at
  await sleep(300);
  const tip = await g.run((id) => { const t = document.getElementById('perk-tip'), r = t.getBoundingClientRect(); return { notes: window.idlePMState.jobs.find((x) => x.id === id).notes, shown: !t.hidden, text: t.textContent, ok: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }; }, back);
  env.check(tip.shown && tip.ok && tip.notes.length <= 5 && /Job notes.*• Construction: sent back to Design \(Property manager says no\)/.test(tip.text), at + ': the details show the send-back note, inside the screen: ' + JSON.stringify(tip));
  await shot('job-note');
  const still = await g.run((id) => { const t = document.querySelector('#board [data-job="' + id + '"]'), tr = document.querySelector('#col-design .trough'); return { shown: !document.getElementById('perk-tip').hidden, job: t ? t.className : null, scroll: tr.scrollTop, stage: window.idlePMState.jobs.find((x) => x.id === id).stage }; }, back);
  env.check(still.shown, at + ': the details stay up while held: ' + JSON.stringify(still));
  if (phone) await g.page.touchUp();
  // Stats.
  await openStats(g, phone); await sleep(200);
  const tabs = await g.run(() => Array.from(document.querySelectorAll('[data-test="dialog"] [role="tab"]'), (t) => t.textContent));
  const idx = tabs.findIndex((t) => /Issues/.test(t));
  await g.run((i) => document.querySelectorAll('[data-test="dialog"] [role="tab"]')[i].click(), idx); await sleep(200);
  const st = await g.run(() => Array.from(document.querySelectorAll('[data-test="dialog"] .st-table tr')).filter((r) => r.offsetParent).map((r) => r.textContent));
  env.check(st.some((r) => /^Covered by a card or upgrade\d/.test(r)) && st.some((r) => /^Jobs sent back1$/.test(r)) && st.some((r) => /^Odd issues seen\d+ of 25/.test(r)), at + ': the stats lines: ' + st.join(' / '));
  if (phone) env.check(!(await g.run(() => window.IdlePM.viewport.measure().wide)).length, at + ' stats: nothing past the sides');
  await shot('stats');
}
async function iuCalledOff(env, g, at, shot) {
  const press = (h, i, w) => (g.touch ? g.tap(h, i, w) : g.click(h, i, w));
  await importAbilityBackup(env, g, FC_OPTS);
  await g.waitScreen('tree'); await press('tree-back'); await g.waitNoScreen();
  await abStartWeek(g);
  const issues = async () => { while (await g.run(() => window.idlePMState.phase !== 'draft')) { if ((await g.status()).screen === 'issue') { await press('issue-safe', 0, 'dialog'); await press('issue-confirm'); await g.skipResult(!!g.touch); } await sleep(100); } };
  await issues();
  await g.waitFor(() => document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen') === 'draft' || (window.idlePMState.phase === 'draft' && !document.querySelector('[data-test="dialog"]').hasAttribute('data-test-screen')), [], 5000, 'the draft');
  if (!(await g.status()).screen) await press('main-action');
  await press('draft-pick', 0, 'dialog'); await press('draft-take');
  await g.waitFor(() => window.idlePMState.phase !== 'draft', [], 5000, 'the pick');
  if ((await g.status()).screen === 'replace') { await press('replace-pick', 0, 'dialog'); await press('replace-confirm'); }
  await sleep(300);
  if ((await g.status()).screen === 'week-ready') await press('report-start'); else await abStartWeek(g);
  await issues();
  await sleep(400);
  if (!(await g.status()).screen) await press('main-action');
  await press('report-issues'); await sleep(150);
  const u = await g.run(pageIssuesUi);
  env.check(u.off.length === 1 && u.off[0].title === 'Locate miss' && u.off[0].word === 'CALLED OFF' && u.off[0].rows.join(' / ') === 'Where Construction / Reason Called off by Paint Marks Week.' && !u.cut.length, at + ': the called-off issue and its reason: ' + JSON.stringify(u.off) + u.cut.join());
  await shot('report-called-off');
}
flows['issues-ui'] = async function (env) {
  const saved = [], g = await env.game(), shot = (n) => abShot(env, g, saved, 'desktop-issues-' + n);
  await iuWalk(env, g, 'desktop', shot);
  const h = await env.game();
  await iuCalledOff(env, h, 'desktop', (n) => abShot(env, h, saved, 'desktop-issues-' + n));
  if (saved.length) env.note('saved ' + saved.length + ': ' + saved.join(', '));
};
flows['issues-ui'].timeout = 400000;
// Every issue of the game in the phone popup, with two notes a choice (a card's and Post-Mortem's), and the week report's
// Issues tab: nothing cut or past the sides at this width.
async function iuEveryIssue(env, g, at) {
  await g.goto('seed=8&week=600&issueChance=0');
  await g.waitScreen('opening');
  await g.tap('opening-pick', 0, 'dialog'); await g.tap('opening-take');
  await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await g.tap('main-action'); await sleep(200); await g.tap('pause');
  const ids = await g.run(() => window.idlePMState.config.issues.templates.map((t) => t.id)), bad = [];
  for (const id of ids) {
    const r = await g.run((x) => {
      const s = window.idlePMState, E = window.IdlePM.engine, tpl = s.config.issues.templates.find((t) => t.id === x);
      const job = E.stageJobs(s, 'ce')[0], iss = E.buildIssue(s, tpl, tpl.shape === 'wide' ? null : job);
      iss.options.forEach((o) => { o.notes = ['Knows a Guy: no Job is sent back; 0.75 workdays of Capacity Engineering work instead.', 'Post-Mortem: this issue costs half.']; });
      iss.id += '-' + x; s.issue = iss; return iss.title;
    }, id);
    await g.waitFor((t) => document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen') === 'issue' && document.getElementById('dlg-title').textContent === t, [r], 3000, r);
    const q = await g.run(pageIssueRows), u = await g.run(pageIssuesUi), title = await g.run(() => { const e = document.getElementById('dlg-title'); return e.scrollWidth <= e.clientWidth + 1; });
    const wide = await g.run(() => window.IdlePM.viewport.measure().wide.filter((x) => !/st-roll/.test(x))); // the start screen's paper roll behind it is clipped
    if (q.problems.length || u.cut.length || wide.length || !title || u.popup.notes.some((n) => n.length !== 2)) bad.push(id + ': ' + q.problems.concat(u.cut, wide, title ? [] : ['title cut']).join('; '));
  }
  env.check(ids.length === 84 && !bad.length, at + ': all ' + ids.length + ' issues with two notes a choice read whole: ' + bad.slice(0, 12).join(' | '));
}
// One flow a width, so they can run side by side.
[[320, 700], [375, 667], [390, 844], [412, 915]].forEach((size) => {
  const name = 'phone-issues-ui-' + size[0];
  flows[name] = async function (env) {
    const saved = [], at = size.join('x'), pre = 'phone' + size[0] + '-issues-';
    const g = await env.touchGame(); g.touch = true;
    await g.page.mobileViewport(size[0], size[1]);
    await iuWalk(env, g, at, (n) => abShot(env, g, saved, pre + n));
    const h = await env.touchGame(); h.touch = true;
    await h.page.mobileViewport(size[0], size[1]);
    await iuCalledOff(env, h, at, (n) => abShot(env, h, saved, pre + n));
    if (saved.length) env.note('saved ' + saved.length + ': ' + saved.join(', '));
  };
  flows[name].timeout = 400000;
  // 18.0 step 6 (review fixes): the ability row, the message strip after an issue, and where the note balloons sit.
  flows['phone-strip-' + size[0]] = async function (env) {
    const saved = [], at = size.join('x'), g = await env.touchGame(); g.touch = true;
    await g.page.mobileViewport(size[0], size[1]);
    await g.goto('seed=8&week=600&issueChance=0');
    await g.waitScreen('opening'); await g.tap('opening-pick', 0, 'dialog'); await g.tap('opening-take');
    await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
    // Every ability, three at a time, and the empty slots: whole names, clear of the dot, inside the dock.
    const ids = await g.run(() => window.IdlePM.abilities.LIST.map((a) => a.id)), bad = [];
    for (let i = 0; i <= ids.length; i += 3) {
      const three = [0, 1, 2].map((k) => ids[i + k] || null);
      await g.run((list) => { const s = window.idlePMState; list.forEach((id, k) => { if (id) s.tree.levels[window.IdlePM.abilities.get(id).node] = 1; s.abilities.slots[k] = id; }); }, three);
      await g.waitFor((list) => Array.from(document.querySelectorAll('[data-test="ability-slot"]')).filter((b, k) => (b.dataset.ability || null) === list[k]).length === 3, [three], 3000, 'the abilities shown');
      bad.push(...await g.run(() => {
        const dock = document.getElementById('dock').getBoundingClientRect(), out = [];
        document.querySelectorAll('[data-test="ability-slot"]').forEach((b) => {
          const r = b.getBoundingClientRect(), n = b.querySelector('.abtn-n'), dot = b.querySelector('.abtn-i').getBoundingClientRect(), name = b.dataset.ability || 'empty';
          if (r.left < dock.left || r.right > dock.right) out.push(name + ' past the dock');
          if (parseFloat(getComputedStyle(n).fontSize) < 12) out.push(name + ' shrunk');
          const rg = document.createRange(); rg.selectNodeContents(n);
          Array.from(rg.getClientRects()).forEach((q) => {
            if (q.left < r.left || q.right > r.right - 2 || q.top < r.top || q.bottom > r.bottom) out.push(name + ' text cut');
            if (q.right > dot.left && q.left < dot.right && q.bottom - 3 > dot.top && q.top + 3 < dot.bottom) out.push(name + ' text under the dot');
          });
        });
        return out;
      }));
      if (i === 6) await abShot(env, g, saved, 'phone' + size[0] + '-ability-row');
    }
    env.check(!bad.length, at + ': all ' + ids.length + ' ability names and the empty slots show whole inside the dock: ' + bad.join(', '));
    // Every issue's name with every result word: whole, inside the strip, whose height never changes.
    const strip = await g.run(async () => {
      const s = window.idlePMState, ts = s.config.issues.templates, out = [], heights = {}, words = {};
      const kinds = [['safe', null, null], ['covered', null, null], ['risky', true, null], ['risky', false, null], ['risky', true, 'second-look'], ['ability', null, 'escalate'], ['ability', null, 'reroute'],
        ['ability', null, 'emergency-locate'], ['risky', false, 'rollback'], ['risky', false, 'fast-resubmit']];
      const longest = ts.slice().sort((a, b) => b.title.length - a.title.length).slice(0, 12);
      const wait = (f) => new Promise((done) => { const t0 = Date.now(), k = setInterval(() => { if (f() || Date.now() - t0 > 2000) { clearInterval(k); done(); } }, 15); });
      for (const t of longest) for (const k of (t === longest[0] ? kinds : kinds.slice(0, 5).concat(kinds.slice(7, 8)))) {
        const id = 'T' + out.length + t.id + k.join();
        s.lastIssueResult = { id: id, title: t.title, templateId: t.id, stage: t.stage, jobId: null, choice: k[0] === 'ability' ? 2 : k[0] === 'risky' ? 1 : 0, options: [{ chance: 1 }, { chance: 0.4 }],
          outcome: { kind: k[0], success: k[1], ability: k[2], label: 'x', chance: 0.4, consequences: ['No delay.'] } };
        const n = document.getElementById('notice'), key = t.title;
        n.innerHTML = '';
        await wait(() => n.textContent.indexOf(key) >= 0);
        const r = n.getBoundingClientRect(), badge = n.querySelector('[data-test="issue-result-badge"]'), text = n.querySelector('[data-test="issue-result-text"]'), b = n.querySelector('button').getBoundingClientRect();
        heights[Math.round(r.height)] = 1; words[badge.textContent] = 1;
        if (text.textContent !== t.title) out.push('says ' + text.textContent);
        [badge, text].forEach((e) => { const rg = document.createRange(); rg.selectNodeContents(e); Array.from(rg.getClientRects()).forEach((q) => { if (q.left < r.left || q.right > b.left || q.top < r.top || q.bottom > r.bottom) out.push(badge.textContent + ' ' + t.title + ' cut'); }); });
      }
      return { out: out, heights: Object.keys(heights), words: Object.keys(words) };
    });
    env.check(!strip.out.length && strip.heights.length === 1 && strip.words.length === 9, at + ': the strip names the issue whole with every result word: ' + JSON.stringify(strip));
    await abShot(env, g, saved, 'phone' + size[0] + '-issue-strip');
    // A slowed bottleneck: its tab shows the slowdown note's number, as the orange tag does; its own number is by the word.
    await g.run(() => { const s = window.idlePMState; s.abilities.slots = [null, null, null]; });
    await g.tap('main-action');
    await g.run(() => { window.idlePMState.tempMods.push({ stage: 'ce', speed: 0.6, untilAbs: 240000, title: 'License lapsed' }); });
    await sleep(400); await g.tap('pause'); await sleep(300);
    const n = await g.run(() => { const t = (q) => { const e = document.querySelector(q); return e && e.offsetParent ? e.textContent : null; }, num = (k) => { const e = document.querySelector('[data-test="note"][data-note="' + k + '"] .balloon'); return e && e.textContent; };
      return { effects: num('effects'), neck: num('neck'), tab: t('[data-test="stage-tab"][data-stage="ce"] [data-test="tab-effect-balloon"]'), tag: t('.iss-fx .balloon'), word: t('[data-test="neck-number"]') }; });
    env.check(n.effects && n.tab === n.effects && n.tag === n.effects && n.word === n.neck, at + ': the tab and the tag show the slowdown note\'s number: ' + JSON.stringify(n));
    await abShot(env, g, saved, 'phone' + size[0] + '-note-numbers');
    // The week report's note number sits on the dock, not in the page's corner.
    await g.run(() => { const s = window.idlePMState; s.config.weekSeconds = 5; });
    await g.tap('pause');
    await g.waitScreen('draft', 60000);
    await g.tap('report-minimize'); await g.waitNoScreen(); await sleep(200);
    const pin = await g.run(() => { const p = document.querySelector('.pin[data-note="report"]'), r = p.getBoundingClientRect(), d = document.getElementById('dock').getBoundingClientRect(); return { shown: !p.hidden && r.width > 0, in: r.left >= d.left - 10 && r.right <= d.right + 10 && r.top >= d.top - 10 && r.bottom <= d.bottom, n: p.textContent }; });
    env.check(pin.shown && pin.in, at + ': the week report note\'s balloon is on the dock: ' + JSON.stringify(pin));
    await abShot(env, g, saved, 'phone' + size[0] + '-report-balloon');
    if (saved.length) env.note('saved ' + saved.length + ': ' + saved.join(', '));
  };
  flows['phone-issue-texts-' + size[0]] = async function (env) {
    const g = await env.touchGame(); g.touch = true;
    await g.page.mobileViewport(size[0], size[1]);
    await iuEveryIssue(env, g, size.join('x'));
  };
});

// Phone (390 x 844, taps): the picker (milestone tabs, slots stacked), the ability row above the dock, Night Shift firing, a
// long press showing the line without firing, the label under the stage badge, the auto-clicker icon on the badge.
flows['phone-abilities'] = async function (env) {
  const saved = [];
  const g = await env.touchGame();
  g.touch = true;
  await g.page.mobileViewport(390, 844);
  await importAbilityBackup(env, g, { own: ['night-shift', 'forecast', 'second-look', 'redesign'], slots: ['night-shift', 'forecast', null], autos: ['construction'] });
  await g.waitScreen('tree');
  await g.tap('tree-abilities');
  await g.waitScreen('tree-abilities');
  let p = await g.run(pagePicker);
  env.check(p.tabs.length === 5 && p.cards.length === 3 && p.slots.every((s) => s.left === p.slots[0].left) && p.slots[1].top > p.slots[0].top, 'phone picker: five milestone tabs, three cards, the slots stacked (' + p.tabs.join(' | ') + ')');
  const tabRings = await g.run(() => Array.from(document.querySelectorAll('[data-test="picker-tab"]'), (t) => { const b = t.querySelector('.tt-badge'), ms = getComputedStyle(t).getPropertyValue('--ms').trim();
    const rgb = (h) => { h = h.replace('#', ''); return 'rgb(' + [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).join(', ') + ')'; };
    return { ring: getComputedStyle(b).borderTopColor, code: getComputedStyle(b).color, want: rgb(ms), on: t.getAttribute('aria-selected') === 'true', fill: getComputedStyle(b).backgroundColor }; }));
  env.check(tabRings.every((t) => t.ring === t.want && (t.on ? t.fill === t.want : t.code === t.want)) && new Set(tabRings.map((t) => t.want)).size === 5,
    'phone picker tabs: each ring (and code, or the open tab\'s fill) in its milestone\'s colour: ' + tabRings.map((t) => t.ring).join(' | '));
  env.check(p.slots.filter((s) => !s.empty).every((s) => s.unequip === 'Unequip'), 'phone: each filled slot has its Unequip button');
  await g.tap('picker-tab', 1);
  p = await g.run(pagePicker);
  env.check(p.cards.map((c) => c.id).join() === 'second-look,redesign,pre-submittal-meeting' || p.cards.some((c) => c.id === 'redesign'), 'the Design tab shows Design\'s three: ' + p.cards.map((c) => c.id).join());
  await g.tap('picker-card', p.cards.findIndex((c) => c.id === 'redesign'));
  p = await g.run(pagePicker);
  env.check(p.primary === 'Equip Redesign · slot 3', 'phone primary: "' + p.primary + '"');
  await abShot(env, g, saved, 'phone-picker');
  await g.tap('picker-equip');
  env.check((await g.run(pagePicker)).equipped === '3 / 3', 'equipped by tap');
  await g.tap('abilities-back');
  await g.waitScreen('tree');
  await g.tap('tree-back');
  await g.waitNoScreen();
  await abStartWeek(g);
  await g.tap('pause');
  let d = await g.run(pageDock);
  env.check(d.slots.length === 3 && d.slots.every((s) => s.bottom <= d.pause.top + 0.5) && Math.max(...d.slots.map((s) => s.width)) - Math.min(...d.slots.map((s) => s.width)) <= 1, 'a row of three equal buttons above the dock row (' + d.slots.map((s) => s.width).join(', ') + ')');
  await abShot(env, g, saved, 'phone-ability-row');
  // Build 15.0: name and coloured dot only (no state line, no key), three equal shares of the row at 390 and 360; a long name
  // is whole on more lines (18.0 step 6); the state is in the long-press text.
  for (const [w, h] of [[390, 844], [360, 800]]) {
    await g.page.mobileViewport(w, h); await sleep(300);
    const rw = await g.run(() => Array.from(document.querySelectorAll('[data-test="ability-slot"]'), (b) => {
      const r = b.getBoundingClientRect(), n = b.querySelector('.abtn-n'), dot = b.querySelector('.abtn-i'), cs = getComputedStyle(n);
      return { w: r.width, top: Math.round(r.top), right: r.right, sub: !!b.querySelector('.abtn-s, .abtn-k, .abtn-pie, .abtn-bar'), dot: !!dot && dot.getBoundingClientRect().width > 0,
        dotIn: !!dot && dot.getBoundingClientRect().right <= r.right + 0.5, whole: cs.whiteSpace === 'normal' && n.scrollWidth <= n.clientWidth + 1 && n.getBoundingClientRect().bottom <= r.bottom, name: n.textContent };
    }));
    const ws = rw.map((x) => x.w);
    env.check(rw.length === 3 && Math.max(...ws) - Math.min(...ws) <= 1 && new Set(rw.map((x) => x.top)).size === 1 && rw.every((x) => !x.sub && x.dot && x.dotIn && x.whole && x.right <= w),
      w + ' x ' + h + ': three equal buttons in one row, each the whole name and its dot only (' + rw.map((x) => x.name + ' ' + Math.round(x.w)).join(', ') + ')');
  }
  await g.page.mobileViewport(390, 844); await sleep(300);
  // A long press shows the line and does not fire.
  const lp = await g.run(pagePoint, 'ability-slot', 1, null);
  await g.swipe(lp.x, lp.y, lp.x, lp.y, 1, 650);
  await sleep(200);
  const tip = await g.run(() => { const t = document.getElementById('perk-tip'); return t.hidden ? '' : t.textContent; });
  d = await g.run(pageDock);
  env.check(/^Forecast/.test(tip) && /Ready\./.test(tip) && abSlot(d, 'forecast').status === 'ready', 'a long press on Forecast shows its line, with its state, and does not fire it: ' + tip);
  await g.tap('ability-slot', 0);
  await sleep(100);
  const open = await g.run(() => document.querySelector('[data-test="stage-tab"][aria-selected="true"]').dataset.stage);
  env.check(await g.run(fxOn) === 'night-shift' && open === 'construction', 'tapping Night Shift with another milestone open: Construction opens and the effect plays there (' + open + ')');
  await fxEnd(g);
  const f = await g.run(pageFired, 'construction');
  env.check(!f.stamp && (f.tabLabel === '×3' || await g.count('neck-label') > 0), 'then "×3" under the Construction badge (or BOTTLENECK, which comes first) ' + JSON.stringify(f));
  await abShot(env, g, saved, 'phone-night-shift');
  const ai = await g.run(() => !!document.querySelector('[data-test="stage-tab"][data-stage="construction"] [data-test="auto-icon"]'));
  env.check(ai, 'the Construction auto-clicker icon sits on its stage badge');
  env.check(g.page.errors.length === 0, 'no console errors: ' + g.page.errors.join(' | '));
  // The issue popup's third card on a 375 x 667 phone (Build 15.0: full-width rows, Safe, Risky, then the ability; the body
  // scrolls if needed), chosen by tap; after, its stamp (the ability's name) reads in full in its row.
  let h = await env.touchGame(); h.touch = true; await h.page.mobileViewport(375, 667);
  await importAbilityBackup(env, h, { own: ['escalate'], slots: ['escalate', null, null], issueIn: ['construction'], templates: ['cons-locate-miss'] });
  await h.waitScreen('issue'); // at 375 x 667 waitScreen checks the rows (pageIssueRows)
  let rows = await h.run(pageIssueRows);
  env.check(rows.order === 'safe,risky,ability' && !rows.problems.length, '375 x 667: Safe, Risky and the ability card are stacked full-width rows with all their text (' + (rows.problems.join('; ') || rows.order + (rows.scrolls ? ', the body scrolls' : '')) + ')');
  await abShot(env, h, saved, 'phone-issue-ability');
  await h.run(() => { const e = document.querySelector('[data-test="dialog"] [data-test="issue-ability"]'); e.scrollIntoView({ block: 'nearest' }); });
  await h.tap('issue-ability', 0, 'dialog');
  await h.tap('issue-confirm');
  await fxEnd(h);
  await h.waitScreen('issue-result');
  await sleep(600);
  rows = await h.run(pageIssueRows);
  const res = await h.run(() => { const b = document.querySelector('[data-test="popup-body"]'), st = document.querySelector('[data-test="dialog"] [data-test="issue-ability"] [data-test="issue-stamp"]');
    const r = st.getBoundingClientRect(), br = b.getBoundingClientRect(); return { word: st.dataset.word, seen: r.top >= br.top - 1 && r.bottom <= br.bottom + 1, detail: !!document.querySelector('[data-test="dialog"] .iss-result-detail'),
      after: document.querySelector('[data-test="dialog"] .iss-result-detail').getBoundingClientRect().top >= document.querySelector('[data-test="dialog"] [data-test="issue-ability"]').getBoundingClientRect().bottom }; });
  env.check(!rows.problems.length && rows.stamps.join() === 'ESCALATE' && res.word === 'ESCALATE' && res.seen && res.detail && res.after,
    '375 x 667 result: the ability stamp "' + res.word + '" reads in full in its row and is in view; the outcome box follows below (' + (rows.problems.join('; ') || 'ok') + ')');
  await abShot(env, h, saved, 'phone-issue-ability-stamp');
  await h.tap('issue-result-continue');
  await h.waitNoScreen();
  // Second Look held on a phone: the offer and both buttons fit; tapping the ability makes it a win.
  h = await env.touchGame(); h.touch = true; await h.page.mobileViewport(390, 844);
  await importAbilityBackup(env, h, { own: ['second-look'], slots: ['second-look', null, null], issueIn: ['design'] });
  await h.waitScreen('issue');
  await h.run(() => { window.idlePMState.issue.options[1].chance = 0; });
  await h.tap('issue-risky', 0, 'dialog');
  await h.tap('issue-confirm');
  await h.waitScreen('issue-result');
  env.check(await h.count('ability-offer', 'dialog') === 1 && await h.count('issue-accept') === 1, 'phone: the held result shows the offer strip and Accept result');
  await abShot(env, h, saved, 'phone-second-look-offer');
  await h.tap('issue-use-ability');
  await h.waitFor(() => !window.idlePMState.issue && window.idlePMState.lastIssueResult.outcome.ability === 'second-look', [], 3000, 'Second Look used');
  env.check(h.page.errors.length === 0, 'no console errors on the phone issue popups: ' + h.page.errors.join(' | '));
  if (saved.length) env.note('saved ' + saved.length + ': ' + saved.join(', '));
};

// 17.0: the lines a card name is drawn on, as the reader sees them (a line that ends at a soft hyphen shows its hyphen).
function pageNameLines(...ids) {
  return ids.map((id) => {
    const c = document.querySelector('[data-test="dialog"] [data-perk-face="' + id + '"]');
    const el = c && c.querySelector('.pc-name');
    if (!el) return null;
    const node = el.firstChild, text = node.textContent, lines = [];
    let top = null;
    for (let i = 0; i < text.length; i++) {
      const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + 1);
      const rect = Array.from(r.getClientRects()).filter((x) => x.height > 0)[0];
      if (!rect) continue;
      if (top === null || rect.top > top + 2) { if (lines.length && text[i - 1] === '­') lines[lines.length - 1] += '-'; lines.push(''); top = rect.top; }
      if (text[i] !== '­') lines[lines.length - 1] += text[i];
    }
    return lines.map((l) => l.trim());
  });
}
// 17.0 fix: in a 6-card desktop draft (the ends backup), Same-Municipality Bundle and Over-the-Counter Lane break at their
// own hyphens ("Same- / Municipality / Bundle", "Over-the- / Counter Lane"), never inside "Municipality" or "Counter".
async function nameWrapDraft(env, g, where) {
  const ids = ['permit-hubStreak', 'permit-smallLane'];
  await g.run((...want) => {
    const s = window.idlePMState;
    want.forEach((id, i) => { s.draft.offered[i + 1] = { familyId: id, rarity: 'B' }; });
  }, ...ids);
  env.note(where + ' name wraps: offers ' + ids.join(', ') + ' set through window.idlePMState (fixture)');
  await g.click('report-minimize'); await g.waitNoScreen(); await g.click('main-action'); await g.waitScreen('draft');
  await sleep(500);
  const lines = await g.run(pageNameLines, ...ids);
  env.note(where + ' name lines: ' + JSON.stringify(lines));
  env.check(lines[0] && lines[0][0] === 'Same-' && lines[0].indexOf('Municipality') >= 0, where + ': "Same- / Municipality / Bundle" (' + JSON.stringify(lines[0]) + ')');
  env.check(lines[1] && lines[1][0] === 'Over-the-' && /^Counter( Lane)?$/.test(lines[1][1] || ''), where + ': "Over-the- / Counter Lane" (' + JSON.stringify(lines[1]) + ')');
  if (env.shots) await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-' + where + '-name-wraps.png'));
}
// ---------- Build 16: the ten end rewards in the draft ----------
// A Year 1 backup at April's month close (seed 3, Node autoplay to the Q1 close, then the tech tree's ten draft ends bought
// through the engine's own buyUnlock): Capacity Lead 2 (5 cards), Long-Range Plan 1 (bank 5), Design Lead 1, Permit Lead 1,
// Friends at City Hall 1, Construction Manager 2 (twice a month), Ribbon Cutting 1, Fiscal Close Champion 1. A card was
// reserved in March; April beat its goal by 10% or more; the backup opens on the month-close draft (rollover, one free reroll).
const ENDS_FLOW = { 'ce-capacity-lead': 2, 'ce-long-range-plan': 1, 'design-design-lead': 1, 'permit-permit-lead': 1, 'permit-friends-at-city-hall': 1,
  'construction-construction-manager': 2, 'construction-ribbon-cutting': 1, 'activation-fiscal-close-champion': 1 };
function endsBackupFile(dir) {
  const E = require(path.join(ROOT, 'src/engine.js')), SV = require(path.join(ROOT, 'src/save.js')), H = require(path.join(ROOT, 'src/history.js'));
  const T = require(path.join(ROOT, 'src/tree.js')), AP = require(path.join(ROOT, 'tests/autoplay.js'));
  const cfg = JSON.parse(JSON.stringify(require(path.join(ROOT, 'src/config.js')))); cfg.autoWeekReport = true;
  // 17.0 step 7: fixed cards (the plain speed and slot cards first in every draft) to Week 15, so new cards cannot change
  // April (the Fiscal Close cards made it miss its goal: no tokens to check); Week 16's close is dealt for real.
  cfg.testOffer = PLAIN_CARDS.slice();
  const s = AP.playMonth(E, cfg, { seed: 3, strategy: 'good', months: 3 }).state;
  // The plain slot cards are week cards: the flows need six perks, so plain hub-streak perks fill the hand.
  ['ce-hubStreak', 'design-hubStreak', 'permit-hubStreak', 'construction-hubStreak'].forEach((id) => {
    if (s.equipped.length < s.config.maxPermanentPerks && !s.equipped.some((c) => c.familyId === id)) s.equipped.push({ familyId: id, rarity: 'B' });
  });
  if (s.phase === 'recap') E.continueToNextMonth(s);
  if (s.phase === 'draft') E.pickCard(s, 0);
  s.bonusBank = 1e12;
  const chain = (id) => { const c = []; for (let n = T.node(id); n; n = n.needs ? T.node(n.needs) : null) c.unshift(n.id); return c; };
  Object.keys(ENDS_FLOW).forEach((id) => {
    chain(id).forEach((nid) => { if (!T.owned(s, nid)) { const r = E.buyUnlock(s, nid); if (!r.ok) throw new Error('endsBackupFile: ' + nid + ': ' + r.reason); } });
    while (T.level(s, id) < ENDS_FLOW[id]) { const r = E.buyUnlock(s, id); if (!r.ok) throw new Error('endsBackupFile: ' + id + ': ' + r.reason); }
  });
  s.bonusBank = 20000;
  const inPlay = s.equipped.concat(s.nextWeekCards).map((c) => c.familyId);
  const kept = ['design-speed', 'permit-speed', 'activation-speed', 'construction-speed', 'ce-speed'].find((id) => inPlay.indexOf(id) < 0);
  Object.assign(s.cardReserve, { card: { familyId: kept, rarity: 'A' }, year: 1, week: 12, month: 2, used: 1, key: '1:2' });
  s.config.months[3].target = 3000; // Build 20: April's own goal (4,600) is beaten by less than 10% with the new Jobs
  for (let w = 13; w <= 16; w++) {
    let t = 0;
    if (w === 16) delete s.config.testOffer;
    if (w === 16) s.tokens = 2; // April's close pays its token and Friends at City Hall's (its goal, above, is beaten by far more than 10%)
    E.startWeek(s, t);
    while (s.phase === 'running') { t += E.dayMs(s) / 10; E.syncClock(s, t); if (s.issue) E.resolveIssue(s, 0, t); }
    if (s.phase === 'recap') E.continueToNextMonth(s);
    if (w < 16 && s.phase === 'draft') E.skipDraft(s);
  }
  if (s.phase !== 'draft' || !s.draft.rollover) throw new Error('endsBackupFile: not at the month-close draft (' + s.phase + ')');
  // 17.0: the deal depends on the whole card list, so new cards change it. The flows check a week card's "2 wk" chip: if
  // none was dealt, a Kickoff week card not in play takes the place of the last card that is not Fiscal Close's.
  const kindOf = (id) => (E.cardDef(s, id) || {}).kind;
  if (!s.draft.offered.some((c) => kindOf(c.familyId) === 'week')) {
    const taken = s.equipped.concat(s.nextWeekCards, s.draft.offered).map((c) => c.familyId);
    const wk = ['design-kickoff', 'permit-kickoff', 'construction-kickoff', 'ce-kickoff'].find((id) => taken.indexOf(id) < 0);
    let i = s.draft.offered.length - 1;
    while (i >= 0 && kindOf(s.draft.offered[i].familyId) === 'fiscal') i--;
    if (!wk || i < 0) throw new Error('endsBackupFile: no room for a week card');
    s.draft.offered[i] = { familyId: wk, rarity: s.draft.offered[i].rarity };
  }
  const iso = new Date().toISOString();
  const run = { id: 'ends-flow-' + Date.now(), build: SV.BUILD, seed: 3, seedSource: 'chosen', custom: false, customOptions: [], startedAt: iso };
  const file = path.join(dir, 'ends-backup-' + Date.now() + '-' + Math.floor(Math.random() * 1e6) + '.json');
  fs.writeFileSync(file, SV.stringify(SV.makeSave(s, run, {}, iso, [H.entry(s, run, null, iso)])));
  return { file, state: s, reserved: kept };
}
async function importEndsBackup(env, g) {
  await g.goto('seed=9');
  await g.waitScreen('opening');
  if (g.touch) { await g.tap('opening-pick', 0, 'dialog'); await g.tap('opening-take'); } else await g.choose('opening-pick', 0, 'opening-take');
  await g.waitNoScreen();
  const b = endsBackupFile(path.dirname(g.page.ctx.downloadDir || require('os').tmpdir()));
  const touch = !!g.touch;
  await (touch ? g.tap('menu-button') : g.click('menu-button'));
  await g.waitScreen('menu');
  await (touch ? g.tap('run-panel-toggle') : g.click('run-panel-toggle'));
  await g.page.setFiles('[data-test="import-file"]', b.file);
  await g.waitScreen('confirm-import');
  await (touch ? g.tap('confirm-replace') : g.click('confirm-replace'));
  await g.waitScreen('draft');
  return b;
}
// The open draft, read through its hooks.
function pageEndsDraft() {
  const d = document.querySelector('[data-test="dialog"]'), R = (e) => e.getBoundingClientRect(), T = (h) => Array.from(d.querySelectorAll('[data-test="' + h + '"]'));
  const t1 = (h) => { const e = d.querySelector('[data-test="' + h + '"]'); return e ? e.textContent.trim() : null; };
  const cards = T('draft-reserved').concat(T('draft-pick')), dr = R(d);
  // Layout boxes (offsetTop and offsetHeight): a hovered card lifts 3px and a phone card leans; neither is layout.
  const top = (e) => { let y = 0; for (let n = e; n && n !== d; n = n.offsetParent) y += n.offsetTop; return y; };
  // Text spill, measured with the drafted frame set aside (16.1: its marks hang outside the card by design).
  const spill = (c) => { const f = c.querySelector(':scope > .cf'); if (f) f.style.display = 'none'; const out = c.scrollHeight > c.clientHeight + 1; if (f) f.style.display = ''; return out; };
  const rects = cards.map((c) => { const r = R(c); return { l: r.left, r: r.right, t: top(c), b: top(c) + c.offsetHeight, w: r.width, h: c.offsetHeight, spill: spill(c) }; });
  const grid = d.querySelector('.choices'), gr = grid ? R(grid) : null;
  const s = window.idlePMState;
  return { screen: d.getAttribute('data-test-screen'), offers: T('draft-pick').length, reserved: T('draft-reserved').length, rects: rects, frame: { l: dr.left, r: dr.right, w: dr.width },
    grid: gr ? { mid: (gr.left + gr.right) / 2, w: gr.width } : null,
    reserveButtons: T('reserve-button').map((b) => { const r = R(b); return { text: b.textContent.trim(), l: r.left, r: r.right, t: top(b) }; }),
    since: t1('reserved-since'), divider: T('reserve-divider').map((e) => { const r = R(e); return { w: r.width, h: r.height }; })[0] || null,
    champions: T('card-champion').length, championFiscal: T('card-champion').every((e) => e.closest('.pcard').classList.contains('r-F')),
    reservedStamp: T('card-reserved-stamp').length, weekChips: T('card-weeks').map((e) => e.textContent), tierStamps: T('card-tier-stamp').length,
    reroll: t1('draft-reroll'), rerollOff: (d.querySelector('[data-test="draft-reroll"]') || {}).disabled, free: t1('free-rerolls'), upgrade: t1('draft-upgrade'),
    counter: t1('popup-counter'), beat: t1('beat-pct'), stamp: t1('token-stamp'), tokenLine: (d.querySelector('[data-test="token-line"]') || {}).firstChild ? d.querySelector('[data-test="token-line"]').firstChild.textContent : null,
    hint: t1('reserve-hint'), names: cards.map((c) => c.getAttribute('data-perk-face')),
    state: { tokens: s.tokens, free: s.draft ? s.draft.free : null, reserve: s.cardReserve.card ? s.cardReserve.card.familyId : null, used: s.cardReserve.used,
      offered: s.draft ? s.draft.offered.map((c) => c.familyId) : [], phase: s.phase } };
}
// 16.0: the card text on screen. A name may break only between words, after a hyphen, or at the soft hyphens the game
// puts in its long words (shown as a real hyphen): the CSS allows no other break inside a word (overflow-wrap and
// word-break normal). It never runs out of its card sideways, and a mini card shows all of its lines (nothing clipped
// by the line clamp). Every Lasts line is one line that ends before the mirrored tier letter. With `all`, every card
// family's name is also tried in one card of each size on screen. Transforms (a hand card's fan, a phone card's lean)
// are off while measuring. (Range boxes are not used: Brave misplaces them around a soft hyphen.)
function pageCardText(all) {
  const kill = document.createElement('style');
  kill.textContent = '*, *::before, *::after { transform: none !important; rotate: none !important; transition: none !important; animation: none !important; }';
  document.head.appendChild(kill);
  const bad = [], sizes = {}, shortened = [];
  let checked = 0;
  const shown = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
  const kind = (e) => { const c = e.closest('.pcard, .chip'); return e.classList.contains('pc-name') ? 'face ' + c.offsetWidth + 'px' : 'mini ' + c.offsetWidth + 'x' + c.offsetHeight; };
  // 16.1: whole words wrap first. A word keeps its hyphenation points only if it cannot fit on a line by itself: measured
  // on an unrotated copy of the name's font against the name's width.
  const probe = document.createElement('span');
  probe.style.cssText = 'position:fixed;left:-9999px;top:0;visibility:hidden;white-space:pre';
  document.body.appendChild(probe);
  const fitsIn = (el) => { const cs = getComputedStyle(el), room = parseFloat(cs.width);
    ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontStretch', 'letterSpacing', 'wordSpacing', 'textTransform', 'fontKerning', 'fontFeatureSettings'].forEach((k) => { probe.style[k] = cs[k]; });
    return (w) => { probe.textContent = w; return probe.getBoundingClientRect().width <= room + 0.25; }; };
  function checkName(el) {
    checked++;
    const cs = getComputedStyle(el), where = kind(el), plain = el.textContent.replace(/­/g, '');
    const fits = fitsIn(el);
    el.textContent.split(/\s+/).filter((w) => w.indexOf('\u00AD') >= 0 && fits(w.replace(/\u00AD/g, ''))).forEach((w) => {
      bad.push(where + ' "' + plain + '": ' + w.replace(/\u00AD/g, '') + ' fits on a line by itself but may break (' + w.replace(/\u00AD/g, '-') + ')'); });
    if (cs.overflowWrap !== 'normal' || cs.wordBreak !== 'normal' || ['auto', 'manual'].indexOf(cs.hyphens) < 0) bad.push(where + ': wraps with ' + cs.overflowWrap + ' / ' + cs.wordBreak + ' / ' + cs.hyphens);
    if (el.scrollWidth > el.clientWidth + 1) bad.push(where + ' "' + plain + '" runs out of its card (' + el.scrollWidth + ' > ' + el.clientWidth + 'px)');
    const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.15;
    if (el.closest('.chip')) {
      // The whole name, unclamped: its lines, and whether its last line ends inside the card's padding box.
      const card = el.closest('.chip'), keep = el.getAttribute('style');
      el.style.cssText = (keep || '') + ';display:block;-webkit-line-clamp:none;line-clamp:none;overflow:visible;flex:none';
      const lines = Math.round(el.offsetHeight / lh), end = el.offsetTop + el.offsetHeight, room = card.clientHeight - parseFloat(getComputedStyle(card).paddingBottom);
      if (keep === null) el.removeAttribute('style'); else el.setAttribute('style', keep);
      if (end > room + 1) bad.push(where + ' "' + plain + '" needs ' + lines + ' lines: cut off by ' + Math.round(end - room) + 'px');
      sizes[where] = Math.max(sizes[where] || 0, lines);
    } else sizes[where] = Math.max(sizes[where] || 0, Math.round(el.offsetHeight / lh));
  }
  try {
    const els = Array.from(document.querySelectorAll('.pc-name, .chip .perk-name')).filter(shown);
    els.forEach(checkName);
    if (all) {
      const fams = window.idlePMState.config.cardFamilies.map((f) => window.IdlePM.feedback.nameBreaks(f.name)), one = {};
      els.forEach((e) => { const k = kind(e); if (!one[k]) one[k] = e; });
      // Each name drawn as the game draws it: its points kept only in words too long for a line (FB.fitNameBreaks).
      Object.keys(one).forEach((k) => { const e = one[k], keep = e.textContent; fams.forEach((n) => { e.textContent = window.IdlePM.feedback.fitNameBreaks(n, fitsIn(e)); checkName(e); }); e.textContent = keep; });
    }
    Array.from(document.querySelectorAll('.pcard .pc-ft')).filter(shown).forEach((ft) => {
      const kids = Array.from(ft.children).filter((c) => !c.classList.contains('ix2') && c.offsetWidth);
      const end = Math.max(...kids.map((c) => c.offsetLeft + c.offsetWidth)), room = ft.clientWidth - parseFloat(getComputedStyle(ft).paddingRight);
      const one = kids.every((c) => Math.abs(c.offsetTop + c.offsetHeight / 2 - (kids[0].offsetTop + kids[0].offsetHeight / 2)) < 3);
      const text = kids.map((c) => c.textContent).join(' ');
      if (!one || end > room + 1) bad.push('Lasts line "' + text + '" in a ' + Math.round(ft.closest('.pcard').offsetWidth) + 'px card: ' + (one ? 'runs ' + Math.round(end - room) + 'px into the letter' : 'not one line'));
      if (ft.dataset.lastsFit && ft.dataset.lastsFit !== '0') shortened.push(text + ' (' + Math.round(ft.closest('.pcard').offsetWidth) + 'px)');
    });
  } finally { kill.remove(); probe.remove(); }
  return { bad, checked, sizes, shortened, chips: document.querySelectorAll('.pcard .wk-chip').length };
}
flows['ends'] = async function (env) {
  const g = await env.game();
  const b = await importEndsBackup(env, g);
  let p = await g.run(pageEndsDraft);
  env.note('ends draft: ' + JSON.stringify({ rects: p.rects.map((r) => [Math.round(r.l), Math.round(r.t), Math.round(r.w), Math.round(r.h)]), names: p.names }));
  // Capacity Lead 2: five offers, and the reserved card first: one row, the same top and height, inside the frame, no spill.
  const tops = p.rects.map((r) => r.t), hs = p.rects.map((r) => r.h);
  env.check(p.offers === 5 && p.reserved === 1 && p.names[0] === b.reserved, 'the month-close draft deals 5 cards, after the reserved card (' + p.names.join(', ') + ')');
  env.check(Math.max(...tops) - Math.min(...tops) < 1.5 && Math.max(...hs) - Math.min(...hs) < 1.5 && p.rects.every((r, i) => !i || r.l >= p.rects[i - 1].r),
    'all six cards sit in one row, each as tall as the tallest (heights ' + hs.map(Math.round).join('/') + ')');
  env.check(p.rects.every((r) => r.l >= p.frame.l && r.r <= p.frame.r && !r.spill) && p.frame.w === 1200, 'the cards fit the 1200-wide frame and no card\'s text spills');
  // Construction Manager: the stamp, "Reserved in March", the divider, a Reserve button under every offer (2 a month: "2 left").
  env.check(p.reservedStamp === 1 && p.since === 'Reserved in March' && p.divider && p.divider.h > 200, 'the reserved card is stamped RESERVED, "Reserved in March", behind the divider');
  env.check(p.reserveButtons.length === 5 && p.reserveButtons.every((x) => x.text === 'Reserve · 2 left') && /reserve 2 cards this month/.test(p.hint || ''),
    'each offer has a "Reserve · 2 left" button (' + JSON.stringify(p.reserveButtons.map((x) => x.text)) + ')');
  env.check(p.reserveButtons.every((x, i) => Math.abs((x.l + x.r) / 2 - (p.rects[i + 1].l + p.rects[i + 1].r) / 2) < 1.5 && x.t > p.rects[i + 1].b), 'each Reserve button sits under its card');
  // 16.1 fixes: the row lines up on screen, whatever a card carries (the CHAMPION tag, the RESERVED stamp): with the
  // pointer away every card has the same top and bottom; with it resting on the Champion card only that card lifts
  // (3px, hover feedback), never its Reserve button: the buttons stay on one line.
  const onScreen = () => { const d = document.querySelector('[data-test="dialog"]'), R = (e) => e.getBoundingClientRect();
    const cards = Array.from(d.querySelectorAll('[data-test="draft-reserved"], [data-test="draft-pick"]'));
    const champ = cards.findIndex((c) => c.querySelector('.added-tag.champ'));
    return { champ, cards: cards.map((c) => [R(c).top, R(c).bottom]), buttons: Array.from(d.querySelectorAll('[data-test="reserve-button"]'), (b) => [R(b).top, R(b).bottom]),
      at: champ >= 0 ? [(R(cards[champ]).left + R(cards[champ]).right) / 2, (R(cards[champ]).top + R(cards[champ]).bottom) / 2] : null }; };
  const spread = (xs, k) => Math.max(...xs.map((x) => x[k])) - Math.min(...xs.map((x) => x[k]));
  await g.page.move(5, 5);
  await sleep(250);
  let os = await g.run(onScreen);
  env.check(os.champ > 0 && spread(os.cards, 0) < 0.5 && spread(os.cards, 1) < 0.5 && spread(os.buttons, 0) < 0.5 && spread(os.buttons, 1) < 0.5,
    'on screen every card in the row lines up top and bottom, the CHAMPION card too, and the Reserve buttons sit on one line (' + JSON.stringify(os.cards.map((c) => c.map(Math.round))) + ')');
  await g.page.move(os.at[0], os.at[1]);
  await sleep(250);
  const hov = await g.run(onScreen);
  env.check(spread(hov.buttons, 0) < 0.5 && Math.abs(hov.cards[hov.champ][0] - os.cards[hov.champ][0]) < 0.5 && spread(hov.cards, 0) < 0.5,
    'hovering the Champion card lifts nothing (19.0: only a selected card lifts); every Reserve button stays on its line (' + JSON.stringify(hov.buttons.map((b) => Math.round(b[0]))) + ')');
  await g.page.move(5, 5);
  // Fiscal Close Champion, Design Lead, Permit Lead, Long-Range Plan, Friends at City Hall, Ribbon Cutting.
  env.check(p.champions === 1 && p.championFiscal, 'one CHAMPION tag, on a Fiscal Close card');
  env.check(/^Reroll · FREE/.test(p.reroll || '') && p.free === '1' && !p.rerollOff, 'the reroll reads "Reroll · FREE" with a count of 1 ("' + p.reroll + '")');
  env.check(p.upgrade === 'Upgrade · +2 tiers', 'Permit Lead: "Upgrade · +2 tiers" ("' + p.upgrade + '")');
  env.check(p.counter === 'Tokens4 / 5' && p.state.tokens === 4, 'the token counter shows the bank limit: 4 / 5 ("' + p.counter + '")');
  env.check(/^beat by \d+(\.\d)?%$/.test(p.beat ? p.beat.replace('+1 TOKEN', '') : '') && parseFloat(p.beat.replace(/^beat by /, '')) >= 10 && p.stamp === '+1 TOKEN' && p.tokenLine === '+2 tokens',
    'the month close shows how far April beat its goal, a +1 TOKEN stamp and +2 tokens (' + p.beat + ' / ' + p.tokenLine + ')');
  env.check(p.weekChips.every((x) => x === '2 wk'), 'every week card offered shows "2 wk" (' + p.weekChips.join() + ')');
  // 16.0 fixes: card names break only between words or at their hyphenation points, never run out of a card; every Lasts
  // line is one line, and in the six-card row a week card keeps its full "Week card" with the "2 wk" chip.
  let ct = await g.run(pageCardText, [true]);
  env.check(!ct.bad.length && ct.checked > 40, 'the six-card draft: every card name (all ' + ct.checked + ' tried) wraps between words or at a hyphen, inside its card; Lasts on one line (' + ct.bad.slice(0, 3).join('; ') + ')');
  env.check(ct.chips >= 1 && !ct.shortened.length, 'in the six-card row "Lasts Week card [2 wk]" stays whole on one line (shortened: ' + ct.shortened.join(', ') + ')');
  // A desktop window too narrow for six cards in a row wraps them; no card gets narrower than 150px.
  await g.page.viewport(900, 900);
  await g.waitFor(() => Array.from(document.querySelectorAll('#dialog .choices .pcard')).every((c) => c.offsetWidth >= 150), [], 3000, 'wrapped cards');
  ct = await g.run(pageCardText, [false]);
  const narrow = await g.run(() => Array.from(document.querySelectorAll('#dialog .choices .pcard')).map((c) => c.offsetWidth));
  env.check(!ct.bad.length && Math.min(...narrow) >= 150, 'a 900px window wraps the six cards, each ' + Math.min(...narrow) + 'px or wider, text whole (' + ct.bad.slice(0, 3).join('; ') + ')');
  await g.page.viewport(1440, 900);
  // The free reroll: new offers, no token spent, then the paid reroll as before; the Champion card stays.
  const before = p.state.offered.join();
  await g.click('draft-reroll');
  await g.waitFor((x) => window.idlePMState.draft.offered.map((c) => c.familyId).join() !== x, [before], 3000, 'new offers');
  p = await g.run(pageEndsDraft);
  env.check(p.state.tokens === 4 && p.state.free === 0 && p.reroll === 'Reroll · 1 token' && !p.rerollOff && p.champions === 1 && p.offers === 5,
    'a free reroll spends no token and leaves the paid reroll ("' + p.reroll + '", tokens ' + p.state.tokens + ')');
  // Reserve with the slot full: it asks first. Keep changes nothing.
  const keepName = await g.run(() => window.IdlePM.engine.describeCard(window.idlePMState, window.idlePMState.cardReserve.card).name);
  const newName = await g.run(() => window.IdlePM.engine.describeCard(window.idlePMState, window.idlePMState.draft.offered[1]).name);
  await g.click('reserve-button', 1);
  await g.waitScreen('reserve-replace');
  const ask = await g.run(() => { const d = document.querySelector('[data-test="dialog"]'); const q = (h) => (d.querySelector('[data-test="' + h + '"]') || {}).textContent; return { title: d.querySelector('h2').textContent, keep: q('reserve-keep'), go: q('reserve-confirm'), cap: d.querySelector('.rr-cap').textContent, minis: d.querySelectorAll('.rr-swap .chip').length }; });
  ct = await g.run(pageCardText, [true]);
  env.check(!ct.bad.length, 'the replace popup\'s mini cards: every card name whole, no bare split (' + ct.bad.slice(0, 3).join('; ') + ')');
  env.check(ask.title === 'Replace your reserved card?' && ask.keep === 'Keep ' + keepName && ask.go === 'Reserve ' + newName && ask.minis === 2 && /isn’t affected/.test(ask.cap),
    'the replace popup: "Keep ' + keepName + '" and "Reserve ' + newName + '", old → new');
  await g.click('reserve-keep');
  await g.waitScreen('draft');
  p = await g.run(pageEndsDraft);
  env.check(p.state.reserve === b.reserved && p.reserved === 1, 'Keep leaves the reserved card where it was');
  // Take the reserved card as the pick: six perks equipped, so Replace asks which perk goes; the reserve empties.
  await g.choose('draft-reserved', 0, 'draft-take');
  await g.waitScreen('replace');
  const taking = await g.run(() => document.querySelector('[data-test="taking-card"]').getAttribute('data-perk-face'));
  env.check(taking === b.reserved, 'taking the reserved card asks which perk it replaces (Taking: ' + taking + ')');
  await g.choose('replace-pick', 0, 'replace-confirm');
  await g.waitScreen('week-ready');
  const after = await g.run(() => ({ equipped: window.idlePMState.equipped.map((c) => c.familyId), reserve: window.idlePMState.cardReserve.card }));
  env.check(after.equipped.indexOf(b.reserved) >= 0 && after.reserve === null, 'the reserved card is equipped and the reserve is empty');
  // The desktop reserve slot, left of the hand: empty now.
  await g.click('report-minimize');
  await g.waitNoScreen();
  const slot = await g.run(() => { const e = document.querySelector('[data-test="reserve-slot"]'), h = document.querySelector('#perks .hand'); return e ? { text: e.textContent, left: e.getBoundingClientRect().right <= h.getBoundingClientRect().left + 1 } : null; });
  env.check(slot && /Reserve/.test(slot.text) && slot.left, 'the reserve slot sits left of the hand, empty');
  // A second import: Reserve with the slot full and confirm; the new card goes to the reserve and leaves this draft.
  const g2 = await env.game(); // a fresh context: empty storage
  const b2 = await importEndsBackup(env, g2);
  const n2 = await g2.run(() => window.idlePMState.draft.offered[0].familyId);
  await g2.click('reserve-button', 0);
  await g2.waitScreen('reserve-replace');
  await g2.click('reserve-confirm');
  await g2.waitScreen('draft');
  p = await g2.run(pageEndsDraft);
  env.check(p.state.reserve === n2 && p.reserved === 0 && p.offers === 4 && p.state.offered.indexOf(b2.reserved) < 0 && p.state.offered.indexOf(n2) < 0,
    'Reserve replaces the reserved card: the new one leaves this draft (4 offers), the old one is back in the pool');
  env.check(p.reserveButtons.length === 4 && p.reserveButtons.every((x) => x.text === 'Reserve · 1 left'), 'one reserve left this month: "Reserve · 1 left"');
  await g2.click('report-minimize');
  await g2.waitNoScreen();
  await g2.run(() => { const e = document.querySelector('#perks [data-test="reserve-slot"] [data-perk]'); e.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' })); });
  await sleep(200);
  const tip = await g2.run(() => { const t = document.getElementById('perk-tip'); return { shown: !t.hidden, face: (t.querySelector('[data-test="tip-card"]') || {}).getAttribute ? t.querySelector('[data-test="tip-card"]').getAttribute('data-perk-face') : null }; });
  env.check(tip.face === n2, 'the hand\'s reserve slot holds the new card; hovering it shows its full face (' + JSON.stringify(tip) + ')');
  ct = await g2.run(pageCardText, [true]);
  env.check(!ct.bad.length && /^mini 78x102$/.test(Object.keys(ct.sizes).find((k) => /^mini/.test(k)) || ''), 'the hand, the reserve slot and the hover face: every card name whole (' + ct.bad.slice(0, 3).join('; ') + ' ' + JSON.stringify(ct.sizes) + ')');
  // 17.0 fix: a name breaks at its own hyphens before any point inside a word (FB.fitNameBreaks), in the 6-card draft.
  const g3 = await env.game();
  await importEndsBackup(env, g3);
  await nameWrapDraft(env, g3, 'desktop');

};
flows['ends'].timeout = 180000;
flows['phone-ends'] = async function (env) {
  const g = await env.touchGame();
  g.touch = true;
  await g.page.mobileViewport(390, 844);
  const b = await importEndsBackup(env, g);
  let p = await g.run(pageEndsDraft);
  const cx = (r) => (r.l + r.r) / 2, mid = p.grid.mid, R = p.rects; // the grid's middle (a scrollbar narrows the sheet's body)
  env.note('phone ends draft: ' + JSON.stringify(R.map((r) => [Math.round(r.l), Math.round(r.t), Math.round(r.w), Math.round(r.h)])));
  // The reserved card centred on its own row, the divider across, then two columns; the fifth offer centred on its own row.
  env.check(p.reserved === 1 && Math.abs(cx(R[0]) - mid) < 2 && p.divider && p.divider.w > p.grid.w * 0.8 && p.divider.h < 40, 'the reserved card sits centred above a divider across the sheet');
  env.check(Math.abs(R[1].t - R[2].t) < 1.5 && Math.abs(R[3].t - R[4].t) < 1.5 && R[3].t > R[1].b && Math.abs(cx(R[5]) - mid) < 2 && R[5].t > R[3].b,
    'the five offers in two columns, the odd last one centred on its own row');
  env.check(Math.abs(R[1].h - R[2].h) < 1.5 && Math.abs(R[3].h - R[4].h) < 1.5 && R.every((r) => !r.spill), 'cards in a row share a height; no text spills');
  env.check(p.reserveButtons.length === 5 && p.reserveButtons.every((x, i) => x.t > R[i + 1].b && Math.abs((x.l + x.r) / 2 - cx(R[i + 1])) < 1.5), 'a Reserve button under each offer');
  env.check(/^Reroll · FREE/.test(p.reroll || '') && p.upgrade === '+2 tiers' && p.counter === 'Tokens4 / 5', 'phone tools: "Reroll · FREE", "+2 tiers"; Tokens 4 / 5 (' + p.reroll + ' / ' + p.upgrade + ')');
  // 16.0 fixes: every card name whole (all of them tried), every Lasts line one line; on the narrowest phone (320 wide)
  // a week card's line steps down to "LASTS [2 wk]" instead of wrapping.
  let ct0 = await g.run(pageCardText, [true]);
  env.check(!ct0.bad.length && !ct0.shortened.length && ct0.chips >= 1, 'the phone draft: every card name whole, "Lasts Week card [2 wk]" on one line (' + ct0.bad.slice(0, 3).join('; ') + ')');
  await g.page.mobileViewport(320, 640);
  await g.waitFor(() => Array.from(document.querySelectorAll('.pc-ft[data-lasts]')).some((f) => f.dataset.lastsFit !== '0'), [], 3000, 'a shortened Lasts line');
  ct0 = await g.run(pageCardText, [true]);
  const short = await g.run(() => Array.from(document.querySelectorAll('#dialog .choices .pc-ft[data-lasts]')).map((f) => ({ text: f.textContent.replace(/[A-Z]$/, ''), title: f.title })));
  env.check(!ct0.bad.length && short.length && short.every((x) => x.text === 'Lasts2 wk' && x.title === 'Lasts: Week card'), 'at 320 wide the Lasts line reads "LASTS [2 wk]", full wording in its title (' + JSON.stringify(short) + '; ' + ct0.bad.slice(0, 3).join('; ') + ')');
  await g.page.mobileViewport(390, 844);
  await g.waitFor(() => Array.from(document.querySelectorAll('.pc-ft[data-lasts]')).every((f) => f.dataset.lastsFit === '0'), [], 3000, 'the full Lasts line again');
  await g.tap('reserve-button', 2);
  await g.waitScreen('reserve-replace');
  await g.tap('reserve-keep');
  await g.waitScreen('draft');
  await g.tap('report-minimize');
  await g.waitNoScreen();
  await g.tap('perks-button');
  const sheet = await g.run(() => { const e = document.querySelector('[data-test="reserve-sheet"]'); if (!e) return null; const k = e.querySelector('[data-perk-key]'); return { label: e.querySelector('.label').textContent, key: k ? k.getAttribute('data-perk-key') : null, top: e.getBoundingClientRect().top < document.querySelector('.ps-grid').getBoundingClientRect().top }; });
  env.check(sheet && sheet.label === 'Reserved · take it at any draft' && sheet.key === 'reserved:' + b.reserved && sheet.top, 'the Perks sheet shows the reserved card at the top (' + JSON.stringify(sheet) + ')');
  await g.tap('perk-card', 0, 'reserve-sheet');
  const det = await g.run(() => { const c = document.querySelector('[data-test="perk-detail"] .pcard'); return c ? c.getAttribute('data-perk-face') : null; });
  env.check(det === b.reserved, 'tapping it shows its full face in the details box');
  // 16.0 fixes: names on the sheet's mini cards wrap between words or at a hyphen, whole; then on a short phone (62 x 81).
  let ct = await g.run(pageCardText, [true]);
  env.check(!ct.bad.length && ct.sizes['mini 70x92'], 'the Perks sheet (70 x 92 minis): every card name whole, no bare split (' + ct.bad.slice(0, 3).join('; ') + ')');
  await g.page.mobileViewport(320, 640);
  await g.waitFor(() => !!document.querySelector('#perks .chip.mcard') && document.querySelector('#perks .chip.mcard').offsetWidth === 62, [], 3000, 'the short phone\'s minis');
  ct = await g.run(pageCardText, [true]);
  env.check(!ct.bad.length && ct.sizes['mini 62x81'], 'a short phone (62 x 81 minis): every card name whole, four lines at most (' + ct.bad.slice(0, 3).join('; ') + ')');
};
flows['phone-ends'].timeout = 180000;

// 16.2: the board is really on screen. For each part (HUD, score, Menu, the stage tabs on a phone, the board, a column,
// a Job, the dock's buttons, the hand: the Perks button on a phone, the hand's cards on a desktop) the first one shown is
// scrolled into view; it must have a size, sit inside the viewport's width, and at least one of five points inside it
// show the part itself, not a fill painted over it (16.1 on a phone: a framed panel's ::before fill escaped its static
// box and covered the whole page). Hit testing alone misses that (the fill has pointer-events: none), so pointer events
// are forced on while measuring and the whole stack at each point is read: anything above the part covers it if it
// paints a fill there, its own background inside its own box, or (the point outside its box) a pseudo-element's.
// A phone shows one column: a stage holding a Job is opened first.
function pageBoardSeen() {
  const phone = !!document.querySelector('[data-test="stage-tabs"]') && document.querySelector('[data-test="stage-tabs"]').getClientRects().length > 0;
  if (phone) {
    const col = Array.from(document.querySelectorAll('[data-test="board"] .col')).find((c) => c.querySelector('[data-test="job"]'));
    const tab = col && document.querySelector('[data-test="stage-tab"][data-stage="' + col.dataset.stage + '"]');
    if (tab && !col.classList.contains('on')) tab.click();
  }
  const first = (sel) => Array.from(document.querySelectorAll(sel)).find((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
  const parts = [['HUD clock', '.clock-hud'], ['score', '#h-score'], ['Menu', '[data-test="menu-button"]'], ['board', '[data-test="board"]'],
    ['column', phone ? '[data-test="board"] .col.on' : '[data-test="board"] .col'], ['Job', phone ? '[data-test="board"] .col.on [data-test="job"]' : '[data-test="board"] [data-test="job"]'],
    ['dock button', '[data-test="dock"] button'], ['hand', phone ? '[data-test="perks-button"]' : '#perks .chip']];
  if (phone) parts.push(['stage tabs', '[data-test="stage-tab"]']);
  const name = (e) => !e ? 'nothing' : (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.split(' ').join('.') : '') || e.tagName;
  const bad = [], seen = [];
  const force = document.createElement('style');
  force.textContent = '*, *::before, *::after { pointer-events: auto !important; }';
  document.head.appendChild(force);
  const paints = (bg) => bg.backgroundImage !== 'none' || !/rgba\([^)]*, 0\)|transparent/.test(bg.backgroundColor);
  const coverAt = (el, x, y) => {
    for (const h of document.elementsFromPoint(x, y)) {
      if (h === el || el.contains(h)) return null;
      const b = h.getBoundingClientRect(), inside = x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
      if (inside ? paints(getComputedStyle(h)) : ['::before', '::after'].some((ps) => { const c = getComputedStyle(h, ps); return c.content !== 'none' && paints(c); })) return h;
    }
    return document.body;
  };
  parts.forEach(([what, sel]) => {
    const el = first(sel);
    if (!el) { bad.push(what + ': not shown'); return; }
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) { bad.push(what + ': no size'); return; }
    if (r.left < -1 || r.right > innerWidth + 1) bad.push(what + ': outside the viewport (' + Math.round(r.left) + '..' + Math.round(r.right) + ' of ' + innerWidth + ')');
    const pts = [[0.5, 0.5], [0.25, 0.3], [0.75, 0.3], [0.25, 0.7], [0.75, 0.7]].map(([fx, fy]) => [Math.min(innerWidth - 1, Math.max(0, r.left + r.width * fx)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height * fy))]);
    const covers = pts.map(([x, y]) => coverAt(el, x, y));
    if (covers.every((c) => c)) bad.push(what + ': covered by ' + name(covers[0]));
    else seen.push(what);
  });
  force.remove();
  window.scrollTo(0, 0);
  return { phone, bad, seen, w: innerWidth, h: innerHeight };
}
async function boardSeen(env, g, where) {
  await sleep(300);
  const b = await g.run(pageBoardSeen);
  env.check(!b.bad.length, where + ' (' + b.w + 'x' + b.h + (b.phone ? ', phone layout' : ', desktop layout') + '): the HUD, columns, a Job, the dock and the hand are on screen and uncovered' +
    (b.bad.length ? ': ' + b.bad.join('; ') : ''));
  return b;
}
flows['board-on-screen'] = async function (env) {
  // A fresh game (no save) at four phone sizes, held upright.
  for (const [w, h] of [[320, 640], [390, 844], [430, 932], [600, 900]]) {
    const g = await env.touchGame();
    g.touch = true;
    await g.page.mobileViewport(w, h);
    await g.goto('seed=9');
    await g.waitScreen('opening');
    await g.tap('opening-pick', 0, 'dialog'); await g.tap('opening-take');
    await g.waitNoScreen();
    const b = await boardSeen(env, g, 'a fresh game');
    if (!b.phone) env.check(false, 'a fresh game at ' + w + 'x' + h + ' is in the phone layout');
  }
  // A loaded save (the 16.0 hand-test backup) on a phone, then the other phone sizes, then a reload (Continue).
  const p = await env.touchGame();
  p.touch = true;
  await p.page.mobileViewport(390, 844);
  await importEndsBackup(env, p);
  await p.tap('report-minimize');
  await p.waitNoScreen();
  await boardSeen(env, p, 'a loaded save');
  for (const [w, h] of [[320, 640], [430, 932]]) { await p.page.mobileViewport(w, h); await boardSeen(env, p, 'a loaded save, resized'); }
  await p.page.mobileViewport(390, 844);
  await p.page.reload();
  await p.waitFor(() => !!window.IdlePM, [], 10000, 'game scripts loaded');
  await p.waitStart();
  await p.tap('start-continue');
  await p.waitFor(() => !document.querySelector('#overlay') || document.querySelector('#overlay').hidden || document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen') === 'draft', [], 5000, 'the run back');
  if (await p.run(() => !document.querySelector('#overlay').hidden)) { await p.tap('report-minimize'); await p.waitNoScreen(); }
  await boardSeen(env, p, 'after a reload in the phone layout');
  // A desktop window, then narrower (the 761 to 1100px layout), then down to phone width.
  const d = await env.game();
  await d.page.viewport(1440, 900);
  await d.goto('seed=9');
  await d.waitScreen('opening');
  await d.choose('opening-pick', 0, 'opening-take');
  await d.waitNoScreen();
  await boardSeen(env, d, 'a desktop window');
  await d.page.viewport(1000, 800);
  await boardSeen(env, d, 'a narrow desktop window');
  await d.page.viewport(390, 844);
  const b = await boardSeen(env, d, 'a desktop window resized to phone width');
  env.check(b.phone, 'the resized window is in the phone layout');
};
flows['board-on-screen'].timeout = 240000;

// ---------- 17.0 (cards v2): Capacity Engineering's cards in a draft (test option ?pool=ce), the star on a real card ----------
// ?pool=ce deals only Capacity Engineering's cards. Seed 8: the first draft offers Rubber Stamp (a star card, Ready until
// used); seed 4: Tribal Knowledge, the CE card with the longest text. --flow=ce-cards; with --screenshots=<prefix> it saves
// the draft, the star card, Rubber Stamp in the hand as Ready (desktop and phone) and the longest card on the phone.
function pageStarFace() {
  const d = document.querySelector('[data-test="dialog"]');
  const cards = Array.from(d.querySelectorAll('[data-test="draft-pick"]'));
  return { screen: d.getAttribute('data-test-screen'), offers: cards.length, stars: cards.map((c) => {
    const st = c.querySelector('[data-test="card-star"]');
    if (!st) return null;
    const l = st.closest('.ix-l'), letter = l ? l.firstChild : null, r = document.createRange();
    if (letter) r.selectNodeContents(letter);
    const lr = letter ? r.getBoundingClientRect() : null, sr = st.getBoundingClientRect(), svg = st.querySelector('svg');
    // 17.0: the gap from the star to the milestone label's first line of text.
    const lab = c.querySelector('.pc-stage'), lrg = document.createRange();
    lrg.selectNodeContents(lab);
    const first = Array.from(lrg.getClientRects()).filter((x) => x.width > 0).sort((a, b) => a.top - b.top || a.left - b.left)[0];
    return { gap: first ? Math.round((first.left - sr.right) * 10) / 10 : null, stage: lab.textContent, inLetter: !!l && l.parentElement.classList.contains('ix'), letter: letter ? letter.textContent : null, after: !!lr && sr.left >= lr.right - 0.5,
      size: Math.round(sr.width), color: getComputedStyle(svg).color, letterColor: getComputedStyle(l).color, label: c.getAttribute('aria-label') };
  }) };
}
// The card face's effect text, whole inside its card (a face grows with its text: nothing clipped or past the card).
function pageFaceText(id) {
  const c = document.querySelector('[data-test="dialog"] [data-perk-face="' + id + '"]');
  if (!c) return null;
  const e = c.querySelector('.pc-eff'), cr = c.getBoundingClientRect(), er = e.getBoundingClientRect();
  return { text: e.textContent, inside: er.top >= cr.top - 0.5 && er.bottom <= cr.bottom + 0.5 && er.left >= cr.left - 0.5 && er.right <= cr.right + 0.5,
    clipped: e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1, width: Math.round(cr.width), height: Math.round(cr.height) };
}
async function ceDraft(env, g, where) {
  const shot = async (what) => { if (env.shots) await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-' + where + '-' + what + '.png')); };
  const press = (h, i) => (g.touch ? g.tap(h, i) : g.click(h, i));
  await g.waitFor(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]'), [], 30000, 'the week report with its draft');
  await g.waitScreen('draft');
  await sleep(400);
  const offered = await g.run(() => window.idlePMState.draft.offered.map((c) => ({ id: c.familyId, star: !!window.IdlePM.engine.cardDef(window.idlePMState, c.familyId).star })));
  env.check(offered.length === 3 && offered.every((c) => /^ce-/.test(c.id)), where + ': ?pool=ce deals only Capacity Engineering cards (' + offered.map((c) => c.id).join(', ') + ')');
  const at = offered.findIndex((c) => c.id === 'ce-rubberStamp');
  env.check(at >= 0 && offered[at].star, where + ': offer= deals Rubber Stamp, a star card');
  const p = await g.run(pageStarFace);
  const st = p.stars[at];
  env.note(where + ' star: ' + JSON.stringify(st));
  env.check(!!st && p.stars.every((x, i) => (i === at) === (x !== null)), where + ': the star only on the star card');
  env.check(st && st.inLetter && st.after && /^[CBAS]$/.test(st.letter) && st.color === st.letterColor && st.size > 4 && st.size < 14,
    where + ': a small star right after the tier letter, in the letter\'s rarity colour');
  env.check(st && /Star card: offered about a third as often\./.test(st.label), where + ': the card\'s label says it is a star card');
  env.check(st && st.gap >= 4, where + ': at least 4px between the star and the milestone label (' + (st && st.gap) + 'px)');
  await shot('pool-draft');
  if (where === 'phone') {
    await g.run((i) => document.querySelectorAll('[data-test="draft-pick"]')[i].scrollIntoView({ block: 'center' }), at);
    await sleep(300);
    await shot('star');
  }
  // The other widths of this screen: the gap holds at each.
  const sizes = where === 'phone' ? [320, 430, 600, 390] : [1000, 1366, 1440];
  for (const w of sizes) {
    if (where === 'phone') await g.page.mobileViewport(w, 844); else await g.page.viewport(w, 900);
    await sleep(400);
    const q = (await g.run(pageStarFace)).stars[at];
    env.check(q && q.gap >= 4, where + ' at ' + w + ' wide: at least 4px between the star and "' + (q && q.stage) + '" (' + (q && q.gap) + 'px)');
  }
  // Take Rubber Stamp: it waits in the hand as Ready (rule 14), with the week cards.
  await press('draft-pick', at);
  await press('draft-take');
  await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await g.waitScreen('week-ready');
  await press('report-minimize');
  await g.waitNoScreen();
  if (where === 'phone') { await press('perks-button'); await sleep(400); }
  const ready = await g.run((phone) => {
    const sel = phone ? '[data-test="perk-sheet"] [data-test="perk-card"][data-perk-key="ready:ce-rubberStamp"]' : '[data-test="perks"] [data-slot="ready"][data-perk="ce-rubberStamp"]';
    const e = document.querySelector(sel);
    if (!e) return null;
    const st = e.querySelector('[data-test="card-star"]'), lab = st ? st.parentElement.nextElementSibling : null;
    // 17.0 step 3: the Ready state in the violet UI colour (brand), never a milestone's colour: the drawn ring (the hand
    // card's frame lines; the phone row's outline) and the "Ready" label.
    const ln = e.querySelector('.cf-ln'), rgb = (c) => { const x = document.createElement('i'); x.style.color = c; document.body.appendChild(x); const v = getComputedStyle(x).color; x.remove(); return v; };
    const root = getComputedStyle(document.documentElement);
    const ring = ln ? getComputedStyle(ln).backgroundColor : (getComputedStyle(e).boxShadow.match(/rgba?\([^)]*\)/) || [''])[0];
    return { text: e.textContent, label: e.getAttribute('aria-label'), shown: e.getClientRects().length > 0, star: !!st,
      ring: ring, brand: rgb(root.getPropertyValue('--brand').trim()), act: rgb(root.getPropertyValue('--ms-act').trim()),
      labelColor: lab ? getComputedStyle(lab).color : null, brandLight: rgb(root.getPropertyValue('--brand-light').trim()),
      gap: st && lab ? Math.round((lab.getBoundingClientRect().left - st.getBoundingClientRect().right) * 10) / 10 : null };
  }, where === 'phone');
  if (where === 'phone') {
    // The phone's perk sheet lists week cards as rows ("· ready"); a tap shows the full card face in its details box.
    env.check(ready && ready.shown && /^Rubber Stamp · ready$/.test(ready.text), 'phone: Rubber Stamp waits with the week cards as "ready" (' + JSON.stringify(ready) + ')');
    await g.tap('perk-card', await g.run(() => Array.from(document.querySelectorAll('[data-test="perk-sheet"] [data-test="perk-card"]')).findIndex((e) => e.getAttribute('data-perk-key') === 'ready:ce-rubberStamp')));
    await sleep(300);
    const face = await g.run(() => { const f = document.querySelector('[data-test="perk-detail-card"]'); return f ? { text: f.textContent, star: !!f.querySelector('[data-test="card-star"]') } : null; });
    env.check(face && face.star && /Ready until used|Until used|Ready/.test(face.text) && /Rubber Stamp/.test(face.text), 'phone: its details show the card face, star and "Ready" (' + JSON.stringify(face) + ')');
  } else {
    env.check(ready && ready.shown && /Ready/.test(ready.text) && /^Ready perk: Rubber Stamp$/.test(ready.label) && ready.star,
      where + ': Rubber Stamp waits in the hand as Ready, with its star (' + JSON.stringify(ready) + ')');
    env.check(ready && ready.gap >= 4, where + ': at least 4px between the star and "Ready" on the hand card (' + (ready && ready.gap) + 'px)');
  }
  env.check(ready && ready.ring === ready.brand && ready.ring !== ready.act, where + ': the Ready card is drawn in the violet UI colour, not Activation\'s teal (' + (ready && ready.ring) + ')');
  if (where !== 'phone') env.check(ready && ready.labelColor === ready.brandLight, where + ': its "Ready" label in light violet (' + (ready && ready.labelColor) + ')');
  env.check(await g.run(() => window.idlePMState.readyCards.map((c) => c.familyId).join()) === 'ce-rubberStamp', where + ': held as a Ready card');
  await shot('ready');
}
flows['ce-cards'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=8&pool=ce&offer=rubber-stamp&week=4&issueChance=0'); // offer=: fixed cards (17.0 step 6)
  await g.speed('fast');
  await ceDraft(env, g, 'desktop');
  const m = await mobileGame(env, [390, 844], 'seed=8&pool=ce&offer=rubber-stamp&week=4&issueChance=0');
  m.touch = true;
  await m.waitScreen('opening');
  const opening = await m.run(() => window.idlePMState.opening.offered.map((c) => c.familyId));
  env.check(opening.every((id) => /^ce-/.test(id)), 'phone: the opening draft deals only Capacity Engineering cards too (' + opening.join(', ') + ')');
  await m.tap('opening-pick', 0, 'dialog');
  await m.tap('opening-take');
  await m.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await m.tap('main-action');
  await m.phoneSpeed('fast');
  await ceDraft(env, m, 'phone');
  // The CE card with the longest text (Tribal Knowledge, seed 4) on the phone: its text whole inside its card face.
  const t = await mobileGame(env, [390, 844], 'seed=4&pool=ce&offer=tribal-knowledge&week=4&issueChance=0'); // offer=: fixed cards (17.0 step 6)
  t.touch = true;
  await t.waitScreen('opening');
  await t.tap('opening-pick', 0, 'dialog');
  await t.tap('opening-take');
  await t.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await t.tap('main-action');
  await t.phoneSpeed('fast');
  await t.waitFor(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]'), [], 30000, 'the draft');
  await t.waitScreen('draft'); // its no-scroll check, with the longest card in it
  await t.run(() => document.querySelector('[data-test="dialog"] [data-perk-face="ce-tribal"]').scrollIntoView({ block: 'center' }));
  await sleep(400);
  const f = await t.run(pageFaceText, 'ce-tribal');
  env.note('phone longest text: ' + JSON.stringify(f));
  env.check(f && /^Capacity Engineering works \d+% faster for each week in a row/.test(f.text) && f.inside && !f.clipped, 'phone: the longest CE text is whole inside its card face');
  if (env.shots) await t.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-phone-longest.png'));
  // 17.0 step 3: take it; the phone's details show its running count (card-counter), the mini card in the sheet does not.
  await t.tap('draft-pick', await t.run(() => window.idlePMState.draft.offered.findIndex((c) => c.familyId === 'ce-tribal')));
  await t.tap('draft-take');
  await t.waitFor(() => window.idlePMState.phase === 'ready' || !!document.querySelector('[data-test="replace"]'), [], 5000, 'taken');
  await t.waitScreen('week-ready');
  await t.tap('report-minimize');
  await t.waitNoScreen();
  await t.tap('perks-button'); await sleep(400);
  const key = 'permanent:ce-tribal';
  env.check(await t.run((k) => { const m = document.querySelector('[data-test="perk-card"][data-perk-key="' + k + '"]'); return !!m && !m.querySelector('[data-test="card-counter"]'); }, key), 'phone: Tribal Knowledge in the sheet, no count on its mini card');
  await t.tap('perk-card', await t.run((k) => Array.from(document.querySelectorAll('[data-test="perk-sheet"] [data-test="perk-card"]')).findIndex((e) => e.getAttribute('data-perk-key') === k), key));
  await sleep(300);
  const cnt = await t.run(() => { const c = document.querySelector('[data-test="perk-detail-card"] [data-test="card-counter"]'); return c ? { text: c.textContent, shown: c.getClientRects().length > 0 } : null; });
  env.check(cnt && cnt.shown && /^\+0% \(0 weeks\)$/.test(cnt.text), 'phone: its details show the running count "+0% (0 weeks)" (' + JSON.stringify(cnt) + ')');
};
flows['ce-cards'].timeout = 150000;

// ---------- 17.0 (cards v2, step 3): Design's cards (?pool=design, ?offer=), Ready in violet, a running count ----------
// ?pool=design deals only Design's cards; ?offer= puts chosen cards first in each draft. Desktop: Second Chance (a star,
// Ready card) waits in the hand in violet; Standard Details' hover face shows its running count. Phone: the draft, Redline
// Party (the Design card with the longest text) whole in its face, Second Chance in the Perks sheet in violet.
// --flow=design-cards; with --screenshots=<prefix> it saves design-desktop-pool-draft, design-desktop-ready,
// design-desktop-counter-tip, design-phone-pool-draft, design-phone-longest and design-phone-ready.
function pageReadyLook(phone, id) {
  const e = document.querySelector(phone ? '[data-test="perk-sheet"] [data-test="perk-card"][data-perk-key="ready:' + id + '"]' : '[data-test="perks"] [data-slot="ready"][data-perk="' + id + '"]');
  if (!e) return null;
  const rgb = (c) => { const x = document.createElement('i'); x.style.color = c; document.body.appendChild(x); const v = getComputedStyle(x).color; x.remove(); return v; };
  const root = getComputedStyle(document.documentElement), ln = e.querySelector('.cf-ln');
  const lab = e.querySelector('[data-test="card-star"]') ? e.querySelector('[data-test="card-star"]').parentElement.nextElementSibling : null;
  return { text: e.textContent, shown: e.getClientRects().length > 0, star: !!e.querySelector('[data-test="card-star"]'),
    ring: ln ? getComputedStyle(ln).backgroundColor : (getComputedStyle(e).boxShadow.match(/rgba?\([^)]*\)/) || [''])[0],
    brand: rgb(root.getPropertyValue('--brand').trim()), act: rgb(root.getPropertyValue('--ms-act').trim()),
    labelColor: lab ? getComputedStyle(lab).color : null, brandLight: rgb(root.getPropertyValue('--brand-light').trim()) };
}
async function designDraft(env, g, where, first) {
  await g.waitFor(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]'), [], 30000, 'the week report with its draft');
  await g.waitScreen('draft');
  await sleep(300);
  const offered = await g.run(() => window.idlePMState.draft.offered.map((c) => c.familyId));
  env.check(offered.length === 3 && offered.every((id) => /^design-/.test(id)), where + ': ?pool=design deals only Design cards (' + offered.join(', ') + ')');
  env.check(offered.slice(0, first.length).join() === first.join(), where + ': ?offer= deals ' + first.join(', ') + ' first');
  return offered;
}
flows['design-cards'] = async function (env) {
  const shot = async (g, name) => { if (env.shots) await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-design-' + name + '.png')); };
  const g = await env.game();
  await g.goto('seed=8&pool=design&offer=second-chance,standard-details&week=4&issueChance=0');
  await g.waitScreen('opening');
  const opening = await g.run(() => window.idlePMState.opening.offered.map((c) => c.familyId));
  env.check(opening.length === 3 && opening.every((id) => /^design-/.test(id)), 'desktop: the opening draft deals only Design cards (' + opening.join(', ') + ')');
  const custom = await g.run(() => window.IdlePM.engine && window.idlePMState.config.testOffer);
  env.check(Array.isArray(custom) && custom.join() === 'design-secondChance,design-standardDetails', 'the run keeps ?offer= as card ids (' + JSON.stringify(custom) + ')');
  await g.choose('opening-pick', 0, 'opening-take');
  await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await g.click('main-action');
  await g.speed('fast');
  await designDraft(env, g, 'desktop', ['design-secondChance', 'design-standardDetails']);
  const star = await g.run(() => { const c = document.querySelectorAll('[data-test="draft-pick"]')[0]; return !!c.querySelector('[data-test="card-star"]'); });
  env.check(star, 'desktop: Second Chance shows its star');
  await shot(g, 'desktop-pool-draft');
  // Second Chance waits in the hand as Ready, in the violet UI colour.
  await g.click('draft-pick', 0); await g.click('draft-take');
  await g.waitScreen('week-ready'); await g.click('report-minimize'); await g.waitNoScreen();
  const r = await g.run(pageReadyLook, false, 'design-secondChance');
  env.check(r && r.shown && /Ready/.test(r.text) && r.ring === r.brand && r.ring !== r.act && r.labelColor === r.brandLight,
    'desktop: Second Chance waits in the hand as Ready, drawn in violet with a light violet "Ready" (' + JSON.stringify(r) + ')');
  await shot(g, 'desktop-ready');
  // The next draft: Standard Details first (Second Chance is held: not dealt again). The main action reopens the report.
  const startNext = async () => { await g.click('main-action'); await g.waitScreen('week-ready'); await g.click('report-start'); await g.waitFor(() => window.idlePMState.phase === 'running', [], 5000, 'week running'); };
  await startNext();
  const o2 = await designDraft(env, g, 'desktop week 2', ['design-standardDetails']);
  env.check(o2.indexOf('design-secondChance') < 0, 'desktop: the Ready card is held out of the draft');
  await g.click('draft-pick', 0); await g.click('draft-take');
  await g.waitScreen('week-ready'); await g.click('report-minimize'); await g.waitNoScreen();
  // A week of Design work, then its hover face shows the running count (never the mini card).
  await startNext();
  await designDraft(env, g, 'desktop week 3', []);
  await g.click('draft-pick', 0); await g.click('draft-take');
  await g.waitScreen('week-ready');
  // The report's Equipped tab shows the count on the card's face.
  await g.click('report-equipped'); await sleep(300);
  const eqc = await g.run(() => { const c = document.querySelector('[data-test="equipped-view"] [data-perk-face="design-standardDetails"] [data-test="card-counter"]'); return c ? c.textContent : null; });
  env.check(eqc !== null && /^\+\d+% \(\d+ Jobs?\)$/.test(eqc), 'desktop: the Equipped tab shows Standard Details\' count (' + eqc + ')');
  await g.click('report-back'); await sleep(200);
  await g.click('report-minimize'); await g.waitNoScreen();
  const want = await g.run(() => window.IdlePM.engine.cardCounter(window.idlePMState, window.idlePMState.equipped.find((c) => c.familyId === 'design-standardDetails')));
  env.check(await g.run(() => !document.querySelector('[data-test="perks"] [data-test="card-counter"]')), 'desktop: no count on the mini hand cards');
  const pp = await g.run(() => { const c = document.querySelector('[data-test="perks"] .chip[data-perk="design-standardDetails"]'); const b = c.getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }; });
  await g.page.move(pp.x, pp.y);
  await g.waitFor(() => !!document.querySelector('#perk-tip:not([hidden]) [data-test="tip-card"] [data-test="card-counter"]'), [], 3000, 'the hover face with its count');
  await sleep(300);
  const tip = await g.run(() => { const c = document.querySelector('#perk-tip [data-test="card-counter"]'), f = c.closest('[data-test="tip-card"]'), a = c.getBoundingClientRect(), b = f.getBoundingClientRect();
    return { text: c.textContent, face: f.getAttribute('data-perk-face'), inside: a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom }; });
  env.note('desktop counter: ' + JSON.stringify(tip) + ' (engine: ' + want + ')');
  env.check(tip.face === 'design-standardDetails' && tip.text === want && /^\+\d+% \(\d+ Jobs?\)$/.test(tip.text) && tip.inside, 'desktop: Standard Details\' hover face shows its running count "' + tip.text + '"');
  await shot(g, 'desktop-counter-tip');
  await g.page.move(5, 5);

  // Phone: the draft, the longest Design text and the Ready row in the Perks sheet.
  const m = await mobileGame(env, [390, 844], 'seed=8&pool=design&offer=second-chance,redline-party&week=4&issueChance=0');
  m.touch = true;
  await m.waitScreen('opening');
  await m.tap('opening-pick', 0, 'dialog');
  await m.tap('opening-take');
  await m.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await m.tap('main-action');
  await m.phoneSpeed('fast');
  await designDraft(env, m, 'phone', ['design-secondChance', 'design-redlineParty']);
  await shot(m, 'phone-pool-draft');
  await m.run(() => document.querySelector('[data-test="dialog"] [data-perk-face="design-redlineParty"]').scrollIntoView({ block: 'center' }));
  await sleep(400);
  const f = await m.run(pageFaceText, 'design-redlineParty');
  env.note('phone longest text: ' + JSON.stringify(f));
  env.check(f && /^Each of your Follow Ups on a Design Job also follows up/.test(f.text) && f.inside && !f.clipped, 'phone: the longest Design text (Redline Party) is whole inside its card face');
  await shot(m, 'phone-longest');
  await m.tap('draft-pick', 0); await m.tap('draft-take');
  await m.waitScreen('week-ready'); await m.tap('report-minimize'); await m.waitNoScreen();
  await m.tap('perks-button'); await sleep(400);
  const pr = await m.run(pageReadyLook, true, 'design-secondChance');
  env.check(pr && pr.shown && /^Second Chance · ready$/.test(pr.text) && pr.ring === pr.brand && pr.ring !== pr.act,
    'phone: the Perks sheet lists Second Chance "· ready" with a violet outline (' + JSON.stringify(pr) + ')');
  await shot(m, 'phone-ready');
};
flows['design-cards'].timeout = 180000;

// ---------- 17.0 (cards v2, step 4): Permitting's cards (?pool=permitting, ?offer=), Fax Machine's next jam ----------
// Desktop: drafts deal only Permitting's cards, the ?offer= one first; Fax Machine, taken, shows its next jam on the hand
// card's hover face (the engine's words, never on the mini card). Phone: the draft, and Expedite Fee (the Permitting card
// with the longest text) whole in its face. --flow=permitting-cards; with --screenshots=<prefix> it saves
// permitting-desktop-pool-draft, permitting-desktop-fax-tip, permitting-phone-pool-draft and permitting-phone-longest.
async function permitDraft(env, g, where, first) {
  await g.waitFor(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]'), [], 30000, 'the week report with its draft');
  await g.waitScreen('draft');
  await sleep(300);
  const offered = await g.run(() => window.idlePMState.draft.offered.map((c) => c.familyId));
  env.check(offered.length === 3 && offered.every((id) => /^permit-/.test(id)), where + ': ?pool=permitting deals only Permitting cards (' + offered.join(', ') + ')');
  env.check(offered.slice(0, first.length).join() === first.join(), where + ': ?offer= deals ' + first.join(', ') + ' first');
  return offered;
}
flows['permitting-cards'] = async function (env) {
  const shot = async (g, name) => { if (env.shots) await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-permitting-' + name + '.png')); };
  const g = await env.game();
  await g.goto('seed=8&pool=permitting&offer=fax-machine&week=4&issueChance=0');
  await g.waitScreen('opening');
  const opening = await g.run(() => window.idlePMState.opening.offered.map((c) => c.familyId));
  env.check(opening.length === 3 && opening.every((id) => /^permit-/.test(id)), 'desktop: the opening draft deals only Permitting cards (' + opening.join(', ') + ')');
  await g.choose('opening-pick', 0, 'opening-take');
  await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await g.click('main-action');
  await g.speed('fast');
  await permitDraft(env, g, 'desktop', ['permit-fax']);
  env.check(await g.run(() => !!document.querySelectorAll('[data-test="draft-pick"]')[0].querySelector('[data-test="card-star"]')), 'desktop: Fax Machine shows its star');
  await shot(g, 'desktop-pool-draft');
  await g.click('draft-pick', 0); await g.click('draft-take');
  await g.waitScreen('week-ready'); await g.click('report-minimize'); await g.waitNoScreen();
  // Fax Machine's hover face says when the next jam is (never the mini card).
  const want = await g.run(() => window.IdlePM.engine.cardCounter(window.idlePMState, window.idlePMState.equipped.find((c) => c.familyId === 'permit-fax')));
  env.check(want === 'Next jam: Monday, January Week 4', 'the engine: "' + want + '"');
  env.check(await g.run(() => !document.querySelector('[data-test="perks"] [data-test="card-counter"]')), 'desktop: no count on the mini hand cards');
  const pp = await g.run(() => { const c = document.querySelector('[data-test="perks"] .chip[data-perk="permit-fax"]'); const b = c.getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }; });
  await g.page.move(pp.x, pp.y);
  await g.waitFor(() => !!document.querySelector('#perk-tip:not([hidden]) [data-test="tip-card"] [data-test="card-counter"]'), [], 3000, 'the hover face with its next jam');
  await sleep(300);
  const tip = await g.run(() => { const c = document.querySelector('#perk-tip [data-test="card-counter"]'), f = c.closest('[data-test="tip-card"]'), a = c.getBoundingClientRect(), b = f.getBoundingClientRect();
    return { text: c.textContent, face: f.getAttribute('data-perk-face'), inside: a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom }; });
  env.note('desktop next jam: ' + JSON.stringify(tip));
  env.check(tip.face === 'permit-fax' && tip.text === want && tip.inside, 'desktop: Fax Machine\'s hover face shows "' + tip.text + '" inside the face');
  await shot(g, 'desktop-fax-tip');
  await g.page.move(5, 5);

  // Phone: the draft and the longest Permitting text.
  const m = await mobileGame(env, [390, 844], 'seed=8&pool=permitting&offer=expedite-fee&week=4&issueChance=0');
  m.touch = true;
  await m.waitScreen('opening');
  await m.tap('opening-pick', 0, 'dialog');
  await m.tap('opening-take');
  await m.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await m.tap('main-action');
  await m.phoneSpeed('fast');
  await permitDraft(env, m, 'phone', ['permit-expedite']);
  await shot(m, 'phone-pool-draft');
  await m.run(() => document.querySelector('[data-test="dialog"] [data-perk-face="permit-expedite"]').scrollIntoView({ block: 'center' }));
  await sleep(400);
  const f = await m.run(pageFaceText, 'permit-expedite');
  env.note('phone longest text: ' + JSON.stringify(f));
  env.check(f && /^When next week starts, \d queued Permitting Job/.test(f.text) && f.inside && !f.clipped, 'phone: the longest Permitting text (Expedite Fee) is whole inside its card face');
  await shot(m, 'phone-longest');
};
flows['permitting-cards'].timeout = 150000;

// ---------- 17.0 (cards v2, step 5 fixes): "in effect now" tags ----------
// Desktop 1440x900, seed 8: Fax Machine and Counter Donuts in the hand, Monday Intake Blitz running, the week set to a
// month's Week 4. On its Monday: Fax Machine's orange JAMMED tag (and the general note "Fax Machine: Permitting jammed
// today"), green ON tags on Counter Donuts and the week card, none on an always-on card. Each tag sits on its mini card's
// top edge, inside the card's width and clear of the name; it pulses once as it switches on, and not with reduced motion.
// On Tuesday the jam ends. Fix 1: Knows a Guy named on City requests more drawings' Risky loss line, and on the result.
// Phone 390x844: the same tags in the Perks sheet (minis and the week-card chips). --flow=card-tags; with
// --screenshots=<prefix>: card-tags-desktop, issue-named-card, card-tags-phone.
function pageTags() {
  const out = {};
  document.querySelectorAll('[data-test="card-tag"]').forEach((t) => {
    const host = t.closest('[data-perk], [data-perk-key]'), id = host ? (host.dataset.perk || host.dataset.perkKey.split(':')[1]) : '?';
    const card = t.closest('.mcard'), name = card && card.querySelector('.perk-name');
    const a = t.getBoundingClientRect(), b = (card || host).getBoundingClientRect(), n = name ? name.getBoundingClientRect() : null;
    out[id] = { text: t.textContent, kind: t.dataset.tag, pulse: t.classList.contains('pulse'), bg: getComputedStyle(t).backgroundColor,
      inside: a.left >= b.left - 0.5 && a.right <= b.right + 0.5, clear: !n || a.bottom <= n.top + 0.5, h: t.offsetHeight, w: t.offsetWidth };
  });
  return out;
}
async function tagSetup(g) {
  await g.run(() => {
    const s = window.idlePMState;
    s.equipped.push({ familyId: 'permit-fax', rarity: 'B' }, { familyId: 'permit-donuts', rarity: 'C' }, { familyId: 'construction-speed', rarity: 'B' });
    s.nextWeekCards.push({ familyId: 'ce-kickoff', rarity: 'C' });
    s.week = 4;
  });
}
flows['card-tags'] = async function (env) {
  const shot = async (g, name) => { if (env.shots) await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-' + name + '.png')); };
  const g = await env.game();
  await g.goto('seed=8&week=120&issueChance=0');
  await g.waitScreen('opening');
  await g.choose('opening-pick', 0, 'opening-take');
  await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await tagSetup(g);
  await sleep(300);
  env.check(await g.run(() => !document.querySelector('[data-test="card-tag"]')), 'desktop: no tags before the week runs');
  await g.click('main-action');
  await g.waitFor(() => document.querySelectorAll('[data-test="card-tag"]').length >= 3, [], 5000, 'the tags');
  const t1 = await g.run(pageTags);
  env.note('desktop Monday: ' + JSON.stringify(t1));
  env.check(t1['permit-fax'] && t1['permit-fax'].text === 'JAMMED' && t1['permit-fax'].kind === 'warn', 'desktop: Fax Machine shows JAMMED on its Monday');
  env.check(t1['permit-donuts'] && t1['permit-donuts'].text === 'ON' && t1['ce-kickoff'] && t1['ce-kickoff'].text === 'ON', 'desktop: Counter Donuts and the running week card show ON');
  env.check(!t1['construction-speed'], 'desktop: no tag on an always-on card (Crew Productivity)');
  env.check(t1['permit-fax'].bg !== t1['permit-donuts'].bg, 'desktop: the downside tag and the ON tag differ in colour (' + t1['permit-fax'].bg + ' / ' + t1['permit-donuts'].bg + ')');
  env.check(Object.values(t1).every((t) => t.inside && t.clear && t.h <= 14), 'desktop: every tag is small, inside its card\'s width and clear of the name');
  env.check(Object.values(t1).every((t) => t.pulse), 'desktop: each tag pulses as it switches on');
  await sleep(900);
  env.check(await g.run(() => !document.querySelector('[data-test="card-tag"].pulse')), 'desktop: the pulse is short (gone after 0.9 s)');
  const note = await g.run(() => [...document.querySelectorAll('[data-test="note"][data-note="cards"]')].map((n) => n.textContent).join('|'));
  env.check(/FAX MACHINE: PERMITTING JAMMED TODAY\./.test(note), 'desktop: the general note "' + note + '"');
  await shot(g, 'card-tags-desktop');
  // Reduced motion: a tag that switches on now does not pulse.
  await g.run(pageReducedMotion, true);
  await g.run(() => { window.idlePMState.equipped.push({ familyId: 'permit-calendar', rarity: 'C' }); });
  await g.waitFor(() => !!document.querySelector('[data-perk="permit-calendar"] [data-test="card-tag"]'), [], 3000, 'Permit Calendar\'s tag');
  env.check(await g.run(() => !document.querySelector('[data-perk="permit-calendar"] [data-test="card-tag"]').classList.contains('pulse')), 'desktop: no pulse with reduced motion');
  await g.run(pageReducedMotion, false);
  // Tuesday: the jam is over.
  await g.speed('fast');
  await g.waitFor(() => window.idlePMState.simMs > window.IdlePM.engine.dayMs(window.idlePMState) * 1.1, [], 60000, 'Tuesday');
  await sleep(400);
  const t2 = await g.run(pageTags);
  env.check(!t2['permit-fax'] && t2['permit-donuts'] && t2['permit-donuts'].text === 'ON', 'desktop: Tuesday: no JAMMED; Counter Donuts still ON');
  env.check(await g.run(() => !document.querySelector('[data-test="note"][data-note="cards"]')), 'desktop: Tuesday: no jam note');
  // Fix 1: Knows a Guy (B) on City requests more drawings (a fixture issue on a Job moved into Permitting): the Risky loss
  // line says what will happen and names the card, and so does the result after the roll (a loss: its chance set to 0).
  await g.run(() => {
    const s = window.idlePMState, E = window.IdlePM.engine;
    s.equipped.push({ familyId: 'permit-knowsGuy', rarity: 'B' });
    const job = s.jobs.find((j) => j.stage === 'ce' && j.h === null && j.cur && j.cur.active) || s.jobs.find((j) => j.stage === 'ce');
    job.stage = 'permit'; job.h = null; job.cur = { work: 3, progress: 1, active: true, issue: 0 };
    s.issue = E.buildIssue(s, s.config.issues.templates.find((t) => t.id === 'permit-drawings'), job);
  });
  await g.waitScreen('issue');
  await sleep(400);
  const rows = await g.run(() => [...document.querySelectorAll('[data-test="issue-risky"] .orow')].map((r) => r.textContent.replace(/\s+/g, ' ').trim()));
  env.note('issue Risky rows: ' + JSON.stringify(rows));
  env.check(rows.some((r) => /^\d+% ?City rejects: \+1 workday of Permitting work\. \+2\.5 workdays of Construction work later \(per housing\) · Knows a Guy$/.test(r)), 'issue: the Risky loss line reads "City rejects: +1 workday of Permitting work. +2.5 workdays of Construction work later (per housing) · Knows a Guy"');
  env.check(await g.run(() => !/revise the Design/.test(document.querySelector('[data-test="issue-risky"]').textContent)), 'issue: no send-back wording');
  await shot(g, 'issue-named-card');
  await g.run(() => { window.idlePMState.issue.options.find((o) => o.kind === 'risky').chance = 0; });
  await g.click('issue-risky', 0, 'dialog');
  await g.click('issue-confirm');
  await g.waitFor(() => !!document.querySelector('[data-test="issue-risky"][data-result="chosen"]'), [], 5000, 'the result');
  const res = await g.run(() => document.querySelector('[data-test="issue-risky"][data-result="chosen"] .orow:not(.off)').textContent.replace(/\s+/g, ' ').trim());
  env.check(/City rejects: \+1 workday of Permitting work\. \+2\.5 workdays of Construction work later \(per housing\) · Knows a Guy$/.test(res), 'issue result: "' + res + '"');
  await g.skipResult();
  const toast = await g.run(() => { const t = document.querySelector('[data-test="issue-result-text"]'); return t ? t.getAttribute('data-tip') : ''; });
  env.check(/· Knows a Guy/.test(toast), 'issue result toast names the card: "' + toast + '"');

  const m = await mobileGame(env, [390, 844], 'seed=8&week=120&issueChance=0');
  m.touch = true;
  await m.waitScreen('opening');
  await m.tap('opening-pick', 0, 'dialog');
  await m.tap('opening-take');
  await m.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await tagSetup(m);
  await m.tap('main-action');
  await m.tap('perks-button');
  await m.waitFor(() => document.querySelectorAll('[data-test="perk-sheet"] [data-test="card-tag"]').length >= 3, [], 5000, 'the sheet\'s tags');
  await sleep(900);
  const t3 = await m.run(pageTags);
  env.note('phone sheet: ' + JSON.stringify(t3));
  env.check(t3['permit-fax'] && t3['permit-fax'].text === 'JAMMED' && t3['permit-donuts'] && t3['permit-donuts'].text === 'ON' && t3['ce-kickoff'] && t3['ce-kickoff'].text === 'ON',
    'phone: the Perks sheet shows JAMMED, ON on Counter Donuts and ON on the week card\'s chip');
  env.check(Object.values(t3).every((t) => t.inside && t.clear), 'phone: every tag inside its card or chip and clear of the name');
  await shot(m, 'card-tags-phone');
};
flows['card-tags'].timeout = 150000;

// ---------- 17.0 (cards v2, step 5): Construction's cards (?pool=construction, ?offer=) ----------
// Desktop 1440x900, seed 8, offer=crew-on-standby: the opening draft and the draft deal only Construction cards, Crew on
// Standby first; taken, it waits in the hand as Ready. Phone 390x844, offer=rain-delay: a Construction-only draft and Rain
// Delay (the Construction card with the longest text) whole inside its face. --flow=construction-cards; with
// --screenshots=<prefix>: construction-desktop-pool-draft, construction-phone-pool-draft, construction-phone-longest.
async function poolDraft(env, g, where, prefix, first) {
  await g.waitFor(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]'), [], 30000, 'the week report with its draft');
  await g.waitScreen('draft');
  await sleep(300);
  const offered = await g.run(() => window.idlePMState.draft.offered.map((c) => c.familyId));
  env.check(offered.length === 3 && offered.every((id) => id.indexOf(prefix) === 0), where + ': the pool deals only ' + prefix + ' cards (' + offered.join(', ') + ')');
  env.check(offered.slice(0, first.length).join() === first.join(), where + ': ?offer= deals ' + first.join(', ') + ' first');
  return offered;
}
flows['construction-cards'] = async function (env) {
  const shot = async (g, name) => { if (env.shots) await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-construction-' + name + '.png')); };
  const g = await env.game();
  await g.goto('seed=8&pool=construction&offer=crew-on-standby&week=4&issueChance=0');
  await g.waitScreen('opening');
  const opening = await g.run(() => window.idlePMState.opening.offered.map((c) => c.familyId));
  env.check(opening.length === 3 && opening.every((id) => /^construction-/.test(id)), 'desktop: the opening draft deals only Construction cards (' + opening.join(', ') + ')');
  await g.choose('opening-pick', 0, 'opening-take');
  await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await g.click('main-action');
  await g.speed('fast');
  await poolDraft(env, g, 'desktop', 'construction-', ['construction-standby']);
  await shot(g, 'desktop-pool-draft');
  await g.click('draft-pick', 0); await g.click('draft-take');
  await g.waitScreen('week-ready'); await g.click('report-minimize'); await g.waitNoScreen();
  env.check(await g.run(() => !!document.querySelector('[data-test="perks"] .chip[data-perk="construction-standby"][data-slot="ready"]')), 'desktop: Crew on Standby waits in the hand as Ready');

  const m = await mobileGame(env, [390, 844], 'seed=8&pool=construction&offer=rain-delay&week=4&issueChance=0');
  m.touch = true;
  await m.waitScreen('opening');
  await m.tap('opening-pick', 0, 'dialog');
  await m.tap('opening-take');
  await m.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await m.tap('main-action');
  await m.phoneSpeed('fast');
  await poolDraft(env, m, 'phone', 'construction-', ['construction-rain']);
  env.check(await m.run(() => { const r = document.querySelector('[data-test="dialog"] .report-panel') || document.querySelector('[data-test="dialog"]'); return r.scrollWidth <= r.clientWidth + 1; }), 'phone: the draft does not scroll sideways');
  await shot(m, 'phone-pool-draft');
  await m.run(() => document.querySelector('[data-test="dialog"] [data-perk-face="construction-rain"]').scrollIntoView({ block: 'center' }));
  await sleep(400);
  const f = await m.run(pageFaceText, 'construction-rain');
  env.note('phone longest text: ' + JSON.stringify(f));
  env.check(f && /^No Construction work next Monday and Tuesday/.test(f.text) && f.inside && !f.clipped, 'phone: the longest Construction text (Rain Delay) is whole inside its card face');
  await shot(m, 'phone-longest');
};
flows['construction-cards'].timeout = 150000;

// ---------- 17.0 (cards v2, step 6): Activation's cards (?pool=activation, ?offer=) ----------
// Desktop 1440x900, seed 8, offer=clean-bill,quiet-night: the opening draft and the drafts deal only Activation cards.
// Clean Bill first: taken, it waits in the hand as Ready. Quiet Night next week: taken, its week shows the orange QUIET
// tag and the general note. Phone 390x844, offer=quiet-night: an Activation-only draft that does not scroll sideways, and
// Quiet Night (the Activation card with the longest text) whole inside its face. --flow=activation-cards; with
// --screenshots=<prefix>: activation-desktop-pool-draft, activation-quiet-tag, activation-phone-pool-draft,
// activation-phone-longest.
flows['activation-cards'] = async function (env) {
  const shot = async (g, name) => { if (env.shots) await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-activation-' + name + '.png')); };
  const g = await env.game();
  await g.goto('seed=8&pool=activation&offer=clean-bill,quiet-night&week=4&issueChance=0');
  await g.waitScreen('opening');
  const opening = await g.run(() => window.idlePMState.opening.offered.map((c) => c.familyId));
  env.check(opening.length === 3 && opening.every((id) => /^activation-/.test(id)), 'desktop: the opening draft deals only Activation cards (' + opening.join(', ') + ')');
  await g.choose('opening-pick', 0, 'opening-take');
  await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await g.click('main-action');
  await g.speed('fast');
  await poolDraft(env, g, 'desktop', 'activation-', ['activation-cleanBill']);
  await shot(g, 'desktop-pool-draft');
  await g.click('draft-pick', 0); await g.click('draft-take');
  await g.waitScreen('week-ready');
  env.check(await g.run(() => !!document.querySelector('[data-test="perks"] .chip[data-perk="activation-cleanBill"][data-slot="ready"]')), 'desktop: Clean Bill waits in the hand as Ready');
  await g.click('report-start'); await g.waitNoScreen();
  await poolDraft(env, g, 'desktop, week 2', 'activation-', ['activation-quietNight']);
  await g.click('draft-pick', 0); await g.click('draft-take');
  await g.waitScreen('week-ready');
  await g.click('report-start'); await g.waitNoScreen();
  await g.click('pause'); // pause at once (4-second weeks), so the checks and the shot see the running week
  await g.waitFor(() => !!document.querySelector('[data-test="perks"] .chip[data-perk="activation-quietNight"] [data-test="card-tag"]'), [], 5000, 'Quiet Night\'s tag');
  await sleep(900);
  const tag = await g.run(() => { const t = document.querySelector('[data-test="perks"] .chip[data-perk="activation-quietNight"] [data-test="card-tag"]'); return { text: t.textContent, kind: t.getAttribute('data-tag') }; });
  const notes = await g.run(() => Array.from(document.querySelectorAll('[data-test="note"]'), (n) => n.textContent.replace(/\s+/g, ' ').trim()));
  env.check(tag.text === 'QUIET' && tag.kind === 'warn', 'desktop: Quiet Night\'s first week shows the orange QUIET tag (' + JSON.stringify(tag) + ')');
  env.check(notes.some((n) => /QUIET NIGHT: ACTIVATION QUIET THIS WEEK/i.test(n)), 'desktop: the general notes say "Quiet Night: Activation quiet this week" (' + notes.join(' | ') + ')');
  await shot(g, 'quiet-tag');

  const m = await mobileGame(env, [390, 844], 'seed=8&pool=activation&offer=quiet-night&week=4&issueChance=0');
  m.touch = true;
  await m.waitScreen('opening');
  await m.tap('opening-pick', 0, 'dialog');
  await m.tap('opening-take');
  await m.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await m.tap('main-action');
  await m.phoneSpeed('fast');
  await poolDraft(env, m, 'phone', 'activation-', ['activation-quietNight']);
  env.check(await m.run(() => { const r = document.querySelector('[data-test="dialog"] .report-panel') || document.querySelector('[data-test="dialog"]'); return r.scrollWidth <= r.clientWidth + 1; }), 'phone: the draft does not scroll sideways');
  await shot(m, 'phone-pool-draft');
  await m.run(() => document.querySelector('[data-test="dialog"] [data-perk-face="activation-quietNight"]').scrollIntoView({ block: 'center' }));
  await sleep(400);
  const f = await m.run(pageFaceText, 'activation-quietNight');
  env.note('phone longest text: ' + JSON.stringify(f));
  env.check(f && /^Activation does no work next week/.test(f.text) && f.inside && !f.clipped, 'phone: the longest Activation text (Quiet Night) is whole inside its card face');
  await shot(m, 'phone-longest');
};
flows['activation-cards'].timeout = 180000;

// ---------- 17.0 (cards v2, step 7): Fiscal Close's cards ----------
// The pool=fc drafts (desktop and phone), then a backup at the Q2 close (Week 24; Champion bought at the Q1 close) with six Fiscal Close cards in the hand
// and Fiscal Close Champion: its month-close draft carries the Champion card (one of the four not held), and its
// Settlement tab shows the Fiscal Close lines, each naming its card and when it pays.
const FC_HAND = ['hub-hat-trick', 'big-job-energy', 'clearing-streak', 'quarter-close', 'over-goal', 'audit-proof'];
function fcBackupFile(dir) {
  const E = require(path.join(ROOT, 'src/engine.js')), SV = require(path.join(ROOT, 'src/save.js')), H = require(path.join(ROOT, 'src/history.js'));
  const T = require(path.join(ROOT, 'src/tree.js')), AP = require(path.join(ROOT, 'tests/autoplay.js'));
  const cfg = JSON.parse(JSON.stringify(require(path.join(ROOT, 'src/config.js')))); cfg.autoWeekReport = true; cfg.testOffer = PLAIN_CARDS.slice(); cfg.special.on = false; // fixed weeks: which cards pay is checked
  const s = AP.playMonth(E, cfg, { seed: 3, strategy: 'good', months: 3 }).state;
  if (s.phase === 'recap') E.continueToNextMonth(s);
  if (s.phase === 'draft') E.pickCard(s, 0, s.equipped.length >= s.config.maxPermanentPerks ? s.equipped[0].familyId : undefined);
  s.bonusBank = 1e12;
  const chain = (id) => { const c = []; for (let n = T.node(id); n; n = n.needs ? T.node(n.needs) : null) c.unshift(n.id); return c; };
  chain('activation-fiscal-close-champion').forEach((nid) => { if (!T.owned(s, nid)) { const r = E.buyUnlock(s, nid); if (!r.ok) throw new Error('fcBackupFile: ' + nid + ': ' + r.reason); } });
  s.bonusBank = 20000;
  s.equipped = FC_HAND.map((id) => Object.assign({}, s.equipped[0], { familyId: id, rarity: null }));
  delete s.config.testOffer; // the Q2 close deals for real (the Champion card comes whatever the deal)
  for (let w = 13; w <= 24; w++) {
    let t = 0;
    E.startWeek(s, t);
    while (s.phase === 'running') { t += E.dayMs(s) / 10; E.syncClock(s, t); if (s.issue) E.resolveIssue(s, 0, t); }
    if (s.phase === 'recap') E.continueToNextMonth(s);
    if (w < 24 && s.phase === 'draft') E.skipDraft(s);
  }
  if (s.phase !== 'draft' || !s.draft.rollover || s.week !== 24) throw new Error('fcBackupFile: not at the Q2 close draft (' + s.phase + ', week ' + s.week + ')');
  const iso = new Date().toISOString();
  const run = { id: 'fc-flow-' + Date.now(), build: SV.BUILD, seed: 3, seedSource: 'chosen', custom: false, customOptions: [], startedAt: iso };
  const file = path.join(dir, 'fc-backup-' + Date.now() + '-' + Math.floor(Math.random() * 1e6) + '.json');
  fs.writeFileSync(file, SV.stringify(SV.makeSave(s, run, {}, iso, [H.entry(s, run, null, iso)])));
  return { file, state: s };
}
const fcOffers = () => window.idlePMState.draft.offered.map((c) => ({ id: c.familyId, kind: window.IdlePM.engine.cardDef(window.idlePMState, c.familyId).kind, champion: !!c.champion }));
flows['fc-cards'] = async function (env) {
  const shot = async (g, name) => { if (env.shots) await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-fc-' + name + '.png')); };
  const g = await env.game();
  await g.goto('seed=8&pool=fc&offer=hub-hat-trick,clearing-streak&week=4&issueChance=0');
  await g.waitScreen('opening');
  const opening = await g.run(() => window.idlePMState.opening.offered.map((c) => window.IdlePM.engine.cardDef(window.idlePMState, c.familyId).kind + ':' + c.familyId));
  env.check(opening.length === 3 && opening.every((k) => /^fiscal:/.test(k)) && opening[0] === 'fiscal:hub-hat-trick', 'desktop: the opening draft deals only Fiscal Close cards, Hub Hat Trick first (' + opening.join(', ') + ')');
  await g.choose('opening-pick', 0, 'opening-take');
  await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await g.click('main-action');
  await g.speed('fast');
  await g.waitFor(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]'), [], 30000, 'the week report with its draft');
  await g.waitScreen('draft');
  await sleep(300);
  let offers = await g.run(fcOffers);
  env.check(offers.length === 3 && offers.every((o) => o.kind === 'fiscal') && offers[0].id === 'clearing-streak' && new Set(offers.map((o) => o.id)).size === 3,
    'desktop: pool=fc deals three Fiscal Close cards, Clearing Streak first (' + offers.map((o) => o.id).join(', ') + ')');
  const faces = [];
  for (const o of offers) { const f = await g.run(pageFaceText, o.id); faces.push(!!(f && f.inside && !f.clipped)); if (!faces[faces.length - 1]) env.note('desktop face: ' + o.id + ' ' + JSON.stringify(f)); }
  env.check(faces.every(Boolean), 'desktop: each Fiscal Close text is whole inside its card face (' + faces.join() + ')');
  await shot(g, 'desktop-pool-draft');
  await g.click('draft-pick', 0); await g.click('draft-take');
  await g.waitScreen('week-ready');
  env.check(await g.run(() => ['hub-hat-trick', 'clearing-streak'].every((id) => !!document.querySelector('[data-test="perks"] .chip[data-perk="' + id + '"]'))), 'desktop: both cards sit in the perk hand');

  // The phone draft: no sideways scroll, every face whole.
  const m = await mobileGame(env, [390, 844], 'seed=8&pool=fc&offer=comeback-story,quarter-close&week=4&issueChance=0');
  m.touch = true;
  await m.waitScreen('opening');
  await m.tap('opening-pick', 0, 'dialog');
  await m.tap('opening-take');
  await m.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await m.tap('main-action');
  await m.phoneSpeed('fast');
  await m.waitFor(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]'), [], 30000, 'the phone draft');
  await m.waitScreen('draft');
  await sleep(300);
  offers = await m.run(fcOffers);
  env.check(offers.length === 3 && offers.every((o) => o.kind === 'fiscal') && offers[0].id === 'quarter-close', 'phone: pool=fc deals three Fiscal Close cards, Quarter Close first (' + offers.map((o) => o.id).join(', ') + ')');
  const side = await m.run(pageSideways);
  env.check(!side.over.length, 'phone: the draft does not scroll sideways (' + side.over.join('; ') + ')');
  let whole = true;
  for (const o of offers) {
    await m.run((id) => document.querySelector('[data-test="dialog"] [data-perk-face="' + id + '"]').scrollIntoView({ block: 'center' }), o.id);
    await sleep(300);
    const f = await m.run(pageFaceText, o.id);
    if (!(f && f.inside && !f.clipped)) { whole = false; env.note('phone face: ' + o.id + ' ' + JSON.stringify(f)); }
  }
  env.check(whole, 'phone: every Fiscal Close text is whole inside its card face');
  await m.run(() => document.querySelector('[data-test="dialog"] [data-perk-face]').scrollIntoView({ block: 'center' }));
  await sleep(400);
  await shot(m, 'phone-pool-draft');

  // The Q2 close with Fiscal Close Champion and six Fiscal Close cards.
  const b = await env.game();
  await b.goto('seed=9');
  await b.waitScreen('opening');
  await b.choose('opening-pick', 0, 'opening-take');
  await b.waitNoScreen();
  const fb = fcBackupFile(path.dirname(b.page.ctx.downloadDir || require('os').tmpdir()));
  await b.click('menu-button');
  await b.waitScreen('menu');
  await b.click('run-panel-toggle');
  await b.page.setFiles('[data-test="import-file"]', fb.file);
  await b.waitScreen('confirm-import');
  await b.click('confirm-replace');
  await b.waitScreen('draft');
  await sleep(400);
  offers = await b.run(fcOffers);
  const champ = offers.filter((o) => o.champion), fiscal = offers.filter((o) => o.kind === 'fiscal');
  const faceChamp = await b.run(() => Array.from(document.querySelectorAll('[data-test="dialog"] [data-test="card-champion"]'), (e) => e.closest('[data-perk-face]').getAttribute('data-perk-face')));
  env.check(champ.length === 1 && fiscal.length === 1 && FC_HAND.indexOf(champ[0].id) < 0 && faceChamp.join() === champ[0].id,
    'Q2 close: one Fiscal Close card, the Champion card, one not held, marked CHAMPION on its face (' + offers.map((o) => o.id + (o.champion ? '*' : '')).join(', ') + ')');
  await shot(b, 'champion-draft');
  await b.click('report-settlement');
  await b.waitFor(() => !!document.querySelector('[data-test="settlement-view"]'), [], 5000, 'the Settlement tab');
  await sleep(300);
  const lines = await b.run(() => Array.from(document.querySelectorAll('[data-test="settlement-view"] [data-test="settlement-card-line"]'), (p) => ({ card: p.getAttribute('data-card'), close: p.getAttribute('data-close'), text: p.textContent })));
  const jobLabels = await b.run(() => document.querySelector('[data-test="settlement-view"] table') ? document.querySelector('[data-test="settlement-view"] table').textContent : '');
  env.note('Settlement lines: ' + lines.map((l) => l.text).join(' | '));
  const byCard = (id) => lines.find((l) => l.card === id);
  const named = (id, name) => byCard(id) && byCard(id).text.indexOf(name) >= 0;
  env.check(named('clearing-streak', 'Clearing Streak') && /^Weekly: /.test(byCard('clearing-streak').text), 'Settlement: Clearing Streak\'s weekly line names the card');
  env.check(named('over-goal', 'Over Goal') && byCard('over-goal').close === 'month' && /^Month close: /.test(byCard('over-goal').text), 'Settlement: Over Goal\'s line says "Month close:"');
  env.check(named('quarter-close', 'Quarter Close') && byCard('quarter-close').close === 'quarter' && /^Quarter close: Quarter Close \+\d+ - PAID \(5% of Q2's raw passings\)$/.test(byCard('quarter-close').text),
    'Settlement: Quarter Close pays at the Q2 close, 5% (Champion level 1 adds nothing) (' + (byCard('quarter-close') || {}).text + ')');
  const st = fb.state.settlements[fb.state.settlements.length - 1];
  const auditOwed = st.weeklyBonuses.some((x) => x.cardId === 'audit-proof');
  env.check(!auditOwed || named('audit-proof', 'Audit Proof +'), 'Settlement: Audit Proof\'s line names the card when other cards paid');
  env.check(lines.length >= 3, 'Settlement: several Fiscal Close lines (' + lines.length + ')');
  // 17.0 step 8: every card line has its prefix, the "not paid" lines too (Hub Hat Trick, Big Job Energy pay on Job lines).
  const unprefixed = lines.filter((l) => !/^(Weekly|Month close|Quarter close|Year end|When other cards pay): /.test(l.text));
  env.check(!unprefixed.length, 'Settlement: every card line starts "Weekly:", "Month close:", "Quarter close:", "Year end:" or (Audit Proof) "When other cards pay:" (' + unprefixed.map((l) => l.text).join(' | ') + ')');
  // Which of the two paid that week is the game's own settlement: a card that did not has its "not paid" line, one that
  // did is on its Job lines and has none. At least one did not.
  const unpaid = ['hub-hat-trick', 'big-job-energy'].filter((id) => st.notApplied.some((x) => x.cardId === id)), names = { 'hub-hat-trick': 'Hub Hat Trick', 'big-job-energy': 'Big Job Energy' };
  env.check(unpaid.length && Object.keys(names).every((id) => (unpaid.indexOf(id) >= 0 ? byCard(id) && /^Weekly: .* - not paid \(/.test(byCard(id).text) : !byCard(id) && jobLabels.indexOf(names[id] + ' +') >= 0)),
    'Settlement: Hub Hat Trick and Big Job Energy: "Weekly: … - not paid (…)" when not paid (' + unpaid.join(', ') + '), else named on their Job lines');
  env.note('Job lines: Hub Hat Trick ' + (/Hub Hat Trick \+/.test(jobLabels) ? 'paid' : 'not paid') + ', Big Job Energy ' + (/Big Job Energy \+/.test(jobLabels) ? 'paid' : 'not paid'));
  await b.run(() => { const v = document.querySelector('[data-test="settlement-view"]'); const p = v.querySelector('[data-test="settlement-card-line"]'); if (p) p.scrollIntoView({ block: 'center' }); });
  await sleep(300);
  await shot(b, 'settlement');
};
flows['fc-cards'].timeout = 240000;

// ---------- 17.0 (cards v2, step 6): no draft scrolls sideways on a phone ----------
// A draft at 320, 390 and 430 px wide never scrolls sideways: not the popup body, not the report's tab stack, not the
// page. Checked with the real deal (?pool=<each milestone> and the whole pool, several seeds, many deals each), then with
// every card at every tier, three at a time, and with 5 and 6 cards (Capacity Lead 2 and a reserved card, the ends
// backup). Each over-wide draft is reported with the element that reaches past the edge.
function pageSideways() {
  const d = document.querySelector('[data-test="dialog"]');
  if (!d || d.getAttribute('data-test-screen') !== 'draft') return { screen: d && d.getAttribute('data-test-screen'), over: ['not a draft'] };
  const over = [], doc = document.scrollingElement;
  const boxes = [d.querySelector('[data-test="popup-body"]')].concat(Array.from(d.querySelectorAll('.report-panel'))).filter(Boolean);
  if (doc.scrollWidth > innerWidth + 1) boxes.push(doc);
  boxes.forEach((b) => {
    if (b.scrollWidth <= b.clientWidth + 1) return;
    const edge = b === doc ? innerWidth : b.getBoundingClientRect().left + b.clientWidth;
    // The deepest elements that reach past the box's edge.
    const past = Array.from(b.querySelectorAll('*')).filter((e) => e.getBoundingClientRect().right > edge + 1 && !Array.from(e.children).some((c) => c.getBoundingClientRect().right > edge + 1));
    over.push((b === doc ? 'page' : b.className || b.getAttribute('data-test')) + ' ' + b.scrollWidth + '>' + b.clientWidth + ': ' +
      past.slice(0, 3).map((e) => (e.getAttribute('data-test') || e.className.baseVal || e.className || e.tagName) + ' "' + (e.textContent || '').trim().slice(0, 30) + '" right ' + Math.round(e.getBoundingClientRect().right)).join(' | '));
  });
  return { screen: 'draft', over, offers: window.idlePMState.draft.offered.map((c) => c.familyId + ':' + c.rarity).join(',') };
}
// Show these offers (an array of [familyId, rarity]) in the open draft and wait for the redraw.
async function showOffers(g, offers) {
  await g.run((o) => { window.idlePMState.draft.offered = o.map((x) => ({ familyId: x[0], rarity: x[1] })); }, offers);
  await g.waitFor((o) => { const p = Array.from(document.querySelectorAll('[data-test="dialog"] [data-perk-face]'), (e) => e.getAttribute('data-perk-face')); return o.every((x) => p.indexOf(x[0]) >= 0); }, [offers], 5000, 'the draft shows the new offers');
  await sleep(60);
}
const FIT_WIDTHS = [[320, 640], [390, 844], [430, 932]];
async function sidewaysSweep(env, g, sets, where, bad) {
  for (const [w, h] of FIT_WIDTHS) {
    await g.page.mobileViewport(w, h);
    await sleep(300);
    for (const set of sets) {
      await showOffers(g, set);
      const r = await g.run(pageSideways);
      if (r.over.length) bad.push(where + ' @' + w + ' [' + r.offers + ']: ' + r.over.join('; '));
    }
  }
}
flows['draft-fit'] = async function (env) {
  const bad = [];
  let seen = 0;
  for (const [pool, seed] of [['', 3], ['', 11], ['ce', 5], ['design', 6], ['permitting', 7], ['construction', 8], ['activation', 9]]) {
    const g = await mobileGame(env, [390, 844], 'seed=' + seed + (pool ? '&pool=' + pool : '') + '&week=4&issueChance=0');
    g.touch = true;
    await g.waitScreen('opening');
    await g.tap('opening-pick', 0, 'dialog'); await g.tap('opening-take');
    await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
    await g.tap('main-action'); await g.phoneSpeed('fast');
    await g.waitFor(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]'), [], 30000, 'the draft');
    await g.waitScreen('draft');
    // The real deal: 30 deals from this run's own card stream (as later weeks would deal them).
    const sets = await g.run(() => { const E = window.IdlePM.engine, s = window.idlePMState, out = [s.draft.offered.map((c) => [c.familyId, c.rarity])];
      for (let i = 0; i < 29; i++) out.push(E.dealCards(s, 3).map((c) => [c.familyId, c.rarity])); return out; });
    // Every card of the pool at every tier, three at a time (the whole pool: every stage card).
    const all = await g.run((p) => { const E = window.IdlePM.engine, s = window.idlePMState, out = [];
      const fams = s.config.cardFamilies.filter((f) => !p || E.cardDef(s, f.id).stage === { ce: 'ce', design: 'design', permitting: 'permit', construction: 'construction', activation: 'activation' }[p]);
      fams.forEach((f) => (f.kind === 'fiscal' ? [null] : ['C', 'B', 'A', 'S']).forEach((r) => out.push([f.id, r])));
      const sets = []; for (let i = 0; i < out.length; i += 3) sets.push(out.slice(i, i + 3)); return sets; }, pool);
    const runSets = pool ? sets.concat(all) : sets;
    seen += runSets.length;
    await sidewaysSweep(env, g, runSets, 'pool=' + (pool || 'all') + ' seed ' + seed, bad);
    if (!pool && seed === 3) await sidewaysSweep(env, g, all, 'every card', bad);
  }
  env.note('draft-fit: ' + seen + ' drafts at 320/390/430, ' + bad.length + ' over-wide');
  bad.slice(0, 12).forEach((b) => env.note('over-wide: ' + b));
  env.check(!bad.length, 'no 3-card draft scrolls sideways at 320, 390 or 430 px (' + bad.length + ' did)');
  // 5 and 6 cards: Capacity Lead 2 deals five; with a reserved card, six.
  const m = await env.touchGame(); m.touch = true;
  await m.page.mobileViewport(390, 844);
  await importEndsBackup(env, m);
  const five = await m.run(() => { const s = window.idlePMState, out = [];
    s.config.cardFamilies.forEach((f) => (f.kind === 'fiscal' ? [null] : ['C', 'S']).forEach((r) => out.push([f.id, r])));
    const sets = []; for (let i = 0; i < out.length; i += 5) sets.push(out.slice(i, i + 5).concat(out.slice(0, Math.max(0, i + 5 - out.length)))); return sets; });
  const bad6 = [];
  await sidewaysSweep(env, m, five, '6 cards (5 and a reserved one)', bad6);
  await m.run(() => { window.idlePMState.cardReserve.card = null; });
  await sidewaysSweep(env, m, five.filter((x, i) => i % 3 === 0), '5 cards', bad6);
  bad6.slice(0, 8).forEach((b) => env.note('over-wide: ' + b));
  env.check(!bad6.length, 'no 5- or 6-card draft scrolls sideways at 320, 390 or 430 px (' + bad6.length + ' did)');
};
flows['draft-fit'].timeout = 900000;

// ---------- 17.0 (cards v2, step 6): mini-card top lines whole ----------
// Every mini card's top line shows the tier letter, the star, the ON / warning tag and the rarity word ("THIS WEEK",
// "NEXT WEEK", "READY") whole: nothing cut or overlapping, nothing past the card, the name below it whole. Every
// combination: tiers C/B/A/S and Fiscal Close, with and without a star, year / this week / next week / Ready, no tag / ON /
// the warning words (STOPPED and HOLIDAY are the widest). The tags are forced through E.cardStatus (a fixture) so every
// combination shows at once. Desktop board 1440x900 (78px minis), the phone Perks sheet at 390x844 (70px) and on short
// phones at 375x667 and 320x640 (62px).
function pageMiniLabels() {
  const bad = [], seen = [];
  // The fanned hand turns its cards: measure them upright (no transforms, no pulse).
  const flat = document.createElement('style');
  flat.textContent = '*, *::before, *::after { transform: none !important; rotate: none !important; animation: none !important; transition: none !important; }';
  document.head.appendChild(flat);
  const R = (e) => e.getBoundingClientRect();
  const over = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  document.querySelectorAll('[data-test="perks"] [data-test="mini-top"], [data-test="perk-sheet"] [data-test="mini-top"]').forEach((top) => {
    const c = top.parentElement;
    if (!c.offsetParent) return;
    const q = (h) => c.querySelector('[data-test="' + h + '"]');
    const cr = R(c), name = q('mini-name'), letter = q('mini-tier'), star = q('card-star'), tag = q('card-tag'), label = q('mini-label');
    const id = (c.getAttribute('data-perk') || c.getAttribute('data-perk-key') || '?') + ' ' + letter.textContent.trim() + (star ? '★' : '') + ' "' + label.textContent + '"' + (tag ? ' [' + tag.textContent + ']' : '');
    seen.push(id);
    const parts = [['letter', letter], ['tag', tag], ['label', label]].filter((x) => x[1]);
    parts.forEach(([k, e]) => {
      const r = R(e);
      if (e.scrollWidth > e.clientWidth + 1) bad.push(id + ': the ' + k + ' is cut (' + e.scrollWidth + '>' + e.clientWidth + ')');
      // The tag sits on the card's top edge (at most its own height above it); everything else inside the card.
      if (r.left < cr.left - 0.5 || r.right > cr.right + 0.5 || r.top < cr.top - (k === 'tag' ? r.height : 0) - 0.5 || r.bottom > cr.bottom + 0.5) bad.push(id + ': the ' + k + ' reaches past the card');
      if (getComputedStyle(e).textOverflow === 'ellipsis') bad.push(id + ': the ' + k + ' may end in an ellipsis');
    });
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) if (over(R(parts[i][1]), R(parts[j][1]))) bad.push(id + ': the ' + parts[i][0] + ' and the ' + parts[j][0] + ' overlap');
    if (star) {
      const rg = document.createRange(); rg.selectNodeContents(letter.firstChild);
      if (R(star).left < rg.getBoundingClientRect().right - 0.5) bad.push(id + ': the star overlaps the letter');
      if (tag && over(R(star), R(tag))) bad.push(id + ': the star and the tag overlap');
    }
    if (R(top).bottom > R(name).top + 0.5) bad.push(id + ': the top line runs into the name');
    // A hidden line (the clamp's), not a glyph's overhang: more than half a line past the box.
    if (name.scrollHeight - name.clientHeight > parseFloat(getComputedStyle(name).lineHeight) / 2 || R(name).bottom > cr.bottom + 0.5) bad.push(id + ': the name is cut (' + name.scrollHeight + '/' + name.clientHeight + ')');
    if (parseFloat(getComputedStyle(label).fontSize) < 7) bad.push(id + ': the label is shrunk');
  });
  document.querySelectorAll('[data-test="perk-sheet"] .ps-chip').forEach((c) => { if (c.scrollWidth > c.clientWidth + 1) bad.push('week chip ' + c.textContent.trim() + ' is cut'); });
  flat.remove();
  return { bad, seen };
}
// The hand for one round: rarity r on every stage card; star and plain year perks, a Fiscal Close card, week cards this
// week and next, a Ready card; the tags forced as listed.
// 17.0 step 7: the phone Perks sheet's footer (the This week row and Close). No card chip overlaps Close or another chip,
// runs past the sheet or the screen, or has its words cut; Close is whole and inside the sheet.
function pageSheetFoot() {
  const R = (e) => e.getBoundingClientRect(), bad = [];
  const sheet = document.querySelector('[data-test="perk-sheet"]'), close = document.querySelector('[data-test="perks-close"]');
  if (!sheet || !close) return { bad: ['no sheet or no Close'], chips: 0 };
  const foot = close.parentElement, chips = Array.from(foot.querySelectorAll('[data-test="perk-card"]'));
  const sr = R(sheet), cr = R(close), over = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
  if (cr.left < sr.left - 0.5 || cr.right > Math.min(sr.right, innerWidth) + 0.5) bad.push('Close past the sheet');
  chips.forEach((c, i) => {
    const r = R(c), name = c.textContent.replace(/\s+/g, ' ').trim();
    if (over(r, cr)) bad.push('"' + name + '" overlaps Close');
    if (r.left < sr.left - 0.5 || r.right > Math.min(sr.right, innerWidth) + 0.5) bad.push('"' + name + '" past the sheet (' + Math.round(r.left) + '-' + Math.round(r.right) + ' in ' + Math.round(sr.left) + '-' + Math.round(sr.right) + ')');
    if (c.scrollWidth > c.clientWidth + 1) bad.push('"' + name + '" cut (' + c.scrollWidth + ' in ' + c.clientWidth + ')');
    const tag = c.querySelector('[data-test="card-tag"]');
    if (tag && (R(tag).right > r.right + 0.5 || R(tag).left < r.left - 0.5)) bad.push('"' + name + '" tag outside its chip');
    // Its words clear of its tag (a chip whose name wraps beside a tag ran the two together before 17.0 step 7).
    if (tag) Array.from(c.childNodes).filter((n) => n.nodeType === 3).forEach((n) => {
      const rg = document.createRange(); rg.selectNodeContents(n);
      Array.from(rg.getClientRects()).forEach((t) => { if (over(t, R(tag))) bad.push('"' + name + '" words run into its tag'); });
    });
    chips.slice(i + 1).forEach((d) => { if (over(r, R(d))) bad.push('"' + name + '" overlaps "' + d.textContent.trim() + '"'); });
  });
  return { bad, chips: chips.length, closeTop: Math.round(cr.top), rowBottom: chips.length ? Math.round(Math.max.apply(null, chips.map((c) => R(c).bottom))) : null };
}
// Week and Ready cards for the footer check: a, b, c = this week's, next week's and Ready cards (the longest names, with
// tags forced through E.cardStatus as in miniRound).
async function footRound(g, a, b, c) {
  await g.run((n) => {
    const s = window.idlePMState, E = window.IdlePM.engine;
    const wk = ['design-stampDay', 'ce-kickoff', 'design-reviewerPTO', 'design-kickoff'], nx = ['permit-kickoff', 'permit-campOut'], rd = ['permit-tcp', 'design-easement'];
    s.activeWeekCards = wk.slice(0, n[0]).map((id) => ({ familyId: id, rarity: 'B' }));
    s.nextWeekCards = nx.slice(0, n[1]).map((id) => ({ familyId: id, rarity: 'A' }));
    s.readyCards = rd.slice(0, n[2]).map((id) => ({ familyId: id, rarity: 'C' }));
    window.__forceTags = { 'design-stampDay': { kind: 'on', tag: 'ON', note: '' }, 'ce-kickoff': { kind: 'warn', tag: 'HOLIDAY', note: '' }, 'design-reviewerPTO': { kind: 'warn', tag: 'STOPPED', note: '' } };
    if (!E.__realStatus) { E.__realStatus = E.cardStatus; E.cardStatus = (st, c) => (window.__forceTags && c && window.__forceTags[c.familyId]) || null; }
  }, [a, b, c]);
  await sleep(400);
}
const FOOT_ROUNDS = [[0, 0, 0], [1, 0, 0], [2, 1, 0], [3, 1, 0], [3, 1, 2], [4, 2, 2], [0, 0, 2]];
async function miniRound(g, r) {
  await g.run((r) => {
    const s = window.idlePMState, E = window.IdlePM.engine, fams = s.config.cardFamilies;
    const pick = (f) => fams.filter(f).map((x) => x.id);
    const starY = pick((f) => f.kind === 'year' && f.star), plainY = pick((f) => f.kind === 'year' && !f.star);
    const starW = pick((f) => f.kind === 'week' && f.star && !f.ready), plainW = pick((f) => f.kind === 'week' && !f.star && !f.ready), ready = pick((f) => f.ready);
    const fiscal = pick((f) => f.kind === 'fiscal');
    const k = 'CBAS'.indexOf(r);
    s.equipped = [{ familyId: starY[k], rarity: r }, { familyId: starY[k + 4], rarity: r }, { familyId: starY[k + 8], rarity: r }, { familyId: plainY[k], rarity: r }, { familyId: plainY[k + 4], rarity: r }, { familyId: fiscal[k % fiscal.length], rarity: null }];
    s.activeWeekCards = [{ familyId: starW[k], rarity: r }, { familyId: plainW[k], rarity: r }];
    s.nextWeekCards = [{ familyId: plainW[k + 4], rarity: r }];
    s.readyCards = [{ familyId: ready[k % ready.length], rarity: r }];
    const words = ['ON', 'STOPPED', 'JAMMED', 'HOLIDAY', 'SLOW'];
    window.__forceTags = {};
    [s.equipped[0], s.equipped[1], s.equipped[3], s.equipped[5], s.activeWeekCards[0], s.activeWeekCards[1]].forEach((c, i) => {
      const w = words[(i + k) % words.length]; window.__forceTags[c.familyId] = { kind: w === 'ON' ? 'on' : 'warn', tag: w, note: '' };
    });
    if (!E.__realStatus) { E.__realStatus = E.cardStatus; E.cardStatus = (st, c) => (window.__forceTags && c && window.__forceTags[c.familyId]) || null; }
  }, r);
  await sleep(500);
}
flows['mini-labels'] = async function (env) {
  const all = new Set(), bad = [];
  let foot = 0, weekRings = 0;
  const sweep = async (g, where, shot) => {
    for (const r of ['C', 'B', 'A', 'S']) {
      await miniRound(g, r);
      const m = await g.run(pageMiniLabels);
      m.seen.forEach((x) => all.add(where + ' ' + x.replace(/^\S+ /, '').toUpperCase()));
      m.bad.forEach((b) => bad.push(where + ': ' + b));
      if (shot && r === 'B' && env.shots) await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-mini-labels-' + shot + '.png'));
      // 17.0 step 7: the desktop hand's week cards ring in their rarity colour (never Activation's teal); Ready in violet.
      if (where.indexOf('desktop') === 0) {
        const rings = await g.run(() => {
          const root = getComputedStyle(document.documentElement), tok = (n) => root.getPropertyValue(n).trim().toLowerCase();
          const want = { C: tok('--rarity-common'), B: tok('--rarity-uncommon'), A: tok('--rarity-rare'), S: tok('--rarity-superior') };
          return Array.from(document.querySelectorAll('[data-test="perks"] .chip.mcard.small')).map((c) => {
            const ring = getComputedStyle(c).getPropertyValue('--ring').trim().toLowerCase(), ready = c.classList.contains('rdy'), r = (c.className.match(/\br-([CBASF])\b/) || [])[1];
            return { r, ready, ok: ready ? ring === tok('--brand') : ring === want[r], ring, teal: ring === tok('--crystal') };
          });
        });
        weekRings += rings.length;
        rings.forEach((x) => { if (!x.ok || x.teal) bad.push(where + ' ' + r + ': a ' + (x.ready ? 'Ready' : 'week') + ' card rings ' + x.ring); });
      }
    }
  };
  const g = await env.game();
  await g.goto('seed=8&week=120&issueChance=0');
  await g.waitScreen('opening');
  await g.choose('opening-pick', 0, 'opening-take');
  await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await sweep(g, 'desktop 1440', 'desktop');
  for (const [w, h] of [[390, 844], [375, 667], [320, 640], [430, 932]]) {
    const m = await mobileGame(env, [w, h], 'seed=8&week=120&issueChance=0');
    m.touch = true;
    await m.waitScreen('opening');
    await m.tap('opening-pick', 0, 'dialog'); await m.tap('opening-take');
    await m.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
    await m.tap('perks-button');
    await m.waitFor(() => { const e = document.querySelector('[data-test="perk-sheet"]'); return !!(e && e.offsetParent); }, [], 3000, 'perk hand open');
    const mini = await m.run(() => Math.round(document.querySelector('[data-test="perk-sheet"] .chip.mcard').getBoundingClientRect().width));
    await sweep(m, 'phone ' + w + 'x' + h + ' (' + mini + 'px minis)', w === 430 ? null : 'phone-' + w);
    // The footer with 0-4 week cards, 0-2 next week and 0-2 Ready (17.0 step 7): it wraps, nothing overlaps.
    for (const [a, b, c] of FOOT_ROUNDS) {
      await footRound(m, a, b, c);
      const f = await m.run(pageSheetFoot);
      foot++;
      f.bad.forEach((x) => bad.push('phone ' + w + ' footer ' + [a, b, c].join('/') + ': ' + x));
      if (f.chips !== Math.max(1, a + b + c) && !(a + b + c === 0 && f.chips === 0)) bad.push('phone ' + w + ' footer ' + [a, b, c].join('/') + ': ' + f.chips + ' chips shown');
      if (env.shots && a === 3 && b === 1 && c === 0 && (w === 320 || w === 390)) await m.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-perks-sheet-' + w + '.png'));
    }
  }
  env.note('mini-labels: ' + foot + ' Perks sheet footers checked (320-430 wide, 0-4 week cards, 0-2 next week, 0-2 Ready)');
  env.check(weekRings >= 12, 'the desktop hand showed week and Ready cards at every tier (' + weekRings + ')');
  env.note('mini-labels: ' + all.size + ' mini cards checked, e.g. ' + Array.from(all).filter((x) => /★/.test(x) && /\[/.test(x)).slice(0, 4).join('; '));
  bad.slice(0, 10).forEach((b) => env.note('bad: ' + b));
  const kinds = ['"UNCOMMON"', '"THIS WEEK"', '"NEXT WEEK"', '"READY"', '"SCORING"', '★', '[ON]', '[STOPPED]', '[HOLIDAY]', '[JAMMED]', '[SLOW]', '62px'];
  env.check(kinds.every((k) => Array.from(all).some((x) => x.indexOf(k) >= 0)), 'every kind of top line was shown (' + kinds.filter((k) => !Array.from(all).some((x) => x.indexOf(k) >= 0)).join(', ') + ' missing)');
  env.check(!bad.length, 'every mini card\'s tier letter, star, tag and label are whole, inside the card and clear of each other and of the name (' + bad.length + ' problems)');
};
flows['mini-labels'].timeout = 180000;

// ---------- 17.0 (cards v2, step 7): card names measured for the name-fit unit test (opt-in) ----------
// Every mini card size (62x81 on a short phone, 375x667; 70x92 on a phone, 390x844; 78x102 on desktop): every card
// name's word pieces at the name font, the name's line width and height, the card's room and each top line's height
// (tier letter, star, rarity word: a star card's word may wrap under its letter), written to tests/name-widths.json for
// tests/namefit.js and the unit test "every card name fits every mini card". Checks the model against the lines Firefox
// draws for every name at each size. Run it after adding or renaming cards: --flow=name-widths --browser=firefox.
flows['name-widths'] = async function (env) {
  const F = require(path.join(ROOT, 'src/feedback.js')), NF = require(path.join(ROOT, 'tests/namefit.js'));
  const C = require(path.join(ROOT, 'src/config.js'));
  const names = C.cardDefs.map((d) => d.name).filter((n, i, a) => a.indexOf(n) === i);
  const strs = NF.strings(names, F);
  const minis = [];
  for (const [w, h, size] of [[375, 667, '62x81'], [390, 844, '70x92'], [1440, 900, '78x102']]) {
  const g = w < 1000 ? await mobileGame(env, [w, h], 'seed=4') : await env.game();
  if (w >= 1000) await g.goto('seed=4');
  await g.waitScreen('opening');
  const m = await g.run(async (arg) => {
    await document.fonts.ready;
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;left:0;top:0;z-index:99999';
    box.innerHTML = '<span class="chip mcard r-B" style="transform:none"><span class="mc-top"><span class="ix-l">B</span><span class="rar-label">Uncommon</span></span><span class="perk-name">Name</span></span>';
    document.body.appendChild(box);
    const chip = box.firstChild, top = chip.querySelector('.mc-top'), nm = chip.querySelector('.perk-name');
    const cs = getComputedStyle(chip), ns = getComputedStyle(nm);
    await document.fonts.load(ns.fontWeight + ' ' + ns.fontSize + ' ' + ns.fontFamily);
    const out = { size: chip.offsetWidth + 'x' + chip.offsetHeight, font: ns.fontWeight + ' ' + ns.fontSize + ' ' + ns.fontFamily.replace(/"/g, ''),
      nameWidth: Math.round(nm.getBoundingClientRect().width * 100) / 100, lineHeight: parseFloat(ns.lineHeight),
      contentHeight: chip.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom), gap: parseFloat(cs.rowGap) || 0,
      maxLines: parseInt(ns.webkitLineClamp, 10) || 4, tops: {}, widths: {} };
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;left:0;top:0;white-space:pre;visibility:hidden';
    ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontStretch', 'letterSpacing', 'wordSpacing', 'textTransform', 'fontKerning', 'fontFeatureSettings', 'fontVariantLigatures'].forEach((k) => { probe.style[k] = ns[k]; });
    document.body.appendChild(probe);
    arg.strs.forEach((s) => { probe.textContent = s; out.widths[s] = Math.round(probe.getBoundingClientRect().width * 100) / 100; });
    const star = '<span class="ix-star">' + window.IdlePM.feedback.icon('star') + '</span>';
    const RN = { C: 'Common', B: 'Uncommon', A: 'Rare', S: 'Superior', FC: 'Scoring' };
    ['C', 'B', 'A', 'S', 'FC'].forEach((l) => [false, true].forEach((st) => {
      if (l === 'FC' && st) return;
      chip.className = 'chip mcard r-' + (l === 'FC' ? 'F' : l);
      top.innerHTML = '<span class="ix-l">' + l + (st ? star : '') + '</span><span class="rar-label">' + RN[l] + '</span>';
      out.tops[l + (st ? '*' : '')] = Math.round(top.getBoundingClientRect().height * 100) / 100;
    }));
    // The lines Firefox draws for each name, fitted as ui.js fitNames fits it (no line clamp while measuring).
    nm.style.cssText = 'display:block;-webkit-line-clamp:none;overflow:visible';
    out.real = {};
    arg.names.forEach((n) => {
      nm.textContent = window.IdlePM.feedback.fitNameBreaks(window.IdlePM.feedback.nameBreaks(n), (w) => { probe.textContent = w; return probe.getBoundingClientRect().width <= out.nameWidth + 0.25; });
      out.real[n] = Math.round(nm.getBoundingClientRect().height / out.lineHeight);
    });
    box.remove(); probe.remove();
    return out;
  }, { strs, names });
  env.note('mini ' + m.size + ' at ' + w + 'x' + h + ', name ' + m.nameWidth + 'px wide, ' + m.lineHeight + 'px lines, room ' + m.contentHeight + 'px, gap ' + m.gap + ', tops ' + JSON.stringify(m.tops));
  env.check(m.size === size, 'the mini at ' + w + 'x' + h + ' is ' + size + ' (' + m.size + ')');
  const off = names.filter((n) => NF.layout(n, F, m).lines !== m.real[n]).map((n) => n + ' (model ' + NF.layout(n, F, m).lines + ', Firefox ' + m.real[n] + ')');
  env.check(!off.length, m.size + ': the model wraps every name as Firefox does: ' + off.join(', '));
  const real = m.real; delete m.real;
  const sorted = {}; Object.keys(m.widths).sort().forEach((k) => { sorted[k] = m.widths[k]; }); m.widths = sorted;
  m.viewport = w + 'x' + h;
  minis.push(m);
  env.note(m.size + ': ' + names.length + ' names, ' + strs.length + ' pieces measured; most lines ' + Math.max.apply(null, names.map((n) => real[n])));
  }
  fs.writeFileSync(path.join(ROOT, 'tests/name-widths.json'), JSON.stringify({ note: 'Written by tests/browser/run.js --flow=name-widths --browser=firefox (17.0 step 7). Do not edit by hand.', minis: minis }, null, 1) + '\n');
};

// ---------- 17.0 (cards v2, step 8): the phone check ----------
// At 320, 375, 390 and 412 wide: an opening draft, an issue popup, the week report's Settlement tab, the Perks sheet with
// week and Ready cards, a 6-card draft (the ends backup: Capacity Lead 2 and a reserved card) and the tech tree. Nothing
// scrolls sideways; each popup passes waitScreen's frame and scroll checks. --screenshots saves each one
// (PREFIX-phone-<screen>-<width>.png), after any count-up and slide-in has finished.
const PHONE_CHECK = [[320, 640], [375, 667], [390, 844], [412, 915]];
function pageSidewaysAny() {
  const d = document.querySelector('[data-test="dialog"]'), body = d && d.querySelector('[data-test="popup-body"]');
  return { page: Math.round(document.scrollingElement.scrollWidth - innerWidth), body: body ? Math.round(body.scrollWidth - body.clientWidth) : 0 };
}
flows['phone-check'] = async function (env) {
  const shot = async (g, name) => { if (env.shots) await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-phone-' + name + '.png')); };
  for (const [w, h] of PHONE_CHECK) {
    const side = async (g, what) => { const r = await g.run(pageSidewaysAny); env.check(r.page <= 1 && r.body <= 1, w + ' wide: ' + what + ' does not scroll sideways (' + JSON.stringify(r) + ')'); };
    // A new run: the opening draft, the week's issue, the week report's Settlement tab, then the Perks sheet.
    const g = await mobileGame(env, [w, h], 'seed=4&week=6&issueChance=1');
    g.touch = true;
    await g.waitScreen('opening');
    await side(g, 'the opening draft');
    await shot(g, 'opening-' + w);
    await g.tap('opening-pick', 0, 'dialog'); await g.tap('opening-take');
    await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
    await g.tap('main-action');
    await g.waitFor(() => document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen') === 'issue', [], 20000, 'the issue popup');
    await g.waitScreen('issue');
    await side(g, 'the issue popup');
    await shot(g, 'issue-' + w);
    await g.tap('issue-safe', 0, 'dialog'); await g.tap('issue-confirm');
    await g.skipResult(true);
    await g.phoneSpeed('fast');
    await g.waitFor(() => document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen') === 'draft', [], 30000, 'the week report');
    await g.waitScreen('draft');
    await g.tap('report-settlement');
    await g.waitFor(() => !!document.querySelector('[data-test="settlement-view"]'), [], 5000, 'the Settlement tab');
    await side(g, 'the Settlement tab');
    env.check(await g.run(() => /Settlement: \d+ Jobs? cleared/.test(document.querySelector('[data-test="settlement-view"]').textContent)), w + ' wide: the Settlement tab shows the week');
    await shot(g, 'settlement-' + w);
    await g.tap('report-back');
    await g.tap('report-minimize');
    await g.waitNoScreen();
    await footRound(g, 2, 1, 1); // two week cards (ON, HOLIDAY), one for next week, one Ready
    await g.tap('perks-button');
    await g.waitFor(() => { const e = document.querySelector('[data-test="perk-sheet"]'); return !!(e && e.offsetParent); }, [], 3000, 'the Perks sheet');
    const foot = await g.run(pageSheetFoot);
    env.check(foot && !foot.bad.length, w + ' wide: the Perks sheet\'s This week row: nothing overlaps or is cut (' + (foot ? foot.bad.join('; ') : 'no row') + ')');
    await side(g, 'the Perks sheet');
    await shot(g, 'perks-' + w);
    // The 6-card draft: the ends backup (Capacity Lead 2: five offers, and the reserved card).
    const e = await env.touchGame();
    e.touch = true;
    await e.page.mobileViewport(w, h);
    await importEndsBackup(env, e);
    const p = await e.run(pageEndsDraft);
    env.check(p.offers + p.reserved === 6 && p.reserved === 1 && p.rects.every((r) => !r.spill), w + ' wide: the draft shows six cards (five offers and the reserved one), no text spills (' + p.offers + '+' + p.reserved + ')');
    await side(e, 'the 6-card draft');
    await shot(e, 'draft6-' + w);
    // The tech tree at the Q1 close.
    const t = await env.touchGame();
    t.touch = true;
    await t.page.mobileViewport(w, h);
    await importTreeBackup(env, t, 'seed=9', 20000);
    await t.waitScreen('tree');
    await side(t, 'the tech tree');
    await shot(t, 'tree-' + w);
  }
};
flows['phone-check'].timeout = 480000;

// ---------- release 17.1: the start screen (design/start-screen.md) ----------
// The start screen shows on every page load over the dimmed, paused board: Saved run (Continue), New run (a seed, blank
// for random), Last run (from History), Stats and History, the title block. Checked in Firefox.
// A History holding one finished game (seed 4021, Year 1: 48,210 raw of 63,900, 7 months met, 31 issues, 2,480 Follow
// Ups), made in Node from a real entry; the numbers are set so the panel can be checked.
function startHistoryText() {
  const E = require(path.join(ROOT, 'src/engine.js')), SV = require(path.join(ROOT, 'src/save.js')), H = require(path.join(ROOT, 'src/history.js'));
  const s = E.newRun(require(path.join(ROOT, 'src/config.js')), { seed: 4021 });
  const iso = '2026-03-01T12:00:00.000Z';
  const e = H.entry(s, { id: 'start-flow-last', build: SV.BUILD, seed: 4021, seedSource: 'chosen', custom: false, customOptions: [], startedAt: iso }, 'finished', iso);
  Object.assign(e.stats.delivery, { yearRaw: 48210, yearTarget: 63900, monthsMet: 7 });
  e.stats.issues = Object.assign({}, e.stats.issues, { count: 31 });
  e.stats.clicks = Object.assign({}, e.stats.clicks, { total: 2480 });
  const section = H.section([e]);
  if (!H.parse(section).ok) throw new Error('startHistoryText: the entry does not parse');
  return JSON.stringify(section);
}
// What the start screen shows, read from its hooks.
function pageStart() {
  const q = (h) => document.querySelector('[data-test="' + h + '"]');
  const t = (h) => { const e = q(h); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; };
  const sheet = q('start-sheet'), r = sheet ? sheet.getBoundingClientRect() : null;
  const prim = document.querySelector('#start [data-test-primary]');
  const map = Array.from(document.querySelectorAll('[data-test="start-map"] .mp, [data-test="start-map"] .mpf'));
  const anims = map.flatMap((e) => e.getAnimations());
  return { intro: document.getElementById('start').dataset.intro, shown: pageStartStateInline(),
    saved: t('start-saved-label'), meta: t('start-saved-meta'), cont: !!q('start-continue'), primary: prim && prim.getAttribute('data-test'),
    newrunGhost: !!(q('start-newrun') && q('start-newrun').classList.contains('ghost')), focus: document.activeElement && document.activeElement.getAttribute('data-test'),
    seed: q('start-seed') ? q('start-seed').value : null, seedLabel: q('start-seed') ? !!document.querySelector('label[for="' + q('start-seed').id + '"]') : false,
    seedError: t('start-seed-error'), lastEmpty: t('start-last-empty'), stamp: t('start-last-stamp'),
    stampColor: q('start-last-stamp') ? getComputedStyle(q('start-last-stamp')).color : null,
    raw: t('start-last-raw'), goal: t('start-last-goal'), months: t('start-last-months'), issues: t('start-last-issues'), followUps: t('start-last-followups'),
    playSeed: !!q('start-play-seed'), release: t('start-release'), relWant: String(window.IDLEPM_RELEASE), statsOff: q('start-stats') ? q('start-stats').disabled : null,
    sheet: r ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } : null, vw: innerWidth, vh: innerHeight,
    // Never scrolls: the page is locked while it shows (html overflow hidden, at the top) and the sheet's content fits it
    // (the phone's column may scroll inside the sheet only when the screen is shorter than it).
    scroll: getComputedStyle(document.documentElement).overflowY !== 'hidden' || scrollY !== 0 ||
      (q('start-sheet') && q('start-sheet').querySelector('.st-content').scrollHeight > q('start-sheet').querySelector('.st-content').clientHeight + 1),
    mapPaths: map.length, mapRunning: anims.length > 0 && anims.every((a) => a.playState === 'running'), mapPaused: anims.length > 0 && anims.every((a) => a.playState === 'paused'),
    loaded: !!window.idlePMState, saveKey: !!localStorage.getItem('idlepm:run'), boardDrawn: document.querySelectorAll('#app .fr').length > 0,
    boardInert: document.getElementById('app').inert, dialog: document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen'),
    // 17.1b: the focused button's ring (outline style, width, colour), the backup buttons (none here since 17.1b), and on a
    // phone the gaps between the blocks and the room left under the title block.
    // 17.1c: the glowing primary's ring is its ::after, a band cut to the button's chamfer: "chamfer +<px wider> <colour>".
    ring: (() => {
      const a = document.activeElement; if (!a || !a.closest('#start')) return null;
      const cs = getComputedStyle(a), af = getComputedStyle(a, '::after');
      if (af.display !== 'none' && af.content !== 'none' && /evenodd/.test(af.clipPath)) {
        return (cs.outlineStyle === 'none' ? '' : 'outline+') + 'chamfer +' + Math.round(parseFloat(af.width) - a.getBoundingClientRect().width) + ' ' + af.backgroundColor;
      }
      return cs.outlineStyle === 'none' ? 'none' : cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + cs.outlineColor;
    })(),
    importBtn: !!q('start-import'),
    backups: Array.from(document.querySelectorAll('#start button')).filter((b) => /Export backup|Import backup/.test(b.textContent)).length,
    gaps: (() => {
      const c = document.querySelector('.st-phone .st-content'); if (!c) return null;
      const els = ['.st-head', '[data-test="start-saved"]', '[data-test="start-new"]', '[data-test="start-last"]', '.st-row', '.st-tb'].map((x) => c.querySelector(x));
      if (els.some((e) => !e)) return null;
      const g = []; for (let i = 1; i < els.length; i++) g.push(Math.round(els[i].offsetTop - (els[i - 1].offsetTop + els[i - 1].offsetHeight)));
      const tb = els[els.length - 1];
      return { between: g, below: Math.round(Math.max(c.clientHeight, c.scrollHeight) - (tb.offsetTop + tb.offsetHeight)), scrolls: c.scrollHeight > c.clientHeight + 1 };
    })() };
  function pageStartStateInline() { const el = document.getElementById('start'); return !!el && !el.hidden && !el.classList.contains('st-off'); }
}
const startColor = (g, token) => g.run((v) => { const d = document.createElement('i'); d.style.color = 'var(' + v + ')'; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; }, token);
// Type into the seed field (as new-run does: headless typing can fail without focus; then the value is set by script).
async function startTypeSeed(env, g, text) {
  await g.click('start-seed');
  await g.run(() => document.querySelector('[data-test="start-seed"]').select());
  await g.page.type(text);
  const typed = await g.run(() => document.querySelector('[data-test="start-seed"]').value);
  if (typed !== text) {
    if (env.browser.hasFocus) env.check(false, 'typing into the start screen\'s seed field gave "' + typed + '"');
    env.hand('typing a seed into the start screen (headless typing gave "' + typed + '"; value set by script instead)');
    await g.run((v) => { const i = document.querySelector('[data-test="start-seed"]'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }, text);
  }
}
async function startShot(env, g, name, opts) {
  if (!env.shots) return;
  const dir = path.join(ROOT, 'screenshots'); fs.mkdirSync(dir, { recursive: true });
  const f = env.shotPrefix + '-' + name + '.png';
  await g.page.screenshot(path.join(dir, f), opts);
  env.note('saved ' + f);
}

// First visit: nothing saved, no History. The intro plays and ends by itself (focus on New run); the sheet is 1120 x 740
// at 1440 x 900, centred, and on a phone the screen less 12px each side; nothing scrolls.
flows['start-first'] = async function (env) {
  const g = await env.game();
  await g.page.viewport(1440, 900);
  await g.goto('', { intro: true });
  await g.waitFor(() => document.getElementById('start').dataset.intro === 'running', [], 5000, 'the intro running');
  await sleep(450);
  await startShot(env, g, 'desktop-unroll', { midAnimation: true });
  await g.waitFor(() => document.getElementById('start').dataset.intro === 'done', [], 6000, 'the intro ended by itself');
  let s = await g.run(pageStart);
  env.check(s.shown && !s.loaded && !s.saveKey, 'the start screen waits: no run loaded and nothing saved (' + JSON.stringify({ loaded: s.loaded, saved: s.saveKey }) + ')');
  env.check(s.boardDrawn && s.boardInert && !s.dialog, 'the board is drawn behind it and cannot be used; no popup');
  env.check(s.saved === 'No saved run' && !s.cont, 'Saved run: "No saved run", no Continue (' + s.saved + ')');
  env.check(s.primary === 'start-newrun' && !s.newrunGhost && s.focus === 'start-newrun', 'New run is the glowing primary and has focus after the intro (' + s.primary + ', focus ' + s.focus + ')');
  env.check(s.ring === 'none', '17.1b: no focus ring on it without keyboard use (' + s.ring + ')');
  env.check(s.importBtn && s.backups === 1, '17.1c: with nothing saved, Import backup is on the start screen (and no Export backup)');
  env.check(s.seed === '' && s.seedLabel, 'the seed field is blank (random) and labelled');
  env.check(s.lastEmpty === 'No finished runs yet' && s.stamp === null && s.raw === null && !s.playSeed, 'Last run: "No finished runs yet", no numbers');
  env.check(s.release === s.relWant && /^\d+\.\d+$/.test(s.release), 'the title block shows the release ' + s.release);
  env.check(s.statsOff === true, 'Stats is off with no run and no History');
  env.check(s.sheet.w === 1120 && s.sheet.h === 740 && s.sheet.x === 160 && s.sheet.y === 80 && !s.scroll, 'desktop: the sheet is 1120 x 740, centred, nothing scrolls (' + JSON.stringify(s.sheet) + ')');
  env.check(s.mapPaths === 142 && s.mapRunning, 'the plant map (142 lines and marks) is running');
  await startShot(env, g, 'desktop-nothing-saved');
  if (env.shots) {
    // 17.1b: the map at 17 s into its loop (seeked, then let run on): the first neighbourhood fully drawn, its two
    // cul-de-sacs (left, by the route line; right, behind the Saved run panel) drawn as on the boards.
    await g.run(() => document.querySelectorAll('[data-test="start-map"] .mp, [data-test="start-map"] .mpf').forEach((e) => e.getAnimations().forEach((a) => { a.pause(); a.currentTime = 17000; })));
    await startShot(env, g, 'desktop-map-culdesac', { midAnimation: true });
    await g.run(() => document.querySelectorAll('[data-test="start-map"] .mp, [data-test="start-map"] .mpf').forEach((e) => e.getAnimations().forEach((a) => a.play())));
  }
  await g.page.key('ArrowDown');
  const ringKey = (await g.run(pageStart)).ring, brandLight = await startColor(g, '--brand-light');
  env.check(ringKey === 'chamfer +10 ' + brandLight, '17.1c: a key press shows the brand-light ring on New run, cut to its chamfer, 3px out and 2px wide (' + ringKey + ')');
  // A smaller window: the sheet scales down to fit, never scrolls.
  await g.page.viewport(1024, 640);
  await sleep(300);
  s = await g.run(pageStart);
  env.check(s.sheet.w < 1120 && s.sheet.w <= 1024 - 24 && s.sheet.h <= 640 - 24 && Math.abs(s.sheet.w / s.sheet.h - 1120 / 740) < 0.01 && !s.scroll, 'at 1024 x 640 the sheet scales down to fit (' + JSON.stringify(s.sheet) + ')');
  // Phone: full width less 24px, full height less 24px. (A click beside the sheet first: pointer use, so no focus ring.)
  await g.page.click(4, 4);
  await g.page.mobileViewport(390, 844);
  await sleep(400);
  s = await g.run(pageStart);
  env.check(s.sheet.x === 12 && s.sheet.y === 12 && s.sheet.w === 366 && s.sheet.h === 820 && !s.scroll, 'phone: the sheet is the screen less 12px each side (' + JSON.stringify(s.sheet) + ')');
  env.check(s.saved === 'No saved run' && s.primary === 'start-newrun' && s.lastEmpty === 'No finished runs yet' && s.importBtn && s.ring === 'none', 'phone: the same panels, Import backup, no focus ring');
  // 17.1b: no empty band: the spare height is shared between the blocks, nothing is left under the title block but the
  // sheet's margin, at 390 x 844 and on the shorter phones (where the column may scroll a little instead).
  const band = (x) => x && Math.max.apply(null, x.between) <= 60 && x.below <= 20;
  env.check(band(s.gaps), 'phone 390 x 844, nothing saved: no empty band (gaps ' + JSON.stringify(s.gaps) + ')');
  await startShot(env, g, 'phone-nothing-saved');
  for (const [w, h] of [[375, 667], [320, 640]]) {
    await g.page.mobileViewport(w, h);
    await sleep(400);
    const p = await g.run(pageStart);
    env.check(band(p.gaps) && p.sheet.w === w - 24 && p.sheet.h === h - 24, 'phone ' + w + ' x ' + h + ', nothing saved: no empty band (gaps ' + JSON.stringify(p.gaps) + ')');
  }
  // 17.1c: the keyboard ring on the phone: a fresh load at 390 x 844, the intro skipped with Enter.
  await g.page.mobileViewport(390, 844);
  await g.page.reload();
  await g.waitFor(() => document.getElementById('start').dataset.intro === 'running', [], 5000, 'the intro running (phone)');
  await sleep(400);
  await g.page.key('Enter');
  await g.waitFor(() => document.getElementById('start').dataset.intro === 'done', [], 3000, 'the intro skipped (phone)');
  s = await g.run(pageStart);
  env.check(s.focus === 'start-newrun' && s.ring === 'chamfer +10 ' + brandLight && !s.loaded, 'phone: skipped with a key, New run has the chamfered brand-light ring (' + s.ring + ')');
  await startShot(env, g, 'phone-focus-ring');
};

// Continue a save: the panel reads the real save (month, week, year, seed, Paused), Continue glows and has focus, and
// Continue brings the run back exactly. The map pauses once the screen is hidden. With a finished game in History.
flows['start-continue'] = async function (env) {
  const g = await env.game();
  await g.page.viewport(1440, 900);
  await g.goto('seed=4', { stay: true });
  await g.run((t) => localStorage.setItem('idlepm:history', t), startHistoryText());
  await g.page.reload();
  await g.waitStart();
  await g.press('start-newrun'); await g.pickLength(0);
  await g.waitScreen('opening');
  await g.choose('opening-pick', 0, 'opening-take');
  await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await g.click('main-action');
  await sleep(800);
  await g.click('pause');
  const fp = await g.run(pageFingerprint);
  await g.page.reload();
  await g.waitStart();
  let s = await g.run(pageStart);
  env.check(!s.loaded && s.saveKey, 'after a reload the start screen waits; the run is saved, not loaded');
  env.check(s.saved === 'January · Week 1' && /^Year 1 · Seed 4 · Paused$/.test(s.meta), 'Saved run reads the save: "' + s.saved + '", "' + s.meta + '"');
  env.check(s.primary === 'start-continue' && s.focus === 'start-continue' && s.newrunGhost && s.ring === 'none', 'Continue is the glowing primary with focus (no ring after a click); New run is plain');
  env.check(s.seed === '', '17.1b: the seed field is empty with a saved run (not the saved seed): "' + s.seed + '"');
  env.check(!s.importBtn && s.backups === 0, '17.1c: with a save, no Import (or Export) backup on the start screen: they are in Menu > Run and backup');
  env.check(s.stamp === 'MISSED BY 15,690' && s.stampColor === await startColor(g, '--warn'), 'Last run stamp: MISSED BY 15,690 in the warn colour');
  env.check(s.raw === '48,210' && s.goal === '63,900' && s.months === '7 / 12' && s.issues === '31' && s.followUps === '2,480' && s.playSeed,
    'Last run: 48,210 of 63,900 raw, 7 / 12 months met, 31 issues, 2,480 Follow Ups, Play this seed (' + [s.raw, s.goal, s.months, s.issues, s.followUps].join(', ') + ')');
  env.check(s.statsOff === false, 'Stats is on');
  await startShot(env, g, 'desktop-saved');
  await g.page.mobileViewport(390, 844);
  await sleep(400);
  s = await g.run(pageStart);
  env.check(s.sheet.w === 366 && s.sheet.h === 820 && s.saved === 'January · Week 1' && s.primary === 'start-continue' && s.stamp === 'MISSED BY 15,690', 'phone: the same run, Continue and the full stamp');
  env.check(s.seed === '' && s.gaps && !s.gaps.scrolls && Math.max.apply(null, s.gaps.between) <= 60, 'phone: an empty seed field, and everything fits 390 x 844 (gaps ' + JSON.stringify(s.gaps) + ')');
  await startShot(env, g, 'phone-saved');
  await g.page.viewport(1440, 900);
  await sleep(300);
  await g.click('start-continue');
  await g.waitNoScreen();
  const d = firstDiff(fp, await g.run(pageFingerprint));
  env.check(!d, 'Continue restores the paused run exactly' + (d ? ': ' + d : ''));
  s = await g.run(pageStart);
  env.check(!s.shown && s.mapPaused && !s.boardInert, 'the start screen is hidden, its map paused, the board in use');
};

// New run with a blank seed (random) and with a typed seed; a seed out of range is refused with the New Run rule.
flows['start-newrun'] = async function (env) {
  const g = await env.game();
  await g.goto('', { stay: true });
  await g.press('start-newrun');
  await g.pickLength(0);
  await g.waitScreen('opening');
  const r = await g.run(() => ({ seed: window.idlePMState.seeds.arrivals, saved: JSON.parse(localStorage.getItem('idlepm:run') || 'null') }));
  env.check(Number.isInteger(r.seed) && r.seed >= 0 && r.saved && r.saved.run.seedSource === 'random', 'a blank seed starts a random run (seed ' + r.seed + ', saved as random)');
  const t = await env.game();
  await t.goto('', { stay: true });
  await startTypeSeed(env, t, '4294967296');
  await t.press('start-newrun');
  await t.waitFor(() => !!document.querySelector('[data-test="start-seed-error"]'), [], 3000, 'the seed error');
  let s = await t.run(pageStart);
  env.check(s.shown && !s.loaded && /4,?294,?967,?295/.test(s.seedError) && s.focus === 'start-seed', 'a seed past 4,294,967,295 is refused, no run started, focus on the field (' + s.seedError + ')');
  await startTypeSeed(env, t, '4294967295');
  await t.press('start-newrun'); await t.pickLength(1);
  await t.waitScreen('opening');
  env.check(await t.run(() => window.idlePMState.seeds.arrivals) === 4294967295, 'the largest seed starts its run');
  const u = await env.game();
  await u.goto('', { stay: true });
  await startTypeSeed(env, u, '777');
  await u.press('start-newrun'); await u.pickLength(5);
  await u.waitScreen('opening');
  env.check(await u.run(() => window.idlePMState.seeds.arrivals) === 777, 'a typed seed (777) starts that run');
  s = await u.run(pageStart);
  env.check(!s.shown, 'the start screen is gone');
};

// New run over a save asks first (the confirmation is New Run's); cancel goes back to the start screen with the seed kept
// and no intro; confirming starts the run, and the old one is Abandoned in History (the Last run panel after a reload).
flows['start-replace'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=600');
  await sleep(600);
  await g.page.reload();
  await g.waitStart();
  await startTypeSeed(env, g, '55');
  await g.press('start-newrun'); await g.pickLength(3);
  await g.waitScreen('confirm-new');
  let s = await g.run(pageStart);
  env.check(s.shown === false || s.boardInert, 'the confirmation opens over the start screen');
  await g.page.key('Escape');
  await g.waitScreen('pms'); await g.page.key('Escape');
  await g.waitScreen('lengths');
  env.check(await g.run(() => document.querySelector('[data-test="length-pick"][aria-checked="true"]').dataset.choice) === '3', 'cancel: back on the length cards, 3 years still selected');
  await g.page.key('Escape');
  await g.waitFor(() => document.getElementById('start').dataset.intro === 'done' && !document.querySelector('[data-test="dialog"]').hasAttribute('data-test-screen'), [], 3000, 'back on the start screen');
  s = await g.run(pageStart);
  env.check(s.shown && s.seed === '55' && s.intro === 'done' && !s.loaded, 'cancel: back on the start screen, the seed kept, no intro, nothing replaced');
  await g.press('start-newrun'); await g.pickLength(3);
  await g.waitScreen('confirm-new');
  await g.click('confirm-replace');
  await g.waitScreen('opening');
  env.check(await g.run(() => window.idlePMState.seeds.arrivals) === 55, 'confirmed: the new run has seed 55');
  await g.page.reload();
  await g.waitStart();
  s = await g.run(pageStart);
  env.check(s.stamp === 'ABANDONED' && s.cont, 'after a reload the replaced run is the Last run, stamped ABANDONED (' + s.stamp + ')');
};

// Play this seed: New Run opens with the Last run's seed; with no save it starts at once.
flows['start-play-seed'] = async function (env) {
  const g = await env.game();
  await g.goto('', { stay: true });
  await g.run((t) => localStorage.setItem('idlepm:history', t), startHistoryText());
  await g.page.reload();
  await g.waitStart();
  await g.press('start-play-seed');
  await g.waitScreen('lengths');
  env.check(/4021/.test(await g.text('popup-counter')), 'the length cards open with the Last run\'s seed (4021)');
  await g.pickLength(0);
  await g.waitScreen('opening');
  env.check(await g.run(() => window.idlePMState.seeds.arrivals) === 4021, 'Play this seed starts seed 4021');
};

// Skipping the intro: a click (on the button that will be there) or a key only skips; neither presses anything.
flows['start-skip'] = async function (env) {
  const g = await env.game();
  await g.page.viewport(1440, 900);
  await g.goto('', { intro: true });
  await g.waitFor(() => document.getElementById('start').dataset.intro === 'running', [], 5000, 'the intro running');
  await sleep(1300);
  const p = await g.run(() => { const r = document.querySelector('[data-test="start-newrun"]').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; });
  await g.page.click(p.x, p.y);
  await sleep(300);
  let s = await g.run(pageStart);
  env.check(s.intro === 'done' && s.shown && !s.loaded && !s.dialog, 'a click on New run during the intro only skips it: the finished sheet, no run started');
  env.check(s.focus === 'start-newrun', 'focus goes to the primary (' + s.focus + ')');
  await g.page.reload();
  await g.waitFor(() => document.getElementById('start').dataset.intro === 'running', [], 5000, 'the intro running again');
  await sleep(1500);
  await g.page.key('Enter');
  await sleep(300);
  s = await g.run(pageStart);
  env.check(s.intro === 'done' && !s.loaded && !s.dialog && s.focus === 'start-newrun', 'Enter during the intro only skips it (focus on New run, nothing started)');
  env.check(s.ring === 'chamfer +10 ' + await startColor(g, '--brand-light'), '17.1c: skipped with a key, the chamfered focus ring shows (' + s.ring + ')');
  await g.page.key('Enter');
  await g.waitScreen('lengths');
  env.check(true, 'after the intro, Enter on New Project opens the length cards');
};

// Stats and History open over the start screen and close back to it (focus on the button that opened them).
flows['start-popups'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=600');
  await sleep(600);
  await g.page.reload();
  await g.waitStart();
  await g.click('start-history');
  await g.waitScreen('history');
  let s = await g.run(pageStart);
  env.check(s.boardInert && s.dialog === 'history', 'History opens over the start screen');
  await g.click('dialog-close');
  await g.waitFor(() => !document.querySelector('[data-test="dialog"]').hasAttribute('data-test-screen'), [], 3000, 'History closed');
  s = await g.run(pageStart);
  env.check(s.shown && s.intro === 'done' && s.focus === 'start-history' && !s.loaded, 'closing History returns to the start screen (focus on History, no intro)');
  await g.click('start-stats');
  await g.waitScreen('stats');
  await g.page.key('Escape');
  await g.waitFor(() => !document.querySelector('[data-test="dialog"]').hasAttribute('data-test-screen'), [], 3000, 'Stats closed');
  s = await g.run(pageStart);
  env.check(s.shown && s.focus === 'start-stats' && !s.loaded, 'Stats (the saved run\'s) opens and Escape returns to the start screen');
  await g.click('start-continue');
  await g.waitNoScreen();
  env.check((await g.status()).loaded, 'Continue still works after them');
};

// Menu > Start screen: back to the start screen without a reload, the game paused behind it; Continue (or Escape) resumes.
flows['start-menu'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=600');
  await sleep(600);
  const before = await g.run(() => performance.getEntriesByType('navigation').length + ':' + performance.timeOrigin);
  await g.click('menu-button');
  await g.waitScreen('menu');
  await g.click('menu-start');
  await g.waitStart();
  let s = await g.run(pageStart);
  const st = await g.status();
  env.check(s.shown && !s.dialog && st.paused && st.phase === 'running', 'Menu > Start screen: the start screen, the week paused behind it');
  env.check(await g.run(() => performance.getEntriesByType('navigation').length + ':' + performance.timeOrigin) === before, 'without a reload');
  env.check(s.saved === 'January · Week 1' && /Seed 4/.test(s.meta) && s.primary === 'start-continue' && s.mapRunning, 'it shows the run in play, Continue glowing, the map running');
  env.check(s.seed === '', '17.1b: the seed field is empty (' + JSON.stringify(s.seed) + ')');
  const t0 = (await g.status()).simMs;
  await sleep(800);
  env.check((await g.status()).simMs === t0, 'no time passes while it shows');
  await g.click('start-continue');
  await g.waitNoScreen();
  await sleep(500);
  env.check(!(await g.status()).paused && (await g.status()).simMs > t0, 'Continue goes back to the game, running again');
  await g.click('menu-button');
  await g.waitScreen('menu');
  await g.click('menu-start');
  await g.waitStart();
  await g.page.key('Escape');
  await g.waitNoScreen();
  s = await g.run(pageStart);
  env.check(!s.shown && s.mapPaused && !(await g.status()).paused, 'Escape does the same; the map pauses while hidden');
};

// 18.0 step 6b: the start screen's Menu button opens the game's own Menu with no run open. Opening and closing it changes
// nothing; Import backup works from it with nothing saved and over a saved run (which it asks about first).
function pageStartMenu() {
  const q = (h) => document.querySelector('[data-test="' + h + '"]'), off = (h) => (q(h) ? q(h).disabled : null);
  return { save: localStorage.getItem('idlepm:run'), lock: localStorage.getItem('idlepm:lock'), hist: localStorage.getItem('idlepm:history'), loaded: !!window.idlePMState, dialog: q('dialog').getAttribute('data-test-screen'),
    shown: !document.getElementById('start').hidden && !document.getElementById('start').classList.contains('st-off'), focus: document.activeElement && document.activeElement.getAttribute('data-test'),
    year: off('year-results-toggle'), run: off('run-panel-toggle'), settings: off('settings-panel-toggle'), stats: off('menu-stats'), exp: off('run-export'), imp: off('run-import'), startBtn: !!q('menu-start'),
    text: q('run-saved') ? q('run-saved').textContent : null, error: q('menu-error') ? q('menu-error').textContent : null };
}
function pageStartFit() {
  const c = document.querySelector('.st-phone .st-content'), out = [], box = c.getBoundingClientRect();
  c.querySelectorAll('.st-row > button, [data-test="start-menu-button"], .st-panel button, .st-hint, .st-meta, .st-tag, .st-panel h2').forEach((e) => {
    const r = e.getBoundingClientRect(), rg = document.createRange(); rg.selectNodeContents(e);
    if (r.left < box.left || r.right > box.right) out.push(e.textContent.slice(0, 20) + ' past the sheet');
    Array.from(rg.getClientRects()).forEach((t) => { if (t.left < r.left - 1 || t.right > r.right + 1) out.push(e.textContent.slice(0, 20) + ' cut'); });
    if (e.closest('.st-row') && parseFloat(getComputedStyle(e).fontSize) < 13) out.push('row text shrunk');
  });
  // Seen on opening, nothing scrolled: the Menu button is whole, at least 44px, on the sheet number's line, over nothing.
  const R = (e) => e.getBoundingClientRect(), hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const menu = document.querySelector('[data-test="start-menu-button"]'), m = R(menu), no = R(c.querySelector('.st-sheetno'));
  const at = document.elementFromPoint(m.left + m.width / 2, m.top + m.height / 2);
  if (c.scrollTop !== 0 || m.top < box.top || m.bottom > box.bottom || m.right > innerWidth || m.bottom > innerHeight) out.push('Menu out of sight');
  if (at !== menu || m.height < 44 || m.width < 44 || Math.abs((m.top + m.bottom) / 2 - (no.top + no.bottom) / 2) > 2 || hit(m, no)) out.push('Menu misplaced');
  // The tagline's text clears the lettering above it and the milestone circles below it.
  const rg = document.createRange(); rg.selectNodeContents(c.querySelector('.st-tag'));
  const tag = rg.getBoundingClientRect(), stn = Math.min(...Array.from(c.querySelectorAll('.st-stn circle'), (e) => R(e).top)), art = R(c.querySelector('.st-art'));
  const room = [Math.round(10 * (tag.top - (art.top + 152 * art.width / 366))) / 10, Math.round(10 * (stn - tag.bottom)) / 10];
  // The column scrolls by hand to its end: the whole Last run panel, the buttons and the title block come into sight.
  const last = c.querySelector('[data-test="start-last"]'), cs = getComputedStyle(c).overflowY;
  c.scrollTop = 1e6;
  const seen = (e) => R(e).top >= box.top - 0.5 && R(e).bottom <= Math.min(box.bottom, innerHeight) + 0.5;
  const end = [last].concat(Array.from(last.querySelectorAll('*')), Array.from(c.querySelectorAll('.st-row > button, .st-tb'))).every(seen) && (cs === 'auto' || cs === 'scroll');
  c.scrollTop = 0;
  return { room, end, bad: out, row: Array.from(document.querySelectorAll('.st-row > button'), (b) => b.textContent), wide: c.scrollWidth > c.clientWidth + 1, scrolls: c.scrollHeight > c.clientHeight + 1 };
}
flows['start-menu-import'] = async function (env) {
  const saved = [], b = abilityBackupFile(require('os').tmpdir(), { own: ['night-shift'], equip: ['night-shift'] }), want = JSON.parse(fs.readFileSync(b.file, 'utf8'));
  const closed = (g) => g.waitFor(() => !document.querySelector('[data-test="dialog"]').hasAttribute('data-test-screen'), [], 3000, 'the popup closed');
  const open = async (g) => { await (g.touch ? g.tap('start-menu-button') : g.click('start-menu-button')); await g.waitScreen('menu'); };
  const same = (a, z) => a.save === z.save && a.hist === z.hist && !z.loaded;
  // Nothing saved.
  let g = await env.game();
  await g.goto('', { stay: true });
  const at0 = await g.run(pageStartMenu);
  await open(g);
  let m = await g.run(pageStartMenu);
  env.check(m.year && m.settings && m.run === false && m.stats && m.exp && m.imp === false && !m.startBtn && /No saved run/.test(m.text), 'nothing saved: Run and backup with Import on; Year results, Settings, Stats and Export off');
  await abShot(env, g, saved, 'desktop-start-menu-nothing');
  await g.page.key('Escape'); await closed(g);
  m = await g.run(pageStartMenu);
  env.check(m.shown && m.focus === 'start-menu-button' && same(at0, m) && m.save === null, 'Escape returns to the start screen, focus on Menu, still nothing saved');
  await open(g);
  const bad = path.join(path.dirname(b.file), 'idlepm-not-a-backup.json'); fs.writeFileSync(bad, '{"x":1}');
  await g.page.setFiles('[data-test="import-file"]', bad);
  await g.waitFor(() => !!document.querySelector('[data-test="menu-error"]'), [], 5000, 'the import error');
  fs.unlinkSync(bad);
  m = await g.run(pageStartMenu);
  env.check(m.dialog === 'menu' && /Import failed/.test(m.error) && same(at0, m), 'a file that is no backup: the Menu says so, nothing changes');
  await g.page.setFiles('[data-test="import-file"]', b.file);
  await g.waitFor(() => !!window.idlePMState, [], 5000, 'the backup loaded');
  const L = await g.run(() => ({ week: window.idlePMState.week, bank: window.idlePMState.bonusBank, shown: !document.getElementById('start').classList.contains('st-off'), saved: !!localStorage.getItem('idlepm:run') }));
  env.check(L.week === want.state.week && L.bank === want.state.bonusBank && !L.shown && L.saved, 'nothing saved: the import goes straight to the backup\'s game (week ' + L.week + ')');
  // Over a saved run.
  g = await env.game();
  await g.startWeek1('seed=4&week=600'); await sleep(600);
  await g.page.reload(); await g.waitStart();
  const at1 = await g.run(pageStartMenu);
  await open(g);
  m = await g.run(pageStartMenu);
  env.check(m.year && m.settings && m.stats === false && m.exp === false && m.imp === false && /January.*seed 4/.test(m.text), 'a saved run: Stats, Export and Import on, the saved run named (' + m.text + ')');
  await abShot(env, g, saved, 'desktop-start-menu-saved');
  await sleep(2500);
  await g.click('menu-stats'); await g.waitScreen('stats'); await g.click('dialog-close'); await closed(g);
  await open(g); await g.click('menu-close'); await closed(g);
  m = await g.run(pageStartMenu);
  env.check(m.shown && m.focus === 'start-menu-button' && same(at1, m), 'open and close (and Stats from it): the save is byte for byte the same, no run started, focus on Menu');
  await open(g);
  await g.page.setFiles('[data-test="import-file"]', b.file);
  await g.waitScreen('confirm-import');
  m = await g.run(pageStartMenu);
  env.check(same(at1, m), 'it asks before replacing the saved run');
  await abShot(env, g, saved, 'desktop-start-menu-confirm');
  await g.click('confirm-cancel'); await g.waitScreen('menu');
  env.check(same(at1, await g.run(pageStartMenu)), 'Cancel goes back to the Menu, nothing changed');
  await g.page.setFiles('[data-test="import-file"]', b.file);
  await g.waitScreen('confirm-import'); await g.click('confirm-replace');
  await g.waitFor(() => !!window.idlePMState, [], 5000, 'the backup loaded');
  env.check(await g.run((w) => window.idlePMState.week === w && document.getElementById('start').classList.contains('st-off'), want.state.week), 'Replace loads the backup\'s game');
  // From the Menu of a run in play: Start screen > Menu is the whole Menu; Back, then Continue.
  await g.page.reload(); await g.waitStart(); await g.click('start-continue'); await g.waitFor(() => !!window.idlePMState, [], 5000, 'continued');
  await g.waitNoScreen();
  await g.click('menu-button'); await g.waitScreen('menu'); await g.click('menu-start'); await g.waitStart();
  await open(g);
  m = await g.run(pageStartMenu);
  env.check(m.year === false && m.settings === false && !m.startBtn, 'with a run open behind the start screen, every tab works');
  await g.click('menu-close'); await closed(g);
  env.check((await g.run(pageStartMenu)).shown, 'Back returns to the start screen');
  // The phone, with a saved run and a finished one: Menu at the top, every button and text whole; no scrolling at 390 x 844.
  g = await env.touchGame(); g.touch = true;
  await g.page.mobileViewport(390, 844);
  await g.goto('', { stay: true });
  await g.run((t) => localStorage.setItem('idlepm:history', t), startHistoryText());
  await g.page.reload(); await g.waitStart();
  await g.tap('start-newrun'); await g.pickLength(0); await g.waitScreen('opening'); await g.tap('opening-pick', 0, 'dialog'); await g.tap('opening-take');
  await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'ready');
  await g.page.reload(); await g.waitStart();
  for (const [w, h] of [[320, 640], [375, 667], [390, 844], [412, 915]]) {
    await g.page.mobileViewport(w, h); await sleep(400);
    await abShot(env, g, saved, 'phone' + w + '-start');
    const f = await g.run(pageStartFit);
    env.check(!f.bad.length && !f.wide && f.row.join() === 'Stats,History,Achievements' && f.end && f.room[0] >= 3 && f.room[1] >= 3 && (w < 390 || !f.scrolls), w + ' x ' + h + ': Menu in sight, the tagline has room, Last run whole at the end of the scroll, nothing cut or shrunk' + (w < 390 ? '' : ', no scrolling') + ' ' + JSON.stringify(f));
    if (f.scrolls) {
      await g.run(() => { document.querySelector('.st-phone .st-content').scrollTop = 1e6; }); await abShot(env, g, saved, 'phone' + w + '-start-end');
      await g.run(() => { document.querySelector('.st-phone .st-content').scrollTop = 0; });
    }
    await open(g); await sleep(300);
    const wide = await g.run(() => window.IdlePM.viewport.measure().wide.filter((x) => !/st-roll/.test(x))); // the start screen's paper roll behind it is clipped
    env.check(!wide.length, w + ': the Menu fits (' + wide.join() + ')');
    await abShot(env, g, saved, 'phone' + w + '-start-menu');
    await g.tap('menu-close'); await closed(g);
  }
  if (saved.length) env.note('saved ' + saved.length + ': ' + saved.join(', '));
};
flows['start-menu-import'].timeout = 150000;

// 18.0 step 6: two backups made with Release 17.1 with an issue open (ArtBoards/test-saves, git-ignored: skipped without
// them) import and are answered; then the hand check that puts the stats' covered and odd counts above 0.
flows['issues-old-saves'] = async function (env) {
  const saved = [], dir = path.join(ROOT, 'ArtBoards/test-saves');
  let g = null;
  for (const [file, title, card, at, word] of [['17.1-open-issue-job.json', 'Right-of-way conflict', 'issue-safe', 'design', 'FILED'], ['17.1-open-issue-sent-back.json', 'City requests more drawings', 'issue-risky', 'design', 'DENIED']]) {
    if (!fs.existsSync(path.join(dir, file))) { env.note('no ' + file + ' here: skipped'); continue; }
    g = await env.game();
    await g.goto('seed=9'); await g.waitScreen('opening'); await g.choose('opening-pick', 0, 'opening-take'); await g.waitNoScreen();
    await g.click('menu-button'); await g.waitScreen('menu'); await g.click('run-panel-toggle');
    await g.page.setFiles('[data-test="import-file"]', path.join(dir, file));
    await g.waitScreen('confirm-import'); await g.click('confirm-replace');
    await g.waitScreen('issue');
    const i = await g.run(() => ({ title: window.idlePMState.issue.title, job: window.idlePMState.issue.jobId, text: document.querySelector('[data-test="dialog"]').textContent }));
    env.check(i.title === title && i.text.indexOf(title) >= 0 && i.text.indexOf(i.job) >= 0, file + ': the open issue shows: ' + i.title + ' on ' + i.job);
    await abShot(env, g, saved, file.replace('.json', '-popup'));
    await g.click(card, 0, 'dialog'); await g.click('issue-confirm');
    await g.waitScreen('issue-result'); await sleep(900);
    const r = await g.run((job) => { const s = window.idlePMState, x = s.issueLog[s.issueLog.length - 1]; return { open: !!s.issue, title: x.title, at: s.jobs.find((j) => j.id === job).stage, text: document.querySelector('[data-test="dialog"]').textContent }; }, i.job);
    env.check(!r.open && r.title === title && r.at === at && r.text.indexOf(word) >= 0, file + ': answered (' + word + '), the Job is in ' + r.at);
    await abShot(env, g, saved, file.replace('.json', '-result'));
    await g.click('issue-result-continue');
  }
  g = await env.game();
  await g.goto('seed=8&week=40&issue=fun-coffee-machine,cons-crew-no-show&offer=crew-on-standby');
  await g.waitScreen('opening'); await g.choose('opening-pick', 0, 'opening-take');
  await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'ready');
  const seen = [];
  for (let w = 0; w < 5 && seen.length < 2; w++) {
    await g.click(w ? 'report-start' : 'main-action'); await g.speed('fast');
    await g.waitFor(() => window.idlePMState.issue || window.idlePMState.phase === 'draft', [], 40000, 'an issue or the week\'s end');
    if (await g.run(() => !!window.idlePMState.issue)) {
      await g.waitScreen('issue');
      seen.push(await g.run(() => window.idlePMState.issue.templateId + (window.idlePMState.issue.covered ? ' covered' : '')));
      if (seen.length === 2) await abShot(env, g, saved, 'covered-popup');
      await g.click(seen.length === 2 ? 'issue-covered' : 'issue-safe', 0, 'dialog'); await g.click('issue-confirm');
      if (seen.length === 2) { // the check itself: a stamp too big for its card is found, the real one fits
        await g.waitScreen('issue-result');
        const big = (px) => g.run((px) => { document.querySelector('[data-test="dialog"] .istamp').style.paddingBottom = px; }, px);
        await big('90px'); const over = (await g.run(pageIssueCards)).problems; await big(''); const real = (await g.run(pageIssueCards)).problems;
        env.check(over.some((x) => /overflows/.test(x)) && !real.length, 'a stamp too big for its card is found, the real one fits: ' + JSON.stringify([over, real]));
      }
      await g.skipResult();
      if (seen.length === 2) break;
      await g.waitFor(() => window.idlePMState.phase === 'draft', [], 40000, 'the week\'s end');
    }
    await g.waitScreen('draft');
    const at = await g.run(() => Math.max(0, window.idlePMState.draft.offered.findIndex((c) => c.familyId === 'construction-standby')));
    await g.choose('draft-pick', at, 'draft-take'); await g.waitScreen('week-ready');
  }
  env.check(seen.join() === 'fun-coffee-machine,cons-crew-no-show covered', 'a fun issue, then a covered one: ' + seen.join());
  await openStats(g); await g.waitScreen('stats'); await g.click('stats-tab-issues'); await sleep(200);
  const t = await g.run(() => document.querySelector('[data-test="dialog"]').textContent.replace(/\s+/g, ' '));
  const m = /Covered[^0-9]{0,40}(\d+)/i.exec(t), o = /Odd issues seen ?(\d+) of 25/.exec(t);
  env.check(m && m[1] === '1' && o && o[1] === '1', 'Stats, Issues: one covered, one odd issue (' + (m && m[0]) + ' / ' + (o && o[0]) + ')');
  await abShot(env, g, saved, 'stats-covered-odd');
  if (saved.length) env.note('saved ' + saved.length + ': ' + saved.join(', '));
};
// ---------- Build 20: a press counts when it lands (design/jobs.md, section 8) ----------
// The mouse, at 1440 x 1200: a click is one Follow Up, counted while the button is still down; what happens after (let go
// beside the tile, let go late) adds nothing; a queued tile's grip still drags.
function pageTilePoint(stage, fx) {
  const b = Array.from(document.querySelectorAll('[data-test="stage-' + stage + '"] [data-test="job-follow"]')).find((e) => e.offsetParent);
  if (!b) return null;
  const r = b.getBoundingClientRect();
  return { x: Math.round(r.left + r.width * (fx || 0.5)), y: Math.round(r.top + r.height / 2), id: b.closest('[data-test="job"]').getAttribute('data-job') };
}
const pageQueueIds = (stage) => window.IdlePM.engine.queueOrder(window.idlePMState, stage).filter((j) => window.IdlePM.engine.activeCount(j) === 0).map((j) => j.id);
flows['press-counts'] = async function (env) {
  const g = await env.game();
  await g.page.viewport(1440, 1200); // two queued tiles in sight, to drag one
  await g.startWeek1('seed=4&week=6000&issueChance=0');
  const count = () => g.run(inputCount), mouse = () => g.run(() => window.idlePMState.stats.input.mouse);
  const t = await g.waitFor(pageTilePoint, ['ce'], 15000, 'an active Capacity Engineering tile');
  let n = await count();
  const step = async (want, what) => { await sleep(120); const now = await count(); env.check(now === n + want, what + ' (' + n + ' -> ' + now + ')'); n = now; };
  const m0 = await mouse();
  await g.page.click(t.x, t.y); await step(1, 'a normal click counts once');
  env.check(await mouse() === m0 + 1, 'as a mouse Follow Up, not a keyboard one');
  await g.page.down(t.x, t.y); await step(1, 'a press counts while the button is still down');
  await sleep(1000);
  await g.page.up(); await step(0, 'letting go a second later adds nothing');
  await g.page.down(t.x, t.y); await step(1, 'a second press counts');
  await g.page.move(t.x, t.y - 300); await g.page.up(); await step(0, 'let go beside the tile: still that one');
  await g.page.doubleClick(t.x, t.y); await step(2, 'a double click counts twice');
  await g.page.tripleClick(t.x, t.y); await step(3, 'three quick clicks count three times');
  await g.run((id) => document.querySelector('[data-test="job"][data-job="' + id + '"] [data-test="job-follow"]').click(), t.id);
  await step(1, 'a click without a press (a key, a screen reader) counts once');
  // A queued tile still drags by its grip, and that is no Follow Up.
  await g.click('pause');
  await g.waitFor(() => window.idlePMState.paused, [], 3000, 'paused');
  const q = await g.run(pageQueueIds, 'ce');
  env.check(q.length >= 2, 'two Jobs wait in Capacity Engineering (' + q.join(' ') + ')');
  await dragTo(g, await g.run(pageGripPoint, 'ce', q[1]), await g.run(pageItemPoint, 'ce', q[0], 0.2));
  await g.page.up(); await sleep(150);
  const q2 = await g.run(pageQueueIds, 'ce');
  env.check(q2[0] === q[1] && q2[1] === q[0], 'a queued tile dragged by its grip moves up: ' + q.join(' ') + ' -> ' + q2.join(' '));
  await step(0, 'a drag is not a Follow Up');
};
// Fingers, on a phone: two at once, a sliding one, a long press, a swipe and a held queued tile.
async function phonePresses(env, size) {
  const at = ' at ' + size.join('x'), g = await mobileGame(env, size, 'seed=4&week=6000&issueChance=0');
  g.touch = true;
  await g.waitScreen('opening');
  await g.tap('opening-pick', 0, 'dialog'); await g.tap('opening-take');
  await g.waitFor(() => window.idlePMState.phase === 'ready', [], 5000, 'phase ready');
  await g.tap('main-action');
  await g.waitFor(() => window.idlePMState.phase === 'running', [], 5000, 'week running');
  const count = () => g.run(inputCount), tab = async () => (await g.run(pagePhoneStage)).tab;
  await g.waitFor(pageTilePoint, ['ce'], 15000, 'an active Capacity Engineering tile');
  let n = await count();
  const step = async (want, what) => { await sleep(120); const now = await count(); env.check(now === n + want, what + at + ' (' + n + ' -> ' + now + ')'); n = now; };
  const left = await g.run(pageTilePoint, 'ce', 0.3), right = await g.run(pageTilePoint, 'ce', 0.7);
  await g.page.tap(left.x, left.y); await step(1, 'a tap counts once');
  await g.page.fingerDown(0, left.x, left.y);
  await g.page.fingerDown(1, right.x, right.y); await step(2, 'two fingers down at the same time count as two');
  await g.page.fingerUp(1); await g.page.fingerUp(0); await step(0, 'lifting them adds nothing');
  // Two thumbs in turn, each landing before the other is lifted.
  await g.page.fingerDown(0, left.x, left.y);
  for (let i = 0; i < 3; i++) { await g.page.fingerDown(1, right.x, right.y); await g.page.fingerUp(0); await g.page.fingerDown(0, left.x, left.y); await g.page.fingerUp(1); }
  await g.page.fingerUp(0); await step(7, 'two thumbs in turn: every landing counts');
  await g.swipe(left.x, left.y, left.x + 18, left.y + 10, 4); await step(1, 'a finger that slides a little counts once');
  env.check(await tab() === 'ce', 'and does not change the column' + at);
  // A long press: the details open; the press counted as it landed, the release adds nothing.
  await g.page.touchDown(left.x, left.y); await sleep(750);
  const tip = await g.run(() => { const t = document.querySelector('[data-test="tooltip"]'); return t.hidden ? '' : t.textContent; });
  await step(1, 'a long press counts as it lands');
  await g.page.touchUp(); await step(0, 'and not again when it is let go');
  env.check(tip.length > 10, 'a long press opens the details' + at + ' (' + tip.slice(0, 60) + ')');
  // A swipe over the tile changes the column.
  await g.swipe(right.x, right.y, right.x - 130, right.y + 6, 8); await sleep(350);
  env.check(await tab() === 'design', 'a swipe that starts on a tile still opens the next column' + at + ' (' + await tab() + ')');
  await step(1, 'and counts once, as it landed');
  await g.tap('stage-tab', 0);
  // A queued tile, held and dragged while paused.
  await g.tap('pause');
  await g.waitFor(() => window.idlePMState.paused, [], 3000, 'paused');
  if (await g.count('queue-deck', 'stage-ce')) await g.tap('queue-deck', 0, 'stage-ce');
  const q = await g.run(pageQueueIds, 'ce');
  env.check(q.length >= 2, 'two Jobs wait' + at + ' (' + q.join(' ') + ')');
  const box = (id) => g.run((j) => { const e = document.querySelector('[data-test="stage-ce"] [data-test="queue-job"][data-job="' + j + '"]'), r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width * 0.65), y: Math.round(r.top + r.height / 2), top: Math.round(r.top) }; }, id);
  await g.run((j) => document.querySelector('[data-test="stage-ce"] [data-test="queue-job"][data-job="' + j + '"]').scrollIntoView({ block: 'center' }), q[1]);
  const from = await box(q[1]);
  await g.page.touchDown(from.x, from.y); await sleep(600);
  const lifted = await g.run(() => !!document.querySelector('.drag-ghost'));
  for (let i = 1; i <= 6; i++) { await g.page.touchMove(from.x, from.y + ((await box(q[0])).top + 4 - from.y) * i / 6); await sleep(30); }
  await g.page.touchUp(); await sleep(200);
  const q2 = await g.run(pageQueueIds, 'ce');
  env.check(lifted && q2[0] === q[1], 'a held queued tile can still be dragged' + at + ': ' + q.join(' ') + ' -> ' + q2.join(' '));
  await step(0, 'which is not a Follow Up');
}
[[320, 640], [375, 667], [390, 844], [412, 915]].forEach((size) => {
  flows['phone-press-counts-' + size[0]] = (env) => phonePresses(env, size);
});

// ---------- Build 22: holding (design/hold-and-robots.md, sections 1 to 3) ----------
// How a press on a working tile behaves without Steady Hand and with it, by mouse, finger and key. Weeks are long, no issue
// comes, and the fixtures hand out the two unlocks and set up the Jobs.
const HOLD_RUN = 'seed=4&week=6000&issueChance=0&special=0';
function pageHold() {
  const s = window.idlePMState, i = s.stats.input, t = document.querySelector('.tile.held'), tip = document.querySelector('[data-test="tooltip"]');
  return { hand: i.mouse + i.keyboard, held: i.held, peak: i.peakPerSecond, on: t && t.dataset.followUp, ring: t ? getComputedStyle(t).boxShadow.indexOf('rgb(255, 255, 255)') >= 0 : false, tip: tip.hidden ? '' : tip.textContent };
}
const pageOwn = (steady, next) => { const l = window.idlePMState.tree.levels; l['construction-steady-hand'] = steady; l['construction-next-in-line'] = next; };
async function holdStart(env, g, by, size) {
  if (by === 'finger') { g.touch = true; await g.page.mobileViewport(size[0], size[1]); } else await g.page.viewport(size[0], size[1]);
  await g.goto(HOLD_RUN); await g.waitScreen('opening'); await g.press('opening-pick', 0, 'dialog'); await g.press('opening-take'); await g.waitNoScreen(); await g.press('main-action');
  await g.waitFor(pageTilePoint, ['ce', 0.6], 15000, 'a working tile');
  // Three Jobs work in Capacity Engineering, each with a week of work, so nothing moves by itself.
  await g.run(() => { const s = window.idlePMState, st = s.config.stages[0]; st.slots = 3; const src = s.jobs.find((j) => j.stage === 'ce' && j.cur);
    while (s.jobs.filter((j) => j.stage === 'ce').length < 3) s.jobs.push(Object.assign(JSON.parse(JSON.stringify(src)), { id: 'Job-2990' + s.jobs.length, seq: 900 + s.jobs.length }));
    s.jobs.filter((j) => j.stage === 'ce').forEach((j, i) => { j.cur.active = i < 3; j.cur.work = 50; j.cur.progress = 0; }); });
  await sleep(300);
}
async function holdFlow(env, by, size) {
  const at = by + ' at ' + size.join('x') + ': ', g = by === 'finger' ? await env.touchGame() : by === 'mouse' ? await env.game() : await env.keyGame();
  await holdStart(env, g, by, size);
  const see = () => g.run(pageHold), jobs = () => g.run(() => window.idlePMState.jobs.filter((j) => j.stage === 'ce' && j.cur && j.cur.active).sort((a, b) => a.seq - b.seq).map((j) => j.id));
  const key = by === 'key' ? size[2] || 'Enter' : null, ids = await jobs();
  const point = (id) => g.run((id) => { const e = document.querySelector('[data-follow-up="' + id + '"]'); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width * 0.6), y: Math.round(r.top + r.height * 0.6) }; }, id);
  let repeat = null; // a real keyboard repeats a held key some 30 times a second
  const down = async (id) => { const p = await point(id); if (by === 'finger') await g.page.touchDown(p.x, p.y); else if (by === 'mouse') await g.page.down(p.x, p.y);
    else { await g.run((id) => document.querySelector('[data-follow-up="' + id + '"]').focus(), id); await g.page.keyDown(key); let on = true; const loop = (async () => { while (on) { await sleep(60); if (on) await g.page.keyDown(key, true); } })(); repeat = async () => { on = false; await loop; }; } return p; };
  const up = async () => { if (by === 'finger') await g.page.touchUp(); else if (by === 'mouse') await g.page.up(); else { await repeat(); await g.page.keyUp(key); } await sleep(120); };
  // Without the unlock: one click, however long.
  let a = await see(); await down(ids[0]); await sleep(1300); const long = await see(); await up(); let b = await see();
  env.check(b.hand === a.hand + 1 && b.held === 0 && !long.on, at + 'without Steady Hand a held press is one click ' + JSON.stringify([a, b]));
  if (by === 'finger') env.check(long.tip.length > 10, at + 'and a long press shows the details (' + long.tip.slice(0, 50) + ')');
  // The four speeds.
  for (const [lv, per] of [[1, 2], [2, 3], [3, 4], [4, 5]]) {
    await g.run(pageOwn, lv, 0); await sleep(150); a = await see(); const w0 = (await g.run(pageProgress))[ids[0]][0];
    await down(ids[0]); await sleep(120); const soon = await see(); await sleep(2000 - 120); const on = await see(); const t0 = Date.now(); await sleep(2000); const later = await see(), ms = Date.now() - t0; await up(); b = await see(); await sleep(700); const off = await see();
    const rate = (later.held - on.held) / (ms / 1000), w1 = (await g.run(pageProgress))[ids[0]][0];
    env.check(soon.hand === a.hand + 1 && soon.held === a.held, at + 'level ' + lv + ': the press counts as it lands, and nothing more at once');
    env.check(on.on === ids[0] && on.ring && !on.tip, at + 'level ' + lv + ': the held tile has its white outline and no details open ' + JSON.stringify(on));
    env.check(Math.abs(rate - per) <= 0.6, at + 'level ' + lv + ': ' + per + ' held clicks a second (' + rate.toFixed(2) + ')');
    env.check(b.hand === a.hand + 1 && off.held === b.held && !off.on, at + 'level ' + lv + ': letting go ends it, and the release is no click ' + JSON.stringify([a.hand, b.hand, b.held, off.held]));
    env.check(w1 > w0, at + 'level ' + lv + ': work was done');
  }
  b = await see(); env.check(b.peak <= 2, at + '"most in one second" counts clicks by hand only (' + b.peak + ')');
  // A finger that slides away lets go; a small slip does not. A swipe still opens the next column.
  if (by === 'finger') {
    let p = await down(ids[1]); for (let i = 1; i <= 4; i++) { await g.page.touchMove(p.x + 4 * i, p.y); await sleep(16); } await sleep(900); a = await see(); env.check(a.on === ids[1], at + 'a slip of 16px keeps the hold'); await up();
    a = await see(); await g.swipe(p.x, p.y, p.x - 140, p.y + 4, 8); await sleep(900); b = await see(); const tab = (await g.run(pagePhoneStage)).tab;
    env.check(tab === 'design' && b.hand === a.hand + 1 && b.held === a.held && !b.on, at + 'a swipe that starts on a held tile opens the next column, as one click ' + JSON.stringify([tab, a, b])); await g.tap('stage-tab', 0); await sleep(300);
    // Held first, then swiped: the hold ends as the finger moves on.
    p = await down(ids[1]); await sleep(1000); a = await see(); for (let i = 1; i <= 8; i++) { await g.page.touchMove(p.x - 5 * i, p.y); await sleep(16); } await sleep(700); b = await see(); await sleep(500); const c = await see(); await up();
    env.check(a.on === ids[1] && !b.on && c.held === b.held, at + 'a finger that moves more than 24px lets go ' + JSON.stringify([a.held, b.held, c.held])); await g.tap('stage-tab', 0); await sleep(300);
  }
  // Paused it waits, and goes on; a popup ends it.
  await down(ids[0]); await sleep(900); await g.run(() => window.IdlePM.engine.pause(window.idlePMState, Date.now())); await sleep(700); a = await see(); await sleep(700); b = await see();
  env.check(a.held === b.held && !b.on, at + 'while paused it waits'); await g.run(() => window.IdlePM.engine.resume(window.idlePMState, Date.now())); await sleep(1100); const go = await see(); env.check(go.held > b.held && go.on === ids[0], at + 'and goes on after it');
  await g.run(() => document.querySelector('[data-test="menu-button"]').click()); await g.waitScreen('menu'); await sleep(600); a = await see(); await sleep(700); b = await see(); await up();
  env.check(a.held === b.held && !b.on, at + 'a popup ends it'); await g.press('menu-close'); await g.waitNoScreen(); await sleep(900); env.check((await see()).held === b.held, at + 'for good');
  // The Job leaves: without Next in Line the hold ends, with it the next one is held.
  const done = (id) => g.run((id) => { const j = window.idlePMState.jobs.find((x) => x.id === id); j.cur.progress = j.cur.work - 0.02; }, id);
  await down(ids[0]); await sleep(700); await done(ids[0]); await sleep(1100); a = await see(); await sleep(600); b = await see(); await up();
  env.check(!b.on && a.held === b.held && await g.run((id) => window.idlePMState.jobs.find((x) => x.id === id).stage, ids[0]) !== 'ce', at + 'the hold ends with its Job');
  await g.run(pageOwn, 4, 1); await down(ids[1]); await sleep(700); await done(ids[1]); await sleep(1100); a = await see(); await sleep(600); b = await see();
  env.check(b.on === ids[2] && b.held > a.held && b.hand === a.hand, at + 'with Next in Line it moves on to the next working Job ' + JSON.stringify([ids, a, b]));
  await up(); a = await see(); await sleep(800); b = await see(); env.check(b.held === a.held && !b.on, at + 'and letting go still ends it');
  if (by === 'key') { // the page keeps its place and nothing else is pressed by the repeats
    env.check(await g.run((id) => document.activeElement.dataset.followUp === id, ids[2]), at + 'the focus went on with the hold'); }
}
flows['hold-mouse'] = (env) => holdFlow(env, 'mouse', [1440, 900]);
flows['hold-enter'] = (env) => holdFlow(env, 'key', [1440, 900, 'Enter']);
flows['hold-space'] = (env) => holdFlow(env, 'key', [1440, 900, 'Space']);
flows['hold-finger-390'] = (env) => holdFlow(env, 'finger', [390, 844]);
flows['hold-finger-320'] = (env) => holdFlow(env, 'finger', [320, 640]);
// The numbers of a hold at 5 a second on the top card, robots at work on every card: every frame, none lies on another, on the
// milestone's name or its status line, and the held ones stay inside their card; each is half a real click's number.
async function holdNumbers(env, w, h) {
  const phone = w <= 600, g = phone ? await env.touchGame() : await env.game(), at = w + 'x' + h + ': '; await holdStart(env, g, phone ? 'finger' : 'mouse', [w, h]); await g.run(pageOwn, 4, 0);
  const id = await g.run(() => document.querySelector('[data-test="stage-ce"] [data-follow-up]').dataset.followUp); let all = { frames: 0, held: 0, most: 0, bad: [] }, full = null;
  for (const [speed, bots, dy] of [['slow', false, .12], ['fast', false, .6], ['slow', true, .12], ['fast', true, .5]]) {
    await g.run((speed, bots) => { const s = window.idlePMState, T = window.IdlePM.tree, E = window.IdlePM.engine; s.timeSpeed = s.config.timeSpeeds[speed === 'slow' ? 0 : 2]; T.nodes('ce').filter((d) => d.effect && /^auto/.test(d.effect.type)).forEach((d) => { s.tree.levels[d.id] = bots ? T.cap(s, d.id) : 0; }); s.jobs.forEach((j) => { if (j.stage === 'ce' && j.cur && j.cur.active) { j.cur.work = 500; j.cur.progress = 0; } }); }, speed, bots); await sleep(1100);
    await g.run((id) => { const w = window.__num = { frames: 0, held: 0, most: 0, bad: {}, texts: {}, seen: new Set(), on: true }, r = (e) => e.getBoundingClientRect(), ink = (e) => { const q = r(e), h = q.height; return { l: q.left, r: q.right, t: q.top + h * .14, b: q.bottom - h * .14 }; }, hit = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
      const heads = []; document.querySelectorAll('.col-head').forEach((c) => { const t = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); while (t.nextNode()) { if (!t.currentNode.data.trim() || t.currentNode.parentElement.closest('.sr-only')) continue; const n = document.createRange(); n.selectNodeContents(t.currentNode); const q = n.getBoundingClientRect(); if (q.width) heads.push({ l: q.left, r: q.right, t: q.top + 1, b: q.bottom - 1, text: t.currentNode.data.trim() }); } });
      (function f() { if (!w.on) return; w.frames++; const tile = r(document.querySelector('[data-follow-up="' + id + '"]')), els = Array.from(document.querySelectorAll('.fx-bubble')).filter((e) => Number(getComputedStyle(e).opacity) > .12).map((e) => ({ e, b: ink(e) })), held = els.filter((x) => x.e.classList.contains('held'));
        w.most = Math.max(w.most, held.length); els.forEach((x, i) => { if (!w.seen.has(x.e)) { w.seen.add(x.e); if (x.e.classList.contains('held')) { w.held++; w.texts[x.e.textContent] = 1; } else if (!x.e.classList.contains('auto')) w.real = x.e.textContent; }
          els.slice(i + 1).forEach((y) => { if (hit(x.b, y.b) && (x.e.classList.contains('held') || y.e.classList.contains('held'))) w.bad[x.e.className + ' on ' + y.e.className] = [x.e.textContent, y.e.textContent, Math.round(x.b.t - y.b.t)].join(); }); heads.forEach((q) => { if (hit(x.b, q)) w.bad[x.e.className + ' over "' + q.text + '"'] = 1; });
          if (x.e.classList.contains('held') && (x.b.l < tile.left || x.b.r > tile.right || x.b.t < tile.top || x.b.b > tile.bottom)) w.bad['a held number leaves its card'] = 1; }); requestAnimationFrame(f); })(); }, id);
    const p = await g.run((id, dy) => { const e = document.querySelector('[data-follow-up="' + id + '"]'), r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width * .5), y: Math.round(r.top + r.height * dy) }; }, id, dy);
    if (phone) await g.page.touchDown(p.x, p.y); else await g.page.down(p.x, p.y); await sleep(3800);
    if (env.shots && speed === 'slow' && !bots) { const c = await g.run((id) => { const h = document.querySelector('[data-test="stage-ce"] .col-head').getBoundingClientRect(), r = document.querySelector('[data-follow-up="' + id + '"]').getBoundingClientRect(), l = Math.max(0, r.left - 24); return { x: l, y: h.top - 6, width: Math.min(innerWidth, r.right + 24) - l, height: r.bottom - h.top + 24 }; }, id);
      await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + (phone ? '-hold-phone.png' : '-hold.png')), { clip: c, midAnimation: true }); }
    if (phone) await g.page.touchUp(); else await g.page.up(); await sleep(150);
    const v = await g.run(() => { const w = window.__num; w.on = false; return { frames: w.frames, held: w.held, most: w.most, bad: Object.entries(w.bad).map((x) => x.join(' ')), texts: Object.keys(w.texts), real: w.real }; }); full = v;
    env.check(v.held >= 14 && !v.bad.length, at + speed + (bots ? ' with robots' : '') + ': ' + v.held + ' held numbers in ' + v.frames + ' frames, never on each other or on the milestone\'s name and status ' + JSON.stringify(v));
    const min = (t) => parseFloat(t.replace(/^\D/, '')); env.check(v.texts.length === 1 && Math.abs(min(v.texts[0]) - min(v.real) / 2) < .06, at + speed + ': each shows half of the press\'s number: ' + v.texts + ' and ' + v.real);
    all.most = Math.max(all.most, v.most);
  }
  env.check(all.most >= 2, at + 'up to ' + all.most + ' at a time');
}
[[1440, 900], [1101, 900], [390, 844], [320, 640]].forEach((s) => { flows['hold-numbers-' + s[0]] = (env) => holdNumbers(env, s[0], s[1]); });
// Special Jobs, on the page: a held click never takes HP or raises a multiplier; the hold waits, and works once they are done.
flows['hold-special'] = async function (env) {
  const g = await env.game(); await holdStart(env, g, 'mouse', [1440, 900]); await g.run(pageOwn, 4, 0);
  for (const kind of ['escalation', 'golden']) {
    const id = await g.run((kind) => { const s = window.idlePMState, j = s.jobs.filter((x) => x.stage === 'ce' && x.cur && x.cur.active && !x.special)[0]; j.special = kind; if (kind === 'golden') j.meter = 0; else { j.hp = {}; s.config.stages.forEach((x) => { j.hp[x.id] = { max: 500, left: 500 }; }); j.dueAbs = 1e12; } return j.id; }, kind);
    await sleep(400); const val = () => g.run((id) => { const j = window.idlePMState.jobs.find((x) => x.id === id); return j.hp ? 500 - j.hp.ce.left : j.meter; }, id);
    const p = await g.run((id) => { const r = document.querySelector('[data-follow-up="' + id + '"]').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; }, id);
    const h0 = await g.run(pageHold); await g.page.down(p.x, p.y); await sleep(150); const v0 = await val(); await sleep(1600); const v1 = await val(), h1 = await g.run(pageHold);
    env.check(v0 > 0 && v1 === v0 && h1.held === h0.held && h1.hand === h0.hand + 1 && !h1.on, kind + ': the press is a hit, the held clicks are none (' + v0 + ', ' + v1 + ')');
    await g.run((id) => { const s = window.idlePMState, j = s.jobs.find((x) => x.id === id); if (j.hp) j.hp.ce.left = 0; else j.meter = s.config.special.golden.meter; }, id); await sleep(1200); const h2 = await g.run(pageHold); await g.page.up();
    env.check(h2.held > h1.held && h2.on === id, kind + ': with nothing left to hit the hold speeds the Job up ' + JSON.stringify([h1.held, h2.held, h2.on]));
    await g.run((id) => { const j = window.idlePMState.jobs.find((x) => x.id === id); delete j.special; delete j.hp; delete j.meter; delete j.dueAbs; }, id); await sleep(200);
  }
};
// The "i" of a working tile: on touch screens only, beside the Job number, 44px to touch, it opens the details and is no click.
flows['job-info'] = async function (env) {
  const d = await env.game(); await holdStart(env, d, 'mouse', [1440, 900]);
  if (env.browser.name === 'firefox') env.check(await d.run(() => Array.from(document.querySelectorAll('[data-test="job-info"]')).every((e) => !e.offsetParent)), 'none with a mouse'); // (Brave's page is not told what pointer it has)
  for (const size of [[320, 640], [390, 844], [412, 915]]) {
    const at = ' at ' + size.join('x'), g = await env.touchGame(); await holdStart(env, g, 'finger', size);
    for (const ret of [false, true]) {
      await g.run((ret) => window.idlePMState.jobs.forEach((j) => { j.returned = ret; }), ret); await sleep(350);
      const v = await g.run(() => Array.from(document.querySelectorAll('[data-test="stage-ce"] [data-test="job-info"]')).filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(), t = e.parentNode.querySelector('.tile'), box = (s) => { const n = document.createRange(); n.selectNodeContents(t.querySelector(s)); return n.getBoundingClientRect(); }, id = box('.tile-id'), n = box('.tile-number'), ring = { l: r.left + 11, r: r.right - 11, t: r.top + 11, b: r.bottom - 11 };
        const off = (b) => b.right <= ring.l || b.left >= ring.r || b.bottom <= ring.t || b.top >= ring.b; return { w: r.width, h: r.height, id: off(id), number: off(n), name: off(box('.t-name')), gap: Math.round(ring.l - id.right) }; }));
      env.check(v.length === 3 && v.every((x) => x.w === 44 && x.h === 44 && x.id && x.number && x.name && x.gap <= 30), 'one on each working tile, 44px, clear of the number, the passings and the name' + at + (ret ? ', returned' : '') + ' ' + JSON.stringify(v));
      if (env.shots && size[0] === 390) await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-info' + (ret ? '-returned' : '') + '.png'));
    }
    for (const lv of [0, 2]) { await g.run(pageOwn, lv, 0); const a = await g.run(pageHold); await g.tap('job-info', 1); await sleep(250); const b = await g.run(pageHold); env.check(b.tip.length > 10 && b.hand === a.hand && b.held === a.held, 'it opens the details and is never a click' + at + (lv ? ', with Steady Hand' : '')); await g.tap('stage-tab', 0); await sleep(150); }
    env.check(await g.run(() => !document.querySelector('.qtile [data-test="job-info"]')), 'queued tiles have none' + at);
  }
};
flows['job-info'].timeout = 180000;

// ---------- Build 20: the Job's tile, its drawing and the reveals (design/jobs.md, section 10) ----------
// The visible normal tiles: heights by milestone, text outside its tile or cut off, drawings that do not match the Job or do
// not stand over the bars, and words that give away what is not known yet (in the tile, its label or its details).
function pageTiles() {
  const s = window.idlePMState, E = window.IdlePM.engine, out = { heights: {}, queued: {}, bad: [], leaks: [], tiles: 0, known: {} };
  document.querySelectorAll('.tile, .qtile').forEach((t) => {
    if (!t.offsetParent || t.closest('.drag-ghost')) return;
    const j = E.jobById(s, t.closest('[data-job]').dataset.job), b = t.getBoundingClientRect(), q = t.classList.contains('qtile'), sp = t.classList.contains('sp'), k = E.jobKnown(j), at = j.stage + ' ' + j.id + ': ';
    out.tiles++;
    if (!sp) { const h = q ? out.queued : out.heights; h[b.height.toFixed(1)] = (h[b.height.toFixed(1)] || '') + ' ' + j.stage; }
    if (q) { const x = document.createRange(); x.selectNodeContents(t.querySelector('.t-name')); const under = b.bottom - x.getBoundingClientRect().bottom; if (under < 6 || under > 10) out.bad.push(at + under.toFixed(1) + 'px under the name of a queued tile'); }
    const walk = document.createTreeWalker(t, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const e = walk.currentNode.parentElement; if (!walk.currentNode.data.trim() || e.closest('svg')) continue;
      const x = document.createRange(); x.selectNodeContents(walk.currentNode); const r = x.getBoundingClientRect(), cs = getComputedStyle(e);
      if (r.left < b.left + 2 || r.right > b.right - 2 || r.top < b.top - 1 || r.bottom > b.bottom - 1 || parseFloat(cs.fontSize) < 9) out.bad.push(at + 'outside its tile or too small: ' + e.textContent);
      for (let p = e; p !== t; p = p.parentElement) if (getComputedStyle(p).textOverflow === 'ellipsis' || getComputedStyle(p).overflow !== 'visible' && p.scrollWidth > p.clientWidth + 1) out.bad.push(at + 'can be cut off: ' + p.className);
    }
    const lines = Array.from(t.querySelectorAll('.t-top > *, .t-foot > *'), (e) => e.getBoundingClientRect());
    lines.forEach((a, i) => lines.slice(i + 1).forEach((c) => { if (a.width && c.width && a.left < c.right - .5 && c.left < a.right - .5 && a.top < c.bottom - .5 && c.top < a.bottom - .5) out.bad.push(at + 'words on top of each other'); }));
    const words = [t.textContent, t.getAttribute('aria-label') || '', t.dataset.tip || '', t.dataset.tipTitle || ''].join(' ');
    if (/\bload\b/i.test(words)) out.leaks.push(at + 'the load is named');
    if (j.load && !k.housings && /\d+\/\d+ (built|activated)|\d housings?\b|^H1/i.test(words)) out.leaks.push(at + 'housings: ' + words);
    if (j.load && !k.scope && /\b(aerial|underground|mixed|bore|vault|pedestal|overlash|no permit|fiber|coax|private property)\b/i.test(words)) out.leaks.push(at + 'lines or permits: ' + words);
    if (q) return;
    const d = t.querySelector('[data-test="job-drawing"]'), cells = Array.from(d.querySelectorAll('.cell')), segs = Array.from(t.querySelectorAll('.seg'));
    out.known[d.dataset.known] = (out.known[d.dataset.known] || 0) + 1;
    if (Math.abs(d.getBoundingClientRect().height - 26) > .1) out.bad.push(at + 'drawing ' + d.getBoundingClientRect().height + ' high');
    if (!j.load) { if (cells.length || d.querySelectorAll('.pip').length !== j.housings) out.bad.push(at + 'no row of dots'); return; }
    if (cells.length !== (k.housings ? j.housings : 1) || !k.housings !== !!d.querySelector('text') || k.scope !== !d.querySelector('.q')) out.leaks.push(at + 'drawing of ' + cells.length + ' cells, known ' + JSON.stringify(k));
    // One box per housing, always: on the pole line, or below the ground for one that is only underground. No part leaves its cell, so the gap stays clear.
    const boxes = d.querySelectorAll('rect'); if (k.housings && boxes.length !== j.housings) out.bad.push(at + boxes.length + ' boxes for ' + j.housings + ' housings');
    cells.forEach((c, i) => {
      const a = c.getBoundingClientRect(), next = cells[i + 1], g = next ? next.getBoundingClientRect().left - a.right : 6, r = c.querySelector('rect').getBoundingClientRect(), down = c.querySelector('.down');
      if (Math.abs(g - 6) > .1) out.bad.push(at + 'a gap of ' + g + 'px');
      const end = (e) => { const q = e.getPointAtLength(e.getTotalLength()).matrixTransform(e.getScreenCTM()); return { left: q.x - .5, right: q.x + .5, y: q.y - a.top }; }; // a line's own end: its box is padded in Firefox
      c.querySelectorAll('rect, path').forEach((e) => { const x = e.matches('path') ? end(e) : e.getBoundingClientRect(); if (x.left < a.left - .1 || x.right > a.right + .1) out.bad.push(at + 'cell ' + i + ': its drawing runs into the gap'); });
      // Housings known, Design not finished: a whole dashed box, close in size to the "?" box (14px), all of it above the ground line (15px down).
      if (k.housings && !k.scope && (r.width < 12 || r.height < 12 || r.top < a.top + .4 || r.bottom > a.top + 14.6)) out.bad.push(at + 'cell ' + i + ': its box is not whole above the ground ' + [r.width, r.height, r.top - a.top]);
      if (!k.scope) return;
      const both = j.lines[i] === 'both', y = r.top - a.top; if (j.lines[i] === 'underground' ? y < 15 : y > 8) out.bad.push(at + 'cell ' + i + ': its box is not on its line');
      if (both !== !!down || both && (Math.abs(end(down).y - 21.5) > .1 || Math.abs(end(down).left - end(c.querySelectorAll('.pole')[1]).left) > .1)) out.bad.push(at + 'cell ' + i + ': the line down the right-hand pole');
    });
    if (k.scope) cells.forEach((c, i) => { if (c.classList.contains('aerial') !== (j.lines[i] !== 'underground') || c.classList.contains('underground') !== (j.lines[i] !== 'aerial')) out.bad.push(at + 'cell ' + i + ' is not ' + j.lines[i]); });
    if (j.h && cells.length > 1 || j.h && !sp) cells.forEach((c, i) => { const a = c.getBoundingClientRect(), g = segs[i].getBoundingClientRect(); if (Math.abs(a.left - g.left) > .6 || Math.abs(a.right - g.right) > .6) out.bad.push(at + 'cell ' + i + ' is not over its bar'); if (c.classList.contains('done') !== j.h[i].done || c.classList.contains('busy') !== (j.h[i].active && !j.h[i].done)) out.bad.push(at + 'cell ' + i + ' is not filled as its housing is'); });
  });
  out.page = document.documentElement.scrollWidth - innerWidth;
  return out;
}
// Runs the week in the page to a share of it, then leaves it paused.
async function runTo(g, share) {
  await g.run((share) => { const s = window.idlePMState, E = window.IdlePM.engine; while (s.phase === 'running' && s.simMs < share * E.weekMs(s)) { E.advance(s, E.weekMs(s) / 200); if (s.issue) E.resolveIssue(s, 0, Date.now()); } }, share);
  if (!(await g.run(() => window.idlePMState.paused))) await (g.touch ? g.tap('pause') : g.click('pause'));
  await sleep(1300);
}
// The longest words a tile can have, on every tile at once: the longest street and hub names, four figures, "returned" on every second one and a permit line; every third has a short name.
const pageLongest = () => { const s = window.idlePMState, g = s.config.jobGen, long = (l) => l.slice().sort((a, b) => b.length - a.length)[0]; s.jobs.forEach((j, i) => { if (j.stage === 'cleared') return; j.name = i % 3 ? long(g.streets) + ' ' + long(g.suffixes) : 'Elm Spur'; j.hub = long(g.hubs); j.passings = 1078; j.returned = i % 2 === 0; if (j.stage === 'permit') j.permits = ['Streetcar line', 'Bus stop', 'Traffic plan']; }); };
const MID = 'seed=43&issueChance=0&special=0', TABS5 = ['ce', 'design', 'permit', 'construction', 'activation'];
async function jobTiles(env, w, h) {
  const saved = [], phone = w <= 600, at = w + 'x' + h + ': ', g = phone ? await mobileGame(env, [w, h], MID) : await env.game();
  if (phone) g.touch = true; else { await g.page.viewport(w, h); await g.goto(MID); }
  const press = (k, i, d) => phone ? g.tap(k, i, d) : g.click(k, i, d);
  await g.waitScreen('opening'); await press('opening-pick', 0, 'dialog'); await press('opening-take'); await g.waitNoScreen(); await press('main-action');
  const look = async (what) => {
     // every milestone's tiles (a phone shows one column at a time)
    const all = { heights: {}, queued: {}, bad: [], leaks: [], tiles: 0, known: {} };
    for (let i = 0; i < (phone ? 5 : 1); i++) {
      if (phone) { await g.tap('stage-tab', i); await sleep(330); }
      const v = await g.run(pageTiles); all.tiles += v.tiles; all.bad = all.bad.concat(v.bad, v.page > 0 ? ['the page is ' + v.page + 'px too wide'] : []); all.leaks = all.leaks.concat(v.leaks);
      ['heights', 'queued'].forEach((k) => Object.keys(v[k]).forEach((x) => { all[k][x] = (all[k][x] || '') + v[k][x]; })); Object.keys(v.known).forEach((x) => { all.known[x] = (all.known[x] || 0) + v.known[x]; });
    }
    env.check(Object.keys(all.heights).length === 1, at + what + ': every normal tile has the same height ' + JSON.stringify([all.heights, all.queued])); // a queued one fits its words: pageTiles
    env.check(!all.bad.length, at + what + ': every word whole, every drawing right (' + all.tiles + ' tiles) ' + JSON.stringify(all.bad.slice(0, 6)));
    env.check(!all.leaks.length, at + what + ': nothing hidden shows ' + JSON.stringify(all.leaks.slice(0, 4)));
    return all;
  };
  await runTo(g, 0.7);
  const v = await look('mid-week'), short = v.known;
  env.check(short.none && short.housings && short.lines, at + 'tiles of all three kinds: not known, housings, lines ' + JSON.stringify(short));
  if (w === 1440 || w === 390 && env.shots) { if (phone) await g.tap('stage-tab', 3); await sleep(400); await abShot(env, g, saved, phone ? 'phone-390' : 'desktop-midweek'); }
  // Close up (fixture: a Construction Job's two housings become one of both kinds and one aerial), at three pixels to one.
  if (w === 1440 && env.shots) {
    const [id, was] = await g.run(() => { const s = window.idlePMState, j = s.jobs.find((x) => x.stage === 'construction' && x.load && x.housings === 2 && window.IdlePM.engine.activeCount(x)); const was = j && j.lines; if (j) j.lines = ['both', 'aerial']; return j ? [j.id, was] : [null]; });
    env.check(!!id, at + 'a Job with two housings in Construction');
    await g.page.mobileViewport(w, h); await g.page.move(5, 5); await sleep(700);
    const b = await g.run((id) => { const r = document.querySelector('[data-follow-up="' + id + '"]').getBoundingClientRect(); return { x: r.left - 6, y: r.top - 6, width: r.width + 12, height: r.height + 12 }; }, id);
    const f = env.shotPrefix + '-both.png'; await g.page.screenshot(path.join(ROOT, 'screenshots', f), { clip: b }); saved.push(f);
    await g.run(([id, was]) => { window.idlePMState.jobs.find((x) => x.id === id).lines = was; }, [id, was]); await g.page.viewport(w, h); await sleep(500);
  }
  if (w === 1440) { // the two single tiles, close up
    for (const [name, stage] of [['design-details', 'design'], ['mixed-construction', 'construction']]) {
      const r = await g.run((stage) => { const s = window.idlePMState, E = window.IdlePM.engine, j = s.jobs.filter((x) => x.stage === stage && E.activeCount(x) && x.housings > (stage === 'design' ? 1 : 2)).find((x) => { const k = E.jobKnown(x); return stage === 'design' ? k.housings && !k.scope : k.lines === 'mixed' && x.h.some((y) => y.done); }); const t = j && document.querySelector('[data-follow-up="' + j.id + '"]'); return t && { id: j.id, status: t.querySelector('.t-status').textContent, tip: t.dataset.tip, label: t.getAttribute('aria-label') }; }, stage);
      env.check(!!r && (stage === 'design' ? /^\d housings$/.test(r.status) && / housings · /.test(r.tip) && !/H1/.test(r.tip) : r.status === 'Mixed' && /, mixed, \d built/.test(r.label) && /H1: \d+ passings, (aerial|underground)/.test(r.tip)), at + name + ': ' + JSON.stringify(r));
      if (env.shots && r) { const p = await g.run((id) => { const b = document.querySelector('[data-follow-up="' + id + '"]').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }, r.id); await g.page.move(...p); await sleep(700); await abShot(env, g, saved, name); await g.page.move(5, 5); } // with its details open
    }
  }
  // Fixture: a Job in Design with one to four housings known and nothing else (its boxes are checked in pageTiles); then it is put back.
  if (phone) { await g.tap('stage-tab', 1); await sleep(330); }
  const half = await g.run(() => { const s = window.idlePMState, j = s.jobs.find((x) => x.stage === 'design' && x.cur && x.cur.active && !x.scopeRevealed && !x.special); if (!j) return null; window.halfWas = JSON.stringify(j); return j.id; });
  env.check(!!half, at + 'a Job in Design to show halfway');
  for (const n of [1, 2, 3, 4]) {
    await g.run(([id, n]) => { const s = window.idlePMState, j = s.jobs.find((x) => x.id === id), each = (v) => Array.from({ length: n }, () => v), m = Math.floor(j.passings / n);
      j.housings = n; j.lines = each('aerial'); j.load = each(12); j.housingDetails = each(0).map((x, i) => ({ scope: null, passings: i ? m : j.passings - (n - 1) * m })); j.made = Object.assign({}, j.made, { scope: each([]), construction: each(1) });
      j.work.construction = each(null); j.work.activation = each(0.2); j.housingsKnown = true; j.cur.progress = 0.6 * j.cur.work; }, [half, n]);
    await sleep(350); const v = await g.run(pageTiles), t = await g.run((id) => { const d = document.querySelector('[data-follow-up="' + id + '"] [data-test="job-drawing"]'); return d && [d.querySelectorAll('.q').length, d.dataset.known]; }, half);
    env.check(!!t && t[0] === n && !v.bad.length, at + 'halfway through Design, ' + n + (n === 1 ? ' whole dashed box ' : ' whole dashed boxes ') + JSON.stringify([t, v.bad.slice(0, 3)]));
  }
  if (env.shots && w === 1440) { // the four, at three pixels to one
    await g.page.mobileViewport(w, h); await g.page.move(5, 5); await sleep(2500);
    const b = await g.run((id) => { const r = document.querySelector('[data-follow-up="' + id + '"]').getBoundingClientRect(); return { x: r.left - 6, y: r.top - 6, width: r.width + 12, height: r.height + 12 }; }, half);
    const f = env.shotPrefix + '-design-halfway.png'; await g.page.screenshot(path.join(ROOT, 'screenshots', f), { clip: b }); saved.push(f); await g.page.viewport(w, h); await sleep(500);
  }
  await g.run((id) => { const s = window.idlePMState, i = s.jobs.findIndex((x) => x.id === id); s.jobs[i] = JSON.parse(window.halfWas); }, half); await sleep(300);
  // The two reveals, as they happen: Design passes half, then ends.
  if (phone) { await g.tap('stage-tab', 1); await sleep(330); }
  const id = await g.run(() => { const s = window.idlePMState, E = window.IdlePM.engine, j = s.jobs.find((x) => x.stage === 'design' && x.cur && x.cur.active && !x.scopeRevealed); if (!j) return null; j.housingsKnown = false; j.cur.work = 2; /* (at this moment it may be past half: put back) */ j.cur.progress = 0.99; return j.id; });
  await sleep(400); env.check(!!id && await g.run((id) => /DRAWING/i.test(document.querySelector('[data-follow-up="' + id + '"]').innerText), id), at + 'a Job in Design whose housings are not known says Drawing');
  const floats = () => g.run(() => Array.from(document.querySelectorAll('[data-test="reveal"]'), (e) => { const r = e.getBoundingClientRect(); return { text: e.textContent, x: r.left + r.width / 2, left: r.left, right: r.right, w: innerWidth }; }));
  const seen = []; const watch = async () => { for (let i = 0; i < 40; i++) { (await floats()).forEach((f) => { if (!seen.some((x) => x.text === f.text)) seen.push(f); }); if (seen.length >= want) return; await sleep(60); } };
  let want = 1; const mid = await g.run((id) => { const r = document.querySelector('[data-follow-up="' + id + '"]').getBoundingClientRect(); return r.left + r.width / 2; }, id);
  await press('pause'); await watch();
  const n = await g.run((id) => window.idlePMState.jobs.find((x) => x.id === id).housings, id), first = seen.find((f) => f.text === n + (n === 1 ? ' housing' : ' housings'));
  env.check(!!first && Math.abs(first.x - mid) < 3, at + 'halfway through Design its housings float up over the tile ' + JSON.stringify(seen));
  await g.waitFor(() => !document.querySelector('[data-test="reveal"]'), [], 4000, 'the float has gone'); seen.length = 0; await g.run((id) => { const j = window.idlePMState.jobs.find((x) => x.id === id); j.cur.progress = j.cur.work - 0.005; }, id); await watch();
  const f2 = await g.run((id) => { const j = window.idlePMState.jobs.find((x) => x.id === id), l = window.IdlePM.engine.jobKnown(j).lines, p = j.permits; return l && { aerial: 'Aerial', underground: 'Underground', mixed: 'Mixed' }[l] + ', ' + (p.length ? p.length + (p.length === 1 ? ' permit' : ' permits') : 'no permit'); }, id);
  env.check(seen.some((f) => f.text === f2 && f.left >= 0 && f.right <= f.w), at + 'at its end the lines and the permits do: ' + f2 + ' ' + JSON.stringify(seen));
  if (!(await g.run(() => window.idlePMState.paused))) await press('pause');
  // The longest words, and a Job from before Build 20 (its row of dots) among them.
  await g.run(pageLongest); await sleep(300); await look('longest words');
  const old = await g.run(() => { const s = window.idlePMState, out = []; ['design', 'construction'].forEach((st) => { const j = s.jobs.find((x) => x.stage === st && window.IdlePM.engine.activeCount(x)); if (j) { ['load', 'lines', 'made', 'housingsKnown'].forEach((k) => delete j[k]); out.push(j.id); } }); return out; });
  await sleep(300); const o = await look('with old Jobs'); env.check(old.length === 2, at + 'old Jobs in Design and Construction ' + JSON.stringify(o.known));
  if (saved.length) env.note('saved: ' + saved.join(', '));
}
[[1440, 900], [1366, 900], [1101, 900], [800, 900], [320, 640], [375, 667], [390, 844], [412, 915]].forEach((s) => { flows['job-tiles-' + s[0]] = (env) => jobTiles(env, s[0], s[1]); flows['job-tiles-' + s[0]].timeout = 120000; });
// The Escalation and the Golden Job with the drawing, at every milestone; on a short phone the queue's pile leaves the HP free.
async function jobSpecial(env, kind, w, h) {
  const saved = [], phone = w <= 600, at = kind + ' ' + w + 'x' + h + ': ', g = phone ? await env.touchGame() : await env.game(), esc = kind === 'escalation';
  if (esc) await bossStart(g, w, h, phone); else { await specialStart(g, 'golden', w, h, phone); await g.run(() => { const s = window.idlePMState; s.config.stages.forEach((x) => { x.slots += 2; }); s.config.issues.chance = 0; s.issuePlan = null; }); } // a free slot wherever it goes
  await sleep(1900);
  // Fixture: it has three housings, one of each kind (its boxes, bars and gaps are checked in pageTiles).
  await g.run((k) => { const s = window.idlePMState, j = s.jobs.find((x) => x.special === k), n = Math.floor(j.passings / 3), each = (v) => [0, 1, 2].map(() => v);
    j.housings = 3; j.lines = ['both', 'aerial', 'underground']; j.load = each(12); j.housingDetails = [0, 1, 2].map((i) => ({ scope: null, passings: i ? n : j.passings - 2 * n }));
    j.made = { scope: each([]), construction: each(1), permits: ['Bore', 'Traffic plan'], noPermit: null, permit: 1 }; j.work.construction = each(null); j.work.activation = each(0.2); }, kind);
  for (const stage of TABS5) {
    if (stage !== 'ce') { await g.run((s) => { const j = window.idlePMState.jobs.find((x) => x.special); if (j && j.made && !j.made.permits.length) { j.made.permits = ['Bore', 'Traffic plan']; j.made.noPermit = null; j.made.permit = 1; } }); await (esc ? bossTo : goldTo)(g, stage);
      for (let i = 0; i < 40 && !(await g.run((stage) => { const s = window.idlePMState, j = s.jobs.find((x) => x.special); if (window.IdlePM.engine.activeCount(j)) return true; s.jobs.forEach((x) => { if (x.stage !== stage || x === j) return; if (x.cur && x.cur.active) x.cur.progress = x.cur.work; (x.h || []).forEach((u) => { if (u.active) u.progress = u.work; }); }); return false; }, stage)); i++) await sleep(100); } // it waits for its slot
    await g.run((k) => { const s = window.idlePMState, j = s.jobs.find((x) => x.special === k); if (j.cur) j.cur.work = Math.max(j.cur.work, 60); else j.h.forEach((u, i) => { if (!u.done) { u.work = 60; u.progress = [36, 21, 0][i] || 0; } }); }, kind);
    if (phone) { await g.tap('stage-tab', TABS5.indexOf(stage)); } await sleep(phone ? 1300 : 900);
    if (!esc) { await g.run(() => { const t = document.querySelector('.tile.sp-golden'); if (t) t.scrollIntoView({ block: 'center' }); }); await sleep(150); } // the Escalation is always first; a Golden Job may stand lower
    const v = await g.run(pageTiles), fit = await g.run(pageBossFit), r = await g.run((k) => { const t = document.querySelector('.tile.sp-' + k); if (!t || !t.offsetParent) { const s = window.idlePMState, j = s.jobs.find((x) => x.special === k); return { none: [s.phase, s.paused, !!s.issue, j && j.stage, j && j.cur, !!t] }; } const d = t.querySelector('[data-test="job-drawing"]'), n = t.querySelector('.t-name').getBoundingClientRect(), a = d.getBoundingClientRect(), x = t.querySelector('.sp-life, .g-mult').getBoundingClientRect(), hp = t.querySelector('.sp-life, .g-meter').getBoundingClientRect(), at = [[.1, .5], [.5, .9], [.9, .5]].map(([p, q]) => document.elementFromPoint(hp.left + hp.width * p, hp.top + hp.height * q)); return { order: n.bottom <= a.top + 1 && a.bottom <= x.top + 1, dots: t.querySelectorAll('.pip').length, free: at.every((e) => !!e && t.contains(e)), hp: [Math.round(hp.top), Math.round(hp.bottom)], known: d.dataset.known }; }, kind);
    env.check(!r.none && r.order && !r.dots && !v.bad.length && !v.leaks.length && !fit.out.length && v.page <= 0, at + stage + ': the drawing stands between the name and the ' + (esc ? 'HP' : 'multiplier') + ', nothing cut off, nothing hidden shows ' + JSON.stringify([r, v.bad, v.leaks, fit.out]));
    env.check(!!r.free, at + stage + ': its ' + (esc ? 'HP' : 'meter') + ' is in sight, nothing over it ' + JSON.stringify(r.hp));
    if (stage === 'ce' && w === 320 && esc) await abShot(env, g, saved, 'phone-320');
    if (stage === 'construction' && w === 1440) await abShot(env, g, saved, kind);
  }
  if (saved.length) env.note('saved: ' + saved.join(', '));
}
[[1440, 900], [1101, 900], [320, 640], [375, 667], [390, 844], [412, 915]].forEach((s) => ['escalation', 'golden'].forEach((k) => { const n = 'job-' + k + '-' + s[0]; flows[n] = (env) => jobSpecial(env, k, s[0], s[1]); flows[n].timeout = 120000; }));

// ---------- the robot helpers (Build 22) ----------
// Every milestone gets n working Jobs (copies of its own, a few with other looks: returned, Golden, an Escalation) and all of
// its auto-clicker line, so each has a robot. Their work never ends, so the board stands still. round: other Jobs, other spots.
function pageRobotJobs(n, slots, round, plain) {
  const s = window.idlePMState, T = window.IdlePM.tree; s.special.missed = [];
  s.config.stages.forEach((x, m) => { x.slots = slots;
    T.nodes(x.id).filter((d) => d.effect && /^auto/.test(d.effect.type)).forEach((d) => { s.tree.levels[d.id] = 1; });
    const src = JSON.parse(JSON.stringify((window.__robotSrc = window.__robotSrc || {})[x.id] = window.__robotSrc[x.id] || s.jobs.find((j) => j.stage === x.id && !j.special && (j.cur || j.h)) || null)); if (!src) return;
    if (plain) window.__robotNames = window.__robotNames || s.jobs.map((q) => [q.name, q.hub]);
    s.jobs = s.jobs.filter((j) => j.stage !== x.id);
    for (let i = 0; i < n; i++) { const j = Object.assign(JSON.parse(JSON.stringify(src)), { id: 'Job-' + (25000 + (round * 5 + m) * 37 + i * 11), seq: 1000 + m * 40 + i, returned: !plain && (round + i + m) % 4 === 3 });
      if (!plain && i === 1) j.name = 'Juniper Spur'; // short enough for the ground line
      if (plain) { const o = window.__robotNames = window.__robotNames || s.jobs.map((q) => [q.name, q.hub]); [j.name, j.hub] = o[(m * 3 + i) % o.length]; }
      if (j.cur) { j.cur.active = true; j.cur.work = 5000; j.cur.progress = 900; } if (j.h) j.h.forEach((h, k) => { h.done = false; h.active = k === 0; h.work = 5000; h.progress = 1500; });
      const kind = plain ? 0 : (round * 3 + m + i) % 7; if (kind === 5) { j.special = 'golden'; j.meter = 300; } else if (kind === 6 && m === round % 5) { j.special = 'escalation'; j.hp = {}; s.config.stages.forEach((y) => { j.hp[y.id] = { max: 9e6, left: 6e6 }; }); j.dueAbs = 1e12; }
      s.jobs.push(j); } });
}
// The outline of a robot's drawing as it is painted: points along every shape, strokes included, at rest and at each pose of a
// swing (the arm raised and struck, the head down, the legs swung both ways). In the page: points [x, y, half the stroke].
function pageInk() {
  window.__botInk = (svg) => {
    const out = [], arm = svg.querySelector('.bot-arm'), head = svg.querySelector('.bot-head'), legs = Array.from(svg.querySelectorAll('.bot-leg'));
    const set = (a, h, l) => { arm.style.transform = a; head.style.transform = h; legs.forEach((e, i) => { e.style.animation = l ? 'none' : ''; e.style.transform = l ? 'rotate(' + (i ? -l : l) + 'deg)' : ''; }); };
    const poses = [['rotate(-14deg)', 'none', 0], ['rotate(-55deg)', 'none', 9], ['rotate(-35deg)', 'none', -9], ['rotate(8deg)', 'translateY(1.5px) rotate(2deg)', 0]];
    poses.forEach((q) => { set(...q); svg.querySelectorAll('path, rect, circle').forEach((e) => {
      if (e.matches('.bot-spark') && q !== poses[3]) return; // the spark shows as the tool strikes
      const m = e.getScreenCTM(), n = e.getTotalLength(), c = getComputedStyle(e), k = c.stroke === 'none' ? 0 : parseFloat(c.strokeWidth) / 2;
      for (let i = 0; i <= 28; i++) { const p = e.getPointAtLength(n * i / 28); out.push([m.a * p.x + m.c * p.y + m.e, m.b * p.x + m.d * p.y + m.f, k]); } }); });
    set('', '', 0); return out;
  };
}
// Each robot on the screen: its spot, its size, and what its drawing touches that it must not: any text on the board, the end of
// its room (the next column's tiles, which are drawn over it, the board's edge, a phone's column, which cuts off).
function pageRobots() {
  const E = window.IdlePM.engine, s = window.idlePMState, box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; };
  const out = { bots: [], bad: [], at: {}, same: [], missing: [], seen: {} }, board = document.getElementById('board');
  // Every text on the board, as its letters: a line box has room above its capitals and under its baseline.
  const text = [], walk = document.createTreeWalker(board, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) { const e = walk.currentNode.parentElement; if (!walk.currentNode.data.trim() || e.closest('.sr-only, .robot') || getComputedStyle(e).visibility === 'hidden') continue;
    const r = document.createRange(); r.selectNodeContents(walk.currentNode); Array.from(r.getClientRects()).forEach((q) => { if (q.width) text.push({ t: walk.currentNode.data.trim(), b: [q.left, q.top + q.height * .22, q.right, q.bottom - q.height * .14] }); }); }
  document.querySelectorAll('.tile-info').forEach((e) => { if (e.offsetWidth) { const x = box(e); text.push({ t: 'i', b: [x[0] + 11, x[1] + 11, x[2] - 11, x[3] - 11], ring: e }); } });
  document.querySelectorAll('.col-head .ab-auto').forEach((e) => { const x = box(e); if (x[2] > x[0]) text.push({ t: 'the stopwatch', b: x }); }); // its place, as the game keeps it clear: the picture in it swells by 1px for a moment at every tick
  const jobs = Array.from(document.querySelectorAll('.stage-work > .job')).filter((j) => j.offsetWidth);
  const up1 = (j) => { const p = j.previousElementSibling, b = p && p.querySelector(':scope > .robot'); return b && b.dataset.at; };
  jobs.forEach((j) => { const stage = j.closest('.col').dataset.stage, b = j.querySelector(':scope > .robot'), want = E.autoRate(s, stage) > 0 && E.autoTargets(s, stage).some((x) => x.id === j.dataset.job);
    if (want !== !!(b && !b.hidden && b.offsetWidth)) out.missing.push(stage + ' ' + j.dataset.job + ' ' + j.className + (/returned/.test(j.innerText) ? ' returned' : '') + (up1(j) ? ' under ' + up1(j) : '') + ' ' + Math.round(j.offsetWidth) + 'px'); if (!b || b.hidden) return;
    const r = box(b), id = stage + ' ' + j.dataset.job + ' ' + b.dataset.at, up = j.previousElementSibling && j.previousElementSibling.matches('.job') ? j.previousElementSibling : null, ub = up && up.querySelector(':scope > .robot');
    out.bots.push(id); out.at[b.dataset.at] = (out.at[b.dataset.at] || 0) + 1; out.seen[stage + ' ' + b.dataset.at] = 1;
    if (Math.round((r[2] - r[0]) * 10) !== 460 || Math.round((r[3] - r[1]) * 10) !== 460 || b.offsetWidth !== 46) out.bad.push(id + ' is ' + (r[2] - r[0]) + ' by ' + (r[3] - r[1]));
    if (ub && ub.dataset.at.slice(0, 4) === b.dataset.at.slice(0, 4)) out.same.push(id);
    const ink = window.__botInk(b.querySelector('svg')), over = {};
    ink.forEach(([x, y, k]) => text.forEach((q) => { if (x + k > q.b[0] && x - k < q.b[2] && y + k > q.b[1] && y - k < q.b[3]) over[q.t] = 1; })); Object.keys(over).forEach((t) => out.bad.push(id + ' touches "' + t + '"'));
    const e = ink.reduce((a, [x, y, k]) => [Math.min(a[0], x - k), Math.min(a[1], y - k), Math.max(a[2], x + k), Math.max(a[3], y + k)], [1e9, 1e9, -1e9, -1e9]);
    const col = j.closest('.col'), next = col.nextElementSibling, tile = next && Array.from(next.querySelectorAll('.tile, .qtile, .deck')).find((x) => x.offsetWidth), bl = box(board)[0] - board.scrollLeft, br = bl + Math.max(board.scrollWidth, board.clientWidth); // a narrow desktop's board scrolls sideways
    if (e[0] < Math.max(bl, -board.scrollLeft) - .5 || e[2] > br + .5) out.bad.push(id + ' is cut off at the side'); if (tile && e[2] > box(tile)[0]) out.bad.push(id + ' is cut off by the next column (' + (e[2] - box(tile)[0]).toFixed(1) + ')');
    const work = j.parentElement; if (innerWidth <= 600 && e[1] < box(work)[1] - work.scrollTop - .5) out.bad.push(id + ' is cut off at the top');
    const i = j.querySelector('.tile-info'); if (i.offsetWidth) { const x = text.find((q) => q.ring === i).b, n = document.createRange(); n.selectNodeContents(j.querySelector('.tile-id')); if (n.getBoundingClientRect().right > x[0] + .5 && !/returned/.test(j.innerText)) out.bad.push(id + ': the "i" is on the Job number'); }
    const c = [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2], hit = document.elementFromPoint(c[0], c[1]); if (hit && hit.closest('.robot')) out.bad.push(id + ' takes the press');
    if (b.getAttribute('aria-hidden') !== 'true' || b.textContent.trim()) out.bad.push(id + ' speaks'); });
  if (document.querySelectorAll('.robot').length !== document.querySelectorAll('.stage-work > .job > .robot').length) out.bad.push('a robot off the working tiles (a Rework, a queued Job)');
  out.wide = document.documentElement.scrollWidth - document.documentElement.clientWidth; return out;
}
// The room each robot is given (src/robots.js covers) holds all it draws, whatever it wears, at every pose: all five, everywhere.
flows['robot-outline'] = async function (env) {
  const g = await env.game(); await g.goto('seed=4'); await g.run(pageInk);
  const v = await g.run(() => { const RB = window.IdlePM.robots, bad = [], n = { looks: 0 }, holder = document.createElement('div'); holder.style.cssText = 'position:fixed;left:300px;top:300px;width:46px;height:46px;z-index:99'; document.body.appendChild(holder);
    const turn = { sit: '', in: 'scaleX(-1)', wall: 'rotate(90deg)', 'wall-left': 'rotate(-90deg)', under: 'rotate(180deg)', peek: '', top: '' };
    Object.keys(RB.BOTS).forEach((stage) => ['headlamp', 'harness', 'none'].forEach((gear) => ['none', 'scarf', 'bow', 'headphones', 'flower'].forEach((extra) => Object.keys(turn).forEach((at) => { n.looks++;
      holder.style.transform = turn[at]; holder.innerHTML = RB.svg(stage, { shade: 0, face: 'determined', extra: extra, gear: gear }, at === 'peek'); const room = RB.covers(at, 300, 300, stage); let worst = 0, where = '';
      window.__botInk(holder.querySelector('svg')).forEach(([x, y, k]) => { const out = Math.min(...room.map((r) => Math.max(r[0] - (x - k), (x + k) - r[2], r[1] - (y - k), (y + k) - r[3]))); if (out > worst) { worst = out; where = [x - 300, y - 300, k].map((q) => q.toFixed(1)).join(); } });
      if (worst > .75) bad.push([stage, gear, extra, at, worst.toFixed(1), where].join(' ')); })))); holder.remove(); return { bad, looks: n.looks }; });
  env.check(v.looks === 525 && !v.bad.length, v.looks + ' drawings lie inside their rooms ' + JSON.stringify([v.bad.length, v.bad.slice(0, 12)]));
};
async function robotGame(env, w, h, calm) {
  const phone = w <= 600, g = phone ? await mobileGame(env, [w, h], MID) : calm ? await env.calmGame() : await env.game();
  if (phone) g.touch = true; else { await g.page.viewport(w, h); await g.goto(MID); }
  await g.waitScreen('opening'); await g.press('opening-pick', 0, 'dialog'); await g.press('opening-take'); await g.waitNoScreen(); await g.press('main-action'); await runTo(g, 0.7); await g.run(pageInk); g.phone = phone; return g;
}
const SPOTS = { desk: ['in', 'peek', 'sit', 'top', 'under', 'wall', 'wall-left'], phone: ['in', 'peek', 'sit'] };
async function robotFlow(env, w, h) {
  const g = await robotGame(env, w, h), at = w + 'x' + h + ': ', all = { n: 0, at: {}, seen: {}, bad: [], same: [], missing: [], wide: 0 }, tabs = g.phone ? 5 : 1;
  for (let round = 0; round < (g.phone ? 8 : 14); round++) {
    const n = round % 3 === 2 ? 2 : 3; await g.run(pageRobotJobs, n, round % 2 ? n : 4, round); await sleep(350);
    for (let t = 0; t < tabs; t++) { if (g.phone) { await g.tap('stage-tab', t); await sleep(320); }
      const v = await g.run(pageRobots); all.n += v.bots.length; all.wide = Math.max(all.wide, v.wide); ['bad', 'same', 'missing'].forEach((k) => all[k].push(...v[k])); Object.assign(all.seen, v.seen); Object.keys(v.at).forEach((k) => { all.at[k] = (all.at[k] || 0) + v.at[k]; }); }
  }
  env.check(!all.missing.length && all.n > 100, at + 'one on every Job the automatic clicks land on, no other (' + all.n + ') ' + all.missing.slice(0, 5));
  env.check(!all.bad.length, at + 'every one 46px and silent, clear of the numbers, the passings, the "i", the hub and the status, presses go through ' + JSON.stringify([all.bad.length, all.bad.slice(0, 6)]));
  env.check(!all.same.length, at + 'never the same spot on two neighbouring tiles ' + JSON.stringify(all.same.slice(0, 4)));
  env.check(Object.keys(all.at).sort().join() === (g.phone ? SPOTS.phone : w > 1200 ? SPOTS.desk : SPOTS.desk.filter((x) => x !== 'under' && x !== 'wall-left' || all.at[x])).join(), at + 'every spot turns up ' + JSON.stringify(all.at)); env.check(all.wide <= 0, at + 'the page is no wider');
  return g;
}
[[1440, 900], [1366, 768], [1101, 900], [800, 900], [390, 844], [320, 640]].forEach((s) => { flows['robots-' + s[0]] = async (env) => { await robotFlow(env, s[0], s[1]); }; flows['robots-' + s[0]].timeout = 180000; });
// Every robot in every spot, asked for one after the other at both ends and in the middle of the room it has there, with short
// names and one housing (so each spot turns up), a headlamp and a flower: nothing touched, nothing cut off.
const ROBOT_SPOTS = (phone) => ['in', 'peek', 'sit'].concat(phone ? [] : ['top', 'under', 'wall', 'wall-left']);
function pageForceSpot(at, share) {
  const RB = window.IdlePM.robots; window.__column = window.__column || RB.column; window.__look = window.__look || RB.look;
  RB.look = function () { return Object.assign(window.__look.apply(null, arguments), { gear: share === .5 ? 'none' : 'headlamp', extra: 'flower' }); };
  RB.column = at === null ? window.__column : (list) => list.map((o) => { if (!o) return null; const f = RB.spots(o.t).find((x) => x.at === at); if (!f) return null; const p = f.places[Math.round((f.places.length - 1) * share)]; return { at: at, x: p[0], y: p[1] }; });
  document.querySelectorAll('.stage-work').forEach((x) => { x.robotKey = ''; });
}
async function robotSpots(env, w, h) {
  const g = await robotGame(env, w, h), at = w + 'x' + h + ': ', bad = [], seen = {}; let n = 0; await g.run(pageRobotJobs, 3, 4, 1, true);
  for (const one of [true, false]) { await g.run((one) => window.idlePMState.jobs.forEach((j, i) => { if (one) { j.name = i % 2 ? 'Elm St' : 'Oak Spur'; j.hub = i % 2 ? 'West Gate' : 'East Rim'; j.housings = 1; ['lines', 'load', 'housingDetails'].forEach((k) => { if (j[k]) j[k] = j[k].slice(0, 1); }); if (j.h) j.h = j.h.slice(0, 1); } j.returned = !one && i % 2 === 0; }), one); await sleep(300);
    for (let t = 0; t < (g.phone ? 5 : 1); t++) { if (g.phone) { await g.tap('stage-tab', t); await sleep(320); }
      for (const spot of ROBOT_SPOTS(g.phone)) for (const share of [0, .5, 1]) { await g.run(pageForceSpot, spot, share); await sleep(170); const v = await g.run(pageRobots); n += v.bots.length; bad.push(...v.bad); Object.assign(seen, v.seen); } } }
  const want = []; TABS5.forEach((st) => ROBOT_SPOTS(g.phone).forEach((x) => { if (x !== 'wall-left' || st === 'ce') want.push(st + ' ' + x); }));
  const none = want.filter((x) => !seen[x]); env.check(!bad.length, at + n + ' robots, none touching any text or cut off ' + JSON.stringify([bad.length, [...new Set(bad)].slice(0, 6)])); env.check(!none.length, at + 'each of the five in every spot (' + Object.keys(seen).length + '), not seen: ' + none.join(', '));
}
[[1440, 900], [390, 844]].forEach((s) => { flows['robot-spots-' + s[0]] = (env) => robotSpots(env, s[0], s[1]); });
// The robots at work: one swing for each automatic click that lands on a Job in sight, its number small and beside the tool,
// never over a robot; a paused game's robots rest; with low motion they stand still, Blink's bulb lit.
async function robotLive(env, w, h) {
  const g = await robotGame(env, w, h), at = w + 'x' + h + ': '; await g.run(pageRobotJobs, 3, 3, 1); await sleep(400); if (g.phone) await g.tap('stage-tab', 4); await sleep(400);
  const idle = () => g.run(() => { const a = Array.from(document.querySelectorAll('.robot *')).flatMap((e) => e.getAnimations()).filter((x) => x.animationName); return { n: a.length, run: a.filter((x) => x.playState === 'running').length }; });
  const still = await idle(); env.check(still.n > 0 && still.run === 0, at + 'paused, every robot rests ' + JSON.stringify(still));
  await g.run(() => { const was = Element.prototype.animate, swings = window.__swings = {}; Element.prototype.animate = function (f, o) { if (this.matches('.bot-arm')) { const j = this.closest('.job').dataset.job; swings[j] = (swings[j] || 0) + 1; } return was.apply(this, arguments); };
    const E = window.IdlePM.engine, s = window.idlePMState; window.__nums = { n: 0, over: [], big: 0, stray: 0 }; const seen = new Set();
    window.__watch = setInterval(() => { const bots = Array.from(document.querySelectorAll('.robot')).map((b) => b.getBoundingClientRect()).filter((r) => r.width);
      document.querySelectorAll('.fx-bubble.auto').forEach((el) => { const r = el.getBoundingClientRect(), n = window.__nums; if (!seen.has(el)) { seen.add(el); n.n++; if (!el.classList.contains('hit') && getComputedStyle(el).fontSize !== '11px') n.big++; if (!el.classList.contains('from-robot')) n.stray++; }
        if (Number(getComputedStyle(el).opacity) > .1 && bots.some((b) => { const c = [b.left + 7, b.top + 7, b.right - 7, b.bottom - 7]; return r.left + 2 < c[2] && r.right - 2 > c[0] && r.top + 1 < c[3] && r.bottom - 1 > c[1]; })) n.over.push(el.textContent + ' ' + [r.left, r.top].map(Math.round)); }); }, 30);
    window.__auto0 = JSON.stringify(s.abilities.auto); });
  const c0 = await g.run(() => window.idlePMState.stats.input.crew); await (g.touch ? g.tap('pause') : g.click('pause')); await sleep(9000); const moving = await idle(); await (g.touch ? g.tap('pause') : g.click('pause')); await sleep(1200);
  const v = await g.run(() => { clearInterval(window.__watch); return { swings: Object.values(window.__swings), crew: window.idlePMState.stats.input.crew, nums: window.__nums }; }), n = v.swings.reduce((a, x) => a + x, 0);
  env.note(at + JSON.stringify([v.swings, v.crew - c0, v.nums, moving]));
  env.check(n > 0 && v.swings.length === (g.phone ? 3 : 15) && n === (v.crew - c0) * 3 / (g.phone ? 5 : 1), at + 'one swing for each automatic click that lands in sight (' + n + ' swings of ' + v.swings.length + ' robots, ' + (v.crew - c0) + ' clicks in five milestones, each on three Jobs)');
  env.check(v.nums.n > 0 && !v.nums.over.length && !v.nums.big && !v.nums.stray, at + 'its number is small, beside the robot, over none ' + JSON.stringify(v.nums).slice(0, 400));
  env.check(moving.run > 0, at + 'while the week runs they blink and swing their legs');
}
flows['robots-live-1440'] = async (env) => robotLive(env, 1440, 900);
flows['robots-live-390'] = async (env) => robotLive(env, 390, 844);
flows['robots-low-motion'] = async function (env) {
  const g = await robotGame(env, 1440, 900, true); await g.run(pageRobotJobs, 3, 3, 1); await g.click('pause'); await sleep(2500);
  const v = await g.run(() => ({ calm: matchMedia('(prefers-reduced-motion: reduce)').matches, bots: document.querySelectorAll('.robot').length, moving: Array.from(document.querySelectorAll('.robot, .robot *')).flatMap((e) => e.getAnimations()).length, bulbs: Array.from(document.querySelectorAll('.bot-bulb'), (e) => getComputedStyle(e).fill) }));
  env.check(v.calm && v.bots === 15 && v.moving === 0 && v.bulbs.length === 3 && v.bulbs.every((x) => x === 'rgb(216, 255, 244)'), 'low motion: nothing moves through many automatic clicks, Blink\'s bulb is lit ' + JSON.stringify(v));
};
// Opt-in, a measurement: frames a second with a robot on every Job in all five milestones at the highest click rate (line D at
// its caps, the best Crew Check-In, the fastest speed), and the same board without robots; twice each, turn about.
async function robotFps(env, w, h) {
  const g = await robotGame(env, w, h), at = w + 'x' + h + ': '; await g.run(pageRobotJobs, 3, 3, 1, true); if (g.phone) await g.tap('stage-tab', 3);
  const rate = await g.run(() => { const s = window.idlePMState, T = window.IdlePM.tree, E = window.IdlePM.engine; s.config.stages.forEach((x) => { T.nodes(x.id).forEach((n) => { if (n.pos <= 1 && n.line < 0 || n.kind === 'start') s.tree.levels[n.id] = 3; }); T.nodes(x.id).filter((d) => d.effect && /^auto/.test(d.effect.type)).forEach((d) => { s.tree.levels[d.id] = T.cap(s, d.id); }); });
    const f = s.config.cardFamilies.find((x) => x.id === 'construction-hoverFollowUp'); if (!s.equipped.some((c) => c.familyId === f.id)) s.equipped.push({ familyId: f.id, rarity: 'S' });
    window.__column = window.IdlePM.robots.column; return s.config.stages.map((x) => +E.autoRate(s, x.id).toFixed(2)); });
  await (g.touch ? g.tap('pause') : g.click('pause')); const out = { with: [], without: [] };
  for (const mode of ['with', 'without', 'with', 'without']) {
    await g.run((mode) => { window.IdlePM.robots.column = mode === 'with' ? window.__column : (l) => l.map(() => null); document.querySelectorAll('.stage-work').forEach((x) => { x.robotKey = ''; }); }, mode); await sleep(900);
    const v = await g.run(() => new Promise((done) => { const t = [], c0 = window.idlePMState.stats.input.crew, t0 = performance.now(); (function f(now) { t.push(now); if (now - t0 < 7000) requestAnimationFrame(f); else { const d = t.slice(2).map((x, i) => x - t[i + 1]).sort((a, b) => a - b), all = d.reduce((a, b) => a + b, 0); done({ fps: +(d.length * 1000 / all).toFixed(1), slowest5pct: +d[Math.floor(d.length * .95)].toFixed(1), worst: +d[d.length - 1].toFixed(1), clicks: Math.round((window.idlePMState.stats.input.crew - c0) / all * 1000), robots: Array.from(document.querySelectorAll('.robot')).filter((b) => b.offsetWidth).length }); } })(performance.now()); }));
    out[mode].push(v);
  }
  env.note(at + 'clicks a second of game time ' + rate.join() + '; ' + JSON.stringify(out)); env.check(out.with.every((v) => v.robots === (g.phone ? 3 : 15)) && out.without.every((v) => !v.robots), at + 'measured with and without');
}
flows['robots-fps-1440'] = async (env) => robotFps(env, 1440, 900); flows['robots-fps-1440'].timeout = 120000;
flows['robots-fps-390'] = async (env) => robotFps(env, 390, 844); flows['robots-fps-390'].timeout = 120000;
// Screenshots of the robots (22.0): the busy board on desktop and phone, and every spot close up, side by side.
flows['robot-shots'] = async function (env) {
  if (!env.shots) { env.note('nothing to do without --screenshots'); return; }
  const file = (n) => path.join(ROOT, 'screenshots', env.shotPrefix + '-' + n + '.png');
  const p = await robotGame(env, 390, 844); await p.run(pageRobotJobs, 3, 3, 4, true); await p.tap('stage-tab', 3); await p.tap('pause'); await p.page.move(5, 5); await sleep(1500); await p.page.screenshot(file('robots-phone-390'));
  const g = await robotGame(env, 1440, 900); await g.run(pageRobotJobs, 3, 3, 1, true); await g.click('pause'); await g.page.move(5, 5); await sleep(1500); await g.page.screenshot(file('robots-desktop'));
  // Dot in every spot, each in the middle of its room, on Design cards that say "1 housing" (and one in the next column).
  await g.click('pause'); await g.page.mobileViewport(1440, 900); const got = {}, dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'idlepm-spots-')), spots = ROBOT_SPOTS(false).filter((x) => x !== 'wall-left');
  await g.run(pageRobotJobs, 3, 4, 1, true); await g.run(() => window.idlePMState.jobs.forEach((j, i) => { if (j.stage !== 'design') return; j.name = ['Oak Spur', 'Harbor Lateral', 'Juniper Spur'][i % 3]; j.housingsKnown = true; j.housings = 1; ['lines', 'load', 'housingDetails'].forEach((k) => { if (j[k]) j[k] = j[k].slice(0, 1); }); if (j.cur) j.cur.progress = 2600; }));
  await sleep(400);
  for (const at of spots) { await g.run(pageForceSpot, at, .5); await sleep(900);
    const b = await g.run((at) => { const all = Array.from(document.querySelectorAll('[data-test="stage-design"] .robot')).filter((b) => b.offsetWidth), b = all[at === 'under' || at === 'top' ? 0 : Math.min(1, all.length - 1)]; if (!b) return null; const q = b.getBoundingClientRect(), up = b.parentNode.previousElementSibling; return { x: Math.max(0, q.left + q.width / 2 - 115), y: Math.max(0, q.top + q.height / 2 - 105), width: 230, height: 210, says: [b.parentNode, up].map((e) => e && e.querySelector && e.querySelector('.t-status') ? e.querySelector('.t-status').textContent : '').join('|') }; }, at);
    env.check(!!b && /1 housing/i.test(b.says), at + ': Dot is there, on a card that says 1 housing ' + JSON.stringify(b)); got[at] = path.join(dir, at + '.png'); await g.page.screenshot(got[at], { clip: { x: Math.round(b.x), y: Math.round(b.y), width: 230, height: 210 } }); }
  await g.page.viewport(1440, 900); const imgs = spots.map((at) => [at, 'data:image/png;base64,' + fs.readFileSync(got[at]).toString('base64')]);
  await g.run((imgs) => { document.body.insertAdjacentHTML('beforeend', '<div style="position:fixed;inset:0;z-index:9999;align-content:flex-start;display:flex;flex-wrap:wrap;gap:10px;padding:10px;background:#0f0b18;font:700 14px monospace;color:#fff">' + imgs.map((x) => '<figure style="margin:0"><img src="' + x[1] + '" style="width:460px;display:block"><figcaption>' + x[0] + '</figcaption></figure>').join('') + '</div>'); }, imgs); await sleep(400);
  await g.page.screenshot(file('robot-spots')); fs.rmSync(dir, { recursive: true });
};
flows['robot-shots'].timeout = 120000;
// ---------- Project lengths and the permanent record (25.0) ----------
// A save at the end of a year, made in Node (seed 3, the good player's year). o: length, year, won, kept, id, project; history
// and record: sections to put in the backup.
let endedYear = null;
function yearSave(dir, o) {
  const E = require(path.join(ROOT, 'src/engine.js')), SV = require(path.join(ROOT, 'src/save.js')), AP = require(path.join(ROOT, 'tests/autoplay.js'));
  if (!endedYear) endedYear = JSON.stringify(SV.encodeState(AP.playMonth(E, JSON.parse(JSON.stringify(require(path.join(ROOT, 'src/config.js')))), { seed: 3, strategy: 'good', months: 12 }).state));
  const s = SV.decodeState(JSON.parse(endedYear), 0), iso = '2026-05-0' + o.year + 'T12:00:00.000Z', project = o.project || 'project-flow';
  s.year = o.year; s.runTotals.rawPassings = E.fiscalYearView(s).target + (o.won ? 1234 : -1234);
  const run = { id: o.year > 1 ? project + '-y' + o.year : project, projectId: project, build: SV.BUILD, seed: 3, seedSource: 'chosen', custom: false, customOptions: [], startedAt: iso, length: o.length };
  if (o.kept) run.kept = true;
  run.pm = o.pm || null;
  if (o.pm) { s.pm = require(path.join(ROOT, 'src/pms.js')).create(o.pm); s.equipped[0] = { familyId: 'pm-' + o.pm, rarity: 'C' }; if (o.pm === 'vic') s.rng.coin = 1; }
  const env = SV.makeSave(s, run, {}, iso);
  if (o.history) env.history = o.history;
  if (o.record) env.record = o.record;
  const file = path.join(dir, 'year-save-' + Math.random().toString(36).slice(2) + '.json');
  fs.writeFileSync(file, SV.stringify(env));
  return file;
}
// Rows as the game writes them: list of { id, project, year, length, won, kept }.
function recordOf(list) {
  const REC = require(path.join(ROOT, 'src/record.js')), H = require(path.join(ROOT, 'src/history.js')), SV = require(path.join(ROOT, 'src/save.js')), E = require(path.join(ROOT, 'src/engine.js'));
  const s = E.newRun(require(path.join(ROOT, 'src/config.js')), { seed: 7 }); s.runComplete = true;
  const rows = list.map((x) => {
    s.year = x.year; s.runTotals.rawPassings = E.fiscalYearView(s).target + (x.won ? 10 : -10);
    const run = { id: x.id, projectId: x.project || x.id, build: SV.BUILD, seed: 7, seedSource: 'chosen', custom: false, customOptions: [], startedAt: '2026-04-01T00:00:00.000Z', length: x.length };
    if (x.kept) run.kept = true;
    return REC.row(H.entry(s, run, 'finished', '2026-04-0' + x.year + 'T00:00:00.000Z'));
  });
  return REC.section({ rows, moments: [] });
}
const projDir = (g) => path.dirname(g.page.ctx.downloadDir || require('os').tmpdir());
async function openYear(env, g, o) {
  await g.goto('', { stay: true });
  await g.page.setFiles('[data-test="import-file"]', yearSave(projDir(g), o));
  await g.waitScreen('recap');
}
// The open popup and what is stored, for the Project flows.
function pageProject() {
  const d = document.querySelector('[data-test="dialog"]'), q = (h) => { const e = d.querySelector('[data-test="' + h + '"]'); return e ? e.textContent.trim() : null; };
  const get = (k) => JSON.parse(localStorage.getItem(k) || 'null'), run = get('idlepm:run'), rec = get('idlepm:record'), hist = get('idlepm:history'), st = window.idlePMState;
  const prim = d.querySelector('[data-test-primary]'), route = d.querySelector('[data-test="year-route"]');
  return { screen: d.getAttribute('data-test-screen'), title: (document.getElementById('dlg-title') || {}).textContent, label: (d.querySelector('.pf-label') || {}).textContent, counter: q('popup-counter'),
    primary: prim && prim.textContent.trim(), off: prim ? prim.disabled : null, left: Array.from(d.querySelectorAll('.pf-left button'), (e) => e.textContent.trim()),
    cards: Array.from(d.querySelectorAll('[data-test="length-pick"]'), (e) => e.dataset.choice), sel: Array.from(d.querySelectorAll('[data-test="length-pick"][aria-checked="true"]'), (e) => e.dataset.choice).join(),
    best: Array.from(d.querySelectorAll('[data-test="length-best"]'), (e) => e.textContent), stops: route ? Array.from(route.querySelectorAll('.ry-stop'), (e) => e.dataset.year + ':' + e.classList[1]).join(' ') : null, outcome: route && route.dataset.outcome,
    goal: route ? !!route.querySelector('.ry-goal') : null, goalWon: route ? !!route.querySelector('.ry-goal.won') : null,
    run: run && run.run, year: st ? st.year : null, phase: st ? st.phase : null, seed: st ? st.seeds.arrivals : null,
    rows: rec ? rec.rows : null, moments: rec ? rec.moments : null, hist: hist ? hist.entries.map((e) => ({ id: e.id, status: e.status, length: e.length, kept: e.kept })) : null, start: !document.getElementById('start').classList.contains('st-off') };
}
flows['project-lengths'] = async function (env) {
  const g = await env.game(); await g.page.viewport(1440, 900);
  await g.goto('', { stay: true });
  await startTypeSeed(env, g, '4242');
  await g.click('start-newrun'); await g.waitScreen('lengths');
  let p = await g.run(pageProject);
  env.check(p.title === 'How long is this Project?' && /4242/.test(p.counter) && p.cards.join() === '1,3,5,0' && !p.sel && p.off && p.best.every((b) => b === 'Not yet') && p.seed === null, 'four length cards, nothing selected, the seed shown, nothing started ' + JSON.stringify(p));
  env.check(await g.run(() => ['[data-choice="1"] .ry-stop', '[data-choice="3"] .ry-stop', '[data-choice="5"] .ry-stop', '[data-choice="0"] .ry-stop'].map((q) => document.querySelectorAll(q).length).join() + ' ' + Array.from(document.querySelectorAll('[data-test="length-pick"]'), (e) => e.querySelectorAll('.ry-goal').length).join()) === '1,3,5,4 1,1,1,0', 'each card draws its years and its target; Endless has no target');
  const fits = await g.run(pageScroll); env.check(!fits.over.length, 'no scrolling ' + fits.over.join());
  for (const [i, n] of [[0, 1], [1, 3], [2, 5], [3, 0]]) {
    await g.click('length-pick', i, 'dialog');
    const tab = await g.run(pageSelectedTab); env.check(tab.selected && tab.tab.seen && !tab.spill.length, 'the Selected tab shows ' + JSON.stringify(tab));
    p = await g.run(pageProject); env.check(p.sel === String(n) && !p.off && p.primary === 'Choose ' + ['1 year', '3 years', '5 years', 'Endless'][i] && p.screen === 'lengths', 'selected, not started yet: ' + p.primary);
    await g.click('length-choose'); await g.pickPm(); await g.waitScreen('opening');
    p = await g.run(pageProject);
    env.check(p.run && p.run.length === n && p.run.seed === 4242 && p.seed === 4242 && p.label.indexOf((n ? n + '-year' : 'Endless') + ' Project') === 0 && p.left.join() === 'Back', 'the opening pick of a ' + p.label);
    await g.click('opening-back'); await g.waitScreen('pms'); await g.click('dialog-back'); await g.waitScreen('lengths');
    p = await g.run(pageProject);
    env.check(p.sel === String(n) && /4242/.test(p.counter) && p.seed === null && !p.run && !(p.hist || []).length && p.start, 'Back: the cards, the seed and ' + p.sel + ' kept; no save and no game in the history ' + JSON.stringify(p.hist));
  }
  await g.click('dialog-back'); await g.waitStart();
  const s = await g.run(pageStart); env.check(s.seed === '4242' && !s.loaded && !s.cont && s.saved === 'No saved run', 'Back to the start screen, the seed still typed, nothing saved ' + JSON.stringify([s.seed, s.saved]));
  await g.page.reload(); await g.waitStart(); env.check(!(await g.count('start-continue')), 'nothing after a reload either');
  // Started for real: the length is in the save after a reload, and in Stats and History.
  await g.click('start-newrun'); await g.pickLength(5); await g.waitScreen('opening'); await g.choose('opening-pick', 0, 'opening-take'); await g.waitNoScreen();
  await g.page.reload(); await g.waitStart(); await g.click('start-continue'); await g.waitNoScreen();
  await openStats(g); await g.waitScreen('stats'); env.check(/5-year Project/.test(await g.text('stats-panel')), 'Stats shows the length');
  await g.click('dialog-close'); await g.waitNoScreen();
  await g.click('menu-button'); await g.waitScreen('menu'); await g.click('run-panel-toggle'); env.check(/5-year Project/.test(await g.text('run-length')), 'and so does Run and backup');
  await g.click('run-history'); await g.waitScreen('history'); env.check(await g.text('history-length') === '5-year Project', 'and History');
  env.check(!g.page.errors.length, 'no page errors ' + g.page.errors.join(' | '));
};
flows['project-keys'] = async function (env) {
  const g = await env.keyGame(); await g.page.viewport(1440, 900); await g.goto('', { stay: true });
  await g.run(() => document.querySelector('[data-test="start-newrun"]').focus()); await g.page.key('Enter'); await g.waitScreen('lengths');
  const at = () => g.run(() => ({ sel: (document.querySelector('[data-test="length-pick"][aria-checked="true"]') || { dataset: {} }).dataset.choice, focus: document.activeElement.dataset.choice || document.activeElement.dataset.test || document.activeElement.id }));
  env.check((await at()).sel === undefined, 'nothing selected');
  const seen = [];
  for (const k of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'End', 'Home', 'ArrowDown']) { await g.page.key(k); const a = await at(); env.check(a.sel === a.focus, 'the focus is on the selected card'); seen.push(a.sel); }
  env.check(seen.join() === '1,3,5,0,1,0,0,1,3', 'the arrows, Home and End move the selection: ' + seen.join());
  await g.page.key('Enter'); await g.pickPm(); await g.waitScreen('opening'); env.check((await g.run(pageProject)).run.length === 3, 'Enter on the selected card chooses it');
  await g.run(() => document.querySelector('[data-test="opening-back"]').focus()); await g.page.key('Enter'); await g.waitScreen('pms'); await g.page.key('Escape'); await g.waitScreen('lengths'); env.check((await at()).sel === '3', 'Back by key: 3 years kept');
  await g.page.key('Escape'); await g.waitStart(); env.check((await g.run(pageStart)).focus === 'start-newrun', 'Escape: the start screen, the focus on New Project');
  // Low motion: nothing on the cards or the year result moves.
  const still = () => document.getAnimations().filter((a) => a.playState === 'running' && a.effect && a.effect.target && a.effect.target.closest('#dialog')).length;
  const c = await env.calmGame(); await c.page.viewport(1440, 900); await c.goto('', { stay: true });
  await c.click('start-newrun'); await c.waitScreen('lengths'); await c.click('length-pick', 1, 'dialog');
  env.check(await c.run(still) === 0 && await c.run(() => parseFloat(getComputedStyle(document.querySelector('[data-test="length-pick"]')).transitionDuration) < 0.02), 'low motion: a card is selected without moving');
  await c.click('length-choose'); await c.pickPm(); await c.waitScreen('opening');
  const y = await env.calmGame(); await y.page.viewport(1440, 900); await openYear(env, y, { length: 3, year: 3, won: true }); env.check(await y.run(still) === 0, 'low motion: Project complete does not move');
};
flows['project-replace'] = async function (env) {
  const g = await env.game(); await g.page.viewport(1440, 900); await g.startWeek1('seed=4&week=600'); await g.click('pause');
  const id = () => g.run(() => { const s = window.idlePMState; return JSON.stringify([s.seeds.arrivals, s.week, s.simMs, s.jobs.length, s.bonusBank]); }), was = await id();
  await g.click('menu-button'); await g.waitScreen('menu'); await g.click('run-panel-toggle'); await g.click('run-newrun'); await g.waitScreen('newrun');
  env.check(await g.text('newrun-submit') === 'Next: its length', 'Menu > New Project asks for a seed'); await g.click('newrun-submit'); await g.pickLength(3);
  await g.waitScreen('confirm-new'); let p = await g.run(pageProject);
  env.check(/3-year Project/.test(await g.text('popup-body')) && /seed 4/.test(await g.text('popup-body')), 'the confirmation comes last and names the length');
  await g.click('confirm-cancel'); await g.waitScreen('pms'); await g.click('dialog-back'); await g.waitScreen('lengths'); p = await g.run(pageProject); env.check(p.sel === '3' && p.primary === 'Choose 3 years', 'Cancel: the length cards, 3 years selected');
  await g.click('dialog-back'); await g.waitScreen('newrun'); await g.click('dialog-back'); await g.waitScreen('menu');
  await g.click('run-panel-toggle'); await g.click('run-history'); await g.waitScreen('history'); await g.click('history-game-play'); await g.waitScreen('lengths');
  env.check(/Seed\s*4$/.test(await g.text('popup-counter')), 'Play this seed goes to the cards with its seed'); await g.click('dialog-back'); await g.waitScreen('history'); await g.click('dialog-close'); await g.waitScreen('menu'); await g.click('menu-close'); await g.waitNoScreen();
  env.check(await id() === was, 'looking around changed nothing in the run ' + was);
  await g.click('menu-button'); await g.waitScreen('menu'); await g.click('run-panel-toggle'); await g.click('run-newrun'); await g.waitScreen('newrun'); await g.click('newrun-submit'); await g.pickLength(1); await g.waitScreen('confirm-new'); await g.click('confirm-replace'); await g.waitScreen('opening');
  p = await g.run(pageProject); env.check(p.run.length === 1 && p.hist.length === 2 && p.hist.some((e) => e.status === 'abandoned'), 'replaced: the old run is abandoned ' + JSON.stringify(p.hist));
  await g.click('opening-back'); await g.waitScreen('pms'); await g.click('dialog-back'); await g.waitScreen('lengths'); p = await g.run(pageProject);
  env.check(p.sel === '1' && p.hist.length === 1 && p.hist[0].status === 'abandoned' && !p.run && !p.rows.length, 'Back: no empty game in the history, and an abandoned year is no row in the record');
  await g.click('dialog-back'); await g.waitStart(); env.check((await g.run(pageStart)).stamp === 'ABANDONED', 'then the start screen, since the run it came from is gone');
  // From History over the start screen, Back from the opening pick returns there step by step.
  await g.click('start-history'); await g.waitScreen('history'); await g.click('history-game-play'); await g.pickLength(5); await g.waitScreen('opening'); await g.click('opening-back'); await g.waitScreen('pms'); await g.click('dialog-back'); await g.waitScreen('lengths'); await g.click('dialog-back'); await g.waitScreen('history');
  env.check(await g.count('history-game') === 1 && !g.page.errors.length, 'Back to History, with only the abandoned game ' + g.page.errors.join(' | '));
};
flows['project-complete'] = async function (env) {
  const g = await env.game(); await g.page.viewport(1440, 900);
  await openYear(env, g, { length: 3, year: 3, won: true, record: recordOf([{ id: 'project-flow', year: 1, length: 3, won: true }, { id: 'project-flow-y2', project: 'project-flow', year: 2, length: 3, won: true }]) });
  let p = await g.run(pageProject);
  const complete = (q) => q.title === 'Project complete' && q.primary === 'Keep going' && q.left.indexOf('New Project') >= 0 && /3 \/ 3/.test(q.counter) && /^3-year Project/.test(q.label) && q.stops === '1:passed 2:passed 3:passed' && q.goalWon;
  env.check(complete(p) && p.rows.length === 3 && p.rows[2].won && p.rows[2].length === 3 && p.rows[2].pm === null, 'Project complete, and its three years in the record ' + JSON.stringify([p.title, p.label, p.counter, p.stops, p.left]));
  if (env.shots) { await sleep(300); await g.page.screenshot(path.join(ROOT, 'screenshots', 'project-complete-desktop.png')); env.note('saved project-complete-desktop.png'); }
  await g.page.reload(); await g.waitStart(); await g.click('start-continue'); await g.waitScreen('recap'); p = await g.run(pageProject);
  env.check(complete(p) && p.rows.length === 3, 'the same after a reload, and no row twice');
  // New Project, looked at and cancelled.
  await g.click('recap-newrun'); await g.waitScreen('newrun'); await g.click('newrun-submit'); await g.waitScreen('lengths'); p = await g.run(pageProject);
  env.check(p.best.join() === 'Not yet,Completed,Not yet,Not yet', 'the 3-year card says Completed: ' + p.best.join()); await g.click('dialog-back'); await g.waitScreen('newrun'); await g.click('dialog-back'); await g.waitScreen('recap');
  const before = await g.run(() => ({ bank: window.idlePMState.bonusBank, tree: JSON.stringify(window.idlePMState.tree.levels) }));
  await g.click('recap-next-year'); await g.waitScreen('tree'); await g.click('tree-back'); await g.waitScreen('recap'); await g.click('recap-next-year'); await g.waitScreen('opening');
  p = await g.run(pageProject); const after = await g.run(() => ({ bank: window.idlePMState.bonusBank, tree: JSON.stringify(window.idlePMState.tree.levels) }));
  env.check(p.year === 4 && p.run.kept === true && p.run.length === 3 && /^Endless Project/.test(p.label) && !p.left.length && JSON.stringify(before) === JSON.stringify(after), 'Keep going: Year 4 as Endless, the same tree and bank');
  await g.page.reload(); await g.waitStart(); await g.click('start-continue'); await g.waitScreen('opening'); await g.choose('opening-pick', 0, 'opening-take'); await g.waitNoScreen(); p = await g.run(pageProject);
  env.check(p.run.kept && p.year === 4, 'still so after a reload');
  await g.click('menu-button'); await g.waitScreen('menu'); await g.click('run-panel-toggle'); env.check(/Endless Project, kept going after completing 3 years/.test(await g.text('run-length')), 'the Menu says what it completed'); await g.click('menu-close'); await g.waitNoScreen();
  // Year 4 missed: it ends as an Endless one, and both cards count it.
  const m = await env.game(); await m.page.viewport(1440, 900);
  await openYear(env, m, { length: 3, kept: true, year: 5, won: false, record: recordOf([1, 2, 3, 4].map((y) => ({ id: 'project-flow' + (y > 1 ? '-y' + y : ''), project: 'project-flow', year: y, length: 3, kept: y > 3, won: true }))) });
  p = await m.run(pageProject); env.check(p.title === 'You lasted 4 years' && p.stops === '2:passed 3:passed 4:passed 5:missed' && !p.goal && /It stays completed as a 3-year Project/.test(await m.text('project-ended')), 'a kept-on Project that ends: ' + p.title + ', ' + p.stops);
  await m.click('recap-newrun'); await m.waitScreen('newrun'); await m.click('newrun-submit'); await m.waitScreen('lengths'); p = await m.run(pageProject); env.check(p.best.join() === 'Not yet,Completed,Not yet,4 years', 'completed stays, and Endless counts all its years: ' + p.best.join());
  env.check(!g.page.errors.length && !m.page.errors.length, 'no page errors ' + g.page.errors.concat(m.page.errors).join(' | '));
};
flows['project-missed'] = async function (env) {
  const g = await env.game(); await g.page.viewport(1440, 900); await openYear(env, g, { length: 5, year: 2, won: false });
  let p = await g.run(pageProject);
  env.check(p.title === 'The Project ends in Year 2' && p.stops === '1:passed 2:missed 3:open 4:open 5:open' && p.goal && !p.goalWon && p.primary === 'New Project' && p.left[0] === 'View board' && p.left[1] === 'Same choices again' && /1 \/ 5/.test(p.counter), 'the missed year ' + JSON.stringify([p.title, p.stops, p.left, p.primary]));
  env.check(p.rows.length === 1 && p.rows[0].won === false, 'a missed year is in the record too');
  await g.click('recap-same'); await g.waitScreen('confirm-new'); await g.click('confirm-cancel'); await g.waitScreen('recap'); env.check((await g.run(pageProject)).run.id === p.run.id, 'cancelled: the result is still there');
  await g.click('recap-same'); await g.waitScreen('confirm-new'); await g.click('confirm-replace'); await g.waitScreen('opening'); const q = await g.run(pageProject);
  env.check(q.run.length === 5 && !q.run.kept && q.run.seedSource === 'random' && q.run.seed !== 3 && q.year === 1 && q.rows.length === 1 && q.hist.filter((e) => e.status === 'finished').length === 1, 'the same length again with a new random seed (' + q.run.seed + '), the missed year still recorded once');
  await g.click('opening-back'); await g.waitScreen('pms'); await g.click('dialog-back'); await g.waitScreen('lengths'); p = await g.run(pageProject); env.check(p.sel === '5' && p.best[2] === '1 of 5', 'Back from it: the cards, 5 years, best ' + p.best[2]);
  const w = await env.game(); await w.page.viewport(1440, 900); await openYear(env, w, { length: 3, year: 1, won: true }); p = await w.run(pageProject);
  env.check(p.title === 'Year 1 complete' && p.primary === 'Start Year 2' && p.stops === '1:passed 2:open 3:open' && !p.goalWon, 'a passed year in the middle: ' + p.title);
  env.check(!g.page.errors.length && !w.page.errors.length, 'no page errors ' + g.page.errors.concat(w.page.errors).join(' | '));
};
// A missed Year 2, then the backup from before it: Years 2 and 3 are passed, and the Project still counts as ended. The other way
// round: the browser that passed them gets the record that has the miss.
flows['project-ended-before'] = async function (env) {
  const id = (y) => ({ id: 'project-flow' + (y > 1 ? '-y' + y : ''), project: 'project-flow', year: y, length: 3 }), rows = (...won) => recordOf(won.map((w, i) => Object.assign(id(i + 1), { won: w }))), menuImport = async (g, o) => {
    await g.click('recap-view-board'); await g.waitNoScreen(); await g.click('menu-button'); await g.waitScreen('menu'); await g.click('run-panel-toggle'); await g.page.setFiles('[data-test="import-file"]', yearSave(projDir(g), o)); await g.waitScreen('confirm-import'); await g.click('confirm-replace'); await g.waitScreen('recap'); };
  const line = 'This Project already ended with a missed year, so it doesn\'t count in the records.', cards = async (g) => { await g.click('recap-newrun'); await g.waitScreen('newrun'); await g.click('newrun-submit'); await g.waitScreen('lengths'); const p = await g.run(pageProject); await g.click('dialog-back'); await g.waitScreen('newrun'); await g.click('dialog-back'); await g.waitScreen('recap'); return p.best.join(); };
  const spoiled = async (g, p, what) => env.check(p.title === 'Year 3 complete' && p.outcome === 'spoiled' && !p.goalWon && p.primary === 'Keep going' && p.left.indexOf('New Project') >= 0 && await g.text('project-complete') === null && await g.text('project-spoiled') === line, what + ': ' + JSON.stringify([p.title, p.outcome, p.stops, p.left]));
  const g = await env.game(); await g.page.viewport(1440, 900); await openYear(env, g, { length: 3, year: 2, won: false, record: rows(true) });
  let p = await g.run(pageProject); env.check(p.title === 'The Project ends in Year 2' && p.rows.length === 2 && !p.rows[1].won, 'Year 2 is missed and recorded');
  await menuImport(g, { length: 3, year: 2, won: true }); p = await g.run(pageProject); env.check(p.title === 'Year 2 complete' && p.primary === 'Start Year 3' && p.rows.length === 2 && !p.rows[1].won && !!p.rows[1].passed, 'the older backup plays on normally; the missed row stays');
  await menuImport(g, { length: 3, year: 3, won: true }); p = await g.run(pageProject); await spoiled(g, p, 'Year 3 passed after it'); env.check(p.rows.length === 3 && p.rows[2].won, 'the year itself is recorded');
  if (env.shots) { await sleep(300); await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-project-ended-before.png')); }
  env.check(await cards(g) === 'Not yet,1 of 3,Not yet,Not yet', 'the 3-year card stays at 1 of 3');
  await g.page.reload(); await g.waitStart(); await g.click('start-continue'); await g.waitScreen('recap'); await spoiled(g, await g.run(pageProject), 'the same after a reload');
  await g.click('recap-next-year'); await g.waitScreen('tree'); await g.click('tree-back'); await g.waitScreen('recap'); await g.click('recap-next-year'); await g.waitScreen('opening'); await g.choose('opening-pick', 0, 'opening-take'); await g.waitNoScreen(); p = await g.run(pageProject); env.check(p.year === 4 && p.run.kept === true, 'Keep going still works');
  await g.click('menu-button'); await g.waitScreen('menu'); await g.click('run-panel-toggle'); env.check(/Endless Project, kept going after 3 years · No PM\./.test(await g.text('run-length')), 'the Menu does not say completed: ' + await g.text('run-length'));
  // The other order: completed here as far as this browser knew, then the record with the earlier miss arrives.
  const w = await env.game(); await w.page.viewport(1440, 900); await openYear(env, w, { length: 3, year: 3, won: true, record: rows(true, true) }); p = await w.run(pageProject); env.check(p.title === 'Project complete' && await cards(w) === 'Not yet,Completed,Not yet,Not yet', 'without the miss it is complete');
  await menuImport(w, { length: 3, year: 3, won: true, record: (() => { const r = rows(true, false); r.rows[1].ended = '2026-04-01T12:00:00.000Z'; return r; })() }); await spoiled(w, await w.run(pageProject), 'the miss arrives later in a backup'); env.check(await cards(w) === 'Not yet,1 of 3,Not yet,Not yet', 'and the card goes by it');
  env.check(!g.page.errors.length && !w.page.errors.length, 'no page errors ' + g.page.errors.concat(w.page.errors).join(' | '));
};
flows['project-old-save'] = async function (env) {
  // A browser as 24.0 left it: its save (Year 2, Week 7) and its history, no record.
  const text = fs.readFileSync(path.join(ROOT, 'tests/saves/24.0-year-2-mid-year.json'), 'utf8'), old = JSON.parse(text), hist = JSON.stringify(old.history); delete old.history;
  const g = await env.game(); await g.goto('', { stay: true });
  await g.run((a, b) => { localStorage.setItem('idlepm:run', a); localStorage.setItem('idlepm:history', b); }, JSON.stringify(old), hist);
  await g.page.reload(); await g.waitStart(); await g.click('start-continue'); await g.waitNoScreen();
  let p = await g.run(pageProject); const st = await g.run(() => ({ week: window.idlePMState.week, paused: window.idlePMState.paused, bank: window.idlePMState.bonusBank, tree: JSON.stringify(window.idlePMState.tree.levels), feats: window.idlePMState.stats.feats, simMs: window.idlePMState.simMs }));
  env.check(p.run.length === 0 && !p.run.kept && p.year === 2 && st.week === 7 && st.paused && st.bank === old.state.bonusBank && st.tree === JSON.stringify(old.state.tree.levels) && st.simMs === old.state.simMs && st.feats === 'not tracked', 'Year 2, Week 7 goes on as Endless exactly where it was ' + JSON.stringify([p.run.length, st.week, st.simMs]));
  env.check(p.rows.length === 1 && p.rows[0].year === 1 && p.rows[0].won && p.rows[0].length === 0 && p.rows[0].best.built === 'not tracked' && typeof p.rows[0].clicks.hand === 'number', 'the record starts with Year 1, from the history: what it cannot prove is not tracked');
  await openStats(g); await g.waitScreen('stats'); env.check(/Endless Project/.test(await g.text('stats-panel')), 'Stats says Endless'); await g.click('dialog-close'); await g.waitNoScreen();
  await g.run(() => { const real = Date.now.bind(Date); let off = 0; Date.now = () => real() + off; setInterval(() => { off += 8000; }, 200); }); await g.click('pause');
  await g.playUntil(() => window.idlePMState.week === 9 && window.idlePMState.phase === 'running', [], { label: 'Week 9' });
  await g.page.reload(); await g.waitStart(); p = await g.run(pageProject); env.check(p.rows.length === 1, 'filled once, not again after a reload');
  await g.click('start-newrun'); await g.waitScreen('lengths'); p = await g.run(pageProject); env.check(p.best.join() === 'Not yet,Not yet,Not yet,1 year', 'the Endless card: ' + p.best.join()); env.check(!g.page.errors.length, 'no page errors ' + g.page.errors.join(' | '));
};
flows['project-backup'] = async function (env) {
  const g = await env.game(); await g.page.viewport(1440, 900);
  // This browser has two years; the backup three others, one of them the same year with another result.
  const mine = recordOf([{ id: 'a', year: 1, length: 1, won: true }, { id: 'shared', year: 1, length: 3, won: true }]), theirs = recordOf([{ id: 'shared', year: 1, length: 3, won: false }, { id: 'b', year: 1, length: 5, won: true }, { id: 'c', year: 2, project: 'cc', length: 5, won: false }]);
  await g.goto('', { stay: true }); await g.run((t) => localStorage.setItem('idlepm:record', t), JSON.stringify(mine)); await g.page.reload(); await g.waitStart();
  const file = yearSave(projDir(g), { length: 1, year: 1, won: true, project: 'mine', record: theirs });
  await g.page.setFiles('[data-test="import-file"]', file); await g.waitScreen('recap');
  let p = await g.run(pageProject); const ids = (l) => l.map((r) => r.id).sort().join();
  env.check(ids(p.rows) === 'a,b,c,mine,shared' && p.rows.find((r) => r.id === 'shared').won === true && !!p.rows.find((r) => r.id === 'shared').missed, 'both records joined, each year once, the year already here not replaced, only noted as missed in the backup: ' + ids(p.rows));
  await g.click('recap-newrun'); await g.waitScreen('newrun'); await g.click('newrun-submit'); await g.pickLength(0); await g.waitScreen('confirm-new'); await g.click('confirm-replace'); await g.waitScreen('opening'); await g.choose('opening-pick', 0, 'opening-take'); await g.waitNoScreen();
  // The same backup again: the finished year is played from it once more, and nothing is counted twice.
  await g.click('menu-button'); await g.waitScreen('menu'); await g.click('run-panel-toggle'); await g.page.setFiles('[data-test="import-file"]', file); await g.waitScreen('confirm-import'); await g.click('confirm-replace'); await g.waitScreen('recap');
  p = await g.run(pageProject); env.check(ids(p.rows) === 'a,b,c,mine,shared', 'imported again: still each year once');
  // Another tab: it takes control, and the record stays whole.
  const t = new Game(env, await env.page(g.page.ctx)); await t.goto('', { stay: true }); await t.waitStart(); await t.click('start-continue'); await t.waitScreen('recap'); await g.waitPassive(); await sleep(1200);
  p = await t.run(pageProject); env.check(ids(p.rows) === 'a,b,c,mine,shared', 'a second tab adds no row');
  await t.click('recap-export'); let save = null;
  for (let i = 0; i < 50 && !save; i++) { await sleep(100); const f = fs.readdirSync(g.page.ctx.downloadDir).filter((x) => /\.json$/.test(x)); if (f.length) { try { save = JSON.parse(fs.readFileSync(path.join(g.page.ctx.downloadDir, f[0]), 'utf8')); } catch (e) { save = null; } } }
  env.check(save && save.record && ids(save.record.rows) === 'a,b,c,mine,shared' && save.version === 17, 'an exported backup has the whole record');
  // A damaged record: set aside, reported, and what can be read is kept.
  const d = await env.game(); await d.goto('', { stay: true }); const bad = JSON.parse(JSON.stringify(mine)); bad.rows[1].raw = 'x'; await d.run((x) => localStorage.setItem('idlepm:record', x), JSON.stringify(bad)); await d.page.reload(); await d.waitStart();
  const n = await d.run(() => ({ kind: document.getElementById('save-notice').dataset.kind, text: document.getElementById('save-notice').textContent, aside: !!localStorage.getItem('idlepm:record-damaged') }));
  env.check(n.kind === 'record-damaged' && /1 entry/.test(n.text) && /Export damaged record/.test(n.text) && n.aside, 'a damaged record is set aside and reported: ' + n.text);
  // Test options: never recorded.
  const c = await env.game(); await c.startWeek1('seed=4&week=2'); await c.speed('fast'); await c.playUntil(() => window.idlePMState.week === 5, [], { label: 'Week 5' }); p = await c.run(pageProject); env.check(p.run.custom && p.rows !== null && !p.rows.length && !p.moments.length, 'a run with test options leaves the record empty');
  env.check(![g, t, d, c].some((x) => x.page.errors.length), 'no page errors');
};
// Every new screen at 320 x 640, 390 x 844 and 1440 x 900: nothing cut, shrunk or wider than its box, and no sideways scroll.
function pageWhole() {
  const d = document.querySelector('[data-test="dialog"]'), bad = [], b = d.querySelector('[data-test="popup-body"]');
  if (b.scrollWidth > b.clientWidth + 1) bad.push('the body scrolls sideways');
  if (document.documentElement.scrollWidth > innerWidth) bad.push('the page scrolls sideways');
  d.querySelectorAll('.pf-label, #dlg-title, .pf-counter, .pf-intro, .pc-stage, .pc-name, .pc-eff, .fv, .pf-bar button, .next-year, .next-year p, [data-test="project-ended"], [data-test="project-spoiled"], .strip, .strip span, .mb-row, .mb-text').forEach((e) => {
    if (!e.getClientRects().length || e.closest('.tab-sizer')) return;
    const c = getComputedStyle(e), r = e.getBoundingClientRect();
    if (e.scrollWidth > e.clientWidth + 1 && c.display !== 'inline') bad.push('"' + e.textContent.trim().slice(0, 30) + '" is wider than its box (' + e.scrollWidth + ' > ' + e.clientWidth + ')');
    if (c.textOverflow === 'ellipsis' && c.overflowX !== 'visible' && e.scrollWidth > e.clientWidth) bad.push('"' + e.textContent.trim().slice(0, 30) + '" is truncated');
    if (r.left < -1 || r.right > innerWidth + 1) bad.push('"' + e.textContent.trim().slice(0, 30) + '" leaves the screen');
  });
  d.querySelectorAll('[data-test="length-pick"]').forEach((c) => { const r = c.getBoundingClientRect(); c.querySelectorAll('.pc-name, .pc-eff, .pc-ft, .pc-win').forEach((e) => { const q = e.getBoundingClientRect(); if (q.bottom > r.bottom + 2 || q.top < r.top - 2 || q.left < r.left - 6 || q.right > r.right + 6) bad.push(c.dataset.choice + ': ' + e.className + ' leaves the card'); });
    const best = c.querySelector('.fv').getBoundingClientRect(), mark = c.querySelector('.ix2').getBoundingClientRect(); if (best.right > mark.left + 1 && best.bottom > mark.top + 1) bad.push(c.dataset.choice + ': the best result runs into the corner index'); });
  return bad;
}
async function projectSizes(env, w, h) {
  const best = recordOf([{ id: 'one', year: 1, length: 1, won: true }, { id: 'three', year: 2, project: 'p3', length: 3, won: false }, { id: 'long', year: 9, project: 'pl', length: 0, won: true }].map((x) => x));
  best.rows[2].year = 128;
  {
    const phone = w < 761, make = async () => { const g = phone ? await env.touchGame() : await env.game(); g.touch = phone; await (phone ? g.page.mobileViewport(w, h) : g.page.viewport(w, h)); return g; };
    const g = await make(), at = ' at ' + w + 'x' + h, whole = async (x, what) => { await sleep(250); const bad = await x.run(pageWhole); env.check(!bad.length, what + at + ': ' + bad.join('; ')); };
    await g.goto('', { stay: true }); await g.run((t) => localStorage.setItem('idlepm:record', t), JSON.stringify(best)); await g.page.reload(); await g.waitStart();
    env.check(await g.run(() => { const b = document.querySelector('[data-test="start-newrun"]'); return b.scrollWidth <= b.clientWidth + 1 && b.textContent === 'New Project' && b.getClientRects().length === 1 && b.offsetHeight < 60; }), 'the start screen\'s New Project button is whole' + at);
    await startTypeSeedBy(g, '4294967295'); await g.press('start-newrun'); await g.waitScreen('lengths'); await whole(g, 'the length cards');
    env.check((await g.run(pageProject)).best.join() === 'Completed,1 of 3,Not yet,128 years', 'the best results');
    if (w >= 390) { const f = await g.run(pageScroll); env.check(!f.over.length, 'the length cards do not scroll' + at + ' ' + f.over.join()); }
    for (let i = 0; i < 4; i++) { await g.press('length-pick', i, 'dialog'); await whole(g, 'card ' + i + ' selected'); }
    await g.press('length-choose'); await g.pickPm(); await g.waitScreen('opening');
    env.check(await g.run(() => Array.from(document.querySelectorAll('#dialog .pf-label, #dlg-title, #dialog .pf-bar button')).every((e) => e.scrollWidth <= e.clientWidth + 1)), 'the opening pick\'s label, title and buttons are whole' + at); await g.press('opening-back'); await g.waitScreen('pms'); await g.press('dialog-back'); await g.waitScreen('lengths');
    for (const o of [{ length: 5, year: 5, won: true }, { length: 3, year: 2, won: true }, { length: 5, year: 4, won: false }, { length: 3, kept: true, year: 12, won: false }, { length: 3, year: 3, won: true, record: recordOf([{ id: 'project-flow', year: 1, length: 3, won: true }, { id: 'project-flow-y2', project: 'project-flow', year: 2, length: 3, won: false }]) }]) {
      const y = await make(); await y.goto('', { stay: true }); await y.page.setFiles('[data-test="import-file"]', yearSave(projDir(y), Object.assign({}, o, { year: Math.min(o.year, 9) }))); await y.waitScreen('recap'); await whole(y, 'the result of ' + JSON.stringify(Object.assign({}, o, { record: undefined }))); env.check(!!o.record === await y.run(() => !!document.querySelector('[data-test="project-spoiled"]')), 'the line about the missed year only where it belongs');
      if (env.shots) await y.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-result-' + o.length + '-' + o.year + (o.record ? 'spoiled' : o.won ? 'won' : 'missed') + '-' + w + '.png'));
    }
    if (w !== 320 && env.shots) { const f = 'length-cards-' + (phone ? 'phone' : 'desktop') + '.png', c = await make(); await c.goto('', { stay: true }); await c.run((t) => localStorage.setItem('idlepm:record', t), JSON.stringify(best)); await c.page.reload(); await c.waitStart(); await c.press('start-newrun'); await c.waitScreen('lengths'); await sleep(300); await c.page.screenshot(path.join(ROOT, 'screenshots', f)); env.note('saved ' + f); }
    env.check(!g.page.errors.length, 'no page errors ' + g.page.errors.join(' | '));
  }
};
for (const [w, h] of [[320, 640], [390, 844], [1440, 900]]) flows['project-size-' + w] = (env) => projectSizes(env, w, h);
const startTypeSeedBy = (g, t) => g.run((v) => { const i = document.querySelector('[data-test="start-seed"]'); i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); }, t);

// ---------- 26.0: PMs ----------
// The choosing step as the player sees it.
function pagePms() {
  const d = document.querySelector('[data-test="dialog"]'), q = (h) => { const e = d.querySelector('[data-test="' + h + '"]'); return e ? e.textContent.trim() : null; }, prim = d.querySelector('[data-test-primary]'), c = d.querySelector('[data-test="pm-card"]');
  return { screen: d.getAttribute('data-test-screen'), label: (d.querySelector('.pf-label') || {}).textContent, title: (document.getElementById('dlg-title') || {}).textContent, counter: q('popup-counter'), primary: prim && prim.textContent.trim(), off: prim && prim.disabled,
    tiles: Array.from(d.querySelectorAll('[data-test="pm-pick"]'), (e) => e.dataset.choice).join(), sel: Array.from(d.querySelectorAll('[data-test="pm-pick"][aria-checked="true"]'), (e) => e.dataset.choice).join(), shut: Array.from(d.querySelectorAll('[data-test="pm-pick"][data-shut]'), (e) => e.dataset.choice + ':' + e.dataset.shut).join(),
    card: c && c.dataset.pm, name: c && c.querySelector('.pm-name').textContent, sign: q('pm-signature'), ability: q('pm-ability'), down: q('pm-downside'), unlock: q('pm-unlock'), best: q('pm-best'), portrait: c && c.querySelector('[data-portrait]').dataset.portrait };
}
const pageHand = () => { const s = window.idlePMState; return { pm: s.pm || null, run: (JSON.parse(localStorage.getItem('idlepm:run') || 'null') || { run: {} }).run, hand: s.equipped.map((c) => c.familyId + ':' + c.rarity), year: s.year, length: s.length }; };
flows['pm-choose'] = async function (env) {
  const g = await env.game(); await g.page.viewport(1440, 900); await g.goto('', { stay: true }); await startTypeSeed(env, g, '4242');
  await g.click('start-newrun'); await g.waitScreen('lengths'); env.check(await g.run(() => document.querySelector('.pf-label').textContent) === 'New Project · 1 of 2', 'the length is step 1 of 2');
  await g.click('length-pick', 1, 'dialog'); await g.click('length-choose'); await g.waitScreen('pms');
  let p = await g.run(pagePms);
  env.check(p.title === "Who's running it?" && p.label === 'New Project · 2 of 2' && p.tiles === PM_TILES.join() && /3 \/ 10/.test(p.counter) && p.shut === ['hank', 'priya', 'rosalind', 'mina', 'vic', 'gordon', 'peg'].map((x) => x + ':locked').join(), 'No PM, the ten PMs and Random; seven are locked ' + JSON.stringify(p));
  const names = { none: 'Start with no PM', dana: 'Start with Dana', theo: 'Start with Theo', jules: 'Start with Jules', random: 'Start with a random PM' };
  for (const id of ['none', 'dana', 'theo', 'jules', 'random']) {
    await g.click('pm-pick', PM_TILES.indexOf(id), 'dialog'); p = await g.run(pagePms);
    env.check(p.sel === id && p.card === id && p.portrait === id && p.primary === names[id] && !p.off, id + ' selected, its card shown: ' + p.primary);
    if (!(id === 'none' || id === 'random')) env.check(!!p.sign && !!p.ability && (id === 'dana') === /None$/.test(p.down), id + ': signature card, favorite ability, and its downside or None');
    await g.click('pm-choose'); await g.waitScreen('opening'); const h = await g.run(pageHand), got = h.pm ? h.pm.id : 'none';
    env.check(id === 'random' ? ['dana', 'theo', 'jules'].indexOf(got) >= 0 : got === id, 'started with ' + got); env.check((h.run.pm || 'none') === got && h.run.length === 3 && h.run.seed === 4242 && h.hand.join() === (h.pm ? 'pm-' + got + ':C' : ''), 'saved, and the signature card is in the hand: ' + h.hand);
    env.check(!!h.pm === (await g.count('opening-signature') === 1), 'the opening pick says so');
    await g.click('opening-back'); await g.waitScreen('pms'); p = await g.run(pagePms); env.check(p.sel === got, 'Back: ' + got + ' still selected'); await g.click('dialog-back'); await g.waitScreen('lengths');
    let q = await g.run(pageProject); env.check(q.sel === '3' && /4242/.test(q.counter) && !q.run, 'Back again: 3 years and the seed kept, nothing saved'); await g.click('length-choose'); await g.waitScreen('pms'); env.check((await g.run(pagePms)).sel === got, 'and forward: ' + got + ' kept');
  }
  // Back to the start screen and forward again: everything is still there.
  await g.click('pm-pick', 2, 'dialog'); await g.click('dialog-back'); await g.waitScreen('lengths'); await g.click('dialog-back'); await g.waitStart(); env.check((await g.run(pageStart)).seed === '4242', 'the seed is still typed');
  await g.click('start-newrun'); await g.waitScreen('lengths'); env.check((await g.run(pageProject)).sel === '3', 'the length kept'); await g.click('length-choose'); await g.waitScreen('pms'); env.check((await g.run(pagePms)).sel === 'theo', 'the PM kept');
  // A locked one.
  await g.click('pm-pick', PM_TILES.indexOf('hank'), 'dialog'); p = await g.run(pagePms); env.check(p.off && p.primary === 'Not unlocked yet' && /Finish 14 Jobs in Construction in one week/.test(p.unlock) && p.best === 'Best so far 0 / 14', 'a locked PM says how to unlock it and cannot be chosen ' + JSON.stringify([p.unlock, p.best]));
  await g.run(() => document.querySelector('[data-test="pm-pick"][aria-checked="true"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))); await sleep(200); env.check((await g.run(pagePms)).screen === 'pms' && await g.run(() => !window.idlePMState), 'nor with Enter');
  // The keys go through the tiles.
  await g.page.key('ArrowRight'); env.check((await g.run(pagePms)).sel === 'priya', 'the arrows move the selection'); env.check(!g.page.errors.length, 'no page errors ' + g.page.errors.join(' | '));
};
// Unlocked PMs that come later, best results so far, and a new unlock said once.
flows['pm-unlocks'] = async function (env) {
  const g = await env.game(); await g.page.viewport(1440, 900); const rec = recordOf([{ id: 'p1', project: 'p1', year: 1, length: 0, won: true }, { id: 'p1-y2', project: 'p1', year: 2, length: 0, won: true }]); rec.rows[0].best.built = 11; rec.rows[0].bankEnd = 12345;
  await g.goto('', { stay: true }); await g.run((t) => localStorage.setItem('idlepm:record', t), JSON.stringify(rec)); await g.page.reload(); await g.waitStart(); await g.click('start-newrun'); await g.pickLengthOnly(0);
  const card = async (id) => { await g.click('pm-pick', PM_TILES.indexOf(id), 'dialog'); return g.run(pagePms); };
  let p = await card('peg'); env.check(p.best === 'Best so far 2 / 3' && p.off, 'Peg: ' + p.best); p = await card('hank'); env.check(p.best === 'Best so far 11 / 14', 'Hank: ' + p.best);
  p = await card('gordon'); env.check(!p.off && p.primary === 'Start with Gordon' && !p.unlock && await g.run(() => !document.querySelector('[data-test="pm-card"] .pmw-locked')), 'Gordon, proved by an old bank, can be played at once: ' + p.primary);
  await g.click('pm-pick', 1, 'dialog'); await g.click('pm-choose'); await g.waitScreen('opening'); await g.choose('opening-pick', 0, 'opening-take'); await g.waitNoScreen(); await g.click('main-action');
  const said = () => g.run(() => Array.from(document.querySelectorAll('[data-test="pm-news"]'), (e) => e.textContent.trim()));
  const week = async (n) => { await g.run(() => { const s = window.idlePMState; s.schedule = {}; s.simMs = window.IdlePM.engine.weekMs(s) * .985; }); await g.playUntil(() => /draft|week-ready/.test(document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen') || ''), [], { label: 'report ' + n }); };
  await g.run(() => { window.idlePMState.stats.feats.built = 14; });
  await week(1); let t = await said(); env.check(t.length === 1 && /New PM: Hank\..*Achievement earned: Boots On\./.test(t[0]), 'the next week report says a new one with its achievement, and not Gordon, who was in the message about the old record: ' + t.join(' | '));
  if ((await g.status()).screen === 'draft') { await g.choose('draft-pick', 0, 'draft-take'); await g.waitScreen('week-ready'); } await g.click('report-start'); await g.waitNoScreen(); await week(2); t = await said(); env.check(!t.length, 'and the one after does not');
  env.check(!g.page.errors.length, 'no page errors ' + g.page.errors.join(' | '));
};
const pageBoardPm = () => { const e = document.querySelector('[data-test="pm-portrait"]'), m = document.querySelector('[data-test="pm-meter"]'), r = (x) => { const b = x.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
  if (!e || !e.getClientRects().length) return null; return { mood: e.querySelector('[data-mood]').dataset.mood, who: e.querySelector('[data-portrait]').dataset.portrait, box: r(e), meter: m.getClientRects().length ? Object.assign(r(m), { pct: Number(m.dataset.pct) }) : null, home: document.getElementById('h-pm').classList.contains('in-score') ? 'score' : 'clock', anim: document.querySelector('#h-pm').getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length }; };
const PMB = require(path.join(ROOT, 'src/pms.js')).BALANCE;
flows['pm-board'] = async function (env) {
  const g = await env.game(); await g.page.viewport(1440, 900); await g.goto('seed=4&week=600', { pm: 'dana' }); await g.waitScreen('opening'); await g.choose('opening-pick', 0, 'opening-take'); await g.waitNoScreen(); await g.click('main-action'); await sleep(300);
  const mood = async (want, what) => { await g.waitFor((w) => { const e = document.querySelector('[data-test="pm-portrait"] [data-mood]'); return e && e.dataset.mood === w; }, [want], 5000, what + ': ' + want); };
  await mood('calm', 'after Monday\'s start'); let p = await g.run(pageBoardPm); env.check(p && p.who === 'dana' && p.mood === 'calm' && p.home === 'clock' && !p.meter, 'Dana beside the clock, calm, no meter ' + JSON.stringify(p));
  // An ability fired: go, then calm.
  await g.run(() => { const s = window.idlePMState, L = window.IdlePM.engine.abilities.LIST.find((a) => a.id === 'spare-crew'); s.tree.levels[L.node] = 1; s.abilities.slots[0] = 'spare-crew'; }); await sleep(400);
  await g.click('ability-slot', 0); await mood('go', 'an ability fired'); await mood('calm', 'after a moment');
  const cd = await g.run(() => window.IdlePM.engine.cooldownLeft(window.idlePMState, 'spare-crew')); env.check(cd > 9 && cd <= 10.01, 'Dana: ready again in 10 weeks, not 12: ' + cd);
  // A month met, a month missed.
  const month = async (met) => { await g.run((m) => { const s = window.idlePMState, E = window.IdlePM.engine; s.monthResults.push(Object.assign({}, { month: 'January', met: m, rawPassings: 1, target: 1 })); }, met); };
  await month(true); await mood('win', 'a month met'); await mood('calm', 'after it'); await month(false); await mood('lose', 'a month missed'); await mood('calm', 'after it'); await g.run(() => { window.idlePMState.monthResults.length = 0; });
  // An Escalation beaten.
  await g.run(() => { const s = window.idlePMState, sp = s.special; sp.seq++; sp.events = sp.events.concat([{ seq: sp.seq, what: 'bossCleared', jobId: s.jobs[0].id, amount: 5 }]).slice(-6); }); await mood('win', 'an Escalation beaten'); await mood('calm', 'after it');
  // The card.
  await g.click('pm-portrait'); await g.waitScreen('pm'); const c = await g.run(pagePms); env.check(c.card === 'dana' && c.sign.indexOf(PMB.dana.tiers.C + '%') > 0 && /10 weeks/.test(c.ability) && await g.run(() => window.idlePMState.paused), 'the portrait opens the PM\'s card, the week waits ' + c.sign); await g.click('dialog-close'); await g.waitNoScreen(); env.check(!await g.run(() => window.idlePMState.paused), 'and goes on after');
  // Jules' meter.
  const j = await env.game(); await j.page.viewport(1440, 900); await j.goto('seed=4&week=600', { pm: 'jules' }); await j.waitScreen('opening'); await j.choose('opening-pick', 0, 'opening-take'); await j.waitNoScreen(); await j.click('main-action'); await sleep(300);
  p = await j.run(pageBoardPm); env.check(p.meter && p.meter.pct === 0 && p.meter.l >= p.box.r - 1, 'the meter stands beside the portrait, empty');
  const tile = () => j.run(() => { const s = window.idlePMState, x = s.jobs.find((y) => y.stage === 'ce' && window.IdlePM.engine.followUpView(s, y.id).available), e = document.querySelector('.tile[data-job="' + x.id + '"]') || document.querySelector('[data-job="' + x.id + '"]'), r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const at = await tile(); for (let i = 0; i < 8; i++) await j.page.click(at.x, at.y); await sleep(250); p = await j.run(pageBoardPm); env.check(p.meter.pct === Math.min(PMB.jules.tiers.C, 7 * PMB.jules.step), 'eight quick clicks: +' + p.meter.pct + '%');
  await j.waitFor(() => document.querySelector('[data-test="pm-meter"]').dataset.pct === '0', [], 4000, 'the streak is gone after 2 seconds');
  // No PM: no portrait.
  const n = await env.game(); await n.page.viewport(1440, 900); await n.startWeek1('seed=4&week=600'); await sleep(300); env.check(await n.run(pageBoardPm) === null, 'No PM: no portrait on the board');
  // Low motion: the pose changes, nothing moves.
  const l = await env.calmGame(); await l.page.viewport(1440, 900); await l.goto('seed=4&week=600', { pm: 'theo' }); await l.waitScreen('opening'); await l.choose('opening-pick', 0, 'opening-take'); await l.waitNoScreen(); await l.click('main-action'); await sleep(300);
  await l.run(() => { window.idlePMState.monthResults.push({ month: 'January', met: true, rawPassings: 1, target: 1 }); }); await l.waitFor(() => document.querySelector('[data-test="pm-portrait"] [data-mood]').dataset.mood === 'win', [], 3000, 'win'); p = await l.run(pageBoardPm); env.check(p.anim === 0, 'low motion: the pose changes without movement (' + p.anim + ')');
  env.check(![g, j, n, l].some((x) => x.page.errors.length), 'no page errors ' + g.page.errors.concat(j.page.errors, l.page.errors).join(' | '));
};
// Dana's Mondays: her portrait shows "go" as each one starts, the bottleneck's head says "+10%" (the other cards' own way) and the
// card in the hand ON; from Tuesday on none of it. On the phone the open milestone's head says it.
flows['pm-monday'] = async function (env) {
  const seen = () => { const s = window.idlePMState, E = window.IdlePM.engine; return { at: E.bottleneck(s), day: Math.floor(s.simMs / E.weekMs(s) * 5), ws: Array.from(document.querySelectorAll('[data-test="work-speed"]')).filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(), h = e.closest('.col-head').getBoundingClientRect(); return { st: e.closest('.col').dataset.stage, t: e.firstChild.textContent, whole: r.left >= h.left - 1 && r.right <= Math.min(h.right, innerWidth) + 1 && r.bottom <= h.bottom + 1 }; }), tag: document.querySelectorAll('[data-test="card-tag"][data-tag="on"]').length }; };
  for (const [w, h] of [[1440, 900], [1101, 800], [390, 844], [320, 640]]) {
    const phone = w < 601, at = w + 'x' + h + ': ', g = phone ? await env.touchGame() : await env.game(); g.touch = phone; await (phone ? g.page.mobileViewport(w, h) : g.page.viewport(w, h));
    await g.goto('seed=4&week=600', { pm: 'dana' }); await g.waitScreen('opening'); await g.choose('opening-pick', 0, 'opening-take'); await g.waitNoScreen(); await g.press('main-action');
    const mood = (m) => g.waitFor((m) => document.querySelector('[data-test="pm-portrait"] [data-mood]').dataset.mood === m, [m], 5000, at + m);
    await mood('go'); await mood('calm');
    await g.run(() => { const s = window.idlePMState; s.schedule = {}; s.equipped = s.equipped.filter((c) => c.familyId === 'pm-dana'); }); await sleep(400);
    const neck = await g.run(() => window.IdlePM.engine.bottleneck(window.idlePMState)); env.check(!!neck, at + 'there is a bottleneck');
    if (phone) { await g.run((st) => document.querySelector('[data-test="stage-tab"][data-stage="' + st + '"]').click(), neck); await sleep(400); }
    let v = await g.run(seen); env.check(v.day === 0 && v.ws.length === 1 && v.ws[0].st === v.at && v.ws[0].t === '+' + PMB.dana.tiers.C + '%' && v.ws[0].whole && (phone || v.tag === 1), at + 'Monday: shown on the bottleneck ' + JSON.stringify(v));
    if (env.shots) await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-monday-' + w + '.png'));
    await g.run(() => { const s = window.idlePMState; s.simMs = window.IdlePM.engine.weekMs(s) * .21; }); await sleep(500); v = await g.run(seen); env.check(v.day === 1 && !v.ws.length && !v.tag, at + 'Tuesday: nothing ' + JSON.stringify(v));
    env.check(await g.run(() => document.querySelector('[data-test="pm-portrait"] [data-mood]').dataset.mood) === 'calm', at + 'and calm');
    // The next Monday.
    if (w === 1440) {
      await g.run(() => { const s = window.idlePMState; s.simMs = window.IdlePM.engine.weekMs(s) * .985; }); await g.playUntil(() => /draft|week-ready/.test(document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen') || ''), [], { label: 'the report' });
      if ((await g.status()).screen === 'draft') { await g.choose('draft-pick', 0, 'draft-take'); await g.waitScreen('week-ready'); } await g.click('report-start'); await mood('go'); await mood('calm');
    }
    env.check(!g.page.errors.length, at + 'no page errors ' + g.page.errors.join(' | '));
  }
};
// Fast clicks by hand as Jules, about ten a second, on the Job's name and on its middle, without and with robots, at two speeds. Every
// frame: no number lies on another, on the Job's name or on the milestone's head, and none leaves its card. Every click counts,
// shown or not; the streak rises with all of them.
async function pmClicks(env, w, h) {
  const phone = w < 601, at = w + 'x' + h + ': ', g = phone ? await env.touchGame() : await env.game(); g.touch = phone; await (phone ? g.page.mobileViewport(w, h) : g.page.viewport(w, h));
  await g.goto('seed=4&week=600', { pm: 'jules' }); await g.waitScreen('opening'); await g.choose('opening-pick', 0, 'opening-take'); await g.waitNoScreen(); await g.press('main-action'); await sleep(400);
  for (const [speed, bots, where] of [[0, 0, '.t-name'], [2, 0, '.t-foot'], [0, 1, '.t-name'], [2, 1, '.t-foot']]) {
    const id = await g.run((speed, bots) => { const s = window.idlePMState, T = window.IdlePM.tree; s.timeSpeed = s.config.timeSpeeds[speed]; T.nodes('ce').filter((d) => d.effect && /^auto/.test(d.effect.type)).forEach((d) => { s.tree.levels[d.id] = bots ? T.cap(s, d.id) : 0; }); s.jobs.forEach((j) => { if (j.stage === 'ce' && j.cur && j.cur.active) { j.cur.work = 500; j.cur.progress = 0; } }); return document.querySelector('[data-test="stage-ce"] [data-follow-up]').dataset.followUp; }, speed, bots); await sleep(1000);
    const p = await g.run((id, where) => { const w = window.__fast = { on: true, frames: 0, most: 0, seen: new Set(), bad: {}, n0: window.idlePMState.stats.input.mouse, free: 0, freeShown: 0 }, tile = () => document.querySelector('[data-follow-up="' + id + '"]');
      const text = (e) => { const n = document.createRange(); n.selectNodeContents(e); return n.getBoundingClientRect(); }, hit = (a, b) => a.left < b.right - .5 && b.left < a.right - .5 && a.top < b.bottom - .5 && b.top < a.bottom - .5;
      (function f() { if (!w.on) return; w.frames++; const t = tile(), c = t.getBoundingClientRect(), name = text(t.querySelector('.t-name')), head = document.querySelector('[data-test="stage-ce"] .col-head').getBoundingClientRect(), all = Array.from(document.querySelectorAll('.fx-bubble')).filter((e) => +getComputedStyle(e).opacity > .12).map((e) => ({ e, b: e.getBoundingClientRect() })), hand = all.filter((x) => x.e.classList.contains('hand'));
        w.most = Math.max(w.most, hand.length); hand.forEach((x) => { w.seen.add(x.e); all.forEach((y) => { if (y !== x && hit(x.b, y.b)) w.bad['on another: ' + y.e.className] = [x.e.textContent, y.e.textContent]; }); if (hit(x.b, name)) w.bad['over the name'] = x.e.textContent; if (hit(x.b, head)) w.bad['over the head'] = x.e.textContent; if (x.b.left < c.left || x.b.right > c.right || x.b.top < c.top || x.b.bottom > c.bottom) w.bad['leaves the card'] = x.e.textContent; });
        requestAnimationFrame(f); })();
      // At every press: was the card free of numbers, and did the press show one?
      const now = () => Array.from(document.querySelectorAll('.fx-bubble')).filter((e) => !e.classList.contains('auto')); if (window.__press) removeEventListener('pointerdown', window.__press, true); addEventListener('pointerdown', window.__press = () => { if (!w.on || now().length) return; w.free++; setTimeout(() => { if (now().length) w.freeShown++; }); }, true);
      const r = tile().querySelector(where).getBoundingClientRect(); return { x: Math.round(r.left + Math.min(60, r.width / 2)), y: Math.round(r.top + r.height / 2) }; }, id, where);
    const N = 24, t0 = Date.now(); for (let i = 0; i < N; i++) { if (phone) { await g.page.touchDown(p.x, p.y); await g.page.touchUp(); } else await g.page.click(p.x, p.y); await sleep(Math.max(0, t0 + (i + 1) * 95 - Date.now())); } const took = Date.now() - t0;
    const v = await g.run(() => { const w = window.__fast; w.on = false; return { frames: w.frames, most: w.most, shown: w.seen.size, free: w.free, freeShown: w.freeShown, bad: w.bad, clicks: window.idlePMState.stats.input.mouse - w.n0, streak: window.IdlePM.pms.streak(window.idlePMState).pct }; });
    env.check(v.clicks === N && !Object.keys(v.bad).length, at + 'speed ' + speed + (bots ? ', robots' : '') + ': all ' + N + ' clicks count, no number on another, the name or outside ' + JSON.stringify(v));
    env.check(v.shown >= 2 && v.free >= 1 && v.freeShown === v.free && v.streak > 0, at + 'every press on a card free of numbers shows its own (how many that is depends on the milliseconds), and the streak runs ' + JSON.stringify(v)); env.note(at + (N * 1000 / took).toFixed(1) + ' clicks a second, ' + v.shown + ' of ' + N + ' numbers shown, ' + v.most + ' at once');
    if (env.shots && !bots && speed === 0) { for (let i = 0; i < 8; i++) { if (phone) { await g.page.touchDown(p.x, p.y); await g.page.touchUp(); } else await g.page.click(p.x, p.y); await sleep(90); } await g.page.screenshot(path.join(ROOT, 'screenshots', phone ? env.shotPrefix + '-fast-' + w + '.png' : 'pm-board-desktop.png'), { midAnimation: true }); }
    await sleep(1000);
  }
  env.check(!g.page.errors.length, 'no page errors ' + g.page.errors.join(' | '));
}
[[1440, 900], [1101, 800], [390, 844], [320, 640]].forEach((s) => { flows['pm-clicks-' + s[0]] = (env) => pmClicks(env, s[0], s[1]); });
// The signature card: in the hand, upgraded, replaced, and back in Year 2 at its tier.
flows['pm-hand'] = async function (env) {
  const g = await env.game(); await g.page.viewport(1440, 900); await g.goto('seed=4&week=2', { pm: 'theo', length: 3 }); await g.waitScreen('opening'); await g.choose('opening-pick', 0, 'opening-take'); await g.waitNoScreen();
  const chip = () => g.run(() => { const c = document.querySelector('#perks .mcard.sign'); return c && { top: c.querySelector('[data-test="mini-top"]').textContent, name: c.querySelector('.perk-name').textContent, label: c.getAttribute('aria-label') }; });
  let c = await chip(); env.check(c && /^CSignature$/.test(c.top) && /Macros/.test(c.name) && /^Signature card/.test(c.label), 'marked in the hand ' + JSON.stringify(c));
  await g.click('main-action'); await g.speed('fast'); const draft = async () => { await g.playUntil(() => window.idlePMState.phase === 'draft' && document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen') === 'draft', [], { label: 'a draft' }); };
  await draft(); env.check(await g.run(() => !document.querySelector('[data-test="draft-pick"][data-perk-face^="pm-"]')), 'never in a draft'); await g.run(() => { window.idlePMState.tokens = 2; }); await g.click('report-minimize'); await g.waitNoScreen(); await g.click('main-action'); await g.waitScreen('draft');
  await g.click('draft-upgrade'); await g.waitScreen('upgrade'); const i = await g.run(() => Array.from(document.querySelectorAll('[data-test="upgrade-select"]')).findIndex((e) => /Macros/.test(e.textContent))); env.check(i >= 0, 'the signature card can be upgraded'); await g.click('upgrade-select', i, 'dialog');
  env.check(await g.run(() => !!document.querySelector('[data-test="dialog"] .pcard.sign [data-portrait="theo"]')), 'the full card shows the portrait in its window'); await g.click('upgrade-confirm'); let h = await g.run(pageHand); env.check(h.hand[0] === 'pm-theo:B' && h.pm.tier === 'B', 'upgraded to B ' + h.hand);
  // Replaced: a full hand, then the signature card goes.
  await g.waitScreen('week-ready'); await g.click('report-start'); await g.waitNoScreen(); await draft(); await g.run(() => { const s = window.idlePMState, have = s.equipped.map((x) => x.familyId), offered = s.draft.offered.map((x) => x.familyId); s.config.cardFamilies.filter((f) => f.kind === 'year' && have.indexOf(f.id) < 0 && offered.indexOf(f.id) < 0).slice(0, 6 - s.equipped.length).forEach((f) => s.equipped.push({ familyId: f.id, rarity: 'C' })); const f = s.config.cardFamilies.find((x) => x.kind === 'year' && !s.equipped.some((e) => e.familyId === x.id)); s.draft.offered[0] = { familyId: f.id, rarity: 'A' }; });
  await g.click('report-minimize'); await g.waitNoScreen(); await g.click('main-action'); await g.waitScreen('draft'); await g.choose('draft-pick', 0, 'draft-take'); await g.waitScreen('replace'); const k = await g.run(() => Array.from(document.querySelectorAll('[data-test="replace-pick"]')).findIndex((e) => /Macros/.test(e.textContent))); await g.click('replace-pick', k, 'dialog'); await g.click('replace-confirm');
  h = await g.run(pageHand); env.check(!h.hand.some((x) => /^pm-/.test(x)) && h.pm.tier === 'B', 'replaced: gone from the hand, its tier kept'); await g.waitScreen('week-ready'); await g.click('report-start'); await g.waitNoScreen(); env.check(await chip() === null, 'and from the board');
  await g.click('pm-portrait'); await g.waitScreen('pm'); env.check(/until next year, when it returns at tier B/.test(await g.text('pm-gone')), 'the PM\'s card says when it returns'); await g.click('dialog-close'); await g.waitNoScreen();
  // The year's end: the stamp, then Year 2 with the card back at B.
  const year = () => g.run(() => { const s = window.idlePMState, E = window.IdlePM.engine; s.week = E.totalWeeks(s); s.runTotals.rawPassings = 9e5; s.totals.rawPassings = 9e5; while (s.monthResults.length < 11) s.monthResults.push({ month: 'x', met: true, rawPassings: 1, target: 1, bonusPassings: 0, payout: 0, pushes: [] }); s.schedule = {}; s.simMs = E.weekMs(s) * .985; });
  await year(); await g.playUntil(() => document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen') === 'recap' && window.idlePMState.runComplete, [], { label: 'the year\'s end' });
  await g.waitScreen('recap');
  const r = await g.run(() => { const e = document.querySelector('[data-test="year-pm"]'); return { pm: e.dataset.pm, stamp: e.querySelector('[data-test="year-stamp"]').textContent, mood: e.querySelector('[data-mood]').dataset.mood }; }); env.check(r.pm === 'theo' && r.stamp === 'YEAR PASSED' && r.mood === 'win', 'the year\'s result has Theo and the stamp ' + JSON.stringify(r));
  await g.click('recap-next-year'); await g.waitFor(() => /tree|opening/.test(document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen') || ''), [], 5000, 'the tree or the opening pick'); if ((await g.status()).screen === 'tree') { await g.click('tree-back'); await g.waitScreen('recap'); await g.click('recap-next-year'); } await g.waitScreen('opening');
  h = await g.run(pageHand); env.check(h.year === 2 && h.hand.join() === 'pm-theo:B', 'Year 2: back, at B, before the opening pick ' + h.hand); await g.choose('opening-pick', 0, 'opening-take'); await g.waitNoScreen(); c = await chip(); env.check(/^BSignature/.test(c.top), 'and in the hand on the board');
  await g.page.reload(); await g.waitStart(); await g.click('start-continue'); await g.waitNoScreen(); h = await g.run(pageHand); env.check(h.hand[0] === 'pm-theo:B' && h.pm.id === 'theo', 'the same after a reload');
  env.check(!g.page.errors.length, 'no page errors ' + g.page.errors.join(' | '));
};
// The PM in the year's result, "Same choices again", Keep going, Stats, History and the length cards.
flows['pm-results'] = async function (env) {
  const g = await env.game(); await g.page.viewport(1440, 900); await openYear(env, g, { length: 5, year: 2, won: false, pm: 'jules' });
  const stamp = (x) => x.run(() => { const e = document.querySelector('[data-test="year-pm"]'); return e.dataset.pm + '|' + e.querySelector('[data-test="year-stamp"]').textContent + '|' + e.querySelector('[data-mood]').dataset.mood + '|' + document.querySelector('.pf-label').textContent; });
  env.check(await stamp(g) === 'jules|YEAR MISSED|lose|5-year Project · Jules · year result', 'a missed year: ' + await stamp(g)); await g.click('recap-year-stats'); await g.waitScreen('stats'); env.check(/Jules/.test(await g.text('stats-panel')), 'Stats names the PM'); await g.click('dialog-close'); await g.waitScreen('recap');
  await g.click('recap-same'); await g.waitScreen('confirm-new'); env.check(/Jules/.test(await g.text('popup-body')), 'the confirmation names the PM'); await g.click('confirm-replace'); await g.waitScreen('opening'); let h = await g.run(pageHand); env.check(h.pm.id === 'jules' && h.run.length === 5 && h.hand.join() === 'pm-jules:C', 'Same choices again keeps the PM, at C'); await g.click('opening-back'); await g.waitScreen('pms'); await g.click('dialog-back'); await g.waitScreen('lengths');
  env.check(await g.run(() => (document.querySelector('[data-choice="5"] [data-test="length-best-pm"]') || {}).textContent) === '· Jules', 'the length card says who ran the best one'); await g.click('dialog-back'); await g.waitStart(); await g.click('start-history'); await g.waitScreen('history'); env.check(await g.text('history-pm') === 'Jules', 'History names the PM');
  const k = await env.game(); await k.page.viewport(1440, 900); await openYear(env, k, { length: 1, year: 1, won: true, pm: 'dana' }); env.check(await stamp(k) === 'dana|PROJECT COMPLETE|win|1-year Project · Dana · year result', 'complete: ' + await stamp(k)); await k.click('recap-next-year'); await k.waitScreen('tree'); await k.click('tree-back'); await k.waitScreen('recap'); await k.click('recap-next-year'); await k.waitScreen('opening'); h = await k.run(pageHand); env.check(h.pm.id === 'dana' && h.run.kept && h.hand[0] === 'pm-dana:C', 'Keep going keeps the PM');
  const n = await env.game(); await n.page.viewport(1440, 900); await openYear(env, n, { length: 3, year: 1, won: true }); env.check(await stamp(n) === 'none|YEAR PASSED|win|3-year Project · No PM · year result', 'No PM: the five robots ' + await stamp(n));
  env.check(![g, k, n].some((x) => x.page.errors.length), 'no page errors ' + g.page.errors.concat(k.page.errors, n.page.errors).join(' | '));
};
// Nothing cut, shrunk or truncated: the choosing step, the PM's card, the board and the results at one size.
function pagePmWhole() {
  const bad = [], d = document.querySelector('[data-test="dialog"]'), open = d.hasAttribute('data-test-screen'), sel = open ? '.pf-label, #dlg-title, .pf-counter, .pf-bar button, .pm-tile > b, .pm-card *:not(svg *):not(.cf *):not(.cf-fill *), .pm-news p, .mb-text, .strip span' : '#h-month, #h-weekline, #h-day, .score-head .label, .score-chip b, .score-chip .label, .bonus-counter b, .bonus-counter .label, .hud-buttons button, #perks .perk-name, #perks .rar-label';
  (open ? d : document).querySelectorAll(sel).forEach((e) => { if (!e.getClientRects().length || e.closest('.tab-sizer') || !e.textContent.trim() || e.closest('.sr-only')) return; const c = getComputedStyle(e), r = e.getBoundingClientRect(); if (c.display !== 'inline' && e.scrollWidth > e.clientWidth + 1) bad.push('"' + e.textContent.trim().slice(0, 30) + '" is wider than its box (' + e.scrollWidth + ' > ' + e.clientWidth + ')'); if (r.left < -1 || r.right > innerWidth + 1) bad.push('"' + e.textContent.trim().slice(0, 30) + '" leaves the screen'); });
  if (open) d.querySelectorAll('.pm-card').forEach((c) => { const r = c.getBoundingClientRect(); c.querySelectorAll('dl, .pm-name, .pm-role, .pmw').forEach((e) => { const q = e.getBoundingClientRect(); if (q.bottom > r.bottom - 6 || q.right > r.right - 4 || q.left < r.left + 4) bad.push(c.dataset.pm + ': ' + (e.className || 'its text') + ' leaves the card'); }); const f = c.querySelector('.pmw').getBoundingClientRect(), t = c.querySelector('dl'); if (f.height < 60) bad.push(c.dataset.pm + ': the portrait has only ' + Math.round(f.height) + 'px'); });
  if (document.documentElement.scrollWidth > innerWidth) bad.push('the page scrolls sideways'); return bad;
}
const pagePmClear = () => { const e = document.getElementById('h-pm'), b = e.getBoundingClientRect(), hit = []; const texts = document.querySelectorAll('.clock-hud, #h-score > *:not(.fr):not(.score-row):not(.pin), .score-row > *:not(#h-pm), .hud-buttons, #strip, .stab'); texts.forEach((t) => { const r = t.getBoundingClientRect(); if (r.width && r.left < b.right - .5 && r.right > b.left + .5 && r.top < b.bottom - .5 && r.bottom > b.top + .5) hit.push(t.id || t.className); }); return { hit, home: e.classList.contains('in-score') ? 'score' : 'clock', w: Math.round(b.width), h: Math.round(b.height) }; };
async function pmSizes(env, w, h) {
  const phone = w < 601, make = async () => { const g = phone ? await env.touchGame() : await env.game(); g.touch = phone; await (phone ? g.page.mobileViewport(w, h) : g.page.viewport(w, h)); return g; }, at = ' at ' + w + 'x' + h;
  const g = await make(), whole = async (x, what) => { await sleep(200); const bad = await x.run(pagePmWhole); env.check(!bad.length, what + at + ': ' + bad.join('; ')); }, shot = async (x, n) => { if (env.shots) { await x.page.screenshot(path.join(ROOT, 'screenshots', n)); env.note('saved ' + n); } };
  const rec = recordOf([{ id: 'x', year: 1, length: 0, won: true }]); rec.rows[0].bankEnd = 9000; await g.goto('', { stay: true }); await g.run((t) => localStorage.setItem('idlepm:record', t), JSON.stringify(rec)); await g.page.reload(); await g.waitStart(); await startTypeSeedBy(g, '4'); await g.press('start-newrun'); await g.pickLengthOnly(3);
  if (w === 1440) await shot(g, 'pm-choose-desktop.png'); if (w === 390) await shot(g, 'pm-choose-phone.png');
  const hs = []; for (let i = 0; i < 12; i++) { await g.press('pm-pick', i, 'dialog'); await whole(g, PM_TILES[i] + ' selected'); hs.push(await g.run(() => Math.round(document.querySelector('[data-test="dialog"]').getBoundingClientRect().height))); }
  if (!phone) env.check(new Set(hs).size === 1, 'the popup keeps its size ' + hs.join());
  await g.press('pm-pick', 3, 'dialog'); await g.press('pm-choose'); await g.waitScreen('opening'); await whole(g, 'the opening pick'); await g.choose('opening-pick', 0, 'opening-take'); await g.waitNoScreen(); await g.press('main-action'); await sleep(400);
  // The board with its longest texts: the longest month, big numbers.
  await g.run(() => { const s = window.idlePMState; s.week = 34; s.totals.rawPassings = 45678; s.monthStart = undefined; s.bonusBank = 98765; }); await sleep(500); await whole(g, 'the board'); const c = await g.run(pagePmClear); env.check(!c.hit.length, 'the portrait is over nothing' + at + ' ' + JSON.stringify(c)); env.note(w + ': portrait by the ' + c.home + ' (' + c.w + 'x' + c.h + ')'); await shot(g, env.shotPrefix + '-pm-board-' + w + '.png');
  await g.press('pm-portrait'); await g.waitScreen('pm'); await whole(g, 'the PM\'s card'); await shot(g, env.shotPrefix + '-pm-card-' + w + '.png');
  for (const o of [{ length: 5, year: 5, won: true, pm: 'theo' }, { length: 3, year: 1, won: false, pm: 'jules' }, { length: 1, year: 1, won: true }]) { const y = await make(); await y.goto('', { stay: true }); await y.page.setFiles('[data-test="import-file"]', yearSave(projDir(y), Object.assign({ record: rec }, o))); await y.waitScreen('recap'); await whole(y, 'the result with ' + (o.pm || 'no PM')); await shot(y, env.shotPrefix + '-pm-result-' + (o.pm || 'none') + '-' + w + '.png'); }
  { const a = await make(), ch = []; await a.goto('', { stay: true }); await a.run(pageAllPms); await a.page.reload(); await a.waitStart(); await a.press('start-newrun'); await a.pickLengthOnly(3); for (let i = 0; i < 12; i++) { await a.press('pm-pick', i, 'dialog'); await whole(a, PM_TILES[i] + ' unlocked and selected'); ch.push(await a.run(() => document.querySelector('[data-test="pm-card"]').getBoundingClientRect().height)); } env.check(Math.max(...ch) - Math.min(...ch) < .6, 'every card is as high as the tallest' + at + ' ' + ch.join()); if (env.shots) for (const i of [4, 7, 3]) { await a.press('pm-pick', i, 'dialog'); await sleep(100); await shot(a, env.shotPrefix + '-pm-' + PM_TILES[i] + '-' + w + '.png'); } }
  env.check(!g.page.errors.length, 'no page errors ' + g.page.errors.join(' | '));
}
for (const [w, h] of [[320, 640], [390, 844], [800, 900], [1101, 800], [1280, 800], [1300, 800], [1440, 900]]) flows['pm-size-' + w] = (env) => pmSizes(env, w, h);

// ---------- 26.1: PMs, part two ----------
const pageAllPms = () => { const P = window.IdlePM.pms, R = window.IdlePM.record, r = R.empty(); r.pms = {}; P.IDS.forEach((i) => { if (P.get(i).unlock) r.pms[i] = { at: '2026-01-01T00:00:00.000Z', told: 'x' }; }); localStorage.setItem('idlepm:record', JSON.stringify(R.section(r))); };
// A Project with this PM on the board, its first perks picked and January's first week running. q: address options.
async function pmGame(env, pm, w, h, q, o) {
  o = o || {}; const phone = w < 601, g = phone ? await env.touchGame() : await env[o.make || 'game'](); g.touch = phone; await (phone ? g.page.mobileViewport(w, h) : g.page.viewport(w, h));
  await g.goto('', { stay: true }); await g.run(pageAllPms); await g.goto(q || 'seed=4&issueChance=0&week=600', { pm }); await g.waitScreen('opening'); if (o.opening) return g;
  for (let i = 0; i < 3 && (await g.status()).screen === 'opening'; i++) { await g.choose('opening-pick', 0, 'opening-take'); await sleep(500); }
  await g.waitNoScreen(); if (!o.wait) { await g.press('main-action'); await sleep(300); } return g;
}
const pmShot = async (env, g, name) => { if (env.shots) { const f = env.shotPrefix + '-' + name + '.png'; await g.page.screenshot(path.join(ROOT, 'screenshots', f)); env.note('saved ' + f); } };
const noErrors = (env, g) => env.check(!g.page.errors.length, 'no page errors ' + g.page.errors.join(' | '));

// The tech tree's favorites as they are drawn: how near each cloud, face and line comes to any letter, shape or other favorite, in
// px on the screen. Below zero: it touches.
function pageFavorites(boxes) {
  const map = document.querySelector('[data-test="dialog"] [data-test="tree-map"]'), px = map.getScreenCTM().a, out = [], marks = Array.from(map.querySelectorAll('.tt-fav'), (g) => {
    const c = g.querySelector('.fav-cloud'), l = g.querySelector('.fav-line'), f = g.querySelector('foreignObject'), n = (k) => parseFloat(f.getAttribute(k)), half = (e) => parseFloat(getComputedStyle(e).strokeWidth) / 2;
    const along = (p) => { const len = p.getTotalLength(), a = []; for (let i = 0; i <= len; i += 1) { const q = p.getPointAtLength(i); a.push([q.x, q.y]); } return a; };
    return { id: g.dataset.fav, on: c.classList.contains('on'), can: c.classList.contains('can'), anim: getComputedStyle(c).animationName, cloud: along(c), cloudHalf: half(c), line: l ? along(l) : [], lineHalf: l ? half(l) : 0, face: f ? { x: n('x') + n('width') / 2, y: n('y') + n('height') / 2, r: n('width') / 2 } : null };
  });
  const gap = (p, b) => { const x = Math.max(b[0] - p[0], 0, p[0] - b[2]), y = Math.max(b[1] - p[1], 0, p[1] - b[3]); return x || y ? Math.hypot(x, y) : -Math.min(p[0] - b[0], b[2] - p[0], p[1] - b[1], b[3] - p[1]); };
  const texts = []; boxes.labels.forEach((l) => (l.rows || [l.ink]).forEach((r) => { if (r) texts.push([l.id, r]); })); boxes.band.forEach((l) => l.ink && texts.push([l.id, l.ink])); boxes.decor.forEach((l) => texts.push([l.id || 'note', l.ink || l.box]));
  let least = 99, who = ''; const near = (d, what) => { d *= px; if (d < least) { least = d; who = what; } if (d < .5) out.push(what + ' ' + d.toFixed(1)); };
  marks.forEach((m) => { const parts = [['cloud', m.cloud, m.cloudHalf], ['line', m.line, m.lineHalf]]; if (m.face) parts.push(['face', [[m.face.x, m.face.y]], m.face.r]);
    const other = boxes.shapes.filter((s) => s.id !== m.id).map((s) => [s.id, s.box]);
    parts.forEach(([k, pts, r]) => { if (pts.length) texts.concat(other).forEach(([id, b]) => { let d = 99; pts.forEach((p) => { d = Math.min(d, gap(p, b)); }); near(d - r, m.id + '\'s ' + k + ' and ' + id); }); });
    marks.forEach((o) => { if (o === m) return; const far = (a, b) => { let d = 99; a.forEach((p) => b.forEach((q) => { d = Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1])); })); return d; }; if (m.face) { near(far([[m.face.x, m.face.y]], o.cloud) - m.face.r - o.cloudHalf, m.id + '\'s face and ' + o.id + '\'s cloud'); if (o.line.length) near(far([[m.face.x, m.face.y]], o.line) - m.face.r - o.lineHalf, m.id + '\'s face and ' + o.id + '\'s line'); if (o.face) near(Math.hypot(m.face.x - o.face.x, m.face.y - o.face.y) - m.face.r - o.face.r, m.id + '\'s face and ' + o.id + '\'s'); } if (m.line.length) near(far(m.line, o.cloud) - m.lineHalf - o.cloudHalf, m.id + '\'s line and ' + o.id + '\'s cloud'); });
    if (m.face) { const vb = map.viewBox.baseVal; near(Math.min(m.face.x - m.face.r - vb.x, vb.x + vb.width - m.face.x - m.face.r, m.face.y - m.face.r - vb.y, vb.y + vb.height - m.face.y - m.face.r) , m.id + '\'s face and the map\'s edge'); } });
  return { out, least: Math.round(least * 10) / 10, who, n: marks.length, faces: marks.filter((m) => m.face).length, on: marks.filter((m) => m.on).map((m) => m.id).join(), at: marks.map((m) => m.id + ':' + (m.face ? [m.face.x, m.face.y].map((v) => v.toFixed(1)).join('/') : '-')).join(' '), can: marks.filter((m) => m.can).length, still: marks.every((m) => m.anim === 'none'), detail: (document.querySelector('[data-test="tree-detail-favorite"]') || {}).textContent || '' };
}
async function treeFavorites(env, w, h, who) {
  const T = treeModule(), P = require(path.join(ROOT, 'src/pms.js')), phone = w < 601, g = phone ? await env.touchGame() : await env.game(), at = w + 'x' + h + ', '; g.touch = phone; await (phone ? g.page.mobileViewport(w, h) : g.page.viewport(w, h));
  await importTreeBackup(env, g, 'seed=9', 5000000); await g.waitScreen('tree'); let n = 0;
  for (const pm of who) { let least = [99, '']; const bad = [];
    await g.run((id) => { window.idlePMState.pm = window.IdlePM.pms.create(id); }, pm);
    for (const st of T.STAGES) { const list = T.nodes(st).filter((x) => x.effect.type === 'ability'), mine = list.filter((x) => P.favors(pm, x.effect.id)); let faces = null;
      if (st === T.STAGES[0]) await g.press('tree-tab-' + T.STAGES[1]); const up = () => g.run((id) => !!document.querySelector('.tt-node[data-tree-node="' + id + '"]'), list[0].id); for (let i = 0; i < 4 && !await up(); i++) { await sleep(120); await g.press('tree-tab-' + st); await sleep(120); }
      for (const node of list) {
        await g.run((id) => document.querySelector('.tt-node[data-tree-node="' + id + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true })), node.id); await sleep(30);
        const v = await g.run(pageFavorites, await g.run(pageTreeBoxes)), own = mine.indexOf(node) >= 0; n++; bad.push(...v.out); if (v.n && v.least < least[0]) least = [v.least, v.who]; if (faces === null) faces = v.at;
        if (v.n !== mine.length || v.faces !== mine.length) bad.push(st + ': ' + v.n + ' clouds and ' + v.faces + ' faces, not ' + mine.length); if (v.at !== faces) bad.push(st + ': a face moved with the selection'); if (v.on !== (own ? node.id : '')) bad.push(node.id + ': glowing ' + v.on);
        if (own !== /favorite\./.test(v.detail) || own && v.detail.indexOf(P.nameOf(pm)) < 0) bad.push(node.id + ': its details say "' + v.detail + '"');
      }
      if (mine.length && pm === 'dana') await pmShot(env, g, 'favorites-' + st + '-' + w); }
    env.check(!bad.length, at + pm + ': nothing touched on five boards, with each ability selected (nearest ' + least[0] + 'px: ' + least[1] + ') ' + Array.from(new Set(bad)).slice(0, 8).join('; ')); }
  // Pressing a face selects its ability.
  await g.run(() => { window.idlePMState.pm = window.IdlePM.pms.create('dana'); }); await g.press('tree-tab-design'); await g.press('tree-tab-ce'); const id = T.nodes('ce').find((x) => x.effect.type === 'ability').id;
  await g.run((i) => { const e = document.querySelector('.tt-fav[data-fav="' + i + '"] foreignObject'); e.scrollIntoView({ block: 'center' }); }, id); await sleep(200); const p = await g.run((i) => { const r = document.querySelector('.tt-fav[data-fav="' + i + '"] foreignObject').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, id);
  if (phone) await g.page.tap(p[0], p[1]); else await g.page.click(p[0], p[1]); await sleep(150); env.check(await g.run(() => document.querySelector('[data-test="tree-detail-name"]').textContent) === T.node(id).name, at + 'pressing a face selects its ability');
  env.check(n === who.length * 15, at + n + ' selections looked at'); noErrors(env, g);
}
for (const [w, h] of [[320, 640], [390, 844], [1280, 800], [1920, 1080]]) { flows['tree-favorites-' + w] = (env) => treeFavorites(env, w, h, ['dana', 'theo', 'jules', 'hank', 'priya']); flows['tree-favorites-' + w].timeout = 300000; flows['tree-favorites-b-' + w] = (env) => treeFavorites(env, w, h, ['rosalind', 'mina', 'vic', 'gordon', 'peg']); flows['tree-favorites-b-' + w].timeout = 300000; }
// The pulse of a cloud that can be bought, steady with low motion; the keyboard's ring stays in sight; the way there and back from the card.
flows['tree-favorite-look'] = async function (env) {
  const g = await pmGame(env, 'vic', 1280, 800, null, { make: 'keyGame' }); await g.run(() => { window.idlePMState.bonusBank = 9e6; const s = window.idlePMState, T = window.IdlePM.tree; let n = T.node(window.IdlePM.engine.abilities.LIST.find((a) => a.id === 'second-look').node); while (n && n.parent) { n = T.node(n.parent); s.tree.levels[n.id] = 1; } });
  await g.click('pm-portrait'); await g.waitScreen('pm'); env.check(/Not owned yet: [\d,]+ bonus/.test(await g.text('fav-own')), 'the card says it is not owned and its price: ' + await g.text('fav-own')); await g.click('fav-open'); await g.waitScreen('tree');
  env.check(await g.text('tree-detail-name') === 'Peer Review', 'the tree opens with it selected'); await g.page.key('Tab'); const v = await g.run(() => { const c = document.querySelector('.fav-cloud'), n = document.querySelector('.tt-node[aria-current="true"]'); n.focus(); const f = n.querySelector('.tt-focus'), s = getComputedStyle(f); return { on: c.classList.contains('on'), stroke: s.stroke, op: s.opacity, r: +f.getAttribute('r') }; });
  env.check(v.on && v.stroke !== 'none' && +v.op > .5, 'it glows, and the keyboard\'s ring is drawn ' + JSON.stringify(v)); await g.click('tree-back'); await g.waitScreen('pm'); await g.click('dialog-close'); await g.waitNoScreen(); noErrors(env, g);
  for (const make of ['game', 'calmGame']) { const x = await env[make](); await x.page.viewport(1280, 800); await importTreeBackup(env, x, 'seed=9', 5000000); await x.waitScreen('tree'); await x.run(() => { const s = window.idlePMState, T = window.IdlePM.tree; s.pm = window.IdlePM.pms.create('dana'); T.nodes('ce').forEach((n) => { if (n.effect.type !== 'ability') s.tree.levels[n.id] = 1; }); }); await x.click('tree-tab-design'); await x.click('tree-tab-ce'); await sleep(300);
    const c = await x.run(() => Array.from(document.querySelectorAll('.fav-cloud.can:not(.on)'), (e) => getComputedStyle(e).animationName)); env.check(c.length > 0 && c.every((a) => (a === 'none') === (make === 'calmGame')), (make === 'calmGame' ? 'low motion: steady ' : 'one that can be bought pulses ') + c.join()); }
};

// Every PM's year result with each stamp: on the picture's lower edge, over no face, inside the card; the three stamps are one line each.
async function pmStamps(env, o, text) {
  for (const pm of [null].concat(PM_TILES.slice(1, 11))) { const g = await env.game(); await g.page.viewport(1440, 900); await openYear(env, g, Object.assign({ pm }, o));
    for (const [w, h] of [[1440, 900], [320, 640]]) { await g.page.viewport(w, h); await sleep(250); await g.waitFor(() => !document.querySelector('[data-test="year-pm"]').getAnimations({ subtree: true }).some((a) => a.playState === 'running' && a.effect.getComputedTiming().endTime < 1e5), [], 5000, 'the stamp lies still'); const v = await g.run(() => { const c = document.querySelector('[data-test="year-pm"]'), r = (e) => e.getBoundingClientRect(), p = r(c.querySelector('.pmw')), e = c.querySelector('[data-test="year-stamp"]'), s = r(e), n = r(c.querySelector('.pm-name')), k = r(c); return { t: e.textContent, who: c.dataset.pm, down: (s.top - p.top) / p.height, over: s.bottom - p.bottom, name: n.top - s.bottom, side: Math.min(s.left - k.left, k.right - s.right), high: e.offsetHeight, line: parseFloat(getComputedStyle(e).fontSize) }; });
      env.check(v.t === text && v.down > .74 && v.over > 0 && v.name > -4 && v.side > 0 && v.high < v.line * 2.4, w + ' ' + v.who + ': ' + v.t + ' on the lower edge, clear of the face and the name ' + JSON.stringify(v)); if (env.shots && w === 1440) await pmShot(env, g, 'stamp-' + text.split(' ')[1].toLowerCase() + '-' + v.who); }
    noErrors(env, g); }
}
for (const [k, o, t] of [['passed', { length: 5, year: 2, won: true }, 'YEAR PASSED'], ['missed', { length: 5, year: 2, won: false }, 'YEAR MISSED'], ['complete', { length: 1, year: 1, won: true }, 'PROJECT COMPLETE']]) { flows['pm-stamps-' + k] = (env) => pmStamps(env, o, t); flows['pm-stamps-' + k].timeout = 300000; }

// The signature card replaced: the portrait counts nothing, the card says so, and nothing breaks, for every PM.
flows['pm-replaced'] = async function (env) {
  const g = await pmGame(env, 'dana', 1440, 900);
  for (const pm of PM_TILES.slice(1, 11)) { await g.run((id) => { const s = window.idlePMState; s.pm = window.IdlePM.pms.create(id); s.equipped = s.equipped.filter((c) => c.familyId.indexOf('pm-')); }, pm); await sleep(350); await g.click('pm-portrait'); await g.waitScreen('pm'); env.check(await g.count('pm-gone') === 1 && await g.count('pm-now') === 0 && !await g.text('pm-tag').catch(() => '') && !g.page.errors.length, pm + ': replaced, and the card says so ' + g.page.errors.slice(0, 1).join()); await g.click('dialog-close'); await g.waitNoScreen(); }
};

// Vic: the coin after a Risky win. The offer and what came of it are in the save before they are shown.
const pageIssue = (win) => { const s = window.idlePMState, E = window.IdlePM.engine; s.config.issues.chance = 1; for (let i = 0; i < 900 && !s.issue && s.phase === 'running'; i++) E.advance(s, 300); if (!s.issue) return false; if (win && s.issue.options[1]) s.issue.options[1].chance = 1; return true; };
async function toIssue(g, win) { for (let i = 0; i < 12; i++) { if (await g.run(pageIssue, win)) { await g.waitScreen('issue'); return; } const st = (await g.status()).screen; if (st === 'draft') { await g.choose('draft-pick', 0, 'draft-take'); await sleep(500); } else if (st === 'week-ready') { await g.press('report-start'); await sleep(400); } else await sleep(300); } throw Error('no issue came'); }
async function pmCoin(env, w, h) {
  const at = w + ': ', g = await pmGame(env, 'vic', w, h, 'seed=4&issueChance=1&week=600'); await toIssue(g, true); env.check(/Double or Nothing/.test(await g.run(() => document.querySelector('[data-test="issue-safe"]').textContent)), at + 'the Safe card names what doubled it');
  await g.press('issue-risky', 0, 'dialog'); await sleep(450); await g.press('issue-confirm'); await g.waitScreen('issue-result'); await g.waitFor(() => !!document.querySelector('[data-test="coin-offer"]'), [], 5000, 'the coin'); await sleep(900);
  const seen = () => g.run(() => { const e = document.querySelector('.coin-offer').getBoundingClientRect(), b = document.querySelector('[data-test="popup-body"]').getBoundingClientRect(); return { t: document.querySelector('.coin-offer').textContent, whole: e.top >= b.top - 1 && e.bottom <= b.bottom + 1, wide: e.left >= 0 && e.right <= innerWidth }; });
  let v = await seen(); env.check(/Heads, 50%/.test(v.t) && /Tails, 50%/.test(v.t) && /Keep the win/.test(v.t) && v.whole && v.wide, at + 'both sides\' chances and what they bring, all of it in view ' + JSON.stringify(v)); await pmShot(env, g, 'coin-offer-' + w);
  const stored = () => g.run(() => { const s = JSON.parse(localStorage.getItem('idlepm:run')).state; return { rng: JSON.stringify(s.rngStates || s.rng), coin: s.lastIssueResult && s.lastIssueResult.outcome.coin || null, pending: !!s.issue }; });
  const back = async () => { await g.page.reload(); await g.waitStart(); await g.press('start-continue'); };
  const before = await stored(); await back(); await g.waitScreen('issue-result'); await sleep(900); env.check(await g.count('coin-offer') === 1 && await g.count('coin-flip') === 1, at + 'a reload comes back to the same offer');
  await g.press('coin-flip'); const now = await stored(); env.check(now.coin && typeof now.coin.heads === 'boolean' && now.rng !== before.rng, at + 'the flip is saved at once, before the coin has landed ' + JSON.stringify(now.coin)); await g.waitFor(() => !!document.querySelector('[data-test="coin-result"]'), [], 5000, 'the coin lands'); await sleep(900);
  v = await seen(); env.check(v.whole && await g.run(() => document.querySelector('[data-test="coin-result"]').dataset.side) === (now.coin.heads ? 'heads' : 'tails'), at + 'and shows that side, in view'); await pmShot(env, g, 'coin-result-' + w);
  await back(); await sleep(500); env.check(await g.count('coin-flip') === 0 && JSON.stringify((await stored()).coin) === JSON.stringify(now.coin), at + 'a reload cannot flip again'); if ((await g.status()).screen === 'issue-result') { await g.press('issue-result-continue'); } await g.waitNoScreen(); noErrors(env, g);
  const k = await pmGame(env, 'vic', w, h, 'seed=4&issueChance=1&week=600'); await toIssue(k, true); await k.press('issue-risky', 0, 'dialog'); await sleep(450); await k.press('issue-confirm'); await k.waitScreen('issue-result'); await k.waitFor(() => !!document.querySelector('[data-test="coin-keep"]'), [], 5000, 'Keep the win'); await sleep(500); await k.press('coin-keep'); await sleep(500);
  env.check(await k.run(() => !window.idlePMState.issue && !window.idlePMState.lastIssueResult.outcome.coin), at + 'keeping the win keeps it, with no flip'); noErrors(env, k);
}
for (const [w, h] of [[320, 640], [390, 844], [1440, 900]]) flows['pm-coin-' + w] = (env) => pmCoin(env, w, h);

// Peg: two opening picks in Year 1, then the perk she keeps (in the save while she chooses), and her free rerolls.
async function pmPeg(env, w, h) {
  const at = w + ': ', g = await pmGame(env, 'peg', w, h, null, { opening: true }), hand = () => g.run(() => window.idlePMState.equipped.map((c) => c.familyId)); await g.choose('opening-pick', 0, 'opening-take'); await sleep(500); await g.waitScreen('opening'); env.check((await hand()).length === 2, at + 'a second opening pick'); await g.choose('opening-pick', 0, 'opening-take'); await g.waitNoScreen(); env.check((await hand()).length === 3, at + 'both are in the hand');
  await g.run(() => { const s = window.idlePMState, E = window.IdlePM.engine; s.equipped[1].rarity = 'S'; Object.assign(s, { week: E.totalWeeks(s), simMs: 0, phase: 'recap', paused: false, runComplete: true, issue: null, draft: null }); s.runTotals.rawPassings = 1e6; E.startNextYear(s); }); await g.waitScreen('keep'); await sleep(300);
  const had = await hand(), offer = () => g.run(() => Array.from(document.querySelectorAll('[data-test="keep-pick"]'), (e) => e.textContent).join('|')), first = await offer(); env.check(had.join() === 'pm-peg' && await g.count('keep-pick') === 2 && first.indexOf('Seen It All') < 0, at + 'Year 2 asks which of last year\'s perks to keep, never her signature card'); await pmShot(env, g, 'keep-' + w);
  await g.run(() => window.dispatchEvent(new Event('pagehide'))); await g.page.reload(); await g.waitStart(); await g.press('start-continue'); await g.waitScreen('keep'); await sleep(300); env.check(await offer() === first, at + 'the choice is still there after a reload');
  await g.choose('keep-pick', 0, 'keep-take'); await g.waitScreen('opening'); env.check(await g.run(() => window.idlePMState.equipped.length === 2 && window.idlePMState.equipped[1].rarity === 'S'), at + 'it is kept at its tier'); await g.choose('opening-pick', 0, 'opening-take'); await g.waitNoScreen(); env.check((await hand()).length === 3, at + 'and the opening pick comes as well');
  // The month's free reroll: at a draft.
  await g.press('main-action'); await sleep(300); await g.run(() => { const s = window.idlePMState; s.schedule = {}; s.tokens = 0; s.simMs = window.IdlePM.engine.weekMs(s) * .985; }); await g.playUntil(() => /draft/.test(document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen') || ''), [], { label: 'a draft' }); await sleep(400);
  env.check(await g.count('free-rerolls') === 1 && /FREE/.test(await g.text('draft-reroll')), at + 'the reroll says FREE, with no token owned'); await g.press('draft-reroll'); await sleep(900); env.check(await g.count('free-rerolls') === 0 && await g.run(() => window.idlePMState.pm.rerolls.n === 1 && window.idlePMState.tokens === 0), at + 'and then it is used up'); env.check(await g.count('card-tier-stamp') > 0, at + 'the new cards say +1 TIER'); noErrors(env, g);
}
for (const [w, h] of [[320, 640], [1440, 900]]) flows['pm-peg-' + w] = (env) => pmPeg(env, w, h);

// Rosalind's cheaper Safe choice, before it is made: the smaller numbers, why, and what the second one does as well; every word whole.
async function pmRosalind(env, w, h) {
  const at = w + 'x' + h + ': ', g = await pmGame(env, 'rosalind', w, h, 'seed=4&issueChance=1&week=600'); await toIssue(g);
  await g.run(() => { const s = window.idlePMState; s.pm.safe = 1; s.jobs.filter((j) => j.stage === 'ce' && s.issue.jobId !== j.id).slice(-2).forEach((j) => { j.stage = 'permit'; j.enteredStageAt = 0; if (j.cur) j.cur = { work: 60, progress: 0, active: false, issue: 0 }; }); window.dispatchEvent(new Event('resize')); });
  const v = await g.run(() => { const i = window.idlePMState.issue, o = i.options[0], plain = window.idlePMState.config.issues.templates.find((t) => t.id === i.templateId).options[0].effects, c = document.querySelector('[data-test="issue-safe"]'); return { text: c.textContent.replace(/\s+/g, ' '), days: o.effects.map((e) => e.days), plain: plain.map((e) => e.days) }; });
  env.check(v.days.length && v.days.every((d, i) => d === undefined || (d > 0 && Math.abs(d - v.plain[i] * (1 - PMB.rosalind.tiers.C / 100)) < .051 && v.text.indexOf(Math.max(1, Math.round(d * 10 + 1e-6)) / 10 + ' workday') >= 0)) && /Good Standing/.test(v.text), at + 'the Safe card shows what it costs with her ' + JSON.stringify(v));
  if (w < 601) { const r = await g.run(pageIssueRows); env.check(!r.problems.length, at + 'every word whole ' + r.problems.join('; ')); }
  await pmShot(env, g, 'rosalind-safe-' + w); noErrors(env, g);
}
for (const [w, h] of [[320, 640], [1440, 900]]) flows['pm-rosalind-' + w] = (env) => pmRosalind(env, w, h);

// The other five on the board and in the reports.
async function pmOthers(env, w, h) {
  const at = w + ': ';
  // Hank: a click on a working Construction Job shows a number on the next one too, and only on Construction.
  let g = await pmGame(env, 'hank', w, h); await g.run(() => { const s = window.idlePMState; s.schedule = {}; s.jobs.slice(0, 3).forEach((j) => { j.stage = 'construction'; j.enteredStageAt = 0; j.cur = null; j.h = Array.from({ length: j.housings }, () => ({ work: 60, progress: 0, active: false, done: false, issue: 0 })); }); }); if (w < 601) await g.run(() => document.querySelector('#sttab-construction').click()); await sleep(600);
  const hank = await g.run(() => { const s = window.idlePMState, all = Array.from(document.querySelectorAll('#col-construction .tile[data-follow-up]')), had = s.jobs.map((j) => (j.h || []).reduce((a, x) => a + x.progress, 0)); all[0].click(); return { tiles: all.length, on: Array.from(document.querySelectorAll('.fx-bubble'), (b) => { const r = b.getBoundingClientRect(); return all.findIndex((t) => { const q = t.getBoundingClientRect(); return r.left + r.width / 2 > q.left && r.left + r.width / 2 < q.right && r.bottom > q.top && r.top < q.bottom + 1; }) + ':' + b.textContent; }), gained: s.jobs.map((j, i) => (j.h || []).reduce((a, x) => a + x.progress, 0) - had[i]).sort((a, b) => b - a) }; });
  env.check(hank.tiles >= 2 && Math.abs((hank.gained[1] - hank.gained[2]) / (hank.gained[0] - hank.gained[2]) - .4) < .1 /* less what the crews did meanwhile */ && hank.on.length === 2 && new Set(hank.on.map((x) => x[0])).size === 2, at + 'Hank: one click, two Jobs, a number on each ' + JSON.stringify(hank)); noErrors(env, g);
  // Priya: next week's issue, or that none is planned.
  g = await pmGame(env, 'priya', w, h); const tag = await g.text('pm-tag'); env.check(/clear/i.test(tag), at + 'Priya: no issue planned, and her portrait says so: ' + tag); await g.run(() => { const s = window.idlePMState; s.config.issues.chance = 1; }); await g.click('pm-portrait').catch(() => g.press('pm-portrait')); await g.waitScreen('pm'); env.check(/next week|no issue/i.test(await g.text('pm-now')), at + 'her card too: ' + await g.text('pm-now')); await g.press('dialog-close'); await g.waitNoScreen(); noErrors(env, g);
  // Rosalind: 1 of 2, and the second approves.
  g = await pmGame(env, 'rosalind', w, h, 'seed=4&issueChance=1&week=600'); await toIssue(g); await g.run(() => { const s = window.idlePMState; s.pm.safe = 1; s.jobs.filter((j) => j.stage === 'ce' && s.issue.jobId !== j.id).slice(-2).forEach((j) => { j.stage = 'permit'; j.enteredStageAt = 0; if (j.cur) j.cur = { work: 60, progress: 0, active: false, issue: 0 }; }); });
  await g.press('issue-safe', 0, 'dialog'); await sleep(450); await g.press('issue-confirm'); await g.waitScreen('issue-result'); await sleep(700); const ros = await g.run(() => { const e = document.querySelector('[data-test="permits-approved"]'); return [e && e.textContent, window.idlePMState.lastIssueResult.approved, window.idlePMState.pm.safe]; }); env.check(ros[0] && ros[1] && ros[1].jobs > 0 && ros[1].bonus === undefined && ros[2] === 0, at + 'Rosalind: the second Safe approves every permit, and the result says so ' + JSON.stringify(ros)); await pmShot(env, g, 'permits-' + w); noErrors(env, g);
  // Mina: the fourth Job of a day, and it grows.
  g = await pmGame(env, 'mina', w, h); const size = []; for (let i = 0; i < 6; i++) { await g.run(() => { const s = window.idlePMState, j = s.jobs.find((x) => x.stage !== 'cleared'); j.stage = 'activation'; j.enteredStageAt = 0; j.cur = null; j.h = Array.from({ length: j.housings }, () => ({ work: .0001, progress: 0, active: false, done: false, issue: 0 })); for (let k = 0; k < 3; k++) window.IdlePM.engine.advance(s, 20); }); await sleep(260); const v = await g.run(() => { const e = document.querySelector('[data-test="jackpot"]'); return e && { t: e.textContent, w: e.offsetHeight, in: e.offsetWidth <= innerWidth - 8 /* at rest: it is centered, and zooms in */ }; }); if (v) size.push(v); if (i === 5 && env.shots) await g.run(() => { const e = document.querySelector('[data-test="jackpot"]'); if (e) e.getAnimations().forEach((a) => { a.pause(); a.currentTime = 900; }); }); if (i === 5 && env.shots) await g.page.screenshot(path.join(ROOT, 'screenshots', env.shotPrefix + '-jackpot-' + w + '.png'), { midAnimation: true }); }
  env.check(size.length === 3 && /\+15%/.test(size[0].t) && /\+30%/.test(size[1].t) && /\+45%/.test(size[2].t) && size[2].w > size[0].w && size.every((x) => x.in), at + 'Mina: from the fourth Job, +15%, +30%, +45%, and the sign grows ' + JSON.stringify(size)); noErrors(env, g);
  // Gordon: the month's interest, and an ability's price.
  g = await pmGame(env, 'gordon', w, h); await g.run(() => { const s = window.idlePMState; s.schedule = {}; s.week = 4; s.bonusBank = 3000; s.simMs = window.IdlePM.engine.weekMs(s) * .985; }); await g.playUntil(() => !!document.querySelector('[data-test="month-interest"]'), [], { label: 'January closes' }); env.check(/Interest \+\d/i.test(await g.text('month-interest')), at + 'Gordon: the month says its interest: ' + (await g.text('month-interest')).slice(0, 60)); await pmShot(env, g, 'interest-' + w); noErrors(env, g);
}
for (const [w, h] of [[390, 844], [1440, 900]]) { flows['pm-seven-' + w] = (env) => pmOthers(env, w, h); flows['pm-seven-' + w].timeout = 240000; }

// The numbers of quick clicks on an Escalation, a Golden Job and Bring in a Job: none touches another, or a word. Measured with the
// tile at rest: each hit jolts it for 130 ms (specialfx.js), by less than the room a number keeps from the words.
const padGame = async (env, w, h) => { const g = w < 601 ? await mobileGame(env, [w, h], 'seed=9') : await env.game(); g.touch = w < 601; if (w > 600) { await g.page.viewport(w, h); await g.goto('seed=9'); } await openPad(env, g, { meter: 0 }); await g.press('pause'); await g.waitFor(() => !!document.querySelector('[data-test="intake-pad"]'), [], 5000, 'the pad'); return g; };
async function specialNumbers(env, w, h) {
  for (const kind of ['escalation', 'golden', 'pad']) { const g = kind === 'pad' ? await padGame(env, w, h) : await pmGame(env, 'jules', w, h, 'week=600&issueChance=0&special=' + kind + '&seed=' + (kind === 'golden' ? 7 : 4), { wait: true });
    if (kind !== 'pad') { await g.run(() => { const s = window.idlePMState; s.schedule[1].forEach((b) => { b.atMs = 0; }); s.jobs.forEach((j) => { if (j.stage === 'ce') j.cur.work = .01; }); }); await g.press('main-action'); await g.waitFor(() => !!document.querySelector('.tile.sp-golden, .tile.sp-escalation'), [], 20000, 'the ' + kind); } await sleep(500);
    await g.run(() => { const was = Element.prototype.animate; Element.prototype.animate = function (f, o) { return was.call(this, this.classList.contains('tile') ? [] : f, o); }; });
    const v = await g.run(async (pad) => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)), s = window.idlePMState, tile = () => document.querySelector(pad ? '[data-test="intake-pad"]' : '.tile.sp-golden, .tile.sp-escalation'), out = []; let most = 0, n = 0; const meet = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      const words = (t) => { const o = []; t.querySelectorAll('.t-name, .tile-id, .tile-number, .sp-strip > *, .sp-lab, .sp-hpn, .g-mult > *, .sp-path em, b, .label').forEach((e) => { if (e.closest('.sp-hp') && !e.textContent.trim()) return; const x = document.createRange(); x.selectNodeContents(e); Array.from(x.getClientRects()).forEach((r) => { if (r.width) o.push([e.textContent.trim().slice(0, 20), r]); }); }); return o; };
      for (let i = 0; i < 24; i++) { const t = tile(); if (!t) break; const b = t.getBoundingClientRect(); s.jobs.forEach((j) => { if (j.special === 'escalation' && j.hp[j.stage].left < 100) j.hp[j.stage].left = 200; }); const at = { bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: 'mouse', clientX: b.left + b.width * (.2 + .06 * ((i * 7) % 10)), clientY: b.top + b.height * .4 }; t.dispatchEvent(new PointerEvent('pointerdown', at)); t.dispatchEvent(new PointerEvent('pointerup', at)); n++;
        for (let k = 0; k < 4; k++) { await wait(28); const now = tile(), e = Array.from(document.querySelectorAll('.fx-bubble:not(.auto)')).filter((x) => +getComputedStyle(x).opacity > .2).map((x) => [x.textContent, x.getBoundingClientRect()]); most = Math.max(most, e.length); const w = now ? words(now) : []; e.forEach((x, m) => { e.slice(m + 1).forEach((y) => { if (meet(x[1], y[1])) out.push(x[0] + ' and ' + y[0]); }); w.forEach((r) => { if (meet(x[1], r[1])) out.push(x[0] + ' on "' + r[0] + '" by ' + (Math.min(x[1].bottom, r[1].bottom) - Math.max(x[1].top, r[1].top)).toFixed(1)); }); }); } }
      return { out: Array.from(new Set(out)).slice(0, 6), most, n }; }, kind === 'pad');
    env.check(!v.out.length && v.most > 0, w + ', ' + kind + ': ' + v.n + ' quick clicks, up to ' + v.most + ' numbers at once, none over another or a word ' + v.out.join('; ')); await pmShot(env, g, 'numbers-' + kind + '-' + w); noErrors(env, g); }
}
for (const [w, h] of [[320, 640], [390, 844], [1101, 800], [1440, 900]]) flows['special-numbers-' + w] = (env) => specialNumbers(env, w, h);

// ---------- 27.0: achievements ----------
// A record as an older release left it: a completed 3-year Project, a year with Dana, and no word of achievements.
function oldRecord(pm) {
  const rec = recordOf([1, 2, 3].map((y) => ({ id: 'p' + y, project: 'p', year: y, length: 3, won: true })).concat([{ id: 'q', year: 1, length: 1, won: false }]));
  if (pm) rec.rows.forEach((r) => { if (r.project === 'p') { r.pm = pm; if (pm === 'jules') r.move = 150; } });
  rec.rows[0].best.built = 14; rec.rows[3].spent = 1234;
  rec.ach = { 'fully-built': { at: rec.rows[0].ended, old: true } }; // one the game no longer has: kept, and never counted or said
  return rec;
}
const setRecord = async (g, rec) => { await g.goto('', { stay: true }); await g.run((t) => { localStorage.setItem('idlepm:record', t); }, JSON.stringify(rec)); await g.page.reload(); await g.waitStart(); };
const pageAch = () => {
  const d = document.querySelector('[data-test="dialog"]'), q = (h) => { const e = d.querySelector('[data-test="' + h + '"]'); return e ? e.textContent.trim() : null; }, rec = JSON.parse(localStorage.getItem('idlepm:record') || 'null'), f = d.querySelector('[data-test="ach-file"]'), ach = rec && rec.ach || {};
  return { screen: d.getAttribute('data-test-screen'), title: (document.getElementById('dlg-title') || {}).textContent, counter: q('popup-counter'), tab: (d.querySelector('[role="tab"][aria-selected="true"]') || {}).textContent, back: q('dialog-close'),
    rows: Array.from(d.querySelectorAll('[data-test="ach"]'), (e) => ({ id: e.dataset.ach, done: e.classList.contains('done'), at: e.querySelector('[data-test="ach-progress"]').textContent, text: e.textContent })),
    who: f && f.dataset.pm, tiles: Array.from(d.querySelectorAll('[data-test="ach-pm"]'), (e) => e.dataset.arg).join(), stars: f && f.querySelector('[data-test="pm-stars"]') ? Number(f.querySelector('[data-test="pm-stars"]').dataset.stars) : null, unlock: q('ach-unlock'), none: q('ach-none'),
    records: f ? Object.fromEntries(Array.from(f.querySelectorAll('[data-record]'), (e) => [e.dataset.record, e.querySelector('td').textContent])) : null, focus: document.activeElement.dataset.arg || document.activeElement.getAttribute('data-test'),
    stored: Object.keys(ach).filter((k) => k !== 'fully-built').length, untold: Object.keys(ach).filter((k) => k !== 'fully-built' && !ach[k].told).length, gone: !!ach['fully-built'] };
};
// Nothing in the open popup (or the strip over the board) is cut off, outside the window or smaller than the design's smallest letters.
function pageAchWhole() {
  const bad = [], d = document.querySelector('[data-test="dialog"]'), open = d.hasAttribute('data-test-screen'), root = open ? d : document.getElementById('ach-notice'), R = (e) => e.getBoundingClientRect();
  root.querySelectorAll(open ? '.pf-label, #dlg-title, .pf-counter, .pf-bar button, [role="tab"], .ach *, .ach-who *, .ach-lock, .ach-file th, .ach-file td, .meta, .pm-tile > b, .ach-old p' : '.toast-badge, .ach-text').forEach((e) => {
    if (!e.getClientRects().length || e.closest('svg, .pmw') || !e.textContent.trim()) return;
    const r = R(e), name = (e.className || e.tagName) + ' "' + e.textContent.trim().slice(0, 30) + '"';
    if (r.left < -0.5 || r.right > innerWidth + .5) bad.push(name + ' is outside the window'); if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') bad.push(name + ' is cut (' + e.scrollWidth + ' > ' + e.clientWidth + ')');
    if (parseFloat(getComputedStyle(e).fontSize) < 9) bad.push(name + ' is too small');
  });
  if (open) { const p = d.querySelector('.tab-panel'); if (p && p.scrollWidth > p.clientWidth + 1) bad.push('the panel scrolls sideways'); } else { const n = R(root), t = R(root.querySelector('.ach-text')); if (t.top < n.top - .5 || t.bottom > n.bottom + .5 || t.right > n.right + .5) bad.push('the notice\'s text leaves it'); }
  return bad;
}
flows['ach-first'] = async function (env) {
  const g = await env.game(); g.keepOld = true; await g.page.viewport(1440, 900); await setRecord(g, oldRecord());
  await g.waitScreen('ach-old'); let a = await g.run(pageAch); const n = Number((/earned (\d+) achievements/.exec(a.title) || [])[1]); env.check(n === 5 && a.counter.indexOf(n + ' / 61') >= 0, 'one message with the number: ' + a.title + ', ' + a.counter);
  env.check(/Hank/.test(await g.text('ach-old-pms')) && /Peg/.test(await g.text('ach-old-pms')), 'the PMs it unlocked are in the same message: ' + await g.text('ach-old-pms')); let b = await g.run(pageAchWhole); env.check(!b.length, 'all of it whole ' + b.join('; '));
  await g.page.reload(); await g.waitStart(); await g.waitScreen('ach-old'); await g.click('ach-old-open'); await g.waitScreen('achievements'); a = await g.run(pageAch); env.check(a.stored === n && !a.untold && a.gone && a.who === 'none' && a.back === 'Back', 'the button leads to the screen, and they are written down: ' + JSON.stringify([a.stored, a.untold, a.who]));
  await g.click('dialog-close'); await g.waitStart(); await g.page.reload(); await g.waitStart(); await sleep(600); env.check(!(await g.status()).screen, 'a reload says nothing again'); const before = await g.run(() => localStorage.getItem('idlepm:record'));
  // Another tab, a new Project and its first report: nothing of the old ones.
  await g.click('start-newrun'); await g.pickLength(3); await g.waitScreen('opening'); await g.choose('opening-pick', 0, 'opening-take'); await g.waitNoScreen(); env.check(!(await g.count('ach-news')), 'nothing on the board');
  await g.click('main-action'); await g.run(() => { const s = window.idlePMState; s.schedule = {}; s.simMs = window.IdlePM.engine.weekMs(s) * .985; }); await g.playUntil(() => /draft|week-ready/.test(document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen') || ''), [], { label: 'the report' }); env.check(!(await g.run(() => Array.from(document.querySelectorAll('[data-test="pm-news"], [data-test="ach-news"]')).some((e) => /Three-Peat|Hank|Peg/.test(e.textContent)))), 'nor in the next report');
  env.check(await g.run((t) => { const was = JSON.parse(t).ach, now = JSON.parse(localStorage.getItem('idlepm:record')).ach; return Object.keys(was).every((k) => JSON.stringify(was[k]) === JSON.stringify(now[k])); }, before), 'and none of them has changed'); noErrors(env, g);
};
flows['ach-import'] = async function (env) {
  const g = await env.game(); g.keepOld = true; await g.page.viewport(1440, 900); await g.goto('', { stay: true }); const file = yearSave(projDir(g), { length: 3, year: 2, won: true, record: oldRecord() });
  const load = async () => g.page.setFiles('[data-test="import-file"]', file); await load(); await g.waitScreen('ach-old'); await g.click('ach-old-close'); await g.waitScreen('recap'); env.check(!(await g.count('ach-news')) && !(await g.count('pm-news')), 'a backup\'s achievements are in the message, not in the result under it');
  const n = (await g.run(pageAch)).stored; await g.page.reload(); await g.waitStart(); await sleep(500); env.check(!(await g.status()).screen, 'a reload: no message'); await load(); await g.waitScreen('confirm-import'); await g.click('confirm-replace'); await g.waitScreen('recap'); const a = await g.run(pageAch); env.check(a.stored === n && !a.untold, 'the same backup again earns and says nothing twice'); noErrors(env, g);
};
async function achScreen(env, w, h) {
  const phone = w < 601, g = phone ? await env.touchGame() : await env.game(), at = ' at ' + w + 'x' + h; g.touch = phone; await (phone ? g.page.mobileViewport(w, h) : g.page.viewport(w, h));
  const rec = oldRecord('jules'); ['a', 'b', 'c', 'd'].forEach((id) => rec.rows.push(Object.assign(JSON.parse(JSON.stringify(rec.rows[3])), { id, project: id, pm: 'jules', move: 0 }))); await setRecord(g, rec);
  const whole = async (what) => { await sleep(150); const b = await g.run(pageAchWhole); env.check(!b.length, what + at + ': ' + b.join('; ')); };
  await g.press('start-achievements'); await g.waitScreen('achievements'); let a = await g.run(pageAch); env.check(a.tab === 'PMs' && a.who === 'none' && a.tiles === 'none,dana,theo,jules,hank,priya,rosalind,mina,vic,gordon,peg,all' && a.records.completed === '0 of 1' && a.back === 'Back', 'No PM first, with its records: ' + JSON.stringify(a.records)); await whole('No PM');
  for (const id of ['jules', 'dana', 'rosalind', 'all']) {
    await g.press('ach-pm', a.tiles.split(',').indexOf(id), 'dialog'); await whole(id); const x = await g.run(pageAch);
    if (id === 'jules') { env.check(x.stars === 3 && x.rows.every((r) => r.done && /^Earned /.test(r.at)) && x.records.completed === '1 of 5' && await g.run(() => !!document.querySelector('.ach-who.master') && !!document.querySelector('[data-arg="jules"].master')), 'three stars, a gold frame, five Projects: ' + JSON.stringify(x.records)); await pmShot(env, g, 'ach-pms-' + w); }
    if (id === 'dana') env.check(x.stars === 0 && x.rows.length === 3 && /0 of 5/.test(x.rows[0].at) && !!x.none, 'a PM who has not played'); if (id === 'rosalind') env.check(/To unlock/.test(x.unlock) && x.rows.length === 3, 'a locked PM: how to unlock, and its achievements'); if (id === 'all') env.check(!x.rows.length && x.records.completed === '1 of 6', 'everything together: ' + x.records.completed);
  }
  let total = 30; for (const t of ['projects', 'board', 'build']) { await g.press('ach-tab-' + t); await whole(t); const x = await g.run(pageAch); total += x.rows.length; if (t === 'board') env.check(/Hank/.test(x.rows[0].text) && x.rows[0].done && x.rows.some((r) => / of 50/.test(r.at)), 'progress with its numbers, and the PM one unlocks'); await pmShot(env, g, 'ach-' + t + '-' + w); } env.check(total === 61, 'all 61 can be seen');
  if (!phone) {
    await g.click('ach-tab-pms'); await g.run(() => document.querySelector('[data-test="ach-tab-pms"]').focus()); await g.page.key('ArrowRight'); await sleep(200); env.check((await g.run(pageAch)).tab === 'Projects', 'the arrows move between the tabs'); await g.page.key('Home'); await sleep(200);
    await g.run(() => document.querySelector('[data-test="ach-pm"][aria-checked="true"]').focus()); await g.page.key('Home'); await g.page.key('ArrowRight'); await sleep(150); a = await g.run(pageAch); env.check(a.who === 'dana' && a.focus === 'dana', 'and between the PMs: ' + a.who); await g.page.key('Escape');
  } else await g.press('dialog-close');
  await g.waitStart(); env.check((await g.run(() => document.activeElement.getAttribute('data-test'))) === 'start-achievements', 'Back leads to the start screen');
  // The stars on Jules' card, and every card as high as the others.
  await g.press('start-newrun'); await g.pickLengthOnly(1); const hs = []; for (let i = 0; i < 12; i++) { await g.press('pm-pick', i, 'dialog'); await sleep(60); hs.push(await g.run(() => document.querySelector('[data-test="pm-card"]').getBoundingClientRect().height)); const b = await g.run(pagePmWhole); env.check(!b.length, PM_TILES[i] + at + ': ' + b.join('; ')); if (PM_TILES[i] === 'jules') { env.check(await g.run(() => { const c = document.querySelector('[data-test="pm-card"]'); return c.classList.contains('master') && c.querySelector('[data-test="pm-stars"]').dataset.stars === '3'; }), 'the stars and the frame on the card'); await pmShot(env, g, 'ach-card-' + w); } } env.check(Math.max(...hs) - Math.min(...hs) < .6, 'every card as high as the tallest: ' + hs.map(Math.round).join());
  const y = phone ? await env.touchGame() : await env.game(); y.touch = phone; await (phone ? y.page.mobileViewport(w, h) : y.page.viewport(w, h)); await y.goto('', { stay: true }); await y.page.setFiles('[data-test="import-file"]', yearSave(projDir(y), { length: 3, year: 2, won: true, pm: 'jules', record: rec })); await y.waitScreen('recap'); const b = await y.run(pagePmWhole); env.check(!b.length && await y.run(() => { const c = document.querySelector('[data-test="year-pm"]'); return c.classList.contains('master') && c.querySelector('[data-test="pm-stars"]').dataset.stars === '3'; }), 'the year\'s result has them' + at + ' ' + b.join('; ')); await pmShot(env, y, 'ach-result-' + w);
  noErrors(env, g); noErrors(env, y);
}
for (const [w, h] of [[320, 640], [390, 844], [800, 900], [1280, 800], [1920, 1080]]) flows['ach-screen-' + w] = (env) => achScreen(env, w, h);
// Earned in the middle of a week: one small notice that covers nothing, stops nothing and takes no focus; then one report says it.
async function achNotice(env, w, h) {
  const phone = w < 601, g = phone ? await env.touchGame() : await env.game(), at = ' at ' + w + 'x' + h; g.touch = phone; await (phone ? g.page.mobileViewport(w, h) : g.page.viewport(w, h)); await setRecord(g, { format: 'idlepm-record', version: 1, rows: [], moments: [] });
  await startTypeSeedBy(g, '4'); await g.press('start-newrun'); await g.pickLength(3); await g.waitScreen('opening'); await g.choose('opening-pick', 0, 'opening-take'); await g.waitNoScreen(); await g.press('main-action'); await sleep(400);
  const look = () => g.run(() => { const n = document.getElementById('ach-notice'), r = n.getBoundingClientRect(), s = window.idlePMState, hit = []; if (r.width) for (let x = r.left + 2; x < r.right; x += 6) for (let y = r.top + 2; y < r.bottom; y += 5) { n.style.visibility = 'hidden'; const e = document.elementFromPoint(x, y); n.style.visibility = ''; if (e && (e.closest('button, [role="button"], [tabindex="0"]') || (e.childNodes.length && Array.from(e.childNodes).some((t) => { if (t.nodeType !== 3 || !t.textContent.trim()) return false; const a = document.createRange(); a.selectNodeContents(t); return Array.from(a.getClientRects()).some((c) => x >= c.left && x <= c.right && y >= c.top && y <= c.bottom); })))) hit.push((e.getAttribute('data-test') || e.className || e.tagName) + ''); }
    return { shown: r.width > 0, text: n.textContent, hit: Array.from(new Set(hit)).join(), paused: s.paused, sim: s.simMs, focus: document.activeElement.getAttribute('data-test') || document.activeElement.tagName, live: document.getElementById('ach-live').textContent, role: document.getElementById('ach-live').getAttribute('role'), board: Math.round(document.getElementById('board').getBoundingClientRect().top), in: r.left >= 0 && r.right <= innerWidth }; });
  await g.run(() => { window.idlePMState.stats.input.mouse = 0; }); const was = await look(); env.check(!was.shown, 'nothing yet'); await g.run(() => { const f = window.idlePMState.stats.feats; f.built = 14; f.robots = 1; f.golden = 1; }); await g.waitFor(() => document.getElementById('ach-notice').getBoundingClientRect().width > 0, [], 9000, 'the notice');
  const now = await look(); env.check(/3 achievements/.test(now.text) && /New PM: Hank/.test(now.text) && /Boots On/.test(now.live) && now.role === 'status', 'three share one notice, read out: ' + now.text + ' / ' + now.live); env.check(!now.hit && now.in && now.board === was.board, 'it covers nothing and moves nothing' + at + ': ' + now.hit + ' ' + now.board + '/' + was.board); env.check(!now.paused && now.sim > was.sim && now.focus === was.focus, 'the week goes on and the focus stays: ' + now.focus); const b = await g.run(pageAchWhole); env.check(!b.length, 'its text is whole' + at + ' ' + b.join('; ')); await pmShot(env, g, 'ach-notice-' + w);
  await g.waitFor(() => document.getElementById('ach-notice').hidden, [], 12000, 'the notice gone'); await g.run(() => { const f = window.idlePMState.stats.feats; f.reach = 20; }); await g.waitFor(() => /Big Moment/.test(document.getElementById('ach-notice').textContent) && !document.getElementById('ach-notice').hidden, [], 9000, 'the next one'); await g.page.reload(); g.keepOld = true; await g.waitStart(); await sleep(400); env.check(!(await g.status()).screen, 'a reload says none of them again'); await g.press('start-continue'); await g.waitNoScreen(); env.check(!(await look()).shown, 'nor on the board');
  await g.run(() => { const s = window.idlePMState; s.schedule = {}; s.simMs = window.IdlePM.engine.weekMs(s) * .985; }); if ((await g.status()).paused) await g.press('pause'); await g.playUntil(() => /draft|week-ready/.test(document.querySelector('[data-test="dialog"]').getAttribute('data-test-screen') || ''), [], { label: 'the report' });
  const said = await g.run(() => [Array.from(document.querySelectorAll('[data-test="pm-news"]'), (e) => e.textContent), Array.from(document.querySelectorAll('[data-test="ach-news"]'), (e) => e.textContent)]); env.check(said[0].length === 1 && /New PM: Hank/.test(said[0][0]) && /Boots On/.test(said[0][0]), 'Hank and Boots On are one message: ' + said[0].join(' | ')); env.check(said[1].length === 1 && /First Robot/.test(said[1][0]) && /Pure Gold/.test(said[1][0]) && /Big Moment/.test(said[1][0]) && !/Boots On/.test(said[1][0]), 'the others are listed once: ' + said[1].join(' | ')); await pmShot(env, g, 'ach-report-' + w);
  noErrors(env, g);
}
for (const [w, h] of [[320, 640], [390, 844], [800, 900], [1101, 800], [1440, 900]]) flows['ach-notice-' + w] = (env) => achNotice(env, w, h);
// From the Menu during a year: the week waits, and Back leads to the Menu, then to the game.
flows['ach-menu'] = async function (env) {
  const g = await pmGame(env, 'dana', 1440, 900, 'seed=4&issueChance=0&week=600'); const sim = () => g.run(() => window.idlePMState.simMs);
  await g.click('menu-button'); await g.waitScreen('menu'); await g.click('menu-achievements'); await g.waitScreen('achievements'); const a = await g.run(pageAch), t = await sim(); env.check(a.who === 'dana' && a.back === 'Back', 'this Project\'s PM is chosen: ' + a.who); await sleep(700); env.check(await sim() === t, 'the week waits'); await g.click('dialog-close'); await g.waitScreen('menu'); await g.click('menu-close'); await g.waitNoScreen(); await sleep(600); env.check(await sim() > t, 'and goes on');
  const ids = () => g.run(() => Object.keys(JSON.parse(localStorage.getItem('idlepm:record')).ach || {}).join()), had = await ids(); // the PMs unlocked for this flow have theirs
  await g.run(() => { const f = window.idlePMState.stats.feats; f.built = 14; f.robots = 5; f.reach = 20; }); await sleep(6500); env.check(await g.run(() => document.getElementById('ach-notice').hidden) && await ids() === had && !/robot-parade|big-moment/.test(had), 'a game with test options earns nothing'); noErrors(env, g);
};

const DEFAULT_ORDER = ['ach-first', 'ach-import', 'ach-menu', 'ach-screen-320', 'ach-screen-390', 'ach-screen-800', 'ach-screen-1280', 'ach-screen-1920', 'ach-notice-320', 'ach-notice-390', 'ach-notice-800', 'ach-notice-1101', 'ach-notice-1440', 'pm-rosalind-320', 'pm-rosalind-1440', 'tree-favorites-320', 'tree-favorites-b-320', 'tree-favorites-390', 'tree-favorites-b-390', 'tree-favorites-1280', 'tree-favorites-b-1280', 'tree-favorites-1920', 'tree-favorites-b-1920', 'tree-favorite-look', 'pm-replaced', 'pm-stamps-passed', 'pm-stamps-missed', 'pm-stamps-complete', 'pm-coin-320', 'pm-coin-390', 'pm-coin-1440', 'pm-peg-320', 'pm-peg-1440', 'pm-seven-390', 'pm-seven-1440', 'special-numbers-320', 'special-numbers-390', 'special-numbers-1101', 'special-numbers-1440', 'pm-choose', 'pm-unlocks', 'pm-board', 'pm-monday', 'pm-clicks-1440', 'pm-clicks-1101', 'pm-clicks-390', 'pm-clicks-320', 'pm-hand', 'pm-results', 'pm-size-320', 'pm-size-390', 'pm-size-800', 'pm-size-1101', 'pm-size-1280', 'pm-size-1300', 'pm-size-1440', 'project-lengths', 'project-keys', 'project-replace', 'project-complete', 'project-missed', 'project-ended-before', 'project-old-save', 'project-backup', 'project-size-320', 'project-size-390', 'project-size-1440', 'ability-freeze', 'ability-skip', 'ability-low-motion', 'ability-effects-1', 'ability-effects-2', 'ability-effects-3', 'phone-ability-effects-1', 'phone-ability-effects-2', 'phone-ability-effects-3', 'phone-second-look-text', 'tree-ability-outline', 'unit-tests', 'load', 'new-run', 'follow-up', 'press-counts', 'phone-press-counts-320', 'phone-press-counts-375', 'phone-press-counts-390', 'phone-press-counts-412', 'job-tiles-1440', 'job-tiles-1366', 'job-tiles-1101', 'job-tiles-800', 'job-tiles-320', 'job-tiles-375', 'job-tiles-390', 'job-tiles-412', 'job-escalation-1440', 'job-golden-1440', 'job-escalation-1101', 'job-golden-1101', 'job-escalation-320', 'job-golden-320', 'job-escalation-375', 'job-golden-375', 'job-escalation-390', 'job-golden-390', 'job-escalation-412', 'job-golden-412', 'pause-speed', 'week-report', 'issue', 'month-close', 'year-end', 'queue', 'queue-fit', 'many-slots', 'save-week-close', 'save-19-year', 'save-20-year', 'year2-board', 'intake-pad', 'intake-pad-phone', 'board-ui', 'crew', 'sheet', 'popups', 'popup-guard', 'phone-popup-guard-320', 'phone-popup-guard-375', 'phone-popup-guard-390', 'phone-popup-guard-412', 'autosave', 'stats', 'two-tab', 'backup', 'phone-board', 'phone-popups', 'phone-fit-board', 'phone-fit-popups', 'phone-details', 'phone-touch-switch', 'phone-title-fit', 'tree', 'phone-tree', 'tree-maps', 'tree-rings-1440', 'tree-rings-390', 'tree-split', 'tree-split-hold', 'save-21-year', 'save-22-holding', 'save-24-abilities', 'save-24-first', 'tree-migration', 'quarter-budget', 'issue-stamp', 'look', 'abilities', 'ability-issue', 'phone-abilities', 'forecast-called-off', 'issues-ui', 'phone-issues-ui-320', 'phone-issues-ui-375', 'phone-issues-ui-390', 'phone-issues-ui-412', 'phone-issue-texts-320', 'phone-issue-texts-375', 'phone-issue-texts-390', 'phone-issue-texts-412', 'phone-strip-320', 'phone-strip-375', 'phone-strip-390', 'phone-strip-412', 'issues-old-saves', 'board-layout', 'ends', 'phone-ends', 'board-on-screen', 'ce-cards', 'design-cards', 'permitting-cards', 'card-tags', 'construction-cards', 'activation-cards', 'fc-cards', 'mini-labels', 'phone-check',
  'start-first', 'start-continue', 'start-newrun', 'start-replace', 'start-play-seed', 'start-skip', 'start-popups', 'start-menu', 'start-menu-import',
  'cut-corners', 'messages-no-push', 'one-line-labels', 'hover-and-speeds', 'step1-fixes', 'phone-step1-fixes', 'popup-scrollbar', 'special-jobs', 'special-rework', 'phone-special', 'hold-mouse', 'hold-enter', 'hold-space', 'hold-finger-390', 'hold-finger-320', 'hold-special', 'hold-numbers-1440', 'hold-numbers-1101', 'hold-numbers-390', 'hold-numbers-320', 'job-info', 'robot-outline', 'robot-spots-1440', 'robot-spots-390', 'robots-1440', 'robots-1366', 'robots-1101', 'robots-800', 'robots-390', 'robots-320', 'robots-live-1440', 'robots-live-390', 'robots-low-motion', 'phone-second-finger', 'escalation-look', 'escalation-narrow', 'escalation-pile', 'phone-escalation', 'phone-escalation-2', 'golden-look', 'golden-narrow', 'phone-golden', 'phone-golden-2', 'rework-look', 'rework-sizes', 'phone-rework', 'phone-rework-2'];
// Opt-in (17.0 step 7; not in the default run): draft-fit (about 7 minutes; run it when card layouts change and once before a
// release) and name-widths (measures card names for the name-fit unit test; run it after adding or renaming cards).

// ---------- Build 14.0 follow-up: board layout ----------
// The dock never covers the perk hand (desktop, any width), every column lines up (with and without auto-clickers), the
// phone's message strip never moves the stage badges, and no table breaks a word (phone).
function pageDockHand() {
  const d = document.getElementById('dock'), dr = d.getBoundingClientRect(), perks = document.getElementById('perks');
  const parts = Array.from(document.querySelectorAll('#perks .chip, #perks .hand-info')).map((e) => e.getBoundingClientRect()).filter((x) => x.width);
  const hit = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const tb = document.getElementById('titleblock'), tr = tb.getBoundingClientRect(), tbShown = getComputedStyle(tb).visibility !== 'hidden';
  const sub = Array.from(document.querySelectorAll('#h-abil .abtn-s')).map((e) => getComputedStyle(e).display);
  const keys = Array.from(document.querySelectorAll('#h-abil .abtn-k')).filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.textContent);
  const hand = { left: Math.min(...parts.map((x) => x.left)), right: Math.max(...parts.map((x) => x.right)), top: Math.min(...parts.map((x) => x.top)), bottom: Math.max(...parts.map((x) => x.bottom)) };
  const trough = Array.from(document.querySelectorAll('.trough')).map((t) => t.getBoundingClientRect().bottom);
  const vis = (h) => { const e = document.querySelector('[data-test="' + h + '"]'); return !!(e && e.offsetParent && getComputedStyle(e).display !== 'none'); };
  const act = document.getElementById('h-action');
  return { w: window.innerWidth, fit: d.dataset.fit || '', fan: perks.hasAttribute('data-fan') ? parseFloat(perks.style.getPropertyValue('--fan')) : 0,
    hits: parts.filter((x) => hit(x, dr)).length, parts: parts.length, clear: Math.round(dr.left - hand.right),
    inside: dr.left >= 0 && dr.right <= window.innerWidth && dr.bottom <= window.innerHeight, tbHits: tbShown ? parts.filter((x) => hit(x, tr)).length + (hit(tr, dr) ? 1 : 0) : 0,
    oneRow: dr.bottom > hand.top && dr.top < hand.bottom && Math.abs(dr.bottom - (window.innerHeight - 18)) <= 1,
    troughGap: Math.round(Math.min(perks.getBoundingClientRect().top, dr.top) - Math.max(...trough)), troughSpread: Math.round(Math.max(...trough) - Math.min(...trough)),
    cycle: vis('speed-cycle'), four: !!document.querySelector('[data-test="speed-1x"]'), pause: vis('pause'),
    subShown: sub.filter((x) => x !== 'none').length, abil: sub.length, keys: keys.join(''), action: act.textContent, actionTitle: act.title,
    widths: { dock: Math.round(dr.width), hand: Math.round(hand.right - hand.left), handL: Math.round(hand.left), abil: Math.round(document.getElementById('h-abil').getBoundingClientRect().width),
      abtn: Array.from(document.querySelectorAll('#h-abil .abtn'), (e) => Math.round(e.getBoundingClientRect().width)).join('/'), action: Math.round(act.getBoundingClientRect().width),
      info: Math.round(document.querySelector('#perks .hand-info').getBoundingClientRect().width), hands: Array.from(document.querySelectorAll('#perks .hand'), (e) => Math.round(e.getBoundingClientRect().width)).join('/') } };
}
// The top bar: the clock, the score panel, the general notes and the buttons never overlap, and the score panel's head line
// (the month and "Goal … · Year …") is not cut off.
function pageTopBar() {
  const r = (e) => e && e.offsetParent !== null && getComputedStyle(e).display !== 'none' ? e.getBoundingClientRect() : null;
  const boxes = { clock: r(document.querySelector('.clock-hud')), score: r(document.getElementById('h-score')), notes: r(document.getElementById('notes')), buttons: r(document.querySelector('.hud-buttons')) };
  const names = Object.keys(boxes).filter((k) => boxes[k]), hits = [];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    const a = boxes[names[i]], b = boxes[names[j]];
    if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) hits.push(names[i] + '/' + names[j]);
  }
  const head = document.querySelector('.score-head'), yr = document.querySelector('.score-head .yr-goal').getBoundingClientRect(), sc = boxes.score;
  return { hits, notes: !!boxes.notes, headFits: head.scrollWidth <= head.clientWidth + 1 && yr.right <= sc.right - 8, inside: names.every((k) => boxes[k].left >= 0 && boxes[k].right <= window.innerWidth),
    score: Math.round(sc.width), head: head.textContent.replace(/\s+/g, ' ').trim() };
}
function pageColumns() {
  const cols = Array.from(document.querySelectorAll('[data-test="board"] > [data-stage]')).filter((c) => c.offsetParent);
  const box = (e) => { const r = e.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; };
  const rows = cols.map((c) => ({ stage: c.dataset.stage, head: box(c.querySelector('.col-head')), work: box(c.querySelector('.trough, .bin')), auto: !!c.querySelector('[data-test="auto-icon"]') }));
  const spread = (f) => Math.max(...rows.map(f)) - Math.min(...rows.map(f));
  return { n: rows.length, autos: rows.filter((r) => r.auto).length, headTop: spread((r) => r.head.top), workTop: spread((r) => r.work.top), workBottom: spread((r) => r.work.bottom),
    rows: rows.map((r) => r.stage + ' ' + r.work.top + '-' + r.work.bottom).join(', ') };
}
function pageStrip() {
  const tabs = document.getElementById('stage-tabs').getBoundingClientRect(), col = document.querySelector('[data-test="board"] > .col.on');
  const shown = ['notice', 'notes', 'h-msg'].filter((id) => { const e = document.getElementById(id); return e && !e.hidden && getComputedStyle(e).display !== 'none'; });
  const heights = shown.map((id) => Math.round(document.getElementById(id).getBoundingClientRect().height));
  return { strip: document.getElementById('app').dataset.strip || '', shown, heights, tabsTop: Math.round(tabs.top), colTop: col ? Math.round(col.getBoundingClientRect().top) : null };
}
// Every visible table in the popup: inside a box that scrolls sideways, and no word split across two lines.
function pageTables() {
  const out = { tables: 0, unwrapped: 0, split: [], months: [] };
  document.querySelectorAll('#dialog table').forEach((t) => {
    if (!t.offsetParent) return;
    out.tables++;
    const w = t.parentElement;
    if (!w.classList.contains('tbl') || getComputedStyle(w).overflowX !== 'auto') out.unwrapped++;
    const walk = document.createTreeWalker(t, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const re = /\S+/g;
      for (let m = re.exec(n.data); m; m = re.exec(n.data)) {
        const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
        const lines = new Set(Array.from(r.getClientRects()).filter((x) => x.width > 0).map((x) => Math.round(x.top)));
        if (lines.size > 1) out.split.push(m[0]);
      }
    }
  });
  const mt = document.querySelector('#dialog [data-test="months-table"]');
  if (mt && mt.offsetParent) out.months = Array.from(mt.rows).slice(1, -1).map((r) => r.cells[0].textContent);
  return out;
}
// A save at the end of Year 1 (December's recap, the year closed): seed 3, the good player.
function yearEndBackupFile(dir) {
  const E = require(path.join(ROOT, 'src/engine.js')), SV = require(path.join(ROOT, 'src/save.js'));
  const AP = require(path.join(ROOT, 'tests/autoplay.js'));
  const cfg = JSON.parse(JSON.stringify(require(path.join(ROOT, 'src/config.js'))));
  const s = AP.playMonth(E, cfg, { seed: 3, strategy: 'good', months: 12 }).state;
  if (s.phase !== 'recap' || !s.runComplete) throw new Error('yearEndBackupFile: not at the year end (' + s.phase + ')');
  const iso = new Date().toISOString();
  const run = { id: 'year-end-flow-' + Date.now(), build: SV.BUILD, seed: 3, seedSource: 'chosen', custom: false, customOptions: [], startedAt: iso };
  const file = path.join(dir, 'year-end-backup-' + Date.now() + '.json');
  fs.writeFileSync(file, SV.stringify(SV.makeSave(s, run, {}, iso)));
  return file;
}
flows['board-layout'] = async function (env) {
  const saved = [];
  // Desktop (14.0 finish): a full hand (six perks and a one-shot) with three abilities and a Construction auto-clicker, then a
  // short hand (three perks, no auto-clicker). At every width the hand and the dock share the bottom row and never overlap,
  // the troughs keep their full height (down to 30px above that row), and the row gives way in order: compact ability
  // buttons, then the fanned hand, then the short phase label. The top bar fits too.
  for (const hand of ['full', 'short']) {
    const g = await env.game();
    await g.page.viewport(1440, 900);
    const full = hand === 'full';
    await importAbilityBackup(env, g, full ? { own: ['night-shift', 'emergency-locate', 'second-look'], slots: ['night-shift', 'emergency-locate', 'second-look'], autos: ['construction'] }
      : { own: ['night-shift', 'emergency-locate', 'second-look'], slots: ['night-shift', 'emergency-locate', 'second-look'], perks: 3 });
    await g.waitScreen('tree');
    await g.click('tree-back');
    await g.waitNoScreen();
    const seen = [];
    for (const w of [1440, 1366, 1280, 1180, 1110]) {
      await g.page.viewport(w, 900);
      await sleep(600);
      const d = await g.run(pageDockHand);
      const at = hand + ' hand at ' + w + 'px: ';
      seen.push(w + ':' + (d.fit || 'as designed') + (d.fan ? ' fan ' + d.fan : ''));
      env.check(d.parts > 0 && d.hits === 0 && d.clear >= 8 && d.inside && d.tbHits === 0, at + 'the dock (and the title block) cover none of the hand (' + d.clear + 'px apart)' + (d.hits || d.clear < 8 ? ' ' + JSON.stringify(d) : ''));
      env.check(d.oneRow, at + 'the hand and the dock share the bottom row (the dock at the window\'s foot)');
      // 20.0: below 1366px three tiles (names in full) need more than this window: the page scrolls, and at its end the
      // troughs end above the bottom row as ever. The other checks go on from the top of the page.
      // 21.0: a board that has to scroll has 18px more paper under it (46 to 52); one that fits, as ever (28 to 34).
      let gap = d.troughGap; const scrolls = gap < 28 && w < 1366;
      if (scrolls) {
        gap = await g.run(() => { window.scrollTo(0, document.documentElement.scrollHeight); return 0; }).then(() => sleep(200)).then(() => g.run(pageDockHand)).then((x) => x.troughGap);
        await g.run(() => window.scrollTo(0, 0)); await sleep(200);
      }
      env.check((scrolls ? gap >= 46 && gap <= 52 : gap >= 28 && gap <= 34) && d.troughSpread <= 1, at + 'the troughs keep their full height, ending ' + gap + 'px above the bottom row' + (gap === d.troughGap ? '' : ' at the end of the page'));
      env.check(d.cycle && d.pause && !d.four, at + 'Play/Pause and one speed button');
      const fits = d.fit.split(' ').filter(Boolean);
      env.check((!d.fan || fits.includes('abil')) && (!fits.includes('short') || (d.fan && fits.includes('abil'))) && (!fits.includes('tight') || fits.includes('short')) && (w < 1180 || !fits.includes('tight')), at + 'it gives way in order (compact abilities, fan, short label): ' + (d.fit || 'nothing') + (d.fan ? ', fan ' + d.fan + 'px' : '') + ' ' + JSON.stringify(d.widths));
      env.check(fits.includes('abil') ? d.subShown === 0 && d.keys === '123' : d.subShown === d.abil && d.keys === '', at + 'the ability buttons ' + (fits.includes('abil') ? 'show name, dot and key number only (' + d.keys + ')' : 'keep their state line'));
      env.check(fits.includes('short') ? d.action.length < d.actionTitle.length && d.actionTitle.length > 0 : !d.actionTitle, at + 'the phase button reads "' + d.action + '"' + (d.actionTitle ? ' (full: "' + d.actionTitle + '")' : ''));
      const c = await g.run(pageColumns);
      env.check(c.n === 6 && c.headTop <= 1 && c.workTop <= 1 && c.workBottom <= 1 && (full ? c.autos === 1 : c.autos === 0),
        at + 'all six columns start and end on the same lines, ' + (full ? 'with' : 'without') + ' an auto-clicker (' + c.rows + ')');
      const t = await g.run(pageTopBar);
      env.check(t.hits.length === 0 && t.headFits && t.inside && (t.notes || !full), at + 'the top bar fits: nothing overlaps' + (t.notes ? ' (General Notes shown)' : '') + ', the score head is whole (' + t.head + ', ' + t.score + 'px)' + (t.hits.length ? ': ' + t.hits.join(', ') : ''));
      if (d.fan) {
        // A fanned card lifts when hovered, so it can be read. The pointer first leaves the hand (since 15.0b the tree's
        // Back to board button, clicked above, lies over the hand, so the pointer may already rest on a card).
        await g.page.move(720, 300); await sleep(250);
        const pt = await g.run(() => { const c = document.querySelectorAll('#perks .hand .chip')[2], r = c.getBoundingClientRect(); return { x: r.left + 10, y: r.top + r.height - 20, top: r.top }; });
        await g.page.move(pt.x, pt.y);
        await sleep(250);
        const lifted = await g.run(() => document.querySelectorAll('#perks .hand .chip')[2].getBoundingClientRect().top);
        env.check(lifted < pt.top - 8, at + 'a fanned card lifts when hovered (' + Math.round(pt.top) + ' -> ' + Math.round(lifted) + ')');
        await g.page.move(4, 4);
        await sleep(250);
      }
      if (full && (w === 1180 || w === 1280 || w === 1440)) await abShot(env, g, saved, 'desktop-board-' + w);
    }
    env.note(hand + ' hand: ' + seen.join(', '));
    if (!full) env.check(!/short/.test(seen[0]), 'three perks: no short label at 1440 (' + seen.join(', ') + ')');
  }
  // Phone: the result toast and the notes share one strip; the stage badges never move.
  const p = await phoneWeek1(env, 'seed=4&week=6&issueChance=1');
  await sleep(300);
  const s0 = await p.run(pageStrip);
  await p.waitFor(() => !!document.querySelector('[data-test="dialog"][data-test-screen="issue"]'), [], 30000, 'an issue');
  await p.tap('issue-risky', 0, 'dialog'); await p.tap('issue-confirm');
  await p.waitScreen('issue-result');
  await p.tap('issue-result-continue');
  await p.waitNoScreen();
  await p.tap('pause');
  await sleep(300);
  const s1 = await p.run(pageStrip);
  env.check(s1.strip === 'notice' && s1.shown.join() === 'notice' && s1.tabsTop === s0.tabsTop && s1.colTop === s0.colTop,
    'phone: the result message shows in the strip (only it), and the stage badges and column stay put (' + JSON.stringify([s0, s1]) + ')');
  await abShot(env, p, saved, 'phone-board-message');
  await p.tap('issue-result-dismiss');
  await sleep(300);
  const s2 = await p.run(pageStrip);
  env.check(s2.strip !== 'notice' && s2.shown.length <= 1 && s2.tabsTop === s0.tabsTop && s2.colTop === s0.colTop, 'phone: dismissed, the strip shows ' + (s2.strip || 'nothing') + ' and nothing below it moves');
  await abShot(env, p, saved, 'phone-board-no-message');
  // Phone tables: the year's results (recap breakdown, Menu) and the stats; three-letter months, no word split.
  const y = await env.touchGame(); y.touch = true; await y.page.mobileViewport(390, 844);
  await y.goto('seed=9');
  await y.waitScreen('opening');
  await y.tap('opening-pick', 0, 'dialog'); await y.tap('opening-take');
  await y.waitNoScreen();
  await y.tap('menu-button'); await y.waitScreen('menu'); await y.tap('run-panel-toggle');
  await y.page.setFiles('[data-test="import-file"]', yearEndBackupFile(path.dirname(y.page.ctx.downloadDir || require('os').tmpdir())));
  await y.waitScreen('confirm-import'); await y.tap('confirm-replace');
  await y.waitScreen('recap');
  await y.tap('recap-breakdown');
  await sleep(300);
  let t = await y.run(pageTables);
  env.check(t.tables >= 2 && t.unwrapped === 0 && t.split.length === 0, 'phone year result breakdown: ' + t.tables + ' tables, each in a sideways-scrolling box, no word split (' + t.split.join(', ') + ')');
  env.check(t.months.length === 12 && t.months.every((m) => /^[A-Z][a-z]{2}$/.test(m)), 'three-letter months: ' + t.months.join(' '));
  // 14.0 finish: the Result column reads MET or the shortfall as a negative number, and every month row is one line.
  const mr = await y.run(() => { const t = document.querySelector('#dialog [data-test="months-table"]'), rows = Array.from(t.rows).slice(1, 13);
    const col = Array.from(t.rows[0].cells).findIndex((c) => c.textContent.trim() === 'Result'), total = t.rows[13];
    return { col, results: rows.map((r) => r.cells[col].textContent.trim()), heights: rows.concat(total ? [total] : []).map((r) => Math.round(r.getBoundingClientRect().height)),
      missed: rows.map((r) => r.cells[col].querySelector('.missed')).filter(Boolean).map((b) => ({ color: getComputedStyle(b).color, title: b.title })) }; });
  env.check(mr.col >= 0 && mr.results.every((x) => /^MET$/.test(x) || /^−[\d,]+Missed by [\d,]+$/.test(x)) && mr.results.some((x) => x !== 'MET'),
    'the Result column: MET or the shortfall as "−1,418" (words for screen readers): ' + mr.results.map((x) => x.replace(/Missed by.*/, '')).join(' '));
  env.check(mr.missed.every((m) => /^Missed by [\d,]+$/.test(m.title)) && Math.max(...mr.heights) - Math.min(...mr.heights) <= 1,
    'every month row and the Year to date row on one line (' + Array.from(new Set(mr.heights)).join('/') + 'px), the shortfall titled "Missed by …"');
  await abShot(env, y, saved, 'phone-year-breakdown');
  // 14.0 finish: every ability's picker text fits its card, on a desktop and on a phone (all 15 owned).
  const all = require(path.join(ROOT, 'src/abilities.js')).LIST.map((a) => a.id);
  const fitCards = () => Array.from(document.querySelectorAll('[data-test="picker-card"][data-owned="true"] .abp-e')).filter((e) => e.offsetParent)
    .map((e) => ({ id: e.closest('[data-ability]').dataset.ability, cut: e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1 || e.closest('.abp-card').scrollHeight > e.closest('.abp-card').clientHeight + 1 }));
  const gd = await env.game();
  await gd.page.viewport(1440, 900);
  await importAbilityBackup(env, gd, { own: all, slots: ['night-shift', 'second-look', 'redesign'] });
  await gd.waitScreen('tree');
  await gd.click('tree-abilities');
  await gd.waitScreen('tree-abilities');
  const dc = await gd.run(fitCards);
  env.check(dc.length === 15 && dc.every((c) => !c.cut), 'desktop picker: all 15 ability texts fit their cards' + (dc.some((c) => c.cut) ? ': cut ' + dc.filter((c) => c.cut).map((c) => c.id).join(', ') : ''));
  const gp = await env.touchGame(); gp.touch = true; await gp.page.mobileViewport(390, 844);
  await importAbilityBackup(env, gp, { own: all, slots: ['night-shift', 'second-look', 'redesign'] });
  await gp.waitScreen('tree');
  await gp.tap('tree-abilities');
  await gp.waitScreen('tree-abilities');
  const pc = [];
  for (let i = 0; i < 5; i++) { await gp.tap('picker-tab', i); pc.push(...await gp.run(fitCards)); }
  env.check(pc.length === 15 && pc.every((c) => !c.cut), 'phone picker: all 15 ability texts fit their cards (five tabs)' + (pc.some((c) => c.cut) ? ': cut ' + pc.filter((c) => c.cut).map((c) => c.id).join(', ') : ''));
  if (env.shots) env.note('screenshots: ' + saved.join(', '));
};
flows['board-layout'].timeout = 300000;

// ---------- 19.0 step 1: small fixes ----------
// The dock and the title block have cut corners at every width, up to 1100px too (they were square there from 16.2 to 18.1), and
// their fill stays inside them (board-on-screen looks for anything over the board).
function pageCorners() {
  const out = {};
  [['dock', '#dock'], ['title block', '#titleblock']].forEach(([name, sel]) => {
    const e = document.querySelector(sel), b = getComputedStyle(e, '::before'), r = e.getBoundingClientRect(), cs = getComputedStyle(e);
    const cuts = Array.from(e.querySelectorAll(':scope > .fr > .ln.c')).filter((c) => { const q = c.getBoundingClientRect(); return q.width > 4 && q.height > 4 && q.left > r.left - 8 && q.right < r.right + 8 && q.top > r.top - 8 && q.bottom < r.bottom + 8; });
    out[name] = { cuts: cuts.length, clip: /polygon/.test(b.clipPath) && parseFloat(b.width) <= r.width + 1 && parseFloat(b.height) <= r.height + 1, positioned: cs.position !== 'static',
      ct: parseFloat(cs.getPropertyValue('--ct')) || cs.getPropertyValue('--ct'), square: cs.backgroundColor };
  });
  return out;
}
flows['cut-corners'] = async function (env) {
  const saved = [];
  for (const [w, h] of [[1440, 900], [1100, 800], [900, 800], [761, 800]]) {
    const g = await env.game();
    await g.page.viewport(w, h);
    await g.startWeek1('seed=4&week=600&issueChance=0');
    const c = await g.run(pageCorners);
    env.check(Object.values(c).every((x) => x.cuts === 4 && x.clip && x.positioned && /rgba\(0, 0, 0, 0\)|transparent/.test(x.square)), w + ': the dock and the title block have four cut corners, no square fill (' + JSON.stringify(c) + ')');
    await boardSeen(env, g, w + ' wide');
    await g.run(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await abShot(env, g, saved, 'dock-title-' + w);
  }
  for (const [w, h] of [[320, 640], [375, 667], [390, 844], [412, 915]]) {
    const g = await env.touchGame(); g.touch = true;
    await g.page.mobileViewport(w, h);
    await g.goto('seed=4&week=600&issueChance=0'); await g.waitScreen('opening');
    await g.tap('opening-pick', 0, 'dialog'); await g.tap('opening-take'); await g.waitNoScreen(); await g.tap('main-action');
    const c = await g.run(pageCorners);
    env.check(Object.values(c).every((x) => x.cuts === 4 && x.clip && x.positioned), 'phone ' + w + ': the dock and the title block have four cut corners (' + JSON.stringify(c) + ')');
    await boardSeen(env, g, 'phone ' + w);
    await abShot(env, g, saved, 'phone-board-' + w);
  }
  if (saved.length) env.note('screenshots: ' + saved.join(', '));
};
flows['cut-corners'].timeout = 240000;

// Nothing said on the board moves it: the issue result, the HUD message and the saving notice, each alone and all at once, at
// desktop, narrow and phone widths. A message also shows whole: inside the screen, one line of its own, never under another.
function pageBoardPlace() {
  const q = (s) => document.querySelector(s).getBoundingClientRect();
  const col = Array.from(document.querySelectorAll('[data-test="board"] > .col')).find((c) => c.offsetParent), tr = col.querySelector('.trough, .bin').getBoundingClientRect(), dock = q('#dock');
  const y = window.scrollY; // places on the page: pressing a button may scroll it
  return { col: Math.round(col.getBoundingClientRect().top + y), trough: Math.round(tr.top + y), h: Math.round(tr.height), dock: Math.round(dock.top + (getComputedStyle(document.querySelector('#dock')).position === 'fixed' ? 0 : y)), page: document.documentElement.scrollHeight };
}
function pageMessages() {
  const shown = ['notice', 'h-msg', 'save-notice'].map((id) => document.getElementById(id)).filter((e) => !e.hidden && e.textContent && getComputedStyle(e).display !== 'none');
  const R = (e) => { const g = document.createRange(); g.selectNodeContents(e); const r = e.id === 'h-msg' ? g.getBoundingClientRect() : e.getBoundingClientRect(); return { id: e.id, l: r.left, r: r.right, t: r.top, b: r.bottom }; };
  const b = shown.map(R), hits = [];
  for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) if (b[i].l < b[j].r && b[i].r > b[j].l && b[i].t < b[j].b - 1 && b[i].b > b[j].t + 1) hits.push(b[i].id + '/' + b[j].id);
  return { shown: b.map((x) => x.id), out: b.filter((x) => x.l < 0 || x.r > innerWidth + 1).map((x) => x.id), hits,
    cut: shown.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.id),
    over: b.filter((x) => { const c = Array.from(document.querySelectorAll('[data-test="board"] > .col')).find((k) => k.offsetParent); return x.id !== 'save-notice' && x.b > c.getBoundingClientRect().top + 1; }).map((x) => x.id) };
}
flows['messages-no-push'] = async function (env) {
  const saved = [];
  for (const [w, h, phone] of [[1440, 900], [1100, 800], [900, 800], [800, 900], [761, 800], [320, 640, 1], [375, 667, 1], [390, 844, 1], [412, 915, 1]]) {
    const at = (phone ? 'phone ' : '') + w + ': ';
    const g = phone ? await env.touchGame() : await env.game();
    if (phone) { g.touch = true; await g.page.mobileViewport(w, h); } else await g.page.viewport(w, h);
    const press = (k, i, d) => phone ? g.tap(k, i, d) : g.click(k, i, d);
    await g.goto('seed=4&week=30&issue=ce-survey-gap');
    await g.waitScreen('opening'); await press('opening-pick', 0, 'dialog'); await press('opening-take'); await g.waitNoScreen();
    await g.run(() => { const s = window.idlePMState; s.tree.levels[window.IdlePM.abilities.get('night-shift').node] = 1; s.abilities.slots[0] = 'night-shift'; }); // so the ability keys work
    await press('main-action');
    await g.waitFor(() => window.idlePMState.phase === 'running', [], 5000, 'running');
    await sleep(200);
    const none = await g.run(pageBoardPlace);
    await (phone ? g.phoneSpeed('fast') : g.speed('fast'));
    await g.waitFor(() => !!window.idlePMState.issue, [], 40000, 'an issue');
    await g.waitScreen('issue'); await press('issue-safe', 0, 'dialog'); await press('issue-confirm'); await g.skipResult(phone); await g.waitNoScreen();
    await press('pause'); await sleep(250);
    const same = (p) => p.col === none.col && p.trough === none.trough && p.h === none.h && p.dock === none.dock && p.page === none.page;
    const look = async (what, want) => {
      await sleep(200);
      const p = await g.run(pageBoardPlace), m = await g.run(pageMessages);
      env.check(same(p), at + what + ': the board does not move (' + JSON.stringify(none) + ' -> ' + JSON.stringify(p) + ')');
      const sp = await g.run(() => { const e = document.querySelector('#h-msg'); if (!e.offsetParent || !e.textContent || innerWidth > 760) return null; const r = document.createRange(); r.selectNodeContents(e); const q = r.getBoundingClientRect(), b = e.getBoundingClientRect(); return [q.top - b.top, b.bottom - q.bottom, q.height].map(Math.round); });
      env.check(!sp || (sp[0] >= 4 && sp[1] >= 4), at + what + ': space above and below the message ' + JSON.stringify(sp));
      env.check(m.shown.join() === want && !m.out.length && !m.hits.length && !m.cut.length && !m.over.length, at + what + ': shown whole, on nothing else (' + JSON.stringify(m) + ')');
    };
    await look('the issue result', 'notice');
    await abShot(env, g, saved, 'message-' + w);
    // A HUD message: a refused ability key (an empty slot) on a desktop; on a phone the page's own message line, written here.
    const say = () => g.run(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: '2', code: 'Digit2', bubbles: true })); });
    await say(); await sleep(200);
    const msg = await g.run(() => document.getElementById('h-msg').textContent);
    env.check(/^Ability slot 2 is empty/.test(msg), at + 'the HUD message: "' + msg + '"');
    await look('the result and the message', w > 1100 ? 'notice,h-msg' : 'h-msg');
    // The saving notice, as the page shows it when storage fails.
    await g.run(() => { const n = document.getElementById('save-notice'); n.innerHTML = '<span>Autosave failed: the browser refused to store the run (quota exceeded). Your progress is only in this tab until saving works again. Export a backup to keep it.</span>' +
      '<button class="mini">Export backup</button><button class="mini">Dismiss</button>'; n.hidden = false; });
    await look('all three', w > 1100 ? 'notice,h-msg,save-notice' : 'h-msg,save-notice');
    await abShot(env, g, saved, 'messages-all-' + w);
  }
  if (saved.length) env.note('screenshots: ' + saved.join(', '));
};
flows['messages-no-push'].timeout = 400000;

// The tree's buy button when it cannot be pressed (locked, not enough bonus, owned, at its cap, closed) keeps its text on one
// line, whole and at its normal size, for all 139 unlocks. The Perks sheet's kicker too, with the most tokens there can be.
function pageBuyLines() {
  const b = document.querySelector('[data-test="tree-buy"]'), g = document.createRange(); g.selectNodeContents(b);
  const rows = new Set(Array.from(g.getClientRects(), (r) => Math.round(r.top))).size, r = g.getBoundingClientRect(), q = b.getBoundingClientRect();
  return { text: b.textContent, disabled: b.disabled, rows, inside: r.left >= q.left && r.right <= q.right && b.scrollWidth <= b.clientWidth, size: parseFloat(getComputedStyle(b).fontSize) };
}
flows['one-line-labels'] = async function (env) {
  const saved = [];
  for (const [w, h] of [[1440, 900], [320, 640], [375, 667], [390, 844], [412, 915]]) {
    const phone = w < 760, g = phone ? await env.touchGame() : await env.game();
    if (phone) { g.touch = true; await g.page.mobileViewport(w, h); } else await g.page.viewport(w, h);
    await importEndsBackup(env, g);
    await (phone ? g.tap('report-minimize') : g.click('report-minimize')); await g.waitNoScreen();
    const sweep = async (what, bank, level, open) => {
      await g.run((bank, level, open) => {
        const s = window.idlePMState, T = window.IdlePM.tree, P = window.IdlePM.engine;
        s.bonusBank = bank; s.tree.levels = {};
        if (level) T.nodes().forEach((n) => { s.tree.levels[n.id] = level === 'cap' ? 1 : 1; });
        if (level === 'cap') T.nodes().forEach((n) => { if (n.kind !== 'tri') s.tree.levels[n.id] = T.cap(s, n.id); });
        // yearEnd: at any other quarter close the game opens the tree by itself, which could come before the tap below.
        window.__win = window.__win || P.treeWindow; P.treeWindow = open ? () => ({ open: true, quarter: 4, yearEnd: true, week: null }) : window.__win;
      }, bank, level, open);
      await (phone ? g.tap('bonus-counter') : g.click('tree-button')); await g.waitScreen('tree');
      const bad = [], texts = new Set(); let off = 0, size = 0;
      for (const st of ['ce', 'design', 'permit', 'construction', 'activation']) {
        await g.run((x) => document.querySelector('[data-test="tree-tab-' + x + '"]').click(), st);
        const ids = await g.run(() => Array.from(document.querySelectorAll('[data-tree-node]'), (e) => e.getAttribute('data-tree-node')));
        const list = await g.run((ids, fn) => { const f = eval('(' + fn + ')'); return ids.map((id) => { document.querySelector('[data-tree-node="' + id + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true })); return f(); }); }, ids, pageBuyLines.toString());
        list.forEach((x) => { if (!x.disabled) return; off++; size = x.size; texts.add(x.text.replace(/[\d,]{3,}/, 'N')); if (x.rows !== 1 || !x.inside) bad.push(x.text); });
      }
      env.check(off > 100 && !bad.length && size >= (phone ? 15 : 14), w + ' ' + what + ': ' + off + ' disabled buy buttons on one line at ' + size + 'px (' + Array.from(texts).join(' / ') + ')' + (bad.length ? '; ' + bad.length + ' not: ' + bad.slice(0, 5).join(' | ') : ''));
      if (what === 'locked') await abShot(env, g, saved, 'locked-buy-' + w);
      await (phone ? g.tap('tree-back') : g.click('tree-back')); await g.waitNoScreen();
    };
    await sweep('locked', 10, 0, true);
    await sweep('not enough bonus', 10, 1, true);
    await sweep('owned or at its cap', 10, 'cap', true);
    await sweep('closed', 10, 0, false);
    if (!phone) continue;
    await g.run(() => { const s = window.idlePMState; s.tree.levels = { 'ce-long-range-plan': 2 }; s.tokens = window.IdlePM.engine.maxTokens(s); });
    await g.tap('perks-button');
    await g.waitFor(() => { const e = document.querySelector('[data-test="perk-sheet"]'); return !!(e && e.offsetParent); }, [], 3000, 'the Perks sheet');
    const k = await g.run(() => { const e = document.querySelector('.ps-head .label'), r = document.createRange(); r.selectNodeContents(e); const t = document.querySelector('.ps-head .tokens').getBoundingClientRect(), q = r.getBoundingClientRect();
      return { text: e.textContent, rows: new Set(Array.from(r.getClientRects(), (x) => Math.round(x.top))).size, clear: q.right <= t.left, size: getComputedStyle(e).fontSize, tokens: window.IdlePM.engine.maxTokens(window.idlePMState), right: Math.round(q.right), tl: Math.round(t.left) }; });
    env.check(k.rows === 1 && k.clear, w + ': the Perks sheet\'s kicker on one line, clear of ' + k.tokens + ' token pips (' + JSON.stringify(k) + ')');
    await abShot(env, g, saved, 'perks-sheet-' + w);
  }
  if (saved.length) env.note('screenshots: ' + saved.join(', '));
};
flows['one-line-labels'].timeout = 300000;

// Hovering a draft card does not lift it; only the selected one is lifted. The speed button and the clock at each speed.
flows['hover-and-speeds'] = async function (env) {
  const saved = [], g = await env.game();
  await g.startWeek1('seed=4&week=120&issueChance=0');
  for (const v of ['slow', 'medium', 'fast']) {
    await g.speed(v); await sleep(200);
    const t = await g.run(() => { const s = window.idlePMState; return { left: document.getElementById('h-time').textContent, want: (window.IdlePM.engine.weekMs(s) - s.simMs) / 1000 / s.timeSpeed, mult: Array.from(document.querySelectorAll('#hud, #dock, #titleblock, .col-head')).filter((e) => /\d×|×\d/.test(e.textContent)).map((e) => e.textContent.trim().slice(0, 40)) }; });
    env.check(Math.abs(parseInt(t.left, 10) - t.want) <= 1.5 && !t.mult.length, v + ': the clock ring counts real seconds (' + t.left + ') and no multiplier shows on the board' + (t.mult.length ? ': ' + t.mult.join(' | ') : ''));
    await abShot(env, g, saved, 'board-' + v);
  }
  // Work speed beside a milestone's slots: nothing at the normal speed, a real change as a percentage.
  env.check(await g.count('work-speed') === 0, 'no work speed shows while every milestone works at its normal speed');
  await g.run(() => { window.idlePMState.equipped = [{ familyId: 'design-speed', rarity: 'B' }]; }); await sleep(300);
  const ws = await g.run(() => Array.from(document.querySelectorAll('[data-test="work-speed"]'), (e) => e.closest('.col').dataset.stage + ' ' + e.firstChild.textContent));
  const pct = await g.run(() => window.IdlePM.engine.cardSum(window.idlePMState, 'speed', 'speedPct', 'design'));
  env.check(ws.join() === 'design +' + pct + '%', 'a speed card on Design shows its change there only: ' + ws.join());
  // The week report's draft.
  await g.run(() => { const s = window.idlePMState; s.simMs = window.IdlePM.engine.weekMs(s) * 0.98; });
  await g.waitScreen('draft');
  const tops = () => Array.from(document.querySelectorAll('[data-test="dialog"] [data-test="draft-pick"]'), (e) => Math.round(e.getBoundingClientRect().top * 2) / 2);
  await g.page.move(5, 5); await sleep(300);
  const t0 = await g.run(tops);
  for (let i = 0; i < t0.length; i++) {
    const p = await g.run((k) => { const r = document.querySelectorAll('[data-test="dialog"] [data-test="draft-pick"]')[k].getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; }, i);
    await g.page.move(p.x, p.y); await sleep(350);
    const t = await g.run(tops);
    env.check(t.join() === t0.join(), 'hovering draft card ' + (i + 1) + ' does not lift it (' + t.join() + ')');
  }
  await g.click('draft-pick', 1, 'dialog'); await g.page.move(5, 5); await sleep(350);
  const t1 = await g.run(tops);
  env.check(t1[1] < t0[1] - 5 && t1[0] === t0[0] && t1[2] === t0[2], 'the selected card, and only it, is lifted (' + t0.join() + ' -> ' + t1.join() + ')');
  await abShot(env, g, saved, 'draft-selected');
  // A popup taller than its window scrolls inside itself, with its scrollbar in view.
  await g.page.viewport(1100, 520); await sleep(400);
  const sb = await g.run(() => Array.from(document.querySelectorAll('#dialog, #dialog *')).filter((e) => e.offsetParent && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1).map((e) => e.className + ' ' + e.clientHeight + '/' + e.scrollHeight));
  env.check(sb.length === 1, 'the report in a short window scrolls in one box: ' + sb.join(', '));
  await abShot(env, g, saved, 'popup-scrollbar');
  if (saved.length) env.note('screenshots: ' + saved.join(', '));
};

// ---------- 19.0 step 2: review fixes of step 1 ----------
// A screenshot's pixels (8-bit RGB or RGBA PNG, no packages): px(x, y) = [r, g, b].
function readPng(file) {
  const b = fs.readFileSync(file), zlib = require('zlib'), idat = [];
  let at = 8, w = 0, h = 0, n = 4;
  while (at < b.length) {
    const len = b.readUInt32BE(at), type = b.toString('latin1', at + 4, at + 8), d = b.subarray(at + 8, at + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); n = d[9] === 2 ? 3 : 4; } else if (type === 'IDAT') idat.push(d);
    at += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), row = w * n, out = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const a = x >= n ? out[y * row + x - n] : 0, u = y ? out[(y - 1) * row + x] : 0, c = x >= n && y ? out[(y - 1) * row + x - n] : 0;
      const p = a + u - c, pa = Math.abs(p - a), pb = Math.abs(p - u), pc = Math.abs(p - c);
      out[y * row + x] = raw[y * (row + 1) + 1 + x] + (f === 1 ? a : f === 2 ? u : f === 3 ? (a + u) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? u : c) : 0);
    }
  }
  return { w, h, px: (x, y) => { const i = (y * w + x) * n; return [out[i], out[i + 1], out[i + 2]]; } };
}
// Every empty circle on screen is a whole ring: a line is found going out from its middle to the top, right, bottom and left.
async function wholeRings(env, g, what) {
  const r = await g.run(() => ({ w: innerWidth, pips: Array.from(document.querySelectorAll('.pip.free')).filter((e) => e.offsetParent).map((e) => { const q = e.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2, r: q.width / 2 }; }).filter((p) => p.x > 8 && p.y > 8 && p.x < innerWidth - 8 && p.y < innerHeight - 8) }));
  const file = path.join(require('os').tmpdir(), 'rings-' + process.pid + '.png');
  await g.page.screenshot(file);
  const img = readPng(file), k = img.w / r.w, lum = (c) => c[0] * .3 + c[1] * .59 + c[2] * .11, bad = [];
  r.pips.forEach((p, i) => [['top', 0, -1], ['right', 1, 0], ['bottom', 0, 1], ['left', -1, 0]].forEach(([n, dx, dy]) => {
    const mid = lum(img.px(Math.floor(p.x * k), Math.floor(p.y * k)));
    let best = 0;
    for (let d = 0; d <= (p.r + 1) * k; d++) best = Math.max(best, lum(img.px(Math.floor(p.x * k) + Math.round(dx * d), Math.floor(p.y * k) + Math.round(dy * d))) - mid);
    if (best < 45) bad.push(i + ' ' + n + ' ' + Math.round(best));
  }));
  fs.unlinkSync(file);
  env.check(r.pips.length >= 2 && !bad.length, what + ': ' + r.pips.length + ' empty circles are whole rings' + (bad.length ? '; broken: ' + bad.slice(0, 8).join(', ') : ''));
}
function pageBars() {
  return Array.from(document.querySelectorAll('[data-test="scrollbar"]'), (b) => { const r = b.getBoundingClientRect(), t = b.firstChild.getBoundingClientRect(), cs = getComputedStyle(b);
    const words = Array.from(document.querySelectorAll('#dialog *, #perks *')).filter((e) => e.offsetParent && !e.closest('.tab-sizer') && !e.closest('.sr-only') && Array.from(e.childNodes).some((n) => n.nodeType === 3 && n.nodeValue.trim())).filter((e) => {
      const g = document.createRange(); g.selectNodeContents(e); return Array.from(g.getClientRects()).some((q) => q.width > 1 && q.right > r.left + .5 && q.left < r.right - .5 && q.bottom > r.top && q.top < r.bottom); });
    return { x: r.left + r.width / 2, w: r.width, top: r.top, h: r.height, tTop: t.top, tH: t.height, tw: t.width, track: cs.backgroundColor, thumb: getComputedStyle(b.firstChild).backgroundColor, words: words.slice(0, 3).map((e) => e.textContent.slice(0, 30)) }; });
}
// The scrolling parts of the open popup, by what really overflows.
function pageOwnScroll() { return Array.from(document.querySelectorAll('#dialog *')).filter((e) => e.offsetParent && !e.closest('.tab-sizer') && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1 && e.clientHeight > 40).length; }
flows['step1-fixes'] = async function (env) {
  const saved = [];
  // 1: whole circles, desktop and narrow (several scroll places, so they land between pixels in different ways).
  for (const [w, h] of [[1440, 900], [1100, 800], [900, 800], [800, 900], [761, 800]]) {
    const g = await env.game(); await g.page.viewport(w, h);
    await g.startWeek1('seed=4&week=600&issueChance=0');
    for (const at of [0, .5, 1]) { await g.run((k) => window.scrollTo(0, k * (document.documentElement.scrollHeight - innerHeight)), at); await sleep(80); await wholeRings(env, g, w + ' at ' + at); }
    if (w === 1100 || w === 800) await abShot(env, g, saved, 'circles-' + w);
  }
  // 5: a disabled primary's words have at least 4.5:1 contrast, and it looks unlike the live one.
  {
    const g = await env.game(); await importEndsBackup(env, g); await g.click('report-minimize'); await g.waitNoScreen();
    await g.run(() => { const s = window.idlePMState; s.bonusBank = 10; s.tree.levels = {}; });
    await g.click('tree-button'); await g.waitScreen('tree');
    await g.run(() => document.querySelectorAll('[data-tree-node]')[9].dispatchEvent(new MouseEvent('click', { bubbles: true }))); await sleep(200);
    const c = await g.run(() => { const L = (c) => { const v = c.map((x) => { x /= 255; return x <= .03928 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4); }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
      const b = document.querySelector('#dialog .pf-primary'), cs = getComputedStyle(b), rgb = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number), a = L(rgb(cs.color)), z = L(rgb(cs.backgroundColor));
      return { text: b.textContent, off: b.disabled, opacity: cs.opacity, ratio: +((Math.max(a, z) + .05) / (Math.min(a, z) + .05)).toFixed(2), bg: cs.backgroundColor }; });
    env.check(c.off && c.opacity === '1' && c.ratio >= 4.5 && c.bg !== 'rgb(155, 123, 255)', 'the disabled buy button reads at ' + c.ratio + ':1 (' + c.text + ')');
    await abShot(env, g, saved, 'buy-disabled');
  }
  if (saved.length) env.note('screenshots: ' + saved.join(', '));
};
flows['step1-fixes'].timeout = 200000;
flows['phone-step1-fixes'] = async function (env) {
  const saved = [];
  for (const [w, h] of [[320, 640], [375, 667], [390, 844], [412, 915]]) {
    const g = await env.touchGame(); g.touch = true; await g.page.mobileViewport(w, h);
    await g.goto('seed=4&week=600&issueChance=0'); await g.waitScreen('opening');
    await g.tap('opening-pick', 0, 'dialog'); await g.tap('opening-take'); await g.waitNoScreen(); await g.tap('main-action');
    await g.tap('stage-tab', 2); await sleep(250); await wholeRings(env, g, 'phone ' + w); await g.tap('stage-tab', 0); await sleep(250);
    // 2: the queue's line stops before the words, for each wording.
    const line = () => g.run(() => { const d = Array.from(document.querySelectorAll('[data-test="queue-divider"]')).find((e) => e.offsetParent), hint = d.querySelector('.q-hint'), l = d.querySelector('.label'), cs = getComputedStyle(d, '::after');
      const r = document.createRange(); let x1 = d.getBoundingClientRect().right, t = '';
      if (hint) { r.selectNodeContents(hint); x1 = r.getBoundingClientRect().left; t = hint.textContent; }
      return { t, start: l.getBoundingClientRect().right + parseFloat(getComputedStyle(d).columnGap), w: parseFloat(cs.width), x1 }; });
    const look = async (want) => { await sleep(250); const q = await line(); env.check(q.t === want && q.w > 8 && q.start + q.w <= q.x1 - 4, 'phone ' + w + ': the queue line ends before "' + want + '" (' + JSON.stringify(q) + ')'); };
    await look('pause to reorder');
    if (w === 390 || w === 320) await abShot(env, g, saved, 'queue-line-' + w);
    await g.tap('pause'); await look('hold to drag'); await g.tap('pause');
    // 3: the year panel's top line, with a long month and a long goal too: one line, or two broken at the dots.
    for (const long of [false, true]) {
      if (long) await g.run(() => { const s = window.idlePMState; s.week = 33; s.config.months[8].target = 14100; });
      await sleep(450);
      const r = await g.run(() => { const p = document.querySelector('.score-head'), box = p.getBoundingClientRect(); const lines = Array.from(p.children, (l) => { const m = new Map(); Array.from(l.querySelectorAll('.sh-part')).forEach((e) => { const q = e.getBoundingClientRect(), k = Math.round(q.top); m.set(k, (m.has(k) ? m.get(k) + ' | ' : '') + e.textContent); }); return Array.from(m.values()); });
        return { two: p.classList.contains('two'), lines, w: [box.left, box.right, p.children[0].scrollWidth, p.children[1].scrollWidth, p.clientWidth].concat(Array.from(p.querySelectorAll('.sh-part'), (e) => Math.round(e.getBoundingClientRect().right * 10) / 10)), fits: Array.from(p.querySelectorAll('.sh-part')).every((e) => { const q = e.getBoundingClientRect(); return q.left >= box.left - 1 && q.right <= box.right + 1 && q.height < 24; }), clear: p.children[0].getBoundingClientRect().right <= p.children[1].getBoundingClientRect().left + 1 }; });
      env.check(r.fits && r.clear && r.lines.every((l) => l.length === (r.two ? 2 : 1)), 'phone ' + w + (long ? ', September' : '') + ': the top line ' + JSON.stringify(r));
      if (w === 320 && !long) { env.check(r.two && r.lines[0].join() === 'Year 1,January' && /^Goal [\d,]+$/.test(r.lines[1][0]) && /^Year [\d,]+$/.test(r.lines[1][1]), '320 breaks at the dots'); await abShot(env, g, saved, 'year-panel-320'); }
    }
    // 4: the Perks sheet with six tokens stays inside its padding.
    await g.run(() => { const s = window.idlePMState; s.week = 1; s.tree.levels['ce-long-range-plan'] = 2; s.tokens = 6; });
    await g.tap('perks-button'); await sleep(400);
    const t = await g.run(() => { const h = document.querySelector('.ps-head'), sh = document.querySelector('.psheet'), cs = getComputedStyle(sh), R = sh.getBoundingClientRect(), p = Array.from(h.querySelectorAll('.pip'), (e) => e.getBoundingClientRect());
      return { n: p.length, right: Math.max(...p.map((q) => q.right)), limit: R.right - parseFloat(cs.paddingRight), rows: new Set(p.map((q) => Math.round(q.top))).size }; });
    env.check(t.n === 6 && t.right <= t.limit + .5 && t.rows === 1, 'phone ' + w + ': six tokens in one row inside the padding (' + t.right.toFixed(1) + ' of ' + t.limit.toFixed(1) + ')');
    if (w === 320) await abShot(env, g, saved, 'six-tokens-320');
  }
  if (saved.length) env.note('screenshots: ' + saved.join(', '));
};
flows['phone-step1-fixes'].timeout = 200000;
flows['popup-scrollbar'] = async function (env) {
  const saved = [];
  // 6: the popup's scrollbar: 10px, a visible track, over no words, only for the tab whose own content scrolls; it drags.
  for (const [w, h, phone] of [[1100, 520], [1440, 900], [390, 640, 1], [320, 568, 1]]) {
    const g = phone ? await env.touchGame() : await env.game(); if (phone) { g.touch = true; await g.page.mobileViewport(w, h); } else await g.page.viewport(w, h);
    const press = (k, i, d) => phone ? g.tap(k, i, d) : g.click(k, i, d);
    await g.goto('seed=4&week=120&issueChance=0'); await g.waitScreen('opening'); await press('opening-pick', 0, 'dialog'); await press('opening-take'); await g.waitNoScreen(); await press('main-action');
    await g.run(() => { const s = window.idlePMState; s.simMs = window.IdlePM.engine.weekMs(s) * 0.98; });
    await g.waitScreen('draft'); await sleep(400);
    const height = () => g.run(() => document.querySelector('#dialog').getBoundingClientRect().height), size = await height();
    for (const tab of ['report-tab-report', 'report-equipped', 'report-settlement', 'report-issues']) {
      await press(tab); await sleep(350);
      const own = await g.run(pageOwnScroll), b = await g.run(pageBars), now = await height();
      env.check(b.length === own && b.every((x) => x.w === 10 && x.tw === 10 && x.tH >= 28 && x.tH < x.h && x.track !== x.thumb && !x.words.length) && Math.abs(now - size) <= 1, w + 'x' + h + ' ' + tab + ': ' + own + ' scrolling part, ' + JSON.stringify(b) + ', frame ' + size + ' ' + now);
      if (w === 1100 && tab === 'report-tab-report') {
        env.check(own === 1, 'the short window\'s report scrolls');
        await abShot(env, g, saved, 'scrollbar-report');
        const y = b[0].tTop + b[0].tH / 2;
        await g.page.down(b[0].x, y); await g.page.move(b[0].x, y + 60); await g.page.up(); await sleep(150);
        const c = await g.run(pageBars), top = await g.run(() => document.querySelector('#report-panel').scrollTop);
        env.check(top > 50 && Math.abs(c[0].tTop - b[0].tTop - 60) < 3, 'dragging the bar 60px scrolls the report (' + Math.round(top) + 'px)');
      }
      if (w === 1100 && tab === 'report-settlement') { env.check(own === 0 && !b.length, 'the Settlement tab, whose content fits, shows no scrollbar'); await abShot(env, g, saved, 'scrollbar-settlement'); }
    }
  }
  if (saved.length) env.note('screenshots: ' + saved.join(', '));
};
flows['popup-scrollbar'].timeout = 200000;

// ---------- 19.0 step 2: Special Jobs, plain tiles ----------
// Starts seed 4 with a test option and goes to a moment: state set through the engine in the page, so no long waits.
const pageSpecial = () => { const s = window.idlePMState, E = window.IdlePM.engine, el = document.querySelector('[data-special]'), j = el && E.jobById(s, el.dataset.followUp);
  return { tile: el ? el.dataset.special : null, id: el ? el.dataset.followUp : null, text: el ? el.innerText.replace(/\s+/g, ' ') : '', view: j ? E.specialView(s, j) : null, label: el ? el.getAttribute('aria-label') : '',
    msg: document.querySelector('[data-test="hud-message"]').textContent, rework: E.reworkView(s), count: s.special.count, phase: s.phase, paused: s.paused, week: s.week }; };
// Text of the visible special tiles that is cut off or outside its tile, and tiles that spill out of their column.
const pageSpecialFit = () => { const out = []; document.querySelectorAll('.sp, #rework:not([hidden])').forEach((t) => { if (!t.offsetParent && t.id !== 'rework') return; const b = t.getBoundingClientRect();
  t.querySelectorAll('.sp-head, .sp-head *, .sp-strip *, .sp-lab *, .sp-line, .sp-word, .tile-id, .rw-tag *, .rw-top *, .rw-job, .rw-left').forEach((e) => { const r = e.getBoundingClientRect(); if (r.width && (r.right > b.right + .5 || r.left < b.left - .5 || r.bottom > b.bottom + .5 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')) out.push(e.className + ': ' + e.textContent); });
  if (b.left < 0 || b.right > innerWidth) out.push('outside the screen'); }); return { out, page: document.documentElement.scrollWidth - innerWidth }; };
async function specialStart(g, kind, w, h, phone) {
  if (phone) { g.touch = true; await g.page.mobileViewport(w, h); } else await g.page.viewport(w, h);
  const press = (k, i, d) => phone ? g.tap(k, i, d) : g.click(k, i, d);
  await g.goto('seed=' + (kind === 'golden' ? 7 : 4) + '&special=' + kind); await g.waitScreen('opening');
  // The special Job's arrival comes at the week's start (a Rework: Job-25001 clears in Week 1 and is settled).
  await g.run((k) => { const s = window.idlePMState; if (k !== 'rework') { s.schedule[1].forEach((b) => { b.atMs = 0; }); s.jobs.forEach((j) => { if (j.stage === 'ce') j.cur.work = 0.01; }); } }, kind); // and a slot is free
  await press('opening-pick', 0, 'dialog'); await press('opening-take'); await g.waitNoScreen(); await press('main-action'); await sleep(300);
  for (let i = 0; i < 30 && kind !== 'rework' && !(await g.count('special-head') && await g.run(() => document.querySelector('[data-special]'))); i++) await sleep(100);
  if (kind === 'rework') {
    await g.run(() => { const s = window.idlePMState, E = window.IdlePM.engine; for (let i = 0; i < 400 && s.phase === 'running' && s.simMs < 0.99 * E.weekMs(s); i++) { E.advance(s, 400); if (s.issue) E.resolveIssue(s, 0, Date.now()); if (s.issue) E.acceptResult(s, Date.now()); } });
    await g.waitScreen('draft'); await sleep(300); await g.run(() => window.IdlePM.engine.pickCard(window.idlePMState, 0)); await g.waitScreen('week-ready'); await sleep(200);
    await press('report-start'); await g.waitNoScreen();
    for (let i = 0; i < 60 && !(await g.run(() => window.idlePMState.special.rework)); i++) await sleep(150);
    await sleep(750);
  }
  return press;
}
flows['special-jobs'] = async function (env) {
  const saved = [];
  for (const [w, h] of [[1440, 900], [900, 800]]) {
    const wide = w === 1440, at = w + ': ';
    // Escalation: the tile's words, a mouse hit, Enter and Space, a held key, a hit while paused, first in the queue.
    let g = await env.game(); await specialStart(g, 'escalation', w, h);
    let v = await g.run(pageSpecial);
    env.check(v.tile === 'escalation' && /ESCALATION/i.test(v.text) && /DUE 15 DAYS/i.test(v.text) && /HP \d+\/\d+/.test(v.text) && /^Hit Job-/.test(v.label), at + 'the Escalation says what it is: ' + v.text);
    env.check(/^Escalation: Job-\d+, due in 3 weeks\.$/.test(v.msg), at + 'and the status line announces it: ' + v.msg);
    let fit = await g.run(pageSpecialFit); env.check(!fit.out.length && fit.page <= 0, at + 'its words fit ' + JSON.stringify(fit));
    const hp0 = v.view.hp; await g.page.click(...await g.run(() => { const r = document.querySelector('[data-special]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })); await sleep(80);
    const pop = await g.run(() => Array.from(document.querySelectorAll('.fx-bubble'), (e) => e.textContent).join()); v = await g.run(pageSpecial);
    env.check(hp0 - v.view.hp === 3 && /−3/.test(pop), at + 'a click takes 3 HP and shows it (' + pop + ')');
    await g.run(() => document.querySelector('[data-special]').focus()); await g.page.key('Enter'); await g.page.key('Space'); await sleep(80);
    v = await g.run(pageSpecial); env.check(hp0 - v.view.hp === 9, at + 'Enter and Space hit once each (' + (hp0 - v.view.hp) + ')');
    if (wide) await abShot(env, g, saved, 'escalation-desktop');
    await g.click('pause'); await sleep(100); const was = (await g.run(pageSpecial)).view.hp; await g.run(() => document.querySelector('[data-special]').focus()); await g.page.key('Enter'); await g.run(() => document.querySelector('[data-special]').click()); await sleep(80);
    env.check((await g.run(pageSpecial)).view.hp === was, at + 'no hit while paused');
    // Saved and reloaded in the middle: the same HP and due date, paused.
    await g.page.reload(); await g.waitStart(); await g.click('start-continue'); await g.waitNoScreen(); await sleep(250);
    v = await g.run(pageSpecial); env.check(v.paused && v.tile === 'escalation' && v.view.hp === was && v.view.dueDays === 15, at + 'a reload keeps it, paused: ' + JSON.stringify(v.view));
    // Its work done, its HP left; then the HP gone.
    await g.run(() => { const s = window.idlePMState, j = s.jobs.find((x) => x.special); j.cur.progress = j.cur.work; }); await g.click('pause'); await sleep(400);
    v = await g.run(pageSpecial); env.check(/WORK DONE: HP LEFT/i.test(v.text), at + v.text); fit = await g.run(pageSpecialFit); env.check(!fit.out.length, at + 'fits ' + JSON.stringify(fit.out));
    await g.run(() => { const s = window.idlePMState, j = s.jobs.find((x) => x.special); j.cur.progress = 0; j.cur.work = 9; j.hp[j.stage].left = 2; }); await g.run(() => document.querySelector('[data-special]').click()); await sleep(300);
    v = await g.run(pageSpecial); env.check(/HP GONE: CLICK TO SPEED UP/i.test(v.text), at + v.text); fit = await g.run(pageSpecialFit); env.check(!fit.out.length, at + 'fits ' + JSON.stringify(fit.out));
    // Waiting first in a queue: no grip, a Job dropped above it lands behind it (no "plays next"), and Home says why it can't pass.
    if (wide) {
      g = await env.game(); await specialStart(g, 'escalation', w, 1300);
      await g.click('pause');
      const st = await g.run(() => { const s = window.idlePMState, j = s.jobs.find((x) => x.special); j.cur.active = false; const E = window.IdlePM.engine; return { on: E.activeCount(j), stage: j.stage, order: E.queueOrder(s, j.stage).map((x) => x.id), id: j.id }; });
      env.check(st.on === 0 && st.order[0] === st.id, 'the Escalation waits first (' + JSON.stringify(st) + ')');
      await g.run(() => dispatchEvent(new Event('resize'))); await sleep(400);
      const q = await g.run(pageQueue, st.stage), last = q.tiles[q.tiles.length - 1];
      env.check(q.tiles[0] === st.id && q.grips.indexOf(st.id) < 0 && q.tiles.length > 2 && q.grips.length > 1, 'it has no grip, the others have (' + q.grips.length + ')');
      await dragTo(g, await g.run(pageGripPoint, st.stage, last), await g.run(() => { const r = document.querySelector('.qtile.sp-escalation').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * 0.2 }; }));
      const ind = await g.run(() => { const l = document.querySelector('.drop-line'), b = document.querySelector('.qtile.sp-escalation').getBoundingClientRect(); return { shown: !!l && !l.hidden, label: l && l.dataset.label, under: l && l.getBoundingClientRect().top >= b.bottom }; });
      await g.page.up(); await sleep(150);
      const o = (await g.run(pageQueue, st.stage)).order;
      env.check(ind.shown && !ind.label && ind.under && o[0] === st.id && o[1] === last, 'dropped above it, a Job lands right behind it ' + JSON.stringify([ind, o]));
      await g.run((id) => document.querySelector('[data-grip="' + id + '"]').focus(), last); await g.page.key('Home'); await sleep(150);
      const hm = await g.run(pageSpecial); env.check((await g.run(pageQueue, st.stage)).order.join() === o.join() && /Nothing goes ahead of an Escalation/.test(hm.msg), 'Home: ' + hm.msg);
    }
    // Golden.
    g = await env.game(); await specialStart(g, 'golden', w, h); v = await g.run(pageSpecial);
    env.check(v.tile === 'golden' && /GOLDEN CLICK FOR MORE/i.test(v.text) && /×1\.5/.test(v.text) && /\+\d+( est)? bonus/i.test(v.text) && /^Golden Job: Job-/.test(v.msg), at + 'the Golden Job says what it is: ' + v.text + ' | ' + v.msg);
    for (let i = 0; i < 5; i++) await g.run(() => document.querySelector('[data-special]').click()); await g.run(() => { window.idlePMState.jobs.find((x) => x.special).meter += 385; }); await sleep(300);
    v = await g.run(pageSpecial); env.check(v.view.meter === 400 && /×2\.25/.test(v.text), at + 'the meter raises the multiplier: ' + v.text); fit = await g.run(pageSpecialFit); env.check(!fit.out.length && fit.page <= 0, at + 'fits ' + JSON.stringify(fit));
    if (wide) await abShot(env, g, saved, 'golden-desktop');
  }
  if (saved.length) env.note('screenshots: ' + saved.join(', '));
};
flows['special-jobs'].timeout = 200000;
flows['special-rework'] = async function (env) {
  const saved = [];
  // Kept: announced, no focus taken, the next Tab stop, R (not with Ctrl or a popup open), clicks, 20 hits.
  let g = await env.game(); await specialStart(g, 'rework', 1440, 900); let v = await g.run(pageSpecial);
  env.check(!!v.rework && /^Rework: Job-\d+ rises\. 20 hits in 20 seconds \(R key\)\.$/.test(v.msg), 'the status line announces it: ' + v.msg);
  const box = () => g.run(() => { const e = document.querySelector('[data-test="rework"]'), r = e.getBoundingClientRect(), b = document.querySelector('#board').getBoundingClientRect(), p = document.querySelector('#perks').getBoundingClientRect(), k = document.querySelector('#dock').getBoundingClientRect();
    const hit = (q) => r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top;
    return { hidden: e.hidden, text: e.innerText.replace(/\s+/g, ' '), focus: document.activeElement === e, inBoard: r.left >= b.left && r.right <= b.right && r.top >= b.top, over: hit(p) || hit(k), x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  let b = await box(); env.check(!b.hidden && !b.focus && b.inBoard && !b.over && /REWORK/.test(b.text) && /20 BONES LEFT/.test(b.text), 'over the board, the focus left alone: ' + JSON.stringify(b));
  await abShot(env, g, saved, 'rework-desktop');
  await g.page.key('Tab'); b = await box(); env.check(b.focus, 'the next Tab stop');
  const on = async () => { b = await box(); await g.page.click(b.x, b.y); }; await g.page.key('Enter'); await g.page.key('Space'); await on(); await g.page.type('r'); await sleep(450); await g.page.type('R'); await sleep(80);
  v = await g.run(pageSpecial); env.check(v.rework.left === 15, 'Enter, Space, a click, r and R: five hits (' + v.rework.left + ' left)');
  await g.run(() => { const s = (o) => document.body.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: 'r', bubbles: true, cancelable: true }, o))); s({ ctrlKey: true }); s({ metaKey: true }); s({ altKey: true }); s({ repeat: true }); });
  env.check((await g.run(pageSpecial)).rework.left === 15, 'not with Ctrl, Cmd or Alt, nor by holding the key');
  await g.click('menu-button'); await sleep(300); await g.page.type('r'); await sleep(80); env.check((await g.run(pageSpecial)).rework.left === 15, 'nor with a popup open'); await g.page.key('Escape'); await sleep(300);
  // A reload in the middle keeps the hits and the seconds, paused; no hit counts while paused.
  const sec = (await g.run(pageSpecial)).rework.seconds; await g.page.reload(); await g.waitStart(); await g.click('start-continue'); await g.waitNoScreen(); await sleep(250);
  v = await g.run(pageSpecial); env.check(v.paused && v.rework && v.rework.left === 15 && Math.abs(v.rework.seconds - sec) <= 1, 'a reload keeps it, paused: ' + JSON.stringify(v.rework)); await g.page.type('r'); env.check((await g.run(pageSpecial)).rework.left === 15, 'no hit while paused');
  await g.click('pause'); await sleep(100); for (let i = 5; i < 20; i++) { await g.page.type('r'); if (i % 4 === 3) await sleep(420); } await sleep(300);
  v = await g.run(pageSpecial); env.check(!v.rework && v.count.kept === 1 && /^Rework cleared: Job-\d+ keeps its [\d,]+ passings\.$/.test(v.msg) && (await box()).hidden, '20 hits keep the passings: ' + v.msg);
  // Missed: the bin, the report's line, the Subtotal, the month.
  g = await env.game(); await specialStart(g, 'rework', 1440, 900);
  const miss = async (g) => { await g.run(() => { const r = window.idlePMState.special.rework; r.passings = 700; r.leftMs = 200; }); await sleep(600); }; // more than the week clears
  await miss(g); v = await g.run(pageSpecial); env.check(v.count.missed === 1 && /^Rework missed: [\d,]+ passings lost\. Job-\d+ returns next month\.$/.test(v.msg) && await g.count('bin-lost') === 1, 'missed: ' + v.msg);
  const bin = await g.run(() => { const e = document.querySelector('.bin-total'); return [e.textContent, getComputedStyle(e).color]; }); env.check(/^-/.test(bin[0]) && bin[1] === 'rgb(255, 107, 122)', 'a week below 0 is red in the Cleared column ' + bin); await sleep(3400); await abShot(env, g, saved, 'negative-week-desktop');
  await reworkReport(env, g, false); await abShot(env, g, saved, 'negative-report-desktop');
  // Stats has the year's numbers.
  await g.click('report-tab-report'); await sleep(250); await g.click('report-minimize'); await g.waitNoScreen(); await g.click('menu-button'); await sleep(200); await g.click('menu-stats'); await sleep(300); await g.run(() => Array.from(document.querySelectorAll('[role="tab"]')).find((e) => /Issues/.test(e.textContent)).click()); await sleep(250);
  const st = await g.run(() => document.querySelector('#dialog').innerText.replace(/\s+/g, ' ')); env.check(/Reworks 1 \(0 cleared, 1 missed\)/.test(st) && /Escalations cleared 0 of 0/.test(st) && /Passings lost to Rework \d+/.test(st), 'Stats shows them');
  if (saved.length) env.note('screenshots: ' + saved.join(', '));
};
flows['special-rework'].timeout = 200000;
// The week report after a missed Rework: its row, and the Subtotal, the week's number and the month as one sum.
async function reworkReport(env, g, phone, at = '') {
  await g.run(() => { const s = window.idlePMState, E = window.IdlePM.engine; for (let i = 0; i < 400 && s.phase === 'running' && s.simMs < 0.99 * E.weekMs(s); i++) { E.advance(s, 400); if (s.issue) E.resolveIssue(s, 0, Date.now()); if (s.issue) E.acceptResult(s, Date.now()); } });
  await g.waitScreen('draft'); await sleep(400); if (phone) await g.tap('report-settlement'); else await g.click('report-settlement'); await sleep(350);
  const r = await g.run(() => { const p = document.querySelector('[data-test="settlement-view"]'), n = (t) => Number(t.replace('−', '-').replace(/[^\d-]/g, '')), rows = Array.from(p.querySelectorAll('tr')).slice(1), sub = rows.pop(), m = p.querySelector('[data-test="settlement-rework"]');
    const box = m && m.closest('.tbl'), s = window.idlePMState;
    return { row: m ? m.innerText.replace(/\s+/g, ' ') : '', sum: rows.reduce((a, x) => a + n(x.children[2].textContent), 0), sub: n(sub.children[1].textContent), week: s.settlements[1].rawPassings, month: s.totals.rawPassings, both: s.settlements[0].rawPassings + s.settlements[1].rawPassings,
      red: Array.from(document.querySelectorAll('#dialog .neg')).map((e) => getComputedStyle(e).color).filter((c) => c === 'rgb(255, 107, 122)').length, gold: !!document.querySelector('#dialog [data-test="report-strip"] .gold'), page: document.documentElement.scrollWidth - innerWidth, cut: box ? box.scrollWidth - box.clientWidth : 0 }; });
  env.check(/^Rework missed Job-\d+/.test(r.row) && r.sum === r.sub && r.sub === r.week && r.month === r.both && r.page <= 0 && (r.week >= 0 || (r.red === 3 && !r.gold)), at + 'the report\'s line, Subtotal, week and month agree: ' + JSON.stringify(r));
}
flows['phone-special'] = async function (env) {
  const saved = [];
  for (const [w, h] of [[320, 640], [375, 667], [390, 844], [412, 915]]) {
    const at = 'phone ' + w + ': ';
    const tapTile = async (g) => { const p = await g.run(() => { const r = document.querySelector('.col.on [data-special]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await g.page.tap(...p); await sleep(150); };
    let g = await env.touchGame(); await specialStart(g, 'escalation', w, h, true); let v = await g.run(pageSpecial), hp = v.view.hp;
    let fit = await g.run(pageSpecialFit); env.check(v.tile === 'escalation' && !fit.out.length && fit.page <= 0, at + 'the Escalation fits: ' + v.text + JSON.stringify(fit));
    await tapTile(g); await tapTile(g); v = await g.run(pageSpecial); env.check(hp - v.view.hp === 6, at + 'two taps take 6 HP');
    await sleep(300); if (w === 390) await abShot(env, g, saved, 'escalation-390');
    g = await env.touchGame(); await specialStart(g, 'golden', w, h, true); await tapTile(g); v = await g.run(pageSpecial); fit = await g.run(pageSpecialFit);
    env.check(v.tile === 'golden' && v.view.meter === 3 && !fit.out.length && fit.page <= 0, at + 'the Golden Job fits and takes a tap: ' + v.text + JSON.stringify(fit));
    await sleep(300); if (w === 390) await abShot(env, g, saved, 'golden-390');
    g = await env.touchGame(); await specialStart(g, 'rework', w, h, true); fit = await g.run(pageSpecialFit);
    const b = await g.run(() => { const e = document.querySelector('[data-test="rework"]').getBoundingClientRect(), t = document.querySelector('#stage-tabs').getBoundingClientRect(), d = document.querySelector('#dock').getBoundingClientRect(); return { x: e.left + e.width / 2, y: e.top + e.height / 2, clear: e.top >= t.bottom && e.bottom <= d.top, h: e.height, w: e.width }; });
    env.check(b.clear && !fit.out.length && fit.page <= 0 && b.h >= 44, at + 'the Rework is between the tabs and the dock: ' + JSON.stringify([b, fit]));
    await g.page.tap(b.x, b.y); await sleep(120); await g.page.tap(b.x, b.y); await sleep(150); v = await g.run(pageSpecial); env.check(v.rework && v.rework.left === 18, at + 'two taps, two hits');
    await sleep(300); if (w === 390) await abShot(env, g, saved, 'rework-390');
    await g.run(() => { const r = window.idlePMState.special.rework; r.passings = 700; r.leftMs = 200; }); await sleep(500); await reworkReport(env, g, true, at); if (w === 390) await abShot(env, g, saved, 'negative-report-390');
  }
  if (saved.length) env.note('screenshots: ' + saved.join(', '));
};
flows['phone-special'].timeout = 280000;

// A tap on a popup counts when the browser takes the finger for a second one (21.0). Firefox does that now and then, when it
// thinks an earlier finger is still down, and clicks all the same (seen about once in 60 week reports; here every press says so).
// The guard used to judge that click by an older press, from before the popup opened, and dropped it.
flows['phone-second-finger'] = async function (env) {
  const g = await env.touchGame(); g.touch = true; await g.page.mobileViewport(375, 667);
  await g.goto('seed=4&special=0&issueChance=0'); await g.waitScreen('opening'); await g.tap('opening-pick', 0, 'dialog'); await g.tap('opening-take'); await g.waitNoScreen(); await g.tap('main-action');
  await g.tap('job-follow'); // the older press, outside a popup
  await g.run(() => { Object.defineProperty(PointerEvent.prototype, 'isPrimary', { configurable: true, get: () => false }); window.__p = []; window.addEventListener('pointerdown', (e) => window.__p.push(e.isPrimary), true);
    const s = window.idlePMState, E = window.IdlePM.engine; for (let i = 0; i < 400 && s.phase === 'running' && s.simMs < 0.99 * E.weekMs(s); i++) E.advance(s, 400); });
  await g.waitScreen('draft'); await sleep(300); await g.tap('report-settlement'); await sleep(300);
  env.check(await g.count('settlement-view') === 1 && await g.run(() => window.__p.join()) === 'false', 'the first tap on the report, by a "second" finger, opens its Settlement tab');
  await g.tap('report-tab-report'); await sleep(200); env.check(await g.count('settlement-view') === 0, 'and the next goes back to the Report');
};
flows['phone-second-finger'].timeout = 90000;

// ---------- the Escalation's look, effects and phone switching (Build 19 step 3) ----------
// A run whose Escalation arrives a little into Week 1 while Capacity Engineering's slots are all taken by long Jobs.
async function bossStart(g, w, h, phone, opts) {
  const o = Object.assign({ full: true, at: 0.25, seed: 4 }, opts), press = (k, i, d) => phone ? g.tap(k, i, d) : g.click(k, i, d);
  if (phone) { g.touch = true; await g.page.mobileViewport(w, h); } else await g.page.viewport(w, h);
  await g.goto('seed=' + o.seed + '&special=escalation'); await g.waitScreen('opening');
  await g.run((o) => { const s = window.idlePMState; s.schedule[1].forEach((b) => { b.atMs = o.at * window.IdlePM.engine.dayMs(s); }); s.config.issues.chance = 0; if (s.issuePlan) s.issuePlan.length = 0;
    const ce = s.jobs.filter((j) => j.stage === 'ce'); ce.forEach((j) => { j.cur.work = 60; }); if (o.full) s.config.stages[0].slots = 3; }, o);
  await press('opening-pick', 0, 'dialog'); await press('opening-take'); await g.waitNoScreen(); if (o.calm) await g.run(pageReducedMotion, true);
  await press('main-action');
  if (o.tab) { await sleep(150); await g.run((t) => document.querySelector('#sttab-' + t).click(), o.tab); }
  await g.waitFor(() => window.idlePMState.jobs.some((j) => j.special === 'escalation'), [], 20000, 'the Escalation arrives');
  return press;
}
const pageBoss = () => { const s = window.idlePMState, E = window.IdlePM.engine, j = s.jobs.find((x) => x.special === 'escalation') || s.jobs.find((x) => x.wasEscalation), t = j && document.querySelector('#col-' + j.stage + ' .job[data-job="' + j.id + '"] > .tile'), q = (k) => Array.from(document.querySelectorAll('[data-test="' + k + '"]')), vis = !!t && !!t.offsetParent;
  const cs = t && getComputedStyle(t), a = document.querySelector('#col-' + (j ? j.stage : 'ce') + ' .trough > .job');
  return { id: j && j.id, stage: j && j.stage, hp: j && j.hp && j.hp[j.stage] ? j.hp[j.stage].left : 0, progress: j && j.cur ? j.cur.progress : null, vis, top: !!t && a === t.parentNode, text: vis ? t.innerText.replace(/\s+/g, ' ') : '', cls: t ? t.className : '', anim: cs ? cs.animationName : '', hatch: t ? t.style.getPropertyValue('--hatch') : '',
    full: t ? Array.from(t.querySelectorAll('.sp-hp i')).filter((i) => parseFloat(i.style.width) > 0).length : 0, cells: t ? t.querySelectorAll('.sp-hp i').length : 0, path: t ? Array.from(t.querySelectorAll('.sp-path em'), (e) => e.textContent + (e.className ? ':' + e.className : '')).join(' ') : '', moving: t ? t.getAnimations().filter((x) => !x.animationName).length : 0,
    band: q('boss-band').map((e) => e.innerText.replace(/\s+/g, ' ')).join(), stamp: q('boss-stamp').map((e) => e.innerText.replace(/\s+/g, ' ')).join(), broken: q('boss-broken').length, missed: q('boss-missed').map((e) => e.textContent).join(), slide: q('bump-slide').length, landX: q('bump-ring').map((e) => e.getBoundingClientRect().left)[0], queueX: (Array.from(document.querySelectorAll('.trough .deck, .trough .qtile')).find((x) => x.offsetParent) || document.body).getBoundingClientRect().left, ring: q('bump-ring').length,
    sfx: document.querySelectorAll('.sfx').length, sparks: document.querySelectorAll('.sfx-spark').length, chunks: document.querySelectorAll('.sfx-chunk').length, hits: Array.from(document.querySelectorAll('.fx-bubble'), (e) => e.textContent + (e.classList.contains('auto') ? ' auto' : e.classList.contains('hit') ? ' hit' : '')), shake: document.querySelector('#board').getAnimations().length,
    bumped: s.jobs.filter((x) => x.bumped).map((x) => x.id).join(), queue: j ? E.queueOrder(s, j.stage).map((x) => x.id) : [], status: document.querySelector('#queue-status').textContent, tab: (document.querySelector('.stab.on') || { dataset: {} }).dataset.stage, mark: q('tab-escalation').map((e) => e.closest('.stab').dataset.stage).join(),
    phase: s.phase, paused: s.paused, pay: s.special.pay.reduce((a, p) => a + p.amount, 0), msg: document.querySelector('[data-test="hud-message"]').textContent, page: document.documentElement.scrollWidth - innerWidth }; };
// Every word on the visible Escalation tiles: whole, at its full size, inside the tile.
const pageBossFit = () => { const out = [], sizes = {}; document.querySelectorAll('.sp-escalation, .sp-golden').forEach((t) => { if (!t.offsetParent) return; const b = t.getBoundingClientRect(), col = t.closest('.trough').getBoundingClientRect();
  if (b.left - 7 < col.left || b.right + 7 > col.right) out.push('outside its column');
  t.querySelectorAll('.sp-strip > *, .sp-lab, .sp-dots, .g-mult > *, .sp-path em, .tile-id, .tile-number, .t-name, .t-foot, .t-status, .q-pass, .q-num').forEach((e) => { const x = document.createRange(); x.selectNodeContents(e); const r = x.getBoundingClientRect(), cs = getComputedStyle(e);
    sizes[e.className || e.tagName] = cs.fontSize; if (r.width && (r.right > b.right - 3 || r.left < b.left + 3 || r.bottom > b.bottom + .5 || cs.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth)) out.push((e.className || e.parentNode.className) + ': ' + e.textContent); }); }); return { out, page: document.documentElement.scrollWidth - innerWidth }; };
const pageBossSet = (o) => { const s = window.idlePMState, j = s.jobs.find((x) => x.special === 'escalation'), h = j.hp[j.stage], u = j.cur || j.h.find((x) => !x.done); if (o.share !== undefined) h.left = Math.floor(h.max * o.share); if (o.left !== undefined) h.left = o.left; if (o.due !== undefined) j.dueAbs -= o.due * window.IdlePM.engine.dayMs(s);
  if (o.work !== undefined) u.progress = u.work * o.work; if (o.long) u.work = 60; if (o.days) j.dueAbs = (s.week - 1) * window.IdlePM.engine.weekMs(s) + s.simMs + o.days * window.IdlePM.engine.dayMs(s); return h.left; };
const pageBossClick = (n) => { for (let i = 0; i < (n || 1); i++) document.querySelector('.tile.sp-escalation').click(); };
// A picture of the effects at one moment: a still copy of them is held while the picture is taken (it can take two seconds).
async function fxShot(env, g, saved, name, ms, hits) { // hits: with this many clicks landing first
  if (!env.shots) return;
  await g.run((ms, hits) => { for (let i = 0; i < (hits || 0); i++) { const t = document.querySelector('.tile.sp-escalation'), r = t.getBoundingClientRect(); t.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerType: 'mouse', clientX: r.left + r.width * (.25 + .25 * i), clientY: r.top + r.height * (.75 - .2 * i) })); }
    const l = document.querySelector('#fx-layer'), c = l.cloneNode(false); c.id = 'fx-still'; c.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:31;overflow:hidden';
    Array.from(l.children).forEach((e) => { e.getAnimations().forEach((a) => { a.pause(); a.currentTime = Math.min(e.classList.contains('sfx-spark') ? 50 : ms, a.effect.getTiming().duration * .9); }); const cs = getComputedStyle(e), k = e.cloneNode(true); k.style.transform = cs.transform; k.style.opacity = cs.opacity; k.style.animation = 'none'; c.append(k); }); l.style.visibility = 'hidden'; document.body.append(c); }, ms, hits);
  await abShot(env, g, saved, name); await g.run(() => { document.querySelector('#fx-still').remove(); const l = document.querySelector('#fx-layer'); l.style.visibility = ''; Array.from(l.children).forEach((e) => e.getAnimations().forEach((a) => a.play())); });
}
// A picture with the page's clock held still (for what shows only for a moment).
async function heldShot(env, g, saved, name) {
  if (!env.shots) return;
  await g.run(() => { const n = Date.now(); window.__now = Date.now; Date.now = () => n; }); await sleep(1700); await abShot(env, g, saved, name); await g.run(() => { Date.now = window.__now; });
}
// Moves the Escalation to the end of its way by finishing what is in front of it, until it stands in `stage`.
async function bossTo(g, stage) {
  for (let i = 0; i < 40; i++) { if (await g.run((stage) => { const s = window.idlePMState, j = s.jobs.find((x) => x.special === 'escalation'); if (j.stage === stage) return true; j.hp[j.stage].left = 0; if (j.cur) j.cur.progress = j.cur.work; else j.h.forEach((u) => { if (u.active) u.progress = u.work; }); return false; }, stage)) break; await sleep(150); }
  await sleep(120);
}
// Part A of step 4: the pile above the perk hand, its message, the shorter tile, and a stamp that a popup covers.
flows['escalation-pile'] = async function (env) {
  const saved = [];
  for (const [w, h] of [[1440, 900], [1366, 768], [1280, 720]]) {
    const at = w + 'x' + h + ': ', g = await env.game(); await bossStart(g, w, h); await sleep(400);
    const pile = () => g.run(() => { const d = document.querySelector('#col-ce .deck'), r = d.getBoundingClientRect(), p = document.querySelector('#perks').getBoundingClientRect(), f = d.querySelector('.card-face'), x = document.createRange(); x.selectNodeContents(f); const t = x.getBoundingClientRect(), k = f.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + 17);
      return { text: f.innerText, bottom: Math.round(r.bottom), hand: Math.round(p.top), clear: Array.from(document.querySelectorAll('#perks .pcard, #perks .chip, #dock')).every((e) => { const q = e.getBoundingClientRect(); return !q.width || q.top >= r.bottom || q.left >= r.right || q.right <= r.left; }), whole: t.left >= k.left && t.right <= k.right && t.top >= k.top && t.bottom <= k.bottom, on: !!hit && d.contains(hit), slots: document.querySelectorAll('#col-ce .trough > .job').length }; });
    let p = await pile(); const b = (await g.run(pageBoss)).bumped;
    env.check(p.text.toUpperCase() === b.toUpperCase() + ' WAITS FIRST' && p.whole, at + 'the pile names the Job that made room: ' + JSON.stringify(p));
    env.check(p.clear && p.on && p.slots === 3 && p.bottom <= p.hand, at + 'above the perk hand, on top, with every slot full'); if (w === 1440) await heldShot(env, g, saved, 'pile-message-desktop');
    await sleep(3000); p = await pile(); const peek = await g.run(() => { const d = document.querySelector('#col-ce .deck').getBoundingClientRect(), e = document.elementFromPoint(d.left + d.width / 2, d.bottom + 8); return !!(e && e.closest('.tile')); }); env.check(!peek, at + 'no tile shows under the pile');
    const head = await g.run(() => Array.from(document.querySelectorAll('.col .trough')).filter((t) => t.querySelector('.deck')).map((t) => { const q = t.querySelector('.q-divider'), a = q.getBoundingClientRect(), b = t.querySelector('.deck').getBoundingClientRect(); return { hid: getComputedStyle(q).visibility === 'hidden', gap: Math.round(b.top - a.bottom) }; })); env.check(head.length && head.every((x) => x.hid === (x.gap < 6)), at + 'the QUEUE heading shows whole or not at all ' + JSON.stringify(head)); env.check(/^QUEUE \+\d+$/i.test(p.text) && p.clear && p.on, at + 'after 3 seconds its count: ' + p.text); if (w === 1366) await abShot(env, g, saved, 'pile-1366');
    await g.run(() => window.scrollTo(0, 99999)); await sleep(150); p = await pile(); env.check(p.clear, at + 'and scrolled down: ' + JSON.stringify([p.bottom, p.hand])); await g.run(() => window.scrollTo(0, 0));
  }
  // Room for the queue's cards: the bumped Job's own card is marked for the same time.
  let g = await env.game(); await bossStart(g, 1440, 1500); await sleep(400);
  const mark = () => g.run(() => Array.from(document.querySelectorAll('#board .qtile.just-bumped'), (e) => e.dataset.job).join()); const b = (await g.run(pageBoss)).bumped;
  env.check(b && await mark() === b, 'an open queue marks the card of ' + b); await sleep(3000); env.check(await mark() === '', 'for 3 seconds');
  // The stamp: covered by a popup it starts again after it and plays in full; a pause leaves it; two play one after the other.
  await g.page.viewport(1440, 900); await bossTo(g, 'activation'); await sleep(200);
  const win = async () => { for (let i = 0; i < 40 && !(await g.count('boss-stamp')); i++) { await g.run(() => { const j = window.idlePMState.jobs.find((x) => x.special === 'escalation' && x.stage !== 'cleared'); if (j) { j.hp.activation.left = 0; j.h.forEach((u) => { if (u.active) u.progress = u.work; }); } }); await sleep(50); } };
  await win(); const shown = () => g.run(() => { const e = document.querySelector('[data-test="boss-stamp"]'); return e ? Math.round(e.getAnimations()[0].currentTime) : -1; });
  await sleep(500); await g.click('pause'); await sleep(200); const still = await shown(); env.check(still > 500, 'a pause leaves the stamp playing (' + still + ' ms in)');
  await g.click('menu-button'); await sleep(300); env.check(await shown() === -1, 'a popup hides it'); await sleep(500); await g.page.key('Escape'); await g.waitNoScreen(); await sleep(150);
  const again = await shown(); env.check(again >= 0 && again < 700, 'and it starts again after the popup (' + again + ' ms in)'); await sleep(1900); const late = await shown(); env.check(late > 1800, 'and plays in full (' + late + ')'); await sleep(1000); env.check(await shown() === -1, 'once');
  if (saved.length) env.note('screenshots: ' + saved.join(', '));
};
flows['escalation-pile'].timeout = 200000;
async function escalationLook(env, sizes, calm) {
  const saved = [], at1 = async (g, f, ms, what) => g.waitFor(f, [], ms, what);
  for (const [w, h] of sizes) {
    const wide = w === 1440, at = w + ': ';
    let g = await env.game(); await bossStart(g, w, h); await sleep(60);
    let v = await g.run(pageBoss);
    env.check(/^ESCALATION JOB-\d+ · DUE IN 3 WEEKS$/i.test(v.band) && v.band.toUpperCase().includes(v.id.toUpperCase()) && v.shake === 1, at + 'the band crosses with the Job and its due date, and the board shakes: ' + v.band);
    env.check(v.top && v.bumped && v.queue[0] === v.bumped && v.slide === 1 && v.ring === 1 && v.status === v.bumped + ' made room for the Escalation and waits first in the queue.', at + 'it stands at the top; the Job that made room slides into the queue: ' + JSON.stringify([v.bumped, v.queue, v.slide, v.ring, v.status]));
    if (wide) { await fxShot(env, g, saved, 'arrival-band-desktop', 560); } await sleep(1900);
    v = await g.run(pageBoss); env.check(!v.band && !v.sfx && v.cells === 12 && v.full === 12 && v.hatch === '0.06' && v.path === 'CAP:now DES PER CON ACT' && /ESCALATION DUE 1[45] DAYS/i.test(v.text) && /HP \d+\/\d+ WORK/i.test(v.text), at + 'the band is gone; 12 pieces, strip, path: ' + v.text);
    let fit = await g.run(pageBossFit); env.check(!fit.out.length && fit.page <= 0, at + 'every word whole ' + JSON.stringify(fit)); if (wide) { await abShot(env, g, saved, 'bumped-desktop'); await abShot(env, g, saved, 'full-hp-desktop'); }
    // A hit: number, sparks, jolt; the piece that empties breaks off; the board and the streams are the engine's own.
    await g.run(pageBossSet, { long: true }); const p = await g.run(() => { const r = document.querySelector('.tile.sp-escalation').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    const rng = await g.run(() => JSON.stringify(window.idlePMState.rng)); let hp = (await g.run(pageBoss)).hp; await g.page.click(...p); v = await g.run(pageBoss);
    env.check(hp - v.hp === 3 && v.hits.includes('−3 hit') && v.sparks > 0 && v.sparks <= 5, at + 'a hit: −3 and up to 5 sparks ' + JSON.stringify([hp - v.hp, v.hits, v.sparks]));
    const j = await g.run(() => { const t = document.querySelector('.tile.sp-escalation'); t.click(); return t.getAnimations().filter((x) => !x.animationName).length; }); env.check(j >= 1, at + 'the tile jolts');
    await g.run(pageBossSet, { share: 0.5 }); await sleep(200); v = await g.run(pageBoss); env.check(v.full === 6 && v.hatch === '0.21', at + 'half the HP: 6 pieces, thicker hatching (' + v.hatch + ')'); await sleep(900);
    await g.run(() => { const j = window.idlePMState.jobs.find((x) => x.special === 'escalation'), h = j.hp[j.stage]; h.left = h.max * 5 / 12 + 1; }); await sleep(1000); await g.run(pageBossClick); v = await g.run(pageBoss); env.check(v.chunks === 1 && v.full === 5, at + 'the piece that empties breaks off (' + v.chunks + ')');
    if (wide) { await g.run(() => { const j = window.idlePMState.jobs.find((x) => x.special === 'escalation'), h = j.hp[j.stage]; h.left = h.max * 5 / 12 + 1; }); await sleep(900); await fxShot(env, g, saved, 'mid-fight-desktop', 130, 3); }
    env.check(await g.run(() => JSON.stringify(window.idlePMState.rng)) === rng, at + 'no random stream moved');
    // The cap, and the clean-up at a pause and a popup.
    const max = await g.run(async () => { let m = 0; for (let i = 0; i < 80; i++) { const j = window.idlePMState.jobs.find((x) => x.special === 'escalation'); if (j.hp[j.stage].left < 60) j.hp[j.stage].left = 200; document.querySelector('.tile.sp-escalation').click(); m = Math.max(m, document.querySelectorAll('.sfx').length + document.querySelectorAll('.fx-bubble').length); } return m; });
    env.check(max > 40 && max <= 102, at + '80 hits at once stay under the limit (' + max + ')'); await g.click('pause'); v = await g.run(pageBoss); env.check(v.sfx === 0 && !v.hits.length, at + 'a pause clears them');
    await g.click('pause'); await g.run(pageBossClick, 4); await g.click('menu-button'); v = await g.run(pageBoss); env.check(v.sfx === 0, at + 'a popup clears them'); await g.page.key('Escape'); await g.waitNoScreen(); if ((await g.run(pageBoss)).paused) await g.click('pause');
    // Under 20%; work done; HP gone.
    await g.run(pageBossSet, { share: 0.18 }); await sleep(200); v = await g.run(pageBoss); env.check(v.anim === 'boss-low' && /\blow\b/.test(v.cls), at + 'under 20% HP it pulses'); if (wide) { await sleep(800); await abShot(env, g, saved, 'low-hp-desktop'); }
    await g.run(pageBossSet, { share: 0.4, work: 1 }); await sleep(1100); v = await g.run(pageBoss); fit = await g.run(pageBossFit); env.check(/WORK DONE: HP LEFT/i.test(v.text) && /\bhold\b/.test(v.cls) && !fit.out.length, at + v.text + JSON.stringify(fit.out)); if (wide) await abShot(env, g, saved, 'work-done-desktop');
    await g.run(pageBossSet, { left: 2, work: 0.3 }); await sleep(900); const before = (await g.run(pageBoss)).progress; await g.run(pageBossClick); v = await g.run(pageBoss);
    env.check(v.broken === 1 && v.hits.includes('−2 hit') && v.hp === 0 && v.progress - before < 0.03, at + 'the last hit shows what it took, and BROKEN! ' + JSON.stringify(v.hits)); await sleep(1000);
    await g.run(pageBossClick); v = await g.run(pageBoss); fit = await g.run(pageBossFit); env.check(v.hits.some((x) => /^−[\d.]+ min$/.test(x)) && !v.sparks && /HP GONE: CLICK TO SPEED UP/i.test(v.text) && !fit.out.length, at + 'then a click is a normal Follow Up ' + JSON.stringify([v.hits, fit.out])); if (wide) { await sleep(1000); await abShot(env, g, saved, 'hp-gone-desktop'); }
    // Automatic clicks: small, violet, no jolt, no sparks.
    if (wide) {
      await g.run(() => { const s = window.idlePMState; s.tree.levels[window.IdlePM.abilities.AUTOS.find((a) => a.stage === 'ce').node] = 1; }); await g.run(pageBossSet, { share: 0.95 }); await sleep(300);
      await at1(g, () => document.querySelector('.fx-bubble.auto.hit'), 12000, 'an automatic hit'); const a = await g.run(() => { const e = document.querySelector('.fx-bubble.auto.hit'), c = getComputedStyle(e); return { size: c.fontSize, colour: c.color, sparks: document.querySelectorAll('.sfx-spark').length, jolt: document.querySelector('.tile.sp-escalation').getAnimations().length }; });
      env.check(a.size === '16px' && a.colour === 'rgb(183, 155, 255)' && !a.sparks && !a.jolt, 'an automatic hit is small and violet, nothing else moves ' + JSON.stringify(a));
      await g.run(() => { const s = window.idlePMState; delete s.tree.levels[window.IdlePM.abilities.AUTOS.find((a) => a.stage === 'ce').node]; });
    }
    // Moving on, the path without Permitting, by housing, an open wait in a queue; then the win.
    await bossTo(g, 'design'); v = await g.run(pageBoss); const known = await g.run(() => { const j = window.idlePMState.jobs.find((x) => x.special === 'escalation'); return { need: j.permitRequired, known: !j.scoped || j.scopeRevealed }; });
    env.check(v.top && v.path === (known.known && known.need === false ? 'CAP:ok DES:now CON ACT' : 'CAP:ok DES:now PER CON ACT'), at + 'the path in Design: ' + v.path + JSON.stringify(known));
    for (const [need, want] of [[false, 'CAP:ok DES:now CON ACT'], [true, 'CAP:ok DES:now PER CON ACT']]) { await g.run((n) => { const j = window.idlePMState.jobs.find((x) => x.special === 'escalation'); j.permitRequired = n; j.permits = n ? ['Bore'] : []; j.scoped = false; }, need); await sleep(250); v = await g.run(pageBoss); env.check(v.path === want, at + 'a permit ' + (need ? 'needed' : 'not needed') + ': ' + v.path); }
    await bossTo(g, 'construction'); fit = await g.run(pageBossFit); v = await g.run(pageBoss); env.check(v.vis && !fit.out.length, at + 'by housing ' + v.text + JSON.stringify(fit.out));
    await g.run(() => { const s = window.idlePMState, j = s.jobs.find((x) => x.special === 'escalation'); window.__slots = s.config.stages[4].slots; s.config.stages[4].slots = 0; }); await bossTo(g, 'activation'); await sleep(200);
    const q = await g.run(() => { const e = document.querySelector('#col-activation .qtile.sp-escalation'); return e ? e.innerText.replace(/\s+/g, ' ') : ''; }); fit = await g.run(pageBossFit); env.check(/^ESCALATION DUE \d+ DAYS #1 /i.test(q) && !fit.out.length, at + 'waiting first in a queue: ' + q + JSON.stringify(fit.out)); if (wide) await abShot(env, g, saved, 'in-queue-desktop');
    await g.run(() => { window.idlePMState.config.stages[4].slots = window.__slots; }); await sleep(300); 
    await g.run(() => { const j = window.idlePMState.jobs.find((x) => x.special === 'escalation'); j.hp.activation.left = 0; j.h.forEach((u) => { if (u.active) u.progress = u.work; }); });
    for (let i = 0; i < 20 && !(await g.count('boss-stamp')); i++) { await g.run(() => { const j = window.idlePMState.jobs.find((x) => x.special === 'escalation'); if (j && j.h) j.h.forEach((u) => { if (u.active) u.progress = u.work; }); }); await sleep(60); }
    v = await g.run(pageBoss); env.check(/^BOSS CLEARED \+500 bonus passings$/i.test(v.stamp) && v.pay === 500 && !v.missed, at + 'the stamp: ' + v.stamp + ' (' + v.pay + ')'); await at1(g, () => document.querySelector('.sfx-flash') || document.querySelector('#board').getAnimations().length, 1500, 'it lands with a shake'); if (wide) await fxShot(env, g, saved, 'win-desktop', 330);
    await sleep(400); env.check((await g.run(pageBoss)).phase !== 'running' || await g.run(async () => { const s = window.idlePMState, a = s.simMs; await new Promise((r) => setTimeout(r, 400)); return s.simMs > a; }), at + 'the week runs on under it');
    // The miss.
    g = await env.game(); await bossStart(g, w, h, false, { full: false }); await sleep(1900); await g.run(pageBossSet, { days: 0.02 }); await at1(g, () => document.querySelector('[data-test="boss-missed"]'), 8000, 'the miss');
    v = await g.run(pageBoss); env.check(v.missed === 'BONUS MISSED' && !v.stamp && !v.shake && /NOW A NORMAL JOB/i.test(v.text) && !/sp-/.test(v.cls), at + 'a miss is quiet, and the tile a normal Job\'s: ' + v.text); if (wide) await fxShot(env, g, saved, 'miss-desktop', 500);
  }
  if (!calm) { if (saved.length) env.note('screenshots: ' + saved.join(', ')); return; }
  // Reduced motion: the band and the stamp fade, numbers and bars stay, nothing else moves.
  const g = await env.game(); await bossStart(g, 1440, 900, false, { calm: true }); await sleep(120); let v = await g.run(pageBoss);
  const still = await g.run(() => { const b = document.querySelector('[data-test="boss-band"]'); return b.getAnimations()[0].effect.getKeyframes().every((k, i, a) => k.transform === a[0].transform); });
  env.check(v.band && still && !v.shake && v.slide === 0 && v.ring === 1, 'reduced motion: the band only fades, the board stands still, the new place in the queue is outlined'); await fxShot(env, g, saved, 'reduced-motion-desktop', 600); await sleep(1800);
  await g.run(pageBossSet, { share: 0.15, long: true }); await sleep(200); await g.run(pageBossClick, 3); v = await g.run(pageBoss); const num = await g.run(() => getComputedStyle(document.querySelector('.fx-bubble.hit')).animationName);
  env.check(!v.sfx && !v.moving && v.anim === 'none' && num === 'fx-fade' && v.hits.length === 3 && v.full > 0, 'no sparks, jolt or pulse; the numbers and bars stay ' + JSON.stringify([v.sfx, v.moving, v.anim, num, v.hits]));
  if (saved.length) env.note('screenshots: ' + saved.join(', '));
}
flows['escalation-look'] = async function (env) { await escalationLook(env, [[1440, 900]], false); };
flows['escalation-look'].timeout = 200000;
flows['escalation-narrow'] = async function (env) { await escalationLook(env, [[1101, 900]], true); };
flows['escalation-narrow'].timeout = 200000;
async function escalationPhone(env, sizes) {
  const saved = [];
  for (const [w, h] of sizes) {
    const at = 'phone ' + w + ': ', shot = w === 390;
    // From another tab: the board switches; presses and R count for nothing for 300 ms.
    let g = await env.touchGame(); await g.run(() => 0).catch(() => 0);
    await bossStart(g, w, h, true, { tab: 'permit' });
    await g.waitFor(() => document.querySelector('.stab.on').dataset.stage === 'ce', [], 1500, 'the switch');
    const quick = await g.run(() => { const s = window.idlePMState, j = s.jobs.find((x) => x.special === 'escalation'), a = j.hp.ce.left; document.querySelector('.tile.sp-escalation').click(); return a - j.hp.ce.left; });
    let v = await g.run(pageBoss); env.check(v.tab === 'ce' && v.mark === 'ce' && v.top && !!v.band && v.page <= 0, at + 'the board opens its milestone, the band crosses, the tab is marked ' + JSON.stringify([v.tab, v.mark, v.band, v.page])); env.check(quick === 0, at + 'a press right after the switch counts for nothing');
    await sleep(500); const land = await g.run(pageBoss); env.check(!!v.bumped && v.queue[0] === v.bumped && v.ring === 1 && Math.abs(land.landX - land.queueX) <= 3, at + v.status + ' ' + JSON.stringify([land.landX, land.queueX])); const says = await g.run(() => { const f = document.querySelector('.col.on .deck .card-face'), q = document.querySelector('.col.on .qtile.just-bumped'), e = f && / WAITS FIRST/i.test(f.innerText) ? f : q, r = e && e.getBoundingClientRect(), c = document.querySelector('.col.on .trough').getBoundingClientRect(); return e ? { text: e.innerText, seen: r.top >= c.top && r.bottom <= c.bottom + 1 } : null; }); env.check(says && says.seen && says.text.toUpperCase().includes(v.bumped.toUpperCase()), at + 'the queue names it, in view ' + JSON.stringify(says)); if (shot) { await heldShot(env, g, saved, 'pile-message-390'); } await sleep(2700);
    let fit = await g.run(pageBossFit); v = await g.run(pageBoss); env.check(!fit.out.length && fit.page <= 0 && v.cells === 12, at + 'every word whole: ' + v.text + JSON.stringify(fit)); if (shot) { await abShot(env, g, saved, 'bumped-390'); await abShot(env, g, saved, 'full-hp-390'); } if (w === 320) await abShot(env, g, saved, 'tile-320');
    const room = () => g.run(() => { const t = document.querySelector('.tile.sp-escalation').getBoundingClientRect(), c = document.querySelector('.col.on .trough').getBoundingClientRect(); return { top: Math.round(t.top - 3 - c.top), bottom: Math.round(c.bottom - t.bottom - 3), tile: Math.round(t.height), col: Math.round(c.height) }; });
    let rm = await room(); env.check(rm.top >= 0 && rm.bottom >= 0, at + 'the whole tile is in view ' + JSON.stringify(rm));
    // The marker: whole, over the rings, clear of the count, the note number and the screen's edge.
    const mk = await g.run(() => { const m = document.querySelector('.boss-mark'), r = m.getBoundingClientRect(), t = m.closest('.stab'), n = t.querySelector('.stab-n').getBoundingClientRect(), pin = t.querySelector('.pin'), p = pin && pin.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, d = 5; m.style.pointerEvents = 'auto'; const top = [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d]].every(([x, y]) => document.elementFromPoint(cx + x, cy + y) === m); m.style.pointerEvents = '';
      return { neck: !!t.querySelector('.neck-ring'), top, left: r.left, under: n.top - r.bottom, pin: !p || r.top >= p.bottom || r.right <= p.left || r.left >= p.right }; });
    env.check(mk.neck && mk.top && mk.left >= 0 && mk.under >= 0 && mk.pin, at + 'the marker shows whole on the bottleneck\'s ring ' + JSON.stringify(mk));
    const ln = await g.run(() => { const m = document.querySelector('#h-msg'), r = document.createRange(); r.selectNodeContents(m); const q = r.getBoundingClientRect(), b = m.getBoundingClientRect(); return { text: m.textContent, h: q.height, above: q.top - b.top, below: b.bottom - q.bottom, two: m.classList.contains('two') }; });
    env.check(ln.text === 'Escalation due in 3 weeks' && ln.h < 20 && !ln.two, at + 'one line: ' + JSON.stringify(ln));
    await g.run(pageBossSet, { long: true }); const tap = async () => { const p = await g.run(() => { const r = document.querySelector('.tile.sp-escalation').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await g.page.tap(...p); };
    const hp = v.hp; await tap(); await tap(); v = await g.run(pageBoss); env.check(hp - v.hp === 6 && v.sparks <= 10, at + 'two taps, 6 HP');
    if (shot) { await g.run(() => { const j = window.idlePMState.jobs.find((x) => x.special === 'escalation'), h = j.hp.ce; h.left = h.max * 7 / 12 + 1; }); await sleep(900); await fxShot(env, g, saved, 'mid-fight-390', 130, 3); await sleep(500); }
    const cap = await g.run(() => { let m = 0; for (let i = 0; i < 60; i++) { const j = window.idlePMState.jobs.find((x) => x.special === 'escalation'); if (j.hp.ce.left < 60) j.hp.ce.left = 200; document.querySelector('.tile.sp-escalation').click(); m = Math.max(m, document.querySelectorAll('.sfx, .fx-bubble').length); } return m; }); env.check(cap <= 57, at + 'the limit on a phone (' + cap + ')');
    for (const [o, name, re] of [[{ share: 0.18 }, 'low-hp', /HP \d+\/\d+/i], [{ share: 0.4, work: 1 }, 'work-done', /WORK DONE: HP LEFT/i], [{ left: 0, work: 0.3 }, 'hp-gone', /HP GONE: CLICK TO SPEED UP/i]]) { await g.run(pageBossSet, o); await sleep(1100); fit = await g.run(pageBossFit); v = await g.run(pageBoss); rm = await room(); env.check(rm.top >= 0 && rm.bottom >= 0, at + name + ', whole in view ' + JSON.stringify(rm)); env.check(re.test(v.text) && !fit.out.length && fit.page <= 0, at + name + ': ' + v.text + JSON.stringify(fit.out)); if (shot) await abShot(env, g, saved, name + '-390'); }
    // The player may leave; the marker stays; the next move brings the board along, after the perk hand closes.
    await g.run(pageBossSet, { share: 0.9, long: true }); await g.tap('stage-tab', 3); await sleep(1200); v = await g.run(pageBoss); env.check(v.tab === 'construction' && v.mark === 'ce', at + 'the player can leave; the marker shows where it is'); if (shot) await abShot(env, g, saved, 'tab-marker-390');
    const label = await g.run(() => document.querySelector('#sttab-ce').getAttribute('aria-label')); env.check(/, Escalation here/.test(label), at + label);
    await g.tap('perks-button').catch(async () => { await g.run(() => document.querySelector('#h-perks').click()); }); await sleep(250); await bossTo(g, 'design'); await sleep(300); v = await g.run(pageBoss); env.check(v.tab === 'construction' && v.stage === 'design' && !v.sfx, at + 'no switch and no effects while the perk hand is open (' + v.tab + ')');
    // (A Rework is put up here to try R and its button in the same moment as the switch.)
    const rw = await g.run(() => { const s = window.idlePMState, j = s.jobs[0]; s.special.rework = { jobId: j.id, name: j.name, hub: j.hub, passings: 100, hits: 0, riseMs: 0, leftMs: 20000 }; document.querySelector('[data-perks-close]').click();
      const r = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true, cancelable: true })); r(); document.querySelector('#rework').click(); return { hits: s.special.rework.hits, tab: document.querySelector('.stab.on').dataset.stage, up: !document.querySelector('#rework').hidden }; });
    await sleep(380); const late = await g.run(() => { const s = window.idlePMState; document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true, cancelable: true })); const n = s.special.rework.hits; s.special.rework = null; return n; });
    env.check(rw.up && rw.tab === 'design' && rw.hits === 0 && late === 1, at + 'R and the Rework count for nothing right after the switch, then again ' + JSON.stringify([rw, late])); await sleep(150); v = await g.run(pageBoss); env.check(v.tab === 'design' && v.vis && v.top && v.mark === 'design', at + 'it follows once the hand is closed (' + v.tab + ')');
    await sleep(600); const h2 = (await g.run(pageBoss)).hp; await tap(); v = await g.run(pageBoss); env.check(h2 - v.hp === 3, at + 'and taps count again');
    // A popup: the same wait. Then a reload: no switch, the marker only.
    await g.tap('menu-button'); await sleep(250); await g.run(() => { const s = window.idlePMState, E = window.IdlePM.engine, j = s.jobs.find((x) => x.special === 'escalation'); j.hp.design.left = 0; j.cur.progress = j.cur.work; s.paused = false; E.advance(s, 50); }); await sleep(300);
    v = await g.run(pageBoss); env.check(v.stage !== 'design' && v.tab === 'design', at + 'no switch under a popup'); await g.page.key('Escape'); await g.waitNoScreen(); await sleep(150); v = await g.run(pageBoss); env.check(v.tab === v.stage, at + 'it switches when the popup closes (' + v.tab + ')');
    await g.run(() => { const s = window.idlePMState; if (s.paused) document.querySelector('#h-pause').click(); });
    // The win and the miss on a phone.
    if (w === 390 || w === 320) {
      await bossTo(g, 'activation'); await sleep(400);
      for (let i = 0; i < 30 && !(await g.count('boss-stamp')); i++) { await g.run(() => { const j = window.idlePMState.jobs.find((x) => x.special === 'escalation' && x.stage !== 'cleared'); if (j) { j.hp.activation.left = 0; j.h.forEach((u) => { if (u.active) u.progress = u.work; }); } }); await sleep(60); }
      const st = await g.run(() => { const e = document.querySelector('[data-test="boss-stamp"]'); if (!e) return null; const a = e.getAnimations()[0]; a.pause(); a.currentTime = 400; const r = e.getBoundingClientRect(); a.play(); return [r.left, innerWidth - r.right]; });
      env.check(!!st && st[0] >= 0 && st[1] >= 0 && (await g.run(pageBoss)).page <= 0, at + 'the stamp is whole on the screen ' + JSON.stringify(st)); if (shot) await fxShot(env, g, saved, 'win-390', 330);
      g = await env.touchGame(); await bossStart(g, w, h, true, { full: false }); await sleep(1900); await g.run(pageBossSet, { days: 0.02 }); await g.waitFor(() => document.querySelector('[data-test="boss-missed"]'), [], 8000, 'the miss'); v = await g.run(pageBoss); env.check(v.missed === 'BONUS MISSED' && !v.stamp && !v.mark && v.page <= 0, at + 'the miss: no stamp, no marker'); if (shot) await fxShot(env, g, saved, 'miss-390', 500);
    } else {
      const s0 = await g.run(pageBoss); await g.tap('stage-tab', 0); await sleep(200); await g.page.reload(); await g.waitStart(); await g.tap('start-continue'); await g.waitNoScreen(); await sleep(400); v = await g.run(pageBoss); env.check(v.mark === s0.stage && v.tab === 'ce', at + 'after a reload the marker shows where it is, and the tab stays (' + [v.mark, v.tab] + ')');
    }
  }
  if (saved.length) env.note('screenshots: ' + saved.join(', '));
}
flows['phone-escalation'] = async function (env) { await escalationPhone(env, [[390, 844], [375, 667]]); };
flows['phone-escalation'].timeout = 200000;
flows['phone-escalation-2'] = async function (env) { await escalationPhone(env, [[320, 640], [412, 915]]); };
flows['phone-escalation-2'].timeout = 200000;

// ---------- the Golden Job's look and effects (Build 19 step 4) ----------
const pageGold = (id) => { const s = window.idlePMState, E = window.IdlePM.engine, j = s.jobs.find((x) => id ? x.id === id : x.special === 'golden'), t = j && document.querySelector('#col-' + j.stage + ' .job[data-job="' + j.id + '"] > .tile'), q = (k) => Array.from(document.querySelectorAll('[data-test="' + k + '"]')), cs = t && getComputedStyle(t);
  return { id: j && j.id, stage: j && j.stage, meter: j && j.meter, progress: j && j.cur ? j.cur.progress : null, view: j && j.special ? E.specialView(s, j) : null, text: t && t.offsetParent ? t.innerText.replace(/\s+/g, ' ') : '', cls: t ? t.className : '', g: t ? t.style.getPropertyValue('--g') : '', anim: cs ? cs.animationName + ' ' + cs.animationDuration : '', size: t ? parseFloat(getComputedStyle(t.querySelector('.g-mult strong') || t).fontSize) : 0, h: t ? Math.round(t.offsetHeight) : 0, moving: t ? t.getAnimations().filter((x) => !x.animationName).length : 0,
    band: q('gold-band').map((e) => e.innerText.replace(/\s+/g, ' ')).join(), red: q('boss-band').length, stamp: q('gold-stamp').map((e) => e.innerText.replace(/\s+/g, ' ')).join(), boss: q('boss-stamp').length, third: document.querySelectorAll('.sfx-word').length, pop: t && t.querySelector('.g-mult strong') ? getComputedStyle(t.querySelector('.g-mult strong')).animationName : '', sparks: document.querySelectorAll('.sfx-spark').length, flash: document.querySelectorAll('.sfx-flash').length, sfx: document.querySelectorAll('.sfx').length,
    hits: Array.from(document.querySelectorAll('.fx-bubble'), (e) => e.textContent + (e.classList.contains('auto') ? ' auto' : '') + (e.classList.contains('gold') ? ' gold' : '')), shake: document.querySelector('#board').getAnimations().length, tab: (document.querySelector('.stab.on') || { dataset: {} }).dataset.stage, mark: q('tab-golden').map((e) => e.closest('.stab').dataset.stage).join(), page: document.documentElement.scrollWidth - innerWidth }; };
const pageGoldSet = (o) => { const s = window.idlePMState, j = s.jobs.find((x) => x.special === 'golden'); if (o.meter !== undefined) j.meter = o.meter; if (o.long && j.cur) { j.cur.work = 60; j.cur.progress = 0; } };
const pageGoldClick = (n) => { for (let i = 0; i < (n || 1); i++) document.querySelector('.tile.sp-golden').click(); };
// Makes a normal Job golden, beside the Escalation of bossStart.
const pageMakeGold = () => { const s = window.idlePMState, j = s.jobs.find((x) => !x.special && x.stage === 'ce' && x.cur && x.cur.active); j.special = 'golden'; j.meter = 0; j.cur.work = 60; return j.id; };
async function goldShot(env, g, saved, name, ms, hits) {
  if (!env.shots) return;
  if (hits) await g.run((n) => { for (let i = 0; i < n; i++) { const t = document.querySelector('.tile.sp-golden'), r = t.getBoundingClientRect(); t.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerType: 'mouse', clientX: r.left + r.width * (.25 + .25 * i), clientY: r.top + r.height * (.8 - .2 * i) })); } }, hits);
  await fxShot(env, g, saved, name, ms);
}
async function goldTo(g, stage) { for (let i = 0; i < 60; i++) { if (await g.run((stage) => { const j = window.idlePMState.jobs.find((x) => x.special === 'golden'); if (!j || j.stage === stage || j.stage === 'cleared') return true; // Its own work, and while it waits the work of the Jobs in front.
    window.idlePMState.jobs.filter((x) => x.stage === j.stage && (x === j || !x.special)).forEach((x) => { if (x.cur && x.cur.active) x.cur.progress = x.cur.work; else (x.h || []).forEach((u) => { if (u.active) u.progress = u.work; }); }); return false; }, stage)) break; await sleep(120); } await sleep(150); }
async function goldenLook(env, sizes) {
  const saved = [];
  for (const [w, h] of sizes) {
    const wide = w === 1440, at = w + ': '; let g = await env.game(); await specialStart(g, 'golden', w, h); let v = await g.run(pageGold);
    env.check(!v.band && !v.red && !v.stamp, at + 'it arrives without a band'); await g.run(pageGoldSet, { long: true }); await sleep(1200); v = await g.run(pageGold); let fit = await g.run(pageBossFit);
    env.check(/★ GOLDEN CLICK FOR MORE/i.test(v.text) && /×1\.5 \+\d+( est)? bonus WORK/i.test(v.text) && v.anim === 'gold-shine 2.8s' && !fit.out.length && fit.page <= 0, at + 'every word whole: ' + v.text + JSON.stringify([v.anim, fit])); env.check(v.view.estimate === /est bonus/i.test(v.text), at + 'an estimate says so');
    if (wide) await abShot(env, g, saved, 'golden-start-desktop'); const size = v.size;
    const added = await g.run(() => { const j = window.idlePMState.jobs.find((x) => x.special === 'golden'), p = j.cur.progress; document.querySelector('.tile.sp-golden').click(); return j.cur.progress - p; }); v = await g.run(pageGold); const gain = '+' + Math.round(v.view.per * 3 * 10) / 10 + ' gold'; env.check(v.meter === 3 && v.hits.includes(gain) && v.sparks >= 5 && v.moving >= 1 && added < 0.05, at + 'a hit: the bonus gained, sparks, a jolt, no work ' + JSON.stringify([added, v.hits, gain, v.sparks, v.moving]));
    await sleep(900); await g.run(pageGoldSet, { meter: 265 }); await sleep(250); await g.run(pageGoldClick); v = await g.run(pageGold); env.check(v.pop === 'gold-pop' && !v.third && v.sparks > 20, at + 'a third of the meter: the multiplier jumps, no number over the tile, a bigger burst (' + v.sparks + ')'); await sleep(700); v = await g.run(pageGold); env.check(v.pop === 'none', at + 'for a moment');
    // The bonus numbers never touch the multiplier, wherever the click lands.
    const cover = await g.run(async () => { const t = document.querySelector('.tile.sp-golden'), r = t.getBoundingClientRect(); let n = 0, seen = 0; for (const [x, y] of [[.1, .55], [.2, .7], [.15, .9], [.5, .8], [.9, .6]]) { t.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerType: 'mouse', clientX: r.left + r.width * x, clientY: r.top + r.height * y })); for (let i = 0; i < 6; i++) { await new Promise((f) => setTimeout(f, 50)); const m = document.querySelector('.tile.sp-golden .g-mult strong').getBoundingClientRect(); document.querySelectorAll('.fx-bubble.gold').forEach((b) => { const q = b.getBoundingClientRect(); seen++; if (q.left < m.right && q.right > m.left && q.top < m.bottom && q.bottom > m.top) n++; }); } } return [n, seen]; }); env.check(cover[0] === 0 && cover[1] > 10, at + 'the bonus numbers stay off the multiplier ' + cover);
    await g.run(pageGoldSet, { meter: 480 }); await sleep(900); v = await g.run(pageGold); fit = await g.run(pageBossFit); env.check(v.g === '0.60' && v.size > size && !fit.out.length, at + 'it grows with the meter ' + JSON.stringify([v.g, size, v.size, fit.out])); await g.run(pageGoldSet, { meter: 530 }); await sleep(250); if (wide) await goldShot(env, g, saved, 'golden-mid-desktop', 130, 3); await sleep(700);
    await g.run(pageGoldSet, { meter: 798 }); await sleep(200); await g.run(pageGoldClick); v = await g.run(pageGold); env.check(/^×3 GOLDEN/i.test(v.band) && v.flash && v.shake === 1 && v.sparks > 20, at + 'x3: ' + v.band); if (wide) await fxShot(env, g, saved, 'golden-x3-desktop', 220); await sleep(1900);
    v = await g.run(pageGold); fit = await g.run(pageBossFit); env.check(/★ GOLDEN MAXED/i.test(v.text) && /×3 /.test(v.text) && /CLICK TO SPEED UP/i.test(v.text) && v.anim === 'gold-shine 1s' && !fit.out.length, at + v.text + JSON.stringify(fit.out)); const before = v.progress; await g.run(pageGoldClick); v = await g.run(pageGold); env.check(v.progress > before && v.hits.some((x) => /min$/.test(x)) && !v.sparks, at + 'then a click is a normal Follow Up ' + v.hits);
    if (wide) { // automatic hits
      await g.run(pageGoldSet, { meter: 100 }); await g.run(() => { const s = window.idlePMState; s.tree.levels[window.IdlePM.abilities.AUTOS.find((a) => a.stage === 'ce').node] = 1; }); await sleep(1000); await g.waitFor(() => document.querySelector('.fx-bubble.auto.gold'), [], 12000, 'an automatic hit');
      const a = await g.run(() => { const c = getComputedStyle(document.querySelector('.fx-bubble.auto.gold')); return [c.fontSize, c.color, document.querySelectorAll('.sfx-spark').length, document.querySelector('.tile.sp-golden').getAnimations().filter((x) => !x.animationName).length]; }); env.check(a.join() === '16px,rgb(183, 155, 255),0,0', 'an automatic hit is small and violet, nothing else moves ' + a.join()); await g.run(() => { const s = window.idlePMState; delete s.tree.levels[window.IdlePM.abilities.AUTOS.find((a) => a.stage === 'ce').node]; }); }
    // In a queue, running and paused (with its grip).
    const slots = await g.run(() => { const s = window.idlePMState, j = s.jobs.find((x) => x.special === 'golden'); const n = s.config.stages[0].slots; s.config.stages[0].slots = 0; j.cur.active = false; return n; }); await sleep(300);
    const card = () => g.run(() => { const e = document.querySelector('#col-ce .qtile.sp-golden'); return e ? e.innerText.replace(/\s+/g, ' ') : ''; }); let c = await card(); fit = await g.run(pageBossFit); if (c) env.check(/^★ GOLDEN ×[\d.]+ · \+\d+( est)? bonus #\d+ /i.test(c) && !fit.out.length, at + 'waiting in the queue: ' + c + JSON.stringify(fit.out)); else env.note(at + 'its card is in the pile');
    await g.click('pause'); await sleep(250); c = await card(); fit = await g.run(pageBossFit); if (c) env.check(!fit.out.length, at + 'and with its grip ' + JSON.stringify(fit.out)); if (wide && c) await abShot(env, g, saved, 'golden-queue-desktop'); await g.click('pause'); await g.run((n) => { const s = window.idlePMState; s.config.stages[0].slots = n; s.jobs.find((x) => x.special === 'golden').cur.active = true; }, slots); await sleep(200);
    // Cleared: the stamp.
    await g.run(pageGoldSet, { meter: 480 }); await goldTo(g, 'cleared'); await g.waitFor(() => document.querySelector('[data-test="gold-stamp"]'), [], 4000, 'the gold stamp'); v = await g.run(pageGold); const paid = await g.run(() => window.idlePMState.special.pay.find((p) => p.kind === 'golden').amount); env.check(v.stamp.replace(/,/g, '') === '×2.4 GOLDEN +' + paid + ' bonus passings', at + 'the stamp: ' + v.stamp); if (wide) await fxShot(env, g, saved, 'golden-stamp-desktop', 330);
  }
  if (saved.length) env.note('screenshots: ' + saved.join(', '));
}
flows['golden-look'] = async function (env) { await goldenLook(env, [[1440, 900]]); };
flows['golden-look'].timeout = 200000;
flows['golden-narrow'] = async function (env) {
  await goldenLook(env, [[1101, 900]]); const saved = [];
  // With an Escalation: both clear together, the stamps play one after the other, each in full.
  let g = await env.game(); await bossStart(g, 1440, 900); await sleep(2000); await g.run(pageMakeGold); await sleep(200); let fit = await g.run(pageBossFit), a = await g.run(() => [document.querySelector('.tile.sp-escalation').offsetHeight, document.querySelector('.tile.sp-golden').offsetHeight]); env.check(!fit.out.length && a[1] <= a[0] + 2, 'the two tiles side by side in height ' + a);
  await bossTo(g, 'activation'); await goldTo(g, 'activation'); const seen = []; const step = () => g.run(() => { const s = window.idlePMState; s.jobs.filter((x) => x.special && x.stage === 'activation').forEach((j) => { if (j.hp) j.hp.activation.left = 0; j.h.forEach((u) => { if (u.active) u.progress = u.work; }); }); const e = document.querySelector('.sfx-stamp'); return e ? e.dataset.test + '@' + document.querySelectorAll('.sfx-stamp').length + '@' + e.getAnimations()[0].currentTime : ''; });
  for (let i = 0; i < 160; i++) { const x = await step(); if (x) { const [k, n, t] = x.split('@'); if (!seen.length || seen[seen.length - 1].k !== k) seen.push({ k, n: 0, t: 0 }); const l = seen[seen.length - 1]; l.n = Math.max(l.n, +n); l.t = Math.max(l.t, +t); } await sleep(50); }
  env.check(seen.length === 2 && seen.every((x) => x.n === 1 && x.t > 2300), 'two stamps, one after the other, each in full ' + JSON.stringify(seen));
  // Both bands stand still for about a second.
  const hold = await g.run(() => { const layer = document.createElement('div'); document.body.append(layer); const F = window.IdlePM.specialfx.create(layer, document.querySelector('#board'), () => false, () => false); return [false, true].map((gold) => { F.band('X', 'y', gold); const a = layer.lastChild.getAnimations()[0]; a.pause(); let n = 0, whole = 0; for (let t = 0; t <= 1750; t += 10) { a.currentTime = t; const m = new DOMMatrix(getComputedStyle(layer.lastChild).transform); if (Math.abs(m.e) < .5) { n += 10; } } layer.lastChild.remove(); return n; }); });
  env.check(hold.every((x) => x >= 950 && x <= 1300), 'both bands stand still for about a second ' + hold);
  // Reduced motion.
  g = await env.game(); await specialStart(g, 'golden', 1440, 900); await g.run(pageReducedMotion, true); await g.run(pageGoldSet, { long: true, meter: 797 }); await sleep(1200); await g.run(pageGoldClick); let v = await g.run(pageGold); env.check(/^none/.test(v.anim) && !v.sparks && !v.moving && v.hits.length === 1 && /calm/.test(v.cls), 'reduced motion: no shine, sparks or jolt; the number stays ' + JSON.stringify([v.anim, v.sparks, v.moving, v.hits]));
  await g.run(pageGoldClick); await sleep(120); v = await g.run(pageGold); const still = await g.run(() => document.querySelector('[data-test="gold-band"]').getAnimations()[0].effect.getKeyframes().every((k, i, a) => k.transform === a[0].transform)); env.check(v.band && still && !v.shake && !v.flash && !v.sparks, 'the band only fades'); await fxShot(env, g, saved, 'golden-reduced-motion-desktop', 600);
  if (saved.length) env.note('screenshots: ' + saved.join(', '));
};
flows['golden-narrow'].timeout = 200000;
async function goldenPhone(env, sizes) {
  const saved = [];
  for (const [w, h] of sizes) {
    const at = 'phone ' + w + ': ', shot = w === 390; let g = await env.touchGame(); await specialStart(g, 'golden', w, h, true); await g.run(pageGoldSet, { long: true }); await sleep(1200); let v = await g.run(pageGold), fit = await g.run(pageBossFit);
    const whole = () => g.run(() => { const t = document.querySelector('.tile.sp-golden'); t.scrollIntoView({ block: 'nearest' }); const r = t.getBoundingClientRect(), c = document.querySelector('.col.on .trough').getBoundingClientRect(); return Math.round(c.height - r.height - 6); });
    env.check(!fit.out.length && fit.page <= 0 && v.mark === 'ce' && await whole() >= 0, at + 'every word whole, the tab marked: ' + v.text + JSON.stringify(fit)); if (shot) await abShot(env, g, saved, 'golden-start-390'); if (w === 320) await abShot(env, g, saved, 'golden-320');
    const fl = await g.run(() => { const a = document.querySelector('#sttab-ce .stab-n'), b = document.querySelector('#sttab-design .stab-n'), box = (e) => { const x = document.createRange(); x.selectNodeContents(e); const q = Array.from(x.getClientRects()).filter((r) => r.width); return [Math.min(...q.map((r) => r.left)), Math.max(...q.map((r) => r.right))]; }; return { a: a.innerText.trim().toUpperCase(), b: b.textContent, gap: Math.round(box(b)[0] - box(a)[1]), say: document.querySelector('#sttab-ce').getAttribute('aria-label') }; });
    env.check(fl.a === (w === 320 ? 'FULL' : '3/3 FULL') && fl.b === 'BOTTLENECK' && fl.gap >= 3 && /3 of 3 slots in use/.test(fl.say), at + 'a full milestone beside the bottleneck ' + JSON.stringify(fl));
    const nb = await g.run(() => { const s = document.querySelector('#sttab-ce .gold-mark svg').getBoundingClientRect(), t = document.querySelector('#sttab-design'), b = t.querySelector('.badge').getBoundingClientRect(), k = t.querySelector('.neck-ring'), n = document.querySelector('#sttab-ce .stab-n').getBoundingClientRect(), R = (k ? k.getBoundingClientRect() : b), cx = R.left + R.width / 2, cy = R.top + R.height / 2; // the star's points, from its box
      const pts = [[10, 1], [19, 7.6], [15.6, 18.2], [10, 14.9], [4.4, 18.2], [1, 7.6]].map(([x, y]) => [s.left + x * s.width / 20, s.top + y * s.height / 20]); return { neck: !!k, gap: Math.round(Math.min(...pts.map(([x, y]) => Math.hypot(x - cx, y - cy) - R.width / 2)) * 10) / 10, label: Math.round((n.top - s.bottom) * 10) / 10 }; });
    env.check(nb.neck && nb.gap >= 0 && nb.label >= -1, at + 'the star clears the next tab\'s bottleneck ring and its own count ' + JSON.stringify(nb));
    const tap = async () => { const p = await g.run(() => { const r = document.querySelector('.tile.sp-golden').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await g.page.tap(...p); }; await tap(); await tap(); v = await g.run(pageGold); env.check(v.meter === 6, at + 'two taps, 6 on the meter');
    await g.run(pageGoldSet, { meter: 530 }); await sleep(900); fit = await g.run(pageBossFit); env.check(!fit.out.length, at + 'mid-way ' + JSON.stringify(fit.out)); if (shot) { await goldShot(env, g, saved, 'golden-mid-390', 130, 3); await sleep(700); }
    await g.run(pageGoldSet, { meter: 798 }); await sleep(200); await tap(); await sleep(60); const b = await g.run(() => { const e = document.querySelector('[data-test="gold-band"] small'), x = document.createRange(); x.selectNodeContents(e); const a = e.parentNode.getAnimations()[0]; a.pause(); a.currentTime = 200; const r = x.getBoundingClientRect(); a.play(); return [Math.round(r.left), Math.round(innerWidth - r.right)]; }); v = await g.run(pageGold); env.check(b[0] >= 0 && b[1] >= 0 && v.page <= 0, at + 'the band\'s words are whole on the screen ' + b); if (shot) await fxShot(env, g, saved, 'golden-x3-390', 220); await sleep(1900); fit = await g.run(pageBossFit); v = await g.run(pageGold); env.check(!fit.out.length && /MAXED/i.test(v.text) && /CLICK TO SPEED UP/i.test(v.text) && await whole() >= 0, at + v.text + JSON.stringify(fit.out));
    // It moves on: the board stays; its stamp is whole.
    await goldTo(g, 'design'); v = await g.run(pageGold); env.check(v.stage === 'design' && v.tab === 'ce' && v.mark === 'design', at + 'the board does not follow it, the star does ' + [v.tab, v.mark]);
    await goldTo(g, 'cleared'); await g.waitFor(() => document.querySelector('[data-test="gold-stamp"]'), [], 4000, 'the gold stamp'); const st = await g.run(() => { const e = document.querySelector('[data-test="gold-stamp"]'), a = e.getAnimations()[0]; a.pause(); a.currentTime = 400; const r = e.getBoundingClientRect(); a.play(); return [Math.round(r.left), Math.round(innerWidth - r.right)]; }); env.check(st[0] >= 0 && st[1] >= 0, at + 'the stamp is whole ' + st); if (shot) await fxShot(env, g, saved, 'golden-stamp-390', 330);
    // Both on one tab: diamond, star, note number and count apart.
    g = await env.touchGame(); await bossStart(g, w, h, true, {}); await sleep(2200); await g.run(pageMakeGold); await sleep(250); fit = await g.run(pageBossFit); v = await g.run(pageGold);
    const m = await g.run(() => { const t = document.querySelector('#sttab-ce'), box = (q) => { const e = t.querySelector(q), r = e && e.getBoundingClientRect(); return r && { l: r.left, r: r.right, t: r.top, b: r.bottom }; }, d = box('.boss-mark'), s = box('.gold-mark'), p = box('.pin'), n = t.querySelector('.stab-n').getBoundingClientRect(), nx = document.querySelector('#sttab-design .badge').getBoundingClientRect(), apart = (a, b) => !a || !b || a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t; const e = t.querySelector('.gold-mark'); e.style.pointerEvents = 'auto'; const top = !!e.contains(document.elementFromPoint((s.l + s.r) / 2, (s.t + s.b) / 2)); e.style.pointerEvents = '';
      return { ok: apart(d, s) && apart(d, p) && apart(s, p) && s.b <= n.top + 1 && d.b <= n.top + 1 && s.r <= nx.left + 1 && d.l >= 0, top, pin: !!p, s, d, n: n.top, nx: nx.left, label: t.getAttribute('aria-label') }; });
    env.check(m.ok && m.top && m.pin && /Escalation here, Golden Job here/.test(m.label) && !fit.out.length && v.page <= 0, at + 'both marks and the note number on one tab, apart ' + JSON.stringify(m)); if (shot || w === 320) await abShot(env, g, saved, 'both-markers-' + w);
  }
  if (saved.length) env.note('screenshots: ' + saved.join(', '));
}
flows['phone-golden'] = async function (env) { await goldenPhone(env, [[390, 844], [375, 667]]); };
flows['phone-golden'].timeout = 200000;
flows['phone-golden-2'] = async function (env) { await goldenPhone(env, [[320, 640], [412, 915]]); };
flows['phone-golden-2'].timeout = 200000;

// ---------- the Rework's look, movement and effects (Build 19 step 5) ----------
const pageRw = () => { const s = window.idlePMState, el = document.querySelector('#rework'), v = window.IdlePM.engine.reworkView(s), q = (k) => el.querySelector(k), up = !el.hidden, box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  const parts = up ? ['.rw-sheet', '.rw-skull', '.rw-hand', '.rw-hand.r'].map((k) => box(q(k))) : [], o = up ? { l: Math.min(...parts.map((p) => p.l)), t: Math.min(...parts.map((p) => p.t)), r: Math.max(...parts.map((p) => p.r)), b: Math.max(...parts.map((p) => p.b)) } : null;
  const no = Array.from(document.querySelectorAll('#hud > *, #stage-tabs .stab, .col-head, #dock, #dock button, #perks .pcard, #perks .chip, #perks .mcard, #titleblock, #h-msg')).filter((e) => { const x = box(e); return up && x.r > x.l && x.b > x.t && x.l < o.r - 1 && x.r > o.l + 1 && x.t < o.b - 1 && x.b > o.t + 1; }).map((e) => e.id || e.className);
  const fx = (k) => document.querySelectorAll(k).length, stamp = document.querySelector('.sfx-stamp'), sr = up && box(q('.rw-sheet'));
  return { up, v, body: o, over: no, off: up ? !(o.l >= 0 && o.t >= 0 && o.r <= innerWidth && o.b <= innerHeight) : false, x: up ? (sr.l + sr.r) / 2 : 0, y: up ? (sr.t + sr.b) / 2 : 0, sheet: sr, cls: el.className, text: up ? el.innerText.replace(/\s+/g, ' ') : '', gone: up ? el.querySelectorAll('.rw-bones .x').length : 0, all: up ? el.querySelectorAll('.rw-bones i').length : 0,
    eye: up ? getComputedStyle(q('.eye')).fill : '', bar: up ? getComputedStyle(q('.rw-clock i')).backgroundColor : '', sec: up ? getComputedStyle(q('.rw-sec')).color : '', jaw: up ? getComputedStyle(q('.jaw')).animationName + ' ' + getComputedStyle(q('.jaw')).animationDuration + ' ' + getComputedStyle(q('.jaw')).animationPlayState : '', rise: up ? el.getAnimations({ subtree: true }).filter((a) => a.id === 'rw-rise').length : 0, jolt: up ? q('.rw-body').getAnimations().filter((a) => a.id !== 'rw-rise').length : 0,
    bones: fx('.sfx-bone'), sparks: fx('.sfx-spark'), crack: fx('.sfx-crack'), sink: fx('.sfx-sink'), bubbles: fx('.fx-bubble'), stamp: stamp ? stamp.innerText.replace(/\s+/g, ' ') : '', kind: stamp ? stamp.dataset.test : '', left: s.special.rework ? s.special.rework.leftMs : 0, focus: document.activeElement === el, msg: document.querySelector('[data-test="hud-message"]').textContent, sr: document.querySelector('#queue-status').textContent, scroll: document.documentElement.scrollWidth - innerWidth }; };
// Another Rework at once (the same Job): from its first moment, or already up.
const pageRwAgain = () => { const s = window.idlePMState; s.special.rework = null; s.jobs.forEach((j) => { delete j.roseYear; }); s.simMs = Math.min(s.simMs, .3 * window.IdlePM.engine.weekMs(s)); s.special.today.reworkAt = s.simMs + 320 * s.timeSpeed; };
// Its way for ms milliseconds, a look every frame: how far out of place or over something it ever was, and how it went.
const pageRwWatch = async (ms) => { const el = document.querySelector('#rework'), out = [], pts = [], end = performance.now() + ms; const place = () => el.style.transform.match(/translate\(([-\d.]+)px, ?([-\d.]+)px/).slice(1).map(Number); await new Promise((done) => { const f = (t) => { if (el.hidden) return done(); const r = window.__rw(); if (r.off || r.over.length) out.push([r.over.join(), JSON.stringify(r.body)]); pts.push([t, ...place()]); if (performance.now() < end) requestAnimationFrame(f); else done(); }; requestAnimationFrame(f); });
  let far = 0, best = 0; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]), dt = pts[i][0] - pts[i - 1][0]; far += d; if (dt > 0) best = Math.max(best, d / dt * 1000); } return { out: out.slice(0, 2), bad: out.length, n: pts.length, far: Math.round(far), speed: Math.round(far / (pts[pts.length - 1][0] - pts[0][0]) * 1000), w: Math.round(Math.max(...pts.map((p) => p[1])) - Math.min(...pts.map((p) => p[1]))), h: Math.round(Math.max(...pts.map((p) => p[2])) - Math.min(...pts.map((p) => p[2]))) }; };
const rwTools = (g) => g.run('window.__rw = ' + pageRw.toString());
// A picture of the Rework and the effects at one moment: a still copy of both is held while it is taken.
async function rwShot(env, g, saved, name, ms) {
  if (!env.shots) return;
  await g.run((ms) => { const c = document.createElement('div'); c.id = 'fx-still'; c.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:31;overflow:hidden';
    const a = document.querySelector('#rework-area'), l = document.querySelector('#fx-layer'), k = a.cloneNode(true), was = [a.querySelector('.rework'), a.querySelector('.rw-body')], now = [k.querySelector('.rework'), k.querySelector('.rw-body')]; was.forEach((e, i) => { if (!e) return; e.getAnimations().forEach((x) => { x.pause(); x.currentTime = Math.min(ms, x.effect.getTiming().duration * .9); }); const cs = getComputedStyle(e); now[i].style.transform = cs.transform; now[i].style.clipPath = cs.clipPath; }); k.style.zIndex = 'auto'; k.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id')); c.append(k);
    const f = l.cloneNode(false); f.removeAttribute('id'); f.style.cssText = 'position:absolute;inset:0'; Array.from(l.children).forEach((e) => { e.getAnimations().forEach((x) => { x.pause(); x.currentTime = Math.min(e.classList.contains('sfx-spark') ? 60 : ms, x.effect.getTiming().duration * .9); }); const cs = getComputedStyle(e), n = e.cloneNode(true); n.style.transform = cs.transform; n.style.opacity = cs.opacity; f.append(n); const b = e.querySelector('.rw-body'); if (b) { b.getAnimations().forEach((x) => { x.pause(); x.currentTime = ms; }); n.querySelector('.rw-body').style.transform = getComputedStyle(b).transform; } }); c.append(f);
    a.style.visibility = l.style.visibility = 'hidden'; document.body.append(c); }, ms);
  await abShot(env, g, saved, name); await g.run(() => { document.querySelector('#fx-still').remove(); document.querySelector('#rework-area').style.visibility = document.querySelector('#fx-layer').style.visibility = ''; document.getAnimations().forEach((a) => { if (a.playState === 'paused') a.play(); }); });
}
// Hits it where it is, n times, each at a fresh look, waiting out the dashes.
async function rwHit(g, n, phone) { for (let i = 0; i < n; i++) { const p = await g.run(() => { const r = window.__rw(); return [r.x, r.y, r.v && r.v.hits]; }); if (p[2] === null || p[2] === undefined) return; if (phone) await g.page.tap(p[0], p[1]); else await g.page.click(p[0], p[1]); if ((p[2] + 1) % 4 === 0) await sleep(420); } }
const rwUp = async (g) => { await g.run(pageRwAgain); await g.waitFor(() => window.idlePMState.special.rework && !document.querySelector('#rework').hidden, [], 6000, 'a Rework rises'); };
async function reworkLook(env, sizes, phone) {
  const saved = [];
  for (const [w, h] of sizes) {
    const at = (phone ? 'phone ' : '') + w + 'x' + h + ': ', main = w === (phone ? 390 : 1440), sfx = phone ? '-' + w : '-desktop', shot = main || (phone && w === 320), g = phone ? await env.touchGame() : await env.game(); await specialStart(g, 'rework', w, h, phone); await rwTools(g);
    let v = await g.run(pageRw), fit = await g.run(pageSpecialFit);
    env.check(/^REWORK \d+s JOB-\d+ [\d,]+ .+ 20 BONES LEFT$/i.test(v.text) && v.all === 20 && !v.gone && !fit.out.length && fit.page <= 0, at + 'every word whole: ' + v.text + JSON.stringify(fit)); env.check(!v.focus && v.sheet.r - v.sheet.l > 150, at + 'it does not take the focus');
    // It goes its way: inside its area, over nothing, at its speed.
    let m = await g.run(pageRwWatch, 1500); env.check(!m.bad && m.n > 20 && m.w > 12 && m.speed > 60 && m.speed <= (phone ? 170 : 270) * 1.06, at + 'it drifts, whole on the board and over nothing: ' + JSON.stringify(m)); if (v.cls.includes('short')) env.note(at + 'small skull, room ' + m.w + 'x' + m.h);
    // From its first moment: the crack, the climb, a hit counts; no drift until it is up.
    await rwUp(g); v = await g.run(pageRw); env.check(v.rise === 2 && v.crack === 1 && v.v.rising, at + 'it climbs out of a crack ' + JSON.stringify([v.rise, v.crack, v.v]));
    env.check(phone ? /Rework: Job-\d+ rises\. 20 hits in 20 seconds \(R key\)\./.test(v.sr) : /\(R key\)/.test(v.msg), at + 'announced with its key: ' + (phone ? v.sr : v.msg)); if (shot && w !== 320) await rwShot(env, g, saved, 'rework-rising' + sfx, 330);
    await rwUp(g); await g.page.type('r'); v = await g.run(pageRw); env.check(v.v.left === 19, at + 'hit while it rises ' + JSON.stringify(v.v)); await sleep(900);
    // Hits: a bone off, bones and sparks, a jolt, no number; the 4th sends it off, out of reach on its way.
    await rwHit(g, 2, phone); v = await g.run(pageRw); env.check(v.v.left === 17 && v.gone === 3 && /17 BONES LEFT/.test(v.text) && v.bones >= 1 && v.sparks >= 4 && !v.bubbles, at + 'a hit knocks a bone off: ' + JSON.stringify([v.v.left, v.gone, v.bones, v.sparks, v.bubbles]));
    const dash = await g.run(async () => { const el = document.querySelector('#rework'), hit = () => { const r = window.__rw(); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.x, clientY: r.y })); }, key = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', bubbles: true, cancelable: true })); const a = window.__rw(); hit(); const jolt = window.__rw().jolt, t = performance.now(); hit(); key(); hit(); const mid = window.__rw().v.left; let end = null, hold = 0; while (performance.now() - t < 700) { await new Promise((f) => requestAnimationFrame(f)); if (end === null) { key(); if (window.__rw().v.left < mid) end = performance.now() - t; } } const b = window.__rw(); return { mid, end: Math.round(end), left: b.v.left, jolt, far: Math.round(Math.hypot(b.x - a.x, b.y - a.y)) }; });
    env.check(dash.mid === 16 && dash.end >= 260 /* less one slow frame */ && dash.end < 600 && dash.jolt >= 1, at + 'after the 4th hit it dashes, and nothing hits it for 0.32 s: ' + JSON.stringify(dash));
    // 14 px around it count; further out the press is the board's.
    const near = await g.run(() => { const r = document.querySelector('.rw-sheet'), el = document.querySelector('#rework'), w = r.offsetWidth, h = r.offsetHeight, m = new DOMMatrix(getComputedStyle(el).transform), at = (x, y) => { const c = Math.cos(-3 * Math.PI / 180), n = Math.sin(-3 * Math.PI / 180), dx = x - w / 2, dy = y - h / 2, bx = parseFloat(el.style.transform.match(/translate\(([-\d.]+)px/)[1]) + w / 2, by = parseFloat(el.style.transform.match(/, ?([-\d.]+)px\)/)[1]) + h / 2; const e = document.elementFromPoint(bx + dx * c - dy * n, by + dx * n + dy * c); return !!e && !!e.closest('#rework'); }; return [[-11, 20], [w + 11, 20], [w - 20, -11], [-22, 20], [w + 22, 20]].map(([x, y]) => at(x, y)); }); env.check(near.join() === 'true,true,true,false,false', at + 'a press up to 14 px beside it counts, not further ' + near);
    if (shot) { const n = (await g.run(pageRw)).v.left; for (let i = 0; i < 3; i++) await g.run(() => { const r = window.__rw(); document.querySelector('#rework').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.x - 40 + Math.random() * 80, clientY: r.y - 20 })); }); await rwShot(env, g, saved, phone && w === 320 ? 'rework-320' : 'rework-mid-fight' + sfx, 300); }
    // Paused, or under a popup or the perk sheet: everything stands still, and goes on after it.
    const frozen = async (what) => { await sleep(120); const a = await g.run(pageRw), pa = await g.run(() => document.querySelector('#rework').style.transform); await sleep(500); const b = await g.run(pageRw), pb = await g.run(() => document.querySelector('#rework').style.transform); env.check(pa === pb && a.left === b.left && /paused$/.test(b.jaw) && b.up, at + what + ': it and its clock stand still ' + JSON.stringify([a.left, b.left, b.jaw])); };
    const press = (k) => phone ? g.tap(k) : g.click(k);
    await rwUp(g); await sleep(200); await press('pause'); await frozen('paused while it rises'); await press('pause'); await sleep(800);
    await press('menu-button'); await frozen('under the Menu'); await g.page.key('Escape'); await g.waitNoScreen(); await sleep(250);
    if (phone) { await g.run(() => document.querySelector('#h-perks').click()); await sleep(200); const sim = await g.run(() => window.idlePMState.simMs); await frozen('under the perk sheet'); env.check(await g.run(() => window.idlePMState.simMs) > sim, at + 'while the week runs on'); await g.run(() => document.querySelector('[data-perks-close]').click()); await sleep(200); }
    m = await g.run(pageRwWatch, 500); env.check(m.far > 15 && !m.bad, at + 'and then it goes on ' + JSON.stringify(m));
    // The last 6 seconds.
    v = await g.run(pageRw); env.check(v.eye === 'rgb(183, 155, 255)' && / 0\.7s running$/.test(v.jaw) && !/late/.test(v.cls), at + 'violet eyes first'); await g.run(() => { window.idlePMState.special.rework.leftMs = 5600; }); await sleep(300); v = await g.run(pageRw);
    env.check(v.eye === 'rgb(255, 77, 109)' && v.bar === 'rgb(255, 77, 109)' && v.sec === 'rgb(255, 154, 174)' && / 0\.25s running$/.test(v.jaw), at + 'the last 6 seconds in red, a faster jaw ' + JSON.stringify([v.eye, v.bar, v.sec, v.jaw])); if (main) await rwShot(env, g, saved, 'rework-last-seconds' + sfx, 100);
    // Kept: it bursts into bones; the stamp.
    await rwUp(g); await sleep(700); await g.run(() => { window.idlePMState.special.rework.hits = 18; }); await sleep(250); await rwHit(g, 1, phone); await g.page.type('r'); await sleep(60); v = await g.run(pageRw); env.check(!v.up && v.bones > 15 && /^LAID TO REST [\d,]+ passings kept$/.test(v.stamp), at + 'it bursts into bones: ' + v.bones + ', ' + v.stamp);
    const inScreen = () => g.run(() => { const e = document.querySelector('.sfx-stamp'), a = e.getAnimations()[0]; a.pause(); a.currentTime = 500; const r = e.getBoundingClientRect(); a.play(); return [Math.round(r.left), Math.round(innerWidth - r.right)]; }); let st = await inScreen(); env.check(st[0] >= 0 && st[1] >= 0, at + 'the stamp is whole ' + st); if (main) await rwShot(env, g, saved, 'rework-laid-to-rest' + sfx, 330); await sleep(2600);
    // Missed: back into a crack; its stamp waits for a popup.
    const miss = async () => { await rwUp(g); await sleep(1100); return g.run(async () => { window.idlePMState.special.rework.leftMs = 60; while (!document.querySelector('#rework').hidden) await new Promise((f) => setTimeout(f, 10)); await new Promise((f) => setTimeout(f, 30)); return window.__rw(); }); }; if (main) { await miss(); await rwShot(env, g, saved, 'rework-got-away' + sfx, 230); await sleep(2700); }
    v = await miss(); env.check(v.sink === 1 && v.crack === 1 && !v.stamp, at + 'it drops back into a crack, with no stamp yet'); const gap = await g.run(async () => { const t = performance.now(); let clear = false; while (!document.querySelector('.sfx-stamp') && performance.now() - t < 2000) { clear = !document.querySelector('.sfx-sink'); await new Promise((f) => requestAnimationFrame(f)); } const ms = Math.round(performance.now() - t); for (let i = 0; i < 6 && !clear; i++) { clear = !document.querySelector('.sfx-sink'); await new Promise((f) => requestAnimationFrame(f)); } return { ms, clear }; }); v = await g.run(pageRw); env.check(gap.clear && gap.ms > 300 && gap.ms < 1000 && !v.sink && /^IT GOT AWAY −[\d,]+ passings · rises next month$/.test(v.stamp), at + 'the stamp lands once it is gone: ' + JSON.stringify(gap) + v.stamp); st = await inScreen(); env.check(st[0] >= 0 && st[1] >= 0, at + 'its stamp is whole ' + st);
    await press('menu-button'); await sleep(300); env.check(!(await g.run(pageRw)).stamp, at + 'a popup hides the stamp'); await g.page.key('Escape'); await g.waitNoScreen(); await sleep(250); env.check((await g.run(pageRw)).kind === 'rework-missed', at + 'and it starts again after it');
    // The Job that comes back.
    await g.run(() => { const s = window.idlePMState, l = s.jobs.filter((x) => x.stage === 'ce'); l.forEach((j) => { j.returned = true; }); }); await sleep(400); const ret = await g.run(() => { const e = Array.from(document.querySelectorAll('[data-test="returned"]')).find((x) => x.offsetParent), b = e && e.querySelector('.ret-bone').getBoundingClientRect(), t = e && e.closest('.job, .qtile').getBoundingClientRect(); return e && { text: e.textContent, w: b.width, in: b.left >= t.left && e.getBoundingClientRect().right <= t.right }; }); env.check(ret && ret.text === 'returned' && ret.w > 4 && ret.in, at + 'a bone beside "returned" ' + JSON.stringify(ret)); if (main) { await sleep(2400); await abShot(env, g, saved, 'rework-returned' + sfx); }
  }
  if (saved.length) env.note('screenshots: ' + saved.join(', '));
}
flows['rework-look'] = async function (env) { await reworkLook(env, [[1440, 900]], false); };
flows['rework-look'].timeout = 200000;
flows['rework-sizes'] = async function (env) {
  const saved = [];
  // Every window it may meet: whole, over nothing, and with the page scrolled or the window changed under it.
  let g = await env.game(); await specialStart(g, 'rework', 1366, 768); await rwTools(g);
  for (const [w, h] of [[1366, 768], [1280, 720], [1101, 900], [1920, 1080], [1024, 768], [800, 900]]) {
    await g.page.viewport(w, h); await sleep(300); await g.run(pageRwAgain); await sleep(900); const m = await g.run(pageRwWatch, 1200); env.check(!m.bad && m.w > 60, w + 'x' + h + ': whole on the board, over nothing ' + JSON.stringify(m));
    const y = await g.run(() => { window.scrollTo(0, 160); return window.scrollY; }); await sleep(120); if (y) { const n = await g.run(pageRwWatch, 500); env.check(!n.bad, w + 'x' + h + ': and with the page scrolled ' + JSON.stringify([y, n])); await g.run(() => window.scrollTo(0, 0)); }
  }
  // Another browser tab in front: it waits, the week runs on. And the returned mark in the narrowest columns.
  const hide = (on) => g.run((on) => { if (on) Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); else delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); return [window.idlePMState.special.rework.leftMs, window.idlePMState.simMs]; }, on);
  await g.page.viewport(1101, 900); await rwUp(g); await sleep(800); const h0 = await hide(true); await sleep(900); const h1 = await g.run(() => [window.idlePMState.special.rework.leftMs, window.idlePMState.simMs]), h2 = await hide(false); // h1: still hidden, as the clock runs on from the moment the tab is back
  env.check(h0[0] === h1[0] && h1[1] > h0[1] && h1[0] - h2[0] < 300, 'in another tab its clock stands still while the week runs, and nothing is caught up ' + JSON.stringify([h0, h1, h2]));
  await g.run(() => window.idlePMState.jobs.forEach((j) => { j.returned = true; })); await sleep(400); const ret = await g.run(() => Array.from(document.querySelectorAll('[data-test="returned"]')).filter((e) => e.offsetParent).map((e) => { const t = e.closest('.job, .qtile'), a = e.getBoundingClientRect(), b = t.getBoundingClientRect(), n = Array.from(t.querySelectorAll('.tile-number, .q-pass')).some((x) => { const c = x.getBoundingClientRect(); return c.right > b.right || x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== 'inline' || c.width && c.left < a.right - 1 && c.right > a.left + 1 && c.top < a.bottom - 3 && c.bottom > a.top + 3; }); return a.right <= b.right && a.left >= b.left && !n ? '' : t.innerText.replace(/\s+/g, ' ') + [a.left, a.right, b.left, b.right].map(Math.round); })); await abShot(env, g, saved, 'returned-1101'); env.check(ret.length > 3 && ret.every((x) => !x), '1101x900: "returned", its bone and the passings whole on every tile ' + ret.filter(Boolean).join(' | '));
  // Reduced motion: in place, still, 20 hits, nothing flies; the stamps fade.
  // (The first one rose with motion: its crack has to be gone, or it is taken for this one's.)
  g = await env.game(); await specialStart(g, 'rework', 1440, 900); await rwTools(g); await g.run(pageReducedMotion, true); await g.waitFor(() => !document.querySelector('[data-test="rework-crack"]'), [], 5000, 'the first one\'s crack is gone'); await rwUp(g); let v = await g.run(pageRw); env.check(!v.rise && !v.crack && !v.sparks && /^none/.test(v.jaw), 'reduced motion: it is simply there ' + JSON.stringify([v.rise, v.crack, v.jaw]));
  let m = await g.run(pageRwWatch, 700); env.check(m.far === 0, 'and stays still'); for (let i = 0; i < 5; i++) await g.page.type('r'); await g.page.click(v.x, v.y); v = await g.run(pageRw); env.check(v.v.left === 14 && !v.bones && !v.sparks && !v.jolt, 'hits count, no dash, nothing flies ' + JSON.stringify([v.v.left, v.bones, v.sparks, v.jolt])); await rwShot(env, g, saved, 'rework-reduced-motion-desktop', 100);
  for (let i = 0; i < 14; i++) await g.page.type('r'); await sleep(80); v = await g.run(pageRw); const fades = await g.run(() => document.querySelector('.sfx-stamp').getAnimations()[0].effect.getKeyframes().every((k, i, a) => k.transform === a[0].transform)); env.check(!v.up && !v.bones && fades && v.kind === 'rework-kept', '20 hits; the stamp only fades');
  if (saved.length) env.note('screenshots: ' + saved.join(', '));
};
flows['rework-sizes'].timeout = 200000;
flows['phone-rework'] = async function (env) { await reworkLook(env, [[390, 844], [375, 667]], true); };
flows['phone-rework'].timeout = 240000;
flows['phone-rework-2'] = async function (env) { await reworkLook(env, [[320, 640], [412, 915]], true); };
flows['phone-rework-2'].timeout = 240000;

// ---------- a whole year with Special Jobs on (opt-in: 19.0 step 6) ----------
// A scripted player clicks the Special Jobs 8 times a second and lets every third Rework go; weeks last 11 seconds. Looks for
// console errors, weeks that stick, effects left behind, and page size, memory or frame time that keep growing.
const pageYearPlayer = () => { const w = window.__year = { hits: 0, frames: [], weeks: [], seen: 0, fxMin: 99, born: new Map(), oldest: [0, ''] }; let last = 0, n = 0;
  const frame = (t) => { if (last) w.frames.push(t - last); last = t; requestAnimationFrame(frame); }; requestAnimationFrame(frame);
  setInterval(() => { const s = window.idlePMState, fx = document.querySelector('#fx-layer').childElementCount; w.fxMin = Math.min(w.fxMin, fx);
    const now = performance.now(), layer = document.querySelector('#fx-layer'); Array.from(layer.children).forEach((e) => { if (!w.born.has(e)) w.born.set(e, now); }); w.born.forEach((t, e) => { if (e.parentNode !== layer) { w.born.delete(e); return; } if (now - t > w.oldest[0]) w.oldest = [Math.round(now - t), String(e.className)]; }); if (!s || s.phase !== 'running' || s.paused) return; n++;
    const rw = document.querySelector('#rework'), press = (e, type) => { const r = e.getBoundingClientRect(), o = { bubbles: true, cancelable: true, button: 0, detail: 1, clientX: r.left + r.width * (.3 + .4 * Math.random()), clientY: r.top + r.height * (.3 + .4 * Math.random()) }; e.dispatchEvent(type === 'click' ? new MouseEvent('click', o) : new PointerEvent('pointerdown', o)); w.hits++; };
    if (!rw.hidden) { if (s.special.count.reworks % 3) press(rw, 'pointerdown'); return; }
    const t = document.querySelector('.col.on .tile.sp-escalation, .tile.sp-escalation') || document.querySelector('.tile.sp-golden'); if (t) press(t, 'pointerdown'); }, 125); // 20.0: a press counts when it lands
};
const pageYearWeek = () => { const w = window.__year, a = w.frames.sort((x, y) => x - y), q = (p) => a.length ? +a[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(1) : 0; const r = { week: window.idlePMState.week, nodes: document.getElementsByTagName('*').length, anims: document.getAnimations().length, fxMin: w.fxMin, heap: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e5) / 10 : null, p50: q(.5), p95: q(.95), long: a.filter((x) => x > 50).length, frames: a.length, save: Math.round(Object.keys(localStorage).reduce((n, k) => n + localStorage.getItem(k).length, 0) / 1024) }; w.frames = []; w.fxMin = 99; return r; };
// Memory of every process this run started, in MB.
function treeMemory() { try { const kids = {}, rss = {}; fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d)).forEach((d) => { try { const st = fs.readFileSync('/proc/' + d + '/stat', 'utf8'), p = st.slice(st.lastIndexOf(')') + 2).split(' '); (kids[p[1]] = kids[p[1]] || []).push(d); rss[d] = +p[21] * 4 / 1024; } catch (e) { /* gone */ } }); let sum = 0; const add = (d) => (kids[d] || []).forEach((k) => { sum += rss[k]; add(k); }); add(String(process.pid)); return Math.round(sum); } catch (e) { return null; } }
async function yearSpecial(env, phone) {
  const g = phone ? await env.touchGame() : await env.game(), weeks = [], press = (k, i) => phone ? g.tap(k, i) : g.click(k, i);
  if (phone) { g.touch = true; await g.page.mobileViewport(390, 844); } else await g.page.viewport(1440, 900);
  await g.goto('seed=' + (phone ? 11 : 4) + '&week=30'); await g.waitScreen('opening'); await g.choose('opening-pick', 0, 'opening-take'); await g.waitNoScreen(); await g.run(pageYearPlayer);
  if (phone) await g.phoneSpeed('fast'); else await g.speed('fast');
  let at = '', since = Date.now(), over = false, moved = 0;
  while (!over) {
    const s = await g.status(), k = await g.run(() => window.idlePMState.week + ':' + window.idlePMState.phase); if (k !== at) { at = k; since = Date.now(); } env.check(Date.now() - since < 75000, 'week ' + k + ' is stuck: ' + JSON.stringify(s));
    if (s.screen === 'issue') { // a covered issue has one card, "Covered by ...", and no Safe
      const c = await g.run(() => Array.from(document.querySelectorAll('[data-test="choices"] > .ocard'), (e) => e.getAttribute('data-test'))), cov = c.join() === 'issue-covered';
      env.check(cov || c.indexOf('issue-safe') >= 0, 'week ' + k + ': the issue can be answered: ' + (c.join() || 'no cards')); if (cov) env.note('covered issue in week ' + k);
      await g.choose(cov ? 'issue-covered' : 'issue-safe', 0, 'issue-confirm');
    } else if (s.screen === 'issue-result') await press('issue-result-continue');
    else if (s.screen === 'draft') await g.choose('draft-pick', 0, 'draft-take');
    else if (s.screen === 'replace') await g.choose('replace-pick', 0, 'replace-confirm');
    else if (s.screen === 'week-ready') { await sleep(150); weeks.push(Object.assign(await g.run(pageYearWeek), { mb: treeMemory() })); await press('report-start'); }
    else if (s.screen === 'recap') { if (await g.run(() => window.idlePMState.runComplete)) over = true; else await press('recap-continue'); }
    else if (s.screen === 'tree') await press('tree-back');
    else if (!s.screen && s.phase === 'ready') await press('main-action');
    else if (!s.screen && phone && ++moved % 40 === 0) await g.run((i) => { const t = document.querySelectorAll('#stage-tabs .stab'); t[i % t.length].click(); }, moved / 40);
    await sleep(120);
  }
  await sleep(3500); const end = await g.run(() => ({ fx: document.querySelector('#fx-layer').childElementCount, still: !!document.querySelector('#rework .rw-body'), count: window.idlePMState.special.count, events: window.__year.hits, months: window.idlePMState.monthResults.length, oldest: window.__year.oldest }));
  env.check(end.months === 12 && end.fx === 0 && !end.still, 'the year closed, no effect left behind ' + JSON.stringify(end)); const c = end.count;
  env.check(c.escalations > 2 && c.golden > 2 && c.reworks > 2 && c.kept > 0 && c.missed > 0 && c.kept + c.missed === c.reworks, 'all three came: ' + JSON.stringify(c)); 
  // Every effect goes by itself (the longest, a stamp, takes 2.6 s). A week of steady clicking on a Golden Job may never be without one, so their ages count, not an empty layer.
  env.check(end.oldest[0] > 0 && end.oldest[0] < 4000, 'no effect ever stayed: the oldest was gone after ' + end.oldest.join(' ms, '));
  const avg = (l, key) => l.reduce((a, w) => a + (w[key] || 0), 0) / l.length, part = (key) => [weeks.slice(4, 14), weeks.slice(18, 28), weeks.slice(-10)].map((l) => +avg(l, key).toFixed(1));
  const sum = {}; ['nodes', 'anims', 'heap', 'mb', 'p50', 'p95', 'long', 'save'].forEach((key) => { sum[key] = part(key); }); env.note('YEAR ' + JSON.stringify({ count: c, hits: end.events, early_middle_late: sum }));
  env.check(sum.nodes[2] < sum.nodes[0] * 1.6 && sum.anims[2] < sum.anims[0] + 25 && sum.p50[2] < sum.p50[0] * 1.3 + 1, 'page size, animations and frame time do not keep growing ' + JSON.stringify(sum));
}
flows['year-special'] = async function (env) { await yearSpecial(env, false); };
flows['year-special'].timeout = 2400000;
flows['phone-year-special'] = async function (env) { await yearSpecial(env, true); };
flows['phone-year-special'].timeout = 2400000;

module.exports = { flows, DEFAULT_ORDER, Game, fxBoard, fxFire, importEndsBackup, pageBoardSeen, fcBackupFile, endsBackupFile };
