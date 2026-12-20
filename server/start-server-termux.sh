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

# Custom experiences must have synced world files. The three official
# experiences have deterministic C++ fallback maps and remain playable.
node - <<'NODE'
const fs = require('node:fs');
const path = require('node:path');
const catalogPath = 'published-games.txt';
const worldsDir = 'native-worlds';
const builtins = new Set(['classic-baseplate', 'classic-obby', 'classic-stairs', 'murder-mystery', 'murder-mystery-bots']);
const rows = fs.existsSync(catalogPath)
  ? fs.readFileSync(catalogPath, 'utf8').split(/\r?\n/).filter(Boolean)
  : [];
for (const row of rows) {
  const id = row.split('\t', 1)[0];
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(id)) {
    console.error('ID inválido en published-games.txt: ' + id);
    process.exit(1);
  }
  const worldPath = path.join(worldsDir, id + '.world');
  const exists = fs.existsSync(worldPath) && fs.statSync(worldPath).isFile() && fs.statSync(worldPath).size > 0;
  if (!exists) {
    if (builtins.has(id)) {
      console.log('El juego integrado ' + id + ' usará su mapa de respaldo C++.');
      continue;
    }
    console.error('Falta el mundo personalizado: ' + id);
    process.exit(1);
  }
  const spawn = fs.readFileSync(worldPath, 'utf8').split(/\r?\n/, 1)[0];
  if (!/^SPAWN\|[-+0-9.eE]+\|[-+0-9.eE]+\|[-+0-9.eE]+$/.test(spawn)) {
    console.error('El mundo personalizado no tiene un SPAWN válido: ' + id);
    process.exit(1);
  }
}
if (!rows.length) console.log('Sin catálogo sincronizado; el servidor ofrecerá los tres juegos integrados.');
console.log('Catálogo nativo comprobado; los mundos personalizados están sincronizados.');
NODE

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
