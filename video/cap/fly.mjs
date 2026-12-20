import fs from 'node:fs';
import { FLY_HTML, sleep } from './lib.mjs';
import { stage } from './stage.mjs';
// node fly.mjs name startKm seconds [hide]
// 進む速さ、視点、起伏はアプリのまま。hide を付けると、パネルと右上の全体の地図を出さずに景色だけを撮る
const [name, km, sec, hide] = process.argv.slice(2);
const SPEED = 400; // flyover.html と同じ値 (m/秒)
// 航空写真は1段細かいタイルを使い、文字、パネル、全体の地図は動画で読める大きさにする
const html = (s) => {
  const t = FLY_HTML(s).replace('photo: PHOTO_SOURCE', `photo: { ...PHOTO_SOURCE, tileSize: ${process.env.TS || 128} }`);
  if (!s.includes(`const SPEED = ${SPEED};`) || !t.includes('...PHOTO_SOURCE')) throw new Error('flyover.html を書き換えられません');
  return t.replace('</style>', `.landmark{font-size:${hide ? 22 : 20}px!important}:root{--mini:234px!important}#panel,#roadlegend{zoom:1.3}#panel{bottom:20px!important}${hide ? '#panel,#roadlegend,#mini,.maplibregl-ctrl-bottom-right{display:none!important}' : ''}</style>`);
};
const loaded = () => __map.areTilesLoaded() && (!window.__mini || __mini.areTilesLoaded());
const S = await stage(name, { w: 1920, h: 1080, dsf: process.env.FAST ? 1 : 2, url: '/flyover', html, ready: loaded, init: { fn: (x) => localStorage.setItem('route-prep-flyover', x), arg: fs.readFileSync(process.env.ROUTE || 'data/flyroute.json', 'utf8') } });
const { page } = S;
await page.waitForFunction(() => window.__fly && __map.loaded(), { timeout: 60000 });
await page.evaluate(() => { __map.setLayoutProperty('labels', 'text-size', ['match', ['get', 'vt_code'], [210, 220, 800], 20, 17]); });
for (let i = 0; i < 60 && !(await page.evaluate(() => __fly.landmarks().length)); i++) await sleep(500);
// 通る範囲のタイルを先に読んでおく
for (let d = +km * 1000 + +sec * SPEED; d >= +km * 1000; d -= 250) {
  await page.evaluate((d) => { __fly.pos = d; __fly.render(true); }, d); await sleep(150);
  await page.waitForFunction(loaded, { timeout: 60000 }).catch(() => console.log('tiles timeout', d));
}
// 実際の開始位置の2秒手前から走らせ、カメラの動きをなじませる
await page.evaluate((d) => { __fly.pos = d; __fly.render(true); }, Math.max(0, +km * 1000 - 2 * SPEED)); await sleep(1500);
await page.evaluate(() => { __clock.manual(); __fly.setPlaying(true); });
for (let i = 0; i < 120; i++) { await page.evaluate(() => __clock.step(1000 / 60)); for (let w = 0; w < 500 && !(await page.evaluate(loaded)); w++) await sleep(10); }
S.data('pos0', await page.evaluate(() => __fly.pos));
if (!hide) { S.data('mini', await S.box('#mini')); S.data('panel', await S.box('#panel')); }
// 途中で出ている山や峠の名前を控える (テロップを替える位置を決めるため)
const names = [];
for (let i = 0, n = Math.round(+sec * 60); i < n; i += 30) { await S.frame(Math.min(30, n - i)); names.push([S.n, await page.evaluate(() => [...document.querySelectorAll('.landmark.on')].map((e) => e.textContent).join(' '))]); }
S.data('names', names); console.log(names.map((x) => x.join(': ')).join('\n'));
S.data('pos1', await page.evaluate(() => __fly.pos)); console.log(S.meta.data.pos0, S.meta.data.pos1);
await S.finish();
