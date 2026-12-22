/**
 * Integration config sync (2026-12-20, Abdo: «الـ API بتاع جوجل وزوم وكل
 * حاجة تخش جوا المزامنة»).
 *
 * What travels in the P2P TeacherSettingsRecord: the NON-SECRET config /
 * connection state of Google Calendar, Zoom and Grain — account email,
 * chosen calendar, timezone, plan/host display, masked ids, enabled flag,
 * and disconnect tombstones — so a second paired device shows the same
 * integration state and a disconnect on one device propagates instead of
 * the forgotten device silently keeping on acting.
 *
 * What NEVER travels here: credentials. Zoom/Grain secrets live only in
 * the Android Keystore bridge / server vault (no getter exists), and the
 * Google Calendar OAuth token is in-memory-only by design (no refresh
 * token exists in the app to sync). Credential transfer between devices
 * is a separate, explicit step — this record persists and replays, so a
 * secret must never be written into it. sanitizeIntegrationSyncState is
 * a strict whitelist and drops anything secret-shaped.
 */
import type { IntegrationSyncState } from '../types';

export const INTEGRATION_SYNC_CHANGED_EVENT = 'gluck-integration-sync-changed';

const SNAPSHOT_KEY = 'glueck_integration_sync_state_v1';
const CALENDAR_META_KEY = 'glueck_google_calendar_connection_meta_v1';
const ZOOM_META_KEY = 'glueck_zoom_ui_meta_v1';
const GRAIN_META_KEY = 'glueck_grain_integration_meta_v1';

type IntegrationKey = 'googleCalendar' | 'zoom' | 'grain';
const KEYS: IntegrationKey[] = ['googleCalendar', 'zoom', 'grain'];

function ls(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

function safeGetItem(key: string): string | null {
  // Startup-crash guard (2026-12-20): collectIntegrationSyncState runs
  // inside AppContext's teacherSettingsRecord useMemo, i.e. during
  // render. A throwing localStorage.getItem (restricted WebView /
  // storage access denied) there took the whole app to the
  // ErrorBoundary on launch. Every read here is best-effort.
  try {
    return ls()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function readJson(key: string): Record<string, any> | null {
  try {
    const raw = safeGetItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    // Round14: an array meta read as an all-undefined object and
    // collect stamped/synced an empty entry over the known identity.
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): boolean {
  const store = ls();
  if (!store) return false;
  try {
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    // quota — sync state is best-effort, never break the caller
    return false;
  }
}

// In-memory copy of the last collected snapshot. His localStorage is
// essentially full (~5 MB), so the snapshot write routinely fails on
// quota; without this fallback every collect re-stamped updatedAt=now
// (settings record changed on every render memo) and every meta save
// re-dispatched the change event (timestamp+revision bump + rerender)
// even when nothing changed. The memory copy keeps timestamps stable
// and the dispatch change-gate honest for the session; the persisted
// copy is still written whenever it fits.
let memorySnapshot: IntegrationSyncState | null = null;

function storedSnapshot(): IntegrationSyncState | undefined {
  const stored = sanitizeIntegrationSyncState(readJson(SNAPSHOT_KEY));
  // LWW-merge: a quota-failed write leaves the stored copy older than
  // the memory copy; the newer entry per integration wins either way.
  return mergeIntegrationSyncState(stored, memorySnapshot ?? undefined);
}

const str = (v: unknown, max = 320): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined;
// R23R16: string 'true'/'false' flags (legacy meta spellings)
// sanitized to unknown — a connected peer read as sparse and a
// tombstoned disconnect lost its connected:false.
const bool = (v: unknown): boolean | undefined => {
  if (typeof v === 'boolean') return v;
  if (v === 1) return true;
  if (v === 0) return false;
  // R39 parity with grain/zoom loaders (R38): 'نعم'/١/fullwidth
  // connected read unknown and a 'لا' disconnect tombstone vanished,
  // resurrecting the cleared identity on the peer.
  const t = typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase() : '';
  if (['true','yes','on','y','1','١','نعم','أيوه','ايوه'].includes(t)) return true;
  if (['false','no','off','n','0','٠','لا'].includes(t)) return false;
  return undefined;
};
// R23R16: an invalid synced timezone rode into Zoom/Calendar
// verbatim (every meeting create then fails) — same Intl gate the
// profile Zoom timezone got in R15.
const timeZone = (v: unknown): string | undefined => {
  const tz = str(v, 80);
  if (!tz) return undefined;
  // R23R17: canonicalize case ('europe/berlin' -> 'Europe/Berlin').
  try { return new Intl.DateTimeFormat('en-US', { timeZone: tz })
    .resolvedOptions().timeZone; }
  catch { return undefined; }
};
const planTypeOf = (v: unknown): 'basic' | 'licensed' | undefined => {
  const t = typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase() : '';
  if (t === 'basic' || t === 'أساسي' || t === 'اساسي') return 'basic';
  if (t === 'licensed' || t === 'مرخص') return 'licensed';
  return undefined;
};
const num = (v: unknown): number | undefined => {
  // Round30: stamp shapes R28/R29 accept elsewhere (numeric-string,
  // seconds-epoch, Firestore, Arabic digits) — exact-number-only
  // dropped the whole entry, disconnect tombstone included.
  const fold = (s: string) => s.replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (d) => {
    const c = d.charCodeAt(0);
    return String(c - (c >= 0xFF10 ? 0xFF10 : c >= 0x06F0 ? 0x06F0 : 0x0660));
  });
  const asNum = (x: unknown): number | null => {
    if (typeof x === 'number') return Number.isFinite(x) ? x : null;
    if (typeof x === 'string' && /^\d+(\.\d+)?$/.test(fold(x.trim()))) return Number(fold(x.trim()));
    return null;
  };
  let raw = asNum(v);
  // R39: ISO-string updatedAt/disconnectedAt dropped the whole entry,
  // disconnect tombstone included (other stamp readers accept ISO).
  if (raw === null && typeof v === 'string' && v.trim()) {
    const t = Date.parse(fold(v.trim()));
    if (Number.isFinite(t)) raw = t;
  }
  if (raw === null && v && typeof v === 'object') {
    const rec = v as Record<string, unknown>;
    const seconds = asNum(rec.seconds) ?? asNum(rec._seconds);
    if (seconds !== null && seconds > 0) {
      const nanos = asNum(rec.nanoseconds) ?? asNum(rec._nanoseconds) ?? 0;
      raw = seconds * 1000 + nanos / 1e6;
    }
  }
  if (raw === null || raw <= 0) return undefined;
  const vMs = raw >= 1e9 && raw <= 4.2e9 ? Math.round(raw * 1000) : Math.round(raw);
  // Review23 round3: a far-future updatedAt/disconnectedAt won
  // per-integration LWW forever — a real disconnect stamped `now`
  // could never land over it. Clamp to the clock-skew allowance.
  return Math.min(vMs, Date.now() + 5 * 60 * 1000);
};
/** Masked identifiers only — an unmasked value is dropped, never synced.
 * Review23 round3: "contains a bullet" accepted a FULL secret with one
 * bullet appended. Only the real producer shapes survive (Zoom bridge/
 * server: `abc••••••••wxyz` or `••••••`; Grain: `grain_pat_••••••••wxyz`
 * or `grain_pat_••••`) — at most 3 chars before and 4 after the mask. */
const MASKED_SHAPE = /^(?:[A-Za-z0-9_-]{0,3}•{4,}[A-Za-z0-9_-]{0,4}|grain_pat_•{4,}[A-Za-z0-9_-]{0,4})$/;
const masked = (v: unknown): string | undefined => {
  const s = str(v, 160);
  return s && MASKED_SHAPE.test(s) ? s : undefined;
};

/**
 * Team6 2026-12-21: a synced vercelDomain becomes this device's
 * homework-API origin (getHomeworkApiUrl), and requests to it carry
 * the teacher's Firebase ID token. Accepting any https origin from a
 * peer let a compromised paired device redirect that token to an
 * attacker server — an escalation beyond the data sync pairing
 * already grants. Review23 round2: *.vercel.app is NOT a trust
 * boundary — anyone can deploy evil.vercel.app and collect the
 * token. Only this app's own project origin travels; a custom
 * domain set locally on one device simply stays local (safe
 * degradation). Origin only: no path/query/credentials survive.
 */
const SYNCED_VERCEL_HOST = 'gluck-froh-und-n-br5l.vercel.app';
const vercelDomainOf = (v: unknown): string | undefined => {
  const s = str(v);
  if (!s) return undefined;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:') return undefined;
    const host = u.hostname.toLowerCase();
    if (host !== SYNCED_VERCEL_HOST) return undefined;
    return u.origin;
  } catch {
    return undefined;
  }
};

/** Strict whitelist sanitizer — the only shape allowed into the delta. */
export function sanitizeIntegrationSyncState(raw: unknown): IntegrationSyncState | undefined {
  try {
    return sanitizeIntegrationSyncStateInner(raw);
  } catch {
    return undefined;
  }
}

function sanitizeIntegrationSyncStateInner(raw: unknown): IntegrationSyncState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const src = raw as Record<string, any>;
  const out: IntegrationSyncState = {};

  // Team39 2026-12-21: connected:false WITHOUT a disconnect tombstone
  // means "this device never connected" (default meta saved by a probe /
  // timezone / enabled toggle), not a deliberate disconnect. Treating it
  // as a real disconnect let a never-connected PC un-connect the phone
  // in LWW. Only a tombstoned false is a disconnect; bare false (and the
  // matching hasCredentials/hasToken false) sanitizes to unknown.
  const conn = (v: any) => (bool(v.connected) === false && !num(v.disconnectedAt) ? undefined : bool(v.connected));
  const cred = (v: any, key: string) =>
    bool(v.connected) === false && !num(v.disconnectedAt) ? undefined : bool(v[key]);

  const g = src.googleCalendar;
  if (g && typeof g === 'object' && num(g.updatedAt)) {
    out.googleCalendar = {
      accountEmail: str(g.accountEmail),
      calendarId: str(g.calendarId),
      calendarSummary: str(g.calendarSummary),
      calendarTimeZone: timeZone(g.calendarTimeZone),
      connected: conn(g),
      autoCloudSyncEnabled: bool(g.autoCloudSyncEnabled),
      vercelDomain: vercelDomainOf(g.vercelDomain),
      disconnectedAt: num(g.disconnectedAt),
      updatedAt: num(g.updatedAt)!
    };
  }
  const z = src.zoom;
  if (z && typeof z === 'object' && num(z.updatedAt)) {
    out.zoom = {
      defaultTimezone: timeZone(z.defaultTimezone),
      connected: conn(z),
      hasCredentials: cred(z, 'hasCredentials'),
      maskedAccountId: masked(z.maskedAccountId),
      maskedClientId: masked(z.maskedClientId),
      planType: planTypeOf(z.planType), // R23R16 'Licensed' dropped
      hostEmail: str(z.hostEmail),
      disconnectedAt: num(z.disconnectedAt),
      updatedAt: num(z.updatedAt)!
    };
  }
  const gr = src.grain;
  if (gr && typeof gr === 'object' && num(gr.updatedAt)) {
    out.grain = {
      enabled: bool(gr.enabled),
      connected: conn(gr),
      hasToken: cred(gr, 'hasToken'),
      maskedToken: masked(gr.maskedToken),
      tokenScope: str(gr.tokenScope, 120),
      grainUserId: str(gr.grainUserId, 160),
      tokenName: str(gr.tokenName, 160),
      disconnectedAt: num(gr.disconnectedAt),
      updatedAt: num(gr.updatedAt)!
    };
  }
  // Round2-D: a tombstone entry that still carries identity (stale /
  // hand-crafted peer record) kept that identity through sanitize and
  // merge — the disconnect producers clear it locally, so a synced
  // tombstone must arrive cleared too, or the next collect resurrects
  // the account/host/token identity back to the peer.
  for (const k of KEYS) {
    const entry: any = out[k];
    if (entry && entry.connected === false && entry.disconnectedAt) {
      for (const key of IDENTITY_KEYS[k]) entry[key] = undefined;
      if (k === 'zoom') entry.hasCredentials = false;
      if (k === 'grain') entry.hasToken = false;
    }
  }
  return KEYS.some((k) => out[k]) ? out : undefined;
}

/** Identity fields a disconnect tombstone must clear, per integration.
 * Everything else (timezone, enabled, auto-sync, vercel domain) is a
 * plain preference and survives a disconnect. */
const IDENTITY_KEYS: Record<IntegrationKey, string[]> = {
  googleCalendar: ['accountEmail', 'calendarId', 'calendarSummary', 'calendarTimeZone'],
  zoom: ['maskedAccountId', 'maskedClientId', 'planType', 'hostEmail'],
  grain: ['maskedToken', 'tokenScope', 'grainUserId', 'tokenName']
};

/**
 * Per-integration last-writer-wins by updatedAt, field-wise for fields
 * the winner does not carry. Team39 2026-12-21: whole-entry LWW let a
 * sparse newer entry (auto-sync toggle / vercel domain saved on a
 * device with no calendar meta, timezone change on an unconnected
 * device) wipe the peer's account/calendar/connected state. Undefined
 * winner fields now fall back to the loser — except identity fields
 * under a disconnect tombstone, which the disconnect producers clear
 * locally and which must not resurrect from the loser.
 */
export function mergeIntegrationSyncState(
  local: IntegrationSyncState | undefined,
  incoming: IntegrationSyncState | undefined
): IntegrationSyncState | undefined {
  const a = sanitizeIntegrationSyncState(local);
  const b = sanitizeIntegrationSyncState(incoming);
  if (!a) return b;
  if (!b) return a;
  const out: IntegrationSyncState = {};
  for (const k of KEYS) {
    const lv: any = a[k];
    const iv: any = b[k];
    if (!lv || !iv) {
      if (lv || iv) out[k] = (lv || iv) as any;
      continue;
    }
    const winner = iv.updatedAt > lv.updatedAt ? iv : lv;
    const loser = winner === iv ? lv : iv;
    const merged: any = { ...loser };
    for (const [key, value] of Object.entries(winner)) {
      if (value !== undefined) merged[key] = value;
    }
    merged.updatedAt = winner.updatedAt;
    // A tombstone belongs to the winner only: reconnecting (winner
    // connected) must not keep the loser's old disconnectedAt, and a
    // sparse winner (connected unknown) keeps the loser's tombstone.
    merged.disconnectedAt =
      winner.disconnectedAt ?? (winner.connected === undefined ? loser.disconnectedAt : undefined);
    if (merged.connected === true) merged.disconnectedAt = undefined;
    // Round2-D: reconnecting (winner connected, sparse) must not
    // inherit identity from across the loser's disconnect tombstone —
    // that identity was deliberately cleared and may belong to a
    // different account than the reconnect.
    if (winner.connected === true && loser.connected === false && loser.disconnectedAt) {
      for (const key of IDENTITY_KEYS[k]) {
        if (winner[key] === undefined) merged[key] = undefined;
      }
      if (k === 'zoom' && winner.hasCredentials === undefined) merged.hasCredentials = undefined;
      if (k === 'grain' && winner.hasToken === undefined) merged.hasToken = undefined;
    }
    if (winner.connected === false && winner.disconnectedAt) {
      for (const key of IDENTITY_KEYS[k]) {
        if (winner[key] === undefined) merged[key] = undefined;
      }
      if (k === 'zoom') merged.hasCredentials = false;
      if (k === 'grain') merged.hasToken = false;
    }
    out[k] = merged;
  }
  return out;
}

function currentMetaState(): Record<IntegrationKey, Record<string, any> | null> {
  const cal = readJson(CALENDAR_META_KEY);
  const zoom = readJson(ZOOM_META_KEY);
  const grain = readJson(GRAIN_META_KEY);
  const autoSyncRaw = safeGetItem('gluck_google_auto_sync_enabled');
  const vercelDomain = str(safeGetItem('gluck_vercel_public_domain') ?? undefined);
  return {
    googleCalendar: cal || autoSyncRaw !== null && autoSyncRaw !== undefined || vercelDomain
      ? {
          accountEmail: str(cal?.accountEmail),
          calendarId: str(cal?.calendarId),
          calendarSummary: str(cal?.calendarSummary),
          calendarTimeZone: timeZone(cal?.calendarTimeZone),
          connected: ['connected', 'needs_verification'].includes(
              String(cal?.status || '').trim().toLowerCase())
            ? true
            : String(cal?.status || '').trim().toLowerCase() === 'disconnected'
              ? false
              : undefined,
          autoCloudSyncEnabled: autoSyncRaw === null || autoSyncRaw === undefined ? undefined : bool(autoSyncRaw), // R44 '١'/' True '
          vercelDomain: vercelDomainOf(vercelDomain)
        }
      : null,
    zoom: zoom
      ? {
          defaultTimezone: timeZone(zoom.defaultTimezone),
          connected: bool(zoom.connected),
          hasCredentials: bool(zoom.hasCredentials),
          maskedAccountId: masked(zoom.maskedAccountId),
          maskedClientId: masked(zoom.maskedClientId),
          planType: planTypeOf(zoom.planType),
          hostEmail: str(zoom.hostEmail)
        }
      : null,
    grain: grain
      ? {
          // Round14: 'false'/0 spellings read as enabled.
      enabled: bool(grain.enabled) !== false, // R44 enabled 'لا'/'٠' read enabled
          connected: bool(grain.connected),
          hasToken: bool(grain.hasToken),
          maskedToken: masked(grain.maskedToken),
          tokenScope: str(grain.tokenScope, 120),
          grainUserId: str(grain.grainUserId, 160),
          tokenName: str(grain.tokenName, 160)
        }
      : null
  };
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Collect the local integration state for the settings record. A stored
 * snapshot carries each integration's updatedAt/disconnectedAt: unchanged
 * meta keeps its old timestamp (no re-sync ping-pong), changed meta bumps
 * it, and a connected→disconnected flip stamps the tombstone.
 */
export function collectIntegrationSyncState(now: number = Date.now()): IntegrationSyncState | undefined {
  try {
    return collectIntegrationSyncStateInner(now);
  } catch {
    // Render-path caller (teacherSettingsRecord memo): never throw
    // into startup. The last known snapshot is still syncable.
    return memorySnapshot ?? undefined;
  }
}

function collectIntegrationSyncStateInner(now: number): IntegrationSyncState | undefined {
  // Round14: NaN/Infinity collect clock stamped updatedAt that
  // sanitize dropped, losing the whole entry from the snapshot.
  if (!Number.isFinite(now) || now <= 0) now = Date.now();
  const snapshot = storedSnapshot() || {};
  const current = currentMetaState();
  const out: IntegrationSyncState = {};
  let snapshotChanged = false;

  for (const k of KEYS) {
    let meta = current[k];
    const prev: any = snapshot[k];
    // Bare connected:false with no tombstone history sanitizes to
    // unknown (see sanitize); normalize meta the same way or the
    // prev-vs-meta comparison differs on every collect and updatedAt
    // re-stamps forever on a never-connected device.
    if (meta && meta.connected === false && prev?.connected !== true && !prev?.disconnectedAt) {
      meta = { ...meta, connected: undefined, hasCredentials: undefined, hasToken: undefined };
    }
    if (!meta) {
      if (prev) out[k] = prev;
      continue;
    }
    const { updatedAt: _u, disconnectedAt: prevDisc, ...prevMeta } = prev || {};
    if (prev && sameJson(prevMeta, meta)) {
      out[k] = prev;
      continue;
    }
    const wasConnected = prev?.connected === true;
    const entry: any = {
      ...meta,
      updatedAt: now,
      disconnectedAt: meta.connected === false && wasConnected ? now : meta.connected ? undefined : prevDisc
    };
    out[k] = entry;
    snapshotChanged = true;
  }
  const clean = sanitizeIntegrationSyncState(out);
  if (clean) memorySnapshot = clean;
  if (snapshotChanged && clean) writeJson(SNAPSHOT_KEY, clean);
  return clean;
}

/**
 * Apply a peer's integration state to this device's local meta stores.
 * Only strictly-newer entries land; a disconnect tombstone clears the
 * local connected flag so stale meta cannot resurrect it. Returns the
 * keys actually applied. Never dispatches the change event (the sender
 * already bumped; re-bumping here would ping-pong the record).
 */
export function applyIntegrationSyncState(incomingRaw: unknown): IntegrationKey[] {
  try {
    return applyIntegrationSyncStateInner(incomingRaw);
  } catch {
    return [];
  }
}

function applyIntegrationSyncStateInner(incomingRaw: unknown): IntegrationKey[] {
  const incoming = sanitizeIntegrationSyncState(incomingRaw);
  if (!incoming) return [];
  const local = collectIntegrationSyncState();
  const applied: IntegrationKey[] = [];
  const merged: IntegrationSyncState = { ...(local || {}) };

  for (const k of KEYS) {
    const inc: any = incoming[k];
    if (!inc) continue;
    const loc: any = local?.[k];
    // Exact-timestamp tie: a disconnect tombstone over a connected
    // local entry still lands (future timestamps clamp to now in
    // sanitize, so a peer tombstone and the local collect stamp can
    // share a millisecond; dropping it kept the device connected).
    const tombstoneWinsTie =
      inc.connected === false && inc.disconnectedAt && loc?.connected === true;
    if (loc && (inc.updatedAt < loc.updatedAt || (inc.updatedAt === loc.updatedAt && !tombstoneWinsTie))) continue;
    // Snapshot the field-merged entry, not the raw incoming one: a
    // sparse incoming entry stored verbatim made the next collect see
    // full local meta vs sparse prev, re-stamp updatedAt=now and
    // ping-pong the record back to the peer.
    const mergedEntry = mergeIntegrationSyncState(
      loc ? ({ [k]: loc } as IntegrationSyncState) : undefined,
      { [k]: inc } as IntegrationSyncState
    )?.[k] ?? inc;
    // Round2-D: on a full localStorage the meta write below fails
    // silently, but the snapshot still recorded the entry as applied
    // — the next collect then saw old connected meta vs the new
    // snapshot, re-stamped updatedAt=now and synced the stale
    // connected identity back, undoing a peer disconnect. Only a
    // landed write may enter the snapshot / applied list; a failed
    // one stays unapplied so the next exchange retries it.
    let writeOk = true;

    if (k === 'googleCalendar') {
      const meta = readJson(CALENDAR_META_KEY) || {};
      const disconnected = inc.connected === false && inc.disconnectedAt;
      writeOk = writeJson(CALENDAR_META_KEY, {
        ...meta,
        // A disconnect tombstone clears identity exactly like the
        // local disconnect producer; retaining it made the next
        // collect resurrect the account/calendar back to the peer.
        accountEmail: disconnected ? undefined : inc.accountEmail ?? meta.accountEmail,
        calendarId: disconnected ? undefined : inc.calendarId ?? meta.calendarId,
        calendarSummary: disconnected ? undefined : inc.calendarSummary ?? meta.calendarSummary,
        calendarTimeZone: disconnected ? undefined : inc.calendarTimeZone ?? meta.calendarTimeZone,
        ...(disconnected ? { scopeVerified: false, readVerified: false, writeVerified: false } : {}),
        // Never claim a live OAuth token from a peer: connected here
        // downgrades to needs_verification until this device auths.
        // Connected unknown (sparse entry: auto-sync/domain only)
        // must not downgrade a locally disconnected/never-connected
        // device to needs_verification either.
        status: disconnected
          ? 'disconnected'
          : inc.connected === true
            ? meta.status === 'connected' ? 'connected' : 'needs_verification'
            : meta.status ?? 'disconnected'
      });
      const store = ls();
      const autoSync44 = bool(inc.autoCloudSyncEnabled); // R44 string flag dropped
      if (store && autoSync44 !== undefined) {
        try { store.setItem('gluck_google_auto_sync_enabled', autoSync44 ? 'true' : 'false'); } catch { writeOk = false; }
      }
      if (store && inc.vercelDomain) {
        try { store.setItem('gluck_vercel_public_domain', inc.vercelDomain); } catch { writeOk = false; }
      }
    } else if (k === 'zoom') {
      const meta = readJson(ZOOM_META_KEY) || {};
      const disconnected = inc.connected === false && inc.disconnectedAt;
      writeOk = writeJson(ZOOM_META_KEY, {
        ...meta,
        defaultTimezone: inc.defaultTimezone ?? meta.defaultTimezone,
        connected: inc.connected ?? meta.connected,
        hasCredentials: disconnected ? false : inc.hasCredentials ?? meta.hasCredentials,
        // Tombstone clears identity like disconnectZoomAccount does;
        // retaining masked ids/host/plan resurrected them on collect.
        maskedAccountId: disconnected ? null : inc.maskedAccountId ?? meta.maskedAccountId,
        maskedClientId: disconnected ? null : inc.maskedClientId ?? meta.maskedClientId,
        planType: disconnected ? 'unknown' : inc.planType ?? meta.planType,
        ...(disconnected ? { isBasicPlan: false, maxMeetingMinutes: null } : {}),
        hostEmail: disconnected ? null : inc.hostEmail ?? meta.hostEmail
      });
    } else {
      const meta = readJson(GRAIN_META_KEY) || {};
      const disconnected = inc.connected === false && inc.disconnectedAt;
      writeOk = writeJson(GRAIN_META_KEY, {
        ...meta,
        enabled: inc.enabled ?? meta.enabled,
        connected: inc.connected ?? meta.connected,
        hasToken: disconnected ? false : inc.hasToken ?? meta.hasToken,
        // Tombstone clears identity like disconnectGrainAccount does.
        maskedToken: disconnected ? null : inc.maskedToken ?? meta.maskedToken,
        tokenScope: disconnected ? null : inc.tokenScope ?? meta.tokenScope,
        grainUserId: disconnected ? null : inc.grainUserId ?? meta.grainUserId,
        tokenName: disconnected ? null : inc.tokenName ?? meta.tokenName
      });
    }
    if (writeOk) {
      merged[k] = mergedEntry;
      applied.push(k);
    }
  }
  if (applied.length > 0) {
    const cleanMerged = sanitizeIntegrationSyncState(merged);
    if (cleanMerged) memorySnapshot = cleanMerged;
    writeJson(SNAPSHOT_KEY, cleanMerged);
  }
  return applied;
}

/** Writers (calendar/zoom/grain meta saves) call this after writing.
 * Change-gated: collects first and only dispatches when the snapshot
 * actually moved, so routine meta rewrites never bump the sync revision
 * and applying a peer's state never ping-pongs back. */
export function dispatchIntegrationSyncChanged(): void {
  // Compare against the pre-collect snapshot (memory copy included):
  // on a quota-full localStorage the persisted snapshot never lands,
  // so comparing against storage alone re-dispatched on every meta
  // save forever. collect() refreshes memorySnapshot, so capture
  // `before` first.
  const before = storedSnapshot() ?? null;
  const after = collectIntegrationSyncState();
  if (sameJson(before, after ?? null)) return;
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(INTEGRATION_SYNC_CHANGED_EVENT));
    }
  } catch {
    // best-effort
  }
}
