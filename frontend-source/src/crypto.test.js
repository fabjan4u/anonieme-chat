import { describe, it, expect } from 'vitest';
import {
  deriveWireRoomId,
  deriveRoomSalt,
  deriveAuthKey,
  generateEphemeralKeyPair,
  exportPublicKey,
  importPublicKey,
  deriveSessionKey,
  deriveSessionKeys,
  encryptWithKey,
  decryptWithKey,
  extractDtlsFingerprint,
  generateDtlsSas,
  generateSecureCredentials,
} from './crypto';

describe('crypto module', () => {
  it('derives deterministic 32-char opaque wireRoomId and unique per-room salt', async () => {
    const id1 = await deriveWireRoomId('1234', 'geheim');
    const id2 = await deriveWireRoomId('1234', 'geheim');
    const id3 = await deriveWireRoomId('1235', 'geheim');
    expect(id1).toBe(id2);
    expect(id1).not.toBe(id3);
    expect(id1).toMatch(/^[0-9a-f]{32}$/);

    const saltA = await deriveRoomSalt('roomA');
    const saltB = await deriveRoomSalt('roomB');
    expect(saltA.length).toBe(32);
    expect(Buffer.from(saltA).equals(Buffer.from(saltB))).toBe(false);
  });

  it('completes ECDH + HKDF key agreement and encrypts/decrypts signaling payloads', async () => {
    const salt = await deriveRoomSalt('1234');
    const authA = await deriveAuthKey('wachtwoord', salt);
    const authB = await deriveAuthKey('wachtwoord', salt);

    const kpA = await generateEphemeralKeyPair();
    const kpB = await generateEphemeralKeyPair();

    const encPubA = await encryptWithKey(await exportPublicKey(kpA.publicKey), authA);
    const decPubA = await importPublicKey(await decryptWithKey(encPubA, authB));

    const encPubB = await encryptWithKey(await exportPublicKey(kpB.publicKey), authB);
    const decPubB = await importPublicKey(await decryptWithKey(encPubB, authA));

    const sessA = await deriveSessionKey(kpA.privateKey, decPubB, salt);
    const sessB = await deriveSessionKey(kpB.privateKey, decPubA, salt);

    const offerPayload = { type: 'offer', sdp: 'v=0...' };
    const encryptedOffer = await encryptWithKey(offerPayload, sessA);
    const decryptedOffer = await decryptWithKey(encryptedOffer, sessB);
    expect(decryptedOffer).toEqual(offerPayload);
  });

  it('rejects wrong password, tampered ciphertext, and oversized payloads', async () => {
    const salt = await deriveRoomSalt('1234');
    const authRight = await deriveAuthKey('goed', salt);
    const authWrong = await deriveAuthKey('fout', salt);

    const encrypted = await encryptWithKey({ hello: 'world' }, authRight);
    await expect(decryptWithKey(encrypted, authWrong)).rejects.toThrow();

    const tampered = { ...encrypted, data: [...encrypted.data] };
    tampered.data[0] ^= 0xff;
    await expect(decryptWithKey(tampered, authRight)).rejects.toThrow();

    await expect(
      decryptWithKey({ iv: new Array(12).fill(0), data: new Array(70000).fill(1) }, authRight)
    ).rejects.toThrow();
  });

  it('extracts DTLS fingerprints and generates identical SAS regardless of peer order', async () => {
    const sdpA = 'v=0\r\na=fingerprint:sha-256 AA:BB:CC:DD:EE:FF:00:11\r\n';
    const sdpB = 'v=0\r\na=fingerprint:sha-256 11:22:33:44:55:66:77:88\r\n';
    const sdpMitm = 'v=0\r\na=fingerprint:sha-256 99:99:99:99:99:99:99:99\r\n';

    expect(extractDtlsFingerprint(sdpA)).toBe('AA:BB:CC:DD:EE:FF:00:11');
    expect(extractDtlsFingerprint('v=0\r\n')).toBeNull();

    const sasA = await generateDtlsSas(sdpA, sdpB, '1234');
    const sasB = await generateDtlsSas(sdpB, sdpA, '1234');
    const sasMitm = await generateDtlsSas(sdpA, sdpMitm, '1234');

    expect(sasA).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
    expect(sasA).toBe(sasB);
    expect(sasMitm).not.toBe(sasA);
  });

  it('ratchets DataChannel messages with per-message forward secrecy and replay protection', async () => {
    const salt = await deriveRoomSalt('ratchet-room');
    const kpInit = await generateEphemeralKeyPair();
    const kpResp = await generateEphemeralKeyPair();

    const initKeys = await deriveSessionKeys(kpInit.privateKey, kpResp.publicKey, salt, true);
    const respKeys = await deriveSessionKeys(kpResp.privateKey, kpInit.publicKey, salt, false);

    const p0 = await initKeys.ratchet.encryptMessage('Bericht 1');
    const p1 = await initKeys.ratchet.encryptMessage('Bericht 2');
    expect(p0.i).toBe(0);
    expect(p1.i).toBe(1);

    // Out-of-order / replay rejected
    await expect(respKeys.ratchet.decryptMessage(p1)).rejects.toThrow();

    expect(await respKeys.ratchet.decryptMessage(p0)).toBe('Bericht 1');
    // Replay of p0 rejected after advancing
    await expect(respKeys.ratchet.decryptMessage(p0)).rejects.toThrow();

    expect(await respKeys.ratchet.decryptMessage(p1)).toBe('Bericht 2');

    // Responder -> Initiator
    const r0 = await respKeys.ratchet.encryptMessage('Antwoord 1');
    expect(await initKeys.ratchet.decryptMessage(r0)).toBe('Antwoord 1');
  });

  it('generates high-entropy credentials', () => {
    const c1 = generateSecureCredentials();
    const c2 = generateSecureCredentials();
    expect(c1.roomId).toHaveLength(8);
    expect(c1.password).toMatch(/^[A-Za-z0-9]{5}-[A-Za-z0-9]{5}-[A-Za-z0-9]{5}-[A-Za-z0-9]{5}$/);
    expect(c1.password).not.toBe(c2.password);
  });
});
