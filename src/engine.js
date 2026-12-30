// Idle PM - simulation engine. Pure state + functions, no DOM. Wall-clock time is always passed in.
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const scoring = isNode ? require('./scoring.js') : root.IdlePM.scoring;
  const stats = isNode ? require('./stats.js') : root.IdlePM.stats;
  const tree = isNode ? require('./tree.js') : root.IdlePM.tree;
  const abilities = isNode ? require('./abilities.js') : root.IdlePM.abilities;
  const pms = isNode ? require('./pms.js') : root.IdlePM.pms;
  const api = factory(scoring, stats, tree, abilities, pms);
  if (isNode) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.engine = api; }
})(typeof self !== 'undefined' ? self : this, function (scoring, stats, T, AB, PMS) {
  'use strict';

  const DAYS = 5;
  const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  const KICKOFF_DAYS = 2;
  const EPS = 1e-9;
  const WORK_TOL = 1e-7;
  const RARITIES = ['C', 'B', 'A', 'S'];
  const RARITY_NAMES = { C: 'Common', B: 'Uncommon', A: 'Rare', S: 'Superior' };
  const CLOSEOUT_AT = 0.8; // tech tree closeout upgrades: the last 20% of a unit's work

  const is = function (state, pm) { return !!state.pm && state.pm.id === pm; }; // whose Project this is
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
  function deepFreeze(o) {
    Object.values(o).forEach(function (v) { if (v && typeof v === 'object') deepFreeze(v); });
    return Object.freeze(o);
  }
  function round2(n) { return Math.round(n * 100) / 100; }
  // An issue's amount as it is shown and applied (18.0): one decimal, and never rounded down to nothing (0 only when it is
  // 0 already: fully shielded or covered).
  function tenths(n) { const a = Math.abs(n); return a > 1e-9 ? Math.sign(n) * Math.max(1, Math.round(a * 10 + 1e-6)) / 10 : 0; }
  // "1 day", "1.5 days", "0.25 days": the one plural helper for player-facing day counts (15.1).
  // Issue and card text count workdays (17.0 step 5: issue lines say "workday(s)", as the cards do).
  function dayCount(n) { return n + (n === 1 ? ' workday' : ' workdays'); }

  // A Job's note (Issues v2 step 5: shown in its tooltip and the phone's details): only the last NOTES_KEPT are kept.
  const NOTES_KEPT = 5;
  function jobNote(job, text) {
    job.notes.push(text);
    if (job.notes.length > NOTES_KEPT) job.notes.splice(0, job.notes.length - NOTES_KEPT);
  }
  function passingCount(n) { return n + ' bonus passing' + (n === 1 ? '' : 's'); }

  // ---------- seeded random streams (mulberry32, state kept as integers) ----------
  function rand(state, stream) {
    let t = (state.rng[stream] = (state.rng[stream] + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function randInt(state, stream, range) { return range[0] + Math.floor(rand(state, stream) * (range[1] - range[0] + 1)); }
  function randDays(state, stream, range, scale) {
    return Math.max(0.05, Math.round((range[0] + rand(state, stream) * (range[1] - range[0])) * (scale || 1) * 20) / 20);
  }
  function pick(state, stream, list) { return list[Math.floor(rand(state, stream) * list.length)]; }

  // ---------- lookups ----------
  function stageIndex(state, id) { return state.config.stages.findIndex(function (s) { return s.id === id; }); }
  function stageById(state, id) { return state.config.stages[stageIndex(state, id)]; }
  function jobById(state, id) { return state.jobs.find(function (j) { return j.id === id; }); }
  // A PM's signature card is in no run's list, so nothing deals it: its definition is in pms.js (26.0).
  function family(state, id) { return state.config.cardFamilies.find(function (f) { return f.id === id; }) || PMS.card(id); }
  function weekMs(state) { return state.config.weekSeconds * 1000; }
  function dayMs(state) { return weekMs(state) / DAYS; }
  // The workday of the week, 0 to 4.
  function today(state) { return Math.min(DAYS - 1, Math.floor(state.simMs / dayMs(state) + 1e-6)); }
  function absNow(state) { return (state.week - 1) * weekMs(state) + state.simMs; }
  // Game time in weeks across the whole Project, never reset by a new year: ability cooldowns and lasting effects use it.
  // Between weeks (ready) it sits at the start of the coming week; at Friday close and in the reports, at the week's end.
  function gameWeeks(state) { return ((state.year || 1) - 1) * totalWeeks(state) + state.week - 1 + state.simMs / weekMs(state); }
  // Issue-added work still to do on one unit (the Job, or one housing): the issue part is the last part of the work.
  function issueLeft(unit) { return Math.max(0, Math.min(unit.issue || 0, unit.work - unit.progress)); }
  // A work cut (tree, same-hub perk) shrinks the issue-added part by the same factor.
  function cutWork(unit, f) { unit.work *= f; if (unit.issue) unit.issue *= f; }

  function nextStageId(state, job, id) {
    const stages = state.config.stages;
    for (let i = stageIndex(state, id) + 1; i < stages.length; i++) {
      if (stages[i].skippable && (job.permitRequired === false || job.reroute)) continue; // reroute: the ability, for this one move
      return stages[i].id;
    }
    return null;
  }

  // ---------- cards ----------
  // Every card is read through its definition (cards v2 format, config.js CARD_DEFS), kept in the run's own rules:
  // { id, stage, name, kind ('year' | 'week' | 'fiscal'), star, opening, ready, weeks, tiers, effects [{ hook, type, value,
  // if }], text, trigger, mechanic }. Build 17's save migration replaced every older run's list.
  function cardDef(state, id) { return family(state, id); }
  // A card's number for one effect: 'v' is the card's tier value (with its boosts), anything else is the effect's own number.
  // An effect with its own tiers (Overdesign's extra work: { C, B, A, S }) reads its number for the card's tier, unboosted
  // (rule 12: a downside never grows with a boost).
  function effectValue(state, card, eff) { return eff.value === 'v' ? cardValue(state, card) : eff.value === '-v' ? -cardValue(state, card) : eff.tiers ? eff.tiers[card.rarity] : eff.value; }
  // An effect's conditions (if), checked for one milestone and, where given, one Job.
  function effectApplies(state, eff, stageId, job, unit) {
    const c = eff.if;
    if (!c) return true;
    if (c.housings !== undefined && !(job && job.housings === c.housings)) return false;
    if (c.housingsAtLeast !== undefined && !(job && job.housings >= c.housingsAtLeast)) return false;
    if (c.size !== undefined && !(job && jobSize(state, job) === c.size)) return false;
    if (c.aged && !(job && job.aged[stageId])) return false;
    if (c.firstDays !== undefined && !(state.simMs < c.firstDays * dayMs(state) - EPS)) return false;
    if (c.sameHub && !(job && state.lastHub[stageId] === job.hub)) return false;
    if (c.bottleneck && bottleneck(state) !== stageId) return false;
    if (c.queueEmpty && queueOrder(state, c.queueEmpty).length > 0) return false;
    // Design's cards (17.0 step 3): the Job is from the hub of the last Job to finish the milestone (Copy-Paste
    // Engineering); it was sent back to the milestone (As-Built Library); a Risky choice on the milestone's issue was lost
    // this week (Plan B Route); every slot is busy (Busy Board); it is the oldest active Job there (Senior Drafter, rule
    // 16: first in the milestone's order, like the auto-clicks' target); the week's day (Deadline Panic: 3, Thursday).
    if (c.lastDoneHub && !(job && state.lastDoneHub && state.lastDoneHub[stageId] === job.hub)) return false;
    if (c.sentBack && !(job && job.sentBack > 0)) return false;
    // Issues v2 (As-Built Library): the Job is in the milestone a send-back sent it to, on that visit.
    if (c.backVisit && !(job && job.backVisit === stageId)) return false;
    if (c.lostRisky && !weekMarked(state, 'lost:' + stageId)) return false;
    if (c.full && freeSlots(state, stageId) > 0) return false;
    if (c.oldestActive && !(job && stageJobs(state, stageId).filter(function (j) { return activeCount(j) > 0; })[0] === job)) return false;
    if (c.weekday !== undefined && Math.min(DAYS - 1, Math.floor(state.simMs / dayMs(state) + EPS)) !== c.weekday) return false;
    // Permitting's cards (17.0 step 4): the week of the month (Fax Machine: 4; Permit Calendar: 'last'); 2+ Jobs from the
    // Job's hub in the milestone, itself included (Neighborhood Batch); another Job from its hub there (Blanket Week); the
    // Job waited 2+ workdays in the queue before it started (Long Wait Payoff).
    if (c.monthWeek !== undefined && weekOfMonth(state) !== (c.monthWeek === 'last' ? state.config.weeksPerMonth : c.monthWeek)) return false;
    if (c.hubCount !== undefined && !(job && stageJobs(state, stageId).filter(function (j) { return j.hub === job.hub; }).length >= c.hubCount)) return false;
    if (c.hubPeer && !(job && stageJobs(state, stageId).some(function (j) { return j !== job && j.hub === job.hub; }))) return false;
    if (c.longWait && !(job && job.waited2 && job.waited2[stageId])) return false;
    // Construction's cards (17.0 step 5): the month of the year (Summer Season: January = 1), from a number of workdays into
    // the week (Rain Delay), the Job's first housing (Aerial Strand Crew; the unit being worked), a Job the card handed on
    // (Inspector On Site: job.cardFlags 'by:<card>').
    if (c.months && c.months.indexOf(Math.floor((state.week - 1) / state.config.weeksPerMonth) + 1) < 0) return false;
    if (c.afterDays !== undefined && !(state.simMs >= c.afterDays * dayMs(state) - EPS)) return false;
    if (c.firstHousing && !(job && unit && job.h && job.h[0] === unit)) return false;
    if (c.byCard && !(job && job.cardFlags && job.cardFlags['by:' + c.byCard])) return false;
    // Activation's cards (17.0 step 6): days of the week (Night Owl NOC: 2 and 3, Wednesday and Thursday); the first week
    // of a month after a month close (Cutover Calendar; not the run's first week); a Job's housings after its first (Sweep
    // & Balance; the unit being worked); a Job that started the milestone without waiting in its queue (Hot Cut).
    if (c.weekdays && c.weekdays.indexOf(Math.min(DAYS - 1, Math.floor(state.simMs / dayMs(state) + EPS))) < 0) return false;
    if (c.afterClose && !(weekOfMonth(state) === 1 && (state.week > 1 || state.year > 1))) return false;
    if (c.laterHousing && !(job && unit && job.h && job.h.indexOf(unit) > 0)) return false;
    if (c.noWait && !(job && job.noWait && job.noWait[stageId])) return false;
    return true;
  }
  // The cards in effect whose effects of this hook and type act on a milestone now: [{ card, def, effect, value }].
  function cardEffects(state, hook, type, stageId, job, unit) {
    const out = [];
    activeCards(state).forEach(function (card) {
      const d = cardDef(state, card.familyId);
      if (d.kind === 'fiscal') return;
      d.effects.forEach(function (e) {
        // An effect acts on its card's milestone, or on the one it names (Ahead of Schedule's Design speed); Dana's on every one.
        if (!e.everyStage && (e.stage || d.stage) !== stageId) return;
        // A two-week card's week (Holiday Week: runWeek 1, then 2): its weeks left count down from the card's own weeks.
        if (e.if && e.if.runWeek !== undefined && (d.weeks || 1) - (card.weeks || 1) + 1 !== e.if.runWeek) return;
        if (e.hook === hook && e.type === type && effectApplies(state, e, stageId, job, unit)) out.push({ card: card, def: d, effect: e, value: effectValue(state, card, e) });
      });
    });
    return out;
  }
  function cardSum(state, hook, type, stageId, job, unit) {
    return cardEffects(state, hook, type, stageId, job, unit).reduce(function (sum, x) { return sum + x.value; }, 0);
  }
  // A stage card's value, with the tech tree's boosts (Build 16): Design Standards on Design perks, Ribbon Cutting's further
  // levels on week cards (added together). Whole numbers stay whole (slots too); the card's face shows the same number.
  // 17.0 (rule 7): a card that boosts other cards (Sheet Set Standards; later Audit Proof) is never boosted by another
  // booster (Design Standards, Sheet Set Standards, Audit Proof, Fiscal Close Champion): boosts only add together.
  function isBooster(f) { return (f.effects || []).some(function (e) { return e.hook === 'boost'; }); }
  function cardBoost(state, f) {
    const e = state.config.ends;
    if (f.kind === 'fiscal' || isBooster(f)) return 0;
    if (!e) return weekCardBoost(state, f);
    let pct = 0;
    const ds = T.endLevel(state, 'designPerks'), rc = T.endLevel(state, 'weekCards');
    if (ds && f.stage === 'design') pct += e.standards + e.standardsPer * (ds - 1);
    if (rc > 1 && f.kind === 'week') pct += e.ribbonPer * (rc - 1);
    return pct + weekCardBoost(state, f);
  }
  // Sheet Set Standards (rule 7): a perk that makes its milestone's week cards stronger (a boost effect weekCards, its value
  // in %), added to the tree's boosts. It reads its own value (a perk: no week-card boost of its own, so no loop).
  function weekCardBoost(state, f) {
    if (f.kind !== 'week') return 0;
    return state.equipped.reduce(function (a, card) {
      const d = cardDef(state, card.familyId);
      return d.kind === 'fiscal' ? a : d.effects.reduce(function (b, e) { return e.hook === 'boost' && e.type === 'weekCards' && (e.stage || d.stage) === f.stage ? b + effectValue(state, card, e) : b; }, a);
    }, 0);
  }
  function cardValue(state, card) {
    const f = cardDef(state, card.familyId);
    if (f.kind === 'fiscal') return null;
    const base = f.tiers[card.rarity], pct = cardBoost(state, f);
    if (!pct) return base;
    // A threshold (End-of-Week Flush): a boost lowers it (rule 12: boosts raise only the upside). A card with a step rounds
    // its boosted value to it (workdays and click multipliers 0.25, click rates 0.05; rule 1).
    if (f.lowerIsBetter) {
      const lo = base / (1 + pct / 100);
      // 17.0 step 4: workdays (Knows a Guy, Lucky Stamp) round to their step, never below one step.
      return f.step ? Math.max(f.step, Math.round(Math.floor(lo / f.step + 0.5 + 1e-9) * f.step * 100) / 100) : Math.floor(lo + 0.5 + 1e-9);
    }
    if (f.step) return Math.round(Math.floor(base * (1 + pct / 100) / f.step + 0.5 + 1e-9) * f.step * 100) / 100;
    return boostedValue(base, pct);
  }
  // A tier value with its boosts (% added together first): rounded once, whole numbers to whole (.5 rounds up), others to
  // 2 decimals (cards-v2.md section 5, fix 5). The tiny step keeps a .5 that floating point stores as .4999... rounding up.
  function boostedValue(base, pct) {
    if (!pct) return base;
    const v = base * (1 + pct / 100);
    return Number.isInteger(base) ? Math.floor(v + 0.5 + 1e-9) : Math.round(v * 100 + 1e-7) / 100;
  }
  // Fiscal Close Champion's further levels: Fiscal Close cards pay this much more (a share multiplier).
  function fiscalMult(state, f) {
    if (f && isBooster(f)) return 1;
    const lv = T.endLevel(state, 'champion'), e = state.config.ends;
    return lv > 1 && e ? 1 + e.championPer * (lv - 1) / 100 : 1;
  }
  // A run keeps the config it started with, card wording included. Wording that changed since is read from this build's
  // config for the same family and mechanic (15.1: Crew Check-In no longer says "hover"); values stay the run's own.
  function describeCard(state, card) {
    const f = cardDef(state, card.familyId), words = f;
    const stageName = f.stage ? stageById(state, f.stage).name : f.signature ? 'Signature' : 'Fiscal Close';
    // A word written "word(s)" reads singular when the card's value is 1 ("1 slot", "1 time a second"), plural otherwise.
    const v = cardValue(state, card), fm = f.kind === 'fiscal' ? fiscalMult(state, f) : 1;
    // A Fiscal Close card's wording has its shares as numbers ("worth 50%"): with Champion's boost they read the new share.
    const fiscal = function (s) {
      return fm === 1 ? s : (f.effects || []).reduce(function (t, x) {
        // 17.0 step 7: a cap on the share (Clearing Streak's 20%) is boosted with it.
        return ['share', 'cap'].reduce(function (u, k) {
          if (typeof x[k] !== 'number') return u;
          return u.replace(new RegExp('\\b' + Math.round(x[k] * 100) + '%'), Math.round(x[k] * fm * 1000) / 10 + '%');
        }, t);
      }, s);
    };
    const own = (f.effects || []).filter(function (x) { return x.tiers; })[0], w = own && card.rarity ? own.tiers[card.rarity] : null;
    const fill = function (s) { return fiscal(s.replace(/\{w\}/g, w).replace(/\{v\}/g, v).replace(/\{stage\}/g, stageName).replace(/([A-Za-z-]+)\(s\)/g, v === 1 ? '$1' : '$1s')); };
    return {
      familyId: f.id, name: f.name, category: f.kind === 'fiscal' ? 'fiscal' : f.signature ? 'signature' : 'stage', stage: stageName,
      rarity: card.rarity, rarityName: card.rarity ? RARITY_NAMES[card.rarity] : 'Scoring',
      effect: fill(words.text), trigger: fill(words.trigger),
      duration: f.ready ? 'Ready until used' : f.kind === 'week' ? 'Next week only' : 'Permanent perk',
      star: !!f.star
    };
  }
  function activeCards(state) { return state.equipped.concat(state.activeWeekCards); }
  // A stacking or streak card's running count, for its face where it is in play (the hand's hover face, the phone's
  // details, the Equipped tab; never the mini hand card): Spreadsheet of Truth "3 of 5 Jobs", Tribal Knowledge
  // "+4% (2 weeks)", Standard Details "+6% (3 Jobs)". null for any other card, or one not in play.
  function cardCounter(state, card) {
    const d = cardDef(state, card.familyId);
    if (!d || !activeCards(state).some(function (c) { return c.familyId === d.id; })) return null;
    if (d.kind === 'fiscal') return fiscalCounter(state, d);
    if (d.signature) return signatureCounter(state, d.signature);
    const st = state.cardStacks && state.cardStacks[d.id], n = st ? st.n : 0;
    for (let i = 0; i < d.effects.length; i++) {
      const e = d.effects[i];
      if (e.type === 'everyNth') return (n % e.every) + ' of ' + e.every + ' Jobs';
      // Permitting's (17.0 step 4): Clean Record's month so far, Speed Dial's pay this week, Fax Machine's next jam.
      if (e.type === 'cleanPay') return st && st.hit ? 'This month: not clean' : 'This month: clean so far';
      // Construction's (17.0 step 5): Safety Bonus's week so far, Crew Morale's bonus this week.
      // Activation's (17.0 step 6): First Light this week; Quiet Night's clears in its second week.
      if (e.type === 'firstRaw') return weekMarked(state, 'firstClear:' + d.id) ? 'This week: used' : 'This week: ready';
      if (e.type === 'quietClear' && (d.weeks || 1) - (card.weeks || 1) + 1 === 2) {
        const k = st && st.wk === state.year + ':' + state.week ? st.n : 0;
        return k + ' of ' + effectValue(state, card, e) + ' cleared';
      }
      if (e.type === 'weekCleanPay') return st && st.hit && st.wk === state.year + ':' + state.week ? 'This week: an issue, no pay' : 'This week: clean so far';
      if (e.type === 'perStack' && e.count === 'housing') {
        const k = st && st.wk === state.year + ':' + state.week ? st.n : 0;
        return '+' + round2(cardStackPct(state, card, d, e)) + '% (' + k + ' housing' + (k === 1 ? '' : 's') + ' this week)';
      }
      if (e.hook === 'click' && e.type === 'pay') return (st && st.wk === state.year + ':' + state.week ? st.n : 0) + ' of ' + e.cap + ' bonus this week';
      if (e.hook === 'stop' && e.if && typeof e.if.monthWeek === 'number') return nextJam(state, e.if.monthWeek, e.if.weekday || 0);
      if (e.type === 'perStack') {
        const k = Math.min(n, e.cap || Infinity), unit = e.count === 'finish' ? 'Job' : 'week';
        return '+' + round2(k * effectValue(state, card, e)) + '% (' + k + ' ' + unit + (k === 1 ? '' : 's') + ')';
      }
    }
    return null;
  }

  // The signature cards' (26.0, 26.1), while they are in the hand; null for one that counts nothing.
  function clearedToday(state) { return PMS.clearedToday(state, state.week + ':' + today(state)); }
  function interestNow(state) { return PMS.interest(state, state.bonusBank); }
  function signatureCounter(state, pm) {
    if (!PMS.inHand(state)) return null; // replaced: it counts nothing
    if (pm === 'jules') return 'Next click: +' + PMS.streak(state).pct + '%';
    if (pm === 'priya') { const p = pivot(state); return p ? p.text : null; }
    if (pm === 'rosalind') { const c = PMS.safeCount(state); return 'Safe choices: ' + c.n + '/' + c.of; }
    if (pm === 'mina') { const c = clearedToday(state); return 'Cleared today: ' + c.n + '. The next one pays +' + c.next + '%'; }
    if (pm === 'gordon') return 'On the bank now: +' + interestNow(state).amount;
    if (pm === 'peg') { const k = pegRerolls(state); return 'Free rerolls left this month: ' + k; }
    return null;
  }
  function pegFirst(state) { return PMS.firstReroll(state, reserveKey(state)); }
  function pegRerolls(state) { return PMS.rerolls(state, reserveKey(state)); } // her own free ones left this month
  // Priya's Pivot Table: the next week's issue as it is planned right now: { week, stage, day (0 to 4), text }, stage null when none
  // is planned. Null without the card, or while no plan is made (never after the opening pick).
  function pivot(state) {
    const p = state.nextIssuePlan;
    if (!is(state, 'priya') || !PMS.inHand(state) || !p || (state.runComplete && !fiscalYearView(state).won)) return null;
    const wpm = state.config.weeksPerMonth, when = state.config.months[Math.floor((p.week - 1) / wpm)].name + ' Week ' + ((p.week - 1) % wpm + 1);
    if (p.atMs === null) return { week: p.week, stage: null, day: null, text: when + ': no issue is planned' };
    const day = Math.min(DAYS - 1, Math.floor(p.atMs / dayMs(state) + EPS)), stage = stageById(state, p.stage).name;
    return { week: p.week, stage: p.stage, day: day, text: when + ': an issue in ' + stage + ' on ' + DAY_NAMES[day] };
  }

  // 17.0 step 7: Fiscal Close counters: Clean Sweep's qualifying weeks this month, Hub Hat Trick's best hub this week,
  // Clearing Streak's weeks in a row, Comeback Story's "behind after Week 3" once that week is settled.
  function fiscalCounter(state, d) {
    const e = (d.effects || [])[0], wpm = state.config.weeksPerMonth;
    if (!e) return null;
    const first = state.week - weekOfMonth(state) + 1;
    const settled = state.settlements.filter(function (s) { return s.week >= first && s.week <= state.week; });
    if (e.type === 'monthEveryWeek') {
      const ok = settled.filter(function (s) { return weekCounted(state, s) >= e.minJobs - 1e-9; }).length;
      return ok < settled.length ? 'This month: missed (a week had fewer than ' + e.minJobs + ' clears)' : 'This month: ' + ok + ' of ' + wpm + ' weeks with ' + e.minJobs + '+ clears';
    }
    if (e.type === 'hatTrick') {
      const by = {}, w = clearWeight(state);
      state.jobs.forEach(function (j) { if (j.clearedWeek === state.week && j.settledWeek === null) by[j.hub] = (by[j.hub] || 0) + w; });
      const best = Object.keys(by).reduce(function (a, h) { return Math.max(a, by[h]); }, 0);
      return 'Best hub this week: ' + Math.round(Math.min(best, e.minJobs) * 100) / 100 + ' of ' + e.minJobs + ' clears';
    }
    if (e.type === 'streak') {
      const st = state.cardStacks && state.cardStacks[d.id], last = state.settlements.length && state.settlements[state.settlements.length - 1].week === state.week ? absWeek(state) : absWeek(state) - 1;
      const n = st && st.wk === last ? st.n : 0;
      return 'Streak: ' + n + ' week' + (n === 1 ? '' : 's');
    }
    if (e.type === 'comeback') {
      const three = settled.filter(function (s) { return s.week < first + wpm - 1; });
      if (three.length < wpm - 1) return null;
      const raw = three.reduce(function (a, s) { return a + s.rawPassings; }, 0);
      return 'Behind after Week ' + (wpm - 1) + ': ' + (raw < e.below * monthView(state).target - 1e-9 ? 'yes' : 'no');
    }
    return null;
  }
  // 17.0 step 5: "in effect now" for a card whose effect switches on and off (the hand's ON tag; a downside's warning tag
  // and general note). An effect switches when it has a condition on the board, the day or the week (not one on a Job's
  // own make-up, which is always on for the Jobs it fits), counts Jobs in the queue (on while one waits) or stacks (on while
  // its bonus is above 0), or is a two-week card's week. A downside (no work, or a slowdown) that holds gives
  // { kind: 'warn', tag, note } (its effect's tag and note words, e.g. Fax Machine "JAMMED", "{stage} jammed today");
  // an upside { kind: 'on', tag: 'ON' }; otherwise null. Only while the week runs, and only for cards in play.
  const JOB_IF = ['housings', 'housingsAtLeast', 'size', 'aged', 'sameHub', 'lastDoneHub', 'sentBack', 'backVisit', 'oldestActive', 'longWait', 'hubPeer', 'firstHousing', 'byCard', 'laterHousing', 'noWait'];
  function cardStatus(state, card) {
    if (state.phase !== 'running' || !card) return null;
    const d = cardDef(state, card.familyId);
    if (!d || d.kind === 'fiscal' || !activeCards(state).some(function (c) { return c.familyId === d.id; })) return null;
    let on = false, warn = null;
    d.effects.forEach(function (e) {
      const st = e.everyStage ? bottleneck(state) : e.stage || d.stage, c = e.if || {};
      if (e.everyStage && !st) return; // no bottleneck now
      if (c.runWeek !== undefined && (d.weeks || 1) - (card.weeks || 1) + 1 !== c.runWeek) return;
      const board = {};
      Object.keys(c).forEach(function (k) { if (k !== 'runWeek' && k !== 'hubCount' && JOB_IF.indexOf(k) < 0) board[k] = c[k]; });
      const live = Object.keys(board).length > 0 || c.hubCount !== undefined || c.runWeek !== undefined ||
        e.type === 'perQueued' || e.type === 'perStack' || e.type === 'issueSlots';
      if (!live) return;
      let holds = effectApplies(state, { if: board }, st, null);
      if (holds && c.hubCount !== undefined) holds = stageJobs(state, st).some(function (j) { return effectApplies(state, { if: { hubCount: c.hubCount } }, st, j); });
      if (holds && e.type === 'perQueued') holds = queueOrder(state, st).length > 0;
      if (holds && e.type === 'perStack') holds = cardStackPct(state, card, d, e) > 0;
      if (holds && e.type === 'issueSlots') holds = state.tempMods.some(function (m) { return m.card === d.id && m.untilAbs > absNow(state) + EPS; });
      if (!holds) return;
      const down = e.type === 'noWork' || e.value === '-v' || (typeof e.value === 'number' && e.value < 0);
      if (down) { if (!warn) warn = e; } else on = true;
    });
    if (warn) {
      const stName = stageById(state, warn.stage || d.stage).name;
      const fill = function (t) { return t.replace(/\{stage\}/g, stName); };
      return { kind: 'warn', tag: warn.tag || (warn.type === 'noWork' ? 'STOPPED' : 'SLOWER'),
        note: d.name + ': ' + fill(warn.note || (warn.type === 'noWork' ? '{stage} does no work now' : '{stage} works slower now')) };
    }
    return on ? { kind: 'on', tag: 'ON' } : null;
  }
  // The downsides in effect now, for the general notes: "Fax Machine: Permitting jammed today".
  function cardWarnings(state) {
    return activeCards(state).map(function (c) { return cardStatus(state, c); }).filter(function (x) { return x && x.kind === 'warn'; })
      .map(function (x) { return x.note; });
  }
  // Fax Machine's next jam: the given weekday of the month's given week, this week until that day is over.
  function nextJam(state, wom, day) {
    const wpm = state.config.weeksPerMonth, m = weekOfMonth(state), dayName = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'][day];
    if (wom > wpm) return 'No jam (a month has ' + wpm + ' weeks)';
    const today = Math.min(DAYS - 1, Math.floor(state.simMs / dayMs(state) + EPS));
    const running = state.phase === 'running' || state.phase === 'ready';
    if (m === wom && state.phase === 'running' && today === day) return 'Jammed today';
    let week = state.week - m + wom;
    if (m > wom || (m === wom && !(running && today <= day))) week += wpm;
    if (week > totalWeeks(state)) return 'No more jams this year';
    const month = state.config.months[Math.floor((week - 1) / wpm)];
    return 'Next jam: ' + dayName + ', ' + month.name + ' Week ' + wom;
  }
  // Sum of one of today's shared mechanics for a stage across cards in effect (each family is unique, so no double-dipping).
  // The board's readouts use it; the rules read cards through their effects (cardSum).
  function perk(state, mechanic, stageId) {
    return activeCards(state).reduce(function (sum, card) {
      const f = cardDef(state, card.familyId);
      return f.kind !== 'fiscal' && f.mechanic === mechanic && f.stage === stageId ? sum + cardValue(state, card) : sum;
    }, 0);
  }
  // Rule 17: how many clears each Job clearing this week counts as against "N+ clears" (a scoring effect clearWeight with
  // the card's value, e.g. 1.5; several add their extra parts). 1 without such a card.
  function clearWeight(state) {
    return activeCards(state).reduce(function (w, card) {
      const d = cardDef(state, card.familyId);
      return (d.effects || []).reduce(function (a, e) { return e.hook === 'scoring' && e.type === 'clearWeight' ? a + effectValue(state, card, e) - 1 : a; }, w);
    }, 1);
  }
  function fiscalCards(state) {
    return activeCards(state).map(function (c) { return cardDef(state, c.familyId); })
      .filter(function (f) { return f.kind === 'fiscal'; })
      .map(function (f) {
        const fm = fiscalMult(state, f);
        return { id: f.id, name: f.name, effects: fm === 1 ? f.effects : f.effects.map(function (x) {
          const o = Object.assign({}, x, { share: Math.round(x.share * fm * 1e6) / 1e6 });
          if (typeof x.cap === 'number') o.cap = Math.round(x.cap * fm * 1e6) / 1e6;
          return o;
        }) };
      });
  }

  function stageSlots(state, stageId, own) { // own: without Spare Crew
    // Rule 8: cards never take a milestone below 1 slot (Capacity Committee, Borrowed Designer's Design -1). The floor is
    // for cards only: issues (tempMods) and abilities apply after it, as before.
    const add = cardEffects(state, 'slots', 'slotAdd', stageId);
    let slots = stageById(state, stageId).slots + T.value(state, stageId, 'slot') + add.reduce(function (a, x) { return a + Math.max(0, x.value); }, 0);
    const less = add.reduce(function (a, x) { return a + Math.min(0, x.value); }, 0);
    if (less) slots = Math.max(Math.min(slots, 1), slots + less);
    const now = absNow(state);
    // Issues v2: a slow or stop (speed, no add) never counts here.
    state.tempMods.forEach(function (m) { if (m.stage === stageId && typeof m.add === 'number' && m.untilAbs > now + EPS) slots += m.add; });
    slots = Math.max(0, Math.floor(slots));
    return !own && allCrews(state, stageId) ? Math.max(slots, unitsHere(state, stageId)) : slots;
  }
  // Every Job (housing) in a milestone, working or waiting.
  function unitsHere(state, stageId) { return stageJobs(state, stageId).reduce(function (a, j) { return a + activeCount(j) + queuedCount(j); }, 0); }

  // Speed bonuses are additive percentages on the stage's base speed.
  // unit (optional): the Job's unit of work (the Job, or one housing) for the tech tree's "last 20% of the work" upgrades.
  function speedBonus(state, job, stageId, unit) {
    const pct = cardSum(state, 'speed', 'speedPct', stageId, job, unit) + cardStackSpeed(state, job, stageId);
    return pct + treeSpeed(state, job, stageId, unit);
  }
  // Speed cards that count: per Job waiting in the milestone's queue (Peak Season Forecast, up to max Jobs) and per week
  // stacked (Tribal Knowledge, up to cap weeks: state.cardStacks).
  function cardStackSpeed(state, job, stageId) {
    let pct = 0;
    const perQ = cardEffects(state, 'speed', 'perQueued', stageId, job);
    if (perQ.length) {
      const q = queueOrder(state, stageId).length;
      perQ.forEach(function (x) { pct += x.value * Math.min(q, x.effect.max || q); });
    }
    cardEffects(state, 'speed', 'perStack', stageId, job).forEach(function (x) { pct += cardStackPct(state, x.card, x.def, x.effect); });
    return pct;
  }
  // A stacking card's bonus now: its value per stack, up to cap stacks (or capPct %, Crew Morale).
  function cardStackPct(state, card, d, e) {
    const st = state.cardStacks && state.cardStacks[d.id];
    const n = st ? (e.reset === 'week' && st.wk !== state.year + ':' + state.week ? 0 : st.n) : 0;
    const pct = effectValue(state, card, e) * Math.min(n, e.cap || Infinity);
    return e.capPct !== undefined ? Math.min(e.capPct, pct) : pct;
  }
  // Planning Offsite: the milestone does no work this week (its rate and its Follow Ups are 0). Issues v2: so does an issue's
  // `stop` while it lasts (spec 2.2; it stops Follow Ups and the automatic ones too, a `slow` does not).
  function stopped(state, stageId) { return !!stopBy(state, stageId); }
  // What stops the milestone now: the card's name, or the issue's title; null when it works.
  function stopBy(state, stageId) {
    const card = cardEffects(state, 'stop', 'noWork', stageId)[0];
    if (card) return card.def.name;
    const now = absNow(state), m = state.tempMods.find(function (x) { return x.stage === stageId && x.speed === 0 && x.untilAbs > now + EPS; });
    return m ? m.title || 'An issue' : null;
  }
  // Issues v2: the milestone's speed share from its issues' `slow`s (several multiply; a `stop` is 0).
  function issueSpeed(state, stageId) {
    const now = absNow(state);
    return state.tempMods.reduce(function (f, m) {
      return m.stage === stageId && typeof m.speed === 'number' && m.untilAbs > now + EPS && !(m.fromAbs > now + EPS) ? f * m.speed : f;
    }, 1);
  }
  // Step 5: the milestone's running issue slowdown for the board's tag and the general notes: { stage, kind ('stop' | 'slow'),
  // pct (slower by; 100 for a stop), days (workdays until it ends or changes, to 0.1, rounded up), titles } or null. A stop
  // wins over a slow; several slows multiply. Between weeks an effect that carries over keeps what it had left (leftMs).
  function issueEffect(state, stageId) {
    const now = absNow(state), run = state.phase === 'running';
    const left = function (m) { return !run && typeof m.leftMs === 'number' ? m.leftMs : m.untilAbs - now; };
    const wait = function (m) { return m.fromAbs === undefined ? 0 : !run && typeof m.fromLeftMs === 'number' ? m.fromLeftMs : m.fromAbs - now; };
    const all = state.tempMods.filter(function (m) { return m.stage === stageId && typeof m.speed === 'number' && left(m) > EPS; });
    const on = all.filter(function (m) { return !(wait(m) > EPS); }), stops = on.filter(function (m) { return m.speed === 0; });
    if (!on.length) return null;
    const list = stops.length ? stops : on;
    const ms = stops.length ? Math.max.apply(null, stops.map(left))
      : Math.min.apply(null, on.map(left).concat(all.filter(function (m) { return wait(m) > EPS; }).map(wait)));
    return { stage: stageId, kind: stops.length ? 'stop' : 'slow', pct: Math.round((1 - list.reduce(function (f, m) { return f * m.speed; }, 1)) * 100),
      days: Math.ceil(ms / dayMs(state) * 10 - 1e-6) / 10,
      titles: list.map(function (m) { return m.title || 'An issue'; }).filter(function (t, i, a) { return a.indexOf(t) === i; }) };
  }
  // The same as lines for the general notes: "Design 50% slower: Fish Friday", "Construction stopped: Ice storm".
  function issueWarnings(state) {
    return state.config.stages.map(function (st) {
      const x = issueEffect(state, st.id);
      return x && st.name + (x.kind === 'stop' ? ' stopped: ' : ' ' + x.pct + '% slower: ') + x.titles.join(', ');
    }).filter(Boolean);
  }
  // Tech tree speed: the start node and line 1's first upgrade, the housing-count upgrades, the aged-queue upgrade, the
  // closeout upgrades (once a unit is 80% done), Lessons Learned and Mobilized Crew. 0 with an empty tree.
  function treeSpeed(state, job, stageId, unit) {
    if (!state.tree || !T.any(state)) return 0;
    let pct = T.value(state, stageId, 'speed');
    pct += T.value(state, stageId, 'housings', function (e) {
      if (T.bySize(state, stageId)) return jobSize(state, job) === (e.max ? 'small' : 'big');
      return e.max ? job.housings <= e.max : job.housings >= e.min;
    });
    if (job.aged[stageId]) pct += T.value(state, stageId, 'aged');
    if (unit && unit.progress >= CLOSEOUT_AT * unit.work - WORK_TOL) pct += T.value(state, stageId, 'closeout');
    if (job.treeBoost && job.treeBoost[stageId]) pct += job.treeBoost[stageId];
    if (job.h && job.h.some(function (h) { return h.done; })) pct += T.value(state, stageId, 'mobilized');
    return pct;
  }
  function rate(state, job, stageId, unit) {
    if (stopped(state, stageId)) return 0;
    return stageById(state, stageId).speed * (1 + speedBonus(state, job, stageId, unit) / 100) * abilityRate(state, stageId) * markedRate(state, job, stageId) *
      issueSpeed(state, stageId) * DAYS / weekMs(state);
  }
  // Interns (rule 16): a Job marked as the card's (it started in the card's extra slot) works at the card's share of its
  // speed (at most all of it) until it leaves the milestone. 1 for every other Job.
  function markedRate(state, job, stageId) {
    const id = slotCardOf(job, stageId);
    if (!id) return 1;
    const x = cardEffects(state, 'speed', 'markedRate', stageId, job).filter(function (e) { return e.def.id === id; })[0];
    return x ? Math.min(100, x.value) / 100 : 1;
  }

  function weighted(state, stream, list, weight) {
    let r = rand(state, stream) * list.reduce((sum, item) => sum + weight(item), 0);
    for (const item of list) { r -= weight(item); if (r < 0) return item; }
    return list[list.length - 1];
  }
  // ---------- how a year's Jobs are made (Build 20; design/jobs.md) ----------
  // A Job is complete before it arrives; the milestones uncover it: passings on arrival, its housings once Design is half
  // done (learnHousings), the rest when Design is finished (revealDesign, reviewPermits). Until then `made` holds what is
  // not known yet, and only jobKnown says what may be shown. load (one number per housing) sets times only: it is never shown.
  // A year begun before Build 20 has no jobRules in its config and keeps Build 19's Jobs (scopedDefinition) to its end.
  function newJobs(state) { return !!(state.config.jobRules && state.config.scopedJobs && state.config.scopedJobs.enabled); }
  const lerp = function (range, t) { return range[0] + (range[1] - range[0]) * t; };
  // A random stream of its own for one part of a year's Jobs, from the seed, the year and the part's name: no draw made
  // anywhere else, and nothing the player does, can change it.
  function yearDraw(state, name) {
    let h = 2166136261;
    const text = state.seeds.scope + '|' + state.year + '|' + name;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return drawFrom({ rng: { local: h >>> 0 } }, 'local');
  }
  function drawFrom(roll, stream) { return function () { return rand(roll, stream); }; }
  function drawIndex(draw, weights) {
    let r = draw() * weights.reduce(function (a, b) { return a + b; }, 0);
    for (let i = 0; i < weights.length; i++) { r -= weights[i]; if (r < 0) return i; }
    return weights.length - 1;
  }
  // What kind of year it is: big (how many Jobs have 2+ housings), swing (how much busier the busy months are) and wave
  // (when they come, in months).
  function yearCharacter(state) {
    const draw = yearDraw(state, 'character');
    return { big: draw(), swing: draw(), wave: draw() * 12 };
  }
  function drawHousings(state, draw, year) {
    const h = state.config.jobRules.housings, m = lerp(h.bigYear, year.big);
    return 1 + drawIndex(draw, h.weights.map(function (w, i) { return i ? w * m : w; }));
  }
  // A year's scheduled Jobs: drawn sizes, busier and quieter months, then all scaled to the year's fixed total.
  function shapeYear(state, schedule) {
    const r = state.config.jobRules, year = yearCharacter(state), size = yearDraw(state, 'sizes'), draws = shapeDraws(state, 'year'), list = [];
    const swing = lerp(r.busy.swing, year.swing), weeks = totalWeeks(state);
    Object.keys(schedule).forEach(function (w) {
      const busy = 1 + swing * (w > r.busy.calmAfter ? r.busy.calm : 1) * Math.sin((w / weeks * 2 + year.wave / 6) * Math.PI);
      schedule[w].forEach(function (b) { b.jobs.forEach(function (def) {
        const n = drawHousings(state, size, year), sigma = r.passings.sigma[n - 1];
        const normal = Math.sqrt(-2 * Math.log(1 - size())) * Math.cos(2 * Math.PI * size());
        const each = Math.max(r.passings.range[0], Math.min(r.passings.range[1], r.passings.mean * Math.exp(sigma * normal - sigma * sigma / 2)));
        list.push({ def: def, housings: n, passings: n * each * busy });
      }); });
    });
    if (!list.length) return;
    const total = yearTotal(state), scale = total / list.reduce(function (a, x) { return a + x.passings; }, 0);
    list.forEach(function (x) { x.passings = Math.max(r.passings.min, Math.round(x.passings * scale)); });
    // What rounding (and the least size) left over goes to the largest Job, so the total is exact.
    const largest = list.reduce(function (a, x) { return x.passings > a.passings ? x : a; });
    largest.passings += total - list.reduce(function (a, x) { return a + x.passings; }, 0);
    list.forEach(function (x) { shapeJob(state, x.def, x.housings, x.passings, draws); });
  }
  // The Jobs the first week starts with, on top of the year's total.
  function shapeStarters(state, defs) {
    const r = state.config.jobRules, year = yearCharacter(state), size = yearDraw(state, 'starter sizes'), draws = shapeDraws(state, 'starter');
    defs.forEach(function (def) {
      const n = drawHousings(state, size, year);
      shapeJob(state, def, n, Math.round(n * lerp(r.starter.passings, size())), draws);
    });
  }
  // A reserve intake Job comes when the player's queue runs low, so it draws from the reserve's own stream. The Jobs of the
  // "Bring in a Job" pad follow the same size rules, from their own ('intake').
  function shapeReserve(state, def, stream) {
    const r = state.config.jobRules.reserve, draw = drawFrom(state, stream), n = 1 + drawIndex(draw, r.weights);
    shapeJob(state, def, n, Math.round(n * lerp(r.passings, draw())), { split: draw, lines: draw, load: draw, design: draw });
  }
  function shapeDraws(state, what) {
    const of = function (part) { return yearDraw(state, what + ' ' + part); };
    return { split: of('split'), lines: of('lines'), load: of('load'), design: of('design') };
  }
  const LINES = ['aerial', 'underground', 'both'], UNDERGROUND = { aerial: 0, both: 0.5, underground: 1 };
  // Passings over the housings, aerial or underground, the hidden load, and the seeds of what Design and the permit review find.
  function shapeJob(state, def, housings, passings, draws) {
    const r = state.config.jobRules, scale = def.workScale;
    // Each housing within `split` of an even share: random parts around their own mean, narrowed when one falls outside.
    const parts = Array.from({ length: housings }, function () { return lerp(r.passings.split, draws.split()); });
    const mean = parts.reduce(function (a, b) { return a + b; }, 0) / housings, most = Math.max(1e-9, Math.max.apply(null, parts.map(function (x) { return Math.abs(x - mean); })));
    const narrow = Math.min(1, (r.passings.split[1] - 1) / most);
    let left = passings;
    const kind = drawIndex(draws.lines, [r.lines.aerial, r.lines.underground, r.lines.mixed]);
    const none = draws.load() < r.load.none;
    def.housings = housings;
    def.passings = passings;
    def.housingDetails = parts.map(function (x, i) {
      const n = i === housings - 1 ? left : Math.round(passings / housings * (1 + (x - mean) * narrow));
      left -= n;
      return { scope: null, passings: n };
    });
    def.lines = def.housingDetails.map(function () { return kind < 2 ? LINES[kind] : housings === 1 ? 'both' : LINES[Math.min(2, Math.floor(draws.lines() * 3))]; });
    def.load = def.housingDetails.map(function (h) {
      const x = draws.load();
      return none ? 0 : Math.max(r.load.range[0], Math.min(r.load.range[1], Math.round(h.passings / r.load.perPassings * lerp(r.load.vary, x))));
    });
    def.designSeed = Math.floor(draws.design() * 4294967296);
    def.permitSeed = Math.floor(draws.design() * 4294967296);
    def.work.construction = def.lines.map(function () { return null; });
    def.work.activation = def.load.map(function (x) { return round2((r.work.activation + r.work.activationPerLoad * x) * scale); });
  }
  // Everything Design and the permit review will find: { scope (per housing), construction (workdays per housing), permits,
  // noPermit ('private' or 'nothing', when none), permit (workdays) }. Drawn once, as the Job arrives, from its own seeds.
  function madeOf(state, def) {
    const r = state.config.jobRules, names = state.config.scopedJobs.design, find = r.design, w = r.work;
    const roll = { rng: { design: def.designSeed, permit: def.permitSeed } }, hit = function (stream, chance) { return rand(roll, stream) < chance; };
    const found = def.housingDetails.map(function (h, i) {
      const big = Math.min(1, h.passings / find.bigAt), under = UNDERGROUND[def.lines[i]];
      const fiber = hit('design', find.fiber[def.housings > 1 ? 1 : 0] + find.fiberBig * big), coax = hit('design', find.coax + find.coaxBig * big);
      const pedestal = hit('design', find.pedestal) && under > 0 && def.load[i] > 0;
      const work = (1 + w.underground * under) * (w.size[0] + w.size[1] * Math.min(w.sizeMax, h.passings / w.sizeAt)) *
        (w.base + w.fiber * fiber + w.coax * coax + w.pedestal * pedestal) * w.construction;
      return { under: under, line: fiber || coax, pedestal: pedestal, scope: [fiber && names.fiber, coax && names.coax, pedestal && names.pedestal].filter(Boolean),
        days: randDays(roll, 'design', state.config.jobGen.workDays.construction, work * def.workScale) };
    });
    const p = r.permits, any = function (test) { return found.some(test); }, permits = [];
    if (any(function (x) { return x.under > 0 && x.line; }) && hit('permit', p.bore)) permits.push('Bore');
    if (any(function (x) { return x.pedestal; })) permits.push(hit('permit', p.vault) ? 'Vault' : 'Pedestals');
    if (any(function (x) { return x.under < 1 && x.line; }) && hit('permit', p.overlash)) permits.push('Overlash');
    if (any(function (x) { return x.under < 1; }) && hit('permit', p.power)) permits.push('Power supply');
    if (hit('permit', p.traffic)) permits.push('Traffic plan');
    if (hit('permit', p.bus)) permits.push('Bus stop');
    if (hit('permit', p.streetcar)) permits.push('Streetcar line');
    const own = hit('permit', p.privateProperty), kept = own ? [] : permits.slice(0, p.most);
    return { scope: found.map(function (x) { return x.scope; }), construction: found.map(function (x) { return x.days; }), permits: kept,
      noPermit: kept.length ? null : own ? 'private' : 'nothing', permit: kept.length ? round2(def.work.permit * w.permit * (1 + w.permitMore * (kept.length - 1))) : 0 };
  }
  // What the player may see of a Job: { housings, scope (aerial or underground, the work and the permits), lines ('aerial',
  // 'underground' or 'mixed' once the scope is known; null before, and for a Job without that data) }. Every tile, tooltip
  // and label asks this first.
  function jobKnown(job) {
    const scope = !job.scoped || !!job.scopeRevealed, l = job.load && scope ? job.lines : null;
    return { housings: !job.load || !!job.housingsKnown, scope: scope, lines: !l ? null : l[0] !== 'both' && l.every(function (x) { return x === l[0]; }) ? l[0] : 'mixed' };
  }
  // Its housings are known once Design is half done, and stay known: an issue's extra work or a send-back hides nothing.
  function learnHousings(state) {
    state.jobs.forEach(function (j) {
      if (j.load && !j.housingsKnown && j.stage === 'design' && j.cur && j.cur.progress >= state.config.jobRules.housingsAt * j.cur.work - WORK_TOL) j.housingsKnown = true;
    });
  }
  // Capacity Engineering and Design come before the housings are known: their cards and upgrades go by passings.
  function jobSize(state, job) { return job.passings > state.config.jobRules.bigOver ? 'big' : 'small'; }

  // ---------- Build 19's Jobs (years that began before Build 20) ----------
  function scopedDefinition(state, old, limits, stream) {
    const cfg = state.config.scopedJobs;
    if (!cfg || !cfg.enabled) return old;
    const g = state.config.jobGen, scale = limits.workScale || 1;
    const weights = cfg.housingWeights;
    const counts = weights.map((_, i) => i + 1);
    const housings = weighted(state, stream, counts, n => weights[n - 1]);
    const band = weighted(state, stream, cfg.passingBands, x => x.weight);
    const details = Array.from({length: housings}, () => ({scope: null,
      passings: Math.min(cfg.maxPassings, randInt(state, stream, band.passings))}));
    const w = g.workDays;
    return Object.assign({}, old, {housings, housingDetails: details, scoped: true,
      designSeed: Math.floor(rand(state, stream) * 4294967296),
      permitSeed: Math.floor(rand(state, stream) * 4294967296), workScale: scale,
      passings: details.reduce((n, h) => n + h.passings, 0), permitRequired: null,
      work: {ce: old.work.ce, design: old.work.design, permit: old.work.permit,
        construction: Array(housings).fill(null),
        activation: details.map(() => randDays(state, stream, w.activation, scale))}});
  }
  function revealDesign(state, job) {
    if (!job.scoped || job.scopeRevealed) return;
    const d = state.config.scopedJobs.design;
    if (job.made) {
      job.housingDetails.forEach(function (h, i) { h.scope = job.made.scope[i]; });
      job.work.construction = job.made.construction;
      job.housingsKnown = true;
      describeScope(job, d);
      return;
    }
    const roll = {rng: {local: job.designSeed}};
    const avg = job.passings / job.housings;
    const heavy = job.housings >= d.heavyMinHousings &&
      (avg >= d.heavyMinAverage || job.passings >= d.heavyMinTotal);
    let peak = 0;
    job.housingDetails.forEach((h, i) => {
      if (h.passings > job.housingDetails[peak].passings) peak = i;
      const p = h.passings;
      const fiberOdds = p >= 480 ? 0.95 : p >= 230 ? 0.75 : p >= 155 ? 0.40 : p >= 100 ? 0.10 : 0.015;
      const coaxOdds = p >= 480 ? 0.90 : p >= 230 ? 0.72 : p >= 155 ? 0.52 : p >= 100 ? 0.30 : p >= 70 ? 0.12 : 0.04;
      const fiber = rand(roll,'local') < fiberOdds;
      const coax = rand(roll,'local') < coaxOdds;
      const pedestal = rand(roll,'local') < (fiber || coax ? 0.29 : 0.025);
      h.scope = [fiber && d.fiber, coax && d.coax, pedestal && d.pedestal].filter(Boolean);
    });
    if (heavy && !job.housingDetails.some(h => h.scope.includes(d.fiber))) job.housingDetails[peak].scope.unshift(d.fiber);
    describeScope(job, d);
    job.work.construction = job.housingDetails.map(h => randDays(roll, 'local', state.config.jobGen.workDays.construction,
      job.workScale * (0.64 + 1.18 * h.scope.includes(d.fiber) + 0.56 * h.scope.includes(d.coax) + 0.40 * h.scope.includes(d.pedestal))));
  }
  // The scope in words and the Job's weight in the issue draw.
  function describeScope(job, d) {
    const counts = label => job.housingDetails.filter(h => h.scope.includes(label)).length;
    const fibers = counts(d.fiber), coaxes = counts(d.coax), peds = counts(d.pedestal);
    job.complexity = fibers ? (coaxes ? 'Fiber + coax build' : 'Fiber build') : coaxes ? 'Coax build' : peds ? 'Pedestal work' : 'Light field work';
    job.exposure = 1 + 0.5 * fibers + 0.23 * coaxes + 0.15 * peds;
    job.scopeRevealed = true;
  }
  function reviewPermits(state, job) {
    if (!job.scoped || job.permitRequired !== null) return;
    if (job.made) {
      job.permits = job.made.permits;
      job.noPermit = job.made.noPermit;
      job.permitRequired = job.permits.length > 0;
      job.work.permit = job.made.permit;
      job.exposure += 0.2 * job.permits.length;
      delete job.made;
      return;
    }
    const cfg = state.config.scopedJobs, d = cfg.design, r = cfg.permitReview;
    const roll = {rng: {local: job.permitSeed}};
    const scope = job.housingDetails.flatMap(h => h.scope);
    const fiber = scope.includes(d.fiber), coax = scope.includes(d.coax), pedestal = scope.includes(d.pedestal);
    const odds = Math.min(r.maxChance, (fiber ? r.fiberChance : coax ? r.coaxChance : pedestal ? r.pedestalChance : r.lightChance) +
      (job.housings - 1) * r.extraHousingChance);
    const permits = [];
    if (rand(roll,'local') < odds) {
      permits.push(fiber ? (rand(roll, 'local') < 0.55 ? 'Bore' : 'Overlash') : coax || pedestal ? 'Right-of-way' : 'Access');
      if (rand(roll, 'local') < (fiber ? 0.65 : coax || pedestal ? 0.43 : 0.22)) permits.push('Traffic control');
      if (fiber && job.housings >= 3 && rand(roll, 'local') < 0.38) permits.push(permits[0] === 'Bore' ? 'Overlash' : 'Bore');
    }
    job.permits = permits;
    job.permitRequired = permits.length > 0;
    job.work.permit = job.permitRequired ? round2(job.work.permit * (1 + 0.28 * (permits.length - 1))) : 0;
    job.exposure += 0.2 * permits.length;
  }
  // ---------- legacy generation (also preserves the arrival stream) ----------
  function genJob(state, limits, baseStream = 'arrivals', scopeStream = 'scope') {
    const g = state.config.jobGen;
    const housings = randInt(state, baseStream, limits.housings || g.housings);
    const permitRequired = rand(state, baseStream) < (limits.permitChance !== undefined ? limits.permitChance : g.permitChance);
    const scale = limits.workScale || 1;
    const w = g.workDays;
    const def = {
      hub: pick(state, baseStream, g.hubs),
      name: pick(state, baseStream, g.streets) + ' ' + pick(state, baseStream, g.suffixes),
      housings: housings,
      passings: 0,
      permitRequired: permitRequired,
      work: { ce: randDays(state, baseStream, w.ce, scale), design: randDays(state, baseStream, w.design, scale),
        permit: randDays(state, baseStream, w.permit, scale), construction: [], activation: [] }
    };
    for (let h = 0; h < housings; h++) {
      def.passings += randInt(state, baseStream, g.passingsPerHousing);
      def.work.construction.push(randDays(state, baseStream, w.construction, scale));
      def.work.activation.push(randDays(state, baseStream, w.activation, scale));
    }
    if (newJobs(state)) return Object.assign(def, { scoped: true, workScale: scale, permitRequired: null }); // the rest: shapeJob
    const permitWork = def.work.permit;
    if (!permitRequired) def.work.permit = 0;
    const scoped = scopedDefinition(state, Object.assign({}, def, {work: Object.assign({},def.work,{permit:permitWork})}), limits, scopeStream);
    return state.config.scopedJobs && state.config.scopedJobs.enabled ? scoped : def;
  }

  function newJobId(state) { return 'Job-' + (state.nextId++); }

  function materializeJob(state, def) {
    const housings = Math.max(1, def.housings || 1);
    const work = clone(def.work);
    ['construction', 'activation'].forEach(function (k) {
      if (!Array.isArray(work[k])) work[k] = new Array(housings).fill(work[k]);
    });
    const job = {
      id: def.id || newJobId(state), name: def.name || 'Fictional Job', hub: def.hub, passings: def.passings, basePassings: def.passings,
      housings: housings, permitRequired: def.scoped ? null : def.permitRequired !== false, work: work, extra: {},
      scoped: !!def.scoped, scopeRevealed: !def.scoped, permits: null,
      designSeed: def.designSeed, permitSeed: def.permitSeed, workScale: def.workScale,
      housingDetails: def.housingDetails ? clone(def.housingDetails) : null, complexity: def.complexity || null, exposure: def.exposure || 1, reserveIntake: !!def.reserveIntake,
      stage: null, seq: 0, enteredAbs: 0, cur: null, h: null, started: {}, aged: {}, signOffs: [], notes: [],
      arrivedWeek: state.week, arrivedAbs: absNow(state), clearedWeek: null, clearedAtMs: null, settledWeek: null
    };
    if (def.padJob) job.padJob = true;
    if (def.load) {
      job.lines = def.lines.slice(); job.load = def.load.slice(); job.housingsKnown = false;
      if (def.scoped) job.made = madeOf(state, def);
    }
    state.jobs.push(job);
    makeSpecial(state, job, def);
    enterStage(state, job, state.config.stages[0].id);
    return job;
  }

  function scheduledJobs(schedule) {
    return Object.keys(schedule).reduce(function (a, w) { return a + schedule[w].reduce(function (n, b) { return n + b.jobs.length; }, 0); }, 0);
  }
  // A later year has `want` scheduled Jobs: more join deliveries drawn from a stream of their own, or some leave them (a week
  // keeps its least). Then the Jobs are numbered again, in the order they arrive.
  function matchCount(state, schedule, want) {
    const draw = yearDraw(state, 'more Jobs'), least = state.config.arrivals.minJobsPerWeek, all = [];
    const first = state.nextId - scheduledJobs(schedule);
    Object.keys(schedule).forEach(function (w) { schedule[w].forEach(function (b) { all.push({ batch: b, week: schedule[w] }); }); });
    const some = function (list) { return list[Math.floor(draw() * list.length)]; };
    for (let n = scheduledJobs(schedule); n < want; n++) some(all).batch.jobs.push(genJob(state, {}));
    for (let n = scheduledJobs(schedule); n > want; n--) {
      const spare = all.filter(function (x) { return x.batch.jobs.length > 1 && x.week.reduce(function (a, b) { return a + b.jobs.length; }, 0) > least; });
      if (!spare.length) break;
      some(spare).batch.jobs.pop();
    }
    state.nextId = first;
    Object.keys(schedule).forEach(function (w) { schedule[w].forEach(function (b) { b.jobs.forEach(function (d) { d.id = newJobId(state); }); }); });
  }

  // before: how many Jobs the year before had (none for the first year, which is as it is drawn).
  function buildSchedule(state, before) {
    const cfg = state.config;
    const a = cfg.arrivals;
    const schedule = {};
    for (let w = 1; w <= totalWeeks(state); w++) {
      const batches = [];
      const count = randInt(state, 'arrivals', a.batchesPerWeek);
      for (let b = 0; b < count; b++) {
        batches.push({ atMs: Math.round(rand(state, 'arrivals') * a.windowEnd * weekMs(state)), size: randInt(state, 'arrivals', a.batchSize) });
      }
      let total = batches.reduce(function (s, b) { return s + b.size; }, 0);
      if (total < a.minJobsPerWeek) {
        if (!batches.length) batches.push({ atMs: Math.round(rand(state, 'arrivals') * a.windowEnd * weekMs(state)), size: 0 });
        batches[batches.length - 1].size += a.minJobsPerWeek - total;
      }
      batches.sort(function (x, y) { return x.atMs - y.atMs; });
      schedule[w] = batches.map(function (b) {
        const defs = [];
        for (let i = 0; i < b.size; i++) { const d = genJob(state, {}); d.id = newJobId(state); defs.push(d); }
        return { atMs: b.atMs, jobs: defs };
      });
    }
    if (before && newJobs(state)) matchCount(state, schedule, Math.round(before * cfg.years.jobsGrowth));
    if (newJobs(state)) shapeYear(state, schedule);
    return schedule;
  }

  // ---------- setup ----------
  function createGame(config, opts) {
    opts = opts || {};
    const cfg = clone(config);
    if (opts.weekSeconds) cfg.weekSeconds = opts.weekSeconds;
    const seeds = Object.assign({}, cfg.seeds);
    if (opts.seed !== undefined) {
      seeds.arrivals = opts.seed; seeds.issues = opts.seed * 31 + 7; seeds.draft = opts.seed * 131 + 17; seeds.opening = opts.seed * 733 + 29;
      seeds.risk = opts.seed * 977 + 41; seeds.reroll = opts.seed * 389 + 53;
    }
    seeds.scope = ((seeds.arrivals ^ 0x7d315a0b) >>> 0);
    Object.assign(seeds, opts.seeds || {});
    const state = {
      config: cfg,
      seeds: seeds,
      rng: { arrivals: seeds.arrivals >>> 0, issues: seeds.issues >>> 0, draft: seeds.draft >>> 0, opening: seeds.opening >>> 0,
        risk: seeds.risk >>> 0, reroll: seeds.reroll >>> 0, scope: seeds.scope >>> 0,
        reserve: (seeds.scope ^ 0x5c39a221) >>> 0, reserveBase: (seeds.scope ^ 0x1234bd80) >>> 0, ends: endsSeed(seeds), cards: cardsSeed(seeds), special: specialSeed(seeds), intake: intakeSeed(seeds) },
      tokens: cfg.rerolls.startTokens,
      lastIssueResult: null,
      week: 1, // run-wide week number; month and week-of-month are derived
      phase: 'ready', // [opening ->] ready -> running -> friday -> draft | recap (month close) -> draft -> ready
      paused: false,
      issue: null,
      simMs: 0,
      lastRealMs: null,
      timeSpeed: 1,
      jobs: [],
      nextId: cfg.jobGen.idStart,
      seq: 0,
      schedule: null,
      arrivalCursor: 0,
      reserveCount: 0, reserveCheckMs: Infinity,
      intake: newIntake(cfg.intakePad), // the "Bring in a Job" pad
      issuePlan: null, // this week's issue still to happen: { atMs, stage, templateId }
      weekPlan: null, // Build 18: this week's plan as made (Forecast reads it; a called-off issue keeps its reason)
      nextIssuePlan: null, // the issue plan of the coming week, decided a week ahead (see planIssue)
      issueSeenYear: [], issueLast: {}, // Build 18: issues seen this year, the last one in each milestone (repeats, spec 1.4)
      funSeen: [], funEver: [], // Build 18: fun issues seen since the pool last rotated, and in the whole run (spec 1.5)
      issueLog: [],
      tempMods: [],
      lastHub: {},
      equipped: [],
      activeWeekCards: [],
      nextWeekCards: [],
      readyCards: [], // Build 17: "next issue" / "next Risky roll" week cards, ready until used (rule 14)
      lastDraft: [], // Build 17: the families shown in the previous draft (dealt less often in the next one)
      settlements: [],
      totals: { rawPassings: 0, bonusPassings: 0 }, // current month only (bonus includes the month-end payout)
      runTotals: { rawPassings: 0, bonusPassings: 0 }, // current year
      bonusBank: 0, // bonus passings banked; carries over to the next year, never counts towards a goal
      year: 1,
      pastYears: [], // [{ year, goal, raw, bonus, monthsMet }] for the years already played in this Project
      yearStartTokens: cfg.rerolls.startTokens,
      monthResults: [],
      runComplete: false,
      openingDealt: false,
      opening: null,
      draft: null,
      recap: null,
      stats: stats.create(cfg), // counters only; see stats.js. Never read by the rules.
      tree: T.create(), // the tech tree: kept for the whole Project (see tree.js)
      cardReserve: newCardReserve(), // Build 16: Construction Manager's reserved draft card (kept for the whole Project)
      abilities: newAbilities(), // Build 14: slots, cooldowns and running effects (kept for the whole Project)
      special: newSpecial() // Build 19: Special Jobs, this year's weeks and what is going on (see "Special Jobs")
    };
    if (opts.pm) { state.pm = PMS.create(opts.pm); PMS.startYear(state); if (opts.pm === 'vic') state.rng.coin = coinSeed(seeds); } // 26.0: no PM, no state.pm
    const starterDefs = cfg.starter.jobs ? cfg.starter.jobs.map(clone)
      : Array.from({ length: cfg.starter.count }, function () { return genJob(state, cfg.starter); });
    if (!cfg.starter.jobs && newJobs(state)) shapeStarters(state, starterDefs);
    starterDefs.forEach(function (d) { materializeJob(state, d); });
    state.schedule = buildSchedule(state);
    planSpecials(state);
    fillSlots(state);
    return state;
  }

  // ---------- stage entry, queues, slots ----------
  // Issues v2: job.redo[stage] (a send-back's work there, instead of the Job's own work), job.parked[stage] (the units a
  // send-back took it away from, restored as they were: no onEnter cards again) and job.extraOnce[stage] (`later` work
  // added once, on the first housing) are read and cleared here.
  function takeMark(job, key, stageId) {
    const o = job[key];
    if (!o || o[stageId] === undefined) return undefined;
    const v = o[stageId];
    delete o[stageId];
    if (!Object.keys(o).length) delete job[key];
    return v;
  }
  function enterStage(state, job, stageId, opts) {
    opts = opts || {};
    const st = stageById(state, stageId);
    const extra = job.extra[stageId] || 0;
    job.extra[stageId] = 0;
    const once = takeMark(job, 'extraOnce', stageId) || 0, redo = takeMark(job, 'redo', stageId), parked = takeMark(job, 'parked', stageId);
    leaveStage(job);
    job.stage = stageId;
    job.enteredAbs = absNow(state);
    // A Job coming back to a milestone it was sent back from goes to the front of the queue (it had started there).
    if (opts.front || parked) {
      const q = stageJobs(state, stageId).filter(function (j) { return j !== job; });
      job.seq = (q.length ? Math.min.apply(null, q.map(function (j) { return j.seq; })) : state.seq) - 1;
      behindBumped(state, job, stageId);
    } else {
      job.seq = ++state.seq;
      // Tech tree Hub Batching: a Job joins the queue right after the last queued Job from its hub.
      if (state.tree && T.value(state, stageId, 'hubBatch')) {
        const q = queueOrder(state, stageId).filter(function (j) { return j !== job && !isBoss(j); });
        let last = -1;
        q.forEach(function (j, i) { if (j.hub === job.hub) last = i; });
        if (last >= 0 && last < q.length - 1) job.seq = (q[last].seq + q[last + 1].seq) / 2;
      }
      placeByCard(state, job, stageId);
    }
    if (parked) {
      job.cur = parked.cur || null;
      job.h = parked.h || null;
      const open = job.cur ? [job.cur] : job.h.filter(function (h) { return !h.done; });
      open.forEach(function (u, i) { const d = extra + (i === 0 ? once : 0); u.work += d; u.issue = (u.issue || 0) + d; });
      return;
    }
    if (st.level === 'job') {
      const own = redo !== undefined ? redo : job.work[stageId], add = extra + once;
      job.cur = { work: (opts.work !== undefined ? opts.work : own) + add, progress: 0, active: false, issue: (opts.issue || (redo !== undefined ? redo : 0)) + add };
      job.h = null;
      if (job.permitKept && stageId === 'permit') { job.cur.progress = Math.min(job.permitKept, job.cur.work * 0.95); delete job.permitKept; }
      if (stageId === 'permit') { delete job.permitBack; delete job.permitWas; }
    } else {
      job.cur = null;
      job.h = job.work[stageId].map(function (w, i) { const add = extra + (i === 0 ? once : 0); return { work: w * buildShare(job, stageId) + add, progress: 0, active: false, done: false, issue: add }; });
      // Material Stockpile: a Job arriving in the milestone starts its first housing part done (at most 95%).
      const fd = cardEffects(state, 'onEnter', 'firstDone', stageId, job);
      if (fd.length && job.h.length) {
        const pct = Math.min(95, fd.reduce(function (a, x) { return a + x.value; }, 0));
        job.h[0].progress = Math.max(job.h[0].progress, job.h[0].work * pct / 100);
        jobNote(job, st.name + ': ' + fd[0].def.name + ' first housing ' + pct + '% done');
      }
      // Pre-Provisioned: every housing part done (at most 95%).
      const ad = cardEffects(state, 'onEnter', 'allDone', stageId, job);
      if (ad.length) {
        const pct = Math.min(95, ad.reduce(function (a, x) { return a + x.value; }, 0));
        job.h.forEach(function (h) { h.progress = Math.max(h.progress, h.work * pct / 100); });
        jobNote(job, st.name + ': ' + ad[0].def.name + ' started ' + pct + '% done');
      }
    }
  }

  // A Job leaving its milestone drops that milestone's extra-slot mark (rule 16) and the player's reorder (rule 4).
  function leaveStage(job) {
    // Issues v2: the mark of a visit a send-back caused ends as the Job leaves that milestone.
    if (job.backVisit && job.backVisit === job.stage) delete job.backVisit;
    delete job.bumped;
    ['slotCard', 'moved'].forEach(function (k) {
      if (!job[k]) return;
      delete job[k][job.stage];
      if (!Object.keys(job[k]).length) delete job[k];
    });
  }
  // Rule 4: a queue-order card (a queueOrder effect: rule fewestPassings, or multiFirst, multi-housing
  // Jobs before single ones) places a Job when it enters the queue. Hub Batching goes first (a Job it placed only moves
  // within its own hub's run), then the card's rule, then oldest-first (a tie never passes). The card never moves a Job
  // and never places one ahead of a Job the player moved, or of one already started.
  const QUEUE_RULES = {
    smallestFirst: function (j) { return j.housings; }, // years begun before Build 20
    fewestPassings: function (j) { return j.passings; },
    multiFirst: function (j) { return j.housings >= 2 ? 0 : 1; }
  };
  function placeByCard(state, job, stageId) {
    const rule = cardEffects(state, 'queueOrder', 'place', stageId).map(function (x) { return QUEUE_RULES[x.effect.rule]; }).filter(Boolean)[0];
    if (!rule) return;
    const q = queueOrder(state, stageId).filter(function (j) { return j !== job && !isBoss(j); });
    const hubRun = state.tree && T.value(state, stageId, 'hubBatch') && q.some(function (j) { return j.hub === job.hub; });
    const ahead = q.filter(function (j) { return j.seq < job.seq; });
    let at = ahead.length;
    for (let i = ahead.length - 1; i >= 0; i--) {
      const j = ahead[i];
      if ((j.moved && j.moved[stageId]) || j.bumped || activeCount(j) > 0 || (hubRun && j.hub !== job.hub) || !(rule(job) < rule(j))) break;
      at = i;
    }
    if (at === ahead.length) return;
    job.seq = at > 0 ? (ahead[at - 1].seq + ahead[at].seq) / 2 : ahead[at].seq - 1;
  }

  function stageJobs(state, stageId) {
    // Special Jobs: an Escalation is first in every queue, whatever moved the others (sending back, cards, dragging).
    return state.jobs.filter(function (j) { return j.stage === stageId; }).sort(function (a, b) { return isBoss(b) - isBoss(a) || a.seq - b.seq || (a.id < b.id ? -1 : 1); });
  }
  function activeCount(job) {
    if (job.cur) return job.cur.active ? 1 : 0;
    return job.h ? job.h.filter(function (h) { return h.active; }).length : 0;
  }
  function queuedCount(job) {
    if (job.cur) return job.cur.active ? 0 : 1;
    return job.h ? job.h.filter(function (h) { return !h.active && !h.done; }).length : 0;
  }
  function queueOrder(state, stageId) { return stageJobs(state, stageId).filter(function (j) { return queuedCount(j) > 0; }); }

  function onFirstStart(state, job, stageId) {
    if (job.started[stageId]) return;
    job.started[stageId] = true;
    // Peak-Hour Snapshot: the first Job to start the milestone this week starts that far along.
    const head = cardEffects(state, 'onStart', 'headStart', stageId, job);
    if (head.length && !cardWeekFlag(state, 'headStart:' + stageId)) {
      const pct = Math.min(95, head.reduce(function (a, x) { return a + x.value; }, 0));
      (job.cur ? [job.cur] : job.h.filter(function (h) { return !h.done; })).forEach(function (u) { u.progress = Math.max(u.progress, u.work * pct / 100); });
      jobNote(job, stageById(state, stageId).name + ': ' + head[0].def.name + ' started ' + pct + '% done');
    }
    const streak = cardSum(state, 'onStart', 'workCut', stageId, job);
    if (streak) {
      const f = 1 - streak / 100;
      if (job.cur) cutWork(job.cur, f);
      else job.h.forEach(function (h) { if (!h.done) cutWork(h, f); });
      jobNote(job, stageById(state, stageId).name + ': same-hub streak -' + streak + '% work');
    }
    cardsOnStart(state, job, stageId);
    treeOnStart(state, job, stageId, state.lastHub[stageId] === job.hub);
    state.lastHub[stageId] = job.hub;
    if (absNow(state) - job.enteredAbs >= dayMs(state) - EPS) job.aged[stageId] = true;
    // Long Wait Payoff reads a wait of 2+ workdays (a mark only when it happened).
    if (absNow(state) - job.enteredAbs >= 2 * dayMs(state) - EPS) (job.waited2 = job.waited2 || {})[stageId] = true;
    // Hot Cut reads a start the moment the Job arrived (a start at a week's first moment waited over the weekend). Marked
    // only while a card reads it, so saves without one stay as they were.
    if (absNow(state) - job.enteredAbs <= EPS && state.simMs > EPS && readsIf(state, stageId, 'noWait')) (job.noWait = job.noWait || {})[stageId] = true;
  }
  // A card in play with an effect on the milestone that has this condition.
  function readsIf(state, stageId, key) {
    return activeCards(state).some(function (c) { const d = cardDef(state, c.familyId); return (d.effects || []).some(function (e) { return e.if && e.if[key] && (e.stage || d.stage) === stageId; }); });
  }
  // Quiet Night's second week: the first N Jobs to reach the milestone clear it at once (every housing done, no slot
  // needed), right after they arrive.
  // 17.0 step 7: and at the start of that week, the Jobs already in the milestone go first, oldest first (the earliest to
  // arrive there, then the lowest sequence); any count left goes to the next Jobs to arrive (quietClear from completeStage).
  function quietStart(state) {
    state.config.stages.forEach(function (st) {
      if (!cardEffects(state, 'onEnter', 'quietClear', st.id).length) return;
      stageJobs(state, st.id).slice().sort(function (a, b) { return (a.enteredAbs - b.enteredAbs) || (a.seq - b.seq); })
        .forEach(function (job) { if (job.stage === st.id) quietClear(state, job); });
    });
  }
  function quietClear(state, job) {
    const stageId = job.stage, x = stageId && cardEffects(state, 'onEnter', 'quietClear', stageId, job)[0];
    if (!x) return;
    const c = state.cardStacks = state.cardStacks || {}, wk = state.year + ':' + state.week;
    const st = c[x.def.id] = c[x.def.id] && c[x.def.id].wk === wk ? c[x.def.id] : { n: 0, wk: wk };
    if (st.n >= x.value) return;
    st.n += 1;
    // An Escalation's work is done at once; it stays (one unit waits for a slot) until its HP is gone.
    const keep = bossUnit(job);
    if (keep) {
      (job.cur ? [job.cur] : job.h).forEach(function (u) { u.progress = u.work; if (u !== keep) { u.active = false; u.done = true; } });
      jobNote(job, stageById(state, stageId).name + ': ' + x.def.name + ' finished its work');
      return;
    }
    (job.cur ? [job.cur] : job.h).forEach(function (u) { u.progress = u.work; u.active = false; if (!job.cur) u.done = true; });
    jobNote(job, stageById(state, stageId).name + ': ' + x.def.name + ' cleared it at once');
    completeStage(state, job);
  }
  // Design's start cards (17.0 step 3), after the ones above: Overdesign's extra work (workAdd), Template Sprint's cut
  // (startCut; cuts together at most 90%), then Copy-Paste Engineering's head start (startDone, on the work as it now is;
  // at most 95% done). Each leaves a note on the Job.
  function cardsOnStart(state, job, stageId) {
    const name = stageById(state, stageId).name;
    const units = function () { return job.cur ? [job.cur] : job.h.filter(function (h) { return !h.done; }); };
    cardEffects(state, 'onStart', 'workAdd', stageId, job).forEach(function (x) {
      units().forEach(function (u) { u.work *= 1 + x.value / 100; });
      jobNote(job, name + ': ' + x.def.name + ' +' + x.value + '% work');
    });
    const cut = cardEffects(state, 'onStart', 'startCut', stageId, job);
    if (cut.length) {
      const pct = Math.min(90, cut.reduce(function (a, x) { return a + x.value; }, 0));
      units().forEach(function (u) { cutWork(u, 1 - pct / 100); });
      jobNote(job, name + ': ' + cut[0].def.name + ' -' + pct + '% work');
    }
    // Soft Launch: the Job clears with that share of its work still left (cut now), and its raw passings are lower (flat,
    // rule 12: rawPct when it clears).
    cardEffects(state, 'onStart', 'softLaunch', stageId, job).forEach(function (x) {
      units().forEach(function (u) { cutWork(u, 1 - Math.min(90, x.value) / 100); });
      (job.cardFlags = job.cardFlags || {})['soft:' + x.def.id] = x.effect.rawPct;
      jobNote(job, name + ': ' + x.def.name + ', clears with ' + x.value + '% of the work left');
    });
    const done = cardEffects(state, 'onStart', 'startDone', stageId, job);
    if (done.length) {
      const pct = Math.min(95, done.reduce(function (a, x) { return a + x.value; }, 0));
      units().forEach(function (u) { u.progress = Math.max(u.progress, u.work * pct / 100); });
      jobNote(job, name + ': ' + done[0].def.name + ' started ' + pct + '% done');
    }
    // Same-Day Permit: a chance (the cards stream) to finish the milestone the moment the Job starts it.
    cardEffects(state, 'onStart', 'instant', stageId, job).some(function (x) {
      if (!(rand(state, 'cards') < x.value / 100)) return false;
      units().forEach(function (u) { u.progress = u.work; });
      jobNote(job, name + ': ' + x.def.name + ' finished it at once');
      return true;
    });
  }
  // Tech tree, when a Job first starts a milestone: less work after a Job from the same hub (Bundled Submittal, Same-Hub Cut,
  // Hub Batching), for each Design start this week after the first (Typical Section), for every 3rd Job from a hub
  // (Standing Permit); and the speed-up that Lessons Learned left waiting after a Risky loss.
  function treeOnStart(state, job, stageId, sameHub) {
    if (!state.tree || !T.any(state)) return;
    const t = state.tree, notes = [];
    let cut = 0;
    if (sameHub) {
      const v = T.value(state, stageId, 'sameHub') + T.value(state, stageId, 'hubBatch');
      if (v) { cut += v; notes.push('same hub -' + v + '%'); }
    }
    const typ = T.ownedOf(state, stageId, 'typical');
    if (typ) {
      const v = Math.min(typ.effect.max, typ.effect.per * t.week.designStarts);
      t.week.designStarts += 1;
      if (v) { cut += v; notes.push(typ.name + ' -' + v + '%'); }
    }
    const sp = T.ownedOf(state, stageId, 'standingPermit');
    if (sp) {
      t.hubCount[job.hub] = (t.hubCount[job.hub] || 0) + 1;
      if (t.hubCount[job.hub] % sp.effect.every === 0) { cut += sp.effect.pct; notes.push(sp.name + ' -' + sp.effect.pct + '%'); }
    }
    if (cut) {
      const f = 1 - Math.min(cut, 60) / 100;
      if (job.cur) cutWork(job.cur, f);
      else job.h.forEach(function (h) { if (!h.done) cutWork(h, f); });
      jobNote(job, stageById(state, stageId).name + ': tech tree ' + notes.join(', ') + ' work');
    }
    const boost = t.flags['lessons:' + stageId];
    if (boost) {
      job.treeBoost = Object.assign({}, job.treeBoost);
      job.treeBoost[stageId] = boost;
      delete t.flags['lessons:' + stageId];
      jobNote(job, stageById(state, stageId).name + ': Lessons Learned +' + boost + '% speed');
    }
  }

  // A once-a-week mark (state.cardWeek: the week it belongs to and its marks): false the first time it is asked in a week.
  function cardWeekFlag(state, key) {
    const wk = state.year + ':' + state.week;
    if (!state.cardWeek || state.cardWeek.week !== wk) state.cardWeek = { week: wk, marks: {} };
    if (state.cardWeek.marks[key]) return true;
    state.cardWeek.marks[key] = true;
    return false;
  }

  // A once-a-week mark set this week (read only).
  function weekMarked(state, key) { return !!(state.cardWeek && state.cardWeek.week === state.year + ':' + state.week && state.cardWeek.marks[key]); }
  // Slots a milestone has free now.
  function freeSlots(state, stageId) { return stageSlots(state, stageId) - stageJobs(state, stageId).reduce(function (a, j) { return a + activeCount(j); }, 0); }

  // An Escalation takes a slot the moment it reaches a milestone, before anything else: with every slot full, the bottom
  // active Job makes room (a normal Job before a Golden one; one unit of its work, so a Job with two housings in slots keeps
  // the other). With no usable slot it waits first in the queue. Its other housings take the next free slots (fillSlots).
  function seatBoss(state, stageId) {
    stageJobs(state, stageId).filter(function (j) { return isBoss(j) && !activeCount(j) && queuedCount(j) > 0; }).forEach(function (boss) {
      if (stageSlots(state, stageId) <= 0) return;
      if (freeSlots(state, stageId) <= 0) {
        const on = stageJobs(state, stageId).filter(function (j) { return !isBoss(j) && activeCount(j) > 0; });
        const out = on.filter(function (j) { return !isSpecial(j); }).pop() || on[on.length - 1];
        if (!out) return;
        bumpJob(state, out, boss);
      }
      (boss.cur || boss.h.find(function (h) { return !h.active && !h.done; })).active = true;
      onFirstStart(state, boss, stageId);
    });
  }
  // Back to the front of the queue with its work as it is. Not a send-back, and its next start is no new start: nothing that
  // reads a start runs again (onFirstStart ran; job.bumped keeps the slot cards and Expedite Fee away until it is back).
  function bumpJob(state, job, boss) {
    (job.cur || job.h.filter(function (h) { return h.active; }).pop()).active = false;
    job.bumped = job.stage;
    const q = queueOrder(state, job.stage).filter(function (j) { return j !== job && !isBoss(j); });
    if (q.length) job.seq = Math.min(job.seq, Math.min.apply(null, q.map(function (j) { return j.seq; })) - 1);
    jobNote(job, stageById(state, job.stage).name + ': made room for the Escalation ' + boss.id);
    happened(state, 'bumped', job, { stage: job.stage });
  }
  // A Job sent to the front of a queue goes behind one that made room for an Escalation: that one has the next free slot.
  function behindBumped(state, job, stageId) {
    const q = queueOrder(state, stageId).filter(function (j) { return j !== job; });
    let at = -1;
    q.forEach(function (j, i) { if (j.bumped) at = i; });
    if (at >= 0) job.seq = q[at + 1] ? (q[at].seq + q[at + 1].seq) / 2 : q[at].seq + 0.5;
  }

  function fillSlots(state) {
    blanketPass(state);
    state.config.stages.forEach(function (st) {
      seatBoss(state, st.id);
      let free = stageSlots(state, st.id) - stageJobs(state, st.id).reduce(function (s, j) { return s + activeCount(j); }, 0);
      // Spare Crew's extra places are nobody's slots: a card's mark goes by the milestone's own ones.
      const own = allCrews(state, st.id) ? stageSlots(state, st.id, true) - stageSlots(state, st.id) : 0;
      const marks = markingSlots(state, st.id);
      queueOrder(state, st.id).forEach(function (job) {
        if (free <= 0) return;
        if (job.bumped) { // back in a slot, as it was
          (job.cur || job.h.find(function (h) { return !h.active && !h.done; })).active = true;
          free--;
          delete job.bumped;
          if (job.cur) return;
        }
        if (job.cur) { markStart(job, st.id, marks, free + own); onMarked(state, job, st.id); job.cur.active = true; free--; onFirstStart(state, job, st.id); return; }
        job.h.forEach(function (h) {
          if (free > 0 && !h.active && !h.done) { markStart(job, st.id, marks, free + own); onMarked(state, job, st.id); h.active = true; free--; onFirstStart(state, job, st.id); }
        });
      });
    });
  }
  // Rule 16: slots have no identity, Jobs are marked. Cards whose extra slots mark Jobs (a slots effect with mark: true)
  // are the last slots of the milestone, in hand order: [{ id, n }] from the top slot down.
  function markingSlots(state, stageId) {
    return cardEffects(state, 'slots', 'slotAdd', stageId).filter(function (x) { return x.effect.mark; }).reverse()
      .map(function (x) { return { id: x.def.id, n: x.value }; });
  }
  // A start with free slots left (before it) uses one of the marking cards' slots when free is within them: the Job is marked
  // as that card's Job (job.slotCard[stage]) until it leaves the milestone.
  function markStart(job, stageId, marks, free) {
    let top = 0;
    if (free <= 0) return; // no slot of the milestone's own (Spare Crew)
    for (let i = 0; i < marks.length; i++) {
      top += marks[i].n;
      if (free <= top) { (job.slotCard = job.slotCard || {})[stageId] = marks[i].id; return; }
    }
  }
  // Subcontractor (rule 16): a Job marked as the card's needs its extra work (an onMark workAdd, flat: rule 12) on its
  // unfinished work there, once per Job per milestone (job.cardFlags 'mark:<card>:<stage>').
  function onMarked(state, job, stageId) {
    const id = slotCardOf(job, stageId), key = 'mark:' + id + ':' + stageId;
    if (!id || (job.cardFlags && job.cardFlags[key])) return;
    cardEffects(state, 'onMark', 'workAdd', stageId, job).filter(function (x) { return x.def.id === id; }).forEach(function (x) {
      (job.cardFlags = job.cardFlags || {})[key] = true;
      (job.cur ? [job.cur] : job.h.filter(function (h) { return !h.done; })).forEach(function (u) { u.work *= 1 + x.value / 100; });
      jobNote(job, stageById(state, stageId).name + ': ' + x.def.name + ' slot, +' + x.value + '% work');
    });
  }
  // The card whose extra slot a Job started in at a milestone (rule 16), or null.
  function slotCardOf(job, stageId) { return (job.slotCard && job.slotCard[stageId]) || null; }

  // The bottleneck (cards-v2.md, Step 0): the full milestone (no free slot) with the longest queue; a tie goes to the earlier
  // milestone; null when no full milestone has a queue. The board and the cards read this one rule.
  function bottleneck(state) {
    let neck = null, len = 0;
    state.config.stages.forEach(function (st) {
      const used = stageJobs(state, st.id).reduce(function (a, j) { return a + activeCount(j); }, 0);
      const q = queueOrder(state, st.id).length;
      if (stageSlots(state, st.id) - used <= 0 && q > len) { neck = st.id; len = q; }
    });
    return neck;
  }

  // The Jobs an ability is finishing right now (for the year's best moments only: stats.js).
  let finishing = [];
  function byAbility(jobs, fn) { const was = finishing; finishing = was.concat(jobs); try { fn(); } finally { finishing = was; } }
  function completeStage(state, job) {
    const stageId = job.stage;
    // Sign-off cards: bonus passings, recorded now and paid when the whole Job clears. At most once per Job per milestone:
    // a Job sent back (e.g. Permitting rework into Design) does not earn it again.
    // Cards v2, rule 10: each card pays once per Job (a line of its own; card: its family). An older line without a card id
    // is matched by its card's name.
    const paidBy = function (def) { return job.signOffs.some(function (m) { return m.stage === stageId && !m.tree && (m.card ? m.card === def.id : m.label === def.name); }); };
    cardEffects(state, 'onStageFinish', 'signOff', stageId, job).forEach(function (x) {
      if (x.value && !paidBy(x.def)) job.signOffs.push({ label: x.def.name, bonus: x.value, stage: stageId, card: x.def.id });
    });
    // Spreadsheet of Truth: every Nth Job to finish the milestone (counted once per Job) pays, like a sign-off.
    cardEffects(state, 'onStageFinish', 'everyNth', stageId, job).forEach(function (x) {
      const seen = job.cardFlags && job.cardFlags['counted:' + x.def.id + ':' + stageId];
      if (seen) return;
      (job.cardFlags = job.cardFlags || {})['counted:' + x.def.id + ':' + stageId] = true;
      const c = state.cardStacks = state.cardStacks || {};
      const st = c[x.def.id] = c[x.def.id] || { n: 0 };
      st.n += 1;
      if (st.n % x.effect.every === 0 && !paidBy(x.def)) job.signOffs.push({ label: x.def.name, bonus: x.value, stage: stageId, card: x.def.id });
    });
    // Standard Details: each Job finishing the milestone (counted once per Job) adds one to its count, up to its cap (the
    // speed is cardStackSpeed's; the count resets at each month's end).
    cardEffects(state, 'speed', 'perStack', stageId, job).forEach(function (x) {
      if (x.effect.count !== 'finish') return;
      const key = 'counted:' + x.def.id + ':' + stageId;
      if (job.cardFlags && job.cardFlags[key]) return;
      (job.cardFlags = job.cardFlags || {})[key] = true;
      const c = state.cardStacks = state.cardStacks || {};
      const st = c[x.def.id] = c[x.def.id] || { n: 0 };
      st.n = Math.min(x.effect.cap || Infinity, st.n + 1);
    });
    // Copy-Paste Engineering reads the hub of the last Job to finish the milestone.
    (state.lastDoneHub = state.lastDoneHub || {})[stageId] = job.hub;
    // Rush Fee: each Job finishing the milestone costs bonus passings, once per Job (rule 10), no more than the bank holds.
    cardEffects(state, 'onStageFinish', 'cost', stageId, job).forEach(function (x) {
      const key = 'cost:' + x.def.id + ':' + stageId;
      if (job.cardFlags && job.cardFlags[key]) return;
      (job.cardFlags = job.cardFlags || {})[key] = true;
      cardSpend(state, x.def, x.value);
    });
    // Headroom Margin, Capacity Committee: more raw passings when the Job clears (like the tree's, once per milestone).
    const cardRaw = cardSum(state, 'onStageFinish', 'rawPct', stageId, job);
    if (cardRaw && !(job.cardRaw && job.cardRaw[stageId])) { job.cardRaw = Object.assign({}, job.cardRaw); job.cardRaw[stageId] = cardRaw; }
    const handoff = cardEffects(state, 'onStageFinish', 'handoff', stageId, job);
    // Tech tree: the line 3 sign-off pay upgrade (bonus passings, once per Job per milestone, paid when the Job clears) and
    // the raw-passings upgrade (+1% per level for each milestone the Job finishes, added to its raw passings when it clears).
    const so = T.value(state, stageId, 'signOff');
    const paid = T.bySize(state, stageId) ? jobSize(state, job) === 'big' : job.housings >= 2;
    if (so && paid && !job.signOffs.some(function (m) { return m.stage === stageId && m.tree; })) {
      job.signOffs.push({ label: T.ownedOf(state, stageId, 'signOff').name, bonus: so, stage: stageId, tree: true });
    }
    const rp = T.value(state, stageId, 'rawPct');
    if (rp && !(job.treeRaw && job.treeRaw[stageId])) { job.treeRaw = Object.assign({}, job.treeRaw); job.treeRaw[stageId] = rp; }
    if (stageId === 'design') {
      revealDesign(state, job);
      // Review at the Permitting gate, before deciding whether there is work to queue.
      reviewPermits(state, job);
    }
    if (stageId === 'construction') stats.onBuilt(state, job.id);
    const next = nextStageId(state, job, stageId);
    if (next === null) {
      if (finishing.indexOf(job) < 0) stats.onCleared(state, today(state));
      cardsOnClear(state, job, stageId);
      specialOnClear(state, job);
      leaveStage(job); job.stage = 'cleared'; job.cur = null;
      job.clearedWeek = state.week;
      // Ability Launch Party: Jobs clearing while it runs deliver more raw passings (added like the tree's).
      const party = abilityRunning(state, 'launch-party');
      if (party) { job.launchParty = AB.num(state, 'launch-party', 'pct'); party.targets.push(job.id); stats.onAbility(state, 'launch-party', [job.id], true); jobNote(job, 'Launch Party +' + job.launchParty + '% raw passings'); }
      // Mina's Jackpot: the more Jobs clear on one workday, the more each of them pays. Whatever finished the Job, it counts.
      const jackpot = PMS.cleared(state, state.week + ':' + today(state));
      if (jackpot && jackpot.pct) job.jackpot = jackpot.pct;
      if (job.treeRaw || job.launchParty || job.reSplice || job.cardRaw || job.jackpot) { // all of them add up
        const sum = function (o) { return Object.keys(o || {}).reduce(function (a, k) { return a + o[k]; }, 0); };
        const pct = sum(job.treeRaw) + sum(job.cardRaw) + (job.launchParty || 0) + (job.reSplice || 0) + (job.jackpot || 0);
        job.extraRaw = Math.round(job.passings * pct / 100);
      }
      if (job.jackpot) {
        jobNote(job, 'Jackpot +' + job.jackpot + '% raw passings');
        happened(state, 'jackpot', job, { n: jackpot.n, pct: jackpot.pct, raw: Math.round(job.passings * jackpot.pct / 100) });
      }
      // Rounded so float drift between tick sizes can't reorder the scoring tie-breaker.
      job.clearedAtMs = Math.round(state.simMs * 1000) / 1000;
      return;
    }
    enterStage(state, job, next);
    handOn(state, job, next, handoff);
    quietClear(state, job);
  }
  // Cards that act as the Job enters the next milestone (handoff effects naming it in to): Clean Handoff and Stamp Day put
    // it at the front of that queue (front; behind Jobs the player moved, rule 4), Clean Handoff and Clean Plot cut its work
    // there (together at most 90%), Stamp Day starts it part done (done; at most 95%). A Job that skips that milestone
    // (no permit needed) is not touched. Jobs handed to the front at the same moment keep the order they finished in (the
    // first to finish goes first).
  function handOn(state, job, next, handoff) {
    const ho = handoff.filter(function (x) { return x.effect.to === next; });
    if (ho.length) {
      const name = stageById(state, next).name;
      const units = job.cur ? [job.cur] : job.h;
      if (ho.some(function (x) { return x.effect.front !== false; })) {
        const now = absNow(state), mark = 'handoff:' + next;
        const q = queueOrder(state, next).filter(function (j) { return j !== job && !isBoss(j); });
        const i = q.findIndex(function (j) { return !(j.moved && j.moved[next]) && !j.bumped && !(j.cardFlags && j.cardFlags[mark] === now); });
        if (i >= 0) job.seq = i > 0 ? (q[i - 1].seq + q[i].seq) / 2 : q[i].seq - 1;
        (job.cardFlags = job.cardFlags || {})[mark] = now;
      }
      // Inspector On Site: front of the queue only (noCut), and the Job is marked as the card's (mark: the byCard condition).
      ho.filter(function (x) { return x.effect.mark; }).forEach(function (x) {
        (job.cardFlags = job.cardFlags || {})['by:' + x.def.id] = true;
        jobNote(job, name + ': ' + x.def.name + ', front of the queue');
      });
      const cuts = ho.filter(function (x) { return !x.effect.done && !x.effect.noCut; }), dones = ho.filter(function (x) { return x.effect.done; });
      if (cuts.length) {
        const pct = Math.min(90, cuts.reduce(function (a, x) { return a + x.value; }, 0));
        units.forEach(function (u) { cutWork(u, 1 - pct / 100); u.progress = Math.min(u.progress, u.work); });
        jobNote(job, name + ': ' + cuts[0].def.name + ' -' + pct + '% work' + (cuts.some(function (x) { return x.effect.front !== false; }) ? ', front of the queue' : ''));
      }
      if (dones.length) {
        const pct = Math.min(95, dones.reduce(function (a, x) { return a + x.value; }, 0));
        units.forEach(function (u) { u.progress = Math.max(u.progress, u.work * pct / 100); });
        jobNote(job, name + ': ' + dones[0].def.name + ' started ' + pct + '% done, front of the queue');
      }
    }
  }

  // Activation's clear cards (17.0 step 6), as a Job clears: raw passings up or down (Launch Week; Truck Roll Avoidance's
  // flat -3%; First Light on the week's first clear; Soft Launch's -5% on the Jobs it cut), added like the tree's; bonus
  // passings (Bonus Turn-Up, Customer Waitlist's share, Five-Star Install's chance on the cards stream), one line a card.
  function cardsOnClear(state, job, stageId) {
    const add = function (key, pct) { job.cardRaw = Object.assign({}, job.cardRaw); job.cardRaw[key] = round2((job.cardRaw[key] || 0) + pct); };
    cardEffects(state, 'clear', 'rawPct', stageId, job).forEach(function (x) { add('clear:' + x.def.id, x.value); });
    cardEffects(state, 'clear', 'firstRaw', stageId, job).forEach(function (x) {
      if (!cardWeekFlag(state, 'firstClear:' + x.def.id)) { add('clear:' + x.def.id, x.value); jobNote(job, x.def.name + ' +' + x.value + '% raw passings'); }
    });
    Object.keys(job.cardFlags || {}).forEach(function (k) { if (k.indexOf('soft:') === 0) add(k, job.cardFlags[k]); });
    cardEffects(state, 'clear', 'pay', stageId, job).forEach(function (x) { cardPay(state, x.def, x.value, 'Jobs cleared', true); });
    cardEffects(state, 'clear', 'payPct', stageId, job).forEach(function (x) { cardPay(state, x.def, Math.round(job.passings * x.value / 100), 'Jobs cleared', true); });
    cardEffects(state, 'clear', 'chancePay', stageId, job).forEach(function (x) {
      if (rand(state, 'cards') < x.value / 100) { cardPay(state, x.def, job.passings, 'Five-star Jobs', true); jobNote(job, x.def.name + ' pays ' + job.passings); }
    });
  }
  function activeUnits(state) {
    const units = [];
    state.jobs.forEach(function (job) {
      // An Escalation whose work is done keeps its slot, without work, until its HP is gone.
      const speed = function (u) { return bossUnit(job) === u && u.progress >= u.work - WORK_TOL ? 0 : rate(state, job, job.stage, u); };
      if (job.cur && job.cur.active) units.push({ job: job, unit: job.cur, rate: speed(job.cur) });
      else if (job.h) job.h.forEach(function (h) { if (h.active) units.push({ job: job, unit: h, rate: speed(h) }); });
    });
    return units.concat(shadowUnits(state));
  }
  // Shadow Analyst (rule 16): while every slot of its milestone is busy, the front queued Job's next unit of work moves
  // along at a share of its speed. It is not active: it stops short of done and finishes once it starts in a slot.
  function shadowUnits(state) {
    const out = [];
    state.config.stages.forEach(function (st) {
      const fx = cardEffects(state, 'shadow', 'queuedRate', st.id);
      if (!fx.length) return;
      const used = stageJobs(state, st.id).reduce(function (a, j) { return a + activeCount(j); }, 0);
      if (stageSlots(state, st.id) - used > 0) return;
      const job = queueOrder(state, st.id)[0];
      if (!job) return;
      const unit = job.cur ? job.cur : job.h.find(function (h) { return !h.active && !h.done; });
      if (!unit || unit.progress >= unit.work - WORK_TOL) return;
      const share = Math.min(100, fx.reduce(function (a, x) { return a + x.value; }, 0)) / 100;
      out.push({ job: job, unit: unit, rate: rate(state, job, st.id, unit) * share, shadow: true });
    });
    return out;
  }

  function completeUnits(state, units) {
    const swaps = [];
    units.filter(function (u) { return u.unit.active && u.unit.progress >= u.unit.work - WORK_TOL; })
      .sort(function (a, b) { return stageIndex(state, b.job.stage) - stageIndex(state, a.job.stage) || a.job.seq - b.job.seq; })
      .forEach(function (u) {
        const job = u.job;
        // Work done, HP left: the Escalation's last unit stays in its slot.
        if (bossUnit(job) === u.unit && (job.cur || job.h.filter(function (h) { return !h.done; }).length === 1)) { u.unit.progress = u.unit.work; return; }
        u.unit.active = false;
        u.unit.progress = u.unit.work;
        if (job.cur) { completeStage(state, job); return; }
        u.unit.done = true;
        if (job.stage === 'construction' && is(state, 'hank')) stats.onMove(state, 1, true);
        cardsOnHousing(state, job, u.unit, swaps);
        // Construction gate: the Job moves on only when every housing is done.
        if (job.h.every(function (h) { return h.done; })) completeStage(state, job);
      });
    // Crew Swap's workdays may finish another housing.
    if (swaps.length) completeUnits(state, swaps);
  }
  // Construction's cards when one of a Job's housings is built (17.0 step 5): Crew Morale counts it this week (its speed is
  // cardStackPct's), Bonus Drops adds to the Job's raw passings when it clears (job.cardRaw 'housing:<card>'), Crew Bonus
  // Pay pays (one settlement line), Crew Swap moves the oldest other active Job's housing nearest done along (swaps: units
  // to check for completion after).
  function cardsOnHousing(state, job, unit, swaps) {
    const st = job.stage, name = stageById(state, st).name, wk = state.year + ':' + state.week;
    cardEffects(state, 'speed', 'perStack', st, job).forEach(function (x) {
      if (x.effect.count !== 'housing') return;
      const c = state.cardStacks = state.cardStacks || {};
      const k = c[x.def.id] && c[x.def.id].wk === wk ? c[x.def.id] : (c[x.def.id] = { n: 0, wk: wk });
      k.n += 1;
    });
    cardEffects(state, 'housing', 'rawPct', st, job).forEach(function (x) {
      const key = 'housing:' + x.def.id;
      job.cardRaw = Object.assign({}, job.cardRaw);
      job.cardRaw[key] = round2((job.cardRaw[key] || 0) + x.value);
    });
    cardEffects(state, 'housing', 'pay', st, job).forEach(function (x) { cardPay(state, x.def, x.value, 'Housings built', true); });
    cardEffects(state, 'housing', 'swap', st, job).forEach(function (x) {
      const other = stageJobs(state, st).filter(function (j) { return j !== job && j.h && j.h.some(function (h) { return h.active && !h.done; }); })[0];
      if (!other) return;
      const u = other.h.filter(function (h) { return h.active && !h.done; }).sort(function (a, b) { return (a.work - a.progress) - (b.work - b.progress); })[0];
      u.progress = Math.min(u.work, u.progress + x.value);
      jobNote(other, name + ': ' + x.def.name + ' +' + dayCount(x.value) + ' from ' + job.id);
      swaps.push({ job: other, unit: u });
    });
  }

  // ---------- Special Jobs (Build 19; design/special-jobs.md) ----------
  // state.special: { year, plan: [{ kind, week, at? }] (this year's weeks, fixed at its start), today (this week's special
  // Jobs: { escalation, golden (Job ids to arrive), reworkAt }), rework (the running one: { jobId, name, hub, passings,
  // hits, seconds (its time in all), riseMs, leftMs in real time }), missed (this week's, for its settlement), pay (bonus lines for the settlement),
  // returns ([{ week, jobId }]: Jobs a missed Rework brings back), count (the year's numbers), seq and events (the last few
  // things that happened: { seq, what, jobId, ... }, for the page's messages) }.
  // A Job: special ('escalation' | 'golden'), hp ({ milestone: { max, left } }) and dueAbs, or meter.
  function isSpecial(job) { return !!job.special; }
  function isBoss(job) { return job.special === 'escalation'; }
  function specialsOn(state) { return !!(state.config.special && state.config.special.on); }
  function newSpecial(old) {
    const s = { year: 0, plan: [], today: null, rework: null, missed: [], pay: [], returns: [], seq: old ? old.seq : 0, events: [],
      count: { escalations: 0, cleared: 0, golden: 0, goldenBonus: 0, reworks: 0, kept: 0, missed: 0, lost: 0 } };
    if (old && old.tested) s.tested = true;
    return s;
  }
  // The schedule's Jobs of a week that can be the Escalation (at most maxHousings; the one with the most passings is taken),
  // or a Golden Job (by the estimate they arrive with; never the Escalation's Job).
  function weekDefs(state, week) {
    const out = [];
    (state.schedule[week] || []).forEach(function (b) { b.jobs.forEach(function (d) { if (d.id) out.push(d); }); });
    return out;
  }
  function escalationDef(state, week) {
    return weekDefs(state, week).filter(function (d) { return (d.housings || 1) <= state.config.special.escalation.maxHousings; })
      .reduce(function (a, d) { return !a || d.passings > a.passings ? d : a; }, null);
  }
  function goldenDefs(state, week, boss) {
    return weekDefs(state, week).filter(function (d) { return d !== boss && d.passings <= state.config.special.golden.maxPassings; });
  }
  // Up to n of the weeks, at least gap apart, in order: the best of some shuffles.
  function spreadWeeks(roll, weeks, n, gap) {
    let best = [];
    for (let t = 0; t < 80 && best.length < n; t++) {
      const pool = weeks.slice(), got = [];
      for (let i = pool.length - 1; i > 0; i--) { const k = Math.floor(rand(roll, 'local') * (i + 1)), x = pool[i]; pool[i] = pool[k]; pool[k] = x; }
      pool.forEach(function (w) { if (got.length < n && got.every(function (g) { return Math.abs(g - w) >= gap; })) got.push(w); });
      if (got.length > best.length) best = got;
    }
    return best.sort(function (a, b) { return a - b; });
  }
  function inWeeks(range) { const out = []; for (let w = range[0]; w <= range[1]; w++) out.push(w); return out; }
  function firstOfMonth(state, week) { return (week - 1) % state.config.weeksPerMonth === 0; }
  // An Escalation sets its own week and the clear ones after it aside.
  function setAside(state, plan, week, but) {
    return plan.some(function (p) { return p !== but && p.kind === 'escalation' && week >= p.week && week <= p.week + state.config.special.escalation.clear; });
  }
  // The year's special weeks, all chosen at its start from the special seed, the year and the year's arrivals, so nothing
  // the player does changes them. from (a save that had none): only the weeks from there on.
  // config.testSpecial (?special=<kind>): the first of that kind comes as soon as it can, then the year goes on as planned.
  function planSpecials(state, from) {
    const sp = state.special, c = state.config.special;
    sp.year = state.year; sp.plan = []; sp.today = null;
    if (!specialsOn(state)) return;
    const roll = { rng: { local: (state.seeds.special === undefined ? specialSeed(state.seeds) : state.seeds.special) ^ Math.imul(state.year, 0x9e3779b1) } };
    roll.rng.local = roll.rng.local >>> 0;
    const start = from || 1, last = totalWeeks(state), test = sp.tested ? null : state.config.testSpecial;
    const n = { escalation: randInt(roll, 'local', c.escalation.count), golden: randInt(roll, 'local', c.golden.count), rework: randInt(roll, 'local', c.rework.count) };
    const first = function (ok) { for (let w = start; w <= last; w++) if (ok(w)) return w; return null; };
    const boss = function (w) { return escalationDef(state, w); };
    let free = inWeeks(c.escalation.weeks).filter(boss);
    if (test === 'escalation') {
      const w = first(boss);
      if (w) { sp.plan.push({ kind: 'escalation', week: w }); free = free.filter(function (x) { return x > w + c.escalation.clear; }); }
      sp.tested = true;
    }
    // A tested Rework needs a Job settled this month first: nothing else that would hold it back comes before week 9.
    if (test === 'rework') free = free.filter(function (x) { return x >= start + 8; });
    spreadWeeks(roll, free, n.escalation, c.escalation.clear + 1).forEach(function (w) { sp.plan.push({ kind: 'escalation', week: w }); });
    const golden = function (w) { return goldenDefs(state, w, sp.plan.some(function (p) { return p.week === w; }) ? boss(w) : null).length > 0; };
    let gold = inWeeks(c.golden.weeks).filter(golden);
    const goldPlan = [];
    if (test === 'golden') {
      const w = first(golden);
      if (w) { goldPlan.push({ kind: 'golden', week: w }); gold = gold.filter(function (x) { return x >= w + c.golden.gap; }); }
      sp.tested = true;
    }
    spreadWeeks(roll, gold, n.golden, c.golden.gap).forEach(function (w) { goldPlan.push({ kind: 'golden', week: w }); });
    const rise = inWeeks(c.rework.weeks).filter(function (w) { return !firstOfMonth(state, w) && !setAside(state, sp.plan, w); });
    const back = spreadWeeks(roll, rise, n.rework, c.rework.gap).map(function (w) {
      return { kind: 'rework', week: w, at: round2(c.rework.earliest + rand(roll, 'local') * (c.rework.latest - c.rework.earliest)) };
    });
    sp.plan = sp.plan.concat(goldPlan, back).filter(function (p) { return p.week >= start; }).sort(function (a, b) { return a.week - b.week || (a.kind < b.kind ? -1 : 1); });
  }
  // The Escalation or Rework that starts in a week of this year, or null: such a week has no issue.
  function specialWeek(state, year, week) {
    const sp = state.special;
    if (!sp || sp.year !== year || !specialsOn(state)) return null;
    return sp.plan.find(function (p) { return p.week === week && p.kind !== 'golden'; }) || null;
  }
  // The test option ?issue= wins its week: the special Job moves to the next free one (none left: it is dropped).
  function moveSpecial(state, year, week) {
    const p = specialWeek(state, year, week), sp = state.special, c = state.config.special;
    if (!p) return;
    const ok = function (w) {
      if (specialWeek(state, year, w) || setAside(state, sp.plan, w, p)) return false;
      if (p.kind === 'rework') return !firstOfMonth(state, w);
      return !!escalationDef(state, w) && !sp.plan.some(function (x) { return x !== p && x.kind !== 'golden' && x.week >= w && x.week <= w + c.escalation.clear; });
    };
    let to = null;
    for (let w = week + 1; w <= c[p.kind].weeks[1] && to === null; w++) if (ok(w)) to = w;
    if (to === null) sp.plan = sp.plan.filter(function (x) { return x !== p; });
    else p.week = to;
  }
  // The start of a week: the Jobs that come back, then which of this week's arrivals are special, and when a Rework rises.
  function startSpecials(state) {
    const sp = state.special, wk = state.week;
    sp.returns.filter(function (r) { return r.week === wk; }).forEach(function (r) { bringBack(state, r.jobId); });
    sp.returns = sp.returns.filter(function (r) { return r.week !== wk; });
    sp.today = null;
    if (!specialsOn(state) || sp.year !== state.year) return;
    const here = function (kind) { return sp.plan.find(function (p) { return p.week === wk && p.kind === kind; }); };
    const boss = here('escalation') ? escalationDef(state, wk) : null, rw = here('rework'), t = { escalation: boss ? boss.id : null, golden: null, reworkAt: null };
    if (here('golden')) { const list = goldenDefs(state, wk, boss); if (list.length) t.golden = pick(state, 'special', list).id; }
    if (rw) t.reworkAt = rw.at * weekMs(state);
    if (state.config.testSpecial === 'rework' && !sp.tested && !boss && reworkCandidates(state).length) {
      t.reworkAt = state.config.special.rework.earliest * weekMs(state);
      sp.tested = true;
      if (!rw) sp.plan.push({ kind: 'rework', week: wk, at: state.config.special.rework.earliest });
      if (state.issuePlan) { state.issuePlan = null; state.weekPlan = { year: state.year, week: wk, atMs: null, stage: null, templateId: null, special: true }; }
    }
    sp.today = t;
  }
  function happened(state, what, job, more) {
    const sp = state.special;
    sp.seq++;
    sp.events = sp.events.concat([Object.assign({ seq: sp.seq, what: what, jobId: job.id || job.jobId }, more)]).slice(-6);
  }
  // A number that changes along the year: s[0] in the first of `weeks`, s[1] in the last, a straight line between.
  function alongWeeks(state, s, w) {
    return s[0] + (s[1] - s[0]) * Math.max(0, Math.min(1, (state.week - w[0]) / Math.max(1, w[1] - w[0])));
  }
  // How strong an Escalation arriving this week is, and how many whole seconds a Rework rising this week gives.
  function hpScale(state) { const c = state.config.special.escalation; return alongWeeks(state, c.hpScale, c.weeks); }
  function reworkSeconds(state) { const c = state.config.special.rework; return Math.round(alongWeeks(state, c.seconds, c.weeks)); }
  // An arriving Job this week's plan names becomes special, before it joins its first queue.
  function makeSpecial(state, job, def) {
    const t = state.special && state.special.today, c = state.config.special;
    if (!t || !def.id) return;
    if (def.id === t.escalation) {
      t.escalation = null;
      job.special = 'escalation';
      job.hp = {};
      const scale = hpScale(state);
      state.config.stages.forEach(function (st) { const n = Math.round(randInt(state, 'special', c.escalation.hp[st.id]) * scale); job.hp[st.id] = { max: n, left: n }; });
      job.dueAbs = job.arrivedAbs + c.escalation.dueDays * dayMs(state);
      state.special.count.escalations++;
      happened(state, 'escalation', job);
    } else if (def.id === t.golden) {
      t.golden = null;
      job.special = 'golden';
      job.meter = 0;
      state.special.count.golden++;
      happened(state, 'golden', job);
    }
  }
  function hpLeft(job) { const h = isBoss(job) && job.hp[job.stage]; return h ? h.left : 0; }
  // The unit an Escalation keeps while it has HP in its milestone: its work, or its last housing open there; null without HP.
  function bossUnit(job) {
    if (!(hpLeft(job) > 0)) return null;
    if (job.cur) return job.cur;
    const open = (job.h || []).filter(function (h) { return !h.done; });
    return open.length ? open.filter(function (h) { return h.active; }).pop() || open[open.length - 1] : null;
  }
  function goldenMult(state, job) {
    const g = state.config.special.golden;
    return g.from + (g.to - g.from) * Math.min(1, (job.meter || 0) / g.meter);
  }
  // On the Job's own passings, as it arrived: no card or tree unlock raises it.
  function goldenBonus(state, job) { return Math.round((job.basePassings || job.passings) * (goldenMult(state, job) - 1)); }
  // A player's hit, before the milestone's own bonuses are rounded in: 3 / 4 / 8 at the three speeds. pm: what the PM makes a
  // click worth (26.0), on an Escalation's HP only: a Golden Job counts clicks one by one.
  function hitWorth(state, stageId, pm) { return tenths(state.config.special.hit * state.timeSpeed * clickBonus(state, stageId) * (pm || 1)); }
  // Whether a click hits a Special Job: an Escalation with HP in its milestone, a Golden Job below ×3. Otherwise a click is a
  // Follow Up like on any Job: it adds work.
  function takesHits(state, job) {
    if (isBoss(job)) return hpLeft(job) > 0;
    return isSpecial(job) && job.meter < state.config.special.golden.meter;
  }
  // One hit of n: HP off the Escalation, or the Golden Job's meter up. Returns what was applied. The caller completes the units.
  function specialHit(state, job, n) {
    if (isBoss(job)) {
      const h = job.hp[job.stage], a = tenths(Math.min(n, h.left));
      h.left = tenths(h.left - a);
      return a;
    }
    const full = state.config.special.golden.meter, a = tenths(Math.min(n, full - job.meter));
    job.meter = tenths(job.meter + a);
    if (a > 0 && job.meter >= full) { happened(state, 'goldenFull', job); stats.onGoldenFull(state); }
    return a;
  }
  // The Job cleared: the Escalation's reward (it was in time: past its due date it is a normal Job), the Golden Job's bonus.
  function specialOnClear(state, job) {
    const sp = state.special;
    if (isBoss(job)) {
      const n = state.config.special.escalation.bonus;
      sp.count.cleared++;
      sp.pay.push({ kind: 'escalation', jobId: job.id, amount: n });
      happened(state, 'bossCleared', job, { amount: n });
    } else if (job.special === 'golden') {
      const n = goldenBonus(state, job);
      sp.count.goldenBonus += n;
      sp.pay.push({ kind: 'golden', jobId: job.id, amount: n, mult: Math.round(goldenMult(state, job) * 100) / 100 });
      happened(state, 'goldenCleared', job, { amount: n, mult: Math.round(goldenMult(state, job) * 100) / 100 });
    }
  }
  function specialLines(state) {
    const out = state.special.pay.map(function (p) {
      return { cardId: null, special: p.kind, jobId: p.jobId, applied: true, amount: p.amount,
        label: (p.kind === 'escalation' ? 'Escalation cleared' : 'Golden Job') + ' · ' + p.jobId + ' +' + p.amount,
        reason: p.kind === 'escalation' ? 'cleared before it was due' : '×' + p.mult + ' of its passings' };
    });
    state.special.pay = [];
    return out;
  }
  // Past its due date an Escalation becomes a normal Job on the spot: no HP, still at the front of its queue.
  function bossDue(state, job) {
    const q = stageJobs(state, job.stage).filter(function (j) { return j !== job; });
    delete job.special; delete job.hp; delete job.dueAbs;
    job.wasEscalation = job.stage; // its tile says so until it leaves this milestone
    if (q.length) job.seq = Math.min.apply(null, q.map(function (j) { return j.seq; })) - 1;
    jobNote(job, 'Escalation not cleared in time: now a normal Job');
    happened(state, 'bossMissed', job);
    completeUnits(state, (job.cur ? [job.cur] : job.h || []).map(function (u) { return { job: job, unit: u }; }));
  }

  // ---------- Rework ----------
  // The page holds a Rework back, and stops a running one's clock, while the board can't be seen and the week still runs
  // (specialHold): the phone's perk sheet, or another browser tab.
  let specialHold = false;
  function holdSpecials(on) { specialHold = !!on; }
  // Jobs that cleared and were settled earlier this month; not an Escalation or a Golden Job, and not one that rose this year.
  function reworkCandidates(state) {
    const first = state.week - weekOfMonth(state) + 1;
    return state.jobs.filter(function (j) {
      return j.stage === 'cleared' && j.settledWeek !== null && j.settledWeek >= first && j.settledWeek < state.week && j.clearedWeek >= first &&
        !j.special && !j.wasEscalation && !j.padJob && j.roseYear !== state.year;
    });
  }
  function startRework(state) {
    const c = state.config.special.rework, sp = state.special;
    sp.today.reworkAt = null;
    const list = reworkCandidates(state);
    if (!list.length) return;
    const job = weighted(state, 'special', list, function (j) { return workSum(j.work.construction) + c.perHousing * j.housings; });
    const line = state.settlements.reduce(function (a, s) { return a || s.lines.find(function (l) { return l.jobId === job.id && s.week === job.settledWeek; }); }, null);
    const seconds = reworkSeconds(state);
    job.roseYear = state.year;
    sp.rework = { jobId: job.id, name: job.name, hub: job.hub, passings: line ? line.raw : job.passings, hits: 0, riseMs: c.riseMs, seconds: seconds, leftMs: seconds * 1000 };
    sp.count.reworks++;
    happened(state, 'rework', job, { passings: sp.rework.passings, hits: c.hits, seconds: seconds });
  }
  // ms of real time pass: it rises, then its countdown runs; at 0 it got away. It can be hit from the first moment.
  function reworkTick(state, ms) {
    const r = state.special.rework;
    if (!r || !(ms > 0) || specialHold) return;
    const up = Math.min(r.riseMs, ms);
    r.riseMs -= up;
    r.leftMs -= ms - up;
    if (r.leftMs <= 1e-6) missRework(state);
  }
  function missRework(state) {
    const sp = state.special, r = sp.rework, next = state.week - weekOfMonth(state) + 1 + state.config.weeksPerMonth;
    sp.rework = null;
    sp.count.missed++; sp.count.lost += r.passings;
    sp.missed.push({ jobId: r.jobId, name: r.name, hub: r.hub, passings: r.passings });
    if (next <= totalWeeks(state)) sp.returns.push({ week: next, jobId: r.jobId });
    happened(state, 'reworkMissed', r, { passings: r.passings });
  }
  // One hit on the Rework, whatever the speed or the click bonuses. { ok, left, kept } or { ok: false, reason }.
  function hitRework(state, nowMs) {
    if (!state.special.rework) return { ok: false, reason: 'No Rework is up.' };
    if (!canRun(state)) return { ok: false, reason: 'Available while the week is running.' };
    syncClock(state, nowMs);
    const sp = state.special, r = sp.rework;
    if (!r) return { ok: false, reason: 'The Rework got away.' };
    r.hits++;
    stats.onMove(state, PMS.clicked(state, false)); // a click by hand like any other, for Jules' streak
    const left = state.config.special.rework.hits - r.hits;
    if (left > 0) return { ok: true, jobId: r.jobId, left: left, kept: false };
    sp.rework = null;
    sp.count.kept++;
    happened(state, 'reworkKept', r, { passings: r.passings });
    return { ok: true, jobId: r.jobId, left: 0, kept: true };
  }
  // A Job a missed Rework took back arrives again: same number and passings, all of its work, no permit review or scope to
  // draw again. It is a normal Job, on top of the week's own arrivals.
  function bringBack(state, id) {
    const old = jobById(state, id);
    if (!old) return;
    state.jobs = state.jobs.filter(function (j) { return j !== old; });
    const job = materializeJob(state, { id: old.id, name: old.name, hub: old.hub, passings: old.passings, housings: old.housings,
      permitRequired: old.permitRequired !== false, work: old.work, housingDetails: old.housingDetails, complexity: old.complexity, exposure: old.exposure, workScale: old.workScale });
    job.permits = old.permits;
    if (old.load) { job.lines = old.lines; job.load = old.load; job.noPermit = old.noPermit; job.housingsKnown = true; } // fully known
    job.returned = true;
    job.roseYear = old.roseYear;
    jobNote(job, 'Returned after a missed Rework');
    happened(state, 'returned', job);
  }

  // ---------- Special Jobs in the clock ----------
  // The next moment one of them changes something: an Escalation's due date, a Rework's start or its countdown's end.
  function specialNext(state) {
    const sp = state.special, t = sp.today, from = (state.week - 1) * weekMs(state);
    let next = Infinity;
    if (t && t.reworkAt !== null && !sp.rework) next = Math.max(t.reworkAt, state.simMs);
    if (sp.rework && !specialHold) next = Math.min(next, state.simMs + (sp.rework.riseMs + sp.rework.leftMs) * state.timeSpeed);
    state.jobs.forEach(function (j) { if (j.dueAbs !== undefined && isBoss(j) && j.stage !== 'cleared') next = Math.min(next, Math.max(state.simMs, j.dueAbs - from)); });
    return next;
  }
  function specialStep(state, realMs) {
    const sp = state.special;
    reworkTick(state, realMs);
    state.jobs.filter(function (j) { return isBoss(j) && j.stage !== 'cleared' && j.dueAbs <= absNow(state) + EPS; }).forEach(function (j) { bossDue(state, j); });
    if (sp.today && sp.today.reworkAt !== null && sp.today.reworkAt <= state.simMs + EPS) {
      // The perk sheet is open: a little later. Near the week's end it rises anyway (the end waits for it), so it can't be dodged.
      if (specialHold && state.simMs < 0.95 * weekMs(state)) sp.today.reworkAt = Math.min(0.95 * weekMs(state), state.simMs + 0.01 * weekMs(state));
      else startRework(state);
    }
  }
  // What a tile shows. Escalation: { kind, hp, max, workDone, dueDays }; Golden: { kind, meter, full, mult, bonus, estimate }.
  function specialView(state, job) {
    if (isBoss(job)) {
      const h = job.hp[job.stage], open = job.cur ? [job.cur] : (job.h || []).filter(function (u) { return !u.done; });
      return { kind: 'escalation', hp: h ? h.left : 0, max: h ? h.max : 0, workDone: open.every(function (u) { return u.progress >= u.work - WORK_TOL; }),
        dueDays: Math.max(0, Math.ceil((job.dueAbs - absNow(state)) / dayMs(state) - 1e-6)) };
    }
    if (job.special === 'golden') return { kind: 'golden', meter: job.meter, full: state.config.special.golden.meter, per: (job.basePassings || job.passings) * (state.config.special.golden.to - state.config.special.golden.from) / state.config.special.golden.meter, mult: goldenMult(state, job), bonus: goldenBonus(state, job),
      estimate: !job.load && !jobKnown(job).scope }; // an older year's Job
    return null;
  }
  // The running Rework: { jobId, name, hub, passings, left (hits), hits, seconds (left), share (of its time left), rising, riseMs } or null.
  function reworkView(state) {
    const r = state.special && state.special.rework;
    if (!r) return null;
    return { jobId: r.jobId, name: r.name, hub: r.hub, passings: r.passings, hits: r.hits, left: state.config.special.rework.hits - r.hits, share: r.leftMs / (r.seconds * 1000), riseMs: r.riseMs, seconds: Math.ceil(r.leftMs / 1000 - 1e-6), rising: r.riseMs > 0 };
  }

  function processArrivals(state) {
    const batches = state.schedule[state.week] || [];
    while (state.arrivalCursor < batches.length && batches[state.arrivalCursor].atMs <= state.simMs + EPS) {
      batches[state.arrivalCursor].jobs.forEach(function (d) { materializeJob(state, d); });
      state.arrivalCursor++;
    }
  }

  function checkReserve(state) {
    const c = state.config.intakeReserve;
    if (!c || !c.enabled || state.simMs < state.reserveCheckMs - EPS) return;
    const next = state.reserveCheckMs + Math.max(0.01,c.intervalDays) * dayMs(state);
    state.reserveCheckMs = next < weekMs(state) - EPS ? next : Infinity;
    if (state.reserveCount >= c.maxJobsPerWeek || queueOrder(state, 'ce').length >= c.minWaiting) return;
    const queued = stageJobs(state, 'construction').reduce((n,j) => n + queuedCount(j),0);
    if (queued >= c.maxConstructionQueuedHousings) return;
    if ((state.schedule[state.week] || []).slice(state.arrivalCursor, state.arrivalCursor + 1).some(b => b.atMs <= next)) return;
    const def = genJob(state, {}, 'reserveBase', 'reserve');
    if (newJobs(state)) shapeReserve(state, def, 'reserve');
    def.reserveIntake = true;
    materializeJob(state, def);
    state.reserveCount++;
  }

  // ---------- the "Bring in a Job" pad (Build 21; the tree's Intake Calls and Standing Intake) ----------
  // Shown in the first milestone while the week runs and no Job is in it, working or queued: { n, of: whole clicks made and
  // needed, left: Jobs it can still bring in now, thisWeek: whether those are for this week alone, fills }. null when it does
  // not show. A level's Jobs are counted over its own stretch of weeks (every one or two, from Week 1).
  function padView(state) {
    const lv = T.level(state, PAD.calls), c = state.config.intakePad;
    if (!lv || !newJobs(state) || !canRun(state) || stageJobs(state, state.config.stages[0].id).length) return null;
    const l = c.levels[lv - 1], of = function (w) { return Math.floor((w - 1) / l.weeks); };
    const left = Math.max(0, l.jobs - state.intake.used.filter(function (w) { return of(w) === of(state.week); }).length);
    return { n: Math.min(c.clicks - 1, Math.floor(state.intake.meter + EPS)), of: c.clicks, left: left, thisWeek: state.week % l.weeks === 0, fills: T.owned(state, PAD.fill) };
  }
  const PAD = { calls: 'ce-intake-calls', fill: 'ce-standing-intake' };
  // One click. { ok, job: the Job it brought in, if any }.
  function padClick(state, nowMs) {
    syncClock(state, nowMs);
    const v = padView(state);
    if (!v || !v.left) return { ok: false, reason: v ? 'No more extra Jobs this week.' : '“Bring in a Job” is not open now.' };
    state.intake.meter += 1;
    stats.onMove(state, PMS.clicked(state, false));
    return { ok: true, job: padDone(state) };
  }
  // A full pad brings in its Job at once and starts again at 0.
  function padDone(state) {
    const p = state.intake, v = padView(state);
    if (!v || !v.left || p.meter < v.of - EPS) return null;
    const def = genJob(state, {}, 'intake', 'intake');
    shapeReserve(state, def, 'intake');
    def.id = 'Job-' + p.nextId++;
    def.padJob = true;
    p.meter = 0;
    p.used.push(state.week);
    const job = materializeJob(state, def);
    fillSlots(state);
    return job;
  }
  // Standing Intake: clicks filled per ms of game time, 0 while the pad is not open or has none left.
  function padRate(state) {
    const v = T.owned(state, PAD.fill) ? padView(state) : null;
    return v && v.left ? v.of / (state.config.intakePad.fillDays * dayMs(state)) : 0;
  }

  // ---------- issues ----------
  function optionAvailable(state, job, opt) {
    const r = opt.requires;
    if (!r) return true;
    if (r.minSlots && stageSlots(state, r.stage) < r.minSlots) return false;
    if (r.otherActive && !(job && otherActiveJob(state, job))) return false;
    return true;
  }
  function otherActiveJob(state, job) {
    return stageJobs(state, job.stage).find(function (j) { return j !== job && activeCount(j) > 0 && !isSpecial(j); }) || null;
  }
  // Effects that add work on the issue's milestone (shielded by its shields), and every kind that adds work (Rollback,
  // Contingency Route).
  const WORK_HERE = ['delay', 'everyHousing', 'every', 'other'];
  const isWork = function (e) { return WORK_HERE.indexOf(e.type) >= 0 || e.type === 'later'; };
  const isBonus = function (e) { return e.type === 'bonus'; };

  // Effects measured in time, and one made f times as long (Vic's Safe, Rosalind's Safe). What costs something never costs nothing.
  const isTimed = function (e) { return typeof e.days === 'number' || e.type === 'sendBack'; };
  function dearer(e, f) {
    if (typeof e.days === 'number') { e.days = least(e.days, f); if (e.after) e.after = round2(e.after * f); }
    else e.scale = least(e.scale === undefined ? 1 : e.scale, f);
  }
  function least(v, f) { return v > 0 ? Math.max(0.01, round2(v * f)) : round2(v * f); }

  // ---------- issue effects (Issues v2, spec 2.2) ----------
  // The milestone an effect acts on: its own stage (slot, slow, stop, later) or the issue's.
  function effStage(issue, eff) { return eff.stage || issue.stage; }
  function issueJob(state, issue) { return issue.jobId ? jobById(state, issue.jobId) || null : null; }
  // Special Jobs never get an issue, and an issue's effect on every active Job or another Job passes them by.
  function activeJobs(state, stageId) { return stageJobs(state, stageId).filter(function (j) { return activeCount(j) > 0 && !isSpecial(j); }); }
  // An `other` effect's Job: the one named when the issue was built, while it is still active there; else null.
  function otherJob(state, issue) {
    const j = issue.otherJobId ? jobById(state, issue.otherJobId) : null;
    return j && j.stage === issue.stage && activeCount(j) > 0 && !isSpecial(j) ? j : null;
  }
  function bonusAmount(state, eff) {
    if (typeof eff.amount === 'number') return eff.amount;
    const t = state.config.issues.bonus || {};
    return t[eff.size] || 0;
  }
  // A re-roll's chance (Second Chance, Second Look; spec 3): the chance plus v, up to one cap (95%), rounded; never lower.
  function rerollChance(state, c, v) {
    const cap = state.config.issues.rerollCap || 0.95;
    return Math.round(Math.max(c, Math.min(cap, c + v)) * 100) / 100;
  }
  // A `slow` or `stop`'s end: its workdays from now (after its `after` workdays, when it starts later), or the end of the
  // week ('week').
  function untilOf(state, eff) {
    return eff.days === 'week' ? (state.week - 1) * weekMs(state) + weekMs(state) : absNow(state) + ((eff.after || 0) + eff.days) * dayMs(state);
  }
  // A send-back's work (spec 4.2): { from, to, design, permit (null: Permitting restarts with its own work), keep } in
  // workdays. The Design redo is a share of the Job's own Design work (or a fixed redoDays, an open issue from Build 17),
  // cut by the Design shield and by Paperless Filing's faster redo (spec 10.6: any Design redo). eff.scale: the tree's
  // cuts (Post-Mortem and the like).
  // old: an open issue from an older save (no issue.tenths) keeps its two decimals.
  function sendBackWork(state, job, eff, old) {
    const to1 = old ? round2 : tenths;
    const c = state.config.issues.sendBack || { design: 0.35, permitAfterDesign: 0.4, permit: 0.6 }, scale = eff.scale === undefined ? 1 : eff.scale;
    const from = job.stage, out = { from: from, to: eff.to, design: null, permit: null, keep: eff.keep || 0 };
    const permitWork = function (share) { return job.permitRequired === false ? 0 : to1(share * scale * workSum(job.work.permit) * PMS.issueShare(state)); };
    if (eff.to === 'design') {
      // Step 3 (Balance): the redo is at least minDesign workdays before the shield and the tree's cuts.
      const base = eff.redoDays !== undefined ? eff.redoDays * scale : Math.max(c.design * workSum(job.work.design), c.minDesign || 0) * scale;
      out.design = to1(base * shieldOf(state, 'design') / (1 + (eff.fast || 0) / 100));
      if (from !== 'permit') out.permit = permitWork(c.permitAfterDesign);
    } else out.permit = permitWork(c.permit);
    return out;
  }
  function workSum(w) { return Array.isArray(w) ? w.reduce(function (a, b) { return a + b; }, 0) : w || 0; }

  function describeEffect(state, issue, eff) {
    const stageName = function (id) { return stageById(state, id).name; };
    const st = issue.stage, here = stageName(st), housingLevel = function (id) { return stageById(state, id).level === 'housing'; };
    const shielded = function (id) { return dayCount(issue.tenths ? issueWork(state, issue, eff, id) : round2(eff.days * shieldOf(state, id))); };
    const nActive = function () { return activeJobs(state, st).length; };
    const jobsNow = function (n) { return n + ' Job' + (n === 1 ? '' : 's') + ' active'; };
    const laterText = function (stageId, perHousing) {
      return ' of ' + stageName(stageId) + ' work later' + (housingLevel(stageId) ? perHousing ? ' (per housing)' : ', on its first housing' : '');
    };
    switch (eff.type) {
      case 'delay':
        return '+' + shielded(st) + ' of ' + here + ' work' + (issue.housing !== null && issue.housing >= 0 && housingLevel(st) ? ' on housing ' + (issue.housing + 1) : '') + '.';
      case 'everyHousing': return '+' + shielded(st) + ' of ' + here + ' work on every unfinished housing.';
      case 'every': {
        const n = nActive();
        if (eff.carry === 'later') return '+' + shielded(eff.stage) + laterText(eff.stage, eff.perHousing) + ', for every active ' + here + ' Job (' + n + ' now).';
        return '+' + shielded(st) + (eff.carry === 'everyHousing' ? ' on every unfinished housing of every active ' : ' on every active ') + here + ' Job (' + n + ' now).';
      }
      case 'other': {
        const o = issue.otherJobId;
        if (eff.raw) return 'No delay here; ' + o + ' takes +' + dayCount(eff.days) + ' on its active housing.';
        return '+' + shielded(st) + ' on ' + (o ? o + ', another active ' + here + ' Job' : 'this Job (no other ' + here + ' Job is active)') + '.';
      }
      case 'later': {
        const job = issueJob(state, issue);
        if (eff.stage === 'permit' && job && job.permitRequired === false) return 'No ' + stageName('permit') + ' work later: this Job needs no permit.';
        // Later work in the issue's own milestone only comes with a send-back: it waits for the Job to come back.
        if (eff.stage === st) return '+' + shielded(eff.stage) + ' of ' + here + ' work when it returns' + (eff.perHousing && housingLevel(st) ? ' (per unfinished housing)' : '') + '.';
        return '+' + shielded(eff.stage) + laterText(eff.stage, eff.perHousing) + '.';
      }
      case 'slot': {
        // Step 5: a slot loss says how many Jobs wait there (none active), the popup's own "N waiting".
        const id = effStage(issue, eff), wait = stageJobs(state, id).length - activeJobs(state, id).length;
        return (eff.add > 0 ? '+' : '') + eff.add + ' ' + stageName(id) + ' slot' + (Math.abs(eff.add) === 1 ? '' : 's') + ' for ' + dayCount(eff.days) + '. ' +
          (eff.add < 0 ? wait + ' Job' + (wait === 1 ? '' : 's') + ' waiting in ' + stageName(id) + '. ' : '') + 'Active work is not interrupted.';
      }
      case 'slow': {
        const id = effStage(issue, eff);
        if (eff.after) return 'Then ' + stageName(id) + ' works ' + eff.pct + '% slower for ' + dayCount(eff.days) + '.';
        return stageName(id) + ' works ' + eff.pct + '% slower ' + (eff.days === 'week' ? 'for the rest of the week' : 'for ' + dayCount(eff.days)) + ' (' + jobsNow(activeJobs(state, id).length) + ').';
      }
      case 'stop': {
        const id = effStage(issue, eff);
        return stageName(id) + ' does no work for ' + dayCount(eff.days) + ' (' + jobsNow(activeJobs(state, id).length) + ').';
      }
      case 'passings': {
        const job = issueJob(state, issue);
        if (!job) return 'Passings ' + eff.pct + '%.';
        return 'Passings ' + job.passings + ' -> ' + passingChange(state, job, eff.pct).total + ' (' + eff.pct + '%).';
      }
      case 'sendBack': {
        const job = issueJob(state, issue);
        if (!job) return '';
        const w = sendBackWork(state, job, eff, !issue.tenths), keep = w.keep ? ', keeping ' + (w.keep >= 1 ? 'all' : Math.round(w.keep * 100) + '%') + ' of its progress' : '';
        const permit = w.permit ? ', then ' + stageName('permit') + ' (+' + dayCount(w.permit) + ')' : '';
        if (w.to === 'permit') return 'Goes back to ' + stageName('permit') + ' for a new permit (+' + dayCount(w.permit) + '), then back to ' + stageName(w.from) + ' where it left off.';
        if (w.from === 'permit') return 'Goes back to ' + stageName('design') + ' at the front of the queue for a redo (+' + dayCount(w.design) + '), then ' + stageName('permit') + ' restarts' + keep + '.';
        return 'Goes back to ' + stageName('design') + ' for a redo (+' + dayCount(w.design) + ')' + permit + ', then back to ' + stageName(w.from) + ' where it left off.';
      }
      case 'bonus': return 'Pays ' + passingCount(bonusAmount(state, eff)) + '.';
      default: return '';
    }
  }

  // A line's sentences with the cards that change it named at its end: "City rejects: +1 workday of Permitting work · Knows
  // a Guy" (each card once, in order).
  function tagLine(cons, names) {
    const u = names.filter(function (n, i) { return names.indexOf(n) === i; });
    if (!u.length) return cons;
    const out = cons.slice();
    out[out.length - 1] = out[out.length - 1].replace(/\.$/, '') + ' · ' + u.join(' · ');
    return out;
  }
  // job: the drawn Job, or null for a milestone-wide issue (spec 2.1: issue.wide, no Job, no housing).
  function buildIssue(state, tpl, job) {
    const activeIdx = job && job.h ? job.h.findIndex(function (h) { return h.active; }) : null;
    const issue = { id: 'ISS-W' + state.week + '-' + (state.issueLog.length + 1), templateId: tpl.id, jobId: job ? job.id : null, stage: tpl.stage,
      week: state.week, atMs: state.simMs, title: tpl.title, text: tpl.text, housing: activeIdx, otherJobId: null, tenths: true, options: [] };
    if (!job) issue.wide = true;
    // An `other` effect's Job is named now (the first other active Job there), so the popup can say which.
    const other = job ? otherActiveJob(state, job) : null;
    if (other) issue.otherJobId = other.id;
    const describe = function (effects) {
      return effects.length ? effects.map(function (e) { return describeEffect(state, issue, e); }) : ['No delay.'];
    };
    // 17.0 step 5: each line of an option says what will really happen and names, after " · ", every card that changes it
    // (its odds, cost or outcome). more: sentences a card adds (what it pays); names: the cards.
    const stageName = stageById(state, tpl.stage).name;
    const pays = function (n) { return 'Pays ' + passingCount(n) + '.'; };
    const shieldNames = function (effects) {
      const out = [];
      effects.forEach(function (e) {
        const st = e.type === 'later' || (e.type === 'every' && e.carry === 'later') ? e.stage : WORK_HERE.indexOf(e.type) >= 0 ? tpl.stage
          : e.type === 'sendBack' && e.to === 'design' ? 'design' : null;
        if (st && (e.days > 0 || e.type === 'sendBack')) cardEffects(state, 'issueWork', 'issueWorkCut', st).forEach(function (x) { if (x.value > 0) out.push(x.def.name); });
      });
      return out;
    };
    const line = function (label, effects, more, names) {
      effects.forEach(timesToTenths);
      return { label: label, effects: effects, consequences: tagLine(describe(effects).concat(more), names.concat(shieldNames(effects))) };
    };
    const adj = treeIssueAdjust(state, tpl, issue);
    // on: which options a note is about ('risky'; or the options with that kind of effect, with any timed effect, or any
    // cost); none given: both.
    const note = function (text, on) { adj.notes.push(text); if (on) adj.on[text] = on; };
    // Rubber Stamp (Ready, rule 14): the Risky choice wins for sure; the card is used only if Risky is chosen.
    const stamp = readyEffects(state, 'risky', 'autoWin', tpl.stage)[0];
    if (stamp) { issue.stamp = stamp.def.id; note(stamp.def.name + ': the Risky choice wins for sure and pays ' + passingCount(stamp.value) + '.', 'risky'); }
    // Easement Signed (Ready, rule 14): the named issue costs nothing, whatever the choice, and the card pays when it is chosen.
    const free = readyEffects(state, 'issue', 'free', tpl.stage).filter(function (x) { return !x.effect.template || x.effect.template === tpl.id; })[0];
    if (free) { issue.free = free.def.id; note(free.def.name + ': this issue is covered and pays ' + passingCount(free.value) + '.'); }
    // Spec 5.3: a card or upgrade that makes the issue cost nothing whatever the choice covers it: one card, no roll, no
    // choice (resolveIssue), CLEARED. by: the card's or upgrade's name; pay: what the card pays (an upgrade pays nothing).
    if (free) issue.covered = { by: free.def.name, card: free.def.id, pay: free.value };
    else if (adj.free) issue.covered = { by: adj.freeBy, card: null, pay: 0 };
    // Permitting's cards (17.0 step 4; Issues v2 spec 5.2). Knows a Guy: Permitting's issues never send a Job back, they add
    // workdays instead (Safe too). Lucky Stamp (Ready, any milestone): the Risky loss that would send a Job back adds
    // workdays instead (used only on that loss). Traffic Control Templates: a Risky loss on the named issue costs less (its
    // workdays and its lost passings).
    const guy = cardEffects(state, 'issue', 'noSendBack', tpl.stage).filter(function (x) { return !x.effect.template || x.effect.template === tpl.id; })[0];
    const lucky = guy ? null : readyEffects(state, 'risky', 'noSendBack', tpl.stage)[0];
    const lossCut = cardEffects(state, 'issue', 'lossCut', tpl.stage).filter(function (x) { return x.effect.template === tpl.id; });
    const sends = function (effects) { return effects.some(function (e) { return e.type === 'sendBack'; }); };
    const noBack = function (effects, x) { return effects.map(function (e) { return e.type === 'sendBack' ? { type: 'delay', days: x.value } : e; }); };
    const anySends = tpl.options.some(function (o) {
      return [o, o.fallback].some(function (u) { return u && (u.effects ? sends(u.effects) : ['success', 'failure'].some(function (k) { return sends(u[k].effects); })); });
    });
    if (guy && anySends && !issue.covered) note(guy.def.name + ': no Job is sent back; ' + dayCount(tenths(guy.value)) + ' of ' + stageById(state, tpl.stage).name + ' work instead.', 'sendBack');
    const odds = cardEffects(state, 'risky', 'winPct', tpl.stage).filter(function (x) { return x.value > 0; });
    const again = stamp ? null : readyEffects(state, 'risky', 'reroll', tpl.stage)[0];
    const safePay = cardEffects(state, 'issue', 'safePay', tpl.stage);
    // Spare Optics: the named issue's work on every housing goes to one housing, that much less (named on the line).
    const optics = cardEffects(state, 'issue', 'oneHousing', tpl.stage).filter(function (x) { return x.effect.template === tpl.id; })[0];
    const oneHousing = function (raw, names) {
      if (!optics || !raw.some(function (e) { return e.type === 'everyHousing'; })) return raw;
      names.push(optics.def.name);
      return raw.map(function (e) { return e.type === 'everyHousing' ? { type: 'delay', days: round2(e.days * (1 - optics.value / 100)) } : e; });
    };
    issue.options = tpl.options.map(function (opt) {
      const use = optionAvailable(state, job, opt) ? opt : opt.fallback;
      const o = { kind: opt.kind, label: use.label, substituted: use !== opt };
      if (opt.kind === 'risky') {
        o.chance = adj.chance(use.chance);
        ['success', 'failure'].forEach(function (k) {
          let raw = clone(use[k].effects), label = use[k].label;
          // Spec 3: a Risky win pays its bonus (S / M / L / W) on top of its listed effects.
          // A free issue (Easement Signed and the like) pays only its card (spec 5.3: covered, no roll).
          if (k === 'success' && use.bonus && !free && !adj.free) raw.push({ type: 'bonus', size: use.bonus });
          const names = [], more = [];
          // Knows a Guy / Lucky Stamp: the line no longer says the Job goes back ("City rejects; revise the Design and
          // resubmit" reads "City rejects").
          if (guy && sends(raw)) { raw = noBack(raw, guy); names.push(guy.def.name); label = label.replace(/;.*$/, ''); }
          else if (!guy && lucky && k === 'failure' && sends(raw)) {
            raw = noBack(raw, lucky);
            issue.lucky = lucky.def.id;
            names.push(lucky.def.name); label = label.replace(/;.*$/, '');
            note(lucky.def.name + ': a lost Risky choice adds ' + dayCount(tenths(lucky.value)) + ' instead of sending the Job back.', 'risky');
          }
          raw = oneHousing(raw, names);
          let effects = free ? raw.filter(isBonus) : adj.effects(raw, k);
          if (free) { names.push(free.def.name); more.push(pays(free.value)); }
          if (lossCut.length && k === 'failure' && !free) {
            const f = Math.max(0, 1 - Math.min(100, lossCut.reduce(function (a, x) { return a + x.value; }, 0)) / 100);
            effects.forEach(function (e) {
              if (typeof e.days === 'number' && isWork(e)) e.days = round2(e.days * f);
              if (e.type === 'passings' && e.pct < 0) e.pct = round2(e.pct * f);
            });
            lossCut.forEach(function (x) { names.push(x.def.name); });
          }
          if (k === 'success') {
            if (stamp) { names.push(stamp.def.name); more.push(pays(stamp.value)); }
            else if (o.chance > adj.chanceNoCards(use.chance)) odds.forEach(function (x) { names.push(x.def.name); });
            // Peer Pressure acts on "that Job": nothing on a milestone-wide issue (spec 2.1), and the line says so.
            cardEffects(state, 'risky', 'winDays', tpl.stage).forEach(function (x) {
              more.push(job ? '-' + dayCount(tenths(x.value)) + ' of ' + stageName + ' work on this Job.' : 'No Job here, so no workdays off.'); names.push(x.def.name);
            });
          } else {
            cardEffects(state, 'risky', 'lossPay', tpl.stage).forEach(function (x) { more.push(pays(x.value)); names.push(x.def.name); });
            cardEffects(state, 'risky', 'lossSkip', tpl.stage).forEach(function (x) {
              more.push('The next ' + stageName + ' issue has a ' + x.value + '% chance to be called off.'); names.push(x.def.name);
            });
          }
          o[k] = line(label, effects, more, names);
          // Second Chance (Ready): a loss is rolled again first, at its better chance (the re-roll cap, 95%; spec 3).
          if (k === 'failure' && again && !stamp) {
            const c2 = Math.round(rerollChance(state, o.chance, again.value / 100) * 100);
            o[k].consequences = tagLine(['Rolled again first at ' + c2 + '% to win; if that loses too:'].concat(o[k].consequences), [again.def.name]);
          }
        });
        if (stamp) o.chance = 1;
        const pct = Math.round((stamp ? 1 : o.chance) * 100);
        o.consequences = [pct + '% ' + o.success.label + ': ' + o.success.consequences.join(' '),
          (100 - pct) + '% ' + o.failure.label + ': ' + o.failure.consequences.join(' ')];
      } else {
        const names = [], more = [];
        let raw = clone(use.effects);
        if (guy && sends(raw)) { raw = noBack(raw, guy); names.push(guy.def.name); }
        raw = oneHousing(raw, names);
        const effects = free ? raw.filter(isBonus) : adj.effects(raw, 'safe');
        // Vic: Safe costs double, its delays, added work and durations (what starts after another effect starts that much later).
        // Rosalind: the same things cost less.
        const dear = PMS.safeCost(state);
        if (dear !== 1 && !issue.covered && effects.some(isTimed)) { effects.filter(isTimed).forEach(function (e) { dearer(e, dear); }); names.push(PMS.card(PMS.cardId(state.pm.id)).name); }
        if (free) { names.push(free.def.name); more.push(pays(free.value)); }
        safePay.forEach(function (x) { more.push(pays(x.value)); names.push(x.def.name); });
        const l = line(use.label, effects, more, names);
        o.effects = l.effects;
        o.consequences = l.consequences;
      }
      return o;
    });
    // Spec 5.3: Safe and Risky that end exactly the same (effects and lines, win or lose) show "Same result either way" and
    // confirm without a roll. Rare after the rework (every Risky win pays its bonus); a covered issue is handled above.
    const sf = issue.options[0], rk = issue.options[1];
    if (!issue.covered && !stamp && rk && rk.kind === 'risky' && sf && sf.kind === 'safe') {
      const js = function (x) { return JSON.stringify(x); };
      if (js(rk.success.effects) === js(sf.effects) && js(rk.failure.effects) === js(sf.effects) && js(rk.success.consequences) === js(rk.failure.consequences)) {
        rk.same = true;
        rk.consequences = ['Same result either way: ' + rk.success.consequences.join(' ')];
      }
    }
    if (adj.notes.length) issue.treeNotes = adj.notes;
    // Step 5: each option keeps the notes that change it (the popup shows them under it). A covered issue has one card.
    if (adj.notes.length && !issue.covered) issue.options.forEach(function (o, i) {
      const use = o.substituted ? tpl.options[i].fallback : tpl.options[i];
      const fits = { timed: function (e) { return typeof e.days === 'number' || e.type === 'sendBack'; }, cost: function (e) { return !isBonus(e); } };
      const has = function (kind) { const f = fits[kind] || function (e) { return e.type === kind; };
        return [use, use.success, use.failure].some(function (u) { return u && (u.effects || []).some(f); }); };
      const list = adj.notes.filter(function (n) { const on = adj.on[n]; return !on || (on === 'risky' ? o.kind === 'risky' : has(on)); });
      if (list.length) o.notes = list;
    });
    return issue;
  }
  // The notes under option i in the popup. An issue opened before step 5 (a saved one) has only the whole list: a note
  // about the Risky choice shows under Risky, any other under both.
  function optionNotes(issue, i) {
    const o = issue.options[i];
    if (!o || issue.covered) return [];
    if (o.notes || issue.options.some(function (x) { return x.notes; })) return o.notes || [];
    return (issue.treeNotes || []).filter(function (n) { return o.kind === 'risky' || !/Risky choice/.test(n); });
  }
  // Tech tree changes to an issue's options, decided when the issue appears so its text shows them:
  // Calculated Risk raises the Risky chance (up to the Risky cap, never below the card's own); Post-Mortem halves every cost
  // of the next issue after a Risky loss (each further level: 10 points less, so 40%, 30%...); Backup Crew / Window Buffer
  // shorten one issue's delays and Standby Crew / Standing Window remove them; Passing Protection / Contingency Route shrink
  // or remove a Risky loss's passings cost (Contingency Route's further levels: the loss adds 15% less work each); Saved
  // Progress / Paperless Filing keep Permitting progress when a Job is sent back for more drawings (Paperless Filing's
  // further levels: that Design redo goes 15% faster each).
  function treeIssueAdjust(state, tpl, issue) {
    const stage = tpl.stage, notes = [], on = {};
    // Rule 15: a card's Risky win chance (Second Opinion) adds to the tree's Calculated Risk, up to the same cap (80%).
    const cardUp = cardSum(state, 'risky', 'winPct', stage) / 100;
    const cap = state.config.tree.riskyCap;
    // Step 3 (spec 3): always rounded, even with nothing raising it.
    const raise = function (up) { return function (c) { return Math.round(Math.min(Math.max(c, cap), c + up) * 100) / 100; }; };
    if (!state.tree || !T.any(state)) return { chance: raise(cardUp), chanceNoCards: raise(0), effects: function (e) { return e; }, notes: notes, on: on };
    const up = T.value(state, stage, 'risky') / 100 + cardUp;
    const pm = state.tree.flags['postMortem:' + stage], half = pm ? (typeof pm === 'number' ? pm : 0.5) : 0;
    if (half) { issue.postMortem = true; notes.push('Post-Mortem: this issue costs ' + (half === 0.5 ? 'half' : Math.round(half * 100) + '%') + '.'); on[notes[0]] = 'cost'; }
    const cut = T.nodes(stage).filter(function (n) { return n.effect.type === 'templateCut' && n.effect.template === tpl.id && T.owned(state, n.id); })[0];
    const free = T.nodes(stage).filter(function (n) { return n.effect.type === 'templateFree' && n.effect.template === tpl.id && T.owned(state, n.id); })[0];
    if (free) notes.push(free.name + ': ' + T.effectText(free, state));
    else if (cut) notes.push(cut.name + ': ' + (cut.effect.field === 'slots' ? 'slot loss ' : 'delays ') + Math.min(100, cut.effect.per * T.level(state, cut.id)) + '% shorter.');
    // A slot upgrade (Window Buffer, Standing Window) only changes the options that take a slot.
    if (free || cut) on[notes[notes.length - 1]] = (free || cut).effect.field === 'slots' ? 'slot' : 'timed';
    const protect = T.value(state, stage, 'passProtect');
    const noLoss = T.ownedOf(state, stage, 'noLossPassings');
    const keepAll = T.ownedOf(state, stage, 'keepAllProgress');
    const keep = keepAll ? 1 : Math.min(1, T.value(state, stage, 'savedProgress') / 100);
    // Spec 10.6: Paperless Filing's faster redo (a Permitting node) applies to any Design redo, whatever sent the Job back.
    const lossWork = T.value(state, stage, 'riskyLossWork'), redo = T.value(state, 'permit', 'redoDesign');
    // A send-back's redo has no workdays of its own: the tree's cuts scale it (scale).
    const days = function (e, f) {
      if (typeof e.days === 'number') e.days = round2(e.days * f);
      else if (e.type === 'sendBack') e.scale = round2((e.scale === undefined ? 1 : e.scale) * f);
    };
    return {
      notes: notes,
      on: on,
      chance: raise(up),
      chanceNoCards: raise(up - cardUp),
      free: !!(free && free.effect.field !== 'slots'), // the issue costs nothing at all (Standby Crew; not Standing Window)
      freeBy: free ? free.name : null,
      effects: function (effects, branch) {
        let out = effects;
        if (free) out = out.filter(function (e) { return isBonus(e) || (free.effect.field === 'slots' ? e.type !== 'slot' : false); });
        else if (cut) {
          const f = Math.max(0, 1 - cut.effect.per * T.level(state, cut.id) / 100);
          out.forEach(function (e) { if (cut.effect.field !== 'slots' || e.type === 'slot') days(e, f); });
        }
        if (branch === 'failure') {
          if (noLoss) out = out.filter(function (e) { return !(e.type === 'passings' && e.pct < 0); });
          else if (protect) out.forEach(function (e) { if (e.type === 'passings' && e.pct < 0) e.pct = Math.round(e.pct * Math.max(0, 1 - protect / 100) * 100) / 100; });
          if (lossWork) out.forEach(function (e) { if (isWork(e)) days(e, Math.max(0, 1 - lossWork / 100)); });
        }
        // Saved Progress / Paperless Filing keep Permitting progress (only a Permitting issue's send-back has any).
        out.forEach(function (e) {
          if (e.type !== 'sendBack') return;
          if (keep) e.keep = keep;
          if (redo && e.to === 'design') e.fast = redo;
        });
        if (half) out.forEach(function (e) { days(e, half); if (e.type === 'passings') e.pct = Math.round(e.pct * half * 100) / 100; });
        return out;
      }
    };
  }

  // ---------- the issue plan (Issues v2, Build 18) ----------
  // Each week's issue is planned a week ahead (at the start of the week before) so cards and the ability Forecast can call it off.
  // A plan: { year, week, atMs, stage, templateId, base, off?, test? }.
  // - atMs null: no issue that week. A plan that lost its issue keeps what it was in off: { stage, templateId, by, why }
  //   (by: the card, upgrade or ability that called it off; why 'noJob' when nothing in its milestone could take it).
  // - base: each eligible milestone's chance of the week's issue before cards ({ stage: p }); a card picked later reads it.
  // The draws (spec 1.2.4): always PLAN_DRAWS from the issues stream (the milestone roll, the time, the fun roll, the issue
  // pick and the tech tree's cancel), whatever is owned or held, so buying an upgrade never shifts later issues. Cards
  // draw from their own cards stream (one draw per card that can act), in card id order, so the hand's order never matters.
  const PLAN_DRAWS = 5;
  function monthOfWeek(state, week) { return Math.floor((week - 1) / state.config.weeksPerMonth) + 1; }
  function tplKind(t) { return t.kind || 'milestone'; }
  function monthFits(t, month) { return !t.months || t.months.indexOf(month) >= 0; }
  function templateById(state, id) { return id ? state.config.issues.templates.find(function (t) { return t.id === id; }) || null : null; }
  function issueTitle(state, id) { const t = templateById(state, id); return t ? t.title : null; }
  // A plan loses its issue: it keeps what it was (the week report shows "Called off" with the reason).
  function callOff(plan, by, why) {
    if (!plan || plan.atMs === null) return;
    plan.off = { stage: plan.stage, templateId: plan.templateId || null, by: by || null };
    if (why) plan.off.why = why;
    plan.atMs = null; plan.stage = null; plan.templateId = null;
  }
  function byFamily(cards) { return cards.slice().sort(function (a, b) { return a.familyId < b.familyId ? -1 : a.familyId > b.familyId ? 1 : 0; }); }
  // The milestone a Job due to arrive will work in first: Jobs enter the first milestone and pass at once through any
  // where they have no work (every generated Job has CE work; test Jobs may start later).
  function arrivalStage(state, def) {
    const st = state.config.stages.find(function (x) {
      if (x.skippable && def.permitRequired === false) return false;
      const w = def.work && def.work[x.id];
      return Array.isArray(w) ? w.some(function (v) { return v > 0; }) : w > 0;
    });
    return st ? st.id : null;
  }
  // Milestones that get Jobs due to arrive in the planned week (spec 10.2). This year's arrivals are known; next year's
  // are built at Start Year, and every week has arrivals (arrivals.minJobsPerWeek), so next year's first week counts CE.
  function arrivalsDue(state, year, week) {
    if (year !== state.year || !state.schedule) return (state.config.arrivals.minJobsPerWeek || 0) > 0 ? [state.config.stages[0].id] : [];
    const out = [];
    (state.schedule[week] || []).forEach(function (b) { b.jobs.forEach(function (d) { const id = arrivalStage(state, d); if (id && out.indexOf(id) < 0) out.push(id); }); });
    return out;
  }
  // Milestones that can have the week's issue: a Job active or queued there when the plan is made, or Jobs due to arrive.
  // (issues.eligibleAll, for unit tests whose Jobs move through several milestones in a week: every milestone, as in
  // Build 17; the issue then waits for a Job there.)
  function eligibleStages(state, year, week) {
    const due = arrivalsDue(state, year, week), all = !!state.config.issues.eligibleAll;
    return state.config.stages.map(function (st) { return st.id; }).filter(function (id) { return all || stageJobs(state, id).some(function (j) { return !isSpecial(j); }) || due.indexOf(id) >= 0; });
  }
  // Each eligible milestone's chance of the week's issue (spec 1.1 and 10.2), among those with issues to pick that month
  // (fun ones aside). Weight: blend x an even share plus (1 - blend) x its share of the active exposure (even on a board
  // with no active Job), times its stageWeight; the weights are scaled to sum 1 and times the weekly chance.
  function planBase(state, year, week) {
    const iss = state.config.issues, month = monthOfWeek(state, week);
    const elig = eligibleStages(state, year, week).filter(function (id) {
      return iss.templates.some(function (t) { return t.stage === id && tplKind(t) !== 'fun' && monthFits(t, month); });
    });
    const exp = {};
    let tot = 0;
    elig.forEach(function (id) { exp[id] = stageJobs(state, id).reduce(function (a, j) { return a + (activeCount(j) > 0 && !isSpecial(j) ? j.exposure : 0); }, 0); tot += exp[id]; });
    const blend = typeof iss.blend === 'number' ? iss.blend : 0.5, sw = iss.stageWeight || {};
    const w = {};
    let wt = 0;
    elig.forEach(function (id) {
      w[id] = (blend / elig.length + (1 - blend) * (tot > 0 ? exp[id] / tot : 1 / elig.length)) * (typeof sw[id] === 'number' ? sw[id] : 1);
      wt += w[id];
    });
    const base = {};
    elig.forEach(function (id) { base[id] = wt > 0 ? iss.chance * w[id] / wt : 0; });
    return base;
  }
  // "More likely" cards (issueOdds addPct) in play: { stage: summed addPct }.
  function cardAdds(state, cards) {
    const out = {};
    cards.forEach(function (card) {
      const d = cardDef(state, card.familyId);
      (d.effects || []).forEach(function (e) {
        if (e.hook !== 'issueOdds' || e.type !== 'addPct' || e.template) return;
        const st = e.stage || d.stage;
        out[st] = (out[st] || 0) + effectValue(state, card, e);
      });
    });
    return out;
  }
  // Spec 1.2.1 / 10.5, every milestone in one go: a milestone with adds gets min(maxAdd, base x (1 + addPct / 100)) (never
  // less than its base); the other milestones and "no issue" share what is left in their old proportions.
  function withAdds(state, base, adds) {
    const max = typeof state.config.issues.maxAdd === 'number' ? state.config.issues.maxAdd : 0.9, p = Object.assign({}, base);
    const set = Object.keys(adds).filter(function (id) { return base[id] !== undefined && adds[id] > 0; });
    if (!set.length) return p;
    let sumT = 0, sumB = 0;
    set.forEach(function (id) { p[id] = Math.max(base[id], Math.min(max, base[id] * (1 + adds[id] / 100))); sumT += p[id]; sumB += base[id]; });
    if (sumT > Math.max(max, sumB)) { const f = Math.max(max, sumB) / sumT; set.forEach(function (id) { p[id] *= f; }); sumT = Math.max(max, sumB); }
    const f = 1 - sumB > 1e-9 ? (1 - sumT) / (1 - sumB) : 0;
    Object.keys(p).forEach(function (id) { if (set.indexOf(id) < 0) p[id] = base[id] * f; });
    return p;
  }
  // This week's issue still to come, while next week is planned: it counts as the last issue of its milestone (spec 10.4).
  function pendingFor(state, year, week) {
    const p = state.issuePlan;
    return p && p.templateId && !(year === state.year && week === state.week) ? p : null;
  }
  // One issue of a milestone's pool (spec 1.1, 1.4): its milestone issues, plus the calendar and weather issues whose
  // months include the planned week's (calendar ones at calendarWeight). Repeats: x repeat.seen once it happened this
  // year, x repeat.last when it was the last to happen there (or is this week's issue still to come), unless that leaves
  // nothing to pick.
  function pickTemplate(state, stage, month, roll, pending) {
    const iss = state.config.issues, rep = iss.repeat || {};
    const seenW = typeof rep.seen === 'number' ? rep.seen : 0.25, lastW = typeof rep.last === 'number' ? rep.last : 0;
    const seen = state.issueSeenYear || [], last = Object.assign({}, state.issueLast);
    if (pending && pending.stage) last[pending.stage] = pending.templateId;
    const pool = iss.templates.filter(function (t) { return t.stage === stage && tplKind(t) !== 'fun' && monthFits(t, month); });
    if (!pool.length) return null;
    const own = function (t) { return (tplKind(t) === 'calendar' ? (iss.calendarWeight || 1) : 1) * (seen.indexOf(t.id) >= 0 ? seenW : 1); };
    let w = pool.map(function (t) { return own(t) * (last[stage] === t.id ? lastW : 1); });
    const sum = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); };
    if (!(sum(w) > 0)) w = pool.map(own);
    if (!(sum(w) > 0)) w = pool.map(function () { return 1; });
    let r = roll * sum(w);
    for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r < 0 && w[i] > 0) return pool[i]; }
    return pool.filter(function (t, i) { return w[i] > 0; }).pop();
  }
  // Spec 1.5: a fun issue whose milestone is eligible and whose months fit, not seen since the pool last rotated.
  function pickFun(state, elig, month, roll, pending) {
    const seen = state.funSeen || [];
    const pool = state.config.issues.templates.filter(function (t) {
      return tplKind(t) === 'fun' && elig.indexOf(t.stage) >= 0 && monthFits(t, month) && seen.indexOf(t.id) < 0 && !(pending && pending.templateId === t.id);
    });
    return pool.length ? pool[Math.min(pool.length - 1, Math.floor(roll * pool.length))] : null;
  }
  // Test option ?issue=a,b (config.testIssue): the next plans are those issues, in order, one a week, early in the week,
  // ignoring months, repeats and the weekly chance. One waits (no issue that week) until its milestone is eligible.
  const TEST_AT = 0.1;
  function testIssue(state, year, week) {
    const list = state.config.testIssue;
    if (!list || !list.length) return null;
    let i = state.testIssueNext || 0;
    while (i < list.length && !templateById(state, list[i])) i++;
    state.testIssueNext = i;
    if (i >= list.length) return null;
    const tpl = templateById(state, list[i]);
    if (eligibleStages(state, year, week).indexOf(tpl.stage) < 0) return { wait: true };
    state.testIssueNext = i + 1;
    return { tpl: tpl };
  }
  function planIssue(state, year, week) {
    const iss = state.config.issues, wk = weekMs(state);
    const roll = rand(state, 'issues'), at = rand(state, 'issues'), funRoll = rand(state, 'issues'), pick = rand(state, 'issues'), treeRoll = rand(state, 'issues');
    const plan = { year: year, week: week, atMs: null, stage: null, templateId: null };
    const cards = cardsInWeek(state, year, week), base = planBase(state, year, week), pending = pendingFor(state, year, week);
    plan.base = base;
    const test = testIssue(state, year, week);
    if (test && test.tpl) { moveSpecial(state, year, week); plan.atMs = TEST_AT * wk; plan.stage = test.tpl.stage; plan.templateId = test.tpl.id; plan.test = true; }
    // A week an Escalation or a Rework starts in has no issue. The draws above are made all the same.
    else if (specialWeek(state, year, week)) { plan.special = true; return plan; }
    else if (!test) {
      const p = withAdds(state, base, cardAdds(state, cards));
      let r = roll, stage = null;
      state.config.stages.forEach(function (st) { if (stage === null && p[st.id] !== undefined) { if (r < p[st.id]) stage = st.id; else r -= p[st.id]; } });
      if (stage !== null) {
        const month = monthOfWeek(state, week);
        const fun = iss.fun && funRoll < iss.fun.chance ? pickFun(state, Object.keys(base), month, pick, pending) : null;
        const tpl = fun || pickTemplate(state, stage, month, pick, pending);
        if (tpl) { plan.atMs = (iss.earliest + at * (iss.latest - iss.earliest)) * wk; plan.stage = tpl.stage; plan.templateId = tpl.id; }
      }
    }
    return planCancels(state, plan, cards, treeRoll);
  }
  // Spec 1.2.2, the cancels in a fixed order, each its own draw: the tech tree's "less likely" upgrade, cards that call off
  // their milestone's issues or the named issue, Field Day's weeks, Rubber Ducky Review, then the ability Forecast.
  function planCancels(state, plan, cards, treeRoll) {
    if (plan.atMs === null) return plan;
    const less = T.value(state, plan.stage, 'issueChance');
    if (less > 0 && treeRoll < less / 100) {
      const n = T.nodes(plan.stage).filter(function (x) { return T.owned(state, x.id) && (x.effect.type === 'issueChance' || (x.effect.next && x.effect.next.type === 'issueChance' && T.level(state, x.id) > 1)); })[0];
      callOff(plan, n ? n.name : null);
      return plan;
    }
    cardCancels(state, plan, cards);
    skipOdds(state, plan);
    cardWaitOdds(state, plan);
    forecastCancel(state, plan);
    return plan;
  }
  function cardCancels(state, plan, cards) {
    byFamily(cards).some(function (card) {
      const d = cardDef(state, card.familyId);
      return (d.effects || []).some(function (e) {
        if (plan.atMs === null || e.hook !== 'issueOdds' || e.type !== 'cancelPct') return false;
        if (e.template ? e.template !== plan.templateId : (e.stage || d.stage) !== plan.stage) return false;
        if (rand(state, 'cards') < effectValue(state, card, e) / 100) { callOff(plan, d.name); return true; }
        return false;
      });
    });
  }
  function dodged(state) { if (is(state, 'priya')) stats.onMove(state, 1, true); }
  // Ability Forecast: an issue planned for a moment before it ends is called off (the week report names Forecast).
  function forecastCancel(state, plan) {
    const fx = abilityRunning(state, 'forecast');
    if (!fx || plan.atMs === null || (plan.year - 1) * totalWeeks(state) + plan.week - 1 + plan.atMs / weekMs(state) >= fx.until - EPS) return false;
    callOff(plan, 'Forecast');
    dodged(state);
    return true;
  }
  // The cards in play during a week (for its issue plan): the perks, and the week cards that will run that week.
  function cardsInWeek(state, year, week) {
    const more = function (c) { return (c.weeks || 1) > 1; };
    if (year === state.year && week === state.week) return state.equipped.concat(state.phase === 'ready' ? state.nextWeekCards : state.activeWeekCards);
    return state.equipped.concat(state.phase === 'ready' ? state.nextWeekCards.filter(more) : state.activeWeekCards.filter(more).concat(state.nextWeekCards));
  }
  // Cards acting on a plan made already (rule 13; a card picked at Friday's draft, spec 1.2.6). A "more likely" card adds its
  // share as one draw: the chance the issue moves into its milestone is (after - before) / (1 - before), from the plan's
  // base and the adds already held; a moved-in issue is picked from that milestone's pool and goes through every cancel.
  // Then the given cards' cancels. Draws only from the cards stream, and only when such a card can act.
  function cardOdds(state, plan, cards, held) {
    if (plan.special) return plan; // a special Job's week keeps clear of issues
    const all = held || cards;
    let moved = false;
    cards.forEach(function (card) {
      const d = cardDef(state, card.familyId);
      (d.effects || []).forEach(function (e) {
        if (e.hook !== 'issueOdds' || e.type !== 'addPct' || e.template) return;
        const st = e.stage || d.stage, base = plan.base || planBase(state, plan.year || state.year, plan.week || state.week);
        if (base[st] === undefined || (plan.atMs !== null && plan.stage === st)) return;
        // The others held (the card just picked is in the hand already, as its own copy).
        let i = all.indexOf(card);
        if (i < 0) i = all.findIndex(function (c) { return c.familyId === card.familyId; });
        const others = cardAdds(state, all.filter(function (c, k) { return k !== i; }));
        const before = withAdds(state, base, others)[st];
        const mine = Object.assign({}, others); mine[st] = (mine[st] || 0) + effectValue(state, card, e);
        const after = withAdds(state, base, mine)[st];
        if (!(after > before) || before >= 1) return;
        if (rand(state, 'cards') >= (after - before) / (1 - before)) return;
        const tpl = pickTemplate(state, st, monthOfWeek(state, plan.week || state.week), rand(state, 'cards'), pendingFor(state, plan.year, plan.week));
        if (!tpl) return;
        const iss = state.config.issues;
        if (plan.atMs === null) plan.atMs = (iss.earliest + rand(state, 'cards') * (iss.latest - iss.earliest)) * weekMs(state);
        plan.stage = st; plan.templateId = tpl.id; delete plan.off;
        moved = true;
      });
    });
    if (moved) planCancels(state, plan, all, rand(state, 'cards'));
    else { cardCancels(state, plan, cards); skipOdds(state, plan); cardWaitOdds(state, plan); }
    return plan;
  }
  // Field Day: a milestone's issues are called off for a number of weeks, counting the card's own (state.issueSkips:
  // [{ card, stage, from, to }] in weeks counted over the years, set when the card is picked). Old records are dropped.
  function weekIndex(state, year, week) { return (year - 1) * totalWeeks(state) + week; }
  function skipOdds(state, plan) {
    const list = state.issueSkips;
    if (!list) return;
    const at = weekIndex(state, plan.year, plan.week), now = weekIndex(state, state.year, state.week);
    const hit = plan.atMs !== null && list.filter(function (x) { return x.stage === plan.stage && x.from <= at && at <= x.to; })[0];
    if (hit) callOff(plan, cardDef(state, hit.card).name);
    state.issueSkips = list.filter(function (x) { return x.to >= now; });
    if (!state.issueSkips.length) delete state.issueSkips;
  }
  // A card just taken acts on the coming week's plan, made already (rule 13): week cards on the week they run, year perks
  // from now on.
  function cardOddsOnPick(state, card) {
    const p = state.nextIssuePlan;
    const nextW = state.week >= totalWeeks(state) ? { year: state.year + 1, week: 1 } : { year: state.year, week: state.week + 1 };
    const d = cardDef(state, card.familyId);
    (d.effects || []).forEach(function (e) {
      if (e.hook !== 'issueOdds' || e.type !== 'skipWeeks') return;
      const from = weekIndex(state, nextW.year, nextW.week);
      (state.issueSkips = state.issueSkips || []).push({ card: d.id, stage: e.stage || d.stage, from: from, to: from + effectValue(state, card, e) - 1 });
    });
    if (p && p.year === nextW.year && p.week === nextW.week) cardOdds(state, p, [card], cardsInWeek(state, nextW.year, nextW.week));
  }
  // Rule 13 for one named issue as it happens: only for a plan without its issue (a save from before Build 18, a test);
  // a planned issue met these cards when it was planned.
  function cardCancelsTemplate(state, tpl) {
    return activeCards(state).some(function (card) {
      const d = cardDef(state, card.familyId);
      return (d.effects || []).some(function (e) {
        return e.hook === 'issueOdds' && e.type === 'cancelPct' && e.template === tpl.id && rand(state, 'cards') < effectValue(state, card, e) / 100;
      });
    });
  }
  // The coming week's plan: planned already, or planned now when nothing is (a save from before
  // Build 18, or January Week 1 of Year 1).
  function comingPlan(state) {
    const coming = state.phase === 'ready' ? { year: state.year, week: state.week }
      : state.week >= totalWeeks(state) ? { year: state.year + 1, week: 1 } : { year: state.year, week: state.week + 1 };
    const p = state.nextIssuePlan;
    if (!p || p.year !== coming.year || p.week !== coming.week) state.nextIssuePlan = planIssue(state, coming.year, coming.week);
    return state.nextIssuePlan;
  }

  // The Jobs a planned issue can land on when it happens: the milestone's active Jobs. Spec 10.10: an issue that can send
  // its Job back to Permitting only lands on a Job that needed a permit.
  function issueJobs(state, tpl) {
    const jobs = activeJobs(state, tpl.stage);
    return tplSendsTo(tpl, 'permit') ? jobs.filter(function (j) { return j.permitRequired === true; }) : jobs;
  }
  function tplBranches(tpl) {
    const out = [];
    tpl.options.forEach(function (o) {
      [o, o.fallback].forEach(function (u) { if (!u) return; if (u.effects) out.push(u.effects); ['success', 'failure'].forEach(function (k) { if (u[k]) out.push(u[k].effects); }); });
    });
    return out;
  }
  function tplSendsTo(tpl, to) { return tplBranches(tpl).some(function (l) { return l.some(function (e) { return e.type === 'sendBack' && e.to === to; }); }); }
  // A milestone-wide issue (spec 2.1) has no Job.
  function isWide(tpl) { return tpl.shape === 'wide'; }
  function checkIssue(state) {
    const plan = state.issuePlan;
    if (!plan || state.issue || state.simMs < plan.atMs - EPS) return false;
    // Forecast is running: a plan it did not meet when it was made or fired (an older save's, or one that waited for a Job).
    if (abilityRunning(state, 'forecast')) {
      state.issuePlan = null;
      dodged(state);
      if (state.weekPlan && state.weekPlan.week === state.week) callOff(state.weekPlan, 'Forecast');
      return false;
    }
    const tpl = templateById(state, plan.templateId);
    if (tpl) {
      // Spec 1.1: the planned issue; its Job is drawn now among the active Jobs there, weighted by exposure.
      // A milestone-wide issue needs an active Job there too (its effects act on them), but draws none.
      const jobs = issueJobs(state, tpl);
      if (!jobs.length) return retryIssue(state, plan);
      const job = isWide(tpl) ? null : weighted(state, 'issues', jobs, function (j) { return j.exposure; });
      state.issuePlan = null;
      return fireIssue(state, tpl, job);
    }
    // A plan without its issue (a save from before Build 18 in mid-week, or a test): the issue and its Job are drawn now,
    // as in Build 17, among the milestone issues of the planned milestone.
    const month = monthOfWeek(state, state.week), candidates = [];
    state.config.issues.templates.forEach(function (t) {
      if ((plan.stage && t.stage !== plan.stage) || tplKind(t) !== 'milestone' || !monthFits(t, month)) return;
      issueJobs(state, t).forEach(function (job) { candidates.push({ tpl: t, job: job }); });
    });
    if (!candidates.length) return retryIssue(state, plan);
    const c = weighted(state, 'issues', candidates, x => x.job.exposure);
    const less = plan.stage ? 0 : T.value(state, c.tpl.stage, 'issueChance');
    if (less > 0 && rand(state, 'issues') < less / 100) { state.issuePlan = null; return false; }
    state.issuePlan = null;
    if (cardCancelsTemplate(state, c.tpl)) return false;
    return fireIssue(state, c.tpl, isWide(c.tpl) ? null : c.job);
  }
  // No Job to take it yet: try again in retryDays, until lastRetry of the week; then it is called off.
  function retryIssue(state, plan) {
    const next = state.simMs + state.config.issues.retryDays * dayMs(state);
    if (next <= state.config.issues.lastRetry * weekMs(state)) { state.issuePlan = Object.assign({}, plan, { atMs: next }); return false; }
    state.issuePlan = null;
    const w = state.weekPlan;
    if (w && w.year === state.year && w.week === state.week && w.atMs !== null) callOff(w, null, 'noJob');
    return false;
  }
  function fireIssue(state, tpl, job) {
    state.issue = buildIssue(state, tpl, job);
    issueSeen(state, tpl);
    cardsOnIssue(state, tpl.stage);
    if (state.issue.postMortem) delete state.tree.flags['postMortem:' + tpl.stage];
    return true;
  }
  // An issue happened (spec 1.4, 1.5): seen this year, the last of its milestone; a fun issue joins the fun-seen list
  // (kept across years; once clearAt of the fun pool has been seen it clears, apart from the most recent `keep`) and the
  // run's list of every fun issue seen.
  function issueSeen(state, tpl) {
    const seen = state.issueSeenYear = state.issueSeenYear || [];
    if (seen.indexOf(tpl.id) < 0) seen.push(tpl.id);
    (state.issueLast = state.issueLast || {})[tpl.stage] = tpl.id;
    if (tplKind(tpl) !== 'fun') return;
    const ever = state.funEver = state.funEver || [];
    if (ever.indexOf(tpl.id) < 0) ever.push(tpl.id);
    const fun = state.config.issues.fun || {}, pool = state.config.issues.templates.filter(function (t) { return tplKind(t) === 'fun'; }).length;
    const list = (state.funSeen = state.funSeen || []).filter(function (id) { return id !== tpl.id; });
    list.push(tpl.id);
    state.funSeen = list.length >= Math.ceil((fun.clearAt || 0.75) * pool) ? list.slice(-(fun.keep || 3)) : list;
  }

  // Step 5, the week report's Issues list: what happened in a settled week of this year ({ issues: the log's records, off:
  // the week's planned issue when it was called off ({ stage, templateId, title, by, why }) or null }).
  function weekIssues(state, week) {
    const p = state.weekPlan, off = p && p.year === state.year && p.week === week && p.atMs === null && p.off;
    return { issues: state.issueLog.filter(function (r) { return r.week === week; }),
      off: off ? Object.assign({}, off, { title: issueTitle(state, off.templateId) }) : null };
  }
  // A template's kind ('milestone', 'calendar', 'weather', 'fun'); an issue no longer in the list is a milestone one.
  function issueKind(state, id) { const t = templateById(state, id); return t ? tplKind(t) : 'milestone'; }

  function passingChange(state, job, pct) {
    const factor = 1 + pct / 100;
    if (!job.housingDetails) return {total: Math.max(1, Math.round(job.passings * factor))};
    const each = job.housingDetails.map(h => Math.min(state.config.scopedJobs.maxPassings, Math.max(1, Math.round(h.passings * factor))));
    return {each, total: each.reduce((a,b) => a+b, 0)};
  }
  // Share of issue-added work that remains: the rework-shield cards and the tech tree's line 2 first upgrade.
  function shieldOf(state, stageId) {
    return Math.max(0, 1 - (cardSum(state, 'issueWork', 'issueWorkCut', stageId) + T.value(state, stageId, 'issueWork')) / 100);
  }
  // The workdays an effect adds in a milestone: its days after that milestone's shield, to one decimal. The line in the popup
  // and the work applied both come from here, so they always match. An issue that was open in a save from before 18.0's
  // rounding has no `tenths` mark and keeps the numbers it showed.
  function issueWork(state, issue, eff, stageId) {
    const d = eff.days * shieldOf(state, stageId);
    return issue.tenths ? tenths(d) : d;
  }
  // An effect with a time of its own (a lost slot, a slowdown, a stop) or a passings change, to one decimal, in place.
  function timesToTenths(e) {
    if (['slot', 'slow', 'stop'].indexOf(e.type) >= 0 && typeof e.days === 'number') e.days = tenths(e.days);
    if (e.type === 'passings') e.pct = tenths(e.pct);
  }
  // Build 17's effect kinds in Build 18's (spec 10.15, Step 0 section 5), one to one: an open issue in an old save keeps
  // its options (and a held result) and resolves as it said. A send-back keeps its fixed redo (redoDays, not 35%); a divert
  // stays unshielded (raw), as its text says. Returns the new effect; a new kind is returned as it is.
  function newEffect(e, open) {
    switch (e.type) {
      case 'addWork': return { type: e.scope === 'allHousings' ? 'everyHousing' : 'delay', days: e.days };
      case 'addLaterWork': return { type: 'later', stage: e.stage, days: e.days, perHousing: true };
      case 'tempSlots': return { type: 'slot', stage: e.stage, add: e.add, days: e.days };
      case 'passingsPct': return { type: 'passings', pct: e.pct };
      case 'reworkTo': {
        const out = { type: 'sendBack', to: e.stage, redoDays: e.days };
        if (e.keep) out.keep = e.keep;
        if (e.fast) out.fast = e.fast;
        return out;
      }
      case 'divert': return open ? { type: 'other', days: e.days, raw: true } : { type: 'other', days: e.days };
      default: return e;
    }
  }
  // Every effect list of a template or a built issue (options, Risky branches, fallbacks), in place. open: a built issue.
  function newEffects(o, open) {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o.effects)) o.effects = o.effects.map(function (e) { return newEffect(e, open); });
    ['success', 'failure', 'fallback'].forEach(function (k) { newEffects(o[k], open); });
  }
  // The run's issue templates and its open issue, in Build 18's kinds (no change when they already are). The open issue's
  // divert Job becomes its `other` Job.
  function upgradeIssueKinds(state) {
    ((state.config.issues && state.config.issues.templates) || []).forEach(function (t) { (t.options || []).forEach(function (o) { newEffects(o, false); }); });
    const i = state.issue;
    if (!i) return state;
    (i.options || []).forEach(function (o) { newEffects(o, true); });
    if (i.divertJobId !== undefined) {
      if (i.otherJobId === undefined) i.otherJobId = i.divertJobId;
      delete i.divertJobId;
    }
    return state;
  }

  // Issues v2 (spec 2.2). A Job effect on a milestone-wide issue (no Job) does nothing; so do every / everyHousing on a
  // milestone with no active Job.
  // win: the result was a Risky win (or Escalate), for the bonus's settlement line. Returns a function to call once every
  // effect has landed (Resubmittal Day's note), or nothing.
  function applyEffect(state, issue, eff, win) {
    const job = issueJob(state, issue), st = issue.stage;
    const work = function (stageId) { return issueWork(state, issue, eff, stageId); };
    const add = function (u, d) { u.work += d; u.issue = (u.issue || 0) + d; };
    // Work on a Job in the issue's milestone: its unit (a job-level milestone), every unfinished housing, or one housing
    // (the issue's, else the first active, else the first unfinished).
    const workOn = function (j, d, unit, idx) {
      if (!j || j.stage !== st) return;
      if (j.cur) return add(j.cur, d);
      if (unit === 'everyHousing') return j.h.forEach(function (h) { if (!h.done) add(h, d); });
      const h = idx !== null && idx >= 0 && j.h[idx] && !j.h[idx].done ? j.h[idx] : j.h.find(function (x) { return x.active; }) || j.h.find(function (x) { return !x.done; });
      if (h) add(h, d);
    };
    const later = function (j, stageId, d, perHousing) {
      if (!j || (stageId === 'permit' && j.permitRequired === false)) return; // a Job with no permit never sees Permitting
      // Already back there (Resubmittal Day returned it at once): the work lands now, on its first unfinished unit(s).
      if (j.stage === stageId) {
        const open = j.cur ? [j.cur] : (j.h || []).filter(function (h) { return !h.done; });
        (perHousing ? open : open.slice(0, 1)).forEach(function (u) { u.work += d; u.issue = (u.issue || 0) + d; });
        return;
      }
      if (perHousing || stageById(state, stageId).level === 'job') j.extra[stageId] = (j.extra[stageId] || 0) + d;
      else (j.extraOnce = j.extraOnce || {})[stageId] = (j.extraOnce[stageId] || 0) + d;
    };
    const timed = function (fields) {
      const m = Object.assign({ stage: effStage(issue, eff) }, fields, { untilAbs: untilOf(state, eff), issueId: issue.id, title: issue.title });
      if (eff.days === 'week') m.week = true;
      if (eff.after) m.fromAbs = absNow(state) + eff.after * dayMs(state); // starts later ("then 40% slower")
      state.tempMods.push(m);
    };
    switch (eff.type) {
      case 'delay': workOn(job, work(st), 'housing', issue.housing); break;
      case 'everyHousing': workOn(job, work(st), 'everyHousing', null); break;
      case 'every':
        activeJobs(state, st).forEach(function (j) {
          if (eff.carry === 'later') later(j, eff.stage, work(eff.stage), eff.perHousing);
          else workOn(j, work(st), eff.carry === 'everyHousing' ? 'everyHousing' : 'housing', null);
        });
        break;
      case 'other': {
        // Shielded (spec 2.2), apart from a Build 17 divert in an open issue (raw). With no other active Job, this Job.
        const d = eff.raw ? eff.days : work(st);
        workOn(otherJob(state, issue) || job, d, 'housing', null);
        break;
      }
      case 'later': later(job, eff.stage, work(eff.stage), eff.perHousing); break;
      case 'slot':
        // 17.x's issue slots had no mark and ended with the week; Issues v2's carry over (issueId).
        state.tempMods.push({ stage: effStage(issue, eff), add: eff.add, untilAbs: absNow(state) + eff.days * dayMs(state), issueId: issue.id });
        break;
      case 'slow': timed({ speed: Math.max(0, 1 - eff.pct / 100) }); break;
      case 'stop': timed({ speed: 0 }); break;
      case 'passings': if (job) setPassings(state, job, eff.pct); break;
      case 'sendBack': if (job && job.stage === st) return sendBack(state, job, eff, issue); break;
      case 'bonus': issuePay(state, issue, bonusAmount(state, eff), win); break;
    }
  }
  // Spec 4.2: the Job leaves its milestone for Design (a redo) or Permitting (a new permit), at the front of that queue.
  // From Permitting, Permitting restarts afterwards (Saved Progress / Paperless Filing keep part or all of its progress);
  // from Construction, its housings are parked as they are and it comes back to them (front of the queue) once Design
  // and Permitting (its share of new work) are done.
  // Returns what Resubmittal Day has left to do (see resubmit), or nothing.
  function sendBack(state, job, eff, issue) {
    const title = issue.title, w = sendBackWork(state, job, eff, !issue.tenths), from = job.stage, had = job.cur ? job.cur.progress : 0;
    const was = job.cur ? { work: job.cur.work, progress: had, issue: job.cur.issue || 0 } : null; // for the abilities that bring it back
    if (from === 'permit') {
      const kept = w.keep && job.cur ? job.cur.progress * w.keep : 0;
      if (kept > 0) job.permitKept = kept;
    } else {
      // Its units wait as they are (no longer active: their slots free up).
      (job.cur ? [job.cur] : job.h).forEach(function (u) { u.active = false; });
      (job.parked = job.parked || {})[from] = job.cur ? { cur: job.cur } : { h: job.h };
    }
    // From Construction to Design: its share of new Permitting work waits for it (a Job that needed no permit skips it).
    if (w.to === 'design' && w.permit !== null && job.permitRequired !== false) (job.redo = job.redo || {}).permit = w.permit;
    enterStage(state, job, w.to, { work: w.to === 'design' ? w.design : w.permit, issue: w.to === 'design' ? w.design : w.permit, front: true });
    // The "sent back" mark (cards v2), and where it went from and to (Issues v2); backVisit ends as it leaves that milestone.
    job.sentBack = (job.sentBack || 0) + 1;
    job.backTo = w.to;
    job.backFrom = from;
    job.backVisit = w.to;
    jobNote(job, stageById(state, from).name + ': sent back to ' + stageById(state, w.to).name + (title ? ' (' + title + ')' : ''));
    // Billable Revisions pays on any send-back (its own milestone's card). Resubmittal Day (Ready, spec 5.2) is used by the
    // next send-back from any milestone: the Job returns at once to where it came from.
    cardEffects(state, 'sentBack', 'pay', 'permit', job).forEach(function (x) { cardPay(state, x.def, x.value, 'Sent back'); });
    if (from === 'permit') { job.permitBack = had; job.permitWas = was; }
    const re = readyEffects(state, 'sentBack', 'resubmit', from)[0];
    if (re) { useReadyCard(state, re.def.id); return resubmit(state, job, re, from); }
  }
  // Issues v2: a `bonus` effect's bonus passings, paid at the week's settlement as "<Risky win | Issue> · <title>".
  function issuePay(state, issue, amount, win) {
    if (!(amount > 0)) return;
    (state.issuePay = state.issuePay || []).push({ templateId: issue.templateId, title: issue.title, amount: amount, win: !!win });
  }

  // choiceIndex 0 (Safe), 1 (Risky) or 2 (Escalate, when it is equipped and ready).
  // A loss that a ready, equipped After-a-loss ability covers is held: the roll is made, nothing is applied yet, and the
  // issue stays open with issue.pending (the board stays stopped) until acceptResult or useLossAbility.
  function resolveIssue(state, choiceIndex, nowMs) {
    const issue = state.issue;
    if (!issue) return { ok: false, reason: 'No issue is waiting for a decision.' };
    if (issue.pending) return { ok: false, reason: 'The result is waiting: accept it or use the ability.' };
    if (choiceIndex === 2) return resolveWithAbility(state, nowMs);
    // Spec 5.3: a covered issue has one card and no roll; it resolves as covered, whichever option index comes.
    if (issue.covered) {
      const cv = issue.covered, safe = issue.options[0];
      const cons = ['No delay.'].concat(cv.pay > 0 ? ['Pays ' + passingCount(cv.pay) + '.'] : []);
      return finishIssue(state, 0, 'Covered by ' + cv.by, [], { kind: 'covered', success: null, by: cv.by, label: 'Covered by ' + cv.by, consequences: cons }, nowMs);
    }
    const opt = issue.options[choiceIndex];
    if (!opt) return { ok: false, reason: 'Choose one of the two options.' };
    let branch;
    let outcome;
    if (opt.kind === 'risky' && opt.same) {
      // Spec 5.3: Safe and Risky end the same either way: confirmed without a roll (FILED).
      branch = opt.success;
      outcome = { kind: 'safe', same: true, success: null, label: opt.label, consequences: opt.success.consequences };
    } else if (opt.kind === 'risky') {
      // Only a confirmed Risky choice draws from the risk stream; Safe never does.
      const roll = rand(state, 'risk');
      let success = roll < opt.chance, decided = opt.chance;
      // Second Chance (Ready, rule 14): a lost roll is rolled again once (the cards stream) with a better chance, capped at
      // 80% like every card's Risky chance (rule 15); the card is used. outcome.first: the lost first roll.
      const again = success ? null : readyEffects(state, 'risky', 'reroll', issue.stage)[0];
      let first = null;
      if (again) {
        useReadyCard(state, again.def.id);
        const chance = rerollChance(state, opt.chance, again.value / 100), r2 = rand(state, 'cards');
        // first.chance: the first roll's chance; outcome.chance: the re-roll's (the roll that decided it).
        first = { label: opt.failure.label, roll: roll, card: again.def.name, chance: opt.chance, roll2: r2 };
        success = r2 < chance;
        decided = chance;
      }
      branch = success ? opt.success : opt.failure;
      outcome = { kind: 'risky', success: success, roll: roll, chance: decided, label: branch.label, consequences: branch.consequences };
      if (first) outcome.first = first;
    } else {
      branch = opt;
      outcome = { kind: 'safe', success: null, label: opt.label, consequences: opt.consequences };
    }
    const offer = lossCover(state, issue, outcome);
    if (offer) {
      issue.pending = { choice: choiceIndex, outcome: outcome, ability: offer.id, slot: offer.slot };
      state.lastRealMs = nowMs;
      return { ok: true, outcome: outcome, pending: true, offer: offer.id };
    }
    if (holdForCoin(state, choiceIndex, outcome, nowMs)) return { ok: true, outcome: outcome, pending: true, coin: true };
    return finishIssue(state, choiceIndex, opt.label, branch.effects, outcome, nowMs);
  }
  // ---------- Vic's coin (26.1) ----------
  // After a Risky win (Second Look's too, Escalate's not) the result is held as a loss is for Second Look, with pending.coin: the
  // player keeps the win (acceptResult) or flips (flipCoin). The offer is in the save. The flip draws from a stream of its own
  // (rng.coin), and settles the issue in the same step, so nothing between the two can be saved or tried again.
  function holdForCoin(state, choice, outcome, nowMs) {
    if (!PMS.coin(state) || outcome.kind !== 'risky' || !outcome.success) return false;
    state.issue.pending = { choice: choice, outcome: outcome, ability: null, coin: true };
    state.lastRealMs = nowMs;
    return true;
  }
  // The Job that heads finishes: the issue's; on an issue of the whole milestone, the oldest working one there.
  function coinJob(state, issue) {
    const j = issue.jobId ? jobById(state, issue.jobId) : activeJobs(state, issue.stage)[0];
    return j && j.stage === issue.stage && !isBoss(j) ? j : null;
  }
  // { times, bonus (the win's own), heads (what heads pays), jobId, jobName, stage } or null when no coin is offered.
  function coinOffer(state) {
    const issue = state.issue, p = issue && issue.pending;
    if (!p || !p.coin) return null;
    const bonus = issue.options[p.choice].success.effects.filter(isBonus).reduce(function (n, e) { return n + bonusAmount(state, e); }, 0), j = coinJob(state, issue), times = PMS.coin(state);
    return { times: times, bonus: bonus, heads: bonus * times, jobId: j ? j.id : null, jobName: j ? j.name : null, stage: issue.stage };
  }
  function flipCoin(state, nowMs) {
    const o = coinOffer(state);
    if (!o) return { ok: false, reason: 'No coin to flip.' };
    const issue = state.issue, p = issue.pending, opt = issue.options[p.choice], heads = rand(state, 'coin') < 0.5;
    const pay = 'Pays ' + passingCount(o.bonus) + '.', now = heads ? 'Pays ' + passingCount(o.heads) + '.' : 'No bonus passings.';
    const effects = opt.success.effects.filter(function (e) { return heads || !isBonus(e); }).map(function (e) { return isBonus(e) ? { type: 'bonus', amount: bonusAmount(state, e) * o.times } : e; });
    state.pm.run = heads ? state.pm.run + 1 : 0;
    stats.onMove(state, state.pm.run);
    const outcome = Object.assign({}, p.outcome, { consequences: p.outcome.consequences.map(function (c) { return c.replace(pay.slice(0, -1), now.slice(0, -1)); }),
      coin: { heads: heads, times: o.times, bonus: heads ? o.heads : 0, jobId: heads ? o.jobId : null, jobName: heads ? o.jobName : null } });
    return finishIssue(state, p.choice, opt.label, effects, outcome, nowMs);
  }

  // Applies the chosen effects, records the result and lets the board run again.
  function finishIssue(state, choiceIndex, choiceLabel, effects, outcome, nowMs) {
    const issue = state.issue;
    if (outcome.kind === 'risky' || outcome.ability === 'escalate') treeOnRisky(state, issue.stage, !!outcome.success);
    if (outcome.kind === 'risky') { cardsOnRisky(state, issue, !!outcome.success); stats.onRisky(state, !!outcome.success); }
    if (issue.free) {
      // The payout line reads "Covered · <issue> · <card>" (spec 5.3).
      const x = readyEffects(state, 'issue', 'free', issue.stage).filter(function (r) { return r.def.id === issue.free; })[0];
      if (x) { useReadyCard(state, x.def.id); cardPay(state, x.def, x.value, 'Issue covered', false, 'Covered · ' + issue.title + ' · ' + x.def.name); }
    }
    // Lucky Stamp is used by the Risky loss it changed; Paper Trail pays for a Safe choice.
    if (issue.lucky && outcome.kind === 'risky' && !outcome.success) useReadyCard(state, issue.lucky);
    if (outcome.kind === 'safe') cardEffects(state, 'issue', 'safePay', issue.stage).forEach(function (x) { cardPay(state, x.def, x.value, 'Safe choice'); });
    const win = outcome.kind === 'risky' ? !!outcome.success : outcome.ability === 'escalate';
    const was = undoBefore(state);
    effects.map(function (e) { return applyEffect(state, issue, e, win); }).forEach(function (after) { if (after) after(); });
    state.undo = undoAfter(state, issue, was); // what the ability Rollback can undo: only this issue's harm
    if (outcome.coin && outcome.coin.jobId) { const j = coinJob(state, issue); if (j) finishNow(state, [j], 'heads, finished', true); }
    // Rosalind: every second Safe choice (BALANCE) also approves everything in Permitting.
    let approved = null;
    if (outcome.kind === 'safe' && PMS.safeTaken(state)) {
      const jobs = abilityJobs(state, 'permit');
      approved = { jobs: jobs.length };
      finishNow(state, jobs, PMS.card(PMS.cardId(state.pm.id)).name + ', approved');
    }
    const base = clone(issue);
    delete base.pending;
    const record = Object.assign(base, { choice: choiceIndex, choiceLabel: choiceLabel, outcome: outcome });
    if (approved) record.approved = approved;
    state.issueLog.push(record);
    state.lastIssueResult = record;
    state.issue = null;
    state.lastRealMs = nowMs; // time spent deciding is discarded
    fillSlots(state);
    return { ok: true, outcome: outcome };
  }
  // A held result: keep it as rolled. The ability stays ready for the next time.
  function acceptResult(state, nowMs) {
    const issue = state.issue;
    if (!issue || !issue.pending) return { ok: false, reason: 'No result is waiting.' };
    const p = issue.pending, opt = issue.options[p.choice];
    const branch = opt.kind === 'risky' ? (p.outcome.success ? opt.success : opt.failure) : opt;
    return finishIssue(state, p.choice, opt.label, branch.effects, p.outcome, nowMs);
  }
  // Tech tree after a Risky roll: Lessons Learned and Post-Mortem wait for the next Job / issue after a loss; the line 2
  // branch A ends pay bonus passings at the week's settlement (Design Review Board: double from the 3rd win in a row;
  // Resubmittal Record: losses pay a quarter), +50% per further level of the end (payMult).
  function treeOnRisky(state, stage, success) {
    if (!state.tree || !T.any(state)) return;
    const t = state.tree;
    if (!success) {
      const l = T.value(state, stage, 'lessons');
      if (l) t.flags['lessons:' + stage] = l;
      if (T.ownedOf(state, stage, 'postMortem')) t.flags['postMortem:' + stage] = Math.max(0.1, Math.round((0.5 - T.value(state, stage, 'postMortemCut') / 100) * 100) / 100);
    }
    const end = T.ownedOf(state, stage, 'riskyWin');
    if (!end) return;
    const e = end.effect;
    t.streak[stage] = success ? (t.streak[stage] || 0) + 1 : 0;
    const amount = Math.round((success ? e.amount * (e.streak && t.streak[stage] >= e.streak ? 2 : 1) : e.lossShare ? Math.round(e.amount * e.lossShare) : 0) * payMult(state, stage));
    if (amount) t.pending.push({ label: end.name + (success ? '' : ' (loss)'), amount: amount });
  }

  // Cards after a Risky roll: Rubber Stamp is used and pays; Near-Miss Reporting pays on a loss. Both are paid at the week's
  // settlement (state.cardPay, like the tree's Risky payouts).
  // reason: the settlement line's (a Risky roll when not given); merge: add to the card's line this week (Speed Dial pays per
  // click, one line).
  // label: the line's own words in place of the card's name (a covered issue: "Covered · <issue> · <card>").
  function cardPay(state, def, amount, reason, merge, label) {
    if (!(amount > 0)) return;
    const list = state.cardPay = state.cardPay || [];
    const line = merge && list.find(function (p) { return p.card === def.id; });
    if (line) { line.amount += amount; return; }
    const p = { card: def.id, label: label || def.name, amount: amount };
    if (reason) p.reason = reason;
    list.push(p);
  }
  // Rule 6: a card that spends bonus passings (Rush Fee, Expedite Fee) takes no more than the bank holds; the bank never
  // goes below 0. Spent now, listed in the week's settlement (state.cardSpent, one line per card). Returns what it took.
  function cardSpend(state, def, amount) {
    const a = Math.min(amount, Math.max(0, state.bonusBank));
    if (!(a > 0)) return 0;
    state.bonusBank -= a;
    stats.onSpend(state, a);
    const list = state.cardSpent = state.cardSpent || [];
    const line = list.find(function (p) { return p.card === def.id; });
    if (line) line.amount += a; else list.push({ card: def.id, label: def.name, amount: a });
    return a;
  }
  // Resubmittal Day: a Job just sent back returns at once to the front of the queue it came from. From Permitting, with the
  // Permitting progress it had plus the card's share of its work (at most 95% done); from Construction, to its parked
  // housings, each unfinished one the card's share of its work further along (at most 95% each). No redo waits for it.
  function resubmit(state, job, x, from) {
    from = from || 'permit';
    const back = job.permitBack || 0;
    delete job.permitKept;
    if (job.redo) { delete job.redo.design; delete job.redo.permit; if (!Object.keys(job.redo).length) delete job.redo; }
    enterStage(state, job, from, { front: true });
    const units = job.cur ? [job.cur] : job.h.filter(function (h) { return !h.done; });
    units.forEach(function (u, i) {
      const base = job.cur && from === 'permit' ? back : u.progress;
      u.progress = Math.min(u.work * 0.95, Math.max(u.progress, base + u.work * x.value / 100));
    });
    // The note waits until every effect of the issue has landed (The bore that wasn't adds Construction work after its
    // send-back), so its progress is the Job's own.
    return function () {
      const u0 = job.cur || job.h.find(function (h) { return !h.done; });
      jobNote(job, stageById(state, from).name + ': ' + x.def.name + ' returned it at once' + (u0 ? ', ' + Math.round(u0.progress / u0.work * 100) + '% done' : ''));
    };
  }
  function cardsOnRisky(state, issue, success) {
    const pay = function (def, amount) { cardPay(state, def, amount); };
    if (issue.stamp) {
      const x = readyEffects(state, 'risky', 'autoWin', issue.stage).filter(function (r) { return r.def.id === issue.stamp; })[0];
      if (x) { useReadyCard(state, x.def.id); pay(x.def, x.value); }
    }
    if (!success) cardEffects(state, 'risky', 'lossPay', issue.stage).forEach(function (x) { pay(x.def, x.value); });
    // Peer Pressure: a win also takes workdays off that Job's work in the milestone (its active unit, never past done).
    if (success) {
      const job = jobById(state, issue.jobId);
      const days = cardEffects(state, 'risky', 'winDays', issue.stage).reduce(function (n, x) { return n + (issue.tenths ? tenths(x.value) : x.value); }, 0);
      if (days && job && job.stage === issue.stage) {
        const u = job.cur ? job.cur : job.h[issue.housing] && !job.h[issue.housing].done ? job.h[issue.housing] : job.h.find(function (h) { return h.active; });
        if (u) {
          u.progress = Math.min(u.work, u.progress + days);
          jobNote(job, stageById(state, issue.stage).name + ': ' + cardEffects(state, 'risky', 'winDays', issue.stage)[0].def.name + ' -' + dayCount(days));
        }
      }
    }
    if (!success) {
      // Plan B Route reads this week's mark (the lostRisky condition); Rubber Ducky Review waits for the next issue there.
      const planB = activeCards(state).some(function (card) {
        const d = cardDef(state, card.familyId);
        return d.kind !== 'fiscal' && d.effects.some(function (e) { return e.if && e.if.lostRisky && (e.stage || d.stage) === issue.stage; });
      });
      if (planB) cardWeekFlag(state, 'lost:' + issue.stage);
      cardEffects(state, 'risky', 'lossSkip', issue.stage).forEach(function (x) { duckyArm(state, x.def.id, issue.stage); });
    }
  }
  // Rubber Ducky Review (rule 13): after a loss, the next issue planned in the milestone has the card's chance to be called
  // off. The coming week's plan exists already, so it is checked now; otherwise the card waits (state.cardWait) for the
  // next plan with an issue there (cardOdds).
  function duckyArm(state, id, stageId) {
    const p = state.nextIssuePlan;
    (state.cardWait = state.cardWait || {})[id] = stageId;
    if (p && p.atMs !== null && p.stage === stageId) cardWaitOdds(state, p);
  }
  function cardWaitOdds(state, plan) {
    const w = state.cardWait;
    if (!w || plan.atMs === null) return;
    Object.keys(w).forEach(function (id) {
      if (w[id] !== plan.stage) return;
      delete w[id];
      const card = state.equipped.find(function (c) { return c.familyId === id; });
      if (!card) return;
      const e = cardDef(state, id).effects.filter(function (x) { return x.hook === 'risky' && x.type === 'lossSkip'; })[0];
      if (rand(state, 'cards') < effectValue(state, card, e) / 100) callOff(plan, cardDef(state, id).name);
    });
    if (!Object.keys(w).length) delete state.cardWait;
  }
  // Tribal Knowledge: an issue in the milestone starts its count over (state.cardStacks; the week's end adds a week).
  // Clean Record and Safety Bonus are marked (this month, this week); Spare Parts Van adds its slot for workdays (a tempMod
  // carrying the card, gone at the week's end like an issue's).
  function cardsOnIssue(state, stageId) {
    activeCards(state).forEach(function (card) {
      const d = cardDef(state, card.familyId);
      if (d.kind === 'fiscal' || !d.effects.some(function (e) { return ((e.hook === 'speed' && e.type === 'perStack' && !e.count) || e.type === 'cleanPay' || e.type === 'weekCleanPay') && (e.stage || d.stage) === stageId; })) return;
      const c = state.cardStacks = state.cardStacks || {};
      c[d.id] = d.effects.some(function (e) { return e.type === 'weekCleanPay'; }) ? { n: 0, hit: true, wk: state.year + ':' + state.week } : { n: 0, hit: true };
    });
    cardEffects(state, 'issue', 'issueSlots', stageId).forEach(function (x) {
      state.tempMods.push({ stage: stageId, add: 1, untilAbs: absNow(state) + x.value * dayMs(state), card: x.def.id });
    });
  }
  // A Risky-payout end's further levels: +50% each (Zero Incident Record: both of its payouts).
  function payMult(state, stage) { return 1 + T.value(state, stage, 'riskyPayout') / 100; }

  // ---------- time ----------
  function canRun(state) { return state.phase === 'running' && !state.paused && !state.issue && !state.still; }

  // Event-driven: steps exactly to each completion, arrival, issue, or modifier boundary in time order.
  function followUpView(state, jobId) {
    const cfg = state.config.followUp, job = state.jobs.find(j => j.id === jobId);
    if (!cfg || !job || !stageById(state, job.stage)) return { available: false, reason: 'Follow Up unavailable.' };
    const off = stopBy(state, job.stage);
    const special = takesHits(state, job);
    const reason = !canRun(state) ? 'Available while the week is running.' :
      !activeCount(job) ? 'This Job is waiting for a slot.' :
      !special && off ? off + ': ' + stageById(state, job.stage).name + ' does no work now.' : '';
    return { stage: job.stage, workDays: special ? 0 : clickWorkDays(state) * clickMult(state, job.stage) * PMS.ownClicks(state), hit: special ? hitWorth(state, job.stage, isBoss(job) ? PMS.ownClicks(state) : 1) : 0, available: !reason, reason };
  }
  // Clicks count in game time: a manual click (per real second) is worth the 1x value times the speed, so a steady clicking
  // pace credits the same work per game week at every speed (see config followUp).
  function clickWorkDays(state) { return state.config.followUp.workDaysPerClickAt1x * state.timeSpeed; }
  // Tech tree line 1 second upgrade: Follow Ups on the milestone's Jobs are worth more.
  // Cards v2, rule 3: click cards (clickPct adds to the tree's %, clickTimes multiplies) count for Follow Ups and for the
  // automatic ones alike (runAutos uses this too). A stopped milestone (Planning Offsite) gets no work from either.
  function clickMult(state, stageId) { return stopped(state, stageId) ? 0 : clickBonus(state, stageId); }
  // The click bonuses alone: hits on Special Jobs still count in a stopped milestone.
  function clickBonus(state, stageId) {
    const times = cardEffects(state, 'click', 'clickTimes', stageId).reduce(function (m, x) { return m * x.value; }, 1);
    return (1 + (T.value(state, stageId, 'click') + cardSum(state, 'click', 'clickPct', stageId)) / 100) * times;
  }
  // A player's Follow Up (mouse or keyboard). Automatic clicks (line D and Crew Check-In) run in the clock: runAutos.
  // fixedClicks (scripted players and tests only; the page never passes it): that many clicks at the 1x value, at any speed.
  function followUp(state, jobId, nowMs, expectedStage, fixedClicks) { return playerClick(state, jobId, nowMs, expectedStage, fixedClicks, false); }
  // One click of a press that stays down (Build 22, Steady Hand): the player's own click, but it takes off only heldClickWorth
  // (half) of a real click's work time, bonuses included, here and on any Job a perk passes it on to. It only does work: it never takes
  // HP from an Escalation or raises a Golden Job's multiplier, on the held Job or on any Job a perk passes it on to. Every held
  // click goes through here; Reworks and the "Bring in a Job" pad have no such call at all.
  function heldClick(state, jobId, nowMs, expectedStage) {
    if (!holdRules(state)) return { ok: false, reason: 'Needs Steady Hand.' };
    return playerClick(state, jobId, nowMs, expectedStage, 0, true);
  }
  // What holding does in this run: { waitMs, perSecond, slip, next (Next in Line) }, or null without Steady Hand.
  const HOLD = { speed: 'construction-steady-hand', next: 'construction-next-in-line' };
  function holdRules(state) {
    const lv = state.tree ? T.level(state, HOLD.speed) : 0, c = state.config.hold;
    return lv > 0 && c ? { waitMs: c.waitMs, slip: c.slip, perSecond: c.perSecond[Math.min(lv, c.perSecond.length) - 1], next: T.owned(state, HOLD.next) } : null;
  }
  // A held Job in the milestone the hold began in: 'work' (held clicks land), 'wait' (it is still there, but paused, without a
  // slot, stopped, or a Special Job only real clicks count on) or 'gone' (it left the milestone).
  function heldState(state, jobId, stageId) {
    const job = state.jobs.find(function (j) { return j.id === jobId; });
    if (!job || job.stage !== stageId) return 'gone';
    return followUpView(state, jobId).available && !takesHits(state, job) ? 'work' : 'wait';
  }
  // Next in Line: the first Job of the milestone's line that held clicks can work on, or null.
  function nextToHold(state, stageId) {
    return stageJobs(state, stageId).find(function (j) { return activeCount(j) > 0 && !takesHits(state, j); }) || null;
  }
  function playerClick(state, jobId, nowMs, expectedStage, fixedClicks, held) {
    const before = followUpView(state, jobId);
    if (!before.available) return { ok: false, reason: before.reason };
    syncClock(state, nowMs);
    const v = followUpView(state, jobId);
    if (!v.available) return { ok: false, reason: v.reason };
    if (v.stage !== before.stage || (expectedStage && v.stage !== expectedStage)) return { ok: false, reason: 'This Job moved to another milestone.' };
    const target = activeUnits(state).filter(u => u.job.id === jobId && !u.shadow)
      .sort((a,b) => (a.unit.work-a.unit.progress)-(b.unit.work-b.unit.progress))[0];
    if (!target) return { ok: false, reason: 'No active work to follow up on.' };
    const mine = PMS.ownClicks(state); // the PM's part (26.0): work time and an Escalation's HP
    const want = (fixedClicks > 0 ? state.config.followUp.workDaysPerClickAt1x * fixedClicks : clickWorkDays(state)) * clickMult(state, v.stage) * (held ? state.config.hold.heldClickWorth : 1) * mine;
    // A Special Job takes a hit instead of work, and what is left of its last hit is not turned into work.
    const hits = fixedClicks > 0 ? fixedClicks : 1, own = takesHits(state, target.job);
    if (own && held) return { ok: false, reason: 'Held clicks only speed up the Job.' };
    const hit = own ? specialHit(state, target.job, tenths(hitWorth(state, v.stage, isBoss(target.job) ? mine : 1) * hits)) : 0;
    const work = own ? 0 : Math.min(want, target.unit.work - target.unit.progress);
    target.unit.progress += work;
    // Redline Party (rule 3: the player's own clicks only): the same click also lands on the next active Jobs of the
    // milestone in line after this one (then from the front), each on its unit nearest done.
    // Hank's Double Time (26.1): in Construction it lands on the next working Job too, at the card's share of its strength.
    const chain = cardSum(state, 'click', 'chain', v.stage), also = [], echo = v.stage === 'construction' ? PMS.echo(state) : 0;
    if (chain > 0 || echo > 0) {
      const act = stageJobs(state, v.stage).filter(function (j) { return activeCount(j) > 0; });
      const at = act.indexOf(target.job);
      const land = function (j, share) {
        const u = activeUnits(state).filter(function (x) { return x.job === j && !x.shadow; })
          .sort(function (a, b) { return (a.unit.work - a.unit.progress) - (b.unit.work - b.unit.progress); })[0];
        if (!u) return;
        if (takesHits(state, j)) {
          if (held) return;
          const h = specialHit(state, j, tenths(hitWorth(state, v.stage, isBoss(j) ? mine : 1) * hits * share));
          if (h) also.push({ jobId: j.id, workDays: 0, hit: h, unit: u });
          return;
        }
        const w = Math.min(want * share, u.unit.work - u.unit.progress);
        if (!(w > 0)) return;
        u.unit.progress += w;
        also.push({ jobId: j.id, workDays: w, unit: u });
      };
      const next = act.slice(at + 1).concat(act.slice(0, at));
      next.slice(0, chain).forEach(function (j) { land(j, 1); });
      if (echo && next.length) land(next[0], echo);
    }
    // Speed Dial (rule 3: the player's own clicks only): each Follow Up pays, up to the card's cap a week (state.cardStacks:
    // the week and what it paid; one settlement line). A held click counts for heldClickWorth (half) of one: only whole passings are
    // paid, and the rest (`part`) waits for the next held click that completes it. Nothing waits at the cap.
    cardEffects(state, 'click', 'pay', v.stage).forEach(function (x) {
      const wk = state.year + ':' + state.week, c = state.cardStacks = state.cardStacks || {};
      const st = c[x.def.id] && c[x.def.id].wk === wk ? c[x.def.id] : (c[x.def.id] = Object.assign({ n: 0, wk: wk }, c[x.def.id] && c[x.def.id].part ? { part: c[x.def.id].part } : null));
      let pay = x.value;
      if (held) {
        const owed = Math.round(((st.part || 0) + x.value * state.config.hold.heldClickWorth) * 1e6) / 1e6;
        pay = Math.floor(owed);
        if (st.n + pay < x.effect.cap && owed > pay) st.part = Math.round((owed - pay) * 1e6) / 1e6; else delete st.part;
      }
      const a = Math.min(pay, x.effect.cap - st.n);
      if (a > 0) { st.n += a; cardPay(state, x.def, a, 'Follow Ups', true); }
    });
    stats.onMove(state, PMS.clicked(state, held));
    // Apply the usual milestone gate; unused boost never spills to another housing or stage.
    completeUnits(state, [target].concat(also.map(function (x) { return x.unit; })));
    fillSlots(state);
    learnHousings(state);
    const out = { ok: true, jobId: target.job.id, workDays: work };
    if (hit) out.hit = hit;
    if (also.length) out.also = also.map(function (x) { return x.hit ? { jobId: x.jobId, workDays: 0, hit: x.hit } : { jobId: x.jobId, workDays: x.workDays }; });
    return out;
  }
  function advance(state, dtMs) {
    if (!canRun(state) || !(dtMs > 0)) return 0;
    const total = weekMs(state);
    const start = state.simMs;
    const end = Math.min(total, start + dtMs);
    const weekStartAbs = (state.week - 1) * total;
    fillSlots(state);
    while (state.simMs < end - EPS) {
      const units = activeUnits(state);
      let next = end;
      units.forEach(function (u) {
        if (!(u.rate > 0)) return;
        next = Math.min(next, state.simMs + Math.max(0, u.unit.work - u.unit.progress) / u.rate);
        // Tech tree closeout upgrades speed up the last 20% of a unit's work: step to that point so the rate changes there.
        const at = CLOSEOUT_AT * u.unit.work;
        if (u.unit.progress < at - WORK_TOL && state.tree && T.value(state, u.job.stage, 'closeout')) next = Math.min(next, state.simMs + (at - u.unit.progress) / u.rate);
      });
      const filling = padRate(state);
      if (filling) next = Math.min(next, state.simMs + Math.max(0, state.config.intakePad.clicks - state.intake.meter) / filling);
      const batch = (state.schedule[state.week] || [])[state.arrivalCursor];
      if (batch) next = Math.min(next, Math.max(batch.atMs, state.simMs));
      next = Math.min(next, Math.max(state.reserveCheckMs, state.simMs));
      if (state.issuePlan) next = Math.min(next, Math.max(state.issuePlan.atMs, state.simMs));
      next = Math.min(next, specialNext(state));
      state.tempMods.forEach(function (m) { const t = m.untilAbs - weekStartAbs; if (t > state.simMs) next = Math.min(next, t); });
      // Abilities: the end of a lasting effect (Night Shift's speed changes there), and the auto-clickers' next click.
      const wk0 = gameWeeks(state) - state.simMs / total;
      abilityEffects(state).forEach(function (fx) { if (fx.until !== undefined) { const t = (fx.until - wk0) * total; if (t > state.simMs + EPS) next = Math.min(next, t); } });
      if (autoStages(state).length) next = Math.min(next, Math.max(autoState(state).next, state.simMs));
      const kick = KICKOFF_DAYS * dayMs(state);
      if (state.simMs < kick - EPS) next = Math.min(next, kick);
      // Deadline Panic: a card that reads the day changes speed at each day's start.
      if (dayCards(state)) { const day = (Math.floor(state.simMs / dayMs(state) + EPS) + 1) * dayMs(state); if (day < total - EPS) next = Math.min(next, day); }

      const step = next - state.simMs;
      recordStep(state, step);
      units.forEach(function (u) { u.unit.progress += u.rate * step; });
      if (filling) state.intake.meter = Math.min(state.config.intakePad.clicks, state.intake.meter + filling * step);
      state.simMs = next;
      completeUnits(state, units);
      specialStep(state, step / state.timeSpeed);
      const now = absNow(state);
      state.tempMods = state.tempMods.filter(function (m) { return m.untilAbs > now + EPS; });
      endAbilityEffects(state);
      runAutos(state);
      processArrivals(state);
      if (checkIssue(state)) break;
      fillSlots(state);
      checkReserve(state);
      fillSlots(state);
      if (filling) padDone(state);
    }
    // The week's end waits for a Rework (a player who speeds up can reach it first): the rest of the time runs its countdown.
    if (state.special.rework && state.simMs >= total - EPS) reworkTick(state, (dtMs - (state.simMs - start)) / state.timeSpeed);
    if (!state.issue && !state.special.rework && state.simMs >= total - EPS) {
      state.simMs = total;
      weekEndCards(state);
      // 17.0 step 6: a card's timed slot (Spare Parts Van) keeps the workdays it has left for next week. Issues v2 (spec
      // 10.1): so does an issue's slot, slow or stop, apart from a slow for the rest of the week.
      const end = absNow(state);
      state.tempMods.forEach(function (m) { if (carries(m)) { m.leftMs = Math.max(0, m.untilAbs - end); if (m.fromAbs !== undefined) m.fromLeftMs = Math.max(0, m.fromAbs - end); } });
      state.phase = 'friday';
    }
    learnHousings(state);
    return state.simMs - start;
  }

  // A card in play whose effect depends on the day of the week (a weekday condition).
  function dayCards(state) {
    return activeCards(state).some(function (card) {
      const d = cardDef(state, card.familyId);
      return d.kind !== 'fiscal' && d.effects.some(function (e) { return e.if && e.if.weekday !== undefined; });
    });
  }
  // End-of-Week Flush: when the week ends, every Job of the milestone more than the card's share done (each unit of work,
  // active or waiting) finishes it.
  // Finishes these units at the week's end (units: the list to complete after). An Escalation's last unit only has its work
  // done and keeps its place. False when nothing was left to do.
  function finishUnits(job, list, units) {
    const keep = bossUnit(job);
    const todo = list.filter(function (u) { return u !== keep || u.progress < u.work - WORK_TOL; });
    todo.forEach(function (u) { u.progress = u.work; if (u !== keep) { u.active = true; units.push({ job: job, unit: u }); } });
    return todo.length > 0;
  }
  function weekEndCards(state) {
    let moved = false;
    state.config.stages.forEach(function (st) {
      const fx = cardEffects(state, 'weekEnd', 'finishOver', st.id);
      if (!fx.length) return;
      const over = Math.min.apply(null, fx.map(function (x) { return x.value; })) / 100;
      const units = [];
      stageJobs(state, st.id).forEach(function (job) {
        const list = job.cur ? [job.cur] : job.h.filter(function (h) { return !h.done; });
        if (!list.length || !list.every(function (u) { return u.work > 0 && u.progress / u.work > over + 1e-9; })) return;
        if (!finishUnits(job, list, units)) return;
        jobNote(job, st.name + ': ' + fx[0].def.name + ' finished it at the week\'s end');
      });
      if (units.length) { completeUnits(state, units); moved = true; }
    });
    // Punch-List Day: every Job with one housing left finishes it when that housing is more than the card's share built.
    state.config.stages.forEach(function (st) {
      const fx = cardEffects(state, 'weekEnd', 'lastOver', st.id);
      if (!fx.length) return;
      const over = Math.min.apply(null, fx.map(function (x) { return x.value; })) / 100, units = [];
      stageJobs(state, st.id).forEach(function (job) {
        const left = job.h ? job.h.filter(function (h) { return !h.done; }) : [];
        if (left.length !== 1 || !(left[0].work > 0 && left[0].progress / left[0].work > over + 1e-9)) return;
        if (!finishUnits(job, left, units)) return;
        jobNote(job, st.name + ': ' + fx[0].def.name + ' finished its last housing at the week\'s end');
      });
      if (units.length) { completeUnits(state, units); moved = true; }
    });
    // Mass Cutover: every Job in the milestone more than the card's share done (all its work, housings together) finishes.
    state.config.stages.forEach(function (st) {
      const fx = cardEffects(state, 'weekEnd', 'jobOver', st.id);
      if (!fx.length) return;
      const over = Math.min.apply(null, fx.map(function (x) { return x.value; })) / 100, units = [];
      stageJobs(state, st.id).forEach(function (job) {
        const list = job.cur ? [job.cur] : job.h;
        const work = list.reduce(function (a, u) { return a + u.work; }, 0), done = list.reduce(function (a, u) { return a + Math.min(u.work, u.progress); }, 0);
        if (!(work > 0 && done / work > over + 1e-9)) return;
        if (!finishUnits(job, list.filter(function (u) { return !u.done; }), units)) return;
        jobNote(job, st.name + ': ' + fx[0].def.name + ' finished it at the week\'s end');
      });
      if (units.length) { completeUnits(state, units); moved = true; }
    });
    if (moved) fillSlots(state);
  }

  // Stats: slot use and queue length per stage during one step (the board does not change inside a step).
  function recordStep(state, step) {
    if (!state.stats || typeof state.stats.sim !== 'object' || !(step > 0)) return;
    const by = {};
    state.config.stages.forEach(function (st) { by[st.id] = { active: 0, queued: 0, slots: stageSlots(state, st.id) }; });
    state.jobs.forEach(function (j) { const b = by[j.stage]; if (b) { b.active += activeCount(j); b.queued += queuedCount(j); } });
    stats.onStep(state, step, by);
  }

  // Applies real elapsed time since the last sync. Stops at the first issue or Friday; leftover time is discarded.
  // While an ability's effect plays the week stands still (standStill): that time never becomes work, and nothing comes due.
  function syncClock(state, nowMs) {
    if (state.still) {
      const end = state.still.from + state.still.ms;
      if (nowMs >= state.still.from && nowMs < end) { state.lastRealMs = nowMs; return 0; }
      state.lastRealMs = nowMs >= end ? Math.max(state.lastRealMs, end) : nowMs; // a computer clock set back ends it too
      delete state.still;
    }
    if (!canRun(state)) { state.lastRealMs = nowMs; return 0; }
    const dt = Math.max(0, nowMs - state.lastRealMs);
    state.lastRealMs = nowMs;
    const advanced = advance(state, dt * state.timeSpeed);
    stats.onClock(state, advanced, state.timeSpeed);
    if (!specialHold) PMS.tick(state, advanced / state.timeSpeed); // Jules' streak: only while the week runs and the board can be seen
    if (state.config.autoWeekReport && state.phase === 'friday') {
      endWeek(state);
      if (state.phase === 'recap' && !state.runComplete) continueToNextMonth(state);
    }
    return advanced;
  }

  // The week stands still for ms of real time from now, or until goOn. It ends by itself, whatever becomes of the page, and is
  // never saved. Nothing else is touched: a paused week stays paused.
  function standStill(state, ms, nowMs) { syncClock(state, nowMs); state.still = { from: nowMs, ms: ms }; }
  function goOn(state, nowMs) { if (!state.still) return; syncClock(state, nowMs); delete state.still; }
  function standing(state) { return !!state.still; }

  // Which of the run's speeds this is (0 = slowest), or -1. Compared with a tolerance: 4/3 and 8/3 are not exact numbers.
  function speedIndex(state, speed) {
    const v = speed === undefined ? state.timeSpeed : speed;
    return state.config.timeSpeeds.findIndex(function (x) { return Math.abs(x - v) < 1e-6; });
  }
  // The speed's name for the player and the stats ('slow', 'medium', 'fast'); the player never sees a multiplier.
  function speedName(state, speed) { return stats.speedKey(state.config, speed === undefined ? state.timeSpeed : speed); }
  // How long a week lasts at a speed, in real seconds (120 / 90 / 45).
  function weekRealSeconds(state, speed) { return Math.round(state.config.weekSeconds / (speed === undefined ? state.timeSpeed : speed) * 10) / 10; }
  function setTimeSpeed(state, speed, nowMs) {
    const i = speedIndex(state, speed);
    if (i < 0 || state.issue || !['ready', 'running'].includes(state.phase)) return { ok: false };
    syncClock(state, nowMs);
    if (state.issue || !['ready', 'running'].includes(state.phase)) return { ok: false };
    state.timeSpeed = state.config.timeSpeeds[i];
    return { ok: true };
  }

  // A timed effect that carries over the week's end: a card's (Spare Parts Van) or an issue's, unless it ends with the week.
  function carries(m) { return !!(m.card || m.issueId) && !m.week; }
  // The carried effect, re-added at the start of the week with the workdays it had left.
  function carryMod(state, m) {
    const out = {};
    Object.keys(m).forEach(function (k) {
      if (k === 'leftMs' || k === 'fromLeftMs') return;
      out[k] = k === 'untilAbs' ? absNow(state) + m.leftMs : k === 'fromAbs' ? absNow(state) + (m.fromLeftMs || 0) : m[k];
    });
    return out;
  }
  function startWeek(state, nowMs) {
    if (state.phase !== 'ready') return { ok: false, reason: 'Week is not ready to start.' };
    state.activeWeekCards = state.nextWeekCards;
    state.nextWeekCards = [];
    const carried = state.tempMods.filter(function (m) { return carries(m) && m.leftMs > EPS; });
    state.tempMods = [];
    state.phase = 'running';
    stats.onRobots(state, autoStages(state).length);
    state.paused = false;
    state.simMs = 0;
    // 17.0 step 6: a card's slot carries what it had left (from Friday close); Issues v2: an issue's slot, slow or stop too.
    carried.forEach(function (m) { state.tempMods.push(carryMod(state, m)); });
    state.lastRealMs = nowMs;
    state.arrivalCursor = 0;
    state.reserveCount = 0;
    if (state.tree) state.tree.week = { designStarts: 0 };
    const reserve = state.config.intakeReserve;
    state.reserveCheckMs = reserve && reserve.enabled ? Math.max(0.01,reserve.intervalDays) * dayMs(state) : Infinity;
    // This week's issue was planned a week ago (planIssue); the first week of a run, or a save from before Build 18,
    // plans it now. It stays as the week's plan (weekPlan, for Forecast); issuePlan is what is still to happen.
    // Then the next week's plan is made, so it is always one week ahead.
    const p = state.nextIssuePlan;
    const plan = p && p.year === state.year && p.week === state.week ? p : planIssue(state, state.year, state.week);
    state.weekPlan = plan;
    state.issuePlan = plan.atMs === null ? null : { atMs: plan.atMs, stage: plan.stage, templateId: plan.templateId };
    if (state.abilities) autoState(state).next = AUTO_MS;
    startSpecials(state);
    processArrivals(state);
    weekStartCards(state);
    quietStart(state);
    fillSlots(state);
    state.nextIssuePlan = state.week >= totalWeeks(state) ? planIssue(state, state.year + 1, 1) : planIssue(state, state.year, state.week + 1);
    return { ok: true };
  }

  // Cards at the start of their week: Weekend Load Study moves every active Job of its milestone a number of workdays along;
  // Bulk Survey Pull makes every Job waiting in its queue that share done (never less done than it was).
  function weekStartCards(state) {
    // Expedite Fee: the first queued Jobs (in queue order) start part done, each for bonus passings, as many as the bank
    // covers (rule 6).
    state.config.stages.forEach(function (st) {
      cardEffects(state, 'weekStart', 'expedite', st.id).forEach(function (x) {
        let n = x.value;
        queueOrder(state, st.id).forEach(function (job) {
          if (n <= 0 || !job.cur || job.cur.active || job.bumped || state.bonusBank < x.effect.cost - 1e-9) return;
          cardSpend(state, x.def, x.effect.cost);
          job.cur.progress = Math.max(job.cur.progress, job.cur.work * x.effect.pct / 100);
          jobNote(job, st.name + ': ' + x.def.name + ' started it ' + x.effect.pct + '% done');
          n--;
        });
      });
    });
    const done = [];
    state.config.stages.forEach(function (st) {
      const days = cardSum(state, 'weekStart', 'progressDays', st.id), pct = Math.min(95, cardSum(state, 'weekStart', 'queuedPct', st.id));
      if (!days && !pct) return;
      stageJobs(state, st.id).forEach(function (job) {
        (job.cur ? [job.cur] : job.h.filter(function (h) { return !h.done; })).forEach(function (u) {
          if (u.active && days) { u.progress = Math.min(u.work, u.progress + days); done.push({ job: job, unit: u }); }
          else if (!u.active && pct) u.progress = Math.max(u.progress, Math.min(u.work, u.work * pct / 100));
        });
      });
    });
    if (done.length) completeUnits(state, done);
  }

  function pause(state, nowMs) {
    if (state.phase !== 'running' || state.paused) return { ok: false, reason: 'Nothing to pause.' };
    syncClock(state, nowMs);
    if (state.issue || state.phase !== 'running') return { ok: false, reason: 'The clock already stopped.' };
    state.paused = true;
    return { ok: true };
  }

  function resume(state, nowMs) {
    if (state.phase !== 'running' || !state.paused) return { ok: false, reason: 'Not paused.' };
    state.paused = false;
    state.lastRealMs = nowMs; // paused wall time never becomes work
    fillSlots(state);
    return { ok: true };
  }

  // ---------- queue control ----------
  function canReorder(state) { return !state.issue && (state.phase === 'ready' || (state.config.autoWeekReport && state.phase === 'draft') || (state.phase === 'running' && state.paused)); }

  function reorder(state, jobId, dir) {
    if (!canReorder(state)) return { ok: false, reason: 'Pause the week to reorder queues.' };
    const job = jobById(state, jobId);
    if (!job || !job.stage || job.stage === 'cleared') return { ok: false, reason: 'Unknown Job.' };
    const order = queueOrder(state, job.stage);
    const idx = order.indexOf(job);
    if (idx < 0) return { ok: false, reason: 'That Job has no queued work to move.' };
    if (isBoss(job)) return { ok: false, reason: 'An Escalation is always first in its queue.' };
    const top = order.findIndex(function (j) { return !isBoss(j); });
    if (idx === top && top > 0 && dir !== 'down') return { ok: false, reason: 'Nothing goes ahead of an Escalation.' };
    let swap = null;
    if (dir === 'up' && idx > 0) swap = order[idx - 1];
    else if (dir === 'down' && idx < order.length - 1) swap = order[idx + 1];
    else if (dir === 'front' && idx > top) { job.seq = order[top].seq - 1; playerMoved(job); return { ok: true }; }
    if (!swap) return { ok: false, reason: 'Already at that end of the queue.' };
    const t = job.seq; job.seq = swap.seq; swap.seq = t;
    playerMoved(job);
    return { ok: true };
  }

  // Rule 4: the player's own order always wins; the Job the player moved is never moved or passed by a queue-order card.
  function playerMoved(job) { (job.moved = job.moved || {})[job.stage] = true; }

  // ---------- settlement and draft ----------
  function endWeek(state) {
    const existing = state.settlements.find(function (s) { return s.week === state.week; });
    if (existing) return { ok: false, reason: 'Week ' + state.week + ' is already settled.', settlement: existing };
    if (state.phase !== 'friday') return { ok: false, reason: 'End Week is only available on Friday.' };

    const eligible = state.jobs.filter(function (j) { return j.clearedWeek !== null && j.settledWeek === null; });
    const result = scoring.scoreWeek(eligible, fiscalCards(state), { clearWeight: clearWeight(state) });
    eligible.forEach(function (j) { j.settledWeek = state.week; });
    if (weekOfMonth(state) >= state.config.weeksPerMonth) monthCards(state);
    weekCards(state);
    // Special Jobs: the passings this week's missed Reworks took back. The month, the year, Over Goal and the quarter budget
    // read the net number; every other card reads what really cleared (clearedRaw).
    const missed = state.special.missed, lost = missed.reduce(function (a, m) { return a + m.passings; }, 0);
    const treeBonus = treeWeekBonuses(state, eligible, result).concat(cardWeekBonuses(state), fiscalWeekLines(state, result, lost));
    const audit = auditLine(state, eligible, result.lines, result.weeklyBonuses.concat(treeBonus));
    if (audit) treeBonus.push(audit);
    Array.prototype.push.apply(treeBonus, specialLines(state));
    if (treeBonus.length) {
      result.weeklyBonuses = result.weeklyBonuses.concat(treeBonus);
      result.bonusPassings += treeBonus.reduce(function (a, b) { return a + b.amount; }, 0);
    }

    if (missed.length) {
      result.clearedRaw = result.rawPassings;
      result.rawPassings -= lost;
      result.missed = missed;
      state.special.missed = [];
    }
    const spent = state.cardSpent;
    delete state.cardSpent;
    const settlement = deepFreeze(Object.assign({ week: state.week, cardsInEffect: clone(activeCards(state)) }, clone(result), spent ? { spent: spent } : {}));
    state.settlements.push(settlement);
    addBonus(state, settlement.rawPassings, settlement.bonusPassings);
    weekStacks(state);
    const offsite = draftCards(state);
    for (let i = 0; i < offsite.tokens; i++) addToken(state);

    if (weekOfMonth(state) >= state.config.weeksPerMonth) {
      monthStacks(state);
      stats.onMonth(state, !state.issueLog.some(function (x) { return x.week > state.week - state.config.weeksPerMonth && x.week <= state.week; }));
      // Reroll token: monthly RAW passings must strictly exceed the target; bonus passings never count.
      const target = monthView(state).target;
      const raw = state.totals.rawPassings;
      let status = 'notEarned';
      if (raw > target) status = addToken(state) ? 'earned' : 'bankFull';
      // Month-end payout: raw passings over the base goal, 1:1 into the bonus bank (they still count towards the year).
      const payout = Math.max(0, raw - target);
      addBonus(state, 0, payout);
      // Quarterly budget at a quarter close: a share of the quarter's raw passings, met or not.
      const quarter = quarterBudget(state);
      if (quarter) addBonus(state, 0, quarter.budget);
      // Gordon's Compound Interest: on everything in the bank by now.
      const interest = PMS.interest(state, state.bonusBank);
      if (interest && interest.amount) { addBonus(state, 0, interest.amount); stats.onMove(state, interest.amount, true); }
      // Build 16: Friends at City Hall's extra token (the goal beaten by its threshold or more), Long-Range Plan's quarter
      // close tokens. A token earned at the bank limit is lost.
      const award = { status: status };
      const ch = cityHallThreshold(state);
      if (ch !== null && target > 0) {
        award.beatPct = Math.round((raw - target) / target * 1000) / 10;
        if (raw > target && (raw - target) / target * 100 >= ch - 1e-9) award.cityHall = addToken(state) ? 'earned' : 'bankFull';
      }
      const lrp = T.endLevel(state, 'tokenBank');
      if (lrp && quarter) {
        let got = 0;
        for (let i = 0; i < state.config.ends.quarterTokens; i++) if (addToken(state)) got++;
        award.quarterTokens = got;
      }
      award.tokensAfter = state.tokens; award.maxTokens = maxTokens(state);
      state.phase = 'recap';
      state.recap = buildRecap(state, award, payout, quarter, interest);
      state.monthResults.push(state.recap);
      state.runComplete = state.week >= totalWeeks(state);
    } else {
      state.phase = 'draft';
      const offered = dealCards(state, draftCount(state));
      state.draft = { offered: offered, rollover: false, rerolled: false, free: offsite.rerolls, shown: ids(offered) };
    }
    return { ok: true, settlement: settlement };
  }
  // ---------- Fiscal Close cards paid at the week's settlement (17.0 step 7) ----------
  // Weekly lines (close: 'month' | 'quarter' | 'year' for a payout at a close): Clearing Streak each week; at a month close
  // Clean Sweep, Over Goal and Comeback Story; at a quarter close (and the year's end) Quarter Close. Shares carry Fiscal
  // Close Champion's boost (fiscalCards). Customer Callback (rule 17): each Job clearing in its week counts its weight against
  // "N+ clears" and its passings that many times in a share of passings (a past week's weight from its cardsInEffect).
  function weekWeight(state, s) {
    return (s.cardsInEffect || []).reduce(function (w, card) {
      const d = cardDef(state, card.familyId);
      return d ? (d.effects || []).reduce(function (a, e) { return e.hook === 'scoring' && e.type === 'clearWeight' ? a + effectValue(state, card, e) - 1 : a; }, w) : w;
    }, 1);
  }
  function weekCounted(state, s) { return Math.round(s.lines.length * weekWeight(state, s) * 100) / 100; }
  // The settled weeks from..to of this year (this week's settlement, not yet made, as { lines, rawPassings, cardsInEffect }).
  function weeksOf(state, from, to, now) {
    return state.settlements.filter(function (s) { return s.week >= from && s.week <= to && s.week !== now.week; }).concat(now.week >= from && now.week <= to ? [now] : []);
  }
  function weightedRaw(state, list) { return list.reduce(function (a, s) { return a + (s.clearedRaw === undefined ? s.rawPassings : s.clearedRaw) * weekWeight(state, s); }, 0); }
  function absWeek(state) { return ((state.year || 1) - 1) * totalWeeks(state) + state.week; }
  function fiscalWeekLines(state, result, lost) {
    const net = result.rawPassings - (lost || 0);
    const out = [], wpm = state.config.weeksPerMonth, now = { week: state.week, lines: result.lines, rawPassings: result.rawPassings, cardsInEffect: activeCards(state) };
    const close = weekOfMonth(state) >= wpm, first = state.week - weekOfMonth(state) + 1;
    const line = function (card, amount, reason, when) {
      const l = { cardId: card.id, label: card.name + (amount > 0 ? ' +' + amount : ''), applied: amount > 0, amount: Math.max(0, amount), reason: reason };
      if (when) l.close = when;
      out.push(l);
    };
    const pct = function (x) { return Math.round(x * 1000) / 10 + '%'; };
    fiscalCards(state).forEach(function (card) {
      card.effects.forEach(function (e) {
        if (e.type === 'streak') {
          const c = state.cardStacks = state.cardStacks || {}, st = c[card.id], counted = weekCounted(state, now);
          const was = st && st.wk === absWeek(state) - 1 ? st.n : 0;
          if (counted >= e.minJobs - 1e-9) {
            const n = was + 1, share = Math.min(e.cap, e.share * n);
            c[card.id] = { n: n, wk: absWeek(state) };
            line(card, Math.round(weightedRaw(state, [now]) * share), n + ' week' + (n === 1 ? '' : 's') + ' in a row with ' + e.minJobs + '+ clears: ' + pct(share) + ' of the week\'s passings');
          } else {
            c[card.id] = { n: 0, wk: absWeek(state) };
            line(card, 0, 'needs ' + e.minJobs + '+ clears, had ' + counted + (was ? ': the streak of ' + was + ' ended' : ''));
          }
        }
        if (close && e.type === 'monthEveryWeek') {
          const weeks = weeksOf(state, first, state.week, now), short = weeks.filter(function (s) { return weekCounted(state, s) < e.minJobs - 1e-9; });
          line(card, short.length ? 0 : Math.round(weightedRaw(state, weeks) * e.share),
            short.length ? short.length + ' week' + (short.length === 1 ? '' : 's') + ' had fewer than ' + e.minJobs + ' clears' : 'every week had ' + e.minJobs + '+ clears: ' + pct(e.share) + ' of the month\'s raw passings', 'month');
        }
        if (close && e.type === 'overGoal') {
          const raw = Math.max(0, state.totals.rawPassings + net), target = monthView(state).target;
          line(card, raw > target ? Math.round((raw - target) * e.share) : 0, raw > target ? 'the month beat its goal by ' + (raw - target) + ': ' + pct(e.share) + ' of that' : 'the month did not beat its goal', 'month');
        }
        if (close && e.type === 'comeback') {
          const target = monthView(state).target, before = state.totals.rawPassings, raw = Math.max(0, before + net), behind = before < e.below * target - 1e-9;
          line(card, behind && raw > target ? Math.round(weightedRaw(state, weeksOf(state, first, state.week, now)) * e.share) : 0,
            !behind ? 'not behind after Week ' + (wpm - 1) + ' (' + before + ' of ' + target + ')' : raw > target ? 'behind after Week ' + (wpm - 1) + ', then beat the goal: ' + pct(e.share) + ' of the month\'s raw passings' : 'behind after Week ' + (wpm - 1) + ', and the month did not beat its goal', 'month');
        }
        const t = state.config.tree, q = t ? t.closeWeeks.indexOf(state.week) : -1;
        if (close && e.type === 'quarterClose' && q >= 0) {
          const from = q ? t.closeWeeks[q - 1] + 1 : 1;
          line(card, Math.round(weightedRaw(state, weeksOf(state, from, state.week, now)) * e.share), pct(e.share) + ' of Q' + (q + 1) + '\'s raw passings', state.week >= totalWeeks(state) ? 'year' : 'quarter');
        }
      });
    });
    return out;
  }
  // Audit Proof: every bonus payout from other cards this week is that share bigger, paid as its own line. Its share adds to
  // the cards' own boosts (rule 7): a payout counts here without them (Fiscal Close Champion's, Design Standards', Sheet
  // Set Standards', Ribbon Cutting's), so +25% and Champion's +10% make +35%. Tree lines are not cards' payouts.
  function auditLine(state, cleared, lines, weekly) {
    const audit = activeCards(state).map(function (c) { return cardDef(state, c.familyId); }).find(function (d) {
      return d.kind === 'fiscal' && (d.effects || []).some(function (e) { return e.hook === 'boost' && e.type === 'payouts'; });
    });
    if (!audit) return null;
    const share = audit.effects.find(function (e) { return e.type === 'payouts'; }).share;
    const plain = function (id, amount) {
      const d = id && cardDef(state, id);
      if (!d || d.id === audit.id) return 0;
      return d.kind === 'fiscal' ? amount / fiscalMult(state, d) : amount / (1 + cardBoost(state, d) / 100);
    };
    let base = 0;
    cleared.forEach(function (j) { (j.signOffs || []).forEach(function (m) { if (!m.tree && m.card) base += plain(m.card, m.bonus); }); });
    lines.forEach(function (l) { (l.bonuses || []).forEach(function (b) { if (b.kind === 'pair' || b.kind === 'fiscal') base += plain(b.cardId, b.amount); }); });
    weekly.forEach(function (b) { if (!b.tree && b.cardId && b.amount > 0) base += plain(b.cardId, b.amount); });
    const amount = Math.round(base * share);
    if (!(amount > 0)) return null;
    return { cardId: audit.id, label: audit.name + ' +' + amount, applied: true, amount: amount, reason: Math.round(share * 100) + '% of ' + Math.round(base) + ' bonus passings from other cards' };
  }
  // Bonus passings the cards earned this week (Rubber Stamp, Near-Miss Reporting), paid at its settlement as weekly lines.
  // Issues v2: an issue's bonus too ("Risky win · <title>", spec 3), counted with the milestone's bonus passings.
  function cardWeekBonuses(state) {
    const out = (state.cardPay || []).map(function (p) {
      return { cardId: p.card, stage: true, label: p.label + ' +' + p.amount, applied: true, amount: p.amount, reason: p.reason || 'Risky roll' };
    }).concat((state.issuePay || []).map(function (p) {
      return { issue: p.templateId, stage: true, label: (p.win ? 'Risky win' : 'Issue') + ' · ' + p.title + ' +' + p.amount, applied: true, amount: p.amount,
        reason: p.win ? 'Risky roll won' : 'Issue result' };
    }));
    delete state.cardPay;
    delete state.issuePay;
    // Pre-Submittal Meeting pays for each Job it approved.
    (state.abilityPay || []).forEach(function (p) {
      out.push({ ability: p.ability, stage: true, label: AB.get(p.ability).name + ' +' + p.amount, applied: true, amount: p.amount, reason: p.jobs + (p.jobs === 1 ? ' Job approved' : ' Jobs approved') });
    });
    delete state.abilityPay;
    return out;
  }
  // Tribal Knowledge at the week's end: +1 week (up to its cap) when the week had no issue in its milestone. (Standard
  // Details counts Jobs instead: completeStage; monthStacks starts it over at the month's end.)
  function weekStacks(state) {
    activeCards(state).forEach(function (card) {
      const d = cardDef(state, card.familyId);
      const e = d.kind !== 'fiscal' && d.effects.filter(function (x) { return x.hook === 'speed' && x.type === 'perStack' && !x.count; })[0];
      if (!e) return;
      const c = state.cardStacks = state.cardStacks || {};
      const st = c[d.id] || { n: 0 };
      c[d.id] = st.hit ? { n: 0 } : { n: Math.min(e.cap || Infinity, st.n + 1) };
    });
  }
  // Standard Details at the month's end: its count starts over (a stacking effect with reset: 'month').
  function monthStacks(state) {
    if (!state.cardStacks) return;
    state.config.cardFamilies.forEach(function (d) {
      if (state.cardStacks[d.id] && d.kind !== 'fiscal' && d.effects.some(function (e) { return (e.type === 'perStack' && e.reset === 'month') || e.type === 'cleanPay'; })) state.cardStacks[d.id] = { n: 0 };
    });
  }
  // Clean Record at the month's close: it pays when no issue of its milestone happened this month while it was in play
  // (cardsOnIssue marks it; a card taken anew starts clean). Paid in the month's last settlement.
  function monthCards(state) {
    activeCards(state).forEach(function (card) {
      const d = cardDef(state, card.familyId);
      if (d.kind === 'fiscal') return;
      d.effects.forEach(function (e) {
        if (e.type !== 'cleanPay') return;
        const st = state.cardStacks && state.cardStacks[d.id];
        if (!(st && st.hit)) cardPay(state, d, effectValue(state, card, e), 'Clean month');
      });
    });
  }
  // Safety Bonus at the week's settlement: it pays when no issue of its milestone happened this week (cardsOnIssue marks it).
  function weekCards(state) {
    const wk = state.year + ':' + state.week;
    activeCards(state).forEach(function (card) {
      const d = cardDef(state, card.familyId);
      if (d.kind === 'fiscal') return;
      d.effects.forEach(function (e) {
        if (e.type !== 'weekCleanPay') return;
        const st = state.cardStacks && state.cardStacks[d.id];
        if (!(st && st.hit && st.wk === wk)) cardPay(state, d, effectValue(state, card, e), 'Clean week');
      });
    });
  }
  // Planning Offsite at the draft after its week: reroll tokens and free rerolls. { tokens, rerolls }
  function draftCards(state) {
    const out = { tokens: 0, rerolls: 0 };
    state.activeWeekCards.forEach(function (card) {
      const d = cardDef(state, card.familyId);
      d.effects.forEach(function (e) {
        if (e.hook !== 'draft') return;
        const v = effectValue(state, card, e);
        if (e.type === 'token') out.tokens += v;
        if (e.type === 'freeRerolls') out.rerolls += v;
      });
    });
    return out;
  }

  // Tech tree bonus passings paid at the week's settlement, as weekly bonus lines (tree: true): Risky-roll payouts waiting
  // since the rolls, Cutover Batch (2+ Jobs clearing on the same workday), and at a month's last week Zero Incident Record
  // (no Construction issue that month) and Five Nines (every Activation Risky roll that month won: its wins pay again).
  function treeWeekBonuses(state, cleared, result) {
    if (!state.tree || !T.any(state)) return [];
    const t = state.tree, out = [];
    const line = function (label, amount, reason) { if (amount > 0) out.push({ cardId: null, tree: true, label: label + ' +' + amount, applied: true, amount: amount, reason: reason }); };
    t.pending.forEach(function (p) { line(p.label, p.amount, 'Risky roll'); });
    t.pending = [];
    const cut = T.ownedOf(state, 'activation', 'cutover');
    if (cut) {
      const byDay = {};
      result.lines.forEach(function (l) {
        const j = cleared.find(function (x) { return x.id === l.jobId; });
        const d = Math.floor(j.clearedAtMs / dayMs(state) + EPS);
        (byDay[d] = byDay[d] || []).push(l);
      });
      Object.keys(byDay).forEach(function (d) {
        if (byDay[d].length < 2) return;
        line(cut.name, byDay[d].reduce(function (a, l) { return a + Math.round(l.raw * cut.effect.pct / 100); }, 0), byDay[d].length + ' Jobs cleared on ' + DAY_NAMES[Math.min(DAYS - 1, +d)]);
      });
    }
    if (weekOfMonth(state) >= state.config.weeksPerMonth) {
      const m = Math.floor((state.week - 1) / state.config.weeksPerMonth);
      const month = state.issueLog.filter(function (r) { return Math.floor((r.week - 1) / state.config.weeksPerMonth) === m; });
      const zero = T.ownedOf(state, 'construction', 'riskyWin');
      if (zero && zero.effect.cleanMonth && !month.some(function (r) { return r.stage === 'construction'; })) line(zero.name, Math.round(zero.effect.cleanMonth * payMult(state, 'construction')), 'no Construction issue this month');
      const nines = T.ownedOf(state, 'activation', 'riskyWin');
      if (nines && nines.effect.perfectMonth) {
        const rolls = month.filter(function (r) { return r.stage === 'activation' && r.outcome && r.outcome.kind === 'risky'; });
        if (rolls.length && rolls.every(function (r) { return r.outcome.success; })) line(nines.name, Math.round(nines.effect.amount * rolls.length * payMult(state, 'activation')), 'every Activation Risky roll won this month');
      }
    }
    return out;
  }

  // At a quarter close (the last week of a closeWeeks month): { quarter, rawPassings (the quarter's settled weeks), share,
  // budget }; null in any other week, or when the rules have no quarterly budget (a save from before it).
  function quarterBudget(state) {
    const t = state.config.tree, i = t ? t.closeWeeks.indexOf(state.week) : -1;
    if (i < 0 || !t.quarterBudget) return null;
    const from = i ? t.closeWeeks[i - 1] : 0;
    const raw = Math.max(0, state.settlements.reduce(function (a, s) { return s.week > from && s.week <= state.week ? a + s.rawPassings : a; }, 0));
    return { quarter: i + 1, rawPassings: raw, share: t.quarterBudget, budget: Math.round(raw * t.quarterBudget) };
  }

  function addBonus(state, raw, bonus) {
    // A week can be below 0 (a missed Rework); the month and the year never are.
    state.totals.rawPassings = Math.max(0, state.totals.rawPassings + raw); state.runTotals.rawPassings = Math.max(0, state.runTotals.rawPassings + raw);
    state.totals.bonusPassings += bonus; state.runTotals.bonusPassings += bonus;
    state.bonusBank += bonus;
    stats.onBank(state);
  }

  // From a month-close recap to the draft for the next month's Week 1.
  function continueToNextMonth(state) {
    if (state.phase !== 'recap' || state.runComplete) return { ok: false, reason: 'No next month to continue to.' };
    state.phase = 'draft';
    const offered = dealCards(state, draftCount(state));
    championCard(state, offered, []);
    state.draft = { offered: offered, rollover: true, rerolled: false, free: freeRerolls(state) + draftCards(state).rerolls, shown: ids(offered) };
    return { ok: true };
  }

  // ---------- one-time opening draft (own random stream) ----------
  function newRun(config, opts) {
    const state = createGame(config, opts);
    dealOpeningDraft(state);
    return state;
  }

  function dealOpeningDraft(state) {
    if (state.openingDealt || state.week !== 1 || state.phase !== 'ready' || state.simMs !== 0) return { ok: false, reason: 'The opening draft is only dealt once a year, before January Week 1.' };
    const od = state.config.openingDraft;
    const held = state.cardReserve && state.cardReserve.card ? state.cardReserve.card.familyId : null, mine = ids(state.equipped); // Peg's kept perk or first pick
    // Rule 10: the cards marked opening (plain year perks), one per milestone, C or B; no star, week or Fiscal Close card.
    let pool = state.config.cardFamilies.filter(function (d) {
      return d.kind === 'year' && d.opening && !d.star && d.id !== held && mine.indexOf(d.id) < 0 && inTestPool(state, d);
    }).map(function (d) { return d.id; });
    // ?pool=<group>: that group's opening cards (Fiscal Close has none: its cards), any number from one milestone.
    const test = testPool(state);
    if (test === 'fc') pool = state.config.cardFamilies.filter(function (d) { return d.kind === 'fiscal' && d.id !== held && mine.indexOf(d.id) < 0; }).map(function (d) { return d.id; });
    const count = od.count + extraCards(state);
    for (let i = pool.length - 1; i > 0; i--) {
      const k = Math.floor(rand(state, 'opening') * (i + 1));
      const t = pool[i]; pool[i] = pool[k]; pool[k] = t;
    }
    // ?offer=: the named Opening cards first, whatever their milestone.
    const forced = testOffers(state).filter(function (id) { return mine.indexOf(id) < 0; }).filter(function (id) { return pool.indexOf(id) >= 0 || (test !== 'fc' && family(state, id).kind === 'year' && family(state, id).opening && !family(state, id).star); });
    pool = forced.concat(pool.filter(function (id) { return forced.indexOf(id) < 0; }));
    const usedStages = [];
    const offered = [];
    pool.forEach(function (id) {
      const f = family(state, id);
      if (offered.length >= count || (!test && forced.indexOf(id) < 0 && usedStages.indexOf(f.stage) >= 0)) return;
      usedStages.push(f.stage);
      offered.push({ familyId: id, rarity: null });
    });
    const w = state.config.rarityWeights;
    const total = od.rarities.reduce(function (s, r) { return s + w[r]; }, 0);
    offered.forEach(function (c) {
      let x = rand(state, 'opening') * total;
      c.rarity = od.rarities.find(function (r) { x -= w[r]; return x < 0; }) || od.rarities[0];
      if (family(state, c.familyId).kind === 'fiscal') c.rarity = null;
    });
    tierUps(state, offered);
    state.openingDealt = true;
    state.opening = { offered: offered };
    state.phase = 'opening';
    return { ok: true };
  }

  function pickOpening(state, offerIndex) {
    if (state.phase !== 'opening') return { ok: false, reason: 'No opening draft in progress.' };
    if (state.opening.keep) return { ok: false, reason: 'Choose the perk to keep first.' };
    const card = state.opening.offered[offerIndex];
    if (!card) return { ok: false, reason: 'Card was not offered.' };
    state.equipped.push(handCopy(card));
    stats.onPerk(state, state.week, { a: 'opening', f: card.familyId, r: card.rarity });
    state.lastDraft = state.lastDraft.concat(ids(state.opening.offered));
    const second = state.opening.second;
    state.opening = null;
    state.phase = 'ready';
    // Peg, Year 1: nothing to keep yet, so she picks from a second opening draft.
    if (is(state, 'peg') && state.year === 1 && !second) {
      state.openingDealt = false;
      dealOpeningDraft(state);
      state.opening.second = true;
      return { ok: true };
    }
    fillSlots(state);
    // Priya sees the first week's issue before she starts it: it is planned now, with the same draws startWeek would make.
    if (is(state, 'priya')) comingPlan(state);
    return { ok: true };
  }
  // Peg, at the start of a later year: one perk of last year stays, at its tier, before the opening draft (which leaves it out).
  function keepPerk(state, familyId) {
    const list = state.phase === 'opening' && state.opening.keep, c = list && list.find(function (x) { return x.familyId === familyId; });
    if (!c) return { ok: false, reason: list ? 'That perk was not in your hand.' : 'There is no perk to keep now.' };
    state.equipped.push(c);
    stats.onPerk(state, state.week, { a: 'keep', f: c.familyId, r: c.rarity });
    stats.onMove(state, PMS.kept(state, c.familyId));
    state.opening = null;
    state.phase = 'ready';
    dealOpeningDraft(state);
    return { ok: true };
  }

  function rollRarity(state, stream) {
    const w = rarityWeights(state);
    const total = RARITIES.reduce(function (s, r) { return s + w[r]; }, 0);
    let x = rand(state, stream || 'draft') * total;
    for (let i = 0; i < RARITIES.length; i++) { x -= w[RARITIES[i]]; if (x < 0) return RARITIES[i]; }
    return 'C';
  }

  function ids(cards) { return cards.map(function (c) { return c.familyId; }); }
  // The families in play, held out of every draft (rules 5 and 8): perks, every running week card (one in its last week
  // too), next week's cards, Ready cards and the reserved card, so one family is never in play twice.
  function heldFamilies(state) {
    const held = ids(state.equipped.concat(state.activeWeekCards, state.nextWeekCards, state.readyCards || []));
    if (state.cardReserve && state.cardReserve.card) held.push(state.cardReserve.card.familyId);
    return held;
  }
  // The families a draft can deal. avoid: families to leave out if enough others remain (a reroll's discards, rule 9).
  function draftPool(state, avoid) {
    const held = heldFamilies(state);
    const pool = state.config.cardFamilies.filter(function (f) { return held.indexOf(f.id) < 0 && inTestPool(state, f); }).map(function (f) { return f.id; });
    if (!avoid) return pool;
    const fresh = pool.filter(function (id) { return avoid.indexOf(id) < 0; });
    return fresh.length >= draftCount(state) ? fresh : pool;
  }
  // Test option ?pool=<group> (config.testPool; hand tests of new cards): every draft deals only that group's cards (a
  // milestone id, or 'fc' for Fiscal Close) and the spread rules are lifted. Without it, every card is in the pool.
  const TEST_POOLS = { ce: 'ce', design: 'design', permitting: 'permit', construction: 'construction', activation: 'activation', fc: null };
  function testPool(state) { const p = state.config.testPool; return p && Object.prototype.hasOwnProperty.call(TEST_POOLS, p) ? p : null; }
  function inTestPool(state, f) {
    const p = testPool(state);
    if (!p) return true;
    return p === 'fc' ? f.kind === 'fiscal' : f.kind !== 'fiscal' && f.stage === TEST_POOLS[p];
  }
  // Test option ?offer=<card>,<card>,... (config.testOffer: family ids; hand tests of chosen cards): those cards are dealt
  // first in every draft, in the order given, unless held (in hand, running, Ready or reserved) or rerolled away in this
  // draft; the opening draft deals the ones that are Opening cards first. Works with ?pool= (the named cards come even from
  // outside the group). Without it, drafts deal as always.
  function testOffers(state, avoid) {
    const list = state.config.testOffer;
    if (!Array.isArray(list) || !list.length) return [];
    const held = heldFamilies(state);
    return list.filter(function (id, i) { return list.indexOf(id) === i && cardDef(state, id) && held.indexOf(id) < 0 && !(avoid && avoid.indexOf(id) >= 0); });
  }
  // The family a typed name stands for (?offer=): its id ('ce-rubberStamp'), the id hyphenated ('ce-rubber-stamp') or its
  // name hyphenated ('rubber-stamp'), any case. { ids, unknown }
  function cardSlug(s) { return String(s).replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }
  function offerIds(families, names) {
    const out = { ids: [], unknown: [] };
    (names || []).forEach(function (n) {
      const k = cardSlug(n);
      if (!k) return;
      const f = families.find(function (x) { return x.id === n; }) || families.find(function (x) { return cardSlug(x.id) === k || cardSlug(x.name) === k; });
      if (f) { if (out.ids.indexOf(f.id) < 0) out.ids.push(f.id); } else out.unknown.push(n);
    });
    return out;
  }
  // The issues a typed list stands for (?issue=): each by its id ('cons-locate-miss') or its title hyphenated
  // ('locate-miss'), any case; repeats kept (one a week, in order). { ids, unknown }
  function issueIds(templates, names) {
    const out = { ids: [], unknown: [] };
    (names || []).forEach(function (n) {
      const k = cardSlug(n);
      if (!k) return;
      const t = templates.find(function (x) { return x.id === n; }) || templates.find(function (x) { return x.id === k || cardSlug(x.title) === k; });
      if (t) out.ids.push(t.id); else out.unknown.push(n);
    });
    return out;
  }
  // A family's draw weight (rules 2 and 4): a star card starWeight, a card shown in the previous draft times previousWeight.
  function drawWeight(state, id) {
    const dl = state.config.dealing, d = cardDef(state, id);
    return (d.star ? dl.starWeight : 1) * ((state.lastDraft || []).indexOf(id) >= 0 ? dl.previousWeight : 1);
  }
  // Rules 3, 6 and 7: a weighted draw without replacement, one random number per card. A card that would make 3 from one
  // milestone (maxPerMilestone) or a second Fiscal Close card (maxFiscal) is left out of that draw while others remain.
  // Then each stage card's tier is rolled, in offer order.
  function dealCards(state, count, stream, avoid) {
    stream = stream || 'draft';
    const dl = state.config.dealing;
    // ?offer=: the named cards come first (not held, not discarded by this draft's reroll), then the draw as usual.
    const forced = testOffers(state, avoid).slice(0, count);
    const pool = draftPool(state, avoid).filter(function (id) { return forced.indexOf(id) < 0; }), picked = forced.slice(), per = {};
    let fiscal = 0;
    forced.forEach(function (id) { const d = cardDef(state, id); if (d.kind === 'fiscal') fiscal++; else per[d.stage] = (per[d.stage] || 0) + 1; });
    while (picked.length < count && pool.length) {
      const fits = testPool(state) ? pool : pool.filter(function (id) {
        const d = cardDef(state, id);
        return d.kind === 'fiscal' ? fiscal < dl.maxFiscal : (per[d.stage] || 0) < dl.maxPerMilestone;
      });
      const from = fits.length ? fits : pool;
      const w = from.map(function (id) { return drawWeight(state, id); });
      let x = rand(state, stream) * w.reduce(function (a, b) { return a + b; }, 0), k = 0;
      while (k < from.length - 1 && x >= w[k]) { x -= w[k]; k++; }
      const id = from[k], d = cardDef(state, id);
      pool.splice(pool.indexOf(id), 1);
      picked.push(id);
      if (d.kind === 'fiscal') fiscal++; else per[d.stage] = (per[d.stage] || 0) + 1;
    }
    return tierUps(state, picked.map(function (id) {
      return { familyId: id, rarity: cardDef(state, id).kind !== 'fiscal' ? rollRarity(state, stream) : null };
    }));
  }

  // The free rerolls of the open draft: its own, and what Peg has left this month.
  function freeLeft(state) { return state.draft ? (state.draft.free || 0) + PMS.rerolls(state, reserveKey(state)) : 0; }
  // Replaces all offers using the reroll stream, so standard draft draws are unaffected. Design Lead's free rerolls (Build
  // 16) are used first and spend no token; then the one paid reroll a draft, as before. A month-close draft keeps Fiscal
  // Close Champion's card.
  function rerollDraft(state) {
    if (state.phase !== 'draft') return { ok: false, reason: 'No draft in progress.' };
    const free = freeLeft(state) > 0;
    if (!free && state.draft.rerolled) return { ok: false, reason: 'Only one reroll per draft.' };
    if (!free && state.tokens < 1) return { ok: false, reason: 'No reroll tokens.' };
    const count = draftCount(state);
    const discarded = (state.draft.discarded || []).concat(state.draft.offered.map(function (c) { return c.familyId; }));
    if (draftPool(state, discarded).length < count) return { ok: false, reason: free ? 'Not enough eligible cards to reroll.' : 'Not enough eligible cards to reroll; token kept.' };
    const offered = dealCards(state, count, 'reroll', discarded);
    const pegs = free && !((state.draft.free || 0) > 0); // this draft's own free ones (Design Lead's) come first: Peg's are the month's
    if (pegs && pegFirst(state)) offered.forEach(function (c) { if (nextRarity(c.rarity)) { c.rarity = nextRarity(c.rarity); c.up = (c.up || 0) + 1; } }); // the month's first comes a tier higher
    if (state.draft.rollover) championCard(state, offered, discarded);
    state.draft.offered = offered;
    state.draft.discarded = discarded;
    const shown = state.draft.shown || discarded.slice();
    ids(offered).forEach(function (id) { if (shown.indexOf(id) < 0) shown.push(id); });
    state.draft.shown = shown;
    if (pegs) PMS.reroll(state, reserveKey(state));
    else if (free) state.draft.free -= 1;
    else { state.draft.rerolled = true; state.tokens -= 1; }
    stats.onPerk(state, state.week, free ? { a: 'reroll', free: true } : { a: 'reroll' });
    return { ok: true, free: free };
  }

  function nextRarity(rarity) { const i = RARITIES.indexOf(rarity); return i >= 0 && i < RARITIES.length - 1 ? RARITIES[i + 1] : null; }
  function upgradeOptions(state) {
    return state.equipped.filter(function (c) { return cardDef(state, c.familyId).kind !== 'fiscal' && nextRarity(c.rarity); });
  }

  // How many tiers an upgrade raises a perk (Permit Lead: two, Build 16), and the rarity it reaches (never past S).
  function upgradeTiers(state) { return T.endLevel(state, 'permitUpgrade') && state.config.ends ? state.config.ends.permitTiers : 1; }
  function upgradedRarity(state, rarity) {
    let r = rarity;
    for (let i = 0; i < upgradeTiers(state) && nextRarity(r); i++) r = nextRarity(r);
    return r;
  }
  // Uses the draft pick: one equipped permanent perk goes up one tier (Permit Lead: two), effective from the next week.
  // It needs the full token cost to press; Permit Lead's further levels give a chance that it spends none (rolled now).
  function upgradePerk(state, familyId) {
    if (state.phase !== 'draft') return { ok: false, reason: 'No draft in progress.' };
    const card = upgradeOptions(state).find(function (c) { return c.familyId === familyId; });
    if (!card) return { ok: false, reason: 'That perk cannot be upgraded.' };
    const cost = state.config.rerolls.upgradeCost;
    if (state.tokens < cost) return { ok: false, reason: 'An upgrade needs ' + cost + ' tokens.' };
    const pl = T.endLevel(state, 'permitUpgrade');
    const free = pl > 1 && rand(state, 'ends') * 100 < state.config.ends.permitFreePer * (pl - 1);
    if (!free) state.tokens -= cost;
    const from = card.rarity;
    card.rarity = upgradedRarity(state, from);
    PMS.upgraded(state, card);
    stats.onPerk(state, state.week, { a: 'upgrade', f: card.familyId, r: card.rarity, from: from });
    resolveDraft(state);
    return { ok: true, from: from, to: card.rarity, free: free };
  }

  function skipDraft(state) {
    if (state.phase !== 'draft') return { ok: false, reason: 'No draft in progress.' };
    if (state.equipped.length < state.config.maxPermanentPerks) return { ok: false, reason: 'Skip is only available with all permanent slots filled.' };
    stats.onPerk(state, state.week, { a: 'skip' });
    resolveDraft(state);
    return { ok: true };
  }

  // offerIndex RESERVED (-1): the reserved card (Construction Manager), shown first in every draft after the one it was
  // reserved in; taking it is the draft's pick and empties the reserve.
  const RESERVED = -1;
  function pickCard(state, offerIndex, replaceFamilyId) {
    if (state.phase !== 'draft') return { ok: false, reason: 'No draft in progress.' };
    const fromReserve = offerIndex === RESERVED;
    const card = fromReserve ? reservedOffer(state) : state.draft.offered[offerIndex];
    if (!card) return { ok: false, reason: fromReserve ? 'No reserved card to take in this draft.' : 'Card was not offered.' };
    const def = cardDef(state, card.familyId);
    if (def.kind !== 'week') {
      if (state.equipped.length >= state.config.maxPermanentPerks) {
        const idx = state.equipped.findIndex(function (c) { return c.familyId === replaceFamilyId; });
        if (idx < 0) return { ok: false, needsReplace: true, reason: 'Perks are full; choose one to replace.' };
        stats.onPerk(state, state.week, { a: 'replace', f: card.familyId, r: card.rarity, x: state.equipped[idx].familyId, xr: state.equipped[idx].rarity });
        PMS.replaced(state, state.equipped[idx].familyId);
        state.equipped[idx] = handCopy(card);
      } else { state.equipped.push(handCopy(card)); stats.onPerk(state, state.week, { a: 'take', f: card.familyId, r: card.rarity }); }
    } else if (def.ready) {
      // Rule 14: a "next issue" / "next Risky roll" card waits as Ready until an effect uses it (useReadyCard).
      state.readyCards.push(handCopy(card)); stats.onPerk(state, state.week, { a: 'take', f: card.familyId, r: card.rarity });
    } else {
      // Ribbon Cutting: a week card lasts its weeks (it carries into the week after; resolveDraft). A card that already
      // lasts more weeks (weeks) keeps them: Ribbon Cutting gives it only its value boost (rule 5).
      // A card with its own weeks (Planning Offsite: 1) is not stretched either.
      const c = handCopy(card), rc = T.endLevel(state, 'weekCards');
      if (def.weeks) { if (def.weeks > 1) c.weeks = def.weeks; }
      else if (rc) c.weeks = state.config.ends.ribbonWeeks;
      state.nextWeekCards.push(c); stats.onPerk(state, state.week, { a: 'take', f: card.familyId, r: card.rarity });
    }
    if (fromReserve) state.cardReserve.card = null;
    // A card taken anew starts its own count (Tribal Knowledge's weeks, Spreadsheet of Truth's Jobs).
    if (state.cardStacks) delete state.cardStacks[card.familyId];
    cardOddsOnPick(state, card);
    resolveDraft(state);
    return { ok: true };
  }

  // Rule 14: the Ready card of a family is used (it leaves play). Returns it, or null when none is ready.
  function useReadyCard(state, familyId) {
    const i = (state.readyCards || []).findIndex(function (c) { return c.familyId === familyId; });
    return i < 0 ? null : state.readyCards.splice(i, 1)[0];
  }
  // The Ready cards with an effect of this hook and type on a milestone: [{ card, def, effect, value }]. An anyStage effect
  // (Issues v2: Lucky Stamp, Resubmittal Day) acts on every milestone.
  function readyEffects(state, hook, type, stageId) {
    const out = [];
    (state.readyCards || []).forEach(function (card) {
      const d = cardDef(state, card.familyId);
      d.effects.forEach(function (e) {
        if ((d.stage === stageId || e.anyStage) && e.hook === hook && e.type === type) out.push({ card: card, def: d, effect: e, value: effectValue(state, card, e) });
      });
    });
    return out;
  }

  // Every draft outcome (take, replace, upgrade, skip) ends here exactly once; the next week waits for Start.
  function resolveDraft(state) {
    if (state.draft.rollover) {
      state.totals = { rawPassings: 0, bonusPassings: 0 };
      state.recap = null;
    }
    // Rule 4: every family this draft showed (rerolled-away ones too) is dealt less often in the next.
    state.lastDraft = (state.draft.shown || ids(state.draft.offered)).slice();
    state.draft = null;
    // Ribbon Cutting: a week card with weeks left runs on into the next week (one week fewer each time).
    const carry = state.activeWeekCards.filter(function (c) { return (c.weeks || 1) > 1; }).map(function (c) { return Object.assign({}, c, { weeks: c.weeks - 1 }); });
    state.nextWeekCards = carry.concat(state.nextWeekCards);
    state.activeWeekCards = [];
    state.week += 1;
    state.phase = 'ready';
    state.simMs = 0;
    if (!state.config.autoWeekReport) fillSlots(state);
  }


  // ---------- the ten end rewards (Build 16; design/tree-v2.md section 3, numbers in config.ends) ----------
  // The ends' own random rolls (tier rises, a free upgrade, Champion's card) use the 'ends' stream, so a game without
  // them draws exactly as before.
  function endsSeed(seeds) { return ((seeds.scope ^ 0x2f6e1d3b) >>> 0); }
  // The cards' own random rolls (Build 17: issue odds and the other card chances), so a hand without them draws as before.
  function cardsSeed(seeds) { return ((seeds.scope ^ 0x6a09e667) >>> 0); }
  // Special Jobs' own rolls (Build 19). The year's weeks come from this seed and the year alone (planSpecials).
  function specialSeed(seeds) { return ((seeds.scope ^ 0x3c6ef372) >>> 0); }
  // The "Bring in a Job" pad's Jobs (Build 21): their own rolls, so using it changes nothing else in the year.
  function intakeSeed(seeds) { return ((seeds.scope ^ 0x510e527f) >>> 0); }
  // Vic's coin (26.1): a stream of its own, only in his runs, so a flip changes nothing else in the year.
  function coinSeed(seeds) { return ((seeds.scope ^ 0x1f83d9ab) >>> 0); }
  // meter: the clicks made on the pad so far (with what Standing Intake filled); used: the week of each Job it brought in this
  // year; nextId: its next Job's number.
  function newIntake(c) { return { meter: 0, used: [], nextId: c.idStart }; }
  // Construction Manager's reserve: card (a draft card, or null), year and week (the draft it was reserved in), month (its
  // index, for "Reserved in August"); used (reserves this month) and key ('year:month index' of that count).
  function newCardReserve() { return { card: null, year: null, week: null, month: null, used: 0, key: null }; }
  // The token bank limit: Long-Range Plan raises it.
  function maxTokens(state) {
    const lv = T.endLevel(state, 'tokenBank'), e = state.config.ends;
    return lv && e ? Math.max(state.config.rerolls.maxTokens, e.bank + e.bankPer * (lv - 1)) : state.config.rerolls.maxTokens;
  }
  // One token into the bank, unless it is full (then it is lost). true when it went in.
  function addToken(state) {
    if (state.tokens >= maxTokens(state)) return false;
    state.tokens += 1;
    return true;
  }
  // Friends at City Hall: the % a month close must beat its goal by for an extra token, or null when not owned.
  function cityHallThreshold(state) {
    const lv = T.endLevel(state, 'cityHall'), e = state.config.ends;
    return lv && e ? Math.max(0, e.cityHall - e.cityHallPer * (lv - 1)) : null;
  }
  // Capacity Lead: extra cards in every draft (opening drafts too).
  function extraCards(state) {
    const lv = T.endLevel(state, 'draftCards'), e = state.config.ends;
    return lv && e ? e.draftCards[Math.min(lv, e.draftCards.length) - 1] - state.config.cardsPerDraft : 0;
  }
  function draftCount(state) { return state.config.cardsPerDraft + extraCards(state); }
  // Capacity Lead from level 3: the chance (0-1) that a dealt stage card rises one tier.
  function tierUpChance(state) {
    const lv = T.endLevel(state, 'draftCards'), e = state.config.ends;
    return lv > 2 && e ? e.tierUpPer * (lv - 2) / 100 : 0;
  }
  // Raise a card one tier if the roll comes up (never past S; Fiscal Close cards have no tier). Marks it up: n.
  function rollTierUp(state, card, chance) {
    if (!chance || !card.rarity || !nextRarity(card.rarity)) return card;
    if (rand(state, 'ends') < chance) { card.rarity = nextRarity(card.rarity); card.up = (card.up || 0) + 1; }
    return card;
  }
  function tierUps(state, cards) {
    const ch = tierUpChance(state);
    if (ch) cards.forEach(function (c) { rollTierUp(state, c, ch); });
    return cards;
  }
  // Activation Lead: the S weight doubled (and +sOddsPer per further level), the difference taken from C.
  function rarityWeights(state) {
    const w = state.config.rarityWeights, lv = T.endLevel(state, 'sOdds'), e = state.config.ends;
    if (!lv || !e) return w;
    const s = w.S * e.sOddsMult + e.sOddsPer * (lv - 1);
    return Object.assign({}, w, { S: s, C: Math.max(0, w.C - (s - w.S)) });
  }
  // Fiscal Close Champion: a month-close draft holds one Fiscal Close card. If none was dealt (or the one dealt was already
  // offered in this draft and rerolled away), the last offer becomes one from the families not in play and not yet offered
  // in this draft (discarded); the guaranteed card is marked champion.
  function championCard(state, offered, discarded) {
    if (!T.endLevel(state, 'champion') || (testPool(state) && testPool(state) !== 'fc')) return offered;
    discarded = discarded || [];
    const have = offered.find(function (c) { return cardDef(state, c.familyId).kind === 'fiscal' && discarded.indexOf(c.familyId) < 0; });
    if (have) { have.champion = true; return offered; }
    const id = freshFiscal(state, ids(offered).concat(discarded));
    if (!id || !offered.length) return offered;
    const stale = offered.findIndex(function (c) { return cardDef(state, c.familyId).kind === 'fiscal'; });
    offered[stale >= 0 ? stale : offered.length - 1] = { familyId: id, rarity: null, champion: true };
    return offered;
  }
  // A Fiscal Close family not in play and not in seen (the 'ends' stream), or null.
  function freshFiscal(state, seen) {
    const pool = draftPool(state).filter(function (id) { return cardDef(state, id).kind === 'fiscal' && seen.indexOf(id) < 0; });
    return pool.length ? pool[Math.floor(rand(state, 'ends') * pool.length)] : null;
  }
  // Design Lead: free rerolls for a month-close draft (state.week is the closing week), more at a quarter close.
  function freeRerolls(state) {
    const lv = T.endLevel(state, 'freeRerolls'), e = state.config.ends;
    if (!lv || !e) return 0;
    const quarter = state.config.tree && state.config.tree.closeWeeks.indexOf(state.week) >= 0;
    return e.monthRerolls + (quarter ? e.quarterRerollsPer * (lv - 1) : 0);
  }
  // A drafted card as it goes into play: without its draft marks (tier rise, Champion).
  function handCopy(card) { const c = clone(card); delete c.up; delete c.champion; return c; }

  // Construction Manager. Reserving is extra (not the draft's pick): the card leaves this draft and waits in the one
  // reserve slot until it is taken at a later draft. reservesLeft: how many more this month (level 1: one, level 2: two).
  function reserveKey(state) { return state.year + ':' + Math.floor((state.week - 1) / state.config.weeksPerMonth); }
  function reservesLeft(state) {
    const lv = T.endLevel(state, 'reserve'), e = state.config.ends, r = state.cardReserve;
    if (!lv || !e || !r) return 0;
    const per = e.reserves[Math.min(lv, e.reserves.length) - 1];
    return Math.max(0, per - (r.key === reserveKey(state) ? r.used : 0));
  }
  // The reserved card as this draft's first offer, or null (none, or it was reserved in this very draft).
  function reservedOffer(state) {
    const r = state.cardReserve;
    if (state.phase !== 'draft' || !r || !r.card || (r.year === state.year && r.week === state.week)) return null;
    return r.card;
  }
  // Reserve draft offer offerIndex. With a card already reserved it needs replace (the old card goes back to the pool).
  // From level 3 the reserved card may rise a tier, rolled now.
  function reserveCard(state, offerIndex, replace) {
    if (state.phase !== 'draft') return { ok: false, reason: 'No draft in progress.' };
    if (!reservesLeft(state)) return { ok: false, reason: T.endLevel(state, 'reserve') ? 'No reserves left this month.' : 'Reserving needs Construction Manager.' };
    const card = state.draft.offered[offerIndex];
    if (!card) return { ok: false, reason: 'Card was not offered.' };
    const r = state.cardReserve;
    if (r.card && !replace) return { ok: false, needsReplace: true, reason: 'A card is already reserved.' };
    const kept = clone(card);
    delete kept.champion;
    const lv = T.endLevel(state, 'reserve');
    if (lv > 2) rollTierUp(state, kept, state.config.ends.reserveTierPer * (lv - 2) / 100);
    state.draft.offered.splice(offerIndex, 1);
    const key = reserveKey(state);
    Object.assign(r, { card: kept, year: state.year, week: state.week, month: Math.floor((state.week - 1) / state.config.weeksPerMonth),
      used: (r.key === key ? r.used : 0) + 1, key: key });
    // Reserving Champion's card refills its slot with another Fiscal Close card not yet offered in this draft, if one is left.
    let refill = null;
    if (card.champion) {
      const id = freshFiscal(state, ids(state.draft.offered).concat(state.draft.shown || [], state.draft.discarded || []));
      if (id) {
        refill = { familyId: id, rarity: null, champion: true };
        state.draft.offered.splice(offerIndex, 0, refill);
        if (state.draft.shown) state.draft.shown.push(id);
      }
    }
    return { ok: true, card: kept, refill: refill };
  }

  // ---------- read-only views ----------
  function jobView(state, job) {
    const v = { housings: job.housings, active: activeCount(job), queued: queuedCount(job), done: 0, units: [] };
    // issue: the issue-added work still to do on the unit (the last part of its work; Build 14).
    if (job.cur) v.units.push({ progress: job.cur.progress, work: job.cur.work, active: job.cur.active, done: false, issue: issueLeft(job.cur) });
    if (job.h) {
      v.done = job.h.filter(function (h) { return h.done; }).length;
      job.h.forEach(function (h) { v.units.push({ progress: h.progress, work: h.work, active: h.active, done: h.done, issue: h.done ? 0 : issueLeft(h) }); });
    }
    return v;
  }

  function whereIs(state, job) {
    if (job.stage === 'cleared') return 'Cleared (Week ' + job.clearedWeek + ')';
    const v = jobView(state, job);
    const name = stageById(state, job.stage).name;
    return job.h ? name + ' (' + v.done + '/' + job.housings + ' housings done)' : name;
  }

  function clockView(state) {
    const total = weekMs(state);
    const frac = Math.min(1, state.simMs / total);
    const dayFloat = frac * DAYS;
    const dayIdx = Math.min(DAYS - 1, Math.floor(dayFloat));
    const hour = 8 + Math.floor((dayFloat - dayIdx) * 10);
    return {
      remainingMs: total - state.simMs, fraction: frac,
      day: frac >= 1 ? 'Friday close' : DAY_NAMES[dayIdx] + ' ' + String(hour).padStart(2, '0') + ':00'
    };
  }

  // Progress detail for a pushed Job: how far along it is, not just where.
  function pushDetail(state, job) {
    const v = jobView(state, job);
    const stages = state.config.stages.filter(function (s) { return !(s.skippable && job.permitRequired === false); });
    const stagesLeft = stages.length - stages.findIndex(function (s) { return s.id === job.stage; });
    let progress;
    // Floor with a tiny margin so float drift from different tick sizes can't flip the displayed percent.
    if (job.cur) progress = Math.floor(100 * job.cur.progress / job.cur.work + 1e-6) + '% of ' + stageById(state, job.stage).name + (job.cur.active ? ' (active)' : ' (queued)');
    else progress = v.done + '/' + job.housings + ' housings ' + (job.stage === 'construction' ? 'built' : 'activated') + ', ' + v.active + ' active, ' + v.queued + ' queued';
    return {
      jobId: job.id, name: job.name, passings: job.passings, stage: job.stage, stageName: stageById(state, job.stage).name,
      stagesLeft: stagesLeft, progress: progress,
      readiness: stagesLeft <= 1 ? 'Nearly ready' : stagesLeft === 2 ? 'Late pipeline' : 'Early pipeline',
      where: whereIs(state, job)
    };
  }

  // A month is met when its raw passings reach the fixed base goal (bonus passings and the catch-up target do not decide it).
  // The one rule for "met": month close records it, and the stats screen marks met months with it.
  function monthMet(rawPassings, target) { return rawPassings >= target; }

  function buildRecap(state, tokenAward, payout, quarter, interest) {
    const m = monthView(state);
    const pushes = state.jobs.filter(function (j) { return j.stage !== 'cleared'; }).map(function (j) { return pushDetail(state, j); })
      .sort(function (a, b) { return a.stagesLeft - b.stagesLeft || (a.jobId < b.jobId ? -1 : 1); });
    const pushGroups = state.config.stages.map(function (st) {
      const jobs = pushes.filter(function (p) { return p.stage === st.id; });
      return { stage: st.id, stageName: st.name, count: jobs.length, passings: jobs.reduce(function (a, p) { return a + p.passings; }, 0), jobs: jobs };
    }).filter(function (g) { return g.count > 0; });
    return deepFreeze(Object.assign({
      month: m.name, monthIndex: m.index, target: m.target,
      carryIn: m.carryIn, catchUpTarget: m.catchUpTarget, carryOut: m.remainingRaw,
      rawPassings: state.totals.rawPassings, bonusPassings: state.totals.bonusPassings, payout: payout || 0, bankAfter: state.bonusBank,
      quarter: quarter || null,
      met: monthMet(state.totals.rawPassings, m.target), pushes: pushes, pushGroups: pushGroups, tokenAward: tokenAward || null,
      weeks: state.settlements.filter(function (s) { return Math.floor((s.week - 1) / state.config.weeksPerMonth) === m.index; })
        .map(function (s) { return { week: s.week, rawPassings: s.rawPassings, bonusPassings: s.bonusPassings }; })
    }, interest ? { interest: interest } : null));
  }

  // ---------- months ----------
  function totalWeeks(state) { return state.config.months.length * state.config.weeksPerMonth; }
  function weekOfMonth(state) { return ((state.week - 1) % state.config.weeksPerMonth) + 1; }
  function fiscalYearView(state) {
    const target = state.config.months.reduce((sum, m) => sum + m.target, 0);
    const raw = state.runTotals.rawPassings;
    const won = !!state.runComplete && raw >= target;
    return { year: state.year || 1, target, raw, remaining: Math.max(0, target - raw), won, nextGoal: won ? nextYearGoal(state) : null };
  }

  // ---------- years ----------
  // Next year's goal after a won year: goal x goalGrowth, rounded to roundTo (however far the year was beaten).
  function nextYearGoal(state) {
    const y = state.config.years, step = y.roundTo || 1;
    const goal = state.config.months.reduce((sum, m) => sum + m.target, 0);
    return Math.round(goal * y.goalGrowth / step + EPS) * step; // EPS: 53,900 x 1.15 is 61,985, which floats put just under
  }
  // What a year's scheduled Jobs add up to.
  function yearTotal(state, year) {
    let grown = 1;
    for (let y = 2; y <= (year || state.year); y++) grown *= growthInto(state, y);
    return Math.round(state.config.jobRules.total * grown);
  }
  // How many times the passings of the year before a year brings: one value into Year 2, one into Year 3, the last one into
  // every later year.
  function growthInto(state, year) { const g = state.config.years.passingsGrowth; return g[Math.min(year - 2, g.length - 1)]; }
  // The twelve monthly goals scaled to a new year goal, keeping their shape: each scaled and rounded to roundTo, then the
  // largest month takes the rounding difference so they add up to the year goal exactly.
  function scaledMonthTargets(state, goal) {
    const months = state.config.months, step = state.config.years.roundTo || 1;
    const old = months.reduce((sum, m) => sum + m.target, 0);
    const t = months.map(m => Math.round(m.target * goal / old / step) * step);
    let big = 0;
    t.forEach((v, i) => { if (v > t[big]) big = i; });
    t[big] += goal - t.reduce((a, b) => a + b, 0);
    return t;
  }
  // Start the next year of the Project after a won year. Kept: unfinished Jobs (with their work done and queue order),
  // tokens, the bonus bank and every random stream. Reset: the perks (all equipped cards and one-shots), the months, weeks,
  // settlements, issue log and stats. The year then begins with an opening draft, as before January Week 1 of Year 1.
  function startNextYear(state) {
    if (state.phase !== 'recap' || !state.runComplete) return { ok: false, reason: 'The year is not over yet.' };
    const y = fiscalYearView(state);
    if (!y.won) return { ok: false, reason: 'A missed year ends the Project. Start a New Project to play Year 1 again.' };
    const goal = y.nextGoal;
    state.pastYears.push({ year: state.year, goal: y.target, raw: y.raw, bonus: state.runTotals.bonusPassings,
      monthsMet: state.monthResults.filter(r => r.met).length });
    scaledMonthTargets(state, goal).forEach((v, i) => { state.config.months[i].target = v; });
    // Settled Jobs leave the board; unfinished ones keep going, their times moved back one year so durations stay right.
    const weeks = totalWeeks(state), shift = weeks * weekMs(state), keep = PMS.keepable(state);
    state.jobs = state.jobs.filter(j => j.stage !== 'cleared');
    state.jobs.forEach(j => { j.arrivedAbs -= shift; j.enteredAbs -= shift; j.arrivedWeek -= weeks; if (j.dueAbs !== undefined) j.dueAbs -= shift; });
    Object.assign(state, {
      year: state.year + 1, week: 1, phase: 'ready', paused: false, issue: null, issuePlan: null, weekPlan: null, issueSeenYear: [], issueLast: {},
      simMs: 0, runComplete: false,
      recap: null, draft: null, settlements: [], monthResults: [], issueLog: [], lastIssueResult: null,
      tempMods: state.tempMods.filter(function (m) { return carries(m) && m.leftMs > EPS; }), // Spare Parts Van and issue effects carry over
      totals: { rawPassings: 0, bonusPassings: 0 }, runTotals: { rawPassings: 0, bonusPassings: 0 }, activeWeekCards: [],
      arrivalCursor: 0, reserveCount: 0, reserveCheckMs: Infinity, intake: Object.assign({}, state.intake, { used: [] }), yearStartTokens: state.tokens,
      equipped: [], nextWeekCards: [], readyCards: [], lastDraft: [], opening: null, openingDealt: false
    });
    PMS.startYear(state); // the signature card is back, at the tier it had
    // The tech tree is the Project's: every unlock and level carries over (only its weekly counter starts again).
    if (state.tree) state.tree.week = { designStarts: 0 };
    // A run saved before Build 20 ends its year on the old Job rules; the new ones (and the cards that go by passings) start here.
    const later = state.config.nextYear;
    if (later) {
      state.config.jobRules = later.jobRules;
      state.config.cardFamilies = state.config.cardFamilies.map(function (f) { return later.cards.find(function (x) { return x.id === f.id; }) || f; });
      delete state.config.nextYear;
    }
    state.schedule = buildSchedule(state, scheduledJobs(state.schedule));
    state.special = newSpecial(state.special);
    planSpecials(state);
    const feats = stats.nextFeats(state);
    state.stats = stats.create(state.config);
    state.stats.feats = feats;
    fillSlots(state);
    if (keep.length) { state.phase = 'opening'; state.opening = { offered: [], keep: keep }; return { ok: true, year: state.year, goal: goal }; }
    if (is(state, 'peg')) PMS.kept(state, null);
    dealOpeningDraft(state); // from the opening stream, which continues from Year 1
    return { ok: true, year: state.year, goal: goal };
  }
  // ---------- tech tree ----------
  // The tree can be bought from at each quarter close: once the close week's report and draft are done (the next week is
  // ready and not started), and after the last close week from the result of a won year, until Start Year. Otherwise it
  // is view-only until the next close. { open, quarter, week (the close week), yearEnd, missed }
  function treeWindow(state) {
    const closes = state.config.tree.closeWeeks;
    const q = function (w) { return closes.indexOf(w) + 1; };
    if (state.phase === 'ready' && state.simMs === 0 && !state.issue && q(state.week - 1)) return { open: true, quarter: q(state.week - 1), week: state.week - 1, yearEnd: false };
    if (state.phase === 'recap' && state.runComplete) {
      if (fiscalYearView(state).won && q(state.week)) return { open: true, quarter: q(state.week), week: state.week, yearEnd: true };
      return { open: false, quarter: null, week: null, missed: !fiscalYearView(state).won };
    }
    const next = closes.filter(function (w) { return w >= state.week; })[0];
    return { open: false, quarter: next ? q(next) : null, week: next || null };
  }
  function buyUnlock(state, id) {
    const w = treeWindow(state);
    if (!w.open) return { ok: false, reason: w.week ? 'The tech tree opens at Q' + w.quarter + ' close (week ' + w.week + ').' : 'The tech tree is closed.' };
    const r = T.buy(state, id);
    if (r.ok) stats.onSpend(state, r.cost);
    // Build 14: an ability's triangle puts the ability into the first empty slot (it stays unequipped when all are full).
    const a = r.ok ? AB.LIST.find(function (x) { return x.node === id; }) : null;
    if (a && state.abilities) {
      const slot = state.abilities.slots.indexOf(null);
      if (slot >= 0) { equipAbility(state, a.id, slot); r.equipped = slot; }
    }
    return r;
  }

  // ---------- abilities and auto-clickers (Build 14; design/abilities.md, data in abilities.js) ----------
  // state.abilities: { slots: [id|null x3], readyAt: { id: game week it is ready again },
  //   effects: [{ id, stage, from, until (game weeks), targets: [Job ids], had (Spare Crew: what was worked on before it) }], splits (Jobs Node Split has made),
  //   log: [{ id, year, week, simMs, text }], fired: { id, at, seq } (the last one fired, for the dock's flash),
  //   auto: { next (simMs of the next tick), acc: { stage: clicks owed, under 1 }, count: { stage: clicks },
  //   work: { stage: work days } },
  //   window: { key, slots } (the slots as a quarter close found them) }
  // Cooldowns and lasting effects count game time (gameWeeks), so they run on through quarter closes and into the next
  // year, and stop whenever the board stops.
  const AUTO_MS = 1000; // auto-clickers: one tick per second of game time (each adds its clicks per second)
  function newAbilities() {
    return { slots: [null, null, null], readyAt: {}, effects: [], splits: 0, log: [], fired: null,
      auto: { next: AUTO_MS, acc: {}, count: {}, work: {} }, window: null };
  }
  function autoState(state) { return state.abilities.auto; }
  function abilityEffects(state) { return state.abilities ? state.abilities.effects : []; }
  const effectLive = function (fx, now) { return fx.until > now + EPS; };
  // The running effect of an ability, or null.
  function abilityRunning(state, id) {
    if (!state.abilities) return null;
    const now = gameWeeks(state);
    return state.abilities.effects.find(function (fx) { return fx.id === id && effectLive(fx, now); }) || null;
  }
  function endAbilityEffects(state) {
    if (!state.abilities) return;
    const now = gameWeeks(state), over = state.abilities.effects.filter(function (fx) { return !effectLive(fx, now); });
    if (!over.length) return;
    state.abilities.effects = state.abilities.effects.filter(function (fx) { return effectLive(fx, now); });
    over.forEach(function (fx) { if (fx.id === 'spare-crew') crewsGoHome(state, fx); });
  }
  // Spare Crew is over: Construction is back to its normal slots at once. An Escalation keeps its slot, then the Jobs that were
  // worked on before it was fired keep theirs (fx.had), then the rest in queue order. Every other one waits again: its place in
  // the queue (job.seq) never changed, and its work stays as it is.
  function crewsGoHome(state, fx) {
    const had = fx.had || {}, slots = stageSlots(state, fx.stage), units = [], back = [];
    stageJobs(state, fx.stage).forEach(function (job) {
      let boss = isBoss(job);
      (job.cur ? [job.cur] : job.h || []).forEach(function (u, i) {
        if (!u.active) return;
        units.push({ job: job, unit: u, rank: boss ? 0 : (had[job.id] || []).indexOf(i) >= 0 ? 1 : 2 });
        boss = false; // one slot is the Escalation's own; its other housings stand in line like the rest
      });
    });
    units.sort(function (a, b) { return a.rank - b.rank; }).forEach(function (x, n) {
      if (n < slots || x.rank === 0) return;
      x.unit.active = false;
      if (back.indexOf(x.job) < 0) back.push(x.job);
    });
    back.forEach(function (job) { jobNote(job, stageById(state, fx.stage).name + ': the extra crews went home, back in the queue'); });
  }
  // The housings (by number) of each Job in a milestone that are worked on now: { Job id: [0, 1] }.
  function workedOn(state, stageId) {
    const out = {};
    stageJobs(state, stageId).forEach(function (job) {
      const on = (job.cur ? [job.cur] : job.h || []).map(function (u, i) { return u.active ? i : -1; }).filter(function (i) { return i >= 0; });
      if (on.length) out[job.id] = on;
    });
    return out;
  }
  // Spare Crew: every Job in Construction is worked on at once, also one that arrives while it runs. Its end: crewsGoHome.
  function allCrews(state, stageId) { return stageId === 'construction' && !!abilityRunning(state, 'spare-crew'); }
  // Forecast speeds up every milestone. In Construction Night Shift and Blanket Permit do not add up: the faster one counts.
  function buildSpeed(state) { // { id, mult }: the one that counts, or null
    return ['night-shift', 'blanket-permit'].filter(function (id) { return abilityRunning(state, id); })
      .map(function (id) { return { id: id, mult: AB.num(state, id, 'mult') }; }).sort(function (a, b) { return b.mult - a.mult; })[0] || null;
  }
  function abilityRate(state, stageId) {
    const b = stageId === 'construction' ? buildSpeed(state) : null;
    return (b ? b.mult : 1) * (abilityRunning(state, 'forecast') ? 1 + AB.num(state, 'forecast', 'pct') / 100 : 1);
  }
  function abilityOwned(state, id) { const a = AB.get(id); return !!a && T.owned(state, a.node); }
  function slotOf(state, id) { return state.abilities ? state.abilities.slots.indexOf(id) : -1; }
  function startCooldown(state, id) { state.abilities.readyAt[id] = gameWeeks(state) + AB.num(state, id, 'every'); }
  function cooldownLeft(state, id) {
    const r = state.abilities && state.abilities.readyAt[id];
    return r === undefined ? 0 : Math.max(0, r - gameWeeks(state));
  }
  function abilityLog(state, id, text) {
    const log = state.abilities.log;
    log.push({ id: id, year: state.year, week: state.week, simMs: state.simMs, text: text });
    if (log.length > 40) log.splice(0, log.length - 40);
  }
  function setPassings(state, job, pct) {
    const revised = passingChange(state, job, pct);
    job.passings = revised.total;
    if (revised.each) job.housingDetails.forEach(function (h, i) { h.passings = revised.each[i]; });
  }
  // Every Job in a milestone, working or waiting. An Escalation is left alone by everything that finishes, moves, splits or
  // changes Jobs; a Golden Job is a Job like any other and keeps the bonus it has earned.
  function abilityJobs(state, stageId) { return stageJobs(state, stageId).filter(function (j) { return !isBoss(j); }); }
  // Reroute and Node Split: a Job needs only a share of its own Construction work (job.buildShare, never under LEAST_WORK of
  // it). Work an issue added is not cut. A Job sent back from Construction keeps its place there: what is still to do of its
  // own work shrinks now, by the same share.
  function buildShare(job, stageId) { return stageId === 'construction' && job.buildShare || 1; }
  function lessBuilding(job, share) {
    const was = job.buildShare || 1, now = Math.max(Math.min(was, AB.LEAST_WORK), was * share), f = now / was, p = (job.parked || {}).construction;
    job.buildShare = now;
    (p ? p.h || [] : []).filter(function (h) { return !h.done; }).forEach(function (h) {
      const own = h.work - (h.issue || 0), did = Math.min(own, h.progress), over = h.progress - did;
      h.work = own * f + (h.issue || 0); h.progress = did * f + over;
    });
  }
  function openUnits(job) { return job.cur ? [job.cur] : (job.h || []).filter(function (h) { return !h.done; }); }
  function jobIssueLeft(job) { return openUnits(job).reduce(function (a, u) { return a + issueLeft(u); }, 0); }
  // These Jobs finish the milestone they are in now, by its normal end (completeUnits): sign-off pay, cards, reveals and notes.
  // own: it is no ability that finishes them (Vic's coin), so they count as cleared by the player.
  function finishNow(state, jobs, by, own) {
    const units = [];
    jobs.forEach(function (j) {
      if (by) jobNote(j, stageById(state, j.stage).name + ': ' + by);
      openUnits(j).forEach(function (u) { u.active = true; u.progress = u.work; units.push({ job: j, unit: u }); });
    });
    if (own) completeUnits(state, units); else byAbility(jobs, function () { completeUnits(state, units); });
  }
  // Blanket Permit, while it runs: whatever is in Permitting is approved at once (every fillSlots, so also a Job that has just
  // arrived or was sent back there).
  function blanketPass(state) {
    if (!abilityRunning(state, 'blanket-permit')) return;
    const jobs = abilityJobs(state, 'permit');
    if (jobs.length) { stats.onAbility(state, 'blanket-permit', jobs.map(function (j) { return j.id; }), true); finishNow(state, jobs, 'Blanket Permit, approved'); }
  }
  // Node Split: the copy keeps what the Job is, hidden details too, and how far it is, and waits right behind it. It is a
  // normal Job on top of the year's own: its number comes from a range of its own (as the "Bring in a Job" pad's does), so no
  // planned Job's number moves, and it draws nothing. Its name counts from the first Job: "Harbor Loop", "Harbor Loop Node 2".
  const SPLIT_ID = 70001;
  function splitJob(state, job) {
    const c = clone(job), root = job.split ? job.split.root : job.id, name = job.split ? job.split.name : job.name;
    const n = state.jobs.reduce(function (a, j) { return j.split && j.split.root === root ? Math.max(a, j.split.n) : a; }, 1) + 1;
    c.id = 'Job-' + (SPLIT_ID + state.abilities.splits++);
    c.split = { root: root, name: name, n: n };
    c.name = name + ' Node ' + n;
    ['special', 'meter', 'bumped', 'slotCard', 'moved', 'returned', 'roseYear', 'wasEscalation', 'padJob'].forEach(function (k) { delete c[k]; });
    c.reserveIntake = false;
    c.arrivedWeek = state.week;
    c.notes = [];
    openUnits(c).forEach(function (u) { u.active = false; });
    const after = stageJobs(state, job.stage).reduce(function (a, j) { return j.seq > job.seq ? Math.min(a, j.seq) : a; }, job.seq + 1);
    c.seq = (job.seq + after) / 2;
    state.jobs.push(c);
    jobNote(job, 'Node Split: ' + c.id + ' was split off');
    jobNote(c, 'Node Split: split off ' + job.id);
    return c;
  }
  // An issue's slowdown, stop or lost slot that still has time to run (between weeks: the time it kept).
  function isTrouble(m) { return !m.card && (typeof m.speed === 'number' ? m.speed < 1 : m.add < 0); }
  function troubleOn(state, m) { return isTrouble(m) && (state.phase !== 'running' && typeof m.leftMs === 'number' ? m.leftMs : m.untilAbs - absNow(state)) > EPS; }
  // Takes d workdays of issue work off a unit: only what is still to do.
  function cutIssue(u, d) { const r = Math.min(d, issueLeft(u)); if (r > 0) { u.work -= r; u.issue -= r; } return Math.max(0, r); }
  // Units with no work left are done, in a slot or not; a Job may pass through more than one milestone that way.
  function finishSpent(state, job) {
    for (let k = 0; k < 6 && job.stage !== 'cleared'; k++) {
      const spent = openUnits(job).filter(function (u) { return u.work - u.progress <= WORK_TOL; });
      if (!spent.length) return;
      spent.forEach(function (u) { u.active = true; });
      byAbility([job], function () { completeUnits(state, spent.map(function (u) { return { job: job, unit: u }; })); });
    }
  }

  // Emergency Locate: every issue-added workday of a Job: here, in the milestone it was sent back from, and waiting in later
  // ones (extra, extraOnce, the redo a send-back brings). Returns the workdays; look: only counts them.
  function clearIssueWork(job, look) {
    let days = 0;
    const units = [openUnits(job)].concat(Object.keys(job.parked || {}).map(function (st) { return openUnits(job.parked[st]); }));
    units.forEach(function (l) { l.forEach(function (u) { days += issueLeft(u); if (!look) cutIssue(u, Infinity); }); });
    ['extra', 'extraOnce', 'redo'].forEach(function (k) { Object.keys(job[k] || {}).forEach(function (st) { days += job[k][st]; if (!look) job[k][st] = 0; }); });
    return days;
  }
  function troubledJobs(state) { return state.jobs.filter(function (j) { return j.stage !== 'cleared' && !isBoss(j) && clearIssueWork(j, true) > WORK_TOL; }); }
  function troubles(state) { return state.tempMods.filter(function (m) { return troubleOn(state, m); }).length + troubledJobs(state).length; }

  // The milestone a Job that was sent back is on its way to again (the furthest one, when it was sent back twice), or null.
  function homeOf(state, job) {
    if (!job.sentBack || job.stage === 'cleared') return null;
    const at = stageIndex(state, job.stage), far = Object.keys(job.parked || {}).concat(job.backFrom || [])
      .filter(function (st) { return stageIndex(state, st) > at; }).sort(function (a, b) { return stageIndex(state, b) - stageIndex(state, a); });
    return far[0] || null;
  }
  function sentJobs(state) { return state.jobs.filter(function (j) { return !isBoss(j) && homeOf(state, j); }); }
  // Back to a milestone it was sent back from, as it was there: its parked housings, or its Permitting work and progress. The
  // redo is dropped. Front of the queue; fillSlots gives it a slot when one is free.
  function sendHome(state, job, to, by) {
    const was = to === 'permit' ? job.permitWas : null, had = job.permitBack;
    delete job.permitKept; delete job.redo;
    enterStage(state, job, to, { front: true });
    if (to === 'permit' && job.cur) {
      const extra = job.cur.issue || 0; // issue work that waited for it there
      if (was) job.cur = { work: was.work + extra, progress: was.progress, active: false, issue: was.issue + extra };
      else if (had) job.cur.progress = Math.min(had, job.cur.work * 0.95); // sent back in an older version
    } else { delete job.permitBack; delete job.permitWas; }
    delete job.backVisit; delete job.backFrom;
    jobNote(job, by + ': back in ' + stageById(state, to).name);
  }

  // ---------- what the last issue did (the ability Rollback) ----------
  // state.undo: { issueId, title, stage, jobs: { Job id: { passings: [lost per housing] or a number, units: { stage, days: [issue
  //   work added per unit] }, extra, once ({ milestone: days waiting there }), sent: { from, n } } }, mods } or null when the
  //   issue did no harm. It is part of the save. The issue's timed effects are found by its id (tempMods).
  function undoBefore(state) {
    const s = {};
    state.jobs.forEach(function (j) {
      if (j.stage === 'cleared') return;
      s[j.id] = { passings: j.passings, each: j.housingDetails ? j.housingDetails.map(function (h) { return h.passings; }) : null, stage: j.stage,
        issue: (j.cur ? [j.cur] : j.h || []).map(function (u) { return u.issue || 0; }), extra: Object.assign({}, j.extra), once: Object.assign({}, j.extraOnce), sent: j.sentBack || 0 };
    });
    return s;
  }
  function undoAfter(state, issue, was) {
    const jobs = {};
    const more = function (now, then) { const d = {}; Object.keys(now || {}).forEach(function (k) { const v = now[k] - (then[k] || 0); if (v > WORK_TOL) d[k] = v; }); return Object.keys(d).length ? d : null; };
    state.jobs.forEach(function (j) {
      const b = was[j.id], d = {};
      if (!b) return;
      if (j.passings < b.passings) d.passings = b.each && j.housingDetails ? b.each.map(function (p, i) { return Math.max(0, p - j.housingDetails[i].passings); }) : b.passings - j.passings;
      const at = j.stage === b.stage ? j : (j.parked || {})[b.stage], units = at ? (at.cur ? [at.cur] : at.h || []) : [];
      const days = units.map(function (u, i) { return Math.max(0, (u.issue || 0) - (b.issue[i] || 0)); });
      if (days.some(function (n) { return n > WORK_TOL; })) d.units = { stage: b.stage, days: days };
      const extra = more(j.extra, b.extra), once = more(j.extraOnce, b.once);
      if (extra) d.extra = extra;
      if (once) d.once = once;
      if ((j.sentBack || 0) > b.sent && homeOf(state, j)) d.sent = { from: b.stage, n: j.sentBack };
      if (Object.keys(d).length) jobs[j.id] = d;
    });
    const mods = state.tempMods.some(function (m) { return m.issueId === issue.id && isTrouble(m); });
    return mods || Object.keys(jobs).length ? { issueId: issue.id, title: issue.title, stage: issue.stage, jobs: jobs } : null;
  }
  // What of it can still be undone, as steps: [{ jobId (none: a timed effect), run }]. Time lost and work already done stay as
  // they are, and so does a Job that cleared. A send-back comes last, so a Job comes home without the added work.
  function undoSteps(state) {
    const u = state.undo, out = [];
    if (!u) return out;
    if (state.tempMods.some(function (m) { return m.issueId === u.issueId && troubleOn(state, m); })) {
      out.push({ jobId: null, run: function () { state.tempMods = state.tempMods.filter(function (m) { return !(m.issueId === u.issueId && isTrouble(m)); }); } });
    }
    Object.keys(u.jobs).forEach(function (id) {
      const j = jobById(state, id), d = u.jobs[id], step = function (run) { out.push({ jobId: id, run: run }); };
      if (!j || j.stage === 'cleared' || isBoss(j)) return;
      const at = function (st) { const p = j.stage === st ? j : (j.parked || {})[st]; return p ? (p.cur ? [p.cur] : p.h || []) : []; };
      const cut = function (l) { if (l.some(function (x) { return x[1] > 0 && !x[0].done && issueLeft(x[0]) > WORK_TOL; })) step(function () { l.forEach(function (x) { if (!x[0].done) cutIssue(x[0], x[1]); }); }); };
      if (d.units) cut(at(d.units.stage).map(function (x, i) { return [x, d.units.days[i] || 0]; }));
      // Later work: still waiting, or the part that has come due where the Job is now.
      [['extra', 'extra'], ['once', 'extraOnce']].forEach(function (k) {
        Object.keys(d[k[0]] || {}).forEach(function (st) {
          const days = d[k[0]][st], wait = Math.min(days, (j[k[1]] || {})[st] || 0), open = at(st).filter(function (x) { return !x.done; });
          if (wait > WORK_TOL) step(function () { j[k[1]][st] -= wait; });
          if (days - wait > WORK_TOL) cut((k[0] === 'once' ? open.slice(0, 1) : open).map(function (x) { return [x, days - wait]; }));
        });
      });
      if (d.passings) step(function () {
        if (Array.isArray(d.passings) && j.housingDetails) {
          j.housingDetails.forEach(function (h, i) { h.passings = Math.min(Math.max(h.passings, state.config.scopedJobs.maxPassings), h.passings + (d.passings[i] || 0)); });
          j.passings = j.housingDetails.reduce(function (a, h) { return a + h.passings; }, 0);
        } else j.passings += d.passings;
      });
      if (d.sent && j.sentBack === d.sent.n && stageIndex(state, j.stage) < stageIndex(state, d.sent.from)) step(function () { sendHome(state, j, d.sent.from, 'Rollback'); });
    });
    return out;
  }
  const STAGE_WORD = { ce: 'Capacity Engineering', design: 'Design', permit: 'Permitting', construction: 'Construction', activation: 'Activation' };
  // Whether an ability can fire from the dock now: { ok } or { ok: false, code, reason (short, for the button), why }.
  // code: locked, unequipped, cooling, waiting (ready, but not usable from the dock, or it would do nothing), running, closed.
  const ON_JOBS = ['node-split', 'reroute', 'redesign', 'pre-submittal-meeting', 're-splice'];
  function abilityCheck(state, id) {
    const a = AB.get(id), wait = function (reason, why) { return { ok: false, code: 'waiting', reason: reason, why: why }; };
    if (!a || !abilityOwned(state, id)) return { ok: false, code: 'locked', reason: 'NOT BOUGHT', why: a ? 'Buy ' + a.triangle + ' in the tech tree first.' : 'Unknown ability.' };
    if (slotOf(state, id) < 0) return { ok: false, code: 'unequipped', reason: 'NOT EQUIPPED', why: 'Equip it at a quarter close.' };
    if (abilityRunning(state, id)) return { ok: false, code: 'running', reason: 'RUNNING', why: 'Still running; then it cools down.' };
    const left = cooldownLeft(state, id);
    if (left > EPS) return { ok: false, code: 'cooling', reason: AB.weeksText(left), why: 'Cooling down: ready in ' + AB.weeksLong(left) + '.' };
    if (a.kind === 'issue') return wait('ON AN ISSUE', 'Use it on any open issue: it shows there as a third choice.');
    if (a.kind === 'loss') return wait('ON A LOSS', 'Offered on the result of any lost Risky roll.');
    if (['ready', 'running'].indexOf(state.phase) < 0 || state.issue) return { ok: false, code: 'closed', reason: 'WEEK CLOSED', why: 'Abilities fire before a week starts or while it runs.' };
    if (ON_JOBS.indexOf(id) >= 0 && !abilityJobs(state, a.stage).length) return wait('NO JOBS HERE', 'No Job it can change is in ' + STAGE_WORD[a.stage] + '.');
    if (id === 'redesign' && !abilityJobs(state, a.stage).some(function (j) { return passingChange(state, j, AB.num(state, id, 'pct')).total > j.passings; })) return wait('JOBS AT THE LIMIT', 'Every Job in Design is as large as a Job can be.');
    if (id === 'fast-resubmit' && !sentJobs(state).length) return wait('NOTHING SENT BACK', 'No Job is on its way back.');
    if (id === 'rollback' && !undoSteps(state).length) return wait('NOTHING TO UNDO', 'The last issue left nothing to undo.');
    if (id === 'emergency-locate' && !troubles(state)) return wait('NOTHING TO CLEAR', 'No issue is slowing anything down, and no Job has work an issue added.');
    if (state.still) return { ok: false, code: 'closed', reason: 'ONE AT A TIME', why: 'Another ability is still at work.' };
    return { ok: true };
  }
  // Fires an Instant ability (from the dock or its key; also while paused). Everything happens at once.
  // { ok, id, targets (Job ids), text, line (what happened, for the effect), copies ({ Job id: its copy's }), gain ({ Job id:
  //   passings }) } or { ok: false, reason }
  function fireAbility(state, id, nowMs) {
    if (state.phase === 'running' && nowMs !== undefined) syncClock(state, nowMs);
    const c = abilityCheck(state, id);
    if (!c.ok) return { ok: false, reason: c.why, code: c.code };
    const a = AB.get(id), ab = state.abilities, now = gameWeeks(state), here = abilityJobs(state, a.stage);
    const jobs = function (n) { return n + (n === 1 ? ' Job' : ' Jobs'); };
    let targets = here.map(function (j) { return j.id; }), text = AB.text(state, id), line = AB.sub(state, id), copies = {}, gain = {};
    startCooldown(state, id);
    const runs = AB.num(state, id, 'days') / DAYS, num = function (k) { return AB.num(state, id, k); };
    if (runs) ab.effects = ab.effects.filter(function (x) { return x.id !== id; }).concat([{ id: id, stage: a.stage, from: now, until: now + runs, targets: [] }]);
    if (id === 'spare-crew') ab.effects[ab.effects.length - 1].had = workedOn(state, a.stage);
    switch (id) {
      case 'forecast': {
        // This week's issue, if it is still to come, and the coming week's (planned a week ahead); later plans meet it as they are made.
        const w = state.weekPlan, cur = state.issuePlan;
        targets = [];
        if (cur && state.phase === 'running' && forecastCancel(state, { year: state.year, week: state.week, atMs: cur.atMs })) {
          state.issuePlan = null;
          if (w && w.year === state.year && w.week === state.week) callOff(w, 'Forecast');
        }
        if (state.nextIssuePlan) forecastCancel(state, state.nextIssuePlan);
        break;
      }
      case 'node-split':
        here.forEach(function (j) { lessBuilding(j, num('work')); }); // the copies too
        here.slice().reverse().forEach(function (j) { copies[j.id] = splitJob(state, j).id; });
        text = AB.words(state, id, jobs(here.length) + ' became ' + here.length * 2 + ', each with {work} the Construction work');
        line = AB.words(state, id, jobs(here.length) + ' became ' + here.length * 2 + ' · {work} the build work');
        break;
      case 'reroute':
        here.forEach(function (j) { j.reroute = true; lessBuilding(j, num('work')); });
        finishNow(state, here, 'Reroute, straight to Construction');
        here.forEach(function (j) {
          ['reroute', 'permitKept', 'permitBack', 'permitWas'].forEach(function (k) { delete j[k]; });
          if (j.redo) delete j.redo;
          if (j.extra.permit) j.extra.permit = 0;
        });
        text = AB.words(state, id, jobs(here.length) + ' skipped Permitting and ' + (here.length === 1 ? 'needs' : 'need') + ' {work} the Construction work');
        line = AB.words(state, id, jobs(here.length) + (here.length === 1 ? ' skips' : ' skip') + ' Permitting · {work} the work');
        break;
      case 'redesign':
        here.forEach(function (j) {
          const before = j.passings;
          setPassings(state, j, num('pct'));
          gain[j.id] = j.passings - before;
          jobNote(j, 'Redesign +' + gain[j.id] + ' passings');
        });
        text = line = jobs(here.length) + ', +' + here.reduce(function (n, j) { return n + gain[j.id]; }, 0) + ' passings';
        break;
      case 'pre-submittal-meeting': {
        const pay = here.length * num('pay');
        finishNow(state, here, 'Pre-Submittal Meeting, approved');
        (state.abilityPay = state.abilityPay || []).push({ ability: id, amount: pay, jobs: here.length });
        text = jobs(here.length) + ' approved, +' + pay + ' bonus passings at the end of the week';
        line = jobs(here.length) + ' approved · +' + pay + ' bonus';
        break;
      }
      case 'blanket-permit':
        finishNow(state, here, 'Blanket Permit, approved');
        if (here.length) text = AB.words(state, id, jobs(here.length) + ' approved; for {days} Permitting is open and Construction works at {mult} the speed');
        if (here.length) line = AB.words(state, id, jobs(here.length) + ' approved · Construction ×{x} · {time}');
        break;
      case 're-splice':
        here.forEach(function (j) { j.reSplice = num('pct'); });
        finishNow(state, here, 'Re-Splice, finished, +' + num('pct') + '% raw passings');
        text = AB.words(state, id, jobs(here.length) + ' finished, each with +{pct}% raw passings');
        line = AB.words(state, id, jobs(here.length) + ' finished · +{pct}% raw passings');
        break;
      case 'fast-resubmit': {
        const back = sentJobs(state);
        targets = back.map(function (j) { return j.id; });
        back.forEach(function (j) { sendHome(state, j, homeOf(state, j), 'Fast Resubmit'); });
        finishNow(state, back, 'Fast Resubmit, finished');
        text = jobs(back.length) + ' back, finished there and moving on';
        line = jobs(back.length) + ' back · finished · moving on';
        break;
      }
      case 'rollback': {
        const title = state.undo.title, steps = undoSteps(state);
        targets = steps.map(function (x) { return x.jobId; }).filter(function (x, i, l) { return x && l.indexOf(x) === i; });
        steps.forEach(function (x) { x.run(); });
        state.undo = null;
        targets.forEach(function (x) { finishSpent(state, jobById(state, x)); });
        text = line = title + ': undone';
        break;
      }
      case 'emergency-locate': {
        const n = troubles(state), list = troubledJobs(state);
        state.tempMods = state.tempMods.filter(function (m) { return !isTrouble(m); });
        list.forEach(function (j) { clearIssueWork(j); jobNote(j, 'Emergency Locate: issue work cleared'); finishSpent(state, j); });
        targets = list.map(function (j) { return j.id; });
        text = line = n + (n === 1 ? ' problem' : ' problems') + ' cleared';
        break;
      }
    }
    abilityLog(state, id, a.name + ': ' + text.charAt(0).toLowerCase() + text.slice(1) + '.');
    if (id === 'rollback') state.abilities.log[state.abilities.log.length - 1].text = a.name + ': ' + text + '.'; // an issue's title keeps its capital
    ab.fired = { id: id, at: now, seq: (ab.fired ? ab.fired.seq : 0) + 1, targets: targets };
    // Launch Party reaches the Jobs that clear while it runs, not those it starts with.
    stats.onAbility(state, id, id === 'launch-party' ? [] : targets);
    fillSlots(state);
    learnHousings(state);
    return { ok: true, id: id, targets: targets, text: text + '.', line: line.toUpperCase(), copies: copies, gain: gain };
  }

  // ---------- equipping (at a quarter close, like the tree) ----------
  function canEquip(state) {
    const w = treeWindow(state);
    if (w.open) return { ok: true };
    return { ok: false, reason: w.week ? 'Change at Q' + w.quarter + ' close (week ' + w.week + ').' : 'Abilities change at a quarter close.' };
  }
  function noteWindow(state) {
    const ab = state.abilities, w = treeWindow(state), key = state.year + ':' + w.week;
    if (!ab.window || ab.window.key !== key) ab.window = { key: key, slots: ab.slots.slice() };
  }
  function equipAbility(state, id, slot) {
    const c = canEquip(state);
    if (!c.ok) return c;
    const a = AB.get(id), ab = state.abilities;
    if (!a || !abilityOwned(state, id)) return { ok: false, reason: a ? 'Buy ' + a.triangle + ' first.' : 'Unknown ability.' };
    if (!(slot >= 0 && slot < AB.SLOTS)) return { ok: false, reason: 'Choose slot 1, 2 or 3.' };
    if (slotOf(state, id) >= 0) return { ok: false, reason: a.name + ' is already in slot ' + (slotOf(state, id) + 1) + '.' };
    if (ab.slots[slot] !== null) return { ok: false, reason: 'Slot ' + (slot + 1) + ' is full: empty it first.' };
    noteWindow(state);
    ab.slots[slot] = id;
    // Equipped fresh, it starts ready, even if it was cooling when it was taken out. Put back at the same quarter close it
    // came out at, it keeps its cooldown (so emptying and refilling a slot is not a free reset).
    if (ab.window.slots.indexOf(id) < 0) delete ab.readyAt[id];
    return { ok: true, slot: slot };
  }
  function unequipAbility(state, slot) {
    const c = canEquip(state);
    if (!c.ok) return c;
    const ab = state.abilities, id = ab.slots[slot];
    if (!id) return { ok: false, reason: 'Slot ' + (slot + 1) + ' is empty.' };
    noteWindow(state);
    ab.slots[slot] = null;
    return { ok: true, id: id };
  }

  // "on 25012" for a Job's issue; "in Design" for a milestone-wide one (spec 2.1).
  function issueWhere(state, issue) { return issue.jobId ? 'on ' + issue.jobId : 'in ' + stageById(state, issue.stage).name; }
  // ---------- issue abilities (the third card) ----------
  // Escalate on the open issue (any milestone's), ready or cooling; null when it is not equipped or the issue is covered.
  function issueAbility(state) {
    const issue = state.issue;
    // Spec 5.3: a covered issue offers no ability (it would use one up on a free issue).
    if (!issue || issue.pending || issue.covered || !state.abilities) return null;
    const a = AB.LIST.find(function (x) { return x.kind === 'issue' && slotOf(state, x.id) >= 0; });
    if (!a) return null;
    const left = cooldownLeft(state, a.id), win = issue.options[1].success;
    return { id: a.id, name: a.name, stage: a.stage, slot: slotOf(state, a.id), every: AB.num(state, a.id, 'every'), card: a.card, ready: left <= EPS, weeksLeft: left, readyIn: AB.weeksText(left),
      label: win.label, effects: clone(win.effects), consequences: win.consequences.slice() };
  }
  // Settled as the Risky win, bonus included, without a roll.
  function resolveWithAbility(state, nowMs) {
    const v = issueAbility(state);
    if (!v) return { ok: false, reason: 'No ability fits this issue.' };
    if (!v.ready) return { ok: false, reason: v.name + ' is cooling down: ready in ' + AB.weeksLong(v.weeksLeft) + '.' };
    const issue = state.issue;
    startCooldown(state, v.id);
    stats.onAbility(state, v.id, issue.jobId ? [issue.jobId] : []);
    abilityLog(state, v.id, v.name + ': ' + issue.title + ' ' + issueWhere(state, issue) + '. ' + v.consequences.join(' '));
    return finishIssue(state, 2, v.name, v.effects, { kind: 'ability', ability: v.id, success: true, label: v.label, consequences: v.consequences }, nowMs);
  }

  // ---------- after-a-loss abilities (on the result) ----------
  // Second Look, equipped and ready, covers any lost Risky roll: { id, slot }; null when there is nothing to offer.
  function lossCover(state, issue, outcome) {
    const id = 'second-look', slot = slotOf(state, id);
    if (outcome.kind !== 'risky' || outcome.success || slot < 0 || cooldownLeft(state, id) > EPS) return null;
    return { id: id, slot: slot };
  }
  // The held result's offer for the popup: { id, name, stage, slot, every, offer, button } or null.
  function lossOffer(state) {
    const p = state.issue && state.issue.pending;
    if (!p || !p.ability) return null; // no ability: a loss held in a save from before 24.0
    const a = AB.get(p.ability);
    return { id: a.id, name: a.name, stage: a.stage, slot: p.slot, every: AB.num(state, a.id, 'every'), offer: a.offer, button: a.button };
  }
  // The loss becomes the win. outcome.first: the roll as it was lost.
  function useLossAbility(state, nowMs) {
    const issue = state.issue;
    if (!issue || !issue.pending || !issue.pending.ability) return { ok: false, reason: 'No result is waiting.' };
    const p = issue.pending, opt = issue.options[p.choice], a = AB.get(p.ability), win = opt.success;
    if (slotOf(state, a.id) < 0 || cooldownLeft(state, a.id) > EPS) return { ok: false, reason: a.name + ' is not ready.' };
    startCooldown(state, a.id);
    stats.onAbility(state, a.id, issue.jobId ? [issue.jobId] : []);
    abilityLog(state, a.id, a.name + ': ' + issue.title + ' ' + issueWhere(state, issue) + ' is a win after all.');
    const outcome = { kind: 'risky', success: true, roll: p.outcome.roll, chance: p.outcome.chance, label: win.label, consequences: win.consequences, ability: a.id,
      first: { roll: p.outcome.roll, label: p.outcome.label, consequences: p.outcome.consequences } };
    if (holdForCoin(state, p.choice, outcome, nowMs)) return { ok: true, outcome: outcome, pending: true, coin: true };
    return finishIssue(state, p.choice, opt.label, win.effects, outcome, nowMs);
  }

  // ---------- views ----------
  // One dock slot: { slot, empty } or { slot, id, name, stage, kind, every, text, status, reason, why, weeksLeft, cool (0..1
  // of the cooldown still to go), run: { left, total, text } }. status: ready, running, waiting, cooling, closed.
  function abilitySlotView(state, slot) {
    const id = state.abilities ? state.abilities.slots[slot] : null;
    if (!id) return { slot: slot, empty: true, status: 'empty' };
    const a = AB.get(id), c = abilityCheck(state, id), left = cooldownLeft(state, id), run = abilityRunning(state, id), now = gameWeeks(state);
    const v = { slot: slot, id: id, name: a.name, stage: a.stage, kind: a.kind, every: AB.num(state, a.id, 'every'), text: AB.text(state, a.id), reason: c.reason || 'READY', why: c.why || '',
      weeksLeft: left, cool: left > EPS ? Math.min(1, left / AB.num(state, a.id, 'every')) : 0 };
    v.status = run ? 'running' : c.ok ? 'ready' : c.code === 'cooling' || c.code === 'closed' ? c.code : 'waiting';
    if (run) {
      v.run = { left: run.until - now, total: run.until - run.from, text: round1((run.until - now) * DAYS) + 'd', targets: run.targets.slice() };
    }
    return v;
  }
  function round1(n) { return (Math.round(n * 10) / 10).toFixed(1); }
  // Milestones that auto-click (one stopwatch each): the line D circle opens one, and so does a perk card that auto-clicks
  // (15.1: Crew Check-In, mechanic 'hoverFollowUp', no longer needs a hover). In milestone order.
  function autoLineStages(state) { return state.abilities ? AB.AUTOS.filter(function (x) { return T.owned(state, x.node); }).map(function (x) { return x.stage; }) : []; }
  function autoStages(state) {
    if (!state.abilities) return [];
    const line = autoLineStages(state);
    return state.config.stages.map(function (st) { return st.id; }).filter(function (id) { return line.indexOf(id) >= 0 || cardAutoRate(state, id) > 0; });
  }
  // The perk cards' share of a milestone's clicks per second (game time; Crew Check-In 1 / 1.25 / 2 / 2.5).
  function cardAutoRate(state, stage) { return cardSum(state, 'auto', 'autoRate', stage); }
  // Build 15 line D: clicks per second (circle 0.25 a level, hexagon 0.15 a level), each click's weight (square +15% a level,
  // the end's further levels +20%), and which active Jobs each click lands on: the oldest; the oldest two once the triangle
  // is owned; every active Job once the end is owned. 15.1: an auto-clicking perk card's rate adds to the same rate, so a
  // milestone has one stopwatch and one stream of clicks (the line's weight and targets apply to all of them).
  function autoRate(state, stage) { return T.value(state, stage, 'auto') + T.value(state, stage, 'autoRate') + cardAutoRate(state, stage); }
  function autoWeight(state, stage) { return 1 + T.value(state, stage, 'autoWeight') / 100; }
  function autoTargets(state, stage) {
    // An Escalation first, then a Golden Job below ×3, then the rest.
    const place = function (j) { return isBoss(j) ? 0 : takesHits(state, j) ? 1 : 2; };
    const jobs = stageJobs(state, stage).filter(function (j) { return activeCount(j) > 0; })
      .map(function (j, i) { return { j: j, i: i }; }).sort(function (a, b) { return place(a.j) - place(b.j) || a.i - b.i; }).map(function (x) { return x.j; });
    if (T.ownedOf(state, stage, 'autoAll')) return jobs;
    return jobs.slice(0, T.ownedOf(state, stage, 'autoSecond') ? 2 : 1);
  }
  // Each tick (a second of game time) adds the rate to the milestone's clicks owed; every whole click lands on each target:
  // a player's click at 1x with every click bonus (the line A click upgrade) times the weight, on the unit nearest done.
  // 15.1: each landing is reported to the page (onAutoClick: the time-off number over the Job) and the clicks count in the
  // run's stats as automatic Follow Ups (source 'crew').
  let autoListener = null;
  function onAutoClick(fn) { autoListener = typeof fn === 'function' ? fn : null; }
  function runAutos(state) {
    if (!state.abilities) return;
    const au = autoState(state);
    if (state.simMs < au.next - EPS) return;
    let ticks = 0;
    while (au.next <= state.simMs + EPS) { au.next += AUTO_MS; ticks++; }
    au.acc = au.acc || {};
    const done = [];
    autoStages(state).forEach(function (stage) {
      const owed = (au.acc[stage] || 0) + autoRate(state, stage) * ticks, clicks = Math.floor(owed + 1e-9);
      au.acc[stage] = Math.max(0, Math.round((owed - clicks) * 1e6) / 1e6);
      if (!clicks) return;
      const each = state.config.followUp.workDaysPerClickAt1x * clickMult(state, stage) * autoWeight(state, stage) * PMS.robotClicks(state);
      let landed = 0;
      let struck = 0;
      autoTargets(state, stage).forEach(function (job) {
        if (takesHits(state, job)) {
          const h = specialHit(state, job, tenths(state.config.special.hit * clickBonus(state, stage) * autoWeight(state, stage) * (isBoss(job) ? PMS.robotClicks(state) : 1) * clicks));
          au.count[stage] = (au.count[stage] || 0) + clicks;
          struck += h;
          (job.cur ? [job.cur] : job.h.filter(function (u) { return u.active; })).forEach(function (u) { done.push({ job: job, unit: u }); });
          if (autoListener) autoListener({ state: state, jobId: job.id, stage: stage, clicks: clicks, workDays: 0, hit: h });
          return;
        }
        const unit = (job.cur ? [job.cur] : job.h.filter(function (h) { return h.active; }))
          .sort(function (a, b) { return (a.work - a.progress) - (b.work - b.progress); })[0];
        const w = Math.max(0, Math.min(each * clicks, unit.work - unit.progress));
        unit.progress += w;
        au.count[stage] = (au.count[stage] || 0) + clicks;
        au.work[stage] = (au.work[stage] || 0) + w;
        landed += w;
        done.push({ job: job, unit: unit });
        if (autoListener) autoListener({ state: state, jobId: job.id, stage: stage, clicks: clicks, workDays: w });
      });
      if (landed > 0 || struck > 0) stats.onFollowUp(state, 'crew', landed, 0, null, clicks);
    });
    if (done.length) { completeUnits(state, done); fillSlots(state); }
  }

  function monthView(state) {
    const index = Math.min(state.config.months.length - 1, Math.floor((state.week - 1) / state.config.weeksPerMonth));
    const m = state.config.months[index];
    const next = state.config.months[index + 1] || null;
    const plannedBefore = state.config.months.slice(0, index).reduce((sum, x) => sum + x.target, 0);
    const deliveredBefore = state.monthResults.slice(0, index).reduce((sum, x) => sum + x.rawPassings, 0);
    const balanceIn = plannedBefore - deliveredBefore;
    const carryIn = Math.max(0, balanceIn);
    const catchUpTarget = Math.max(0, m.target + balanceIn);
    return { index: index, name: m.name, target: m.target, carryIn, surplusIn: Math.max(0, -balanceIn), catchUpTarget,
      remainingRaw: Math.max(0, catchUpTarget - state.totals.rawPassings), weekOfMonth: weekOfMonth(state), weeksInMonth: state.config.weeksPerMonth,
      nextName: next ? next.name : null, isLastWeekOfMonth: weekOfMonth(state) === state.config.weeksPerMonth };
  }

  return {
    DAYS: DAYS, RARITIES: RARITIES, RARITY_NAMES: RARITY_NAMES,
    createGame: createGame, newRun: newRun, dealOpeningDraft: dealOpeningDraft, pickOpening: pickOpening,
    startWeek: startWeek, syncClock: syncClock, setTimeSpeed: setTimeSpeed, speedIndex: speedIndex, speedName: speedName, weekRealSeconds: weekRealSeconds, advance: advance,
    pause: pause, resume: resume, canReorder: canReorder, reorder: reorder,
    buildIssue: buildIssue, resolveIssue: resolveIssue, endWeek: endWeek, continueToNextMonth: continueToNextMonth, pickCard: pickCard, dealCards: dealCards,
    rerollDraft: rerollDraft, freeLeft: freeLeft, keepPerk: keepPerk, coinOffer: coinOffer, flipCoin: flipCoin, pivot: pivot, DAY_NAMES: DAY_NAMES, clearedToday: clearedToday, interestNow: interestNow, signatureCounter: signatureCounter, freeRerolls: function (state) { return PMS.rerolls(state, reserveKey(state)); }, upgradeOptions: upgradeOptions, upgradePerk: upgradePerk, skipDraft: skipDraft, nextRarity: nextRarity,
    padView: padView, padClick: padClick, newIntake: newIntake, intakeSeed: intakeSeed,
    followUp: followUp, heldClick: heldClick, holdRules: holdRules, heldState: heldState, nextToHold: nextToHold, followUpView: followUpView, clickWorkDays: clickWorkDays,
    bonusBySource: scoring.bonusBySource,
    nextYearGoal: nextYearGoal, scaledMonthTargets: scaledMonthTargets, startNextYear: startNextYear,
    stageJobs: stageJobs, queueOrder: queueOrder, activeCount: activeCount, queuedCount: queuedCount,
    stageSlots: stageSlots, speedBonus: speedBonus, rate: rate, perk: perk, family: family, cardDef: cardDef, cardEffects: cardEffects, cardSum: cardSum, describeCard: describeCard, cardCounter: cardCounter, cardStatus: cardStatus, cardWarnings: cardWarnings,
    boostedValue: boostedValue, bottleneck: bottleneck, slotCardOf: slotCardOf, useReadyCard: useReadyCard, readyEffects: readyEffects,
    clickMult: clickMult, clickBonus: clickBonus, planSpecials: planSpecials, newSpecial: newSpecial, specialSeed: specialSeed, specialWeek: specialWeek, specialView: specialView, reworkView: reworkView, reworkSeconds: reworkSeconds, hitRework: hitRework, holdSpecials: holdSpecials, reworkCandidates: reworkCandidates, draftPool: draftPool, activeUnits: activeUnits, offerIds: offerIds, cardSlug: cardSlug,
    cardOdds: cardOdds, heldFamilies: heldFamilies, drawWeight: drawWeight, cardsSeed: cardsSeed, clearWeight: clearWeight,
    upgradeIssueKinds: upgradeIssueKinds, sendBackWork: sendBackWork, issueSpeed: issueSpeed, issueEffect: issueEffect, issueWarnings: issueWarnings, optionNotes: optionNotes, weekIssues: weekIssues, issueKind: issueKind, NOTES_KEPT: NOTES_KEPT, stopBy: stopBy, describeEffect: describeEffect,
    jobById: jobById, jobView: jobView, whereIs: whereIs, pushDetail: pushDetail, clockView: clockView, monthView: monthView, fiscalYearView: fiscalYearView, monthMet: monthMet,
    // Build 20: how Jobs are made, and what the player may see of one
    buildSchedule: buildSchedule, scheduledJobs: scheduledJobs, yearTotal: yearTotal, growthInto: growthInto, yearCharacter: yearCharacter, madeOf: madeOf, jobKnown: jobKnown, jobSize: jobSize,
    totalWeeks: totalWeeks, dayMs: dayMs, weekMs: weekMs, treeWindow: treeWindow, buyUnlock: buyUnlock, tree: T,
    // Build 14: abilities, auto-clickers, issue planning and issue-added work
    abilities: AB, newAbilities: newAbilities, gameWeeks: gameWeeks, planIssue: planIssue, comingPlan: comingPlan, planBase: planBase, withAdds: withAdds, issueTitle: issueTitle, PLAN_DRAWS: PLAN_DRAWS, issueIds: issueIds, issueSeen: issueSeen, issueLeft: issueLeft, jobIssueLeft: jobIssueLeft,
    buildSpeed: buildSpeed, abilityCheck: abilityCheck, fireAbility: fireAbility, abilitySlotView: abilitySlotView, abilityRunning: abilityRunning, abilityOwned: abilityOwned,
    cooldownLeft: cooldownLeft, slotOf: slotOf, canEquip: canEquip, equipAbility: equipAbility, unequipAbility: unequipAbility,
    issueAbility: issueAbility, lossOffer: lossOffer, acceptResult: acceptResult, useLossAbility: useLossAbility,
    autoStages: autoStages, autoLineStages: autoLineStages, perkCardsIn: activeCards, cardAutoRate: cardAutoRate, onAutoClick: onAutoClick, dayCount: dayCount, autoRate: autoRate, autoWeight: autoWeight, autoTargets: autoTargets, payMult: payMult, abilityEffects: abilityEffects, abilityJobs: abilityJobs, sentJobs: sentJobs, homeOf: homeOf, undoSteps: undoSteps, troubles: troubles,
    standStill: standStill, goOn: goOn, standing: standing,
    // Build 16: the ten end rewards
    RESERVED: RESERVED, endsSeed: endsSeed, newCardReserve: newCardReserve, maxTokens: maxTokens, draftCount: draftCount, cardValue: cardValue,
    rarityWeights: rarityWeights, tierUpChance: tierUpChance, freeRerolls: freeRerolls, pegRerolls: pegRerolls, pegFirst: pegFirst, cityHallThreshold: cityHallThreshold, upgradeTiers: upgradeTiers,
    upgradedRarity: upgradedRarity, reservesLeft: reservesLeft, reservedOffer: reservedOffer, reserveCard: reserveCard
  };
});
