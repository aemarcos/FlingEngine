# Robad AI: asistente local en Ubuntu

## Qué incluye esta integración

La APK incorpora una pantalla nativa **Robad AI** con los modos:

- **Chat:** conversación con el modelo local instalado en Ubuntu.
- **Escribir:** redactar, corregir y organizar textos y guiones.
- **Crear juego:** generar un borrador Lua compatible con Robad Studio. El servidor lo valida en su entorno de prueba; no lo publica ni lo ejecuta automáticamente.
- **Imagen y Vídeo:** los botones aparecen en la interfaz, pero la generación todavía no está conectada. Esos modos necesitan instalar y configurar sus modelos y flujos de generación locales.

La aplicación Android se autentica con la sesión normal de Robad y llama a /api/robad-ai/assistant. El servidor Robad envía la solicitud al modelo privado en Ubuntu. El cliente Android no incluye claves de proveedor ni envía una cabecera Authorization al modelo local.

## Configurar el modelo de lenguaje local en Ubuntu

El modelo de conversación debe exponer un endpoint local compatible con OpenAI Chat Completions. En robad-platform/aemarcos.env, define el endpoint y el identificador exacto del modelo instalado:

```sh
ROBAD_LOCAL_LLM_URL=http://127.0.0.1:11434/v1
ROBAD_LOCAL_LLM_MODEL=nombre-exacto-del-modelo-local
```

11434 es solo un ejemplo de puerto local. Cámbialo si tu servicio de inferencia usa otro. La aplicación valida que el host sea local o privado y rechaza destinos públicos. El modelo y Robad deben ejecutarse en la misma máquina Ubuntu si se usa 127.0.0.1.

La APK actual usa el puerto 8081 para el servidor HTTP de Robad. Inicia el script así para mantener ese puerto:

```sh
cd /ruta/a/FlingEngine/robad-platform
PORT=8081 bash start-ubuntu.sh
```

No publiques el puerto del modelo. Expón solo el servicio Robad a través de tu configuración HTTPS o red privada.

## Sobre “LUN.2.3” / LTX-2.3

No se encontró un modelo conocido con el nombre exacto LUN.2.3. Si te referías a **LTX-2.3**, es un modelo de generación de vídeo, con variantes Fast y Pro y flujos de texto-a-vídeo e imagen-a-vídeo. No es el modelo de chat/código que necesitan los modos Chat, Escribir y Crear juego. Para esas funciones hace falta un modelo de lenguaje local separado.

El repositorio oficial de Lightricks documenta ejecución local de LTX-2.3 mediante Python, CUDA y GPU NVIDIA; recomienda 80 GB de VRAM para la configuración estándar y describe una configuración de bajo consumo para GPUs de 32 GB con cuantización INT8. Deben instalarse los pesos de LTX-2.3 y el codificador de texto Gemma 3 compatible, y respetarse sus licencias. Comprueba el hardware del Ubuntu Server antes de descargar modelos grandes.

Referencias técnicas:
- LTX-2.3: https://docs.ltx.io/models/ltx-2-3/
- Repositorio y ejecución local: https://github.com/Lightricks/LTX-2

## Seguridad y límites

- El endpoint requiere una sesión Robad válida y limita el número de solicitudes por cuenta.
- El modelo local solo puede configurarse con un host localhost o una dirección privada.
- No se envían claves externas al APK.
- Crear juego devuelve código Lua de borrador y usa el validador aislado de Robad Studio; el usuario debe revisar y probar el resultado antes de publicarlo.
- Imagen y vídeo no deben mostrarse como funciones activas hasta que sus motores locales estén instalados e integrados.