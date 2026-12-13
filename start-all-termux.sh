#!/data/data/com.termux/files/usr/bin/bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PUBLIC_CONFIG="$ROOT/public.env"
if [[ -f "$PUBLIC_CONFIG" ]]; then
  set -a
  # Local operator config only. Never commit public.env or private certificate files.
  # shellcheck disable=SC1090
  . "$PUBLIC_CONFIG"
  set +a
fi

ROBAD="$ROOT/robad-platform"
GAME="$ROOT/server"
WEB_PORT="${ROBAD_WEB_PORT:-8081}"
GAME_PORT="${1:-${ROBAD_TLS_PORT:-7777}}"
NATIVE_INTERNAL_PORT="${ROBAD_NATIVE_INTERNAL_PORT:-7778}"
PID_FILE="$ROOT/.robad-sidecar.pid"
LOG_FILE="$ROOT/robad-platform-termux.log"
NATIVE_LOG_FILE="$ROOT/native-server-termux.log"
OWN_WEB=0
NATIVE_PID=""

fail() { echo "ERROR: $1" >&2; exit 1; }

case "$ROOT/" in
  "$HOME/"*) ;;
  *) fail "Extrae el proyecto dentro de HOME de Termux, no en ~/storage/downloads: Android bloquea ejecutar binarios desde almacenamiento compartido." ;;
esac

[[ "$GAME_PORT" =~ ^[0-9]+$ ]] && (( GAME_PORT >= 1 && GAME_PORT <= 65535 )) || fail "Puerto público TCP incorrecto: $GAME_PORT"
[[ "$WEB_PORT" =~ ^[0-9]+$ ]] && (( WEB_PORT >= 1 && WEB_PORT <= 65535 )) || fail "Puerto web incorrecto: $WEB_PORT"
[[ -d "$ROBAD" && -f "$ROBAD/server.js" ]] || fail "No encuentro robad-platform/server.js"
[[ -f "$GAME/start-server-termux.sh" ]] || fail "No encuentro server/start-server-termux.sh"

validate_native_world_files() {
  node - "$GAME/published-games.txt" "$GAME/native-worlds" <<'NODE'
const fs = require('node:fs');
const path = require('node:path');
const catalogPath = process.argv[2];
const worldsDir = process.argv[3];
if (!fs.existsSync(catalogPath) || !fs.statSync(catalogPath).isFile()) {
  console.error('No existe server/published-games.txt.');
  process.exit(1);
}
if (!fs.existsSync(worldsDir) || !fs.statSync(worldsDir).isDirectory()) {
  console.error('No existe server/native-worlds/.');
  process.exit(1);
}
const rows = fs.readFileSync(catalogPath, 'utf8').split(/\r?\n/).filter(Boolean);
if (!rows.length) {
  console.error('El catálogo nativo está vacío.');
  process.exit(1);
}
for (const row of rows) {
  const id = row.split('\t', 1)[0];
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(id)) continue;
  const file = path.join(worldsDir, id + '.world');
  if (!fs.existsSync(file) || !fs.statSync(file).isFile() || fs.statSync(file).size === 0) {
    console.error('Falta el mundo nativo del juego: ' + id);
    process.exit(1);
  }
  const firstLine = fs.readFileSync(file, 'utf8').split(/\r?\n/, 1)[0];
  if (!/^SPAWN\|[-+0-9.eE]+\|[-+0-9.eE]+\|[-+0-9.eE]+$/.test(firstLine)) {
    console.error('El mundo nativo no tiene un SPAWN válido: ' + id);
    process.exit(1);
  }
}
console.log('Sincronización nativa verificada: ' + rows.length + ' mundos.');
NODE
}

# Preserve existing native accounts when moving from earlier folders. Never overwrite.
if [[ ! -s "$GAME/accounts.txt" ]]; then
  for old_accounts in \
    "$HOME/FlingEngine_v0.5.2/server/accounts.txt" \
    "$HOME/FlingEngine_v0.5.1/server/accounts.txt"; do
    if [[ -s "$old_accounts" ]]; then
      cp -p "$old_accounts" "$GAME/accounts.txt"
      echo "Se conservaron las cuentas nativas desde: $old_accounts"
      break
    fi
  done
fi

command -v node >/dev/null 2>&1 || fail "Falta Node.js. Ejecuta: pkg install nodejs-lts -y"
command -v npm >/dev/null 2>&1 || fail "Falta npm. Reinstala Node.js con: pkg install nodejs-lts -y"
node -e 'const major = Number(process.versions.node.split(".")[0]); if (major < 18) process.exit(1);' || fail "Robad requiere Node.js 18 o superior."
command -v clang++ >/dev/null 2>&1 || fail "Falta clang++. Ejecuta: pkg install clang -y"
command -v openssl >/dev/null 2>&1 || fail "Falta OpenSSL. Ejecuta: pkg install openssl -y"
command -v curl >/dev/null 2>&1 || fail "Falta curl. Ejecuta: pkg install curl -y"

cleanup() {
  if [[ -n "$NATIVE_PID" ]] && kill -0 "$NATIVE_PID" 2>/dev/null; then
    kill "$NATIVE_PID" 2>/dev/null || true
    wait "$NATIVE_PID" 2>/dev/null || true
  fi
  if [[ "$OWN_WEB" == "1" && -f "$PID_FILE" ]]; then
    local pid
    pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
    fi
    rm -f "$PID_FILE"
  fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM

if curl -fsS "http://127.0.0.1:$WEB_PORT/api/status" 2>/dev/null | grep -q '"version":"1.9.111"'; then
  if [[ "${ROBAD_PUBLIC_TLS_MODE:-0}" == "1" ]]; then
    fail "Ya hay un Robad ejecutándose. Detén la instancia anterior y vuelve a iniciar con public.env para asegurar que solo escucha en loopback."
  fi
  echo "Robad 1.9.111 ya responde en el puerto web $WEB_PORT."
elif curl -fsS "http://127.0.0.1:$WEB_PORT/" >/dev/null 2>&1; then
  fail "El puerto $WEB_PORT ya lo ocupa otra versión o aplicación. Detén ese servicio antes de iniciar Robad."
else
  echo "=== Preparando dependencias de Robad ==="
  cd "$ROBAD"
  if [[ ! -d node_modules/express || ! -d node_modules/socket.io || ! -d node_modules/fengari ]]; then
    npm install --omit=dev --no-audit --no-fund
  fi
  echo "=== Preparando Spring Physics C++ para Termux ==="
  bash native-physics/build-termux.sh
  ENGINE_BIN="$ROBAD/native-physics/build/aemarcos-spring-physics"
  [[ -x "$ENGINE_BIN" ]] || fail "Spring Physics no produjo un ejecutable válido: $ENGINE_BIN"
  ENGINE_REPLY="$(printf 'PING\nQUIT\n' | "$ENGINE_BIN" 2>&1 | head -n 1)"
  [[ "$ENGINE_REPLY" == "PONG,SPRING_PHYSICS_CPP,1" ]] || fail "Spring Physics no respondió PING/PONG. No iniciaré Robad sin el motor C++ funcional."
  echo "Spring Physics C++ validado."
  echo "=== Iniciando Robad 2014 en puerto web $WEB_PORT ==="
  (
    cd "$ROBAD"
    nohup env \
      PORT="$WEB_PORT" \
      AEMARCOS_BIND_HOST="${AEMARCOS_BIND_HOST:-0.0.0.0}" \
      AEMARCOS_TRUST_PROXY="${AEMARCOS_TRUST_PROXY:-0}" \
      AEMARCOS_PUBLIC_URL="${AEMARCOS_PUBLIC_URL:-}" \
      node server.js >> "$LOG_FILE" 2>&1 &
    echo $! > "$PID_FILE"
  )
  OWN_WEB=1
  ready=0
  for _ in $(seq 1 30); do
    if curl -fsS "http://127.0.0.1:$WEB_PORT/api/status" 2>/dev/null | grep -q '"version":"1.9.111"'; then
      ready=1
      break
    fi
    sleep 1
  done
  if [[ "$ready" != "1" ]]; then
    echo "Robad no arrancó. Últimas líneas del registro:"
    tail -n 60 "$LOG_FILE" || true
    fail "No se pudo iniciar el servidor web de Robad."
  fi
fi

validate_native_world_files || fail "No iniciaré el motor con mundos nativos incompletos o desincronizados."

if [[ "${ROBAD_PUBLIC_TLS_MODE:-0}" == "1" ]]; then
  [[ "${AEMARCOS_BIND_HOST:-}" == "127.0.0.1" ]] || fail "En modo público seguro, AEMARCOS_BIND_HOST debe ser 127.0.0.1 (el sitio queda detrás de Caddy)."
  [[ -s "${ROBAD_TLS_CERT_FILE:-}" && -s "${ROBAD_TLS_KEY_FILE:-}" ]] || fail "Falta el certificado TLS. Configura ROBAD_TLS_CERT_FILE y ROBAD_TLS_KEY_FILE en public.env."
  [[ "$NATIVE_INTERNAL_PORT" != "$GAME_PORT" ]] || fail "El puerto TCP interno debe ser distinto del puerto TLS público."
  [[ "$NATIVE_INTERNAL_PORT" =~ ^[0-9]+$ ]] && (( NATIVE_INTERNAL_PORT >= 1 && NATIVE_INTERNAL_PORT <= 65535 )) || fail "Puerto interno incorrecto."
  echo "Robad Studio público: ${AEMARCOS_PUBLIC_URL:-'(configura AEMARCOS_PUBLIC_URL)'}/studio"
  echo "Juego nativo TLS: ${ROBAD_PUBLIC_HOST:-'(configura ROBAD_PUBLIC_HOST)'}:$GAME_PORT"
  echo "=== Iniciando motor TCP privado en 127.0.0.1:$NATIVE_INTERNAL_PORT ==="
  (cd "$ROOT" && bash "$GAME/start-server-termux.sh" "$NATIVE_INTERNAL_PORT" 127.0.0.1 >> "$NATIVE_LOG_FILE" 2>&1) &
  NATIVE_PID=$!
  native_ready=0
  for _ in $(seq 1 60); do
    if ! kill -0 "$NATIVE_PID" 2>/dev/null; then
      tail -n 60 "$NATIVE_LOG_FILE" || true
      fail "El servidor TCP privado terminó antes de quedar listo."
    fi
    if node -e 'const net=require("node:net");const s=net.connect(Number(process.argv[1]),"127.0.0.1");s.setTimeout(700);s.on("connect",()=>{s.destroy();process.exit(0)});s.on("error",()=>process.exit(1));s.on("timeout",()=>{s.destroy();process.exit(1)})' "$NATIVE_INTERNAL_PORT"; then
      native_ready=1
      break
    fi
    sleep 1
  done
  [[ "$native_ready" == "1" ]] || fail "El servidor TCP privado no abrió el puerto $NATIVE_INTERNAL_PORT."
  echo "=== Iniciando proxy TLS nativo en 0.0.0.0:$GAME_PORT ==="
  ROBAD_TLS_BIND_HOST="${ROBAD_TLS_BIND_HOST:-0.0.0.0}" \
  ROBAD_TLS_PORT="$GAME_PORT" \
  ROBAD_NATIVE_HOST="127.0.0.1" \
  ROBAD_NATIVE_PORT="$NATIVE_INTERNAL_PORT" \
  node "$ROBAD/scripts/native-tls-proxy.js"
else
  echo "Robad Studio local: http://127.0.0.1:$WEB_PORT/studio"
  echo "Juego nativo local/LAN: 0.0.0.0:$GAME_PORT"
  echo "Abre FlingEngine y pulsa 'Abrir Robad Studio'."
  echo "Deja Termux abierto. CTRL+C detiene los servidores."
  cd "$ROOT"
  bash "$GAME/start-server-termux.sh" "$GAME_PORT"
fi