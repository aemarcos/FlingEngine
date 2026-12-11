# Robad 1.9.105 — personaje R6 clásico y presión frontal de cabeza

Esta actualización adapta el personaje integrado de Robad a una silueta R6 clásica de bloques rígidos, inspirada visualmente en revivals de 2007. Conserva la cabeza cilíndrica, la cara configurada por la cuenta, los colores, el gorro de AEmarcos, las hitboxes y los accesorios.

## Respuesta física

- Los contactos reales de la cabeza producen impulsos en la articulación de la cabeza y una reacción secundaria en el torso.
- El impacto frontal mantiene la presión durante una ventana corta y luego vuelve al reposo mediante el solver Spring Physics existente.
- La inclinación se aplica al torso y la cabeza por separado; las piernas permanecen plantadas en vez de inclinar todo el modelo como una sola pieza.
- Se mantienen los límites de ángulo y amortiguación para evitar oscilación infinita.
- Se conservan el Fling, el ragdoll, los coches, los controles, los datos y las funciones de Studio.

## Límite del ZIP de R0B70X

El archivo `R0B70X_CLIENTE.zip` recibido contiene el `index.html`, `client.js` del marco de cliente, CSS y recursos de interfaz. Su `index.html` enumera módulos como `character.js`, `rbx/physics.js` y `rbx/joints.js`, pero esos módulos no están dentro del ZIP recibido. Por tanto, esta versión es una adaptación funcional independiente del estilo y de la respuesta descrita; no es una copia literal ni una afirmación de haber extraído el motor interno de R0B70X.

## Archivos principales

- `public/client-v1.9.105.js`: personaje, detección de contactos y aplicación de la respuesta articulada.
- `public/head-pressure-pose.mjs`: mapeo limitado de presión frontal a las articulaciones de cabeza y torso.
- `public/index.html` y `public/sw.js`: activan el nuevo cliente y evitan cargar el bundle anterior desde caché.
- `scripts/test-r0b70x-classic-adaptation.js`: pruebas estáticas y numéricas del cambio.

## Verificación

Ejecutar desde la raíz del proyecto:

```bash
npm run check
```

En Termux, el servidor sigue iniciándose con `bash start-termux.sh`.
