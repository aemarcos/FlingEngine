# AEmarcos Android Studio 1.9.88 + Spring Physics C++

## Motor físico nativo C++

Esta edición incorpora `native-physics/engine.cpp`, un núcleo C++17 persistente para los contactos físicos entre personajes. Utiliza compresión elástica, amortiguación por velocidad relativa y empuje de movimiento, con separación vertical para personajes que están en diferentes niveles. El servidor no inicia con el motor antiguo si no puede iniciar el proceso C++: así no se anuncia falsamente que las físicas nativas están activas.

El personaje R6, sus caras y accesorios, cámara, controles, animaciones, audio, ragdoll visual, Fling, Studio, Lua, cuentas, juegos y funciones sociales se conservan. El cliente continúa usando Three.js/WebGL para dibujar la escena dentro de Android WebView; esta actualización cambia el núcleo de contacto físico autoritativo del servidor, no reescribe el renderizador gráfico completo en C++. El modelo de resorte es una implementación propia inspirada en Spring Physics, no el código original de Roblox.

`start-termux.sh` compila automáticamente el motor C++ si todavía no existe. Para compilarlo manualmente:

```bash
pkg install clang -y
bash native-physics/build-termux.sh
```

## Corrección de audio en Android WebView

El audio del personaje utiliza Web Audio para evitar que Android WebView descarte los sonidos cuando el primer intento de reproducción se produce antes de que el contexto esté desbloqueado.

- `classic-walk.mp3`: bucle al caminar/correr/escalar, velocidad 1.4x.
- `classic-jump.mp3`: una reproducción al iniciar un salto.
- `classic-fling-scream.mp3`: se reproduce al iniciar un Fling real, no durante la caída suave de prueba al entrar.
- `classic-getup.mp3`: se reproduce cuando termina el Fling y el personaje recupera la posición vertical.

El contexto de audio se reanuda en la fase de captura de `pointerdown`, `touchstart` y `keydown`. Si Android rechaza el primer intento, el siguiente gesto vuelve a intentarlo. Los MP3 se descargan y decodifican en buffers; las fuentes se conectan al destino de audio y el sonido de caminar se detiene cuando termina el movimiento.

## Instalación/actualización en Termux

Instala el ZIP dentro de la carpeta privada del proyecto, no en `/storage/emulated/0/Download`, para que npm pueda crear enlaces simbólicos:

```bash
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
unzip -o ~/storage/downloads/AEmarcosAndroid_CPP_SpringPhysics_v1.9.88.zip -d .
if [ ! -d node_modules ]; then npm install --no-audit --no-fund; fi
bash native-physics/build-termux.sh
npm run check
npm run test:character-audio
npm run test:spring-physics
npm run test:html-classic-fling
bash start-termux.sh
```

El servidor mantiene el puerto 8080. El ZIP de actualización no incluye `data/`; extraerlo sobre la carpeta actual conserva juegos y datos existentes.

Esta actualización no modifica ni elimina ningún archivo de `data/`.
El paquete no se modifica ni elimina ningún archivo de `data/`.
