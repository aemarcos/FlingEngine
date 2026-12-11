# AEmarcos 2014 v1.9.65

Esta versión incorpora funciones sociales y de progresión inspiradas en plataformas de experiencias: favoritos por cuenta, historial de experiencias recientes, insignias persistentes, clasificación por tiempo jugado y emotes sincronizados entre jugadores.

## Novedades

- Favoritos de experiencias: usa ☆ FAVORITO en las tarjetas de Juegos.
- Insignias: Primeros pasos, Explorador, Buena compañía, Creador, Coleccionista y Maratonista.
- Historial: muestra las últimas experiencias jugadas en Logros.
- Clasificación: compara minutos de juego y partidas registradas.
- Emotes sincronizados: wave, cheer y dance se transmiten a los demás jugadores con control de frecuencia en el servidor.
- La información nueva se guarda dentro de cada cuenta existente en `data/accounts.json`; no se reemplazan cuentas, juegos, Shorts, mensajes ni archivos del proyecto anterior.

## Actualizar en Termux

1. Detén el servidor con `CTRL + C`.
2. Conserva la carpeta `data/` y crea una copia de seguridad antes de actualizar.
3. Extrae este ZIP sobre la carpeta anterior, reemplazando los archivos de la aplicación. No borres `data/`.
4. Ejecuta `bash start-termux.sh`.

## Verificación

- `npm run check` valida la sintaxis de servidor, cliente y pruebas.
- `npm run test:progression` comprueba desbloqueo de insignias, favoritos, historial, tiempo de juego y validación de emotes.

Estas funciones son implementaciones propias de AEmarcos inspiradas en mecánicas comunes de plataformas de juegos; no conectan con los servicios internos de Roblox.
