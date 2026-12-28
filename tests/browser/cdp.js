// Headless Brave driver over the Chrome DevTools Protocol (CDP), using Node's built-in WebSocket. No packages.
// Each context is an isolated browser context (its own storage, like a fresh profile); pages are tabs in it.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { sleep, wrapExpr } = require('./util');

const CANDIDATES = ['brave', 'brave-browser', 'brave-browser-stable'];

function findBinary(names) {
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    for (const n of names) { const p = path.join(dir, n); if (fs.existsSync(p)) return p; }
  }
  return null;
}

class Connection {
  constructor(ws) {
    this.ws = ws; this.nextId = 1; this.pending = new Map(); this.listeners = new Set();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id); this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(p.method + ': ' + msg.error.message + (msg.error.data ? ' (' + msg.error.data + ')' : ''))); else p.resolve(msg.result);
      } else if (msg.method) this.listeners.forEach((fn) => fn(msg));
    };
  }
  send(method, params, sessionId) {
    const id = this.nextId++;
    const msg = { id, method, params: params || {} };
    if (sessionId) msg.sessionId = sessionId;
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject, method }); this.ws.send(JSON.stringify(msg)); });
  }
}

class Page {
  constructor(conn, ctx, targetId, sessionId) {
    this.conn = conn; this.ctx = ctx; this.targetId = targetId; this.sessionId = sessionId; this.errors = [];
    this.onEvent = (msg) => {
      if (msg.sessionId !== this.sessionId) return;
      const p = msg.params;
      if (msg.method === 'Runtime.exceptionThrown') this.errors.push('exception: ' + (p.exceptionDetails.exception?.description || p.exceptionDetails.text));
      else if (msg.method === 'Runtime.consoleAPICalled' && (p.type === 'error' || p.type === 'assert'))
        this.errors.push('console.' + p.type + ': ' + p.args.map((a) => a.value ?? a.description ?? '').join(' '));
      else if (msg.method === 'Log.entryAdded' && p.entry.level === 'error') this.errors.push('log: ' + p.entry.text + (p.entry.url ? ' (' + p.entry.url + ')' : ''));
      else if (msg.method === 'Page.fileChooserOpened') this.fileChooser = p;
    };
    conn.listeners.add(this.onEvent);
  }
  send(method, params) { return this.conn.send(method, params, this.sessionId); }
  async init() {
    await this.send('Runtime.enable'); await this.send('Page.enable'); await this.send('Log.enable'); await this.send('DOM.enable');
    // Every tab behaves as if its window had focus (headless tabs otherwise compete for it), so focus and keys work.
    await this.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await this.viewport(1440, 900, false);
  }
  // ms: how long the load may take (default 15 s). tests.html runs every unit test while it loads (over 15 s in Brave at 17.0).
  async goto(url, ms) { await this.send('Page.navigate', { url }); await this.waitLoaded(ms); }
  async reload() { await this.send('Page.reload', {}); await sleep(200); await this.waitLoaded(); }
  async waitLoaded(ms) {
    const end = Date.now() + (ms || 15000);
    while (Date.now() < end) {
      try { if (await this.js('document.readyState === "complete"')) return; } catch (e) { /* navigating */ }
      await sleep(50);
    }
    throw new Error('page did not finish loading');
  }
  // Evaluate an expression (may be async) in the page; the value comes back through JSON.
  async js(expr) {
    const r = await this.send('Runtime.evaluate', { expression: wrapExpr(expr), awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('page error: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value === undefined ? undefined : JSON.parse(r.result.value);
  }
  async click(x, y) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  }
  async move(x, y) { this.at = [Math.round(x), Math.round(y)]; await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: this.at[0], y: this.at[1], buttons: this.pressed ? 1 : 0, button: this.pressed ? 'left' : 'none' }); }
  // Press, move and release separately (drags); move() carries the held button while pressed.
  async down(x, y) { await this.move(x, y); this.pressed = true; await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }); }
  async up(x, y) { const at = x === undefined ? this.at : [Math.round(x), Math.round(y)]; this.pressed = false; await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at[0], y: at[1], button: 'left', buttons: 0, clickCount: 1 }); }
  async doubleClick(x, y) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    for (let n = 1; n <= 2; n++) {
      await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: n });
      await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: n });
    }
  }
  // Presses with pauses between them: steps are { x, y } (a click or tap; hold: ms before the release) and { pause: ms }.
  async chain(steps, touch) {
    for (const s of steps) {
      if (s.pause !== undefined) { await sleep(s.pause); continue; }
      if (touch) await this.touchDown(s.x, s.y); else await this.down(Math.round(s.x), Math.round(s.y));
      if (s.hold) await sleep(s.hold);
      if (touch) await this.touchUp(); else await this.up();
    }
  }
  async tripleClick(x, y) {
    for (let n = 1; n <= 3; n++) {
      await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: n });
      await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: n });
    }
  }
  // Touch (needs viewport(w, h, true), which turns on touch emulation): one finger, pressed, moved and lifted separately.
  async touchDown(x, y) { this.touchAt = [Math.round(x), Math.round(y)]; await this.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: this.touchAt[0], y: this.touchAt[1], id: 1 }] }); }
  async touchMove(x, y) { this.touchAt = [Math.round(x), Math.round(y)]; await this.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: this.touchAt[0], y: this.touchAt[1], id: 1 }] }); }
  async touchUp() { await this.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  // Several fingers at once: finger n (0, 1, ...) is pressed and lifted on its own (every event names all fingers still down).
  async fingers(type) { await this.send('Input.dispatchTouchEvent', { type, touchPoints: Object.keys(this.touching).map((n) => ({ x: this.touching[n][0], y: this.touching[n][1], id: Number(n) + 1 })) }); }
  async fingerDown(n, x, y) { this.touching = this.touching || {}; this.touching[n] = [Math.round(x), Math.round(y)]; await this.fingers('touchStart'); }
  async fingerUp(n) { delete this.touching[n]; await this.fingers('touchEnd'); }
  async tap(x, y) { await this.touchDown(x, y); await this.touchUp(); }
  async doubleTap(x, y) { await this.tap(x, y); await sleep(90); await this.tap(x, y); }
  async key(name) {
    const k = { Space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' }, Enter: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' },
      Backspace: { key: 'Backspace', code: 'Backspace', keyCode: 8 }, Tab: { key: 'Tab', code: 'Tab', keyCode: 9 },
      Escape: { key: 'Escape', code: 'Escape', keyCode: 27 }, ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
      ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 }, Home: { key: 'Home', code: 'Home', keyCode: 36 },
      ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 }, ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 }, End: { key: 'End', code: 'End', keyCode: 35 } }[name];
    if (!k) throw new Error('unknown key ' + name);
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k.key, code: k.code, windowsVirtualKeyCode: k.keyCode, text: k.text });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k.key, code: k.code, windowsVirtualKeyCode: k.keyCode });
  }
  // A held key: one keyDown, then `repeats` auto-repeat keyDowns (event.repeat is true, as from a real keyboard), then keyUp.
  async holdKey(name, repeats) {
    await this.keyDown(name);
    for (let i = 0; i < repeats; i++) { await sleep(35); await this.keyDown(name, true); }
    await this.keyUp(name);
  }
  async keyDown(name, repeat) { await this.send('Input.dispatchKeyEvent', Object.assign({ type: 'keyDown' }, this.heldKey(name), repeat ? { autoRepeat: true } : {})); }
  async keyUp(name) { const k = this.heldKey(name); delete k.text; await this.send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, k)); }
  heldKey(name) {
    const k = { Space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' }, Enter: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' } }[name];
    if (!k) throw new Error('cannot hold the key ' + name);
    return { key: k.key, code: k.code, windowsVirtualKeyCode: k.keyCode, text: k.text };
  }
  async type(text) {
    for (const ch of text) {
      await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch });
      await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch });
    }
  }
  async viewport(width, height, mobile) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: !!mobile });
    await this.send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile });
  }
  // True mobile emulation, as on a phone: the page's viewport meta applies, device pixel ratio 3, touch on.
  async reduceMotion() { await this.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); }
  async mobileViewport(width, height) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 3, mobile: true });
    await this.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  }
  // This tab in front, as when a player switches to it (a background tab's timers run late).
  async front() { await this.send('Page.bringToFront'); }
  async screenshot(file, opts) {
    const clip = opts && opts.clip ? { clip: Object.assign({ scale: 1 }, opts.clip) } : {};
    const r = await this.send('Page.captureScreenshot', Object.assign({ format: 'png' }, clip));
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
  }
  // Puts a file into an <input type=file> the way the file picker would (fires input and change).
  async setFiles(selector, file) {
    const r = await this.send('Runtime.evaluate', { expression: 'document.querySelector(' + JSON.stringify(selector) + ')' });
    if (!r.result.objectId) throw new Error('no element for ' + selector);
    await this.send('DOM.setFileInputFiles', { files: [file], objectId: r.result.objectId });
  }
  async close() { this.conn.listeners.delete(this.onEvent); await this.conn.send('Target.closeTarget', { targetId: this.targetId }).catch(() => {}); }
}

class Context {
  constructor(browser, id, downloadDir) { this.browser = browser; this.id = id; this.downloadDir = downloadDir; this.pages = []; }
  async newPage() {
    const conn = this.browser.conn;
    const { targetId } = await conn.send('Target.createTarget', { url: 'about:blank', browserContextId: this.id });
    const { sessionId } = await conn.send('Target.attachToTarget', { targetId, flatten: true });
    const page = new Page(conn, this, targetId, sessionId);
    await page.init();
    this.pages.push(page);
    return page;
  }
  async close() {
    for (const p of this.pages) await p.close();
    await this.browser.conn.send('Target.disposeBrowserContext', { browserContextId: this.id }).catch(() => {});
  }
}

class Browser {
  static binary() { return process.env.BRAVE_BIN || findBinary(CANDIDATES); }
  static async launch() {
    const bin = Browser.binary();
    if (!bin) throw new Error('Brave not found (set BRAVE_BIN)');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idlepm-brave-'));
    const proc = spawn(bin, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--no-default-browser-check',
      '--disable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
      '--password-store=basic', '--use-mock-keychain', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = ''; proc.stderr.on('data', (d) => { stderr += d; });
    const portFile = path.join(dir, 'DevToolsActivePort');
    const end = Date.now() + 20000;
    while (!fs.existsSync(portFile) || fs.readFileSync(portFile, 'utf8').split('\n').length < 2) {
      if (Date.now() > end || proc.exitCode !== null) { proc.kill(); throw new Error('Brave did not start: ' + stderr.slice(-500)); }
      await sleep(100);
    }
    const [port, wsPath] = fs.readFileSync(portFile, 'utf8').split('\n');
    const ws = new WebSocket('ws://127.0.0.1:' + port + wsPath.trim());
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('CDP connection failed')); });
    const b = new Browser(); b.proc = proc; b.dir = dir; b.conn = new Connection(ws);
    b.version = 'Brave (' + (await b.conn.send('Browser.getVersion')).product + ')';
    return b;
  }
  get name() { return 'brave'; }
  get hasFocus() { return true; } // focus emulation: keyboard and focus checks can run
  async newContext() {
    const { browserContextId } = await this.conn.send('Target.createBrowserContext', { disposeOnDetach: true });
    const downloadDir = fs.mkdtempSync(path.join(this.dir, 'dl-'));
    await this.conn.send('Browser.setDownloadBehavior', { behavior: 'allow', browserContextId, downloadPath: downloadDir, eventsEnabled: true });
    return new Context(this, browserContextId, downloadDir);
  }
  async close() {
    try { await this.conn.send('Browser.close'); } catch (e) { /* already gone */ }
    await sleep(300);
    if (this.proc.exitCode === null) this.proc.kill();
    fs.rmSync(this.dir, { recursive: true, force: true });
  }
}

module.exports = { Browser };
