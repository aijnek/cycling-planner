# BRouter (https://github.com/abrensch/brouter) の経路計算サーバー。地図データとプロファイルは起動時にマウントする
FROM busybox:1.37 AS fetch
ADD --checksum=sha256:023fec3ba997758e8cd7ab9e1bae52e962af3f00b57683e3de86b84ffad01532 \
    https://github.com/abrensch/brouter/releases/download/v1.7.10/brouter-1.7.10.zip /brouter.zip
RUN unzip -q /brouter.zip -d / && mv /brouter-1.7.10 /brouter

FROM eclipse-temurin:21-jre
COPY --from=fetch /brouter/brouter-1.7.10-all.jar /brouter/brouter.jar
COPY --from=fetch /brouter/profiles2 /brouter/profiles2
RUN mkdir /brouter/customprofiles
USER nobody
EXPOSE 17777
# 引数: 地図データ, プロファイル, アップロード用プロファイル, ポート, 同時計算数
CMD ["java", "-Xmx1g", "-DmaxRunningTime=300", "-cp", "/brouter/brouter.jar", "btools.server.RouteServer", \
     "/brouter/segments4", "/brouter/profiles2", "/brouter/customprofiles", "17777", "4"]
