#!/data/data/com.termux/files/usr/bin/bash
set -eu
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PID_FILE="$ROOT/.robad-sidecar.pid"
if [ ! -f "$PID_FILE" ]; then echo "No hay un PID local de Robad registrado."; exit 0; fi
PID="$(cat "$PID_FILE" 2>/dev/null || true)"
if [ -n "$PID" ] && kill -0 "$PID" 2>/dev/null; then
  kill "$PID" 2>/dev/null || true
  echo "Señal de parada enviada a Robad (PID $PID)."
else
  echo "El proceso de Robad ya no estaba activo."
fi
rm -f "$PID_FILE"
