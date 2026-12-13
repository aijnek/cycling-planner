import fs from 'node:fs';
import { FLY_HTML, sleep } from './lib.mjs';
import { stage } from './stage.mjs';
// node fly.mjs name startKm seconds speed [hidePanel]
const [name, km, sec, speed, hide] = process.argv.slice(2);
// 航空写真は1段細かいタイルを使い、文字とパネルは動画で読める大きさにする
const html = (s) => FLY_HTML(s).replace('const SPEED = 400', `const SPEED = ${+speed}`).replace('photo: PHOTO_SOURCE', `photo: { ...PHOTO_SOURCE, tileSize: ${process.env.TS || 128} }`)
  .replace('</style>', `.landmark{font-size:${hide ? 22 : 20}px!important}#panel{zoom:1.3;bottom:20px!important}.maplibregl-ctrl-top-right{display:none}${hide ? '#panel,#roadlegend,#mini,.maplibregl-ctrl-bottom-right{display:none!important}' : ''}</style>`);
const S = await stage(name, { w: 1920, h: 1080, dsf: process.env.FAST ? 1 : 2, url: '/flyover', html, ready: () => __map.areTilesLoaded(), init: { fn: (x) => localStorage.setItem('cycling-planner-flyover', x), arg: fs.readFileSync('data/flyroute.json', 'utf8') } });
const { page } = S;
await page.waitForFunction(() => window.__fly && __map.loaded(), { timeout: 60000 });
await page.evaluate(() => { __map.setLayoutProperty('labels', 'text-size', ['match', ['get', 'vt_code'], [210, 220, 800], 20, 17]); });
for (let i = 0; i < 60 && !(await page.evaluate(() => __fly.landmarks().length)); i++) await sleep(500);
// 通る範囲のタイルを先に読んでおく
for (let d = +km * 1000 + +sec * +speed; d >= +km * 1000; d -= 250) {
  await page.evaluate((d) => { __fly.pos = d; __fly.render(true); }, d); await sleep(150);
  await page.waitForFunction(() => __map.areTilesLoaded(), { timeout: 60000 }).catch(() => console.log('tiles timeout', d));
}
// 実際の開始位置の2秒手前から走らせ、カメラの動きをなじませる
await page.evaluate((d) => { __fly.pos = d; __fly.render(true); }, Math.max(0, +km * 1000 - 2 * +speed)); await sleep(1500);
await page.evaluate(() => { __clock.manual(); __fly.setPlaying(true); });
for (let i = 0; i < 120; i++) { await page.evaluate(() => __clock.step(1000 / 60)); for (let w = 0; w < 500 && !(await page.evaluate(() => __map.areTilesLoaded())); w++) await sleep(10); }
S.data('pos0', await page.evaluate(() => __fly.pos));
await S.frame(Math.round(+sec * 60));
S.data('pos1', await page.evaluate(() => __fly.pos)); console.log(S.meta.data);
await S.finish();
