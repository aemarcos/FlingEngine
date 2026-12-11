# AEmarcos 2014 v1.9.38 — golpe frontal de cabeza con giro físico

## Qué cambia

- La hitbox de impacto está delante de la cabeza y un poco por encima de la cara (`headHitbox.position = (0, 0.18, 0.62)`). No es una hitbox sobre la coronilla.
- El servidor valida el bloque que toca el sensor facial y calcula el impulso desde el punto de contacto usando `r × J`.
- La reacción hace inclinar y girar al avatar completo, con retroceso horizontal gradual según la velocidad de aproximación.
- El atasco bajo un techo ya no activa `knockedDown`, no oculta al avatar y no crea un ragdoll que bloquee el movimiento.
- El jugador conserva movimiento, gravedad y colisiones mientras gira. No se hace invulnerable, no se teletransporta y no se reproduce una animación pregrabada.

## Actualizar en Termux

```bash
cd ~/storage/downloads
cp -a ~/downloads/AEmarcos_2014/AEmarcos_2014/data "$HOME/AEmarcos_backup_$(date +%s)"
unzip -o AEmarcos_2014_v1.9.38.zip -d ~/downloads/AEmarcos_2014/AEmarcos_2014
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
npm run check
npm run test:head-impact
npm run test:physical-wedge
bash start-termux.sh
```

No borres `data` ni `data/world-chunks` al actualizar.

## Pruebas incluidas

- `npm run test:head-impact`
- `npm run test:physical-wedge`
- `npm run test:collision`
- `npm run test:player-contact`
- `npm run test:fling-stability`
- `npm run test:fall-fling`

Las pruebas automáticas validan el código y las condiciones del motor; la respuesta visual y el ajuste final de sensibilidad todavía deben verificarse en una partida real en el teléfono.
