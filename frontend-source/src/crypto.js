// Web Crypto API Helper: Per-room salted PBKDF2 (310k) + Ephemeral ECDH (P-256) + HKDF Symmetric Ratchet + DTLS SAS

const MAX_PAYLOAD_BYTES = 64 * 1024;
const PBKDF2_ITERATIONS = 310000;
const enc = new TextEncoder();
const dec = new TextDecoder();

function getSubtle() {
  return globalThis.crypto.subtle;
}

/**
 * Generates cryptographically random room code & strong passphrase using WebCrypto.
 */
export function generateSecureCredentials() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const roomBytes = globalThis.crypto.getRandomValues(new Uint8Array(8));
  const passBytes = globalThis.crypto.getRandomValues(new Uint8Array(20));

  const pick = (bytes) =>
    Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');

  const rawPass = pick(passBytes);
  const formattedPass = `${rawPass.slice(0, 5)}-${rawPass.slice(5, 10)}-${rawPass.slice(10, 15)}-${rawPass.slice(15, 20)}`;
  return {
    roomId: pick(roomBytes),
    password: formattedPass,
  };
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
      iterations: PBKDF2_ITERATIONS,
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
 * Derives a non-extractable per-session AES-GCM 256-bit key for signaling + initial ratchet root keys.
 */
export async function deriveSessionKeys(privateKey, peerPublicKey, roomSalt, isInitiator) {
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
    ['deriveKey', 'deriveBits']
  );

  const sessionKey = await getSubtle().deriveKey(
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

  const rootBits = new Uint8Array(
    await getSubtle().deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: roomSalt,
        info: enc.encode('AnoniemeChat-RatchetRoot-v3'),
      },
      hkdfKey,
      512
    )
  );

  const initToResp = rootBits.slice(0, 32);
  const respToInit = rootBits.slice(32, 64);

  return {
    sessionKey,
    ratchet: new SymmetricRatchet(
      isInitiator ? initToResp : respToInit,
      isInitiator ? respToInit : initToResp
    ),
  };
}

/**
 * Backwards-compatible helper returning only the signaling sessionKey.
 */
export async function deriveSessionKey(privateKey, peerPublicKey, roomSalt) {
  const { sessionKey } = await deriveSessionKeys(privateKey, peerPublicKey, roomSalt, true);
  return sessionKey;
}

function uint32BE(n) {
  const buf = new Uint8Array(4);
  new DataView(buf.buffer).setUint32(0, n, false);
  return buf;
}

async function advanceChain(chainBytes) {
  const hkdf = await getSubtle().importKey('raw', chainBytes, { name: 'HKDF' }, false, ['deriveBits']);
  const derived = new Uint8Array(
    await getSubtle().deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: new Uint8Array(32),
        info: enc.encode('AnoniemeChat-RatchetStep-v3'),
      },
      hkdf,
      512
    )
  );
  // Zero out previous chain key in memory
  chainBytes.fill(0);
  return {
    nextChain: derived.slice(0, 32),
    messageKeyBytes: derived.slice(32, 64),
  };
}

/**
 * Per-message HKDF Symmetric Ratchet for DataChannel forward secrecy & replay protection.
 */
export class SymmetricRatchet {
  constructor(sendChainBytes, recvChainBytes) {
    this.sendChain = new Uint8Array(sendChainBytes);
    this.recvChain = new Uint8Array(recvChainBytes);
    this.sendIndex = 0;
    this.recvIndex = 0;
  }

  async encryptMessage(plaintext) {
    if (typeof plaintext !== 'string' || plaintext.length === 0) {
      throw new Error('Leeg bericht');
    }
    const index = this.sendIndex;
    const { nextChain, messageKeyBytes } = await advanceChain(this.sendChain);
    this.sendChain = nextChain;
    this.sendIndex += 1;

    const msgKey = await getSubtle().importKey(
      'raw',
      messageKeyBytes,
      { name: 'AES-GCM' },
      false,
      ['encrypt']
    );
    messageKeyBytes.fill(0);

    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const aad = uint32BE(index);
    const cipherText = await getSubtle().encrypt(
      { name: 'AES-GCM', iv, additionalData: aad },
      msgKey,
      enc.encode(plaintext)
    );

    return {
      i: index,
      iv: Array.from(iv),
      c: Array.from(new Uint8Array(cipherText)),
    };
  }

  async decryptMessage(packet) {
    if (
      !packet ||
      !Number.isInteger(packet.i) ||
      packet.i !== this.recvIndex ||
      !Array.isArray(packet.iv) ||
      packet.iv.length !== 12 ||
      !Array.isArray(packet.c) ||
      packet.c.length === 0 ||
      packet.c.length > MAX_PAYLOAD_BYTES
    ) {
      throw new Error('Ongeldig of herhaald berichtpakket');
    }

    const { nextChain, messageKeyBytes } = await advanceChain(this.recvChain);
    this.recvChain = nextChain;
    this.recvIndex += 1;

    const msgKey = await getSubtle().importKey(
      'raw',
      messageKeyBytes,
      { name: 'AES-GCM' },
      false,
      ['decrypt']
    );
    messageKeyBytes.fill(0);

    const aad = uint32BE(packet.i);
    const decrypted = await getSubtle().decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(packet.iv), additionalData: aad },
      msgKey,
      new Uint8Array(packet.c)
    );
    return dec.decode(decrypted);
  }

  destroy() {
    this.sendChain.fill(0);
    this.recvChain.fill(0);
  }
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
