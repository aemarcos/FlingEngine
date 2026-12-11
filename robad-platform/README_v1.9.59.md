# AEmarcos 2014 v1.9.59 — cámara Fling con seguimiento estable

## Cambio principal

Durante Fling, la cámara **sigue la posición del jugador** con el mismo desplazamiento de cámara que tenía al comenzar el Fling, pero conserva el yaw y pitch capturados al activarse. No copia la rotación del avatar, de la cabeza ni el giro físico del cuerpo. Así el personaje puede desplazarse por el mapa mientras la cámara lo sigue sin dar vueltas como un cohete.

- El seguimiento utiliza la posición raíz del avatar, no la cabeza rotada.
- La cámara mantiene un ángulo estable durante todo el Fling.
- Los gestos de arrastre y Shift Lock no cambian el ángulo mientras dura el Fling.
- Al terminar, vuelve al seguimiento normal sin saltar a una posición antigua.
- Se conserva la corrección anterior del joystick: derecha va a la derecha e izquierda a la izquierda.
- Cliente inmutable `client-v1.9.59.js`; caché PWA `v67`.

## Actualizar en Termux

Detén el servidor anterior con Ctrl+C y ejecuta:

```bash
cd ~/storage/downloads
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
unzip -o AEmarcos_2014_v1.9.59_FlingCameraFollowFix.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:fling-camera-controls
npm run test:fling-stability
bash start-termux.sh
```

Después pulsa **Reiniciar servidor** para actualizar el cliente. No borres `data/`.
