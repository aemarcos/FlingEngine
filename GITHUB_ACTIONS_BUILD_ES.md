# Compilar FlingEngine 0.5.4 con GitHub Actions

Este proyecto usa GitHub Actions para compilar el cliente Android, el motor nativo C++ y sus artefactos. La compilación se inicia desde Termux con el publicador que usa GitHub Git Data API; no clona el repositorio ni vuelve a generar la firma permanente.

## 1. Preparar Termux

```bash
pkg install -y gh nodejs unzip
gh auth status
```

La cuenta de GitHub debe tener permiso de escritura en `aemarcos/FlingEngine` y el scope `repo`. Los secretos de firma existentes deben permanecer configurados: `FLINGENGINE_KEYSTORE_BASE64` y `FLINGENGINE_KEYSTORE_PASSWORD`. No generes otra clave de firma.

## 2. Publicar los cambios y lanzar una compilación

Desde la carpeta extraída del proyecto: `FlingEngine_v0.5.4_ROBAD_COMMUNITY_WALLET_SUPPORT`, ejecuta: 

```bash
bash publish-build-v054-api-termux.sh
```

El script valida los 25 archivos de la actualización, crea un único commit vía GitHub API y lanza `android-build.yml`. Si pierde conexión al consultar las ejecuciones, no crea otro commit ni lanza otra compilación a ciegas: abre la página Actions y comprueba el estado.

## 3. Descargar los artefactos

Abre https://github.com/aemarcos/FlingEngine/actions, entra en la ejecución nueva y descarga: 

- `FlingEngine-v0.5.4-debug-apk`: APK para probar en el teléfono.
- `FlingEngine-v0.5.4-release-apk`: APK firmada de release.
- `FlingEngine-v0.5.4-release-aab`: Android App Bundle firmado para Play Console.

También puedes consultar el ID de ejecución desde Termux: 

```bash
gh run list --repo aemarcos/FlingEngine --workflow android-build.yml --branch main --limit 5
```

Después de copiar el ID: 

```bash
RUN_ID=ESCRIBE_AQUI_EL_ID
mkdir -p "$HOME/FlingEngine_054_APK"
gh run download "$RUN_ID" --repo aemarcos/FlingEngine --name FlingEngine-v0.5.4-debug-apk --dir "$HOME/FlingEngine_054_APK"
```

## Configuración antes de habilitar compras reales

La tienda usa tres productos de compra única configurados en Play Console: `robad_coins_100`, `robad_coins_550` y `robad_coins_1200`. Sus precios se consultan a Google Play. Para acreditar monedas, el servidor Robad necesita `GOOGLE_PLAY_PACKAGE_NAME=com.flingengine.game` y `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`; el servicio debe tener permiso Android Publisher en la aplicación. El AAB debe subirse a una pista interna y los productos deben estar habilitados para los testers antes de que aparezcan las opciones de compra. Las pruebas deben usar cuentas de licencia y ser administradas por el titular adulto de Play Console.

El servidor verifica la compra y la vincula a la cuenta Robad usando el identificador ofuscado enviado a Google Play. No se acredita una compra pendiente, no se guardan datos de tarjeta en FlingEngine y la clave privada de Google nunca va dentro de la APK.

## Soporte y notificaciones

Los tickets se guardan en el servidor. La cuenta oficial `aemarcos` puede abrir el buzón administrativo; MainActivity consulta tickets nuevos y muestra notificaciones locales mientras el proceso está activo. Para notificaciones push garantizadas cuando Android haya cerrado la app, falta configurar Firebase Cloud Messaging, el archivo de configuración Android y credenciales del servidor.

La compilación de GitHub verifica Java, Gradle y NDK; no demuestra por sí sola que el servicio de compras esté configurado ni que se haya probado en un teléfono físico.
