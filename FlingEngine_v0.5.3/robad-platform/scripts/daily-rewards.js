'use strict';

const BASE_REWARD = 25;
const STREAK_BONUS = 5;
const MAX_STREAK = 7;

function utcDay(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

function dayDifference(first, second) {
  if (!first || !second) return Infinity;
  const a = Date.parse(`${first}T00:00:00.000Z`);
  const b = Date.parse(`${second}T00:00:00.000Z`);
  return Math.round((b - a) / 86_400_000);
}

function normalizeDailyReward(account) {
  if (!account || typeof account !== 'object') throw new TypeError('Se necesita una cuenta válida.');
  if (!account.dailyReward || typeof account.dailyReward !== 'object') account.dailyReward = {};
  account.dailyReward.lastClaimDate = /^\d{4}-\d{2}-\d{2}$/.test(String(account.dailyReward.lastClaimDate || '')) ? account.dailyReward.lastClaimDate : '';
  account.dailyReward.streak = Math.max(0, Math.min(MAX_STREAK, Math.floor(Number(account.dailyReward.streak) || 0)));
  account.dailyReward.totalClaims = Math.max(0, Math.floor(Number(account.dailyReward.totalClaims) || 0));
  return account.dailyReward;
}

function dailyRewardStatus(account, now = Date.now()) {
  const reward = normalizeDailyReward(account);
  const today = utcDay(now);
  const claimedToday = reward.lastClaimDate === today;
  const gap = dayDifference(reward.lastClaimDate, today);
  const nextStreak = claimedToday ? reward.streak : (gap === 1 ? Math.min(MAX_STREAK, reward.streak + 1) : 1);
  const nextReward = BASE_REWARD + Math.max(0, nextStreak - 1) * STREAK_BONUS;
  return {
    today,
    claimedToday,
    streak: reward.streak,
    nextStreak,
    nextReward,
    totalClaims: reward.totalClaims,
    canClaim: !claimedToday
  };
}

function claimDailyReward(account, now = Date.now()) {
  const status = dailyRewardStatus(account, now);
  if (!status.canClaim) return { claimed: false, ...status, message: 'Ya reclamaste tu recompensa de hoy.' };
  const reward = normalizeDailyReward(account);
  reward.lastClaimDate = status.today;
  reward.streak = status.nextStreak;
  reward.totalClaims += 1;
  account.coins = Math.max(0, Math.floor(Number(account.coins) || 0)) + status.nextReward;
  return { claimed: true, ...dailyRewardStatus(account, now), reward: status.nextReward, coins: account.coins, message: `Recibiste ${status.nextReward} monedas.` };
}

module.exports = { BASE_REWARD, STREAK_BONUS, MAX_STREAK, utcDay, normalizeDailyReward, dailyRewardStatus, claimDailyReward };
