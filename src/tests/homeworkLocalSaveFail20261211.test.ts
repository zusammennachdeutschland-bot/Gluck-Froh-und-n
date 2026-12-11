import assert from 'node:assert/strict';
import { HomeworkAssignment } from '../shared/homeworkTypes';
import {
  __setHomeworkAuthUserForTests,
  describeHomeworkLocalSaveFailure,
  getAssignmentsStorageKey,
  getLocalAssignments,
  measureHomeworkLocalStorageUsage,
  saveLocalAssignment
} from '../shared/homeworkStorageSync';

// 2026-12-11 (Abdo screenshot 14:52 EET): creating a homework showed the
// red banner "تعذر حفظ الواجب محلياً على الجهاز (مساحة التخزين ممتلئة؟)"
// for EVERY local-save failure — quota, circular payload, corrupt stored
// list and read-back mismatch all wore the same guessed storage-full
// message, because saveLocalAssignment discarded the write result and
// threw a hardcoded guess on read-back miss. These tests pin the real
// cause being surfaced instead of the guess.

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

function expectNotOldGuess(message: string): void {
  assert.ok(
    !message.includes('مساحة التخزين ممتلئة؟'),
    `must not show the old guessed storage-full text, got: ${message}`
  );
}

// 1. Genuine quota: a single record that cannot fit even alone because
//    the store is full — the message must say the store is really full
//    and quote the measured sizes, not guess with a question mark.
{
  memStorage.clear();
  memStorage.maxValueLength = 7000;
  const big = makeAssignment({
    id: 'hw_quota',
    setSnapshot: {
      id: 'set_1',
      title: 'A1',
      category: 'A1',
      items: [{ id: 'w1', german: 'x'.repeat(8000), arabic: 'x' }]
    } as any
  });
  assert.throws(
    () => saveLocalAssignment(big, false, { throwOnError: true }),
    (err: any) => {
      const msg = String(err?.message || '');
      expectNotOldGuess(msg);
      assert.ok(/تعذر حفظ الواجب محلياً/.test(msg), msg);
      assert.ok(/ممتلئة فعلاً/.test(msg), `quota cause must be named, got: ${msg}`);
      assert.ok(/ك\.ب|م\.ب/.test(msg), `measured sizes must be quoted, got: ${msg}`);
      return true;
    }
  );
  memStorage.maxValueLength = Number.POSITIVE_INFINITY;
  console.log('✅ [HW-SAVE-01] Genuine quota names the real cause with measured sizes');
}

// 2. Oversized single record (>1MB serialized): the record itself is the
//    problem, not the whole store — the message must say so.
{
  memStorage.clear();
  memStorage.maxValueLength = 500000;
  const huge = makeAssignment({
    id: 'hw_huge',
    setSnapshot: {
      id: 'set_1',
      title: 'A1',
      category: 'A1',
      items: [{ id: 'w1', german: 'x'.repeat(600000), arabic: 'x' }]
    } as any
  });
  assert.throws(
    () => saveLocalAssignment(huge, false, { throwOnError: true }),
    (err: any) => {
      const msg = String(err?.message || '');
      expectNotOldGuess(msg);
      assert.ok(/هذا الواجب وحده/.test(msg), `record-too-large must be named, got: ${msg}`);
      return true;
    }
  );
  memStorage.maxValueLength = Number.POSITIVE_INFINITY;
  console.log('✅ [HW-SAVE-02] Oversized single record is blamed on the record, not the store');
}

// 3. Circular payload: JSON.stringify throws — must NOT be reported as
//    storage full; it is invalid data inside the homework.
{
  memStorage.clear();
  const circular: any = makeAssignment({ id: 'hw_circular' });
  circular.setSnapshot.self = circular.setSnapshot;
  assert.throws(
    () => saveLocalAssignment(circular, false, { throwOnError: true }),
    (err: any) => {
      const msg = String(err?.message || '');
      expectNotOldGuess(msg);
      assert.ok(/بيانات غير صالحة/.test(msg), `stringify cause must be named, got: ${msg}`);
      assert.ok(!/ممتلئة/.test(msg), `must not blame storage, got: ${msg}`);
      return true;
    }
  );
  console.log('✅ [HW-SAVE-03] Circular payload reports invalid data, not storage full');
}

// 4. Read-back mismatch wording exists and does not blame storage.
{
  const msg = describeHomeworkLocalSaveFailure({
    reason: 'readback-mismatch',
    totalBytes: 1000,
    assignmentsBytes: 500,
    recordBytes: 200,
    assignmentsCount: 1,
    droppedCount: 0
  });
  expectNotOldGuess(msg);
  assert.ok(/إعادة القراءة/.test(msg), msg);
  assert.ok(!/ممتلئة/.test(msg), msg);
  console.log('✅ [HW-SAVE-04] Read-back mismatch has its own non-storage message');
}

// 5. Diagnostics measure real usage: seed another key and the totals move.
{
  memStorage.clear();
  memStorage.setItem('glueck_other_key', 'y'.repeat(1000));
  const usage = measureHomeworkLocalStorageUsage();
  assert.ok(usage.totalBytes >= 2000, `expected >=2000 bytes, got ${usage.totalBytes}`);
  assert.equal(usage.assignmentsCount, 0);
  const hw = makeAssignment({ id: 'hw_diag' });
  saveLocalAssignment(hw, false, { throwOnError: true });
  const after = measureHomeworkLocalStorageUsage();
  assert.equal(after.assignmentsCount, 1);
  assert.ok(after.assignmentsBytes > 0);
  assert.ok(getLocalAssignments(OWNER).some((a) => a.id === 'hw_diag'));
  console.log('✅ [HW-SAVE-05] Storage diagnostics measure real bytes and counts');
}

// 6. Happy path still works and never mentions storage.
{
  memStorage.clear();
  const hw = makeAssignment({ id: 'hw_ok' });
  const ok = saveLocalAssignment(hw, false, { throwOnError: true });
  assert.equal(ok, true);
  assert.ok(getLocalAssignments(OWNER).some((a) => a.id === 'hw_ok'));
  console.log('✅ [HW-SAVE-06] Normal save still succeeds');
}

console.log('All homework-local-save-failure tests passed.');
