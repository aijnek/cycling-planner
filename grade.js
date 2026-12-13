// 勾配の計算と上り区間の抽出。ブラウザ (標高プロファイル) とNode.js (AIに返すルートの集計) の両方で使う

// 塗り分けの境目 (%)。3%未満 (下りを含む)、3〜6%、6〜9%、9%以上の4段階
const GRADE_STEPS = [3, 6, 9];
export const gradeClass = (g) => GRADE_STEPS.filter((s) => g >= s).length;

const STEP_M = 10; // 標高を取り直す間隔
const MAX_SAMPLES = 50_000; // 長いルートでは間隔を広げる
// 標高をsmooth(m)の移動平均でならし、window(m)の前後の標高差から勾配を求める。幅は標高の出所で変える。
// gsi: 地理院の5mメッシュ (gsi.js)。道の位置のずれで拾う斜面の高さの揺れをならす程度にする。
// route: BRouterの標高 (約90m間隔の衛星標高データ) か取り込んだGPXの標高。山腹をつづら折りで上る道では数十mの上下が混じる
export const SMOOTHING = { gsi: { smooth: 100, window: 100 }, route: { smooth: 400, window: 200 } };
// 上り区間の条件。上り始めの最低点から最高点までを1つの区間とし、最高点からの下りが許容量を超えたら区切る。
// 許容量は上った高さに応じて増やし、大きな上りほど途中の下りを含められるようにする。
// 途中の下りや平坦を含めたために平均勾配が足りなくなった区間は、いちばん大きい下りの所で2つに分けて調べ直す
const MIN_DIP_M = 10;
const tolerance = (gain) => Math.max(MIN_DIP_M, gain * 0.15);
const GENTLE_PCT = 2, GENTLE_SPLIT_M = 1000; // この勾配未満が続く両端は切り落とし、途中でこの距離以上続けば区切る
const MIN_GAIN_M = 50, MIN_AVG_PCT = 3; // 採用する区間の標高差と平均勾配
const STEEP_MIN_GAIN_M = 30, STEEP_MIN_AVG_PCT = 6; // 急な坂は標高差がこれ以上あれば採用する
// 尾根道のように途中の上り下りで平均勾配が下がった長い上りは、平均がLOOSE_AVG_PCT以上で、
// 途中のMIN_DIP_M以上の下りを除いて上った分を数えた平均がCLIMBING_AVG_PCT以上なら1つの区間にする
const LOOSE_AVG_PCT = 2.5, CLIMBING_AVG_PCT = 3.5;
// 分けられる下りがなくても平均勾配が足りない区間は、緩い上りの先に急な上りがある形なので、
// 頂上から戻って、その先STEEP_SPAN_Mの平均勾配がSTEEP_PART_PCT以上の所までを上り区間にする
const STEEP_PART_PCT = 3, STEEP_SPAN_M = 500;

// gridのfrom番目からto番目までの、上りの候補 [[最低点, 最高点]] (gridの番号)
function candidates(grid, from, to, tol) {
  const list = [];
  let start = from, peak = from;
  for (let i = from + 1; i <= to; i++) {
    const e = grid[i].ele;
    if (e > grid[peak].ele) peak = i;
    else if (e < grid[start].ele) start = peak = i; // 上り始める前に下がった
    else if (grid[peak].ele - e > tol(grid[peak].ele - grid[start].ele)) {
      list.push([start, peak]);
      // 頂上から下る途中の上り返し (許容量に収まる下りの後で、頂上より低い所までの上り) も拾えるよう、頂上から調べ直す
      i = peak;
      start = peak = i;
    }
  }
  if (peak > start) list.push([start, peak]);
  return list;
}

// gridのfrom番目からto番目までにあるMIN_DIP_M以上の下りの合計
function dips(grid, from, to) {
  let sum = 0, hi = grid[from].ele, lo = hi, down = false;
  for (let i = from + 1; i <= to; i++) {
    const e = grid[i].ele;
    if (!down) {
      if (e > hi) hi = e;
      else if (hi - e >= MIN_DIP_M) [down, lo] = [true, e];
    } else if (e < lo) lo = e;
    else if (e - lo >= MIN_DIP_M) {
      sum += hi - lo;
      [down, hi] = [false, e];
    }
  }
  return sum;
}

// 区間の途中で緩い勾配が長く続く所を除いて分ける
function splitGentle(grid, from, to) {
  const parts = [];
  let head = from;
  for (let i = from; i <= to; i++) {
    if (grid[i].grade >= GENTLE_PCT) continue;
    let j = i;
    while (j < to && grid[j + 1].grade < GENTLE_PCT) j++;
    if (grid[j].x - grid[i].x >= GENTLE_SPLIT_M && i > from && j < to) {
      parts.push([head, i]);
      head = j;
    }
    i = j;
  }
  parts.push([head, to]);
  return parts;
}

const RAD = Math.PI / 180;
const meters = (a, b) => Math.hypot((b[1] - a[1]) * Math.cos(b[0] * RAD), b[0] - a[0]) * RAD * 6371000;

// coordsは [[lat, lon, ele]]。eleがnullの点は除いて渡す。返すのは
// xs: 各点のスタートからの距離(m)、grid: 一定間隔に取り直した点 {x, ele, grade}、max: 最大の上り勾配(%)、maxAt: その位置(m)、
// climbs: 上り区間 {from, to: スタートからの距離(m), gain: 標高差(m), avg, max: 平均・最大勾配(%)}
export function analyze(coords, source = "route", { smooth, window } = SMOOTHING[source] ?? SMOOTHING.route) {
  let total = 0;
  const xs = coords.map((c, i) => (i ? (total += meters(coords[i - 1], c)) : 0));
  if (coords.length < 2 || total <= 0) return { xs, grid: [], max: null, maxAt: null, climbs: [] };

  // 一定間隔の点の標高 (線形補間)
  const step = Math.max(STEP_M, total / MAX_SAMPLES);
  const n = Math.floor(total / step) + 1;
  const eles = new Float64Array(n + 1);
  let k = 0;
  const eleAt = (x) => {
    while (k < xs.length - 2 && xs[k + 1] < x) k++;
    const span = xs[k + 1] - xs[k];
    const t = span > 0 ? Math.min(Math.max((x - xs[k]) / span, 0), 1) : 0;
    return coords[k][2] + (coords[k + 1][2] - coords[k][2]) * t;
  };
  const gx = (i) => Math.min(i * step, total);
  for (let i = 0; i < n; i++) eles[i] = eleAt(gx(i));
  const last = gx(n - 1) < total ? n : n - 1; // 終点を必ず含める
  eles[last] = coords.at(-1)[2];

  const sum = new Float64Array(last + 2);
  for (let i = 0; i <= last; i++) sum[i + 1] = sum[i] + eles[i];
  const r = Math.round(smooth / 2 / step);
  const average = (i) => {
    const a = Math.max(0, i - r), b = Math.min(last, i + r);
    return (sum[b + 1] - sum[a]) / (b - a + 1);
  };
  for (let i = 0; i <= last; i++) eles[i] = average(i); // sumは元の値から作ってあるので上書きしてよい

  const h = Math.max(1, Math.round(window / 2 / step));
  const grid = [];
  for (let i = 0; i <= last; i++) {
    const a = Math.max(0, i - h), b = Math.min(last, i + h);
    const grade = ((eles[b] - eles[a]) / (gx(b) - gx(a))) * 100;
    grid.push({ x: gx(i), ele: eles[i], grade: Number.isFinite(grade) ? grade : 0 });
  }

  const climbs = [];
  const collect = (lo, hi) => {
    for (const [s0, p0] of candidates(grid, lo, hi, tolerance)) {
      for (let [from, to] of splitGentle(grid, s0, p0)) {
        // 両端の緩い部分を切り落とし、平均勾配が薄まらないようにする
        while (from < to && grid[from].grade < GENTLE_PCT) from++;
        while (to > from && grid[to].grade < GENTLE_PCT) to--;
        const length = grid[to].x - grid[from].x;
        const gain = grid[to].ele - grid[from].ele;
        if (length <= 0 || gain < STEEP_MIN_GAIN_M) continue;
        const avg = (gain / length) * 100;
        const ridge = avg >= LOOSE_AVG_PCT && ((gain + dips(grid, from, to)) / length) * 100 >= CLIMBING_AVG_PCT;
        if (avg < MIN_AVG_PCT && !ridge) {
          // いちばん大きい下り (頂上m、その後の最低点v) を探す
          let m = from, top = from, v = -1, dip = 0;
          for (let i = from + 1; i <= to; i++) {
            if (grid[i].ele > grid[top].ele) top = i;
            else if (grid[top].ele - grid[i].ele > dip) [m, v, dip] = [top, i, grid[top].ele - grid[i].ele];
          }
          if (dip >= MIN_DIP_M) {
            collect(from, m);
            collect(v, to);
            continue;
          }
          const span = Math.max(1, Math.round(STEEP_SPAN_M / step));
          let k = to;
          for (let i = to - 1; i >= from; i--) {
            const b = Math.min(to, i + span);
            if (((grid[b].ele - grid[i].ele) / (grid[b].x - grid[i].x)) * 100 >= STEEP_PART_PCT) k = i;
            else if (grid[k].x - grid[i].x > GENTLE_SPLIT_M) break; // 1km未満の緩い所は越えて、前後の急な部分をつなげる
          }
          while (k < to && grid[k].grade < STEEP_PART_PCT) k++;
          const rise = grid[to].ele - grid[k].ele;
          if (rise < STEEP_MIN_GAIN_M || (rise / (grid[to].x - grid[k].x)) * 100 < MIN_AVG_PCT) continue;
          collect(from, k); // 手前の緩い部分にも別の上りがあれば拾う
          from = k;
        }
        let max = -Infinity;
        for (let m = from; m <= to; m++) max = Math.max(max, grid[m].grade);
        const [x0, x1, rise] = [grid[from].x, grid[to].x, grid[to].ele - grid[from].ele];
        const pct = (rise / (x1 - x0)) * 100;
        if (rise < MIN_GAIN_M && pct < STEEP_MIN_AVG_PCT) continue;
        climbs.push({ from: x0, to: x1, gain: rise, avg: pct, max });
      }
    }
  };
  collect(0, grid.length - 1);
  climbs.sort((a, b) => a.from - b.from);

  // 最大勾配はルート全体から取る。上り区間に入らない短い坂のこともあるので、位置も返す
  const top = grid.reduce((m, p) => (p.grade > m.grade ? p : m));
  return { xs, grid, max: Math.max(top.grade, 0), maxAt: top.x, climbs };
}

// gridの中でスタートからの距離xに最も近い点の勾配。最大勾配と同じ求め方の値になる
export function gradeAt(grid, x) {
  return grid[Math.min(grid.length - 1, Math.max(0, Math.round(x / grid[1].x)))].grade;
}

// ルートをband(m)以上の同じ長さの区間に分け、区間ごとの平均勾配を返す [{from, to, grade}]。標高プロファイルの塗り分けに使う
export function bands(grid, band) {
  if (grid.length < 2) return [];
  const total = grid.at(-1).x, step = grid[1].x;
  const n = Math.max(1, Math.floor(total / band));
  const ele = (x) => grid[Math.min(grid.length - 1, Math.round(x / step))].ele;
  return Array.from({ length: n }, (_, k) => {
    const from = (total * k) / n, to = (total * (k + 1)) / n;
    return { from, to, grade: ((ele(to) - ele(from)) / (to - from)) * 100 };
  });
}
