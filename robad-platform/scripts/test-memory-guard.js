'use strict';
const assert = require('node:assert/strict');
const {
  DEFAULT_LIMITS,
  memoryLimitsFromEnv,
  evaluateMemoryUsage,
  createMemoryPressureTracker
} = require('./memory-guard');

const mb = 1024 * 1024;
assert.equal(DEFAULT_LIMITS.maxRssMb, 953674, 'RSS shutdown threshold defaults to 1 TB in MiB');
assert.equal(DEFAULT_LIMITS.maxHeapUsedMb, 953674, 'heap shutdown threshold defaults to 1 TB in MiB');
const oneTbLimits = memoryLimitsFromEnv({ AEMARCOS_MAX_RSS_MB: '953674', AEMARCOS_MAX_HEAP_MB: '953674' });
assert.equal(oneTbLimits.maxRssMb, 953674, '1 TB RSS threshold is accepted');
assert.equal(oneTbLimits.maxHeapUsedMb, 953674, '1 TB heap threshold is accepted');
assert.equal(evaluateMemoryUsage({ rss: 953674 * mb, heapUsed: 100 * mb }, oneTbLimits).overLimit, true, 'shutdown threshold triggers at 1 TB RSS');
const limits = { maxRssMb: 512, maxHeapUsedMb: 320, consecutiveSamples: 3 };
assert.equal(evaluateMemoryUsage({ rss: 100 * mb, heapUsed: 50 * mb }, limits).overLimit, false);
assert.equal(evaluateMemoryUsage({ rss: 520 * mb, heapUsed: 50 * mb }, limits).reasons[0], 'rss');
assert.equal(evaluateMemoryUsage({ rss: 200 * mb, heapUsed: 330 * mb }, limits).reasons[0], 'heap');

const tracker = createMemoryPressureTracker(limits);
assert.equal(tracker.observe({ rss: 520 * mb, heapUsed: 50 * mb }).shouldShutdown, false);
assert.equal(tracker.observe({ rss: 520 * mb, heapUsed: 50 * mb }).shouldShutdown, false);
assert.equal(tracker.observe({ rss: 520 * mb, heapUsed: 50 * mb }).shouldShutdown, true);
assert.equal(tracker.observe({ rss: 100 * mb, heapUsed: 50 * mb }).consecutive, 0);
assert.deepEqual(memoryLimitsFromEnv({ AEMARCOS_MAX_RSS_MB: '640', AEMARCOS_MAX_HEAP_MB: '400', AEMARCOS_MEMORY_SAMPLES: '4', AEMARCOS_MEMORY_CHECK_MS: '3000' }), {
  maxRssMb: 640, maxHeapUsedMb: 400, consecutiveSamples: 4, intervalMs: 3000
});
console.log('OK: umbrales RSS/heap, muestras consecutivas, reset y variables configurables.');
