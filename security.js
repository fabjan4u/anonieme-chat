const crypto = require('crypto');

const MAX_ENCRYPTED_BYTES = 64 * 1024;
const ROOM_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

class TokenBucketLimiter {
  constructor() {
    this.buckets = new Map();
  }

  /**
   * Attempts to consume 1 token from the bucket for `key`.
   * Returns true if allowed, false if rate-limited.
   */
  consume(key, maxTokens, refillPerSecond, now = Date.now()) {
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { tokens: maxTokens, lastRefill: now };
      this.buckets.set(key, bucket);
    } else {
      const elapsedSeconds = Math.max(0, (now - bucket.lastRefill) / 1000);
      bucket.tokens = Math.min(maxTokens, bucket.tokens + elapsedSeconds * refillPerSecond);
      bucket.lastRefill = now;
    }

    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return true;
    }
    return false;
  }

  deleteByPrefix(prefix) {
    for (const key of this.buckets.keys()) {
      if (key.startsWith(prefix)) {
        this.buckets.delete(key);
      }
    }
  }

  cleanup(maxIdleMs = 5 * 60 * 1000, now = Date.now()) {
    for (const [key, bucket] of this.buckets.entries()) {
      if (now - bucket.lastRefill > maxIdleMs) {
        this.buckets.delete(key);
      }
    }
  }
}

function validateRoomId(roomId) {
  return typeof roomId === 'string' && ROOM_ID_REGEX.test(roomId);
}

function isByteArray(arr, minLen, maxLen) {
  if (!Array.isArray(arr) || arr.length < minLen || arr.length > maxLen) {
    return false;
  }
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (!Number.isInteger(v) || v < 0 || v > 255) {
      return false;
    }
  }
  return true;
}

function validateEncryptedPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return false;
  }
  return (
    isByteArray(payload.iv, 12, 12) &&
    isByteArray(payload.data, 1, MAX_ENCRYPTED_BYTES)
  );
}

function buildTurnConfig(env = process.env, nowSeconds = Math.floor(Date.now() / 1000)) {
  const iceTransportPolicy = env.ICE_TRANSPORT_POLICY === 'all' ? 'all' : 'relay';

  if (env.TURN_URLS && env.TURN_SECRET) {
    const ttl = 600;
    const username = String(nowSeconds + ttl);
    const credential = crypto
      .createHmac('sha1', env.TURN_SECRET)
      .update(username)
      .digest('base64');
    const urls = env.TURN_URLS.split(',').map((u) => u.trim()).filter(Boolean);
    return {
      iceTransportPolicy,
      iceServers: [{ urls, username, credential }],
    };
  }

  if (env.TURN_URLS && env.TURN_USERNAME && env.TURN_CREDENTIAL) {
    const urls = env.TURN_URLS.split(',').map((u) => u.trim()).filter(Boolean);
    return {
      iceTransportPolicy,
      iceServers: [
        {
          urls,
          username: env.TURN_USERNAME,
          credential: env.TURN_CREDENTIAL,
        },
      ],
    };
  }

  return {
    iceTransportPolicy,
    iceServers: [
      {
        urls: 'turn:openrelay.metered.ca:80',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
      {
        urls: 'turn:openrelay.metered.ca:443',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
      {
        urls: 'turn:openrelay.metered.ca:443?transport=tcp',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
    ],
  };
}

module.exports = {
  MAX_ENCRYPTED_BYTES,
  TokenBucketLimiter,
  validateRoomId,
  validateEncryptedPayload,
  buildTurnConfig,
};
