#!/usr/bin/env python3
"""Small authenticated HTTPS-facing bridge to a local LibreTranslate instance.

The Android keyboard sends text here only after the user taps TRADUCIR on an
explicitly selected passage. This service never logs request or response text.
"""
from __future__ import annotations

import hmac
import json
import os
import threading
import time
from collections import defaultdict, deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

HOST = os.environ.get("ROBAD_TRANSLATOR_HOST", "127.0.0.1")
PORT = int(os.environ.get("ROBAD_TRANSLATOR_PORT", "8765"))
UPSTREAM_URL = os.environ.get("LIBRETRANSLATE_URL", "http://127.0.0.1:5000/translate")
ACCESS_TOKEN = os.environ.get("ROBAD_TRANSLATOR_TOKEN", "")
UPSTREAM_TIMEOUT = float(os.environ.get("LIBRETRANSLATE_TIMEOUT", "24"))
MAX_TEXT_CHARS = 2000
MAX_BODY_BYTES = 12 * 1024
ALLOWED_LANGUAGES = {"en", "es", "pt", "fr", "de", "it", "ja"}
RATE_LIMIT_PER_MINUTE = 30

_rate_lock = threading.Lock()
_rate_windows: dict[str, deque[float]] = defaultdict(deque)


def build_translation_request(payload: object) -> dict[str, str]:
    if not isinstance(payload, dict):
        raise ValueError("El cuerpo JSON no es válido.")
    text = payload.get("text")
    source = payload.get("sourceLanguage", "auto")
    target = payload.get("targetLanguage", "en")
    if not isinstance(text, str) or not text.strip():
        raise ValueError("Selecciona texto para traducir.")
    if len(text) > MAX_TEXT_CHARS:
        raise ValueError("El texto supera el límite de 2000 caracteres.")
    if not isinstance(source, str) or source not in ALLOWED_LANGUAGES | {"auto"}:
        raise ValueError("El idioma de origen no es válido.")
    if not isinstance(target, str) or target not in ALLOWED_LANGUAGES:
        raise ValueError("El idioma de destino no es válido.")
    return {
        "q": text.strip(),
        "source": source,
        "target": target,
        "format": "text",
    }


def _rate_allowed(client_ip: str) -> bool:
    now = time.monotonic()
    with _rate_lock:
        window = _rate_windows[client_ip]
        while window and now - window[0] > 60:
            window.popleft()
        if len(window) >= RATE_LIMIT_PER_MINUTE:
            return False
        window.append(now)
        if len(_rate_windows) > 2000:
            stale = [key for key, values in _rate_windows.items() if not values or now - values[-1] > 120]
            for key in stale:
                _rate_windows.pop(key, None)
        return True


def _send_json(handler: BaseHTTPRequestHandler, status: int, payload: dict) -> None:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Cache-Control", "no-store")
    handler.send_header("X-Content-Type-Options", "nosniff")
    handler.end_headers()
    handler.wfile.write(body)


def _upstream_languages_url() -> str:
    parsed = urlsplit(UPSTREAM_URL)
    path = parsed.path.rsplit("/", 1)[0]
    return parsed._replace(path=path + "/languages", query="", fragment="").geturl()


class TranslatorHandler(BaseHTTPRequestHandler):
    server_version = "RobadTranslator/1.0"

    def log_message(self, format_string: str, *args) -> None:
        # Intentionally do not log request bodies, headers, selected text or translations.
        print("RobadTranslator: %s %s" % (self.command, self.path.split("?", 1)[0]))

    def do_GET(self) -> None:
        if self.path != "/health":
            _send_json(self, 404, {"ok": False, "message": "Ruta no encontrada."})
            return
        if not ACCESS_TOKEN:
            _send_json(self, 503, {"ok": False, "message": "El servidor no tiene un token configurado."})
            return
        try:
            request = Request(_upstream_languages_url(), headers={"Accept": "application/json"})
            with urlopen(request, timeout=UPSTREAM_TIMEOUT) as response:
                if response.status < 200 or response.status >= 300:
                    raise URLError("upstream unavailable")
            _send_json(self, 200, {"ok": True, "service": "robad-translator"})
        except Exception:
            _send_json(self, 503, {"ok": False, "message": "No se pudo conectar a la nube"})

    def do_POST(self) -> None:
        if self.path != "/api/translate":
            _send_json(self, 404, {"ok": False, "message": "Ruta no encontrada."})
            return
        if not ACCESS_TOKEN:
            _send_json(self, 503, {"ok": False, "message": "El servidor no tiene un token configurado."})
            return
        supplied = self.headers.get("Authorization", "")
        expected = "Bearer " + ACCESS_TOKEN
        if not hmac.compare_digest(supplied, expected):
            _send_json(self, 401, {"ok": False, "message": "Token no válido."})
            return

        client_ip = self.client_address[0] if self.client_address else "unknown"
        if not _rate_allowed(client_ip):
            _send_json(self, 429, {"ok": False, "message": "Demasiadas traducciones. Inténtalo más tarde."})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            _send_json(self, 400, {"ok": False, "message": "Longitud de solicitud no válida."})
            return
        if length <= 0 or length > MAX_BODY_BYTES:
            _send_json(self, 413, {"ok": False, "message": "La solicitud supera el límite permitido."})
            return
        try:
            raw = self.rfile.read(length)
            payload = json.loads(raw.decode("utf-8"))
            upstream_payload = build_translation_request(payload)
        except (UnicodeDecodeError, json.JSONDecodeError, ValueError):
            _send_json(self, 400, {"ok": False, "message": "No se pudo leer el texto seleccionado."})
            return

        try:
            request_body = json.dumps(upstream_payload, ensure_ascii=False).encode("utf-8")
            request = Request(
                UPSTREAM_URL,
                data=request_body,
                headers={"Content-Type": "application/json", "Accept": "application/json"},
                method="POST",
            )
            with urlopen(request, timeout=UPSTREAM_TIMEOUT) as response:
                result = json.loads(response.read(128 * 1024).decode("utf-8"))
            translated = result.get("translatedText") if isinstance(result, dict) else None
            if not isinstance(translated, str) or not translated.strip():
                raise ValueError("El motor de traducción devolvió una respuesta vacía.")
            _send_json(self, 200, {"ok": True, "translatedText": translated})
        except (HTTPError, URLError, TimeoutError, OSError, ValueError, json.JSONDecodeError):
            _send_json(self, 503, {"ok": False, "message": "No se pudo conectar a la nube"})


def main() -> None:
    if not ACCESS_TOKEN:
        raise SystemExit("Configura ROBAD_TRANSLATOR_TOKEN antes de iniciar el servicio.")
    if not UPSTREAM_URL.startswith(("http://127.0.0.1:", "http://localhost:")):
        raise SystemExit("Por seguridad, LibreTranslate debe estar enlazado a localhost.")
    server = ThreadingHTTPServer((HOST, PORT), TranslatorHandler)
    print("Robad Translator escuchando en %s:%s" % (HOST, PORT))
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
