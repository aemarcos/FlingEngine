# AEmarcos 2014 v1.9.75 — Login Stability Patch

Esta actualización corrige el flujo de inicio de sesión en Android.

## Cambio principal

Después de autenticar, AEmarcos ya no entra automáticamente en el último mundo guardado. El inicio de sesión termina, conserva el token y actualiza los paneles de cuenta. El jugador pulsa **Jugar** para cargar una experiencia cuando esté listo.

La conexión social se mantiene. Las actualizaciones opcionales de catálogo, caras, Studio, amigos, grupos y experiencias se ejecutan sin convertir un fallo secundario en un fallo de autenticación.

Este cambio evita que un mundo 3D pesado se cargue justo al iniciar sesión. No demuestra por sí solo que cualquier reinicio externo de Android/Termux esté resuelto; si el proceso Node o el navegador se cierra por otra causa, habrá que revisar sus registros.

## Actualización en Termux

Haz una copia de seguridad de `data/` y `aemarcos.env` antes de extraer el ZIP sobre la carpeta existente.

```bash
cd ~/AEmarcos_2014
cp -a data "data-backup-$(date +%Y%m%d-%H%M%S)"
```

Después extrae el ZIP desde Descargas, ejecuta `npm run check` y `bash start-termux.sh`.
