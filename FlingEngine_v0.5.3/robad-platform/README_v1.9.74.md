# AEmarcos Studio v1.9.74 — Port web del motor MobileStudio + RbxMesh

## Qué cambia

- Se sustituye el `THREE.WebGLRenderer` de la partida, Studio y las vistas previas por `ApkSceneRenderer`, un backend WebGL 1 que adapta escenas y geometría de AEmarcos al renderizador `SceneRenderer` del APK MobileStudio suministrado.
- Se reutilizan los shaders GLSL extraídos del APK: iluminación avanzada, materiales procedurales, superficie Roblox (studs/glue/weld/inlet), cielo, sombras codificadas en textura y superficies GUI.
- Se incluyen los mapas de color/normal de `assets/materials/modern` y el atlas `assets/materials/surfaces.png` del APK.
- La lógica de partidas, física, colisiones, red, Lua, cuentas y persistencia de AEmarcos permanece en AEmarcos; el adaptador traduce su escena Three.js al backend WebGL del port.
- Three.js se conserva como biblioteca de escenas, geometría, matrices y raycasting; su `WebGLRenderer` ya no dibuja los canvas del juego, Studio ni previews.

## Instalación en Termux

Extrae este ZIP encima del proyecto existente. No borres `data/` ni la configuración del servidor.

```bash
cd ~/storage/downloads
unzip -o AEmarcos_2014_v1.9.74_RbxMeshPort.zip -d ~/AEmarcos_2014
cd ~/AEmarcos_2014
npm run check
npm run test:apk-engine
bash start-termux.sh
```

## Compatibilidad de servidor

El navegador carga `client-v1.9.73.js` con una nueva versión de caché e importa `public/apk-engine/rbxmesh.mjs`. Se mantiene el identificador de protocolo `1.9.72` que verifica el servidor AEmarcos; no lo cambies para instalar este port.

## Alcance y límites del port

Este trabajo porta la capa de renderizado GLES 2.0/GLSL del APK a WebGL 1 y ha añadido un port JavaScript del lector de archivos `RbxMesh`, conectado al tipo `MeshPart` de AEmarcos. No ejecuta bytecode Android/Dalvik ni traslada directamente las clases Kotlin/Java `Instance` o `PlaySession`; AEmarcos conserva su modelo de juego y lo adapta al renderizador MobileStudio.

El renderizador Web reutiliza los shaders GLSL originales de iluminación, materiales, cielo, sombras y superficies del APK, incorpora los mapas de materiales disponibles y ejecuta un pase de sombras sobre un framebuffer WebGL. El canvas del juego, Studio y las previsualizaciones utilizan este backend; Three.js queda como biblioteca de geometría, matrices, escena y raycasting. Aún no equivale a toda la aplicación Studio de Android: la carga de paquetes `.rbxm/.rbxmx`, las StaticBatches originales y los servicios Android permanecen pendientes de una portación aparte. La parte Draco usa el decodificador WebAssembly oficial de Google en lugar de ejecutar el decodificador Android original.

La validación disponible en este entorno es estática (sintaxis JavaScript, estructura del shader, assets y pruebas del proyecto). Chromium no pudo inicializar WebGL/SwiftShader en el entorno de construcción, por lo que el funcionamiento visual final debe comprobarse en el navegador Android donde se vaya a ejecutar.


## Port de RbxMesh / MeshPart

El lector de archivos `render.RbxMesh` de MobileStudio está portado a `public/apk-engine/rbxmesh.mjs` e integrado con Studio y el renderizado de partidas. La caja de herramientas de Studio incluye **MeshPart (.mesh)**. Los archivos se suben al servidor autenticado de AEmarcos y se guardan separados en `data/mesh-assets`; las piezas del mundo conservan únicamente el UUID `meshAssetId`.

Rutas de lectura implementadas:

- Malla de texto `1.00` / `1.01`.
- Malla binaria `2.00`.
- Malla binaria `3.xx` con selección por cantidad de caras LOD.
- Malla binaria `4.xx` en pose estática; omite la paleta de huesos heredada, sin animación de skinning.
- Mallas por bloques `5.xx` / `6.xx` con `COREMESH v1`.
- Mallas por bloques `7.xx` con `COREMESH v2` comprimido con Draco.

`COREMESH v2` carga el decodificador Draco 1.5.9 WebAssembly de Google desde una URL versionada de `www.gstatic.com`, solamente cuando se abre una malla comprimida. Los formatos sin compresión no necesitan esa descarga. La física de MeshPart todavía usa las dimensiones de su caja envolvente; no hace colisión por triángulo.

Ejecuta `npm run test:rbxmesh` para probar fixtures sintéticos de triángulo v1, v2, v3, v4 y chunked v6. El APK suministrado no incluye archivos `.mesh` reales de ejemplo, así que todavía falta verificar assets Roblox reales y mallas v7 Draco en un navegador/dispositivo. La validación disponible aquí es estática y de fixtures sintéticos; no se pudo completar una prueba visual WebGL en Chromium en el entorno de construcción.
