# AEmarcos Studio v1.9.71 — Emotes de la comunidad y gráficos realistas

## Creador de emotes animados

- Entra en **Catálogo** y abre **Studio de emotes animados**.
- Escribe un nombre, ajusta la duración (0,5–10 segundos) y crea poses con los controles de brazos, piernas, torso y cabeza.
- Cambia el tiempo de la pose y pulsa **Capturar pose**. Guarda al menos dos poses en tiempos diferentes.
- Pulsa **Reproducir** para revisar la animación en el visor 3D.
- Publica el emote con precio de 0 a 10 000 ACoins. El creador recibe la propiedad automáticamente.
- Los demás usuarios pueden probar la animación, comprarla y equiparla. Durante una partida, el botón **EMOTE** reproduce el emote equipado.
- Las animaciones se validan en el servidor: máximo 24 poses, 10 segundos y rotaciones acotadas. Cada usuario puede publicar hasta 30 emotes.

Las poses usan el rig clásico R6. No requieren subir archivos ejecutables ni modelos GLB: el catálogo guarda datos numéricos de keyframes.

## Gráficos realistas

Se añadió la opción **REALISTA** al menú gráfico. Activa materiales PBR para las piezas clásicas, tone mapping ACES, iluminación direccional de relleno y contraluz, sombras suaves de 2048×2048 y mayor resolución interna. Consume más GPU, RAM y batería; en móviles lentos se recomienda **MÁXIMO** o **MEDIO**.

## Instalación en Termux

1. Detén el servidor con `CTRL + C`.
2. Conserva una copia de tus datos y extrae el ZIP sobre `~/AEmarcos_2014`.
3. Inicia mediante el supervisor:

```bash
cp -a ~/AEmarcos_2014/data ~/AEmarcos_data_backup_1971
cd ~/storage/downloads
unzip -o AEmarcos_2014_v1.9.71_CommunityEmotes_RealisticGraphics.zip -d ~/AEmarcos_2014
cd ~/AEmarcos_2014
bash start-termux.sh
```

No borres `data`: ahí se guardan las cuentas, experiencias, catálogo, Shorts y mensajes. Los emotes publicados quedan almacenados dentro de `data/catalog.json`.

## Pruebas

```bash
npm run check
npm run test:emote-pipeline
```

Las pruebas comprueban la normalización de keyframes, límites de duración y articulaciones, publicación, propiedad, equipación, difusión multijugador, controles del editor, modo realista y sincronización de caché. Hace falta probar el visor WebGL y la publicación multijugador desde el dispositivo Android.
