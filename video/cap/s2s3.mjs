import fs from 'node:fs';
import { stage, API, EXPOSE, MAP3D, SCREEN_LINE, FPS } from './stage.mjs';
const rec = JSON.parse(fs.readFileSync('data/ai2.json'));
// 実際の応答は15秒。待ち時間だけを縮め、内容と順番は変えない
const T = [350, 700, 1000, 1400, 2000, 2000, 4300];
if (rec.evs.length !== T.length) throw new Error(`data/ai2.json のイベントは ${rec.evs.length} 個です。T を合わせてください`);
const chat = rec.evs.map(({ e }, i) => ({ t: T[i], e }));
console.log(rec.evs.map(({ t, e }) => [t, e.type, e.text]).join(' / '));
// 標高プロファイルと上り区間の一覧を読みやすくするため、ルート情報の境目を上へ広げておく (アプリで境目をドラッグしたのと同じ)
const S = await stage('s2s3', { html: EXPOSE([36.142, 138.045, 11]), js: MAP3D, init: { fn: API, arg: { routeMs: 550, chat, ls: { 'cycling-planner-sizes': '{"prof":110}' } } } });
const { page } = S;
const px = (lat, lon) => page.evaluate((a, b) => { const r = document.getElementById('map').getBoundingClientRect(), p = __map.latLngToContainerPoint([a, b]); return [p.x + r.x, p.y + r.y]; }, lat, lon);
const state = (fn) => page.evaluate(fn);
await new Promise((r) => setTimeout(r, 2500));
await S.place(1180, 420);
await page.evaluate(() => __clock.manual());
// ---- 5〜10秒: スタートとゴールを置く。ゴールを置くと、計算のあとにルート全体が入るように地図が動く
await S.wait(0.35);
S.data('view0', await S.box('#map'));
await S.move(...await px(36.230981283477924, 137.96905517578128), 0.75); await S.wait(0.08); await S.click(); await S.wait(0.2);
await S.move(...await px(36.04687828046171, 138.11668395996097), 0.75); await S.wait(0.08); S.mark('goal'); await S.click();
while (!(await state(() => __state().route))) await S.frame();
S.mark('route0'); await S.wait(0.7);
S.data('line0', await page.evaluate(SCREEN_LINE)); S.data('stats0', await state(() => { window.__r0 = __state().route; return __r0.stats; }));
S.data('stat', await state(() => [...document.querySelectorAll('#summary dl > div')].map((d) => { const b = d.getBoundingClientRect(); return [b.x, b.y, b.width, b.height]; })));
// ---- 10〜20秒: AIに頼む
await S.until(4.95);
const msg = await S.box('#msg');
await S.move(msg.x + 120, msg.cy - 8, 0.55); await S.click(); await S.until(5.75); S.mark('type');
await S.type(rec.text, 2.1); await S.wait(0.15);
const send = await S.box('#send');
await S.move(send.cx, send.cy, 0.4); S.mark('send'); await S.click(); await S.wait(0.3);
await S.move(330, 640, 0.7);
while (!(await state(() => __state().vias.length))) await S.frame();
S.mark('route1'); await S.wait(0.7);
S.data('line0b', await state(() => { const b = document.getElementById('map').getBoundingClientRect(); return __r0.coords.map((c) => { const p = __map.latLngToContainerPoint([c[0], c[1]]); return [+(p.x + b.x).toFixed(1), +(p.y + b.y).toFixed(1)]; }); }));
S.data('wps1', await state(() => { const b = document.getElementById('map').getBoundingClientRect(), s = __state(); return s.vias.map((v) => { const p = __map.latLngToContainerPoint([v.lat, v.lon]); return [v.name, p.x + b.x, p.y + b.y]; }); }));
S.data('line1', await page.evaluate(SCREEN_LINE)); S.data('stats1', await state(() => __state().route.stats));
while (!(await state(() => document.querySelector('.b.assistant')))) await S.frame();
S.mark('reply'); await S.wait(0.4);
// 返答のうち、走る前の注意点の段落が読めるように、やりとりの欄を送る。段落の位置は文字の並びから求める
const para = () => {
  const l = document.getElementById('log'), t = l.querySelector('.b.assistant').firstChild, s = t.data, a = s.indexOf('走る前に'), z = s.indexOf('\n\n', a);
  const r = document.createRange(); r.setStart(t, Math.max(0, a)); r.setEnd(t, z < 0 ? s.length : z);
  const b = r.getBoundingClientRect(), lb = l.getBoundingClientRect();
  return { top: b.top - lb.top + l.scrollTop, box: [b.x, b.y, b.width, b.height], scroll: l.scrollTop, text: s.slice(a, z < 0 ? s.length : z) };
};
const p0 = await state(para);
const to = Math.max(0, p0.top - 54);
for (let i = 1; i <= 34; i++) { const t = i / 34, k = t * t * (3 - 2 * t); await page.evaluate((v) => { document.getElementById('log').scrollTop = v; }, p0.scroll + (to - p0.scroll) * k); await S.frame(); }
S.mark('scrolled'); const p1 = await state(para); S.data('notes', p1.box); S.data('notesText', p1.text); console.log(p1.text);
S.data('bubble', await S.box('.b.assistant')); S.data('log', await S.box('#log')); S.data('info', await S.box('#info')); S.data('summary', await S.box('#summary')); S.data('profile', await S.box('#profile')); S.data('chat', await S.box('#chat'));
// ---- 20〜30秒: 標高の図で勾配の色を見せ、上り区間の一覧でいちばん大きい上りを選んでから、航空写真と立体表示に切り替える
await S.until(15.2);
const rows = await state(() => [...document.querySelectorAll('#climbrows tr')].map((r) => { const b = r.getBoundingClientRect(); return { cx: b.x + b.width * 0.085, cy: b.y + b.height / 2, box: [b.x, b.y, b.width, b.height], gain: +r.cells[3].textContent.replace(/[^\d]/g, ''), cells: [...r.cells].map((c) => c.textContent), text: r.innerText.replace(/\s+/g, ' ') }; }));
const top = rows.reduce((a, r) => (r.gain > a.gain ? r : a));
S.data('climbs', await S.box('#climbs')); S.data('climbRow', top.box); S.data('climbText', top.text); S.data('legend', await S.box('#legend')); console.log(top.text);
// 動画に重ねる拡大表示のため、一覧の見出しと選ぶ行の値、勾配の凡例の文字と色を控える
S.data('climbHead', await state(() => [...document.querySelectorAll('#climbs th')].map((c) => c.textContent))); S.data('climbCells', top.cells);
S.data('grades', await state(() => [...document.querySelectorAll('#legend span')].map((e) => [e.textContent, e.querySelector('i').style.backgroundColor])));
// 標高の図の上でカーソルを動かし、その地点の勾配を出す。最大勾配の地点まで上りをたどり、そこで止めて数字を読めるようにする
const pf = await S.box('#profile');
const tipNow = () => { const x = +document.getElementById('profile-cursor').getAttribute('x1'); const r = [...document.querySelectorAll('#profile-grades rect')].find((e) => x >= +e.getAttribute('x') && x < +e.getAttribute('x') + +e.getAttribute('width')); return [document.getElementById('profile-tip').textContent, r ? r.getAttribute('fill') : null]; };
// 止める位置は、最大勾配の地点のまわりで、出る勾配がいちばん大きい所にする。コマを撮らずにカーソルを当てて調べ、元の位置に戻す
const uMax = await state(() => prof.maxAt / prof.xs.at(-1));
const home = [S.cur.x, S.cur.y]; let stop = { g: -Infinity };
for (let off = -5; off <= 5; off += 0.5) {
  const x = pf.x + pf.w * uMax + off; await S.place(x, pf.cy);
  const [tip, fill] = await state(tipNow), g = +(tip.match(/勾配 (-?\d+)%/)?.[1] ?? NaN);
  if (g > stop.g || (g === stop.g && Math.abs(off) < Math.abs(stop.off))) stop = { g, off, x, tip, fill };
}
await S.place(...home); console.log('止める地点', stop.tip, stop.fill);
S.data('tipStop', [stop.tip, stop.fill]);
const x0 = Math.max(pf.x + pf.w * 0.02, stop.x - pf.w * 0.13);
const tips = [];
await S.move(x0, pf.cy, 0.75); S.mark('prof'); tips.push([S.n - 1, ...await state(tipNow)]);
for (let i = 1, k = Math.round(1.05 * FPS); i <= k; i++) {
  const t = i / k, e = t * t * (3 - 2 * t);
  await S.place(x0 + (stop.x - x0) * e, pf.cy); await S.frame(); tips.push([S.n - 1, ...await state(tipNow)]);
}
S.data('tips', tips); console.log(tips[0], tips.at(-1));
await S.wait(0.65);
// 一覧の行にカーソルを載せると区間が地図と標高の図に出て、クリックすると地図がその上りに寄る。カーソルは行に置いたままにして、区間を出し続ける
await S.move(top.cx, top.cy, 0.55); S.mark('hover'); await S.wait(0.3);
S.mark('climb'); await S.click(); await S.wait(0.7);
S.data('climbLine', await state(() => { const b = document.getElementById('map').getBoundingClientRect(); return partsOf(0).lines[0].filter((_, i) => i % 3 === 0).map((c) => { const p = __map.latLngToContainerPoint([c[0], c[1]]); return [+(p.x + b.x).toFixed(1), +(p.y + b.y).toFixed(1)]; }); }));
S.data('map', await S.box('#map'));
await S.until(20.2);
const labels = await state(() => [...document.querySelectorAll('.leaflet-control-layers label')].map((l) => { const b = l.getBoundingClientRect(); return { x: b.x + 9, y: b.y + b.height / 2, text: l.innerText.trim() }; }));
const photo = labels.find((l) => l.text === '航空写真'), relief = labels.find((l) => l.text === '立体表示');
S.data('layers', await S.box('.leaflet-control-layers'));
await S.move(photo.x, photo.y, 0.55); S.mark('photo'); await S.click(); await S.wait(0.2);
await S.move(relief.x, relief.y, 0.25); await S.wait(0.05); S.mark('relief'); await S.click(); await S.wait(0.35);
// 右ボタンのドラッグで向きを変える
const m3 = await S.box('#map3d');
await S.move(m3.x + m3.w * 0.56, m3.y + m3.h * 0.5, 0.4);
S.mark('turn'); await S.down('right'); await S.wait(0.05);
await S.move(m3.x + m3.w * 0.56 + -50, m3.y + m3.h * 0.5 - 18, 0.95, 0); await S.wait(0.05);
await S.up(); S.mark('turned');
// もう一度その上りを選ぶと、地形の上で区間が強調され、区間が収まるように視点が動く
await S.move(top.cx, top.cy, 0.45); await S.wait(0.12);
S.mark('climb3d'); await S.click();
await S.wait(2.2);
console.log(await state(() => JSON.stringify({ bearing: __map3.getBearing(), pitch: __map3.getPitch(), zoom: __map3.getZoom() })));
await S.finish();
