/**
 * Review20 integrator leftovers: cross-file halves the fix teams could
 * not own (SmartBackupCenter merge base/rollback, picker quota, finance
 * seed stamp, notification clamp, dashboard widgets, finance zero
 * formatting, Zoom occurrenceId forwarding).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_FINANCE_CATEGORIES } from '../data/defaultFinanceCategories';

const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
let n = 0;
const check = (name: string, fn: () => void) => { fn(); n += 1; console.log(`ok ${n} - ${name}`); };

// --- defaultFinanceCategories seed stamp (data #10 cross) ---
check('seed categories carry fixed epoch stamp, never module-load time', () => {
  assert.ok(DEFAULT_FINANCE_CATEGORIES.length > 0);
  for (const c of DEFAULT_FINANCE_CATEGORIES) {
    assert.equal(c.updatedAt, 1, `${c.id} seed updatedAt must lose LWW to any real edit`);
    assert.equal(c.createdAt, '1970-01-01T00:00:00.001Z');
  }
  assert.ok(!/const nowTs = Date\.now/.test(src('data/defaultFinanceCategories.ts')));
});

// --- pickerNamesUtils quota (sync #11 cross) ---
check('picker write: session memory + eviction retry, no silent swallow', () => {
  const s = src('utils/pickerNamesUtils.ts');
  assert.ok(s.includes('pickerNamesMemory'), 'session memory fallback');
  assert.ok(s.includes('firestore_clients_'), 'dead-key eviction retry');
  assert.ok(s.includes('lastPickerNamesWritePersisted'), 'honest persist result');
  assert.ok(!s.includes('Ignore storage quota error'), 'quota swallow removed');
});

// --- NotificationSettingsSection clamp/revert/Enter (ui #9) ---
check('custom minutes clamp 1..720, revert invalid, Enter commits', () => {
  const s = src('components/NotificationSettingsSection.tsx');
  assert.ok(s.includes('Math.max(1, Math.min(720, v))'));
  assert.ok(s.includes('commitCustomMinutes'));
  assert.ok(/e\.key === 'Enter'/.test(s));
  assert.ok(s.includes('setCustomMinutes(notificationSettings.lessonReminderMinutesBefore.toString())'),
    'invalid input reverts to saved value');
});

// --- dashboard widgets visual halves ---
check('today/tomorrow widgets: dir=auto clamp names, completed not struck', () => {
  const today = src('components/TodaysProgressTimeline.tsx');
  assert.ok(!today.includes("'text-text-muted line-through opacity-80'"), 'completed time not struck/faded');
  assert.ok(!today.includes("'line-through text-text-muted/80'"), 'completed name not struck');
  assert.ok(today.includes('line-clamp-2 break-words text-start'), 'group name wraps instead of tail-truncate');
  assert.ok(today.includes('dir="auto"'));
  const tom = src('components/TomorrowsLessonsWidget.tsx');
  assert.ok(tom.includes('dir="auto"') && tom.includes('line-clamp-2'), 'tomorrow group name clamp');
  const avail = src('components/AvailableTodayWidget.tsx');
  assert.ok(avail.includes('whitespace-nowrap'), 'no wrap of none/duration');
  assert.ok(avail.includes('dir="ltr"'), 'duration LTR inside RTL card');
});

// --- finance zero formatting (visual #14) ---
check('money amounts use Latin digits (Arabic-Indic zero is a dot)', () => {
  for (const f of [
    'components/finance/FinanceDashboard.tsx',
    'components/finance/BankCard.tsx',
    'components/SmartDailySummaryWidget.tsx',
  ]) {
    const s = src(f);
    assert.ok(!s.includes('.toLocaleString()'), `${f}: bare toLocaleString left`);
    assert.ok(!s.includes('.toLocaleString(undefined'), `${f}: undefined locale left`);
    assert.ok(s.includes("toLocaleString('en-US')") || s.includes('toLocaleString(\'en-US\','), f);
  }
  assert.equal((0).toLocaleString('en-US'), '0');
  assert.equal((66050).toLocaleString('en-US'), '66,050');
});

// --- Zoom occurrenceId forwarding (calendar #1) ---
check('occurrenceId forwarded as ?occurrence_id= on every bridge', () => {
  assert.ok(src('server/zoomServerProxy.ts').includes('?occurrence_id=${encodeURIComponent(occurrenceId)}'), 'server proxy');
  assert.ok(src('services/zoomService.ts').includes('occurrenceId: bodyObj.occurrenceId'), 'client native payload');
  const electron = readFileSync(new URL('../../electron/main.cjs', import.meta.url), 'utf8');
  assert.ok(electron.includes('?occurrence_id=${encodeURIComponent(occurrenceId)}'), 'electron');
  const android = readFileSync(
    new URL('../../android/app/src/main/java/com/glueck/app/ZoomSecureBridgePlugin.java', import.meta.url), 'utf8');
  assert.ok(android.includes('"?occurrence_id=" + occurrenceId'), 'android bridge');
  assert.ok(android.includes('INVALID_OCCURRENCE_ID'), 'android fail-closed');
  assert.ok(src('server/zoomServerProxy.ts').includes('INVALID_OCCURRENCE_ID'), 'server fail-closed');
  assert.ok(android.includes('"/meetings/" + meetingId + occurrenceQs'), 'android PATCH path');
  // DELETE still never passes occurrence_id (series delete stays whole).
  assert.ok(src('server/zoomServerProxy.ts').includes('NEVER passes occurrence_id'));
});

// --- SmartBackupCenter merge base / rollback (sync #3/#10) ---
check('advanced restore merges against full collections + soft tombstones', () => {
  const s = src('components/SmartBackupCenter.tsx');
  assert.ok(s.includes('mergeRestoreCollection(fullLocalLessons, data.lessons'), 'full lessons base');
  assert.ok(s.includes('mergeRestoreCollection(fullLocalPayments, data.payments'), 'full payments base');
  assert.ok(s.includes('recentlyDeleted: mergedRestoreRecentlyDeleted'), 'tombstones passed to merge');
  assert.ok(s.includes('synthesized'), 'soft-delete tombstone records synthesized');
});
check('rollback + undo revert picker/dispatched and F7 sections', () => {
  const s = src('components/SmartBackupCenter.tsx');
  assert.ok(s.includes('restorePickerAndDispatchedExact(currentSnapshot)'), 'advanced rollback');
  assert.ok(s.includes('restorePickerAndDispatchedExact(rp)'), 'undo');
  assert.ok(s.includes('pickerNames: readMergedPickerNames().names'), 'snapshot carries picker names');
  assert.ok(s.includes('writeSyncedPickerNames(snap.pickerNames ?? [], true)'),
    'null snapshot pickerNames restores to [] (added names removed)');
  assert.ok(s.includes('dispatchedSentState: collectDispatchedSentState()'), 'snapshot carries dispatched');
  const rp = src('utils/restorePointUtils.ts');
  assert.ok(rp.includes('pickerNames?: string[] | null'));
  assert.ok(rp.includes('dispatchedSentState?: Record<string, string>'));
});

// --- pickerNames cross-tab + quota behaviour (pass2) ---
{
  const store = new Map<string, string>();
  let quotaFail = false;
  const localStorageFake = {
    get length() { return store.size; },
    key: (i: number) => [...store.keys()][i] ?? null,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (quotaFail) throw new Error('QuotaExceededError');
      store.set(k, v);
    },
    removeItem: (k: string) => { store.delete(k); },
  };
  (globalThis as any).window = {
    localStorage: localStorageFake,
    dispatchEvent: () => true,
  };
  const picker = await import('../utils/pickerNamesUtils');
  picker.writeSyncedPickerNames(['A']);
  assert.deepEqual(picker.readMergedPickerNames().names, ['A']);
  // Another tab adds B directly in storage: this tab's older memory
  // must not clobber it on the next read.
  store.set(picker.PICKER_CANONICAL_KEY, JSON.stringify(['A', 'B']));
  store.set(picker.PICKER_LEGACY_KEY, JSON.stringify(['A', 'B']));
  assert.deepEqual(picker.readMergedPickerNames().names, ['A', 'B'], 'cross-tab write wins');
  assert.equal(store.get(picker.PICKER_CANONICAL_KEY), JSON.stringify(['A', 'B']), 'storage not clobbered');
  // Quota: unpersisted write stays session truth and retries later.
  quotaFail = true;
  picker.writeSyncedPickerNames(['C']);
  assert.equal(picker.lastPickerNamesWritePersisted(), false);
  assert.deepEqual(picker.readMergedPickerNames().names, ['C'], 'unpersisted memory wins over stale storage');
  quotaFail = false;
  assert.deepEqual(picker.readMergedPickerNames().names, ['C'], 'retry persists memory');
  assert.equal(store.get(picker.PICKER_CANONICAL_KEY), JSON.stringify(['C']));
  // Persisted then cleared by another tab: no resurrection.
  store.delete(picker.PICKER_CANONICAL_KEY);
  store.delete(picker.PICKER_LEGACY_KEY);
  assert.equal(picker.readMergedPickerNames().names, null, 'cleared storage stays cleared');
  delete (globalThis as any).window;
  n += 1;
  console.log(`ok ${n} - pickerNames cross-tab/quota behaviour`);
}

// --- occurrenceId fail-closed on the server bridge (pass2) ---
{
  const { registerZoomServerRoutes } = await import('../server/zoomServerProxy');
  const handlers: Record<string, Function> = {};
  const fakeApp: any = {
    get: (p: string, h: Function) => { handlers[`GET ${p}`] = h; },
    post: (p: string, h: Function) => { handlers[`POST ${p}`] = h; },
    patch: (p: string, h: Function) => { handlers[`PATCH ${p}`] = h; },
    delete: (p: string, h: Function) => { handlers[`DELETE ${p}`] = h; },
    put: (p: string, h: Function) => { handlers[`PUT ${p}`] = h; },
  };
  registerZoomServerRoutes(fakeApp, async () => ({
    isValid: true,
    payload: { sub: 'teacher_test' },
  }) as any);
  const patch = handlers['PATCH /api/zoom/meetings/:meetingId'];
  assert.ok(patch, 'PATCH handler registered');
  let status = 0;
  let body: any = null;
  const res: any = {
    setHeader: () => {},
    status: (s: number) => { status = s; return res; },
    json: (b: any) => { body = b; return res; },
  };
  await patch(
    {
      params: { meetingId: '12345678901' },
      body: { occurrenceId: 'bad id with spaces!' },
      headers: { authorization: 'Bearer test' },
      query: {},
    },
    res,
  );
  assert.equal(status, 400, 'malformed occurrenceId rejected, series not moved');
  assert.equal(body.code, 'INVALID_OCCURRENCE_ID');
  n += 1;
  console.log(`ok ${n} - occurrenceId fail-closed (server bridge)`);
}

// --- pass9 #5 residual: settings logo handler surfaces dimension refusal ---
check('logo handler catches IMAGE_DIMENSIONS_TOO_LARGE, shows message, preserves previous', () => {
  const s = src('components/SchoolSettingsSection.tsx');
  assert.ok(s.includes('isImageDimensionsTooLargeError(err)'), 'coded-error catch in logo handler');
  assert.ok(
    s.includes('setLogoError(\n              schoolLogoDimensionsTooLargeMessage({'),
    'trilingual dimensions message shown in logoError'
  );
  // setSchoolLogoUrl only runs on the success path inside try — a refusal
  // never overwrites the previous logo.
  const tryIdx = s.indexOf('setSchoolLogoUrl(downscaled)'); // fix3: gen-guarded after await
  const catchIdx = s.indexOf('} catch (err) {', tryIdx);
  assert.ok(tryIdx > 0 && catchIdx > tryIdx, 'logo replace inside try, catch after');
  assert.ok(
    !s.slice(catchIdx, s.indexOf('reader.readAsDataURL')).includes('setSchoolLogoUrl'),
    'catch path does not touch the previous logo'
  );
});

console.log(`\nreview20Integrator: ${n} checks passed`);
