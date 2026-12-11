# AEmarcos 2014 v1.9.76 — Session Restore Fix

## Corrección principal

La sesión restaurada desde `localStorage` ya no vuelve a entrar automáticamente al último mundo. Antes, `boot()` ejecutaba `connectToGame(currentGameId)` después de `/api/me`, incluso sin que el usuario hubiera pulsado Jugar. En teléfonos Android, ese reingreso podía volver a inicializar el renderizador 3D y provocar que el navegador cerrase y reabriese la página.

## Cambios

- El inicio de sesión ya no solicita fullscreen.
- El inicio de sesión ya no carga simultáneamente catálogo, caras, amigos, grupos y lista de juegos.
- La conexión social se inicia al abrir Amigos, Grupos o Mensajes.
- La página restaura la cuenta sin entrar al último mundo automáticamente.
- Solo un enlace explícito `/game/:id` o `?game=...` inicia una partida automáticamente.
- Se invalida la caché del service worker (`aemarcos-shell-v83`) y se cambia la versión de la URL del cliente.

## Pruebas

Ejecutar:

```bash
npm run check
npm run test:login-stability
npm run test:apk-engine
npm run test:rbxmesh
```

La prueba estática confirma que la autenticación y la restauración de sesión no lanzan unirse a un mundo automáticamente. La ejecución en el navegador Android real todavía debe verificarse en el dispositivo.
