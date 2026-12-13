# Publicar Robad directamente desde Termux (sin túneles)

Esta configuración publica el servidor que corre en el Android usando el dominio DNS del propietario y el reenvío del router. No usa Cloudflare Tunnel ni otro túnel. El modo público solo se habilita cuando hay certificados TLS válidos.

## Componentes y puertos

- Dominio DNS: por ejemplo play.tu-dominio.eu.org, apuntando a la IPv4 pública del router.
- Caddy: HTTPS web público en 443, redirigido internamente al puerto 8443 del teléfono; HTTP 80 se redirige internamente a 8080 para certificados.
- Robad Node.js: escucha solo en 127.0.0.1:8081; Caddy hace el proxy HTTPS y mantiene Socket.IO/WebSocket.
- Juego nativo C++: escucha solo en 127.0.0.1:7778.
- Proxy TLS nativo: escucha públicamente en TCP 7777 y reenvía el tráfico cifrado al servidor C++ privado.

No publiques 8081 ni 7778. Los únicos puertos externos de esta configuración son TCP 80, 443 y 7777.

## 1. DNS y router

1. Registra o solicita un dominio/subdominio que puedas administrar. La aprobación y disponibilidad dependen del proveedor.
2. Crea un registro DNS A para el nombre público y apunta a la IPv4 pública del router.
3. Reserva la IP local del teléfono en el router para que no cambie.
4. Configura estas reglas TCP hacia la IP local del teléfono:
   - Puerto externo 80 → puerto interno 8080.
   - Puerto externo 443 → puerto interno 8443.
   - Puerto externo 7777 → puerto interno 7777.
5. No reenvíes los puertos 8081 ni 7778.

Que la conexión no use CGNAT no garantiza que estos puertos estén disponibles: el router y el proveedor también deben permitir conexiones entrantes. Pide a un adulto que revise el panel del router y no publiques tu IP residencial en chats o redes.

## 2. Configurar Caddy para el sitio HTTPS

Copia los ejemplos al directorio raíz del repositorio:

~~~bash
cp public.env.example public.env
cp Caddyfile.public.example Caddyfile.public
~~~

Edita public.env y Caddyfile.public: cambia play.example.eu.org por el dominio aprobado. Mantén estas opciones:

~~~bash
AEMARCOS_BIND_HOST=127.0.0.1
AEMARCOS_TRUST_PROXY=1
AEMARCOS_PUBLIC_URL=https://TU_DOMINIO
ROBAD_PUBLIC_TLS_MODE=1
~~~

Instala Caddy en Termux:

~~~bash
pkg install -y caddy
~~~

El método de Termux aparece en la documentación de instalación de Caddy. El Caddyfile configura sus puertos internos 8080/8443; las opciones http_port y https_port permiten que el router traduzca los puertos públicos 80/443 a esos puertos internos.

Carga las variables antes de iniciar Caddy:

~~~bash
set -a
. ./public.env
set +a
caddy run --config ./Caddyfile.public --adapter caddyfile
~~~

Caddy debe poder renovar el certificado y escribir en un almacenamiento persistente. La ubicación real depende de la configuración de almacenamiento. Tras la primera emisión, localiza los archivos:

~~~bash
find "$HOME/.local/share/caddy" -type f \( -name "$ROBAD_PUBLIC_HOST.crt" -o -name "$ROBAD_PUBLIC_HOST.key" \) -print
~~~

Copia las rutas reales del certificado y la clave en ROBAD_TLS_CERT_FILE y ROBAD_TLS_KEY_FILE dentro de public.env. Nunca publiques la clave privada ni la subas a GitHub.

## 3. Iniciar Robad en modo público

En otra sesión de Termux, desde la raíz del proyecto:

~~~bash
pkg install -y clang nodejs-lts curl openssl
bash start-all-termux.sh
~~~

El script comprueba el servidor web, valida los mundos publicados, compila Spring Physics, inicia el C++ en loopback y levanta el proxy TLS nativo. El proxy limita las conexiones simultáneas para evitar que una ráfaga abra un número ilimitado de sockets.

Para volver al modo local/LAN, cambia ROBAD_PUBLIC_TLS_MODE=0 en public.env; el servidor C++ vuelve al modo directo local/LAN.

## 4. Conectar la aplicación Android

En la pantalla de conexión de FlingEngine/Robad:

- Host: el dominio, sin https:// ni http://.
- Puerto: 7777.

El menú Android utiliza TLS verificado para dominios públicos. El juego nativo crea un relay local en el teléfono para que el motor C++ conserve su protocolo mientras el enlace hasta el servidor viaja cifrado. Robad Studio y sus APIs usan https://TU_DOMINIO por el puerto 443. Las direcciones loopback y las IP privadas siguen usando el modo de desarrollo local.

El dominio debe tener un certificado válido para ese nombre. No aceptes advertencias de certificado ni desactives la validación TLS para forzar la conexión.

## 5. Cuentas y rendimiento

Las nuevas cuentas del servidor nativo se guardan con PBKDF2-HMAC-SHA256 y sal aleatoria. Las cuentas antiguas que usaban el formato histórico se actualizan al primer inicio de sesión correcto. El servidor requiere OpenSSL (pkg install openssl).

El proxy TLS tiene un máximo inicial de 12 conexiones simultáneas. No lo aumentes sin medir antes el rendimiento y la temperatura del teléfono. Mantén las primeras pruebas con pocos jugadores y observa RAM, temperatura, batería y estabilidad.

## Limitaciones

- El teléfono debe permanecer encendido, conectado a Internet y con Termux activo.
- Si la IPv4 pública cambia, el registro DNS A debe actualizarse.
- El router/proveedor puede bloquear puertos o aplicar restricciones aunque no haya CGNAT.
- Caddy debe seguir funcionando para HTTPS web y renovar certificados.
- El servidor nativo y el servicio web siguen ejecutándose en el mismo Android; esta configuración no convierte al teléfono en infraestructura 24/7.
