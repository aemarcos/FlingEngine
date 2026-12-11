'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const checks = [];
function check(name, ok) { checks.push({ name, ok: Boolean(ok) }); }

const server = read('robad-platform/server.js');
const main = read('app/src/main/java/com/flingengine/game/MainActivity.java');
const api = read('app/src/main/java/com/flingengine/game/RobadApiClient.java');
const friends = read('app/src/main/java/com/flingengine/game/FriendsActivity.java');
const chat = read('app/src/main/java/com/flingengine/game/DirectChatActivity.java');
const wallet = read('app/src/main/java/com/flingengine/game/CoinStoreActivity.java');
const support = read('app/src/main/java/com/flingengine/game/SupportActivity.java');
const manifest = read('app/src/main/AndroidManifest.xml');
const gradle = read('app/build.gradle');
const workflow = read('.github/workflows/android-build.yml');

check('wallet endpoint requires a Robad session', /app\.get\('\/api\/wallet',[\s\S]*?accountFromRequest\(req\)/.test(server));
check('Google Play verification endpoint requires authenticated account', /app\.post\('\/api\/play\/verify',[\s\S]*?accountFromRequest\(req\)/.test(server));
check('purchase token is hashed and stored idempotently with coin balance', /googlePlayPurchaseHashes\.includes\(tokenHash\)[\s\S]*?record\.coins[\s\S]*?googlePlayPurchaseHashes\.push\(tokenHash\)[\s\S]*?writeJson\(ACCOUNTS_FILE, accounts\)/.test(server));
check('server only credits purchases verified as PURCHASED by Google Play', /Number\(purchase\.purchaseState\) !== 0/.test(server));
check('server consumes purchased one-time products', /purchases\/products\/\$\{encoded\(productId\)\}\/tokens[\s\S]*?:consume/.test(server));
check('purchase verification binds the Play token to the logged-in Robad account', server.includes('googlePlayAccountBinding(username)') && server.includes('purchase.obfuscatedExternalAccountId !== expectedAccount') && wallet.includes('setObfuscatedAccountId(accountBinding)'));
check('server never embeds Google service-account keys in the APK', /GOOGLE_PLAY_SERVICE_ACCOUNT_JSON/.test(server) && !wallet.includes('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON'));
check('friends requests and responses use existing authenticated Robad routes', server.includes("app.post('/api/friends/request'") && server.includes("app.post('/api/friends/respond'"));
check('private chat history and send endpoints require friendship', /app\.get\('\/api\/social\/messages'[\s\S]*?areFriends/.test(server) && /app\.post\('\/api\/social\/messages'[\s\S]*?areFriends/.test(server));
check('support tickets persist to server storage', /app\.post\('\/api\/support\/tickets'[\s\S]*?writeJson\(SUPPORT_TICKETS_FILE, supportTickets\)/.test(server));
check('support admin inbox is restricted to verified official account', /app\.get\('\/api\/admin\/support\/tickets',[\s\S]*?officialAdminFromRequest\(req\)/.test(server));
check('native login obtains shared Robad API session', main.includes('syncRobadApiSession(webUser, webPassword)') && api.includes('Authorization'));
check('native friend UI can add, accept, reject and open private chat', friends.includes('/api/friends/request') && friends.includes('/api/friends/respond') && friends.includes('DirectChatActivity'));
check('private messages reload without entering a game', chat.includes('handler.postDelayed(this, 3000L)') && chat.includes('/api/social/messages'));
check('native coin store uses Google Play Billing 9 API and backend verification', wallet.includes('BillingClient.newBuilder') && wallet.includes('/api/play/verify') && gradle.includes('billing:9.2.1'));
check('support UI is an in-app WebView with ticket submission', support.includes('new WebView(this)') && support.includes('RobadSupport.submit') && manifest.includes('.SupportActivity'));
check('admin support screen reads the protected admin inbox instead of own tickets', support.includes('isAdmin ? "/api/admin/support/tickets?after=0" : "/api/support/tickets/mine"'));
check('support admin view keeps the ticket form hidden for admins', support.includes('isAdmin ? "" :') && support.includes("<button onclick='sendTicket()'>"));
check('owner notification polling is restricted to the official account', main.includes('checkSupportInbox()') && main.includes('aemarcos'.toLowerCase()));
check('Android activities are registered and notifications are permitted', manifest.includes('.CoinStoreActivity') && manifest.includes('.FriendsActivity') && manifest.includes('.DirectChatActivity') && manifest.includes('POST_NOTIFICATIONS'));
check('CI builds debug APK, signed release APK and Play-ready AAB', workflow.includes('assembleDebug assembleRelease bundleRelease') && workflow.includes('FlingEngine-v0.5.4-debug-apk') && workflow.includes('FlingEngine-v0.5.4-release-aab'));
check('CI uses only one publisher-triggered Android workflow', workflow.includes('workflow_dispatch:') && !/^  push:/m.test(workflow));

for (const item of checks) console.log(`${item.ok ? 'PASS' : 'FAIL'} ${item.name}`);
const failed = checks.filter((item) => !item.ok);
console.log(`\nNative community/wallet/support checks: ${checks.length - failed.length}/${checks.length} passed.`);
if (failed.length) process.exit(1);
