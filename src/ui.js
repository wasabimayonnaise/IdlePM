// Idle PM - browser rendering and input. All game rules live in engine.js / scoring.js.
(function () {
  'use strict';
  const PM = window.IdlePM;
  const E = PM.engine;
  const FB = PM.feedback;
  const params = new URLSearchParams(location.search);
  const opts = { seeds: {} };
  if (params.get('week')) opts.weekSeconds = Math.max(1, Number(params.get('week')));
  if (params.get('seed')) opts.seed = Number(params.get('seed'));
  ['arrivals', 'issues', 'draft', 'opening'].forEach(function (k) { if (params.get(k + 'Seed')) opts.seeds[k] = Number(params.get(k + 'Seed')); });
  const config = JSON.parse(JSON.stringify(PM.config));
  if (params.get('issueChance')) config.issues.chance = Math.min(1, Math.max(0, Number(params.get('issueChance'))));

  config.autoWeekReport = true;
  const state = E.newRun(config, opts);
  window.idlePMState = state; // handy for the dev console

  const $ = function (id) { return document.getElementById(id); };
  let message = '';
  let replaceOffer = null;
  let upgradeView = false;
  let upgradeSel = null;
  let lastNoticeId = null;
  let recapHidden = false;
  let reportMinimized = false;
  let lastBoard = '';
  let lastOverlayKey = '';

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function fmt(n) { return Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 }); }
  function stageName(id) { return state.config.stages.find(function (s) { return s.id === id; }).name; }
  function rarityBadge(d) {
    return d.rarity ? '<span class="rar rar-' + d.rarity + '">' + d.rarity + ' &middot; ' + esc(d.rarityName) + '</span>'
      : '<span class="rar rar-F">FC &middot; Scoring</span>';
  }

  // ---------- HUD (static skeleton; text updated in place) ----------
  function speedButtons() {
    return config.timeSpeeds.map(function (v, i) {
      const icon = Array.from({length: i + 1}, (_, j) => '<path d="M' + (2 + 5*j) + ' 3v10l5-5z"/>').join('');
      return '<button class="ghost" data-speed="' + v + '" title="' + v + '× speed" aria-label="' + v + '× speed"><svg viewBox="0 0 23 16" aria-hidden="true">' + icon + '</svg></button>';
    }).join('');
  }
  $('hud').innerHTML =
    '<h1>Idle PM</h1>' +
    '<div class="stat">Month / week<b id="h-week"></b></div>' +
    '<div class="timer"><div class="stat">Week clock<b id="h-day"></b><div class="timebar"><span id="h-bar"></span></div></div>' +
    '<div class="stat">Remaining<b id="h-time"></b></div><button id="h-pause" class="ghost"></button></div>' +
    '<div id="h-speeds" role="group" aria-label="Simulation speed">' + speedButtons() + '</div>' +
    '<div class="stat"><span id="h-target-label"></span><b id="h-target"></b></div>' +
    '<div class="stat">Goal credit to date<b id="h-credit"></b></div>' +
    '<div class="stat">Raw passings to date<b id="h-raw"></b></div>' +
    '<div id="h-raw-plan" class="meta"></div>' +
    '<div class="spacer"></div><span class="msg" id="h-msg"></span>' +
    '<button id="h-action"></button>';

  $('h-action').addEventListener('click', function () {
    message = '';
    if (state.phase === 'recap') recapHidden = false;
    else if (hasReport()) reportMinimized = false;
    else if (state.phase === 'ready') E.startWeek(state, Date.now());
    render();
  });
  $('h-speeds').addEventListener('click', function (ev) {
    const btn = ev.target.closest('[data-speed]');
    if (btn) { E.setTimeSpeed(state, Number(btn.dataset.speed), Date.now()); render(); }
  });
  function hasReport() { return state.phase === 'draft' || (state.phase === 'ready' && state.settlements.length > 0); }
  $('h-pause').addEventListener('click', function () {
    const r = state.paused ? E.resume(state, Date.now()) : E.pause(state, Date.now());
    message = r.ok ? '' : r.reason;
    render();
  });

  function renderHud() {
    $('h-speeds').querySelectorAll('[data-speed]').forEach(function (b) {
      b.setAttribute('aria-pressed', Number(b.dataset.speed) === state.timeSpeed);
      b.disabled = !!state.issue || !['ready','running'].includes(state.phase);
    });
    const c = E.clockView(state);
    const m = E.monthView(state);
    $('h-week').textContent = m.name + ' - Week ' + m.weekOfMonth + ' of ' + m.weeksInMonth;
    $('h-day').innerHTML = esc(state.phase === 'ready' || state.phase === 'opening' ? 'Monday 08:00 (not started)' : c.day) +
      (state.paused ? ' <span class="paused-tag">PAUSED</span>' : state.issue ? ' <span class="paused-tag">ISSUE</span>' : '');
    $('h-time').textContent = Math.ceil(c.remainingMs / (1000 * state.timeSpeed)) + 's';
    $('h-bar').style.width = (100 - c.fraction * 100) + '%';
    $('h-target-label').textContent = m.name + ' base goal (goal credit)';
    $('h-target').textContent = fmt(m.target);
    $('h-credit').textContent = fmt(state.totals.goalCredit);
    $('h-raw').textContent = fmt(state.totals.rawPassings);
    $('h-raw-plan').innerHTML = rawPlan(m, false);
    $('h-msg').textContent = message;
    const pause = $('h-pause');
    pause.textContent = state.paused ? 'Resume' : 'Pause';
    pause.disabled = state.phase !== 'running' || !!state.issue;
    const btn = $('h-action');
    const labels = { opening: 'Pick a starting perk', ready: 'Start ' + m.name + ' Week ' + m.weekOfMonth, running: 'Week running', friday: 'Closing week',
      draft: 'Draft open', recap: state.runComplete ? 'Show year recap' : 'Show ' + m.name + ' recap' };
    btn.textContent = hasReport() ? 'Open week report' : labels[state.phase];
    btn.disabled = !(hasReport() || state.phase === 'ready' || (state.phase === 'recap' && recapHidden));
    btn.classList.toggle('cue', hasReport() && reportMinimized);
  }

  // ---------- perks ----------
  // slot: 'permanent' | 'active' (one-shot this week) | 'next' (one-shot waiting) | 'used' (settled week `week`).
  // Chips are focusable and show the shared perk tooltip on hover or focus; empty slots are plain spans.
  function chip(card, cls, slot, week) {
    const d = E.describeCard(state, card);
    return '<span class="chip ' + (cls || '') + '" tabindex="0" aria-describedby="perk-tip" data-perk="' + esc(card.familyId) +
      '" data-rarity="' + esc(card.rarity || '') + '" data-slot="' + (slot || 'permanent') + '"' + (week ? ' data-week="' + week + '"' : '') + '>' +
      (d.rarity ? '[' + d.rarity + '] ' : '[FC] ') + esc(d.name) + '</span>';
  }
  let lastPerks = '';
  function renderPerks() {
    const max = state.config.maxPermanentPerks;
    let html = '<b>Permanent perks (' + state.equipped.length + '/' + max + '):</b>';
    for (let i = 0; i < max; i++) html += state.equipped[i] ? chip(state.equipped[i], '', 'permanent') : '<span class="chip empty">empty</span>';
    const thisWeek = state.activeWeekCards;
    html += '&nbsp;<b>Tokens: ' + state.tokens + ' / ' + state.config.rerolls.maxTokens + '</b>&nbsp;<b>This week only:</b>' + (thisWeek.length ? thisWeek.map(function (c) { return chip(c, 'next', 'active'); }).join('') : ' <span class="chip empty">none</span>');
    if (state.nextWeekCards.length) html += '&nbsp;<b>Starts with this week:</b>' + state.nextWeekCards.map(function (c) { return chip(c, 'next', 'next'); }).join('');
    html += '&nbsp;<span class="rules" title="Speed % bonuses on a stage add together. Each card family can be held once. Scoring: milestone credit and Same Hub pair (job level) first, then weekly multipliers, then round once.">Stacking rules (hover)</span>';
    // Rebuild only on change, so a hovered or focused chip survives the 200 ms clock refresh.
    if (html === lastPerks) return;
    const bar = $('perks');
    const had = bar.contains(document.activeElement) && document.activeElement.dataset.perk ? document.activeElement : null;
    bar.innerHTML = html;
    lastPerks = html;
    if (had) {
      const again = bar.querySelector('.chip[data-slot="' + had.dataset.slot + '"][data-perk="' + had.dataset.perk + '"]');
      if (again) again.focus();
    }
  }

  // Compact Year Results view; re-rendered only when a month closes so its open/closed state sticks.
  let lastYearKey = -1;
  function renderYear() {
    if (state.monthResults.length === lastYearKey) return;
    lastYearKey = state.monthResults.length;
    const met = state.monthResults.filter(function (r) { return r.met; }).length;
    $('year-summary').textContent = 'Year results: ' + state.monthResults.length + ' of ' + state.config.months.length + ' months closed, ' + met + ' met';
    $('year-body').innerHTML = state.monthResults.length ? monthsTable() : '<p>No month has closed yet.</p>';
  }

  // ---------- board ----------
  function jobCard(job, stageId, queuePos, canMove, queueLen) {
    const v = E.jobView(state, job);
    const isHousing = !!job.h;
    let html = '<div class="job' + (v.active ? ' active' : '') + '" data-job="' + esc(job.id) + '">';
    if (v.active) {
      const fu = E.followUpView(state, job.id);
      html += '<button type="button" class="job-follow" data-follow-up="' + esc(job.id) + '" data-follow-stage="' + esc(stageId) +
        '" aria-label="Follow Up on ' + esc(job.id) + '" title="' + esc(fu.reason || 'Click to follow up on ' + job.id) + '"' +
        (fu.available ? '' : ' disabled') + '></button>';
      html += '<div class="job-follow-label" aria-hidden="true"' + (fu.available ? '' : ' hidden') + '>Click to follow up' +
        (fu.autoHz ? ' &middot; Hover: ' + fu.autoHz + '/s' : '') + '</div>';
    }
    html += '<div class="top"><b>' + esc(job.id) + '</b><span>' + fmt(job.passings) + (job.scoped && !job.scopeRevealed ? ' est. passings' : ' passings') + '</span></div>';
    html += '<div class="name">' + esc(job.name) + ' &middot; ' + esc(job.hub) + '</div><div class="tags">';
    if (job.housings > 1 || job.scoped) html += '<span class="tag multi">' + job.housings + (job.housings === 1 ? ' housing' : ' housings') + '</span>';
    if (job.scoped && !job.scopeRevealed) html += '<span class="tag scope">Scope pending</span><span class="tag">Permits not reviewed</span>';
    if (job.permitRequired === false) html += '<span class="tag np">No permit</span>';
    if (queuePos) html += '<span class="tag q">Queue #' + queuePos + '</span>';
    if (job.complexity) html += '<span class="tag scope">' + esc(job.complexity) + '</span>';
    if (job.reserveIntake) html += '<span class="tag">Reserve intake</span>';
    html += '</div>';
    if (job.housingDetails && job.scopeRevealed) html += '<details class="job-scope"><summary>Housing scope &amp; passings</summary><ul>' +
      job.housingDetails.map((h, i) => '<li><b>H' + (i+1) + ': ' + fmt(h.passings) + ' passings</b><br>' + esc(h.scope.length ? h.scope.join(', ') : 'Basic field work only') + '</li>').join('') +
      '</ul><small>' + (job.permitRequired ? (job.permits ? 'Permits: ' + esc(job.permits.join(', ')) : 'Permit required') : 'No permit required') + ' &middot; ' +
      (job.exposure > 1 ? 'Elevated issue exposure' : 'Standard issue exposure') + '</small></details>';
    if (isHousing) {
      const doneWord = stageId === 'construction' ? 'built' : 'activated';
      html += '<div class="counts">' + v.done + '/' + job.housings + ' ' + doneWord + ' &middot; ' + v.active + ' active &middot; ' + v.queued + ' queued</div>';
    }
    html += '<div class="bars">' + v.units.map(function (u) {
      const pct = u.done ? 100 : Math.min(100, 100 * u.progress / u.work);
      return '<div class="bar' + (u.done ? ' done' : u.active ? '' : ' idle') + '"><span style="width:' + pct.toFixed(1) + '%"></span></div>';
    }).join('') + '</div>';
    if (canMove && queuePos) {
      const first = queuePos === 1 ? ' disabled' : '';
      const last = queuePos === queueLen ? ' disabled' : '';
      html += '<div class="reorder"><button class="mini" data-move="up" data-id="' + esc(job.id) + '"' + first + '>Up</button>' +
        '<button class="mini" data-move="down" data-id="' + esc(job.id) + '"' + last + '>Down</button>' +
        '<button class="mini" data-move="front" data-id="' + esc(job.id) + '"' + first + '>Move to top</button></div>';
    }
    return html + '</div>';
  }

  function renderBoard() {
    const canMove = E.canReorder(state);
    let html = '';
    state.config.stages.forEach(function (st) {
      const jobs = E.stageJobs(state, st.id);
      const order = E.queueOrder(state, st.id);
      const pos = function (j) { const i = order.indexOf(j); return i < 0 ? 0 : i + 1; };
      const active = jobs.filter(function (j) { return E.activeCount(j) > 0; });
      const queued = order.filter(function (j) { return E.activeCount(j) === 0; });
      const used = jobs.reduce(function (s, j) { return s + E.activeCount(j); }, 0);
      const speedPct = E.perk(state, 'speed', st.id);
      html += '<div class="col" data-stage="' + st.id + '"><h2>' + esc(st.name) + '<small>' + used + '/' + E.stageSlots(state, st.id) + ' ' +
        (st.level === 'job' ? 'Job' : 'housing') + ' slots &middot; speed x' + fmt(st.speed) + (speedPct ? ' +' + speedPct + '%' : '') + '</small></h2>';
      html += '<div class="stage-work">';
      html += '<h3>In progress (' + active.length + ')</h3>' + (active.length ? active.map(function (j) { return jobCard(j, st.id, pos(j), canMove, order.length); }).join('') : '<div class="empty-note">idle</div>');
      html += '<h3>Queue (' + queued.length + ')</h3>' + (order.length > 1 ? '<div class="queue-help">' + (canMove ? 'Reorder queued work below.' : state.phase === 'running' && !state.issue ? '<button class="mini" data-queue-pause>Pause to reorder</button>' : '') + '</div>' : '') + (queued.length ? queued.map(function (j) { return jobCard(j, st.id, pos(j), canMove, order.length); }).join('') : '<div class="empty-note">empty</div>');
      html += '</div></div>';
    });
    const cleared = state.jobs.filter(function (j) { return j.clearedWeek === state.week && j.settledWeek === null; }).sort(PM.scoring.clearOrder);
    html += '<div class="col cleared" data-stage="cleared"><h2>Cleared this week<small>Settles automatically Friday</small></h2>';
    html += cleared.length ? cleared.map(function (j) {
      return '<div class="job" data-job="' + esc(j.id) + '"><div class="top"><b>' + esc(j.id) + '</b><span>' + fmt(j.passings) + ' passings</span></div><div class="name">' +
        esc(j.name) + ' &middot; ' + esc(j.hub) + '</div><div class="counts">' + j.housings + '/' + j.housings + ' activated</div></div>';
    }).join('') : '<div class="empty-note">nothing yet</div>';
    html += '</div>';
    if (html !== lastBoard) {
      const board = $('board');
      const open = new Set(Array.from(board.querySelectorAll('.job-scope[open]'), d => d.closest('[data-job]').dataset.job));
      if (!board.children.length) board.innerHTML = html;
      else {
        const template = document.createElement('template');
        template.innerHTML = html;
        Array.from(template.content.children).forEach(function (next, i) {
          const col = board.children[i];
          const work = col.querySelector('.stage-work');
          if (!work) { if (next.innerHTML !== col.innerHTML) col.innerHTML = next.innerHTML; return; }
          if (col.firstElementChild.innerHTML !== next.firstElementChild.innerHTML) col.firstElementChild.innerHTML = next.firstElementChild.innerHTML;
          const oldCards = new Map(Array.from(work.querySelectorAll(':scope > [data-job]'), el => [el.dataset.job, el]));
          const oldStatic = Array.from(work.children).filter(el => !el.dataset.job);
          const desired = Array.from(next.lastElementChild.children).map(function (fresh) {
            if (!fresh.dataset.job) {
              const el = oldStatic.shift();
              return el?.isEqualNode(fresh) ? el : fresh;
            }
            const el = oldCards.get(fresh.dataset.job);
            if (!el || el.className !== fresh.className) return fresh;
            // Preserve the actual button across ticks to keep pointer and keyboard input reliable.
            const oldChildren = Array.from(el.children);
            const freshChildren = Array.from(fresh.children);
            freshChildren.forEach(function (child, i) {
              const old = oldChildren[i];
              if (old?.classList.contains('job-follow') && child.classList.contains('job-follow')) {
                old.disabled = child.disabled; old.title = child.title;
              } else if (old?.classList.contains('job-scope') && child.classList.contains('job-scope') && old.innerHTML === child.innerHTML) {
                return; // Keep open details and their native summary control.
              } else if (!old) el.append(child);
              else if (!old.isEqualNode(child)) old.replaceWith(child);
            });
            oldChildren.slice(freshChildren.length).forEach(child => child.remove());
            return el;
          });
          const keep = new Set(desired);
          Array.from(work.children).forEach(el => { if (!keep.has(el)) el.remove(); });
          desired.forEach((el, i) => { if (work.children[i] !== el) work.insertBefore(el, work.children[i] || null); });
        });
      }
      board.querySelectorAll('.job-scope').forEach(d => { d.open = open.has(d.closest('[data-job]').dataset.job); });
      lastBoard = html;
    }
  }

  $('board').addEventListener('click', function (ev) {
    const follow = ev.target.closest('[data-follow-up]');
    if (follow && $('overlay').hidden) {
      const r = E.followUp(state, follow.dataset.followUp, Date.now(), follow.dataset.followStage);
      message = r.ok ? '' : r.reason; // success feedback is the bubble; failure reasons stay in the status line
      if (r.ok) {
        // Position before render(): a finished stage can move the card to another column.
        const text = FB.creditLabel(r.workDays);
        if (ev.detail === 0) bubbleAtCard(follow, text); // keyboard Space/Enter (or a scripted click)
        else showBubble(text, ev.clientX, ev.clientY);
      }
      render();
      return;
    }
    if (ev.target.closest('[data-queue-pause]')) { $('h-pause').click(); $('h-pause').focus(); return; }
    const btn = ev.target.closest('[data-move]');
    if (!btn) return;
    const r = E.reorder(state, btn.dataset.id, btn.dataset.move);
    message = r.ok ? '' : r.reason;
    render();
    const again = $('board').querySelector('[data-id="' + btn.dataset.id + '"][data-move="' + btn.dataset.move + '"]');
    if (again) again.focus();
  });

  // ---------- overlay (single dialog: issue, settlement + draft, perk replacement, recap) ----------
  function overlayMode() {
    if (state.issue) return 'issue';
    if (state.phase === 'opening') return 'opening';
    if (hasReport() && reportMinimized) return null;
    if (state.phase === 'ready' && hasReport()) return 'week-ready';
    if (state.phase === 'draft') return replaceOffer !== null ? 'replace' : upgradeView ? 'upgrade' : 'draft';
    if (state.phase === 'recap' && !recapHidden) return 'recap';
    return null;
  }

  function resultBadge(r) {
    return '<b class="result ' + (r.met ? 'met">MET' : 'missed">MISSED by ' + fmt(r.target - r.goalCredit)) + '</b>';
  }

  function settlementSummary(s) {
    const i = Math.floor((s.week - 1) / state.config.weeksPerMonth);
    const m = state.config.months[i];
    const closed = state.monthResults[i];
    const credit = closed ? closed.goalCredit : state.totals.goalCredit;
    return '<div class="kpis">' +
      '<div class="kpi"><span>Raw passings (week ' + ((s.week - 1) % state.config.weeksPerMonth + 1) + ')</span><b>' + fmt(s.rawPassings) + '</b></div>' +
      '<div class="kpi"><span>Bonus credit</span><b>' + (s.bonusCredit >= 0 ? '+' : '') + fmt(s.bonusCredit) + '</b></div>' +
      '<div class="kpi"><span>Goal credit (week)</span><b>' + fmt(s.goalCredit) + '</b></div>' +
      '<div class="kpi"><span>' + esc(m.name) + ' to date: goal credit / base goal</span><b>' + fmt(credit) + ' / ' + fmt(m.target) + '</b></div></div>';
  }
  function settlementDetails(s) {
    let html = '<details><summary>Settlement details: ' + s.lines.length + ' Job(s) cleared, bonuses applied</summary><div class="details-scroll">';
    if (!s.lines.length) html += '<p>No Jobs cleared this week.</p>';
    else {
      html += '<table><tr><th>Job</th><th>Hub</th><th class="num">Raw passings</th><th>Job-level bonuses applied</th><th class="num">Credit</th></tr>';
      s.lines.forEach(function (l) {
        html += '<tr><td>' + esc(l.jobId) + ' ' + esc(l.name) + '</td><td>' + esc(l.hub) + '</td><td class="num">' + fmt(l.raw) + '</td><td>' +
          (l.bonuses.map(function (b) { return esc(b.label); }).join(', ') || '-') + '</td><td class="num">' + fmt(l.credit) + '</td></tr>';
      });
      html += '<tr><td colspan="2"><b>Job-level subtotal</b></td><td class="num">' + fmt(s.rawPassings) + '</td><td></td><td class="num">' + fmt(s.jobLevelCredit) + '</td></tr></table>';
    }
    s.weeklyBonuses.forEach(function (b) { html += '<p>Weekly: ' + esc(b.label) + ' - ' + (b.applied ? 'APPLIED' : 'not applied') + ' (' + esc(b.reason) + ')</p>'; });
    s.notApplied.forEach(function (b) { html += '<p>Job-level: ' + esc(b.label) + ' - not applied (' + esc(b.reason) + ')</p>'; });
    html += '<p>Week goal credit, rounded once: <b>' + fmt(s.goalCredit) + '</b>.</p>';
    return html + '</div></details>';
  }

  function cardHtml(card, i, attr) {
    const d = E.describeCard(state, card);
    const full = state.equipped.length >= state.config.maxPermanentPerks && d.duration === 'Permanent perk';
    return '<div class="card c-' + (d.rarity || 'F') + '"><div class="head"><span>' + esc(d.stage) + '</span>' + rarityBadge(d) + '</div>' +
      '<b>' + esc(d.name) + '</b><div class="eff">' + esc(d.effect) + '</div>' +
      '<div class="meta">Trigger: ' + esc(d.trigger) + '</div><div class="meta">Duration: ' + esc(d.duration) + '</div>' +
      '<button data-' + (attr || 'pick') + '="' + i + '">' + (full ? 'Take (replace a perk)' : 'Take') + '</button></div>';
  }

  function pushGroupsHtml(r) {
    if (!r.pushGroups.length) return '<p>No unfinished Jobs.</p>';
    return '<p>Grouped by current milestone. A large group is a clue, not proof of a bottleneck.</p>' + r.pushGroups.map(function (g) {
      return '<details><summary>' + esc(g.stageName) + ': ' + g.count + ' Job(s), ' + fmt(g.passings) + ' unscored passings</summary>' +
        '<table><tr><th>Job</th><th class="num">Passings</th><th>Stage / housing progress</th><th class="num">Stages left</th><th>Readiness</th></tr>' +
        g.jobs.map(function (p) {
          return '<tr><td>' + esc(p.jobId) + ' ' + esc(p.name) + '</td><td class="num">' + fmt(p.passings) + '</td><td>' + esc(p.progress) + '</td><td class="num">' +
            p.stagesLeft + '</td><td>' + esc(p.readiness) + '</td></tr>';
        }).join('') + '</table></details>';
    }).join('');
  }

  function monthsTable() {
    return '<table><tr><th>Month</th><th class="num">Base goal</th><th class="num">Raw passings</th><th class="num">Goal credit</th><th>Result</th><th class="num">Pushed Jobs</th><th class="num">Raw target with carry</th><th class="num">Raw shortfall</th></tr>' +
      state.monthResults.map(function (r) {
        return '<tr><td>' + esc(r.month) + '</td><td class="num">' + fmt(r.target) + '</td><td class="num">' + fmt(r.rawPassings) + '</td><td class="num">' +
          fmt(r.goalCredit) + '</td><td>' + resultBadge(r) + '</td><td class="num">' + r.pushes.length + '</td><td class="num">' + fmt(r.catchUpTarget) + '</td><td class="num">' + fmt(r.carryOut) + '</td></tr>';
      }).join('') + '<tr><td><b>Year to date</b></td><td></td><td class="num"><b>' + fmt(state.runTotals.rawPassings) + '</b></td><td class="num"><b>' +
      fmt(state.runTotals.goalCredit) + '</b></td><td></td><td></td><td></td><td></td></tr></table>';
  }

  function equippedSummary(ready, last) {
    const row = (cards, slot, week) => cards.length ? cards.map(c => chip(c, '', slot, week)).join(' ') : 'None';
    const temporary = ready ? state.nextWeekCards : state.activeWeekCards;
    return '<div class="report-loadout"><b>Equipped perks ' + state.equipped.length + '/' + state.config.maxPermanentPerks + '</b><div>' +
      row(state.equipped, 'permanent') + '</div><div><b>' + (ready ? 'Next week only' : 'One-shots used this week') + ':</b> ' + row(temporary, ready ? 'next' : 'active') + '</div>' +
      (ready ? '<details><summary>Cards used in the settled week</summary><div>' + row(last.cardsInEffect, 'used', last.week) + '</div></details>' : '') + '</div>';
  }
  function rawPlan(view, isClose) {
    const target = view.target;
    const extra = view.carryIn ? ' + ' + fmt(view.carryIn) + ' carried in' :
      (target > view.catchUpTarget ? ' minus earlier surplus' : '');
    const left = isClose ? view.carryOut : view.remainingRaw;
    return '<span class="raw-plan">Raw plan: ' + fmt(target) + ' base' + extra + ' = <b>' + fmt(view.catchUpTarget) +
      '</b> to stay on pace. ' + (isClose ? (left ? '<b>' + fmt(left) + ' raw shortfall' + (view.monthIndex === state.config.months.length - 1 ? ' at year close.' : ' carries forward.') + '</b>' : 'No raw shortfall to carry.') :
      (left ? fmt(left) + ' raw still needed this month.' : 'On pace or ahead.')) + '</span>';
  }
  function weeklyHeader(last) {
    const index = Math.floor((last.week - 1) / state.config.weeksPerMonth);
    const closed = state.monthResults[index];
    const week = (last.week - 1) % state.config.weeksPerMonth + 1;
    return '<h2 id="dlg-title">' + esc(state.config.months[index].name) + ' Week ' + week + ' report</h2>' +
      settlementSummary(last) + (closed ? '<p class="month-line">' + esc(closed.month) + ' closed: ' + resultBadge(closed) + ' &middot; ' + fmt(closed.rawPassings) + ' monthly raw passings &middot; ' + closed.pushes.length + ' Jobs carry forward.</p>' + rawPlan(closed, true) + tokenLine(closed) : '') +
      settlementDetails(last) + (closed ? '<details><summary>Pushed Jobs by milestone</summary><div class="details-scroll">' + pushGroupsHtml(closed) + '</div></details>' : '');
  }
  function renderOverlay() {
    const mode = overlayMode();
    const key = [mode, state.phase, state.week, replaceOffer, upgradeView, upgradeSel, state.issue ? state.issue.id : '', state.tokens,
      state.draft ? state.draft.offered.map(function (c) { return c.familyId + c.rarity; }).join() : ''].join('|');
    if (key === lastOverlayKey) return;
    lastOverlayKey = key;
    const overlay = $('overlay');
    const dlg = $('dialog');
    $('app').inert = !!mode;
    if (!mode) { overlay.hidden = true; dlg.innerHTML = ''; return; }
    let html = '';
    const last = state.settlements[state.settlements.length - 1];
    if (mode === 'issue') {
      const iss = state.issue;
      const job = E.jobById(state, iss.jobId);
      html += '<h2 id="dlg-title">Issue: ' + esc(iss.title) + '</h2>';
      html += '<p><b>' + esc(job.id) + '</b> ' + esc(job.name) + ' (' + esc(job.hub) + ', ' + fmt(job.passings) + ' passings) &middot; Milestone: <b>' +
        esc(stageName(iss.stage)) + '</b>' + (iss.housing !== null && iss.housing >= 0 ? ' &middot; Housing ' + (iss.housing + 1) + ' of ' + job.housings : '') +
        ' &middot; ' + esc(E.clockView(state).day) + '</p><p>' + esc(iss.text) + ' The whole board is paused until you choose.</p><div class="options">';
      iss.options.forEach(function (o, i) {
        const kind = o.kind === 'risky' ? 'Risky' : 'Safe';
        html += '<div class="option ' + o.kind + '"><b>' + kind + ': ' + esc(o.label) + '</b><span class="meta">' +
          (o.kind === 'risky' ? Math.round(o.chance * 100) + '% / ' + (100 - Math.round(o.chance * 100)) + '% odds, rolled once when confirmed' : 'Guaranteed result') +
          '</span><ul>' + o.consequences.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join('') + '</ul>' +
          '<button data-issue="' + i + '">Choose ' + kind + ': ' + esc(o.label) + '</button></div>';
      });
      html += '</div>';
    } else if (mode === 'opening') {
      html += '<h2 id="dlg-title">Pick Your Starting Perk</h2><p>Choose one permanent perk before January Week 1. It equips immediately; ' +
        'the clock does not start until you press Start January Week 1. This pick happens once per run.</p><div class="cards">' +
        state.opening.offered.map(function (c, i) { return cardHtml(c, i, 'opening'); }).join('') + '</div>';
    } else if (mode === 'draft') {
      const m = E.monthView(state);
      html += weeklyHeader(last) + equippedSummary(false, last);
      html += '<h3>Pick a card for ' + esc(state.draft.rollover ? m.nextName + ' Week 1' : m.name + ' Week ' + (m.weekOfMonth + 1)) + '</h3>';
      html += draftTools();
      html += '<div class="cards">' + state.draft.offered.map(function (c, i) { return cardHtml(c, i); }).join('') + '</div>';
    } else if (mode === 'week-ready') {
      html += weeklyHeader(last) + equippedSummary(true, last) + '<p>Draft resolved. Reorder your queues before starting if needed.</p>';
    } else if (mode === 'upgrade') {
      html += '<h2 id="dlg-title">Upgrade Perk</h2><p>Costs ' + state.config.rerolls.upgradeCost + ' tokens and uses this draft pick. The perk goes up exactly one tier and takes effect from next week. ' +
        'Settled scores do not change.</p><div class="cards">';
      E.upgradeOptions(state).forEach(function (c) {
        const cur = E.describeCard(state, c);
        html += '<div class="card c-' + c.rarity + (upgradeSel === c.familyId ? ' selected' : '') + '"><div class="head"><span>' + esc(cur.stage) + '</span>' + rarityBadge(cur) +
          '</div><b>' + esc(cur.name) + '</b><div class="eff">' + esc(cur.effect) + '</div><button data-upsel="' + esc(c.familyId) + '">Preview upgrade</button></div>';
      });
      html += '</div>';
      if (upgradeSel) {
        const c = state.equipped.find(function (x) { return x.familyId === upgradeSel; });
        const cur = E.describeCard(state, c);
        const up = E.describeCard(state, { familyId: c.familyId, rarity: E.nextRarity(c.rarity) });
        html += '<div class="preview"><b>' + esc(cur.name) + '</b><div>Current ' + rarityBadge(cur) + ' ' + esc(cur.effect) + '</div>' +
          '<div>Upgraded ' + rarityBadge(up) + ' ' + esc(up.effect) + '</div></div>';
      }
      html += '<div class="actions"><button class="ghost" data-back="1">Back to offers</button>' +
        (upgradeSel ? '<button data-upconfirm="1">Confirm upgrade</button>' : '') + '</div>';
    } else if (mode === 'replace') {
      const d = E.describeCard(state, state.draft.offered[replaceOffer]);
      html += '<h2 id="dlg-title">Permanent perks are full (' + state.config.maxPermanentPerks + ')</h2><p>Replace which perk with <b>' +
        esc(d.name) + '</b> ' + rarityBadge(d) + '? ' + esc(d.effect) + '</p><div class="cards">';
      state.equipped.forEach(function (c) {
        const e = E.describeCard(state, c);
        html += '<div class="card c-' + (e.rarity || 'F') + '"><div class="head"><span>' + esc(e.stage) + '</span>' + rarityBadge(e) + '</div><b>' +
          esc(e.name) + '</b><div class="eff">' + esc(e.effect) + '</div><button data-replace="' + esc(c.familyId) + '">Replace ' + esc(e.name) + '</button></div>';
      });
      html += '</div><div class="actions"><button class="ghost" data-back="1">Back to draft</button></div>';
    } else if (mode === 'recap') {
      const r = state.recap || state.monthResults[state.monthResults.length - 1];
      const next = E.monthView(state).nextName;
      const lead = '<div class="kpis"><div class="kpi"><span>' + esc(r.month) + ' result</span>' + resultBadge(r) + '</div>' +
        '<div class="kpi"><span>Goal credit / target</span><b>' + fmt(r.goalCredit) + ' / ' + fmt(r.target) + '</b></div>' +
        '<div class="kpi"><span>Raw passings</span><b>' + fmt(r.rawPassings) + '</b></div>' +
        '<div class="kpi"><span>Pushed Jobs</span><b>' + r.pushes.length + '</b></div></div>' + tokenLine(r);
      const weekStats = '<h3>Week ' + E.monthView(state).weekOfMonth + ' stats</h3>' + settlementSummary(last) + '<p>Week ' + E.monthView(state).weekOfMonth + ' Jobs: ' +
        (last.lines.map(function (l) { return esc(l.jobId); }).join(', ') || 'none') + '</p>';
      const pushed = '<h3>Pushed Jobs by milestone</h3>' + pushGroupsHtml(r);
      if (!state.runComplete) {
        html += '<h2 id="dlg-title">' + esc(r.month) + ' closed</h2>' + lead +
          '<details><summary>Week ' + E.monthView(state).weekOfMonth + ' stats and pushed Jobs</summary><div class="details-scroll">' + weekStats + pushed + '</div></details>' +
          '<p>A miss does not end the run. ' + esc(next) + ' starts with fresh monthly counters. Outstanding raw shortfall and unfinished Jobs carry forward.</p>' +
          '<div class="actions"><button data-continue="1">Continue to ' + esc(next) + '</button></div>';
      } else {
        const year = E.fiscalYearView(state);
        const met = state.monthResults.filter(function (x) { return x.met; }).length;
        html += '<h2 id="dlg-title">Fiscal year closed</h2><p class="year-outcome"><b>' + (year.won ? 'ANNUAL GOAL MET' : 'ANNUAL GOAL MISSED') + '</b> &middot; ' + fmt(year.raw) + ' / ' + fmt(year.target) + ' raw passings' + (year.remaining ? ' &middot; Short by ' + fmt(year.remaining) : '') + '.</p><div class="kpis">' +
          '<div class="kpi"><span>Months met</span><b>' + met + ' of ' + state.monthResults.length + '</b></div>' +
          '<div class="kpi"><span>Annual raw passings</span><b>' + fmt(state.runTotals.rawPassings) + '</b></div>' +
          '<div class="kpi"><span>Annual goal credit</span><b>' + fmt(state.runTotals.goalCredit) + '</b></div>' +
          '<div class="kpi"><span>' + esc(r.month) + ' result</span>' + resultBadge(r) + '</div></div>' + tokenLine(r) +
          '<p>' + esc(r.month) + ': ' + fmt(r.goalCredit) + ' / ' + fmt(r.target) + ' goal credit, ' + fmt(r.rawPassings) + ' raw passings, ' + r.pushes.length + ' Job(s) unfinished.</p>' +
          '<details><summary>Monthly breakdown, ' + esc(r.month) + ' Week 4 stats, and unfinished Jobs</summary><div class="details-scroll">' + monthsTable() + weekStats + pushed + '</div></details>' +
          '<p>The prototype ends after ' + esc(r.month) + '; there is no final draft. Reload the page to start a new run.</p>' +
          '<div class="actions"><button data-hide-recap="1">View board</button></div>';
      }
    }
    if (mode === 'draft' || mode === 'week-ready' || mode === 'upgrade' || mode === 'replace') {
      const m = E.monthView(state);
      const start = mode === 'week-ready' ? '<button data-start-next>Start ' + esc(m.name) + ' Week ' + m.weekOfMonth + '</button>' : '';
      html = '<div class="report-body">' + html + '</div><div class="actions report-footer"><button class="ghost" data-minimize>Minimize to reorder queues</button>' + start + '</div>';
    }
    dlg.innerHTML = html;
    overlay.hidden = false;
    const first = dlg.querySelector('[data-start-next]') || dlg.querySelector('[data-minimize]') || dlg.querySelector('button:not(:disabled)');
    (first || dlg).focus();
  }

  $('dialog').addEventListener('click', function (ev) {
    const t = ev.target.closest('button');
    if (!t) return;
    const d = t.dataset;
    if (d.minimize !== undefined) {
      reportMinimized = true;
      render(); $('h-action').focus(); return;
    } else if (d.startNext !== undefined) {
      E.startWeek(state, Date.now());
    } else if (d.issue !== undefined) {
      const r = E.resolveIssue(state, Number(d.issue), Date.now());
      message = r.ok ? '' : r.reason;
    } else if (d.opening !== undefined) {
      const r = E.pickOpening(state, Number(d.opening));
      message = r.ok ? '' : r.reason;
    } else if (d.continue) {
      const r = E.continueToNextMonth(state);
      message = r.ok ? '' : r.reason;
    } else if (d.reroll) {
      const r = E.rerollDraft(state);
      message = r.ok ? '' : r.reason;
    } else if (d.upgradeOpen) {
      upgradeView = true; upgradeSel = null;
    } else if (d.upsel !== undefined) {
      upgradeSel = d.upsel;
    } else if (d.upconfirm) {
      const r = E.upgradePerk(state, upgradeSel);
      message = r.ok ? 'Upgraded to ' + r.to + '-tier; effective from next week.' : r.reason;
      upgradeView = false; upgradeSel = null;
    } else if (d.skip) {
      const r = E.skipDraft(state);
      message = r.ok ? 'Draft skipped; build unchanged.' : r.reason;
    } else if (d.pick !== undefined) {
      const r = E.pickCard(state, Number(d.pick));
      if (r.needsReplace) replaceOffer = Number(d.pick);
      else message = r.ok ? '' : r.reason;
    } else if (d.replace !== undefined) {
      const r = E.pickCard(state, replaceOffer, d.replace);
      message = r.ok ? '' : r.reason;
      replaceOffer = null;
    } else if (d.back) { replaceOffer = null; upgradeView = false; upgradeSel = null; }
    else if (d.hideRecap) recapHidden = true;
    render();
  });

  function draftTools() {
    const max = state.config.rerolls.maxTokens;
    const rerollNote = state.draft.rerolled ? 'Already rerolled this draft' : state.tokens < 1 ? 'No tokens' : 'Spends 1 token; replaces all three offers';
    let html = '<div class="draft-tools"><span class="tokens" aria-label="Tokens">Tokens: <b>' + state.tokens + ' / ' + max + '</b></span>' +
      '<button class="ghost" data-reroll="1"' + (state.draft.rerolled || state.tokens < 1 ? ' disabled' : '') + ' title="' + esc(rerollNote) + '">Reroll offers (1 token)</button>';
    const cost = state.config.rerolls.upgradeCost;
    if (E.upgradeOptions(state).length) html += '<button class="ghost" data-upgrade-open="1"' + (state.tokens < cost ? ' disabled' : '') + '>Upgrade Perk (' + cost + ' tokens)</button>';
    if (state.equipped.length >= state.config.maxPermanentPerks) html += '<button class="ghost" data-skip="1">Skip Draft (keep build)</button>';
    return html + '<span class="meta">' + esc(rerollNote) + '</span></div>';
  }

  function tokenLine(r) {
    const a = r.tokenAward;
    if (!a) return '';
    const text = a.status === 'earned' ? 'Token earned: raw passings ' + fmt(r.rawPassings) + ' beat the ' + fmt(r.target) + ' target. Bank: ' + a.tokensAfter + ' / ' + a.maxTokens + '.'
      : a.status === 'bankFull' ? 'Raw passings beat the target, but the token bank was already full (' + a.maxTokens + ' / ' + a.maxTokens + ').'
        : 'No token: raw passings ' + fmt(r.rawPassings) + ' did not exceed the ' + fmt(r.target) + ' target (bonus credit does not count). Bank: ' + a.tokensAfter + ' / ' + a.maxTokens + '.';
    return '<p class="token-line">' + esc(text) + '</p>';
  }

  // Non-blocking result of the last issue choice.
  function renderNotice() {
    const r = state.lastIssueResult;
    if (!r || r.id === lastNoticeId) return;
    lastNoticeId = r.id;
    const o = r.outcome;
    const head = o.kind === 'safe' ? 'Safe choice' : 'Risky choice: ' + (o.success ? 'SUCCESS' : 'FAILURE') + ' (' + Math.round(r.options[r.choice].chance * 100) + '% success odds)';
    $('notice').innerHTML = '<b>' + esc(r.jobId) + ' ' + esc(r.title) + ' - ' + esc(head) + '.</b> ' + esc(o.label) + ': ' + esc(o.consequences.join(' ')) +
      ' <button class="mini" data-dismiss="1">Dismiss</button>';
    $('notice').hidden = false;
  }
  $('notice').addEventListener('click', function (ev) { if (ev.target.closest('[data-dismiss]')) $('notice').hidden = true; });

  // Keep Tab focus inside the open dialog.
  document.addEventListener('keydown', function (ev) {
    if ($('overlay').hidden) return;
    if (ev.key === 'Escape' && hasReport()) { reportMinimized = true; render(); $('h-action').focus(); return; }
    if (ev.key !== 'Tab') return;
    const items = Array.prototype.slice.call($('dialog').querySelectorAll('button:not(:disabled), select, summary, [tabindex="0"]')).filter(el => el.getClientRects().length);
    if (!items.length) return;
    const i = items.indexOf(document.activeElement);
    if (ev.shiftKey && (i <= 0)) { items[items.length - 1].focus(); ev.preventDefault(); }
    else if (!ev.shiftKey && (i === items.length - 1 || i < 0)) { items[0].focus(); ev.preventDefault(); }
  });

  // ---------- stage settings (rendered once; edits change base values) ----------
  function renderSettings() {
    let html = '<table><tr><th>Department</th><th>Base slots</th><th>Base speed</th></tr>';
    state.config.stages.forEach(function (s, i) {
      html += '<tr><td>' + esc(s.name) + '</td><td><input type="number" min="0" step="1" data-i="' + i + '" data-k="slots" value="' + s.slots + '"></td>' +
        '<td><input type="number" min="0" step="0.1" data-i="' + i + '" data-k="speed" value="' + s.speed + '"></td></tr>';
    });
    html += '</table><p>Week length ' + state.config.weekSeconds + 's (<code>?week=SECONDS</code>). Seeds: arrivals ' + state.seeds.arrivals +
      ', issues ' + state.seeds.issues + ', draft ' + state.seeds.draft + ', opening ' + state.seeds.opening + ' (<code>?seed=N</code> or <code>?arrivalsSeed=</code>, <code>?issuesSeed=</code>, <code>?draftSeed=</code>, <code>?openingSeed=</code>). ' +
      'Issue chance ' + state.config.issues.chance + ' (<code>?issueChance=1</code>). Defaults live in <code>src/config.js</code>.</p>';
    $('settings-body').innerHTML = html;
  }
  $('settings-body').addEventListener('change', function (ev) {
    const t = ev.target;
    if (!t.dataset.k) return;
    const v = Number(t.value);
    if (!isFinite(v) || v < 0) { t.value = state.config.stages[t.dataset.i][t.dataset.k]; return; }
    state.config.stages[t.dataset.i][t.dataset.k] = t.dataset.k === 'slots' ? Math.floor(v) : v;
    render();
  });

  // ---------- Follow Up bubbles ----------
  // One fixed layer outside #app and the board (aria-hidden, pointer-events: none), so clock refreshes never touch
  // bubbles, the stable card/button DOM is unchanged, and elementFromPoint (Crew Check-In) sees through them.
  const fxLayer = $('fx-layer');
  const bubbles = [];
  function removeBubble(el) { const i = bubbles.indexOf(el); if (i >= 0) bubbles.splice(i, 1); el.remove(); }
  function showBubble(text, x, y) {
    if (!text) return; // nothing credited: no bubble
    const el = document.createElement('div');
    el.className = 'fx-bubble';
    el.textContent = text;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    FB.pushCapped(bubbles, el).forEach(function (old) { old.remove(); }); // cap: drop the oldest
    fxLayer.appendChild(el);
    el.addEventListener('animationend', function () { removeBubble(el); });
    setTimeout(function () { removeBubble(el); }, 1200); // fallback if animations never run
  }
  // Keyboard and hover autoclicks: near the top-center of the card, with a small random sideways offset.
  // Math.random is presentation-only; the game's seeded RNG streams are untouched.
  function bubbleAtCard(button, text) {
    const r = (button.closest('.job') || button).getBoundingClientRect();
    showBubble(text, r.left + r.width / 2 + (Math.random() * 2 - 1) * Math.min(24, r.width / 4), r.top + 14);
  }

  // ---------- perk tooltips ----------
  // One shared element outside #app (so it also works over the report dialog), pointer-events: none.
  // Shown for the hovered chip, else the focused chip; hidden on leave, blur, Escape, or when its chip goes away.
  const tipEl = $('perk-tip');
  let tipHover = null, tipFocus = null, tipShown = null, tipDismissed = null;
  function tipHtml(t) {
    return '<b>' + esc(t.name) + '</b><div class="tip-meta">' + esc(t.rarity) + ' &middot; ' + esc(t.stage) + '</div>' +
      '<div>' + esc(t.effect) + '</div><div class="tip-meta">Trigger: ' + esc(t.trigger) + '</div>' +
      '<div class="tip-meta">' + esc(t.expires || t.duration) + '</div>';
  }
  function placeTip(anchor) {
    const r = anchor.getBoundingClientRect(), gap = 6, pad = 8;
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    // Below the chip if it fits, else above; never over the chip itself. Clamp sideways inside the viewport.
    const top = r.bottom + gap + h <= vh - pad ? r.bottom + gap : r.top - gap - h >= pad ? r.top - gap - h : Math.max(pad, vh - pad - h);
    const left = Math.min(Math.max(pad, r.left + r.width / 2 - w / 2), Math.max(pad, vw - pad - w));
    tipEl.style.left = Math.round(left) + 'px';
    tipEl.style.top = Math.round(top) + 'px';
  }
  function syncTip() {
    const usable = el => el && el.isConnected && !el.closest('[inert]') ? el : null;
    tipHover = usable(tipHover); tipFocus = usable(tipFocus);
    const target = tipHover || tipFocus;
    if (!target || target === tipDismissed) { tipEl.hidden = true; tipShown = null; return; }
    if (target !== tipShown) {
      const d = target.dataset;
      tipEl.innerHTML = tipHtml(FB.perkTooltip(E, state, { familyId: d.perk, rarity: d.rarity || null }, d.slot, Number(d.week) || null));
      tipEl.hidden = false;
      tipShown = target;
    }
    placeTip(target);
  }
  const perkChip = el => el && el.closest ? el.closest('.chip[data-perk]') : null;
  document.addEventListener('pointerover', function (ev) {
    if (ev.pointerType === 'touch') return;
    const c = perkChip(ev.target);
    if (c !== tipHover) { tipHover = c; if (c) tipDismissed = null; syncTip(); }
  });
  document.addEventListener('pointerout', function (ev) { if (!ev.relatedTarget && tipHover) { tipHover = null; syncTip(); } });
  document.addEventListener('focusin', function (ev) { const c = perkChip(ev.target); tipFocus = c; if (c) tipDismissed = null; syncTip(); });
  document.addEventListener('focusout', function (ev) { if (ev.target === tipFocus) { tipFocus = null; syncTip(); } });
  document.addEventListener('scroll', function () { if (tipShown) syncTip(); }, true);
  window.addEventListener('blur', function () { tipHover = null; syncTip(); });
  // Escape closes a visible tooltip first (capture phase), without also minimizing the report.
  window.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && tipShown) { tipDismissed = tipShown; syncTip(); ev.stopPropagation(); ev.preventDefault(); }
  }, true);

  // ---------- loop ----------
  function render() { renderHud(); renderPerks(); renderYear(); renderNotice(); renderBoard(); renderOverlay(); syncTip(); if (state.paused || state.issue || state.phase !== 'running') forgetPointer(); }
  // autoActive: Crew Check-In's timer is running for hoverButton (the only state a replacement pickup can follow).
  let pointer = null, hoverButton = null, nextAutoAt = 0, autoActive = false;
  const pickup = PM.hover.createPickup();
  let pickupButton = null;
  function forgetPointer() { pointer = null; hoverButton = null; autoActive = false; pickup.cancel(); }
  document.addEventListener('pointermove', function (ev) {
    pickup.pointerMoved(ev.clientX, ev.clientY); // any real movement cancels a pending pickup
    const button = ev.target.closest('.job-follow:not(:disabled)');
    if (ev.pointerType === 'touch' || !button) { forgetPointer(); return; }
    pointer = [ev.clientX, ev.clientY];
    if (hoverButton !== button) { hoverButton = button; nextAutoAt = 0; autoActive = false; }
  });
  document.addEventListener('pointerout', ev => { if (!ev.relatedTarget) forgetPointer(); });
  window.addEventListener('blur', forgetPointer);
  // What sits under the pointer's last position once the pickup wait is over (see src/hover.js).
  function candidateAt(x, y) {
    const el = document.elementFromPoint(x, y);
    const card = el && el.closest('#board [data-job]');
    if (!card) return null;
    const v = E.followUpView(state, card.dataset.job);
    const button = el.closest('.job-follow');
    pickupButton = button && !button.disabled && button.dataset.followUp === card.dataset.job && button.dataset.followStage === v.stage ? button : null;
    return { jobId: card.dataset.job, stage: v.stage, active: !!pickupButton, available: v.available, autoHz: v.autoHz };
  }
  // The bound job failed its own checks. If Crew Check-In was running and the job's card is no longer under the
  // still pointer (it finished Construction, moved, or disappeared), arm a pickup; otherwise (e.g. the same job is
  // still there but inactive) just stop. Either way nothing is clicked now and no time is caught up later.
  function lostTarget(now, jobId) {
    const at = pointer, wasActive = autoActive;
    forgetPointer();
    if (!wasActive || !at) return;
    const under = document.elementFromPoint(at[0], at[1]);
    const underCard = under && under.closest('[data-job]');
    if (underCard && underCard.dataset.job === jobId) return;
    pickup.arm(now, jobId, at[0], at[1]);
  }
  function autoFollowUp(now) {
    if (hoverButton) pickup.cancel(); // normal hover handling has taken over
    if (pickup.isPending()) {
      if (document.hidden || !document.hasFocus() || !$('overlay').hidden) { forgetPointer(); return; }
      const at = pickup.position();
      const r = pickup.poll(now, () => candidateAt(at[0], at[1]));
      if (r.state === 'pickup') { pointer = at; hoverButton = pickupButton; nextAutoAt = 0; autoActive = false; }
      return; // a picked-up job starts like a fresh hover: first autoclick one gap from the next tick
    }
    if (!pointer || !hoverButton || document.hidden || !document.hasFocus() || !$('overlay').hidden) { forgetPointer(); return; }
    const {followUp: id, followStage: stage} = hoverButton.dataset;
    const atPointer = document.elementFromPoint(pointer[0], pointer[1]);
    if (atPointer !== hoverButton || hoverButton.disabled) { lostTarget(now, id); return; }
    const v = E.followUpView(state, id);
    if (!v.available || !v.autoHz || v.stage !== stage) { lostTarget(now, id); return; }
    const gap = 1000 / v.autoHz;
    if (!nextAutoAt) { nextAutoAt = now + gap; autoActive = true; return; }
    if (now >= nextAutoAt) {
      const r = E.followUp(state, id, now, stage);
      if (r.ok) bubbleAtCard(hoverButton, FB.creditLabel(r.workDays));
      nextAutoAt = Math.max(nextAutoAt + gap, now + 50);
      render(); // update the board first so lostTarget sees what is under the pointer now
      if (E.followUpView(state, id).stage !== stage) lostTarget(now, id);
    }
  }
  function tick() { const now = Date.now(); E.syncClock(state, now); render(); autoFollowUp(now); }
  document.addEventListener('visibilitychange', function () { forgetPointer(); if (!document.hidden) tick(); });
  renderSettings();
  render();
  setInterval(tick, 200);
})();
