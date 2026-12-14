import React from 'react';
import {AbsoluteFill, Easing, Img, interpolate, useCurrentFrame} from 'remotion';
import contours from './contours.json';

// 文字と部品の色はアプリと同じ KAN (kan.css) に合わせる。地図の上の色 (ルートの紫、スタートの緑、ゴールの赤、強調のオレンジ) はアプリの地図と同じ
export const C = {ink: '#1B1812', muted: '#645D4F', primary: '#2F4A63', accent: '#A8674C', purple: '#4c3fe0', orange: '#ff5a1f', red: '#cf222e', green: '#1a7f37', bg: '#F1EEE6', soft: '#EEF2F5'};
// 影は KAN の暖かい黒
export const SHADOW = (a: number) => `rgba(30,27,18,${a})`;
export const FONT = "'Noto Sans JP', 'Hiragino Sans', sans-serif";
const HOST = 'http://localhost:8123';
export const out = Easing.bezier(0.22, 1, 0.36, 1);
export const inout = Easing.bezier(0.65, 0, 0.25, 1);
export const prog = (f: number, a: number, b: number, e: (n: number) => number = out) =>
  interpolate(f, [a, b], [0, 1], {easing: e, extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
// [a, b] で現れて [c, d] で消える
export const inOut = (f: number, a: number, b: number, c: number, d: number) => Math.min(prog(f, a, b), 1 - prog(f, c, d, Easing.in(Easing.cubic)));
const pad = (n: number) => String(n).padStart(4, '0');

export const Shot: React.FC<{name: string; f: number; last: number; style?: React.CSSProperties}> = ({name, f, last, style}) => (
  <Img src={`${HOST}/${name}/${pad(Math.max(0, Math.min(last, Math.round(f))))}.jpg`} style={{display: 'block', width: '100%', height: '100%', ...style}} />
);

export const Background: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{background: 'linear-gradient(160deg, #F8F6F1 0%, #F1EEE6 60%, #EAE6DB 100%)'}}>
      <svg width={1920} height={1080} style={{transform: `translate(${-f * 0.012}px, ${-f * 0.006}px) scale(1.04)`}}>
        {(contours as string[]).map((d, i) => <path key={i} d={d} fill="none" stroke={C.primary} strokeOpacity={i % 4 === 0 ? 0.12 : 0.06} strokeWidth={i % 4 === 0 ? 1.8 : 1.1} />)}
      </svg>
    </AbsoluteFill>
  );
};

// 画面の上の見出し
export const Headline: React.FC<{from: number; to: number; children: React.ReactNode; note?: string; noteAt?: [number, number]}> = ({from, to, children, note, noteAt}) => {
  const f = useCurrentFrame();
  if (f < from || f > to) return null;
  const p = prog(f, from, from + 26), q = prog(f, to - 12, to, Easing.in(Easing.cubic));
  return (
    <>
      <div style={{position: 'absolute', left: 160, top: 38, height: 96, display: 'flex', alignItems: 'center', fontFamily: FONT, fontWeight: 700, fontSize: 60, color: C.ink, whiteSpace: 'nowrap', letterSpacing: '-0.01em',
        opacity: p * (1 - q), transform: `translateY(${(1 - p) * 34 - q * 22}px)`, filter: p < 1 ? `blur(${(1 - p) * 6}px)` : undefined}}>{children}</div>
      {note && noteAt ? <div style={{position: 'absolute', right: 160, top: 38, height: 96, display: 'flex', alignItems: 'center', fontFamily: FONT, fontWeight: 700, fontSize: 24, color: C.muted, opacity: inOut(f, noteAt[0], noteAt[0] + 14, noteAt[1] - 12, noteAt[1])}}>{note}</div> : null}
    </>
  );
};
export const Em: React.FC<{children: React.ReactNode; color?: string}> = ({children, color = C.accent}) => <span style={{color}}>{children}</span>;

export const WIN = {x: 160, y: 152, w: 1600, h: 900, r: 12};
export type Cam = [frame: number, x: number, y: number, z: number];
// キーの間を滑らかにつなぐ。同じ値が続く間は止まる
export const camera = (keys: Cam[], f: number) => {
  let i = keys.findIndex((k) => k[0] > f);
  if (i === 0) i = 1;
  const [a, b] = i < 0 ? [keys[keys.length - 1], keys[keys.length - 1]] : [keys[i - 1], keys[i]];
  const t = a === b ? 1 : inout(Math.max(0, Math.min(1, (f - a[0]) / (b[0] - a[0]))));
  const z = Math.exp(Math.log(a[3]) + (Math.log(b[3]) - Math.log(a[3])) * t);
  // 拡大率の変化に合わせて中心を動かし、ふらつかないようにする
  const s = Math.abs(a[3] - b[3]) < 1e-6 ? t : (1 / z - 1 / a[3]) / (1 / b[3] - 1 / a[3]);
  const hw = 720 / z, hh = 405 / z;
  return {z, x: Math.max(hw, Math.min(1440 - hw, a[1] + (b[1] - a[1]) * s)), y: Math.max(hh, Math.min(810 - hh, a[2] + (b[2] - a[2]) * s))};
};

const P = {
  arrow: 'M13.97 15.76a3 3 0 0 1 1.8-1.8l5.71-2.08a1 1 0 0 0-.1-1.8l-17-7a1 1 0 0 0-1.3 1.3l7 17a1 1 0 0 0 1.86-.04z',
  pointer: ['M18 11v-1a2 2 0 0 0-2-2 2 2 0 0 0-2 2', 'M14 10V9a2 2 0 0 0-2-2 2 2 0 0 0-2 2v1', 'M10 9.5V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v10', 'M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15'],
  hand: ['M18 11V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2', 'M14 10V4a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2', 'M10 10.5V6a2 2 0 0 0-2-2 2 2 0 0 0-2 2v8', 'M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15'],
  grab: ['M18 11.5V9a2 2 0 0 0-2-2 2 2 0 0 0-2 2v1.4', 'M14 10V8a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2', 'M10 9.9V9a2 2 0 0 0-2-2 2 2 0 0 0-2 2v5', 'M6 14a2 2 0 0 0-2-2 2 2 0 0 0-2 2', 'M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-4a8 8 0 0 1-8-8 2 2 0 1 1 4 0'],
};
const FILL = {
  pointer: 'M6 14V4a2 2 0 0 1 4 0v5a2 2 0 0 1 4 0a2 2 0 0 1 4 1.5a2 2 0 0 1 4 .5v3a8 8 0 0 1-8 8h-2c-2.8 0-4.500-.86-5.990-2.340l-3.600-3.600a2 2 0 0 1 2.830-2.820z',
  hand: 'M6 14V6a2 2 0 0 1 4 0V4a2 2 0 0 1 4 0v2a2 2 0 0 1 4 0v2a2 2 0 0 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.500-.86-5.990-2.340l-3.600-3.600a2 2 0 0 1 2.830-2.820z',
  grab: 'M6 12V9a2 2 0 0 1 4 0V8a2 2 0 0 1 4 0v1a2 2 0 0 1 4 0v2a2 2 0 0 1 4 0v3a8 8 0 0 1-8 8h-4a8 8 0 0 1-8-8 2 2 0 1 1 4-2z',
};
export const Cursor: React.FC<{x: number; y: number; css: string; down: boolean; size: number}> = ({x, y, css, down, size}) => {
  if (css === 'none') return null;
  const kind = css === 'pointer' ? 'pointer' : css === 'text' ? 'text' : css === 'crosshair' ? 'cross' : css === 'grab' ? 'hand' : css === 'grabbing' || (css === 'auto' && down) ? 'grab' : 'arrow';
  const k = kind === 'hand' && down ? 'grab' : kind;
  const hot = {arrow: [3, 3], pointer: [8, 2.5], hand: [12, 12], grab: [12, 12], text: [12, 12], cross: [12, 12]}[k];
  const s = (size / 24) * (down ? 0.9 : 1);
  return (
    <svg viewBox="-2 -2 28 28" width={28 * s} height={28 * s} style={{position: 'absolute', left: x - (hot[0] + 2) * s, top: y - (hot[1] + 2) * s, filter: `drop-shadow(0 2px 3px ${SHADOW(0.35)})`, overflow: 'visible'}}>
      {k === 'arrow' ? <path d={P.arrow} fill={C.ink} stroke="#fff" strokeWidth={1.7} strokeLinejoin="round" />
        : k === 'text' ? <g fill="none" strokeLinecap="round"><path d="M8 3c2.500 0 4 1 4 3v12c0 2-1.500 3-4 3M16 3c-2.500 0-4 1-4 3v12c0 2 1.500 3 4 3" stroke="#fff" strokeWidth={4} /><path d="M8 3c2.500 0 4 1 4 3v12c0 2-1.500 3-4 3M16 3c-2.500 0-4 1-4 3v12c0 2 1.500 3 4 3" stroke={C.ink} strokeWidth={1.7} /></g>
        : k === 'cross' ? <g strokeLinecap="round"><path d="M12 2v20M2 12h20" stroke="#fff" strokeWidth={4.200} /><path d="M12 2v20M2 12h20" stroke={C.ink} strokeWidth={1.800} /></g>
        : <><path d={FILL[k as 'hand']} fill="#fff" stroke="#fff" strokeWidth={3.600} strokeLinejoin="round" /><path d={FILL[k as 'hand']} fill="#fff" />{(P[k as 'hand']).map((d) => <path key={d} d={d} fill="none" stroke={C.ink} strokeWidth={1.700} strokeLinecap="round" strokeLinejoin="round" />)}</>}
    </svg>
  );
};

export type Meta = {frames: [number, number, number, string][]; marks: Record<string, number>; data: any};
// アプリの画面を写す窓。f は収録のコマ番号。children はアプリの座標 (1440×810) で重ねる注釈
export const AppWindow: React.FC<{name: string; meta: Meta; f: number; keys: Cam[]; hide?: boolean; style?: React.CSSProperties; overlay?: (px: (p: number[]) => [number, number], z: number) => React.ReactNode}> = ({name, meta, f, keys, hide, style, overlay}) => {
  const c = camera(keys, f), k = (WIN.w / 1440) * c.z;
  const px = (p: number[]): [number, number] => [(p[0] - c.x) * k + WIN.w / 2, (p[1] - c.y) * k + WIN.h / 2];
  const n = Math.max(0, Math.min(meta.frames.length - 1, Math.round(f)));
  const [cx, cy, down, css] = meta.frames[n];
  const [mx, my] = px([cx, cy]);
  const clicks = Object.entries(meta.marks).filter(([m]) => m.startsWith('click') || m === 'down').map(([, v]) => v);
  return (
    <div style={{position: 'absolute', left: WIN.x, top: WIN.y, width: WIN.w, height: WIN.h, borderRadius: WIN.r, overflow: 'hidden', background: '#fff', boxShadow: `0 2px 6px ${SHADOW(0.1)}, 0 30px 80px ${SHADOW(0.24)}`, ...style}}>
      <div style={{position: 'absolute', left: WIN.w / 2 - c.x * k, top: WIN.h / 2 - c.y * k, width: 1440 * k, height: 810 * k}}><Shot name={name} f={f} last={meta.frames.length - 1} /></div>
      {overlay?.(px, c.z)}
      {clicks.map((t) => {
        const p = prog(f, t, t + 26); if (f < t || p >= 1) return null;
        const [x, y] = px([meta.frames[t][0], meta.frames[t][1]]); const r = (12 + 44 * p) * Math.sqrt(c.z);
        return <div key={t} style={{position: 'absolute', left: x - r, top: y - r, width: 2 * r, height: 2 * r, borderRadius: '50%', border: `${5 * (1 - p) + 1}px solid ${C.primary}`, background: `rgba(47,74,99,${0.2 * (1 - p)})`, opacity: 1 - p}} />;
      })}
      {hide ? null : <Cursor x={mx} y={my} css={css} down={!!down} size={40 * Math.sqrt(c.z)} />}
      <div style={{position: 'absolute', inset: 0, borderRadius: WIN.r, boxShadow: `inset 0 0 0 1px ${SHADOW(0.14)}`}} />
    </div>
  );
};

// 折れ線を、始点から割合 t まで描く
export const Trace: React.FC<{pts: [number, number][]; t?: number; from?: number; color: string; width: number; opacity?: number; dash?: string; glow?: boolean}> = ({pts, t = 1, color, width, opacity = 1, dash, glow}) => {
  const len = [0]; for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const end = len[len.length - 1] * t; const on = pts.filter((_, i) => len[i] <= end);
  const i = on.length; if (i < pts.length && i > 0) { const r = (end - len[i - 1]) / (len[i] - len[i - 1] || 1); on.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * r, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * r]); }
  const d = 'M' + on.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L');
  return <svg style={{position: 'absolute', inset: 0, overflow: 'visible', opacity}} width={WIN.w} height={WIN.h}>
    {glow ? <path d={d} fill="none" stroke={color} strokeOpacity={0.28} strokeWidth={width * 3.200} strokeLinejoin="round" strokeLinecap="round" /> : null}
    {dash ? <path d={d} fill="none" stroke="#fff" strokeWidth={width * 2} strokeLinejoin="round" strokeLinecap="round" opacity={0.85} /> : null}
    <path d={d} fill="none" stroke={color} strokeWidth={width} strokeLinejoin="round" strokeLinecap={dash ? 'butt' : 'round'} strokeDasharray={dash} />
  </svg>;
};
export const Tag: React.FC<{x: number; y: number; color: string; p: number; children: React.ReactNode; size?: number}> = ({x, y, color, p, children, size = 28}) => (
  <div style={{position: 'absolute', left: x, top: y, transform: `translate(-50%, -50%) translateY(${(1 - p) * 14}px) scale(${0.92 + 0.08 * p})`, opacity: p, fontFamily: FONT, fontWeight: 700, fontSize: size, color: '#fff', background: color, padding: '9px 20px 10px', borderRadius: 999, whiteSpace: 'nowrap', boxShadow: `0 6px 20px ${SHADOW(0.3)}`}}>{children}</div>
);
export const Credit: React.FC<{dark?: boolean; children: React.ReactNode; style?: React.CSSProperties}> = ({dark, children, style}) => (
  <div style={{position: 'absolute', right: 160, top: 1056, fontFamily: FONT, fontWeight: 400, fontSize: 15, color: dark ? '#fff' : C.muted, whiteSpace: 'nowrap', ...style}}>{children}</div>
);

// フォントの読み込みに使う、映像に出る文字の一覧
export const TEXTS = " !\"#$%&'()*+,-./0123456789:;<=>?ABCDEFGHIJKLMNOPRSTUVWXY[]_`abcdefghijklmnopqrstuvwxyz{|}©×→、。〜いうえかがきくぐけこさしじすせそただちっつてでとなにねのはぱびふへまみむめもよらりるれわをんアイキクコゴサスソタデトナネピプボマュラリルン・ー一上中丸交伏位体作保値像元入全写冬出前割加動化区印収取可号合同名囲図国土地変外多大始存季少峠工広底座引強形待得心応性意成戻所折拡描教時景更未枠標止残注海消渋滑点獲率現理由画番直真短確秒窓答算終組経続線縮置能自舗色葉装見言計調走起距路車転込通連道選避部釈重量録鎖閉間院隠離面頼高書（）：「」あおごやォオジッテフレロ使候分勾右周品回字安寄山左影押数文映暖替最期本決目示立紫給絵緑行表補覧読赤返配開黒以均差平満";
