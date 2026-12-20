import fs from 'node:fs';
import { stage, API, EXPOSE, SCREEN_LINE } from './stage.mjs';
const S = await stage('s4', { html: EXPOSE([36.683, 138.505, 10]), init: { fn: API, arg: { routeMs: 550 } } });
const { page } = S;
await page.evaluate(() => { window.open = () => null; window.prompt = (m, d) => d; HTMLAnchorElement.prototype.click = function () { window.__saved = this.download; }; });
// 「開く」の画面にマイルートの一覧が出るよう、先に3件入れておく。距離と獲得標高は、この動画で作ったルートと下見で作った周回ルートの値
await page.evaluate(async (list) => {
  const store = await import('/store.js');
  for (const [name, distance_km, ascent_m, days] of list) await store.putRoute({ name, updated: Date.now() - days * 864e5, distance_km, ascent_m }, {});
}, [['松本から上諏訪', 52.9, 1481, 0], ['上諏訪から周回', 54.8, 715, 1], ['安曇野を周回', 57.5, 611, 6]]);
await new Promise((r) => setTimeout(r, 2500));
await S.place(300, 420);
await page.evaluate(() => __clock.manual());
// ---- 35〜42.5秒: 「開く」からGPXを取り込み、一部だけ変える
await S.wait(0.3);
const imp = await S.box('#import');
await S.move(imp.cx, imp.cy, 0.55); await S.wait(0.08);
S.mark('import'); await S.click();
while (await page.evaluate(() => document.getElementById('mylist').hidden)) await S.frame();
await S.wait(0.15);
S.data('opendlg', await S.box('#opendlg')); S.data('mylist', await S.box('#mylist'));
// マイルートの一覧を見せてから「GPXファイルから」を押す
const gpx = await S.box('#opengpx'); S.data('opengpx', gpx);
await S.wait(0.45);
await S.move(gpx.cx, gpx.cy, 0.45); await S.wait(0.08);
const chooser = page.waitForFileChooser();
S.mark('gpx'); await S.click();
await S.wait(0.45);
await (await chooser).accept(['data/渋峠.gpx']);
while (!(await page.evaluate(() => __state().route))) await S.frame();
S.mark('loaded'); await S.wait(0.45);
S.data('line0', await page.evaluate(SCREEN_LINE)); S.data('stats0', await page.evaluate(() => __state().route.stats));
const [A, B] = await page.evaluate((a, b) => {
  const r = document.getElementById('map').getBoundingClientRect(), px = (c) => { const p = __map.latLngToContainerPoint(c); return [Math.round(p.x + r.x), Math.round(p.y + r.y)]; };
  const on = __state().route.coords.reduce((m, c) => { const d = Math.hypot(c[0] - a[0], c[1] - a[1]); return d < m.d ? { d, c } : m; }, { d: 9 }).c;
  return [px([on[0], on[1]]), px(b)];
}, [36.711, 138.487], [36.679, 138.46]);
S.data('grab', A); S.data('drop', B);
await S.move(...A, 0.55); await S.wait(0.15);
S.mark('down'); await S.down(); await S.wait(0.1);
await S.move(...B, 1.0, 0.1); await S.wait(0.15);
S.mark('up'); await S.up();
await S.frame(2); while (await page.evaluate(() => document.getElementById('view3d').classList.contains('leaflet-disabled'))) await S.frame();
S.mark('route1'); await S.wait(0.2);
const st = await page.evaluate(() => { const s = __state(); return { wpIndex: s.route.wpIndex, wps: [s.start, ...s.vias, s.goal], stats: s.route.stats }; });
S.data('line1', await page.evaluate(SCREEN_LINE)); S.data('st1', st); console.log(JSON.stringify(st));
await S.move(B[0] + 170, B[1] + 150, 0.5);
await S.until(6.95);
const v3 = await S.box('#view3d');
await S.move(v3.cx, v3.cy, 0.45); await S.wait(0.06); S.mark('view3d'); await S.click();
// ---- 52.5〜55秒: 書き出しの画面を開き、GPXのまま書き出す
await S.wait(0.8);
const g = await S.box('#export'); S.data('export', g); S.data('import', imp); S.data('summary', await S.box('#summary')); S.data('view3d', v3);
await S.move(g.cx, g.cy, 0.55); await S.wait(0.1); S.mark('export'); await S.click(); await S.wait(0.1);
S.data('dialog', await S.box('#exportdlg'));
const ok = await S.box('#exportok'); S.data('exportok', ok);
await S.wait(0.35);
await S.move(ok.cx, ok.cy, 0.4); await S.wait(0.05); S.mark('save'); await S.click(); await S.wait(2.4);
console.log(await page.evaluate(() => window.__saved));
console.log(await page.evaluate(() => document.getElementById('info').innerText.replace(/\n/g, ' ')));
// Ride3Dの収録 (cap/fly.mjs) が使うルート
fs.writeFileSync('data/flyroute.json', await page.evaluate(() => localStorage.getItem('cycling-planner-flyover')));
await S.finish();
