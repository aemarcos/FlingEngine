#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
if ! command -v clang++ >/dev/null 2>&1 && ! command -v g++ >/dev/null 2>&1; then
  echo "Instalando compilador C++ para Spring Physics..."
  pkg install clang -y
fi
node native-physics/build.js
