#!/data/data/com.termux/files/usr/bin/bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROBAD="$ROOT/robad-platform"
GAME="$ROOT/server"
WEB_PORT=8081
GAME_PORT="${1:-7777}"
PUBLIC_PANEL_MODE="${ROBAD_PUBLIC_PANEL:-1}"
PID_FILE="$ROOT/.robad-sidecar.pid"
LOG_FILE="$ROOT/robad-platform-termux.log"
TUNNEL_LOG_FILE="$ROOT/robad-public-panel-termux.log"
NATIVE_LOG_FILE="$ROOT/robad-native-termux.log"
PUBLIC_PANEL_URL_FILE="$ROOT/robad-public-panel.url"
OWN_WEB=0
NATIVE_PID=""
TUNNEL_PID=""
TUNNEL_URL=""

fail() {
  echo "ERROR: $1" >&2
  exit 1
}

cleanup() {
  if [[ -n "$TUNNEL_PID" ]] && kill -0 "$TUNNEL_PID" 2>/dev/null; then
    kill "$TUNNEL_PID" 2>/dev/null || true
    wait "$TUNNEL_PID" 2>/dev/null || true
  fi
  if [[ -n "$NATIVE_PID" ]] && kill -0 "$NATIVE_PID" 2>/dev/null; then
    kill "$NATIVE_PID" 2>/dev/null || true
    wait "$NATIVE_PID" 2>/dev/null || true
  fi
  rm -f "$PUBLIC_PANEL_URL_FILE"
  if [[ "$OWN_WEB" == 1 && -f "$PID_FILE" ]]; then
    local pid
    pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
    fi
    rm -f "$PID_FILE"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

case "$ROOT/" in
  "$HOME/"*) ;;
  *) fail "Extrae el proyecto dentro de HOME de Termux, por ejemplo ~/FlingEngine_v0.5.7. No ejecutes binarios desde ~/storage/downloads." ;;
esac

[[ "$GAME_PORT" =~ ^[0-9]+$ ]] && (( GAME_PORT >= 1 && GAME_PORT <= 65535 )) || fail "Puerto TCP no válido: $GAME_PORT"
[[ "$PUBLIC_PANEL_MODE" == "0" || "$PUBLIC_PANEL_MODE" == "1" ]] || fail "ROBAD_PUBLIC_PANEL solo admite 0 o 1."
if [[ "$PUBLIC_PANEL_MODE" == "1" ]] && ! command -v cloudflared >/dev/null 2>&1; then
  command -v pkg >/dev/null 2>&1 || fail "No encuentro el gestor de paquetes de Termux para instalar cloudflared."
  echo "=== Instalando cloudflared para crear el enlace HTTPS temporal ==="
  pkg install -y cloudflared || fail "No se pudo instalar cloudflared. Actualiza los repositorios de Termux e inténtalo otra vez."
fi
if [[ "$PUBLIC_PANEL_MODE" == "1" ]]; then
  command -v cloudflared >/dev/null 2>&1 || fail "cloudflared no quedó instalado correctamente."
fi
[[ -f "$ROBAD/server.js" ]] || fail "No encuentro robad-platform/server.js"
[[ -f "$GAME/main.cpp" && -f "$GAME/start-server-termux.sh" ]] || fail "No encuentro el servidor C++ en server/"

command -v node >/dev/null 2>&1 || fail "Falta Node.js. Ejecuta: pkg install nodejs-lts -y"
command -v npm >/dev/null 2>&1 || fail "Falta npm. Reinstala Node.js con: pkg install nodejs-lts -y"
node -e 'if (Number(process.versions.node.split(".")[0]) < 18) process.exit(1)' || fail "Robad requiere Node.js 18 o superior. Actualiza con: pkg install nodejs-lts -y"
command -v clang++ >/dev/null 2>&1 || fail "Falta clang++. Ejecuta: pkg install clang -y"
command -v curl >/dev/null 2>&1 || fail "Falta curl. Ejecuta: pkg install curl -y"

echo "=== Validando la API HTTP y el puente hacia TCP ==="
node --check "$ROBAD/server.js" || fail "Hay un error de sintaxis en robad-platform/server.js"
node --check "$ROBAD/scripts/native-http-bridge.js" || fail "Hay un error de sintaxis en el puente HTTP/TCP"

# Preserve both native TCP accounts and Robad platform data when updating folders.
for old_version in 0.5.11 0.5.10 0.5.9 0.5.8 0.5.7 0.5.6 0.5.5 0.5.4 0.5.3 0.5.2 0.5.1; do
  old_root="$HOME/FlingEngine_v$old_version"
  if [[ ! -s "$GAME/accounts.txt" && -s "$old_root/server/accounts.txt" ]]; then
    cp -p "$old_root/server/accounts.txt" "$GAME/accounts.txt"
    echo "Se conservaron las cuentas del servidor desde: $old_root/server/accounts.txt"
  fi
  if [[ ! -s "$ROBAD/data/accounts.json" && -d "$old_root/robad-platform/data" ]]; then
    mkdir -p "$ROBAD/data"
    cp -a "$old_root/robad-platform/data/." "$ROBAD/data/"
    echo "Se conservaron los datos de Robad desde: $old_root/robad-platform/data"
  fi
  if [[ -s "$GAME/accounts.txt" && -s "$ROBAD/data/accounts.json" ]]; then
    break
  fi
done

validate_native_world_files() {
  node - "$GAME/published-games.txt" "$GAME/native-worlds" <<'NODE'
const fs = require('node:fs');
const path = require('node:path');
const catalogPath = process.argv[2];
const worldsDir = process.argv[3];
const builtins = new Set(['classic-baseplate', 'classic-obby', 'classic-stairs']);
const rows = fs.existsSync(catalogPath)
  ? fs.readFileSync(catalogPath, 'utf8').split(/\r?\n/).filter(Boolean)
  : [];
if (!rows.length) console.log('No hay catálogo sincronizado; se habilitarán los tres juegos integrados.');
for (const row of rows) {
  const id = row.split('\t', 1)[0];
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(id)) {
    console.error('ID inválido en el catálogo: ' + id);
    process.exit(1);
  }
  const file = path.join(worldsDir, id + '.world');
  const exists = fs.existsSync(file) && fs.statSync(file).isFile() && fs.statSync(file).size > 0;
  if (!exists) {
    if (builtins.has(id)) {
      console.log('El juego integrado ' + id + ' usará su mapa de respaldo C++.');
      continue;
    }
    console.error('Falta el mundo personalizado: ' + id);
    process.exit(1);
  }
  const firstLine = fs.readFileSync(file, 'utf8').split(/\r?\n/, 1)[0];
  if (!/^SPAWN\|[-+0-9.eE]+\|[-+0-9.eE]+\|[-+0-9.eE]+$/.test(firstLine)) {
    console.error('El mundo no tiene un punto SPAWN válido: ' + id);
    process.exit(1);
  }
}
console.log('Catálogo nativo verificado; los tres juegos oficiales tienen respaldo C++.');
NODE
}

if curl -fsS "http://127.0.0.1:$WEB_PORT/api/status" 2>/dev/null | grep -q '"version":"1.9.113"'; then
  if [[ "$PUBLIC_PANEL_MODE" == "1" ]]; then
    fail "Robad ya está iniciado. Detén la sesión anterior con CTRL+C y reinicia con ROBAD_PUBLIC_PANEL=1 para que el panel quede limitado a loopback detrás del túnel."
  fi
  echo "Robad 1.9.113 ya está activo en el puerto $WEB_PORT."
elif curl -fsS "http://127.0.0.1:$WEB_PORT/" >/dev/null 2>&1; then
  fail "El puerto $WEB_PORT ya lo ocupa otra versión. Detén la sesión anterior de Robad y vuelve a iniciar."
else
  echo "=== Preparando dependencias de Robad ==="
  cd "$ROBAD"
  if [[ ! -d node_modules/express || ! -d node_modules/socket.io || ! -d node_modules/fengari || ! -d node_modules/three ]]; then
    npm install --omit=dev --no-audit --no-fund
  fi

  echo "=== Compilando y validando Spring Physics C++ ==="
  bash native-physics/build-termux.sh
  ENGINE_BIN="$ROBAD/native-physics/build/aemarcos-spring-physics"
  [[ -x "$ENGINE_BIN" ]] || fail "No se creó el ejecutable Spring Physics: $ENGINE_BIN"
  ENGINE_REPLY="$(printf 'PING\nQUIT\n' | "$ENGINE_BIN" 2>&1 | head -n 1)"
  [[ "$ENGINE_REPLY" == "PONG,SPRING_PHYSICS_CPP,1" ]] || fail "Spring Physics no respondió correctamente: ${ENGINE_REPLY:-sin respuesta}"

  echo "=== Iniciando Robad 1.9.113 en el puerto $WEB_PORT ==="
  WEB_BIND_HOST="0.0.0.0"
  TRUST_PROXY="0"
  if [[ "$PUBLIC_PANEL_MODE" == "1" ]]; then
    WEB_BIND_HOST="127.0.0.1"
    TRUST_PROXY="1"
  fi
  (
    cd "$ROBAD"
    nohup env PORT="$WEB_PORT" ROBAD_NATIVE_PORT="$GAME_PORT" AEMARCOS_PUBLIC_ORIGIN_FILE="$PUBLIC_PANEL_URL_FILE" AEMARCOS_BIND_HOST="$WEB_BIND_HOST" AEMARCOS_TRUST_PROXY="$TRUST_PROXY" node server.js >> "$LOG_FILE" 2>&1 &
    echo $! > "$PID_FILE"
  )
  OWN_WEB=1

  READY=0
  for _ in $(seq 1 30); do
    if curl -fsS "http://127.0.0.1:$WEB_PORT/api/status" 2>/dev/null | grep -q '"version":"1.9.113"'; then
      READY=1
      break
    fi
    sleep 1
  done
  if [[ "$READY" != 1 ]]; then
    echo "Robad no arrancó. Últimas líneas del registro:"
    tail -n 60 "$LOG_FILE" || true
    fail "No se pudo iniciar Robad 1.9.113."
  fi
fi

validate_native_world_files || fail "Robad no generó correctamente los mundos nativos. No iniciaré el juego con mapas incorrectos."

echo "=== Iniciando el servidor nativo y comprobando el puerto TCP $GAME_PORT ==="
: > "$NATIVE_LOG_FILE"
nohup bash "$GAME/start-server-termux.sh" "$GAME_PORT" >> "$NATIVE_LOG_FILE" 2>&1 < /dev/null &
NATIVE_PID=$!

NATIVE_READY=0
for _ in $(seq 1 600); do
  if ! kill -0 "$NATIVE_PID" 2>/dev/null; then
    echo "El servidor nativo terminó antes de quedar disponible. Registro:"
    tail -n 80 "$NATIVE_LOG_FILE" || true
    fail "El servidor de partidas no pudo iniciar."
  fi
  if curl -fsS "http://127.0.0.1:$WEB_PORT/api/native-bridge/health" 2>/dev/null | grep -q '"reachable":true'; then
    NATIVE_READY=1
    break
  fi
  sleep 1
done

if [[ "$NATIVE_READY" != 1 ]]; then
  echo "El servidor nativo no abrió el puerto $GAME_PORT. Últimas líneas del registro:"
  tail -n 80 "$NATIVE_LOG_FILE" || true
  fail "No se publicará Robad porque el servidor de partidas todavía no está listo."
fi

echo "Servidor TCP $GAME_PORT: ACTIVO y verificado."

if [[ "$PUBLIC_PANEL_MODE" == "1" ]]; then
  echo "=== Publicando Robad API + Socket.IO WSS + puente TCP del juego mediante HTTPS ==="
  : > "$TUNNEL_LOG_FILE"
  nohup cloudflared tunnel --url "http://127.0.0.1:$WEB_PORT" >> "$TUNNEL_LOG_FILE" 2>&1 < /dev/null &
  TUNNEL_PID=$!
  for _ in $(seq 1 60); do
    TUNNEL_URL="$(grep -Eo 'https://[A-Za-z0-9-]+\.trycloudflare\.com' "$TUNNEL_LOG_FILE" | head -n 1 || true)"
    [[ -n "$TUNNEL_URL" ]] && break
    if ! kill -0 "$TUNNEL_PID" 2>/dev/null; then
      echo "Cloudflare Tunnel terminó antes de generar el enlace:"
      tail -n 50 "$TUNNEL_LOG_FILE" || true
      fail "No se pudo publicar el panel."
    fi
    sleep 1
  done
  if [[ -z "$TUNNEL_URL" ]]; then
    tail -n 50 "$TUNNEL_LOG_FILE" || true
    fail "No apareció un enlace público en 60 segundos."
  fi
  printf '%s\n' "$TUNNEL_URL" > "$PUBLIC_PANEL_URL_FILE"
  chmod 600 "$PUBLIC_PANEL_URL_FILE"
  echo
  echo "Servidor público Robad (HTTPS/WSS): $TUNNEL_URL"
  echo "Robad Studio público: $TUNNEL_URL/studio"
  echo "El juego nativo viaja por WSS autenticado; el puerto TCP $GAME_PORT permanece privado."
  echo "El enlace temporal cambiará cuando reinicies este servidor."
else
  echo
  echo "Robad Studio local: http://127.0.0.1:$WEB_PORT/studio"
fi

echo "Servidor de juego nativo: puerto TCP $GAME_PORT"
echo "Mantén esta sesión de Termux abierta. CTRL+C detiene los servidores y el túnel."
wait "$NATIVE_PID"
