# AEmarcos Studio v1.9.72 — Chat de partida y descarga de salas vacías

## Cambios

- El botón **CHAT** aparece junto a **SALIR** durante una partida. El panel se abre debajo de esos controles y conserva el chat de sala existente.
- Al salir un jugador, la sesión continúa intacta si todavía hay otros jugadores conectados.
- Cuando el último jugador sale, su cliente también elimina los meshes, colisionadores, chunks visibles, sonidos y GUIs temporales. En el servidor se libera la instancia de sala, los bloques cargados en caché, temporizadores, ciclos y estado temporal de vehículos/objetos.
- Los bloques publicados y los sectores persistentes de Studio no se borran. Cuando alguien vuelve a entrar, `getWorld()` reconstruye el mundo desde los datos guardados y las solicitudes de sectores vuelven a cargar los bloques necesarios.
- Los callbacks Lua que terminen después de vaciarse la sala ya no pueden recrear objetos o estado de ejecución en una sala abandonada.
- Caché PWA elevada a `aemarcos-shell-v80` y cliente sincronizado con servidor `1.9.72`.

## Actualización en Termux

Detén el servidor con `CTRL+C`, guarda una copia y extrae el ZIP encima del proyecto. No borres `data/`.

```bash
cp -a ~/AEmarcos_2014/data ~/AEmarcos_data_backup_1972
cd ~/storage/downloads
unzip -o AEmarcos_2014_v1.9.72_GameSessionChatUnload.zip -d ~/AEmarcos_2014
cd ~/AEmarcos_2014
bash start-termux.sh
```

## Comprobaciones

Ejecuta `npm run check` y `npm run test:game-runtime-lifecycle`. La desconexión del último jugador libera solo datos temporales de runtime; la experiencia publicada y su almacenamiento persistente permanecen disponibles.
