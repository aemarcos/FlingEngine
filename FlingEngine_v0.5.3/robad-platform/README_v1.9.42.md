# AEmarcos 2014 v1.9.42 — watchdog de 67 segundos

## Recuperación al entrar en AEmarcos Baseplate

El watchdog anterior de 20 segundos podía interpretar como bloqueo algunas cargas pesadas al entrar a una experiencia. Esta versión espera **67 segundos** sin una respuesta válida antes de actuar y consulta un endpoint ligero (`/healthz`) que no enumera salas ni inspecciona sectores del mundo.

Secuencia exacta:

1. El servidor deja de responder; el supervisor mide desde la última respuesta correcta.
2. Al alcanzar 67 segundos, Termux/Ubuntu/Windows intenta un único reinicio del proceso `node server.js`.
3. Si el servidor reiniciado continúa sin responder durante otros 67 segundos, el supervisor lo cierra y no intenta un tercer arranque automático.
4. Si el servidor vuelve a responder de forma continua durante 15 segundos, la protección se rearma para un fallo futuro independiente.
5. El cierre por presión de memoria (código 75) continúa sin reinicio automático.

El supervisor de Windows también comprueba `/healthz` y sigue la misma secuencia de recuperación.

## Instalación en Termux

```bash
cd ~/storage/downloads
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
unzip -o AEmarcos_2014_v1.9.42.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:supervisor-recovery
npm run test:termux-supervisor
npm run test:social
npm run test:studio-tools
bash start-termux.sh
```

No borres `data/` ni `data/world-chunks/` al actualizar.

## Configuración

`AEMARCOS_UNRESPONSIVE_SECONDS` cambia el tiempo de espera (67 por defecto). `AEMARCOS_WATCHDOG_HEALTHY_RESET_SECONDS` indica cuántos segundos de respuesta estable (15 por defecto) permiten rearmar la recuperación.
