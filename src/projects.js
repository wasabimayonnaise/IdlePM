// Idle PM - Project lengths (release 25.0; design/projects-and-pms.md, section 1). No DOM. The length never reaches the engine:
// the rules, goals, growth and random streams are the same for every length.
// A run (save.js) has length: 1, 3, 5, or 0 for Endless, the same in every year of the Project; and kept: true once a completed
// Project was kept going as Endless (it stays completed). A run from before 25.0 is Endless.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.projects = api; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ENDLESS = 0;
  // tier: the card's colours (the perk cards' rarities); tilt: its lean on a phone.
  const LENGTHS = [
    { years: 1, name: '1 year', level: 'Easy', text: 'Pass one year to complete the Project.', tier: 'C', tilt: -1.2 },
    { years: 3, name: '3 years', level: 'Medium', text: 'Pass three years in a row. One missed year ends it.', tier: 'B', tilt: 0.7 },
    { years: 5, name: '5 years', level: 'Hard', text: 'Pass five years in a row. One missed year ends it.', tier: 'A', tilt: -0.6 },
    { years: ENDLESS, name: 'Endless', level: 'No finish', text: 'See how many years you last.', tier: 'S', tilt: 1.1 }
  ];
  const isLength = function (n) { return LENGTHS.some(function (l) { return l.years === n; }); };
  // The length still to be played: Endless once the Project was kept going.
  function goal(run) { return !run || run.kept || !isLength(run.length) ? ENDLESS : run.length; }
  // "3-year Project", "Endless Project".
  function label(length) { return isLength(length) && length ? length + '-year Project' : 'Endless Project'; }
  function runLabel(run) { return label(goal(run)); }
  // For Stats and History: a kept-on Project says what it completed. spoiled: it had already ended with a missed year (record.js).
  function fullLabel(run, spoiled) { return runLabel(run) + (run && run.kept && run.length ? ', kept going after ' + (spoiled ? '' : 'completing ') + years(run.length) : ''); }
  function years(n) { return n + (n === 1 ? ' year' : ' years'); }
  // How a year that is over leaves its Project: 'complete' (its last year passed), 'passed' or 'missed'.
  function outcome(run, year, won) { const n = goal(run); return !won ? 'missed' : n && year >= n ? 'complete' : 'passed'; }

  // ---------- the years on the milestone line (the length cards and the year results) ----------
  // o: w, h (viewBox), r (a station's radius), done (years passed), lost (the missed year), open (the finish does not count: no gold). Endless shows four stations and
  // runs off the edge; later on, the latest ones: the next year last, or the missed one.
  function route(length, o) {
    o = o || {};
    const W = o.w || 220, H = o.h || 104, R = o.r || 13, y = H / 2, done = o.done || 0, stations = length || 4;
    const from = length ? 0 : Math.max(0, o.lost ? o.lost - 4 : done - 3);
    const x0 = R + 14, xGoal = W - R - 12, slots = length ? length : stations, gap = (xGoal - x0) / slots, f = function (n) { return Math.round(n * 10) / 10; };
    const at = function (i) { return f(x0 + gap * i); }, end = length ? f(xGoal) : W;
    let s = '<path class="ry-band" d="M' + f(x0) + ' ' + y + 'H' + end + '" stroke-width="' + f(R * 0.9) + '"/><path class="ry-line" d="M' + f(x0) + ' ' + y + 'H' + end + '"/>';
    for (let i = 0; i < stations; i++) {
      const n = from + i + 1, c = n === o.lost ? 'missed' : n <= done ? 'passed' : 'open';
      s += '<g class="ry-stop ' + c + '" data-year="' + n + '"><circle class="ry-pencil" cx="' + at(i) + '" cy="' + y + '" r="' + (R + 3.5) + '"/><circle class="ry-dot" cx="' + at(i) + '" cy="' + y + '" r="' + (R - 1.5) + '"/>' +
        '<text x="' + at(i) + '" y="' + y + '" dy=".36em" font-size="' + (n > 99 ? f(R * 0.75) : R) + '">' + n + '</text></g>';
    }
    if (length) {
      const won = done >= length && !o.open;
      s += '<g class="ry-goal' + (won ? ' won' : '') + '" data-goal="1"><circle class="ry-ring" cx="' + f(xGoal) + '" cy="' + y + '" r="' + (R - 1) + '"/><circle class="ry-eye" cx="' + f(xGoal) + '" cy="' + y + '" r="' + f(R * 0.42) + '"/></g>';
    }
    return '<svg class="art years" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true" focusable="false">' + s + '</svg>';
  }

  return { ENDLESS: ENDLESS, LENGTHS: LENGTHS, isLength: isLength, goal: goal, label: label, runLabel: runLabel, fullLabel: fullLabel, years: years, outcome: outcome, route: route };
});
