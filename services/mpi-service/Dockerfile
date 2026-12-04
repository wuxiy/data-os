FROM eclipse-temurin:21-jre-alpine

# 基础 tag 只跟随 Alpine 大版本，busybox/openssl 的补丁级修复（CVE-2026-140044 / -107494 / -124709）
# 要靠 apk 拿到，不会随新的基础镜像到来；在镜像内显式升级已安装的 OS 包，基础 tag 不再决定补丁水位。
# MPI 服务以非 root 运行；wget 仅为容器健康检查保留，应用入口不使用 shell。
RUN apk upgrade --no-cache \
    && apk add --no-cache wget \
    && addgroup -S dataos \
    && adduser -S -G dataos -h /app dataos

WORKDIR /app
COPY --chown=dataos:dataos target/data-os-mpi-service-0.1.0-SNAPSHOT.jar app.jar

USER dataos
EXPOSE 8080
STOPSIGNAL SIGTERM

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/actuator/health/readiness | grep -q '"status":"UP"' || exit 1

ENTRYPOINT ["java", "-XX:MaxRAMPercentage=70", "-Djava.security.egd=file:/dev/./urandom", "-jar", "/app/app.jar"]
