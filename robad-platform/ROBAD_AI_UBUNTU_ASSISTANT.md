# Robad AI: modelo local y generación multimedia

## Funciones de Robad AI

- **Chat, Escritura y Crear juego:** usan el modelo de lenguaje local configurado en Ubuntu. Crear juego redacta un borrador Lua y el servidor lo valida en el worker de Robad Studio; no lo publica automáticamente.
- **Imagen y Vídeo:** se abren dentro de la APK mediante LTX Desktop Remote, emparejado con el servidor Ubuntu. La generación utiliza el motor y los modelos locales de LTX Desktop; el teléfono no genera los medios.

## Chat, escritura y programación local

El modelo de lenguaje debe ejecutarse en el mismo Ubuntu que Robad y exponer un endpoint local compatible con Chat Completions. Es una conexión dentro del propio servidor, no una API de un proveedor externo y no necesita una clave de pago.

En `robad-platform/aemarcos.env`, define el endpoint y el nombre exacto de tu modelo local:

```sh
ROBAD_LOCAL_LLM_URL=http://127.0.0.1:11434/v1
ROBAD_LOCAL_LLM_MODEL=qwen3.5:9b
```

El puerto 11434 es solo un ejemplo. Usa el puerto que realmente exponga tu motor de inferencia y el identificador exacto del modelo instalado. Si Robad y el motor de lenguaje no están en el mismo Ubuntu, usa una dirección privada accesible solo desde tu red.

## Imágenes y vídeos locales con LTX Desktop

Robad AI no envía estas solicitudes a LTX Cloud. La pestaña multimedia abre LTX Desktop Remote dentro de Robad. Remote comparte la cola de trabajos, los archivos generados y la GPU del equipo Ubuntu.

1. Instala y ejecuta LTX Desktop en Ubuntu 22.04 o posterior con el controlador NVIDIA/CUDA configurado.
2. Descarga los modelos locales desde el gestor de modelos de LTX Desktop. Elige **LTX 2.3 Fast** para los vídeos locales. LTX 2.3 Pro es API-only y no sirve para el requisito sin nube.
3. En LTX Desktop, activa **Remote** y muestra el QR de emparejamiento.
4. En Robad AI, abre **Imagen** o **Vídeo** y pega el enlace completo del QR, que debe tener la forma `http://SERVIDOR:41955/pairing?t=...`.
5. Pulsa **Abrir generador local LTX**. El primer enlace empareja el teléfono. Robad guarda la dirección del servidor, no el código temporal del QR.

LTX Desktop Remote proporciona generación local de texto-a-vídeo, imagen-a-vídeo y texto-a-imagen (Z-Image Turbo local), además del panel de asistente local. Para texto-a-imagen, selecciona el proveedor `local` cuando el panel lo solicite. No configures proveedores en la nube.

### Hardware y espacio

El modelo se ejecuta en el servidor, no en el Android. La documentación de LTX recomienda para Linux Ubuntu una GPU NVIDIA con CUDA y 24 GB o más de VRAM (32 GB recomendados), 32 GB de RAM y al menos 100 GB libres. LTX Desktop puede aceptar equipos por debajo de la recomendación con limitaciones, pero algunas funciones de generación pueden quedar desactivadas. Comprueba el equipo antes de descargar los pesos.

## Servidor Robad

Robad usa el puerto web 8081 cuando se accede desde la APK. Para iniciarlo en Ubuntu desde la carpeta `robad-platform`:

```sh
PORT=8081 bash start-ubuntu.sh
```

No expongas el puerto del motor de lenguaje ni el de Remote a Internet sin una VPN o un proxy HTTPS con autenticación. Usa el QR de LTX Remote solo con personas y dispositivos de confianza.

## Seguridad y límites

- El APK no contiene claves de proveedores de IA.
- El chat local se limita a un host local o privado configurado en el servidor.
- LTX Remote usa emparejamiento de dispositivo de un solo uso y una sesión privada posterior.
- Los scripts de juego deben revisarse y probarse antes de publicarse.
- LTX 2.3 genera vídeo. La generación de imágenes está a cargo del flujo local de texto-a-imagen de LTX Desktop, no del modelo de vídeo LTX-2.3.

## Referencias oficiales

- LTX Desktop: https://github.com/Lightricks/LTX-Desktop
- Arquitectura Remote LAN: https://github.com/Lightricks/LTX-Desktop/blob/main/docs/remote-lan.md
- Asistente local: https://github.com/Lightricks/LTX-Desktop/blob/main/docs/desktop-assistant.md
- LTX-2.3: https://docs.ltx.io/models/ltx-2-3/