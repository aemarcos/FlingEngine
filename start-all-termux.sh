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

fail() { echo "ERROR: $1" >&2; exit 1; }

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
const rows = fs.readFileSync(catalogPath, 'utf8').split(/\\r?\\n/).filter(Boolean);
if (!rows.length) { console.error('El catálogo nativo está vacío.'); process.exit(1); }
for (const row of rows) {
  const id = row.split('\\t', 1)[0];
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(id)) continue;
  const file = path.join(worldsDir, id + '.world');
  if (!fs.existsSync(file) || !fs.statSync(file).isFile() || fs.statSync(file).size === 0) {
    console.error('Falta el mundo nativo del juego: ' + id);
    process.exit(1);
  }
  const firstLine = fs.readFileSync(file, 'utf8').split(/\\r?\\n/, 1)[0];
  if (!/^SPAWN\\|[-+0-9.eE]+\\|[-+0-9.eE]+\\|[-+0-9.eE]+$/.test(firstLine)) {
    console.error('El mundo nativo no tiene un SPAWN válido: ' + id);
    process.exit(1);
  }
}
console.log('Sincronización nativa verificada: ' + rows.length + ' mundos.');
NODE
}

# Keep native FlingEngine accounts when moving from the previous 0.5.2 folder.
# Never overwrite a destination account database that already exists.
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
node -e 'const major = Number(process.versions.node.split(".")[0]); if (major < 18) process.exit(1);' || fail "Robad requiere Node.js 18 o superior. Actualiza con: pkg install nodejs-lts -y"
command -v clang++ >/dev/null 2>&1 || fail "Falta clang++. Ejecuta: pkg install clang -y"
command -v curl >/dev/null 2>&1 || fail "Falta curl. Ejecuta: pkg install curl -y"

if curl -fsS "http://127.0.0.1:$WEB_PORT/api/status" 2>/dev/null | grep -q '"version":"1.9.111"'; then
  echo "Robad 1.9.111 ya responde en http://127.0.0.1:$WEB_PORT; no iniciaré otro proceso."
elif curl -fsS "http://127.0.0.1:$WEB_PORT/" >/dev/null 2>&1; then
  fail "El puerto $WEB_PORT ya lo ocupa otro servidor o una versión distinta de Robad. Detén ese servicio antes de iniciar Robad 1.9.111."
else
  echo "=== Preparando dependencias de Robad ==="
  cd "$ROBAD"
  if [[ ! -d node_modules/express || ! -d node_modules/socket.io || ! -d node_modules/fengari ]]; then
    npm install --omit=dev --no-audit --no-fund
  fi
  echo "=== Preparando Spring Physics C++ para Termux ==="
  (cd "$ROBAD" && bash native-physics/build-termux.sh)
  ENGINE_BIN="$ROBAD/native-physics/build/aemarcos-spring-physics"
  [[ -x "$ENGINE_BIN" ]] || fail "Spring Physics se compiló pero el ejecutable no tiene permiso de ejecución: $ENGINE_BIN"
  ENGINE_REPLY="$(printf 'PING\nQUIT\n' | "$ENGINE_BIN" 2>&1 | head -n 1)"
  [[ "$ENGINE_REPLY" == "PONG,SPRING_PHYSICS_CPP,1" ]] || fail "El ejecutable Spring Physics no respondió al PING. Respuesta: ${ENGINE_REPLY:-vacía}. No iniciaré Robad sin el motor C++ funcional."
  echo "Spring Physics C++ validado: PING/PONG correcto."
  echo "=== Iniciando Robad 2014 v1.9.111 en puerto $WEB_PORT ==="
  (cd "$ROBAD" && nohup env PORT="$WEB_PORT" node server.js >> "$LOG_FILE" 2>&1 & echo $! > "$PID_FILE")
  OWN_WEB=1
  ready=0
  for _ in $(seq 1 30); do
    if curl -fsS "http://127.0.0.1:$WEB_PORT/api/status" 2>/dev/null | grep -q '"version":"1.9.111"'; then ready=1; break; fi
    sleep 1
  done
  if [[ "$ready" != 1 ]]; then
    echo "No arrancó Robad. Últimas líneas del registro:"
    tail -n 60 "$LOG_FILE" || true
    if [[ -f "$PID_FILE" ]]; then kill "$(cat "$PID_FILE")" 2>/dev/null || true; rm -f "$PID_FILE"; fi
    fail "No se pudo iniciar el servidor web de Robad."
  fi
fi

if ! validate_native_world_files; then
  echo "El servidor web respondió, pero los mundos nativos de ESTA carpeta no están sincronizados."
  echo "Puede que el puerto 8081 esté usando Robad desde una carpeta antigua distinta."
  fail "No iniciaré el motor con mapas genéricos repetidos. Detén el servidor Robad anterior y vuelve a ejecutar este script."
fi

echo "Robad Studio: http://127.0.0.1:$WEB_PORT/studio"
echo "Juego nativo TCP: 0.0.0.0:$GAME_PORT"
echo "Abre FlingEngine en Android y pulsa 'Abrir Robad Studio'."
echo "Deja esta sesión de Termux abierta. CTRL+C detiene el servidor de juego."

cleanup() {
  if [[ "$OWN_WEB" == 1 && -f "$PID_FILE" ]]; then
    local pid
    pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then kill "$pid" 2>/dev/null || true; fi
    rm -f "$PID_FILE"
  fi
}
trap cleanup EXIT INT TERM
cd "$ROOT"
bash "$GAME/start-server-termux.sh" "$GAME_PORT"
\\t' read -r game_id title description players; do
    [[ -z "$game_id" ]] && continue
    [[ "$game_id" =~ ^[A-Za-z0-9._-]{1,100}$ ]] || continue
    if [[ ! -s "$worlds/$game_id.world" ]]; then
      echo "Falta el mundo nativo del juego: $game_id"
      return 1
    fi
  done < "$catalog"
  return 0
}
case "$ROOT/" in
  "$HOME/"*) ;;
  *) fail "Extrae el proyecto dentro de HOME de Termux (~/FlingEngine_v0.5.3), no en ~/storage/downloads: Android bloquea ejecutar binarios desde almacenamiento compartido." ;;
esac
[[ "$GAME_PORT" =~ ^[0-9]+$ ]] && (( GAME_PORT >= 1 && GAME_PORT <= 65535 )) || fail "Puerto TCP incorrecto: $GAME_PORT"
[[ -d "$ROBAD" && -f "$ROBAD/server.js" ]] || fail "No encuentro robad-platform/server.js"
[[ -f "$GAME/start-server-termux.sh" ]] || fail "No encuentro server/start-server-termux.sh"

# Keep native FlingEngine accounts when moving from the previous 0.5.2 folder.
# Never overwrite a destination account database that already exists.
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
node -e 'const major = Number(process.versions.node.split(".")[0]); if (major < 18) process.exit(1);' || fail "Robad requiere Node.js 18 o superior. Actualiza con: pkg install nodejs-lts -y"
command -v clang++ >/dev/null 2>&1 || fail "Falta clang++. Ejecuta: pkg install clang -y"
command -v curl >/dev/null 2>&1 || fail "Falta curl. Ejecuta: pkg install curl -y"

if curl -fsS "http://127.0.0.1:$WEB_PORT/api/status" 2>/dev/null | grep -q '"version":"1.9.111"'; then
  echo "Robad 1.9.111 ya responde en http://127.0.0.1:$WEB_PORT; no iniciaré otro proceso."
elif curl -fsS "http://127.0.0.1:$WEB_PORT/" >/dev/null 2>&1; then
  fail "El puerto $WEB_PORT ya lo ocupa otro servidor o una versión distinta de Robad. Detén ese servicio antes de iniciar Robad 1.9.111."
else
  echo "=== Preparando dependencias de Robad ==="
  cd "$ROBAD"
  if [[ ! -d node_modules/express || ! -d node_modules/socket.io || ! -d node_modules/fengari ]]; then
    npm install --omit=dev --no-audit --no-fund
  fi
  echo "=== Preparando Spring Physics C++ para Termux ==="
  (cd "$ROBAD" && bash native-physics/build-termux.sh)
  ENGINE_BIN="$ROBAD/native-physics/build/aemarcos-spring-physics"
  [[ -x "$ENGINE_BIN" ]] || fail "Spring Physics se compiló pero el ejecutable no tiene permiso de ejecución: $ENGINE_BIN"
  ENGINE_REPLY="$(printf 'PING\nQUIT\n' | "$ENGINE_BIN" 2>&1 | head -n 1)"
  [[ "$ENGINE_REPLY" == "PONG,SPRING_PHYSICS_CPP,1" ]] || fail "El ejecutable Spring Physics no respondió al PING. Respuesta: ${ENGINE_REPLY:-vacía}. No iniciaré Robad sin el motor C++ funcional."
  echo "Spring Physics C++ validado: PING/PONG correcto."
  echo "=== Iniciando Robad 2014 v1.9.111 en puerto $WEB_PORT ==="
  (cd "$ROBAD" && nohup env PORT="$WEB_PORT" node server.js >> "$LOG_FILE" 2>&1 & echo $! > "$PID_FILE")
  OWN_WEB=1
  ready=0
  for _ in $(seq 1 30); do
    if curl -fsS "http://127.0.0.1:$WEB_PORT/api/status" 2>/dev/null | grep -q '"version":"1.9.111"'; then ready=1; break; fi
    sleep 1
  done
  if [[ "$ready" != 1 ]]; then
    echo "No arrancó Robad. Últimas líneas del registro:"
    tail -n 60 "$LOG_FILE" || true
    if [[ -f "$PID_FILE" ]]; then kill "$(cat "$PID_FILE")" 2>/dev/null || true; rm -f "$PID_FILE"; fi
    fail "No se pudo iniciar el servidor web de Robad."
  fi
fi

echo "Robad Studio: http://127.0.0.1:$WEB_PORT/studio"
echo "Juego nativo TCP: 0.0.0.0:$GAME_PORT"
echo "Abre FlingEngine en Android y pulsa 'Abrir Robad Studio'."
echo "Deja esta sesión de Termux abierta. CTRL+C detiene el servidor de juego."

cleanup() {
  if [[ "$OWN_WEB" == 1 && -f "$PID_FILE" ]]; then
    local pid
    pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then kill "$pid" 2>/dev/null || true; fi
    rm -f "$PID_FILE"
  fi
}
trap cleanup EXIT INT TERM
cd "$ROOT"
bash "$GAME/start-server-termux.sh" "$GAME_PORT"
