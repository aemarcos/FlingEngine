# Publicar el panel web de Robad desde Termux

Este modo publica el sitio web, las rutas REST y Socket.IO mediante un enlace HTTPS temporal. El teléfono Android sigue ejecutando Node.js y conserva los datos localmente. No requiere abrir puertos en el router.

## Preparación

Instala el conector de Cloudflare en Termux:

```bash
pkg install cloudflared -y
```

Detén primero una sesión local anterior de Robad con `CTRL+C`. Después inicia el proyecto desde su carpeta:

```bash
ROBAD_PUBLIC_PANEL=1 bash ./start-all-termux.sh 7777
```

El terminal mostrará dos direcciones. Comparte la dirección del panel o la que termina en `/studio`. Mantén Termux y el proceso abiertos mientras las personas se conectan.

## Qué queda público

- El sitio web de Robad.
- Studio en `/studio`.
- La API REST usada por el sitio.
- Socket.IO del sitio web, incluido el tráfico WebSocket.

El servidor web escucha únicamente en `127.0.0.1` en este modo. Cloudflared crea la conexión saliente y reenvía el tráfico HTTPS al teléfono. El proxy de confianza se habilita solo en el modo de túnel.

## Qué NO queda público todavía

El servidor de juego nativo C++ en el puerto TCP 7777 no se publica mediante este Quick Tunnel. El APK actual se conecta a ese servidor usando TCP directo y no incorpora el cliente `cloudflared`. Por tanto, este cambio hace público el panel web, pero no permite todavía que jugadores externos entren a partidas nativas desde Internet.

Para publicar el multijugador nativo hará falta un transporte compatible con el APK, por ejemplo un puente autenticado TLS/WebSocket y cambios coordinados en el cliente Android y el servidor. No abras el puerto TCP actual directamente mientras la autenticación nativa no esté reforzada.

## Límites del enlace de prueba

El dominio `trycloudflare.com` se asigna automáticamente, cambia al crear otro túnel y deja de funcionar cuando se detiene el proceso. Quick Tunnels están pensados para pruebas y desarrollo; para una dirección permanente se necesitará un dominio conectado a un túnel administrado.

Documentación oficial:
- https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/
- https://developers.cloudflare.com/tunnel/concepts/routing/
