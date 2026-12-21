import { registerPlugin } from '@capacitor/core';

export const GOOGLE_WEB_CLIENT_ID =
  '874458026984-3ai954q2p8ga6h4b2b15is2gdjbi9768.apps.googleusercontent.com';

export interface GoogleCredentialSignInOptions {
  serverClientId?: string;
}

export interface AndroidApkSigningInfo {
  packageName?: string;
  apkSha1?: string;
  apkSha256?: string;
}

export interface GoogleCredentialSignInResult extends AndroidApkSigningInfo {
  cancelled?: boolean;
  idToken?: string;
  email?: string;
  displayName?: string;
  givenName?: string;
  familyName?: string;
  photoUrl?: string;
  elapsedMs?: number;
  exceptionType?: string;
  reason?: string;
}

export interface GoogleCredentialSignOutResult {
  cleared: boolean;
}

export interface AndroidAuthDiagnostic extends AndroidApkSigningInfo {
  timestampIso: string;
  cancelled: boolean;
  elapsedMs?: number;
  code?: string;
  exceptionType?: string;
  reason?: string;
}

export interface GoogleCalendarAuthorizeOptions {
  accountEmail?: string;
  scope?: string;
  forceAccountSelection?: boolean;
  silentOnly?: boolean;
  staleAccessToken?: string;
}

export interface GoogleCalendarAuthorizeResult extends AndroidApkSigningInfo {
  cancelled?: boolean;
  resolutionRequired?: boolean;
  accessToken?: string;
  grantedScopes?: string[];
  scopeVerified?: boolean;
  email?: string;
  stage?: string;
  elapsedMs?: number;
  reason?: string;
  code?: string;
}

export interface CalendarAuthProcessRestoredEvent {
  restoredAfterProcessDeath?: boolean;
  status: 'approved' | 'cancelled' | 'error';
  scopeVerified?: boolean;
  email?: string;
  reason?: string;
}

export interface GoogleCredentialAuthPlugin {
  signIn(options?: GoogleCredentialSignInOptions): Promise<GoogleCredentialSignInResult>;
  signOut(): Promise<GoogleCredentialSignOutResult>;
  getSigningInfo?(): Promise<AndroidApkSigningInfo>;
  authorizeCalendar?(options?: GoogleCalendarAuthorizeOptions): Promise<GoogleCalendarAuthorizeResult>;
  cancelCalendarAuthorization?(): Promise<{ cancelled: boolean; wasInProgress?: boolean }>;
  clearCalendarToken?(options: { accessToken: string }): Promise<{ cleared: boolean }>;
  revokeCalendarAccess?(options: { accountEmail: string; scope?: string }): Promise<{ revoked: boolean }>;
  addListener?(
    eventName: 'calendarAuthProcessRestored',
    listenerFunc: (event: CalendarAuthProcessRestoredEvent) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

const NativeGoogleCredentialAuth = registerPlugin<GoogleCredentialAuthPlugin>('GoogleCredentialAuth');

export interface NativeAuthTestAdapter {
  isAndroidNative?: () => boolean;
  signIn?: (options?: GoogleCredentialSignInOptions) => Promise<GoogleCredentialSignInResult>;
  signOut?: () => Promise<GoogleCredentialSignOutResult>;
  getSigningInfo?: () => Promise<AndroidApkSigningInfo>;
  authorizeCalendar?: (options?: GoogleCalendarAuthorizeOptions) => Promise<GoogleCalendarAuthorizeResult>;
  cancelCalendarAuthorization?: () => Promise<{ cancelled: boolean; wasInProgress?: boolean }>;
  clearCalendarToken?: (options: { accessToken: string }) => Promise<{ cleared: boolean }>;
  revokeCalendarAccess?: (options: { accountEmail: string; scope?: string }) => Promise<{ revoked: boolean }>;
}

let testAdapter: NativeAuthTestAdapter | null = null;
let lastAndroidAuthDiagnostic: AndroidAuthDiagnostic | null = null;

export function __setNativeAuthTestAdapter(adapter: NativeAuthTestAdapter | null): void {
  testAdapter = adapter;
  lastAndroidAuthDiagnostic = null;
}

export function getLastAndroidAuthDiagnostic(): AndroidAuthDiagnostic | null {
  return lastAndroidAuthDiagnostic;
}

export function clearLastAndroidAuthDiagnostic(): void {
  lastAndroidAuthDiagnostic = null;
}

export async function getAndroidApkSigningInfo(): Promise<AndroidApkSigningInfo | null> {
  if (!isAndroidNativePlatform()) return null;
  try {
    if (testAdapter?.getSigningInfo) {
      return await testAdapter.getSigningInfo();
    }
    if (typeof NativeGoogleCredentialAuth.getSigningInfo === 'function') {
      return await NativeGoogleCredentialAuth.getSigningInfo();
    }
  } catch {
    // Fallback to cached diagnostic if available
  }
  if (lastAndroidAuthDiagnostic) {
    return {
      packageName: lastAndroidAuthDiagnostic.packageName || 'com.glueck.teacher',
      apkSha1: lastAndroidAuthDiagnostic.apkSha1,
      apkSha256: lastAndroidAuthDiagnostic.apkSha256
    };
  }
  return { packageName: 'com.glueck.teacher' };
}

// Review23 round20: a junk/whitespace client id (bad env value or a
// corrupt caller argument) silently replaced the pinned web client id
// and broke native sign-in with an opaque developer error. Only a
// well-formed Google OAuth client id may override the pinned one.
const GOOGLE_CLIENT_ID_RE = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/;

export function resolveGoogleClientId(candidate: unknown): string {
  const trimmed = typeof candidate === 'string' ? candidate.trim() : '';
  return GOOGLE_CLIENT_ID_RE.test(trimmed) ? trimmed : GOOGLE_WEB_CLIENT_ID;
}

export function getResolvedGoogleWebClientId(): string {
  try {
    const envClientId = (import.meta as any)?.env?.VITE_GOOGLE_CLIENT_ID;
    if (typeof envClientId === 'string' && GOOGLE_CLIENT_ID_RE.test(envClientId.trim())) {
      return envClientId.trim();
    }
  } catch {
    // Ignore import.meta access issues in Node test environments
  }
  return GOOGLE_WEB_CLIENT_ID;
}

const DEFAULT_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const CALENDAR_SCOPE_RE = /^https:\/\/www\.googleapis\.com\/auth\/calendar(\.[a-z]+)?$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanEmail(value: unknown): string | undefined {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return EMAIL_RE.test(trimmed) ? trimmed : undefined;
}

function cleanScope(value: unknown): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return CALENDAR_SCOPE_RE.test(trimmed) ? trimmed : DEFAULT_CALENDAR_SCOPE;
}

function cleanToken(value: unknown): string | undefined {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  // OAuth tokens never contain whitespace/control characters.
  return trimmed && !/[\s\u0000-\u001f\u007f]/.test(trimmed) ? trimmed : undefined;
}

export function isAndroidNativePlatform(): boolean {
  if (testAdapter?.isAndroidNative) {
    return testAdapter.isAndroidNative();
  }
  if (typeof window === 'undefined') return false;
  // Review23 round20: isNativePlatform() is also true on iOS, and the
  // capacitor:/file: protocols are the iOS scheme / Electron desktop —
  // all three routed Google sign-in, Grain and Zoom into the Android
  // native path where the plugin does not exist. Only Capacitor's own
  // platform name proves Android (same check contactsSyncService and
  // autoPaymentDetectionService already use).
  try {
    const cap = (window as any).Capacitor;
    return typeof cap?.getPlatform === 'function' && cap.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export async function invokeNativeGoogleCredentialSignIn(
  options?: GoogleCredentialSignInOptions
): Promise<GoogleCredentialSignInResult> {
  const resolvedOptions: GoogleCredentialSignInOptions = {
    serverClientId:
      options?.serverClientId !== undefined
        ? resolveGoogleClientId(options.serverClientId)
        : getResolvedGoogleWebClientId()
  };
  try {
    const res = testAdapter?.signIn
      ? await testAdapter.signIn(resolvedOptions)
      : await NativeGoogleCredentialAuth.signIn(resolvedOptions);

    if (res?.cancelled) {
      lastAndroidAuthDiagnostic = {
        timestampIso: new Date().toISOString(),
        cancelled: true,
        elapsedMs: res.elapsedMs,
        exceptionType: res.exceptionType,
        reason: res.reason,
        packageName: res.packageName || 'com.glueck.teacher',
        apkSha1: res.apkSha1,
        apkSha256: res.apkSha256
      };
    } else {
      lastAndroidAuthDiagnostic = null;
    }
    return res;
  } catch (err: any) {
    const errData = err?.data || {};
    lastAndroidAuthDiagnostic = {
      timestampIso: new Date().toISOString(),
      cancelled: false,
      code: String(err?.code || 'CREDENTIAL_ERROR'),
      exceptionType: errData?.exceptionType || err?.exceptionType,
      reason: String(err?.message || err || ''),
      packageName: errData?.packageName || 'com.glueck.teacher',
      apkSha1: errData?.apkSha1,
      apkSha256: errData?.apkSha256
    };
    throw err;
  }
}

export async function invokeNativeGoogleCredentialSignOut(): Promise<GoogleCredentialSignOutResult> {
  if (testAdapter?.signOut) {
    return testAdapter.signOut();
  }
  return NativeGoogleCredentialAuth.signOut();
}

export async function invokeNativeGoogleCalendarAuthorize(
  options?: GoogleCalendarAuthorizeOptions
): Promise<GoogleCalendarAuthorizeResult> {
  // Review23 round20: whitespace/junk email, scope or stale token went
  // to the native plugin unchecked (a padded email silently authorizes
  // the wrong/no account hint; a junk scope fails opaquely natively).
  const cleanOptions: GoogleCalendarAuthorizeOptions = {
    ...options,
    accountEmail: cleanEmail(options?.accountEmail),
    scope: cleanScope(options?.scope),
    staleAccessToken: cleanToken(options?.staleAccessToken)
  };
  if (testAdapter?.authorizeCalendar) {
    return testAdapter.authorizeCalendar(cleanOptions);
  }
  if (typeof NativeGoogleCredentialAuth.authorizeCalendar !== 'function') {
    throw Object.assign(
      new Error('Native Android Google Calendar authorization plugin is unavailable in this build. Please update the Android app.'),
      { code: 'PLUGIN_UNAVAILABLE' }
    );
  }
  return NativeGoogleCredentialAuth.authorizeCalendar(cleanOptions);
}

export async function invokeNativeCancelCalendarAuthorization(): Promise<{
  cancelled: boolean;
  wasInProgress?: boolean;
}> {
  try {
    if (testAdapter?.cancelCalendarAuthorization) {
      return await testAdapter.cancelCalendarAuthorization();
    }
    if (typeof NativeGoogleCredentialAuth.cancelCalendarAuthorization === 'function') {
      return await NativeGoogleCredentialAuth.cancelCalendarAuthorization();
    }
  } catch {
    // Non-fatal cancellation cleanup
  }
  return { cancelled: false };
}

export async function invokeNativeClearCalendarToken(accessToken: string): Promise<{ cleared: boolean }> {
  const clean = cleanToken(accessToken);
  if (!clean) return { cleared: false };
  try {
    if (testAdapter?.clearCalendarToken) {
      return await testAdapter.clearCalendarToken({ accessToken: clean });
    }
    if (typeof NativeGoogleCredentialAuth.clearCalendarToken === 'function') {
      return await NativeGoogleCredentialAuth.clearCalendarToken({ accessToken: clean });
    }
  } catch {
    // Non-fatal cleanup error
  }
  return { cleared: false };
}

export async function invokeNativeRevokeCalendarAccess(
  accountEmail: string,
  scope = DEFAULT_CALENDAR_SCOPE
): Promise<{ revoked: boolean }> {
  const clean = cleanEmail(accountEmail);
  if (!clean) return { revoked: false };
  const cleanScopeValue = cleanScope(scope);
  try {
    if (testAdapter?.revokeCalendarAccess) {
      return await testAdapter.revokeCalendarAccess({ accountEmail: clean, scope: cleanScopeValue });
    }
    if (typeof NativeGoogleCredentialAuth.revokeCalendarAccess === 'function') {
      return await NativeGoogleCredentialAuth.revokeCalendarAccess({ accountEmail: clean, scope: cleanScopeValue });
    }
  } catch {
    // Non-fatal cleanup error
  }
  return { revoked: false };
}

export function subscribeNativeCalendarAuthProcessRestored(
  listener: (event: CalendarAuthProcessRestoredEvent) => void
): () => void {
  if (!isAndroidNativePlatform() || typeof NativeGoogleCredentialAuth.addListener !== 'function') {
    return () => {};
  }
  let handlePromise: Promise<{ remove: () => Promise<void> }> | null = null;
  try {
    handlePromise = NativeGoogleCredentialAuth.addListener('calendarAuthProcessRestored', listener);
  } catch {
    return () => {};
  }
  return () => {
    if (handlePromise) {
      handlePromise.then((h) => h.remove()).catch(() => {});
    }
  };
}
