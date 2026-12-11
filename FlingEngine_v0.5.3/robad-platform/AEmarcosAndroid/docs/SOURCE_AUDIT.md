# Auditoría de arquitectura Android · v1.9.104

- `MainActivity`: menú principal nativo, cuenta, navegación y botones que consumen la API.
- `ChatActivity`: mensajería nativa de texto.
- `VoiceChatActivity`: pantalla nativa de voz, permiso de micrófono bajo demanda, WebRTC audio, mute y salida.
- `ApiClient` y `SessionStore`: llamadas REST y almacenamiento local del token/base URL.
- No hay `GameActivity`, `android.webkit.WebView` ni referencia `android.webkit` en el código fuente Android.
- El juego 3D y el Studio 3D se abren fuera de la app con `Intent.ACTION_VIEW`. El endpoint ticket evita incluir el token en la URL.
- El cliente web se conserva como `public/client-v1.9.104.js`; la aplicación Android no empaqueta ese motor.
- Las pantallas nativas de Studio no sustituyen el editor 3D web completo. Robad AI puede escribir Lua y aplicar la validación adicional del servidor.
- El chat de voz depende de conectividad WebRTC P2P y STUN; TURN puede ser necesario en redes restrictivas.

La revisión estática y el análisis sintáctico Java no equivalen a `assembleDebug`, instalación ni prueba de voz en dispositivos reales.
