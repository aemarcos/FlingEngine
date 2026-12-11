# AEmarcos 2014 v1.9.52 — Shorts connection fix

Esta versión corrige errores de conexión durante la publicación de Shorts.

## Cambios

- La subida intenta primero el servidor activo y, si la conexión de red falla, vuelve a intentar con el servidor que entregó la página.
- Rechaza destinos HTTP inseguros cuando la página está abierta por HTTPS, evitando bloqueos de contenido mixto.
- Añade timeout de 120 segundos para conexiones lentas y mensajes claros para servidor apagado, ruta inexistente o límite de tamaño.
- Conserva el video seleccionado después de un error de conexión para permitir reintentar.
- Añade caché PWA `v60` y actualiza la versión del proyecto a `1.9.52`.
- El servidor anuncia el tiempo de caché de preflight CORS para reducir solicitudes OPTIONS repetidas.

## Actualizar en Termux

```bash
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
cd ~/storage/downloads
unzip -o AEmarcos_2014_v1.9.52_ShortsConnectionFix.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:shorts
bash start-termux.sh
```

No borres `data/`: allí se guardan cuentas, mundos, grupos, catálogo, caras y Shorts.

## Nota de diagnóstico

Si la conexión falla con todos los destinos, el mensaje ahora muestra el host al que se intentó conectar y recuerda comprobar que el servidor Termux siga activo. El video permanece seleccionado para volver a intentarlo.
