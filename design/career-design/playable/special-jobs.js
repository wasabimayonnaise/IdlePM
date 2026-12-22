// Special Jobs mockup. The board behind is a still of the real game; only the special Job is live.
(function () {
  const PHONE = !!window.TABS, $ = s => document.querySelector(s);
  const STAGES = [['ce', 'CAP'], ['design', 'DES'], ['permit', 'PER'], ['construction', 'CON'], ['activation', 'ACT']];
  const HITS = 20, DASH_EVERY = 4, DRIFT = PHONE ? 170 : 270; // Rework's drift, px a second
  const HP = [320, 400, 400, 600, 320];
  // Week length 120 / 90 / 45 s, so one click is worth 3 / 4 / 8 (the same per game week at every speed).
  const SPEEDS = { slow: 3, medium: 4, fast: 8 }, WEEK = { slow: 120, medium: 90, fast: 45 };
  let speed = 'fast', auto = false, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let J = null, el = null, last = 0, autoT = 0, bonus = 4196;
  const fx = document.createElement('div'); fx.id = 'fx'; document.body.append(fx);
  const base = {}; if (!PHONE) STAGES.forEach(s => base[s[0]] = $('#col-' + s[0] + ' .trough').innerHTML);
  const fmt = n => Math.round(n).toLocaleString('en-US');
  const R = (a, b) => a + Math.random() * (b - a);

  function resetBoard(stage) {
    if (PHONE) { const t = TABS[stage || 'construction']; $('#stage-tabs').outerHTML = t.nav; $('#board').outerHTML = t.board; }
    else STAGES.forEach(s => $('#col-' + s[0] + ' .trough').innerHTML = base[s[0]]);
  }
  function setBonus(add) {
    const old = fmt(bonus); bonus += add;
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
    while (n = w.nextNode()) if (n.data.trim() === old) n.data = fmt(bonus);
  }
  function post(m) { parent.postMessage(m, '*'); }

  // ---------- effects ----------
  function gone(e, kf, o) { fx.append(e); const a = e.animate(kf, Object.assign({ fill: 'forwards' }, o)); a.onfinish = () => e.remove(); return a; }
  function mk(cls, css, html) { const e = document.createElement('div'); e.className = cls; e.style.cssText = css || ''; if (html) e.innerHTML = html; return e; }
  function num(x, y, t, c, s) {
    const e = mk('num', 'left:' + (x + R(-14, 14)) + 'px;top:' + (y - 20) + 'px;color:' + c + ';font-size:' + (s || 26) + 'px', t), dx = R(-26, 26);
    gone(e, calm ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: 'translate(-50%,0) scale(1.5)', opacity: 1 }, { transform: 'translate(calc(-50% + ' + dx / 2 + 'px),-34px) scale(1)', opacity: 1, offset: .5 }, { transform: 'translate(calc(-50% + ' + dx + 'px),-70px) scale(.9)', opacity: 0 }], { duration: 480, easing: 'ease-out' });
  }
  function sparks(x, y, n, c, far) {
    if (calm || fx.childElementCount > 160) return;
    for (let i = 0; i < n; i++) {
      const a = R(0, 360), d = R(.4, 1) * (far || 60), e = mk('spark', 'left:' + x + 'px;top:' + y + 'px;width:' + R(8, 26) + 'px;background:' + c);
      gone(e, [{ transform: 'rotate(' + a + 'deg) translateX(6px)', opacity: 1 }, { transform: 'rotate(' + a + 'deg) translateX(' + d + 'px) scaleX(.2)', opacity: 0 }], { duration: R(260, 620), easing: 'cubic-bezier(.1,.7,.3,1)' });
    }
  }
  function jolt(e, p) {
    if (calm) return;
    const x = R(-p, p), y = R(-p, p) * .6, r = R(-1, 1) * p * .22;
    e.animate([{ transform: 'translate(' + x + 'px,' + y + 'px) rotate(' + r + 'deg) scale(.98)' }, { transform: 'translate(' + -x / 2 + 'px,' + -y / 2 + 'px)' }, { transform: 'none' }], { duration: 130 });
  }
  function quake(p) {
    if (calm) return;
    const k = []; for (let i = 0; i < 9; i++) { const f = p * (1 - i / 9); k.push({ transform: 'translate(' + R(-f, f) + 'px,' + R(-f, f) + 'px)' }); } k.push({ transform: 'none' });
    $('#app').animate(k, { duration: 420 });
  }
  function flash(c, o) { gone(mk('flash', 'background:' + c), [{ opacity: calm ? 0 : o }, { opacity: 0 }], { duration: 320 }); }
  function band(t, s, cls) {
    const e = mk('band ' + (cls || ''), '', t + '<small>' + s + '</small>');
    gone(e, calm ? [{ opacity: 0 }, { opacity: 1, offset: .1 }, { opacity: 1, offset: .85 }, { opacity: 0 }]
      : [{ transform: 'translateX(-110%) rotate(-4deg)' }, { transform: 'translateX(0) rotate(-4deg)', offset: .16, easing: 'linear' }, { transform: 'translateX(1.5%) rotate(-4deg)', offset: .84, easing: 'ease-in' }, { transform: 'translateX(110%) rotate(-4deg)' }], { duration: 1700, easing: 'cubic-bezier(.1,.8,.2,1)' });
  }
  function stamp(t, s, k) {
    const e = mk('big', '--k:' + k, t + '<small>' + s + '</small>'), at = 'translate(-50%,-50%) rotate(-7deg)';
    gone(e, calm ? [{ transform: at, opacity: 0 }, { transform: at, opacity: 1, offset: .08 }, { transform: at, opacity: 1, offset: .9 }, { transform: at, opacity: 0 }]
      : [{ transform: at + ' scale(3.2)', opacity: 0 }, { transform: at + ' scale(.94)', opacity: 1, offset: .08 }, { transform: at, offset: .12 }, { transform: at, opacity: 1, offset: .9 }, { transform: at + ' scale(1.05)', opacity: 0 }], { duration: 2600 });
    setTimeout(() => { quake(16); flash(k, .35); for (let i = 0; i < 4; i++) sparks(innerWidth / 2 + R(-200, 200) * (PHONE ? .5 : 1), innerHeight * .48, 14, i % 2 ? k : '#FFD54A', PHONE ? 220 : 420); }, calm ? 0 : 200);
  }
  const mid = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

  // ---------- tiles ----------
  function tile(cls, html, label) {
    const d = document.createElement('div'); d.className = 'job sj ' + cls + (calm ? ' rm' : '');
    d.innerHTML = '<button type="button" class="tile" aria-label="' + label + '">' + html + '</button><span class="corner a"></span><span class="corner b"></span>';
    const b = d.firstChild; let quiet = 0;
    b.addEventListener('pointerdown', e => { quiet = Date.now(); hit(e.clientX, e.clientY); });
    b.addEventListener('click', e => { if (e.detail === 0 || Date.now() - quiet > 900) { const m = mid(b); hit(m[0], m[1]); } });
    b.addEventListener('keydown', e => { if (e.repeat) e.preventDefault(); });
    return d;
  }
  function place() { // puts the tile in its milestone, in the place of an open slot (or of the last active Job)
    resetBoard(STAGES[J.stage][0]);
    const t = $('#col-' + STAGES[J.stage][0] + ' .trough'), open = t.querySelector('.slot-open'), jobs = t.querySelectorAll(':scope > .job');
    const first = t.querySelector(':scope > .job, :scope > .slot-open');
    const drop = open || (jobs.length > 1 ? jobs[jobs.length - 1] : null);
    t.insertBefore(el, first); if (drop) drop.remove();
    if (!calm) el.animate([{ transform: 'translateX(-60px) scale(.9)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,1.4,.4,1)' });
  }
  function head(id, n, name) { return '<span class="t-top"><span class="tile-id">' + id + '</span><span class="tile-number">' + n + '</span></span><span class="t-name">' + name + '</span>'; }

  const SKULL = '<svg class="skull" viewBox="0 0 120 96" aria-hidden="true"><path d="M22 40L30 16L48 5L74 5L92 17L99 40L94 58L84 63L82 77L38 77L36 63L26 58Z"/>' +
    '<path class="ln2" d="M66 5L60 15L68 21L63 30M88 22L95 40M84 21L90 38M80 20L84 32M44 67V77M52 67V77M60 67V77M68 67V77M76 67V77"/><path class="hole" d="M33 34L55 40L52 55L38 55ZM88 34L66 40L69 55L83 55ZM60.500 54L66 64L55 64Z"/>' +
    '<path class="eye" d="M42 43h7v7h-7zM72 43h7v7h-7z"/><g class="jaw"><path d="M39 82L81 82L76 96L45 96Z"/><path class="ln2" d="M48 82V89M56 82V89M64 82V89M72 82V89"/></g></svg>';
  const HAND = '<path d="M1 3h13v9H1zM16 4h15v7H16zM0 15h15v9H0zM17 16h17v7H17zM1 27h14v9H1zM17 28h15v7H17zM3 39h11v8H3zM16 40h12v6H16z"/>';
  function bones(x, y, n, far) { // bones knocked loose
    if (calm) return;
    for (let i = 0; i < n; i++) { const dx = R(-far, far), up = R(40, 130); gone(mk('flybone', 'left:' + x + 'px;top:' + y + 'px'), [{ transform: 'none' }, { transform: 'translate(' + dx * .6 + 'px,' + -up + 'px) rotate(' + R(120, 300) + 'deg)', offset: .4, easing: 'ease-in' }, { transform: 'translate(' + dx + 'px,260px) rotate(' + R(400, 800) + 'deg)', opacity: 0 }], { duration: R(700, 1100), easing: 'ease-out' }); }
  }

  const start = {
    escalation() {
      J = { kind: 'escalation', stage: 0, hp: HP.slice(), work: 0, due: 15 };
      el = tile('boss', '<span class="tag"><span>ESCALATION</span><b class="due"></b></span>' + head('JOB-25118', 318, 'Granite Park Rd Rebuild') +
        '<span class="lab"><span>HP</span><span class="hpn"></span></span><span class="hp">' + '<span><i></i></span>'.repeat(12) + '</span>' +
        '<span class="lab work"><span class="wt"></span></span><span class="t-bars"><span class="seg"><i class="wk"></i></span></span>' +
        '<span class="path">' + STAGES.map(s => '<em>' + s[1] + '</em>').join('') + '</span>', 'Escalation, Job-25118: press to do damage');
      band('ESCALATION', 'JOB-25118 · DUE IN 3 WEEKS'); quake(8); place();
    },
    golden() {
      J = { kind: 'golden', stage: 0, pts: 0, work: 0 };
      el = tile('gold', '<span class="tag"><span>★ GOLDEN</span><b class="gt"></b></span>' + head('JOB-25124', 132, 'Harbor Lane Infill') +
        '<span class="mult"><strong></strong><span class="gb"></span></span><span class="meter"><i></i><u style="left:33.3%"></u><u style="left:66.6%"></u></span>' +
        '<span class="lab work"><span class="wt"></span></span><span class="t-bars"><span class="seg"><i class="wk" style="background:var(--gold)"></i></span></span>', 'Golden Job-25124: press to raise its bonus');
      place(); const m = mid(el); sparks(m[0], m[1], 30, '#FFD54A', 170); flash('#FFD54A', .16);
    },
    rework() {
      resetBoard('construction');
      const b = bounds(), dir = Math.random() < .5 ? 1 : -1;
      J = { kind: 'rework', hits: 0, t: 20, x: (b.l + b.r) / 2, y: (b.t + b.b) / 2, vx: DRIFT * .82 * dir, vy: DRIFT * .57 };
      el = tile('rework', '<span class="tag"><span>REWORK</span><b class="cd"></b></span>' + head('JOB-25087', 155, 'Copper Creek Loop · 4 housings') +
        '<span class="lab"><span class="hl"></span></span><span class="hits">' + '<span></span>'.repeat(HITS) + '</span><span class="clock"><i></i></span>', 'Rework, Job-25087: press ' + HITS + ' times to clear it');
      el.append(mk('rays')); document.body.append(el); move();
el.firstChild.insertAdjacentHTML('beforeend', SKULL);
      el.insertAdjacentHTML('beforeend', '<svg class="hand" viewBox="0 0 34 52" aria-hidden="true">' + HAND + '</svg><svg class="hand r" viewBox="0 0 34 52" aria-hidden="true">' + HAND + '</svg>');
      if (!calm) { // it claws its way up through a crack in the sheet
        J.wait = .55; const h = el.offsetHeight, y = J.y + h;
        gone(mk('', 'position:absolute;left:' + (J.x + el.offsetWidth / 2 - 160) + 'px;top:' + (y - 20) + 'px', '<svg class="crack" viewBox="0 0 320 40"><path d="M0 22L38 16L62 27L104 12L140 25L178 14L214 28L252 15L284 24L320 18M104 12L92 0M214 28L228 40M62 27L50 38"/></svg>'), [{ opacity: 0 }, { opacity: 1, offset: .1 }, { opacity: 1, offset: .7 }, { opacity: 0 }], { duration: 900 });
        el.animate([{ clipPath: 'inset(-130px -260px 0 -260px)' }, { clipPath: 'inset(-130px -260px 0 -260px)' }], { duration: 550 });
        const up = k => 'translateY(' + (h + 110) * k + 'px)';
        for (const c of [el.firstChild, ...el.querySelectorAll('.hand')]) { const f = c.classList.contains('r') ? ' scaleX(-1)' : ''; c.animate([{ transform: up(1) + f }, { transform: up(.62) + f, offset: .3 }, { transform: up(.66) + f, offset: .42 }, { transform: up(.25) + f, offset: .68 }, { transform: up(.29) + f, offset: .76 }, { transform: up(0) + f }], { duration: 550, easing: 'ease-out' }); }
        quake(6); for (let i = 0; i < 3; i++) sparks(J.x + R(20, 200), y, 9, '#EFE8D2', 90);
      }
    }
  };
  function begin(kind) {
    clear(); window.gemsOn = kind === 'crystals';
    if (gemsOn) { resetBoard('construction'); Gems.fromJob(); return; }
    start[kind](); draw();
  }
  function clear() { if (el) el.remove(); el = J = null; fx.innerHTML = ''; }
  function bounds() { // the board between the milestone badges and the dock: never over a button
    const r = $('#col-construction .trough').getBoundingClientRect(), d = $('#dock').getBoundingClientRect(), w = PHONE ? 220 : 236, h = 226, p = 22;
    return { l: PHONE ? r.left + p : 40, r: (PHONE ? r.right : innerWidth - 40) - w - p, t: r.top + 88, b: Math.min(r.bottom, d.top) - h };
  }
  function move() { el.style.transform = 'translate(' + J.x + 'px,' + J.y + 'px) rotate(' + (calm ? 0 : -3) + 'deg)'; }

  // ---------- a hit ----------
  function hit(x, y, byAuto) {
    if (!J || J.over) return;
    const v = byAuto ? 3 : SPEEDS[speed], b = el.firstChild;
    if (J.kind === 'escalation') {
      if (J.hp[J.stage] <= 0) return;
      const was = Math.ceil(J.hp[J.stage] / HP[J.stage] * 12), cells = el.querySelectorAll('.hp span');
      J.hp[J.stage] = Math.max(0, J.hp[J.stage] - v);
      const now = Math.ceil(J.hp[J.stage] / HP[J.stage] * 12);
      num(x, y, '−' + v, byAuto ? '#B79BFF' : '#fff', byAuto ? 16 : R(19, 25)); if (!byAuto) { sparks(x, y, 5, '#FF4D6D'); jolt(b, 5); }
      for (let i = now; i < was; i++) { // a piece of the HP bar breaks off
        const r = cells[i].getBoundingClientRect(), c = mk('chunk', 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px');
        if (!calm) gone(c, [{ transform: 'none', opacity: 1 }, { transform: 'translate(' + R(10, 40) + 'px,-26px) rotate(60deg)', offset: .3 }, { transform: 'translate(' + R(30, 90) + 'px,190px) rotate(300deg)', opacity: 0 }], { duration: 750, easing: 'ease-in' });
        jolt(b, 11);
      }
      if (J.hp[J.stage] === 0) { const m = mid(el); num(m[0], m[1], 'BROKEN!', '#FFB0BF', 34); sparks(m[0], m[1], 26, '#FF4D6D', 170); quake(7); }
    } else if (J.kind === 'golden') {
      if (J.pts >= 800) { sparks(x, y, 4, '#FFE28A', 80); return; }
      const step = Math.floor(J.pts / 800 * 3); J.pts = Math.min(800, J.pts + v);
      num(x, y, '+' + (132 * 1.5 * v / 800).toFixed(1), byAuto ? '#B79BFF' : '#FFD54A', byAuto ? 13 : 14 + 8 * J.pts / 800);
      if (!byAuto) { sparks(x, y, 6 + Math.round(8 * J.pts / 800), '#FFD54A', 60 + 70 * J.pts / 800); jolt(b, 2.5); }
      const m = mid(el);
      if (J.pts >= 800) { band('3× GOLDEN', 'MAXED: THE BIGGEST BONUS THIS JOB CAN PAY', 'g'); flash('#FFD54A', .4); quake(9); sparks(m[0], m[1], 60, '#FFD54A', PHONE ? 240 : 380); }
      else if (Math.floor(J.pts / 800 * 3) > step) { sparks(m[0], m[1], 24, '#FFE28A', 160); num(m[0], m[1] - 40, '×' + mult().toFixed(1), '#FFD54A', 44); }
    } else {
      if (J.dash) return;
      J.hits++; sparks(x, y, 7, '#EFE8D2', 90); bones(x, y, 1, 150); jolt(b, 9);
      const a = Math.atan2(J.vy, J.vx) + R(-.9, .9); J.vx = Math.cos(a) * DRIFT; J.vy = Math.sin(a) * DRIFT;
      if (J.hits >= HITS) end('win');
      else if (J.hits % DASH_EVERY === 0 && !calm) dash();
    }
    draw();
  }
  function dash() { // it breaks away to a far part of the board, and can't be hit on the way
    const b = bounds(); let x, y, best = -1;
    for (let i = 0; i < 12; i++) { const px = R(b.l, b.r), py = R(b.t, b.b), d = Math.hypot(px - J.x, py - J.y); if (d > best) { best = d; x = px; y = py; } }
    J.dash = { t: 0, x0: J.x, y0: J.y, x: x, y: y }; const m = mid(el); sparks(m[0], m[1], 16, '#EFE8D2', 130);
  }
  const mult = () => 1.5 + 1.5 * J.pts / 800;

  function end(how) {
    J.over = true; const k = J.kind, e = el, m = mid(el);
    const gems = how !== 'win' ? 0 : k === 'escalation' ? 3 : k === 'rework' || J.pts >= 800 ? 1 : 0;
    if (gems) setTimeout(() => Gems.drop(m[0], m[1], gems), calm ? 0 : 500);
    if (k === 'escalation' && how === 'win') { stamp('BOSS CLEARED', '+500 bonus passings', '#5BE38A'); sparks(m[0], m[1], 50, '#FF4D6D', 300); setBonus(500); e.remove(); }
    else if (k === 'escalation') { e.className = 'job'; e.innerHTML = '<div class="tile">' + head('JOB-25118', 318, 'Granite Park Rd Rebuild · North Yard') + '<span class="t-bars"><span class="seg"><i style="width:35%"></i></span></span><span class="t-foot"><span class="t-status s-plain">Now a normal Job</span></span></div>'; num(m[0], m[1], 'BONUS MISSED', '#D6CEF5', 24); }
    else if (k === 'golden') { const g = 132 * (mult() - 1); stamp('×' + mult().toFixed(1) + ' GOLDEN', '+' + fmt(g) + ' bonus passings', '#FFD54A'); setBonus(Math.round(g)); e.remove(); }
    else if (how === 'win') { stamp('LAID TO REST', '155 passings kept', '#5BE38A'); bones(m[0], m[1], 26, PHONE ? 200 : 420); e.remove(); }
    else { stamp('IT GOT AWAY', '−155 passings · rises next month', '#FF6B7A'); e.remove(); }
    post({ over: k, how: how });
  }

  function draw() {
    if (!J || J.over) return;
    const q = s => el.querySelector(s), txt = (s, t) => { const n = q(s); if (n.textContent !== t) n.textContent = t; };
    if (J.kind === 'escalation') {
      const h = J.hp[J.stage], f = h / HP[J.stage];
      txt('.due', 'DUE ' + Math.max(0, Math.ceil(J.due)) + ' DAYS'); txt('.hpn', h + ' / ' + HP[J.stage]);
      el.querySelectorAll('.hp i').forEach((c, i) => c.style.width = Math.max(0, Math.min(1, f * 12 - i)) * 100 + '%');
      el.querySelectorAll('.path em').forEach((c, i) => c.className = i < J.stage ? 'ok' : i === J.stage ? 'now' : '');
      el.style.setProperty('--hatch', (.06 + .3 * (1 - f)).toFixed(2)); el.classList.toggle('low', f > 0 && f < .2); el.classList.toggle('hold', J.work >= 1 && h > 0);
      txt('.wt', J.work >= 1 ? 'WORK DONE: HP LEFT' : h ? 'WORK' : 'HP GONE: FINISHING WORK'); q('.wk').style.width = Math.min(1, J.work) * 100 + '%';
    } else if (J.kind === 'golden') {
      const g = J.pts / 800; el.style.setProperty('--g', g.toFixed(3)); el.classList.toggle('max', g >= 1);
      txt('.gt', g >= 1 ? 'MAXED' : 'CLICK FOR MORE'); txt('.mult strong', '×' + mult().toFixed(g >= 1 ? 1 : 2)); txt('.gb', '+' + fmt(132 * (mult() - 1)) + ' bonus');
      q('.meter i').style.width = g * 100 + '%'; txt('.wt', STAGES[J.stage][1] + ' WORK'); q('.wk').style.width = Math.min(1, J.work) * 100 + '%';
    } else {
      txt('.cd', Math.max(0, Math.ceil(J.t)) + 's'); txt('.hl', (HITS - J.hits) + (J.hits === HITS - 1 ? ' BONE LEFT' : ' BONES LEFT'));
      el.querySelectorAll('.hits span').forEach((c, i) => c.className = i < J.hits ? 'x' : ''); q('.clock i').style.width = Math.max(0, J.t / 20) * 100 + '%'; el.classList.toggle('late', J.t < 6);
    }
  }

  function tick(now) {
    const dt = Math.min(.1, (now - last) / 1000 || 0); last = now;
    if (J && !J.over) {
      if (J.kind === 'rework') {
        if (J.wait > 0) { J.wait -= dt; draw(); requestAnimationFrame(tick); return; }
        J.t -= dt;
        if (J.dash) { const d = J.dash; d.t = Math.min(1, d.t + dt / .32); const e = 1 - Math.pow(1 - d.t, 3); J.x = d.x0 + (d.x - d.x0) * e; J.y = d.y0 + (d.y - d.y0) * e; if (d.t >= 1) J.dash = null; }
        else
        if (!calm) { const b = bounds(); J.x += J.vx * dt; J.y += J.vy * dt; if (J.x < b.l || J.x > b.r) { J.x = Math.max(b.l, Math.min(b.r, J.x)); J.vx = J.x <= b.l ? Math.abs(J.vx) : -Math.abs(J.vx); } if (J.y < b.t || J.y > b.b) { J.y = Math.max(b.t, Math.min(b.b, J.y)); J.vy = J.y <= b.t ? Math.abs(J.vy) : -Math.abs(J.vy); } }
        move(); if (J.t <= 0) end('lose');
      } else {
        J.work += dt / (WEEK[speed] / 5 * (J.kind === 'golden' ? .7 : .9));
        if (auto) { autoT += dt * SPEEDS[speed] / 3; if (autoT >= 4) { autoT = 0; const m = mid(el); hit(m[0], m[1], true); } }
        if (J.kind === 'escalation') J.due -= dt / (WEEK[speed] / 5);
        if (J.kind === 'escalation' && J.due <= 0) end('lose');
        else if (J.work >= 1 && (J.kind === 'golden' || J.hp[J.stage] <= 0)) {
          if (J.stage === 4) end('win'); else { J.stage++; J.work = 0; place(); }
        }
      }
      draw();
    }
    requestAnimationFrame(tick);
  }

  // The still's own controls: the speed button is live and shows no multiplier.
  function speedUi() {
    const b = $('[data-test="speed-cycle"]'), n = { slow: 1, medium: 2, fast: 3 }[speed];
    b.innerHTML = '<svg aria-hidden="true" viewBox="0 0 34 13" style="width:34px;height:13px;flex:none;margin:0">' + [0, 1, 2].map(i => '<path d="M' + (1.5 + i * 11) + ' 1l8 5.5l-8 5.5z" fill="' + (i < n ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1.4"/>').join('') + '</svg>';
    b.setAttribute('aria-label', 'Game speed: ' + speed); b.setAttribute('aria-disabled', 'false'); b.disabled = false;
  }
  document.addEventListener('click', e => { if (e.target.closest('[data-test="speed-cycle"]')) { const k = ['slow', 'medium', 'fast']; speed = k[(k.indexOf(speed) + 1) % 3]; speedUi(); post({ speed: speed }); } });
  addEventListener('message', e => {
    const d = e.data || {};
    if (d.start) begin(d.start); if (d.stop) { clear(); resetBoard(); }
    if (d.speed) { speed = d.speed; speedUi(); }
    if ('auto' in d) auto = d.auto;
    if (d.gems) { const b = bounds(); Gems.drop((b.l + b.r) / 2 + 110, b.t + 60, d.gems); }
    if (d.week) Gems.collect();
    if ('calm' in d) { calm = d.calm; Gems.calm(calm); if (el) el.classList.toggle('rm', calm); }
    if (d.skip && J && !J.over) { if (J.kind === 'escalation') { J.stage = 4; J.hp = [0, 0, 0, 0, 80]; J.work = .9; place(); } else if (J.kind === 'golden') J.pts = Math.max(J.pts, 720); else J.t = 6; draw(); }
    if (d.lose && J && !J.over) end('lose');
  });
  document.querySelectorAll('#app button').forEach(b => { if (b.dataset.test !== 'speed-cycle') b.tabIndex = -1; });
  speedUi(); requestAnimationFrame(tick); post({ ready: true });
})();
