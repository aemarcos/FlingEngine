# AEmarcos 2014 v1.9.61 — Error 491 por solicitudes fallidas persistentes

## Cambio principal

Error 491 ya no se muestra por una desconexión genérica ni porque el servidor HTTP siga sano. El cliente envía una solicitud de juego con confirmación (`game:request-probe`) al servidor. Si los intentos de entregar solicitudes siguen fallando durante 30 segundos, se comprueba internet y el estado del servidor:

- **491:** la conexión a internet y el endpoint HTTP del servidor funcionan, pero la ruta de solicitudes del juego no confirma las peticiones JavaScript durante 30 segundos seguidos.
- **404:** no hay conexión a internet.
- **301:** el servidor no responde o informa de un fallo inesperado.
- **100:** el servidor anuncia un apagado voluntario.

El aviso preliminar de los 4 segundos conserva la animación de caminar en el sitio para los jugadores remotos. Los errores confirmados 404/301/100 se revisan a los 10 segundos; el 491 no puede aparecer antes de los 30 segundos. Cuando una confirmación vuelve a llegar, el contador de fallos se reinicia.

## Iniciar en Termux

```bash
cd ~/downloads/AEmarcos_2014/AEmarcos_2014
bash start-termux.sh
```

Página: `http://aema.localhost:8080`
