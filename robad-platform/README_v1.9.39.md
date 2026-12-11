# AEmarcos 2014 v1.9.39 — Fling probabilístico

## Nuevos comportamientos

- **Caída alta:** conserva el sorteo aleatorio del servidor. Cuando el sorteo activa Fling, hay dos resultados posibles: 38% de tropiezo/rodamiento físico hacia el suelo y 62% del lanzamiento cohete de hasta 80 unidades/segundo.
- **Golpe frontal de cabeza/cara:** se mide la velocidad dirigida hacia el bloque, usando tanto la velocidad aceptada como la intención de movimiento. A partir de 6.2 unidades/segundo calcula una probabilidad dinámica (18% inicial, aumenta con la velocidad hasta 78%). Si se activa, puede causar un tropiezo físico hacia atrás (38%) o un vuelo fuerte hacia atrás (62%). Un roce lateral no cuenta como golpe frontal.
- **Empujón rápido entre jugadores:** la velocidad del empujador debe llegar a 7.8 unidades/segundo. El servidor realiza un sorteo dinámico (22% inicial, aumenta hasta 78%). Si se activa, el jugador empujado sale hacia atrás, alejándose del empujador. Caminar normalmente mantiene el empuje suave.

Todos los movimientos son simulados por velocidad, gravedad, rotación y colisiones. No se cambia instantáneamente la posición del avatar. Hay enfriamientos para limitar activaciones repetidas.

## Actualización

```bash
cd ~/storage/downloads
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
unzip -o AEmarcos_2014_v1.9.39.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:fling-probability
npm run test:head-impact
npm run test:fall-fling
npm run test:player-contact
npm run test:orbit-push
bash start-termux.sh
```

No borres `data/` ni `data/world-chunks/`.

## Pruebas

Las pruebas automatizadas validan los umbrales, las tiradas aleatorias, los dos resultados de caída, el golpe frontal, el empujón hacia atrás alejándose del jugador que empuja y la recepción del modo físico en el cliente. Falta validar el vuelo y la sincronización dentro de una partida real con dos dispositivos.
