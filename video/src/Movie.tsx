import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';
import {AppWindow, Background, C, Cam, Credit, Em, FONT, Headline, Meta, SHADOW, Shot, Tag, Trace, WIN, inOut, inout, out, prog} from './ui';
import s23 from './meta/s2s3.json';
import s4j from './meta/s4.json';
import s5j from './meta/s5.json';
const A = s23 as unknown as Meta, B = s4j as unknown as Meta, L = s5j as unknown as Meta;
const MAP_CREDIT = '地図は国土地理院の地理院タイルを加工して作成 ・ 経路のデータ © OpenStreetMap contributors ・ 経路計算 BRouter';
const PHOTO_CREDIT = MAP_CREDIT.replace('地図は', '地図、航空写真、標高は');
type Px = (p: number[]) => [number, number];

// 丸い枠で一か所を囲む。r はアプリの座標 [x, y, w, h]
const Ring: React.FC<{px: Px; r: number[]; p: number; color?: string; pad?: number}> = ({px, r, p, color = C.orange, pad = 5}) => {
  if (p <= 0) return null;
  const [x0, y0] = px([r[0] - pad, r[1] - pad]), [x1, y1] = px([r[0] + r[2] + pad, r[1] + r[3] + pad]);
  const g = (1 - p) * 16;
  return <div style={{position: 'absolute', left: x0 - g, top: y0 - g, width: x1 - x0 + 2 * g, height: y1 - y0 + 2 * g, borderRadius: 16, border: `5px solid ${color}`, boxShadow: `0 0 0 6px ${color}22`, opacity: p}} />;
};

// 強調の線で隠れる地点の印を描き直す
const Pins: React.FC<{px: Px; o: number; z?: number; pins: [string, string, number[]][]}> = ({px, o, z = 1, pins}) => <>{pins.map(([t, c, at]) => {
  const [x, y] = px(at), s = 25 * z;
  return <div key={t} style={{position: 'absolute', left: x - s / 2, top: y - s / 2, width: s, height: s, boxSizing: 'border-box', borderRadius: '50%', background: c, border: `${2.2 * z}px solid #fff`, color: '#fff', fontFamily: FONT, fontWeight: 700, fontSize: 13 * z, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: o}}>{t}</div>;
})}</>;

// ---- 0〜5秒
const Bubble: React.FC<{at: number; x: number; y: number; children: string}> = ({at, x, y, children}) => {
  const f = useCurrentFrame(); const p = prog(f, at, at + 24, Easing.bezier(0.2, 1.35, 0.4, 1)), q = prog(f, 138, 154, Easing.in(Easing.cubic));
  if (f < at) return null;
  return <div style={{position: 'absolute', left: x, top: y, fontFamily: FONT, fontWeight: 700, fontSize: 54, color: '#fff', background: C.primary, borderRadius: '28px 28px 6px 28px', padding: '24px 42px 26px', whiteSpace: 'nowrap', boxShadow: `0 18px 50px ${SHADOW(0.45)}`, transformOrigin: '100% 100%',
    transform: `translateY(${-q * 40}px) scale(${0.6 + 0.4 * p})`, opacity: Math.min(1, p * 1.4) * (1 - q)}}>{children}</div>;
};
const Open: React.FC = () => {
  const f = useCurrentFrame();
  const line = (i: number) => { const p = prog(f, 152 + i * 9, 184 + i * 9); return {opacity: p, transform: `translateY(${(1 - p) * 60}px)`, filter: p < 1 ? `blur(${(1 - p) * 8}px)` : undefined}; };
  const dim = prog(f, 138, 170, inout);
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{transform: `scale(${interpolate(f, [0, 312], [1.04, 1.0])})`}}><Shot name="f1" f={f} last={323} /></AbsoluteFill>
      <AbsoluteFill style={{background: `rgba(27,24,18,${0.1 + 0.42 * dim})`}} />
      <Bubble at={10} x={980} y={250}>峠を1つ入れて</Bubble>
      <Bubble at={48} x={1150} y={430}>トンネルは避けて</Bubble>
      <Bubble at={86} x={1020} y={610}>経由地2を外して</Bubble>
      <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', fontFamily: FONT, fontWeight: 700, color: '#fff', textAlign: 'center', lineHeight: 1.32, textShadow: `0 4px 40px ${SHADOW(0.6)}`, opacity: 1 - prog(f, 286, 298, Easing.in(Easing.cubic))}}>
        <div style={{fontSize: 124, ...line(0)}}>のんびり走りたい人の</div>
        <div style={{fontSize: 104, ...line(1)}}>サイクリングルートプランナー</div>
      </AbsoluteFill>
      <Credit dark style={{right: 24, top: 1048, opacity: 0.85 * (1 - prog(f, 286, 298))}}>国土地理院の地理院タイルを加工して作成</Credit>
    </AbsoluteFill>
  );
};

// ---- 5〜30秒: 2点を置く → AIに頼む → 勾配の色と上り区間を見る → 立体表示にする
const MA = A.marks, R = MA.route1, RP = MA.reply;
const XA = (m: number) => m + 270; // 収録のコマ番号 → 動画のコマ番号
const K23: Cam[] = [
  [0, 720, 405, 1], [30, 720, 405, 1], [70, 906, 318, 1.3], [MA.route0 - 20, 906, 318, 1.3], [MA.route0 + 26, 720, 405, 1],
  [300, 720, 405, 1], [340, 0, 810, 2.0], [MA.send + 6, 0, 810, 2.0], [MA.send + 44, 0, 562, 1.8], [R - 24, 0, 562, 1.8], [R + 16, 720, 405, 1],
  [RP + 2, 720, 405, 1], [RP + 38, 0, 580, 2.0], [900, 0, 580, 2.0],
  // 標高の図に寄って勾配の色を見せ、上り区間の一覧へ移るときに画面全体へ戻す。上りを選ぶと地図が動くので、その間は止めておく
  [944, A.data.profile.cx, 585, 1.8], [MA.hover - 30, A.data.profile.cx, 585, 1.8], [MA.hover - 2, 720, 405, 1],
  [MA.photo - 36, 720, 405, 1], [MA.photo - 4, 906, 300, 1.35], [MA.turned + 4, 906, 300, 1.35], [MA.turned + 40, 720, 405, 1], [1600, 720, 405, 1],
];
const CARD: React.CSSProperties = {position: 'absolute', boxSizing: 'border-box', background: 'rgba(255,255,255,.97)', borderRadius: 10, fontFamily: FONT, fontWeight: 700, color: C.ink, whiteSpace: 'nowrap', boxShadow: `0 14px 44px ${SHADOW(0.24)}`};
const Chip: React.FC<{color: string; size: number}> = ({color, size}) => <span style={{display: 'inline-block', flex: 'none', width: size, height: size, borderRadius: size * 0.2, background: color, boxShadow: `inset 0 0 0 1.5px ${SHADOW(0.18)}`}} />;
// 標高の図でカーソルを載せた地点の勾配。文と色は収録のときにアプリから控えたもの (tips: [コマ, 「10.3 km地点 / 標高 1,234 m / 勾配 12%」, 図の色])
const GradeTip: React.FC<{x: number; y: number; p: number; tip: [number, string, string | null]}> = ({x, y, p, tip}) => {
  const [at, , grade] = tip[1].split(' / ');
  if (p <= 0 || !grade) return null;
  return <div style={{...CARD, left: Math.max(20, x - 170), top: y, width: 340, height: 104, padding: '0 24px', display: 'flex', alignItems: 'center', gap: 18, opacity: p, transform: `translateY(${(1 - p) * 18}px)`}}>
    <Chip color={tip[2] ?? '#fff'} size={52} />
    <div>
      <div style={{fontSize: 22, color: C.muted}}>{at}</div>
      <div style={{fontSize: 44, lineHeight: 1.15, fontVariantNumeric: 'tabular-nums'}}><span style={{fontSize: 28, marginRight: 12}}>{grade.split(' ')[0]}</span>{grade.split(' ')[1]}</div>
    </div>
  </div>;
};
const Delta: React.FC<{x: number; y: number; f: number; at: number; out: number; label: string; a: number; b: number; unit: string; digits?: number}> = ({x, y, f, at, out, label, a, b, unit, digits = 0}) => {
  const p = prog(f, at, at + 24), n = prog(f, at + 14, at + 62, inout), q = prog(f, out, out + 16);
  const s = (v: number) => v.toLocaleString('en-US', {minimumFractionDigits: digits, maximumFractionDigits: digits});
  return <div style={{position: 'absolute', left: x, top: y, width: 330, boxSizing: 'border-box', background: 'rgba(255,255,255,.97)', borderRadius: 10, padding: '14px 24px 16px', fontFamily: FONT, color: C.ink, boxShadow: `0 14px 44px ${SHADOW(0.24)}`, opacity: p * (1 - q), transform: `translateX(${(p - 1) * 60}px)`}}>
    <div style={{fontWeight: 700, fontSize: 23, color: C.muted, whiteSpace: 'nowrap'}}>{label}<span style={{marginLeft: 14, fontSize: 21}}>変更前 {s(a)} {unit}</span></div>
    <div style={{fontWeight: 700, fontSize: 58, lineHeight: 1.2, color: C.primary, fontVariantNumeric: 'tabular-nums'}}>{s(a + (b - a) * n)}<span style={{fontSize: 32, marginLeft: 10}}>{unit}</span></div>
  </div>;
};
// AIの返答にあった注意点。数値は data/ai2.json の返答のとおり
const NOTES = [['最大勾配', '19', '%'], ['補給のない区間', '32', 'km'], ['冬期の通行止め', 'に注意', '']] as const;
const Plan: React.FC = () => {
  const F = useCurrentFrame(), f = F - 270; const d = A.data; // 新しい線が出るコマを15.0秒に合わせる
  const notes = [d.notes[0] - 5, d.notes[1], d.notes[2] + 10, d.log.y + d.log.h - d.notes[1] - 6];
  const upBox = [d.climbs.x - 4, d.legend.y - 3, d.climbs.w + 6, d.climbs.y + d.climbs.h - d.legend.y + 4];
  const tips = d.tips as [number, string, string | null][];
  return <>
    <Headline from={312} to={XA(MA.route0)}><Em>スタートとゴール</Em>を置くだけ</Headline>
    <Headline from={XA(MA.route0)} to={600}><Em>車の少ない道</Em>を選び、<Em>トンネル</Em>も避ける</Headline>
    <Headline from={600} to={XA(R)} note="応答の待ち時間は短縮しています" noteAt={[XA(MA.send) + 14, XA(R)]}>AIに<Em>言葉で頼む</Em></Headline>
    <Headline from={XA(R)} to={XA(RP)}><Em>峠</Em>を選んでルートを組み直す</Headline>
    <Headline from={XA(RP)} to={1200}><Em>走る前の注意点</Em>も教えてくれる</Headline>
    <Headline from={1200} to={XA(MA.photo)}><Em>上りの区間</Em>と<Em>勾配</Em>が色で分かる</Headline>
    <Headline from={XA(MA.photo)} to={1800}><Em>立体表示</Em>で地形ごと確かめる</Headline>
    <AppWindow name="s2s3" meta={A} f={f} keys={K23} overlay={(px) => <>
      <Ring px={px} r={d.stat[3]} p={inOut(f, MA.route0 + 44, MA.route0 + 60, 296, 308)} />
      <Ring px={px} r={d.stat[5]} p={inOut(f, MA.route0 + 56, MA.route0 + 72, 296, 308)} />
      {f > R + 20 && f < RP ? <>
        <Trace pts={d.line0b.map(px)} color="#5b6472" width={5} dash="14 10" opacity={inOut(f, R + 22, R + 34, RP - 22, RP - 8)} />
        <Trace pts={d.line1.map(px)} t={prog(f, R + 24, R + 88, inout)} color={C.orange} width={8} glow opacity={1 - prog(f, RP - 40, RP - 12)} />
        <Pins px={px} o={1 - prog(f, RP - 40, RP - 12)} pins={[['S', C.green, d.line1[0]], ...d.wps1.map((w: [string, number, number], i: number): [string, string, number[]] => [String(i + 1), C.purple, w.slice(1) as number[]]), ['G', C.red, d.line1[d.line1.length - 1]]]} />
        {(() => { const [x, y] = px(d.line0b[330]); return <Tag x={x - 78} y={y} color="#5b6472" p={inOut(f, R + 36, R + 54, RP - 24, RP - 12)} size={26}>変更前</Tag>; })()}
        {d.wps1.map((w: [string, number, number], i: number) => { const [x, y] = px([w[1], w[2]]); return <Tag key={w[0]} x={x + 92} y={y - 4} color={C.orange} p={inOut(f, R + 52 + i * 12, R + 70 + i * 12, RP - 24, RP - 12)}>{w[0]}</Tag>; })}
        <Delta x={446} y={424} f={f} at={R + 40} out={RP - 26} label="獲得標高" a={d.stats0.ascent_m} b={d.stats1.ascent_m} unit="m" />
        <Delta x={446} y={566} f={f} at={R + 52} out={RP - 26} label="距離" a={d.stats0.distance_km} b={d.stats1.distance_km} unit="km" digits={1} />
      </> : null}
      <Ring px={px} r={notes} p={inOut(f, MA.scrolled + 4, MA.scrolled + 22, 894, 906)} pad={3} />
      {f > MA.scrolled ? NOTES.map(([a, b, u], i) => {
        const at = MA.scrolled + 10 + i * 14, p = inOut(f, at, at + 24, 894, 906);
        return <div key={a} style={{position: 'absolute', left: 1010, top: 78 + i * 178, width: 500, height: 150, boxSizing: 'border-box', background: 'rgba(255,255,255,.97)', borderRadius: 10, borderLeft: `12px solid ${C.orange}`, padding: '20px 30px', fontFamily: FONT, color: C.ink, boxShadow: `0 14px 44px ${SHADOW(0.22)}`, opacity: p, transform: `translateX(${(1 - p) * 60}px)`}}>
          {u ? <><div style={{fontWeight: 700, fontSize: 28, color: C.muted}}>{a}</div><div style={{fontWeight: 700, fontSize: 58, lineHeight: 1.2}}>{b}<span style={{fontSize: 34, marginLeft: 8}}>{u}</span></div></> : <div style={{fontWeight: 700, fontSize: 40, height: '100%', display: 'flex', alignItems: 'center', whiteSpace: 'nowrap'}}>{a}{b}</div>}
        </div>;
      }) : null}
      {/* 20〜22.5秒: 標高の図の上に、勾配の凡例と、カーソルを載せた地点の勾配を大きく出す */}
      {f > 930 && f < MA.hover ? (() => {
        const top = px([0, d.info.y])[1] - 124, tip = [...tips].reverse().find((t) => t[0] <= f) ?? tips[0];
        const out = [MA.hover - 42, MA.hover - 30] as const, p = inOut(f, 950, 968, ...out);
        return <>
          <div style={{...CARD, right: 28, top, height: 104, padding: '0 30px', display: 'flex', alignItems: 'center', gap: 22, fontSize: 26, opacity: p, transform: `translateY(${(1 - p) * 18}px)`}}>
            <span style={{color: C.muted}}>勾配</span>
            {(d.grades as [string, string][]).map(([t, c]) => <span key={t} style={{display: 'flex', alignItems: 'center', gap: 10}}><Chip color={c} size={28} />{t}</span>)}
          </div>
          <GradeTip x={px([A.frames[Math.min(A.frames.length - 1, Math.round(f))][0], 0])[0]} y={top} p={inOut(f, MA.prof - 8, MA.prof + 8, ...out)} tip={tip} />
        </>;
      })() : null}
      {/* 22.5〜25秒: 上り区間の一覧を囲み、選んだ行の値を大きく出す */}
      <Ring px={px} r={upBox} p={inOut(f, MA.hover - 12, MA.hover + 4, MA.photo - 38, MA.photo - 26)} pad={3} />
      {f > MA.climb && f < MA.photo ? (() => {
        const [x] = px([d.map.x + 28, 0]), y = px([0, d.info.y])[1] - 148, p = inOut(f, MA.climb + 14, MA.climb + 34, MA.photo - 38, MA.photo - 26);
        return <div style={{...CARD, left: x, top: y, height: 124, padding: '0 34px 0 30px', borderLeft: `12px solid ${C.orange}`, display: 'flex', alignItems: 'center', gap: 40, opacity: p, transform: `translateX(${(p - 1) * 60}px)`}}>
          <div style={{fontSize: 34}}>{d.climbHead[0]}{d.climbCells[0]}</div>
          {[2, 3, 4, 5].map((i) => <div key={i}><div style={{fontSize: 22, color: C.muted}}>{d.climbHead[i]}</div><div style={{fontSize: 40, lineHeight: 1.2, fontVariantNumeric: 'tabular-nums'}}>{d.climbCells[i]}</div></div>)}
        </div>;
      })() : null}
    </>} />
    <Credit>{F >= XA(MA.photo) ? PHOTO_CREDIT : MAP_CREDIT}</Credit>
  </>;
};

// ---- 30〜37.5秒: スタートだけを置いて周回ルートの候補を作り、1本に決める
const T5 = 1800; // 場面の始まり (動画のコマ)
const ML = L.marks;
const K5: Cam[] = [
  [0, 720, 405, 1], [ML.open + 2, 720, 405, 1], [ML.open + 28, L.data.dialog.cx, L.data.dialog.cy, 1.55], [ML.go + 10, L.data.dialog.cx, L.data.dialog.cy, 1.55],
  [ML.loops + 6, 600, 337, 1.2], [ML.decide - 6, 600, 337, 1.2], [ML.decide + 34, 720, 405, 1], [470, 720, 405, 1],
];
const Loops: React.FC = () => {
  const F = useCurrentFrame(), f = F - T5; const d = L.data;
  const rows = [d.rows[0].box[0] - 2, d.rows[0].box[1] - 26, d.rows[0].box[2] + 4, d.rows[2].box[1] + d.rows[2].box[3] - d.rows[0].box[1] + 28];
  return <>
    <Headline from={T5} to={T5 + ML.loops}><Em>スタート</Em>と<Em>距離の目安</Em>だけで</Headline>
    <Headline from={T5 + ML.loops} to={T4}><Em>周回ルート</Em>の候補が出る</Headline>
    <AppWindow name="s5" meta={L} f={f} keys={K5} style={{opacity: prog(F, T5, T5 + 8)}} overlay={(px) => <>
      <Ring px={px} r={rows} p={inOut(f, ML.loops + 10, ML.loops + 26, ML.pick2 - 14, ML.pick2 - 2)} pad={3} />
    </>} />
    <Credit>{MAP_CREDIT}</Credit>
  </>;
};

// ---- 37.5〜45秒: 受け取ったルートを取り込んで一部だけ変える
const T4 = 2250; // 場面の始まり (動画のコマ)
const MB = B.marks;
const K4: Cam[] = [
  [0, 720, 405, 1], [MB.import + 2, 720, 405, 1], [MB.import + 26, B.data.opendlg.cx, B.data.opendlg.cy, 1.5], [MB.gpx + 12, B.data.opendlg.cx, B.data.opendlg.cy, 1.5], [MB.gpx + 46, 720, 405, 1],
  [MB.loaded + 4, 720, 405, 1], [MB.loaded + 50, 888, 320, 1.42], [MB.view3d - 40, 888, 320, 1.42], [MB.view3d - 6, 720, 405, 1],
  // 書き出しの画面を開いたら、右にサイクルコンピューターの絵を置けるよう、画面を左に寄せて拡大する
  [MB.export, 720, 405, 1], [MB.export + 26, B.data.dialog.cx + 180, B.data.dialog.cy, 1.5], [MB.export + 400, B.data.dialog.cx + 180, B.data.dialog.cy, 1.5],
];
const FileCard: React.FC<{s?: number; style?: React.CSSProperties}> = ({s = 1, style}) => (
  <div style={{display: 'flex', alignItems: 'center', gap: 22 * s, background: '#fff', borderRadius: 10 * s, padding: `${22 * s}px ${36 * s}px ${22 * s}px ${26 * s}px`, boxShadow: `0 22px 60px ${SHADOW(0.3)}`, fontFamily: FONT, fontWeight: 700, fontSize: 48 * s, color: C.ink, whiteSpace: 'nowrap', ...style}}>
    <svg viewBox="0 0 24 24" width={76 * s} height={76 * s} fill="none" stroke={C.primary} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z" fill={C.soft} /><path d="M14 2v5h6" /><path d="M8 17.500c2.500 0 1-5 4-5s1.500 4 4 1" stroke={C.orange} strokeWidth={2} /></svg>
    渋峠.gpx
  </div>
);
// 収録は12.5秒あるので、開くまでと取り込みを速め、計算し直した直後の止まっている所を延ばして7.5秒に収める
const GR = 318; // 計算し直した線が出る、場面の中でのコマ
const editFrame = (g: number) => g < 28 ? g * 2 : g < 95 ? 56 + (g - 28) * 74 / 67 : g < 139 ? 130 + (g - 95) * 1.5 : g < 348 ? 196 + (g - 139) : g < 405 ? 405 : g;
const Edit: React.FC = () => {
  const F = useCurrentFrame(), g = F - T4, f = editFrame(g); const d = B.data, [, i1, , i3] = d.st1.wpIndex;
  const hl = 1 - prog(g, MB.view3d - 44, MB.view3d - 30);
  return <>
    <Headline from={T4} to={T4 + 159}>受け取った<Em>ルート</Em>を取り込んで</Headline>
    <Headline from={T4 + 159} to={T4 + 460}><Em color={C.orange}>変えたい所だけ</Em>計算し直す</Headline>
    <AppWindow name="s4" meta={B} f={f} keys={K4} style={{opacity: prog(F, T4, T4 + 8)}} overlay={(px, z) => <>
      {f > MB.gpx + 2 && f < MB.loaded + 16 ? (() => {
        const p = prog(f, MB.gpx + 4, MB.gpx + 30), q = prog(f, MB.loaded - 12, MB.loaded + 12, Easing.in(Easing.cubic)); const [x0, y0] = px([d.opengpx.cx, d.opengpx.cy]), [x1, y1] = [980, 400];
        return <FileCard style={{position: 'absolute', left: x0 + (x1 - x0) * p, top: y0 + (y1 - y0) * p, transform: `translate(-50%,-50%) scale(${(0.3 + 0.7 * p) * (1 + 0.35 * q)})`, opacity: Math.min(1, p * 2) * (1 - q)}} />;
      })() : null}
      {g > GR && g < MB.view3d - 28 ? <>
        <Trace pts={d.line1.slice(i1, i3 + 1).map(px)} t={prog(g, GR + 2, GR + 36, inout)} color={C.orange} width={9} glow opacity={hl} />
        <Pins px={px} o={hl} z={z} pins={[['1', C.purple, d.line1[i1]], ['2', C.purple, d.drop], ['3', C.purple, d.line1[i3]]]} />
        {(() => { const [x, y] = px([728, 262]); return <Tag x={x} y={y} color={C.orange} p={Math.min(hl, prog(g, GR + 10, GR + 24))} size={34}>計算し直した区間</Tag>; })()}
        {(() => { const [x, y] = px(d.line1[Math.round(i1 * 0.55)]); return <Tag x={x + 170} y={y - 40} color={C.purple} p={Math.min(hl, prog(g, GR + 16, GR + 30))} size={34}>元の線のまま</Tag>; })()}
      </> : null}
    </>} />
    <Credit>{MAP_CREDIT}</Credit>
  </>;
};

// ---- 45〜52.5秒: 3D
// 映像の名前、始まりと終わりのコマ、最後のコマ番号、映像の何コマ目から使うか
const TF = T4 + MB.view3d; // 「Ride3D」を押すコマ
const FLY: [string, number, number, number, number][] = [['f5a', TF + 2, 2940, 275, 0], ['f5b', 2940, 3181, 263, 0]];
const Fly: React.FC = () => {
  const F = useCurrentFrame(); const cut = FLY.find((c) => F < c[2])!;
  const p = prog(F, TF, TF + 36, inout), q = prog(F, 3142, 3170, inout);
  // ボタンの位置から画面全体へ広がり、終わりは窓の大きさへ戻る
  const k = WIN.w / 1440, v = B.data.view3d, l0 = WIN.x + v.x * k, t0 = WIN.y + v.y * k, r0 = 1920 - l0 - v.w * k, b0 = 1080 - t0 - v.h * k;
  const m = (a: number, z: number) => a * (1 - p) + z * q;
  const clip = `inset(${m(t0, WIN.y)}px ${m(r0, 160)}px ${m(b0, 1080 - WIN.y - WIN.h)}px ${m(l0, WIN.x)}px round ${10 * (1 - p) + WIN.r * q}px)`;
  const t = prog(F, TF + 42, TF + 72), u = prog(F, 3128, 3142), w = prog(F, FLY[1][1] - 6, FLY[1][1] + 6, Easing.in(Easing.cubic)), v2 = prog(F, FLY[1][1] + 8, FLY[1][1] + 34); // 2本目の映像に替わる所でテロップも替える
  return <AbsoluteFill style={{clipPath: clip, opacity: 1 - prog(F, 3164, 3180, inout)}}>
    <Shot name={cut[0]} f={F - cut[1] + cut[4]} last={cut[3]} />
    {/* 山や峠の名前が上から下へ流れてくるので、文字どうしが重ならないようテロップに地を敷く */}
    {[['走る前に景色と起伏を3Dで確かめる', t * (1 - w), (1 - t) * 34 - w * 22], ['山や峠の名前といまの位置も分かる', v2 * (1 - u), (1 - v2) * 34]].map(([text, o, y]) => <div key={text} style={{position: 'absolute', left: 64, top: 40, padding: '6px 34px 10px', borderRadius: 12, background: 'rgba(27,24,18,.84)', fontFamily: FONT, fontWeight: 700, fontSize: 68, color: '#fff', opacity: o as number, transform: `translateY(${y}px)`}}>{text}</div>)}
  </AbsoluteFill>;
};

// ---- 52.5〜55秒: 書き出してサイクルコンピューターへ
const Computer: React.FC<{p: number; t: number}> = ({p, t}) => {
  const pts = (B.data.line1 as [number, number][]); const xs = pts.map((a) => a[0]), ys = pts.map((a) => a[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = Math.min(268 / (x1 - x0), 250 / (y1 - y0));
  const line = pts.filter((_, i) => i % 6 === 0).map((a): [number, number] => [(a[0] - (x0 + x1) / 2) * k + 170, (a[1] - (y0 + y1) / 2) * k + 178]);
  const n = Math.max(2, Math.round(line.length * t));
  return <div style={{width: 396, height: 600, borderRadius: 62, background: 'linear-gradient(160deg,#333a4d,#171b28)', boxShadow: `0 40px 90px ${SHADOW(0.5)}, inset 0 2px 0 rgba(255,255,255,.2)`, padding: 28, boxSizing: 'border-box', opacity: Math.min(1, p * 1.6), transform: `translateY(${(1 - p) * 120}px) rotate(${(1 - p) * 5}deg)`}}>
    <div style={{width: 340, height: 506, borderRadius: 30, background: '#f3f6ee', overflow: 'hidden', position: 'relative', fontFamily: FONT, color: C.ink}}>
      <svg width={340} height={350} style={{background: '#dfeccf', display: 'block'}}>
        <path d={'M' + line.map((a) => a.join(' ')).join('L')} fill="none" stroke="#fff" strokeWidth={13} strokeLinejoin="round" opacity={0.75} />
        <path d={'M' + line.slice(0, n).map((a) => a.join(' ')).join('L')} fill="none" stroke={C.purple} strokeWidth={7} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={line[0][0]} cy={line[0][1]} r={11} fill={C.green} stroke="#fff" strokeWidth={4} />
        <circle cx={line[line.length - 1][0]} cy={line[line.length - 1][1]} r={11} fill={C.red} stroke="#fff" strokeWidth={4} />
      </svg>
      <div style={{display: 'flex', padding: '18px 24px', justifyContent: 'space-between'}}>
        {[['距離', String(B.data.st1.stats.distance_km), 'km'], ['獲得標高', B.data.st1.stats.ascent_m.toLocaleString('en-US'), 'm']].map(([a, b, c]) => <div key={a}><div style={{fontWeight: 700, fontSize: 22, color: C.muted}}>{a}</div><div style={{fontWeight: 700, fontSize: 38, lineHeight: 1.3}}>{b}<span style={{fontSize: 22, marginLeft: 4}}>{c}</span></div></div>)}
      </div>
    </div>
    <div style={{display: 'flex', justifyContent: 'center', gap: 46, marginTop: 14}}>{[0, 1, 2].map((i) => <div key={i} style={{width: 54, height: 10, borderRadius: 5, background: '#4b546b'}} />)}</div>
  </div>;
};
const Save: React.FC = () => {
  // 書き出しボタンを押す少し前から見せる。書き出しの画面が開いたあと、カーソルが動くだけの30コマは倍速で送る
  // at は書き出しの画面で「書き出す」を押したコマ
  const F = useCurrentFrame(), g = F - 3170, f = B.marks.export + (g < 14 ? g : g < 29 ? 14 + (g - 14) * 2 : g + 15); const at = B.marks.save;
  const p = prog(f, at + 4, at + 32, inout), c = prog(f, at - 6, at + 20), land = prog(f, at + 28, at + 38);
  return <>
    <Headline from={3168} to={3288}><Em>GPX</Em>や<Em>FIT</Em>で書き出してサイコンで走る</Headline>
    <AppWindow name="s4" meta={B} f={f} keys={K4} overlay={(px) => {
      const [x0, y0] = px([B.data.exportok.cx, B.data.exportok.cy]);
      const x = x0 + (1270 - x0) * p, y = y0 + (430 - y0) * p - Math.sin(p * Math.PI) * 170;
      return <>
        {c > 0 ? <div style={{position: 'absolute', left: 1072, top: 150}}><Computer p={c} t={prog(f, at + 32, at + 62, inout)} /></div> : null}
        {f > at + 3 && land < 1 ? <div style={{position: 'absolute', left: x, top: y, transform: `translate(-50%,-50%) scale(${(0.5 + 0.5 * Math.min(1, p * 2.500)) * (1 - 0.5 * land)})`, opacity: 1 - land}}><FileCard /></div> : null}
      </>;
    }} />
    <Credit>{MAP_CREDIT}</Credit>
  </>;
};

// ---- 55〜60秒
const End: React.FC = () => {
  const F = useCurrentFrame(); const p = prog(F, 3288, 3316, inout), k = 1 - p;
  const a = (i: number) => { const t = prog(F, 3312 + i * 12, 3346 + i * 12); return {opacity: t, transform: `translateY(${(1 - t) * 44}px)`, filter: t < 1 ? `blur(${(1 - t) * 8}px)` : undefined}; };
  return <AbsoluteFill style={{clipPath: `inset(${WIN.y * k}px ${160 * k}px ${28 * k}px ${160 * k}px round ${WIN.r * k}px)`, opacity: prog(F, 3286, 3296), fontFamily: FONT, color: '#fff'}}>
    <AbsoluteFill style={{transform: `scale(${interpolate(F, [3288, 3600], [1.0, 1.05])})`}}><Shot name="f6" f={F - 3288} last={323} /></AbsoluteFill>
    <AbsoluteFill style={{background: 'linear-gradient(180deg, rgba(27,24,18,.6), rgba(27,24,18,.7))'}} />
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', paddingBottom: 70}}>
      <div style={{fontWeight: 700, fontSize: 132, letterSpacing: '-0.02em', textShadow: `0 4px 50px ${SHADOW(0.6)}`, ...a(0)}}>Route Prep</div>
      <div style={{fontWeight: 700, fontSize: 52, marginTop: 22, ...a(1)}}>のんびり走りたい人のサイクリングルートプランナー</div>
    </AbsoluteFill>
    <div style={{position: 'absolute', left: 0, right: 0, bottom: 40, textAlign: 'center', fontWeight: 400, fontSize: 20, lineHeight: 1.65, color: 'rgba(255,255,255,.86)', opacity: prog(F, 3350, 3380)}}>
      地図、航空写真、標高、地名は国土地理院の地理院タイルを加工して作成 ・ 経路のデータ © OpenStreetMap contributors ・ 経路計算 BRouter<br />
      データソース：Landsat8画像（GSI,TSIC,GEO Grid/AIST）, Landsat8画像（courtesy of the U.S. Geological Survey）, 海底地形（GEBCO）
    </div>
  </AbsoluteFill>;
};

export const Movie: React.FC = () => {
  const f = useCurrentFrame(); const k = prog(f, 288, 314, inout);
  return (
    <AbsoluteFill style={{background: C.bg}}>
      {f > 286 && f < 3320 ? <Background /> : null}
      {f >= 288 && f < T5 ? <Plan /> : null}
      {f >= T5 && f < T4 ? <Loops /> : null}
      {f >= T4 && f < TF + 42 ? <Edit /> : null}
      {f >= 3140 && f < 3320 ? <Save /> : null}
      {f >= TF && f < 3180 ? <Fly /> : null}
      {f < 314 ? <AbsoluteFill style={{clipPath: `inset(${WIN.y * k}px ${160 * k}px ${28 * k}px ${160 * k}px round ${WIN.r * k}px)`, opacity: 1 - prog(f, 300, 314)}}><Open /></AbsoluteFill> : null}
      {f >= 3286 ? <End /> : null}
    </AbsoluteFill>
  );
};
