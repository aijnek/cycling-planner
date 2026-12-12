// build.sh が抽出した features.geojsonseq (峠の点と名前付きの道) から、サーバーが読む ../features.json を作る。
import { createReadStream } from "node:fs";
import { writeFile } from "node:fs/promises";
import { createInterface } from "node:readline";

const PAVED = new Set(["asphalt", "paved", "concrete", "paving_stones", "sett"]);

const meters = ([lon1, lat1], [lon2, lat2]) => {
  const rad = Math.PI / 180;
  return Math.hypot((lon2 - lon1) * rad * Math.cos(((lat1 + lat2) / 2) * rad), (lat2 - lat1) * rad) * 6371000;
};

const passes = [];
const ways = []; // {name, pts: [[lon, lat]], m, paved: true | false | null}

const input = createReadStream(new URL("./features.geojsonseq", import.meta.url));
for await (const line of createInterface({ input })) {
  if (!line) continue;
  const { geometry, properties: t } = JSON.parse(line);
  if (!t.name) continue;
  if (geometry.type === "Point") {
    if (t.mountain_pass !== "yes" && t.natural !== "saddle") continue;
    const ele = parseFloat(t.ele);
    passes.push({
      name: t.name, lat: geometry.coordinates[1], lon: geometry.coordinates[0],
      ...(Number.isFinite(ele) && { ele_m: Math.round(ele) }),
      // mountain_pass は道路の峠に付くことが多いが、登山道の峠にも付く。saddle だけの点は登山道の鞍部が多い
      kind: t.mountain_pass === "yes" ? "mountain_pass" : "saddle",
    });
  } else if (geometry.type === "LineString") {
    // 林道として扱うのは、track か、名前に「林道」を含む道
    if (t.highway !== "track" && !t.name.includes("林道")) continue;
    const pts = geometry.coordinates;
    let m = 0;
    for (let i = 1; i < pts.length; i++) m += meters(pts[i - 1], pts[i]);
    const paved = t.surface ? PAVED.has(t.surface) : t.tracktype ? t.tracktype === "grade1" : null;
    ways.push({ name: t.name, pts, m, paved });
  }
}

// 同じ名前で端点がつながっている区間を1本の道にまとめる
const parent = ways.map((_, i) => i);
const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
const seen = new Map();
ways.forEach((way, i) => {
  for (const p of [way.pts[0], way.pts.at(-1)]) {
    const key = `${way.name}|${p}`;
    if (seen.has(key)) parent[find(i)] = find(seen.get(key));
    else seen.set(key, i);
  }
});
const groups = new Map();
ways.forEach((way, i) => {
  const g = groups.get(find(i)) ?? { name: way.name, m: 0, pavedM: 0, unpavedM: 0, longest: way };
  g.m += way.m;
  if (way.paved === true) g.pavedM += way.m;
  if (way.paved === false) g.unpavedM += way.m;
  if (way.m > g.longest.m) g.longest = way;
  groups.set(find(i), g);
});

const roads = [...groups.values()]
  .filter((g) => g.m >= 500)
  .map((g) => {
    const [lon, lat] = g.longest.pts[Math.floor(g.longest.pts.length / 2)]; // 道の上にある代表点
    const known = g.pavedM + g.unpavedM;
    const share = known ? g.unpavedM / known : null;
    return {
      name: g.name, lat, lon, length_km: +(g.m / 1000).toFixed(1),
      surface: share === null ? "unknown" : share > 0.7 ? "unpaved" : share < 0.3 ? "paved" : "mixed",
    };
  });

await writeFile(
  new URL("../features.json", import.meta.url),
  JSON.stringify({ built: new Date().toISOString().slice(0, 10), passes, roads }),
);
console.log(`features.json を作成しました: 峠 ${passes.length}件、林道 ${roads.length}本`);
