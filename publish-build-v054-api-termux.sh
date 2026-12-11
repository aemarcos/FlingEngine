#!/data/data/com.termux/files/usr/bin/bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
REPO="${FLINGENGINE_REPO:-aemarcos/FlingEngine}"
BRANCH="${FLINGENGINE_BRANCH:-main}"
cd "$ROOT"

command -v node >/dev/null 2>&1 || { echo "ERROR: instala Node.js con: pkg install nodejs"; exit 1; }
command -v gh >/dev/null 2>&1 || { echo "ERROR: instala GitHub CLI con: pkg install gh"; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "ERROR: gh no está autenticado. Ejecuta gh auth login."; exit 1; }

node <<'NODE'
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = process.cwd();
const repo = process.env.FLINGENGINE_REPO || 'aemarcos/FlingEngine';
const branch = process.env.FLINGENGINE_BRANCH || 'main';
const files = [
  'README.md',
  'GITHUB_ACTIONS_BUILD_ES.md',
  'build.gradle',
  'gradle/wrapper/gradle-wrapper.properties',
  'app/build.gradle',
  'app/src/main/AndroidManifest.xml',
  'app/src/main/java/com/flingengine/game/MainActivity.java',
  'app/src/main/java/com/flingengine/game/GameNativeActivity.java',
  'app/src/main/java/com/flingengine/game/RobadApiClient.java',
  'app/src/main/java/com/flingengine/game/CoinStoreActivity.java',
  'app/src/main/java/com/flingengine/game/FriendsActivity.java',
  'app/src/main/java/com/flingengine/game/DirectChatActivity.java',
  'app/src/main/java/com/flingengine/game/SupportActivity.java',
  'robad-platform/server.js',
  'robad-platform/package.json',
  'robad-platform/scripts/test-social-features.js',
  'robad-platform/native-physics/bridge.js',
  'start-all-termux.sh',
  'tests/test_android_session_game_stability.js',
  'tests/test_join_loading_animation.js',
  'tests/test-native-community-wallet-support.js',
  '.github/workflows/android-build.yml',
  '.github/workflows/build-apk.yml',
  'BUILD_NOTES_0.5.4.txt',
  'publish-build-v054-api-termux.sh',
  'TERMUX_PHYSICS_HOTFIX.txt',
  'JOIN_DIALOG_VISIBILITY_FIX.txt'
];
function gh(args, input) {
  const r = spawnSync('gh', ['api', ...args], { cwd: root, input, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || `gh api terminó con código ${r.status}`).trim());
  const out = (r.stdout || '').trim();
  return out ? JSON.parse(out) : {};
}
function api(method, endpoint, body) {
  if (!body) return gh([endpoint]);
  return gh(['--method', method, endpoint, '--input', '-'], JSON.stringify(body));
}
function workflow(args) {
  const r = spawnSync('gh', args, { cwd: root, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || `gh terminó con código ${r.status}`).trim());
  return (r.stdout || '').trim();
}

try {
  console.log(`=== VALIDANDO ${files.length} ARCHIVOS LOCALES ===`);
  const entries = files.map((relative) => {
    const absolute = path.join(root, relative);
    if (!fs.existsSync(absolute) || !fs.statSync(absolute).isFile()) throw new Error(`Falta el archivo local: ${relative}`);
    const content = fs.readFileSync(absolute, 'utf8');
    if (content.includes('\u0000')) throw new Error(`El archivo no es texto UTF-8 seguro: ${relative}`);
    return { path: relative, mode: '100644', type: 'blob', content };
  });

  console.log('=== LEYENDO CABECERA REMOTA SIN CLONAR ===');
  const ref = api('GET', `repos/${repo}/git/ref/heads/${encodeURIComponent(branch)}`);
  const baseSha = ref?.object?.sha;
  if (!baseSha) throw new Error('GitHub no devolvió el SHA de la rama. No se modificó nada.');
  const baseCommit = api('GET', `repos/${repo}/git/commits/${baseSha}`);
  const baseTree = baseCommit?.tree?.sha;
  if (!baseTree) throw new Error('No se pudo leer el árbol del commit remoto.');

  console.log('=== PREPARANDO UN ÚNICO CAMBIO DE CÓDIGO ===');
  const tree = api('POST', `repos/${repo}/git/trees`, { base_tree: baseTree, tree: entries });
  if (!tree?.sha) throw new Error('GitHub no creó el árbol de archivos.');
  let headSha = baseSha;
  if (tree.sha === baseTree) {
    console.log('Los archivos ya están publicados. No se creará un commit duplicado.');
  } else {
    const commit = api('POST', `repos/${repo}/git/commits`, {
      message: 'FlingEngine 0.5.4 Robad wallet friends and support',
      tree: tree.sha,
      parents: [baseSha]
    });
    if (!commit?.sha) throw new Error('GitHub no creó el commit.');
    api('PATCH', `repos/${repo}/git/refs/heads/${encodeURIComponent(branch)}`, { sha: commit.sha, force: false });
    headSha = commit.sha;
    console.log(`Código publicado: ${headSha}`);
  }

  console.log('=== COMPROBANDO SI YA EXISTE UNA EJECUCIÓN PARA ESTE COMMIT ===');
  let existing = null;
  let runLookupFailed = false;
  try {
    const result = api('GET', `repos/${repo}/actions/workflows/android-build.yml/runs?branch=${encodeURIComponent(branch)}&per_page=10`);
    existing = (result.workflow_runs || []).find((run) => run.head_sha === headSha) || null;
  } catch (error) {
    runLookupFailed = true;
    console.log(`No se pudo consultar la lista de ejecuciones: ${error.message}`);
  }
  if (runLookupFailed) {
    console.log('No se lanzará otra compilación sin comprobar primero Actions. Abre el enlace de Actions y revisa si ya existe una ejecución para este commit.');
  } else if (existing) {
    console.log(`Ya existe una ejecución para este commit: ${existing.html_url}`);
    console.log(`Estado actual: ${existing.status}${existing.conclusion ? ` / ${existing.conclusion}` : ''}`);
  } else {
    console.log('=== LANZANDO UNA SOLA COMPILACIÓN ANDROID ===');
    try {
      const output = workflow(['workflow', 'run', 'android-build.yml', '--repo', repo, '--ref', branch]);
      if (output) console.log(output);
      console.log('Solicitud de compilación enviada.');
    } catch (error) {
      console.log(`No se pudo confirmar el lanzamiento por conexión: ${error.message}`);
      console.log('El código publicado se conserva. Comprueba Actions antes de volver a ejecutar este script.');
    }
  }
  console.log(`Repositorio: https://github.com/${repo}`);
  console.log(`Compilaciones: https://github.com/${repo}/actions`);
  console.log(`Commit de referencia: ${headSha}`);
} catch (error) {
  console.error(`ERROR: ${error.message}`);
  console.error('No repitas la publicación a ciegas. Comprueba la rama y GitHub Actions antes de otro intento.');
  process.exitCode = 1;
}
NODE
