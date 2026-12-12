# Cycling Route Planner

スタート・経由地・ゴールを置くと、車通りが少なくトンネルを避けた自転車向けのルートを地図に表示するプロトタイプです。ルートはドラッグで修正でき、AI（Claude）への依頼でも調整できます。

## できること

- 地図のクリックか場所の検索で地点や通行禁止（半径50m）を置き、ルートを自動計算する
- マーカーやルートの線をドラッグして修正する（元に戻すは ⌘Z / Ctrl+Z、やり直すは ⇧⌘Z / Ctrl+Shift+Z）。ルートの線をドラッグすると、つかんだ場所も通行禁止になり、元の道に戻らない経路を選ぶ
- 「獲得標高を1,500mくらいに」「近くの峠を経由して」「経由地2を外して」のようにAIへ依頼する
- 「逆順」でスタートとゴールを入れ替え、逆向きのルートにする。取り込んだ線は逆向きにたどり、一方通行を逆走する所だけを計算し直す
- 標高プロファイルと地図を連動して確認する
- ルートの線に出る矢印で進行方向を確認する。同じ道を往復する区間では、行きと帰りの矢印が線の左右に分かれる
- サイドパネルの幅と標高プロファイルの高さ（狭い画面では地図の高さ）を、境目のドラッグか矢印キーで変える。寸法はブラウザに保存され、境目のダブルクリックで初期値に戻る
- GPXファイルを取り込んで修正する。取り込んだ線形は保たれ、ドラッグやAIへの依頼で変えた場所の前後だけを計算し直す。取り込んだままの区間のトンネル・未舗装・幹線道路は、線を地図の道路に照合して集計する
- 「ベースとして保存」で、いまのルートをGPXとして取り込んだのと同じ状態にする。以後の変更は動かした場所の前後だけに収まる。置いてあった通行禁止は消える
- 地点の一覧で名前を変更する。経由地の位置と地点の名前はGPXに保存され、取り込み直すと元に戻る
- ルート名を付ける。ルート名はGPXの中とファイル名に入り、GPXを取り込むと元のルート名が入る
- GPXで保存し、Garmin Connectに取り込む。ルート名は保存するときに聞く
- 地図右上の「3Dで見る」で、3D地形と航空写真の上をルートに沿って進む映像（3D走行イメージ）を新しいタブで見る。この先3kmのルートから700m以内にある地名、山、川、駅、ダム、道の駅などの名前を出す。速さ、視点の高さ、起伏の強調を変えられ、標高プロファイルをクリックするとその位置へ移る。`/flyover?wp=緯度,経度;緯度,経度` のように地点を並べたURLでも開ける

歩道・登山道・階段は通りません。交通量の少ない道の優先とトンネル回避は既定で有効で、AIへの依頼で変えられます。

## 必要なもの

- Node.js 22以上
- Docker
- AnthropicのAPIキー

## セットアップ

```bash
npm install
```

`.env` を作り、APIキーを書きます。

```
ANTHROPIC_API_KEY=...
```

AIのモデルは既定で `claude-sonnet-5-5` です。変える場合は `.env` に `CLAUDE_MODEL=...` を足します。

経路計算用の地図データ（日本全域、約350MB）を取得し、BRouterを起動します。

```bash
./brouter/download-segments.sh
```

```bash
docker compose up -d
```

峠と林道の一覧を作ります。日本全体のOpenStreetMapデータ（約2.4GB）をダウンロードするので時間がかかります。省略しても動きますが、AIが峠・林道の検索を使えません。

```bash
./features/build.sh
```

サーバーを起動して http://localhost:5173 を開きます。ポートは環境変数 `PORT` で変えられます。

```bash
npm start
```

## 構成

| ファイル | 役割 |
|---|---|
| `index.html` | 画面（Leaflet） |
| `flyover.html`, `flyover/` | 3D走行イメージの画面（MapLibre GL JS）と、ルートがないときに出すサンプル（林道鋸山線） |
| `server.js` | APIサーバー。経路計算の中継、場所の検索、Claudeとのやり取り |
| `profile.brf` | BRouterの経路プロファイル。編集後は `docker compose restart` |
| `compose.yaml`, `brouter/` | BRouterのコンテナと地図データの取得 |
| `features/` | 峠・林道の一覧（`features.json`）の生成 |
| `docs/aws-hosting.md` | AWSで動かす際の検討事項 |

地図データと一覧は、同じスクリプトを再実行すると更新分だけ取り直します。

## 利用しているデータとソフトウェア

- 地図と経路のデータ: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors（ODbL）
- 経路計算: [BRouter](https://github.com/abrensch/brouter)。`profile.brf` は同梱の `trekking.brf` を元にしています
- 航空写真、標高タイル、住所検索: 国土地理院
- 3D走行イメージの表示: [MapLibre GL JS](https://maplibre.org/)、[PMTiles](https://github.com/protomaps/PMTiles)
- 3D走行イメージの地名: 国土地理院最適化ベクトルタイル
- 場所の検索: Nominatim
- OpenStreetMapの抽出データ: [Geofabrik](https://download.geofabrik.de/)

OpenStreetMapのタイルとNominatimの公開サーバーは個人での試用を前提にしています。公開サービスとして動かす場合の変更点は `docs/aws-hosting.md` を参照してください。

## ライセンス

MIT
