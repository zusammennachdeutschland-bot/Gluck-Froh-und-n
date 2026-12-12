/**
 * portal domain — extracted from src/context/AppContext.tsx
 * (refactor 2026-12-11, candidate 1). Parent-portal domain: the
 * mirror-provider (YouTube / Dailymotion) choice and inbound portal updates.
 *
 * The provider choice itself is state owned by the AppContext composition
 * root (`mirrorProvider` / `setMirrorProviderState`); this module owns the
 * one rule for accepting an incoming provider value, used by both inbound
 * paths — the in-app `MIRROR_PROVIDER_CHANGED_EVENT` handler and the
 * workspace-sync merge — so the validation lives in exactly one place.
 *
 * Each function takes the shared `ctx` store as its first argument;
 * `ctx.<name>` is exactly what the original code read as `<name>`.
 * Behaviour-preserving: bodies are the original bodies, only renamed.
 */

import type { AppCtx } from './ctx';
import type { MirrorProvider } from '../../shared/mirrorSettings';
import { cacheMirrorProviderLocally } from '../../shared/mirrorSettings';

export function isMirrorProviderValue(value: unknown): value is MirrorProvider {
  return value === 'youtube' || value === 'dailymotion' || value === 'both';
}

/**
 * Accept an incoming mirror-provider value from either inbound path.
 * Returns true only when the value was valid (and applied); the caller
 * decides what else to do on acceptance (e.g. the event handler bumps
 * the settings timestamp + sync revision, the workspace merge does not).
 * `persist` caches the choice locally first (workspace sync only — the
 * event handler never persists: the event source already owns the value).
 */
export function applyIncomingMirrorProviderImpl(
  ctx: AppCtx,
  next: unknown,
  persist: boolean,
): boolean {
  if (!isMirrorProviderValue(next)) return false;
  if (persist) cacheMirrorProviderLocally(next);
  ctx.setMirrorProviderState(next);
  return true;
}
