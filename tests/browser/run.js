#!/usr/bin/env node
// Idle PM browser suite: real headless Brave (CDP) and headless Firefox (WebDriver BiDi), driven from Node with its
// built-in WebSocket. No packages, no build step, no visible windows. See tests/browser/README.md.
//
//   node tests/browser/run.js                         every flow in Brave and Firefox
//   node tests/browser/run.js --flow=issue,autosave   only these flows
//   node tests/browser/run.js --browser=firefox       only one browser
//   node tests/browser/run.js --screenshots[=prefix]  also save screenshots (default prefix "baseline") to screenshots/
//   node tests/browser/run.js --flow=popup-shots --screenshots=p2   every popup (desktop; phone in Brave) to screenshots/
//   node tests/browser/run.js --flow=phone-shots --screenshots=p3 --browser=brave   the phone (390x844, touch) to screenshots/
//   node tests/browser/run.js --flow=board-shots --screenshots=15.1 --browser=brave   the board's stopwatch and hand hover
//   node tests/browser/run.js --list                  list the flows
'use strict';
const fs = require('fs'), path = require('path');
const { flows, DEFAULT_ORDER } = require('./flows');
const { Game } = require('./flows');
const DRIVERS = { brave: require('./cdp').Browser, firefox: require('./bidi').Browser };

const args = {};
process.argv.slice(2).forEach((a) => { const m = /^--([^=]+)(?:=(.*))?$/.exec(a); if (m) args[m[1]] = m[2] === undefined ? true : m[2]; });
if (args.list) { console.log(DEFAULT_ORDER.concat('screenshots', 'popup-shots', 'phone-shots', 'board-shots', 'draft-fit', 'name-widths', 'year-special', 'phone-year-special').join('\n')); process.exit(0); }

const browsers = args.browser ? String(args.browser).split(',') : ['brave', 'firefox'];
let names = args.flow ? String(args.flow).split(',') : DEFAULT_ORDER.slice();
if (args.screenshots && !args.flow && names.indexOf('screenshots') < 0) names.push('screenshots'); // with --flow, only the flows named
const shotPrefix = typeof args.screenshots === 'string' ? args.screenshots : 'baseline';
const unknown = names.filter((n) => !flows[n]).concat(browsers.filter((b) => !DRIVERS[b]));
if (unknown.length) { console.error('Unknown: ' + unknown.join(', ') + '. Use --list.'); process.exit(2); }
const FLOW_TIMEOUT = Number(args.timeout || 120) * 1000;
// A touch screen's main pointer is coarse. Brave emulates that per page (touch emulation); headless Firefox cannot be told
// at run time, so the touch flows get their own Firefox with these prefs (coarse main pointer, no hover).
const FIREFOX_TOUCH_PREFS = { 'ui.primaryPointerCapabilities': 1, 'ui.allPointerCapabilities': 1 };
// Headless Firefox gives a page no focus; with this pref it does, so the flows about real keys get their own Firefox too.
const FIREFOX_KEY_PREFS = { 'focusmanager.testmode': true };
const FIREFOX_CALM_PREFS = { 'ui.prefersReducedMotion': 1 };

// Per browser, across all flows: the popups checked for no scrolling, how many times, and the card texts that had to fit.
let seen = null;
async function runFlow(browser, name) {
  const contexts = [], pages = [];
  let touchBrowser = null, keyBrowser = null, calmBrowser = null;
  const result = { browser: browser.name, flow: name, status: 'pass', checks: 0, hand: [], notes: [], error: null };
  const env = {
    browser, shotPrefix, shots: !!args.screenshots, scrollChecked: seen.scroll, fitSeen: seen.fit,
    check(cond, msg) { if (!cond) throw new Error(msg); result.checks++; },
    hand(msg) { result.hand.push(msg); },
    note(msg) { result.notes.push(msg); },
    async context() { const c = await browser.newContext(); contexts.push(c); return c; },
    async page(ctx) {
      const p = await (ctx || await env.context()).newPage(); pages.push(p);
      // 17.0: a screenshot waits until no number is counting up (the week report's raw passings, the score panel), so a
      // report never shows a half-counted value. opts.countUp: true takes it mid count-up on purpose. 17.0 step 7: and
      // until no animation or transition that ends is still running (the phone Perks sheet's slide-in, a popup's), so a
      // sheet is never caught half open; looping ones (a pulse that repeats) are not waited for. Up to 4 s each.
      const shoot = p.screenshot.bind(p);
      p.screenshot = async function (file, opts) {
        if (!(opts && opts.countUp)) {
          for (let i = 0; i < 40 && await p.js('!!document.querySelector("[data-counting]")'); i++) await new Promise((r) => setTimeout(r, 100));
        }
        // 17.1: opts.midAnimation takes it while things still move (the start screen's intro, caught mid-unroll).
        if (opts && opts.midAnimation) return shoot(file, opts);
        const moving = '!!(document.getAnimations && document.getAnimations().some((a) => a.playState === "running" && isFinite(a.effect && a.effect.getComputedTiming().endTime)))';
        for (let i = 0; i < 40 && await p.js(moving); i++) await new Promise((r) => setTimeout(r, 100));
        return shoot(file, opts); // opts.clip { x, y, width, height }: only that part of the window
      };
      return p;
    },
    async game() { return new Game(env, await env.page()); },
    // A game on a touch screen (the main pointer is coarse; size it with page.mobileViewport).
    async touchGame() {
      if (browser.name !== 'firefox') return env.game();
      if (!touchBrowser) touchBrowser = await DRIVERS.firefox.launch(FIREFOX_TOUCH_PREFS);
      const c = await touchBrowser.newContext(); contexts.push(c);
      return new Game(env, await env.page(c));
    },
    // A game whose page has the keyboard focus in both browsers.
    async keyGame() {
      if (browser.name !== 'firefox') return env.game();
      if (!keyBrowser) keyBrowser = await DRIVERS.firefox.launch(FIREFOX_KEY_PREFS);
      const c = await keyBrowser.newContext(); contexts.push(c);
      return new Game(env, await env.page(c));
    },
    // A game on a system that asks for low motion: the real media query, for the styles too.
    async calmGame() {
      if (browser.name !== 'firefox') { const g = await env.game(); await g.page.reduceMotion(); return g; }
      if (!calmBrowser) calmBrowser = await DRIVERS.firefox.launch(FIREFOX_CALM_PREFS);
      const c = await calmBrowser.newContext(); contexts.push(c);
      return new Game(env, await env.page(c));
    }
  };
  const t0 = Date.now();
  let timer;
  try {
    await Promise.race([flows[name](env), new Promise((_, rej) => { const ms = flows[name].timeout || FLOW_TIMEOUT; timer = setTimeout(() => rej(new Error('flow timed out after ' + ms / 1000 + ' s')), ms); })]);
    const errors = pages.flatMap((p) => p.errors);
    if (errors.length) throw new Error('console errors: ' + errors.join(' | '));
  } catch (e) {
    result.status = 'fail'; result.error = e.message;
    if (process.env.FAIL_SHOTS) { // what every open page looked like
      const dir = path.resolve(process.env.FAIL_SHOTS); fs.mkdirSync(dir, { recursive: true });
      for (let i = 0; i < pages.length; i++) await Promise.race([pages[i].screenshot(path.join(dir, browser.name + '-' + name + '-' + (i + 1) + '.png'), { midAnimation: true }), new Promise((ok) => setTimeout(ok, 8000))]).catch(() => {});
    }
  } finally {
    clearTimeout(timer);
    for (const c of contexts) await c.close().catch(() => {});
    for (const b of [touchBrowser, keyBrowser, calmBrowser]) if (b) await b.close().catch(() => {});
  }
  result.seconds = (Date.now() - t0) / 1000;
  return result;
}

(async function main() {
  const results = [];
  for (const b of browsers) {
    let browser;
    try { browser = await DRIVERS[b].launch(); } catch (e) {
      console.log('[' + b + '] could not start: ' + e.message);
      names.forEach((n) => results.push({ browser: b, flow: n, status: 'fail', error: 'browser did not start', hand: [], notes: [] }));
      continue;
    }
    console.log('[' + b + '] ' + browser.version);
    seen = { scroll: new Set(), fit: new Set() };
    for (const n of names) {
      const r = await runFlow(browser, n);
      results.push(r);
      const tag = r.status === 'fail' ? 'FAIL' : r.hand.length ? 'PASS*' : 'PASS';
      console.log('  ' + tag.padEnd(6) + n.padEnd(13) + (r.seconds.toFixed(1) + ' s').padStart(8) + '  ' + (r.checks + ' checks') +
        (r.error ? '\n         ' + r.error : '') + r.notes.map((x) => '\n         note: ' + x).join('') + r.hand.map((x) => '\n         hand check: ' + x).join(''));
    }
    await browser.close();
    if (seen.scroll.size) console.log('  no-scroll checked (1440x900; @390x844 = phone): ' + Array.from(seen.scroll).sort().join(', ') +
      '\n  card text fitted: ' + (seen.fit.size ? Array.from(seen.fit).sort().join('; ') : 'none needed'));
  }
  const failed = results.filter((r) => r.status === 'fail');
  const hand = results.filter((r) => r.hand.length).length;
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' flow runs passed' + (hand ? ' (' + hand + ' with hand checks, marked PASS*)' : '') + '.');
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
