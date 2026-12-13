import fs from 'node:fs';
import { stage, API, EXPOSE, SCREEN_LINE } from './stage.mjs';
const rec = JSON.parse(fs.readFileSync('data/ai2.json'));
// 実際の応答は19秒。待ち時間だけを縮め、内容と順番は変えない
const T = { 0: 500, 1: 1000, 2: 1900, 3: 2890, 4: 2890, 5: 4900 };
const chat = rec.evs.map(({ e }, i) => ({ t: T[i], e }));
console.log(rec.evs.map(({ t, e }) => [t, e.type, e.text]).join(' / '));
const S = await stage('s2s3', { html: EXPOSE([36.142, 138.045, 11]), init: { fn: API, arg: { routeMs: 550, chat } } });
const { page } = S;
await new Promise((r) => setTimeout(r, 2500));
await S.place(1180, 420);
await page.evaluate(() => __clock.manual());
// ---- 場面2 (0〜10秒): スタートとゴールを置く
await S.wait(0.7);
await S.move(799, 176, 0.9); await S.wait(0.12); await S.click(); await S.wait(0.25);
await S.move(1015, 508, 0.9); await S.wait(0.12); S.mark('goal'); await S.click();
await S.wait(0.75); S.mark('route0'); S.data('line0', await page.evaluate(SCREEN_LINE)); S.data('stats0', await page.evaluate(() => { window.__r0 = __state().route; return __r0.stats; }));
S.data('stat', await page.evaluate(() => [...document.querySelectorAll('#summary dl > div')].map((d) => { const b = d.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; })));
const prof = await S.box('#profile');
await S.until(6.6);
await S.move(prof.x + 30, prof.cy, 0.7);
S.mark('sweep');
await S.move(prof.x + prof.w * 0.80, prof.cy - 6, 2.2, 0);
// ---- 場面3 (10〜25秒): AIに頼む
await S.until(9.7);
const msg = await S.box('#msg');
await S.move(msg.x + 120, msg.cy - 8, 0.7); await S.click(); await S.until(10.9); S.mark('type');
await S.type(rec.text, 3.0); await S.wait(0.3);
const send = await S.box('#send');
await S.move(send.cx, send.cy, 0.45); S.mark('send'); await S.click(); await S.wait(0.4);
await S.move(330, 640, 0.8);
while (!(await page.evaluate(() => __state().vias.length))) await S.frame();
S.mark('route1'); await S.wait(0.6); S.data('line0b', await page.evaluate(() => { const b = document.getElementById('map').getBoundingClientRect(); return __r0.coords.map((c) => { const p = __map.latLngToContainerPoint([c[0], c[1]]); return [+(p.x + b.x).toFixed(1), +(p.y + b.y).toFixed(1)]; }); })); S.data('wps1', await page.evaluate(() => { const b = document.getElementById('map').getBoundingClientRect(), s = __state(); return s.vias.map((v) => { const p = __map.latLngToContainerPoint([v.lat, v.lon]); return [v.name, p.x + b.x, p.y + b.y]; }); })); S.data('line1', await page.evaluate(SCREEN_LINE)); S.data('stats1', await page.evaluate(() => __state().route.stats));
while (!(await page.evaluate(() => document.querySelector('.b.assistant')))) await S.frame();
S.mark('reply'); await S.wait(0.5);
// 返答の先頭を読めるように、やりとりの欄を上へ送る
const bub = await page.evaluate(() => { const l = document.getElementById('log'), b = l.querySelector('.b.assistant'); return [l.scrollTop, l.scrollTop + b.getBoundingClientRect().top - l.getBoundingClientRect().top - 6]; });
for (let i = 1; i <= 36; i++) { const t = i / 36, k = t * t * (3 - 2 * t); await page.evaluate((v) => { document.getElementById('log').scrollTop = v; }, bub[0] + (bub[1] - bub[0]) * k); await S.frame(); }
S.mark('scrolled'); S.data('bubble', await S.box('.b.assistant')); S.data('log', await S.box('#log')); S.data('info', await S.box('#info')); S.data('summary', await S.box('#summary')); S.data('profile', prof); S.data('chat', await S.box('#chat'));
await S.until(25.6);
await S.finish();
