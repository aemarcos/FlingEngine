'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const server = fs.readFileSync('server.js', 'utf8');
const client = fs.readFileSync('public/client.js', 'utf8');
const html = fs.readFileSync('public/index.html', 'utf8');
const css = fs.readFileSync('public/style.css', 'utf8');
const sw = fs.readFileSync('public/sw.js', 'utf8');

const checks = [
  ['release is 1.9.91', pkg.version === '1.9.91' && server.includes("version: '1.9.91'")],
  ['full-screen viewer and vertical swipe feed exist', html.includes('id="shortsViewer"') && html.includes('id="shortsViewerFeed"') && css.includes('scroll-snap-type: y mandatory')],
  ['viewer requests fullscreen with fixed viewport fallback', client.includes('function openShortsViewer') && client.includes('viewer.requestFullscreen()') && css.includes('.shorts-viewer { position: fixed; inset: 0;')],
  ['viewer exits with a large accessible back arrow', html.includes('id="shortsViewerClose"') && html.includes('aria-label="Volver al feed de Shorts"') && html.includes('>←</button>') && /\.shorts-viewer-close \{[^}]*width: 60px;[^}]*height: 60px;[^}]*font-size: 43px;/s.test(css)],
  ['visible video plays while off-screen videos pause', client.includes('new IntersectionObserver') && client.includes('other.pause()')],
  ['Shorts upload accepts raw MP4 and WebM files without Base64 conversion', server.includes("app.post('/api/shorts/upload', trackShortUploadRequest, express.raw({ type: ['video/mp4', 'video/webm'], limit: '20mb' })") && server.includes('decodeShortBuffer(req.body') && server.includes('X-Short-Metadata') && server.includes('encoded.length > 6000') && client.includes('async function uploadShortBinary(file, metadata)') && client.includes('xhr.send(file)') && client.includes('await verifyShortUploadServer()')],
  ['short upload sends the selected file directly and permits retry on errors', /async function publishShortVideo\(event\) \{[\s\S]*?uploadShortBinary\(file,/.test(client) && client.includes("button.disabled = !($('shortsVideoInput').files?.[0] && shortsUploadDuration >= 3 && shortsUploadDuration <= 30)")],
  ['Shorts upload always uses the origin that served the page', client.includes('function getShortUploadUrl()') && client.includes("new URL('/api/shorts/upload', pageUrl)") && client.includes('uploadUrl.origin !== window.location.origin')],
  ['upload is same-origin, so it cannot trigger cross-origin mixed content', client.includes("xhr.open('POST', uploadUrl, true)") && client.includes('xhr.withCredentials = true')],
  ['upload diagnoses old server versions and exposes a server health endpoint', server.includes("app.get('/api/shorts/upload-check'") && client.includes('El servidor que abrió la página no tiene la ruta de Shorts')],
  ['upload reports actionable same-origin connection errors and keeps the selected video', client.includes('El navegador no pudo alcanzar') && client.includes('Tu video sigue seleccionado.') && client.includes('xhr.onerror')],
  ['file read errors use the actual file label instead of always saying thumbnail', client.includes("async function fileToDataUrl(file, fileLabel = 'archivo')") && client.includes('No se pudo leer el ${fileLabel}.')],
  ['like and dislike reactions have authenticated server endpoints', server.includes("app.post('/api/shorts/:id/reaction'") && server.includes("['like', 'dislike', 'none']")],
  ['comments are persisted and moderated server-side', server.includes("app.get('/api/shorts/:id/comments'") && server.includes("app.post('/api/shorts/:id/comments'") && server.includes("moderateSubmittedContent(session.username, text, { type: 'shorts-comment' })")],
  ['share uses the native share sheet or a copied direct link', client.includes('navigator.share') && client.includes('navigator.clipboard?.writeText') && client.includes("url.searchParams.set('short', shortId)")],
  ['audio label can be entered at publishing and is shown in the player', html.includes('id="shortsAudioInput"') && client.includes("audioTrack: $('shortsAudioInput').value.trim()") && client.includes('short-viewer-audio-name') && server.includes('audioTrack: cleanText(item.audioTrack')],
  ['legacy Shorts default to persisted engagement fields', server.includes('if (!Array.isArray(item.likes)) item.likes = []') && server.includes('if (!Array.isArray(item.comments)) item.comments = []')],
  ['PWA cache is bumped for the new Shorts interface', sw.includes('aemarcos-shell-v101-fluid-fling') && html.includes('client-v1.9.91.js?v=1.9.91-fluid-fling-cpp-wasm')]
];
let passed = 0;
for (const [name, result] of checks) {
  assert.equal(result, true, name);
  passed += 1;
  console.log(`PASS ${name}`);
}
console.log(`Shorts experience tests: ${passed}/${passed} passed`);
