# AEmarcos 2014 v1.9.58 — Fling camera lock and mobile controls

## Cambios

- Durante Fling, la cámara conserva exactamente su posición y orientación del instante anterior al giro; no sigue las rotaciones del cuerpo.
- Durante Fling se ignoran los gestos que intentarían girar la cámara.
- Al terminar Fling, la cámara vuelve suavemente al seguimiento normal en 420 ms.
- Se corrigió el eje horizontal de movimiento relativo a la cámara: derecha en pantalla mueve a la derecha y viceversa.
- Movimiento a pie y dirección de barcos comparten la misma base de cámara.
- Se publicó el cliente inmutable `client-v1.9.58.js` y la caché PWA `v66`.

## Actualizar en Termux

Detén el servidor anterior con Ctrl+C y ejecuta:

```bash
cd ~/storage/downloads
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
unzip -o AEmarcos_2014_v1.9.58_FlingCameraJoystickFix.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:fling-camera-controls
npm run test:fling-stability
bash start-termux.sh
```

Después pulsa **Reiniciar servidor** para que el cliente se actualice. No borres `data/`.
