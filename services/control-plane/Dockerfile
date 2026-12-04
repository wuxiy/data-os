FROM eclipse-temurin:21-jre-alpine

# The base tag only tracks Alpine releases, so patch-level busybox/openssl fixes
# (CVE-2026-140044, -107494, -124709) arrive through apk rather than through a new
# base image. Upgrade the installed OS packages explicitly so the base tag no
# longer decides the patch level; CI fails the image on fixable HIGH/CRITICAL CVEs.
# The control plane never needs to run as root.  wget is kept in the image only
# for the Docker health check; no shell is used by the application entrypoint.
RUN apk upgrade --no-cache \
    && apk add --no-cache wget \
    && addgroup -S dataos \
    && adduser -S -G dataos -h /app dataos

WORKDIR /app
COPY --chown=dataos:dataos target/data-os-control-plane-0.1.0-SNAPSHOT.jar app.jar

USER dataos
EXPOSE 8080
STOPSIGNAL SIGTERM

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/actuator/health/readiness | grep -q '"status":"UP"' || exit 1

ENTRYPOINT ["java", "-XX:MaxRAMPercentage=70", "-Djava.security.egd=file:/dev/./urandom", "-jar", "/app/app.jar"]
