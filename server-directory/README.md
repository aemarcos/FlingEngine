# RobadMine Public Directory + Relay

Servicio Java 21 que ofrece:
- \`GET /api/servers\`: lista pública de salas alojadas por jugadores.
- \`POST /api/relay/register\`: crea un servidor público y devuelve código + token privado del anfitrión.
- \`POST /api/relay/join\`: entra a una sala con código.
- \`POST /api/relay/event\`: transmite posiciones y cambios de bloques.
- \`GET /api/relay/poll\`: recibe eventos pendientes.
- \`POST /api/relay/leave\`: cierra una sesión o un servidor.

## Despliegue

El Blueprint de Render está en \`../render.yaml\`. Selecciona la rama \`robadmine-java\` al crear el Blueprint. Render compila el Dockerfile de esta carpeta y expone el servicio por HTTPS.

## Conectividad pública

El móvil anfitrión y los jugadores hacen conexiones HTTPS salientes al relay. No se publican direcciones IP privadas ni se necesita port forwarding en el router. El dispositivo anfitrión sigue ejecutando la simulación y debe mantener RobadMine abierto.

Las salas y eventos se guardan en memoria y caducan a los 90 segundos si el anfitrión deja de hacer polling. Reiniciar el servicio termina todas las salas. Este es un relay experimental con autenticación por token de sala/jugador; no es todavía una infraestructura comercial de gran escala.
