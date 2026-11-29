// Idle PM - stats screen contents: human-friendly formatting, inline SVG charts and the six tabs, as HTML strings.
// No DOM, no storage, works under file://. Reads a stats snapshot (stats.js) plus a little game metadata.
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const api = isNode ? factory(require('./engine.js'), require('./stats.js')) : factory(root.IdlePM.engine, root.IdlePM.stats);
  if (isNode) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.statsui = api; }
})(typeof self !== 'undefined' ? self : this, function (E, ST) {
  'use strict';

  const NT = ST.NOT_TRACKED;
  const TABS = [
    { id: 'overview', label: 'Overview' }, { id: 'jobs', label: 'Jobs' }, { id: 'bottlenecks', label: 'Bottlenecks' },
    { id: 'clicking', label: 'Clicking' }, { id: 'issues', label: 'Issues & perks' }, { id: 'time', label: 'Time' }
  ];
  const SOURCE_NAMES = { mouse: 'Mouse clicks', keyboard: 'Keyboard (Space/Enter)', crew: 'Crew Check-In (hover)' };

  // ---------- formatting ----------
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(n) { return Math.round(n).toLocaleString('en-US'); }
  function signed(n) { return n > 0 ? '+' + num(n) : n < 0 ? '−' + num(-n) : '0'; }
  function pct(x) { return Math.round(x * 100) + '%'; }
  function workdays(d) { return d.toFixed(1) + ' workday' + (d.toFixed(1) === '1.0' ? '' : 's'); }
  function duration(sec) {
    const s = Math.max(0, Math.round(sec)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
    return h ? h + ' h ' + m + ' m' + (r ? ' ' + r + ' s' : '') : m ? m + ' m ' + r + ' s' : r + ' s';
  }
  function workTime(minutes) {
    const h = Math.floor(minutes / 60), m = Math.round(minutes - h * 60);
    return (h ? num(h) + ' h ' + m + ' min' : m + ' min') + ' of work (' + workdays(minutes / 600) + ')';
  }
  const ntHtml = '<span class="nt">Not tracked</span>';
  const none = '<span class="nt">None yet</span>';
  function show(v, f) { return v === NT ? ntHtml : v === null || v === undefined ? none : f ? f(v) : esc(v); }
  function family(config, id) { return config.cardFamilies.find(function (f) { return f.id === id; }) || null; }
  function rarityName(r) { return r ? E.RARITY_NAMES[r] || r : 'Scoring card'; }
  function cardName(config, id, r) {
    const f = family(config, id);
    if (!f) return 'Unknown perk';
    return f.name + ' (' + (f.category === 'stage' ? rarityName(r) : 'Scoring card') + ')';
  }
  function stageName(config, id) { const st = config.stages.find(function (s) { return s.id === id; }); return st ? st.name : id; }
  function weekLabel(config, w) {
    const i = Math.min(config.months.length - 1, Math.floor((w - 1) / config.weeksPerMonth));
    return config.months[i].name + ' Week ' + (((w - 1) % config.weeksPerMonth) + 1);
  }
  function statusLabel(s) { return s === 'finished' ? 'Finished' : s === 'abandoned' ? 'Abandoned' : 'In progress'; }
  function rows(list) {
    return '<table class="st-table"><tbody>' + list.map(function (r) { return '<tr><th scope="row">' + esc(r[0]) + '</th><td>' + r[1] + '</td></tr>'; }).join('') + '</tbody></table>';
  }
  // Axis maximum: a rounded value just above the largest value shown (at most about a fifth above it), never a power of ten
  // far above the data. 6,238 -> 6,500; 53,900 -> 55,000; 143 -> 160; 0.86 -> 0.9.
  function axisMax(v) {
    if (!(v > 0)) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(v))), unit = v / p >= 3 ? p / 2 : p / 5;
    return Math.round(Math.ceil(v / unit - 1e-9) * unit * 1e6) / 1e6;
  }
  function svgOpen(cls, w, h, summary, max, role) {
    return '<svg class="chart ' + cls + '" viewBox="0 0 ' + w + ' ' + h + '" role="' + (role || 'img') + '" aria-label="' + esc(summary) + '" data-axis-max="' + max + '">' +
      (role === 'group' ? '' : '<title>' + esc(summary) + '</title>');
  }

  // Which months were met, for the check marks: each closed month's own recorded result (the flags "Months met" counts).
  // A snapshot saved before the flags were added asks the engine's own rule (E.monthMet) with that month's numbers.
  // Months not closed yet are null (never marked).
  function monthsMetFlags(d) {
    return d.base.map(function (b, i) {
      if (i >= d.monthsClosed) return null;
      if (Array.isArray(d.met) && typeof d.met[i] === 'boolean') return d.met[i];
      return typeof d.credit[i] === 'number' ? E.monthMet(d.credit[i], b) : null;
    });
  }

  // ---------- charts (inline SVG; values and axes labelled, shapes, fills and dashes rather than colour alone) ----------
  // Monthly chart: two bars per month, raw passings (solid) and goal credit (hatched), with the month's base goal as a dashed
  // mark across both. The raw number is written above each month; a check under the month name marks a met month.
  // Every month is focusable and has a tooltip (data-tip, shown by ui.js) with its exact raw, goal credit and base goal.
  function monthlyChart(snap, config) {
    const d = snap.delivery, raw = d.raw, credit = d.credit, base = d.base, met = monthsMetFlags(d);
    const full = config.months.map(function (m) { return m.name; }), names = full.map(function (n) { return n.slice(0, 3); });
    const W = 660, H = 236, L = 46, R = 8, T = 22, B = 40, pw = W - L - R, ph = H - T - B, slot = pw / names.length, bw = slot * 0.34, gap = 2;
    const shown = base.concat(raw.filter(function (x) { return x !== null; }), credit.filter(function (x) { return x !== null; }));
    const max = axisMax(Math.max.apply(null, shown));
    const y = function (v) { return T + ph - Math.max(0, v) / max * ph; };
    const metCount = met.filter(function (x) { return x === true; }).length;
    const say = function (i) {
      return full[i] + ': ' + num(raw[i]) + ' raw passings, ' + num(credit[i]) + ' goal credit, base goal ' + num(base[i]) +
        (met[i] === true ? ', met' : met[i] === false ? ', not met' : ', in progress');
    };
    const played = raw.map(function (v, i) { return v === null ? null : say(i); }).filter(Boolean);
    let s = svgOpen('ch-monthly', W, H, 'Raw passings and goal credit by month against each month\'s base goal. ' +
      (played.length ? metCount + ' of ' + d.monthsClosed + ' closed months met. ' + played.join('; ') + '.' : 'No month played yet.'), max, 'group');
    s += '<defs><pattern id="ch-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
      '<rect width="5" height="5" fill="#dfe5fb"/><line x1="0" y1="0" x2="0" y2="5" stroke="#3a5bd9" stroke-width="2"/></pattern></defs>';
    [0, max / 2, max].forEach(function (v) {
      s += '<line class="ch-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="ch-axis" x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + num(v) + '</text>';
    });
    names.forEach(function (n, i) {
      const x0 = L + i * slot + (slot - 2 * bw - gap) / 2, x1 = x0 + bw + gap, cx = L + (i + 0.5) * slot;
      if (raw[i] !== null) {
        const tip = ['Raw passings: ' + num(raw[i]), 'Goal credit: ' + num(credit[i]), 'Base goal: ' + num(base[i]),
          met[i] === true ? 'Month met' : met[i] === false ? 'Month not met' : 'Month in progress'].join('|');
        s += '<g class="ch-month" data-month="' + i + '" tabindex="0" role="img" aria-label="' + esc(say(i)) + '" data-tip-title="' + esc(full[i]) + '" data-tip="' + esc(tip) + '">' +
          '<rect class="ch-hit" x="' + (L + i * slot).toFixed(1) + '" y="' + T + '" width="' + slot.toFixed(1) + '" height="' + (ph + 30) + '"/>' +
          '<rect class="ch-bar" data-month="' + i + '" x="' + x0.toFixed(1) + '" y="' + y(raw[i]).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + (T + ph - y(raw[i])).toFixed(1) + '"/>' +
          '<rect class="ch-credit" data-month="' + i + '" x="' + x1.toFixed(1) + '" y="' + y(credit[i]).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + (T + ph - y(credit[i])).toFixed(1) + '"/>' +
          '<text class="ch-val" x="' + cx.toFixed(1) + '" y="' + (Math.min(y(raw[i]), y(credit[i]), y(base[i])) - 4).toFixed(1) + '" text-anchor="middle">' + num(raw[i]) + '</text></g>';
      }
      s += '<line class="ch-goal" data-month="' + i + '" x1="' + (x0 - 3).toFixed(1) + '" x2="' + (x1 + bw + 3).toFixed(1) + '" y1="' + y(base[i]).toFixed(1) + '" y2="' + y(base[i]).toFixed(1) + '"/>';
      s += '<text class="ch-axis" x="' + cx.toFixed(1) + '" y="' + (H - 24) + '" text-anchor="middle">' + n + '</text>';
      if (met[i] === true) s += '<text class="ch-met" data-month="' + i + '" x="' + cx.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">✓</text>';
    });
    return '<p class="ch-legend"><span class="key-bar"></span>Raw passings (number above each month) <span class="key-credit"></span>Goal credit ' +
      '<span class="key-goal"></span>Base goal <b class="key-met">✓</b> Month met (goal credit reached the base goal, as in Months met). ' +
      'Hover or focus a month for exact values.</p>' + s + '</svg>';
  }
  // Cumulative raw passings (solid line, round points) against the cumulative yearly plan (dashed line, square points).
  function cumulativeChart(snap, config) {
    const raw = snap.delivery.raw, base = snap.delivery.base, names = config.months.map(function (m) { return m.name.slice(0, 3); });
    let acc = 0;
    const plan = base.map(function (b) { acc += b; return acc; });
    acc = 0;
    const cum = [];
    raw.forEach(function (v) { if (v !== null) { acc += v; cum.push(acc); } });
    const W = 660, H = 220, L = 52, R = 96, T = 14, B = 30, pw = W - L - R, ph = H - T - B, step = pw / (names.length - 1);
    const max = axisMax(Math.max(plan[plan.length - 1], cum.length ? cum[cum.length - 1] : 0));
    const x = function (i) { return L + i * step; }, y = function (v) { return T + ph - v / max * ph; };
    const last = cum.length ? cum[cum.length - 1] : 0, planAt = cum.length ? plan[cum.length - 1] : 0;
    let s = svgOpen('ch-cumulative', W, H, 'Cumulative raw passings against the yearly plan. ' + (cum.length ? 'After ' + cum.length + ' month(s): ' + num(last) +
      ' delivered against a plan of ' + num(planAt) + '. Full-year plan ' + num(plan[plan.length - 1]) + '.' : 'No month played yet.'), max);
    [0, max / 2, max].forEach(function (v) {
      s += '<line class="ch-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="ch-axis" x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + num(v) + '</text>';
    });
    names.forEach(function (n, i) { s += '<text class="ch-axis" x="' + x(i).toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle">' + n + '</text>'; });
    s += '<polyline class="ch-plan" points="' + plan.map(function (v, i) { return x(i).toFixed(1) + ',' + y(v).toFixed(1); }).join(' ') + '"/>';
    plan.forEach(function (v, i) { s += '<rect class="pt-plan" x="' + (x(i) - 3).toFixed(1) + '" y="' + (y(v) - 3).toFixed(1) + '" width="6" height="6"/>'; });
    if (cum.length) {
      s += '<polyline class="ch-raw" points="' + cum.map(function (v, i) { return x(i).toFixed(1) + ',' + y(v).toFixed(1); }).join(' ') + '"/>';
      cum.forEach(function (v, i) { s += '<circle class="pt-raw" cx="' + x(i).toFixed(1) + '" cy="' + y(v).toFixed(1) + '" r="3.5"/>'; });
    }
    // End labels: the year-so-far total and the full-year plan. When both end in December and sit close together, they are
    // pushed apart (higher value above) so neither covers the other.
    let ry = y(last) + 4, py = y(plan[plan.length - 1]) + 4;
    if (cum.length === plan.length && Math.abs(ry - py) < 13) {
      const mid = (ry + py) / 2, up = mid - 6.5, down = mid + 6.5;
      if (last >= plan[plan.length - 1]) { ry = up; py = down; } else { ry = down; py = up; }
    }
    if (cum.length) s += '<text class="ch-val" x="' + (x(cum.length - 1) + 8).toFixed(1) + '" y="' + ry.toFixed(1) + '">' + num(last) + '</text>';
    s += '<text class="ch-val" x="' + (x(plan.length - 1) + 8).toFixed(1) + '" y="' + py.toFixed(1) + '">plan ' + num(plan[plan.length - 1]) + '</text>';
    return '<p class="ch-legend"><span class="key-raw"></span>Raw passings so far (solid line, round points) <span class="key-plan"></span>Yearly plan (dashed line, square points)</p>' + s + '</svg>';
  }
  // Stage utilization: one horizontal bar per milestone, with the percentage written next to it.
  function utilizationChart(snap, config) {
    const ids = config.stages.map(function (s) { return s.id; }).filter(function (id) { return snap.stages[id]; });
    const W = 660, rowH = 30, L = 170, R = 60, T = 6, H = T + ids.length * rowH + 22, pw = W - L - R;
    // A share of slot time: the scale is 0-100%, widened (to a rounded value just above) only if a milestone went over 100%.
    const top = Math.max.apply(null, [1].concat(ids.map(function (id) { return snap.stages[id].util || 0; })));
    const max = top > 1 ? axisMax(top) : 1;
    const parts = ids.map(function (id) { const u = snap.stages[id].util; return stageName(config, id) + ' ' + (u === null ? 'no time yet' : pct(u)); });
    let s = svgOpen('ch-util', W, H, 'Share of slot time in use per milestone: ' + parts.join('; ') + '.', max);
    ids.forEach(function (id, i) {
      const u = snap.stages[id].util, yy = T + i * rowH;
      s += '<text class="ch-axis" x="' + (L - 8) + '" y="' + (yy + 19) + '" text-anchor="end">' + esc(stageName(config, id)) + '</text>';
      s += '<rect class="ch-track" x="' + L + '" y="' + (yy + 6) + '" width="' + pw + '" height="18"/>';
      if (u !== null) s += '<rect class="ch-hbar" data-stage="' + esc(id) + '" x="' + L + '" y="' + (yy + 6) + '" width="' + (u / max * pw).toFixed(1) + '" height="18"/>';
      s += '<text class="ch-val" x="' + (L + pw + 6) + '" y="' + (yy + 19) + '">' + (u === null ? '—' : pct(u)) + '</text>';
    });
    [0, max / 2, max].forEach(function (v) { s += '<text class="ch-axis" x="' + (L + v / max * pw) + '" y="' + (H - 4) + '" text-anchor="middle">' + pct(v) + '</text>'; });
    return s + '</svg>';
  }
  // Follow Ups per week: 48 small bars; the busiest week is labelled.
  function clickStrip(snap, config) {
    const pw = snap.clicks.perWeek, n = pw.length, W = 660, H = 120, L = 40, R = 8, T = 16, B = 22, plotW = W - L - R, ph = H - T - B, slot = plotW / n;
    const max = Math.max(1, Math.ceil(axisMax(Math.max.apply(null, pw.concat([1])))));
    const bw = snap.clicks.busiestWeek;
    let s = svgOpen('ch-weeks', W, H, 'Follow Ups per week over ' + n + ' weeks. ' + (bw ? 'Busiest: ' + weekLabel(config, bw.week) + ' with ' + num(bw.count) + '.' : 'No Follow Ups yet.'), max);
    s += '<text class="ch-axis" x="' + (L - 6) + '" y="' + (T + 4) + '" text-anchor="end">' + num(max) + '</text><text class="ch-axis" x="' + (L - 6) + '" y="' + (T + ph + 4) + '" text-anchor="end">0</text>';
    s += '<line class="ch-grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + (T + ph) + '" y2="' + (T + ph) + '"/>';
    pw.forEach(function (v, i) {
      const h = v / max * ph;
      s += '<rect class="ch-week' + (bw && bw.week === i + 1 ? ' busiest' : '') + '" data-week="' + (i + 1) + '" x="' + (L + i * slot + 1).toFixed(1) + '" y="' + (T + ph - h).toFixed(1) + '" width="' + Math.max(1, slot - 2).toFixed(1) + '" height="' + h.toFixed(1) + '"/>';
    });
    for (let m = 0; m < n / config.weeksPerMonth; m++) s += '<text class="ch-axis" x="' + (L + m * config.weeksPerMonth * slot + 2).toFixed(1) + '" y="' + (H - 6) + '">' + config.months[m].name.slice(0, 3) + '</text>';
    if (bw) s += '<text class="ch-val" x="' + Math.min(W - R - 60, L + (bw.week - 0.5) * slot).toFixed(1) + '" y="' + (T - 4) + '" text-anchor="middle">▼ ' + num(bw.count) + '</text>';
    return '<p class="ch-legend"><span class="key-bar"></span>Follow Ups in a week <span class="key-busiest"></span>▼ Busiest week (darker bar, count above it)</p>' + s + '</svg>';
  }

  // ---------- tabs ----------
  // meta: { status, seed, seedSource, build, custom, customOptions, progressLabel }
  function overview(snap, meta, config) {
    const d = snap.delivery;
    const credit = d.credit.reduce(function (n, x) { return n + (x || 0); }, 0);
    const result = d.yearFinal ? (d.yearRaw >= d.yearTarget ? '<b class="result met">ANNUAL GOAL MET</b>' : '<b class="result missed">MISSED by ' + num(d.yearTarget - d.yearRaw) + '</b>')
      : '<span class="meta">' + num(Math.max(0, d.yearTarget - d.yearRaw)) + ' still to go</span>';
    const closed = d.raw.map(function (v, i) { return i < d.monthsClosed ? { i: i, v: v, r: v / d.base[i] } : null; }).filter(Boolean);
    const bestM = closed.slice().sort(function (a, b) { return b.r - a.r || a.i - b.i; })[0], worstM = closed.slice().sort(function (a, b) { return a.r - b.r || a.i - b.i; })[0];
    const mtxt = function (m) { return m ? esc(config.months[m.i].name) + ': ' + num(m.v) + ' raw (' + pct(m.r) + ' of its goal)' : none; };
    return rows([
      ['Status', esc(statusLabel(meta.status)) + (meta.progressLabel ? ' <span class="meta">&middot; ' + esc(meta.progressLabel) + '</span>' : '')],
      ['Seed', esc(String(meta.seed)) + ' <span class="meta">(' + esc(meta.seedSource === 'chosen' ? 'chosen' : meta.seedSource === 'url' ? 'from the address bar' : 'random') + ')</span>'],
      ['Build', esc(meta.build || 'unknown')],
      ['Settings', meta.custom ? '<b>Custom settings</b>: ' + esc(meta.customOptions.join(', ')) : 'Standard'],
      ['Raw passings', num(d.yearRaw) + ' of ' + num(d.yearTarget) + ' ' + result],
      ['Goal credit', num(credit)],
      ['Months met', num(d.monthsMet) + ' of ' + num(d.monthsClosed) + ' closed'],
      [d.yearFinal ? 'Year-end balance' : 'Balance against the full year', signed(d.yearBalance) + (d.yearFinal ? '' : ' <span class="meta">(year not finished)</span>')],
      ['Best month', mtxt(bestM)], ['Worst month', mtxt(worstM)]
    ]) + '<h3>Raw passings and goal credit by month</h3>' + monthlyChart(snap, config) + '<h3>Year to date against the plan</h3>' + cumulativeChart(snap, config);
  }
  function jobs(snap, meta, config) {
    const j = snap.jobs, r = j.received, c = j.cycleDays;
    const cyc = function (x) { return x ? workdays(x.days) + ' (' + esc(x.id) + ')' : none; };
    return rows([
      ['Jobs received', num(r.regular + r.reserve + r.starter) + ' <span class="meta">(' + num(r.regular) + ' regular, ' + num(r.reserve) + ' reserve intake, ' + num(r.starter) + ' starter)</span>'],
      ['Completed', num(j.completed)],
      [snap.delivery.yearFinal ? 'Unfinished at year end' : 'Unfinished now', num(j.unfinished)],
      ['Housings activated', num(j.housingsActivated)],
      ['Average housings per Job', j.avgHousings === null ? none : j.avgHousings.toFixed(1)],
      ['Biggest Job delivered', j.biggest ? esc(j.biggest.id) + ', ' + num(j.biggest.passings) + ' passings' : none],
      ['Arrival to activation, average', c.avg === null ? none : workdays(c.avg)],
      ['Fastest Job', cyc(c.fastest)], ['Slowest Job', cyc(c.slowest)],
      ['Needed permits', j.permitShare === null ? none : pct(j.permitShare) + ' <span class="meta">of ' + num(j.permitKnown) + ' Jobs reviewed</span>'],
      ['Scope mix (housings)', num(j.scope.fiber) + ' fiber, ' + num(j.scope.coax) + ' coax, ' + num(j.scope.pedestal) + ' pedestal, ' + num(j.scope.basic) + ' basic field work only']
    ]);
  }
  function busiest(snap, config) {
    if (snap.stages === NT) return null;
    let top = null;
    config.stages.forEach(function (st) { const g = snap.stages[st.id]; if (g && g.util !== null && (!top || g.util > top.util)) top = { id: st.id, util: g.util }; });
    return top;
  }
  function bottlenecks(snap, meta, config) {
    if (snap.stages === NT) return '<p>' + ntHtml + ': this game started before Build 10, so slot use and queues were not counted.</p>';
    const top = busiest(snap, config);
    return (top ? '<p class="callout">Busiest milestone: <b>' + esc(stageName(config, top.id)) + '</b>, with ' + pct(top.util) + ' of its slot time in use.</p>' : '') +
      '<h3>Slot time in use</h3>' + utilizationChart(snap, config) + '<h3>Average queue</h3>' +
      rows(config.stages.filter(function (st) { return snap.stages[st.id]; }).map(function (st) {
        const q = snap.stages[st.id].avgQueue;
        return [st.name, q === null ? none : q.toFixed(1) + ' ' + (st.level === 'job' ? 'Jobs' : 'housings') + ' waiting on average'];
      }));
  }
  function clicking(snap, meta, config) {
    if (snap.clicks === NT) return '<p>' + ntHtml + ': this game started before Build 10, so Follow Ups were not counted.</p>';
    const c = snap.clicks;
    return rows(ST.SOURCES.map(function (k) { return [SOURCE_NAMES[k], num(c[k])]; }).concat([
      ['All Follow Ups', '<b>' + num(c.total) + '</b>'],
      ['Work credited by Follow Ups', workTime(c.workMinutes)],
      ['Busiest week', c.busiestWeek ? esc(weekLabel(config, c.busiestWeek.week)) + ', ' + num(c.busiestWeek.count) + ' Follow Ups' : none],
      ['Most in one second', num(c.peakPerSecond)]
    ])) + '<h3>Follow Ups per week</h3>' + clickStrip(snap, config);
  }
  function perkLine(config, p) {
    const when = p.a === 'opening' ? 'Before January' : esc(weekLabel(config, p.w)) + ' report';
    const card = function () { return '<b>' + esc(cardName(config, p.f, p.r)) + '</b>'; };
    const what = p.a === 'opening' ? 'Opening pick: ' + card()
      : p.a === 'take' ? 'Took ' + card()
        : p.a === 'replace' ? 'Took ' + card() + ', replacing ' + esc(cardName(config, p.x, p.xr))
          : p.a === 'upgrade' ? 'Upgraded <b>' + esc((family(config, p.f) || { name: 'Unknown perk' }).name) + '</b> from ' + esc(rarityName(p.from)) + ' to ' + esc(rarityName(p.r))
            : p.a === 'skip' ? 'Skipped the draft' : p.a === 'reroll' ? 'Rerolled the offers (1 token)' : esc(p.a);
    return '<li><span class="when">' + when + '</span> ' + what + '</li>';
  }
  function issuesPerks(snap, meta, config) {
    const i = snap.issues, p = snap.perks;
    return rows([
      ['Issues', num(i.count)], ['Safe choices', num(i.safe)], ['Risky choices', num(i.risky) + ' <span class="meta">(' + num(i.riskyBetter) + ' paid off, ' + num(i.riskyWorse) + ' went worse)</span>'],
      ['Tokens earned / spent', num(p.tokensEarned) + ' earned, ' + num(p.tokensSpent) + ' spent'],
      ['One-shot cards used', num(p.oneShotsUsed)],
      ['Scoring-card bonus credit', signed(snap.delivery.scoringCardBonus) + (snap.delivery.milestoneBonus ? ' <span class="meta">(plus ' + num(snap.delivery.milestoneBonus) + ' milestone credit from perks)</span>' : '')],
      ['Final loadout', p.loadout.length ? p.loadout.map(function (c) { return esc(cardName(config, c.f, c.r)); }).join('<br>') : none]
    ]) + '<h3>Perk timeline</h3>' + (p.log === NT ? '<p>' + ntHtml + '</p>' : p.log.length ? '<ol class="timeline">' + p.log.map(function (x) { return perkLine(config, x); }).join('') + '</ol>' : '<p>' + none + '</p>');
  }
  function time(snap, meta, config) {
    const t = snap.time;
    // Slowest to fastest (1x, 1.5x, 3x, 5x). Object.keys alone would list 1, 3, 5 before 1.5 (integer-like keys come first).
    const speeds = t.runSecBySpeed === NT ? null : Object.keys(t.runSecBySpeed).sort(function (a, b) { return Number(a) - Number(b); });
    const total = speeds ? speeds.reduce(function (n, k) { return n + t.runSecBySpeed[k]; }, 0) : null;
    return rows([['Time played (game open and visible)', show(t.visibleSec, duration)], ['Clock running, all speeds', speeds ? duration(total) : ntHtml]]
      .concat(speeds ? speeds.map(function (k) { return ['At ' + k + '×', duration(t.runSecBySpeed[k])]; }) : [])
      .concat([['Manual pauses', show(t.pauses, num)]])) +
      '<p class="meta">Running time counts only while the week clock runs (not while paused, at an issue, in a report or with this screen open), for the whole game so far.</p>';
  }
  const RENDER = { overview: overview, jobs: jobs, bottlenecks: bottlenecks, clicking: clicking, issues: issuesPerks, time: time };
  function tabHtml(tab, snap, meta, config) { return (RENDER[tab] || overview)(snap, meta, config); }

  // ---------- records (history screen) ----------
  function recordValue(r) {
    if (r.value === null) return none;
    if (r.key === 'fastestJob') return workdays(r.value) + ' (' + esc(r.detail) + ')';
    if (r.key === 'biggestJob') return num(r.value) + ' passings (' + esc(r.detail) + ')';
    if (r.key === 'winStreak') return num(r.value) + (r.value === 1 ? ' win' : ' wins');
    return num(r.value);
  }

  // ---------- "Stats so far" pause ----------
  // Opening the screen stops a running week like Pause does (so no time runs while it is open), but it is not a manual
  // pause: the caller does not count it. Closing resumes only if opening paused it, and never during an issue or report.
  function openPause(Eng, state, nowMs) {
    if (state.phase !== 'running' || state.paused || state.issue) return { autoPaused: false };
    const r = Eng.pause(state, nowMs);
    return { autoPaused: !!r.ok };
  }
  function closeResume(Eng, state, nowMs, token) {
    if (!token || !token.autoPaused || state.phase !== 'running' || !state.paused || state.issue) return false;
    return Eng.resume(state, nowMs).ok;
  }

  return { TABS: TABS, NOT_TRACKED: NT, esc: esc, num: num, signed: signed, pct: pct, workdays: workdays, duration: duration, workTime: workTime,
    show: show, rarityName: rarityName, cardName: cardName, stageName: stageName, weekLabel: weekLabel, statusLabel: statusLabel,
    axisMax: axisMax, monthsMetFlags: monthsMetFlags, monthlyChart: monthlyChart, cumulativeChart: cumulativeChart, utilizationChart: utilizationChart, clickStrip: clickStrip,
    tabHtml: tabHtml, busiest: busiest, recordValue: recordValue, openPause: openPause, closeResume: closeResume };
});
