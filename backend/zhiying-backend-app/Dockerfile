# Java 17 的维护版本包含现代容器 cgroup 支持修复。
FROM eclipse-temurin:17-jdk-jammy

# 作者
MAINTAINER xiaofuge

# 配置
ENV PARAMS=""

# 时区
ENV TZ=Asia/Shanghai
RUN ln -snf /usr/share/zoneinfo/$TZ /etc/localtime && echo $TZ > /etc/timezone

# 添加应用
ADD target/zhiying-backend-app.jar /zhiying-backend-app.jar

ENTRYPOINT ["sh","-c","java -jar $JAVA_OPTS /zhiying-backend-app.jar $PARAMS"]
