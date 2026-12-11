# AEmarcos 2014 v1.9.60 — RemoteEvents, StarterGui y seguimiento de cabeza

## Cámara durante Fling
La cámara sigue la posición mundial de `Head` mientras conserva el ángulo yaw/pitch capturado antes del Fling. Su traslación se suaviza; nunca copia el quaternion de giro del cuerpo.

## RemoteEvents y GUI
El servidor expone `ReplicatedStorage` y `StarterGui` al Lua de la experiencia. Las plantillas GUI se guardan con el juego publicado y se clonan a cada cliente al entrar. Los botones de ScreenGui mandan `studio:remote-event`; el servidor valida el RemoteEvent registrado y ejecuta `onRemoteEvent(eventName, playerName, payloadJson)`.

Ejemplo: `examples/remote-events-screen-gui.lua`.

## Estados de desconexión
Tras 4 segundos sin socket, el cliente congela las posiciones de los avatares remotos para ese cliente y mantiene su animación de caminar en el sitio. El servidor y los demás jugadores continúan. Tras 10 segundos, el cliente clasifica el fallo: 404 sin internet, 491 si el servidor responde pero el socket no puede recibir, 301 si hay internet pero el servidor no responde, y 100 para apagado anunciado.

## Instalar en Termux

```bash
cd ~/storage/downloads
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
unzip -o AEmarcos_2014_v1.9.60_RemoteGuiNetworkFix.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:fling-head-camera
npm run test:remote-gui
npm run test:connection-errors
bash start-termux.sh
```

No borrar `data/`. Pulsa Reiniciar servidor y vuelve a cargar la página para obtener el nuevo cliente.

## Cámara Fling, GUI y conexión (v1.9.60)
- La cámara sigue la **posición mundial de la cabeza** durante Fling, pero conserva su yaw/pitch; no copia la rotación del avatar.
- `ReplicatedStorage:CreateRemoteEvent`, `FireAllClients` y `FireClient` se ejecutan desde scripts del creador y los eventos de GUI se validan en el servidor.
- `StarterGui:CreateScreenGui` permite crear interfaces replicadas a los jugadores; `CreateSurfaceGui(guiName, surfaceName, partName)` añade un panel 3D unido a una pieza de Workspace.
- Los botones de ScreenGui emiten `studio:remote-event`; el servidor ejecuta `onRemoteEvent(eventName, playerName, payloadJson)`.
- Desconexión: tras 4 s, solo este cliente mantiene a los jugadores remotos andando en el sitio; tras 10 s muestra 404 (sin internet), 491 (servidor vivo, dispositivo sin datos), 301 (servidor inaccesible con internet) o 100 (apagado anunciado).
- Ejemplo: `examples/remote-events-screen-gui.lua`.
