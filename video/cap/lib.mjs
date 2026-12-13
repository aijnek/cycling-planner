import puppeteer from 'puppeteer-core';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
const here = path.dirname(new URL(import.meta.url).pathname);
export const ORIGIN = process.env.APP_ORIGIN || 'http://localhost:5190';

// ページの時計を台本側から進める。auto の間は実時間で動き、manual にすると step() した分だけ進む
const CLOCK = () => {
  const real = { now: performance.now.bind(performance), raf: window.requestAnimationFrame.bind(window), st: window.setTimeout.bind(window) };
  const base = Date.now();
  let vt = 0, manual = false, id = 1, off = 0;
  const timers = new Map(); let rafs = new Map();
  const now = () => (manual ? vt : real.now() + off);
  performance.now = now;
  const RD = Date;
  window.Date = class extends RD { constructor(...a) { a.length ? super(...a) : super(base + now()); } static now() { return base + now(); } };
  window.setTimeout = (fn, d = 0, ...a) => { const k = id++; timers.set(k, { at: now() + (+d || 0), fn: () => fn(...a) }); return k; };
  window.setInterval = (fn, d = 0, ...a) => { const k = id++; timers.set(k, { at: now() + Math.max(1, +d), every: Math.max(1, +d), fn: () => fn(...a) }); return k; };
  window.clearTimeout = window.clearInterval = (k) => timers.delete(k);
  window.requestAnimationFrame = (fn) => { const k = id++; rafs.set(k, fn); return k; };
  window.cancelAnimationFrame = (k) => rafs.delete(k);
  const run = () => {
    const t = now();
    for (const [k, x] of [...timers].sort((a, b) => a[1].at - b[1].at)) {
      if (x.at > t || !timers.has(k)) continue;
      if (x.every) x.at = t + x.every; else timers.delete(k);
      try { x.fn(); } catch (e) { console.error(e); }
    }
    const r = rafs; rafs = new Map();
    for (const fn of r.values()) try { fn(t); } catch (e) { console.error(e); }
  };
  const anims = () => {
    for (const a of document.getAnimations()) {
      if (a.__s == null) { a.__s = vt; a.pause(); }
      const end = a.effect.getComputedTiming().endTime;
      if (vt - a.__s >= end) a.finish(); else a.currentTime = vt - a.__s;
    }
  };
  const loop = () => { if (!manual) run(); real.raf(loop); };
  real.raf(loop);
  real.st(function bg() { if (!manual && document.hidden) run(); real.st(bg, 30); }, 30);
  window.__clock = {
    manual() { vt = now(); manual = true; },
    auto() { off = vt - real.now(); manual = false; },
    step(ms) { vt += ms; run(); anims(); return vt; },
    real,
  };
};

const tileDir = path.join(here, 'cache');
fs.mkdirSync(tileDir, { recursive: true });
// OSMのタイルは1枚256pxしかない。高解像度で撮ると粗くなるので、きれいに拡大した画像を渡す
async function osmTile(url) {
  const key = path.join(tileDir, createHash('sha1').update(url).digest('hex'));
  if (!fs.existsSync(key + '.png')) {
    const r = await fetch(url, { headers: { 'User-Agent': 'cycling-planner-video/1.0', Referer: ORIGIN + '/' } });
    if (!r.ok) throw new Error(r.status + ' ' + url);
    fs.writeFileSync(key + '.png', Buffer.from(await r.arrayBuffer()));
  }
  return fs.readFileSync(key + '.png');
}

export async function open({ w = 1440, h = 810, dsf = 8 / 3, url = '/', html = (s) => s, js = {}, api = null, init = null }) {
  const browser = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true, userDataDir: path.join(here, '.profile-' + (process.env.PROF || 'a')), protocolTimeout: 600000,
    args: [`--force-device-scale-factor=${dsf}`, '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--lang=ja', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--force-color-profile=srgb', '--disk-cache-size=2000000000'],
    defaultViewport: null,
  });
  const page = await browser.newPage();
  { const c = await page.createCDPSession(); await c.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 0, mobile: false }); }
  page.on('console', (m) => { if (m.type() === 'error') { if (process.env.V) console.log("[page]", m.text().slice(0, 300)); } });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.evaluateOnNewDocument(CLOCK);
  if (init) await page.evaluateOnNewDocument(init.fn, init.arg);
  const cdp = await page.createCDPSession();
  await cdp.send('Fetch.enable', { patterns: [{ urlPattern: 'https://tile.openstreetmap.org/*' }, { urlPattern: ORIGIN + url, resourceType: 'Document' }, ...Object.keys(js).map((k) => ({ urlPattern: ORIGIN + k })), ...(api ? [{ urlPattern: ORIGIN + '/api/*' }] : [])] });
  cdp.on('Fetch.requestPaused', async ({ requestId, request }) => {
    const ok = (body, type) => cdp.send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: type }, { name: 'Access-Control-Allow-Origin', value: '*' }], body: Buffer.from(body).toString('base64') });
    try {
      if (request.url.includes('tile.openstreetmap.org')) return await ok(await osmTile(request.url), 'image/png');
      if (request.url.includes('/api/')) {
        const j = await api(new URL(request.url).pathname, request.postData && JSON.parse(request.postData), page);
        return j ? await ok(j, 'application/json') : await cdp.send('Fetch.continueRequest', { requestId });
      }
      const r = await fetch(request.url), mod = js[new URL(request.url).pathname]; // js: 撮影用に書き換えるスクリプト { パス: 書き換える関数 }
      return mod ? await ok(mod(await r.text()), 'text/javascript; charset=utf-8') : await ok(html(await r.text()), 'text/html; charset=utf-8');
    } catch (e) { console.log('[fetch]', e.message); cdp.send('Fetch.failRequest', { requestId, errorReason: 'Failed' }).catch(() => {}); }
  });
  await page.goto(ORIGIN + url, { waitUntil: 'load' });
  const shot = async (file, q = 95) => {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: q, optimizeForSpeed: true, captureBeyondViewport: false });
    if (file) fs.writeFileSync(file, Buffer.from(data, 'base64'));
    return Buffer.from(data, 'base64');
  };
  return { browser, page, cdp, shot };
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 3D試走の地図 (__map)、右上の全体の地図 (__mini)、再生の操作 (__fly) をwindowから読めるようにする
export const FLY_HTML = (s) => {
  const t = s.replace('map.addControl(new maplibregl.NavigationControl', 'window.__map = map; window.__fly = { render, at, get pos() { return pos; }, set pos(v) { pos = v; }, total, setPlaying, landmarks: () => landmarks };\nmap.addControl(new maplibregl.NavigationControl')
    .replace('mini.on("resize"', 'window.__mini = mini;\nmini.on("resize"');
  if (!t.includes('window.__fly') || !t.includes('window.__mini')) throw new Error('flyover.html を書き換えられません');
  return t;
};
