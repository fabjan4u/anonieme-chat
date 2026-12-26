const test = require('node:test');
const assert = require('node:assert/strict');
const {
  TokenBucketLimiter,
  validateRoomId,
  validateEncryptedPayload,
  buildTurnConfig,
  MAX_ENCRYPTED_BYTES,
} = require('./security');

test('TokenBucketLimiter allows up to maxTokens and refills over time', () => {
  const limiter = new TokenBucketLimiter();
  const key = 'sock1:join-room';
  const t0 = 1000;

  assert.equal(limiter.consume(key, 2, 1, t0), true);
  assert.equal(limiter.consume(key, 2, 1, t0), true);
  assert.equal(limiter.consume(key, 2, 1, t0), false);

  // After 1 second, 1 token refilled
  assert.equal(limiter.consume(key, 2, 1, t0 + 1000), true);
  assert.equal(limiter.consume(key, 2, 1, t0 + 1000), false);
});

test('validateRoomId accepts valid opaque/alphanumeric IDs and rejects invalid ones', () => {
  assert.equal(validateRoomId('a1b2c3d4e5f60718293a4b5c6d7e8f90'), true);
  assert.equal(validateRoomId('room_123-abc'), true);
  assert.equal(validateRoomId(''), false);
  assert.equal(validateRoomId(null), false);
  assert.equal(validateRoomId('room with spaces'), false);
  assert.equal(validateRoomId('a'.repeat(129)), false);
});

test('validateEncryptedPayload enforces 12-byte IV and byte array bounds', () => {
  const valid = { iv: new Array(12).fill(1), data: [10, 20, 30] };
  assert.equal(validateEncryptedPayload(valid), true);

  assert.equal(validateEncryptedPayload(null), false);
  assert.equal(validateEncryptedPayload({ iv: [1, 2], data: [1] }), false);
  assert.equal(validateEncryptedPayload({ iv: new Array(12).fill(1), data: [] }), false);
  assert.equal(validateEncryptedPayload({ iv: new Array(12).fill(256), data: [1] }), false);
  assert.equal(
    validateEncryptedPayload({
      iv: new Array(12).fill(1),
      data: new Array(MAX_ENCRYPTED_BYTES + 1).fill(0),
    }),
    false
  );
});

test('buildTurnConfig supports coturn HMAC secret and falls back to OpenRelay', () => {
  const fallback = buildTurnConfig({});
  assert.equal(fallback.iceTransportPolicy, 'relay');
  assert.ok(fallback.iceServers.length >= 1);
  assert.ok(fallback.iceServers[0].urls.includes('openrelay.metered.ca'));

  const coturn = buildTurnConfig(
    {
      TURN_URLS: 'turns:turn.example.com:5349',
      TURN_SECRET: 'supersecret',
      ICE_TRANSPORT_POLICY: 'relay',
    },
    1000
  );
  assert.equal(coturn.iceTransportPolicy, 'relay');
  assert.equal(coturn.iceServers[0].username, '1600');
  assert.ok(typeof coturn.iceServers[0].credential === 'string' && coturn.iceServers[0].credential.length > 0);
});
