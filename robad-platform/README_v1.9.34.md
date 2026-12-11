# AEmarcos 2014 v1.9.34 — Cierre preventivo por memoria

## Protección automática de memoria

AEmarcos supervisa el uso real de memoria del proceso Node.js y se cierra de forma controlada si supera los umbrales durante tres mediciones consecutivas.

Valores predeterminados:

- RSS del proceso: 512 MB.
- Heap utilizado de Node.js: 320 MB.
- Intervalo de medición: 5 segundos.
- Muestras consecutivas requeridas: 3 (aproximadamente 15 segundos de presión continua).

Al detectar presión sostenida:

1. El servidor deja de aceptar solicitudes y nuevas conexiones Socket.IO.
2. Envía un aviso de cierre a los jugadores conectados.
3. Vuelve a guardar cuentas, sesiones, catálogo e índice de juegos.
4. Cierra las conexiones y sale con código 75.
5. El supervisor reconoce ese código y NO reinicia el servidor automáticamente. Hay que liberar memoria y volver a ejecutar `bash start-termux.sh`.

Los cambios de sectores de mundos ya se escriben de forma atómica al guardarse desde Studio. Si Android mata Node con SIGKILL (código 137), el propio proceso no puede ejecutar código de cierre; los datos confirmados en disco permanecen guardados. El supervisor detecta 137/134 y se detiene para evitar un bucle de reinicios por falta de memoria.

## Configuración opcional

Antes de iniciar el servidor puedes cambiar los límites en Termux:

```bash
export AEMARCOS_MAX_RSS_MB=512
export AEMARCOS_MAX_HEAP_MB=320
export AEMARCOS_MEMORY_SAMPLES=3
export AEMARCOS_MEMORY_CHECK_MS=5000
bash start-termux.sh
```

No aumentes los límites si Android ya está cerrando Termux por falta de memoria. Para teléfonos con menos RAM, puedes bajar por ejemplo RSS a 420 MB y heap a 260 MB.

## Supervisor Termux

- Conserva el chequeo de salud de 20 segundos para procesos bloqueados.
- Reinicia fallos normales de forma controlada, como máximo 3 veces en 5 minutos.
- No reinicia el cierre preventivo por memoria (código 75).
- No reintenta automáticamente tras SIGKILL o fallo fatal de V8 (códigos 137/134).
- `Ctrl+C` solicita un cierre limpio.

## Actualizar

Detén el servidor anterior con `Ctrl+C`, descarga el ZIP en Descargas y ejecuta:

```bash
cd ~/storage/downloads
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
unzip -o AEmarcos_2014_v1.9.34.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:memory-guard
npm run test:memory-shutdown
npm run test:termux-supervisor
bash start-termux.sh
```

No borres `data/` ni `data/world-chunks/`; allí viven las cuentas y experiencias.

## Verificación

Las pruebas automatizadas validan los umbrales RSS/heap, muestreo consecutivo, reinicio del contador al bajar memoria, apagado preventivo, persistencia de índices, rechazo de conexiones nuevas y ausencia de reinicio automático por código 75. También se ejecutaron las pruebas previas de Studio, chunks, barco, colisiones, Fling, Murder Mystery y HTTPS.
