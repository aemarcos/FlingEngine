'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const client = fs.readFileSync('public/client-v1.9.110.js', 'utf8');
const html = fs.readFileSync('public/index.html', 'utf8');
const serviceWorker = fs.readFileSync('public/sw.js', 'utf8');
const publicRenderer = fs.readFileSync('public/native-renderer/renderer.js', 'utf8');
const rendererSource = fs.readFileSync('native-renderer/renderer.js', 'utf8');
const handler = client.slice(client.indexOf('async function handleAuthSubmit'), client.indexOf('function continueAsGuest'));
const boot = client.slice(client.indexOf('async function boot()'), client.indexOf("boot().catch"));
const bind = client.slice(client.indexOf('function bindUI()'), client.indexOf('async function boot()'));
const checks = [
  ['authentication form prevents native page navigation', /event\?\.preventDefault\?\.\(\)/.test(handler)],
  ['submit handler prevents duplicate requests', handler.includes('if (authSubmitting) return')],
  ['register and login call the expected API endpoint', /registering \? '\/api\/register' : '\/api\/login'/.test(handler)],
  ['account controls are bound before optional UI setup', bind.indexOf("$('authForm')?.addEventListener('submit', handleAuthSubmit)") < bind.indexOf('bindEmoteEditor();')],
  ['session token is committed before optional refreshes', handler.indexOf("localStorage.setItem('aemarcos_token'") < handler.indexOf('Promise.allSettled')],
  ['storage failure does not abort the login', handler.includes('se usará la cookie de sesión')],
  ['login joins the game before optional panels refresh', handler.indexOf('connectToGame(currentGameId)') < handler.indexOf('Promise.allSettled')],
  ['login no longer requests fullscreen while the auth form submits', !handler.includes('requestGameFullscreen()')],
  ['registration switch is an explicit button, not a form submit', /id="authModeButton" type="button"/.test(html)],
  ['auth form is handled by fetch and has no native post target', !/<form id="authForm"[^>]+(?:action|method)=/.test(html)],
  ['startup only clears tokens for rejected credentials', /error\?\.status === 401 \|\| error\?\.status === 403/.test(boot)],
  ['startup preserves the token on transient errors', boot.includes('La sesión guardada se conserva')],
  ['HTML loads the new client bundle', html.includes('client-v1.9.110.js?v=1.9.110-multipart-body-pressure-whole-avatar')],
  ['service worker cache was advanced', serviceWorker.includes('robad-shell-v120-1-9-110-multipart-body-pressure-whole-avatar') && serviceWorker.includes('/client-v1.9.110.js')],
  ['the imported C++ renderer adapter is served from the public root', publicRenderer === rendererSource && client.includes("from './native-renderer/renderer.js'")],
  ['PWA precaches the C++ renderer adapter that the client imports', serviceWorker.includes("'/native-renderer/renderer.js'")]
];
for (const [name, ok] of checks) {
  assert.equal(ok, true, name);
  process.stdout.write(`PASS ${name}\n`);
}
process.stdout.write(`\nLogin/session stability checks: ${checks.length}/${checks.length} passed.\n`);
