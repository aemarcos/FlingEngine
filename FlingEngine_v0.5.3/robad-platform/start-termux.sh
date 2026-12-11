#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

# Optional server federation and external settings. Copy aemarcos.env.example to aemarcos.env.
if [ -f "aemarcos.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "./aemarcos.env"
  set +a
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js no está instalado. Instálalo con: pkg install nodejs-lts -y"
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "Instalando dependencias de Robad..."
  npm install --no-audit --no-fund
fi

if ! command -v clang++ >/dev/null 2>&1 && ! command -v g++ >/dev/null 2>&1; then
  echo "Instalando compilador C++ para Spring Physics..."
  pkg install clang -y
fi
bash native-physics/build-termux.sh
if [ ! -s public/native-renderer/aemarcos-renderer.wasm ]; then
  bash native-renderer/build-wasm.sh
fi
npm run check
PORT="${PORT:-8080}"
export AEMARCOS_MAX_RSS_MB="${AEMARCOS_MAX_RSS_MB:-953674}"
export AEMARCOS_MAX_HEAP_MB="${AEMARCOS_MAX_HEAP_MB:-953674}"
export AEMARCOS_MEMORY_SAMPLES="${AEMARCOS_MEMORY_SAMPLES:-3}"
export AEMARCOS_MEMORY_CHECK_MS="${AEMARCOS_MEMORY_CHECK_MS:-5000}"
export AEMARCOS_UNRESPONSIVE_SECONDS="${AEMARCOS_UNRESPONSIVE_SECONDS:-67}"
export AEMARCOS_WATCHDOG_HEALTHY_RESET_SECONDS="${AEMARCOS_WATCHDOG_HEALTHY_RESET_SECONDS:-15}"
export AEMARCOS_SUPERVISED=1

SERVER_PID=""
STOPPING=0
UNRESPONSIVE_ACTION=0
SERVER_EXIT_CODE=0
WATCHDOG_RESTART_USED=0
HEALTHY_STREAK_START=0
RESTART_WINDOW_START="$(date +%s)"
RESTART_COUNT=0
MAX_RESTARTS_IN_WINDOW=3
RESTART_WINDOW_SECONDS=300

stop_server() {
  STOPPING=1
  if [ -n "$SERVER_PID" ] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill -TERM "$SERVER_PID" 2>/dev/null || true
    sleep 1.2
    kill -9 "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
}
trap 'stop_server; exit 130' INT TERM

health_probe() {
  PORT="$PORT" node -e 'const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),1800);fetch(`http://127.0.0.1:${process.env.PORT || 8080}/healthz`,{cache:"no-store",signal:controller.signal}).then(r=>{clearTimeout(timer);if(!r.ok)process.exit(1);return r.json()}).then(d=>process.exit(d.ok===true && !d.shuttingDown?0:1)).catch(()=>{clearTimeout(timer);process.exit(1)})'
}

terminate_unresponsive_server() {
  if [ -z "$SERVER_PID" ] || ! kill -0 "$SERVER_PID" 2>/dev/null; then return; fi
  kill -TERM "$SERVER_PID" 2>/dev/null || true
  # Give Node a short chance to flush its indexes and close sockets.
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    if ! kill -0 "$SERVER_PID" 2>/dev/null; then return; fi
    sleep 0.2
  done
  kill -KILL "$SERVER_PID" 2>/dev/null || true
}

while [ "$STOPPING" -eq 0 ]; do
  echo "Iniciando Robad 2014 v1.9.105 en el puerto $PORT..."
  PORT="$PORT" node server.js &
  SERVER_PID=$!
  LAST_HEALTHY="$(date +%s)"
  UNRESPONSIVE_ACTION=0
  HEALTHY_STREAK_START=0

  while kill -0 "$SERVER_PID" 2>/dev/null; do
    if PORT="$PORT" health_probe; then
      NOW="$(date +%s)"
      LAST_HEALTHY="$NOW"
      if [ "$WATCHDOG_RESTART_USED" -eq 1 ]; then
        if [ "$HEALTHY_STREAK_START" -eq 0 ]; then
          HEALTHY_STREAK_START="$NOW"
        elif [ $((NOW - HEALTHY_STREAK_START)) -ge "$AEMARCOS_WATCHDOG_HEALTHY_RESET_SECONDS" ]; then
          echo "[Supervisor] El servidor permaneció sano ${AEMARCOS_WATCHDOG_HEALTHY_RESET_SECONDS}s; se restablece el permiso de recuperación futura."
          WATCHDOG_RESTART_USED=0
          HEALTHY_STREAK_START=0
        fi
      fi
    else
      HEALTHY_STREAK_START=0
      NOW="$(date +%s)"
      if [ $((NOW - LAST_HEALTHY)) -ge "$AEMARCOS_UNRESPONSIVE_SECONDS" ]; then
        if [ "$WATCHDOG_RESTART_USED" -eq 0 ]; then
          WATCHDOG_RESTART_USED=1
          UNRESPONSIVE_ACTION=1
          echo "[Supervisor] Sin respuesta durante ${AEMARCOS_UNRESPONSIVE_SECONDS}s. Se intentará UN reinicio de recuperación."
          terminate_unresponsive_server
          break
        else
          UNRESPONSIVE_ACTION=2
          STOPPING=1
          echo "[Supervisor] El servidor sigue sin responder ${AEMARCOS_UNRESPONSIVE_SECONDS}s después del reinicio. Se cierra y NO se volverá a iniciar automáticamente."
          terminate_unresponsive_server
          break
        fi
      fi
    fi
    sleep 2
  done

  if wait "$SERVER_PID" 2>/dev/null; then
    SERVER_EXIT_CODE=0
  else
    SERVER_EXIT_CODE=$?
  fi
  SERVER_PID=""
  [ "$STOPPING" -eq 1 ] && break

  if [ "$SERVER_EXIT_CODE" -eq 75 ]; then
    echo "[Supervisor] Robad se cerró preventivamente por presión de memoria. No se reiniciará automáticamente."
    STOPPING=1
    break
  fi
  if [ "$UNRESPONSIVE_ACTION" -eq 2 ]; then
    STOPPING=1
    break
  fi
  if [ "$UNRESPONSIVE_ACTION" -eq 0 ] && { [ "$SERVER_EXIT_CODE" -eq 137 ] || [ "$SERVER_EXIT_CODE" -eq 134 ]; }; then
    echo "[Supervisor] El proceso terminó por una señal/fallo fatal (código $SERVER_EXIT_CODE). Se detiene para evitar un bucle de memoria."
    STOPPING=1
    break
  fi

  NOW="$(date +%s)"
  if [ $((NOW - RESTART_WINDOW_START)) -gt "$RESTART_WINDOW_SECONDS" ]; then
    RESTART_WINDOW_START="$NOW"
    RESTART_COUNT=0
  fi
  RESTART_COUNT=$((RESTART_COUNT + 1))
  if [ "$RESTART_COUNT" -gt "$MAX_RESTARTS_IN_WINDOW" ]; then
    echo "[Supervisor] Se alcanzaron $MAX_RESTARTS_IN_WINDOW reinicios en $RESTART_WINDOW_SECONDS segundos. Servidor detenido para proteger el teléfono."
    STOPPING=1
    break
  fi

  if [ "$UNRESPONSIVE_ACTION" -eq 1 ]; then
    echo "[Supervisor] Lanzando una única recuperación de Robad (intento de watchdog)."
  else
    echo "[Supervisor] El proceso terminó con código $SERVER_EXIT_CODE. Reinicio controlado $RESTART_COUNT/$MAX_RESTARTS_IN_WINDOW..."
  fi
  sleep 2
done

if [ "$STOPPING" -eq 1 ]; then
  echo "[Supervisor] Robad quedó detenido. Revisa el último error; para iniciarlo manualmente ejecuta bash start-termux.sh."
fi
