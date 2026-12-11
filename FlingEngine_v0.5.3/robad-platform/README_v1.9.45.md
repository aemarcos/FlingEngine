# AEmarcos 2014 v1.9.45 — Caras PNG/JPG/GIF de la comunidad

Esta actualización continúa la versión 1.9.44 Faces. Mantiene las cuentas, mundos, juegos, catálogo, grupos, mensajes y caras ya publicadas, y añade soporte completo para JPG en las caras de avatar.

## Novedades

- **Subir caras PNG, JPG o GIF:** cada cuenta puede publicar hasta 30 caras de hasta 3 MB cada una. El servidor valida el formato binario real, las firmas, las dimensiones y la proporción.
- **JPG auténticos:** se comprueba la cabecera JPEG y se extraen las dimensiones de los marcadores de imagen. El archivo se conserva como JPG, sin convertirlo a PNG.
- **GIF animado:** los GIF mantienen su animación sobre la cabeza del avatar.
- **Exportación original:** cada cara se descarga en su formato original con la extensión correcta `.png`, `.jpg` o `.gif`.
- **Compatibilidad:** las caras PNG/GIF de la versión 1.9.44 continúan cargando sin migración manual. Las nuevas caras JPG también permanecen guardadas después de reiniciar el servidor.

## Actualizar en Termux

Haz una copia de seguridad de `data/` antes de actualizar.

```bash
cd ~/storage/downloads
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
unzip -o AEmarcos_2014_v1.9.45_JPG.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:faces
npm run test:social-hub
bash start-termux.sh
```

No borres `data/` al actualizar. La carpeta `data/faces/` conserva los archivos originales y `data/faces.json` conserva el catálogo.

## Límites de archivos

Se aceptan PNG, JPG/JPEG y GIF, hasta 3 MB por archivo, con dimensiones entre 32 × 32 y 2048 × 2048 píxeles y una proporción máxima de 2:1. No se aceptan SVG ni archivos que solo declaren ser imágenes sin tener una estructura y firma compatibles.

## Pruebas

`npm run check` revisa la sintaxis. `npm run test:faces` comprueba firmas y dimensiones de PNG, JPG y GIF, rechaza archivos falsos, y verifica la compatibilidad del catálogo, la selección, exportación, la cara clásica y la interfaz.
