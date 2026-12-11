# AEmarcos Android Studio 1.9.84

## Cambios

- El Fling ya no congela al personaje al terminar los rebotes verticales. Mantiene deslizamiento y giro sobre el piso; fricción horizontal y angular reducen la energía hasta el reposo.
- La recuperación de un ragdoll la realiza el cliente HTML: recoloca la raíz en el apoyo del suelo, restaura la orientación vertical y vuelve al estado idle directamente. No se reproduce una animación de levantarse.
- Se conserva el motor HTML Three.js, Mobile Studio, Turbo, desequipar, piezas R6 suavizadas, cara cilíndrica, Fling amortiguado y las demás funciones de las versiones anteriores.

## Termux

```bash
pkg install nodejs-lts unzip -y
termux-setup-storage
mkdir -p ~/AEmarcos_2014_v1.9.84
unzip -o ~/storage/downloads/AEmarcosAndroid_HTML_v1.9.84_Fling_FloorSlide_ClientRecovery.zip -d ~/AEmarcos_2014_v1.9.84
cd ~/AEmarcos_2014_v1.9.84
npm install --no-audit --no-fund
npm run check
npm run test:html-classic-fling
bash start-termux.sh
```

Puerto predeterminado: `8080`. Instalar dentro de `$HOME` de Termux, no en `/storage/emulated/0/Download`, para que npm pueda crear enlaces simbólicos.

Android Studio: abrir `AEmarcosAndroid`.
