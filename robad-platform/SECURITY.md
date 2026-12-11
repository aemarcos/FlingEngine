# Seguridad de Robad 1.9.101

Esta actualización añade controles en la aplicación. No existe una garantía de que un sitio sea imposible de vulnerar; la seguridad también depende del servidor donde se publique, HTTPS, las actualizaciones y el manejo de secretos.

## Controles incluidos

- CORS de mismo origen por defecto; los orígenes externos deben declararse explícitamente en `AEMARCOS_ALLOWED_ORIGINS`.
- Validación estricta del origen en API/Socket.IO y comprobación `Sec-Fetch-Site` para solicitudes de escritura sin encabezado Origin, reduciendo solicitudes CSRF.
- Límites por IP para API, inicios de sesión, registros, subidas y nuevas conexiones Socket.IO.
- Rechazo de tokens ausentes, inválidos o vencidos en conexiones autenticadas y en el chat social. El acceso de invitado al juego sigue disponible sin token.
- Identificadores de sesión guardados como SHA-256 en `data/sessions.json`; las sesiones antiguas se migran al iniciar el servidor.
- Cookies `HttpOnly`, `SameSite=Lax` y `Secure` cuando Express detecta HTTPS.
- Contraseñas nuevas de 10 a 72 caracteres. Las cuentas existentes pueden iniciar sesión con su contraseña anterior.
- Cabeceras `nosniff`, `SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy` y directivas CSP de encuadre/objetos/base.
- JSON ordinario limitado a 16 MB, paquetes Socket.IO limitados a 512 KB y límites de tiempo HTTP.
- Directorios de datos con permisos privados (`0700`) y archivos JSON con permisos privados (`0600`) en sistemas compatibles.

## Configuración recomendada

Robad funciona detrás de un proxy HTTPS de confianza o en una red local. No expongas el puerto HTTP 8080 directamente a Internet como si fuera HTTPS.

Si Termux está detrás de un único proxy inverso que termina TLS y reenvía las peticiones a Robad, configura en `aemarcos.env`:

```bash
AEMARCOS_TRUST_PROXY=1
AEMARCOS_ALLOWED_ORIGINS=https://tu-dominio-real.example
AEMARCOS_PUBLIC_URL=https://tu-dominio-real.example
```

`AEMARCOS_TRUST_PROXY=1` solo debe activarse si el proceso está detrás de un proxy inverso controlado por ti, que sobrescribe los encabezados `X-Forwarded-*`. No lo actives si los usuarios pueden conectarse directamente al puerto Node y enviar esos encabezados.

Si utilizas varios frontends de confianza, sepáralos con comas en `AEMARCOS_ALLOWED_ORIGINS`. Se aceptan solo orígenes HTTP/HTTPS sin rutas; usa HTTPS para cualquier dominio público. El mismo origen del servidor se permite automáticamente.

Mantén `AEMARCOS_OWNER_REGISTER_KEY` y `AEMARCOS_CLUSTER_SECRET` fuera del código, no los compartas y usa claves aleatorias largas. El secreto de clúster debe ser de al menos 32 bytes aleatorios y solo compartirse entre servidores que controles.

## Límites que siguen aplicando

- El limitador de solicitudes está en memoria: se reinicia al reiniciar Node y no comparte contadores entre servidores del clúster.
- El token de acceso también lo conserva el cliente web en el almacenamiento local para mantener compatibilidad con clientes y Socket.IO. Los hashes en `sessions.json` no impiden el robo de un token desde un dispositivo comprometido o por una vulnerabilidad XSS.
- La aplicación no sustituye un firewall, protección DDoS del proveedor, monitorización, copias de seguridad ni revisión periódica de dependencias.
- Las subidas de archivos siguen necesitando moderación y revisión de contenido; la validación de formato no demuestra que un archivo sea seguro en cualquier visor 3D.

## Prueba local

```bash
npm run check
npm run test:security
npm run test:creator-features
```

Antes de una publicación pública, prueba el inicio de sesión, carga de catálogo, chat, voz, compras y partidas desde dos dispositivos detrás del proxy HTTPS configurado.
