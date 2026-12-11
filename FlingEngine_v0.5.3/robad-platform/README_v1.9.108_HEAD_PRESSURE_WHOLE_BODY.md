# Robad 2014 v1.9.108 — whole-body head-pressure Spring Physics

La presión frontal de cabeza ahora inclina el conjunto completo del avatar R6 mediante el resorte angular aplicado a `avatar.root`. Como cabeza, torso, brazos y piernas son hijos del mismo root, todos acompañan el movimiento del torso como un solo personaje ensamblado.

## Comportamiento

- El impacto de cabeza alimenta un resorte amortiguado de inclinación global.
- La rotación global se aplica al root y mueve cabeza, torso, brazos y piernas juntos.
- Cabeza y torso mantienen solo una flexión relativa pequeña en sus pivotes normales.
- No se activa ragdoll ni se separan piezas por presión de cabeza.
- Al terminar el contacto, la inclinación global vuelve suavemente a cero.
- Se conservan Fling, colisiones, articulaciones, animaciones, multijugador y demás funciones.

## Archivos principales

- `public/client-v1.9.108.js`: integración del movimiento global del avatar.
- `public/head-pressure-pose.mjs`: límites y reparto de inclinación global/relativa.
- `scripts/test-head-pressure-whole-body.js`: comprueba que el resorte mueve el root completo y que el rig no se convierte en ragdoll.

## Verificación

```bash
npm run check
npm run test:head-pressure-whole-body
```
