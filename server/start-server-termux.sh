#!/data/data/com.termux/files/usr/bin/bash
set -e
cd "$(dirname "$0")"
PORT="${1:-7777}"

if ! command -v clang++ >/dev/null 2>&1; then
  echo "Falta clang++. Instálalo con: pkg install clang -y"
  exit 1
fi
if ! command -v openssl >/dev/null 2>&1; then
  echo "Falta OpenSSL. Instálalo con: pkg install openssl -y"
  exit 1
fi

if ! [[ "$PORT" =~ ^[0-9]+$ ]] || [ "$PORT" -lt 1 ] || [ "$PORT" -gt 65535 ]; then
  echo "Puerto no válido: $PORT"
  exit 1
fi

echo "Compilando servidor FlingEngine..."
clang++ -std=c++17 -O2 -pthread main.cpp -o fling_server -lcrypto

echo "Iniciando FlingEngine en 0.0.0.0:$PORT"
exec ./fling_server "$PORT"
