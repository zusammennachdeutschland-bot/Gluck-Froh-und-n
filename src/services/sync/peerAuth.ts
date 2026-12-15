/**
 * Review 2026-12-15 P1-3: responder authentication for P2P sync.
 *
 * PeerJS ids are deterministic (`glueck-dev-<deviceId>`), so whoever
 * holds the id while the real device is offline used to receive the
 * pairing token and the full sync delta — the initiator never checked
 * WHO answered. Before any secret/data is sent, the initiator now
 * challenges the responder with a fresh random nonce; the responder
 * proves it holds the shared pairing token by returning
 * HMAC-SHA256(token, nonce + responderDeviceId + initiatorDeviceId).
 * A squatter does not know the (high-entropy) token and cannot forge
 * the proof, and a captured proof is useless for a different nonce.
 *
 * Pairing itself does NOT use a PIN-derived proof: a 6-digit PIN has
 * only 1e6 values, so an HMAC proof keyed by the PIN could be brute
 * forced offline, bypassing the on-device wrong-PIN lockout. Pairing
 * instead only ever sends the PIN to the PIN-derived peer id
 * (`glueck-pair-<hash(pin)>`): holding that id already requires
 * knowing the PIN. See pairWithPeer in syncClient.ts.
 */

const PROOF_DOMAIN = 'glueck-peer-auth-v1';

export function generatePeerAuthNonce(): string {
  const bytes = new Uint8Array(32);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function isValidPeerAuthNonce(nonce: unknown): nonce is string {
  return typeof nonce === 'string' && /^[a-f0-9]{32,128}$/i.test(nonce);
}

async function hmacSha256Hex(key: string, message: string): Promise<string> {
  const subtle = (globalThis as any).crypto?.subtle;
  if (!subtle) {
    throw new Error('WebCrypto is unavailable; cannot authenticate the sync peer.');
  }
  const enc = new TextEncoder();
  const cryptoKey = await subtle.importKey(
    'raw',
    enc.encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await subtle.sign('HMAC', cryptoKey, enc.encode(message));
  return Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function computePeerAuthProof(args: {
  pairingToken: string;
  nonce: string;
  responderDeviceId: string;
  initiatorDeviceId: string;
}): Promise<string> {
  return hmacSha256Hex(
    args.pairingToken,
    [PROOF_DOMAIN, args.nonce, args.responderDeviceId, args.initiatorDeviceId].join(':')
  );
}

/** Constant-time hex comparison (lengths are public: SHA-256 hex). */
export function peerAuthProofMatches(expected: string, provided: unknown): boolean {
  if (typeof provided !== 'string' || provided.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyPeerAuthProof(args: {
  pairingToken: string;
  nonce: string;
  responderDeviceId: string;
  initiatorDeviceId: string;
  proof: unknown;
}): Promise<boolean> {
  if (!args.pairingToken || !isValidPeerAuthNonce(args.nonce)) return false;
  const expected = await computePeerAuthProof(args);
  return peerAuthProofMatches(expected, args.proof);
}
