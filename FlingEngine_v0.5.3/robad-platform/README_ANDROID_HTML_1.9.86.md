# AEmarcos Android Studio 1.9.86

- Se conserva la caída de comprobación al entrar (`join-soft-drop`), con impulso bajo y limitado.
- El servidor calcula la energía del aterrizaje usando la velocidad horizontal medida y la distancia de caída. La velocidad media alta produce un tropiezo físico controlado; la velocidad muy alta produce un lanzamiento limitado a 22 unidades horizontales y 11 verticales.
- El efecto de caída no utiliza una probabilidad aleatoria y no se dispara al estar sentado.
- AEmarcos Studio incorpora `Agregar Seat`: una silla con asiento físico, respaldo y patas.
- El botón Sentar coloca al personaje sobre el cojín del Seat cercano; Saltar lo libera. La silla es una superficie física real: la gravedad y los empujones continúan funcionando, y si el jugador sale del asiento cae normalmente. Esa caída no activa Fling; también se descartan los intentos de Fling por choque mientras está sentado.
- Se mantienen las funciones y datos guardados de versiones anteriores.
- No se modifica ni elimina ningún archivo de `data/`; el ZIP de actualización no incluye datos de usuario y se extrae encima de la carpeta del proyecto existente.

## Termux

No se modifica ni elimina ningún archivo de `data/`. Desde la carpeta actual del proyecto, ejecuta `unzip -o ~/storage/downloads/AEmarcosAndroid_HTML_v1.9.86_Speed_Fling_Seat_Physics.zip -d .` para actualizar sin borrar tus juegos antiguos.
Luego ejecuta `npm install --no-audit --no-fund`, `npm run check`, `npm run test:speed-fling-seat`, `npm run test:html-classic-fling` y `bash start-termux.sh`.

Comandos completos: `cd ~/AEmarcos_2014_v1.9.84 && unzip -o ~/storage/downloads/AEmarcosAndroid_HTML_v1.9.86_Speed_Fling_Seat_Physics.zip -d . && npm install --no-audit --no-fund && npm run check && npm run test:speed-fling-seat && npm run test:html-classic-fling && bash start-termux.sh`.


Puerto predeterminado: 8080.
