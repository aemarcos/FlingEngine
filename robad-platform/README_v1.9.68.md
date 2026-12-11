# AEmarcos Studio v1.9.68 — reinicio seguro y Shorts protegidos

## Correcciones

- El botón Reiniciar servidor apunta siempre al servidor que abrió esta página, no al servidor alternativo seleccionado para una partida.
- Antes del reinicio, el navegador espera a que termine una subida de Shorts que esté en curso.
- El servidor también cuenta solicitudes de subida activas y retrasa el cierre hasta que terminen (con un límite de seguridad de tres minutos).
- Si hay un archivo de video seleccionado, la página no se recarga después del reinicio: el archivo permanece seleccionado en el mismo navegador.
- El reinicio espera un nuevo identificador de arranque en `/healthz` antes de declarar que el servidor volvió.
- El reinicio desde el navegador solo se habilita cuando AEmarcos se inicia mediante un supervisor. En Termux, usa `bash start-termux.sh`; `node server.js` y `npm start` no pueden reiniciarse solos.
- El estado del servidor muestra el modo supervisor y la cantidad de subidas activas.

## Actualizar en Termux

Haz una copia de seguridad de `data/`, detén el proceso anterior con `CTRL + C` y extrae el ZIP sobre `~/AEmarcos_2014`. No borres `data/`.

```bash
cd ~/storage/downloads
unzip -o AEmarcos_2014_v1.9.68_RestartShortsFix.zip -d ~/AEmarcos_2014
cd ~/AEmarcos_2014
bash start-termux.sh
```

Mantén Termux ejecutándose. Comprueba el estado en `http://aema.localhost:8080/healthz`; una respuesta sana devuelve `ok: true`, `shuttingDown: false` y `supervised: true`.
