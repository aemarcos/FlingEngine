# AEmarcos 2014 v1.9.51 — Shorts direct upload fix

Esta versión corrige la publicación de Shorts en Android.

## Qué se corrigió

- Los videos MP4 y WebM se envían como archivo binario directo al servidor Termux.
- Ya no se convierten a Base64 en el navegador antes de subirlos, reduciendo copias temporales de memoria.
- La carga de Shorts usa `/api/shorts/upload`; la ruta JSON/Base64 anterior se mantiene para clientes antiguos.
- El error del lector de archivos ahora indica qué archivo falló. Un problema al leer un video ya no se muestra como un error de miniatura.
- Se conserva la duración de 3 a 15 segundos y el límite de 20 MB, comprobados también por el servidor.
- Se actualiza la caché PWA para que Android no siga usando el JavaScript anterior.

## Actualizar en Termux

Antes de extraer el ZIP, conserva los datos existentes:

```bash
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
cd ~/storage/downloads
unzip -o AEmarcos_2014_v1.9.51_ShortsUploadFix.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:shorts
npm run test:community-ugc
bash start-termux.sh
```

No borres `data/`: allí se guardan las cuentas, mundos, grupos, catálogo, caras y Shorts.

## Nota de compatibilidad

La interfaz nueva usa la subida binaria directa. La ruta antigua `/api/shorts` sigue disponible temporalmente para versiones anteriores. La validación del servidor acepta únicamente MP4/WebM reales y comprueba el tamaño y la duración.
