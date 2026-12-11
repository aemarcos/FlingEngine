#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if [ -f "aemarcos.env" ]; then set -a; . "./aemarcos.env"; set +a; fi
command -v node >/dev/null 2>&1 || { echo 'Node.js no está instalado.'; exit 1; }
if [ ! -d node_modules ]; then npm install --no-audit --no-fund; fi
npm run check
PORT="${PORT:-8080}"
export AEMARCOS_MAX_RSS_MB="${AEMARCOS_MAX_RSS_MB:-953674}"
export AEMARCOS_MAX_HEAP_MB="${AEMARCOS_MAX_HEAP_MB:-953674}"
export AEMARCOS_MEMORY_SAMPLES="${AEMARCOS_MEMORY_SAMPLES:-3}"
export AEMARCOS_MEMORY_CHECK_MS="${AEMARCOS_MEMORY_CHECK_MS:-5000}"
export AEMARCOS_UNRESPONSIVE_SECONDS="${AEMARCOS_UNRESPONSIVE_SECONDS:-67}"
export AEMARCOS_WATCHDOG_HEALTHY_RESET_SECONDS="${AEMARCOS_WATCHDOG_HEALTHY_RESET_SECONDS:-15}"
export AEMARCOS_SUPERVISED=1
STOPPING=0; SERVER_PID=""; WATCHDOG_RESTART_USED=0; HEALTHY_STREAK_START=0; RESTART_COUNT=0; RESTART_WINDOW_START="$(date +%s)"
trap 'STOPPING=1; if [ -n "$SERVER_PID" ]; then kill -TERM "$SERVER_PID" 2>/dev/null || true; fi' INT TERM
health_probe() {
  PORT="$PORT" node -e 'const c=new AbortController();const t=setTimeout(()=>c.abort(),1800);fetch(`http://127.0.0.1:${process.env.PORT}/healthz`,{cache:"no-store",signal:c.signal}).then(r=>{clearTimeout(t);if(!r.ok)process.exit(1);return r.json()}).then(d=>process.exit(d.ok===true&&!d.shuttingDown?0:1)).catch(()=>{clearTimeout(t);process.exit(1)})'
}
terminate_hung() {
  [ -n "$SERVER_PID" ] || return
  kill -TERM "$SERVER_PID" 2>/dev/null || true
  for _ in 1 2 3 4 5 6 7 8 9 10; do kill -0 "$SERVER_PID" 2>/dev/null || return; sleep 0.2; done
  kill -KILL "$SERVER_PID" 2>/dev/null || true
}
while [ "$STOPPING" -eq 0 ]; do
  echo "Iniciando Robad 2014 v1.9.103 en Ubuntu, puerto $PORT..."
  PORT="$PORT" node server.js & SERVER_PID=$!
  LAST_HEALTHY="$(date +%s)"; ACTION=0; HEALTHY_STREAK_START=0
  while kill -0 "$SERVER_PID" 2>/dev/null; do
    if health_probe; then
      NOW="$(date +%s)"; LAST_HEALTHY="$NOW"
      if [ "$WATCHDOG_RESTART_USED" -eq 1 ]; then
        if [ "$HEALTHY_STREAK_START" -eq 0 ]; then HEALTHY_STREAK_START="$NOW"
        elif [ $((NOW-HEALTHY_STREAK_START)) -ge "$AEMARCOS_WATCHDOG_HEALTHY_RESET_SECONDS" ]; then WATCHDOG_RESTART_USED=0; HEALTHY_STREAK_START=0; echo '[Supervisor Ubuntu] Salud estable; recuperación restablecida.'; fi
      fi
    else
      HEALTHY_STREAK_START=0; NOW="$(date +%s)"
      if [ $((NOW-LAST_HEALTHY)) -ge "$AEMARCOS_UNRESPONSIVE_SECONDS" ]; then
        if [ "$WATCHDOG_RESTART_USED" -eq 0 ]; then WATCHDOG_RESTART_USED=1; ACTION=1; echo "[Supervisor Ubuntu] Sin respuesta ${AEMARCOS_UNRESPONSIVE_SECONDS}s; único reinicio de recuperación."; terminate_hung; break
        else ACTION=2; STOPPING=1; echo "[Supervisor Ubuntu] Sigue sin responder tras el reinicio; se cierra definitivamente."; terminate_hung; break; fi
      fi
    fi
    sleep 2
  done
  EXIT_CODE=0; wait "$SERVER_PID" || EXIT_CODE=$?; SERVER_PID=""
  [ "$STOPPING" -eq 1 ] && break
  if [ "$EXIT_CODE" -eq 75 ] || { [ "$ACTION" -eq 0 ] && { [ "$EXIT_CODE" -eq 134 ] || [ "$EXIT_CODE" -eq 137 ]; }; }; then echo "[Supervisor Ubuntu] Cierre preventivo/fallo fatal ($EXIT_CODE); sin reinicio."; STOPPING=1; break; fi
  NOW="$(date +%s)"; if [ $((NOW-RESTART_WINDOW_START)) -gt 300 ]; then RESTART_WINDOW_START="$NOW"; RESTART_COUNT=0; fi
  RESTART_COUNT=$((RESTART_COUNT+1)); if [ "$RESTART_COUNT" -gt 3 ]; then echo '[Supervisor Ubuntu] Límite de reinicios alcanzado; detenido.'; STOPPING=1; break; fi
  [ "$ACTION" -eq 1 ] && echo '[Supervisor Ubuntu] Arrancando la única recuperación.' || echo "[Supervisor Ubuntu] Proceso finalizó ($EXIT_CODE); reinicio controlado $RESTART_COUNT/3."
  sleep 2
done
