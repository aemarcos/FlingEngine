# Motor de físicas nativo C++

AEmarcos conserva el cliente Three.js/WebGL y su personaje R6. El cálculo autoritativo de contacto entre personajes se ejecuta ahora en `engine.cpp`, un proceso C++17 persistente conectado al servidor Node.js por un puente de líneas. No se elimina el renderizador, los modelos, el rig, la cámara, los controles, el audio, los eventos Lua, ni los sistemas sociales y de Studio.

## Modelo Spring Physics

El núcleo usa una respuesta de contacto de resorte y amortiguador:

- Compresión: fuerza elástica proporcional a la penetración del collider (`k = 8`).
- Amortiguación: resistencia proporcional a la velocidad relativa de cierre (`c = 0.07`).
- Empuje de movimiento: conserva el impulso gradual cuando dos personajes se presionan en el límite de contacto.
- Separación horizontal y solapamiento vertical para mantener los avatares en pisos distintos fuera de contacto.

Es una implementación propia inspirada en el comportamiento de un sistema de resortes. No es el código histórico propietario de Roblox ni una réplica exacta de su antiguo motor Spring Physics.

## Compilación en Termux

```bash
pkg install clang -y
bash native-physics/build-termux.sh
```

El script `start-termux.sh` compila el motor automáticamente si todavía no existe. El puente también puede compilarlo con `clang++` o `g++` en otros sistemas. También se puede seleccionar otro binario con `AEMARCOS_SPRING_ENGINE_BIN`.

## Arquitectura

`server.js` sigue validando movimientos y autorizando los eventos de Fling. Para cada par de personajes, `native-physics/bridge.js` envía las posiciones y velocidades al proceso C++; la salida nativa decide si existe contacto y calcula la fuerza del resorte. La lógica de cámara, ragdoll visual y presentación sigue en el cliente actual para no perder funciones ni reemplazar el personaje.
