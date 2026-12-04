# Java 25 LTS JRE（Temurin on Ubuntu Noble），支持虚拟线程与紧凑对象头（JEP 519）。
FROM eclipse-temurin:25-jre-noble

# 配置（调用方可通过环境变量覆盖 JAVA_OPTS / PARAMS）
ENV JAVA_OPTS="-XX:MaxRAMPercentage=75.0 -XX:+UseCompactObjectHeaders"
ENV PARAMS=""

# 时区
ENV TZ=Asia/Shanghai
RUN ln -snf /usr/share/zoneinfo/$TZ /etc/localtime && echo $TZ > /etc/timezone

# 添加应用
ADD target/zhiying-backend-app.jar /zhiying-backend-app.jar

ENTRYPOINT ["sh","-c","exec java $JAVA_OPTS -jar /zhiying-backend-app.jar $PARAMS"]
