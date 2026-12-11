# FlingEngine

Motor 3D propio en C++ para un juego multijugador Android, con cuentas contra
un servidor corriendo en Termux y física "Fling": el personaje no tiene
articulaciones; cuando choca con un bloque marcado como colisión loca, todo
su cuerpo se vuelve un solo objeto rígido que sale disparado girando, queda
**tieso 3 segundos**, se levanta y vuelve a sus animaciones normales.

## Que esta probado de verdad (no solo "deberia compilar")

Todo lo que no depende de Android (fisica, animacion, protocolo de red,
servidor) es C++ portable puro. Se compilo y se corrio en este mismo entorno:

- `tests/test_fling.cpp`: simula un personaje caminando contra el bloque de
  Fling y verifica que pasa Normal -> Flinging (3.000s exactos) -> GettingUp
  -> Normal. En el camino aparecio y se arreglo un bug real de energia
  infinita (el cuerpo rebotaba contra su propio bloque de lanzamiento).
- `server/main.cpp`: se compilo, se corrio, y se le mando registro, login,
  pedido de lista de juegos y un login con contraseña incorrecta — las
  cuatro respuestas fueron correctas.
- `network/NetClient.cpp`: compila limpio con sockets POSIX (los mismos que
  expone el NDK de Android).

Lo que SI necesita Android Studio/NDK para compilar (este entorno no tiene
el SDK/NDK de Android ni acceso de red para bajarlo, asi que no se pudo
compilar ni correr aca):

- `engine/Renderer.cpp`, `Shader.cpp`, `Mesh.cpp` (EGL + OpenGL ES 3).
- `main.cpp` (entry point nativo, android_native_app_glue).
- `network/JNIBridge.cpp`.
- `MainActivity.java` / `NetBridge.java`.

Revisá esos a mano o pedile a Android Studio que los compile antes de
confiar en ellos al 100%; la logica (fisica, red, protocolo) ya esta
validada, lo que falta validar es la capa especifica de Android/OpenGL.

## Cambios de la versión 0.2.0

- Pantalla de inicio rediseñada con recursos gráficos PNG integrados en `res/drawable-nodpi/`.
- Botones de conexión/reintento, registro, inicio de sesión, juegos, avatar, perfil y ajustes.
- Host y puerto configurables y guardados localmente; predeterminado `127.0.0.1:7777` para servidor en el mismo teléfono.
- Registro exitoso inicia sesión automáticamente y devuelve el nombre de usuario.
- Puente JNI protegido con mutex para evitar carreras entre conexión, botones y lectura de eventos.
- El cliente TCP une siempre su hilo lector al desconectarse, incluso si el servidor cerró la conexión.
- Controles táctiles visibles dentro del juego: joystick inferior izquierdo y salto inferior derecho.
- El joystick conserva el movimiento mientras el dedo permanece apoyado; salto con botón dedicado.
- Script `server/start-server-termux.sh` para compilar e iniciar el servidor en Termux.

## Arquitectura

```
MainActivity (Java, pantalla de login + lista de juegos)
    |  usa NetBridge.java -> JNIBridge.cpp -> NetClient (C++)
    v
android.app.NativeActivity (al tocar "Jugar")
    |  carga la misma libreria flingengine.so
    v
main.cpp (android_main)
    |-- PhysicsWorld      bloques del nivel, incluido el bloque "Fling"
    |-- Character         RigidBody (sin huesos) + AnimationController
    |-- FlingSystem        detecta el choque loco, lanza el impulso,
    |                       dispara el estado "tieso" por 3s
    |-- Renderer (EGL/GLES3)  dibuja bloques + personaje cada frame
    `-- NetClient           posiciones + eventos de Fling al servidor
```

El servidor (`server/`) corre aparte, en tu telefono/PC con Termux, y no
depende de nada de Android: cuentas, lista de juegos publicados y relay de
posiciones entre jugadores conectados.

## Cómo compilar la app (Android Studio)

1. Abrí la carpeta `FlingEngine/` como proyecto en Android Studio.
2. Dejá que te instale el NDK y CMake cuando te lo pida (Tools > SDK Manager
   > SDK Tools > NDK + CMake, si no te lo ofrece solo).
3. Build > Make Project. El NDK compila todo lo de `app/src/main/cpp/` via
   `CMakeLists.txt`.
4. Corré en un dispositivo o emulador con `abi arm64-v8a` o `x86_64`
   (son los únicos habilitados en `build.gradle`; agregá `armeabi-v7a` ahí
   si necesitás dispositivos mas viejos).

## Cómo levantar el servidor en Termux

Desde la carpeta `server/` ejecutá:

```bash
pkg install clang -y
bash start-server-termux.sh 7777
```

El script compila el servidor y lo inicia escuchando en `0.0.0.0:7777`. Dejá Termux abierto mientras juegas. Si la APK se ejecuta en el mismo teléfono, usa `127.0.0.1`; si se conecta desde otro dispositivo de la misma red, configura la IP LAN del teléfono que ejecuta Termux en Ajustes.

Fijate la IP de tu telefono (`ifconfig` o `ip addr` en Termux) y poné esa IP
en `SERVER_HOST` dentro de `MainActivity.java` antes de compilar la app (o
mejor: cambiala para que se pueda escribir desde la pantalla de login en vez
de estar fija en el codigo).

Las cuentas se guardan en `server/accounts.txt` con un hash simple — **no es
seguro para internet real**, es apenas mejor que texto plano. Si esto va a
estar expuesto fuera de tu red local, cambiá `Accounts.h` para usar una
libreria de verdad (libsodium/Argon2) antes de confiar contraseñas reales.

## Cómo editar la lista de juegos publicados

Está en `server/GameList.h`, función `publishedGames()`. Agregá/editá
entradas ahí; la app la pide automáticamente al iniciar sesión.

## Próximos pasos obvios (no hechos todavía)

- La malla del personaje es una caja de prueba; falta un modelo real con
  texturas.
- El input táctil en `main.cpp` es un stub (mitad izquierda de pantalla =
  caminar); falta un joystick virtual de verdad.
- `PositionBroadcast` llega al cliente pero todavía no dibuja a los otros
  jugadores (hay un TODO marcado en `main.cpp`).
- Sin reconexión automática si se corta la red.
