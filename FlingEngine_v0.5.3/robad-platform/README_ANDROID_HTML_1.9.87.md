# AEmarcos Android Studio 1.9.87

- Se conserva la caída de comprobación al entrar (`join-soft-drop`), con impulso bajo y limitado.
- El servidor calcula la energía del aterrizaje usando la velocidad horizontal medida y la distancia de caída. La velocidad media alta produce un tropiezo físico controlado; la velocidad muy alta produce un lanzamiento limitado a 22 unidades horizontales y 11 verticales.
- El efecto de caída no utiliza una probabilidad aleatoria y no se dispara al estar sentado.
- AEmarcos Studio incorpora `Agregar Seat`: una silla con asiento físico, respaldo y patas.
- El botón Sentar coloca al personaje sobre el cojín del Seat cercano; Saltar lo libera. La silla es una superficie física real: la gravedad y los empujones continúan funcionando, y si el jugador sale del asiento cae normalmente. Esa caída no activa Fling; también se descartan los intentos de Fling por choque mientras está sentado.
- Se mantienen las funciones y datos guardados de versiones anteriores.
- No se modifica ni elimina ningún archivo de `data/`; el ZIP de actualización no incluye datos de usuario y se extrae encima de la carpeta del proyecto existente.

## Termux

No se modifica ni elimina ningún archivo de `data/`. Desde la carpeta actual del proyecto, ejecuta `unzip -o ~/storage/downloads/AEmarcosAndroid_HTML_v1.9.87_Character_Audio.zip -d .` para actualizar sin borrar tus juegos antiguos.
Luego ejecuta `npm install --no-audit --no-fund`, `npm run check`, `npm run test:speed-fling-seat`, `npm run test:html-classic-fling` y `bash start-termux.sh`.

Comandos completos: desde la carpeta donde ya ejecutas AEmarcos, ejecuta `unzip -o ~/storage/downloads/AEmarcosAndroid_HTML_v1.9.87_Character_Audio.zip -d . && npm install --no-audit --no-fund && npm run check && npm run test:character-audio && npm run test:html-classic-fling && bash start-termux.sh`.


Puerto predeterminado: 8080.


## Sonidos

- `public/audio/classic-walk.mp3`: loop de caminar/correr/escaleras a velocidad 1.4x.
- `public/audio/classic-jump.mp3`: sonido único al pasar a la animación de salto.
- `public/audio/classic-getup.mp3`: sonido de recuperación al terminar el Fling local.
- `public/audio/classic-fling-scream.mp3`: grito al iniciar un Fling real. No se reproduce en la caída suave automática de entrada.

Los audios se desbloquean con el primer gesto del usuario para respetar las políticas de reproducción de Android WebView. El Service Worker precarga los cuatro recursos.

**Nota sobre la explosión:** el ZIP 1.9.86 recibido no contiene archivos de audio MP3/WAV/OGG para la bomba. Incluye la física y el efecto visual de explosión, pero no un efecto sonoro independiente. Por eso el grito utiliza el cuarto MP3 aportado por el usuario (`distorted-screaming-roblox.mp3`) y no se afirma que sea el audio de la bomba.

## Instalación

Extraer encima de la instalación existente (en `$HOME` de Termux, no en `/storage/emulated/0/Download`) para conservar `data/` y los juegos guardados:

```bash
cd "RUTA_DE_TU_PROYECTO_ACTUAL"
unzip -o ~/storage/downloads/AEmarcosAndroid_HTML_v1.9.87_Character_Audio.zip -d .
npm install --no-audit --no-fund
npm run check
npm run test:character-audio
npm run test:html-classic-fling
bash start-termux.sh
```

Puerto predeterminado: 8080.
