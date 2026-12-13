// node render-stills.mjs 秒 秒 ... : 確認用の静止画を out/still-*.jpg に書き出す
import {bundle} from '@remotion/bundler'; import {openBrowser, renderStill, selectComposition} from '@remotion/renderer';
const exe='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const serveUrl = await bundle({entryPoint: process.cwd()+'/src/index.ts'});
const b = await openBrowser('chrome',{browserExecutable:exe});
const composition = await selectComposition({serveUrl, id:'movie', puppeteerInstance:b});
for (const t of process.argv.slice(2)) { await renderStill({composition, serveUrl, frame: Math.min(3599,Math.round(t*60)), output:`out/still-${(+t).toFixed(2).padStart(5,'0')}.jpg`, imageFormat:'jpeg', jpegQuality:88, puppeteerInstance:b}); console.log(t); }
process.exit(0);
