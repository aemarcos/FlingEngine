# AEmarcos 2014 v1.9.43 — Centro social clásico

Esta versión continúa la base 1.9.42 y añade funciones sociales sin reemplazar las cuentas, mundos, juegos publicados, catálogo ni sectores existentes.

## Novedades

- **Chat desde la página principal:** conexión social independiente de la conexión de una partida. Los mensajes directos funcionan aunque el usuario salga del juego.
- **Mensajes privados:** solo entre cuentas que ya son amigas. Se guardan en `data/social-messages.json` y se recupera el historial al abrir la conversación.
- **Presencia de amigos:** la lista muestra cuando un amigo está conectado y qué experiencia está jugando. El botón **UNIRSE** abre el mismo GamesID/sala del amigo en el servidor que respondió la presencia.
- **Grupos públicos:** cualquier cuenta puede publicar un grupo con nombre, descripción y miniatura PNG/JPG/WebP de hasta 1 MB. Los usuarios pueden unirse, abrir su chat o salir del grupo.
- **Chat de grupo persistente:** los mensajes se guardan en `data/social-messages.json`; solo los miembros pueden consultar y enviar mensajes.
- **Moderación:** el servidor bloquea `puto`, `puta`, `madre`, `mierda`, `eres mi novia`, `soy gay`, `tu eres gay`, `gay` y `feo` en los chats sociales y el chat de partida. También revisa el nombre y la descripción del grupo.
- **Icono actualizado:** el botón de mensajes usa la imagen naranja suministrada.
- **Botón rápido de amigos:** aparece en la parte superior cuando la cuenta todavía no tiene amigos.

## Instalación en Termux

Haz una copia de `data/` antes de actualizar, porque ahí están las cuentas y los mundos guardados.

```bash
cd ~/storage/downloads
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
unzip -o AEmarcos_2014_v1.9.43_Social.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:social
npm run test:social-hub
bash start-termux.sh
```

Si tu carpeta del proyecto está en otra ruta, cambia solo la ruta del comando `cd`. No borres `data/` ni `data/world-chunks/`.

## Archivos persistentes nuevos

- `data/groups.json`: grupos públicos, creador y miembros.
- `data/social-messages.json`: historial de mensajes privados y de grupos.
- `data/group-thumbnails/`: imágenes de miniaturas que se subieron a los grupos.

Los tres se crean automáticamente al usar las funciones. Permanecen en `data/` para que no se pierdan al reemplazar los archivos del programa.

## Comprobaciones

`npm run check` revisa la sintaxis JavaScript del servidor, cliente y scripts. `npm run test:social` conserva las comprobaciones sociales anteriores. `npm run test:social-hub` comprueba las nuevas rutas, eventos, filtros, icono y elementos de la interfaz.

Para presencia entre varios servidores del mismo clúster, configura `AEMARCOS_PUBLIC_URL` con la URL HTTPS propia de cada nodo, `AEMARCOS_PEER_SERVERS` con las URL de los otros nodos y el mismo `AEMARCOS_CLUSTER_SECRET` de al menos 32 caracteres en todos ellos. Las consultas de presencia entre nodos se firman y usan un nonce para rechazar solicitudes repetidas; **UNIRSE** cambia al servidor que informó la partida del amigo. Sin esos valores, la presencia se limita al servidor actual.

El chat privado y el chat de grupos permanecen conectados al servidor de origen de la página principal. Para que todos los usuarios compartan el mismo historial social, deben entrar por la misma URL principal. Los archivos `accounts.json`, mundos y `social-messages.json` no se replican automáticamente entre nodos; configura almacenamiento o sincronización compartida antes de usar varias bases de datos independientes.
