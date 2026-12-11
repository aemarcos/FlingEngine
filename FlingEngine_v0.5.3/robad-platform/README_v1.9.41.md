# AEmarcos 2014 v1.9.41 — umbral de memoria de 1 TB

## Qué cambió

- El apagado preventivo ahora se configura en **953.674 MiB** (aprox. 1 TB decimal) tanto para RSS del proceso como para heap usado de Node.js.
- Se amplió el rango permitido de las variables `AEMARCOS_MAX_RSS_MB` y `AEMARCOS_MAX_HEAP_MB` para aceptar ese valor. El archivo `aemarcos.env.example` también muestra estos valores por defecto.
- Se eliminaron los topes artificiales `--max-old-space-size=384/512/768` de los scripts Termux, Ubuntu y Windows. Node usa ahora el límite de memoria que le proporciona su runtime y el sistema operativo.
- El cierre preventivo sigue requiriendo 3 mediciones consecutivas y guarda los índices antes de salir con código 75. El supervisor no reinicia automáticamente un cierre por memoria.

## Importante: RAM no es almacenamiento

El umbral de 1 TB queda configurado como solicitaste, pero un teléfono con 1 TB de almacenamiento normalmente no tiene 1 TB de RAM. En un teléfono, Android puede finalizar Termux mucho antes si el sistema se queda sin memoria; ninguna aplicación puede obligar al sistema operativo a reservar 1 TB de RAM. Node.js también puede tener un límite interno de heap dependiendo de la versión y de la memoria que detecte. Si ya tienes un `aemarcos.env` antiguo con valores explícitos como `512` o `320`, cámbialos a `953674`; las variables configuradas manualmente prevalecen sobre los valores por defecto.

Por tanto, este cambio elimina los umbrales preventivos bajos que podían cerrar AEmarcos a 512/320 MB y quita el límite artificial del script de arranque, pero no garantiza que el sistema operativo permita al proceso consumir 1 TB. Si Android lo mata, el supervisor registrará el código de salida y detendrá los reinicios repetidos para evitar un bucle.

## Variables opcionales

Termux/Ubuntu:

```bash
export AEMARCOS_MAX_RSS_MB=953674
export AEMARCOS_MAX_HEAP_MB=953674
export AEMARCOS_MEMORY_SAMPLES=3
export AEMARCOS_MEMORY_CHECK_MS=5000
bash start-termux.sh
```

Windows PowerShell:

```powershell
$env:AEMARCOS_MAX_RSS_MB='953674'
$env:AEMARCOS_MAX_HEAP_MB='953674'
.\start-windows.ps1
```

## Actualización en Termux

Detén el servidor anterior con `Ctrl+C` y ejecuta:

```bash
cd ~/storage/downloads
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
unzip -o AEmarcos_2014_v1.9.41.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:memory-guard
npm run test:memory-shutdown
npm run test:termux-supervisor
bash start-termux.sh
```

No borres `data/` ni `data/world-chunks/`.
