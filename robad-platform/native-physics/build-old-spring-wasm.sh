#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
COMPILER="${CXX:-clang++}"
if ! command -v "$COMPILER" >/dev/null 2>&1; then
  echo "No se encontró clang++. En Termux ejecuta: pkg install clang -y" >&2
  exit 1
fi
mkdir -p public/native-physics
"$COMPILER" --target=wasm32-unknown-unknown -std=c++17 -O2 -nostdlib -fno-exceptions -fno-rtti \
  native-physics/old-spring-rig.cpp \
  -Wl,--no-entry -Wl,--export=old_spring_state_ptr -Wl,--export=old_spring_step \
  -Wl,--export-memory -Wl,--initial-memory=1048576 -Wl,--max-memory=16777216 \
  -o public/native-physics/aemarcos-old-spring.wasm
printf 'Motor de articulaciones Spring Physics C++/WASM: public/native-physics/aemarcos-old-spring.wasm\n'
