#!/data/data/com.termux/files/usr/bin/bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROBAD="$ROOT/robad-platform"
GAME="$ROOT/server"
WEB_PORT=8081
GAME_PORT="${1:-7777}"
PID_FILE="$ROOT/.robad-sidecar.pid"
LOG_FILE="$ROOT/robad-platform-termux.log"
OWN_WEB=0

fail() {
  echo "ERROR: $1" >&2
  exit 1
}

case "$ROOT/" in
  "$HOME/"*) ;;
  *) fail "Extrae el proyecto dentro de HOME de Termux, por ejemplo ~/FlingEngine_v0.5.7. No ejecutes binarios desde ~/storage/downloads." ;;
esac

[[ "$GAME_PORT" =~ ^[0-9]+$ ]] && (( GAME_PORT >= 1 && GAME_PORT <= 65535 )) || fail "Puerto TCP no válido: $GAME_PORT"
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
  (
    cd "$ROBAD"
    nohup env PORT="$WEB_PORT" node server.js >> "$LOG_FILE" 2>&1 &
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

echo
echo "Robad Studio: http://127.0.0.1:$WEB_PORT/studio"
echo "Servidor de juego nativo: puerto TCP $GAME_PORT"
echo "El servidor está listo. Abre FlingEngine y entra al juego."
echo "Mantén esta sesión de Termux abierta. CTRL+C detiene los servidores."

cleanup() {
  if [[ "$OWN_WEB" == 1 && -f "$PID_FILE" ]]; then
    local pid
    pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
    fi
    rm -f "$PID_FILE"
  fi
}
trap cleanup EXIT INT TERM

cd "$ROOT"
bash "$GAME/start-server-termux.sh" "$GAME_PORT"
