import assert from 'node:assert/strict';
import {
  saveToPhoneSubfolderAndRegister,
  getDownloadedFilesRegistry,
  deleteDownloadedFileRecord,
  clearDownloadedFilesRegistry
} from '../services/downloadedFilesService';

// M17 (review 2026-12-06): "Delete" on a downloaded file often deleted
// only the registry entry — the save path falls back Documents ->
// ExternalStorage -> Data -> Cache, but delete only tried Documents, and
// clearDownloadedFilesRegistry never touched any file. The record now
// stores the directory actually used, delete tries every candidate
// directory, and both operations report whether the file itself is gone.

const memoryLocalStorage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memoryLocalStorage.has(k) ? memoryLocalStorage.get(k)! : null),
  setItem: (k: string, v: string) => {
    memoryLocalStorage.set(k, String(v));
  },
  removeItem: (k: string) => {
    memoryLocalStorage.delete(k);
  },
  clear: () => {
    memoryLocalStorage.clear();
  },
  key: (i: number) => Array.from(memoryLocalStorage.keys())[i] ?? null,
  get length() {
    return memoryLocalStorage.size;
  }
};

async function runTests() {
  console.log('--- Running Downloaded Files Delete (M17) Tests ---');

  await clearDownloadedFilesRegistry();
  assert.equal(getDownloadedFilesRegistry().length, 0, 'M17: registry starts empty');

  // On web there is no native file: the record stores no directory, and
  // delete reports the file as removed (nothing on disk to leave behind).
  const certRec = await saveToPhoneSubfolderAndRegister({
    title: 'شهادة اختبار',
    fileName: 'Zertifikat_Test.png',
    category: 'certificates',
    actionType: 'whatsapp',
    format: 'png',
    textContent: 'test'
  });
  assert.equal(certRec.storageDirectory, undefined, 'M17: web saves record no native directory');
  assert.equal(getDownloadedFilesRegistry().length, 1, 'M17: record registered');

  const del = await deleteDownloadedFileRecord(certRec.id);
  assert.deepEqual(
    del,
    { recordRemoved: true, fileRemoved: true },
    'M17: delete reports record + file removed'
  );
  assert.equal(getDownloadedFilesRegistry().length, 0, 'M17: registry entry gone after delete');

  const missing = await deleteDownloadedFileRecord('does-not-exist');
  assert.deepEqual(
    missing,
    { recordRemoved: false, fileRemoved: false },
    'M17: deleting an unknown id reports nothing removed'
  );

  // Clear by category removes only that category and reports counts.
  const wsRec = await saveToPhoneSubfolderAndRegister({
    title: 'ورقة عمل',
    fileName: 'Worksheet_Test.pdf',
    category: 'worksheets',
    actionType: 'download_pdf',
    format: 'pdf',
    textContent: 'test'
  });
  const certRec2 = await saveToPhoneSubfolderAndRegister({
    title: 'شهادة ثانية',
    fileName: 'Zertifikat_Test2.png',
    category: 'certificates',
    actionType: 'whatsapp',
    format: 'png',
    textContent: 'test'
  });
  assert.equal(getDownloadedFilesRegistry().length, 2, 'M17: two records registered');
  const clearedCat = await clearDownloadedFilesRegistry('certificates');
  assert.deepEqual(
    clearedCat,
    { removedRecords: 1, filesRemoved: 1, filesLeftBehind: 0 },
    'M17: category clear reports one record + file removed, none left behind'
  );
  assert.deepEqual(
    getDownloadedFilesRegistry().map((r) => r.id),
    [wsRec.id],
    'M17: only the other category remains'
  );
  const clearedAll = await clearDownloadedFilesRegistry();
  assert.deepEqual(
    clearedAll,
    { removedRecords: 1, filesRemoved: 1, filesLeftBehind: 0 },
    'M17: full clear reports the last record + file removed'
  );
  assert.equal(getDownloadedFilesRegistry().length, 0, 'M17: registry empty after full clear');
  assert.ok(certRec2.id, 'M17: second certificate id exists (used above)');

  console.log('✅ All Downloaded Files Delete (M17) Tests Passed!');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
