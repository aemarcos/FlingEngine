'use strict';

const DEFAULT_LIMITS = Object.freeze({
  maxRssMb: 953674,
  maxHeapUsedMb: 953674,
  consecutiveSamples: 3
});

function positiveInteger(value, fallback, minimum = 1, maximum = 65536) {
  const parsed = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(minimum, Math.min(maximum, parsed));
}

function memoryLimitsFromEnv(env = process.env) {
  return {
    maxRssMb: positiveInteger(env.AEMARCOS_MAX_RSS_MB, DEFAULT_LIMITS.maxRssMb, 128, 1048576),
    maxHeapUsedMb: positiveInteger(env.AEMARCOS_MAX_HEAP_MB, DEFAULT_LIMITS.maxHeapUsedMb, 64, 1048576),
    consecutiveSamples: positiveInteger(env.AEMARCOS_MEMORY_SAMPLES, DEFAULT_LIMITS.consecutiveSamples, 2, 10),
    intervalMs: positiveInteger(env.AEMARCOS_MEMORY_CHECK_MS, 5000, 1000, 60000)
  };
}

function evaluateMemoryUsage(usage, limits = DEFAULT_LIMITS) {
  const rssMb = Number(usage?.rss || 0) / (1024 * 1024);
  const heapUsedMb = Number(usage?.heapUsed || 0) / (1024 * 1024);
  const reasons = [];
  if (rssMb >= limits.maxRssMb) reasons.push('rss');
  if (heapUsedMb >= limits.maxHeapUsedMb) reasons.push('heap');
  return { overLimit: reasons.length > 0, reasons, rssMb, heapUsedMb };
}

function createMemoryPressureTracker(limits = DEFAULT_LIMITS) {
  let consecutive = 0;
  return {
    observe(usage) {
      const result = evaluateMemoryUsage(usage, limits);
      consecutive = result.overLimit ? consecutive + 1 : 0;
      return { ...result, consecutive, shouldShutdown: consecutive >= limits.consecutiveSamples };
    },
    reset() { consecutive = 0; }
  };
}

module.exports = {
  DEFAULT_LIMITS,
  memoryLimitsFromEnv,
  evaluateMemoryUsage,
  createMemoryPressureTracker
};
