# Puente HTTP hacia el servidor nativo de Robad

El servidor web de Robad monta un adaptador HTTP que traduce solicitudes autenticadas a mensajes del protocolo TCP que usa el motor C++ de Termux. El protocolo TCP interno no se modifica.

## Direcciones locales

- API HTTP de Robad: `http://127.0.0.1:8081`
- Servidor C++ de partidas: `127.0.0.1:7777`
- Puente: `/api/native-bridge` dentro de la API HTTP de Robad.

El puente usa `ROBAD_NATIVE_HOST` y `ROBAD_NATIVE_PORT`; por defecto son `127.0.0.1` y `7777`.

## Comprobar la conexión

Con ambos servicios iniciados en Termux:

```sh
curl -i http://127.0.0.1:8081/api/native-bridge/health
```

La respuesta correcta incluye `"ok": true` y `"tcp": { "reachable": true }`. Esto prueba el enlace HTTP→TCP, pero todavía no prueba un inicio de sesión.

## Flujo de cuenta y juego

Primero inicia sesión en la API de Robad y conserva el token devuelto:

```sh
curl -sS -X POST http://127.0.0.1:8081/api/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"USUARIO","password":"CONTRASEÑA"}'
```

Usa el token como Bearer en las solicitudes siguientes. Para crear la cuenta equivalente en el servidor nativo la primera vez:

```sh
curl -i -X POST http://127.0.0.1:8081/api/native-bridge/register \
  -H 'Authorization: Bearer TOKEN_ROBAD' \
  -H 'Content-Type: application/json' \
  -d '{"password":"CONTRASEÑA"}'
```

Para una cuenta que ya existe en ambos almacenes, conecta:

```sh
curl -i -X POST http://127.0.0.1:8081/api/native-bridge/connect \
  -H 'Authorization: Bearer TOKEN_ROBAD' \
  -H 'Content-Type: application/json' \
  -d '{"password":"CONTRASEÑA"}'
```

Después de conectar:

```sh
curl -sS http://127.0.0.1:8081/api/native-bridge/games \
  -H 'Authorization: Bearer TOKEN_ROBAD'
```

Para descargar el mundo nativo de una experiencia:

```sh
curl -sS -X POST http://127.0.0.1:8081/api/native-bridge/games/classic-baseplate/world \
  -H 'Authorization: Bearer TOKEN_ROBAD'
```

Al terminar:

```sh
curl -i -X DELETE http://127.0.0.1:8081/api/native-bridge/connection \
  -H 'Authorization: Bearer TOKEN_ROBAD'
```

## Seguridad y límites de esta primera prueba

- El puente exige una sesión de Robad para registrar o conectar una cuenta nativa.
- Las contraseñas se usan únicamente durante el registro o la autenticación TCP y no se guardan en el puente.
- Los sockets TCP autenticados viven en memoria y se cierran tras 15 minutos sin actividad.
- El puente devuelve catálogo y mundos nativos; aún no convierte las llamadas HTTP de Valkyrie en llamadas compatibles con toda la API histórica de Roblox.
- La conexión HTTP desde el APK requiere que el cliente apunte a `http://127.0.0.1:8081` y permita tráfico HTTP local. Esta configuración del APK no la cambia este adaptador por sí solo.
- El canal TCP se mantiene para las funciones de tiempo real del motor. Esta capa HTTP sirve de puerta de entrada y compatibilidad, no convierte por arte de magia el protocolo de movimiento en REST.

No publiques el puerto HTTP sin HTTPS ni expongas el puerto TCP nativo directamente a Internet.
