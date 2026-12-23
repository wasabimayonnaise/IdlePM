#!/usr/bin/env node
// Makes tests/saves/19.0-mid-year.json: a save of the real Release 19.0 page, for the browser flow save-19-year and
// tests/migration-check.js. It takes 19.0's files out of git (into a temporary folder), opens that page in headless Firefox
// with seed 12 and plays it with its own buttons and clock (a wall clock that runs quickly) to the middle of Week 22: the first
// card in every draft, Safe on every issue, no Follow Ups. Then it pauses and uses the page's own Export backup.
//
// A hand-test save should come from the page like this, not from the engine alone: the page has settings of its own.
//
// Usage: node tests/make-19-save.js [output file]   (needs Firefox, git and the full history; about 2 minutes)
'use strict';
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');
const { Browser } = require('./browser/bidi.js');
const { sleep } = require('./browser/util.js');

const ROOT = path.join(__dirname, '..'), RELEASE_19 = '464f25a', SEED = 12, WEEK = 22;
const out = path.resolve(process.argv[2] || path.join(__dirname, 'saves/19.0-mid-year.json'));

async function main() {
  const old = fs.mkdtempSync(path.join(os.tmpdir(), 'idlepm-19-'));
  execFileSync('tar', ['-x', '-C', old], { input: execFileSync('git', ['archive', RELEASE_19, 'index.html', 'styles.css', 'src', 'assets', 'fonts'], { cwd: ROOT, maxBuffer: 1 << 28 }) });
  const browser = await Browser.launch();
  try {
    const context = await browser.newContext(), page = await context.newPage();
    const click = (hook) => page.js(`(() => { const e = document.querySelector('[data-test="${hook}"]'); if (!e || e.disabled) return false; e.click(); return true; })()`);
    const until = async (done, what) => { for (let i = 0; i < 60; i++) { if (await done()) return; await sleep(250); } throw new Error('timed out waiting for ' + what); };
    const pick = async (first, then) => { await click(first); await sleep(150); await click(then); };
    await page.goto(pathToFileURL(path.join(old, 'index.html')).href + '?seed=' + SEED);
    await sleep(1500);
    await until(async () => { await click('start-newrun'); return page.js('!!window.idlePMState'); }, 'a new run');
    // The page's clock, from an hour ago; __add is how much faster than real time it runs, in ms every 200 ms.
    await page.js('(() => { const real = Date.now.bind(Date); let off = -3600000; window.__add = 0; Date.now = () => real() + off; setInterval(() => { off += window.__add; }, 200); return 1; })()');
    const status = () => page.js(`(() => { const s = window.idlePMState, d = document.querySelector('[data-test="dialog"]');
      return { week: s.week, phase: s.phase, share: s.simMs / window.IdlePM.engine.weekMs(s), issue: !!s.issue, screen: d && d.offsetParent !== null ? d.dataset.testScreen : null }; })()`);
    const ANSWERS = { opening: ['opening-pick', 'opening-take'], issue: ['issue-safe', 'issue-confirm'], draft: ['draft-pick', 'draft-take'], replace: ['replace-pick', 'replace-confirm'] };
    const BUTTONS = { 'issue-result': 'issue-result-continue', 'week-ready': 'report-start', tree: 'tree-back', recap: 'recap-continue' };
    for (let i = 0; ; i++) {
      if (i > 3000) throw new Error('Week ' + WEEK + ' never came');
      const s = await status(), runs = s.phase === 'running' && !s.screen && !s.issue;
      if (runs && s.week === WEEK && s.share >= 0.5) break;
      await page.js('window.__add = ' + (!runs ? 0 : s.week === WEEK ? 1500 : 7000));
      if (s.screen === 'issue') await click('issue-covered');
      if (ANSWERS[s.screen]) await pick(...ANSWERS[s.screen]);
      else if (BUTTONS[s.screen]) await click(BUTTONS[s.screen]);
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
    console.log(path.basename(out) + ': build ' + save.build + ', version ' + save.version + ', seed ' + save.run.seed + ', Week ' + save.state.week + ', paused ' + save.state.paused);
  } finally {
    await browser.close();
    fs.rmSync(old, { recursive: true, force: true });
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
