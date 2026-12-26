// Web Crypto API Helper: Per-room salted PBKDF2 auth + Ephemeral ECDH (P-256) + HKDF + DTLS SAS

const MAX_PAYLOAD_BYTES = 64 * 1024;
const enc = new TextEncoder();
const dec = new TextDecoder();

function getSubtle() {
  return globalThis.crypto.subtle;
}

/**
 * Derives an opaque 128-bit wire Room ID so the signaling server never sees the human room code.
 */
export async function deriveWireRoomId(roomId, password) {
  const data = enc.encode(`AnoniemeChat-WireRoom-v2:${roomId}:${password}`);
  const hashBuffer = await getSubtle().digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('').substring(0, 32);
}

/**
 * Derives a unique 256-bit salt per room (replaces static hardcoded salt).
 */
export async function deriveRoomSalt(roomId) {
  const data = enc.encode(`AnoniemeChat-RoomSalt-v2:${roomId}`);
  const hashBuffer = await getSubtle().digest('SHA-256', data);
  return new Uint8Array(hashBuffer);
}

/**
 * Derives a non-extractable AES-GCM 256-bit authentication key from the shared password and room salt.
 * Used to authenticate & encrypt the ephemeral ECDH public key exchange.
 */
export async function deriveAuthKey(password, roomSalt) {
  const keyMaterial = await getSubtle().importKey(
    'raw',
    enc.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return getSubtle().deriveKey(
    {
      name: 'PBKDF2',
      salt: roomSalt,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Generates an ephemeral ECDH P-256 keypair (private key is non-extractable).
 */
export async function generateEphemeralKeyPair() {
  return getSubtle().generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );
}

export async function exportPublicKey(publicKey) {
  return getSubtle().exportKey('jwk', publicKey);
}

export async function importPublicKey(jwk) {
  if (!jwk || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.x || !jwk.y) {
    throw new Error('Ongeldige ECDH publieke sleutel');
  }
  return getSubtle().importKey(
    'jwk',
    { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, ext: true },
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    []
  );
}

/**
 * Derives a non-extractable per-session AES-GCM 256-bit key using ECDH + HKDF.
 */
export async function deriveSessionKey(privateKey, peerPublicKey, roomSalt) {
  const sharedBits = await getSubtle().deriveBits(
    { name: 'ECDH', public: peerPublicKey },
    privateKey,
    256
  );
  const hkdfKey = await getSubtle().importKey(
    'raw',
    sharedBits,
    { name: 'HKDF' },
    false,
    ['deriveKey']
  );
  return getSubtle().deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: roomSalt,
      info: enc.encode('AnoniemeChat-Session-v2'),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypts a JSON-serializable object with a CryptoKey (AES-GCM).
 */
export async function encryptWithKey(data, cryptoKey) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const encoded = enc.encode(JSON.stringify(data));
  const cipherText = await getSubtle().encrypt(
    { name: 'AES-GCM', iv },
    cryptoKey,
    encoded
  );
  return {
    iv: Array.from(iv),
    data: Array.from(new Uint8Array(cipherText)),
  };
}

/**
 * Validates byte size and decrypts an AES-GCM payload back into an object.
 */
export async function decryptWithKey(payload, cryptoKey) {
  if (
    !payload ||
    !Array.isArray(payload.iv) ||
    payload.iv.length !== 12 ||
    !Array.isArray(payload.data) ||
    payload.data.length === 0 ||
    payload.data.length > MAX_PAYLOAD_BYTES
  ) {
    throw new Error('Ongeldig of te groot versleuteld pakket');
  }

  try {
    const iv = new Uint8Array(payload.iv);
    const cipherData = new Uint8Array(payload.data);
    const decrypted = await getSubtle().decrypt(
      { name: 'AES-GCM', iv },
      cryptoKey,
      cipherData
    );
    return JSON.parse(dec.decode(decrypted));
  } catch {
    throw new Error('Ongeldig wachtwoord of corrupte data');
  }
}

/**
 * Extracts the SHA-256 DTLS fingerprint from an SDP string.
 */
export function extractDtlsFingerprint(sdp) {
  if (typeof sdp !== 'string') return null;
  const match = sdp.match(/a=fingerprint:sha-256\s+([A-Fa-f0-9:]+)/i);
  return match ? match[1].trim().toUpperCase() : null;
}

/**
 * Generates a Short Authentication String (SAS) bound to both peers' actual DTLS fingerprints.
 * Sorting ensures both offerer and answerer compute the exact same SAS.
 */
export async function generateDtlsSas(localSdp, remoteSdp, roomId) {
  const localFp = extractDtlsFingerprint(localSdp);
  const remoteFp = extractDtlsFingerprint(remoteSdp);
  if (!localFp || !remoteFp) {
    return null;
  }
  const sorted = [localFp, remoteFp].sort();
  const data = enc.encode(`AnoniemeChat-SAS-v2:${sorted[0]}|${sorted[1]}|${roomId}`);
  const hashBuffer = await getSubtle().digest('SHA-256', data);
  const hashHex = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return `${hashHex.slice(0, 4)}-${hashHex.slice(4, 8)}-${hashHex.slice(8, 12)}`;
}
