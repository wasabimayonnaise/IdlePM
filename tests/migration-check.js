// Save migration check on the hand-test saves (Build 17, cards v2): node tests/migration-check.js [folder]
// Reads every .json backup in the folder (default ArtBoards/test-saves, git-ignored), migrates it to this build's format,
// checks the card list, the previous-draft memory, the cards stream and the hand, plays on for a few steps and saves and
// loads again. Read only: the files are never written (their md5 is checked before and after).
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..');
const SV = require(path.join(ROOT, 'src/save.js')), E = require(path.join(ROOT, 'src/engine.js')), C = require(path.join(ROOT, 'src/config.js'));
const dir = path.resolve(process.argv[2] || path.join(ROOT, 'ArtBoards/test-saves'));
if (!fs.existsSync(dir)) { console.log('No folder ' + dir + ' (the hand-test saves are not in git).'); process.exit(0); }
let failed = 0;
const md5 = (t) => crypto.createHash('md5').update(t).digest('hex');
for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
  const text = fs.readFileSync(path.join(dir, name), 'utf8'), before = md5(text);
  const env0 = JSON.parse(text);
  const out = [name + ': version ' + env0.version + ', build ' + env0.build + ', run build ' + (env0.run && env0.run.build)];
  const p = SV.parseSave(text);
  if (!p.ok) { console.log(out[0] + '\n  FAIL: ' + p.reason); failed++; continue; }
  const st = p.envelope.state, oldFams = env0.state.config.cardFamilies;
  const checks = [];
  const ok = (c, m) => { checks.push((c ? 'ok   ' : 'FAIL ') + m); if (!c) failed++; };
  ok(p.envelope.version === 8 && p.fromVersion === env0.version && p.migrated, 'migrated v' + p.fromVersion + ' -> v' + p.envelope.version);
  ok(JSON.stringify(st.config.cardFamilies) === JSON.stringify(C.cardFamilies), 'card list replaced with the new pool (' + oldFams.length + ' old entries, ' + st.config.cardFamilies.length + ' now)');
  ok(oldFams.every((f) => st.config.cardFamilies.some((g) => g.id === f.id)), 'every old family id is in the new pool');
  ok(oldFams.every((f) => { const g = st.config.cardFamilies.find((x) => x.id === f.id); return !f.tiers || JSON.stringify(f.tiers) === JSON.stringify(g.tiers); }), 'every old family keeps its numbers');
  ok(Array.isArray(st.lastDraft) && st.lastDraft.length === 0, 'empty previous-draft memory');
  ok(Array.isArray(st.readyCards) && st.readyCards.length === 0, 'no Ready cards');
  ok(Number.isInteger(st.rng.cards), 'cards random stream added');
  ok(JSON.stringify(st.config.openingDraft) === JSON.stringify(C.openingDraft) && JSON.stringify(st.config.dealing) === JSON.stringify(C.dealing), 'opening and draft rules');
  const hand = (s) => JSON.stringify([s.equipped, s.activeWeekCards, s.nextWeekCards, s.cardReserve && s.cardReserve.card]);
  ok(hand(st) === hand(env0.state), 'hand, week cards and reserved card kept: ' + st.equipped.length + ' perks, ' + st.activeWeekCards.length + ' this week, ' + st.nextWeekCards.length + ' next week, reserve ' + (st.cardReserve.card ? st.cardReserve.card.familyId : 'none'));
  const L = SV.loadEnvelope(p.envelope, 0), s = L.state;
  const words = s.equipped.concat(s.activeWeekCards, s.nextWeekCards).map((c) => E.describeCard(s, c));
  ok(words.every((d) => d.effect && !/\{|\(s\)/.test(d.effect)), 'every card in play reads: ' + words.map((d) => d.name).join(', '));
  // Play on: the open draft (pick), or the week (run it to Friday, settle, draft), then save and load again.
  let t = 1e6, steps = [];
  for (let i = 0; i < 6; i++) {
    if (s.phase === 'draft') { const r = E.pickCard(s, 0, s.equipped.length ? s.equipped[0].familyId : undefined); steps.push('pick ' + (r.ok ? 'ok' : r.reason)); }
    else if (s.phase === 'opening') { E.pickOpening(s, 0); steps.push('opening'); }
    else if (s.phase === 'recap') { if (s.runComplete) break; E.continueToNextMonth(s); steps.push('continue'); }
    else if (s.phase === 'ready') { E.startWeek(s, t); while (s.phase === 'running') { t += E.dayMs(s) / 10; E.syncClock(s, t); if (s.issue) E.resolveIssue(s, 0, t); } steps.push('week ' + s.week); }
    else if (s.phase === 'friday') { E.endWeek(s); steps.push('settle'); }
    else if (s.phase === 'running') { if (s.issue) E.resolveIssue(s, 0, t); t += E.dayMs(s) / 10; E.syncClock(s, t); }
    else break;
  }
  ok(s.lastDraft.length > 0, 'played on (' + steps.join(', ') + '); previous-draft memory now ' + s.lastDraft.length + ' cards');
  const again = SV.parseSave(SV.stringify(SV.makeSave(s, L.run, null, new Date(0).toISOString())));
  ok(again.ok && !again.migrated, 'saves and loads again as Build 17' + (again.ok ? '' : ': ' + again.reason));
  ok(md5(fs.readFileSync(path.join(dir, name), 'utf8')) === before, 'file unchanged (md5 ' + before + ')');
  console.log(out[0] + '\n  ' + checks.join('\n  '));
}
process.exitCode = failed ? 1 : 0;
