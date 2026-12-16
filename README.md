# RobadMine Java Edition

RobadMine es un prototipo de juego de bloques 3D independiente para Android. El motor de renderizado está escrito en **Java con OpenGL ES 2.0** mediante \`GLSurfaceView\`. No usa HTML ni un WebView para dibujar el mundo.

## Lo que incluye esta versión

- Generación procedural con semilla aleatoria: terreno de 48×48 bloques, colinas, playas, cuevas, minerales, árboles y cerdos.
- 16 materiales pixel-art: césped, tierra, piedra, arena, troncos, tablones, hojas, agua, carbón, ladrillos, nieve, grava, adoquín, roca base, mineral y vidrio. El atlas se genera en Java al iniciar el motor y queda dentro del APK.
- Cámara en tercera persona que gira 360° horizontalmente y se inclina verticalmente con gestos de arrastre.
- Controles táctiles: cuatro direcciones, salto, romper y colocar bloques.
- Caminar y correr con balanceo de brazos y piernas. El salto no tiene una pose animada independiente.
- Inventario de 36 espacios y barra rápida de 9 espacios; cantidades y selección se guardan localmente.
- Modo offline con guardado de mundos por nombre y semilla.
- Servidores públicos: cada anfitrión crea un mundo desde el teléfono, recibe un código y aparece en el directorio público. Los demás pueden entrar desde la lista o con el código.
- Relay de juego por HTTPS: los teléfonos hacen conexiones salientes al relay público, por lo que los jugadores no necesitan conocer una IP privada ni abrir un puerto de router.

## Compilar el APK

1. Abre la rama \`robadmine-java\` en GitHub.
2. Entra en **Actions → RobadMine Android APK**.
3. Descarga el artefacto \`RobadMine-debug-apk\`.
4. El archivo resultante es \`app-debug.apk\`.

El workflow compila Android y también empaqueta el servidor Java del directorio público.

## Activar el directorio y relay públicos

El servicio está en \`server-directory/\` y se despliega como Docker Web Service usando \`render.yaml\`.

1. En Render, elige **New → Blueprint** y conecta este repositorio.
2. Selecciona la rama \`robadmine-java\`.
3. Render detecta \`render.yaml\` y construye el servicio \`robadmine-directory\`.
4. Copia la URL HTTPS que te asigne Render.
5. Abre RobadMine → **Ajustes de red** y pega esa URL.
6. Desde entonces, **Crear servidor público** anuncia el mundo y **Lista de servidores públicos** muestra las salas activas.

La lista pública y el relay son el mismo servicio. No hace falta instalar Termux ni abrir puertos en el router.

## Cómo funciona el modo público

El móvil que crea el servidor ejecuta la simulación del mundo y mantiene abierta la app. El relay HTTPS, alojado públicamente, pasa posiciones de jugadores y cambios de bloques entre dispositivos. La lista solo anuncia salas con anfitrión activo; las salas caducan cuando el anfitrión deja de enviar latidos.

**Importante:** si Android cierra RobadMine o el anfitrión pierde Internet, la partida termina. El servicio de Render guarda las salas en memoria, así que un reinicio o despliegue también cierra las salas activas.

## Alcance actual y cosas que aún no son Minecraft completo

Es una base jugable, no una copia del motor de Mojang. El mundo es finito (48×48), los cerdos son mobs básicos, el inventario todavía no tiene sistema de fabricación, herramientas o armaduras, y la sincronización pública transmite posiciones y cambios de bloques. Aún faltan mundos infinitos por chunks, IA avanzada de animales, iluminación dinámica, sonidos, guardado de mundos en el servidor relay y medidas anti-trampas más completas.
