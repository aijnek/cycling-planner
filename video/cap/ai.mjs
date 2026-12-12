import fs from 'node:fs';
const [out, text] = process.argv.slice(2);
const O = process.env.APP_ORIGIN || 'http://localhost:5190', H = { 'Content-Type': 'application/json' };
const S = { lat: 36.230981283477924, lon: 137.96905517578128 }, G = { lat: 36.04687828046171, lon: 138.11668395996097 };
const prefs = { traffic: 'very_low', avoid_tunnels: true };
const r0 = await (await fetch(O + '/api/route', { method: 'POST', headers: H, body: JSON.stringify({ waypoints: [S, G], prefs, nogos: [], track: null, reversed: false }) })).json();
fs.writeFileSync('data/route0.json', JSON.stringify(r0));
const t0 = Date.now();
const r = await fetch(O + '/api/chat', { method: 'POST', headers: H, body: JSON.stringify({ messages: [{ role: 'user', content: text }], points: [{ ...S, label: 'S' }, { ...G, label: 'G' }], prefs, pins: [], track: null, reversed: false, nogos: [], stats: r0.stats }) });
const dec = new TextDecoder(); let buf = ''; const evs = [];
for await (const c of r.body) { buf += dec.decode(c, { stream: true }); for (let i; (i = buf.indexOf('\n')) >= 0; buf = buf.slice(i + 1)) { const e = JSON.parse(buf.slice(0, i)); evs.push({ t: Date.now() - t0, e }); console.log(((Date.now() - t0) / 1000).toFixed(1), e.type, e.text || e.reply || e.message || JSON.stringify(e.route?.stats ? { ...e.route.stats, tunnels: e.route.stats.tunnels.length, wps: e.waypoints.map((w) => [w.name, w.lat, w.lon].join()) } : '').slice(0, 900)); } }
fs.writeFileSync(out, JSON.stringify({ text, evs }));
