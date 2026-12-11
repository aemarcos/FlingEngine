# Contrato de integración Android · Robad 2014 v1.9.104

## REST

La app Android usa el mismo backend mediante `Authorization: Bearer <token>`. Entre las rutas consumidas están registro/login/logout, juegos, Studio, amigos, grupos, perfil, caras, catálogo, Shorts, progreso, dispositivos y moderación.

### Apertura externa de juegos

- `POST /api/mobile/game-ticket` requiere una sesión autenticada y un `gameId` válido.
- Devuelve una ruta `/app-launch/<ticket>` con ticket aleatorio de un solo uso, caducidad de 45 s y sin datos de cuenta en la URL.
- `GET /app-launch/:ticket` consume el ticket, comprueba que la sesión y la experiencia siguen existiendo, establece la cookie de sesión y redirige al juego web.
- `POST /api/mobile/studio-ticket` y `GET /app-studio/:ticket` usan otro ticket de un solo uso, de 45 s, para abrir `/studio` con la sesión transferida sin incluir el bearer en la URL.
- La app valida el formato de la ruta y la abre mediante `Intent.ACTION_VIEW` y `CATEGORY_BROWSABLE`.
- Los invitados pueden usar `/game/{GamesID}` directamente y el cliente web aplica su propio flujo de invitado.

## Chat social y voz

- Namespace Socket.IO: `/social`.
- Handshake: `{ token }`, validado contra la sesión del backend.
- Chat de texto: eventos `social:*` y `group:*`.
- Voz: `voice:join`, `voice:peers`, `voice:peer-joined`, `voice:signal`, `voice:peer-left`, `voice:leave` y `voice:error`.
- El servidor valida membresía de grupo y solo permite reenviar señales entre sockets de la misma sala autenticada. Cada sala admite hasta ocho participantes.
- El audio se transporta mediante WebRTC P2P; Socket.IO solo realiza señalización.
- Al abrir `/studio`, el cliente web selecciona la vista Studio al iniciar. La IA web envía el bloque seleccionado y aplica el `blockPatch` generado a la pieza de la vista 3D.

## Robad AI y dispositivos

- Robad AI: `POST /api/studio/robad-ai`, con `prompt`, `script`, `thinkMore` y `selectedBlock`. En la pantalla Android nativa no hay un bloque 3D seleccionado, por lo que `selectedBlock` se envía como `null`; el resultado Lua vuelve al editor nativo.
- Sesiones: `GET /api/me/devices`, `DELETE /api/me/devices/:sessionId` y `POST /api/me/devices/revoke-others`.

## Motor 3D / Fling

No se sirve ni se carga un WebView dentro de la aplicación Android. El cliente Android abre una app de navegador externa. El runtime de juego permanece en `public/client-v1.9.104.js` y conserva la integración con el renderizador WASM/WebGL y la lógica de físicas ya existente. Las funciones de Fling ocurren en ese motor web y no se reimplementan en Java.
