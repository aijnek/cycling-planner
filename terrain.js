// 国土地理院の標高タイルと航空写真をMapLibreで3D地形として表示するための定義。
// 3D走行イメージ (flyover.html) とメイン画面の立体表示 (map3d.js) で同じ地形にする

export const GSI = '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank">国土地理院</a>';

// 標高タイル (dem_png) の1画素 (r, g, b) の標高 (m)。2^23 は「値なし」でnull、それより大きい値は負の標高
export function demMeters(r, g, b) {
  const v = r * 65536 + g * 256 + b;
  return v === 8388608 ? null : (v > 8388608 ? v - 16777216 : v) * 0.01;
}

// 標高タイルを、MapLibreが読めるTerrarium形式に変換して返す gsidem:// を使えるようにする
export function addGsiDemProtocol(maplibregl) {
  maplibregl.addProtocol("gsidem", async (params, abort) => {
    const url = params.url.replace("gsidem://", "https://");
    const res = await fetch(url, { signal: abort.signal });
    if (res.status === 404) { // 海などタイルがない所は標高0mの平らな地形にする
      const flat = new OffscreenCanvas(256, 256), fctx = flat.getContext("2d");
      fctx.fillStyle = "rgb(128,0,0)";
      fctx.fillRect(0, 0, 256, 256);
      return { data: await createImageBitmap(flat) };
    }
    if (!res.ok) throw new Error(`標高タイルを取得できません (${res.status})`);
    const img = await createImageBitmap(await res.blob());
    const canvas = new OffscreenCanvas(img.width, img.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, img.width, img.height);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      const h = (demMeters(px[i], px[i + 1], px[i + 2]) ?? 0) + 32768;
      px[i] = Math.floor(h / 256);
      px[i + 1] = Math.floor(h) % 256;
      px[i + 2] = Math.floor((h - Math.floor(h)) * 256);
      px[i + 3] = 255;
    }
    ctx.putImageData(data, 0, 0);
    return { data: await createImageBitmap(canvas) };
  });
}

// MapLibreのスタイルのsourcesに入れる定義。DEM_SOURCEは addGsiDemProtocol を呼んでから使う
export const PHOTO_SOURCE = {
  type: "raster", tileSize: 256, maxzoom: 18, attribution: GSI,
  tiles: ["https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg"],
};
export const DEM_SOURCE = {
  type: "raster-dem", tileSize: 256, maxzoom: 14, encoding: "terrarium", attribution: GSI,
  tiles: ["gsidem://cyberjapandata.gsi.go.jp/xyz/dem_png/{z}/{x}/{y}.png"],
};

// 地形の起伏の強調 (倍)。等倍では関東の山が平たく見える
export const EXAGGERATION = 1.5;

export const SKY = {
  "sky-color": "#8cc0ee", "horizon-color": "#dfeaf3", "fog-color": "#dfeaf3",
  "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.75, "atmosphere-blend": 0,
};
