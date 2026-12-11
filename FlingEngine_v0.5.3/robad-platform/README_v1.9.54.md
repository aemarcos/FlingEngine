# AEmarcos 2014 v1.9.54 — Shorts page-origin API fix

Esta versión corrige una causa por la que la publicación podía completarse, pero después mostrar `Failed to fetch`: la actualización del feed usaba `activeServerEndpoint`, que cambia al entrar al servidor de juego de un amigo.

## Cambios

- Se añadió `shortsApi()` para fijar feed, reacciones y comentarios al origen que entregó la página.
- La reproducción de videos y los enlaces compartidos usan ese mismo origen.
- Tras recibir confirmación HTTP de publicación, el Short se inserta inmediatamente en el feed local. Un fallo posterior al refrescar el feed ya no presenta falsamente la subida como fallida.
- Se actualizó la versión de diagnóstico a 1.9.54, la caché PWA a `v62` y el archivo JS a `client.js?v=1.9.54`.

## Por qué aparecía `Failed to fetch`

La subida ya llamaba al origen de la página, pero `publishShortVideo()` terminaba con `refreshShorts()`. Esa función utilizaba `api('/api/shorts')`, y `api()` dirigía las rutas relativas a `activeServerEndpoint`. Después de un failover a la partida de un amigo, el navegador podía intentar leer el feed desde ese servidor distinto.

## Actualizar en Termux

```bash
cd ~/storage/downloads
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
unzip -o AEmarcos_2014_v1.9.54_ShortsPageOriginFix.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:shorts-origin-api
npm run test:shorts-connection
npm run test:shorts
bash start-termux.sh
```

No borres `data/`: conserva cuentas, mundos, amigos, grupos, catálogo, caras, modelos y Shorts.
