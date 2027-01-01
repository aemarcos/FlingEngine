#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const session = fs.readFileSync(path.join(root, 'app/src/main/java/com/flingengine/game/SessionStore.java'), 'utf8');
const activity = fs.readFileSync(path.join(root, 'app/src/main/java/com/flingengine/game/MainActivity.java'), 'utf8');

const launchStart = activity.indexOf('private void launchSelectedGameNow()');
const launchEnd = activity.indexOf('private void shareSelectedGameInvite()', launchStart);
assert.ok(launchStart >= 0 && launchEnd > launchStart, 'game launch method exists');
const launch = activity.slice(launchStart, launchEnd);

const restoreMethodStart = activity.indexOf('private void syncRobadApiSession(String username, String password, boolean createAccount, String reusableToken)');
const restoreMethodEnd = activity.indexOf('@Override protected void onResume()', restoreMethodStart);
assert.ok(restoreMethodStart >= 0 && restoreMethodEnd > restoreMethodStart, 'session sync method exists');
const restoreMethod = activity.slice(restoreMethodStart, restoreMethodEnd);

const checks = [
  ['encrypted storage includes a separate API token entry', /API_TOKEN_KEY = "api_token_gcm"/.test(session)],
  ['password and API token are both encrypted with the Keystore key', /encrypt\(password, key\)/.test(session) && /encrypt\(apiToken, key\)/.test(session)],
  ['loading decrypts the optional API token without losing the password fallback', /decrypt\(encodedToken, key\)/.test(session) && /password fallback remains available/.test(session)],
  ['legacy saved password sessions remain readable without an API token', /static synchronized void save\(Context context, String username, String password\)/.test(session) && /encodedToken != null && !encodedToken\.isEmpty\(\)/.test(session)],
  ['encrypted session writes are committed before Android can reclaim the activity', /editor\.commit\(\)/.test(session)],
  ['a saved account sees the restore screen instead of the create-account form', /setContentView\(remembered != null \? buildSessionRestoreUi\(\) : buildAuthUi\(\)\)/.test(activity) && /Restaurando tu sesión/.test(activity)],
  ['the exact supplied Robad splash logo appears on white before account routing', /setContentView\(buildStartupSplashUi\(\)\)/.test(activity) && /STARTUP_SPLASH_DURATION_MS/.test(activity) && /Base64InputStream/.test(activity) && /Color\.WHITE/.test(activity) && fs.existsSync(path.join(root, 'app/src/main/assets/robad_splash_logo.webp.b64')) && fs.readFileSync(path.join(root, 'app/src/main/assets/robad_splash_logo.webp.b64'), 'utf8').trim().startsWith('UklGR')],
  ['the saved API token is checked against /api/me before reuse', /RobadApiClient\.request\(base, "\/api\/me", "GET", null, restoreToken\)/.test(restoreMethod) && /username\.equalsIgnoreCase\(authenticatedName\)/.test(restoreMethod)],
  ['an expired token falls back to the existing account login', /if \(token == null\)[\s\S]*?createAccount \? "\/api\/register" : "\/api\/login"/.test(restoreMethod)],
  ['the verified web session is committed before attempting the native TCP bridge', /SessionStore\.save\(this, username, password, validToken\)/.test(restoreMethod) && restoreMethod.indexOf('SessionStore.save(this, username, password, validToken)') < restoreMethod.indexOf('"/api/native-bridge/register"')],
  ['only a real password-login HTTP 401 can reject a remembered account', /passwordLoginAttempted[\s\S]*?statusCode == 401/.test(restoreMethod)],
  ['native bridge and catalog failures cannot send the user back to the sign-in screen', (() => { const index = restoreMethod.indexOf('"/api/native-bridge/register"'); return index >= 0 && !/showAuthScreen\(\)/.test(restoreMethod.slice(index)); })()],
  ['native bridge failure is logged as independent from the valid web session', /Web session is valid; native TCP bridge failed independently/.test(restoreMethod)],
  ['the session is saved before starting the native game activity', /persistActiveSession\("launchGame"\)/.test(launch) && launch.indexOf('persistActiveSession("launchGame")') < launch.indexOf('startActivity(intent)')],
  ['the session is saved when the menu activity pauses', /onPause\(\) \{[\s\S]{0,180}persistActiveSession\("onPause"\)/.test(activity)],
  ['the session is saved when the menu activity stops', /onStop\(\) \{[\s\S]{0,180}persistActiveSession\("onStop"\)/.test(activity)],
  ['the last valid token is retained during temporary health-check reconnects', /if \(apiToken != null\) rememberedApiToken = apiToken/.test(activity)],
  ['the second phone can reuse a saved private Wi-Fi API address', /apiBase != null && isRememberedApiBase\(apiBase\)/.test(activity) && /ip\[0\] == 192 && ip\[1\] == 168/.test(activity)],
  ['public plain-HTTP API addresses are not accepted as saved origins', /if \(!"http"\.equalsIgnoreCase\(parsed\.getScheme\(\)[\s\S]*?return ip\[0\] == 10/.test(activity)],
  ['using another account explicitly clears the remembered session', /SessionStore\.clear\(this\)/.test(activity) && /rememberedApiToken = null/.test(activity)]
];

for (const [name, ok] of checks) {
  assert.equal(ok, true, name);
  process.stdout.write(`PASS ${name}\n`);
}

process.stdout.write(`\nAndroid session restore checks: ${checks.length}/${checks.length} passed.\n`);
