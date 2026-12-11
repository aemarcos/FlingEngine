#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js no está instalado. Ejecuta: pkg install nodejs-lts -y"
  exit 1
fi
if ! command -v clang++ >/dev/null 2>&1 && ! command -v g++ >/dev/null 2>&1; then
  echo "Instalando compilador C++ para el motor nativo..."
  pkg install clang -y
fi
npm install --no-audit --no-fund
bash native-physics/build-termux.sh
if [ ! -s public/native-renderer/aemarcos-renderer.wasm ]; then
  bash native-renderer/build-wasm.sh
fi
npm run check
printf '\nAEmarcos está instalado. Inicia con: bash start-termux.sh\n'
