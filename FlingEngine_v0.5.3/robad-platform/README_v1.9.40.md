# AEmarcos 2014 v1.9.40 — Fling probabilístico por atasco frontal de cabeza

## Nuevo comportamiento: atasco sobre la cara

El servidor solo realiza las tiradas cuando se cumplen estas condiciones:
- La hitbox frontal de la cara está realmente intersectando el mismo bloque.
- Hay al menos dos contactos persistentes dentro de una ventana de 1,5 segundos.
- El avatar gira ligeramente (mínimo 0,045 radianes) mientras permanece casi en el mismo sitio.
- El movimiento hacia el bloque es suficiente para distinguir un atasco de un roce casual.

Una vez confirmado el atasco, el servidor realiza dos tiradas independientes y secuenciales:
1. **80% para tropezar físicamente.** Si falla, mantiene la respuesta normal de impacto.
2. **50% condicional para Fling Cohete.** Solo se calcula si el tropiezo se activó. Si se activa, el jugador sale disparado hacia atrás con velocidad, gravedad, rebotes y rotación; no hay teletransporte.

Por tanto, la probabilidad total de Fling Cohete en cada atasco confirmado es 40% (80% × 50%). El 40% restante de los casos confirmados produce tropiezo físico sin lanzamiento cohete; el 20% no supera la primera tirada.

El registro de Termux indica contactos, grados de giro, desplazamiento y los dos resultados aleatorios.

## Actualización en Termux

```bash
cd ~/storage/downloads
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
unzip -o AEmarcos_2014_v1.9.40.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:head-stuck
npm run test:head-impact
npm run test:fall-fling
npm run test:player-contact
bash start-termux.sh
```

No borres `data/` ni `data/world-chunks/`.

## Verificación

Las pruebas deterministas cubren contacto repetido en la cara, giro leve, falta de movimiento, rechazo de un roce, tirada del 80%, tirada condicional del 50% y rechazo de activaciones falsas. La prueba final de la física y sincronización visual debe hacerse dentro de una partida real.
