import React from 'react';
import {AbsoluteFill, Easing, interpolate, useCurrentFrame} from 'remotion';
import {AppWindow, Background, C, Cam, Credit, Em, FONT, Headline, Meta, SHADOW, Shot, Tag, Trace, WIN, inOut, inout, out, prog} from './ui';
import s23 from './meta/s2s3.json';
import s4j from './meta/s4.json';
const A = s23 as unknown as Meta, B = s4j as unknown as Meta;
const MAP_CREDIT = '地図 © OpenStreetMap contributors ・ 経路計算 BRouter';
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
        <div style={{fontSize: 136, ...line(0)}}>言葉で直せる</div>
        <div style={{fontSize: 104, ...line(1)}}>自転車のルートプランナー</div>
      </AbsoluteFill>
      <Credit dark style={{right: 24, top: 1048, opacity: 0.85 * (1 - prog(f, 286, 298))}}>国土地理院の地理院タイルを加工して作成</Credit>
    </AbsoluteFill>
  );
};

// ---- 5〜30秒: 2点を置く → AIに頼む
const K23: Cam[] = [
  [0, 720, 405, 1], [64, 720, 405, 1], [108, 910, 345, 1.358], [196, 910, 345, 1.358], [252, 720, 405, 1], [262, 720, 405, 1], [304, 660, 700, 2.3], [398, 660, 700, 2.3], [438, 910, 480, 1.2],
  [578, 910, 480, 1.2], [632, 0, 700, 2.2], [880, 0, 700, 2.2], [920, 0, 562, 1.8], [1012, 0, 562, 1.8], [1054, 720, 405, 1], [1222, 720, 405, 1], [1268, 0, 580, 2.0], [1600, 0, 580, 2.0],
];
const Delta: React.FC<{x: number; y: number; f: number; at: number; label: string; a: number; b: number; unit: string; digits?: number}> = ({x, y, f, at, label, a, b, unit, digits = 0}) => {
  const p = prog(f, at, at + 24), n = prog(f, at + 14, at + 62, inout), q = prog(f, 1206, 1222);
  const s = (v: number) => v.toLocaleString('en-US', {minimumFractionDigits: digits, maximumFractionDigits: digits});
  return <div style={{position: 'absolute', left: x, top: y, width: 400, background: 'rgba(255,255,255,.97)', borderRadius: 10, padding: '18px 28px 20px', fontFamily: FONT, color: C.ink, boxShadow: `0 14px 44px ${SHADOW(0.24)}`, opacity: p * (1 - q), transform: `translateX(${(1 - p) * 60}px)`}}>
    <div style={{fontWeight: 700, fontSize: 26, color: C.muted}}>{label}<span style={{marginLeft: 16, fontSize: 24}}>変更前 {s(a)} {unit}</span></div>
    <div style={{fontWeight: 700, fontSize: 66, lineHeight: 1.2, color: C.primary, fontVariantNumeric: 'tabular-nums'}}>{s(a + (b - a) * n)}<span style={{fontSize: 36, marginLeft: 10}}>{unit}</span></div>
  </div>;
};
const Plan: React.FC = () => {
  const F = useCurrentFrame(), f = 9 + F - 300; const d = A.data;
  return <>
    <Headline from={312} to={566}><Em>スタートとゴール</Em>を置くだけ</Headline>
    <Headline from={566} to={722}><Em>車の少ない道</Em>を選び、<Em>トンネル</Em>も避ける</Headline>
    <Headline from={722} to={900}>地図と<Em>標高</Em>が連動する</Headline>
    <Headline from={900} to={1346} note="応答の待ち時間は短縮しています" noteAt={[1180, 1346]}>AIに<Em>言葉で頼む</Em></Headline>
    <Headline from={1346} to={1536}><Em>峠</Em>を選んでルートを組み直す</Headline>
    <Headline from={1536} to={1788}><Em>走る前の注意点</Em>も教えてくれる</Headline>
    <AppWindow name="s2s3" meta={A} f={f} keys={K23} hide={(f > 652 && f < 846) || f > 1226} overlay={(px) => <>
      <Ring px={px} r={d.stat[2]} p={inOut(f, 312, 328, 396, 408)} />
      <Ring px={px} r={d.stat[4]} p={inOut(f, 334, 350, 396, 408)} />
      {f > 1058 && f < 1226 ? <>
        <Trace pts={d.line0b.map(px)} color="#5b6472" width={5} dash="14 10" opacity={inOut(f, 1060, 1072, 1208, 1222)} />
        <Trace pts={d.line1.map(px)} t={prog(f, 1062, 1130, inout)} color={C.orange} width={8} glow opacity={1 - prog(f, 1176, 1206)} />
        <Pins px={px} o={1 - prog(f, 1176, 1206)} pins={[['S', C.green, d.line1[0]], ['1', C.purple, d.wps1[0].slice(1)], ['2', C.purple, d.wps1[1].slice(1)], ['G', C.red, d.line1[d.line1.length - 1]]]} />
        {(() => { const [x, y] = px(d.line0b[520]); return <Tag x={x - 92} y={y + 10} color="#5b6472" p={inOut(f, 1076, 1094, 1206, 1218)} size={26}>変更前</Tag>; })()}
        {d.wps1.map((w: [string, number, number], i: number) => { const [x, y] = px([w[1], w[2]]); return <Tag key={w[0]} x={x + 100} y={y - 4} color={C.orange} p={inOut(f, 1092 + i * 12, 1110 + i * 12, 1206, 1218)}>{w[0]}</Tag>; })}
        <Delta x={1150} y={430} f={f} at={1082} label="獲得標高" a={470} b={1672} unit="m" />
        <Delta x={1150} y={610} f={f} at={1094} label="距離" a={34.6} b={52.9} unit="km" digits={1} />
      </> : null}
      <Ring px={px} r={[22, 592, 310, 138]} p={inOut(f, 1318, 1336, 1490, 1502)} pad={3} />
      {f > 1330 ? ([['未舗装', '0.8', 'km'], ['交通量の多い道', '3', 'km'], ['冬季閉鎖', 'の可能性', '']] as const).map(([a, b, u], i) => {
        const at = 1342 + i * 16, p = inOut(f, at, at + 24, 1490, 1502);
        return <div key={a} style={{position: 'absolute', left: 1010, top: 78 + i * 178, width: 500, height: 150, boxSizing: 'border-box', background: 'rgba(255,255,255,.97)', borderRadius: 10, borderLeft: `12px solid ${C.orange}`, padding: '20px 30px', fontFamily: FONT, color: C.ink, boxShadow: `0 14px 44px ${SHADOW(0.22)}`, opacity: p, transform: `translateX(${(1 - p) * 60}px)`}}>
          {u ? <><div style={{fontWeight: 700, fontSize: 28, color: C.muted}}>{a}</div><div style={{fontWeight: 700, fontSize: 58, lineHeight: 1.2}}>{b}<span style={{fontSize: 34, marginLeft: 8}}>{u}</span></div></> : <div style={{fontWeight: 700, fontSize: 44, height: '100%', display: 'flex', alignItems: 'center'}}>{a}{b}</div>}
        </div>;
      }) : null}
    </>} />
    <Credit>{MAP_CREDIT}</Credit>
  </>;
};

// ---- 30〜42.5秒: GPXを取り込んで一部だけ変える
const K4: Cam[] = [
  [0, 720, 405, 1], [188, 720, 405, 1], [250, 888, 320, 1.42], [690, 888, 320, 1.42], [744, 720, 405, 1],
  // 書き出しの画面を開いたら、右にサイクルコンピューターの絵を置けるよう、画面を左に寄せて拡大する
  [B.marks.export, 720, 405, 1], [B.marks.export + 26, B.data.dialog.cx + 180, B.data.dialog.cy, 1.5], [B.marks.export + 400, B.data.dialog.cx + 180, B.data.dialog.cy, 1.5],
];
const FileCard: React.FC<{s?: number; style?: React.CSSProperties}> = ({s = 1, style}) => (
  <div style={{display: 'flex', alignItems: 'center', gap: 22 * s, background: '#fff', borderRadius: 10 * s, padding: `${22 * s}px ${36 * s}px ${22 * s}px ${26 * s}px`, boxShadow: `0 22px 60px ${SHADOW(0.3)}`, fontFamily: FONT, fontWeight: 700, fontSize: 48 * s, color: C.ink, whiteSpace: 'nowrap', ...style}}>
    <svg viewBox="0 0 24 24" width={76 * s} height={76 * s} fill="none" stroke={C.primary} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z" fill={C.soft} /><path d="M14 2v5h6" /><path d="M8 17.500c2.500 0 1-5 4-5s1.500 4 4 1" stroke={C.orange} strokeWidth={2} /></svg>
    渋峠.gpx
  </div>
);
const Edit: React.FC = () => {
  const F = useCurrentFrame(), f = 15 + F - 1800; const d = B.data, [, i1, , i3] = d.st1.wpIndex;
  const hl = 1 - prog(f, 678, 694);
  return <>
    <Headline from={1800} to={2090}>もらった<Em>GPX</Em>を取り込んで</Headline>
    <Headline from={2090} to={2254}><Em color={C.orange}>変えたい所</Em>を引っぱるだけ</Headline>
    <Headline from={2254} to={2538}><Em color={C.orange}>そこだけ</Em>計算し直し、残りは元の線のまま</Headline>
    <AppWindow name="s4" meta={B} f={f} keys={K4} overlay={(px, z) => <>
      {f > 86 && f < 196 ? (() => {
        const p = prog(f, 88, 116), q = prog(f, 160, 180, Easing.in(Easing.cubic)); const [x0, y0] = px([303, 30]), [x1, y1] = [980, 400];
        return <FileCard style={{position: 'absolute', left: x0 + (x1 - x0) * p, top: y0 + (y1 - y0) * p, transform: `translate(-50%,-50%) scale(${(0.3 + 0.7 * p) * (1 + 0.35 * q)})`, opacity: Math.min(1, p * 2) * (1 - q)}} />;
      })() : null}
      {f > 464 && f < 700 ? <>
        <Trace pts={d.line1.slice(i1, i3 + 1).map(px)} t={prog(f, 467, 535, inout)} color={C.orange} width={9} glow opacity={hl} />
        <Pins px={px} o={hl} z={z} pins={[['1', C.purple, d.line1[i1]], ['2', C.purple, d.drop], ['3', C.purple, d.line1[i3]]]} />
        {(() => { const [x, y] = px([728, 262]); return <Tag x={x} y={y} color={C.orange} p={Math.min(hl, prog(f, 520, 540))} size={34}>計算し直した区間</Tag>; })()}
        {(() => { const [x, y] = px(d.line1[Math.round(i1 * 0.55)]); return <Tag x={x + 170} y={y - 40} color={C.purple} p={Math.min(hl, prog(f, 546, 566))} size={34}>元の線のまま</Tag>; })()}
      </> : null}
    </>} />
    <Credit>{MAP_CREDIT}</Credit>
  </>;
};

// ---- 42.5〜52.5秒: 3D
const FLY: [string, number, number, number][] = [['f5a', 2550, 2775, 275], ['f5b', 2775, 2963, 239], ['f5c', 2963, 3181, 239]];
const Fly: React.FC = () => {
  const F = useCurrentFrame(); const cut = FLY.find((c) => F < c[2])!;
  const p = prog(F, 2548, 2584, inout), q = prog(F, 3142, 3170, inout);
  // ボタンの位置から画面全体へ広がり、終わりは窓の大きさへ戻る
  const k = WIN.w / 1440, v = B.data.view3d, l0 = WIN.x + v.x * k, t0 = WIN.y + v.y * k, r0 = 1920 - l0 - v.w * k, b0 = 1080 - t0 - v.h * k;
  const m = (a: number, z: number) => a * (1 - p) + z * q;
  const clip = `inset(${m(t0, WIN.y)}px ${m(r0, 160)}px ${m(b0, 1080 - WIN.y - WIN.h)}px ${m(l0, WIN.x)}px round ${10 * (1 - p) + WIN.r * q}px)`;
  const t = prog(F, 2590, 2620), u = prog(F, 3128, 3142);
  return <AbsoluteFill style={{clipPath: clip, opacity: 1 - prog(F, 3164, 3180, inout)}}>
    <Shot name={cut[0]} f={F - cut[1]} last={cut[3]} />
    <AbsoluteFill style={{background: 'linear-gradient(180deg, rgba(27,24,18,.72) 0, rgba(27,24,18,.48) 130px, rgba(27,24,18,0) 290px)', opacity: t * (1 - u)}} />
    <div style={{position: 'absolute', left: 96, top: 52, fontFamily: FONT, fontWeight: 700, fontSize: 68, color: '#fff', textShadow: `0 2px 24px ${SHADOW(0.5)}`, opacity: t * (1 - u), transform: `translateY(${(1 - t) * 34}px)`}}>走る前に景色と起伏を3Dで確かめる</div>
  </AbsoluteFill>;
};

// ---- 52.5〜55秒: 書き出してサイクルコンピューターへ
const Computer: React.FC<{p: number; t: number}> = ({p, t}) => {
  const pts = (B.data.line1 as [number, number][]); const xs = pts.map((a) => a[0]), ys = pts.map((a) => a[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = Math.min(268 / (x1 - x0), 250 / (y1 - y0));
  const line = pts.filter((_, i) => i % 6 === 0).map((a): [number, number] => [(a[0] - (x0 + x1) / 2) * k + 170, (a[1] - (y0 + y1) / 2) * k + 178]);
  const n = Math.max(2, Math.round(line.length * t));
  return <div style={{width: 396, height: 600, borderRadius: 62, background: 'linear-gradient(160deg,#333a4d,#171b28)', boxShadow: `0 40px 90px ${SHADOW(0.5)}, inset 0 2px 0 rgba(255,255,255,.2)', padding: 28, boxSizing: 'border-box', opacity: Math.min(1, p * 1.6), transform: `translateY(${(1 - p) * 120}px) rotate(${(1 - p) * 5}deg)`}}>
    <div style={{width: 340, height: 506, borderRadius: 30, background: '#f3f6ee', overflow: 'hidden', position: 'relative', fontFamily: FONT, color: C.ink}}>
      <svg width={340} height={350} style={{background: '#dfeccf', display: 'block'}}>
        <path d={'M' + line.map((a) => a.join(' ')).join('L')} fill="none" stroke="#fff" strokeWidth={13} strokeLinejoin="round" opacity={0.75} />
        <path d={'M' + line.slice(0, n).map((a) => a.join(' ')).join('L')} fill="none" stroke={C.purple} strokeWidth={7} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={line[0][0]} cy={line[0][1]} r={11} fill={C.green} stroke="#fff" strokeWidth={4} />
        <circle cx={line[line.length - 1][0]} cy={line[line.length - 1][1]} r={11} fill={C.red} stroke="#fff" strokeWidth={4} />
      </svg>
      <div style={{display: 'flex', padding: '18px 24px', justifyContent: 'space-between'}}>
        {[['距離', '64.1', 'km'], ['獲得標高', '1,918', 'm']].map(([a, b, c]) => <div key={a}><div style={{fontWeight: 700, fontSize: 22, color: C.muted}}>{a}</div><div style={{fontWeight: 700, fontSize: 38, lineHeight: 1.3}}>{b}<span style={{fontSize: 22, marginLeft: 4}}>{c}</span></div></div>)}
      </div>
    </div>
    <div style={{display: 'flex', justifyContent: 'center', gap: 46, marginTop: 14}}>{[0, 1, 2].map((i) => <div key={i} style={{width: 54, height: 10, borderRadius: 5, background: '#4b546b'}} />)}</div>
  </div>;
};
const Save: React.FC = () => {
  // 書き出しボタンを押す少し前から見せる。at は書き出しの画面で「書き出す」を押したコマ
  const F = useCurrentFrame(), f = B.marks.export - 22 + F - 3150; const at = B.marks.save;
  const p = prog(f, at + 4, at + 32, inout), c = prog(f, at - 6, at + 20), land = prog(f, at + 28, at + 38);
  return <>
    <Headline from={3168} to={3288}><Em>GPX</Em>を書き出してサイコンで走る</Headline>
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
      <div style={{fontWeight: 700, fontSize: 132, letterSpacing: '-0.02em', textShadow: `0 4px 50px ${SHADOW(0.6)}`, ...a(0)}}>Cycling Route Planner</div>
      <div style={{fontWeight: 700, fontSize: 52, marginTop: 22, ...a(1)}}>言葉で直せる自転車のルートプランナー</div>
    </AbsoluteFill>
    <div style={{position: 'absolute', left: 0, right: 0, bottom: 40, textAlign: 'center', fontWeight: 400, fontSize: 20, lineHeight: 1.65, color: 'rgba(255,255,255,.86)', opacity: prog(F, 3350, 3380)}}>
      地図 © OpenStreetMap contributors ・ 経路計算 BRouter ・ 写真、標高、地名は国土地理院の地理院タイルを加工して作成<br />
      データソース：Landsat8画像（GSI,TSIC,GEO Grid/AIST）, Landsat8画像（courtesy of the U.S. Geological Survey）, 海底地形（GEBCO）
    </div>
  </AbsoluteFill>;
};

export const Movie: React.FC = () => {
  const f = useCurrentFrame(); const k = prog(f, 288, 314, inout);
  return (
    <AbsoluteFill style={{background: C.bg}}>
      {f > 286 && f < 3320 ? <Background /> : null}
      {f >= 288 && f < 1800 ? <Plan /> : null}
      {f >= 1800 && f < 2590 ? <Edit /> : null}
      {f >= 3140 && f < 3320 ? <Save /> : null}
      {f >= 2548 && f < 3180 ? <Fly /> : null}
      {f < 314 ? <AbsoluteFill style={{clipPath: `inset(${WIN.y * k}px ${160 * k}px ${28 * k}px ${160 * k}px round ${WIN.r * k}px)`, opacity: 1 - prog(f, 300, 314)}}><Open /></AbsoluteFill> : null}
      {f >= 3286 ? <End /> : null}
    </AbsoluteFill>
  );
};
