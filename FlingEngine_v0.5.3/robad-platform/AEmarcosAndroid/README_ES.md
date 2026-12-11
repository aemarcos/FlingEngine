# Robad 2014 para Android · v1.9.104

Esta carpeta contiene el proyecto de la **aplicación Android nativa** de Robad 2014. La app usa pantallas Java/Android e incluye el icono oficial de Robad; **no incorpora WebView ni ejecuta el motor 3D web dentro del APK**.

## Qué incluye la aplicación nativa

- Menú principal con acceso a juegos, cuenta y configuración del servidor.
- Registro e inicio de sesión, amigos, solicitudes, grupos y chat de texto.
- Chat de voz de grupo mediante WebRTC nativo, con permiso de micrófono solicitado al tocar **Conectar**, botón para silenciar y salida de la sala. Las salas están limitadas a ocho miembros y solo pueden entrar cuentas que pertenezcan al grupo.
- Robad AI en la pantalla de Studio para proponer y escribir código Lua; **Pensar más** solicita una validación adicional limitada en el servidor.
- Administración de sesiones/dispositivos, catálogo, avatar, Shorts, progreso y funciones de cuenta que exponen las APIs del backend.
- Conserva el mismo backend y los mismos datos de cuenta/experiencias de Robad 2014. No crea una base de cuentas distinta.

## Cómo se abre un juego 3D

Cada ficha presenta el botón **JUGAR EN EL NAVEGADOR**. Android lanza un navegador externo con `ACTION_VIEW`; no hay `GameActivity`, WebView ni motor 3D web integrado en la app. Para cuentas con sesión iniciada, el servidor crea un ticket aleatorio de un solo uso que caduca a los 45 segundos. El enlace no incluye la contraseña ni el token bearer en la URL. El navegador recibe la sesión y abre `/game/{GamesID}`.

El navegador sigue usando el cliente de juego publicado `public/client-v1.9.104.js` y su renderizador C++ WebAssembly/WebGL. **No se reescribió ni se sustituyó el runtime de juego**; por eso se mantienen las físicas, Fling, movimiento, colisiones, vehículos, cámara, controles táctiles y funciones de gameplay que ya existían en ese motor. Esas funciones se ejecutan en el navegador, no en el APK nativo. Para jugar se necesita el servidor activo y un navegador compatible con WebGL/WASM.

## Chat de voz

La señalización autenticada usa Socket.IO en el namespace `/social`; el audio es WebRTC nativo. El servidor verifica que la cuenta pertenece al grupo antes de admitirla y solo reenvía señales entre participantes de la misma sala. El micrófono no se solicita hasta que el usuario pulsa **CONECTAR AL CHAT DE VOZ**. Se puede silenciar o salir en cualquier momento.

La app incorpora servidores STUN públicos para conectividad inicial, pero **no incluye un servidor TURN propio**. Algunas redes móviles, corporativas o con NAT restrictivo pueden necesitar que el administrador configure TURN y sus credenciales en el código de ICE antes de ofrecer voz fiable a través de todas las redes. No se promete conectividad universal sin esa infraestructura.

## Requisitos para compilar

- Android Studio reciente.
- JDK 17 seleccionado como Gradle JDK.
- Android SDK Platform 35 y Android Build Tools instalados desde SDK Manager.
- Internet durante la primera sincronización para descargar Gradle, Android Gradle Plugin, Socket.IO, OkHttp y WebRTC.
- Un servidor Robad 2014 **v1.9.104** con las rutas de ticket de juego y la señalización `voice:*` de esta versión.

Configuración del proyecto: AGP 8.7.3, Gradle 8.9, `compileSdk 35`, `targetSdk 35`, `minSdk 23`, Java 17, `applicationId com.aemarcos.android`, `versionCode 2001` y `versionName 1.9.104-android`.

## Compilar el APK de depuración

1. Descomprime el ZIP completo.
2. Abre Android Studio y elige **Open**.
3. Selecciona la carpeta `AEmarcosAndroid` (la que contiene `settings.gradle`).
4. En Android Studio, configura **Gradle JDK = JDK 17**.
5. Pulsa **Sync Project with Gradle Files** y espera a que descargue las dependencias.
6. Abre **Build > Build Bundle(s) / APK(s) > Build APK(s)**.
7. El APK se genera en:

   `AEmarcosAndroid/app/build/outputs/apk/debug/app-debug.apk`

También se puede compilar desde terminal.

**Linux / macOS / Termux con Android SDK instalado:**

```bash
cd AEmarcosAndroid
chmod +x gradlew
./gradlew :app:assembleDebug
```

**Windows PowerShell:**

```powershell
cd AEmarcosAndroid
.\gradlew.bat :app:assembleDebug
```

El lanzador `gradlew` incluido descarga Gradle 8.9 la primera vez. Android Studio o la terminal también descargarán las dependencias de Maven. Este ZIP contiene el proyecto fuente, **no un APK precompilado**.

## Crear un APK de publicación

En Android Studio usa **Build > Generate Signed Bundle / APK > APK** y crea o selecciona tu keystore. Conserva el keystore y sus contraseñas en un lugar privado; no los añadas al ZIP ni al repositorio. Para instalar una actualización encima de una instalación previa, conserva el mismo `applicationId` y firma con la misma clave.

## Conectar con el servidor

En la app, pulsa el engranaje y configura la dirección base, sin una barra final:

- Termux en el mismo teléfono: `http://127.0.0.1:8080`
- Otro dispositivo en la misma red: `http://IP-LOCAL-DEL-SERVIDOR:8080`
- Servidor público: usa `https://tu-dominio.example` con TLS válido.

El APK tiene permiso de red. Para uso en Internet, usa HTTPS; no publiques el puerto HTTP de desarrollo directamente.

## Alcance y comprobaciones

La app nativa no ejecuta el motor 3D, el editor 3D completo ni las físicas Fling. Los conserva disponibles al abrir la experiencia en navegador. El editor nativo cubre título, descripción y script Lua; las herramientas avanzadas de selección y colocación de bloques siguen en el Studio web.

Las pruebas estáticas verifican que no haya WebView/GameActivity, que el botón lance un navegador externo, que los endpoints de ticket/voz coincidan y que las pantallas de Robad AI/dispositivos estén enlazadas. Estas comprobaciones **no sustituyen una compilación ni una prueba en un teléfono real**. En el entorno de preparación no hay Android SDK/Gradle instalado y no se pudo descargar dependencias, por lo que `assembleDebug` no se marca como probado.


## Guía de compilación detallada

Consulta [BUILD_ANDROID.md](BUILD_ANDROID.md) para los pasos específicos de Termux, Ubuntu/Linux y Windows, validación de Android SDK Platform 35 y solución de errores comunes. Los scripts `build-termux.sh`, `build-linux.sh` y `build-windows.ps1` hacen comprobaciones previas antes de llamar a Gradle.
