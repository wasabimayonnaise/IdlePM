// Headless Firefox driver over WebDriver BiDi, using Node's built-in WebSocket. No packages, no geckodriver.
// Each context is a BiDi user context (its own storage); pages are tabs in it.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { sleep, wrapExpr } = require('./util');

function findBinary(names) {
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    for (const n of names) { const p = path.join(dir, n); if (fs.existsSync(p)) return p; }
  }
  return null;
}

// WebDriver key codes for the few special keys the flows use.
const KEYS = { Space: ' ', Enter: '\uE007', Backspace: '\uE003', Tab: '\uE004', Escape: '\uE00C', ArrowUp: '\uE013', ArrowDown: '\uE015', Home: '\uE011',
  ArrowLeft: '\uE012', ArrowRight: '\uE014', End: '\uE010' };

class Page {
  constructor(browser, ctx, id) {
    this.browser = browser; this.ctx = ctx; this.id = id; this.errors = [];
    this.onEvent = (msg) => {
      if (msg.method === 'log.entryAdded' && msg.params.source?.context === this.id && msg.params.level === 'error')
        this.errors.push(msg.params.type + ': ' + msg.params.text);
    };
    browser.listeners.add(this.onEvent);
  }
  send(method, params) { return this.browser.send(method, params); }
  async goto(url) { await this.send('browsingContext.navigate', { context: this.id, url, wait: 'complete' }); }
  async reload() { await this.send('browsingContext.reload', { context: this.id, wait: 'complete' }); }
  async js(expr) {
    const r = await this.send('script.evaluate', { expression: wrapExpr(expr), target: { context: this.id }, awaitPromise: true, resultOwnership: 'none' });
    if (r.type === 'exception') throw new Error('page error: ' + r.exceptionDetails.text);
    return r.result.type === 'undefined' ? undefined : JSON.parse(r.result.value);
  }
  async click(x, y) {
    await this.send('input.performActions', { context: this.id, actions: [{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' },
      actions: [{ type: 'pointerMove', x: Math.round(x), y: Math.round(y), origin: 'viewport' }, { type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }] }] });
  }
  async move(x, y) {
    await this.send('input.performActions', { context: this.id, actions: [{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' },
      actions: [{ type: 'pointerMove', x: Math.round(x), y: Math.round(y), origin: 'viewport' }] }] });
  }
  // Press, move and release separately (drags). The pressed state of the 'mouse' input source carries across calls.
  async down(x, y) {
    await this.send('input.performActions', { context: this.id, actions: [{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' },
      actions: [{ type: 'pointerMove', x: Math.round(x), y: Math.round(y), origin: 'viewport' }, { type: 'pointerDown', button: 0 }] }] });
  }
  async up() {
    await this.send('input.performActions', { context: this.id, actions: [{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' }, actions: [{ type: 'pointerUp', button: 0 }] }] });
  }
  async doubleClick(x, y) {
    const press = [{ type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }];
    await this.send('input.performActions', { context: this.id, actions: [{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' },
      actions: [{ type: 'pointerMove', x: Math.round(x), y: Math.round(y), origin: 'viewport' }].concat(press, press) }] });
  }
  // Presses with exact pauses between them, in one call: steps are { x, y } (a click or tap; hold: ms before the release)
  // and { pause: ms }. touch: with a finger.
  async chain(steps, touch) {
    const actions = [];
    steps.forEach((s) => {
      if (s.pause !== undefined) { actions.push({ type: 'pause', duration: s.pause }); return; }
      actions.push({ type: 'pointerMove', x: Math.round(s.x), y: Math.round(s.y), origin: 'viewport' }, { type: 'pointerDown', button: 0 });
      if (s.hold) actions.push({ type: 'pause', duration: s.hold });
      actions.push({ type: 'pointerUp', button: 0 });
    });
    await this.send('input.performActions', { context: this.id, actions: [{ type: 'pointer', id: touch ? 'finger' : 'mouse', parameters: { pointerType: touch ? 'touch' : 'mouse' }, actions }] });
  }
  async tripleClick(x, y) {
    const press = [{ type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 }];
    await this.send('input.performActions', { context: this.id, actions: [{ type: 'pointer', id: 'mouse', parameters: { pointerType: 'mouse' },
      actions: [{ type: 'pointerMove', x: Math.round(x), y: Math.round(y), origin: 'viewport' }].concat(press, press, press) }] });
  }
  // Touch: a 'finger' input source of pointer type touch, pressed, moved and lifted separately (its state carries across
  // calls, like the mouse's).
  async touchDown(x, y) {
    await this.send('input.performActions', { context: this.id, actions: [{ type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' },
      actions: [{ type: 'pointerMove', x: Math.round(x), y: Math.round(y), origin: 'viewport' }, { type: 'pointerDown', button: 0 }] }] });
  }
  async touchMove(x, y) {
    await this.send('input.performActions', { context: this.id, actions: [{ type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' },
      actions: [{ type: 'pointerMove', x: Math.round(x), y: Math.round(y), origin: 'viewport' }] }] });
  }
  async touchUp() {
    await this.send('input.performActions', { context: this.id, actions: [{ type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' }, actions: [{ type: 'pointerUp', button: 0 }] }] });
  }
  // Several fingers at once: finger n (0, 1, ...) is its own input source, pressed, moved and lifted on its own.
  async finger(n, actions) { await this.send('input.performActions', { context: this.id, actions: [{ type: 'pointer', id: 'finger-' + n, parameters: { pointerType: 'touch' }, actions }] }); }
  async fingerDown(n, x, y) { await this.finger(n, [{ type: 'pointerMove', x: Math.round(x), y: Math.round(y), origin: 'viewport' }, { type: 'pointerDown', button: 0 }]); }
  async fingerUp(n) { await this.finger(n, [{ type: 'pointerUp', button: 0 }]); }
  async tap(x, y) { await this.touchDown(x, y); await this.touchUp(); }
  async doubleTap(x, y) {
    const press = [{ type: 'pointerDown', button: 0 }, { type: 'pause', duration: 30 }, { type: 'pointerUp', button: 0 }];
    await this.send('input.performActions', { context: this.id, actions: [{ type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' },
      actions: [{ type: 'pointerMove', x: Math.round(x), y: Math.round(y), origin: 'viewport' }].concat(press, [{ type: 'pause', duration: 90 }], press) }] });
  }
  async key(name) {
    const value = KEYS[name];
    if (!value) throw new Error('unknown key ' + name);
    await this.send('input.performActions', { context: this.id, actions: [{ type: 'key', id: 'kbd', actions: [{ type: 'keyDown', value }, { type: 'keyUp', value }] }] });
  }
  // A key held down (a second down without an up is an auto-repeat: event.repeat is true), and let go.
  async keyDown(name) { await this.send('input.performActions', { context: this.id, actions: [{ type: 'key', id: 'kbd', actions: [{ type: 'keyDown', value: KEYS[name] }] }] }); }
  async keyUp(name) { await this.send('input.performActions', { context: this.id, actions: [{ type: 'key', id: 'kbd', actions: [{ type: 'keyUp', value: KEYS[name] }] }] }); }
  async type(text) {
    const actions = [];
    for (const ch of text) actions.push({ type: 'keyDown', value: ch }, { type: 'keyUp', value: ch });
    await this.send('input.performActions', { context: this.id, actions: [{ type: 'key', id: 'kbd', actions }] });
  }
  async viewport(width, height) { await this.send('browsingContext.setViewport', { context: this.id, viewport: { width, height }, devicePixelRatio: 1 }); }
  // The closest headless Firefox gets to a phone: the size and device pixel ratio 3 (touch input works through BiDi). It does
  // not apply the page's viewport meta (Firefox's mobile viewport prefs stall headless Firefox), so a phone's own layout-width
  // rules are not emulated here; Brave covers them.
  async mobileViewport(width, height) { await this.send('browsingContext.setViewport', { context: this.id, viewport: { width, height }, devicePixelRatio: 3 }); }
  // This tab in front, as when a player switches to it (a background tab's timers run late).
  async front() { await this.send('browsingContext.activate', { context: this.id }); }
  async screenshot(file, opts) {
    const clip = opts && opts.clip ? { clip: Object.assign({ type: 'box' }, opts.clip) } : {};
    const r = await this.send('browsingContext.captureScreenshot', Object.assign({ context: this.id }, clip));
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  }
  async setFiles(selector, file) {
    const r = await this.send('script.evaluate', { expression: 'document.querySelector(' + JSON.stringify(selector) + ')', target: { context: this.id },
      awaitPromise: false, resultOwnership: 'root' });
    if (!r.result?.sharedId) throw new Error('no element for ' + selector);
    await this.send('input.setFiles', { context: this.id, element: { sharedId: r.result.sharedId }, files: [file] });
  }
  async close() { this.browser.listeners.delete(this.onEvent); await this.send('browsingContext.close', { context: this.id }).catch(() => {}); }
}

class Context {
  constructor(browser, id) { this.browser = browser; this.id = id; this.pages = []; this.downloadDir = browser.downloadDir; }
  async newPage() {
    const { context } = await this.browser.send('browsingContext.create', { type: 'tab', userContext: this.id });
    const page = new Page(this.browser, this, context);
    await page.viewport(1440, 900);
    this.pages.push(page);
    return page;
  }
  async close() {
    for (const p of this.pages) await p.close();
    await this.browser.send('browser.removeUserContext', { userContext: this.id }).catch(() => {});
  }
}

class Browser {
  static binary() { return process.env.FIREFOX_BIN || findBinary(['firefox']); }
  // extraPrefs: more Firefox prefs for this instance only (the touch flows launch one with a coarse main pointer).
  static async launch(extraPrefs) {
    const bin = Browser.binary();
    if (!bin) throw new Error('Firefox not found (set FIREFOX_BIN)');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idlepm-firefox-'));
    const downloadDir = path.join(dir, 'downloads');
    fs.mkdirSync(downloadDir);
    const prefs = {
      'browser.download.folderList': 2, 'browser.download.dir': downloadDir, 'browser.download.useDownloadDir': true,
      'browser.download.always_ask_before_handling_new_types': false, 'browser.download.start_downloads_in_tmp_dir': false,
      'browser.download.alwaysOpenPanel': false, 'browser.download.panel.shown': true,
      'browser.shell.checkDefaultBrowser': false, 'browser.aboutwelcome.enabled': false, 'browser.startup.homepage_override.mstone': 'ignore',
      'datareporting.policy.dataSubmissionEnabled': false, 'toolkit.telemetry.reportingpolicy.firstRun': false, 'app.update.disabledForTesting': true,
      'browser.tabs.warnOnClose': false, 'browser.safebrowsing.malware.enabled': false, 'browser.safebrowsing.phishing.enabled': false,
      'browser.safebrowsing.downloads.enabled': false,
      'layers.acceleration.disabled': true, 'gfx.webrender.software': true, 'webgl.disabled': true, // drawn by the processor: no video memory taken
      'network.captive-portal-service.enabled': false,
      ...(extraPrefs || {})
    };
    fs.writeFileSync(path.join(dir, 'user.js'), Object.entries(prefs).map(([k, v]) => 'user_pref(' + JSON.stringify(k) + ', ' + JSON.stringify(v) + ');').join('\n'));
    const proc = spawn(bin, ['--headless', '--no-remote', '--profile', dir, '--remote-debugging-port', '0', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    const url = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Firefox did not start: ' + stderr.slice(-500))), 30000);
      proc.stderr.on('data', (d) => {
        stderr += d;
        const m = /WebDriver BiDi listening on (ws:\/\/\S+)/.exec(stderr);
        if (m) { clearTimeout(timer); resolve(m[1]); }
      });
      proc.on('exit', () => { clearTimeout(timer); reject(new Error('Firefox exited: ' + stderr.slice(-500))); });
    });
    const ws = new WebSocket(url.replace(/\/$/, '') + '/session');
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('BiDi connection failed')); });
    const b = new Browser(); b.proc = proc; b.dir = dir; b.downloadDir = downloadDir; b.ws = ws;
    b.nextId = 1; b.pending = new Map(); b.listeners = new Set();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && b.pending.has(msg.id)) {
        const p = b.pending.get(msg.id); b.pending.delete(msg.id);
        if (msg.type === 'error') p.reject(new Error(p.method + ': ' + msg.error + ' ' + (msg.message || ''))); else p.resolve(msg.result);
      } else if (msg.type === 'event') b.listeners.forEach((fn) => fn(msg));
    };
    const s = await b.send('session.new', { capabilities: {} });
    b.version = 'Firefox ' + s.capabilities.browserVersion;
    await b.send('session.subscribe', { events: ['log.entryAdded'] });
    return b;
  }
  send(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject, method }); this.ws.send(JSON.stringify({ id, method, params: params || {} })); });
  }
  get name() { return 'firefox'; }
  // Headless Firefox never gives the page document focus: focus events, :focus-visible and keyboard checks need a hand check.
  get hasFocus() { return false; }
  async newContext() {
    const { userContext } = await this.send('browser.createUserContext', {});
    // Downloads go to one profile-wide folder; empty it so each context sees only its own files.
    for (const f of fs.readdirSync(this.downloadDir)) fs.rmSync(path.join(this.downloadDir, f), { force: true });
    return new Context(this, userContext);
  }
  async close() {
    try { await this.send('browser.close', {}); } catch (e) { /* already gone */ }
    await sleep(500);
    if (this.proc.exitCode === null) this.proc.kill();
    await sleep(200);
    fs.rmSync(this.dir, { recursive: true, force: true });
  }
}

module.exports = { Browser };
