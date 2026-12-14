# FlingEngine / Robad 0.5.16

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


## Cambios 0.5.16

- El avatar R6 conserva un único cuerpo rígido. No se añade ragdoll ni física separada para cabeza, brazos o piernas.
- Durante 3 segundos se congela la pose de marcha y el personaje entero gira como una sola unidad; después vuelven directamente el movimiento y las animaciones normales.
- Los impactos usan punto de contacto, centro de masa, inercia angular, fricción y restitución de la superficie.
- El contacto entre cápsulas de jugadores puede lanzar al avatar local cuando un jugador remoto llega más rápido. El impulso tiene límites y tiempo de espera entre impactos.
- La posición de red transporta velocidad, rotación y estado de animación para mostrar el mismo Fling en otros clientes.
- Se conservan la pantalla de unión, miniatura, mensajes, progreso, chat, sesión y plataforma Robad existente.

## Cambios 0.5.4

- La pantalla nativa ahora incluye saldo Robad Coins, tienda, lista de amigos y soporte dentro de la aplicación, con una interfaz oscura inspirada en la navegación móvil de Roblox.
- La tienda consulta los precios localizados de Google Play y abre su ventana oficial de compra. El servidor verifica cada token y lo vincula a la cuenta Robad mediante un identificador ofuscado antes de acreditar las monedas; los tokens ya acreditados no vuelven a sumar saldo.
- Se añadieron solicitudes de amistad, aceptación/rechazo y chat privado persistente fuera de las partidas. Solo las cuentas que ya son amigas pueden intercambiar mensajes.
- El soporte guarda tickets en el servidor. La cuenta oficial puede revisar el buzón y recibe notificaciones Android por consulta periódica mientras MainActivity sigue activo. Las notificaciones garantizadas con la app cerrada requieren configurar Firebase Cloud Messaging.
- La sesión nativa intenta abrir o crear la sesión Robad con las mismas credenciales después de autenticar el TCP. Si la cuenta web ya existe con una contraseña diferente, no se vincula automáticamente y las funciones sociales/monedero permanecen desactivadas hasta resolver esa vinculación.
- GitHub Actions genera una APK debug para pruebas, una APK release firmada y un AAB release para pruebas internas de Play.

## Cambios 0.5.3

- La restauración de sesión vuelve a consultar el almacenamiento cifrado cuando el socket está listo, conserva el blob aunque Android Keystore no pueda descifrarlo temporalmente y solo rota una clave inaccesible después de un nuevo inicio de sesión autenticado.
- La sesión activa se confirma de nuevo al salir del menú, pausar la aplicación y antes de abrir un juego. Si el socket se cae, la app conserva las credenciales y reintenta la conexión automáticamente.
- El renderer usa una transformación de normales compatible con matrices de escala/rotación sin `inverse(mat3)` en el shader, reduciendo trabajo del compilador GLSL móvil.
- El motor 3D limita el render a 30 FPS para reducir picos de carga en GPU móviles modestos sin eliminar geometría, físicas, chat ni controles.
- Robad compila Spring Physics desde el shell con `clang++`, escribe el sello de compatibilidad que verifica `bridge.js` y prepara el ejecutable antes de iniciar el servidor web. Evita la compilación síncrona `spawnSync` de Node que se agotaba en Termux.
- Cada conexión TCP nueva se autentica por separado antes de pedir la lista de juegos, incluso después de una reconexión desde el menú.
- GitHub Actions firma las APK con un certificado estable guardado en dos GitHub Secrets (keystore en Base64 y contraseña); el alias `flingengine` y la contraseña de clave se derivan de esa misma contraseña; las actualizaciones futuras pueden instalarse encima de la anterior sin desinstalar y perder sesiones. La primera APK estable puede requerir una instalación limpia porque la 0.5.2 usaba la firma efímera del runner.
- Se añadieron mensajes `FlingMain` / `FlingRenderer` en Logcat para identificar si el cierre ocurre antes de crear EGL, al crear el renderer o ya durante el bucle del juego.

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

Usa la carpeta privada HOME de Termux. No ejecutes los binarios desde
`~/storage/downloads`, porque Android puede bloquearlos con `noexec`.

```bash
pkg update -y
pkg install -y gh git clang nodejs-lts curl

# Verifica que la cuenta de GitHub conectada tenga acceso al repositorio privado.
gh auth status || { echo "Inicia sesión con: gh auth login"; exit 1; }

# Clona la rama 0.5.16 (no la rama main anterior).
if [ -d "$HOME/FlingEngine_v0.5.16/.git" ]; then
  cd "$HOME/FlingEngine_v0.5.16" || exit 1
  git fetch origin feature/rob-adaptive-character-physics || exit 1
  git checkout feature/rob-adaptive-character-physics || exit 1
  git pull --ff-only origin feature/rob-adaptive-character-physics || exit 1
else
  gh repo clone aemarcos/FlingEngine "$HOME/FlingEngine_v0.5.16" -- --branch feature/rob-adaptive-character-physics || exit 1
  cd "$HOME/FlingEngine_v0.5.16" || exit 1
fi

bash start-all-termux.sh 7777
```

Al actualizar desde una carpeta anterior, el supervisor intenta conservar
`server/accounts.txt` y `robad-platform/data/` sin sobrescribir datos nuevos.
La primera ejecución instala las dependencias de Robad, incluido Three.js
0.164.1. Studio sirve Three.js desde el propio servidor local y no depende
del CDN para cargar su motor 3D.

Espera a que Termux muestre que Robad Studio está disponible. Abre
`http://127.0.0.1:8081/studio` desde este teléfono. El servidor TCP del juego
escucha en el puerto `7777`; en FlingEngine local usa host `127.0.0.1` y
puerto `7777`. Para otro teléfono de la misma Wi-Fi, usa la IP LAN del teléfono
servidor y el puerto `7777`.

El servidor requiere la versión web Robad 1.9.112. Si el supervisor detecta
otra versión antigua usando el puerto 8081 o 7777, detén esa sesión previa con
`CTRL+C` antes de arrancar la nueva.

Para detener solo Robad cuando lo hayas iniciado desde otra sesión:

```bash
cd "$HOME/FlingEngine_v0.5.16"
bash stop-robad-termux.sh
```

## Cuentas y privacidad

No se incluyen `server/accounts.txt`, `robad-platform/data/`, sesiones,
`node_modules/`, logs, `.git` ni binarios compilados. El servidor TCP nativo de FlingEngine conserva su archivo `server/accounts.txt`,
mientras que Robad usa `robad-platform/data/accounts.json`. Tras una
autenticación TCP correcta, la aplicación 0.5.4 intenta reutilizar o crear la
sesión Robad con el mismo usuario y contraseña. Si ya existe una cuenta Robad
con una contraseña distinta, no se vincula automáticamente. Conserva tus
archivos de datos antiguos en un respaldo privado; no subas cuentas, tokens ni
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
siguen pendientes. `publish-build-termux.sh` crea una clave de firma persistente
y la guarda en GitHub Secrets para que las siguientes APK actualicen la misma
instalación sin exigir desinstalar y borrar las sesiones. La primera APK con
esta clave puede exigir una instalación limpia respecto a las APK antiguas
firmadas por runners efímeros.

Para publicar esta versión sin clonar el repositorio, instala `gh` y `nodejs`,
autentica `gh` y ejecuta `bash publish-build-v054-api-termux.sh`. El script
publica solo los 25 archivos indicados y lanza una única ejecución del workflow
`android-build.yml` si no existe ya una para ese commit. Consulta GitHub Actions
y descarga `FlingEngine-v0.5.4-debug-apk`, `FlingEngine-v0.5.4-release-apk` o
`FlingEngine-v0.5.4-release-aab`. La AAB es el formato para Play Console; la
APK debug es para probar localmente. Para capturar el cierre del juego en el teléfono,
ejecuta `bash capture-game-crash-termux.sh` antes de probar una partida.
