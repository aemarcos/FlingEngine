# AEmarcos 2014 · 1.9.81 HTML clásico + rebote amortiguado

Esta versión conserva el motor HTML/Three.js y el proyecto Android Studio incluidos en 1.9.80. Corrige dos detalles de las físicas y del rostro: los rebotes en el piso pierden energía en cada impacto hasta detenerse, y la cara predeterminada usa una textura transparente sobre una superficie cilíndrica curva.

## Cambios 1.9.81

- La cara clásica se curva alrededor del frente de la cabeza cilíndrica, sin una placa plana/cuadrada. El fondo amarillo de la imagen se vuelve transparente, dejando visibles solo los ojos y la sonrisa sobre el material de la cabeza.
- Cada choque contra el piso produce un rebote más bajo que el anterior. El personaje puede realizar hasta tres rebotes visibles; en el cuarto contacto con el suelo, o cuando la velocidad cae por debajo del umbral, el cuerpo entra en reposo.
- El Fling de prueba al entrar sigue siendo una caída suave sin impulso de lanzamiento.
- Mobile Studio y la partida normal siguen usando el renderer HTML Three.js.

## Instalar en Termux

No extraigas el proyecto dentro de `Download`; npm necesita crear enlaces simbólicos y Android bloquea esa operación en el almacenamiento compartido.

```bash
pkg install nodejs-lts unzip -y
termux-setup-storage
mkdir -p ~/AEmarcos_2014_v1.9.81
unzip -o ~/storage/downloads/AEmarcosAndroid_HTML_Classic_Fling_v1.9.81_DampedBounce.zip -d ~/AEmarcos_2014_v1.9.81
cd ~/AEmarcos_2014_v1.9.81
npm install --no-audit --no-fund
npm run check
npm run test:html-classic-fling
bash start-termux.sh
```

Servidor predeterminado: puerto `8080`. Para siguientes inicios: `cd ~/AEmarcos_2014_v1.9.81 && bash start-termux.sh`.

La app Android permanece en `AEmarcosAndroid/`. Abre esa carpeta en Android Studio para compilar el APK. La simulación del juego se entrega desde el servidor Termux mediante el WebView.
