# OpenStreetMapのデータから峠と林道を抜き出すための osmium (Debian公式パッケージ)
FROM debian:stable-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends osmium-tool \
 && rm -rf /var/lib/apt/lists/*
