#!/usr/bin/env node
// Makes the saves in tests/saves/ with the real page of an older release, for the browser flows and tests/migration-check.js:
//   19.0-mid-year.json  Release 19.0, seed 12, the middle of Week 22
//   20.0-mid-year.json  Release 20.0, seed 4, the middle of Week 30, with Capacity Engineering upgrades bought at two quarter closes
//   21.0-mid-year.json  Release 21.0, seed 4, the middle of Week 30, with the Construction upgrades up to Build 22's split bought at two quarter closes
//   22.0-mid-year.json  Release 22.0, seed 4, the middle of Week 14, with Check-In Radio but no holding upgrade
//   22.0-abilities-mid-year.json, 23.0-abilities-mid-year.json  Releases 22.0 and 23.0, the same week, with three of the old
//               abilities fired by their keys on Monday: Spare Crew (running), Pre-Submittal Meeting (armed), Forecast (recharging)
//   24.0-first-mid-year.json  Release 24.0 as it was before its balance pass, the same week and keys (Spare Crew running, for a week then)
//   24.0-spare-crew-mid-year.json  Release 24.0, the same week on Tuesday, with Spare Crew running
//   24.0-year-2-mid-year.json  Release 24.0, seed 4, the middle of Week 7 of Year 2 (Year 1 won), with abilities and upgrades bought at every close
//   25.0-3-years-mid-year.json  Release 25.0, seed 4, the middle of Week 7 of Year 2 of a 3-year Project (Year 1 won), with abilities and upgrades
//   26.0-dana-mid-year.json, 26.0-theo-mid-year.json, 26.0-jules-mid-year.json  Not made here: Release 26.0's own engine and simulated
//               player (tests/autoplay.js, by-hand), seeds 11 to 13, Wednesday of Week 30 of a 3-year Project with that PM
//   22.0-holding-mid-year.json  The same as 22.0's with Steady Hand (level 2) and Next in Line, and no Check-In Radio (see gift below)
// It takes that release's files out of git (into a temporary folder), opens the page in headless Firefox and plays it with
// its own buttons and clock (a wall clock that runs quickly): the first card in every draft, Safe on every issue, no Follow
// Ups. Then it pauses and uses the page's own Export backup.
//
// A hand-test save should come from the page like this, not from the engine alone: the page has settings of its own.
//
// Usage: node tests/make-page-save.js <19.0|20.0|21.0|22.0|22.0-holding|22.0-abilities|23.0-abilities|24.0-first|24.0-spare-crew|24.0-year-2|25.0-3-years> [output file]   (needs Firefox, git and the full history; 2 to 4 minutes)
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');
const { Browser } = require('./browser/bidi.js');
const { sleep } = require('./browser/util.js');

const ABILITIES = ['construction-start', 'construction-pothole-first', 'construction-locate-tickets', 'construction-spare-crew', 'permit-start', 'permit-pre-check', 'permit-complete-packets', 'permit-plan-checker-liaison',
  'ce-start', 'ce-survey-margin', 'ce-data-hygiene', 'ce-utilization-dashboard'];
const ROOT = path.join(__dirname, '..'), RELEASES = {
  '19.0': { commit: '464f25a', seed: 12, week: 22, buy: [] },
  // The unlocks of line A in order, as far as the bank allows: they sit on both sides of the split Build 21 added.
  '20.0': { commit: '2b830c6', seed: 4, week: 30, buy: ['ce-start', 'ce-load-study-templates', 'ce-desk-follow-ups', 'ce-second-analyst'] },
  // The three up to the split Build 22 added to Construction's line A (the one after it costs more than the bank ever holds).
  '21.0': { commit: '6d4d6d0', seed: 4, week: 30, buy: ['construction-start', 'construction-tool-trailer', 'construction-foreman-calls', 'construction-second-crew-truck'] },
  // Holding at its old place on line A, both upgrades and no Check-In Radio. They cost more than a year pays, so the bank gets
  // `gift` bonus passings at that quarter close; everything else is the page's own.
  '22.0-holding': { commit: '3f6a447', seed: 4, week: 14, gift: 100000, buy: ['construction-start', 'construction-tool-trailer', 'construction-foreman-calls', 'construction-steady-hand', 'construction-steady-hand', 'construction-next-in-line'] },
  // Neither of them, but the Check-In Radio they need since 23.0.
  '22.0': { commit: '3f6a447', seed: 4, week: 14, buy: ['construction-start', 'construction-check-in-radio'] },
  // The old abilities, before 24.0 (the bank gets `gift` here too); `fire`: how many ability keys are pressed on Monday.
  '22.0-abilities': { commit: '3f6a447', seed: 4, week: 14, gift: 200000, buy: ABILITIES, fire: 3 },
  '23.0-abilities': { commit: '9784de1', seed: 4, week: 14, gift: 200000, buy: ABILITIES, fire: 3 },
  // 24.0 before its abilities were balanced (never released): Spare Crew ran for a week, one growth value for every year.
  '24.0-first': { commit: 'd41076f', seed: 4, week: 14, gift: 200000, buy: ABILITIES, fire: 3 },
  // 24.0 as released, saved on Tuesday while Spare Crew runs (`at`: how far into the week).
  '24.0-spare-crew': { commit: '5840460', seed: 4, week: 14, at: 0.25, gift: 200000, buy: ABILITIES, fire: 1 },
  // 24.0 as released, in Year 2 (`year`; for release 25.0: a Project begun before lengths goes on as Endless).
  '24.0-year-2': { commit: '921ea79', seed: 4, year: 2, week: 7, gift: 200000, buy: ABILITIES.concat(['construction-tool-trailer', 'construction-foreman-calls', 'construction-second-crew-truck', 'construction-check-in-radio', 'construction-crew-app', 'permit-form-library', 'permit-status-calls', 'permit-second-permit-tech', 'permit-status-bot', 'ce-load-study-templates', 'ce-desk-follow-ups', 'ce-second-analyst']), fire: 1 }
};
// 25.0 as released, the same Year 2 in a Project of 3 years (`length`; for release 26.0: a run begun before the PMs has none).
RELEASES['25.0-3-years'] = Object.assign({}, RELEASES['24.0-year-2'], { commit: '5c1f0f6', length: 3 });
const NAME = process.argv[2], R = RELEASES[NAME];
if (!R) { console.error('Usage: node tests/make-page-save.js <' + Object.keys(RELEASES).join('|') + '> [output file]'); process.exit(1); }
const SEED = R.seed, WEEK = R.week;
const out = path.resolve(process.argv[3] || path.join(__dirname, 'saves/' + NAME + '-mid-year.json'));

async function main() {
  const old = fs.mkdtempSync(path.join(os.tmpdir(), 'idlepm-old-'));
  execFileSync('tar', ['-x', '-C', old], { input: execFileSync('git', ['archive', R.commit, 'index.html', 'styles.css', 'src', 'assets', 'fonts'], { cwd: ROOT, maxBuffer: 1 << 28 }) });
  const browser = await Browser.launch();
  try {
    const context = await browser.newContext(), page = await context.newPage();
    const click = (hook) => page.js(`(() => { const e = document.querySelector('[data-test="${hook}"]'); if (!e || e.disabled) return false; e.click(); return true; })()`);
    const until = async (done, what) => { for (let i = 0; i < 60; i++) { if (await done()) return; await sleep(250); } throw new Error('timed out waiting for ' + what); };
    const pick = async (first, then) => { await click(first); await sleep(150); await click(then); };
    await page.goto(pathToFileURL(path.join(old, 'index.html')).href + '?seed=' + SEED);
    await sleep(1500);
    // 25.0 and later: the length cards come first (Endless, or the release's `length`).
    await until(async () => { if (await page.js(`(() => { const e = document.querySelector('[data-test="length-pick"][data-choice="${R.length || 0}"]'); if (e) e.click(); return !!e; })()`)) await click('length-choose'); else await click('start-newrun'); return page.js('!!window.idlePMState'); }, 'a new run');
    // The page's clock, from an hour ago; __add is how much faster than real time it runs, in ms every 200 ms.
    await page.js('(() => { const real = Date.now.bind(Date); let off = -3600000; window.__add = 0; Date.now = () => real() + off; setInterval(() => { off += window.__add; }, 200); return 1; })()');
    const status = () => page.js(`(() => { const s = window.idlePMState, d = document.querySelector('[data-test="dialog"]');
      return { year: s.year, week: s.week, phase: s.phase, share: s.simMs / window.IdlePM.engine.weekMs(s), issue: !!s.issue, screen: d && d.offsetParent !== null ? d.dataset.testScreen : null }; })()`);
    const ANSWERS = { opening: ['opening-pick', 'opening-take'], issue: ['issue-safe', 'issue-confirm'], draft: ['draft-pick', 'draft-take'], replace: ['replace-pick', 'replace-confirm'] };
    const BUTTONS = { 'issue-result': 'issue-result-continue', 'week-ready': 'report-start', tree: 'tree-back', recap: 'recap-continue' };
    // The tech tree at a quarter close: select the next unlock on the map, press the buy button while it can be bought.
    const wanted = R.buy.slice();
    let shopped = 0, fired = 0;
    const shop = async (week) => {
      shopped = week;
      if (R.gift) await page.js('window.idlePMState.bonusBank += ' + R.gift);
      while (wanted.length) {
        const id = wanted[0];
        await click('tree-tab-' + id.split('-')[0]);
        await sleep(300);
        await page.js(`document.querySelector('[data-tree-node="${id}"]').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))`);
        await sleep(300);
        const ok = await click('tree-buy');
        await sleep(300);
        console.log(id + ': ' + (ok ? 'bought' : 'not bought') + ', bank ' + await page.js('Math.floor(window.idlePMState.bonusBank)'));
        if (!ok) break;
        wanted.shift();
      }
    };
    for (let i = 0; ; i++) {
      if (i > 9000) throw new Error('Week ' + WEEK + ' never came');
      const s = await status(), runs = s.phase === 'running' && !s.screen && !s.issue, there = s.week === WEEK && s.year === (R.year || 1);
      if (runs && there && s.share >= (R.at || 0.5)) break;
      while (runs && there && fired < (R.fire || 0)) {
        await page.js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: '${++fired}', bubbles: true }))`);
        await sleep(300);
        await until(() => page.js(`!document.querySelector('[data-test="ability-fx"]')`), 'the effect to end'); // 24.0: the week stands still for it
        console.log('key ' + fired + ': ' + await page.js(`document.querySelectorAll('[data-test="ability-slot"]')[${fired - 1}].getAttribute('aria-label')`));
      }
      await page.js('window.__add = ' + (!runs ? 0 : there ? 1500 : 7000));
      if (s.screen === 'issue') await click('issue-covered');
      if (s.screen === 'tree' && wanted.length && shopped !== s.week) await shop(s.week);
      if (ANSWERS[s.screen]) await pick(...ANSWERS[s.screen]);
      else if (BUTTONS[s.screen]) { if (!(await click(BUTTONS[s.screen])) && s.screen === 'recap' && !(await click('recap-next-year')) && await page.js('!!document.querySelector(\'[data-test="project-ended"]\')')) throw new Error('Year ' + s.year + ' was missed'); }
      else if (!s.screen && s.phase === 'ready') await click('main-action');
      await sleep(150);
    }
    await page.js('window.__add = 0');
    await click('pause');
    await sleep(500);
    for (const hook of ['menu-button', 'run-panel-toggle', 'run-export']) { await click(hook); await sleep(500); }
    let file = null;
    await until(() => { file = fs.readdirSync(context.downloadDir).find((f) => f.endsWith('.json')); return !!file; }, 'the exported backup');
    await sleep(500);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.copyFileSync(path.join(context.downloadDir, file), out);
    const save = JSON.parse(fs.readFileSync(out, 'utf8'));
    console.log(path.basename(out) + ': build ' + save.build + ', version ' + save.version + ', seed ' + save.run.seed + ', Year ' + save.state.year + ', Week ' + save.state.week + ', paused ' + save.state.paused);
  } finally {
    await browser.close();
    fs.rmSync(old, { recursive: true, force: true });
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
