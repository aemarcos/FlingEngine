# Robad 2014 v1.9.107 — head pressure Spring Physics (sin ragdoll)

Esta versión corrige la respuesta de presión frontal de cabeza: deja de convertir la presión acumulada en una caída ragdoll. El personaje permanece como el mismo avatar R6 ensamblado y visible.

## Comportamiento

- El contacto de la cara/cabeza aplica un impulso amortiguado a su pivote normal.
- La fuerza se transmite al pivote del torso mediante el solver Spring Physics existente.
- La cabeza y el torso pueden inclinarse de forma limitada y recuperan su posición al liberar la presión.
- Brazos, piernas y raíz no se separan ni pasan a cuerpos rígidos independientes por presión de cabeza.
- La presión repetida aumenta la respuesta del resorte dentro de límites seguros; no activa `knockdown`, `createRagdoll` ni `startKnockdown`.
- Se conservan otros usos existentes de ragdoll, como el reinicio y los estados de caída que no provienen de presión de cabeza.
- Se conserva el Fling y el resto de funciones del proyecto.

## Verificación

```bash
npm run check
npm run test:head-pressure-spring
```

La prueba confirma que el handler `player:head-bump` no llama al sistema ragdoll y que el impulso llega a las juntas normales de cabeza y torso.
