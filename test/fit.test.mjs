import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeCourse, encodeCourse } from "../public/fit.js";

test("書き出したFITを読み戻すと、線と曲がり角とコース名がそろう", () => {
  const coords = Array.from({ length: 50 }, (_, i) => [35.68 + i * 0.001, 139.76 + i * 0.0005, 10 + i]);
  const points = [
    { lat: coords[10][0], lon: coords[10][1], d: 1200, kind: "left" },
    { lat: coords[30][0], lon: coords[30][1], d: 3600, kind: "point", name: "峠の茶屋" },
  ];
  const fit = decodeCourse(encodeCourse({ name: "テストのコース", coords, points }));

  assert.equal(fit.name, "テストのコース");
  assert.equal(fit.own, true);
  assert.equal(fit.coords.length, coords.length);
  for (const [i, [lat, lon, ele]] of fit.coords.entries()) {
    assert.ok(Math.abs(lat - coords[i][0]) < 1e-6 && Math.abs(lon - coords[i][1]) < 1e-6, `${i} 番目の点の位置`);
    assert.ok(Math.abs(ele - coords[i][2]) < 0.5, `${i} 番目の点の標高`);
  }
  assert.equal(fit.points.length, 2);
  assert.equal(fit.points[1].name, "峠の茶屋");
});

test("FITでないファイルは読み取れないと伝える", () => {
  assert.throws(() => decodeCourse(new TextEncoder().encode("<gpx></gpx>")), /FITファイルとして読み取れませんでした/);
});
