#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
COMPILER="${CXX:-clang++}"
if ! command -v "$COMPILER" >/dev/null 2>&1; then
  echo "No se encontró clang++. Instálalo con: pkg install clang -y" >&2
  exit 1
fi
mkdir -p public/native-renderer
"$COMPILER" --target=wasm32-unknown-unknown -std=c++17 -O2 -nostdlib -fno-exceptions -fno-rtti \
  native-renderer/renderer.cpp \
  -Wl,--no-entry -Wl,--export=renderer_alloc -Wl,--export=renderer_reset_temp \
  -Wl,--export=renderer_init -Wl,--export=renderer_resize -Wl,--export=renderer_begin_frame \
  -Wl,--export=renderer_upload_mesh -Wl,--export=renderer_delete_mesh -Wl,--export=renderer_draw_mesh -Wl,--export=renderer_draw_lines -Wl,--export=renderer_end_frame \
  -Wl,--export-memory -Wl,--initial-memory=16777216 -Wl,--max-memory=536870912 \
  -o public/native-renderer/aemarcos-renderer.wasm
cp native-renderer/renderer.js public/native-renderer/renderer.js
printf 'Renderizador C++ WebAssembly compilado: public/native-renderer/aemarcos-renderer.wasm\n'
printf 'Adaptador del renderizador publicado: public/native-renderer/renderer.js\n'
