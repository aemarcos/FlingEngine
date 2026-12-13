#!/data/data/com.termux/files/usr/bin/bash
set -e
cd "$(dirname "$0")"
PORT="${1:-7777}"

if ! command -v clang++ >/dev/null 2>&1; then
  echo "Falta clang++. Instálalo con: pkg install clang -y"
  exit 1
fi

if ! [[ "$PORT" =~ ^[0-9]+$ ]] || [ "$PORT" -lt 1 ] || [ "$PORT" -gt 65535 ]; then
  echo "Puerto no válido: $PORT"
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "Falta Node.js. Instálalo con: pkg install nodejs-lts -y"
  exit 1
fi

# Detect an older game-server process before compiling and attempting to bind.
if node - "$PORT" <<'NODE'
const net = require('node:net');
const port = Number(process.argv[2]);
const socket = net.createConnection({ host: '127.0.0.1', port });
socket.setTimeout(1200);
socket.once('connect', () => { socket.destroy(); process.exit(0); });
socket.once('error', () => process.exit(1));
socket.once('timeout', () => { socket.destroy(); process.exit(1); });
NODE
then
  echo "ERROR: El puerto TCP $PORT ya está ocupado."
  echo "Puede haber un FlingEngine antiguo en ejecución. Cierra su sesión de Termux antes de iniciar esta versión."
  exit 1
fi

echo "Compilando servidor FlingEngine..."
clang++ -std=c++17 -O2 -pthread main.cpp -o fling_server

echo "Iniciando FlingEngine en 0.0.0.0:$PORT"
exec ./fling_server "$PORT"
