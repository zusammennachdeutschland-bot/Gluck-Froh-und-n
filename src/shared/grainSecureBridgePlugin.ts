import { registerPlugin } from '@capacitor/core';

export type GrainBridgeOperation =
  | 'token_info'
  | 'list_recordings'
  | 'recording_details'
  | 'recording_transcript';

export interface GrainBridgeStatusResult {
  supported: boolean;
  secureStorageAvailable: boolean;
  runtime?: string;
  hasToken: boolean;
  maskedToken?: string | null;
}

export interface GrainBridgeSaveTokenResult {
  saved: boolean;
  hasToken: boolean;
  maskedToken: string;
  secureStorageAvailable: boolean;
}

export interface GrainBridgeDisconnectResult {
  disconnected: boolean;
  hasToken: boolean;
}

export interface GrainBridgeOperationResult {
  httpStatus: number;
  retryAfter?: string;
  bodyText: string;
}

export interface GrainSecureBridgePlugin {
  getStatus(): Promise<GrainBridgeStatusResult>;
  saveToken(options: { token: string }): Promise<GrainBridgeSaveTokenResult>;
  disconnect(): Promise<GrainBridgeDisconnectResult>;
  executeGrainOperation(options: {
    operation: GrainBridgeOperation;
    recordingId?: string;
    payloadJson?: string;
  }): Promise<GrainBridgeOperationResult>;
}

const NativeGrainSecureBridge = registerPlugin<GrainSecureBridgePlugin>('GrainSecureBridge');

export interface GrainNativeTestAdapter {
  isAndroidNative?: () => boolean;
  getStatus?: () => Promise<GrainBridgeStatusResult>;
  saveToken?: (options: { token: string }) => Promise<GrainBridgeSaveTokenResult>;
  disconnect?: () => Promise<GrainBridgeDisconnectResult>;
  executeGrainOperation?: (options: {
    operation: GrainBridgeOperation;
    recordingId?: string;
    payloadJson?: string;
  }) => Promise<GrainBridgeOperationResult>;
}

let grainNativeTestAdapter: GrainNativeTestAdapter | null = null;

export function __setGrainNativeTestAdapter(adapter: GrainNativeTestAdapter | null): void {
  grainNativeTestAdapter = adapter;
}

export function __getGrainNativeTestAdapter(): GrainNativeTestAdapter | null {
  return grainNativeTestAdapter;
}

export async function invokeAndroidGrainGetStatus(): Promise<GrainBridgeStatusResult> {
  if (grainNativeTestAdapter?.getStatus) {
    return grainNativeTestAdapter.getStatus();
  }
  return NativeGrainSecureBridge.getStatus();
}

export async function invokeAndroidGrainSaveToken(token: string): Promise<GrainBridgeSaveTokenResult> {
  // Round15: an empty/junk token reached native secure storage and
  // overwrote the working Grain token with nothing.
  const cleanToken = typeof token === 'string' ? token.trim() : '';
  if (!cleanToken) throw new Error('Grain token is empty — nothing saved.');
  // Round19: internal whitespace/control (a wrapped paste) overwrote
  // the working token with one that can never authenticate.
  if (/[\s\u0000-\u001f\u007f]/.test(cleanToken)) {
    throw new Error('Grain token contains whitespace — nothing saved.');
  }
  if (grainNativeTestAdapter?.saveToken) {
    return grainNativeTestAdapter.saveToken({ token: cleanToken });
  }
  return NativeGrainSecureBridge.saveToken({ token: cleanToken });
}

export async function invokeAndroidGrainDisconnect(): Promise<GrainBridgeDisconnectResult> {
  if (grainNativeTestAdapter?.disconnect) {
    return grainNativeTestAdapter.disconnect();
  }
  return NativeGrainSecureBridge.disconnect();
}

const GRAIN_BRIDGE_OPERATIONS: ReadonlySet<string> = new Set([
  'token_info', 'list_recordings', 'recording_details', 'recording_transcript',
]);

export async function invokeAndroidGrainOperation(options: {
  operation: GrainBridgeOperation;
  recordingId?: string;
  payloadJson?: string;
}): Promise<GrainBridgeOperationResult> {
  // Round15: validate before native — an unknown operation, a
  // details/transcript call with no recording id, or an unparseable
  // payload only failed deep inside the native bridge.
  if (!options || !GRAIN_BRIDGE_OPERATIONS.has(options.operation)) {
    throw new Error(`Unsupported Grain operation: ${String((options as any)?.operation || '')}`);
  }
  const recordingId = typeof options.recordingId === 'string'
    ? options.recordingId.trim()
    : '';
  if ((options.operation === 'recording_details' || options.operation === 'recording_transcript')
    && !recordingId) {
    throw new Error('Grain recording id is required for this operation.');
  }
  // Round19: same charset the native bridge enforces
  // (SAFE_RECORDING_ID) — a path/query-shaped id failed only deep in
  // native, and any non-native path had no gate at all.
  if (recordingId && !/^[A-Za-z0-9_-]{4,128}$/.test(recordingId)) {
    throw new Error('Grain recording id is invalid.');
  }
  if (options.payloadJson !== undefined) {
    if (typeof options.payloadJson !== 'string') {
      throw new Error('Grain payload must be a JSON string.');
    }
    let parsedPayload: unknown;
    try { parsedPayload = JSON.parse(options.payloadJson); } catch {
      throw new Error('Grain payload is not valid JSON.');
    }
    // Round19: '[]'/'123'/'null' parse fine but are not the request
    // object every operation expects.
    if (!parsedPayload || typeof parsedPayload !== 'object' || Array.isArray(parsedPayload)) {
      throw new Error('Grain payload must be a JSON object.');
    }
  }
  const cleanOptions = { ...options, recordingId: recordingId || undefined };
  if (grainNativeTestAdapter?.executeGrainOperation) {
    return grainNativeTestAdapter.executeGrainOperation(cleanOptions);
  }
  return NativeGrainSecureBridge.executeGrainOperation(cleanOptions);
}
