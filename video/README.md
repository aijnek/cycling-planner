# 紹介動画（1分）の台本

1920×1080、60fps、60秒。画面の操作はすべてスクリプトで行うので、アプリの見た目が変わったら同じ手順で撮り直せる。

## 構成

| 時刻 | 画面 | テロップ |
| --- | --- | --- |
| 0〜5秒 | 渋峠の3D映像 | 峠を1つ入れて / トンネルは避けて / 経由地2を外して → 言葉で直せる自転車のルートプランナー |
| 5〜10秒 | 松本から上諏訪へ、スタートとゴールをクリックで置く | スタートとゴールを置くだけ → 車の少ない道を選び、トンネルも避ける |
| 10〜20秒 | AIに「峠を越えてビーナスラインを走りたい。獲得標高は1,500mくらいで」と頼む | AIに言葉で頼む → 峠を選んでルートを組み直す → 走る前の注意点も教えてくれる |
| 20〜27.5秒 | 同じルートで勾配の色分けと上り区間の一覧を見せ、区間を選んで地図を寄せる。航空写真と立体表示に切り替える | 上りの区間と勾配が色で分かる → 立体表示で地形ごと確かめる |
| 27.5〜35秒 | スタートだけを置いて周回ルートを作り、候補を切り替えて1本に決める | スタートと距離の目安だけで → 周回ルートの候補が出る |
| 35〜42.5秒 | 「開く」から渋峠のGPXを取り込み、志賀高原の手前を山田牧場の方へドラッグする | もらったGPXを取り込んで → 変えたい所だけ計算し直す |
| 42.5〜52.5秒 | 「3D試走」から峠道の3D映像 | 走る前に景色と起伏を3Dで確かめる → 山や峠の名前といまの位置も分かる |
| 52.5〜55秒 | 「書き出し」を押し、GPXのまま書き出す | GPXやFITで書き出してサイコンで走る |
| 55〜60秒 | 3D映像の上にアプリ名と出典 | Cycling Route Planner |

「開く」の画面にはマイルートの一覧が、「書き出し」の画面には「マイルートに追加」が映る。補給地点の印は地図に出たままにする。

## 撮り直す手順

macOS、Google Chrome、Node.js、ffmpeg、Python 3、MuseScore 4（楽器の音）を使う。アプリは `http://localhost:5190` で動かしておく。別の場所なら `APP_ORIGIN` で指定する。

```bash
cd video && npm install
```

### 1. 操作を収録する

```bash
node cap/s2s3.mjs
```
```bash
node cap/s4.mjs
```
```bash
for a in "f1 23.0 5.4 400 hide" "f5a 17.3 4.6 400" "f5b 20.3 4.0 400" "f5c 25.6 4.0 400" "f6 18.6 5.4 200 hide"; do node cap/fly.mjs ${=a}; done
```

- `frames/<名前>/` に1コマずつ画像が入り、`meta.json` にカーソルの位置、操作した時刻、線や数値の位置が入る。全部で約6GB、1時間ほどかかる
- ページの時計を止めて1コマずつ進めるので、Macの速さに関係なく60fpsになる
- `FAST=6 node cap/s4.mjs` のように付けると、コマを間引いて動きだけ確かめられる。`frames/` の同じ場所に上書きする
- 3D映像は `data/flyroute.json` のルートを使う。`s4.mjs` が書き出すので、先に `s4.mjs` を動かす

AIの応答は、一度だけ実際に頼んで記録した `data/ai2.json` を再生している。実際は19秒かかった応答の待ち時間だけを縮め、内容と順番は変えていない。頼み直すときは次のとおり。APIの料金がかかる。

```bash
node cap/ai.mjs data/ai2.json "峠を越えてビーナスラインを走りたい。獲得標高は1,500mくらいで"
```

### 2. 音楽を作る

```bash
python3 -m venv .venv && .venv/bin/pip install numpy scipy tinysoundfont pyloudnorm && .venv/bin/python audio/music.py
```

96BPM、24小節でちょうど60秒。クリックなどの効果音の時刻は `audio/events.json` に書く。曲は `music.py` で組み立てた自作のもので、楽器の音は MuseScore の MS Basic（MITライセンス）を使う。

### 3. 編集して書き出す

```bash
cp frames/s2s3/meta.json src/meta/s2s3.json && cp frames/s4/meta.json src/meta/s4.json
```
```bash
node serve.mjs
```

`serve.mjs` は動かしたまま、別の端末で書き出す。

```bash
npx remotion render src/index.ts movie out/picture.mp4 --codec=h264 --crf=14 --color-space=bt709 --browser-executable="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
```
```bash
ffmpeg -i out/picture.mp4 -i audio/mix.wav -map 0:v -map 1:a -c:v libx264 -preset slower -crf 19 -c:a aac -b:a 256k -t 60 -movflags +faststart out/movie.mp4
```

- テロップ、ズーム、強調の時刻は `src/Movie.tsx` に書いてある。アプリの動く速さが変わったら `meta.json` の `marks` に合わせて直す
- `node render-stills.mjs 24 39.5` で、その秒の静止画だけを `out/` に書き出せる

## 守ること

- テロップの読点は減らし、短い句の後には打たない
- 文字は Noto Sans JP、文字と部品の色はアプリの KAN（`kan.css`）に合わせる。地図の上の色（ルートの紫など）はアプリの地図と同じにする
- 「保存」という言葉は使わない。ファイルに出すことは「書き出し」と書く
- 地図と写真の出典を消さない。地理院の写真は、縮小した範囲にLandsatの画像が入るので、最後の画面にその出典も入れている
- 自宅付近の地点、APIキー、まだない機能を映さない
