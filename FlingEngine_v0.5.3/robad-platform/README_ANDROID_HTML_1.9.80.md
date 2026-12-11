# AEmarcos 2014 1.9.80 · Motor HTML clásico + Android Studio

Este paquete une el proyecto Android Studio 1.9.72 aportado por el usuario con el servidor AEmarcos que contiene el cliente HTML/Three.js original. La aplicación Android es un host WebView: la simulación real del juego está en `public/client-v1.9.80.js` y se sirve desde este servidor en `/game/{GamesID}`.

## Cambios de juego

- Se usa `THREE.WebGLRenderer` en el juego y en la vista 3D de Mobile Studio. No se importa ni se instancia `ApkSceneRenderer` en el cliente activo.
- Los avatares usan cabeza cilíndrica y la cara predeterminada aportada (`public/assets/classic-default-face.jpg`).
- Al entrar en una partida comienza un Fling suave: el personaje pierde el equilibrio y cae por gravedad, sin impulso horizontal/vertical de lanzamiento ni rebote de cohete.
- El ciclo de caminar sigue animando brazos y piernas durante el estado Fling.
- El avatar cambia de color con un efecto arcoíris y restaura sus colores originales a los 4 segundos.
- El botón Reiniciar usa el evento existente de servidor `player:reset`, muestra el ragdoll físico y reaparece después.

## Iniciar servidor en Termux

Desde la carpeta raíz de este proyecto (donde está `package.json`):

```bash
pkg install nodejs-lts -y
npm install --no-audit --no-fund
npm run check
npm run test:html-classic-fling
bash start-termux.sh
```

El puerto predeterminado se conserva en 8080. Ejecuta `start-termux.sh` desde el almacenamiento privado de Termux (`$HOME`), no desde `/storage/emulated/0/Download`, para evitar errores EACCES al crear enlaces simbólicos de npm.

## Abrir Android Studio

Abre la subcarpeta `AEmarcosAndroid` en Android Studio. En la app configura la URL del servidor Termux. La partida se carga desde ese servidor, por lo que el servidor debe estar iniciado.

## Pruebas

`npm run check` valida sintaxis JavaScript. `npm run test:html-classic-fling` valida los puntos de integración del nuevo bundle. Las pruebas automáticas no sustituyen una prueba visual en Android físico.
