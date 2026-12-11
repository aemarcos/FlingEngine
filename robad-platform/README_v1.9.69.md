# AEmarcos Studio v1.9.69 — corrección de duración real de Shorts

## Corrección

- La comprobación de Shorts ya no entrega el MP4/WebM a FFprobe mediante `pipe:0`; primero guarda el video temporalmente en el directorio `data/` y FFprobe lo abre como archivo normal, lo que permite leer contenedores que necesitan búsqueda interna.
- El límite de espera de FFprobe aumenta de 7 a 30 segundos para evitar fallos en teléfonos Android más lentos.
- Se detecta FFprobe usando `FFPROBE_PATH`, el `PREFIX` de Termux y las rutas normales del sistema.
- La duración se obtiene primero del contenedor y, cuando no está disponible, de la pista de video. No se acepta como sustituto una duración inventada por el navegador.
- Los archivos temporales se eliminan tanto si la comprobación termina correctamente como si falla.
- Los errores indican si falta FFmpeg/FFprobe, si se agotó el tiempo o si el archivo no contiene una duración legible.
- Se conservan los límites de Shorts: MP4/WebM de 3 a 30 segundos y hasta 20 MB.

## Actualizar en Termux sin perder datos

1. Detén AEmarcos con `CTRL + C`.
2. Haz una copia de seguridad de `data/`.
3. Extrae este ZIP sobre la carpeta existente y vuelve a iniciar con el supervisor.

```bash
cd ~/storage/downloads
unzip -o AEmarcos_2014_v1.9.69_ShortsDurationFix.zip -d ~/AEmarcos_2014
cd ~/AEmarcos_2014
pkg install ffmpeg -y
bash start-termux.sh
```

No borres `~/AEmarcos_2014/data/`: contiene las cuentas, juegos, mensajes y archivos de Shorts.

## Comprobación

```bash
ffprobe -version
npm run test:video-duration
npm run test:shorts
```

La prueba de duración usa un FFprobe simulado y no modifica los datos del usuario.
