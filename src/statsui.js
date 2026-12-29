// Idle PM - stats screen contents: human-friendly formatting, inline SVG charts and the six tabs, as HTML strings.
// No DOM, no storage, works under file://. Reads a stats snapshot (stats.js) plus a little game metadata.
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const api = isNode ? factory(require('./engine.js'), require('./stats.js'), require('./pms.js')) : factory(root.IdlePM.engine, root.IdlePM.stats, root.IdlePM.pms);
  if (isNode) module.exports = api;
  else { root.IdlePM = root.IdlePM || {}; root.IdlePM.statsui = api; }
})(typeof self !== 'undefined' ? self : this, function (E, ST, PMS) {
  'use strict';
  // Charts are drawn 820 wide: the popup frame's body width (880 minus its padding), so they fill it at 1:1 on desktop.
  const CHART_W = 820;

  const NT = ST.NOT_TRACKED;
  const TABS = [
    { id: 'overview', label: 'Overview' }, { id: 'jobs', label: 'Jobs' }, { id: 'bottlenecks', label: 'Bottlenecks' },
    { id: 'clicking', label: 'Clicking' }, { id: 'issues', label: 'Issues & perks' }, { id: 'time', label: 'Time' }
  ];
  const SOURCE_NAMES = { mouse: 'Mouse clicks', keyboard: 'Keyboard (Space/Enter)', held: 'Held clicks (Steady Hand)', crew: 'Automatic (Crew Check-In, auto-clickers)' };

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
  function family(config, id) { return config.cardFamilies.find(function (f) { return f.id === id; }) || PMS.card(id) || null; }
  function rarityName(r) { return r ? E.RARITY_NAMES[r] || r : 'Scoring card'; }
  function cardName(config, id, r) {
    const f = family(config, id);
    if (!f) return 'Unknown perk';
    return f.name + ' (' + ((f.kind ? f.kind !== 'fiscal' : f.category === 'stage') ? rarityName(r) : 'Scoring card') + ')';
  }
  function stageName(config, id) { const st = config.stages.find(function (s) { return s.id === id; }); return st ? st.name : id; }
  function weekLabel(config, w) {
    const i = Math.min(config.months.length - 1, Math.floor((w - 1) / config.weeksPerMonth));
    return config.months[i].name + ' Week ' + (((w - 1) % config.weeksPerMonth) + 1);
  }
  function statusLabel(s) { return s === 'finished' ? 'Finished' : s === 'abandoned' ? 'Abandoned' : 'In progress'; }
  function rows(list) {
    return '<div class="tbl"><table class="st-table"><tbody>' + list.filter(Boolean).map(function (r) { return '<tr><th scope="row">' + esc(r[0]) + '</th><td>' + r[1] + '</td></tr>'; }).join('') + '</tbody></table></div>';
  }
  // Nice axis ticks: the smallest step of 1, 2, 2.5 or 5 x a power of ten that covers the value in at most five steps.
  // The axis maximum is the first tick at or above the value. integer: steps are whole numbers (counts).
  // 6,139 -> 0, 2,000 ... 8,000; 9,500 -> 0, 2,000 ... 10,000; 53,900 -> 0, 20,000, 40,000, 60,000; 92 -> 0, 20 ... 100.
  function niceTicks(v, integer) {
    if (!(v > 0)) v = 1;
    const p = Math.pow(10, Math.floor(Math.log10(v / 5)));
    let step = null;
    [1, 2, 2.5, 5, 10].some(function (m) {
      const st = m * p;
      if (integer && (st < 1 || Math.abs(st - Math.round(st)) > 1e-9)) return false;
      if (Math.ceil(v / st - 1e-9) <= 5) { step = st; return true; }
      return false;
    });
    if (step === null) step = integer ? Math.max(1, Math.ceil(v / 5)) : v / 5;
    const n = Math.max(1, Math.ceil(v / step - 1e-9)), ticks = [];
    for (let k = 0; k <= n; k++) ticks.push(Math.round(k * step * 1e6) / 1e6);
    return { step: step, max: ticks[n], ticks: ticks };
  }
  function svgOpen(cls, w, h, summary, max, role, ticks) {
    return '<svg class="chart ' + cls + '" viewBox="0 0 ' + w + ' ' + h + '" role="' + (role || 'img') + '" aria-label="' + esc(summary) + '" data-axis-max="' + max + '"' +
      (ticks ? ' data-ticks="' + ticks.join(',') + '"' : '') + '>' +
      (role === 'group' ? '' : '<title>' + esc(summary) + '</title>');
  }

  // Gridlines and labels at each tick of a vertical value axis.
  function yGrid(ticks, y, L, right) {
    return ticks.map(function (v) {
      return '<line class="ch-grid" x1="' + L + '" x2="' + right + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '"/><text class="ch-axis" x="' + (L - 6) + '" y="' + (y(v) + 4).toFixed(1) + '" text-anchor="end">' + num(v) + '</text>';
    }).join('');
  }
  // Raw-number label for a month: directly above the solid raw bar, centred on it. If the hatched goal-credit bar beside it
  // reaches the label's height, the label is right-aligned to the raw bar's right edge instead (still over the raw bar,
  // clear of the credit bar). Anything else in the label's way (this month's dashed goal mark, the previous month's goal
  // mark or bars) lifts it just above that obstacle. Obstacles: { x0, x1, y0, y1, ownCredit }.
  // Sizes are conservative estimates for the 10.5px bold label (no DOM here; 6.4px per character covers a monospace
  // system font); the browser check measures the real boxes.
  const LABEL = { charW: 6.4, up: 8.5, down: 2.5, gapAbove: 4 };
  function labelWidth(text) { return String(text).length * LABEL.charW; }
  function placeRawLabel(text, bar, obstacles) {
    const w = labelWidth(text), mid = bar.x + bar.w / 2;
    let base = bar.top - LABEL.gapAbove, anchor = 'middle';
    for (let k = 0; k < 12; k++) {
      const l = anchor === 'middle' ? mid - w / 2 : bar.x + bar.w - w, r = anchor === 'middle' ? mid + w / 2 : bar.x + bar.w;
      const hit = obstacles.find(function (o) { return o.x0 < r && o.x1 > l && o.y0 < base + LABEL.down && o.y1 > base - LABEL.up; });
      if (!hit) break;
      if (hit.ownCredit && anchor === 'middle') { anchor = 'end'; continue; }
      base = hit.y0 - LABEL.down - 1;
    }
    return { x: anchor === 'middle' ? mid : bar.x + bar.w, anchor: anchor, y: base, w: w };
  }

  // Which months were met, for the check marks: each closed month's own recorded result (the flags "Months met" counts).
  // A snapshot saved before the flags were added compares that month's goal credit with its goal (the rule then).
  // Months not closed yet are null (never marked).
  function monthsMetFlags(d) {
    return d.base.map(function (b, i) {
      if (i >= d.monthsClosed) return null;
      if (Array.isArray(d.met) && typeof d.met[i] === 'boolean') return d.met[i];
      const v = d.credit ? d.credit[i] : d.raw[i];
      return typeof v === 'number' ? v >= b : null;
    });
  }
  // The second bar of the monthly chart: bonus passings (Build 12 on) or goal credit (games played before Build 12).
  function secondSeries(d) {
    return Array.isArray(d.bonus) ? { values: d.bonus, name: 'Bonus passings', short: 'bonus passings', metBy: 'raw passings' }
      : { values: d.credit || d.raw.map(function () { return null; }), name: 'Goal credit (before Build 12)', short: 'goal credit (before Build 12)', metBy: 'goal credit, the rule before Build 12' };
  }

  // ---------- charts (inline SVG; values and axes labelled, shapes, fills and dashes rather than colour alone) ----------
  // Monthly chart: two bars per month, raw passings (solid) and bonus passings (hatched; goal credit for games played before
  // Build 12), with the month's base goal as a dashed
  // mark across both. The raw number sits above the raw bar; a check under the month name marks a met month.
  // Keyboard: the chart is one Tab stop (roving tabindex: one month has tabindex 0, the rest -1); Left/Right, Home and End
  // move between months (ui.js). Every month shows a tooltip (data-tip, shown by ui.js) on hover and focus.
  function monthlyChart(snap, config) {
    const d = snap.delivery, raw = d.raw, two = secondSeries(d), credit = two.values, base = d.base, met = monthsMetFlags(d);
    const full = config.months.map(function (m) { return m.name; }), names = full.map(function (n) { return n.slice(0, 3); });
    const W = CHART_W, H = 236, L = 46, R = 8, T = 22, B = 40, pw = W - L - R, ph = H - T - B, slot = pw / names.length, bw = slot * 0.28, gap = 2;
    const shown = base.concat(raw.filter(function (x) { return x !== null; }), credit.filter(function (x) { return x !== null; }));
    const nt = niceTicks(Math.max.apply(null, shown)), max = nt.max;
    const y = function (v) { return T + ph - Math.max(0, v) / max * ph; };
    const metCount = met.filter(function (x) { return x === true; }).length;
    const say = function (i) {
      return full[i] + ': ' + num(raw[i]) + ' raw passings, ' + num(credit[i]) + ' ' + two.short + ', base goal ' + num(base[i]) +
        (met[i] === true ? ', met' : met[i] === false ? ', not met' : ', in progress');
    };
    const played = raw.map(function (v, i) { return v === null ? null : say(i); }).filter(Boolean);
    const first = raw.findIndex(function (v) { return v !== null; });
    let s = svgOpen('ch-monthly', W, H, 'Raw passings and ' + two.short + ' by month against each month\'s base goal. ' +
      (played.length ? metCount + ' of ' + d.monthsClosed + ' closed months met. ' + played.join('; ') + '. ' +
        'The chart is one Tab stop: once it has focus, the Left and Right arrow keys move between months (Home and End go to the first and last), and Tab moves on.'
        : 'No month played yet.'), max, 'group', nt.ticks);
    s += '<defs><pattern id="ch-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">' +
      '<rect class="ch-hatch-bg" width="5" height="5"/><line class="ch-hatch-line" x1="0" y1="0" x2="0" y2="5" stroke-width="2"/></pattern></defs>';
    s += yGrid(nt.ticks, y, L, W - R);
    let labels = '';
    names.forEach(function (n, i) {
      const x0 = L + i * slot + (slot - 2 * bw - gap) / 2, x1 = x0 + bw + gap, cx = L + (i + 0.5) * slot;
      if (raw[i] !== null) {
        const tip = ['Raw passings: ' + num(raw[i]), two.name + ': ' + num(credit[i]), 'Base goal: ' + num(base[i]),
          met[i] === true ? 'Month met' : met[i] === false ? 'Month not met' : 'Month in progress'].join('|');
        s += '<g class="ch-month" data-month="' + i + '" tabindex="' + (i === first ? 0 : -1) + '" role="img" aria-label="' + esc(say(i)) + '" data-tip-title="' + esc(full[i]) + '" data-tip="' + esc(tip) + '">' +
          '<rect class="ch-hit" x="' + (L + i * slot).toFixed(1) + '" y="' + T + '" width="' + slot.toFixed(1) + '" height="' + (ph + 30) + '"/>' +
          '<rect class="ch-bar" data-month="' + i + '" x="' + x0.toFixed(2) + '" y="' + y(raw[i]).toFixed(2) + '" width="' + bw.toFixed(2) + '" height="' + (T + ph - y(raw[i])).toFixed(2) + '"/>' +
          '<rect class="ch-credit" data-month="' + i + '" x="' + x1.toFixed(2) + '" y="' + y(credit[i]).toFixed(2) + '" width="' + bw.toFixed(2) + '" height="' + (T + ph - y(credit[i])).toFixed(2) + '"/></g>';
        const bottom = T + ph, gl = function (j) { const a = L + j * slot + (slot - 2 * bw - gap) / 2; return { x0: a - 1, x1: a + 2 * bw + gap + 1, y0: y(base[j]) - 1, y1: y(base[j]) + 1 }; };
        const obstacles = [Object.assign({ ownCredit: true }, { x0: x1, x1: x1 + bw, y0: y(credit[i]), y1: bottom }), gl(i)];
        if (i > 0) {
          const p0 = x0 - slot, p1 = p0 + bw + gap;
          obstacles.push(gl(i - 1));
          if (raw[i - 1] !== null) obstacles.push({ x0: p0, x1: p0 + bw, y0: y(raw[i - 1]), y1: bottom }, { x0: p1, x1: p1 + bw, y0: y(credit[i - 1]), y1: bottom });
        }
        const lab = placeRawLabel(num(raw[i]), { x: x0, w: bw, top: y(raw[i]) }, obstacles);
        labels += '<text class="ch-val ch-rawval" data-month="' + i + '" x="' + lab.x.toFixed(2) + '" y="' + lab.y.toFixed(2) + '" text-anchor="' + lab.anchor + '">' + num(raw[i]) + '</text>';
      }
      s += '<line class="ch-goal" data-month="' + i + '" x1="' + (x0 - 1).toFixed(2) + '" x2="' + (x1 + bw + 1).toFixed(2) + '" y1="' + y(base[i]).toFixed(2) + '" y2="' + y(base[i]).toFixed(2) + '"/>';
      s += '<text class="ch-axis" x="' + cx.toFixed(1) + '" y="' + (H - 24) + '" text-anchor="middle">' + n + '</text>';
      if (met[i] === true) s += '<text class="ch-met" data-month="' + i + '" x="' + cx.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">✓</text>';
    });
    // Labels last, so they sit on top of the goal marks and gridlines.
    return '<p class="ch-legend"><span class="key-bar"></span>Raw passings (number above the solid bar) <span class="key-credit"></span>' + two.name + ' ' +
      '<span class="key-goal"></span>Base goal <b class="key-met">✓</b> Month met (' + two.metBy + ' reached the base goal, as in Months met). ' +
      'Hover over a month, or Tab to the chart and use the arrow keys, for exact values.</p>' + s + labels + '</svg>';
  }
  // Cumulative raw passings (solid line, round points) against the cumulative yearly plan (dashed line, square points).
  function cumulativeChart(snap, config) {
    const raw = snap.delivery.raw, base = snap.delivery.base, names = config.months.map(function (m) { return m.name.slice(0, 3); });
    let acc = 0;
    const plan = base.map(function (b) { acc += b; return acc; });
    acc = 0;
    const cum = [];
    raw.forEach(function (v) { if (v !== null) { acc += v; cum.push(acc); } });
    const W = CHART_W, H = 220, L = 52, R = 96, T = 14, B = 30, pw = W - L - R, ph = H - T - B, step = pw / (names.length - 1);
    const nt = niceTicks(Math.max(plan[plan.length - 1], cum.length ? cum[cum.length - 1] : 0)), max = nt.max;
    const x = function (i) { return L + i * step; }, y = function (v) { return T + ph - v / max * ph; };
    const last = cum.length ? cum[cum.length - 1] : 0, planAt = cum.length ? plan[cum.length - 1] : 0;
    let s = svgOpen('ch-cumulative', W, H, 'Cumulative raw passings against the yearly plan. ' + (cum.length ? 'After ' + cum.length + (cum.length === 1 ? ' month: ' : ' months: ') + num(last) +
      ' delivered against a plan of ' + num(planAt) + '. Full-year plan ' + num(plan[plan.length - 1]) + '.' : 'No month played yet.'), max, null, nt.ticks);
    s += yGrid(nt.ticks, y, L, W - R);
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
    const W = CHART_W, rowH = 30, L = 170, R = 60, T = 6, H = T + ids.length * rowH + 22, pw = W - L - R;
    // A share of slot time: the scale is 0-100%, widened (to a rounded value just above) only if a milestone went over 100%.
    const top = Math.max.apply(null, [1].concat(ids.map(function (id) { return snap.stages[id].util || 0; })));
    const max = top > 1 ? niceTicks(top).max : 1;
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
    const pw = snap.clicks.perWeek, n = pw.length, W = CHART_W, H = 140, L = 40, R = 8, T = 16, B = 22, plotW = W - L - R, ph = H - T - B, slot = plotW / n;
    const nt = niceTicks(Math.max.apply(null, pw.concat([1])), true), max = nt.max;
    const bw = snap.clicks.busiestWeek;
    let s = svgOpen('ch-weeks', W, H, 'Follow Ups per week over ' + n + ' weeks. ' + (bw ? 'Busiest: ' + weekLabel(config, bw.week) + ' with ' + num(bw.count) + '.' : 'No Follow Ups yet.'), max, null, nt.ticks);
    s += yGrid(nt.ticks, function (v) { return T + ph - v / max * ph; }, L, W - R);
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
    const two = secondSeries(d), second = two.values.reduce(function (n, x) { return n + (x || 0); }, 0);
    const result = d.yearFinal ? (d.yearRaw >= d.yearTarget ? '<b class="result met">ANNUAL GOAL MET</b>' : '<b class="result missed">MISSED by ' + num(d.yearTarget - d.yearRaw) + '</b>')
      : '<span class="meta">' + num(Math.max(0, d.yearTarget - d.yearRaw)) + ' still to go</span>';
    const closed = d.raw.map(function (v, i) { return i < d.monthsClosed ? { i: i, v: v, r: v / d.base[i] } : null; }).filter(Boolean);
    const bestM = closed.slice().sort(function (a, b) { return b.r - a.r || a.i - b.i; })[0], worstM = closed.slice().sort(function (a, b) { return a.r - b.r || a.i - b.i; })[0];
    const mtxt = function (m) { return m ? esc(config.months[m.i].name) + ': ' + num(m.v) + ' raw (' + pct(m.r) + ' of its goal)' : none; };
    return rows([
      ['Status', esc(statusLabel(meta.status)) + (meta.progressLabel ? ' <span class="meta">&middot; ' + esc(meta.progressLabel) + '</span>' : '')],
      ['Seed', esc(String(meta.seed)) + ' <span class="meta">(' + esc(meta.seedSource === 'chosen' ? 'chosen' : meta.seedSource === 'url' ? 'from the address bar' : 'random') + ')</span>'],
      ['Build', esc(meta.build || 'unknown')],
      ['Year', num(d.year || 1)],
      meta.project ? ['Project', esc(meta.project)] : null,
      ['Settings', meta.custom ? '<b>Custom settings</b>: ' + esc(ST.optionsText(meta.customOptions)) : 'Standard'],
      ['Raw passings', num(d.yearRaw) + ' of ' + num(d.yearTarget) + ' ' + result],
      Array.isArray(d.bonus) ? ['Bonus passings earned', num(second) + (typeof d.bank === 'number' ? ' <span class="meta">(bank now ' + num(d.bank) + ')</span>' : '')] : ['Goal credit', num(second)],
      ['Months met', num(d.monthsMet) + ' of ' + num(d.monthsClosed) + ' closed'],
      [d.yearFinal ? 'Year-end balance' : 'Balance against the full year', signed(d.yearBalance) + (d.yearFinal ? '' : ' <span class="meta">(year not finished)</span>')],
      ['Best month', mtxt(bestM)], ['Worst month', mtxt(worstM)]
    ]) + '<h3>Raw passings and ' + two.short + ' by month</h3>' + monthlyChart(snap, config) + '<h3>Year to date against the plan</h3>' + cumulativeChart(snap, config);
  }
  function jobs(snap, meta, config) {
    const j = snap.jobs, r = j.received, c = j.cycleDays;
    const cyc = function (x) { return x ? workdays(x.days) + ' (' + esc(x.id) + ')' : none; };
    return rows([
      ['Jobs received', num(r.regular + r.reserve + (r.pad || 0) + (r.split || 0) + r.starter) + ' <span class="meta">(' + num(r.regular) + ' regular, ' + num(r.reserve) + ' reserve intake, ' + (r.pad ? num(r.pad) + ' brought in, ' : '') + (r.split ? num(r.split) + ' from Node Split, ' : '') + num(r.starter) + ' starter)</span>'],
      r.pad !== undefined ? ['Jobs brought in with the pad', num(r.pad)] : null, // Build 21; not in an older history entry
      ['Completed', num(j.completed)],
      [snap.delivery.yearFinal ? 'Unfinished at year end' : 'Unfinished now', num(j.unfinished)],
      ['Housings activated', num(j.housingsActivated)],
      ['Average housings per Job', j.avgHousings === null ? none : j.avgHousings.toFixed(1)],
      ['Biggest Job delivered', j.biggest ? esc(j.biggest.id) + ', ' + num(j.biggest.passings) + ' passings' : none],
      ['Arrival to activation, average', c.avg === null ? none : workdays(c.avg)],
      ['Fastest Job', cyc(c.fastest)], ['Slowest Job', cyc(c.slowest)],
      ['Needed permits', j.permitShare === null ? none : pct(j.permitShare) + ' <span class="meta">of ' + num(j.permitKnown) + ' Jobs reviewed</span>'],
      j.lines ? ['Aerial, underground and mixed Jobs', num(j.lines.aerial) + ' aerial, ' + num(j.lines.underground) + ' underground, ' + num(j.lines.mixed) + ' mixed'] : null,
      j.permits ? ['Jobs with and without permits', num(j.permits.needed) + ' with, ' + num(j.permits.none) + ' without'] : null,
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
    return rows(ST.SOURCES.map(function (k) { return [SOURCE_NAMES[k], num(c[k] || 0)]; }).concat([
      ['All Follow Ups', '<b>' + num(c.total) + '</b>'],
      ['Work credited by Follow Ups', workTime(c.workMinutes)],
      ['Busiest week', c.busiestWeek ? esc(weekLabel(config, c.busiestWeek.week)) + ', ' + num(c.busiestWeek.count) + ' Follow Ups' : none],
      ['Most in one second, by hand', num(c.peakPerSecond)]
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
      ['Issues', num(i.count)], ['Safe choices', num(i.safe)], i.ability ? ['Abilities used on issues', num(i.ability)] : null, ['Risky choices', num(i.risky) + ' <span class="meta">(' + num(i.riskyBetter) + ' paid off, ' + num(i.riskyWorse) + ' went worse)</span>'],
      // 18.0; a game played before then has none of these in its history entry.
      i.covered !== undefined ? ['Covered by a card or upgrade', num(i.covered)] : null, i.sentBack !== undefined ? ['Jobs sent back', num(i.sentBack)] : null,
      i.odd ? ['Odd issues seen', num(i.odd.seen) + ' of ' + num(i.odd.of) + ' <span class="meta">(all years of this run)</span>'] : null,
      // Build 19; an entry from before has none.
      snap.special ? ['Escalations cleared', num(snap.special.cleared) + ' of ' + num(snap.special.escalations)] : null,
      snap.special ? ['Golden Jobs', num(snap.special.golden) + ' <span class="meta">(+' + num(snap.special.goldenBonus) + ' bonus passings)</span>'] : null,
      snap.special ? ['Reworks', num(snap.special.reworks) + ' <span class="meta">(' + num(snap.special.kept) + ' cleared, ' + num(snap.special.missed) + ' missed)</span>'] : null,
      snap.special ? ['Passings lost to Rework', num(snap.special.lost)] : null,
      ['Tokens earned / spent', num(p.tokensEarned) + ' earned, ' + num(p.tokensSpent) + ' spent'],
      ['One-shot cards used', num(p.oneShotsUsed)],
      snap.delivery.bonusBySource
        ? ['Bonus passings by source', num(snap.delivery.bonusBySource.signOff) + ' from milestone cards, ' + num(snap.delivery.bonusBySource.fiscal) + ' from Fiscal Close cards, ' +
          num(snap.delivery.bonusBySource.payout) + ' from month-end payouts' + (snap.delivery.bonusBySource.special === undefined ? '' : ', ' + num(snap.delivery.bonusBySource.special) + ' from Special Jobs')]
        : ['Scoring-card bonus credit', signed(snap.delivery.scoringCardBonus) + (snap.delivery.milestoneBonus ? ' <span class="meta">(plus ' + num(snap.delivery.milestoneBonus) + ' milestone credit from perks)</span>' : '')],
      ['Final loadout', p.loadout.length ? p.loadout.map(function (c) { return esc(cardName(config, c.f, c.r)); }).join('<br>') : none]
    ]) + '<h3>Perk timeline</h3>' + (p.log === NT ? '<p>' + ntHtml + '</p>' : p.log.length ? '<ol class="timeline">' + p.log.map(function (x) { return perkLine(config, x); }).join('') + '</ol>' : '<p>' + none + '</p>');
  }
  function time(snap, meta, config) {
    const t = snap.time;
    // Slow, medium, fast, then the time played at the speeds of Build 18 and before (keys '1', '1.5', '3', '5') as one line.
    const by = t.runSecBySpeed === NT ? null : t.runSecBySpeed;
    const speeds = by ? ST.SPEED_NAMES.filter(function (k) { return by[k] !== undefined; }).map(function (k) { return [k.charAt(0).toUpperCase() + k.slice(1) + ' speed', by[k]]; }) : null;
    const total = by ? Object.keys(by).reduce(function (n, k) { return n + by[k]; }, 0) : null;
    const older = by ? Object.keys(by).filter(function (k) { return ST.SPEED_NAMES.indexOf(k) < 0; }) : [];
    const olderSec = older.reduce(function (n, k) { return n + by[k]; }, 0);
    if (speeds && older.length && (olderSec > 0 || !speeds.length)) speeds.push(['Older speeds', olderSec]);
    return rows([['Time played (game open and visible)', show(t.visibleSec, duration)], ['Clock running, all speeds', speeds ? duration(total) : ntHtml]]
      .concat(speeds ? speeds.map(function (x) { return [x[0], duration(x[1])]; }) : [])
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
    niceTicks: niceTicks, placeRawLabel: placeRawLabel, labelWidth: labelWidth, monthsMetFlags: monthsMetFlags, monthlyChart: monthlyChart, cumulativeChart: cumulativeChart, utilizationChart: utilizationChart, clickStrip: clickStrip,
    tabHtml: tabHtml, busiest: busiest, recordValue: recordValue, openPause: openPause, closeResume: closeResume };
});
