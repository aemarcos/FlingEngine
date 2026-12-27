'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const main = fs.readFileSync(path.join(root,
  'app/src/main/java/com/flingengine/game/MainActivity.java'), 'utf8');
const daily = require(path.join(root, 'robad-platform/scripts/daily-rewards.js'));

assert.match(main, /dailyRewardCard\.addView\(dailyRewardText\)/);
assert.match(main, /dailyRewardButton\.setOnClickListener/);
assert.match(main, /"\/api\/daily-reward"/);
assert.match(main, /"\/api\/daily-reward\/claim"/);
assert.match(main, /dailyRewardRequestInFlight/);
assert.match(main, /dailyRewardClaimAvailable = !claimedToday/);
assert.match(main, /RECLAMAR \+"/);
assert.match(main, /requestDailyReward\(false\)/);
assert.match(main, /dailyRewardButton\.setEnabled\(apiReady && !offlineMode/);

assert.match(main, /private void selectSurpriseGame\(\)/);
assert.match(main, /Math\.random\(\) \* games\.size\(\)/);
assert.match(main, /openGameDetails\(index\)/);
assert.match(main, /Elegir un juego sorpresa/);

const account = { coins: 40 };
const dayOne = Date.parse('2026-12-27T12:00:00.000Z');
const first = daily.claimDailyReward(account, dayOne);
assert.equal(first.claimed, true);
assert.equal(first.reward, 25);
assert.equal(account.coins, 65);
assert.equal(daily.claimDailyReward(account, dayOne + 1000).claimed, false,
  'the daily button must not create a second reward on the same UTC day');
const nextDay = daily.claimDailyReward(account, dayOne + 86_400_000);
assert.equal(nextDay.claimed, true);
assert.equal(nextDay.streak, 2);
assert.equal(nextDay.reward, 30);

console.log('Android daily reward UI and surprise picker checks passed.');
