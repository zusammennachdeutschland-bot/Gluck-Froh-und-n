import assert from 'node:assert/strict';
import { HomeworkAssignment } from '../shared/homeworkTypes';
import {
  __setHomeworkAuthUserForTests,
  getLocalAssignments,
  preserveLocalHomeworkRecordsOnSyncSave,
  saveLocalAssignment
} from '../shared/homeworkStorageSync';
import { resolveLinkedOnlineHomeworkForLesson, preloadHomeworkLinkModule } from '../utils/lessonHomeworkLinkUtils';
await preloadHomeworkLinkModule(); // Bundle E: homework chunk on demand
import { shouldShowRecordingLinksSection } from '../components/LessonControlModal';

// P2 (2026-12-08) regression suite: explicitly linked Online-Hausaufgabe
// showed "Verknüpfte Aufgabe nicht gefunden" / never appeared in the
// report. Covers: stale-id resolution via cached shortId, silent local
// persistence failure on creation, sync-save wiping a mid-exchange
// creation, and recording-links/Open-Grain on offline lessons.

class MemoryStorage implements Storage {
  private store = new Map<string, string>();
  maxValueLength = Number.POSITIVE_INFINITY;
  get length(): number {
    return this.store.size;
  }
  clear(): void {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.has(key) ? this.store.get(key)! : null;
  }
  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  setItem(key: string, value: string): void {
    if (String(value).length > this.maxValueLength) {
      const err = new Error('QuotaExceededError');
      err.name = 'QuotaExceededError';
      throw err;
    }
    this.store.set(key, String(value));
  }
}

const memStorage = new MemoryStorage();
(globalThis as any).localStorage = memStorage;
(globalThis as any).window = {
  localStorage: memStorage,
  location: { origin: 'https://glueck.example.com' },
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {}
};
if (typeof CustomEvent === 'undefined') {
  (globalThis as any).CustomEvent = class {
    type: string;
    detail: any;
    constructor(type: string, opts?: any) {
      this.type = type;
      this.detail = opts?.detail;
    }
  };
}

const OWNER = 'uid_teacher_1';
__setHomeworkAuthUserForTests({ uid: OWNER, email: 'teacher@example.com' });

function makeAssignment(overrides: Partial<HomeworkAssignment> = {}): HomeworkAssignment {
  return {
    id: 'hw_current_id',
    shortId: 'Ab3x9Kp',
    shareToken: 'tok_123456',
    ownerUid: OWNER,
    title: 'Online-Hausaufgabe',
    setSnapshot: {
      id: 'set_1',
      title: 'A1',
      category: 'A1',
      items: [{ id: 'w1', german: 'das Buch', arabic: 'الكتاب' }]
    },
    selectedItemIds: ['w1'],
    flowMode: 'teacher_then_quiz',
    questionTypes: ['true_false'],
    blooketMode: 'classic_quiz',
    allowedGameModes: ['classic_quiz'],
    questionCount: 10,
    targetQuestionCount: 10,
    audienceMode: 'open',
    maxAttempts: 3,
    allowReplay: true,
    isActive: true,
    status: 'active',
    cloudSynced: true,
    createdAt: '2026-12-08T10:00:00.000Z',
    createdBy: 'Teacher',
    ...overrides
  } as HomeworkAssignment;
}

function lessonWithLink(id: string, shortId?: string): any {
  return {
    id: 'les_1',
    type: 'offline',
    report: {
      studentAttendance: {},
      onlineHomeworkAssignmentId: id,
      onlineHomeworkShortId: shortId,
      onlineHomeworkTitle: 'Online-Hausaufgabe'
    }
  };
}

// 1. Stale assignment id + valid cached shortId resolves to the live assignment.
{
  const hw = makeAssignment();
  const res = resolveLinkedOnlineHomeworkForLesson(
    lessonWithLink('hw_stale_old_id', 'Ab3x9Kp'),
    [hw],
    { currentOwnerUid: OWNER }
  );
  assert.equal(res?.status, 'active', 'stale id with cached shortId must resolve');
  assert.equal(res?.isValid, true);
  assert.equal(res?.assignmentId, 'hw_current_id');
  assert.ok(res?.shareUrl?.includes('Ab3x9Kp'), 'share URL must use the short link');
  console.log('✅ [P2-01] Stale id resolves via cached shortId');
}

// 2. Stored id that is itself a shortId resolves too.
{
  const res = resolveLinkedOnlineHomeworkForLesson(
    lessonWithLink('Ab3x9Kp'),
    [makeAssignment()],
    { currentOwnerUid: OWNER }
  );
  assert.equal(res?.status, 'active');
  console.log('✅ [P2-02] ShortId stored as assignment id resolves');
}

// 3. Ambiguous shortId (two assignments) never guesses.
{
  const res = resolveLinkedOnlineHomeworkForLesson(
    lessonWithLink('hw_stale_old_id', 'Ab3x9Kp'),
    [makeAssignment(), makeAssignment({ id: 'hw_other_id' })],
    { currentOwnerUid: OWNER }
  );
  assert.equal(res?.status, 'not_found', 'ambiguous shortId must not resolve');
  assert.equal(res?.isValid, false);
  console.log('✅ [P2-03] Ambiguous shortId stays not_found');
}

// 4. Truly missing assignment stays not_found (cleanly removable in UI).
{
  const res = resolveLinkedOnlineHomeworkForLesson(
    lessonWithLink('hw_gone', 'Zz9Yy8X'),
    [makeAssignment()],
    { currentOwnerUid: OWNER }
  );
  assert.equal(res?.status, 'not_found');
  assert.equal(res?.shareUrl, null);
  console.log('✅ [P2-04] Truly missing assignment stays not_found');
}

// 5. Revoked shortId does not resurrect through the fallback.
{
  const res = resolveLinkedOnlineHomeworkForLesson(
    lessonWithLink('hw_stale_old_id', 'Ab3x9Kp'),
    [makeAssignment()],
    { currentOwnerUid: OWNER, revokedShortIds: new Set(['Ab3x9Kp']) }
  );
  assert.equal(res?.isValid, false);
  assert.equal(res?.status, 'revoked');
  console.log('✅ [P2-05] Revoked shortId stays revoked');
}

// 6. Creation persistence: quota pressure trims the cache tail instead of
//    silently losing the just-created assignment.
{
  memStorage.clear();
  const bigItem = 'x'.repeat(4000);
  const older = makeAssignment({
    id: 'hw_older',
    shortId: 'Older12',
    setSnapshot: { id: 'set_1', title: 'A1', category: 'A1', items: [{ id: 'w1', german: bigItem, arabic: 'x' }] } as any
  });
  const newer = makeAssignment({
    id: 'hw_newer',
    shortId: 'Newer12',
    setSnapshot: { id: 'set_1', title: 'A1', category: 'A1', items: [{ id: 'w1', german: bigItem, arabic: 'x' }] } as any
  });
  saveLocalAssignment(older, false, { throwOnError: true });
  assert.ok(getLocalAssignments(OWNER).some((a) => a.id === 'hw_older'));
  // One record fits, two do not.
  memStorage.maxValueLength = 7000;
  saveLocalAssignment(newer, false, { throwOnError: true });
  assert.ok(
    getLocalAssignments(OWNER).some((a) => a.id === 'hw_newer'),
    'new assignment must persist under quota pressure (tail trimmed)'
  );
  memStorage.maxValueLength = Number.POSITIVE_INFINITY;
  console.log('✅ [P2-06] Quota pressure trims cache tail, new homework persists');
}

// 7. throwOnError actually throws when the record cannot persist, and on
//    cross-account writes — creation must not confirm a phantom homework.
{
  memStorage.clear();
  memStorage.maxValueLength = 500;
  assert.throws(
    () => saveLocalAssignment(makeAssignment({ id: 'hw_too_big' }), false, { throwOnError: true }),
    /تعذر حفظ الواجب محلياً/,
    'unpersistable assignment must throw with throwOnError'
  );
  assert.equal(getLocalAssignments(OWNER).some((a) => a.id === 'hw_too_big'), false);
  memStorage.maxValueLength = Number.POSITIVE_INFINITY;

  assert.throws(
    () =>
      saveLocalAssignment(makeAssignment({ id: 'hw_foreign', ownerUid: 'uid_someone_else' }), false, {
        throwOnError: true
      }),
    /حساب آخر/
  );
  assert.equal(
    saveLocalAssignment(makeAssignment({ id: 'hw_foreign', ownerUid: 'uid_someone_else' }), false),
    false,
    'without throwOnError the old false return is preserved'
  );
  console.log('✅ [P2-07] throwOnError throws on persist failure / cross-account');
}

// 8. Sync-save union: a homework created during the exchange survives;
//    explicit tombstones still delete; incoming wins by id.
{
  const localNew = { id: 'hw_created_mid_sync', title: 'new' };
  const incomingOld = { id: 'hw_old', title: 'old' };
  const merged = preserveLocalHomeworkRecordsOnSyncSave([localNew], [incomingOld]);
  assert.deepEqual(
    merged.map((r) => r.id).sort(),
    ['hw_created_mid_sync', 'hw_old']
  );

  const tombstoned = preserveLocalHomeworkRecordsOnSyncSave(
    [{ id: 'hw_deleted_on_peer' }],
    [{ id: 'hw_deleted_on_peer', deleted: true } as any]
  );
  assert.equal(
    tombstoned.some((r: any) => r.id === 'hw_deleted_on_peer' && !r.deleted),
    false,
    'tombstoned local record must not be preserved as active'
  );

  const incomingWins = preserveLocalHomeworkRecordsOnSyncSave(
    [{ id: 'hw_same', title: 'local' }],
    [{ id: 'hw_same', title: 'incoming' }]
  );
  assert.equal(incomingWins.length, 1);
  assert.equal((incomingWins[0] as any).title, 'incoming');
  console.log('✅ [P2-08] Sync-save union preserves mid-exchange creation, honors tombstones');
}

// 9. Offline lessons: no recording-links/Open-Grain section unless a
//    recording link already exists; online always shows it.
{
  assert.equal(
    shouldShowRecordingLinksSection({ isEffectivelyOnline: false, recordingLink: '', recordingLink2: '' }),
    false
  );
  assert.equal(
    shouldShowRecordingLinksSection({ isEffectivelyOnline: false, recordingLink: 'https://example.com/rec' }),
    true,
    'pre-existing link stays visible/clearable offline'
  );
  assert.equal(
    shouldShowRecordingLinksSection({ isEffectivelyOnline: true, recordingLink: '', recordingLink2: '' }),
    true
  );
  console.log('✅ [P2-09] Recording-links section gated for offline lessons');
}

__setHomeworkAuthUserForTests(undefined);
console.log('🎉 ALL P2 ONLINE-HOMEWORK NOT-FOUND TESTS PASSED!');
