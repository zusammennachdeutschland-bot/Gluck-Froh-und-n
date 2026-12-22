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
  // R46: padded nonce from a peer payload never verified.
  return typeof nonce === 'string' && /^[a-f0-9]{32,128}$/i.test(nonce.trim());
}
const clean46 = (v: unknown): string => typeof v === 'string' ? v.trim() : '';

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

// Review23 round7: the proof message joins fields with ':' — device
// ids containing ':' made the encoding ambiguous, so a proof minted
// for responder "a:b" / initiator "c" verified for responder "a" /
// initiator "b:c" (proof transplant across device pairs). Real device
// ids (UUID / dev_…) never contain ':' or controls; refuse those ids
// outright instead of changing the wire format for paired devices.
function isProofDeviceId(id: unknown): id is string {
  return typeof id === 'string' && id.length > 0 && id.length <= 256
    && !/[\u0000-\u0020\u007f:]/.test(id);
}

export async function computePeerAuthProof(args: {
  pairingToken: string;
  nonce: string;
  responderDeviceId: string;
  initiatorDeviceId: string;
}): Promise<string> {
  if (!clean46(args.pairingToken) || !isValidPeerAuthNonce(args.nonce)
    || !isProofDeviceId(clean46(args.responderDeviceId)) || !isProofDeviceId(clean46(args.initiatorDeviceId))) {
    throw new Error('Invalid peer-auth proof inputs.');
  }
  return hmacSha256Hex(
    clean46(args.pairingToken),
    [PROOF_DOMAIN, clean46(args.nonce).toLowerCase(), clean46(args.responderDeviceId), clean46(args.initiatorDeviceId)].join(':')
  );
}

/** Constant-time hex comparison (lengths are public: SHA-256 hex). */
export function peerAuthProofMatches(expected: string, provided: unknown): boolean {
  // Round9: empty-vs-empty matched — an absent proof must never verify.
  if (typeof expected !== 'string' || !expected.trim()
    || typeof provided !== 'string' || provided.trim().length !== expected.trim().length) return false;
  const e = expected.trim().toLowerCase();
  const p = provided.trim().toLowerCase(); // R46 padded proof
  let diff = 0;
  for (let i = 0; i < e.length; i++) {
    diff |= e.charCodeAt(i) ^ p.charCodeAt(i);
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
  if (!clean46(args.pairingToken) || !isValidPeerAuthNonce(args.nonce)
    || !isProofDeviceId(clean46(args.responderDeviceId)) || !isProofDeviceId(clean46(args.initiatorDeviceId))) return false;
  const expected = await computePeerAuthProof(args);
  return peerAuthProofMatches(expected, args.proof);
}
