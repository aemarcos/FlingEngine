# Compilar Robad 2014 para Android

Este proyecto genera una app Android nativa (Java). No usa `WebView` ni ejecuta el renderer dentro del APK. El botón **JUGAR EN EL NAVEGADOR** abre el cliente 3D web en un navegador externo; allí continúan el Fling, las físicas, los controles táctiles y las funciones del juego.

## Requisitos exactos

- JDK 17 o posterior (JDK 21 también sirve).
- Android SDK Platform 35: debe existir `platforms/android-35/android.jar`.
- Android SDK Build-Tools 35.0.0 o posterior.
- Internet durante la primera compilación para descargar Gradle 8.9 y las dependencias Maven (Socket.IO, OkHttp y WebRTC).
- La carpeta del proyecto completa, con `settings.gradle` y `gradlew`.

## Termux (Android)

1. Extrae el ZIP en el directorio privado de Termux, por ejemplo `~/Robad_2014`. No compiles desde `/storage/emulated/0/Download`: el almacenamiento compartido puede impedir ejecutar scripts y provocar errores de permisos.
2. Configura el SDK. Si ya lo tienes en `~/android-sdk`, ejecuta:

   ```bash
   export ANDROID_HOME="$HOME/android-sdk"
   export ANDROID_SDK_ROOT="$ANDROID_HOME"
   ```

3. Comprueba que el SDK Platform 35 está instalado:

   ```bash
   test -f "$ANDROID_SDK_ROOT/platforms/android-35/android.jar" && echo "SDK 35 OK"
   ```

4. Si falta, instálalo desde Android SDK Manager (Android Studio > SDK Manager) o con `sdkmanager` si ya tienes las Command-line Tools:

   ```bash
   sdkmanager --sdk_root="$ANDROID_SDK_ROOT" "platforms;android-35" "build-tools;35.0.0" "platform-tools"
   yes | sdkmanager --sdk_root="$ANDROID_SDK_ROOT" --licenses
   ```

5. Desde la carpeta `AEmarcosAndroid`, compila:

   ```bash
   bash build-termux.sh
   ```

El script verifica el JDK y `android.jar`, genera `local.properties` para ese teléfono y ejecuta `:app:assembleDebug`. Si Gradle no puede descargar 8.9 o Maven, comprueba la conexión DNS y vuelve a ejecutar; no borres las carpetas de datos del proyecto.

## Ubuntu / Linux

Instala JDK 17+, Android SDK Platform 35 y Build-Tools. Define `ANDROID_HOME` o `ANDROID_SDK_ROOT`, abre `AEmarcosAndroid` y ejecuta:

```bash
bash build-linux.sh
```

También puedes usar directamente `./gradlew --no-daemon :app:assembleDebug` después de configurar `local.properties`.

## Windows 10/11

1. Instala JDK 17+ y Android Studio.
2. En Android Studio > SDK Manager, instala **Android SDK Platform 35** y **Android SDK Build-Tools 35.0.0**.
3. Abre PowerShell en la carpeta `AEmarcosAndroid` y ejecuta:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\build-windows.ps1
```

## Resultado

APK de depuración:

`app/build/outputs/apk/debug/app-debug.apk`

En Android Studio también puedes usar **Build > Build Bundle(s) / APK(s) > Build APK(s)**.

## Conectar y probar

- Inicia el backend Robad 2014 v1.9.104 en Termux/Ubuntu/Windows.
- Abre Robad 2014 y pulsa el engranaje para configurar el servidor.
- Si el servidor está en el mismo teléfono, usa `http://127.0.0.1:8080`.
- Inicia sesión, abre Juegos y pulsa **JUGAR EN EL NAVEGADOR**.
- Para voz, entra a un grupo y pulsa **ENTRAR A VOZ**. Acepta el permiso de micrófono. Algunas redes requieren TURN; esta versión usa STUN público si el administrador no configura un TURN propio.

## Alcance de las pruebas

Los tests Node del proyecto comprueban contratos del backend, la app, el traspaso al navegador, Fling, Studio y seguridad. No sustituyen compilar el APK ni probar audio y gráficos en un teléfono real. Si `assembleDebug` falla, conserva el primer bloque `* What went wrong*` y las primeras líneas `Caused by`; los errores posteriores pueden ser consecuencias del primero.
