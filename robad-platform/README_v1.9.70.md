# AEmarcos Studio v1.9.70 — Bomba explosiva y derrumbe físico

## Nuevo objeto: Bomba

- En Studio, abre **Inventario del juego** y marca **Bomba explosiva** antes de publicar o guardar la experiencia.
- Durante la partida, selecciona **Bomba** en la barra de objetos y toca una superficie del mundo para dejarla.
- La bomba aparece para todos los jugadores y detona después de 2,5 segundos.
- La explosión muestra una onda expansiva y decenas de partículas.
- El servidor aplica el impulso de forma compartida: los bloques cercanos pasan a física activa y salen despedidos.
- También se buscan piezas conectadas por contacto o por el mismo grupo de Studio. Eso permite que una casa o edificio se desarme aunque sus bloques tuvieran la física desactivada/anclada.
- Agua y piezas de barcos quedan excluidas. El servidor limita bombas activas y piezas afectadas por explosión para mantener el rendimiento.

## Actualizar en Termux

1. Detén AEmarcos con `CTRL + C`.
2. Guarda una copia de la carpeta `data` y extrae esta versión sobre el proyecto existente.
3. Inicia usando el supervisor:

```bash
cp -a ~/AEmarcos_2014/data ~/AEmarcos_data_backup_1970
cd ~/storage/downloads
unzip -o AEmarcos_2014_v1.9.70_BombPhysics.zip -d ~/AEmarcos_2014
cd ~/AEmarcos_2014
bash start-termux.sh
```

No borres `data`: conserva las cuentas, juegos y contenido publicado.

## Comprobación local

```bash
npm run check
node scripts/test-bomb-physics.js
```

La prueba de bomba valida el derrumbe de piezas ancladas conectadas y verifica que las piezas aisladas, el agua y las partes de barcos no sean alteradas.

## Corrección adicional: game.Broadcast en scripts Lua

La actualización corrige el registro de `game.Broadcast` en el entorno Lua de Studio. El método se vuelve a instalar después de cargar el código del creador y antes de ejecutar `onPlayerJoin`, para evitar que un script de inicialización deje la API ausente. Se aceptan ambas formas: `game.Broadcast("mensaje")` y `game:Broadcast("mensaje")`; también está disponible el alias `game.broadcast("mensaje")`.

Prueba específica: `node scripts/test-lua-broadcast.js`.
