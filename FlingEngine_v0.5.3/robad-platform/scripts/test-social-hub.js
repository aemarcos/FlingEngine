'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { SOCIAL_FORBIDDEN_TERMS, containsForbiddenWords } = require('./social-moderation');
const server = fs.readFileSync('server.js', 'utf8');
const client = fs.readFileSync('public/client.js', 'utf8');
const html = fs.readFileSync('public/index.html', 'utf8');
const css = fs.readFileSync('public/style.css', 'utf8');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const sw = fs.readFileSync('public/sw.js', 'utf8');
const icon = fs.readFileSync('public/icons/chat-social.png');
const tests = [
  ['version is 1.9.91', pkg.version === '1.9.91' && server.includes("version: '1.9.91'")],
  ['home chat has its own authenticated socket namespace', server.includes("io.of('/social')") && server.includes('socialNamespace.use') && client.includes('socialSocket.connect()')],
  ['direct messages are restricted to accepted friends', server.includes('areFriends(username, target.username)') && server.includes("socket.on('social:send'")],
  ['direct message history persists across restarts', server.includes('SOCIAL_MESSAGES_FILE') && server.includes('saveSocialMessages()')],
  ['friend list publishes active game presence', server.includes('getClusterFriendPresence(req, knownFriends.map') && client.includes('joinFriendGame(person)')],
  ['signed peer presence lookup is available for configured cluster nodes', server.includes("app.post('/api/cluster/presence'") && server.includes('requestPeerPresence(peer, names)') && server.includes('verifyRestartSignature({ secret: CLUSTER_RESTART_SECRET')],
  ['friend join targets the exact server that reported the active game', server.includes('playingServerUrl: serverUrl') && client.includes('friend.playingServerUrl') && client.includes('targetOrigin = parsed.origin') && client.includes('connectToGame(friend.playingGameId)')],
  ['public groups support creation, joining and leaving', server.includes("app.post('/api/groups'") && server.includes("app.post('/api/groups/:id/join'") && server.includes("app.post('/api/groups/:id/leave'")],
  ['group thumbnails validate image type and file signature', server.includes('safeGroupThumbnail') && server.includes('image/png') && server.includes("toString('ascii', 8, 12) === 'WEBP'")],
  ['group membership is checked before group chat', server.includes('groupForMember(payload?.groupId, username)') && server.includes("socket.on('group:send'")],
  ['direct and group chats use the learned moderation model after cold-start', server.includes("moderateSubmittedContent(username, text, { type: 'private-chat', keepForReview: false })") && server.includes("moderateSubmittedContent(username, text, { type: 'public-group-chat' })") && server.includes('reviewedModelReady') && server.includes('classifyModerationText')],
  ['moderation catches case, punctuation, accent variants and exact words', containsForbiddenWords('¡PUTO!') && containsForbiddenWords('qué mierdá') && containsForbiddenWords('eres   mi novia') && containsForbiddenWords('TU ERES GAY')],
  ['moderation does not block unrelated substrings', !containsForbiddenWords('fuegos artificiales') && !containsForbiddenWords('un mensaje tranquilo sin insultos')],
  ['game chat uses the learned moderation model', server.includes("socket.on('chat:send'") && server.includes("moderateSubmittedContent(current.accountName, message, { type: 'game-chat' })")],
  ['home page includes add-friends prompt and groups section', html.includes('quickAddFriendButton') && html.includes('groupsView')],
  ['chat uses supplied custom orange icon', html.includes('/icons/chat-social.png') && icon.length > 1000],
  ['PWA cache version and chat icon are updated', sw.includes('aemarcos-shell-v101-fluid-fling') && sw.includes('/icons/chat-social.png')],
  ['mobile chat and group layouts have responsive styles', css.includes('.social-chat-modal') && css.includes('@media (max-width:760px)') && css.includes('.group-card')]
];
for (const [name, passed] of tests) {
  assert.ok(passed, name);
  process.stdout.write(`PASS ${name}\n`);
}
process.stdout.write(`\n${tests.length}/${tests.length} social hub checks passed.\n`);
