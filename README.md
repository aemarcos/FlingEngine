# RobadMine Java Edition

Proyecto Android independiente de bloques 3D, escrito en Java y OpenGL ES 2.0.

## Incluye
- Modo offline: mundo local guardado en el almacenamiento privado de la app.
- Mundo de bloques 3D, personaje clásico azul y amarillo, movimiento, salto, romper y colocar bloques.
- Crear servidor desde el teléfono en TCP 25575.
- Unirse por IP y puerto.
- Directorio público opcional para anunciar anfitriones y listar servidores activos.
- GitHub Actions compila el APK Debug automáticamente.

## Compilar en GitHub
La automatización usa android-actions/setup-android v4 y Gradle 8.13.
El workflow localiza el SDK Manager del runner antes de aceptar licencias e instalar API 36.
1. Sube esta rama o haz un Pull Request.
2. Abre Actions > Build RobadMine APK.
3. Descarga el artefacto RobadMine-debug-apk.
4. El APK está en app/build/outputs/apk/debug/app-debug.apk.

## Directorio público (opcional)
La app puede jugar offline y por IP sin directorio. Para la lista mundial, despliega server-directory como Docker Web Service en Render. Añade la URL HTTPS en Ajustes dentro de la app.
El directorio solo guarda IP/puerto y el número de jugadores con un heartbeat temporal. No aloja mundos ni retransmite el tráfico del juego.

## Conexión multijugador
- En la misma Wi-Fi: el anfitrión elige Crear servidor y comparte su IP local:25575.
- Por Internet: el anfitrión necesita una IP pública con el puerto TCP 25575 accesible y reglas de firewall/port-forwarding. Las redes móviles suelen usar CGNAT y no permiten conexiones entrantes directas. Para soportar esas redes habrá que añadir un relay/NAT traversal; esta versión no lo incluye.
- El anfitrión debe mantener RobadMine abierto. Si Android suspende o cierra la aplicación, la partida termina.

## Seguridad y alcance de esta versión
Es una primera versión experimental. El protocolo TCP no está cifrado ni autenticado; úsalo en redes de confianza. No introduzcas contraseñas ni datos privados. El servidor tiene un máximo anunciado de 8 jugadores. El sistema no tiene todavía cuentas, chat, inventario persistente por jugador, anticheat ni transferencia de mundos entre anfitriones.
