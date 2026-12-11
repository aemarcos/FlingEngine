# AEmarcos 2014 v1.9.63 — inicio limpio, Shorts 30 s y GIF de un toque

## Cambios

- Cada vez que te unes a una partida, AEmarcos limpia los meshes, colisionadores, sectores, sonidos y ScreenGui de la partida anterior.
- El mundo de la partida se reconstruye cuando llega `world:init`; solo después se crea y sincroniza el personaje local y los jugadores remotos.
- Shorts ahora aceptan videos MP4/WebM de 3 a 30 segundos. Se conserva el límite de 20 MB por archivo.
- Los mensajes privados con amigos y los comentarios de Shorts incluyen seis GIF locales originales. Tocar uno lo envía inmediatamente; no hay que escribirlo ni pulsar ENVIAR.
- Los GIF se guardan como tokens internos permitidos y se representan como archivos locales; no se permiten URLs de imágenes arbitrarias en los mensajes.
- Se conserva el sistema de cuentas, experiencias y datos de usuario: la carpeta `data/` continúa siendo externa al ZIP y no debe borrarse al actualizar.

## Actualizar sin perder cuentas, Shorts ni juegos

1. Detén el servidor.
2. Haz una copia de seguridad de la carpeta `data/` de tu instalación actual.
3. Extrae este ZIP dentro de la misma carpeta de AEmarcos (acepta reemplazar archivos del programa), pero NO elimines ni reemplaces `data/`.
4. Ejecuta `npm install` solo si no tienes dependencias instaladas.
5. Inicia con `bash start-termux.sh`.

Los registros `accounts.json`, `games.json`, `shorts.json`, `social-messages.json`, mundos y archivos multimedia permanecen en `data/` de la instalación existente.

## Comprobación

```bash
npm run check
node scripts/test-join-resource-reset.js
node scripts/test-gif-messages.js
node scripts/test-shorts-experience.js
```

Página: `http://aema.localhost:8080`
