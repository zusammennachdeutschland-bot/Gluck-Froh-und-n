import PeerPkg, { type DataConnection } from 'peerjs';
import {
  DiscoveredRoomDevice,
  PresenceRoomState,
  PresenceRoomStatus
} from '../../types';
import {
  DEFAULT_ICE_SERVERS,
  PeerConstructor,
  PeerLike,
  formatDevicePeerId
} from './peerNetwork';
import { connectivityEngine } from './connectivityEngine';

const DefaultPeerCtor = (PeerPkg as any).default || PeerPkg;

let activeRoomPeerCtor: PeerConstructor = DefaultPeerCtor as unknown as PeerConstructor;

const ROOM_ANNOUNCE_INTERVAL_MS = 20000;
const ROOM_HEARTBEAT_INTERVAL_MS = 30000;
const ROOM_STALE_TIMEOUT_MS = 65000;
/** R20-syncfix (army15 #4): holder broadcasts members at least every
 * heartbeat (30 s). No members message for this long while 'joined'
 * means the holder path is dead-but-open — re-elect. */
const JOINER_LIVENESS_TIMEOUT_MS = 75000;
/** R15-31: hard cap on room members (incl. holder). Anyone who knows
 * the room id could announce unbounded ghost deviceIds; each one
 * was stored and rebroadcast to everyone. Abdo has a handful of
 * devices — 32 is generous headroom, not a real limit. */
export const PRESENCE_ROOM_MAX_MEMBERS = 32;
/** R15-31: member-list broadcasts are coalesced to at most one per
 * second (trailing edge) — an announce flood used to amplify into a
 * full-list broadcast to every member per announce. */
export const PRESENCE_BROADCAST_MIN_INTERVAL_MS = 1000;
/** R15-8: holder broker-disconnect grace before re-election. */
const HOLDER_RECONNECT_GRACE_MS = 10000;

const FORBIDDEN_PRESENCE_KEYS = new Set([
  'records',
  'payload',
  'delta',
  'pairingToken',
  'token',
  'authToken',
  'pin',
  'pairingPin'
]);

// --- Presence announce signing (device impersonation protection) ----------------
// The room id is derived from the account UID, so ANYONE who knows the UID
// scheme could join the room and announce as one of Abdo's devices — and the
// teacher would then pair with the attacker's device thinking it is his own
// phone. Each device therefore keeps a persistent ECDSA P-256 keypair and
// signs its announces. The holder pins the first key it sees per deviceId
// (TOFU) and rejects later announces for that deviceId that are unsigned or
// signed under a different key. Unsigned announces are still accepted when
// no key is pinned for that deviceId, so older app versions (and the APK,
// which lags the web build) keep working until they first announce signed.
// Presence alone never grants access — pairing still needs the 6-digit PIN —
// but a pinned key stops an attacker from wearing a known device's identity.
const PRESENCE_DEVICE_KEY_STORAGE_KEY = 'glueck_presence_device_key_v1';
const PRESENCE_PINNED_KEYS_STORAGE_KEY = 'glueck_presence_pinned_keys_v1';
const PRESENCE_PIN_SEEN_STORAGE_KEY = 'glueck_presence_pin_seen_v1';
/** P2-33: a pin whose key has not been seen for this long no longer
 * blocks a different validly-signed key forever (first-announcer
 * poisoning / device reinstall with a fresh key). Recovery sooner:
 * unpairing the device unpins it immediately. */
export const PRESENCE_PIN_STALE_MS = 7 * 24 * 60 * 60 * 1000;
const PRESENCE_SIGNATURE_MAX_AGE_MS = 120_000;
const PRESENCE_ANNOUNCE_SIGN_DOMAIN = 'glueck-presence-announce-v1';

let cachedSigningKeyPair: CryptoKeyPair | null = null;
const pinnedKeysMemoryFallback = new Map<string, string>();
const pinSeenMemoryFallback = new Map<string, number>();

function getPresenceSubtle(): SubtleCrypto | null {
  try {
    const c: any = typeof crypto !== 'undefined' ? crypto : (globalThis as any)?.crypto;
    if (c && c.subtle && typeof c.subtle.digest === 'function') return c.subtle as SubtleCrypto;
  } catch {}
  return null;
}

function presenceBase64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function presenceBase64UrlDecode(input: string): Uint8Array | null {
  try {
    const normalized = String(input || '').replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

function readPresenceStoredString(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {}
  return null;
}

function writePresenceStoredString(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
  } catch {}
}

function removePresenceStoredString(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {}
}

async function getOrCreatePresenceSigningKeyPair(): Promise<CryptoKeyPair | null> {
  const subtle = getPresenceSubtle();
  if (!subtle) return null;
  if (cachedSigningKeyPair) return cachedSigningKeyPair;
  try {
    const stored = readPresenceStoredString(PRESENCE_DEVICE_KEY_STORAGE_KEY);
    if (stored) {
      const jwk = JSON.parse(stored);
      if (jwk && jwk.kty === 'EC' && jwk.crv === 'P-256' && jwk.d) {
        const privateKey = await subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
        const publicKey = await subtle.importKey(
          'jwk',
          { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y },
          { name: 'ECDSA', namedCurve: 'P-256' },
          true,
          ['verify']
        );
        cachedSigningKeyPair = { privateKey, publicKey };
        return cachedSigningKeyPair;
      }
    }
  } catch {}
  try {
    const pair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    cachedSigningKeyPair = pair as CryptoKeyPair;
    try {
      const privateJwk = await subtle.exportKey('jwk', pair.privateKey);
      writePresenceStoredString(PRESENCE_DEVICE_KEY_STORAGE_KEY, JSON.stringify(privateJwk));
    } catch {}
    return cachedSigningKeyPair;
  } catch {
    return null;
  }
}

async function getPresencePublicKeyString(): Promise<string | null> {
  const subtle = getPresenceSubtle();
  const pair = await getOrCreatePresenceSigningKeyPair();
  if (!subtle || !pair) return null;
  try {
    const jwk = await subtle.exportKey('jwk', pair.publicKey);
    return presenceBase64UrlEncode(new TextEncoder().encode(JSON.stringify(jwk)));
  } catch {
    return null;
  }
}

function buildPresenceAnnounceCanonical(device: {
  deviceId: string;
  deviceName: string;
  permanentPeerId: string;
  platform?: string;
}, ts: number): string {
  // Review23 round8: fields joined by '\n' were ambiguous — a
  // signature for name "X\nY" + peerId "Z" also verified name "X" +
  // peerId "Y\nZ", transplanting the proof onto a different dial
  // target. No field may carry the delimiter into the canonical
  // form (legit names/ids never contain newlines, so existing
  // signatures for them are unchanged).
  const field = (v: string) => String(v || '').replace(/[\r\n]+/g, ' ');
  return [
    PRESENCE_ANNOUNCE_SIGN_DOMAIN,
    field(device.deviceId),
    field(device.deviceName),
    field(device.permanentPeerId),
    field(device.platform || ''),
    String(ts)
  ].join('\n');
}

/** Exported for tests (fake holders must sign like real devices). */
export async function signPresenceAnnounce(device: {
  deviceId: string;
  deviceName: string;
  permanentPeerId: string;
  platform?: string;
}): Promise<{ ts: number; pub: string; sig: string } | null> {
  const subtle = getPresenceSubtle();
  const pair = await getOrCreatePresenceSigningKeyPair();
  if (!subtle || !pair) return null;
  const pub = await getPresencePublicKeyString();
  if (!pub) return null;
  const ts = Date.now();
  try {
    const signature = await subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      pair.privateKey,
      new TextEncoder().encode(buildPresenceAnnounceCanonical(device, ts))
    );
    return { ts, pub, sig: presenceBase64UrlEncode(new Uint8Array(signature)) };
  } catch {
    return null;
  }
}

function getPinnedPresenceKey(deviceId: string): string | null {
  try {
    const raw = readPresenceStoredString(PRESENCE_PINNED_KEYS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && typeof parsed[deviceId] === 'string') {
        return parsed[deviceId];
      }
    }
  } catch {}
  return pinnedKeysMemoryFallback.get(deviceId) || null;
}

/** Round8: deviceId '__proto__' assigned onto a plain object hit
 * the prototype setter and was silently dropped from the persisted
 * pin map — after a restart the pin was gone and TOFU re-pinned
 * whoever announced first. Define it as a real own property. */
function setPresenceMapEntry(map: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(map, key, { value, enumerable: true, writable: true, configurable: true });
}

function pinPresenceKey(deviceId: string, pub: string): void {
  pinnedKeysMemoryFallback.set(deviceId, pub);
  try {
    const raw = readPresenceStoredString(PRESENCE_PINNED_KEYS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const next = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    setPresenceMapEntry(next, deviceId, pub);
    writePresenceStoredString(PRESENCE_PINNED_KEYS_STORAGE_KEY, JSON.stringify(next));
  } catch {}
  touchPinSeen(deviceId);
}

function touchPinSeen(deviceId: string): void {
  const now = Date.now();
  pinSeenMemoryFallback.set(deviceId, now);
  try {
    const raw = readPresenceStoredString(PRESENCE_PIN_SEEN_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const next = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    setPresenceMapEntry(next, deviceId, now);
    writePresenceStoredString(PRESENCE_PIN_SEEN_STORAGE_KEY, JSON.stringify(next));
  } catch {}
}

function getPinLastSeen(deviceId: string): number | null {
  try {
    const raw = readPresenceStoredString(PRESENCE_PIN_SEEN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      // R42: pin stamp string/Arabic/ISO/{seconds} ignored.
      const pinMs42 = parsePresenceLastSeen34(parsed?.[deviceId]);
      if (pinMs42 > 0) return pinMs42;
    }
  } catch {}
  return pinSeenMemoryFallback.get(deviceId) ?? null;
}

/** P2-33: forget a device's pinned presence key (unpair / re-pair).
 * The next signed announce for that deviceId pins fresh (TOFU again),
 * so a poisoned or rotated key is recoverable by unpairing. */
export function unpinPresenceKey(deviceId: string): void {
  const id = String(deviceId || '').trim();
  if (!id) return;
  pinnedKeysMemoryFallback.delete(id);
  pinSeenMemoryFallback.delete(id);
  for (const key of [PRESENCE_PINNED_KEYS_STORAGE_KEY, PRESENCE_PIN_SEEN_STORAGE_KEY]) {
    try {
      const raw = readPresenceStoredString(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && id in parsed) {
        delete parsed[id];
        writePresenceStoredString(key, JSON.stringify(parsed));
      }
    } catch {}
  }
}

/**
 * Verifies a signed announce. Returns true when the announce may be trusted:
 * - signed + fresh + valid signature under the pinned key (or pins the key on
 *   first sight when nothing is pinned yet), or
 * - unsigned, but only when no key is pinned for this deviceId (legacy /
 *   mixed-version compatibility).
 * Returns false for stale, unsigned-but-pinned, wrong-key, or bad-signature
 * announces — the holder drops those silently.
 */
// R43: proof ts transported as string/Arabic digits, pub/sig padded,
// platform variant — signature is over canonical ms + 'android'.
const proofTs43 = (v: unknown): number => {
  if (typeof v === 'number') return Number.isSafeInteger(v) && v > 0 ? v : 0;
  if (typeof v !== 'string') return 0;
  const t = v.normalize('NFKC').trim()
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
      (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
  return /^\d+$/.test(t) && Number.isSafeInteger(Number(t)) ? Number(t) : 0;
};
const proofText43 = (v: unknown): string => typeof v === 'string' ? v.trim() : '';
async function verifyPresenceAnnounce(msg: any, device: any): Promise<boolean> {
  const deviceId = String(device?.deviceId || '').trim();
  if (!deviceId) return false;
  const pinned = getPinnedPresenceKey(deviceId);
  const ts = proofTs43(msg?.ts);
  const pub = proofText43(msg?.pub);
  const sig = proofText43(msg?.sig);
  if (!ts || !pub || !sig) {
    return pinned ? false : true;
  }
  // R19-44: NaN/Infinity ts slipped the age check (NaN comparisons
  // are false) — a proof timestamp must be a finite, fresh number.
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > PRESENCE_SIGNATURE_MAX_AGE_MS) return false;
  // P2-33: different key than pinned — rejected while the pinned key
  // is alive. If the pinned key has been unseen past the stale window
  // (poisoned first-announce, or the real device reinstalled), a
  // validly-signed announce under the new key re-pins below instead
  // of being rejected forever. Legacy pins have no seen record: the
  // first conflict starts the clock.
  let repinStale = false;
  if (pinned && pinned !== pub) {
    const lastSeen = getPinLastSeen(deviceId);
    if (lastSeen === null) {
      touchPinSeen(deviceId);
      return false;
    }
    if (Date.now() - lastSeen <= PRESENCE_PIN_STALE_MS) return false;
    repinStale = true;
  }
  const subtle = getPresenceSubtle();
  if (!subtle) return pinned ? false : true;
  try {
    const jwk = JSON.parse(new TextDecoder().decode(presenceBase64UrlDecode(pub) || new Uint8Array()));
    if (!jwk || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.x || !jwk.y) return false;
    const publicKey = await subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, true, ['verify']);
    const sigBytes = presenceBase64UrlDecode(sig);
    if (!sigBytes) return false;
    const canonicalDevice = {
      deviceId,
      deviceName: String(device?.deviceName || '').trim(),
      permanentPeerId: String(device?.permanentPeerId || formatDevicePeerId(deviceId)).trim(),
      platform: ((): 'android' | 'web' | undefined => { const t = typeof device?.platform === 'string' ? device.platform.normalize('NFKC').trim().toLowerCase() : ''; return t === 'android' || t === 'web' ? t : undefined; })() // R43
    };
    const ok = await subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      sigBytes,
      new TextEncoder().encode(buildPresenceAnnounceCanonical(canonicalDevice, ts))
    );
    if (!ok) return false;
    if (!pinned || repinStale) pinPresenceKey(deviceId, pub);
    else touchPinSeen(deviceId);
    return true;
  } catch {
    return false;
  }
}

/** Test hook: clears the cached device key and all pinned presence keys. */
export function __resetPresenceSigningForTests(): void {
  cachedSigningKeyPair = null;
  pinnedKeysMemoryFallback.clear();
  pinSeenMemoryFallback.clear();
  removePresenceStoredString(PRESENCE_PINNED_KEYS_STORAGE_KEY);
  removePresenceStoredString(PRESENCE_PIN_SEEN_STORAGE_KEY);
  removePresenceStoredString(PRESENCE_DEVICE_KEY_STORAGE_KEY);
}

/**
 * Pure-JS SHA-256 fallback used only if crypto.subtle is absent (e.g., insecure HTTP test context).
 */
function sha256HexFallback(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ]);

  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }

  return Array.from(H)
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

/**
 * Deterministically derives an account-scoped WebRTC signalling room ID from the Firebase UID.
 */
export async function computeRoomId(accountUid: string): Promise<string> {
  const cleanUid = String(accountUid || '').trim();
  if (!cleanUid) {
    throw new Error('Authenticated account UID is required for presence room.');
  }

  let hexDigest = '';
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    const encoded = new TextEncoder().encode(`glueck-presence-v1:${cleanUid}`);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    hexDigest = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } else {
    hexDigest = sha256HexFallback(`glueck-presence-v1:${cleanUid}`);
  }

  return `glueck-room-${hexDigest.slice(0, 16)}`;
}

/**
 * Strictly validates that an incoming room message is a pure presence announcement/list/heartbeat.
 * Rejects any payload containing workspace deltas, tokens, or pairing PINs.
 */
export function isValidPresenceMessage(msg: any): boolean {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return false;
  for (const key of Object.keys(msg)) {
    if (FORBIDDEN_PRESENCE_KEYS.has(key)) {
      return false;
    }
  }
  // Signature envelope fields, when present, must have the right shape.
  if ('ts' in msg && !proofTs43(msg.ts)) return false; // R43
  if ('pub' in msg && typeof msg.pub !== 'string') return false;
  if ('sig' in msg && typeof msg.sig !== 'string') return false;
  const t = msg.type;
  if (t !== 'announce' && t !== 'members' && t !== 'ping' && t !== 'pong') {
    return false;
  }
  if (t === 'announce') {
    const dev = msg.device;
    if (!dev || typeof dev !== 'object') return false;
    for (const dk of Object.keys(dev)) {
      if (FORBIDDEN_PRESENCE_KEYS.has(dk)) return false;
    }
    if (!dev.deviceId || typeof dev.deviceId !== 'string') return false;
  }
  if (t === 'members') {
    if (!Array.isArray(msg.devices)) return false;
    for (const dev of msg.devices) {
      if (!dev || typeof dev !== 'object') return false;
      for (const dk of Object.keys(dev)) {
        if (FORBIDDEN_PRESENCE_KEYS.has(dk)) return false;
      }
    }
  }
  return true;
}

export interface StartPresenceRoomOptions {
  uid: string | null | undefined;
  deviceId: string;
  deviceName: string;
  platform?: 'android' | 'web';
}

/**
 * R18-9: joiner-side verification of a holder's member list. Every
 * non-self entry must carry a fresh signed-announce proof from that
 * device itself (ts/pub/sig rebroadcast by the holder); unsigned,
 * stale, wrong-key or bad-signature entries are dropped. The self
 * entry is kept as-is (it is us). Exported for tests.
 */
/** R19-44: `lastSeen` is NOT covered by the signed proof, so a
 * holder rebroadcasting a valid proof could attach a far-future
 * lastSeen — `now - lastSeen` stayed negative forever and the
 * ghost never went stale in discovery or pruning. Clamp it to the
 * receipt time: presence can only ever be as fresh as now. */
export function clampPresenceLastSeen(seenMs: number, nowMs: number = Date.now()): number {
  if (!Number.isFinite(seenMs) || seenMs <= 0) return nowMs;
  return Math.min(seenMs, nowMs);
}

/** Round34: lastSeen shapes parity — ISO / epoch-seconds / Arabic-digit /
 * Firestore {seconds} stamps read NaN/1970 via Number(), so the stale
 * check passed and clampPresenceLastSeen stamped the ghost fresh NOW. */
const parsePresenceLastSeen34 = (v: unknown): number => {
  const fold = (t: string) => t.replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (d) => {
    const c = d.charCodeAt(0);
    return String(c - (c >= 0xFF10 ? 0xFF10 : c >= 0x06F0 ? 0x06F0 : 0x0660));
  });
  const num = (x: unknown): number | undefined => {
    if (typeof x === 'number') return Number.isFinite(x) ? x : undefined;
    if (typeof x === 'string' && /^\d+(\.\d+)?$/.test(fold(x.trim()))) return Number(fold(x.trim()));
    return undefined;
  };
  const n = num(v);
  if (n !== undefined && n > 0) return n < 1e11 ? n * 1000 : n;
  if (typeof v === 'string' && v.trim()) {
    const parsed = Date.parse(fold(v.trim()));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (v && typeof v === 'object') {
    const sec = num((v as any).seconds ?? (v as any)._seconds);
    if (sec !== undefined && sec > 0) return sec * 1000;
  }
  return 0;
};

export async function filterVerifiedPresenceMembers(
  rawDevices: any[],
  selfDeviceId: string
): Promise<DiscoveredRoomDevice[]> {
  const out: DiscoveredRoomDevice[] = [];
  const nowMs = Date.now();
  // Round8: a holder listing one deviceId twice (self or verified)
  // inflated the discovered count and dialed the same peer twice.
  const seenDeviceIds = new Set<string>();
  for (const rawDev of (Array.isArray(rawDevices) ? rawDevices : []).slice(0, PRESENCE_ROOM_MAX_MEMBERS)) {
    if (!rawDev?.deviceId || typeof rawDev.deviceId !== 'string') continue;
    const deviceId = rawDev.deviceId.trim();
    if (!deviceId || deviceId.length > 128 || seenDeviceIds.has(deviceId)) continue;
    const seenMs = parsePresenceLastSeen34(rawDev.lastSeen);
    if (seenMs > 0 && nowMs - seenMs > ROOM_STALE_TIMEOUT_MS && deviceId !== String(selfDeviceId || '').trim()) continue;
    const clean: DiscoveredRoomDevice = {
      deviceId,
      deviceName: String(rawDev.deviceName || 'Companion Device').trim().slice(0, 80),
      permanentPeerId: String(rawDev.permanentPeerId || formatDevicePeerId(deviceId)).trim().slice(0, 160),
      lastSeen: clampPresenceLastSeen(seenMs, nowMs),
      platform: ((): 'android' | 'web' | undefined => { const t = typeof rawDev.platform === 'string' ? rawDev.platform.normalize('NFKC').trim().toLowerCase() : ''; return t === 'android' || t === 'web' ? t : undefined; })() // R42 fullwidth
    };
    if (deviceId === String(selfDeviceId || '').trim()) {
      seenDeviceIds.add(deviceId);
      out.push(clean);
      continue;
    }
    const hasProof =
      proofTs43(rawDev.ts) > 0 && // R43
      typeof rawDev.pub === 'string' && rawDev.pub.trim() &&
      typeof rawDev.sig === 'string' && rawDev.sig.trim();
    if (!hasProof) continue;
    if (!(await verifyPresenceAnnounce(rawDev, clean))) continue;
    seenDeviceIds.add(deviceId);
    out.push(clean);
  }
  return out;
}

type RoomListener = (state: PresenceRoomState) => void;

class PresenceRoomService {
  private status: PresenceRoomStatus = 'idle';
  private roomId: string | null = null;
  private localIdentity: { uid: string; deviceId: string; deviceName: string; platform: 'android' | 'web' } | null = null;

  private roomPeer: PeerLike | null = null;
  private holderConnections: Map<string, DataConnection> = new Map();
  private clientConn: DataConnection | null = null;
  private membersMap: Map<string, DiscoveredRoomDevice> = new Map();
  // R18-9: per-member signed-announce proof, rebroadcast with the
  // member list so joiners can verify each entry themselves instead
  // of trusting whoever holds the room id.
  private memberProofs: Map<string, { ts: number; pub: string; sig: string }> = new Map();
  private selfProof: { ts: number; pub: string; sig: string } | null = null;

  private listeners: Set<RoomListener> = new Set();
  private heartbeatTimer: any = null;
  private announceTimer: any = null;
  private electionTimer: any = null;
  private joinerWatchdogTimer: any = null;
  private holderReconnectTimer: any = null;
  private broadcastTimer: any = null;
  private lastBroadcastAt = 0;
  private holderReconnectGraceMs = HOLDER_RECONNECT_GRACE_MS;
  private consecutiveElectionFailures = 0;
  private startSeq = 0;
  // R20-syncfix (army15 #4/#6)
  private lastMembersAt = 0;
  private joinerLivenessTimer: any = null;
  private joinerLivenessTimeoutMs = JOINER_LIVENESS_TIMEOUT_MS;
  private wakeListenersAttached = false;
  private membersApplySeq = 0;
  private holderAnnounceSeq = 0;
  private latestAnnounceSeqByDevice = new Map<string, number>();

  // Overridable timings for fast deterministic tests
  private failoverJitterMinMs = 2000;
  private failoverJitterMaxMs = 5000;
  private joinerWatchdogMs = 10000;

  public __setFailoverJitterForTests(minMs: number, maxMs: number) {
    this.failoverJitterMinMs = minMs;
    this.failoverJitterMaxMs = maxMs;
  }

  public __setWatchdogForTests(ms: number) {
    this.joinerWatchdogMs = ms;
  }

  public __setHolderReconnectGraceForTests(ms: number) {
    this.holderReconnectGraceMs = ms;
  }

  public __setJoinerLivenessForTests(ms: number) {
    this.joinerLivenessTimeoutMs = ms;
  }

  public getState(): PresenceRoomState {
    return {
      status: this.status,
      roomId: this.roomId,
      devices: this.getDiscoveredDevices()
    };
  }

  public getDiscoveredDevices(): DiscoveredRoomDevice[] {
    const selfId = this.localIdentity?.deviceId;
    const now = Date.now();
    return Array.from(this.membersMap.values())
      .filter((d) => d.deviceId && d.deviceId !== selfId &&
        // R19-44: a far-future lastSeen is a ghost, not fresh.
        !(d.lastSeen > now + PRESENCE_SIGNATURE_MAX_AGE_MS) &&
        !(d.lastSeen > 0 && now - d.lastSeen > ROOM_STALE_TIMEOUT_MS))
      .sort((a, b) => b.lastSeen - a.lastSeen);
  }

  public subscribe(listener: RoomListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    const state = this.getState();
    connectivityEngine.setDiscoveredCount(state.devices.length);
    for (const listener of this.listeners) {
      try {
        listener(state);
      } catch {}
    }
  }

  /**
   * Device-bug fix: explicit discovery scan behind the refresh
   * button. The button used to only refresh host status / probe
   * already-paired peers — it never touched the presence room, so
   * a zombie room (dead holder path, throttled timers, missed
   * announce) stayed invisible no matter how often it was tapped.
   * Hosting: prune + rebroadcast the member list now. Joined:
   * re-announce to the holder now (its broadcast then refreshes
   * every joiner's list). Connecting with no election pending:
   * restart the claim-or-join scan. Signed out / no identity:
   * return the state as-is so the UI can surface why.
   */
  public refresh(): PresenceRoomState {
    if (!this.localIdentity || !this.roomId) {
      return this.getState();
    }
    if (this.status === 'hosting') {
      this.pruneStaleMembers();
      // Force past the broadcast coalescing window: this is a
      // user-triggered scan, the list must go out now.
      this.lastBroadcastAt = 0;
      this.broadcastMembersFromHolder();
      this.notify();
    } else if (this.status === 'joined') {
      void this.sendAnnounceToHolder();
      this.notify();
    } else if (!this.electionTimer) {
      this.scheduleFailoverElection();
    }
    return this.getState();
  }

  /** Re-announce / rebroadcast when the app returns to the
   * foreground or the network comes back — background timer
   * throttling otherwise leaves this device stale-filtered out
   * of the other device's list until the next 20–30 s tick. */
  private attachWakeListeners() {
    if (this.wakeListenersAttached || typeof window === 'undefined') return;
    this.wakeListenersAttached = true;
    window.addEventListener('online', () => this.refresh());
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') this.refresh();
      });
    }
  }

  public async start(options: StartPresenceRoomOptions): Promise<PresenceRoomState> {
    const uid = String(options.uid || '').trim();
    const deviceId = String(options.deviceId || '').trim();
    const deviceName = String(options.deviceName || 'My Device').trim();
    const platform: 'android' | 'web' = options.platform || 'web';

    if (!uid || !deviceId) {
      this.stop(uid ? 'idle' : 'signed_out');
      return this.getState();
    }

    if (
      this.localIdentity &&
      this.localIdentity.uid === uid &&
      this.localIdentity.deviceId === deviceId &&
      (this.status === 'hosting' || this.status === 'joined' || this.status === 'connecting')
    ) {
      if (this.localIdentity.deviceName !== deviceName) {
        this.localIdentity.deviceName = deviceName;
      }
      // Already in the room: a repeated start() (auth re-fire,
      // modal reopen) re-announces/rebroadcasts instead of
      // silently doing nothing while the list looks empty.
      this.attachWakeListeners();
      return this.refresh();
    }

    this.stop('connecting');
    const seq = ++this.startSeq;
    const computedRoomId = await computeRoomId(uid);

    if (seq !== this.startSeq) {
      return this.getState();
    }

    this.localIdentity = { uid, deviceId, deviceName, platform };
    this.roomId = computedRoomId;
    this.status = 'connecting';
    this.attachWakeListeners();
    this.notify();

    await this.claimHolderOrJoin(seq);
    return this.getState();
  }

  private async claimHolderOrJoin(seq: number): Promise<void> {
    if (seq !== this.startSeq || !this.roomId || !this.localIdentity) return;

    this.teardownPeersOnly();

    const holderAttempt = await this.tryOpenAsHolder(this.roomId, seq);
    if (seq !== this.startSeq) return;

    if (holderAttempt === 'opened') {
      this.enterHolderMode();
      return;
    }
    if (holderAttempt === 'unavailable-id') {
      await this.enterJoinerMode(seq);
      return;
    }
    // S7-42: 'failed' (broker error / open timeout) used to fall through
    // with status stuck at 'connecting' forever — start() early-returns
    // while connecting, so discovery stayed dead until restart. Schedule
    // a backed-off re-election instead.
    this.scheduleFailoverElection();
  }

  private tryOpenAsHolder(targetRoomId: string, seq: number): Promise<'opened' | 'unavailable-id' | 'failed'> {
    return new Promise((resolve) => {
      let settled = false;
      const settle = (val: 'opened' | 'unavailable-id' | 'failed', destroyOnFail = false) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        if (destroyOnFail && this.roomPeer === peerInstance) {
          try {
            peerInstance.destroy();
          } catch {}
          this.roomPeer = null;
        }
        resolve(val);
      };

      let peerInstance: PeerLike;
      try {
        peerInstance = new activeRoomPeerCtor(targetRoomId, {
          debug: 0,
          config: {
            iceServers: DEFAULT_ICE_SERVERS,
            sdpSemantics: 'unified-plan'
          }
        });
        this.roomPeer = peerInstance;
      } catch {
        settle('failed', true);
        return;
      }

      const timeout = setTimeout(() => {
        settle('failed', true);
      }, 4000);

      peerInstance.on('open', () => {
        if (seq !== this.startSeq) {
          settle('failed', true);
          return;
        }
        settle('opened', false);
      });

      peerInstance.on('error', (err: any) => {
        const errType = String(err?.type || '');
        if (errType === 'unavailable-id') {
          settle('unavailable-id', true);
          return;
        }
        settle('failed', true);
      });
    });
  }

  private enterHolderMode() {
    if (!this.roomPeer || !this.localIdentity) return;

    this.consecutiveElectionFailures = 0;
    this.status = 'hosting';
    const selfRecord: DiscoveredRoomDevice = {
      deviceId: this.localIdentity.deviceId,
      deviceName: this.localIdentity.deviceName,
      permanentPeerId: formatDevicePeerId(this.localIdentity.deviceId),
      lastSeen: Date.now(),
      platform: this.localIdentity.platform
    };
    this.membersMap.set(selfRecord.deviceId, selfRecord);
    // R18-9: sign our own entry up front so the first broadcast
    // already carries a verifiable proof for joiners.
    void signPresenceAnnounce(selfRecord).then((proof) => {
      if (proof) {
        this.selfProof = proof;
        this.memberProofs.set(selfRecord.deviceId, proof);
        // Device-bug fix: joiners drop member entries without a
        // signed proof, so a broadcast that raced ahead of this
        // signature left the HOLDER invisible to joiners until the
        // next heartbeat. Rebroadcast now that the proof exists.
        if (this.status === 'hosting') {
          this.lastBroadcastAt = 0;
          this.broadcastMembersFromHolder();
        }
      }
    });

    const holderPeer = this.roomPeer;
    const isCurrentHolder = () =>
      this.status === 'hosting' && this.roomPeer === holderPeer;

    holderPeer.on('connection', (conn: DataConnection) => {
      if (isCurrentHolder()) this.setupHolderIncomingConnection(conn);
    });

    holderPeer.on('close', () => {
      if (isCurrentHolder()) {
        this.scheduleFailoverElection();
      }
    });

    // R15-8: the holder used to be a zombie after a relay disconnect:
    // reconnect() silently fails when another device took the room
    // id meanwhile (the 'error' went to the already-settled
    // tryOpenAsHolder handler), status stayed 'hosting', heartbeat
    // broadcast to nobody, and discovery was dead until restart.
    // Fatal broker errors now re-elect (claim-or-join), and a
    // disconnect that does not recover within the grace re-elects.
    holderPeer.on('error', (err: any) => {
      if (!isCurrentHolder()) return;
      const errType = String(err?.type || '');
      if (
        errType === 'unavailable-id' ||
        errType === 'network' ||
        errType === 'socket-error' ||
        errType === 'server-error' ||
        errType === 'socket-closed'
      ) {
        this.scheduleFailoverElection();
      }
    });

    holderPeer.on('open', () => {
      // Reconnect recovered the room id — cancel the grace timer.
      if (this.holderReconnectTimer) {
        clearTimeout(this.holderReconnectTimer);
        this.holderReconnectTimer = null;
      }
    });

    holderPeer.on('disconnected', () => {
      if (!isCurrentHolder()) return;
      if (!holderPeer.destroyed) {
        try {
          holderPeer.reconnect();
        } catch {}
      }
      if (this.holderReconnectTimer) clearTimeout(this.holderReconnectTimer);
      this.holderReconnectTimer = setTimeout(() => {
        this.holderReconnectTimer = null;
        if (!isCurrentHolder()) return;
        const p: any = holderPeer;
        if (p.destroyed || p.disconnected || !p.open) {
          this.scheduleFailoverElection();
        }
      }, this.holderReconnectGraceMs);
    });

    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => {
      this.pruneStaleMembers();
      this.broadcastMembersFromHolder();
    }, ROOM_HEARTBEAT_INTERVAL_MS);

    this.notify();
  }

  private setupHolderIncomingConnection(conn: DataConnection) {
    let connDeviceId: string | null = null;
    // R20-syncfix (army15 #6): an announce whose verify await outlives
    // its connection registered a ghost member; two announces for one
    // device resolving out of order let the older close the newer
    // live connection. Track closure + per-device arrival sequence.
    let connClosed = false;

    conn.on('data', async (msg: any) => {
      if (!isValidPresenceMessage(msg)) {
        return;
      }
      if (msg.type === 'announce') {
        const dev = msg.device as DiscoveredRoomDevice;
        const announceSeq = ++this.holderAnnounceSeq;
        const announcedId = String(dev?.deviceId || '').trim();
        if (announcedId) this.latestAnnounceSeqByDevice.set(announcedId, announceSeq);
        // Reject impersonation attempts: an announce for a device whose key
        // is already pinned must carry a valid signature under that key.
        if (!(await verifyPresenceAnnounce(msg, dev))) {
          return;
        }
        if (connClosed || !(conn as any).open) return;
        if (announcedId && this.latestAnnounceSeqByDevice.get(announcedId) !== announceSeq) return;
        const cleanDev: DiscoveredRoomDevice = {
          deviceId: String(dev.deviceId).trim(),
          deviceName: String(dev.deviceName || 'Companion Device').trim().slice(0, 80),
          permanentPeerId: String(dev.permanentPeerId || formatDevicePeerId(dev.deviceId)).trim().slice(0, 160),
          lastSeen: Date.now(),
          platform: ((): 'android' | 'web' | undefined => { const t = typeof dev.platform === 'string' ? dev.platform.normalize('NFKC').trim().toLowerCase() : ''; return t === 'android' || t === 'web' ? t : undefined; })() // R42
        };
        if (!cleanDev.deviceId || cleanDev.deviceId.length > 128) return;
        // R15-31: cap ghost members — a NEW deviceId beyond the cap
        // is rejected; known members always refresh. Prune first so
        // stale ghosts do not block a real device.
        if (!this.membersMap.has(cleanDev.deviceId)) {
          this.pruneStaleMembers();
          if (this.membersMap.size >= PRESENCE_ROOM_MAX_MEMBERS) return;
        }
        // R18-9: keep the announce proof for rebroadcast.
        if (proofTs43(msg.ts) > 0 && proofText43(msg.pub) && proofText43(msg.sig)) { // R43
          this.memberProofs.set(cleanDev.deviceId, { ts: proofTs43(msg.ts), pub: proofText43(msg.pub), sig: proofText43(msg.sig) });
        } else {
          this.memberProofs.delete(cleanDev.deviceId);
        }
        connDeviceId = cleanDev.deviceId;
        const previousConn = this.holderConnections.get(connDeviceId);
        if (previousConn && previousConn !== conn) {
          try { previousConn.close(); } catch {}
        }
        this.holderConnections.set(connDeviceId, conn);
        this.membersMap.set(cleanDev.deviceId, cleanDev);
        this.broadcastMembersFromHolder();
        this.notify();
      } else if (msg.type === 'ping') {
        try {
          conn.send({ type: 'pong', timestamp: Date.now() });
        } catch {}
      }
    });

    conn.on('close', () => {
      connClosed = true;
      if (connDeviceId) {
        // S8-113: identity guard — a stale connection closing must not
        // evict the live connection/member registered under this id.
        if (this.holderConnections.get(connDeviceId) !== conn) return;
        this.holderConnections.delete(connDeviceId);
        if (connDeviceId !== this.localIdentity?.deviceId) {
          this.membersMap.delete(connDeviceId);
          this.broadcastMembersFromHolder();
          this.notify();
        }
      }
    });
  }

  private broadcastMembersFromHolder() {
    if (!this.localIdentity || this.status !== 'hosting') return;
    // R15-31: coalesce — at most one full-list broadcast per
    // interval, with a trailing send so the last change still lands.
    const now = Date.now();
    const sinceLast = now - this.lastBroadcastAt;
    if (sinceLast < PRESENCE_BROADCAST_MIN_INTERVAL_MS) {
      if (!this.broadcastTimer) {
        this.broadcastTimer = setTimeout(() => {
          this.broadcastTimer = null;
          this.broadcastMembersFromHolder();
        }, PRESENCE_BROADCAST_MIN_INTERVAL_MS - sinceLast);
      }
      return;
    }
    this.lastBroadcastAt = now;
    const selfRecord: DiscoveredRoomDevice = {
      deviceId: this.localIdentity.deviceId,
      deviceName: this.localIdentity.deviceName,
      permanentPeerId: formatDevicePeerId(this.localIdentity.deviceId),
      lastSeen: Date.now(),
      platform: this.localIdentity.platform
    };
    this.membersMap.set(selfRecord.deviceId, selfRecord);

    // R18-9: attach each member's signed-announce proof. Entries
    // without a proof (legacy unsigned announce) are still listed
    // for old joiners, but new joiners drop them (see
    // filterVerifiedPresenceMembers) — a fake holder can no longer
    // invent a member list.
    if (!this.selfProof || Date.now() - this.selfProof.ts > 60_000) {
      const proofWasMissingOrStale =
        !this.selfProof || Date.now() - this.selfProof.ts > 90_000;
      void signPresenceAnnounce(selfRecord).then((proof) => {
        if (!proof) return;
        this.selfProof = proof;
        this.memberProofs.set(selfRecord.deviceId, proof);
        // The payload just sent carried a missing/near-stale proof
        // (joiners drop those entries) — send the fresh one now
        // instead of leaving the holder invisible for a heartbeat.
        if (proofWasMissingOrStale && this.status === 'hosting') {
          this.lastBroadcastAt = 0;
          this.broadcastMembersFromHolder();
        }
      });
    }
    if (this.selfProof) this.memberProofs.set(selfRecord.deviceId, this.selfProof);
    const payload = {
      type: 'members',
      devices: Array.from(this.membersMap.values()).map((dev) => {
        const proof = this.memberProofs.get(dev.deviceId);
        return proof ? { ...dev, ts: proof.ts, pub: proof.pub, sig: proof.sig } : dev;
      })
    };
    for (const [devId, conn] of this.holderConnections.entries()) {
      if (!conn || !(conn as any).open) {
        if (this.holderConnections.get(devId) === conn) this.holderConnections.delete(devId);
        continue;
      }
      try {
        conn.send(payload);
      } catch {}
    }
  }

  private pruneStaleMembers() {
    const now = Date.now();
    let changed = false;
    for (const [devId, dev] of this.membersMap.entries()) {
      if (devId === this.localIdentity?.deviceId) continue;
      // R19-44: prune far-future ghosts too — they never age out.
      if (dev.lastSeen > now + PRESENCE_SIGNATURE_MAX_AGE_MS || now - dev.lastSeen > ROOM_STALE_TIMEOUT_MS) {
        this.membersMap.delete(devId);
        this.memberProofs.delete(devId);
        this.holderConnections.delete(devId);
        changed = true;
      }
    }
    if (changed) {
      this.notify();
    }
  }

  private async enterJoinerMode(seq: number): Promise<void> {
    if (seq !== this.startSeq || !this.roomId || !this.localIdentity) return;

    try {
      const joinerPeer = new activeRoomPeerCtor(undefined, {
        debug: 0,
        config: {
          iceServers: DEFAULT_ICE_SERVERS,
          sdpSemantics: 'unified-plan'
        }
      });
      this.roomPeer = joinerPeer;

      // S7-42: joiner watchdog — if the anonymous peer never opens or the
      // holder connection never completes, re-elect instead of hanging in
      // 'connecting' (start() early-returns while connecting).
      if (this.joinerWatchdogTimer) clearTimeout(this.joinerWatchdogTimer);
      this.joinerWatchdogTimer = setTimeout(() => {
        this.joinerWatchdogTimer = null;
        if (seq === this.startSeq && this.localIdentity && this.status === 'connecting') {
          this.scheduleFailoverElection();
        }
      }, this.joinerWatchdogMs);

      joinerPeer.on('open', () => {
        if (seq !== this.startSeq || !this.roomId) return;
        const conn = joinerPeer.connect(this.roomId, { reliable: true });
        this.clientConn = conn;

        conn.on('open', () => {
          if (seq !== this.startSeq) return;
          if (this.joinerWatchdogTimer) {
            clearTimeout(this.joinerWatchdogTimer);
            this.joinerWatchdogTimer = null;
          }
          this.consecutiveElectionFailures = 0;
          this.status = 'joined';
          // R20-syncfix (army15 #4): liveness watchdog for the joined
          // state — a dead-but-open holder path fires no close/error,
          // so without this discovery stayed 'joined' over a corpse
          // until restart. Holder broadcasts >= every heartbeat.
          this.lastMembersAt = Date.now();
          if (this.joinerLivenessTimer) clearInterval(this.joinerLivenessTimer);
          const checkEveryMs = Math.max(250, Math.min(15000, Math.floor(this.joinerLivenessTimeoutMs / 3)));
          this.joinerLivenessTimer = setInterval(() => {
            if (seq !== this.startSeq || this.status !== 'joined') return;
            if (Date.now() - this.lastMembersAt > this.joinerLivenessTimeoutMs) {
              this.scheduleFailoverElection();
            }
          }, checkEveryMs);
          this.sendAnnounceToHolder();
          this.notify();
        });

        conn.on('data', (msg: any) => {
          if (!isValidPresenceMessage(msg)) {
            return;
          }
          if (msg.type === 'members' && Array.isArray(msg.devices)) {
            this.lastMembersAt = Date.now();
            // R20-syncfix (army15 #6): apply in arrival order — a slow
            // verification of an older list must not overwrite a newer.
            const applySeq = ++this.membersApplySeq;
            // R18-9: NEVER trust the holder's list as-is — whoever
            // claimed the room id first could invent members (and
            // harvest a pairing PIN by visual confusion). Each
            // entry must carry that device's own signed announce
            // proof, verified (and key-pinned) here.
            const devicesSnapshot = msg.devices;
            void filterVerifiedPresenceMembers(
              devicesSnapshot,
              this.localIdentity?.deviceId || ''
            ).then((verified) => {
              if (seq !== this.startSeq || !this.localIdentity) return;
              if (applySeq !== this.membersApplySeq) return;
              const nextMap = new Map<string, DiscoveredRoomDevice>();
              for (const dev of verified) nextMap.set(dev.deviceId, dev);
              this.membersMap = nextMap;
              this.notify();
            });
          }
        });

        conn.on('close', () => {
          if (seq === this.startSeq && this.localIdentity) {
            this.scheduleFailoverElection();
          }
        });

        conn.on('error', () => {
          if (seq === this.startSeq && this.localIdentity) {
            this.scheduleFailoverElection();
          }
        });
      });

      joinerPeer.on('error', (err: any) => {
        const errType = String(err?.type || '');
        // S7-42: any joiner error before 'joined' (network, socket, ...)
        // re-elects; after joining only peer-unavailable does (conn
        // close/error handlers cover the rest).
        if (seq === this.startSeq && (errType === 'peer-unavailable' || this.status === 'connecting')) {
          this.scheduleFailoverElection();
        }
      });

      if (this.announceTimer) clearInterval(this.announceTimer);
      this.announceTimer = setInterval(() => {
        this.sendAnnounceToHolder();
      }, ROOM_ANNOUNCE_INTERVAL_MS);
    } catch {
      this.scheduleFailoverElection();
    }
  }

  private async sendAnnounceToHolder() {
    if (!this.clientConn || !(this.clientConn as any).open || !this.localIdentity) return;
    const device = {
      deviceId: this.localIdentity.deviceId,
      deviceName: this.localIdentity.deviceName,
      permanentPeerId: formatDevicePeerId(this.localIdentity.deviceId),
      lastSeen: Date.now(),
      platform: this.localIdentity.platform
    };
    // Sign the announce with this device's persistent key (unsigned when
    // WebCrypto is unavailable — the holder accepts unsigned announces only
    // while no key is pinned for this deviceId).
    const signature = await signPresenceAnnounce(device);
    try {
      this.clientConn.send({
        type: 'announce',
        device,
        ...(signature ? { ts: signature.ts, pub: signature.pub, sig: signature.sig } : {})
      });
    } catch {}
  }

  public scheduleFailoverElection() {
    if (!this.localIdentity || !this.roomId || this.electionTimer) return;
    // S8-113: a joiner never pruned its member list — ghosts survived
    // failover. Drop stale members before re-electing.
    this.pruneStaleMembers();
    const seq = this.startSeq;
    const min = this.failoverJitterMinMs;
    const max = Math.max(min, this.failoverJitterMaxMs);
    const jitter = min + Math.floor(Math.random() * (max - min + 1));
    // S7-42: exponential backoff across consecutive failed elections
    // (capped), reset once hosting/joined. First retry keeps the plain
    // jitter so normal holder failover stays fast.
    const backoffFactor = Math.pow(2, Math.min(this.consecutiveElectionFailures, 4));
    const delay = Math.min(jitter * backoffFactor, 60000);
    this.consecutiveElectionFailures += 1;

    this.status = 'connecting';
    this.notify();

    this.electionTimer = setTimeout(() => {
      this.electionTimer = null;
      if (seq === this.startSeq && this.localIdentity && this.roomId) {
        void this.claimHolderOrJoin(seq);
      }
    }, delay);
  }

  private teardownPeersOnly() {
    if (this.joinerWatchdogTimer) {
      clearTimeout(this.joinerWatchdogTimer);
      this.joinerWatchdogTimer = null;
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.announceTimer) {
      clearInterval(this.announceTimer);
      this.announceTimer = null;
    }
    if (this.holderReconnectTimer) {
      clearTimeout(this.holderReconnectTimer);
      this.holderReconnectTimer = null;
    }
    if (this.broadcastTimer) {
      clearTimeout(this.broadcastTimer);
      this.broadcastTimer = null;
    }
    if (this.joinerLivenessTimer) {
      clearInterval(this.joinerLivenessTimer);
      this.joinerLivenessTimer = null;
    }
    for (const [, conn] of this.holderConnections) {
      try {
        conn.close();
      } catch {}
    }
    this.holderConnections.clear();
    if (this.clientConn) {
      try {
        this.clientConn.close();
      } catch {}
      this.clientConn = null;
    }
    if (this.roomPeer) {
      try {
        this.roomPeer.destroy();
      } catch {}
      this.roomPeer = null;
    }
  }

  public stop(nextStatus: PresenceRoomStatus = 'idle') {
    this.startSeq++;
    if (this.electionTimer) {
      clearTimeout(this.electionTimer);
      this.electionTimer = null;
    }
    this.teardownPeersOnly();
    this.membersMap.clear();
    this.memberProofs.clear();
    this.selfProof = null;
    this.localIdentity = null;
    this.roomId = null;
    this.status = nextStatus;
    this.notify();
  }
}

export const presenceRoom = new PresenceRoomService();

export function __setPresencePeerConstructorForTests(ctor: PeerConstructor | null) {
  activeRoomPeerCtor = ctor || (DefaultPeerCtor as unknown as PeerConstructor);
}

export function __resetPresenceRoomForTests() {
  presenceRoom.stop('idle');
  presenceRoom.__setFailoverJitterForTests(2000, 5000);
  presenceRoom.__setWatchdogForTests(10000);
  presenceRoom.__setHolderReconnectGraceForTests(10000);
  presenceRoom.__setJoinerLivenessForTests(75000);
  __resetPresenceSigningForTests();
}
