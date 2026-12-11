# FlingEngine 0.5.2

FlingEngine es un cliente de juego 3D Android nativo: movimiento, colisiones,
Fling, simulación del personaje y red de partida corren en C++ dentro del
teléfono. La geometría se dibuja en la GPU del teléfono mediante OpenGL ES 3;
no se fuerza un renderizador 3D por software en CPU, porque eso perjudicaría
seriamente el rendimiento y la batería.

El avatar es clásico R6, con cabeza cilíndrica amarilla y una cara PNG 2D.
Las animaciones del personaje y las físicas se calculan en C++. El renderer
EGL/OpenGL ES solo se crea cuando se abre una partida; la pantalla principal
no inicializa el motor 3D. La unión se cubre con una capa de carga Android de
pantalla completa y el chat se muestra sobre el juego. Robad Studio se abre
en un WebView separado.


## Cambios 0.5.2

- El bucle 3D se limita a 60 FPS y solicita sincronización vertical a EGL, evitando que el motor consuma todos los ciclos de CPU/GPU en teléfonos modestos.
- El arranque EGL prueba búfer de profundidad de 24 y 16 bits, limpia recursos ante fallos y muestra un error recuperable en vez de dejar indefinidamente la pantalla de unión.
- Se corrigió la gestión JNI: el motor consulta primero si su hilo ya está unido a la JVM y solo lo desconecta cuando él mismo lo había unido. El hilo de `android_native_app_glue` ya no se separa accidentalmente.
- Las conexiones TCP del juego tienen un límite de espera, las escrituras evitan `SIGPIPE` y los mensajes recibidos se validan sin excepciones no controladas.
- El acceso recordado se guarda con `commit()` y verificación de escritura. Los errores genéricos del servidor ya no eliminan las credenciales cifradas.
- Las cuentas del servidor se escriben mediante archivo temporal y renombrado atómico. `accounts.txt` se resuelve junto al binario, manteniendo rutas antiguas detectadas, para que cambiar el directorio desde el que se inicia el proceso no cree otra base de cuentas vacía.
- Se añade `tests/test_accounts.cpp` para verificar que las cuentas sobreviven a un reinicio del servidor.

## Cambios 0.5.1

- La pantalla principal usa un puente TCP Java independiente. `libflingengine` y el renderer EGL/OpenGL ES se cargan al abrir una partida en `GameNativeActivity`, no al abrir la aplicación.
- El inicio de sesión puede restaurarse al reabrir la aplicación. La contraseña recordada se cifra con AES-GCM y una clave no exportable de Android Keystore; no se guarda en texto plano.
- La unión a una partida muestra una capa de pantalla completa con miniatura del juego, título y un cuadrado que gira, hace una pausa y vuelve a girar. La capa desaparece después del primer frame 3D listo y de completar el tiempo mínimo de presentación.
- La lista de juegos elige miniaturas locales según el identificador/tipo de juego (Obby, isla o ciudad clásica). El protocolo TCP actual no transporta todavía una URL de miniatura personalizada desde el servidor.
- Se mejora la iluminación PBR del renderer: sol direccional cálido, iluminación hemisférica de cielo/suelo, reflejos especulares más definidos y tone mapping filmic. No se añade shadow mapping dinámico en esta versión.
- Se conserva la plataforma Robad y el chat del juego.

## Cambios 0.5.0

- Transición C++ de entrada al juego: tarjeta de conexión, indicador animado
  y barra de progreso, dibujados en el renderizador GLES3.
- Se eliminó la animación de entrada basada en vistas Android.
- Fling solo se activa por impactos reales con velocidad normal >= 8.5
  unidades/s o velocidad libre >= 14 unidades/s. El tipo, nombre, color o
  multiplicador de un bloque no puede activar Fling. El bloque de Fling se
  quitó del mundo de demostración.
- La respuesta física usa el sistema C++ de cuerpos rígidos: impulso lineal,
  torque y recuperación. Las piezas R6 mantienen el marco común para no
  dispersarse; todavía no es un ragdoll articulado con constraints separados.
- Marcha R6 clásica con balanceo asimétrico y rebote corporal; la cabeza y
  las extremidades siguen el mismo marco para que no se desplacen de su sitio.
- Shader GLES3 con iluminación hemisférica, reflejo especular tipo GGX,
  compresión de luces y niebla de distancia. Es una mejora visual, no incluye
  sombras dinámicas por mapa de sombras ni trazado de rayos.
- Se incorporó el proyecto fuente Robad 2014 v1.9.110 completo en
  `robad-platform/`, sin `node_modules/`, cuentas ni datos runtime.
- Botón **Abrir Robad Studio** en el menú Android. Abre Robad Studio en un
  WebView acelerado por hardware en `http://127.0.0.1:8081/studio`.
- Se conserva la aplicación web original de Robad: Explorer/jerarquía,
  propiedades, viewport 3D, selección y grupos, construcción, herramientas,
  scripts Lua, pruebas, inventario, catálogo, avatares, amigos, grupos,
  dispositivos, publicación y funciones de servidor presentes en la versión
  1.9.110. La lista exacta de APIs y sus limitaciones está documentada en
  `robad-platform/ROBAD_STUDIO_LUA_API.md` y los README incluidos.
- La carga de archivos del Studio usa el selector de documentos Android.
- `start-all-termux.sh` inicia Robad Node.js por HTTP en 8081 y luego el servidor
  nativo FlingEngine en TCP 7777. `stop-robad-termux.sh` detiene el proceso
  web iniciado por ese supervisor.

## Límite de integración (importante)

Robad Studio se ejecuta como la plataforma web original dentro del WebView y
usa su propio servidor Node.js/Lua. El runtime de juego nativo FlingEngine se
ejecuta aparte en C++/OpenGL ES. Esta versión **no** convierte todavía cada
experiencia publicada en Robad a un mapa cargable por el renderizador C++ de
FlingEngine, ni sincroniza las cuentas Robad con las cuentas TCP nativas. Son
dos runtimes conectados desde la misma aplicación, no un único runtime
unificado.

## Estructura

```text
app/                    Cliente Android + motor C++ GLES3 y física
server/                 Servidor C++ TCP de partida, puerto 7777
robad-platform/          Proyecto web/servidor Robad 1.9.110 original
start-all-termux.sh     Inicia Robad (8081) + juego nativo (7777)
stop-robad-termux.sh    Detiene solo el sidecar Robad lanzado por el script
tests/                  Pruebas C++ portables
```

## Instalación y ejecución en Termux

Extrae el ZIP en el directorio privado HOME de Termux, no en
`~/storage/downloads`. Android monta el almacenamiento compartido con una
restricción `noexec`, que causa `Permission denied` al lanzar el binario C++.

```bash
pkg update -y
pkg install -y unzip clang nodejs-lts curl
mkdir -p "$HOME/FlingEngine_v0.5.2"
unzip -oq "$HOME/storage/downloads/FlingEngine_v0.5.2_STABILITY_SESSION_FIX.zip" -d "$HOME"
cd "$HOME/FlingEngine_v0.5.2"
bash start-all-termux.sh 7777
```

La primera ejecución instala dependencias de Node.js en `robad-platform/`.
Necesitas conexión a Internet para esa instalación y para la librería Three.js
que Robad carga desde su CDN. Luego abre FlingEngine y pulsa **Abrir Robad
Studio**. Mantén Termux abierto mientras usas los servidores.

Para detener solo el servidor web Robad si se arrancó desde otro terminal:

```bash
cd "$HOME/FlingEngine_v0.5.2"
bash stop-robad-termux.sh
```

Para jugar localmente, deja host `127.0.0.1` y puerto `7777`. Otro teléfono
en la misma Wi-Fi debe usar la IP LAN del teléfono servidor y puerto `7777`.
Studio local permanece en `127.0.0.1:8081`.

## Cuentas y privacidad

No se incluyen `server/accounts.txt`, `robad-platform/data/`, sesiones,
`node_modules/`, logs, `.git` ni binarios compilados. Las cuentas nativas
FlingEngine y Robad son independientes en esta versión. Si conservas datos
antiguos, guárdalos en un respaldo privado; no subas archivos de cuentas ni
hashes a GitHub.

## Pruebas portables

Desde la raíz del proyecto:

```bash
g++ -std=c++17 -Wall -Wextra -Wpedantic tests/test_fling.cpp -o /tmp/test_fling
/tmp/test_fling
g++ -std=c++17 -Wall -Wextra -Wpedantic tests/test_character.cpp -o /tmp/test_character
/tmp/test_character
g++ -std=c++17 -Wall -Wextra -Wpedantic tests/test_fling_thresholds.cpp -o /tmp/test_fling_thresholds
/tmp/test_fling_thresholds
g++ -std=c++17 -Wall -Wextra -Wpedantic tests/test_accounts.cpp -o /tmp/test_accounts
/tmp/test_accounts
clang++ -std=c++17 -Wall -Wextra -Wpedantic -pthread server/main.cpp -o /tmp/fling_server_test
```

La APK debe compilarse con el Android SDK/NDK indicados por `app/build.gradle`
o desde GitHub Actions. La comprobación portable de C++ no sustituye una
compilación NDK ni una prueba de ejecución física en el teléfono. Este entorno
no incluye Android SDK/NDK, así que la compilación Android y la prueba física
siguen pendientes.
