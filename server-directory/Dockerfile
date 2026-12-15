FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /build
COPY pom.xml .
COPY src ./src
RUN mvn -B -DskipTests package

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /build/target/directory-jar-with-dependencies.jar /app/directory.jar
ENV PORT=10000
EXPOSE 10000
CMD ["java", "-jar", "/app/directory.jar"]
