// FITのコースファイル (Garminなどのサイクルコンピューターがナビに使う形式) を作る。ブラウザとNode.jsの両方で動く。
// 仕様: https://developer.garmin.com/fit/protocol/ と、FIT SDKのProfile (メッセージとフィールドの番号)

// コースポイントの種類 (FITのcourse_point) と、端末に出す名前。名前は端末の表示に収まるよう短くする
export const CUE_KINDS = {
  left: [6, "左折"],
  right: [7, "右折"],
  slight_left: [19, "やや左"],
  slight_right: [21, "やや右"],
  sharp_left: [20, "大きく左"],
  sharp_right: [22, "大きく右"],
  keep_left: [16, "左方向"],
  keep_right: [17, "右方向"],
  u_turn: [23, "Uターン"],
  roundabout: [0, "ロータリー"],
  point: [0, ""], // 経由地。名前は地点の名前
};

const SPEED = 20 / 3.6; // 各点の時刻を決めるための速さ (m/s)。端末のバーチャルパートナーの速さになる
const FIT_EPOCH = Date.UTC(1989, 11, 31) / 1000;
const NAME_BYTES = 64, POINT_NAME_BYTES = 32; // 文字列フィールドの長さ (終端のNULを含む)。長い名前は端末が表示の幅で切る

// 基本型: [番号, バイト数, 書き込み]
const T = {
  enum: [0x00, 1, (v, o, x) => v.setUint8(o, x)],
  uint8: [0x02, 1, (v, o, x) => v.setUint8(o, x)],
  uint16: [0x84, 2, (v, o, x) => v.setUint16(o, x, true)],
  sint32: [0x85, 4, (v, o, x) => v.setInt32(o, x, true)],
  uint32: [0x86, 4, (v, o, x) => v.setUint32(o, x, true)],
};
const INVALID = { enum: 0xff, uint8: 0xff, uint16: 0xffff, sint32: 0x7fffffff, uint32: 0xffffffff };

// メッセージの定義: グローバル番号と、フィールド [番号, 型 (文字列はバイト数), 名前]
const MESSAGES = {
  file_id: [0, [[0, "enum", "type"], [1, "uint16", "manufacturer"], [2, "uint16", "product"], [4, "uint32", "time_created"]]],
  course: [31, [[4, "enum", "sport"], [5, NAME_BYTES, "name"]]],
  lap: [19, [
    [253, "uint32", "timestamp"], [2, "uint32", "start_time"],
    [3, "sint32", "start_lat"], [4, "sint32", "start_lon"], [5, "sint32", "end_lat"], [6, "sint32", "end_lon"],
    [7, "uint32", "elapsed"], [8, "uint32", "timer"], [9, "uint32", "distance"], [21, "uint16", "ascent"], [22, "uint16", "descent"],
  ]],
  event: [21, [[253, "uint32", "timestamp"], [0, "enum", "event"], [1, "enum", "event_type"], [4, "uint8", "group"]]],
  record: [20, [[253, "uint32", "timestamp"], [0, "sint32", "lat"], [1, "sint32", "lon"], [2, "uint16", "altitude"], [5, "uint32", "distance"]]],
  course_point: [32, [
    [254, "uint16", "index"], [1, "uint32", "timestamp"], [2, "sint32", "lat"], [3, "sint32", "lon"],
    [4, "uint32", "distance"], [5, "enum", "type"], [6, POINT_NAME_BYTES, "name"],
  ]],
};

const semicircles = (deg) => Math.round((deg * 2 ** 31) / 180);
const RAD = Math.PI / 180;
const meters = ([lat0, lon0], [lat, lon]) => Math.hypot((lon - lon0) * Math.cos(lat * RAD), lat - lat0) * RAD * 6371000;

// UTF-8でbytes-1バイト以内に収め、文字の途中で切らない
function utf8(text, bytes) {
  const enc = new TextEncoder();
  let out = enc.encode(text);
  if (out.length < bytes) return out;
  const chars = [...text];
  while (chars.length && (out = enc.encode(chars.join(""))).length >= bytes) chars.pop();
  return out;
}

function crc16(bytes, crc = 0) {
  const table = [0x0000, 0xcc01, 0xd801, 0x1400, 0xf001, 0x3c00, 0x2800, 0xe401, 0xa001, 0x6c00, 0x7800, 0xb401, 0x5000, 0x9c01, 0x8801, 0x4400];
  for (const byte of bytes) {
    let tmp = table[crc & 0xf];
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ table[byte & 0xf];
    tmp = table[crc & 0xf];
    crc = ((crc >> 4) & 0x0fff) ^ tmp ^ table[(byte >> 4) & 0xf];
  }
  return crc;
}

// name: コース名, coords: [[lat, lon, ele]], points: [{lat, lon, d: スタートからの距離(m), kind: CUE_KINDSのキー, name?}]
export function encodeCourse({ name, coords, points = [] }) {
  const chunks = [];
  const local = {}; // メッセージ名 -> ローカル番号
  const write = (msg, values) => {
    const [global, fields] = MESSAGES[msg];
    if (!(msg in local)) {
      local[msg] = Object.keys(local).length;
      const def = new DataView(new ArrayBuffer(6 + fields.length * 3));
      def.setUint8(0, 0x40 | local[msg]);
      def.setUint8(2, 0); // リトルエンディアン
      def.setUint16(3, global, true);
      def.setUint8(5, fields.length);
      fields.forEach(([num, type], i) => {
        const [base, size] = typeof type === "number" ? [0x07, type] : T[type];
        def.setUint8(6 + i * 3, num);
        def.setUint8(7 + i * 3, size);
        def.setUint8(8 + i * 3, base);
      });
      chunks.push(new Uint8Array(def.buffer));
    }
    const size = fields.reduce((s, [, type]) => s + (typeof type === "number" ? type : T[type][1]), 1);
    const buf = new Uint8Array(size);
    const view = new DataView(buf.buffer);
    buf[0] = local[msg];
    let o = 1;
    for (const [, type, key] of fields) {
      const x = values[key];
      if (typeof type === "number") {
        buf.set(utf8(x ?? "", type), o); // 残りは0 (NUL) のまま
        o += type;
      } else {
        T[type][2](view, o, x == null || !Number.isFinite(x) ? INVALID[type] : x);
        o += T[type][1];
      }
    }
    chunks.push(buf);
  };

  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + meters(coords[i - 1], coords[i]));
  const total = cum.at(-1);
  const start = Math.floor(Date.now() / 1000) - FIT_EPOCH;
  const time = (d) => start + Math.round(d / SPEED);
  // 獲得標高と下りの合計。10m以内の上下は誤差とみなして数えない (サーバーのtrackLegと同じ扱い)
  let ascent = 0, descent = 0, ref = null;
  for (const [, , ele] of coords) {
    if (ele == null) continue;
    if (ref === null) ref = ele;
    else if (ele > ref + 10) { ascent += ele - ref; ref = ele; }
    else if (ele < ref - 10) { descent += ref - ele; ref = ele; }
  }
  const [first, last] = [coords[0], coords.at(-1)];

  write("file_id", { type: 6, manufacturer: 255, product: 0, time_created: start }); // 6: コース, 255: 開発用
  write("course", { sport: 2, name }); // 2: 自転車
  write("lap", {
    timestamp: time(total), start_time: start,
    start_lat: semicircles(first[0]), start_lon: semicircles(first[1]), end_lat: semicircles(last[0]), end_lon: semicircles(last[1]),
    elapsed: Math.round((total / SPEED) * 1000), timer: Math.round((total / SPEED) * 1000), distance: Math.round(total * 100),
    ascent: Math.round(ascent), descent: Math.round(descent),
  });
  write("event", { timestamp: start, event: 0, event_type: 0, group: 0 }); // タイマーの開始
  coords.forEach(([lat, lon, ele], i) => {
    write("record", {
      timestamp: time(cum[i]), lat: semicircles(lat), lon: semicircles(lon),
      altitude: ele == null ? null : Math.round((ele + 500) * 5), distance: Math.round(cum[i] * 100),
    });
  });
  [...points].sort((a, b) => a.d - b.d).forEach((p, i) => {
    const [type, label] = CUE_KINDS[p.kind];
    write("course_point", {
      index: i, timestamp: time(p.d), lat: semicircles(p.lat), lon: semicircles(p.lon),
      distance: Math.round(p.d * 100), type, name: p.name ?? label,
    });
  });
  write("event", { timestamp: time(total), event: 0, event_type: 9, group: 0 }); // タイマーの停止 (stop_disable_all)

  const dataSize = chunks.reduce((s, c) => s + c.length, 0);
  const file = new Uint8Array(14 + dataSize + 2);
  const view = new DataView(file.buffer);
  view.setUint8(0, 14);
  view.setUint8(1, 0x10); // プロトコル 1.0
  view.setUint16(2, 2100, true); // プロファイル 21.00
  view.setUint32(4, dataSize, true);
  file.set(new TextEncoder().encode(".FIT"), 8);
  view.setUint16(12, crc16(file.subarray(0, 12)), true);
  let o = 14;
  for (const c of chunks) {
    file.set(c, o);
    o += c.length;
  }
  view.setUint16(o, crc16(file.subarray(0, o)), true);
  return file;
}

// ---- 読み込み ----

// FITファイルから、線 (record) とコースポイント (course_point) とコース名を取り出す。
// コースのファイルのほか、走行記録 (アクティビティ) のファイルでも位置のあるrecordがあれば線になる。
// 戻り値: { name, coords: [[lat, lon, ele]], points: [{lat, lon, d: スタートからの距離(m), type: CUE_KINDSの番号, name}], own: このアプリで書き出したファイルか }
export function decodeCourse(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const fail = () => { throw new Error("FITファイルとして読み取れませんでした。"); };
  const isFit = (o) => o + 12 <= data.length && String.fromCharCode(...data.subarray(o + 8, o + 12)) === ".FIT";
  if (!isFit(0)) fail();
  const text = new TextDecoder();
  const deg = (x) => (x == null ? null : (x * 180) / 2 ** 31);
  let name = "", manufacturer = null, product = null;
  const coords = [], points = [];

  // 1つのファイルに複数のFITが続くことがある (chained FIT)。順に読む
  for (let start = 0; isFit(start);) {
    const headerSize = data[start];
    const end = start + headerSize + view.getUint32(start + 4, true);
    if (headerSize < 12 || end > data.length) fail();
    const defs = []; // ローカル番号 -> { global, little, fields: [{num, size, base, at}], size }
    let o = start + headerSize;
    while (o < end) {
      const h = data[o++];
      const compressed = h & 0x80; // 時刻を省いた短いヘッダー。中身はふつうのデータメッセージ
      const local = compressed ? (h >> 5) & 3 : h & 0x0f;
      if (!compressed && h & 0x40) {
        if (o + 5 > end) fail();
        const little = data[o + 1] === 0;
        const global = view.getUint16(o + 2, little);
        const n = data[o + 4];
        o += 5;
        const fields = [];
        let size = 0;
        for (let i = 0; i < n; i++, o += 3) {
          fields.push({ num: data[o], size: data[o + 1], base: data[o + 2] & 0x1f, at: size });
          size += data[o + 1];
        }
        if (h & 0x20) { // 開発者フィールド。中身は使わず、長さだけ数える
          const m = data[o++];
          for (let i = 0; i < m; i++, o += 3) size += data[o + 1];
        }
        if (o > end) fail();
        defs[local] = { global, little, fields, size };
        continue;
      }
      const def = defs[local];
      if (!def || o + def.size > end) fail();
      const msg = readMessage(view, o, def, text);
      o += def.size;
      if (def.global === 0) [manufacturer, product] = [msg[1] ?? null, msg[2] ?? null];
      else if (def.global === 31 && typeof msg[5] === "string") name ||= msg[5];
      else if (def.global === 20) {
        const [lat, lon] = [deg(msg[0]), deg(msg[1])];
        if (lat == null || lon == null) continue;
        const alt = msg[78] ?? msg[2]; // enhanced_altitude があればそちら
        coords.push([lat, lon, alt == null ? null : alt / 5 - 500]);
      } else if (def.global === 32) {
        const [lat, lon] = [deg(msg[2]), deg(msg[3])];
        if (lat == null || lon == null) continue;
        points.push({ lat, lon, d: msg[4] == null ? null : msg[4] / 100, type: msg[5] ?? 0, name: typeof msg[6] === "string" ? msg[6] : "" });
      }
    }
    start = end + 2; // ファイル末尾のCRC
  }
  if (coords.some(([lat, lon]) => !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180))) throw new Error("FITファイルに不正な座標があります。");
  return { name, coords, points, own: manufacturer === 255 && product === 0 };
}

// データメッセージのフィールドを番号ごとに読む。無効値 (各型の最大値など) はnullにする。使わない型 (64ビットなど) は読まない
function readMessage(view, o, { little, fields }, text) {
  const out = {};
  for (const { num, size, base, at } of fields) {
    const p = o + at;
    let x;
    if (base === 7) { // 文字列。NULまで
      const bytes = new Uint8Array(view.buffer, view.byteOffset + p, size);
      const z = bytes.indexOf(0);
      x = text.decode(z < 0 ? bytes : bytes.subarray(0, z)).trim();
    } else if ((base === 0 || base === 2 || base === 0x0a) && size >= 1) {
      x = view.getUint8(p);
      if (x === (base === 0x0a ? 0 : 0xff)) x = null;
    } else if ((base === 4 || base === 0x0b) && size >= 2) {
      x = view.getUint16(p, little);
      if (x === (base === 0x0b ? 0 : 0xffff)) x = null;
    } else if (base === 3 && size >= 2) {
      x = view.getInt16(p, little);
      if (x === 0x7fff) x = null;
    } else if ((base === 6 || base === 0x0c) && size >= 4) {
      x = view.getUint32(p, little);
      if (x === (base === 0x0c ? 0 : 0xffffffff)) x = null;
    } else if (base === 5 && size >= 4) {
      x = view.getInt32(p, little);
      if (x === 0x7fffffff) x = null;
    } else continue;
    out[num] = x;
  }
  return out;
}
