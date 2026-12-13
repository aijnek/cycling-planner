"""BGMと効果音を作る。96BPM・24小節でちょうど60秒。
楽器の音は MuseScore 同梱の MS Basic.sf3 (MITライセンス)、ほかは計算で作った波形だけを使うので、著作権の問題がない。"""
import json, sys
import numpy as np, tinysoundfont
from scipy import signal
from scipy.io import wavfile
SR = 48000; BPM = 96; B = 60 / BPM; BAR = 4 * B; N = int(60.0 * SR)
rng = np.random.default_rng(7)
SF = "/Applications/MuseScore 4.app/Contents/Resources/sound/MS Basic.sf3"
NOTE = {n: i for i, n in enumerate("C C# D D# E F F# G G# A A# B".split())}
def m(s): return NOTE[s[:-1]] + 12 * (int(s[-1]) + 1)
def hz(k): return 440 * 2 ** ((k - 69) / 12)
t0 = lambda bar, beat=0: (bar - 1) * BAR + beat * B   # 小節は1から数える

CH = {  # 低音, 和音
 'G': ('G2', ['B3', 'D4', 'F#4', 'A4']), 'A': ('A2', ['C#4', 'E4', 'A4', 'B4']), 'F#m': ('F#2', ['A3', 'C#4', 'E4', 'A4']),
 'Bm': ('B2', ['A3', 'D4', 'F#4', 'B4']), 'D': ('D2', ['A3', 'D4', 'F#4', 'A4']), 'Em': ('E2', ['G3', 'B3', 'D4', 'F#4']),
}
PROG = ['G','A', 'G','A', 'F#m','Bm', 'G','A', 'D','G','A', 'Bm','G','A', 'Bm','G','A', 'G','A','F#m','Bm','A', 'D','D']
CALM = (5, 6)  # AIに頼む文を打って待つ間は音を減らす
def full(b): return 7 <= b <= 8 or 12 <= b <= 14 or 17 <= b <= 22  # 打楽器と弦を厚くする小節
assert len(PROG) == 24

def sf(notes, bank, prog, gain=1.0, sub=0.0):
    """notes: (時刻, 長さ, 音高, 強さ0-1) を音源で鳴らす"""
    s = tinysoundfont.Synth(samplerate=SR); i = s.sfload(SF); ch = 9 if bank == 128 else 0
    s.program_select(ch, i, bank, prog)
    ev = []
    for t, d, k, v in notes:
        ev += [(int(t * SR), 1, k, int(np.clip(v, 0.05, 1) * 127)), (int((t + d) * SR), 0, k, 0)]
    ev.sort(); out = []; pos = 0
    for at, on, k, v in ev + [(N, 0, 0, 0)]:
        at = min(at, N)
        if at > pos: out.append(np.frombuffer(bytes(s.generate(at - pos)), np.float32).reshape(-1, 2)); pos = at
        if pos >= N: break
        s.noteon(ch, k, v) if on else s.noteoff(ch, k)
    a = np.concatenate(out).astype(float)
    return a / (np.abs(a).max() + 1e-9) * gain
hum = lambda s=0.006: rng.normal(0, s)
def filt(a, kind, f, order=2): return signal.sosfilt(signal.butter(order, f, kind, fs=SR, output='sos'), a, axis=0)
def env(pts):
    """(秒, 値) を直線で結んだ音量の変化"""
    x, y = zip(*pts); return np.interp(np.arange(N) / SR, x, y)[:, None]

# ---- ピアノの分散和音 ----
piano = []
for b, c in enumerate(PROG, 1):
    ks = [m(x) for x in CH[c][1]]; ks = ks + [ks[0] + 12, ks[1] + 12]
    if b == 23: 
        for j, k in enumerate([m('D3'), m('A3')] + [m(x) for x in ('D4','F#4','A4','E5')]): piano.append((t0(b) + j * 0.028, 4.6, k, 0.62 - j * 0.03))
        continue
    if b == 24: continue
    pat = [0, 2, 3, 1, 4, 3, 2, 3] if b % 2 else [0, 3, 2, 4, 5, 3, 4, 2]
    soft = 0.42 if b <= 2 else 0.5 if b < 7 else 0.56
    for j, p in enumerate(pat):
        piano.append((t0(b, j / 2) + abs(hum()), 0.9, ks[p] + (12 if b <= 2 else 0), soft + (0.1 if j % 4 == 0 else 0) + hum(0.03)))
    if b in (1, 2): piano.append((t0(b), BAR, m(CH[c][0]), 0.5))
# ---- マリンバの刻み ----
pluck = []
for b, c in enumerate(PROG, 1):
    if b < 3 or b >= 23: continue
    ks = [m(x) + 12 for x in CH[c][1]]
    for j in range(16):
        if b in CALM and j % 2: continue
        if [1,0,0,1,0,0,1,0,1,0,0,1,0,1,0,0][j] or (b >= 18 and j % 2 == 0):
            pluck.append((t0(b, j / 4) + abs(hum(0.004)), 0.25, ks[(j * 3 + b) % 4], 0.45 + 0.15 * (j % 8 == 0) + hum(0.04)))
# ---- 旋律 ----
MEL = {3: 'F#5 1.5,E5 .5,D5 2', 4: 'E5 1.5,C#5 .5,B4 2',
 7: 'F#5 1.5,E5 .5,D5 1,F#5 1', 8: 'E5 1.5,F#5 .5,A5 2', 9: 'F#5 2.5,E5 .5,D5 1',
 10: 'D5 1.5,E5 .5,F#5 2', 11: 'E5 1.5,D5 .5,C#5 2', 12: 'D5 1,F#5 1,E5 1,D5 1', 13: 'D5 1,E5 .5,F#5 .5,A5 2', 14: 'E5 1.5,C#5 .5,E5 1,A5 1',
 15: 'F#5 2.5,E5 .5,D5 1', 16: 'F#5 1.5,E5 .5,D5 1,F#5 1', 17: 'A5 1.5,F#5 .5,E5 2',
 18: 'A5 1.5,F#5 .5,D5 1,F#5 1', 19: 'B5 1,A5 1,E5 1.5,F#5 .5', 20: 'A5 1.5,E5 .5,C#5 1,E5 1', 21: 'F#5 1,A5 1,B5 1.5,A5 .5', 22: 'C#6 1,B5 1,A5 1,E5 1', 23: 'D6 4'}
bell, lead = [], []
for b, line in MEL.items():
    q = 0
    for n in line.split(','):
        k, d = n.split(); d = float(d); t = t0(b, q) + abs(hum()); q += d
        bell.append((t, d * B * 0.98, m(k), (0.5 if b < 7 else 0.6) + hum(0.03)))
        if b >= 16: lead.append((t, d * B * 1.02, m(k) - 12, 0.6))
# ---- 弦 ----
strs = []
for b, c in enumerate(PROG, 1):
    if full(b):
        for x in CH[c][1][:3]: strs.append((t0(b), BAR * 1.02, m(x) + (12 if b >= 18 else 0), 0.5))
for x in ('D4', 'F#4', 'A4'): strs.append((t0(23), 2.8, m(x), 0.45))
# ---- 打楽器 ----
snare, hats, kick_t = [], [], []
for b in range(3, 23):
    fl = full(b); calm = b in CALM
    if not calm:
        kick_t += [t0(b), t0(b, 2)] + ([t0(b, 1.5), t0(b, 3.5 if b % 2 else 2.75)] if fl else [])
    elif b != CALM[-1]: kick_t += [t0(b)]
    if fl:
        for q in (1, 3): snare += [(t0(b, q), 0.3, 39, 0.75), (t0(b, q) + 0.002, 0.3, 38, 0.42)]
    elif not calm: snare += [(t0(b, 3), 0.2, 37, 0.5)]
    for j in range(16):
        if calm and j % 4: continue
        if not fl and j % 2: continue
        v = (0.5 if j % 4 == 2 else 0.3 if j % 2 == 0 else 0.18) + hum(0.03)
        hats.append((t0(b, j / 4) + (0.012 if j % 2 else 0) + abs(hum(0.002)), 0.08, 42, v))
        if fl and j % 2 == 0: hats.append((t0(b, j / 4), 0.1, 70, 0.4))
for j, v in enumerate([0.25, 0.3, 0.4, 0.5, 0.62, 0.75]): snare.append((t0(17, 2.5 + j / 4), 0.1, 38, v))
cym = [(t0(b), 3.0, 49, v) for b, v in ((7, 0.55), (12, 0.55), (15, 0.4), (18, 0.8), (23, 0.6))]  # 場面の変わり目

def kick():
    n = int(0.32 * SR); t = np.arange(n) / SR
    f = 46 + 110 * np.exp(-t * 34); a = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 11)
    a += 0.18 * rng.normal(size=n) * np.exp(-t * 320); return np.tanh(a * 1.5)
K = kick(); kk = np.zeros(N + SR)
for t in kick_t: i = int(t * SR); kk[i:i + len(K)] += K * (0.85 if t >= t0(7) else 0.6)
kk = kk[:N]
duck = np.ones(N)  # キックに合わせて和音を少し下げる
for t in kick_t:
    i = int(t * SR); n = int(0.28 * SR); e = min(N, i + n); duck[i:e] = np.minimum(duck[i:e], (0.55 + 0.45 * (np.arange(n) / n) ** 0.7)[:e - i])

# ---- 低音 ----
bass = np.zeros(N + SR)
for b, c in enumerate(PROG, 1):
    if b < 3 or b == 24: continue
    r = m(CH[c][0]); r = r - 12 if r > m('A2') else r
    hits = [(0, 1.4), (1.5, .45), (2, 1.4), (3.5, .45)] if full(b) else [(0, 3.8)] if b < 23 else [(0, 6.5)]
    for q, d in hits:
        i = int(t0(b, q) * SR); n = int(d * B * SR); t = np.arange(n) / SR; f = hz(r)
        a = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(4 * np.pi * f * t) * np.exp(-t * 3) + 0.14 * np.sin(6 * np.pi * f * t) * np.exp(-t * 5)
        a *= np.minimum(1, t / 0.012) * np.minimum(1, (t[-1] - t) / 0.06) * (np.exp(-t * 0.5) if b < 23 else np.exp(-t * 0.8)); bass[i:i + n] += np.tanh(a * 1.1)
bass = bass[:N]

# ---- 厚い和音 (のこぎり波を重ねて高音を削る) ----
pad = np.zeros((N + 3 * SR, 2))
for b, c in enumerate(PROG, 1):
    if b == 24: continue
    n = int((BAR * (1.06 if b < 23 else 1.7)) * SR); t = np.arange(n) / SR; i = int(t0(b) * SR)
    e = np.minimum(1, t / (0.9 if b == 1 else 0.12)) * np.minimum(1, (t[-1] - t) / (0.15 if b < 23 else 2.5))
    for x in CH[c][1]:
        for s in (0, 1):
            for det in (-0.07, 0.0, 0.08):
                f = hz(m(x) + det * (1.3 if s else 1)); ph = rng.random()
                pad[i:i + n, s] += (2 * ((f * t + ph) % 1) - 1) * e * 0.12
pad = pad[:N]
lo, hi = filt(pad, 'low', 700), filt(pad, 'low', 2600)
bright = env([(0, .05), (5, .25), (10, .2), (13.5, .1), (14.95, .55), (15, .75), (20, .4), (27.5, .7), (35, .4), (40, .7), (42.5, 1), (52.5, .9), (55, .5), (60, .1)])
pad = (lo * (1 - bright) + hi * bright) * duck[:, None]

def ir(sec, seed):
    r = np.random.default_rng(seed); n = int(sec * SR); t = np.arange(n) / SR
    h = r.normal(size=(n, 2)) * np.exp(-t * 6.2 / sec)[:, None]; h = filt(filt(h, 'low', 6500), 'high', 250); h[:int(.012 * SR)] *= 0.2
    return h / np.sqrt((h ** 2).sum(0))
IR = ir(2.4, 3)
def verb(a): return np.stack([signal.fftconvolve(a[:, s], IR[:, s])[:N] for s in (0, 1)], 1)
st = lambda a: np.stack([a, a], 1)
def delay(a, sec, fb=0.35, n=4):
    o = np.zeros_like(a)
    for k in range(1, n + 1):
        d = int(sec * k * SR); x = a[:-d] * fb ** k; o[d:] += x[:, ::-1] if k % 2 else x
    return o

pno = sf(piano, 0, 0, 0.5); plk = filt(sf(pluck, 0, 12, 0.23), 'high', 200); bl = sf(bell, 0, 11, 0.30) + sf(bell, 0, 0, 0.33)
ld = filt(sf(lead, 0, 48, 0.2), 'high', 200); stg = filt(sf(strs, 0, 48, 0.34), 'high', 180)
dr = sf(snare, 128, 0, 0.42); ht = filt(sf(hats, 128, 0, 0.17), 'high', 3000); cy = filt(sf(cym, 128, 0, 0.16), 'high', 1500)
# 場面の変わり目に向けて盛り上げる音
rise = np.zeros((N, 2))
for end, n_s, g in ((15.0, 2.3, .05), (27.5, 1.1, .035), (42.5, 1.25, .06)):
    n = int(n_s * SR); t = np.arange(n) / n; x = rng.normal(size=(n, 2)); y = np.zeros((n, 2)); zi = [None, None]
    for k in range(0, n, 1024):
        f = 400 * (16 ** t[k]); sos = signal.butter(2, [f, min(f * 2.2, 20000)], 'band', fs=SR, output='sos')
        for s in (0, 1):
            if zi[s] is None: zi[s] = np.zeros((sos.shape[0], 2))
            y[k:k + 1024, s], zi[s] = signal.sosfilt(sos, x[k:k + 1024, s], zi=zi[s])
    i = int(end * SR); rise[i - n:i] += y * (t ** 2.2)[:, None] * g * 4

dry = pno + plk * 1.0 + bl + ld + stg * duck[:, None] + pad * 0.33 + st(bass) * 0.20 + st(kk) * 0.34 + dr + ht + cy + rise
wet = verb(pno * .5 + plk * .5 + bl * .8 + ld * .7 + stg * .8 + pad * .12 + dr * .25 + cy * .3 + rise * .4) * 0.5 + delay(bl, B * .75) * .35 + delay(plk, B * .5) * .25
mix = filt(dry + wet, 'high', 28)
mix *= env([(0, 0), (0.05, 1), (56.5, 1), (59.2, .35), (59.95, 0), (60, 0)])

# ---- 効果音 (編集の時刻表 audio/events.json から) ----
def place(buf, t, a, g, pan=0.0):
    i = int(t * SR); n = min(len(a), N - i)
    if n > 0: buf[i:i + n, 0] += a[:n] * g * (1 - max(0, pan)); buf[i:i + n, 1] += a[:n] * g * (1 + min(0, pan))
def click():
    n = int(.05 * SR); t = np.arange(n) / SR; return filt(rng.normal(size=n), 'high', 1800) * np.exp(-t * 420) * .5 + np.sin(2 * np.pi * 1500 * t) * np.exp(-t * 190) * .5
def key():
    n = int(.03 * SR); t = np.arange(n) / SR; return filt(rng.normal(size=n), 'band', [1800 + rng.random() * 900, 5200]) * np.exp(-t * 330)
def whoosh(sec):
    n = int(sec * SR); t = np.arange(n) / n; x = rng.normal(size=n); a, b = filt(x, 'band', [250, 900]), filt(x, 'band', [900, 3200]); e = np.sin(np.pi * t ** .75) ** 2.2; return (a * (1 - t) + b * np.sin(np.pi * t)) * e
def chime(ks):
    n = int(1.4 * SR); t = np.arange(n) / SR; o = np.zeros(n)
    for j, k in enumerate(ks):
        d = int(j * .07 * SR); tt = t[:n - d]; o[d:] += (np.sin(2 * np.pi * hz(k) * tt) + .25 * np.sin(2 * np.pi * hz(k) * 3 * tt) * np.exp(-tt * 9)) * np.exp(-tt * 4.2)
    return o
sfx = np.zeros((N, 2))
try: ev = json.load(open('audio/events.json'))
except FileNotFoundError: ev = []
for e in ev:
    t, k = e['t'], e['k']
    if k == 'click': place(sfx, t, click(), .20)
    elif k == 'key': place(sfx, t, key(), .10 * (0.7 + 0.6 * rng.random()), rng.uniform(-.2, .2))
    elif k == 'whoosh': d = e.get('d', .8); place(sfx, max(0, t - d / 2), whoosh(d), .30)
    elif k == 'chime': place(sfx, t, chime([m(x) for x in e.get('n', ['D6', 'F#6', 'A6'])]), .045)
    elif k == 'pop': place(sfx, t, chime([m(e.get('n', 'A5'))]), .05)
mix = mix + sfx + verb(sfx) * .18

# ---- 仕上げ: 軽く圧縮し、-16 LUFS に揃え、頂点を抑える ----
import pyloudnorm
lv = np.sqrt(signal.sosfiltfilt(signal.butter(1, 6, 'low', fs=SR, output='sos'), (mix ** 2).mean(1)).clip(1e-10)); th = np.percentile(lv, 70)
mix *= (np.minimum(1, (th / lv)) ** 0.35)[:, None]
L = pyloudnorm.Meter(SR); mix *= 10 ** ((-15 - L.integrated_loudness(mix)) / 20)
peak = np.abs(signal.resample_poly(mix, 4, 1, axis=0)).max(1).reshape(-1, 4).max(1)[:N]
need = np.minimum(1, 0.84 / np.maximum(peak, 1e-9)); w = int(.005 * SR)
from scipy.ndimage import minimum_filter1d, uniform_filter1d
g = uniform_filter1d(minimum_filter1d(need, 2 * w + 1), w); mix *= g[:, None]
print('LUFS', round(L.integrated_loudness(mix), 2), 'peak', round(float(np.abs(mix).max()), 3), 'min gain', round(float(g.min()), 2))
wavfile.write('audio/mix.wav', SR, (mix * 32767).clip(-32768, 32767).astype(np.int16))
if '--stems' in sys.argv:
    for n, a in dict(pno=pno, plk=plk, bl=bl, ld=ld, stg=stg, pad=pad * .33, bass=st(bass) * .27, kick=st(kk) * .34, dr=dr, ht=ht, cy=cy, rise=rise).items():
        a5 = [a[int(x * SR):int(y * SR)] for x, y in ((0, 5), (5, 15), (15, 22.5), (22.5, 30), (30, 37.5), (42.5, 55), (55, 58))]
        print(n.ljust(5), [round(float(20 * np.log10(np.sqrt((q ** 2).mean()) + 1e-9)), 1) for q in a5])
