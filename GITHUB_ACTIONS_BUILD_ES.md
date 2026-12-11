# Compilar la APK con GitHub Actions

El workflow `.github/workflows/android-build.yml` compila la aplicación Android y la biblioteca C++ nativa al hacer `push` a `main`, o al iniciarlo manualmente desde la pestaña **Actions**.

Usa Java 17, Android SDK 34, NDK `28.2.13676358` y CMake `3.22.1`, de acuerdo con `app/build.gradle` y `app/src/main/cpp/CMakeLists.txt`.

Cuando el trabajo termine correctamente, abre la ejecución en **Actions** y descarga el artefacto `FlingEngine-v0.5.1-debug-apk`. Contiene la APK de depuración firmada para pruebas.

La compilación ocurre en los servidores de GitHub Actions. Este workflow no genera un APK dentro de Termux ni publica automáticamente una versión en Google Play.
