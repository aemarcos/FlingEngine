# AEmarcos 2014 v1.9.46 — Wave emote corregido

Esta actualización continúa AEmarcos 2014 v1.9.45 JPG. Corrige el emote `wave`, que giraba el brazo derecho hacia dentro y abajo.

## Cambios

- **Saludo elevado:** el brazo derecho se levanta por encima de la cabeza.
- **Movimiento de saludo:** el brazo oscila suavemente de lado a lado mientras dura el emote.
- **Rigs de Studio:** el emote `wave` utiliza la misma pose elevada. Se movió el pivote al hombro y se compensó la posición local del brazo para conservar su ubicación normal cuando está quieto.
- **Compatibilidad:** no se modificaron las cuentas, mundos, amigos, grupos, mensajes, catálogo ni archivos de caras PNG/JPG/GIF.

## Actualizar en Termux

Haz una copia de seguridad de `data/` antes de actualizar.

```bash
cd ~/storage/downloads
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
unzip -o AEmarcos_2014_v1.9.46_WaveFix.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:wave
bash start-termux.sh
```

No borres `data/` al actualizar.

## Pruebas

`npm run test:wave` comprueba la rotación correcta, la elevación de la mano por encima de la cabeza durante todo el ciclo, la conservación de la pose quieta del rig de Studio y la retirada del ángulo defectuoso anterior.
