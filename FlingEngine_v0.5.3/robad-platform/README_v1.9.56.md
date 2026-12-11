# AEmarcos 2014 v1.9.56 — Avatar physics and equipment hitboxes

## Cambios

- Fling deja ambos brazos en postura idle, pegados a los lados.
- El Fling usa hitboxes compuestas calculadas desde las mallas reales de cabeza, torso, brazos, piernas y objetos equipados; se elimina la esfera única.
- Los modelos 3D, herramientas y objetos sostenidos se agregan a la colección de colisión normal y a la captura de hitboxes de Fling.
- Equipar una herramienta o un modelo en la mano eleva ese brazo a una postura de agarre clásica.
- El impacto frontal de la cara mantiene la inclinación del personaje mientras continúe el contacto, y recupera la postura al desaparecer el golpe.
- Se eliminaron las botas negras del avatar y de la lista de colisiones.
- El cuerpo permanece como una sola estructura rígida durante el Fling para que las articulaciones no se separen o caigan por partes.
- Se actualizó el cliente versionado a `client-v1.9.56.js` y la caché PWA a `v64`.

## Instalación en Termux

```bash
cd ~/storage/downloads
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
unzip -o AEmarcos_2014_v1.9.56_AvatarPhysics.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:avatar-physics
npm run test:fling-stability
npm run test:head-impact
bash start-termux.sh
```

No borres `data/`: conserva cuentas, mundos, amigos, grupos, catálogo, caras, modelos y Shorts.

## Nota de referencia visual

El video anterior de la escalera no está incluido entre los archivos disponibles en este turno. La reacción frontal se ajustó usando el sistema de hitbox de cara y el impacto físico ya existente en esta versión.
