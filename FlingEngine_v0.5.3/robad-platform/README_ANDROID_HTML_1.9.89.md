# AEmarcos Android 1.9.89: renderizador C++ WebAssembly + Spring Physics

## Renderizador gráfico C++ que se ejecuta dentro de la página

Esta versión incorpora `native-renderer/renderer.cpp`, compilado como `public/native-renderer/aemarcos-renderer.wasm`. El navegador descarga el módulo y lo ejecuta dentro de la página mediante WebAssembly y WebGL 2. El dibujo de mallas y líneas, los shaders, buffers de GPU, materiales básicos, texturas 2D, transparencia, profundidad y llamadas `drawElements`/`drawArrays` los controla el núcleo C++.

`native-renderer/renderer.js` es el adaptador de compatibilidad que recoge las transformaciones, geometrías, cámaras y materiales del grafo de escena que ya utiliza AEmarcos y los envía al motor C++. Se conserva Three.js como capa de escena/API para no tener que reescribir el personaje, las animaciones, los controles, los menús y los servicios del juego. Esto significa que el núcleo que dibuja es C++/WASM, pero el DOM, la integración de la página y el adaptador de escena siguen siendo JavaScript, como es normal en una aplicación web.

El nuevo renderer se utiliza en el mundo 3D, las vistas previas de avatar/perfil/emotes y el viewport de Studio. Conserva las geometrías y materiales que ya genera el personaje R6. Incluye una ruta de respaldo a Three.js si el navegador no ofrece WebGL 2 o no puede cargar/compilar el módulo WASM.

El primer renderer C++ proporciona iluminación difusa básica y niebla, texturas 2D, transparencias y líneas para efectos y rejillas. No es una copia completa del renderer interno de Three.js: algunos efectos avanzados como shadow maps en tiempo real, postprocesado, materiales personalizados complejos, renderizado de puntos/sprites y algunos formatos de textura no están migrados todavía. En esos casos, el respaldo Three.js evita dejar la página sin imagen cuando el módulo falla, pero no convierte automáticamente cada efecto avanzado a C++.

## Motor físico Spring Physics C++

Se conserva `native-physics/engine.cpp`, el núcleo C++17 que calcula contactos elásticos, amortiguación y empuje entre personajes. Es una implementación propia inspirada en Spring Physics, no el código original de Roblox.

## Archivos principales

- `native-renderer/renderer.cpp`: motor gráfico C++ compilable a WebAssembly.
- `native-renderer/renderer.js`: puente del grafo Three.js existente al motor C++/WASM.
- `public/native-renderer/aemarcos-renderer.wasm`: módulo que carga directamente el navegador.
- `native-physics/engine.cpp`: motor físico C++ del servidor.
- `public/client-v1.9.89.js`: cliente nuevo; `client-v1.9.88.js` se conserva sin modificar.

## Actualizar en Termux

Descomprime el ZIP sobre la carpeta del proyecto existente para conservar sus datos. Desde la carpeta del proyecto:

```bash
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
unzip -o ~/storage/downloads/AEmarcosAndroid_CPP_WebRenderer_SpringPhysics_v1.9.89.zip -d .
pkg install clang -y
if [ ! -d node_modules ]; then npm install --no-audit --no-fund; fi
bash native-physics/build-termux.sh
bash native-renderer/build-wasm.sh
npm run check
npm run test:renderer-wasm
npm run test:spring-physics
bash start-termux.sh
```

El sitio sirve el archivo WASM en `/native-renderer/aemarcos-renderer.wasm`. No necesita que el proceso C++ gráfico permanezca activo en Termux: el módulo gráfico se ejecuta dentro del navegador de cada jugador. El servidor conserva el puerto 8080. El ZIP no contiene `data/`, por lo que extraer sobre el proyecto actual mantiene los juegos y datos existentes.

## Validación realizada

- Compilación del módulo WebAssembly mediante Clang/LLD.
- Prueba de inicialización WASM, carga de shaders, subida de buffers y llamadas de dibujo para mallas y líneas.
- Comprobación sintáctica de los módulos JavaScript del cliente.

No se pudo completar una prueba visual en Chromium de este entorno de compilación porque el proceso Chromium no pudo inicializar EGL/SwiftShader. La validación del módulo WebAssembly sí se ejecutó en Node.js; la prueba gráfica final debe hacerse en Android WebView/Chrome, que es el entorno de destino.

No se modifica ni elimina ningún archivo de `data/`.
