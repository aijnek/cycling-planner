import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve('frames');
http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(root + path.sep) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': f.endsWith('.json') ? 'application/json' : 'image/jpeg', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'max-age=60' }); fs.createReadStream(f).pipe(r); }).listen(8123, '127.0.0.1');
