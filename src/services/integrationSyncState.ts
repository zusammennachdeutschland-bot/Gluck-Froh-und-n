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
    return parsed && typeof parsed === 'object' ? parsed : null;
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
const bool = (v: unknown): boolean | undefined => (typeof v === 'boolean' ? v : undefined);
const num = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined;
/** Masked identifiers only — an unmasked value is dropped, never synced. */
const masked = (v: unknown): string | undefined => {
  const s = str(v, 160);
  return s && (s.includes('•') || s.includes('*')) ? s : undefined;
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

  const g = src.googleCalendar;
  if (g && typeof g === 'object' && num(g.updatedAt)) {
    out.googleCalendar = {
      accountEmail: str(g.accountEmail),
      calendarId: str(g.calendarId),
      calendarSummary: str(g.calendarSummary),
      calendarTimeZone: str(g.calendarTimeZone, 80),
      connected: bool(g.connected),
      autoCloudSyncEnabled: bool(g.autoCloudSyncEnabled),
      vercelDomain: typeof g.vercelDomain === 'string' && /^https?:\/\//.test(g.vercelDomain.trim())
        ? g.vercelDomain.trim().replace(/\/+$/, '').slice(0, 320)
        : undefined,
      disconnectedAt: num(g.disconnectedAt),
      updatedAt: num(g.updatedAt)!
    };
  }
  const z = src.zoom;
  if (z && typeof z === 'object' && num(z.updatedAt)) {
    out.zoom = {
      defaultTimezone: str(z.defaultTimezone, 80),
      connected: bool(z.connected),
      hasCredentials: bool(z.hasCredentials),
      maskedAccountId: masked(z.maskedAccountId),
      maskedClientId: masked(z.maskedClientId),
      planType: z.planType === 'basic' || z.planType === 'licensed' ? z.planType : undefined,
      hostEmail: str(z.hostEmail),
      disconnectedAt: num(z.disconnectedAt),
      updatedAt: num(z.updatedAt)!
    };
  }
  const gr = src.grain;
  if (gr && typeof gr === 'object' && num(gr.updatedAt)) {
    out.grain = {
      enabled: bool(gr.enabled),
      connected: bool(gr.connected),
      hasToken: bool(gr.hasToken),
      maskedToken: masked(gr.maskedToken),
      tokenScope: str(gr.tokenScope, 120),
      grainUserId: str(gr.grainUserId, 160),
      tokenName: str(gr.tokenName, 160),
      disconnectedAt: num(gr.disconnectedAt),
      updatedAt: num(gr.updatedAt)!
    };
  }
  return KEYS.some((k) => out[k]) ? out : undefined;
}

/** Per-integration last-writer-wins by updatedAt. */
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
    if (lv && iv) out[k] = (iv.updatedAt > lv.updatedAt ? iv : lv) as any;
    else if (lv || iv) out[k] = (lv || iv) as any;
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
          calendarTimeZone: str(cal?.calendarTimeZone, 80),
          connected: cal?.status === 'connected' || cal?.status === 'needs_verification'
            ? true
            : cal?.status === 'disconnected'
              ? false
              : undefined,
          autoCloudSyncEnabled: autoSyncRaw === null || autoSyncRaw === undefined ? undefined : autoSyncRaw === 'true',
          vercelDomain: vercelDomain && /^https?:\/\//.test(vercelDomain) ? vercelDomain.replace(/\/+$/, '') : undefined
        }
      : null,
    zoom: zoom
      ? {
          defaultTimezone: str(zoom.defaultTimezone, 80),
          connected: bool(zoom.connected),
          hasCredentials: bool(zoom.hasCredentials),
          maskedAccountId: masked(zoom.maskedAccountId),
          maskedClientId: masked(zoom.maskedClientId),
          planType: zoom.planType === 'basic' || zoom.planType === 'licensed' ? zoom.planType : undefined,
          hostEmail: str(zoom.hostEmail)
        }
      : null,
    grain: grain
      ? {
          enabled: grain.enabled !== false,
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
  const snapshot = storedSnapshot() || {};
  const current = currentMetaState();
  const out: IntegrationSyncState = {};
  let snapshotChanged = false;

  for (const k of KEYS) {
    const meta = current[k];
    const prev: any = snapshot[k];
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
    if (loc && inc.updatedAt <= loc.updatedAt) continue;
    merged[k] = inc;
    applied.push(k);

    if (k === 'googleCalendar') {
      const meta = readJson(CALENDAR_META_KEY) || {};
      const disconnected = inc.connected === false;
      writeJson(CALENDAR_META_KEY, {
        ...meta,
        accountEmail: inc.accountEmail ?? meta.accountEmail,
        calendarId: inc.calendarId ?? meta.calendarId,
        calendarSummary: inc.calendarSummary ?? meta.calendarSummary,
        calendarTimeZone: inc.calendarTimeZone ?? meta.calendarTimeZone,
        // Never claim a live OAuth token from a peer: connected here
        // downgrades to needs_verification until this device auths.
        status: disconnected ? 'disconnected' : meta.status === 'connected' ? 'connected' : 'needs_verification'
      });
      const store = ls();
      if (store && typeof inc.autoCloudSyncEnabled === 'boolean') {
        try { store.setItem('gluck_google_auto_sync_enabled', inc.autoCloudSyncEnabled ? 'true' : 'false'); } catch { /* best-effort */ }
      }
      if (store && inc.vercelDomain) {
        try { store.setItem('gluck_vercel_public_domain', inc.vercelDomain); } catch { /* best-effort */ }
      }
    } else if (k === 'zoom') {
      const meta = readJson(ZOOM_META_KEY) || {};
      writeJson(ZOOM_META_KEY, {
        ...meta,
        defaultTimezone: inc.defaultTimezone ?? meta.defaultTimezone,
        connected: inc.connected ?? meta.connected,
        hasCredentials: inc.connected === false ? false : inc.hasCredentials ?? meta.hasCredentials,
        maskedAccountId: inc.maskedAccountId ?? meta.maskedAccountId,
        maskedClientId: inc.maskedClientId ?? meta.maskedClientId,
        planType: inc.planType ?? meta.planType,
        hostEmail: inc.hostEmail ?? meta.hostEmail
      });
    } else {
      const meta = readJson(GRAIN_META_KEY) || {};
      writeJson(GRAIN_META_KEY, {
        ...meta,
        enabled: inc.enabled ?? meta.enabled,
        connected: inc.connected ?? meta.connected,
        hasToken: inc.connected === false ? false : inc.hasToken ?? meta.hasToken,
        maskedToken: inc.maskedToken ?? meta.maskedToken,
        tokenScope: inc.tokenScope ?? meta.tokenScope,
        grainUserId: inc.grainUserId ?? meta.grainUserId,
        tokenName: inc.tokenName ?? meta.tokenName
      });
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
