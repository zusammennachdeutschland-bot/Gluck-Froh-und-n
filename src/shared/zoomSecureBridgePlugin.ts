import { registerPlugin } from '@capacitor/core';

export interface ZoomNativeResponse {
  ok: boolean;
  httpStatus?: number;
  code?: string;
  error?: string;
  retryAfter?: string;
  [key: string]: any;
}

export interface ZoomSecureBridgePlugin {
  getStatus(): Promise<ZoomNativeResponse>;
  connect(options: {
    accountId: string;
    clientId: string;
    clientSecret: string;
    defaultTimezone?: string;
  }): Promise<ZoomNativeResponse>;
  testConnection(): Promise<ZoomNativeResponse>;
  updateSettings(options: { defaultTimezone: string }): Promise<ZoomNativeResponse>;
  disconnect(): Promise<ZoomNativeResponse>;
  createMeeting(options: {
    topic: string;
    startTime: string;
    duration: number;
    timezone?: string;
    weeklyDay: number;
    repeatInterval?: number;
    waitingRoom?: boolean;
    autoRecording?: string;
  }): Promise<ZoomNativeResponse>;
  updateMeeting(options: {
    meetingId: string;
    topic?: string;
    startTime?: string;
    // Review17 #25: optional — absence means "leave unchanged".
    duration?: number;
    timezone?: string;
    weeklyDay?: number;
    repeatInterval?: number;
    waitingRoom?: boolean;
    autoRecording?: string;
  }): Promise<ZoomNativeResponse>;
  getMeeting(options: { meetingId: string }): Promise<ZoomNativeResponse>;
  deleteMeeting(options: { meetingId: string }): Promise<ZoomNativeResponse>;
  listMeetings?(options?: {
    type?: 'scheduled' | 'live' | 'upcoming';
    pageSize?: number;
    nextPageToken?: string;
  }): Promise<ZoomNativeResponse>;
}

const NativeZoomSecureBridge = registerPlugin<ZoomSecureBridgePlugin>('ZoomSecureBridge');

export interface ZoomNativeTestAdapter {
  isAndroidNative?: () => boolean;
  getStatus?: () => Promise<ZoomNativeResponse>;
  connect?: (options: {
    accountId: string;
    clientId: string;
    clientSecret: string;
    defaultTimezone?: string;
  }) => Promise<ZoomNativeResponse>;
  testConnection?: () => Promise<ZoomNativeResponse>;
  updateSettings?: (options: { defaultTimezone: string }) => Promise<ZoomNativeResponse>;
  disconnect?: () => Promise<ZoomNativeResponse>;
  createMeeting?: (options: {
    topic: string;
    startTime: string;
    duration: number;
    timezone?: string;
    weeklyDay: number;
    repeatInterval?: number;
    waitingRoom?: boolean;
    autoRecording?: string;
  }) => Promise<ZoomNativeResponse>;
  updateMeeting?: (options: {
    meetingId: string;
    topic?: string;
    startTime?: string;
    duration?: number;
    timezone?: string;
    weeklyDay?: number;
    repeatInterval?: number;
    waitingRoom?: boolean;
    autoRecording?: string;
  }) => Promise<ZoomNativeResponse>;
  getMeeting?: (options: { meetingId: string }) => Promise<ZoomNativeResponse>;
  deleteMeeting?: (options: { meetingId: string }) => Promise<ZoomNativeResponse>;
  listMeetings?: (options?: {
    type?: 'scheduled' | 'live' | 'upcoming';
    pageSize?: number;
    nextPageToken?: string;
  }) => Promise<ZoomNativeResponse>;
}

let zoomNativeTestAdapter: ZoomNativeTestAdapter | null = null;

export function __setZoomNativeTestAdapter(adapter: ZoomNativeTestAdapter | null): void {
  zoomNativeTestAdapter = adapter;
}

export function __getZoomNativeTestAdapter(): ZoomNativeTestAdapter | null {
  return zoomNativeTestAdapter;
}

export async function invokeAndroidZoomGetStatus(): Promise<ZoomNativeResponse> {
  if (zoomNativeTestAdapter?.getStatus) {
    return zoomNativeTestAdapter.getStatus();
  }
  return NativeZoomSecureBridge.getStatus();
}

const zoomText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

function assertZoomDuration(duration: unknown): void {
  if (!Number.isFinite(duration as number) || (duration as number) <= 0 || (duration as number) > 24 * 60) {
    throw new Error('Zoom meeting duration is invalid.');
  }
}

// Round19: native digit-strips meeting ids, so a letter-bearing id
// silently became a DIFFERENT meeting (delete risk). Accept only
// digits with display separators and canonicalize to bare digits.
function cleanZoomMeetingId(value: unknown): string {
  const raw = zoomText(value);
  if (!raw || !/^[0-9][0-9 -]*$/.test(raw)) {
    throw new Error('Zoom meeting id is required and must be numeric.');
  }
  return raw.replace(/[^0-9]/g, '');
}

// Round19: native silently coerces junk repeatInterval to weekly and
// junk autoRecording to 'none' — a biweekly lesson or cloud recording
// (Grain's source) downgraded with no error anywhere.
function assertZoomRecurrenceOptions(options: {
  repeatInterval?: unknown; autoRecording?: unknown; waitingRoom?: unknown;
}): void {
  if (options.repeatInterval !== undefined
    && options.repeatInterval !== 1 && options.repeatInterval !== 2) {
    throw new Error('Zoom repeat interval is invalid (1 = weekly, 2 = biweekly).');
  }
  if (options.autoRecording !== undefined
    && options.autoRecording !== 'cloud' && options.autoRecording !== 'none') {
    throw new Error('Zoom auto recording setting is invalid.');
  }
  if (options.waitingRoom !== undefined && typeof options.waitingRoom !== 'boolean') {
    throw new Error('Zoom waiting room setting is invalid.');
  }
}

function assertZoomWeeklyDay(weeklyDay: unknown): void {
  // Zoom weekly_day is 1 (Sunday) .. 7 (Saturday).
  if (!Number.isInteger(weeklyDay as number) || (weeklyDay as number) < 1 || (weeklyDay as number) > 7) {
    throw new Error('Zoom weekly day is invalid.');
  }
}

export async function invokeAndroidZoomConnect(options: {
  accountId: string;
  clientId: string;
  clientSecret: string;
  defaultTimezone?: string;
}): Promise<ZoomNativeResponse> {
  // Round15: blank credentials reached native and overwrote the
  // working Zoom connection with an empty secret.
  const clean = {
    accountId: zoomText(options?.accountId),
    clientId: zoomText(options?.clientId),
    clientSecret: zoomText(options?.clientSecret),
    defaultTimezone: zoomText(options?.defaultTimezone) || undefined,
  };
  if (!clean.accountId || !clean.clientId || !clean.clientSecret) {
    throw new Error('Zoom credentials are incomplete — account, client id and client secret are required.');
  }
  // Round19: internal whitespace/control (wrapped paste) overwrote
  // the working connection with credentials that never authenticate.
  if ([clean.accountId, clean.clientId, clean.clientSecret]
    .some((v) => /[\s\u0000-\u001f\u007f]/.test(v))) {
    throw new Error('Zoom credentials contain whitespace — nothing saved.');
  }
  if (zoomNativeTestAdapter?.connect) {
    return zoomNativeTestAdapter.connect(clean);
  }
  return NativeZoomSecureBridge.connect(clean);
}

export async function invokeAndroidZoomTestConnection(): Promise<ZoomNativeResponse> {
  if (zoomNativeTestAdapter?.testConnection) {
    return zoomNativeTestAdapter.testConnection();
  }
  return NativeZoomSecureBridge.testConnection();
}

export async function invokeAndroidZoomUpdateSettings(defaultTimezone: string): Promise<ZoomNativeResponse> {
  const cleanTimezone = zoomText(defaultTimezone);
  if (!cleanTimezone) throw new Error('Zoom default timezone is empty.');
  if (zoomNativeTestAdapter?.updateSettings) {
    return zoomNativeTestAdapter.updateSettings({ defaultTimezone: cleanTimezone });
  }
  return NativeZoomSecureBridge.updateSettings({ defaultTimezone: cleanTimezone });
}

export async function invokeAndroidZoomDisconnect(): Promise<ZoomNativeResponse> {
  if (zoomNativeTestAdapter?.disconnect) {
    return zoomNativeTestAdapter.disconnect();
  }
  return NativeZoomSecureBridge.disconnect();
}

export async function invokeAndroidZoomCreateMeeting(options: {
  topic: string;
  startTime: string;
  duration: number;
  timezone?: string;
  weeklyDay: number;
  repeatInterval?: number;
  waitingRoom?: boolean;
  autoRecording?: string;
}): Promise<ZoomNativeResponse> {
  if (!options || !zoomText(options.topic) || !zoomText(options.startTime)) {
    throw new Error('Zoom meeting topic and start time are required.');
  }
  assertZoomDuration(options.duration);
  assertZoomWeeklyDay(options.weeklyDay);
  assertZoomRecurrenceOptions(options);
  const clean = {
    ...options,
    topic: zoomText(options.topic),
    startTime: zoomText(options.startTime),
    timezone: zoomText(options.timezone) || undefined,
  };
  if (zoomNativeTestAdapter?.createMeeting) {
    return zoomNativeTestAdapter.createMeeting(clean);
  }
  return NativeZoomSecureBridge.createMeeting(clean);
}

export async function invokeAndroidZoomUpdateMeeting(options: {
  meetingId: string;
  topic?: string;
  startTime?: string;
  duration?: number;
  timezone?: string;
  weeklyDay?: number;
  repeatInterval?: number;
  waitingRoom?: boolean;
  autoRecording?: string;
}): Promise<ZoomNativeResponse> {
  const meetingId = cleanZoomMeetingId(options?.meetingId);
  if (options.duration !== undefined) assertZoomDuration(options.duration);
  if (options.weeklyDay !== undefined) assertZoomWeeklyDay(options.weeklyDay);
  assertZoomRecurrenceOptions(options);
  // Preserve extra native fields (e.g. occurrenceId) untouched.
  const clean = { ...options, meetingId };
  if (zoomNativeTestAdapter?.updateMeeting) {
    return zoomNativeTestAdapter.updateMeeting(clean);
  }
  return NativeZoomSecureBridge.updateMeeting(clean);
}

export async function invokeAndroidZoomGetMeeting(meetingId: string): Promise<ZoomNativeResponse> {
  const cleanId = cleanZoomMeetingId(meetingId);
  if (zoomNativeTestAdapter?.getMeeting) {
    return zoomNativeTestAdapter.getMeeting({ meetingId: cleanId });
  }
  return NativeZoomSecureBridge.getMeeting({ meetingId: cleanId });
}

export async function invokeAndroidZoomDeleteMeeting(meetingId: string): Promise<ZoomNativeResponse> {
  const cleanId = cleanZoomMeetingId(meetingId);
  if (zoomNativeTestAdapter?.deleteMeeting) {
    return zoomNativeTestAdapter.deleteMeeting({ meetingId: cleanId });
  }
  return NativeZoomSecureBridge.deleteMeeting({ meetingId: cleanId });
}

export async function invokeAndroidZoomListMeetings(options: {
  type?: 'scheduled' | 'live' | 'upcoming';
  pageSize?: number;
  nextPageToken?: string;
} = {}): Promise<ZoomNativeResponse> {
  const cleanOptions = {
    type: options?.type === 'live' || options?.type === 'upcoming' || options?.type === 'scheduled'
      ? options.type
      : 'scheduled' as const,
    pageSize: Number.isFinite(options?.pageSize)
      ? Math.min(Math.max(Math.floor(options.pageSize as number), 1), 300)
      : undefined,
    nextPageToken: zoomText(options?.nextPageToken) || undefined,
  };
  if (zoomNativeTestAdapter?.listMeetings) {
    return zoomNativeTestAdapter.listMeetings(cleanOptions);
  }
  if (typeof NativeZoomSecureBridge.listMeetings !== 'function') {
    return {
      ok: false,
      httpStatus: 501,
      code: 'ANDROID_PLUGIN_UPDATE_REQUIRED',
      error: 'Native Android ZoomSecureBridge plugin needs update to support listing Zoom meetings.'
    };
  }
  return NativeZoomSecureBridge.listMeetings(cleanOptions);
}
