# AEmarcos Android Studio 1.9.83

## Cambios de esta versión

- Botón **Quitar** en la barra de herramientas para desequipar el objeto de la mano. El servidor recibe `player:tool` con `none`; los jugadores remotos también ven el cambio.
- Las ranuras del inventario siguen funcionando y no se cambia el comportamiento de activación del objeto Turbo.
- Torso, brazos/manos y piernas del avatar R6 usan `RoundedBoxGeometry`: conservan proporciones cuadradas y colisión de sus dimensiones originales, pero con esquinas suavizadas. La cabeza cilíndrica y la cara curva se conservan.
- Ciclo de locomoción clásico inspirado en el video suministrado: brazos y piernas alternan en oposición, con pequeño rebote de cabeza y torso; reposo, caminar, correr, salto, caída y escalones siguen calculándose en el bucle JavaScript del cliente HTML mediante pivotes de piezas.
- Se conserva Three.js en Mobile Studio, Turbo (5 s activo + 3 s de espera), Fling amortiguado, arcoíris al entrar y ragdoll de reinicio.

## Termux

Extrae el ZIP dentro del almacenamiento privado de Termux para que npm pueda crear los enlaces de `node_modules`:

```bash
pkg install nodejs-lts unzip -y
termux-setup-storage
mkdir -p ~/AEmarcos_2014_v1.9.83
unzip -o ~/storage/downloads/AEmarcosAndroid_HTML_v1.9.83_Unequip_RoundedR6_Animations.zip -d ~/AEmarcos_2014_v1.9.83
cd ~/AEmarcos_2014_v1.9.83
npm install --no-audit --no-fund
npm run check
npm run test:html-classic-fling
bash start-termux.sh
```

Servidor predeterminado: puerto `8080`.

## Android Studio

Abrir la carpeta `AEmarcosAndroid` en Android Studio. El proyecto fuente se etiqueta como `1.9.83-android`.

## Pruebas

```bash
npm run check
npm run test:html-classic-fling
```
