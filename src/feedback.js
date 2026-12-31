// Idle PM - presentation helpers for Follow Up bubbles and perk tooltips.
// Pure functions: no DOM, no game-state changes, no use of the seeded game RNG streams.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.feedback = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // A simulated workday is 10 work hours: a click at slow speed (0.01 workdays) is 6 work minutes, at fast 16 (see config followUp).
  const MINUTES_PER_WORKDAY = 600;
  const MAX_BUBBLES = 12;
  const MINUS = '−'; // real minus sign, not a hyphen

  // Bubble text for the work a Follow Up actually credited, shown as time taken off the task.
  // Returns null when nothing was credited (no bubble).
  function creditLabel(workDays) {
    if (!(workDays > 0)) return null;
    // Under 10 minutes one decimal (6 and 8 at slow and medium), from 10 up whole minutes (16 at fast).
    const minutes = workDays * MINUTES_PER_WORKDAY;
    if (minutes < 0.05) return MINUS + '<0.1 min';
    if (minutes < 9.95) return MINUS + String(Math.round(minutes * 10) / 10) + ' min';
    return MINUS + Math.round(minutes) + ' min';
  }

  // A hit on a Special Job: HP off ("−4"), or a Golden Job's meter up ("+4"). One decimal when there is one.
  function hitLabel(n, up) { return n > 0 ? (up ? '+' : MINUS) + String(Math.round(n * 10) / 10) : null; }
  // The bonus a hit on a Golden Job gained ("+0.7"); two decimals under 0.1.
  function gainLabel(n) { return n > 0 ? '+' + (n < 0.095 ? Math.max(0.01, n).toFixed(2) : String(Math.round(n * 10) / 10)) : null; }
  // What happened to a Special Job (engine state.special.events), in words for the status line and screen readers.
  function specialText(e, num, phone) {
    const n = function (x) { return num ? num(x) : String(x); };
    // A phone's message line holds one line of about 38 letters at 320.
    if (phone) switch (e.what) {
      case 'escalation': return 'Escalation due in 3 weeks';
      case 'bossCleared': return 'Boss cleared: +' + n(e.amount) + ' bonus';
      case 'bossMissed': return 'Escalation missed: now a normal Job';
      case 'goldenCleared': return 'Golden Job cleared: +' + n(e.amount) + ' bonus';
      case 'rework': return 'Rework: ' + (e.hits || 20) + ' hits in ' + (e.seconds || 20) + ' seconds';
      case 'reworkKept': return 'Rework cleared: ' + n(e.passings) + ' passings kept';
      case 'reworkMissed': return 'Rework missed: ' + n(e.passings) + ' passings lost';
      case 'returned': return e.jobId + ' is back after a Rework';
      case 'jackpot': return 'Jackpot: ' + e.jobId + ' pays ' + e.pct + '% more';
    }
    switch (e.what) {
      case 'escalation': return 'Escalation: ' + e.jobId + ', due in 3 weeks.';
      case 'golden': return 'Golden Job: ' + e.jobId + '.';
      case 'goldenFull': return e.jobId + ' is at ×3.';
      case 'bossCleared': return 'Escalation cleared: ' + e.jobId + ' pays +' + n(e.amount) + ' bonus passings.';
      case 'bossMissed': return e.jobId + ' was not cleared in time: now a normal Job.';
      case 'goldenCleared': return 'Golden Job cleared: ' + e.jobId + ' pays +' + n(e.amount) + ' bonus passings.';
      case 'rework': return 'Rework: ' + e.jobId + ' rises. ' + (e.hits || 20) + ' hits in ' + (e.seconds || 20) + ' seconds (R key).';
      case 'reworkKept': return 'Rework cleared: ' + e.jobId + ' keeps its ' + n(e.passings) + ' passings.';
      case 'reworkMissed': return 'Rework missed: ' + n(e.passings) + ' passings lost. ' + e.jobId + ' returns next month.';
      case 'returned': return e.jobId + ' returned after a missed Rework.';
      case 'jackpot': return 'Jackpot: ' + e.jobId + ' is Job ' + e.n + ' cleared today and pays ' + e.pct + '% more (+' + n(e.raw) + ' raw passings).';
      default: return '';
    }
  }

  // Adds an item to a list of live bubbles and returns the oldest ones that must be removed
  // so that at most `max` stay on screen.
  // Automatic clicks' time-off numbers (15.1): a landing on a Job whose number was first shown at most windowMs ago adds to
  // that number (one bigger number instead of a stack); older entries drop out. list: [{ jobId, at, workDays, ... }] (kept
  // by the page). Returns { entry, merged }.
  const AUTO_MERGE_MS = 400; // 0.4 s since 19.0: at the fastest speed the automatic clicks land 0.375 s apart
  function mergeAuto(list, jobId, workDays, now, windowMs) {
    const w = windowMs === undefined ? AUTO_MERGE_MS : windowMs;
    for (let i = list.length - 1; i >= 0; i--) if (now - list[i].at > w) list.splice(i, 1);
    const e = list.find(function (x) { return x.jobId === jobId; });
    if (e) { e.workDays += workDays; return { entry: e, merged: true }; }
    const n = { jobId: jobId, at: now, workDays: workDays };
    list.push(n);
    return { entry: n, merged: false };
  }
  function pushCapped(list, item, max) {
    const limit = max === undefined ? MAX_BUBBLES : max;
    list.push(item);
    return list.length > limit ? list.splice(0, list.length - limit) : [];
  }

  function weekLabel(config, week) {
    const m = config.months[Math.floor((week - 1) / config.weeksPerMonth)];
    return m ? m.name + ' Week ' + ((week - 1) % config.weeksPerMonth + 1) : 'a later week';
  }

  // A card name as drawn: each long word carries soft hyphens (U+00AD) at its hyphenation points, so a word too long for
  // its card breaks there with a real hyphen, and nowhere else (styles.css allows no other break inside a word). The
  // browsers' own hyphenation (hyphens: auto) cannot do it: Firefox never hyphenates a capitalized word, and Brave has no
  // dictionary until it downloads one. Only dictionary points that leave readable parts (16.1: "Prior-ity", never
  // "Pri-ority"): three letters or more before a break (two only for the prefix Re- and for Ap-proval, its one point) and
  // three after. A unit test asks every word of seven letters or more in a card name to be listed here.
  // The points are only used where needed: see fitNameBreaks.
  const NAME_BREAKS = {};
  ('Munic-i-pal-ity Pro-duc-tiv-ity Mobi-li-za-tion Re-sub-mit-tal Esca-la-tion Acti-va-tion Expe-diter Over-time Capac-ity ' +
    'Con-tract Draft-ers Tem-plate Ap-proval Com-plete Prior-ity Red-line Kick-off Back-log Coun-ter Stag-ing Hous-ing Re-start Over-due ' +
    // 17.0: Capacity Engineering's new cards.
    'Fore-cast Snap-shot Hand-off Head-room Over-built Opin-ion Re-port-ing Hy-giene Spread-sheet Util-i-za-tion Sched-ule ' +
    'Assis-tant Knowl-edge Com-mit-tee Ana-lyst Week-end Mara-thon Bor-rowed De-signer Plan-ning Off-site ' +
    // 17.0 step 3: Design's new cards.
    'Engi-neer-ing Li-brary Load-ing Short-cut Satel-lite Walk-out Pres-sure Stan-dards Draf-ter Over-design Stan-dard De-tails ' +
    'Dead-line In-terns Char-rette Re-viewer Ease-ment ' +
    // 17.0 step 4: Permitting's new cards.
    'Cham-pion Traf-fic Con-trol Tem-plates Bill-able Revi-sions Neigh-bor-hood Ma-chine Calen-dar Inspec-tion Coun-cil ' +
    'Expe-dite Blan-ket Holi-day Ap-proved ' +
    // 17.0 step 5: Construction's new cards.
    'Fore-man Whis-tle Flag-ger Sub-con-trac-tor Ma-te-rial Stock-pile Low-ball Res-to-ra-tion Equip-ment In-spec-tor Stand-by ' +
    // 17.0 step 6: Activation's new cards.
    'Reg-u-lar Spli-cer Cal-i-bra-tion Cus-tomer Wait-list Bal-ance Cut-over In-stall Pro-vi-sioned Avoid-ance Ver-i-fi-ca-tion Call-back ' +
    // 17.0 step 7: the new Fiscal Close cards.
    'Quar-ter Clear-ing Come-back')
    .split(' ').forEach(function (w) { NAME_BREAKS[w.replace(/-/g, '')] = w.replace(/-/g, '\u00AD'); });
  function nameBreaks(name) {
    return String(name).replace(/[A-Za-z]+/g, function (w) { return NAME_BREAKS[w] || w; });
  }
  // 16.1: whole words wrap first. A browser takes a soft hyphen as soon as part of the word fits on the line ("Overdue Cut
  // Pri- / ority"), so a drawn name keeps a word's points only where the word cannot fit on a line by itself at that card
  // size; fits(word) measures the plain word against the line. Every other word moves to the next line whole.
  // 17.0: a word's own hyphens come first too: each part of a hyphenated word ("Same-", "Municipality") counts as a word,
  // so "Same-Municipality Bundle" breaks after "Same-" and keeps "Municipality" whole when it fits a line by itself.
  function fitNameBreaks(text, fits) {
    return String(text).replace(/\S+/g, function (w) {
      if (w.indexOf('\u00AD') < 0) return w;
      return w.split(/(?<=-)/).map(function (part) {
        if (part.indexOf('\u00AD') < 0) return part;
        const plain = part.replace(/\u00AD/g, '');
        return fits(plain) ? plain : part;
      }).join('');
    });
  }

  // Tooltip contents for a perk chip. Text comes from engine.describeCard, the same source the draft cards use.
  // slot: 'permanent' (equipped), 'active' (one-shot in this week), 'next' (one-shot waiting for its week),
  // 'used' (shown in a report for the settled week `usedWeek`).
  // Build 16: a week card that runs two weeks (Ribbon Cutting) carries card.weeks: 2 before and in its first week, 1 in
  // its second. Its text then says so, with the card face's chip ("2 wk" / "1 wk"); a plain week card reads as before.
  function perkTooltip(engine, state, card, slot, usedWeek) {
    const d = engine.describeCard(state, card);
    const tip = { name: d.name, rarity: d.rarity ? d.rarityName : 'Scoring card', stage: d.stage, effect: d.effect,
      trigger: d.trigger, duration: d.duration, expires: null };
    // Build 17 (cards v2 rule 14): a "next issue" card stays Ready until an effect uses it, with no time limit.
    if (d.duration === 'Ready until used') {
      tip.expires = slot === 'used' ? 'Used in ' + weekLabel(state.config, usedWeek) + '.' : slot === 'ready' ? 'Ready: waits with no time limit until it is used.' : null;
      return tip;
    }
    if (d.duration !== 'Permanent perk') {
      const cfg = state.config, wk = typeof card.weeks === 'number' ? card.weeks : 0;
      if (wk > 1) tip.duration = 'Next two weeks (2 wk)';
      if (slot === 'next') {
        const week = state.phase === 'ready' ? state.week : state.week + 1;
        tip.expires = wk > 1 ? 'Week card (2 wk): ' + weekLabel(cfg, week) + ' and ' + weekLabel(cfg, week + 1) + '; expires when the second week ends.'
          : 'One-shot for ' + weekLabel(cfg, week) + ' only; expires when that week ends.';
      } else if (slot === 'used') {
        tip.expires = 'One-shot used in ' + weekLabel(cfg, usedWeek) + '; expired when that week ended.';
      } else if (slot === 'active' && wk > 1) {
        tip.expires = state.phase === 'running' ? 'Week card (2 wk): this week and next; expires when ' + weekLabel(cfg, state.week + 1) + ' ends (Friday).'
          : 'Week card (2 wk): ran in ' + weekLabel(cfg, state.week) + '; runs one more week, ' + weekLabel(cfg, state.week + 1) + '.';
      } else if (slot === 'active' && wk === 1) {
        tip.expires = state.phase === 'running' ? 'Week card (1 wk): its last week; expires when ' + weekLabel(cfg, state.week) + ' ends (Friday).'
          : 'Week card (1 wk): expired when ' + weekLabel(cfg, state.week) + ' ended.';
      } else if (slot === 'permanent' && wk > 1) {
        tip.expires = 'Week card (2 wk): runs the two weeks after it is picked.';
      } else {
        tip.expires = state.phase === 'running' ? 'One-shot: expires when ' + weekLabel(cfg, state.week) + ' ends (Friday).'
          : 'One-shot: expired when ' + weekLabel(cfg, state.week) + ' ended.';
      }
    }
    return tip;
  }

  // Small inline SVG icons for the symbols the game fonts lack (Space Grotesk and Space Mono have no ◆ ★ ▶ ❚❚ ● ○ ◎ ✓ ✗).
  // They draw in the current text color. With a label they are announced as an image; without one they are hidden.
  const ICONS = {
    play: '<path d="M4 2.5v11l9.5-5.5z"/>',
    pause: '<rect x="3" y="2.5" width="3.6" height="11" rx="1"/><rect x="9.4" y="2.5" width="3.6" height="11" rx="1"/>',
    dot: '<circle cx="8" cy="8" r="5"/>',
    ring: '<circle cx="8" cy="8" r="4.2" fill="none" stroke="currentColor" stroke-width="2"/>',
    diamond: '<path d="M8 1.5l6 6.5-6 6.5-6-6.5z"/>',
    star: '<path d="M8 1.2l2.05 4.4 4.75.55-3.55 3.25.95 4.7L8 11.7l-4.2 2.4.95-4.7L1.2 6.15l4.75-.55z"/>',
    target: '<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="8" cy="8" r="2.6"/>',
    check: '<path d="M3 8.5l3.2 3.1L13 4.6" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>',
    cross: '<path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>'
  };
  function icon(name, label) {
    const safe = label ? String(label).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }) : '';
    return '<svg class="ic ic-' + name + '" viewBox="0 0 16 16" fill="currentColor" focusable="false"' +
      (label ? ' role="img" aria-label="' + safe + '"' : ' aria-hidden="true"') + '>' + ICONS[name] + '</svg>';
  }

  const plural = function (n, one) { return n + ' ' + one + (n === 1 ? '' : 's'); };
  // Build 20 (design/jobs.md): the words for what is known of a Job. known: engine jobKnown ({ housings, scope, lines }).
  const LINE_NAMES = { aerial: 'Aerial', underground: 'Underground', mixed: 'Mixed' };
  const NO_PERMIT = { private: 'private property', nothing: 'nothing to dig or string' };
  // What a Job has just shown, for the float on its tile: "3 housings", then "Mixed, 2 permits" or "Aerial, no permit".
  function revealText(job, known) {
    if (!known.scope) return plural(job.housings, 'housing');
    return LINE_NAMES[known.lines] + ', ' + (job.permits.length ? plural(job.permits.length, 'permit') : 'no permit');
  }
  // A Job drawn as a section through the street (Build 20): one cell per housing, in Construction and Activation exactly over
  // that housing's bar, and one box per housing, always. Aerial: the box on a line between two poles. Underground: on a dashed
  // line below the ground. Both: the box on the pole line, and a thin line down the right-hand pole and through the ground to the
  // dashed line. The box fills while worked on and again when done. Not known yet: a dashed box on the ground, a single one with a
  // question mark before the housings are known. The poles and the lines themselves are styles.css's (they fit narrow cells).
  // units: the Job's housings in the field (E.jobView), used in Construction and Activation.
  function jobCells(job, known, units, stageId) {
    const cell = function (cls, parts) { return '<span class="cell' + cls + '"><svg viewBox="0 0 40 26">' + parts + '</svg></span>'; };
    if (!known.housings) return cell('', '<rect class="q" x="13" y="2.5" width="14" height="14"/><text x="20" y="13.5">?</text>');
    const field = stageId === 'construction' || stageId === 'activation';
    return job.lines.map(function (line, i) {
      // Not designed yet: a whole box standing just above the ground line (at y 15), each side dashed from corner to corner.
      if (!known.scope) return cell('', '<rect class="q whole" x="14" y="1.5" width="12" height="12"/>');
      const u = field && units[i], under = line === 'underground';
      return cell(' ' + (line === 'both' ? 'aerial underground' : line) + (stageId === 'activation' ? ' built' : '') + (u ? u.done ? ' done' : u.active ? ' busy' : '' : ''),
        (under ? '' : '<path class="pole left" d="M20 15.5V1.5"/><path class="pole" d="M20 15.5V1.5"/>') + (line === 'both' ? '<path class="pole down" d="M20 4.5V21.5"/>' : '') +
        '<rect class="box" x="15" y="' + (under ? 18.5 : 4.5) + '" width="10" height="6"/>');
    }).join('');
  }
  // The one status shown on a Job tile, by priority (the rest goes in the tile's tooltip): an open issue on this Job, its
  // place in the queue (waiting = { count, pos }), then what the milestones have shown so far. known: engine jobKnown; a Job
  // from before Build 20 has no lines and says its scope and permits as it did. Returns { text, kind } or null. (Automatic
  // clicks show on the column's stopwatch, not on each tile: 15.1.)
  function tileStatus(job, hasIssue, waiting, known) {
    if (hasIssue) return { text: 'Issue', kind: 'alert' };
    if (job.wasEscalation && job.wasEscalation === job.stage) return { text: 'Now a normal Job', kind: 'plain' };
    if (waiting && waiting.count) return { text: 'Queue #' + waiting.pos, kind: 'wait' };
    if (job.load && known) {
      if (!known.housings) return { text: job.stage === 'design' ? 'Drawing' : 'Not designed', kind: 'scope' };
      if (!known.scope) return { text: plural(job.housings, 'housing'), kind: 'scope' };
      if (job.stage === 'permit' && job.permits.length) return { text: job.permits[0] + (job.permits.length > 1 ? ' +' + (job.permits.length - 1) : ''), kind: 'plain' };
      return { text: LINE_NAMES[known.lines], kind: 'plain' };
    }
    if (job.scoped && !job.scopeRevealed) return { text: 'Scope pending', kind: 'scope' };
    if (job.complexity) return { text: job.complexity, kind: 'plain' };
    if (job.permitRequired === false) return { text: 'No permit', kind: 'plain' };
    if (job.padJob) return { text: 'Brought in', kind: 'plain' };
    if (job.reserveIntake) return { text: 'Reserve intake', kind: 'plain' };
    return null;
  }

  // The stamp on an issue's result (release 13.1), from the resolved issue (state.lastIssueResult): Risky win APPROVED,
  // Risky loss DENIED, Safe FILED; `say` is the one-line screen reader announcement ("Approved: no delay.").
  // Build 14: an ability that settled the issue stamps its own name in its milestone's colour: Escalate (the others only in a
  // result from before 24.0). Second Look's result stamps APPROVED.
  // ms: the milestone whose colour the ability stamp takes.
  const ABILITY_WORDS = { escalate: 'ESCALATE', reroute: 'REROUTE', 'emergency-locate': 'EMERGENCY LOCATE', rollback: 'ROLLBACK', 'fast-resubmit': 'FAST RESUBMIT' };
  const ABILITY_SAY = { escalate: 'Escalated', reroute: 'Rerouted', 'emergency-locate': 'Emergency Locate', rollback: 'Rolled back', 'fast-resubmit': 'Fast Resubmit' };
  function issueStamp(record) {
    const o = record.outcome;
    let what = (o.consequences || []).join(' ') || 'No delay.';
    if (/^[A-Z][a-z]/.test(what)) what = what.charAt(0).toLowerCase() + what.slice(1); // "No delay." reads "no delay."
    if (o.ability && ABILITY_WORDS[o.ability]) {
      const said = what.replace(/^(rollback|fast resubmit): /, '');
      return { kind: 'ability', ability: o.ability, ms: o.ability === 'escalate' ? 'ce' : record.stage, word: ABILITY_WORDS[o.ability], say: ABILITY_SAY[o.ability] + ': ' + said };
    }
    // Issues v2 (spec 5.3): a covered issue is CLEARED (violet).
    const kind = o.kind === 'covered' ? 'cleared' : o.kind === 'safe' ? 'filed' : o.success ? 'approved' : 'denied';
    const word = { approved: 'APPROVED', denied: 'DENIED', filed: 'FILED', cleared: 'CLEARED' }[kind];
    const again = o.ability === 'second-look' ? 'Second Look, ' + (o.success ? 'approved' : 'denied again')
      : o.first ? o.first.card + ', ' + (o.success ? 'approved' : 'denied again') : null;
    return { kind: kind, word: word, say: again ? again + ': ' + what : word.charAt(0) + word.slice(1).toLowerCase() + ': ' + what };
  }
  return { MINUTES_PER_WORKDAY: MINUTES_PER_WORKDAY, MAX_BUBBLES: MAX_BUBBLES, creditLabel: creditLabel, hitLabel: hitLabel, gainLabel: gainLabel, specialText: specialText, pushCapped: pushCapped, AUTO_MERGE_MS: AUTO_MERGE_MS, mergeAuto: mergeAuto,
    weekLabel: weekLabel, perkTooltip: perkTooltip, nameBreaks: nameBreaks, fitNameBreaks: fitNameBreaks, NAME_BREAKS: NAME_BREAKS, ICON_NAMES: Object.keys(ICONS), icon: icon, tileStatus: tileStatus, jobCells: jobCells, revealText: revealText, LINE_NAMES: LINE_NAMES, NO_PERMIT: NO_PERMIT,
    issueStamp: issueStamp };
});
