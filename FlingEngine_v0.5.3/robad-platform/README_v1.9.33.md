# AEmarcos 2014 v1.9.33 — Studio publish fix

## Correcciones

- Se corrigió la carga inicial de sectores al entrar a experiencias publicadas. El punto de aparición clásico está cerca de `z=-5` (sector `0_-1`), mientras que los primeros bloques de Studio suelen quedar cerca de `z=2` (sector `0_0`). Antes el cliente pedía solo el sector del spawn; ahora solicita el área vecina 3×3 y esos primeros bloques se muestran al entrar.
- Cada sector subido por Studio se vuelve a leer desde el almacenamiento y se verifican sus IDs, cantidad y coordenadas antes de marcarlo como guardado.
- Studio reintenta una escritura/verificación fallida una vez. Los sectores no confirmados permanecen pendientes para que el creador pueda volver a pulsar GUARDAR CAMBIOS.
- Al editar una experiencia segmentada se guardan también los sectores actualmente cargados, además de los marcados como modificados. Esto protege cambios si alguna acción del editor no marcó correctamente el sector como sucio.
- El Output informa qué sectores se guardaron y verificaron.
- La prueba de scripts Lua tiene un límite estricto de 10 segundos; al agotarse, el worker se termina y se informa el error.
- Se actualizó la caché PWA y la versión del cliente a 1.9.33 para evitar que el teléfono siga usando el JavaScript antiguo.

## Instalar / actualizar en Termux

Detén el servidor anterior con `Ctrl+C`, descarga el ZIP en Descargas y ejecuta:

```bash
cd ~/storage/downloads
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
unzip -o AEmarcos_2014_v1.9.33.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:studio-publish
npm run test:runtime-chunks
npm run test:studio-capacity
npm run test:studio-capacity-integration
bash start-termux.sh
```

No borres `data/world-chunks/`; contiene los sectores de tus experiencias.

## Límite de prueba Lua

`PROBAR SCRIPT` ejecuta `onPlayerJoin(playerName)` en un worker aislado con un máximo de 10 segundos. Si el script no termina a tiempo, el worker se detiene y el Output muestra el aviso.

## Verificación

Las pruebas automatizadas cubren la lectura posterior a la escritura de sectores, sectores vacíos, IDs/posiciones, spawn y primer sector adyacente, capacidad del mundo, Studio, física, Build a Boat, Murder Mystery, HTTPS y supervisor Termux. La comprobación final en dos teléfonos reales todavía debe hacerse en una partida publicada.
