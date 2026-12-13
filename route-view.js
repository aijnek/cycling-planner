// ルートの線の色と標高プロファイル。メイン画面 (index.html) と3D走行イメージ (flyover.html) で同じ見た目にする
import { analyze, bands, gradeClass } from "./grade.js";
export { gradeAt } from "./grade.js";

// 道路の種類 (server.jsのroadSectionsのkinds) ごとの線の色。1つの区間に複数当たる場合 (幹線道路のトンネルなど) は先に挙げたものを使う。
// dashArrayは線の幅4pxのときの破線の長さ (px)
export const ROAD_STYLES = [
  ["tunnel", "トンネル", { color: "#1d2433", dashArray: "8 6" }],
  ["unpaved", "未舗装", { color: "#a8642a" }],
  ["busy", "幹線道路", { color: "#e5484d" }],
  ["unknown", "不明", { color: "#98a2b3" }],
  ["", "一般道", { color: "#4c3fe0" }],
];
export const roadStyle = (kinds) => ROAD_STYLES.find(([k]) => !k || kinds.includes(k));

// 地図の凡例の項目。road (ルートの区間 {kinds}) にある種類だけを出す
export function roadLegendRows(road) {
  const shown = new Set(road.map((r) => roadStyle(r.kinds)[0]));
  return ROAD_STYLES.filter(([k]) => shown.has(k)).map(([, label, { color, dashArray }]) => {
    const row = document.createElement("div");
    row.innerHTML = `<i style="border-top-style: ${dashArray ? "dashed" : "solid"}; border-top-color: ${color}"></i>${label}`;
    return row;
  });
}

// ルート沿いの補給・休憩地点 (server.jsのpoisAlongの結果) の種類 -> [名前, 地図の印の文字, 色]
export const POI_KINDS = {
  convenience_store: ["コンビニ", "コ", "#e8590c"],
  roadside_station: ["道の駅", "道", "#2b8a3e"],
  drinking_water: ["水場", "水", "#1c7ed6"],
  toilet: ["トイレ", "WC", "#9c36b5"],
  station: ["駅", "駅", "#495057"],
};
// 地図の印。見た目はページのCSSの .poi で決める
export const poiHtml = (kind) => {
  const [, glyph, color] = POI_KINDS[kind];
  return `<div class="poi${glyph.length > 1 ? " small" : ""}" style="background: ${color}">${glyph}</div>`;
};

// 勾配の4段階 (grade.jsのgradeClass) の色と凡例
const GRADE_COLORS = ["#d4d2f4", "#f6c445", "#ee8434", "#d43a3a"];
const GRADE_LABELS = ["3%未満", "3〜6%", "6〜9%", "9%以上"];
export const GRADE_LEGEND = `勾配${GRADE_LABELS.map((l, i) => `<span><i style="background: ${GRADE_COLORS[i]}"></i>${l}</span>`).join("")}`;

// coordsは [[lat, lon, ele]]、sourceは標高の出所 (server.jsのele_source)。標高のない点を除いて勾配と上り区間を求める。返すのは
// {pts: 標高のある点, xs, grid, max, maxAt, climbs (grade.jsのanalyzeの結果), bands: 塗り分けの区間}。求められなければnull
export function profileOf(coords, source) {
  const pts = coords.filter((c) => c[2] != null);
  const a = pts.length >= 2 ? analyze(pts, source) : null;
  // 200m以上、全体の1/300以上の長さの区間ごとに、平均勾配で塗り分ける
  return a?.grid.length ? { pts, ...a, bands: bands(a.grid, Math.max(200, a.xs.at(-1) / 300)) } : null;
}

// viewBox 0 0 600 100 のSVGの中の #profile-path (標高の線)、#profile-area (線より下を切り抜くclipPathの形)、
// #profile-grades (勾配の帯を入れる)、#profile-pois (補給・休憩地点poisの目盛りを入れる) を描く。profがnullなら消す。
// 返すのは {lo, hi: 最低・最高標高, X: 距離(m)からx座標への変換}
export function drawProfile(prof, pois) {
  const $ = (id) => document.getElementById(id);
  const NS = "http://www.w3.org/2000/svg";
  if (!prof) {
    $("profile-path").setAttribute("d", "");
    $("profile-area").setAttribute("d", "");
    $("profile-grades").replaceChildren();
    $("profile-pois").replaceChildren();
    return null;
  }
  const { pts, xs } = prof;
  const dist = xs.at(-1);
  const eles = pts.map((c) => c[2]);
  const lo = Math.min(...eles), hi = Math.max(...eles);
  const y = (e) => (96 - ((e - lo) / (hi - lo || 1)) * 90).toFixed(1);
  const X = (d) => (d / dist) * 600;
  const d = pts.map((c, i) => `${i ? "L" : "M"}${X(xs[i]).toFixed(1)} ${y(c[2])}`).join("");
  $("profile-path").setAttribute("d", d);
  $("profile-area").setAttribute("d", `${d}L600 100L0 100Z`);

  // 標高の下側を、勾配の段階が同じ区間が続く範囲ごとの縦の帯で塗る
  const rects = [];
  for (const b of prof.bands) {
    const cls = gradeClass(b.grade);
    if (rects.at(-1)?.cls === cls) rects.at(-1).to = b.to;
    else rects.push({ cls, from: b.from, to: b.to });
  }
  $("profile-grades").replaceChildren(...rects.map(({ cls, from, to }) => {
    const r = document.createElementNS(NS, "rect");
    for (const [k, v] of [["x", X(from)], ["width", X(to) - X(from)], ["y", 0], ["height", 100], ["fill", GRADE_COLORS[cls]]]) r.setAttribute(k, v);
    return r;
  }));

  // ルート沿いの補給・休憩地点を下端の目盛りで示す。p.dはルートがその地点の近くを通る位置 (スタートからの距離, m) で、2回通れば2つある
  $("profile-pois").replaceChildren(...(pois ?? []).filter((p) => POI_KINDS[p.kind]).flatMap((p) => p.d.map((at) => {
    const l = document.createElementNS(NS, "line");
    const x = Math.min(X(at), 600).toFixed(1);
    for (const [k, v] of [["stroke", POI_KINDS[p.kind][2]], ["x1", x], ["x2", x], ["y1", 86], ["y2", 100], ["vector-effect", "non-scaling-stroke"]]) l.setAttribute(k, v);
    return l;
  })));
  return { lo, hi, X };
}
