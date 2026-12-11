'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const client = fs.readFileSync('public/client-v1.9.104.js', 'utf8');
assert.ok(client.includes("avatar.head.getWorldPosition(headWorldPosition)"), 'Fling camera follows actual head world position');
assert.ok(client.includes('camera.position.lerp(desiredPosition, alpha)'), 'camera translation is smoothed');
assert.ok(client.includes('camera.lookAt(currentTarget)'), 'camera maintains independent look target');
assert.ok(!client.includes('camera.quaternion.copy(avatar.head.quaternion)'), 'camera never copies head rotation');
console.log('OK: cámara sigue la cabeza durante Fling sin copiar la rotación del personaje.');
