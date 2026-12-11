# AEmarcos 2014 v1.9.95

## Coches por experiencia y recuperación física OLD

- Cada juego puede habilitar/deshabilitar coches AEmarcos desde Studio.
- Límite ajustable de 1 a 4 coches por partida; el valor inicial es 1 para reducir el desorden.
- Al desactivar los coches, los vehículos activos se retiran y sus ocupantes salen de forma segura.
- El Fling por caída requiere una caída medida de al menos 12 studs; pequeños escalones y desniveles ya no activan el Fling de caída.
- La recuperación del personaje usa un resorte angular amortiguado sobre el rig completo R6: vuelve a la orientación vertical sin levantar los brazos ni reproducir un clip de animación.
- Se conserva el motor C++/WebAssembly, el coche con físicas autoritativas del servidor, los cuatro asientos y las cuentas existentes.

## Instalar en Termux

Detén el servidor actual con `Ctrl + C` y extrae este ZIP encima del proyecto. No borres `data/` ni `node_modules/`.

```bash
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
unzip -o ~/storage/downloads/AEmarcos2014_VehicleSettings_GetUp_v1.9.95.zip -d .
npm run check
npm run test:vehicle-settings
npm run test:car-multiplayer
npm run test:fall-fling
npm run test:getup-physics
bash start-termux.sh
```

La prueba automatizada no sustituye una prueba visual de conducción, colisiones y recuperación en una partida real desde Android.
