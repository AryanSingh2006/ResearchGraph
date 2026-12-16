# Build from the repo root: the jar also packages the files in samples/
FROM eclipse-temurin:21-jdk AS build
WORKDIR /src

# dependencies first, so this layer is reused until pom.xml changes
COPY backend/mvnw backend/pom.xml backend/
COPY backend/.mvn backend/.mvn
RUN sed -i 's/\r$//' backend/mvnw && chmod +x backend/mvnw \
    && backend/mvnw -B -f backend/pom.xml dependency:go-offline

COPY samples samples
COPY backend/src backend/src
# tests need a Docker daemon and already run in CI
RUN backend/mvnw -B -f backend/pom.xml package -Dmaven.test.skip=true

FROM eclipse-temurin:21-jre
WORKDIR /app
RUN useradd --system --uid 10001 app
COPY --from=build /src/backend/target/*.jar app.jar
USER app
EXPOSE 8080

# the JVM sizes its heap from the container memory limit
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=70"

HEALTHCHECK --interval=10s --timeout=5s --retries=5 --start-period=90s \
    CMD curl -fsS http://localhost:8080/actuator/health || exit 1

ENTRYPOINT ["java", "-jar", "app.jar"]
