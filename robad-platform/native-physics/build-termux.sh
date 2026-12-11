#!/data/data/com.termux/files/usr/bin/bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PHYS="$ROOT/native-physics"
SOURCE="$PHYS/engine.cpp"
BUILD="$PHYS/build"
OUTPUT="$BUILD/aemarcos-spring-physics"
STAMP="$OUTPUT.build-info.json"
TEMP="$OUTPUT.tmp"

command -v clang++ >/dev/null 2>&1 || {
  echo "Falta clang++. Ejecuta: pkg install clang -y" >&2
  exit 1
}
command -v node >/dev/null 2>&1 || {
  echo "Falta Node.js. Ejecuta: pkg install nodejs-lts -y" >&2
  exit 1
}
test -s "$SOURCE" || { echo "No encuentro engine.cpp" >&2; exit 1; }
mkdir -p "$BUILD"

# Reuse a Termux ARM64 binary only when its metadata and source timestamp match.
if [[ -s "$OUTPUT" && -s "$STAMP" ]] && node - "$STAMP" "$OUTPUT" "$SOURCE" <<'NODE'
const fs = require('node:fs');
const [stampPath, outputPath, sourcePath] = process.argv.slice(2);
try {
  const info = JSON.parse(fs.readFileSync(stampPath, 'utf8'));
  const runtime = String(process.env.PREFIX || '').includes('/com.termux/') ||
    fs.existsSync('/data/data/com.termux/files/usr') ? 'termux' : process.platform;
  const valid = info.platform === process.platform && info.arch === process.arch &&
    info.runtime === runtime && info.engine === 'aemarcos-spring-physics-cpp17-v1' &&
    fs.statSync(outputPath).mtimeMs >= fs.statSync(sourcePath).mtimeMs;
  process.exit(valid ? 0 : 1);
} catch { process.exit(1); }
NODE
then
  echo "Spring Physics C++ ya está compilado para Termux ($(uname -m))."
  exit 0
fi

rm -f "$TEMP" "$OUTPUT" "$STAMP"
echo "=== Compilando Spring Physics con clang++ directo (sin spawnSync de Node) ==="
clang++ -std=c++17 -O2 -pipe -Wall -Wextra -Wpedantic \
  "$SOURCE" -o "$TEMP"
chmod 700 "$TEMP"

MAGIC="$(od -An -tx1 -N4 "$TEMP" | tr -d ' \n')"
[[ "$MAGIC" == "7f454c46" ]] || {
  rm -f "$TEMP"
  echo "El compilador no produjo un ejecutable ELF válido." >&2
  exit 1
}
mv -f "$TEMP" "$OUTPUT"

node - "$STAMP" "$OUTPUT" <<'NODE'
const fs = require('node:fs');
const [stampPath, outputPath] = process.argv.slice(2);
const runtime = String(process.env.PREFIX || '').includes('/com.termux/') ||
  fs.existsSync('/data/data/com.termux/files/usr') ? 'termux' : process.platform;
const info = {
  engine: 'aemarcos-spring-physics-cpp17-v1',
  platform: process.platform,
  arch: process.arch,
  runtime,
  compiler: 'clang++',
  builtAt: new Date().toISOString()
};
const temporary = `${stampPath}.tmp`;
fs.writeFileSync(temporary, JSON.stringify(info, null, 2) + '\n');
fs.renameSync(temporary, stampPath);
if (!fs.existsSync(outputPath) || !fs.statSync(outputPath).isFile()) process.exit(1);
console.log(`Build stamp escrito: ${info.platform}/${info.arch}/${info.runtime}`);
NODE

echo "Spring Physics C++ compilado y marcado como compatible: $OUTPUT"
