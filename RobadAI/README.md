# Robad AI 0.1.0

Cliente Android y servidor Ubuntu independiente para Robad AI. Esta carpeta no modifica el cliente de juego Robad/FlingEngine.

## Qué incluye esta primera versión

- App Android con chat, opción **Pensar más**, cuenta Robad, proyectos y tareas.
- Servidor FastAPI con registro, inicio de sesión, sesiones firmadas y base de datos SQLite.
- Modelo local servido por Ollama en el mismo Ubuntu. No utiliza la API de OpenAI.
- Servidor MCP inicial con transporte Streamable HTTP y dos herramientas de diagnóstico.
- Preparación de módulos de imagen y video, que devuelven claramente que falta configurar un motor.
- HTTPS automático con Caddy cuando se configura un dominio público válido.

## Límite de GPT-6 Astra

GPT-6 Astra es un modelo alojado por OpenAI, no un paquete de pesos descargable para Ollama. Esta app no lo contiene ni lo suplanta. El chat de esta versión usa el modelo local indicado en `OLLAMA_MODEL`. Una integración oficial de Astra requeriría acceso aprobado y la interfaz de desarrollo que OpenAI publique para ese uso; la suscripción normal de ChatGPT no sustituye las credenciales de API.

## Compilar APK desde GitHub Actions

El workflow `.github/workflows/robad-ai-android.yml` compila `RobadAI/app` con el wrapper Gradle de la raíz del repositorio. El APK de prueba se sube como artefacto `RobadAI-debug-apk`.

## Preparar el servidor Ubuntu

Requisitos: Ubuntu con Docker Engine y Docker Compose, memoria y almacenamiento suficientes para el modelo local, y un dominio propio para publicar de forma segura.

1. En el servidor, copia la carpeta `RobadAI/server`.
2. Crea el archivo de configuración:

   ```bash
   cd RobadAI/server
   cp .env.example .env
   nano .env
   ```

3. Cambia `ROBAD_SECRET` por un valor aleatorio largo. Cambia `ROBAD_DOMAIN` por el dominio que ya esté apuntando a la IP pública de Ubuntu. No publiques el contenido de `.env`.
4. Inicia los servicios:

   ```bash
   docker compose up -d --build
   docker compose exec ollama ollama pull qwen2.5:3b
   docker compose logs -f api
   ```

5. Comprueba `https://TU-DOMINIO/health` y `https://TU-DOMINIO/docs`.
6. En la app, toca el indicador superior y escribe la dirección HTTPS del servidor.

El puerto 11434 de Ollama no se publica a Internet. El puerto MCP 8001 queda enlazado a localhost en el host; Caddy lo enruta bajo `/mcp/`.

## Imágenes y videos

La interfaz muestra las integraciones preparadas, pero la generación real no está activada en 0.1.0. Para ello hay que instalar y configurar un motor compatible, definir límites de uso y conectar sus flujos al servidor. No se presentan respuestas simuladas como si fueran archivos generados.

## Seguridad y estado de publicación

Esta es una base de desarrollo, no un servicio público listo para producción. Antes de abrir el registro a todo Internet hay que añadir límites de solicitudes, recuperación de cuentas, política de privacidad, supervisión, copias de seguridad y pruebas de seguridad. Usa HTTPS y no compartas contraseñas, claves ni tokens. El APK debug es solo para pruebas; no equivale a una publicación en Google Play.

## Compilar manualmente

Desde la raíz de este repositorio:

```bash
./gradlew --no-daemon -p RobadAI assembleDebug
```
