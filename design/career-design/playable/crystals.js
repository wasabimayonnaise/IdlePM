// Crystals mockup: small real 3D gems (flat straight-cut facets) that pop out of a Job, bounce, and wait to be clicked.
(function () {
  const PHONE = !!window.TABS, SIZE = PHONE ? 20 : 20, $ = s => document.querySelector(s), R = (a, b) => a + Math.random() * (b - a);
  const cv = document.createElement('canvas'), c = cv.getContext('2d'), dpr = Math.max(2, devicePixelRatio || 1);
  cv.id = 'gems'; document.body.append(cv);
  const chip = document.createElement('div'); chip.id = 'gemcount'; chip.setAttribute('aria-live', 'polite'); document.body.append(chip);
  let list = [], bits = [], count = 12, calm = false, bump = 0, last = 0;

  // The cut: a point on top, two rows of crown facets, a girdle, two rows below and a point.
  const V = [], F = [], ring = (n, y, r, o) => { const s = V.length; for (let i = 0; i < n; i++) { const a = (i + o) / n * Math.PI * 2; V.push([Math.cos(a) * r, y, Math.sin(a) * r]); } return s; };
  const top = V.push([0, 1.32, 0]) - 1, t = ring(8, .69, .46, 0), g = ring(8, .12, .86, .5), u = ring(8, -.52, .47, 0), p = V.push([0, -1.16, 0]) - 1;
  for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; F.push([top, t + i, t + j], [t + i, g + i, t + j], [g + i, t + j, g + j], [g + i, g + j, u + j], [u + i, g + i, u + j], [u + i, u + j, p]); }
  const mid = f => [0, 1, 2].map(k => f.reduce((s, i) => s + V[i][k], 0) / f.length);
  const N = F.map(f => { const [a, b, d] = f.map(i => V[i]), u = b.map((x, k) => x - a[k]), v = d.map((x, k) => x - a[k]); let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n), m = mid(f); n = n.map(x => x / l); return n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0 ? n.map(x => -x) : n; });
  const turn = (v, y, x, z) => { let a = v[0] * Math.cos(y) + v[2] * Math.sin(y), b = v[1], d = -v[0] * Math.sin(y) + v[2] * Math.cos(y), e = b * Math.cos(x) - d * Math.sin(x); d = b * Math.sin(x) + d * Math.cos(x); return [a * Math.cos(z) - e * Math.sin(z), a * Math.sin(z) + e * Math.cos(z), d]; };

  // The light it throws: fans of spectrum that sweep round as it turns, and a rainbow pool on the ground.
  function cast(x, y, s, ry, floor, near) {
    c.save(); c.beginPath(); c.rect(0, 0, innerWidth, floor + 7); c.clip(); c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const a = ry * .55 + i * Math.PI / 2 + Math.sin(ry * .7 + i * 2) * .35, len = s * (4.6 + 1.3 * Math.sin(ry * 1.3 + i * 1.9)), al = .3 + .16 * Math.sin(ry * 1.7 + i * 2.6);
      for (let k = 0; k < 8; k++) {
        const b = a + (k - 4) * .062, h = k * 41, q = c.createRadialGradient(x, y, s * .5, x, y, len);
        q.addColorStop(0, 'hsla(' + h + ',100%,62%,' + al + ')'); q.addColorStop(1, 'hsla(' + h + ',100%,58%,0)');
        c.fillStyle = q; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(b) * len, y + Math.sin(b) * len); c.lineTo(x + Math.cos(b + .07) * len, y + Math.sin(b + .07) * len); c.closePath(); c.fill();
      }
    }
    if (near > 0) for (let k = 0; k < 14; k++) { // straight bands, thinner towards the ends
      const w = s * .42, d = (k - 6.5) * w + Math.sin(ry * .9) * s * .7, e = 1 - Math.abs(k - 6.5) / 7.5;
      c.fillStyle = 'hsla(' + (k * 25 + ry * 22) % 360 + ',100%,62%,' + .75 * e * near + ')';
      c.beginPath(); c.moveTo(x + d, floor); c.lineTo(x + d + w, floor); c.lineTo(x + d * 1.25 + w * 1.25, floor + 2 + 5 * e); c.lineTo(x + d * 1.25, floor + 2 + 5 * e); c.closePath(); c.fill();
    }
    c.restore();
  }
  function gem(x, y, s, ry, rz, now) {
    const tilt = .26, pts = V.map(v => turn(v, ry, tilt, rz)), nm = N.map(n => turn(n, ry, tilt, rz)), drift = calm ? 0 : now * .03;
    const glow = c.createRadialGradient(x, y, s * .3, x, y, s * 2); glow.addColorStop(0, 'rgba(235,240,255,.5)'); glow.addColorStop(1, 'rgba(200,190,255,0)');
    c.fillStyle = glow; c.fillRect(x - s * 2, y - s * 2, s * 4, s * 4);
    for (const front of [0, 1]) F.forEach((f, i) => {
      const n = nm[i]; if ((n[2] > 0) !== !!front) return;
      const lit = Math.max(0, n[0] * -.45 + n[1] * .62 + n[2] * .64), spark = Math.pow(lit, 8), q = f.map(k => [x + pts[k][0] * s, y - pts[k][1] * s]);
      const hue = 200 + n[0] * 170 + n[1] * 120 + i * 31 + ry * 40 + drift, L = front ? 57 + lit * 17 + spark * 24 : 42; // white light splitting: each facet runs across part of the spectrum
      const w = c.createLinearGradient(q[0][0], q[0][1], (q[1][0] + q[2][0]) / 2, (q[1][1] + q[2][1]) / 2);
      [0, .5, 1].forEach(z => w.addColorStop(z, 'hsla(' + ((hue + z * 105) % 360 + 360) % 360 + ',' + (front ? 96 : 88) + '%,' + (L + (z === .5 ? 7 : 0)) + '%,' + (front ? .82 : 1) + ')'));
      c.beginPath(); q.forEach((m, k) => c[k ? 'lineTo' : 'moveTo'](m[0], m[1])); c.closePath(); c.fillStyle = w; c.fill();
      if (front) { c.strokeStyle = 'rgba(255,255,255,' + (.5 + .5 * lit) + ')'; c.lineWidth = s > 12 ? .8 : .5; c.stroke(); }
    });
  }
  function star(x, y, r, a) { c.fillStyle = 'rgba(255,255,255,' + a + ')'; c.beginPath(); for (let i = 0; i < 8; i++) { const q = i * Math.PI / 4, d = i % 2 ? r * .13 : r; c[i ? 'lineTo' : 'moveTo'](x + Math.cos(q) * d, y + Math.sin(q) * d); } c.closePath(); c.fill(); }

  function box() { const seen = [...document.querySelectorAll('.trough')].find(e => e.offsetWidth), a = (PHONE ? seen : $('#col-ce .trough')).getBoundingClientRect(), b = PHONE ? a : $('#col-activation .trough').getBoundingClientRect(); return { l: a.left + 24, r: b.right - 24, floor: Math.min(a.bottom, $('#dock').getBoundingClientRect().top) - 27 }; }
  function drop(x, y, n) {
    for (let i = 0; i < n; i++) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'gem'; b.setAttribute('aria-label', 'Collect Crystal');
      const o = { x: x, y: y, vx: R(70, 230) * (Math.random() < .5 ? -1 : 1), vy: R(-620, -430), ry: R(0, 6), vr: R(5, 10), z: R(-.4, .4), b: b, glint: R(.2, 1.5), born: performance.now() + i * 110 };
      if (calm) { const k = box(); o.x = Math.max(k.l, Math.min(k.r, x + (i - (n - 1) / 2) * 52)); o.y = k.floor; o.vx = o.vy = 0; o.rest = true; o.born = 0; }
      b.addEventListener('pointerdown', e => { e.preventDefault(); take(o, true); }); b.addEventListener('click', () => take(o, true));
      document.body.append(b); list.push(o);
      if (!calm) for (let k = 0; k < 9; k++) bits.push({ x: x, y: y, vx: R(-240, 240), vy: R(-330, -40), l: R(.3, .7), h: R(0, 360) });
    }
  }
  function take(o, near) {
    if (o.fly) return;
    o.fly = performance.now(); o.fx = o.x; o.fy = o.y; o.b.remove();
    if (!calm) for (let k = 0; k < 14; k++) { const a = R(0, 6.3), v = R(80, 300); bits.push({ x: o.x, y: o.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: R(.25, .6), h: R(0, 360) }); }
    if (near && PHONE) list.forEach(q => { if (!q.fly && Math.hypot(q.x - o.x, q.y - o.y) < 44) take(q); });
  }
  function chipUi() { chip.innerHTML = '<b>' + count + '</b>'; chip.setAttribute('aria-label', count + ' Crystals'); }
  function placeChip() { // free space beside the Bonus counter
    const m = [...document.querySelectorAll('#app button')].filter(b => /^(Tech tree|Menu)$/.test(b.innerText.trim())).map(b => b.getBoundingClientRect());
    if (PHONE) { chip.style.left = '16px'; chip.style.top = '104px'; } else { const l = Math.min(...m.map(r => r.left)), r = Math.max(...m.map(r => r.right)), y = Math.max(...m.map(r => r.bottom)); chip.style.cssText = 'right:' + (innerWidth - r) + 'px;top:' + (y + 7) + 'px'; }
  }

  function tick(now) {
    const dt = Math.min(.033, (now - last) / 1000 || 0); last = now;
    if (cv.width !== innerWidth * dpr || cv.height !== innerHeight * dpr) { cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, innerWidth, innerHeight);
    if (list.length || bits.length) {
      const k = box(), to = chip.getBoundingClientRect(), tx = to.left + 16, ty = to.top + to.height / 2;
      bits = bits.filter(q => (q.l -= dt) > 0); bits.forEach(q => { q.vy += 700 * dt; q.x += q.vx * dt; q.y += q.vy * dt; star(q.x, q.y, 6 * Math.min(1, q.l * 3), .9); c.fillStyle = 'hsl(' + q.h + ',95%,72%)'; c.fillRect(q.x - 1, q.y - 1, 2.4, 2.4); });
      for (const o of list) {
        if (now < o.born) continue;
        if (o.fly) { // up to the counter
          const u = Math.min(1, (now - o.fly) / (calm ? 160 : 480)), e = u * u; o.ry += dt * 16;
          const x = o.fx + (tx - o.fx) * e, y = o.fy + (ty - o.fy) * e - Math.sin(u * Math.PI) * (calm ? 0 : 70);
          gem(x, y, SIZE * (1.25 - .7 * u), o.ry, 0, now); if (u >= 1) { o.gone = 1; count++; bump = 1; chipUi(); } continue;
        }
        if (!o.rest) {
          o.vy += 1500 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.ry += o.vr * dt;
          if (o.x < k.l) { o.x = k.l; o.vx = Math.abs(o.vx) * .8; } if (o.x > k.r) { o.x = k.r; o.vx = -Math.abs(o.vx) * .8; }
          if (o.y > k.floor && o.vy > 0) { o.y = k.floor; o.vy *= -.62; o.vx *= .74; o.vr = 1.2 + o.vr * .6; if (o.vy > -70) { o.rest = true; o.vy = 0; } }
          o.z *= .985;
        } else {
          o.y = k.floor; o.z *= .9; if (!calm) { o.ry += dt * 1.3; o.x += o.vx * dt; o.vx *= .93; if (Math.random() < dt * .22) { o.rest = false; o.vy = R(-330, -210); o.vx = R(-60, 60); o.vr = 6; } }
          list.forEach(q => { if (q !== o && q.rest && !q.fly) { const d = o.x - q.x; if (Math.abs(d) < 46) { const s = (d || R(-1, 1)) < 0 ? -1 : 1; o.x = Math.max(k.l, Math.min(k.r, o.x + s * 1.2)); } } });
        }
        cast(o.x, o.y, SIZE, o.ry, k.floor + 20, Math.max(0, 1 - (k.floor - o.y) / 160));
        gem(o.x, o.y, SIZE, o.ry, o.z, now);
        o.glint -= dt; if (o.glint < 0) o.glint = R(.7, 2); if (!calm && o.glint < .3) { const a = Math.sin(o.glint / .3 * Math.PI); star(o.x - SIZE * .3, o.y - SIZE * .55, 16 * a, a); }
        o.b.style.transform = 'translate(' + (o.x - 25) + 'px,' + (o.y - 25) + 'px)';
      }
      list = list.filter(o => !o.gone);
    }
    bump = Math.max(0, bump - dt * 4); chip.style.transform = calm ? '' : 'scale(' + (1 + .22 * bump) + ')';
    if (chip.isConnected) { const m = chip.getBoundingClientRect(); if (m.width) gem(m.left + 17, m.top + m.height / 2, 9, now * (calm ? 0 : .0009), 0, now); }
    requestAnimationFrame(tick);
  }
  const jobs = () => [...document.querySelectorAll('.trough > .job:not(.sj)')];
  window.Gems = {
    drop: drop, calm: v => { calm = v; }, collect: () => list.forEach((o, i) => setTimeout(() => take(o), calm ? 0 : i * 90)),
    fromJob: () => { const j = jobs().filter(e => e.offsetWidth), e = j[j.length - 1 - (Math.random() * Math.min(2, j.length) | 0)]; if (e) { const r = e.getBoundingClientRect(); drop(r.left + r.width / 2, r.top + r.height / 2, 1); } }
  };
  // In the Crystals view, pressing any normal Job makes it drop one.
  document.addEventListener('pointerdown', e => { const j = e.target.closest('.trough > .job:not(.sj)'); if (j && window.gemsOn) drop(e.clientX, e.clientY, 1); });
  chipUi(); placeChip(); addEventListener('resize', placeChip); requestAnimationFrame(tick);
})();
