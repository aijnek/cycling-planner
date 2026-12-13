// メイン画面 (index.html) の立体表示。Leafletの地図と同じ場所に重ねるMapLibreの地図で、ルートと地点を表示だけする。
// 斜めから見た地図ではクリックした位置と座標の対応が奥ほど粗くなるので、ルートの編集は2Dの地図で行う
import * as maplibregl from "https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs";
import { roadStyle, POI_KINDS, poiHtml } from "/route-view.js";
import { addGsiDemProtocol, PHOTO_SOURCE, DEM_SOURCE, EXAGGERATION, SKY } from "/terrain.js";

// MapLibreのCSSは立体表示を初めて使うときに読む。読み終えてから地図を作る
await new Promise((done) => {
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = "https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.css";
  css.onload = css.onerror = done;
  document.head.append(css);
});
addGsiDemProtocol(maplibregl);

// MapLibreの縮尺は512pxのタイルが基準で、256pxが基準のLeafletより1小さい値が同じ縮尺になる
const toGl = (zoom) => zoom - 1;
const lngLat = ([lat, lon]) => [lon, lat];
const lineOf = (coords, properties = {}) => ({ type: "Feature", properties, geometry: { type: "LineString", coordinates: coords.map(lngLat) } });
const collection = (features = []) => ({ type: "FeatureCollection", features });

// 進行方向の矢印の画像。2Dの地図と同じく、暗い色で縁取った白い「>」
function arrowImage() {
  const ctx = new OffscreenCanvas(48, 48).getContext("2d");
  ctx.scale(2, 2);
  ctx.lineCap = ctx.lineJoin = "round";
  for (const [color, width] of [["#1d2433", 8], ["#fff", 3]]) {
    ctx.beginPath();
    ctx.moveTo(9.5, 7);
    ctx.lineTo(14.5, 12);
    ctx.lineTo(9.5, 17);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  return ctx.getImageData(0, 0, 48, 48);
}

// 矢印を置く線。同じ道を往復する区間 (twoway) は、行きと帰りの矢印が重ならないように進行方向の左へ寄せるので、区間を分ける
function arrowLines(coords) {
  const key = (a, b) => `${a[0]},${a[1]},${b[0]},${b[1]}`;
  const segs = new Set(coords.slice(1).map((b, i) => key(coords[i], b)));
  const runs = [];
  for (let i = 1; i < coords.length; i++) {
    const twoway = segs.has(key(coords[i], coords[i - 1]));
    if (runs.at(-1)?.twoway === twoway) runs.at(-1).to = i;
    else runs.push({ twoway, from: i - 1, to: i });
  }
  return runs.map((r) => lineOf(coords.slice(r.from, r.to + 1), { twoway: r.twoway }));
}

// 中心centerから半径radius(m)の円
function circleOf({ lat, lon }, radius) {
  const ring = [];
  for (let k = 0; k <= 48; k++) {
    const a = (k / 48) * 2 * Math.PI, d = radius / 6371008.8 / (Math.PI / 180);
    ring.push([lon + (Math.sin(a) * d) / Math.cos((lat * Math.PI) / 180), lat + Math.cos(a) * d]);
  }
  return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } };
}

// el: 地図を入れる要素, center: [lat, lon], zoom: Leafletの縮尺, photo: 航空写真にするか, nogoRadius: 通らない場所の半径 (m),
// onHover: ルートの線にカーソルを載せた位置 {lat, lon} (外れたらnull) を受け取る, onFit: 「ルート全体を表示」を押したときに呼ぶ
export function createMap3d(el, { center, zoom, photo, nogoRadius, onHover, onFit }) {
  const show = (on) => (on ? "visible" : "none");
  const line = { "line-join": "round", "line-cap": "round" };
  const map = new maplibregl.Map({
    container: el,
    center: lngLat(center),
    zoom: toGl(zoom),
    pitch: 60,
    maxPitch: 80,
    attributionControl: false, // 出典はLeafletの地図の右下の欄に出す
    style: {
      version: 8,
      sources: {
        street: { type: "raster", tileSize: 256, maxzoom: 19, tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"] },
        photo: PHOTO_SOURCE,
        dem: DEM_SOURCE,
        shade: DEM_SOURCE, // 陰影は地形と別に読む。同じソースを共有すると陰影が粗くなる
        highlight: { type: "geojson", data: collection() },
        nogos: { type: "geojson", data: collection() },
        route: { type: "geojson", data: collection() },
        arrows: { type: "geojson", data: collection() },
        cursor: { type: "geojson", data: collection() },
      },
      layers: [
        { id: "street", type: "raster", source: "street", layout: { visibility: show(!photo) } },
        { id: "photo", type: "raster", source: "photo", layout: { visibility: show(photo) } },
        // 色の平らな地図では斜面の向きが読み取りにくいので、陰影を重ねる。航空写真には元から影がある
        { id: "shade", type: "hillshade", source: "shade", layout: { visibility: show(!photo) }, paint: { "hillshade-exaggeration": 0.35, "hillshade-shadow-color": "#3b3226" } },
        { id: "highlight", type: "line", source: "highlight", layout: line, paint: { "line-color": "#ff8a00", "line-width": 22, "line-opacity": 0.9 } },
        { id: "nogo-fill", type: "fill", source: "nogos", paint: { "fill-color": "#cf222e", "fill-opacity": 0.2 } },
        { id: "nogo-line", type: "line", source: "nogos", paint: { "line-color": "#cf222e", "line-width": 1 } },
        // 地形に貼った線は傾きの分だけ細く映るので、2Dの地図 (縁取り8px、線4px) より少し太くする
        { id: "route-casing", type: "line", source: "route", layout: line, paint: { "line-color": "#fff", "line-width": 10, "line-opacity": 0.9 } },
        { id: "route", type: "line", source: "route", filter: ["!", ["get", "dashed"]], layout: line, paint: { "line-color": ["get", "color"], "line-width": 5 } },
        // トンネル。破線の長さは線の幅に対する比で、2Dの地図の 8px 6px に合わせる
        { id: "route-dashed", type: "line", source: "route", filter: ["get", "dashed"], paint: { "line-color": ["get", "color"], "line-width": 5, "line-dasharray": [2, 1.5] } },
        {
          id: "arrows", type: "symbol", source: "arrows",
          layout: {
            "symbol-placement": "line", "symbol-spacing": 110, "icon-image": "arrow",
            "icon-allow-overlap": true, "icon-ignore-placement": true,
            "icon-pitch-alignment": "viewport", // 地面に寝かせると斜面に埋もれて欠けるので、画面に正対させる。向きは画面上の線の向きに沿う
            "icon-offset": ["case", ["get", "twoway"], ["literal", [0, -5]], ["literal", [0, 0]]],
          },
        },
        { id: "cursor", type: "circle", source: "cursor", paint: { "circle-radius": 6, "circle-color": "#1d2433", "circle-stroke-color": "#fff", "circle-stroke-width": 2 } },
      ],
      terrain: { source: "dem", exaggeration: EXAGGERATION },
      sky: SKY,
    },
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-left");
  map.addControl({
    onAdd() {
      this.el = document.createElement("div");
      this.el.className = "maplibregl-ctrl maplibregl-ctrl-group";
      this.el.innerHTML = '<button type="button" title="ルート全体を表示" aria-label="ルート全体を表示"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" style="display: block; margin: auto"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>';
      this.el.firstChild.onclick = onFit;
      return this.el;
    },
    onRemove() { this.el.remove(); },
  }, "top-left");

  // 読み込みが終わる前に受け取った内容は覚えておき、終わったときに描く
  let ready = false;
  const state = { photo, cursor: null, highlight: [], data: null };
  let drawnRoute; // 線を描いたルート
  let markers = [], ends = [];

  const marker = (p, html, title = "") => {
    const m = document.createElement("div");
    m.innerHTML = html;
    m.title = title;
    markers.push(new maplibregl.Marker({ element: m }).setLngLat([p.lon, p.lat]).addTo(map));
    return markers.at(-1);
  };

  // 周回ルートなどでスタートとゴールが画面上で重なるときは、2Dの地図と同じくSとGを左右に並べる
  function layoutEnds() {
    if (ends.length < 2) return;
    const [s, g] = ends.map((m) => map.project(m.getLngLat()));
    const near = Math.hypot(s.x - g.x, s.y - g.y) < 26; // 印の直径
    ends[0].setOffset(near ? [-13, 0] : [0, 0]);
    ends[1].setOffset(near ? [13, 0] : [0, 0]);
  }
  map.on("move", layoutEnds);
  // 広い範囲を見ている間は、補給・休憩地点の印を文字のない丸にする (2Dの地図のズーム13未満と同じ)
  const togglePoiSize = () => el.classList.toggle("far", map.getZoom() < toGl(13));
  map.on("zoom", togglePoiSize);
  togglePoiSize();

  function drawBase() {
    if (!ready) return;
    map.setLayoutProperty("street", "visibility", show(!state.photo));
    map.setLayoutProperty("shade", "visibility", show(!state.photo));
    map.setLayoutProperty("photo", "visibility", show(state.photo));
  }
  function drawCursor() {
    if (ready) map.getSource("cursor").setData(state.cursor ? { type: "Point", coordinates: lngLat(state.cursor) } : collection());
  }
  function drawHighlight() {
    if (ready) map.getSource("highlight").setData(collection(state.highlight.map((l) => lineOf(l))));
  }
  function drawData() {
    if (!ready || !state.data) return;
    const { route, pending, points, nogos, pins, pois } = state.data;
    if (route !== drawnRoute) {
      drawnRoute = route;
      const coords = route?.coords ?? [];
      // 道路の種類で塗り分ける。道路の情報がなければ一般道の色の1本の線にする
      const parts = route?.road ?? (coords.length ? [{ from: 0, to: coords.length - 1, kinds: [] }] : []);
      map.getSource("route").setData(collection(parts.map((r) => {
        const { color, dashArray } = roadStyle(r.kinds)[2];
        return lineOf(coords.slice(r.from, r.to + 1), { color, dashed: !!dashArray });
      })));
      map.getSource("arrows").setData(collection(arrowLines(coords)));
    }
    // 計算し直している間は前のルートを薄くし、矢印は出さない
    map.setPaintProperty("route-casing", "line-opacity", pending ? 0.4 : 0.9);
    for (const id of ["route", "route-dashed"]) map.setPaintProperty(id, "line-opacity", pending ? 0.35 : 1);
    map.setLayoutProperty("arrows", "visibility", show(!pending));
    map.getSource("nogos").setData(collection(nogos.map((p) => circleOf(p, nogoRadius))));

    // 印は後に置いたものが手前に出る。補給・休憩地点、地点、マーク、通らない場所の順に置く
    for (const m of markers) m.remove();
    markers = [];
    for (const p of pois) {
      if (POI_KINDS[p.kind]) marker(p, poiHtml(p.kind), p.name ? `${p.name}（${POI_KINDS[p.kind][0]}）` : POI_KINDS[p.kind][0]);
    }
    ends = [];
    for (const p of points) {
      const m = marker(p, `<div class="pt ${p.cls}">${p.label}</div>`, p.name);
      if (p.cls !== "via") ends.push(m);
    }
    for (const p of pins) marker(p, `<div class="pt pin">${p.label}</div>`, p.name);
    nogos.forEach((p, i) => marker(p, `<div class="pt nogo">×<b>${i + 1}</b></div>`, `通らない場所${i + 1}`));
    layoutEnds();
  }

  map.on("load", () => {
    map.addImage("arrow", arrowImage(), { pixelRatio: 2 });
    ready = true;
    drawBase();
    drawData();
    drawCursor();
    drawHighlight();
  });

  // ルートの線にカーソルを載せたら位置を知らせる。線から外れたときは1回だけnullを知らせる
  let hovering = false;
  map.on("mousemove", (e) => {
    const { x, y } = e.point;
    const on = ready && map.queryRenderedFeatures([[x - 8, y - 8], [x + 8, y + 8]], { layers: ["route-casing"] }).length > 0;
    if (on) onHover({ lat: e.lngLat.lat, lon: e.lngLat.lng });
    else if (hovering) onHover(null);
    hovering = on;
  });
  map.on("mouseout", () => {
    if (hovering) onHover(null);
    hovering = false;
  });

  let popup = null;
  const closePopup = () => { popup?.remove(); popup = null; };

  return {
    // 表示する内容 {route: {coords, road} かnull, pending: 計算し直している間はtrue, points: [{lat, lon, label, cls, name?}], nogos, pins, pois}
    show(data) { state.data = data; drawData(); },
    setPhoto(on) { state.photo = on; drawBase(); },
    // 標高プロファイルで指している位置 [lat, lon] を丸印で示す。nullで消す
    setCursor(at) { state.cursor = at; drawCursor(); },
    // 選んだ区間の線 [[[lat, lon]]] を、ルートの下の太い線で示す
    setHighlight(lines) { state.highlight = lines; drawHighlight(); },
    // 2Dの地図から切り替えるときの位置。北を上にし、傾けた視点にする
    enter(center, zoom) {
      map.resize();
      map.jumpTo({ center: lngLat(center), zoom: toGl(zoom), bearing: 0, pitch: 60 });
    },
    // いまの中心 [lat, lon] とLeafletの縮尺
    view() {
      const c = map.getCenter();
      return { center: [c.lat, c.lng], zoom: map.getZoom() + 1 };
    },
    // いまの視点に戻す関数を返す
    keepView() {
      const camera = { center: map.getCenter(), zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() };
      return () => map.easeTo(camera);
    },
    // 点の列 [[lat, lon, 標高(m)?]] が収まる位置と縮尺にする。向きと傾きは変えない。maxZoomはLeafletの縮尺。
    // 傾けた視点では手前が大きく、奥行きが縮んで映り、中心より低い点は下へずれる。真上から見た範囲で決めるとはみ出すので、
    // 画面上の位置を求め、すべての点が収まる最大の縮尺を探す
    fit(points, padding, maxZoom) {
      const rad = Math.PI / 180;
      const mercator = ([lat, lon]) => [(lon + 180) / 360, (1 - Math.log(Math.tan((45 + lat / 2) * rad)) / Math.PI) / 2];
      const all = points.map(mercator);
      const mid = (k) => (Math.min(...all.map((m) => m[k])) + Math.max(...all.map((m) => m[k]))) / 2;
      const [cx, cy] = [mid(0), mid(1)];
      const center = { lng: cx * 360 - 180, lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * cy))) / rad };
      // 地図は中心の地面の高さを基準に映る。中心の地形をまだ読んでいなければ、中心に最も近い点の標高で代える
      const nearest = points[all.reduce((best, m, i) => (Math.hypot(m[0] - cx, m[1] - cy) < Math.hypot(all[best][0] - cx, all[best][1] - cy) ? i : best), 0)];
      const ground = map.queryTerrainElevation(center) || (nearest[2] ?? 0) * EXAGGERATION;
      const unit = 40075016.686 * Math.cos(center.lat * rad); // メルカトル座標の1にあたる長さ (m)
      // 中心からの位置を、画面の右 (x)、奥 (y)、上 (z) の向きで表す
      const sin = Math.sin(map.getBearing() * rad), cos = Math.cos(map.getBearing() * rad);
      const local = all.map(([x, y], i) => [
        (x - cx) * cos - (cy - y) * sin,
        (x - cx) * sin + (cy - y) * cos,
        points[i][2] != null ? (points[i][2] * EXAGGERATION - ground) / unit : 0,
      ]);
      const { clientWidth: w, clientHeight: h } = map.getContainer();
      const pitch = map.getPitch() * rad;
      const eye = h / 2 / Math.tan((map.getVerticalFieldOfView() / 2) * rad); // 視点から画面の中心の地面までの距離 (px)
      const fits = (zoom) => local.every(([x, y, z]) => {
        const scale = 512 * 2 ** zoom, depth = eye + (y * Math.sin(pitch) - z * Math.cos(pitch)) * scale;
        return depth > eye / 10
          && Math.abs((x * scale * eye) / depth) <= w / 2 - padding
          && Math.abs(((y * Math.cos(pitch) + z * Math.sin(pitch)) * scale * eye) / depth) <= h / 2 - padding;
      });
      let lo = 0, hi = maxZoom != null ? toGl(maxZoom) : map.getMaxZoom();
      if (!fits(hi)) {
        for (let i = 0; i < 20; i++) {
          const zoom = (lo + hi) / 2;
          if (fits(zoom)) lo = zoom;
          else hi = zoom;
        }
        hi = lo;
      }
      map.easeTo({ center, zoom: hi });
    },
    // [lat, lon] を中心にし、縮尺がminZoom (Leafletの縮尺) より小さければそこまで拡大する
    moveTo(at, minZoom) {
      map.easeTo({ center: lngLat(at), zoom: Math.max(map.getZoom(), toGl(minZoom)) });
    },
    // 検索した場所の使い道を選ぶメニューを [lat, lon] に出す
    openPopup(at, content) {
      closePopup();
      popup = new maplibregl.Popup({ closeButton: false, className: "pick", offset: 6 }).setLngLat(lngLat(at)).setDOMContent(content).addTo(map);
    },
    closePopup,
  };
}
