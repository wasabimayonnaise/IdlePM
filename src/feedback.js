// Idle PM - presentation helpers for Follow Up bubbles and perk tooltips.
// Pure functions: no DOM, no game-state changes, no use of the seeded game RNG streams.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.feedback = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // A simulated workday is 10 work hours: a click at 1x (0.004 workdays) is 2.4 work minutes, at 5x 12 (see config followUp).
  const MINUTES_PER_WORKDAY = 600;
  const MAX_BUBBLES = 12;
  const MINUS = '−'; // real minus sign, not a hyphen

  // Bubble text for the work a Follow Up actually credited, shown as time taken off the task.
  // Returns null when nothing was credited (no bubble).
  function creditLabel(workDays) {
    if (!(workDays > 0)) return null;
    // Under 10 minutes one decimal (2.4, 3.6, 7.2 at 1x, 1.5x, 3x), from 10 up whole minutes (12 at 5x).
    const minutes = workDays * MINUTES_PER_WORKDAY;
    if (minutes < 0.05) return MINUS + '<0.1 min';
    if (minutes < 9.95) return MINUS + String(Math.round(minutes * 10) / 10) + ' min';
    return MINUS + Math.round(minutes) + ' min';
  }

  // Adds an item to a list of live bubbles and returns the oldest ones that must be removed
  // so that at most `max` stay on screen.
  // Automatic clicks' time-off numbers (15.1): a landing on a Job whose number was first shown at most windowMs ago adds to
  // that number (one bigger number instead of a stack); older entries drop out. list: [{ jobId, at, workDays, ... }] (kept
  // by the page). Returns { entry, merged }.
  const AUTO_MERGE_MS = 300;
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

  // Tooltip contents for a perk chip. Text comes from engine.describeCard, the same source the draft cards use.
  // slot: 'permanent' (equipped), 'active' (one-shot in this week), 'next' (one-shot waiting for its week),
  // 'used' (shown in a report for the settled week `usedWeek`).
  function perkTooltip(engine, state, card, slot, usedWeek) {
    const d = engine.describeCard(state, card);
    const tip = { name: d.name, rarity: d.rarity ? d.rarityName : 'Scoring card', stage: d.stage, effect: d.effect,
      trigger: d.trigger, duration: d.duration, expires: null };
    if (d.duration !== 'Permanent perk') {
      const cfg = state.config;
      if (slot === 'next') {
        const week = state.phase === 'ready' ? state.week : state.week + 1;
        tip.expires = 'One-shot for ' + weekLabel(cfg, week) + ' only; expires when that week ends.';
      } else if (slot === 'used') {
        tip.expires = 'One-shot used in ' + weekLabel(cfg, usedWeek) + '; expired when that week ended.';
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

  // The one status shown on a Job tile, by priority (the rest goes in the tile's tooltip):
  // an open issue on this Job, housings still waiting in the queue (waiting = { count, pos }), scope still pending, the
  // revealed field work, no permit needed, reserve intake. Returns { text, kind } or null. (Automatic clicks show on the
  // column's stopwatch, not on each tile: 15.1.)
  function tileStatus(job, hasIssue, waiting) {
    if (hasIssue) return { text: 'Issue', kind: 'alert' };
    if (waiting && waiting.count) return { text: waiting.count + (waiting.count === 1 ? ' housing' : ' housings') + ' waiting · queue #' + waiting.pos, kind: 'wait' };
    if (job.scoped && !job.scopeRevealed) return { text: 'Scope pending', kind: 'scope' };
    if (job.complexity) return { text: job.complexity, kind: 'plain' };
    if (job.permitRequired === false) return { text: 'No permit', kind: 'plain' };
    if (job.reserveIntake) return { text: 'Reserve intake', kind: 'plain' };
    return null;
  }

  // The stamp on an issue's result (release 13.1), from the resolved issue (state.lastIssueResult): Risky win APPROVED,
  // Risky loss DENIED, Safe FILED; `say` is the one-line screen reader announcement ("Approved: no delay.").
  // Build 14: an ability that settled the issue stamps its own name in its milestone's colour (Escalate, Reroute, Emergency
  // Locate on the third card; Rollback and Fast Resubmit on a held loss). Second Look stamps the new roll as usual.
  // ms: the milestone whose colour the ability stamp takes.
  const ABILITY_WORDS = { escalate: 'ESCALATE', reroute: 'REROUTE', 'emergency-locate': 'EMERGENCY LOCATE', rollback: 'ROLLBACK', 'fast-resubmit': 'FAST RESUBMIT' };
  const ABILITY_SAY = { escalate: 'Escalated', reroute: 'Rerouted', 'emergency-locate': 'Emergency Locate', rollback: 'Rolled back', 'fast-resubmit': 'Fast Resubmit' };
  function issueStamp(record) {
    const o = record.outcome;
    let what = (o.consequences || []).join(' ') || 'No delay.';
    if (/^[A-Z][a-z]/.test(what)) what = what.charAt(0).toLowerCase() + what.slice(1); // "No delay." reads "no delay."
    if (o.ability && ABILITY_WORDS[o.ability]) {
      const said = what.replace(/^(rollback|fast resubmit): /, '');
      return { kind: 'ability', ability: o.ability, ms: record.stage, word: ABILITY_WORDS[o.ability], say: ABILITY_SAY[o.ability] + ': ' + said };
    }
    const kind = o.kind === 'safe' ? 'filed' : o.success ? 'approved' : 'denied';
    const word = { approved: 'APPROVED', denied: 'DENIED', filed: 'FILED' }[kind];
    const again = o.ability === 'second-look' ? 'Second Look, ' + (o.success ? 'approved' : 'denied again') : null;
    return { kind: kind, word: word, say: again ? again + ': ' + what : word.charAt(0) + word.slice(1).toLowerCase() + ': ' + what };
  }
  return { MINUTES_PER_WORKDAY: MINUTES_PER_WORKDAY, MAX_BUBBLES: MAX_BUBBLES, creditLabel: creditLabel, pushCapped: pushCapped, AUTO_MERGE_MS: AUTO_MERGE_MS, mergeAuto: mergeAuto,
    weekLabel: weekLabel, perkTooltip: perkTooltip, ICON_NAMES: Object.keys(ICONS), icon: icon, tileStatus: tileStatus,
    issueStamp: issueStamp };
});
