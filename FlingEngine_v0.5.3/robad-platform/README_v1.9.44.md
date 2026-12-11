# AEmarcos 2014 v1.9.44 — Caras PNG/GIF de la comunidad

Esta actualización continúa la versión 1.9.43 Social. Mantiene las cuentas, mundos, juegos, catálogo, grupos y mensajes guardados, e incorpora caras personalizadas de avatar.

## Novedades

- **Cabeza clásica sin cara fija:** se quitaron los ojos y la boca 3D que aparecían por defecto. La cabeza queda lisa cuando el jugador no tiene una cara equipada.
- **Subir caras PNG o GIF:** cada cuenta puede publicar hasta 30 caras de hasta 3 MB cada una, con nombre propio. El servidor valida el tipo real del archivo, sus firmas y sus dimensiones.
- **GIF animado en el avatar:** las imágenes GIF se vuelven una textura actualizable sobre el frente de la cabeza; no se congelan en el primer fotograma.
- **Cara clásica comunitaria:** la primera publicación cuyo nombre sea exactamente “Cara clásica” se guarda como cara predeterminada. Se equipa automáticamente a las cuentas que no hayan elegido una cara distinta ni hayan seleccionado “Dejar cabeza sin cara”. La persona que la publica también la equipa.
- **Equipar o quitar:** los jugadores pueden usar cualquier cara pública de la lista o dejar la cabeza completamente lisa.
- **Exportar:** cada tarjeta ofrece exportar el archivo original en su formato. Los GIF conservan la animación y los PNG conservan la transparencia.
- **Cambios en vivo:** si alguien publica, cambia o quita su cara mientras está en un juego, los demás jugadores reciben la actualización.
- **Persistencia:** caras y selección de perfil se guardan en `data/faces/`, `data/faces.json` y `data/accounts.json`.

## Instalar en Termux

Haz una copia de seguridad de `data/` antes de actualizar.

```bash
cd ~/storage/downloads
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
unzip -o AEmarcos_2014_v1.9.44_Faces.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:faces
npm run test:social-hub
bash start-termux.sh
```

No borres `data/` al actualizar. La carpeta `data/faces/` se crea automáticamente si todavía no existe.

## Límites de archivos

Solo PNG y GIF, hasta 3 MB por archivo, con dimensiones entre 32 × 32 y 2048 × 2048 y una proporción máxima de 2:1. No se aceptan JPEG, SVG ni archivos que solo declaren ser imágenes sin tener la firma binaria correspondiente.

## Pruebas

`npm run check` revisa la sintaxis. `npm run test:faces` comprueba la validación de PNG/GIF, la cara clásica, la exportación, el equipamiento, las actualizaciones en vivo y la interfaz. Los tests sociales y anteriores siguen incluidos.
