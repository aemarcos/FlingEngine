'use strict';

const assert = require('node:assert/strict');
const { isPublicAddress, parsePublicHttpsUrl, requestPublicHttps } = require('./https-service');

assert.equal(isPublicAddress('8.8.8.8'), true, 'public IPv4 should be allowed');
assert.equal(isPublicAddress('2606:4700:4700::1111'), true, 'public IPv6 should be allowed');
for (const address of ['127.0.0.1', '10.0.0.5', '172.16.0.1', '192.168.1.1', '169.254.1.1', '100.64.0.1', '224.0.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1']) {
  assert.equal(isPublicAddress(address), false, `${address} must be blocked`);
}

assert.equal(parsePublicHttpsUrl('https://example.com/api/status').hostname, 'example.com');
assert.equal(parsePublicHttpsUrl('https://[2606:4700:4700::1111]/').hostname, '[2606:4700:4700::1111]');
for (const url of [
  'http://example.com/',
  'https://localhost/',
  'https://printer.local/',
  'https://10.0.0.8/',
  'https://192.168.1.2/',
  'https://user:pass@example.com/',
  'https://example.com:8443/'
]) {
  assert.throws(() => parsePublicHttpsUrl(url), undefined, `${url} must be blocked`);
}

async function runAsyncRejectionTests() {
  await assert.rejects(requestPublicHttps({ url: 'http://example.com/' }), /solo permite direcciones HTTPS/);
  await assert.rejects(requestPublicHttps({ url: 'https://127.0.0.1/' }), /direcciones IP privadas/);
  console.log('HTTPSService tests passed: public HTTPS URL validation, private-network blocking and protocol enforcement.');
}

runAsyncRejectionTests().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
