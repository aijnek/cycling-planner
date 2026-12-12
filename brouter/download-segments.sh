#!/bin/sh
# 日本を含むBRouterの地図データ(5度四方のファイル)を brouter/segments4 に取得する。
# 再実行すると、brouter.de側で更新されたファイルだけを取り直す。
set -eu
cd "$(dirname "$0")"
mkdir -p segments4
for t in E120_N20 E125_N20 E125_N25 E125_N30 E130_N25 E130_N30 E130_N35 E135_N30 \
         E135_N35 E135_N40 E140_N25 E140_N30 E140_N35 E140_N40 E140_N45 E145_N40; do
  f=segments4/$t.rd5
  if [ -f "$f" ]; then set -- -z "$f"; else set --; fi
  echo "$t"
  curl -fsSL --retry 3 "$@" -o "$f.part" "https://brouter.de/brouter/segments4/$t.rd5"
  # 更新がなければ(304)何も書かれない。書き終えてから置き換えるので、稼働中のBRouterが途中のファイルを読むことはない
  if [ -s "$f.part" ]; then mv "$f.part" "$f"; else rm -f "$f.part"; fi
done
