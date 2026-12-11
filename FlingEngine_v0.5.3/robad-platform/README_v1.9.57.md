# AEmarcos 2014 v1.9.57 — Wall-impact render-loop fix

## Corrección principal

- Se corrigió un `ReferenceError`: `updateHeadImpactPhysics()` comparaba `now` sin declarar la variable. Al producirse un impacto frontal, esa excepción interrumpía `animate()` antes de `renderer.render()`, congelando el mundo 3D aunque la interfaz siguiera respondiendo.
- El timestamp ahora se obtiene localmente con `performance.now()` dentro de la función de física.
- La rotación de inclinación y giro se conserva mientras el sensor de la cara siga detectando contacto con la pared; al dejar de tocarla, la recuperación elástica devuelve el personaje a su postura normal.
- Se añadió una protección alrededor del cálculo del impacto frontal: si apareciera un error futuro, se mantiene la última orientación y el ciclo continúa hasta `renderer.render()`.
- Se publicó un archivo cliente inmutable nuevo `client-v1.9.57.js` y se actualizó la caché PWA a `v65`, evitando reutilizar el módulo anterior en Android.

## Instalar en Termux

```bash
cd ~/storage/downloads
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
unzip -o AEmarcos_2014_v1.9.57_WallImpactRenderFix.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:head-impact-frame
npm run test:head-impact
npm run test:avatar-physics
bash start-termux.sh
```

Detén el servidor anterior antes de instalar y arrancar esta versión. No borres `data/`: conserva cuentas, mundos, amigos, grupos, catálogo, caras, modelos y Shorts.

## Verificación

La prueba de regresión ejecuta realmente el cálculo de impacto con un estado de contacto, comprueba que la inclinación se mantiene, simula la salida de la pared y confirma que la postura vuelve a idle sin bloquear el ciclo de renderizado.
