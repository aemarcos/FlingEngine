# FlingEngine 0.4.0

Motor 3D propio en C++ para Android, con avatar clásico articulado por piezas
(R6), cámara de tercera persona orbital, controles táctiles, mundo de bloques,
clientes remotos visibles y servidor TCP para Termux. El personaje tiene cabeza amarilla cilíndrica con la cara 2D PNG generada,
torso azul, brazos amarillos y piernas verdes. Durante Fling, todas las piezas
siguen un único marco rígido de físicas C++ para que el avatar entero salga
disparado girando, quede tieso 3 segundos, se levante y recupere el control.

## Que esta probado de verdad (no solo "deberia compilar")

Todo lo que no depende de Android (fisica, animacion, protocolo de red,
servidor) es C++ portable puro. Se compilo y se corrio en este mismo entorno:

- `tests/test_fling.cpp`: simula el ciclo Normal -> Flinging (3.000s) ->
  GettingUp -> Normal.
- `tests/test_character.cpp`: verifica movimiento acelerado, giro hacia la
  dirección de avance, balanceo de piernas, frenado, salto, interpolación de
  avatares remotos, colisión de cápsula y reinicio del personaje.
- `server/main.cpp`: compila en C++17 con warnings y pthread.
- `engine/Renderer.cpp`, `Shader.cpp`, `Mesh.cpp`, `main.cpp` y `network/JNIBridge.cpp`: pasaron una
  comprobación de sintaxis C++ contra stubs de las APIs EGL/GLES/Android. Esto
  no sustituye la compilación final con el NDK ni una prueba visual en teléfono.

Este entorno no contiene Android SDK/NDK, por lo que **no se generó ni probó
una APK 0.4.0 aquí**. El workflow de GitHub Actions debe realizar esa
compilación real. Las pruebas portables sí se compilaron y ejecutaron aquí.

## Cambios de la versión 0.4.0

- Avatar 3D clásico R6 por seis piezas: cabeza cilíndrica amarilla, cara PNG 2D con transparencia, torso, brazos y piernas separados; paleta clásica amarillo/azul/verde.
- Animación procedural de caminar con balanceo R6 más marcado, reposo, salto y recuperación. El balanceo corporal se aplica al marco común, así que cabeza, torso y extremidades no se separan ni se desplazan por su cuenta.
- Transición de entrada al juego con tarjeta animada de conexión y confirmación de entrada.
- Chat dentro de la partida: botón táctil, cuadro de escritura Android y retransmisión TCP de mensajes a todos los jugadores autenticados (máximo 240 bytes por mensaje).
- Mallas de caja, esfera UV y cilindro para el avatar y el escenario; la cabeza usa el cilindro real y la cara PNG 2D.
- Iluminación direccional, ambiente hemisférico, reflejo especular y niebla de distancia en OpenGL ES 3 para dar profundidad al mundo sin texturas pesadas.
- Fling calculado por el motor de físicas C++: activa con choque contra bloques normales a una velocidad normal de impacto de 8.5 unidades del motor/s o más, con velocidad libre de 14 unidades del motor/s o más, y conserva el bloque especial de Fling con umbral menor. Se usa barrido de cápsula para reducir el paso a través de paredes finas.
- Cámara de tercera persona con órbita por arrastre en la zona superior derecha; el movimiento del joystick es relativo a la cámara.
- Mundo de prueba ampliado con plataformas, pasos de obby, bloque Fling, césped y árboles decorativos.
- Colores de bloques configurables y colisiones desactivables para decoración.
- Colisión de cápsula vertical contra AABB para la locomoción normal; se protege GettingUp de reactivar Fling inmediatamente.
- Retransmisión de posiciones a 15 Hz y renderizado/interpolación de avatares remotos.
- El socket TCP nuevo de NativeActivity vuelve a iniciar sesión antes de enviar posiciones; el evento Fling remoto activa giro visual.
- HUD dentro del juego: joystick, salto, arrastre para orbitar cámara y botón de reinicio.
- Botones de menú, registro, login, selección de juegos, perfil, avatar y ajustes siguen en `MainActivity`.
- Se mantienen los recursos gráficos PNG del menú en `res/drawable-nodpi/` y el servidor de Termux en el puerto 7777.

## Arquitectura

```
MainActivity (Java, pantalla de login + lista de juegos)
    |  usa NetBridge.java -> JNIBridge.cpp -> NetClient (C++)
    v
GameNativeActivity (subclase de NativeActivity, al tocar "Jugar")
    |  contiene la transición de entrada y el panel de chat
    |  carga la misma libreria flingengine.so
    v
main.cpp (android_main)
    |-- PhysicsWorld      bloques del nivel, incluido el bloque "Fling"
    |-- Character         avatar R6 de seis piezas + locomoción procedural
    |-- FlingSystem        detecta colisión loca, impulsa y fija el marco rígido
    |-- Camera             tercera persona orbital y movimiento relativo
    |-- Renderer (EGL/GLES3)  dibuja mundo, avatar local y avatares remotos
    `-- NetClient           autentica el socket del juego, posiciones, Fling y chat
```

El servidor (`server/`) corre aparte, en tu telefono/PC con Termux, y no
depende de nada de Android: cuentas, lista de juegos publicados y relay de
posiciones y chat entre jugadores conectados.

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

Si el juego corre en el mismo teléfono, deja `127.0.0.1`. Para conectarte
desde otro teléfono de la misma Wi-Fi, introduce la IP LAN del dispositivo
que ejecuta Termux en el campo Host de la pantalla inicial; el puerto es 7777.

Las cuentas se guardan en `server/accounts.txt` con un hash simple — **no es
seguro para internet real**, es apenas mejor que texto plano. El ZIP fuente
0.4.0 no incluye ese archivo de datos: el proyecto original tenía seis cuentas
guardadas, y debes copiar `server/accounts.txt` desde tu respaldo anterior al
`server/` de esta versión si necesitas conservarlas. No publiques ese archivo
en un repositorio: el hash actual no es resistente a ataques de diccionario.
Para exponer el servidor fuera de tu red local, sustituye `Accounts.h` por una
implementación con Argon2id/libsodium antes de usar contraseñas importantes.

## Cómo editar la lista de juegos publicados

Está en `server/GameList.h`, función `publishedGames()`. Agregá/editá
entradas ahí; la app la pide automáticamente al iniciar sesión.

## Pruebas C++ portables

Desde la raíz del proyecto, compila y ejecuta:

```bash
g++ -std=c++17 -Wall -Wextra -Wpedantic tests/test_fling.cpp -o /tmp/test_fling
/tmp/test_fling
g++ -std=c++17 -Wall -Wextra -Wpedantic tests/test_character.cpp -o /tmp/test_character
/tmp/test_character
g++ -std=c++17 -Wall -Wextra -Wpedantic tests/test_fling_thresholds.cpp -o /tmp/test_fling_thresholds
/tmp/test_fling_thresholds
```

## Controles dentro del juego

- Joystick inferior izquierdo: caminar en relación con la cámara.
- Botón inferior derecho: saltar.
- Arrastre en la zona superior derecha: orbitar la cámara.
- Botón circular superior derecho: reiniciar el personaje al punto de aparición.

## Límites conocidos de esta versión

- El cuerpo se genera proceduralmente con geometría de piezas; la cara usa una
  textura 2D PNG. Todavía no hay accesorios equipables ni editor de avatar.
- Los avatares remotos se interpolan desde mensajes de posición, pero no existe
  todavía predicción de red, compensación de latencia ni autoridad física del
  servidor.
- La cámara se orbita por gestos, pero no tiene zoom táctil configurable en UI.
- El mundo incluido es un mapa de demostración; aún no existe Studio/editor de
  mundos dentro de la APK.
- La conexión del juego vuelve a autenticar su propio socket TCP. La contraseña
  se pasa solo en el Intent explícito dentro de la app y no se guarda en
  SharedPreferences; para producción convendría reemplazarlo por un token de
  sesión de corta duración.
- Las cuentas del servidor siguen usando el hash simple descrito abajo y no
  deben exponerse a Internet con contraseñas importantes.
