# 基础镜像，可以先执行 docker pull openjdk:17-jdk-slim
FROM registry.cn-hangzhou.aliyuncs.com/xfg-studio/openjdk:17-jdk-slim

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
