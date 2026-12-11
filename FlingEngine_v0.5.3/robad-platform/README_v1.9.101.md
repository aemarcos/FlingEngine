# Robad 2014 v1.9.101

## Seguridad reforzada

Esta versión endurece el servidor sin eliminar las funciones de avatares GLB, catálogo, compras, paquetes de animación, cuerpo R6 clásico, voz ni partidas de invitados.

- CORS ya no refleja automáticamente cualquier origen en Express; por defecto solo acepta el mismo origen. Los frontends adicionales se declaran en `AEMARCOS_ALLOWED_ORIGINS`.
- Las operaciones de escritura verifican el origen y bloquean solicitudes cross-site sin origen.
- Hay límites de solicitudes por IP para API, inicio de sesión, registro, subidas y conexiones Socket.IO.
- Los tokens de sesión vencidos o desconocidos ya no pueden abrir una conexión de juego autenticada. Los invitados todavía pueden entrar sin token.
- `data/sessions.json` guarda SHA-256 de los tokens, no los tokens utilizables. Las sesiones antiguas se migran automáticamente.
- Las cookies son `HttpOnly`, `SameSite=Lax` y añaden `Secure` cuando la conexión se reconoce como HTTPS.
- Las contraseñas de cuentas nuevas requieren 10-72 caracteres; las contraseñas existentes siguen siendo válidas para iniciar sesión.
- Se agregan cabeceras de seguridad, límite de JSON de 16 MB, límite de Socket.IO de 512 KB, tiempos máximos HTTP y permisos privados para archivos y directorios de datos.

Consulta `SECURITY.md` antes de publicar Robad en Internet. Para un dominio público necesitas un proxy HTTPS controlado por ti y configurar correctamente `AEMARCOS_TRUST_PROXY` y `AEMARCOS_ALLOWED_ORIGINS`.

## Instalar en Termux

Detén el servidor con `Ctrl + C`. Extrae encima del proyecto actual; no elimines `data/` ni `node_modules/`.

```bash
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
unzip -o ~/storage/downloads/Robad_2014_Security_v1.9.101.zip -d .
npm run check
npm run test:security
npm run test:creator-features
npm run test:robad-loading
node scripts/test-login-stability.js
bash start-termux.sh
```

Las pruebas automáticas no sustituyen una auditoría externa ni una prueba de penetración autorizada.
