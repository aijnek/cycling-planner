#!/bin/sh
# 峠と名前付き林道、ルート沿いに表示する補給・休憩地点の一覧 (features.json) を作る。
# Geofabrikが配布する日本全体のOpenStreetMapデータ (約2.4GB) をダウンロードし、Docker上のosmiumで抽出する。
# 再実行すると、配布元で更新されていた場合だけダウンロードし直す。
set -eu
cd "$(dirname "$0")"
f=japan-latest.osm.pbf
if [ -f "$f" ]; then set -- -z "$f"; else set --; fi
curl -fL --retry 3 "$@" -o "$f.part" https://download.geofabrik.de/asia/japan-latest.osm.pbf
# 更新がなければ(304)何も書かれない
if [ -s "$f.part" ]; then mv "$f.part" "$f"; else rm -f "$f.part"; fi

docker build -q -t cycling-planner-osmium .
# 1回目で道路の種別と峠を絞り、2回目で名前のある道だけを残す (tags-filterの条件はORなので2段に分ける)
docker run --rm -v "$PWD:/data" -w /data cycling-planner-osmium sh -euc '
  osmium tags-filter "$0" w/highway=track,unclassified,tertiary,service,residential n/mountain_pass=yes n/natural=saddle -o step1.osm.pbf --overwrite
  osmium tags-filter step1.osm.pbf w/name n/mountain_pass=yes n/natural=saddle -o step2.osm.pbf --overwrite
  osmium export step2.osm.pbf --geometry-types=point,linestring -f geojsonseq -x print_record_separator=false -o features.geojsonseq --overwrite
  # 補給・休憩地点 (コンビニ、道の駅、水場、トイレ、駅)。建物の形で描かれたものもあるので面も書き出す
  osmium tags-filter "$0" nwr/shop=convenience nwr/amenity=drinking_water,toilets n/railway=station,halt "nwr/name=道の駅*" -o pois.osm.pbf --overwrite
  osmium export pois.osm.pbf --geometry-types=point,polygon -f geojsonseq -x print_record_separator=false -o pois.geojsonseq --overwrite
  rm step1.osm.pbf step2.osm.pbf pois.osm.pbf' "$f"
node build.js
