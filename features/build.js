// build.sh が抽出した features.geojsonseq (峠の点と名前付きの道) と pois.geojsonseq (補給・休憩地点) から、
// サーバーが読む ../features.json を作る。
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

const pois = await readPois();

await writeFile(
  new URL("../features.json", import.meta.url),
  JSON.stringify({ built: new Date().toISOString().slice(0, 10), passes, roads, pois }),
);
const count = (kind) => pois.filter((p) => p[0] === kind).length;
console.log(`features.json を作成しました: 峠 ${passes.length}件、林道 ${roads.length}本、` +
  `コンビニ ${count("convenience_store")}、道の駅 ${count("roadside_station")}、水場 ${count("drinking_water")}、トイレ ${count("toilet")}、駅 ${count("station")}`);

// 補給・休憩地点を [種類, 緯度, 経度, 名前?] の列にする
async function readPois() {
  const list = [];
  const input = createReadStream(new URL("./pois.geojsonseq", import.meta.url));
  for await (const line of createInterface({ input })) {
    if (!line) continue;
    const { geometry, properties: t } = JSON.parse(line);
    const kind = poiKind(t);
    if (!kind) continue;
    // 建物や敷地の形で描かれたものは、外周の点の平均を位置にする
    const ring = geometry.type === "Point" ? [geometry.coordinates]
      : geometry.type === "Polygon" ? geometry.coordinates[0].slice(1)
      : geometry.coordinates[0][0].slice(1);
    const lon = ring.reduce((s, c) => s + c[0], 0) / ring.length;
    const lat = ring.reduce((s, c) => s + c[1], 0) / ring.length;
    const name = poiName(kind, t);
    const p = [kind, +lat.toFixed(5), +lon.toFixed(5), ...(name ? [name] : [])];
    p.rank = t.highway ? 2 : t.tourism ? 1 : 0; // 重なりを1つにするときに残す順 (JSONには書かれない)
    list.push(p);
  }
  // 点と建物の両方で描かれているなど、同じ種類で近くに重なるものは1つにする。道の駅は敷地や建物ごとに描かれていることがあるので
  // 500m以内を同じものとし、施設全体を表すもの (highway=services など) を残す。ほかは50m以内とし、名前のある方を残す
  list.sort((a, b) => b.rank - a.rank || (b[3] ? 1 : 0) - (a[3] ? 1 : 0));
  const kept = [], cells = new Map();
  const cell = (lat, lon) => `${Math.floor(lat * 200)},${Math.floor(lon * 200)}`; // 約500m四方
  for (const p of list) {
    const [kind, lat, lon] = p;
    const near = [];
    for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) near.push(...(cells.get(cell(lat + dy / 200, lon + dx / 200)) ?? []));
    const gap = kind === "roadside_station" ? 500 : 50;
    if (near.some((q) => q[0] === kind && meters([q[2], q[1]], [lon, lat]) < gap)) continue;
    kept.push(p);
    const key = cell(lat, lon);
    cells.set(key, [...(cells.get(key) ?? []), p]);
  }
  return kept;
}

function poiKind(t) {
  if (/^(private|no)$/.test(t.access)) return null;
  if (t.name?.startsWith("道の駅") && isRoadsideStation(t)) return "roadside_station";
  if (t.shop === "convenience") return "convenience_store";
  if (t.amenity === "drinking_water") return "drinking_water";
  if (t.amenity === "toilets") return "toilet";
  // 地下鉄の駅は輪行で使いにくく、地図上でも数が多いので含めない。遊園地などの小型の鉄道も除く
  if ((t.railway === "station" || t.railway === "halt") && !["subway", "miniature"].includes(t.station)) return "station";
  return null;
}

// 名前が「道の駅」で始まるもののうち、施設全体を表すもの。バス停、信号、駐車場、施設内の店やトイレなどは除く
function isRoadsideStation(t) {
  if (t.highway) return t.highway === "services" || t.highway === "rest_area";
  if (t.tourism) return t.tourism === "information";
  return !t.amenity && !t.shop && !t.leisure && !t.public_transport && !t.railway;
}

function poiName(kind, t) {
  const name = t.name ?? (kind === "convenience_store" ? t.brand : null);
  if (!name) return null;
  if (kind === "convenience_store" && t.branch) return `${name} ${t.branch.split(";")[0]}`;
  if (kind === "station" && !/(駅|ステーション)$/.test(name)) return `${name}駅`;
  return name;
}
