# RobadMine Java Edition 0.4.0

RobadMine es un juego sandbox voxel original para Android, inspirado en juegos de construcción por bloques. No contiene código fuente, texturas, modelos, sonidos ni otros recursos propietarios de Mojang.

## Motor Android

- Aplicación Java con Android Framework y renderizador OpenGL ES 2.0 mediante GLSurfaceView. No usa HTML ni WebView para dibujar el mundo.
- Terreno procedural de 64 × 64 bloques con llanuras, bosques, biomas secos y tierras altas nevadas; colinas, pequeñas cuevas, carbón y hierro.
- Aldea generada con cinco casas, caminos, ventanas y siete aldeanos con profesiones visibles.
- Fauna: cerdos, vacas, ovejas, gallinas y caballos. Las criaturas caminan, se detienen y tienen ciclos de patas; el relay público sincroniza las posiciones de criaturas del anfitrión.
- Personaje voxel con ciclos de caminar y correr y sin pose especial de salto.
- Cámara orbital, controles táctiles, apuntado a bloques, colocar y romper, inventario de 36 espacios y barra rápida de 9.
- Sombreado direccional por caras, sol/nubes y sombras suaves de contacto bajo el jugador y las criaturas cercanas.
- Los mundos offline guardan bloques localmente y se vuelven a cargar con su semilla.
- Multijugador público mediante relay HTTPS. El teléfono anfitrión ejecuta la simulación; el relay transmite movimiento, cambios de bloques y posiciones de criaturas.

## Paquetes de texturas

RobadMine admite paquetes de recursos de datos con extensión .rpack, no JARs ejecutables arbitrarios. En el menú principal pulsa **Paquetes de texturas** y selecciona un ZIP. Debe contener:

- pack.json con los campos format: 1 y name: "Mi paquete".
- atlas.png, una imagen PNG de 128 × 128 organizada como atlas de 4 × 4 texturas.

Consulta MODDING.md para ver las coordenadas de cada textura. Un paquete cambia las texturas; no inyecta código Java.

## Compatibilidad con Forge

Minecraft Forge es un cargador de mods para una versión concreta de Minecraft Java Edition, no un cargador universal para juegos Android. Su documentación oficial prepara un entorno Java/JVM para Minecraft y una tarea de prueba que arranca el cliente de Minecraft. RobadMine es otro juego Android basado en OpenGL ES y no incluye el cliente de Minecraft, por lo que los mods JAR de Forge no se pueden cargar en este APK. RobadMine utiliza su propio formato limitado .rpack. No cambies la extensión de un JAR de Forge a .rpack: son formatos distintos.

## Compilar el APK

1. Abre la rama robadmine-java en GitHub.
2. Entra en Actions → RobadMine Android APK.
3. Descarga el artefacto RobadMine-debug-apk.
4. El archivo generado se llama app-debug.apk.

El workflow compila Android y valida también el servicio Java del relay público.

## Desplegar la lista y relay públicos

El servicio está en server-directory/ y se despliega como servicio web Docker mediante render.yaml.

1. En Render, pulsa New → Blueprint y conecta este repositorio.
2. Selecciona la rama robadmine-java.
3. Render lee render.yaml y construye robadmine-directory.
4. Copia la URL HTTPS del servicio en RobadMine → Ajustes de red.

El relay permite que los teléfonos se conecten mediante solicitudes HTTPS salientes, sin compartir IP privada ni abrir puertos del router. El anfitrión debe mantener RobadMine abierto y conectado. Un reinicio de Render termina las salas activas porque la versión actual guarda las sesiones en memoria.

## Alcance real de esta versión

Esta es una base de juego voxel ampliada, no un reemplazo comercial terminado de Minecraft. El terreno sigue siendo finito, no hay chunks infinitos; la fauna tiene IA de paseo básica, no ecología ni navegación avanzada; los aldeanos tienen rutinas sencillas, no comercio y horarios completos; las sombras son aproximaciones de contacto, no mapas dinámicos de sombras. Todavía faltan fabricación, progresión de cultivos, clima, audio y medidas anti-trampas maduras. El renderizador limita la cantidad de criaturas visibles para conservar el rendimiento en Android.

## Controles y correcciones de movimiento (0.4.0)

- Joystick táctil en la esquina inferior izquierda.
- Saltar, romper y colocar en botones separados en la esquina inferior derecha.
- Barra rápida subida a la parte superior para no tapar los controles.
- Colisión del jugador alineada con las coordenadas reales de los bloques, deslizamiento por paredes y escalón automático de un bloque.
- Recuperación a una casilla despejada si un mundo guardado deja al jugador dentro de bloques.
- Contorno amarillo alrededor del bloque al que apunta la cámara.
- Ciclo de caminar y correr impulsado por el movimiento real: balanceo de brazos y piernas, elevación de pies y movimiento ligero del torso.
- Si el jugador queda bloqueado, la animación se ralentiza en vez de seguir caminando en el sitio.
- Las posiciones de jugadores remotos incluyen una fase de marcha aproximada calculada a partir del movimiento recibido.
