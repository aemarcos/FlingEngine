# Física de deslizamiento por velocidad

Esta actualización de Robad 2014 Security v1.9.102 añade deslizamiento gradual al controlador de movimiento local:

- Caminar y correr a velocidad normal conserva la aceleración y frenado originales.
- A velocidad horizontal alta se reduce la fuerza de dirección y el frenado, por lo que el avatar conserva inercia y se desliza.
- Los avatares pequeños tienen un umbral de activación menor y conservan más velocidad horizontal que los avatares grandes.
- El efecto se reduce cuando la velocidad cae, por lo que no convierte el piso entero en una superficie resbaladiza.

La lógica se encuentra en `public/high-speed-slide.mjs` y se utiliza desde `public/client-v1.9.100.js`.

Prueba: `npm run test:high-speed-slide`.
