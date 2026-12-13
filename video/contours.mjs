// 背景に敷く等高線風の模様を作る
import { contours } from 'd3-contour'; import fs from 'node:fs';
let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
const W = 220, H = 130, hills = Array.from({ length: 26 }, () => [rnd() * W, rnd() * H, 9 + rnd() * 24, (rnd() - 0.3) * 1.2]);
const v = new Float64Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) v[y * W + x] = hills.reduce((a, [hx, hy, r, h]) => a + h * Math.exp(-((x - hx) ** 2 + (y - hy) ** 2) / (2 * r * r)), 0);
const d = contours().size([W, H]).smooth(true).thresholds(Array.from({ length: 22 }, (_, i) => -0.7 + i * 0.13))([...v]).map((c) => c.coordinates.flat().map((r) => 'M' + r.map((p) => `${(p[0] * 9.2 - 50).toFixed(1)} ${(p[1] * 9.2 - 60).toFixed(1)}`).join('L') + 'Z').join(''));
fs.writeFileSync('src/contours.json', JSON.stringify(d)); console.log(d.length, d.join('').length);
