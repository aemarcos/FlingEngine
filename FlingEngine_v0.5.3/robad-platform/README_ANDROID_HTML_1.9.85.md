# AEmarcos Android Studio 1.9.85

## Cambios

- El Fling ya no elimina la velocidad tangencial cuando termina el último rebote: el personaje sigue deslizándose y rodando sobre el piso hasta que la fricción real lo detiene.
- Cada subpaso de suelo vuelve a calcular el apoyo de las piezas R6 y corrige la altura para que el avatar no atraviese el piso. Si sale de un borde, vuelve al solver aéreo.
- Al quedar realmente en reposo, el cliente recupera de inmediato la orientación inicial y el control. No espera tres segundos adicionales ni reproduce una animación de levantarse.
- La cuenta autenticada `AEmarcos` recibe la skin clásica: cabeza y brazos amarillos, torso rojo, piernas negras y gorra roja con una `L` blanca. Se aplica por cuenta y no sobrescribe el perfil guardado.
- No se modifica ni elimina ningún archivo de `data/`, partidas, cuentas, catálogo o mundos publicados.

## Actualización segura en Termux

**Extrae este ZIP sobre la carpeta del proyecto que ya usas**, no crees una carpeta vacía nueva y no borres `data/`. Por ejemplo, si tu instalación está en `~/AEmarcos_2014_v1.9.84`:

```bash
pkg install unzip nodejs-lts -y
termux-setup-storage
cd ~/AEmarcos_2014_v1.9.84
unzip -o ~/storage/downloads/AEmarcosAndroid_HTML_v1.9.85_Fling_Slide_Recovery_AEmarcos_Skin.zip -d .
npm install --no-audit --no-fund
npm run check
npm run test:html-classic-fling
bash start-termux.sh
```

Este procedimiento sobrescribe archivos de código con `unzip -o`, pero no elimina otros archivos. Por eso los archivos ya existentes en `data/` y los juegos antiguos permanecen intactos. Haz una copia de seguridad de `data/` antes de actualizar, como precaución.

Puerto predeterminado: `8080`.

Android Studio: abrir la carpeta `AEmarcosAndroid`.
