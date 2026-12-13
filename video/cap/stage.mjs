// 台本どおりに画面を操作し、1コマずつ撮る。ページの時計は1コマ分ずつ進めるので、撮影に時間がかかっても動きは滑らかになる
import fs from 'node:fs';
import { open } from './lib.mjs';
export const FPS = 60;
const FAST = Number(process.env.FAST || 0); // N なら N コマに1枚だけ撮る (確認用)
const ease = (t) => t * t * t * (t * (6 * t - 15) + 10);

export async function stage(name, opt) {
  const dir = `frames/${name}`;
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const s = await open({ w: 1440, h: 810, dsf: FAST ? 1 : 3, ...opt });
  const { page, cdp, shot } = s;
  const meta = { fps: FPS, w: opt.w ?? 1440, h: opt.h ?? 810, frames: [], marks: {}, data: {} };
  let cur = { x: 700, y: 900, down: false }, n = 0;
  const mouse = (type, extra = {}) => cdp.send('Input.dispatchMouseEvent', { type, x: cur.x, y: cur.y, button: cur.down || type !== 'mouseMoved' ? cur.btn ?? 'left' : 'none', buttons: cur.down ? (cur.btn === 'right' ? 2 : 1) : 0, clickCount: type === 'mouseMoved' ? 0 : 1, ...extra });
  // 1コマ撮る前に待つ条件。立体表示 (MAP3D で window.__map3 に出した地図) は、読み込みと地形・写真のタイルがそろうまで待つ
  const ready = opt.ready ?? (() => {
    if (window.__busy || document.querySelector('img.leaflet-tile:not(.leaflet-tile-loaded)')) return false;
    const want = document.querySelector('.leaflet-control-layers-overlays input')?.checked;
    if (want != null && want !== document.body.classList.contains('in3d')) return false;
    if (!want || !window.__map3) return true;
    __map3.redraw();
    return __map3.loaded() && __map3.areTilesLoaded();
  });
  const frame = async (k = 1) => {
    for (let i = 0; i < k; i++) {
      await page.evaluate((ms) => __clock.step(ms), 1000 / FPS);
      for (let w = 0; w < 800 && !(await page.evaluate(ready)); w++) await new Promise((r) => setTimeout(r, 10));
      const css = await page.evaluate((x, y) => { const e = document.elementFromPoint(x, y); return e ? (document.getElementById('map')?.classList.contains('placing') && e.closest('#map') && !e.closest('.leaflet-control') ? 'none' : getComputedStyle(e).cursor) : 'default'; }, cur.x, cur.y);
      meta.frames.push([+cur.x.toFixed(2), +cur.y.toFixed(2), cur.down ? 1 : 0, css]);
      if (!FAST || n % FAST === 0) await shot(`${dir}/${String(n).padStart(4, '0')}.jpg`, FAST ? 70 : 93);
      n++;
    }
  };
  const S = {
    ...s, meta, frame,
    get n() { return n; },
    get cur() { return cur; },
    place: async (x, y) => { cur = { ...cur, x, y }; await mouse('mouseMoved'); },
    mark: (k) => { meta.marks[k] = n; },
    data: (k, v) => { meta.data[k] = v; },
    wait: (sec) => frame(Math.round(sec * FPS)),
    until: async (sec) => { if (sec * FPS > n) await frame(Math.round(sec * FPS) - n); else if (Math.round(sec * FPS) < n) console.log(`! ${name}: ${sec}s は過ぎています (${(n / FPS).toFixed(2)}s)`); },
    // 少し弧を描いて動かす
    move: async (x, y, sec, bow = 0.06) => {
      const [x0, y0] = [cur.x, cur.y], k = Math.max(1, Math.round(sec * FPS));
      for (let i = 1; i <= k; i++) {
        const t = ease(i / k), b = Math.sin(Math.PI * t) * bow;
        cur = { ...cur, x: x0 + (x - x0) * t - (y - y0) * b, y: y0 + (y - y0) * t + (x - x0) * b };
        await mouse('mouseMoved'); await frame();
      }
    },
    // btn を 'right' にすると右ボタンで押す (立体表示の向きを変えるドラッグ)
    down: async (btn = 'left') => { cur = { ...cur, down: true, btn }; await mouse('mousePressed'); },
    up: async () => { cur = { ...cur, down: false }; await mouse('mouseReleased'); cur = { ...cur, btn: 'left' }; },
    click: async (hold = 5) => { meta.marks['click' + Object.keys(meta.marks).filter((k) => k.startsWith('click')).length] = n; await S.down(); await frame(hold); await S.up(); },
    // ダブルクリック。アプリは2回のクリックの間隔を実際の時刻で測るので、間にコマを挟まない。編集で2回の印を出せるよう、時刻は5コマずらして残す
    dblclick: async () => {
      const k = Object.keys(meta.marks).filter((m) => m.startsWith('click')).length;
      meta.marks['click' + k] = n; meta.marks['click' + (k + 1)] = n + 5;
      for (const c of [1, 2]) { cur = { ...cur, down: true }; await mouse('mousePressed', { clickCount: c }); cur = { ...cur, down: false }; await mouse('mouseReleased', { clickCount: c }); }
      await frame(6);
    },
    box: (sel) => page.evaluate((q) => { const b = document.querySelector(q).getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, cx: b.x + b.width / 2, cy: b.y + b.height / 2 }; }, sel),
    type: async (text, sec) => {
      const k = Math.round(sec * FPS), c = [...text]; let done = 0;
      for (let i = 1; i <= k; i++) { const want = Math.round((i / k) * c.length); if (want > done) { await cdp.send('Input.insertText', { text: c.slice(done, want).join('') }); done = want; } await frame(); }
    },
    finish: async () => { fs.writeFileSync(`${dir}/meta.json`, JSON.stringify(meta)); console.log(name, n, 'frames', (n / FPS).toFixed(2) + 's', JSON.stringify(meta.marks)); s.browser.process().kill('SIGKILL'); process.exit(0); },
  };
  return S;
}

// アプリの通信。経路計算は実際のサーバーに問い合わせ、答えを渡す時刻だけを台本の時計に合わせる。
// AIの応答は data/ に録っておいた実際のやりとりを、待ち時間を縮めて流す
// ls は収録の前に入れておく localStorage の値 (前の収録で残った値で画面が変わらないようにする)
export const API = ({ routeMs, loopMs = 0, chat, ls = {} }) => {
  for (const [k, v] of Object.entries({ 'cycling-planner-sizes': '{}', 'cycling-planner-loop': '{}', 'cycling-planner-export-format': 'gpx', 'cycling-planner-pois': 'on', ...ls })) localStorage.setItem(k, v);
  const real = window.fetch.bind(window);
  const later = (ms) => new Promise((r) => setTimeout(r, ms));
  window.fetch = async (url, o) => {
    const u = String(url);
    if (u.endsWith('/api/chat') && chat) {
      const enc = new TextEncoder();
      return new Response(new ReadableStream({ start(c) { for (const { t, e } of chat) setTimeout(() => { c.enqueue(enc.encode(JSON.stringify(e) + '\n')); if (e.type === 'done') c.close(); }, t); } }));
    }
    window.__busy = (window.__busy || 0) + 1; // サーバーの答えを待つ間は、台本の時計を止める
    let r; try { r = await real(url, o); if (u.includes('/api/')) r = new Response(await r.text(), { status: r.status }); } finally { window.__busy--; }
    if (u.endsWith('/api/route') || u.endsWith('/api/loops')) { const t = await r.text(); await later(u.endsWith('/api/route') ? routeMs : loopMs); return new Response(t, { status: r.status }); }
    return r;
  };
};
// 撮影用に、地図と状態をwindowから読めるようにする。画面の見た目は変えない
export const EXPOSE = (view) => (s) => {
  s = s.replace('const street =', 'window.__map = map;\nconst street =').replace('function setPoints(', 'window.__state = () => ({ route, track, nogos, vias, start, goal });\nfunction setPoints(');
  s = s.replace('\nrestoreWork();', '\nkeepReady = true;'); // 前の収録で残った作業中のルートを戻さない
  return view ? s.replace('.setView([35.72, 139.25], 11)', `.setView([${view[0]}, ${view[1]}], ${view[2]})`) : s;
};
// 立体表示の地図を window.__map3 から読めるようにする。画面の見た目は変えない
export const MAP3D = { '/map3d.js': (s) => {
  const t = s.replace('const map = new maplibregl.Map({', 'const map = window.__map3 = new maplibregl.Map({');
  if (t === s) throw new Error('map3d.js を書き換えられません');
  return t;
} };
// ルートの線の、画面上の位置
export const SCREEN_LINE = () => { const b = document.getElementById('map').getBoundingClientRect(); return __state().route.coords.map((c) => { const p = __map.latLngToContainerPoint([c[0], c[1]]); return [+(p.x + b.x).toFixed(1), +(p.y + b.y).toFixed(1)]; }); };
