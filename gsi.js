// 国土地理院の標高タイル (https://maps.gsi.go.jp/development/demtile.html) から、ルートの点の標高を取り直す。
// BRouterの標高は約90m間隔の衛星標高データから取るため、短い急坂の勾配が出ない。地理院の5mメッシュ (航空レーザー測量など) を優先し、
// 整備されていない所は10mメッシュを使う
import { inflateSync } from "node:zlib";

const SOURCES = [
  { name: "dem5a_png", z: 15 }, // 5mメッシュ (航空レーザー測量)
  { name: "dem5b_png", z: 15 }, // 5mメッシュ (写真測量)
  { name: "dem5c_png", z: 15 }, // 5mメッシュ (写真測量、地形の変化の小さい所)
  { name: "dem_png", z: 14 }, // 10mメッシュ
];
const TILE_URL = "https://cyberjapandata.gsi.go.jp/xyz";
const CACHE_TILES = 300; // 1枚256KB。z15の1枚は約1km四方
const PARALLEL = 8;
const STRUCTURE_MARGIN_M = 15; // 橋とトンネルの前後の、地面の標高を使う点までの距離

// ---- PNG ----

// 8bitのRGB・RGBA・パレットのPNG (インターレースなし) を、画素ごとの [R, G, B] の列にする
export function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error("PNGではありません");
  let pos = 8, width = 0, height = 0, type = 0, palette = null;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), name = buf.toString("ascii", pos + 4, pos + 8), data = buf.subarray(pos + 8, pos + 8 + len);
    if (name === "IHDR") {
      [width, height, type] = [data.readUInt32BE(0), data.readUInt32BE(4), data[9]];
      if (data[8] !== 8 || data[12] !== 0 || ![2, 3, 6].includes(type)) throw new Error("対応していないPNGの形式です");
    } else if (name === "PLTE") palette = data;
    else if (name === "IDAT") idat.push(data);
    else if (name === "IEND") break;
    pos += 12 + len;
  }
  const bpp = { 2: 3, 3: 1, 6: 4 }[type], stride = width * bpp;
  const raw = inflateSync(Buffer.concat(idat));
  const px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, row = y * stride, prev = row - stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? px[row + i - bpp] : 0, b = y ? px[prev + i] : 0, c = i >= bpp && y ? px[prev + i - bpp] : 0;
      let v = raw[src + i];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      px[row + i] = v;
    }
  }
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const k = type === 3 ? px[i] * 3 : i * bpp, from = type === 3 ? palette : px;
    rgb[i * 3] = from[k];
    rgb[i * 3 + 1] = from[k + 1];
    rgb[i * 3 + 2] = from[k + 2];
  }
  return { width, height, rgb };
}

// ---- 標高タイル ----

const tiles = new Map(); // "名前/z/x/y" -> Promise<Float32Array | null>。nullはタイルがない (海など)

// 標高 (m) の列。値のない画素はNaN
async function loadTile(key) {
  const res = await fetch(`${TILE_URL}/${key}.png`, { signal: AbortSignal.timeout(10_000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`標高タイルを取得できません (${res.status})`);
  const { width, height, rgb } = decodePng(Buffer.from(await res.arrayBuffer()));
  const ele = new Float32Array(width * height);
  for (let i = 0; i < ele.length; i++) {
    const v = rgb[i * 3] * 65536 + rgb[i * 3 + 1] * 256 + rgb[i * 3 + 2];
    // 2^23 は値なし、それより大きい値は負の標高。単位は0.01m
    ele[i] = v === 8388608 ? NaN : (v > 8388608 ? v - 16777216 : v) * 0.01;
  }
  return ele;
}

function tile(key) {
  let p = tiles.get(key);
  if (p) {
    tiles.delete(key); // 最近使ったものを後ろに回す
  } else {
    if (tiles.size >= CACHE_TILES) tiles.delete(tiles.keys().next().value);
    p = loadTile(key);
    p.catch(() => tiles.delete(key)); // 取得に失敗したタイルは次の問い合わせで取り直す
  }
  tiles.set(key, p);
  return p;
}

// 点 [lat, lon] がz の何番目のタイルのどの画素の位置にあるか (画素の中心を整数とする)
function pixel([lat, lon], z) {
  const n = 2 ** z * 256, r = (lat * Math.PI) / 180;
  const px = ((lon + 180) / 360) * n - 0.5, py = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n - 0.5;
  return { px, py };
}

// 4つの画素から補間した標高。値のない画素があれば、値のある画素だけで重みを付け直す
function bilinear(get, px, py) {
  const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0;
  let sum = 0, w = 0;
  for (const [dx, dy, k] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
    const v = get(x0 + dx, y0 + dy);
    if (!Number.isNaN(v) && k > 0) { sum += v * k; w += k; }
  }
  return w > 0 ? sum / w : NaN;
}

// pointsの各点の標高。取れなかった点はNaN
async function sample(points) {
  const ele = new Float64Array(points.length).fill(NaN);
  for (const { name, z } of SOURCES) {
    const todo = [];
    points.forEach((p, i) => { if (Number.isNaN(ele[i])) todo.push(i); });
    if (!todo.length) break;
    const pos = new Map(todo.map((i) => [i, pixel(points[i], z)]));
    // 使うタイルを先にまとめて取得する。補間で隣のタイルの画素を使うこともある
    const keys = new Set();
    for (const { px, py } of pos.values()) {
      for (const x of [Math.floor(px), Math.floor(px) + 1]) for (const y of [Math.floor(py), Math.floor(py) + 1]) {
        keys.add(`${name}/${z}/${Math.floor(x / 256)}/${Math.floor(y / 256)}`);
      }
    }
    const loaded = new Map();
    const list = [...keys];
    for (let k = 0; k < list.length; k += PARALLEL) {
      await Promise.all(list.slice(k, k + PARALLEL).map(async (key) => {
        loaded.set(key, await tile(key).catch(() => null));
      }));
    }
    const get = (x, y) => {
      const t = loaded.get(`${name}/${z}/${Math.floor(x / 256)}/${Math.floor(y / 256)}`);
      return t ? t[(((y % 256) + 256) % 256) * 256 + (((x % 256) + 256) % 256)] : NaN;
    };
    for (const i of todo) ele[i] = bilinear(get, pos.get(i).px, pos.get(i).py);
  }
  return ele;
}

const RAD = Math.PI / 180;
const meters = (a, b) => Math.hypot((b[1] - a[1]) * Math.cos(b[0] * RAD), b[0] - a[0]) * RAD * 6371000;

// ルートの線coords [[lat, lon, ele]] の標高を地理院の値に置き換えた線を返す。structuresは橋とトンネルの区間 [{from, to}] (点の番号)で、
// 地理院の標高は地面の高さなので、その区間は前後の地面の標高を直線でつなぐ。取れなかった点が多ければnullを返す
export async function gsiElevation(coords, structures = []) {
  if (coords.length < 2) return null;
  const ele = await sample(coords);
  const missing = ele.filter(Number.isNaN).length;
  if (missing > coords.length * 0.05) return null;

  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + meters(coords[i - 1], coords[i]));
  // 値のない点、橋とトンネルの点を、前後の値のある点の間の直線で埋める
  const fill = new Uint8Array(coords.length);
  ele.forEach((e, i) => { if (Number.isNaN(e)) fill[i] = 1; });
  for (const { from, to } of structures) {
    let a = from, b = to;
    while (a > 0 && cum[from] - cum[a] < STRUCTURE_MARGIN_M) a--;
    while (b < coords.length - 1 && cum[b] - cum[to] < STRUCTURE_MARGIN_M) b++;
    for (let i = a + 1; i < b; i++) fill[i] = 1;
  }
  const known = [];
  for (let i = 0; i < coords.length; i++) if (!fill[i]) known.push(i);
  if (!known.length) return null;
  let k = 0;
  return coords.map((c, i) => {
    if (!fill[i]) return [c[0], c[1], Math.round(ele[i] * 10) / 10];
    while (k < known.length - 1 && known[k + 1] < i) k++;
    const a = known[k], b = known[k + 1];
    let e;
    if (a > i || b === undefined) e = ele[a > i ? a : known.at(-1)]; // 端の点
    else e = ele[a] + ((ele[b] - ele[a]) * (cum[i] - cum[a])) / (cum[b] - cum[a] || 1);
    return [c[0], c[1], Math.round(e * 10) / 10];
  });
}
