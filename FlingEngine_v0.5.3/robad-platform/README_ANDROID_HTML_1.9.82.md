# AEmarcos 2014 · 1.9.82 HTML clásico + Turbo y animaciones por script

## Cambios 1.9.82

- Nuevo objeto **Turbo** disponible en la barra de herramientas de cada partida. Al pulsarlo, aumenta la velocidad del jugador durante 5 segundos; después tiene 3 segundos de recarga. El servidor valida activación y enfriamiento.
- Las animaciones de idle, caminar, correr, salto, caída y escalones mueven brazos y piernas mediante código JavaScript en el bucle HTML de Three.js.
- El movimiento se calcula sobre pivotes `THREE.Group` y mallas R6 normales. No se usan `Skeleton`, `Bone`, `AnimationMixer` ni clips de animación de huesos.
- Los clientes remotos reciben el estado de animación desde las actualizaciones de posición.
- Se conserva el motor Three.js HTML, el Fling amortiguado, la cabeza cilíndrica y el ragdoll de reinicio.

## Termux

Extrae el ZIP en el almacenamiento privado de Termux (`$HOME`), no dentro de `/storage/emulated/0/Download`, ya que Android bloquea los enlaces simbólicos de npm en Descargas.

```bash
pkg install nodejs-lts unzip -y
termux-setup-storage
mkdir -p ~/AEmarcos_2014_v1.9.82
unzip -o ~/storage/downloads/AEmarcosAndroid_HTML_Classic_Fling_v1.9.82_SpeedBoost_ScriptAnimations.zip -d ~/AEmarcos_2014_v1.9.82
cd ~/AEmarcos_2014_v1.9.82
npm install --no-audit --no-fund
npm run check
npm run test:html-classic-fling
bash start-termux.sh
```

Servidor predeterminado: puerto `8080`. Para siguientes inicios:

```bash
cd ~/AEmarcos_2014_v1.9.82
bash start-termux.sh
```

## Uso del Turbo

1. Entra a una partida.
2. Pulsa el objeto **Turbo** en la barra inferior.
3. El servidor autoriza 5 segundos de velocidad aumentada.
4. Espera los 3 segundos de recarga que comienzan al terminar el impulso.

La animación del personaje se ejecuta en el cliente HTML cada frame, mediante rotaciones de pivotes de las piezas R6.
