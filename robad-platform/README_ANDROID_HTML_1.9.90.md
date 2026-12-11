# AEmarcos Android HTML v1.9.90: reparación de registro e inicio de sesión

## Correcciones

- Corregida la ruta del adaptador del renderizador: `public/native-renderer/renderer.js` ahora se sirve correctamente. Antes estaba solo en la carpeta de fuentes, por lo que el módulo del cliente recibía un 404; esto impedía enlazar los botones de cuenta y hacía que el formulario recargara la página.
- `native-renderer/build-wasm.sh` copia automáticamente el adaptador a la raíz pública y la prueba del WASM comprueba que exista y coincida con el fuente.

- El formulario de cuenta cancela siempre la navegación HTML nativa y usa exclusivamente la API JSON.
- El botón para cambiar entre registro e inicio de sesión es explícitamente `type=button`.
- Se evita el doble envío y se muestra el estado mientras se procesa la solicitud.
- La entrada al juego ocurre inmediatamente cuando el servidor confirma la sesión; catálogo, caras, Studio, amigos y grupos se actualizan en segundo plano y no bloquean la partida.
- El inicio ya no solicita pantalla completa durante el envío de credenciales. La pantalla completa queda para la acción de jugar.
- Un fallo temporal al consultar `/api/me` ya no elimina el token guardado. Solo una respuesta 401/403 invalida el token.
- Se incrementó la caché del Service Worker para que Android cargue el bundle corregido.

## Actualizar en Termux

Desde la carpeta del proyecto, extrae el ZIP sobre la instalación actual, conserva `data/`, y reinicia con `bash start-termux.sh`. No hace falta reinstalar los datos ni crear otra cuenta.

```bash
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
unzip -o ~/storage/downloads/AEmarcosAndroid_Auth_Fix_v1.9.90.zip -d .
npm run check
npm run test:login-stability
npm run test:renderer-wasm
npm run test:spring-physics
bash start-termux.sh
```

En el navegador Android, abre el sitio y recarga una vez para recibir el bundle v1.9.90 y la nueva caché PWA.
