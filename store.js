// ルートをブラウザの中 (IndexedDB) に残す。サーバーには送らない。
// work: 作業中のルート (キーは "current")。開き直したときに戻す
// routes: マイルートの一覧に出す内容 {name, updated, distance_km, ascent_m}
// bodies: マイルートの中身 (キーはルート名)。一覧を出すたびに全部を読まないよう、一覧と分けて置く

let db = null;

const open = () => new Promise((resolve, reject) => {
  const r = indexedDB.open("cycling-planner", 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore("work");
    r.result.createObjectStore("routes", { keyPath: "name" });
    r.result.createObjectStore("bodies");
  };
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});

// fnに渡したストアへの操作を1つのトランザクションで行い、fnが返したリクエストの結果を返す
async function run(names, mode, fn) {
  db ??= open();
  const tx = (await db).transaction(names, mode);
  const req = fn(...names.map((n) => tx.objectStore(n)));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const getWork = () => run(["work"], "readonly", (s) => s.get("current"));
export const putWork = (state) => run(["work"], "readwrite", (s) => s.put(state, "current"));

export const listRoutes = () => run(["routes"], "readonly", (s) => s.getAll());
export const getRoute = (name) => run(["bodies"], "readonly", (s) => s.get(name));
// 同じ名前のルートがあれば置き換える
export const putRoute = (entry, body) => run(["routes", "bodies"], "readwrite", (routes, bodies) => {
  bodies.put(body, entry.name);
  return routes.put(entry);
});
export const deleteRoute = (name) => run(["routes", "bodies"], "readwrite", (routes, bodies) => {
  bodies.delete(name);
  return routes.delete(name);
});
