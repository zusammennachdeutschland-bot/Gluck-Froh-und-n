// Shared Grain types (no runtime code).

import { GrainCapabilityReport, GrainShareAccessClassification, Lesson } from '../../types';
import { GrainBridgeOperation, GrainBridgeOperationResult } from '../../shared/grainSecureBridgePlugin';

export type GrainRuntimeType = 'electron' | 'android' | 'web' | 'unsupported';

export interface GrainDiscoveryDiagnosticStepResult {
  testId: 'Test A' | 'Test B' | 'Test C' | 'Test D';
  description: string;
  requestBody: string;
  httpStatus: number;
  errorCode: string | null;
  sanitizedMessage: string;
  hasRecordingsArray: boolean;
  recordingsCount: number;
  hasCursor: boolean;
  durationMs: number;
  skipped?: boolean;
}

export interface GrainIntegrationMetaState {
  enabled: boolean;
  connected: boolean;
  runtime: GrainRuntimeType;
  secureStorageAvailable: boolean;
  hasToken: boolean;
  maskedToken: string | null;
  tokenScope: string | null;
  grainUserId: string | null;
  tokenName: string | null;
  lastSuccessfulSyncAt: string | null;
  lastError: string | null;
  lastErrorCode: string | null;
  lastProbeRecordingsCount?: number | null;
  lastDiagnostics?: GrainDiscoveryDiagnosticStepResult[];
  capabilities: GrainCapabilityReport;
}

// Test adapter for simulating Electron / Web / Android runtimes in Node unit tests
export interface GrainServiceTestAdapter {
  runtime?: GrainRuntimeType;
  secureStorageAvailable?: boolean;
  getStatus?: () => Promise<{
    supported: boolean;
    secureStorageAvailable: boolean;
    runtime?: string;
    hasToken: boolean;
    maskedToken?: string | null;
  }>;
  saveToken?: (token: string) => Promise<{
    saved: boolean;
    hasToken: boolean;
    maskedToken: string;
    secureStorageAvailable: boolean;
  }>;
  disconnect?: () => Promise<{ disconnected: boolean; hasToken: boolean }>;
  executeOperation?: (options: {
    operation: GrainBridgeOperation;
    recordingId?: string;
    payload?: any;
    payloadJson?: string;
  }) => Promise<GrainBridgeOperationResult>;
}

export interface ExtractedGrainAiNotesBundle {
  summaryText: string;
  templateSectionLines: string[];
  highlightLines: string[];
  actionItemLines: string[];
  combinedNotesText: string;
}

export interface ConfirmGrainMatchResult {
  requiresOverwriteConfirmation: boolean;
  existingUrlInTargetSlot?: string;
  targetSlot: 'recordingLink' | 'recordingLink2';
  proposedLessonPatch: Partial<Lesson>;
}

export interface MultiLessonParentReportEntry {
  lessonId: string;
  date: string;
  time: string;
  topic: string;
  approvedSummary?: string;
  homework?: string;
  verifiedPublicRecordingUrl?: string;
  verifiedPublicRecordingUrl2?: string;
  excludedNonPublicRecordingStatus?: GrainShareAccessClassification;
}
