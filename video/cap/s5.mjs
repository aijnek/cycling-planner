import { stage, API, EXPOSE } from './stage.mjs';
// 周回ルート: スタートだけを置き、距離の目安を入れて候補を作り、見比べて1本に決める。場所は上諏訪駅
const START = [36.0486, 138.1147], KM = '60';
const S = await stage('s5', { html: EXPOSE([36.06, 138.1, 12]), init: { fn: API, arg: { routeMs: 550, loopMs: 600 } } });
const { page } = S;
const state = (fn) => page.evaluate(fn);
await new Promise((r) => setTimeout(r, 2500));
await S.place(1120, 470);
await page.evaluate(() => __clock.manual());
await S.wait(0.15);
const at = await page.evaluate(([a, b]) => { const r = document.getElementById('map').getBoundingClientRect(), p = __map.latLngToContainerPoint([a, b]); return [p.x + r.x, p.y + r.y]; }, START);
await S.move(...at, 0.5); await S.wait(0.05); S.mark('start'); await S.click(); await S.wait(0.12);
// 地点の一覧の、ゴールの空欄にある「周回ルートを作る」
const make = await S.box('#wps li button[aria-haspopup]'); S.data('make', make);
await S.move(make.cx, make.cy, 0.45); await S.wait(0.05); S.mark('open'); await S.click(); await S.wait(0.2);
S.data('dialog', await S.box('#loopdlg'));
S.mark('type'); await S.type(KM, 0.25); await S.wait(0.1);
const go = await S.box('#loopgo');
await S.move(go.cx, go.cy, 0.35); await S.wait(0.04); S.mark('go'); await S.click();
while (await state(() => document.getElementById('loops').hidden)) await S.frame();
S.mark('loops'); await S.wait(0.45);
const rows = await state(() => [...document.querySelectorAll('#looprows tr')].map((r) => { const b = r.getBoundingClientRect(); return { cx: b.x + b.width * 0.45, cy: b.y + b.height / 2, box: [b.x, b.y, b.width, b.height], text: r.innerText.replace(/\s+/g, ' ') }; }));
S.data('rows', rows); S.data('list', await S.box('#loops')); console.log(rows.map((r) => r.text).join(' | '));
S.data('lines', await state(() => { const b = document.getElementById('map').getBoundingClientRect(); return loops.map((c) => c.route.coords.filter((_, i) => i % 4 === 0).map((q) => { const p = __map.latLngToContainerPoint([q[0], q[1]]); return [+(p.x + b.x).toFixed(1), +(p.y + b.y).toFixed(1)]; })); }));
await S.move(rows[1].cx, rows[1].cy, 0.4); await S.wait(0.1); S.mark('pick2'); await S.click(); await S.wait(0.4);
await S.move(rows[2].cx, rows[2].cy, 0.25); await S.wait(0.12); S.mark('pick3'); await S.click(); await S.wait(0.4);
// ダブルクリックで2本目に決める。ほかの候補と一覧が消え、決めたルートが収まるように地図が動く
await S.move(rows[1].cx, rows[1].cy, 0.25); await S.wait(0.15); S.mark('decide'); await S.dblclick();
if (await state(() => !document.getElementById('loops').hidden)) throw new Error('候補が決まっていません');
await S.wait(0.7);
S.data('line', await state(() => { const b = document.getElementById('map').getBoundingClientRect(); return __state().route.coords.filter((_, i) => i % 4 === 0).map((q) => { const p = __map.latLngToContainerPoint([q[0], q[1]]); return [+(p.x + b.x).toFixed(1), +(p.y + b.y).toFixed(1)]; }); }));
S.data('stats', await state(() => __state().route.stats)); S.data('summary', await S.box('#summary'));
await S.move(1010, 600, 0.6);
await S.until(7.8);
await S.finish();
