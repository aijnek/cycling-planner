import assert from "node:assert/strict";
import { test } from "node:test";
import { analyze, gradeClass } from "../public/grade.js";

// 北へまっすぐ進む線。lat 0.001 度 ≒ 111 m
const line = (n, ele) => Array.from({ length: n }, (_, i) => [35 + i * 0.001, 139, ele(i)]);

test("平らな道には上り区間がない", () => {
  const r = analyze(line(100, () => 100));
  assert.equal(r.climbs.length, 0);
  assert.ok(r.xs.at(-1) > 10_000 && r.xs.at(-1) < 11_500);
});

test("約5%の一定の上りを1つの上り区間として見つける", () => {
  // 3km 平ら → 5.5km 上り (約 5%) → 2km 平ら
  const r = analyze(line(100, (i) => (i < 30 ? 0 : i < 80 ? (i - 30) * 5.55 : 277.5)));
  assert.equal(r.climbs.length, 1);
  const [c] = r.climbs;
  assert.ok(Math.abs(c.gain - 277.5) < 30, `標高差 ${c.gain}`);
  assert.ok(c.avg > 4 && c.avg < 6, `平均勾配 ${c.avg}`);
});

test("点が足りないときは空の結果を返す", () => {
  assert.deepEqual(analyze([[35, 139, 0]]).climbs, []);
});

test("勾配の段階は値が大きいほど上がる", () => {
  assert.ok(gradeClass(-5) <= gradeClass(3));
  assert.ok(gradeClass(3) <= gradeClass(12));
});
