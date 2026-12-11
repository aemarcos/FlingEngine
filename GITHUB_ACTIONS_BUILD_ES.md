# Compilar la APK con GitHub Actions

El workflow `.github/workflows/android-build.yml` compila la aplicación Android y la biblioteca C++ nativa al hacer `push` a `main`, o al iniciarlo manualmente desde la pestaña **Actions**. Para preparar el proyecto y configurar la firma permanente, ejecuta `bash publish-build-termux.sh` desde Termux; el script genera una clave local protegida y guarda sus datos como GitHub Secrets sin imprimir las contraseñas.

Usa Java 17, Android SDK 34, NDK `28.2.13676358` y CMake `3.22.1`, de acuerdo con `app/build.gradle` y `app/src/main/cpp/CMakeLists.txt`.

Cuando el trabajo termine correctamente, abre la ejecución en **Actions** y descarga el artefacto `FlingEngine-v0.5.3-debug-apk`. Contiene la APK de depuración firmada para pruebas.

La compilación ocurre en los servidores de GitHub Actions. La misma firma se reutiliza en compilaciones futuras para que Android permita actualizar la app sin desinstalarla y borrar sus preferencias o la clave de sesión. La APK 0.5.2 anterior usaba una firma de depuración efímera de GitHub; puede ser necesario instalar la 0.5.3 una vez desde cero. Este workflow no genera un APK dentro de Termux ni publica automáticamente una versión en Google Play.
