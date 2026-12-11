# AEmarcos 2014 v1.9.62 — físicas de jugadores y rigs

## Cambio principal

- Los jugadores tienen colisión sólida: no se atraviesan y pueden empujarse al caminar.
- Puedes saltar y aterrizar sobre otro jugador; el jugador que sirve de plataforma sigue usando su movimiento normal.
- Los rigs R6 insertados desde AEmarcos Studio se crean como cuerpos físicos dinámicos, en pose neutra por defecto, sin animación automática.
- Puedes caminar contra un rig para empujarlo, subirte encima y, en ocasiones, hacerlo salir volando al rodearlo y después darle un empujón fuerte. El Fling usa una probabilidad y un enfriamiento para que no ocurra siempre.
- Las físicas del rig se sincronizan desde el servidor para todos los jugadores de la sala.

## Iniciar en Termux

```bash
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
bash start-termux.sh
```

Página: `http://aema.localhost:8080`

## Verificación

```bash
npm run check
npm run test:rig-physics
```
