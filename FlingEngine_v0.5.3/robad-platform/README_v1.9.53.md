# AEmarcos 2014 v1.9.53 — Shorts same-origin upload fix

Esta versión corrige la publicación de Shorts usando exclusivamente el servidor que entregó la página. Ya no utiliza el servidor activo de la partida, que puede cambiar al unirse al juego de un amigo.

## Cambios

- Antes de subir, consulta `/api/shorts/upload-check` y verifica que el proceso activo sea la versión `1.9.53` en el puerto de la página.
- La subida usa `XMLHttpRequest` y envía el archivo MP4/WebM como datos binarios, sin Base64.
- La URL de subida se construye siempre desde `window.location.origin`; no se envía accidentalmente al servidor alterno de una partida.
- Se muestra el progreso de subida y se distingue entre error HTTP, pérdida de conexión, timeout y sesión caducada.
- Se conservan el archivo seleccionado y la posibilidad de reintentar si falla.
- El servidor incluye `GET /api/shorts/upload-check` para confirmar versión, puerto y ruta de subida.
- Se actualiza la caché PWA a `v61`.

## Diagnóstico rápido

Abre estas direcciones en el mismo navegador donde usas AEmarcos:

- `http://aema.localhost:8080/healthz` debe responder `ok: true`.
- `http://aema.localhost:8080/api/shorts/upload-check` debe mostrar `version: "1.9.53"` y `port: 8080`.

Si la segunda dirección muestra otra versión o puerto, hay otro proceso o una carpeta antigua ejecutándose.

## Actualizar en Termux

```bash
cd ~/storage/downloads
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
unzip -o AEmarcos_2014_v1.9.53_ShortsSameOriginFix.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:shorts-connection
npm run test:shorts
bash start-termux.sh
```

No borres `data/`: ahí se guardan cuentas, mundos, grupos, catálogo, caras y Shorts.
