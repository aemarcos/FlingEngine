'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chanceFromSpeed, randomPercentRoll, rollSpeedChance } = require('./probabilistic-fling');
const root = path.join(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const client = fs.readFileSync(path.join(root, 'public/client.js'), 'utf8');

// Probability helper: gentle contact is never a Fling; increasing speed raises
// the chance, but the chance remains capped and is still decided randomly.
assert.equal(chanceFromSpeed(7.79, { threshold: 7.8, baseChance: 22, gainPerSpeed: 15, maxChance: 78 }), 0);
assert.equal(chanceFromSpeed(7.8, { threshold: 7.8, baseChance: 22, gainPerSpeed: 15, maxChance: 78 }), 22);
assert.ok(chanceFromSpeed(9.0, { threshold: 7.8, baseChance: 22, gainPerSpeed: 15, maxChance: 78 }) > 22);
assert.equal(chanceFromSpeed(40, { threshold: 7.8, baseChance: 22, gainPerSpeed: 15, maxChance: 78 }), 78);
assert.equal(randomPercentRoll(() => 0), 1);
assert.equal(randomPercentRoll(() => 0.999999), 100);
assert.equal(rollSpeedChance(9, { threshold: 7.8, baseChance: 22, gainPerSpeed: 15, maxChance: 78 }, () => 0).triggered, true);
assert.equal(rollSpeedChance(9, { threshold: 7.8, baseChance: 22, gainPerSpeed: 15, maxChance: 78 }, () => 0.999999).triggered, false);

// Server integration: fast pusher selects the other avatar and launches it
// in the vector away from the pusher. Slow walking never meets this threshold.
assert.match(server, /const pusherSpeed = Math\.max\(pusherApproachSpeed, pusherDriveSpeed\)/);
assert.match(server, /pusherSpeed >= 7\.8/);
assert.match(server, /activeFlingUntil: 0/);
assert.match(server, /lastFastPushFlingRollAt: 0/);
assert.match(server, /rollSpeedChance\(pusherSpeed/);
assert.match(server, /pusher === current \? -nx : nx/);
assert.match(server, /pusher === current \? -nz : nz/);
assert.match(server, /reason: 'fast-player-push-rocket'/);
// Completing an orbit around another player is also probabilistic. A failed
// roll consumes that orbit, so it cannot retry on every server tick.
assert.match(server, /let orbitFlingAttempted = false/);
assert.match(server, /const orbitRoll = rollSpeedChance\(radialPushSpeed/);
assert.match(server, /room\.orbitPushStates\.delete\(pairKey\)/);
assert.match(server, /const pushRollAllowed = !current\.sitting && !other\.sitting && !orbitFlingAttempted/);
assert.match(server, /!current\.sitting && !other\.sitting && pairOrbit\.triggered/);

// Frontal head impacts are scored only along the direction into the block.
assert.match(server, /current\.moveVX\) \|\| 0\) \* towardBlockX/);
assert.match(server, /intendedApproachSpeed = Math\.max\(0/);
assert.doesNotMatch(server, /rollHeadStuckOutcome\(\)/);
assert.doesNotMatch(server, /stuck-face-50-percent-rocket-fling/);
assert.match(server, /Repeated face contact is not converted into a separate random Fling/);
assert.match(server, /buildContactManifoldImpulse\(samples/);

// High-fall landings use the deterministic two-level speed classifier instead
// of a random 1-100 roll: ordinary speed tumbles; very high speed is capped.
assert.match(server, /socket\.on\('player:foot-impact'[\s\S]*classifySpeedLanding/);
assert.match(server, /buildSpeedLandingImpulse/);
assert.doesNotMatch(server, /const outcomeRoll = randomPercentRoll\(\)/);

// The client treats the new outcomes as physical rigid-body states and allows
// more spin for the two low/ground tumbling outcomes.
assert.match(client, /'fast-player-push-rocket'/);
assert.match(client, /'face-impact-back-rocket'/);
assert.match(client, /'high-fall-floor-tumble', 'face-impact-floor-tumble'/);
assert.match(client, /floorTumbleMode \? 20 : 14/);

console.log('Probabilistic Fling tests passed: fast-push target, seated-player Fling suppression, physical head contacts, deterministic speed tiers and client rigid-body modes.');
