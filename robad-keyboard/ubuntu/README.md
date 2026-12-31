# Servidor traductor de Robad Keyboard (Ubuntu)

El teclado Android no incorpora un motor de teclado externo ni traduce en el teléfono. El módulo Android dibuja y procesa sus propias teclas. La traducción se realiza en tu servidor Ubuntu cuando el usuario selecciona texto y pulsa **TRADUCIR**.

## Qué necesita Ubuntu

- Ubuntu con Docker, Python 3 y Caddy.
- LibreTranslate ejecutándose solo en `127.0.0.1:5000`.
- El puente de Robad en `127.0.0.1:8765`.
- Un dominio HTTPS que apunte al servidor Ubuntu.

La primera descarga de LibreTranslate y sus modelos necesita Internet. Después de descargar los modelos de idioma, el servicio de traducción puede ejecutarse en la máquina Ubuntu sin que el móvil tenga que llevar esos modelos.

## 1. Crear LibreTranslate local

Ejemplo para los idiomas que ofrece el teclado:

```bash
docker run -d \
  --name robad-libretranslate \
  --restart unless-stopped \
  -p 127.0.0.1:5000:5000 \
  libretranslate/libretranslate:latest \
  --load-only en,es,pt,fr,de,it,ja
```

El puerto 5000 queda enlazado a localhost. No lo publiques directamente en Internet.

## 2. Instalar el puente de Robad

```bash
sudo useradd --system --home /opt/robad-translator --shell /usr/sbin/nologin robad-translator
sudo mkdir -p /opt/robad-translator
sudo cp translate_api.py /opt/robad-translator/
sudo chown -R robad-translator:robad-translator /opt/robad-translator
sudo python3 -m venv /opt/robad-translator/venv
sudo install -m 600 robad-translator.env.example /etc/robad-translator.env
```

Genera un token largo y privado, por ejemplo:

```bash
openssl rand -hex 32
sudo nano /etc/robad-translator.env
```

Cambia `ROBAD_TRANSLATOR_TOKEN` por el secreto generado. No guardes ese token en GitHub, en el APK ni en archivos públicos.

Instala la unidad systemd:

```bash
sudo cp robad-translator.service /etc/systemd/system/robad-translator.service
sudo systemctl daemon-reload
sudo systemctl enable --now robad-translator
sudo systemctl status robad-translator
```

El servicio escucha solo en `127.0.0.1:8765`.

## 3. Publicar únicamente por HTTPS

Configura un dominio que apunte a tu Ubuntu y Caddy con el contenido de `Caddyfile.example`. Caddy gestiona el certificado HTTPS y reenvía las solicitudes al puente local.

No abras públicamente los puertos 5000 o 8765. Para el móvil, utiliza solo la dirección HTTPS de Caddy, por ejemplo `https://translate.tudominio.com`.

## 4. Configurar Robad Keyboard

Abre Robad Keyboard en Android y escribe:

- **Servidor Ubuntu:** la dirección base HTTPS, sin añadir `/api/translate`.
- **Token:** el mismo valor de `ROBAD_TRANSLATOR_TOKEN`.
- **Idioma:** idioma al que se traducirá el texto.

Pulsa **Guardar configuración** y después **Probar conexión con Ubuntu**. La prueba consulta `GET /health` y no envía texto.

El endpoint de traducción es `POST /api/translate`. Recibe `text`, `sourceLanguage` y `targetLanguage`, y devuelve `translatedText`.

## Comportamiento y privacidad

- Las pulsaciones normales se procesan localmente en el IME.
- No hay historial, telemetría de teclas ni registro de texto.
- Solo se envía el fragmento que el usuario seleccionó explícitamente al pulsar **TRADUCIR**.
- El resultado aparece como vista previa. Solo se inserta al pulsar **INSERTAR**.
- El token se guarda cifrado con Android Keystore.
- El servidor limita cada texto a 2000 caracteres y limita las solicitudes por dirección IP.
- Si el teléfono pierde Internet o el servidor deja de responder, el teclado muestra exactamente **No se pudo conectar a la nube**. No inventa ni devuelve una traducción sin conexión.
- Si la URL todavía no se ha configurado, el teclado pide configurar el servidor Ubuntu.

## Pruebas

```bash
python3 -m unittest -v test_translate_api.py
python3 -m py_compile translate_api.py
```
