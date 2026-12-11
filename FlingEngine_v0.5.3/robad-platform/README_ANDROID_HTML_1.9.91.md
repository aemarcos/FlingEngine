# AEmarcos Android HTML v1.9.91: Fling fluido y rebotes físicos

## Cambios

- El Fling ahora usa subpasos de 240 Hz para reducir saltos y mejorar los contactos con superficies.
- Se permiten hasta 9 rebotes normales (configurables entre 2 y 12), con restitución más alta y pérdida gradual de energía.
- El giro conserva más energía durante los impactos y durante el deslizamiento/rodamiento por el suelo.
- Los choques laterales y con techos reflejan la velocidad según la normal de contacto, en vez de añadir siempre una fuerza vertical ajena al choque.
- Se ampliaron las velocidades y la duración física del Fling y el servidor autoriza el mismo intervalo para que no corte la simulación del cliente.
- Las caídas por velocidad moderada generan una voltereta física más visible y varios rebotes; las caídas rápidas tienen un lanzamiento limitado.
- Se conserva el personaje R6, la cara, cámara, controles, sonidos, autenticación, Studio, renderizador WASM y Spring Physics C++.
- Se actualizó el bundle a v1.9.91 y la caché PWA para evitar que Android reutilice el JavaScript anterior.

## Actualizar en Termux

Detén el servidor con Ctrl+C y extrae el ZIP encima de la carpeta existente. No se modifica ni elimina ningún archivo de `data/`; conserva los datos y las cuentas.

```bash
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
unzip -o ~/storage/downloads/AEmarcosAndroid_FluidFling_CPP_WASM_v1.9.91.zip -d .
npm run check
npm run test:fling-fluid
npm run test:html-classic-fling
npm run test:spring-physics
npm run test:renderer-wasm
bash start-termux.sh
```

En Android, abre el sitio y recarga una vez para que Service Worker instale el bundle v1.9.91.
