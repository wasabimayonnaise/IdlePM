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
function pageStatus() {
  const s = window.idlePMState, d = document.querySelector('[data-test="dialog"]');
  return { loaded: !!s, phase: s && s.phase, week: s && s.week, paused: s && s.paused, issue: !!(s && s.issue), simMs: s && s.simMs,
    speed: s && s.timeSpeed, tokens: s && s.tokens, screen: d ? d.getAttribute('data-test-screen') : null };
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

// ---------- a game page driven through hooks ----------
class Game {
  constructor(env, page) { this.env = env; this.page = page; }
  run(fn, ...args) { return this.page.js(fnExpr(fn, args)); }
  status() { return this.run(pageStatus); }
  async goto(query) { await this.page.goto(fileUrl('index.html', query)); await this.waitFor(() => !!window.IdlePM, [], 10000, 'game scripts loaded'); }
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
  waitScreen(screen, timeout) { return this.waitFor((s) => { const d = document.querySelector('[data-test="dialog"]'); return (d && d.getAttribute('data-test-screen')) === s; }, [screen], timeout, 'popup "' + screen + '"'); }
  waitNoScreen(timeout) { return this.waitFor(() => !document.querySelector('[data-test="dialog"]').hasAttribute('data-test-screen'), [], timeout, 'no popup'); }
  count(hook, within) { return this.run((h, w) => { const r = w ? document.querySelector('[data-test="' + w + '"]') : document; return r ? r.querySelectorAll('[data-test="' + h + '"]').length : 0; }, hook, within || null); }
  text(hook) { return this.run((h) => { const el = document.querySelector('[data-test="' + h + '"]'); return el ? el.textContent : null; }, hook); }
  // A real mouse click (pointer events from the browser) on a hooked element.
  async click(hook, index, within) {
    const p = await this.run(pagePoint, hook, index || 0, within || null);
    if (p.error) throw new Error('cannot click: ' + p.error);
    await this.page.click(p.x, p.y);
    await sleep(60);
  }
  async speed(v) { await this.click('speed-' + v + 'x'); }
  // New game at the opening pick: take the first perk and start Week 1.
  async startWeek1(query) {
    await this.goto(query);
    await this.waitScreen('opening');
    await this.click('opening-pick', 0);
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
      if (await this.run(done, ...(args || []))) return;
      if (s.screen === 'issue' && !opts.stopAtIssue) await this.click('issue-safe');
      else if (s.screen === 'opening') await this.click('opening-pick', 0);
      else if (s.screen === 'draft') await this.click('draft-pick', 0);
      else if (s.screen === 'replace') await this.click('replace-pick', 0);
      else if (s.screen === 'week-ready') await this.click('report-start'); // the chosen speed carries over to the next week
      else if (s.screen === 'recap') await this.click('recap-continue');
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
  await page.goto(fileUrl('tests.html'));
  const g = new Game(env, page);
  const text = await g.waitFor(() => { const t = document.getElementById('summary').textContent; return t !== 'running...' && t; }, [], 120000, 'unit test summary');
  const m = /(\d+)\/(\d+) passed/.exec(text);
  env.check(m && m[1] === m[2], 'tests.html reports ' + text);
  env.note(text);
};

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
  await g.click('opening-newrun');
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
  await g.waitScreen('opening');
  env.check(await g.run(() => window.idlePMState.seeds.arrivals) === 777, 'New Run started with seed 777');
  const offers = await g.count('opening-pick');
  env.check(offers === 3, 'three opening perks offered');
  await g.click('opening-pick', 1);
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
  await g.startWeek1('seed=4&week=600'); // long week: natural progress in a moment is tiny next to one click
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
  const per = await g.run(() => window.idlePMState.config.followUp.workDaysPerClick);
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
  env.check(bubble.length > before.bubbles && /min/.test(bubble.join(' ')), 'a time-credited bubble appeared: ' + bubble.join(', '));
  // Keyboard Follow Up: Space on the focused Job.
  if (!env.browser.hasFocus) { env.hand('keyboard Follow Up (Space/Enter on a focused Job): headless Firefox gives the page no focus'); return; }
  const k0 = await g.run(() => window.idlePMState.stats.input.keyboard);
  await g.run((i) => document.querySelectorAll('[data-test="job-follow"]')[i].focus(), pick.index);
  await g.page.key('Space');
  await sleep(150);
  env.check(await g.run(() => window.idlePMState.stats.input.keyboard) === k0 + 1, 'Space on a focused Job counts one keyboard Follow Up');
};

flows['pause-speed'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=600');
  await g.click('pause');
  let s = await g.status();
  env.check(s.paused, 'Pause pauses');
  env.check(/Resume/.test(await g.text('pause')) && /PAUSED/.test(await g.text('hud-clock')), 'button says Resume and the clock says PAUSED');
  await sleep(700);
  env.check((await g.status()).simMs === s.simMs, 'the clock stands still while paused');
  await g.click('pause');
  await sleep(600);
  const s2 = await g.status();
  env.check(!s2.paused && s2.simMs > s.simMs, 'Resume runs the clock again');
  for (const v of [1, 1.5, 3, 5]) {
    await g.speed(v);
    const pressed = await g.run(() => Array.from(document.querySelectorAll('[data-test^="speed-"]'), (b) => b.getAttribute('data-test') + '=' + b.getAttribute('aria-pressed')));
    env.check((await g.status()).speed === v, 'speed button ' + v + 'x sets speed ' + v);
    env.check(pressed.filter((p) => p.endsWith('=true')).join() === 'speed-' + v + 'x=true', 'only ' + v + 'x shows as pressed: ' + pressed.join(' '));
    const a = await g.run(() => [window.idlePMState.simMs, Date.now()]);
    await sleep(1000);
    const b = await g.run(() => [window.idlePMState.simMs, Date.now()]);
    const rate = (b[0] - a[0]) / (b[1] - a[1]);
    env.check(rate > v * 0.75 && rate < v * 1.25, 'clock runs at about ' + v + 'x (measured ' + rate.toFixed(2) + 'x)');
  }
};

flows['week-report'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=4');
  await g.speed(5);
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
  await g.click('draft-pick', 0);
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
  await g.speed(3);
  const atIssue = () => !!document.querySelector('[data-test="dialog"][data-test-screen="issue"]');
  for (const kind of ['safe', 'risky']) {
    await g.playUntil(atIssue, [], { stopAtIssue: true, timeout: 60000, label: 'an issue (' + kind + ')' });
    env.check(await g.count('issue-safe', 'dialog') === 1 && await g.count('issue-risky', 'dialog') === 1, 'the issue offers Safe and Risky');
    const t0 = (await g.status()).simMs;
    await sleep(500);
    env.check((await g.status()).simMs === t0, 'the board is frozen while the issue waits');
    const n = await g.run(() => window.idlePMState.issueLog.length);
    await g.click('issue-' + kind);
    await g.waitFor(() => !window.idlePMState.issue, [], 3000, 'issue resolved');
    const r = await g.run(() => ({ n: window.idlePMState.issueLog.length, kind: window.idlePMState.lastIssueResult.outcome.kind }));
    env.check(r.n === n + 1 && r.kind === kind, kind + ' choice recorded (' + r.kind + ')');
    const notice = await g.run(() => { const el = document.querySelector('[data-test="issue-result"]'); return el.hidden ? '' : el.textContent; });
    env.check(new RegExp(kind === 'safe' ? 'Safe choice' : 'Risky choice: (SUCCESS|FAILURE)').test(notice), 'result notice shows the ' + kind + ' outcome');
    await g.click('issue-result-dismiss');
  }
};

flows['month-close'] = async function (env) {
  // In normal play the month closes inside the Week 4 report: the month result, the token line, then next month's draft.
  // (The separate recap popup appears only at year end.)
  const g = await env.game();
  await g.startWeek1('seed=4&week=3');
  await g.speed(5);
  await g.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="draft"]') && window.idlePMState.draft.rollover, [], { label: 'the January close' });
  const line = await g.text('month-result');
  env.check(/January closed: (MET|MISSED)/.test(line || ''), 'the Week 4 report shows the January result: ' + (line || 'none'));
  env.check(/January Week 4 report/.test(await g.run(() => document.getElementById('dlg-title').textContent)), 'it is the January Week 4 report');
  env.check(await g.run(() => window.idlePMState.monthResults.length) === 1, 'one month result recorded');
  env.check(/token/i.test(await g.text('token-line') || ''), 'the token award (or its absence) is explained');
  env.check(await g.run(() => /February Week 1/.test(document.querySelector('[data-test="dialog"]').textContent)), 'the draft is for February Week 1');
  await g.click('draft-pick', 0);
  await g.waitScreen('week-ready');
  await g.click('report-start');
  await g.waitNoScreen();
  const s = await g.status();
  env.check(s.week === 5 && s.phase === 'running' && /February - Week 1/.test(await g.text('hud-week')), 'February Week 1 starts');
};

// A whole year of 2-second weeks at 5x (Safe issues, first card each draft): the year-end recap popup and its stats.
flows['year-end'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=2');
  await g.speed(5);
  await g.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="recap"]'), [], { timeout: 200000, label: 'the year-end recap' });
  const r = await g.run(() => ({ done: window.idlePMState.runComplete, months: window.idlePMState.monthResults.length, title: document.getElementById('dlg-title').textContent }));
  env.check(r.done && r.months === 12 && /Fiscal year closed/.test(r.title), 'December closed the year: ' + r.title + ', ' + r.months + ' months');
  env.check(await g.count('draft-pick', 'dialog') === 0, 'no final draft after December');
  await g.click('recap-year-stats');
  await g.waitScreen('stats');
  env.check(/Year stats/.test(await g.run(() => document.getElementById('dlg-title').textContent)), 'View year stats opens Year stats');
  await g.click('dialog-close');
  await g.waitScreen('recap');
  env.check(true, 'closing the stats returns to the year recap');
};
flows['year-end'].timeout = 240000;

// Queued Jobs: compact queued tiles in queue order (as many as fit), Up / Down / Move to top on them while paused, and the
// QUEUE +N deck for the ones that don't fit (expanded list, "Pause to reorder" while running).
flows['queue'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=600');
  await g.waitFor(() => ['ce', 'design', 'permit', 'construction', 'activation'].some((x) => window.IdlePM.engine.queueOrder(window.idlePMState, x).length >= 3), [], 15000, 'a stage with 3+ queued Jobs');
  await sleep(300);
  // The stage with 3+ queued Jobs that shows the most queued tiles.
  const stage = await g.run(() => ['ce', 'design', 'permit', 'construction', 'activation'].filter((x) => window.IdlePM.engine.queueOrder(window.idlePMState, x).length >= 3)
    .map((x) => [x, document.querySelectorAll('[data-test="stage-' + x + '"] .queue-tiles [data-test="queue-job"]').length]).sort((p, q) => q[1] - p[1])[0][0]);
  const scope = 'stage-' + stage;
  const order = (st) => window.IdlePM.engine.queueOrder(window.idlePMState, st).map((j) => j.id);
  const tiles = (st) => Array.from(document.querySelectorAll('[data-test="stage-' + st + '"] .queue-tiles [data-test="queue-job"]'), (r) => r.getAttribute('data-job'));
  await sleep(300);
  let o = await g.run(order, stage), t = await g.run(tiles, stage);
  env.check(t.length >= 1 && t.join() === o.slice(0, t.length).join(), 'queued tiles show the queue in order (' + t.length + ' of ' + o.length + ')');
  env.check(await g.run((st) => !document.querySelector('[data-test="stage-' + st + '"] .qtile button[data-follow-up], [data-test="stage-' + st + '"] .qtile.tile'), stage), 'queued tiles are not Follow Up buttons');
  env.check(await g.count('queue-up', scope) === 0, 'no reorder buttons while the week runs');
  // Paused: the queued tiles get Up / Down / Move to top directly.
  await g.click('pause');
  await sleep(300);
  env.check(await g.count('queue-down', scope) >= 1, 'paused: queued tiles get reorder buttons');
  o = await g.run(order, stage);
  await g.click('queue-down', 0, scope);
  const o2 = await g.run(order, stage);
  env.check(o2[0] === o[1] && o2[1] === o[0], 'Down swaps the first two queued Jobs');
  t = await g.run(tiles, stage);
  env.note(stage + ': ' + t.length + ' queued tile(s) visible while paused at 1440x900');
  // Fewer than three visible: open the deck so the rest are listed too (same hooks, in queue order after the tiles).
  if (t.length < 3) await g.click('queue-deck', await g.run((st) => Array.from(document.querySelectorAll('[data-test="queue-deck"]')).findIndex((d) => d.getAttribute('data-queue-toggle') === st), stage));
  const qids = (st) => Array.from(document.querySelectorAll('[data-test="stage-' + st + '"] [data-test="queue-job"]'), (r) => r.getAttribute('data-job'));
  env.check((await g.run(qids, stage)).join() === (await g.run(order, stage)).join(), 'tiles plus the deck list show the whole queue in order');
  const last = (await g.run(qids, stage)).length - 1;
  const moved = (await g.run(qids, stage))[last];
  await g.click('queue-top', last, scope);
  const o3 = await g.run(order, stage);
  env.check(o3[0] === moved, 'Move to top brings the last queued Job (' + moved + ') to the front');
  await g.click('queue-up', 1, scope);
  const o4 = await g.run(order, stage);
  env.check(o4[0] === o3[1] && o4[1] === o3[0], 'Up moves a Job up one place');
  const t4 = await g.run(tiles, stage);
  env.check(t4.join() === o4.slice(0, t4.length).join(), 'the tiles show the new order');
  if (t.length < 3) await g.click('queue-deck', await g.run((st) => Array.from(document.querySelectorAll('[data-test="queue-deck"]')).findIndex((d) => d.getAttribute('data-queue-toggle') === st), stage));
  // A short window: the queued Jobs that don't fit go into the deck (N = hidden), which expands into the rest.
  await g.click('pause'); // resume
  await g.page.viewport(1440, 560, false);
  await sleep(600);
  const deck = await g.run((st) => { const d = document.querySelector('[data-test="stage-' + st + '"] [data-test="queue-deck"][data-queue-toggle]'); return d ? d.textContent : null; }, stage);
  const shown = (await g.run(tiles, stage)).length, total = (await g.run(order, stage)).length;
  env.check(deck && new RegExp('QUEUE \\+' + (total - shown)).test(deck), 'the deck counts the hidden Jobs: ' + deck + ' (' + shown + ' of ' + total + ' shown)');
  const di = await g.run((st) => Array.from(document.querySelectorAll('[data-test="queue-deck"]')).findIndex((d) => d.getAttribute('data-queue-toggle') === st), stage);
  await g.click('queue-deck', di);
  const listed = await g.run((st) => Array.from(document.querySelectorAll('[data-test="stage-' + st + '"] .queue-list [data-test="queue-job"]'), (r) => r.getAttribute('data-job')), stage);
  env.check(listed.join() === (await g.run(order, stage)).slice(shown).join(), 'the expanded deck lists the hidden Jobs in order');
  env.check(await g.count('queue-pause', scope) === 1, 'while running the list offers Pause to reorder');
  await g.click('queue-pause', 0, scope);
  env.check((await g.status()).paused, 'Pause to reorder pauses the week');
  await sleep(300);
  const shownPaused = (await g.run(tiles, stage)).length;
  const before = await g.run(order, stage);
  // The first Job in the deck list that is not already first in the queue.
  const firstHidden = await g.run((st) => { const r = Array.from(document.querySelectorAll('[data-test="stage-' + st + '"] .queue-list [data-test="queue-job"]'))
    .map((x) => x.getAttribute('data-job')).find((id) => window.IdlePM.engine.queueOrder(window.idlePMState, st)[0].id !== id); return r || null; }, stage);
  const upIndex = await g.run((st, id) => Array.from(document.querySelectorAll('[data-test="stage-' + st + '"] [data-test="queue-up"]')).findIndex((b) => b.getAttribute('data-id') === id), stage, firstHidden);
  await g.click('queue-up', upIndex, scope);
  const after = await g.run(order, stage);
  env.check(after.indexOf(firstHidden) === before.indexOf(firstHidden) - 1 && shownPaused >= 0, 'Up on a Job hidden in the deck moves it up (' + firstHidden + ')');
  await g.page.viewport(1440, 900, false);
};

// Board details the restyle added: tooltips (tile, perk, goal bar), the Menu drawer, focus rings, the bottleneck, 390px width.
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
  // Dock: icons centred in their buttons, all four speed icons the same size.
  const dock = await g.run(() => Array.from(document.querySelectorAll('[data-test="pause"], [data-test^="speed-"]'), (b) => {
    const r = b.getBoundingClientRect(), i = b.querySelector('svg').getBoundingClientRect();
    return { h: b.getAttribute('data-test'), dx: Math.abs((i.left + i.width / 2) - (r.left + r.width / 2)), dy: Math.abs((i.top + i.height / 2) - (r.top + r.height / 2)), w: i.width, ih: i.height };
  }));
  env.check(dock.every((d) => d.dx <= 0.75 && d.dy <= 0.75), 'dock icons are centred: ' + dock.map((d) => d.h + ' ' + d.dx.toFixed(1) + '/' + d.dy.toFixed(1)).join(', '));
  const sp = dock.filter((d) => d.h.indexOf('speed-') === 0);
  env.check(sp.length === 4 && sp.every((d) => d.w === sp[0].w && d.ih === sp[0].ih), 'all speed icons are the same size: ' + sp.map((d) => d.w + 'x' + d.ih).join(' '));
  // No text selection on the playfield, even after a triple click.
  for (const hk of ['stage-design', 'hud-week', 'dock']) {
    const p = await g.run((h) => { const el = document.querySelector('[data-test="' + h + '"] h2, [data-test="' + h + '"]'); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + 12), y: Math.round(r.top + Math.min(r.height / 2, 60)) }; }, hk);
    await g.page.click(p.x, p.y); await g.page.click(p.x, p.y); await g.page.click(p.x, p.y);
    await g.page.tripleClick(p.x, p.y);
  }
  await g.page.tripleClick(tp.x, tp.y);
  env.check(await g.run(() => String(window.getSelection())) === '', 'triple clicks on a column, the HUD, the dock and a tile select no text');
  env.check(await g.run(() => ['hud', 'board', 'perks', 'dock'].every((h) => { const cs = getComputedStyle(document.querySelector('[data-test="' + h + '"]')); return (cs.userSelect || cs.webkitUserSelect) === 'none'; })), 'user-select is none on the HUD, board, perks and dock');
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
  env.check(/Trigger/.test(await g.run(tip)), 'hovering a perk card shows the perk tooltip');
  await hover('goal-bar');
  await sleep(150);
  env.check(/Raw plan/.test(await g.run(tip)), 'the goal bar tooltip holds the raw plan');
  // Menu drawer with the year table and testing panels.
  await g.click('menu-button');
  env.check(await g.run(() => !document.querySelector('[data-test="menu"]').hidden), 'Menu opens the drawer');
  for (const h of ['year-results-toggle', 'run-panel-toggle', 'settings-panel-toggle']) await g.click(h);
  env.check(await g.run(() => ['year-results', 'run-panel', 'settings-panel'].every((h) => document.querySelector('[data-test="' + h + '"]').open)), 'year results, run panel and stage settings open inside it');
  env.check(await g.run(() => !document.querySelector('[data-test="board"] details, [data-test="board"] ~ details')), 'no testing panels on the board');
  await g.click('menu-close');
  env.check(await g.run(() => document.querySelector('[data-test="menu"]').hidden), 'Close hides the drawer');
  if (env.browser.hasFocus) {
    await g.click('menu-button');
    await g.page.key('Escape');
    env.check(await g.run(() => document.querySelector('[data-test="menu"]').hidden && document.activeElement.getAttribute('data-test') === 'menu-button'), 'Escape closes the drawer and returns focus to Menu');
    // Keyboard focus: a 2px ring and the tooltip on a tile.
    await g.run(() => document.querySelector('[data-test="job-follow"]').focus());
    await g.page.key('Tab'); await g.page.key('Tab');
    const ring = await g.run(() => { const el = document.activeElement; const cs = getComputedStyle(el); return { hook: el.getAttribute('data-test') || el.tagName, w: cs.outlineWidth, s: cs.outlineStyle }; });
    env.check(ring.w === '2px' && ring.s === 'solid', 'keyboard focus shows a 2px ring (' + JSON.stringify(ring) + ')');
  } else env.hand('Escape closes the Menu drawer, focus rings and tile tooltips on keyboard focus (headless Firefox gives the page no focus)');
  // Bottleneck: a full stage with the longest queue gets the gold ring.
  const neck = await g.run(() => Array.from(document.querySelectorAll('[data-test^="stage-"].bottleneck'), (c) => c.getAttribute('data-test')));
  env.check(neck.length <= 1, 'at most one bottleneck stage: ' + neck.join());
  // 390px: nothing wider than the screen outside the board, which scrolls sideways.
  await g.page.viewport(390, 844, true);
  await sleep(300);
  const wide = await g.run(() => ({ page: document.documentElement.scrollWidth, vw: document.documentElement.clientWidth,
    board: getComputedStyle(document.querySelector('[data-test="board"]')).overflowX }));
  env.check(wide.page <= wide.vw && wide.board === 'auto', 'at 390px the page fits and the board scrolls sideways (' + JSON.stringify(wide) + ')');
  await g.page.viewport(1440, 900, false);
};

// Crew Check-In: hover autoclicks on the tile under a still pointer (fixture: the perk is equipped through the dev handle).
flows['crew'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=200');
  await g.run(() => { window.idlePMState.equipped.push({ familyId: 'construction-hoverFollowUp', rarity: 'S' }); });
  env.note('Crew Check-In equipped through window.idlePMState (fixture)');
  await g.speed(5);
  let i = await g.waitFor(() => {
    const all = Array.from(document.querySelectorAll('[data-test="job-follow"]'));
    const k = all.findIndex((b) => b.getAttribute('data-follow-stage') === 'construction' && b.getAttribute('aria-disabled') !== 'true');
    return k >= 0 ? k + 1 : 0;
  }, [], 40000, 'an active Construction tile') - 1;
  await g.speed(1);
  i = await g.waitFor(() => {
    const all = Array.from(document.querySelectorAll('[data-test="job-follow"]'));
    const k = all.findIndex((b) => b.getAttribute('data-follow-stage') === 'construction' && b.getAttribute('aria-disabled') !== 'true');
    return k >= 0 ? k + 1 : 0;
  }, [], 40000, 'an active Construction tile at 1x') - 1;
  env.check(/Crew \d/.test(await g.run((k) => document.querySelectorAll('[data-test="job-follow"]')[k].textContent, i)), 'the tile status shows the Crew Check-In rate');
  if (!env.browser.hasFocus) { env.hand('Crew Check-In hover autoclicks (they need window focus, which headless Firefox never gives)'); return; }
  const p = await g.run(pagePoint, 'job-follow', i, null);
  const c0 = await g.run(() => window.idlePMState.stats.input.crew);
  await g.page.move(p.x, p.y);
  await sleep(2500);
  const c1 = await g.run(() => window.idlePMState.stats.input.crew);
  env.check(c1 - c0 >= 3, 'resting the pointer on the tile autoclicks (' + (c1 - c0) + ' in 2.5 s)');
  env.check(await g.run(() => document.getElementById('perk-tip').hidden), 'no tile tooltip while Crew Check-In acts on the tile');
  await g.page.move(5, 5);
  await sleep(600);
  const c2 = await g.run(() => window.idlePMState.stats.input.crew);
  await sleep(1000);
  env.check(await g.run(() => window.idlePMState.stats.input.crew) === c2, 'moving off the tile stops the autoclicks');
};

flows['autosave'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=600');
  await sleep(1500);
  // A: manually paused mid-week, reload, Continue: identical state.
  await g.click('pause');
  const fp = await g.run(pageFingerprint);
  await g.page.reload();
  await g.waitScreen('start');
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
  await g.waitScreen('start');
  await g.click('start-continue');
  await g.waitNoScreen();
  const s1 = await g.status();
  env.check(s1.paused && s1.phase === 'running' && s1.week === s0.week, 'a running week comes back paused in the same week');
  env.check(s1.simMs >= s0.simMs && s1.simMs - s0.simMs < 2000, 'no time lost or added across the reload (' + s0.simMs + ' -> ' + s1.simMs + ')');
  env.check(/Resume/.test(await g.text('pause')), 'the Pause button offers Resume');
};

flows['stats'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=600');
  await sleep(800);
  await g.click('stats-button');
  await g.waitScreen('stats');
  env.check((await g.status()).paused, 'opening Stats so far pauses the running week');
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
  await b.waitScreen('start');
  await b.waitFor(() => !!document.querySelector('[data-test="owner-warning"]'), [], 8000, 'the "open in another tab" warning');
  env.check(await b.run(() => window.idlePMState === undefined), 'the second tab has not loaded or written the run');
  const sa = await a.status();
  env.check(sa.phase === 'running' && !sa.paused && sa.screen === null, 'the first tab keeps running in control');
  await b.click('start-continue');
  await b.waitNoScreen();
  await a.waitScreen('passive', 8000);
  env.check((await a.status()).paused, 'continuing in the second tab stops the first tab (paused, passive)');
  await a.click('take-control');
  await a.waitNoScreen();
  await b.waitScreen('passive', 8000);
  env.check(true, 'Take control here moves control back to the first tab');
};

flows['backup'] = async function (env) {
  const g = await env.game();
  await g.startWeek1('seed=4&week=600');
  await sleep(1500);
  await g.click('pause');
  await g.click('menu-button');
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
  await g2.click('opening-pick', 0);
  await g2.waitNoScreen();
  await g2.click('menu-button');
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
    await g.speed(5);
    await g.waitFor(() => window.idlePMState.simMs > window.idlePMState.config.weekSeconds * 400, [], 20000, 'mid-week');
    await g.click('pause');
    await g.run(() => window.scrollTo(0, 0));
    await shot(g, 'board');
    await g.click('pause');
    await g.waitScreen('draft', 30000);
    await shot(g, 'report-draft');
    await g.click('draft-pick', 0);
    await g.click('report-start');
    await g.waitNoScreen();
    await sleep(1500);
    await g.click('stats-button');
    await g.waitScreen('stats');
    await shot(g, 'stats');
    if (!mobile) {
      // A long Design queue, so queued tiles and the deck both show.
      const gq = await env.game();
      await gq.page.viewport(w, h, mobile);
      await gq.startWeek1('seed=4&week=8&issueChance=0');
      await gq.speed(5);
      await gq.playUntil(() => window.idlePMState.phase === 'running' && !window.idlePMState.issue && window.idlePMState.simMs > 0 &&
        document.querySelectorAll('[data-test="stage-design"] .queue-tiles [data-test="queue-job"]').length >= 2 && !!document.querySelector('[data-test="stage-design"] [data-queue-toggle]'),
        [], { timeout: 120000, label: 'a long Design queue (queued tiles and the deck)' });
      await gq.click('pause');
      await gq.run(() => window.scrollTo(0, 0));
      await shot(gq, 'board-queue');
    }
    const gi = await env.game();
    await gi.page.viewport(w, h, mobile);
    await gi.startWeek1('seed=4&issueChance=1');
    await gi.speed(5);
    await gi.playUntil(() => !!document.querySelector('[data-test="dialog"][data-test-screen="issue"]'), [], { stopAtIssue: true, label: 'an issue' });
    await shot(gi, 'issue');
  }
  env.note('saved ' + saved.join(', '));
};

const DEFAULT_ORDER = ['unit-tests', 'load', 'new-run', 'follow-up', 'pause-speed', 'week-report', 'issue', 'month-close', 'year-end', 'queue', 'board-ui', 'crew', 'autosave', 'stats', 'two-tab', 'backup'];

module.exports = { flows, DEFAULT_ORDER, Game };
