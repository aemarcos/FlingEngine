#!/data/data/com.termux/files/usr/bin/bash
set -Eeuo pipefail

LOGCAT="$(command -v logcat || true)"
if [[ -z "$LOGCAT" && -x /system/bin/logcat ]]; then LOGCAT=/system/bin/logcat; fi
if [[ -z "$LOGCAT" ]]; then
  echo "No encuentro logcat. Ejecuta: pkg install android-tools -y"
  exit 1
fi

OUT="$HOME/FlingEngine_game_crash_$(date +%Y%m%d_%H%M%S).txt"
echo "=== PREPARANDO CAPTURA ==="
"$LOGCAT" -c || {
  echo "No se pudo limpiar Logcat; continuaré capturando el registro actual."
}
echo "Abre FlingEngine ahora y entra en una partida."
echo "Cuando la aplicación se cierre o aparezca el fallo, vuelve aquí y pulsa ENTER."
read -r _
"$LOGCAT" -d -b all -v threadtime -t 10000 > "$OUT"
echo "=== LINEAS IMPORTANTES ==="
grep -iE 'FlingMain|FlingRenderer|FlingGame|FlingSession|AndroidRuntime|FATAL EXCEPTION|Fatal signal|SIGSEGV|SIGABRT|tombstoned|DEBUG|EGL|OpenGL|libflingengine' "$OUT" | tail -n 300 || true
echo
echo "Registro completo guardado en: $OUT"
