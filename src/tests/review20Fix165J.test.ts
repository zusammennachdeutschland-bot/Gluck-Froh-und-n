import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  contactsSyncService,
  mergeContactNote,
} from '../services/contactsSyncService';
import {
  confirmRemainderBlock,
  createMemoryDetectionStore,
  detectedTransferKey,
  familyStudentsFor,
  ingestParsedTransfers,
  markDetectedConfirmed,
  suggestStudentForTransfer,
} from '../services/autoPaymentDetectionService';
import {
  __redactLiveLinksFromTextForTesting,
  __stripCredentialKeysForTesting,
} from '../api/mcpServer';

// FIX165 team J: team15 (MCP/API/security) + team23 (contacts/SMS).
// Run: TZ=Africa/Cairo npx tsx src/tests/review20Fix165J.test.ts
// Not wired into package.json (parallel-team rule: no package.json edit).

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
const check = (name: string, fn: () => void | Promise<void>) => Promise.resolve()
  .then(fn)
  .then(() => { passed += 1; console.log(`  ✓ ${name}`); });

const student = (over: Record<string, unknown> = {}): any => ({
  id: 's1',
  name: 'Ahmed Ali',
  certificateName: 'Ahmed Ali',
  grade: 'Grade 4',
  parentPhone: '+201012345678',
  parentName: 'Mona Ali',
  status: 'active',
  ...over,
});

// ------------------------------------------------------------- team15 P2
await check('team15 P2: own-data Firestore writes + relay POST are teacher-pinned', () => {
  const rules = read('firestore.rules');
  for (const coll of ['lernstudio_sets', 'finance_snapshots', 'workspace_chunks', 'user_workspaces']) {
    assert.ok(rules.includes(`match /${coll}`), `${coll} rule exists`);
  }
  // No create/update left on bare isSignedIn()/isOwner() for those surfaces.
  assert.ok(!/allow create: if isSignedIn\(\)\s*\n\s*&& isValidId\(setId\)/.test(rules), 'set drafts teacher-only');
  assert.ok(rules.includes('allow create: if isTeacher()\n        && isValidId(ownerUid)'), 'finance create teacher-only');
  assert.ok(rules.includes('incoming().accounts.size() <= 200'), 'finance accounts capped');
  assert.ok(rules.includes('allow create: if isTeacher()\n        && isValidId(chunkId)'), 'workspace_chunks create teacher-only');
  assert.ok(rules.includes('allow create: if isOwner(uid) && isTeacher()'), 'user_workspaces create teacher-only');
  const api = read('src/api/expressApp.ts');
  const postAt = api.indexOf("if (req.method === 'POST') {\n    // FIX165-J");
  assert.ok(postAt > 0 && api.slice(postAt, postAt + 700).includes('isTeacherPublishAllowed(authenticatedUid)'),
    'relay POST gated by teacher check');
});

// ------------------------------------------------------------- team15 P3a
await check('team15 P3: App Check debug token read is DEV-gated for dead-code elimination', () => {
  const src = read('src/services/aiLogicService.ts');
  assert.ok(src.includes('if (!import.meta.env.DEV) return undefined;'), 'literal DEV gate');
  assert.ok(src.includes('readEnvValue(import.meta.env.VITE_APPCHECK_DEBUG_TOKEN)'), 'literal token read inside gate');
});

// ------------------------------------------------------------- team15 P3b
await check('team15 P3: export stripping covers credential key/label variants', () => {
  const stripped: any = __stripCredentialKeysForTesting({
    apiKey: 'aaaa1111bbbb',
    nested: { accessToken: 'cccc2222dddd', refreshToken: 'eeee3333ffff', clientSecret: 'gggg4444hhhh', privateKey: 'iiii5555jjjj', password: 'kkkk6666llll', keep: 'visible' },
    note: 'accessToken: cccc2222dddd and clientSecret=gggg4444hhhh and "refreshToken": "eeee3333ffff" end',
  });
  assert.equal(stripped.apiKey, undefined);
  assert.deepEqual(Object.keys(stripped.nested), ['keep']);
  assert.ok(!stripped.note.includes('cccc2222dddd'), 'camelCase label redacted');
  assert.ok(!stripped.note.includes('gggg4444hhhh'), 'clientSecret label redacted');
  assert.ok(!stripped.note.includes('eeee3333ffff'), 'quoted JSON label redacted');
  // Structural `tokens` section survives; credential keys inside rows don't.
  const section: any = __stripCredentialKeysForTesting({ tokens: [{ token: 'tokvalue123', studentId: 's1' }] });
  assert.deepEqual(section.tokens, [{ studentId: 's1' }]);
  const text = __redactLiveLinksFromTextForTesting('my_api_key: zzzz7777yyyy done');
  assert.ok(!text.includes('zzzz7777yyyy'), 'snake_case api_key label redacted');
});

// ------------------------------------------------------------- team23 P3-9 (note merge)
await check('team23 P3-9: note merge appends, never overwrites', () => {
  assert.equal(mergeContactNote('address: Nasr City', 'Glück note'), 'address: Nasr City\nGlück note');
  assert.equal(mergeContactNote('x\nGlück note', 'Glück note'), 'x\nGlück note');
  assert.equal(mergeContactNote('', 'Glück note'), 'Glück note');
  assert.equal(mergeContactNote('keep me', ''), 'keep me');
  const java = read('android/app/src/main/java/com/glueck/app/ContactsManagerPlugin.java');
  assert.ok(java.includes('mergeContactNote(existingNote, note.trim())'), 'native merge on update');
  assert.ok(java.includes('contactMap.get(cId).put("note", noteText)'), 'getContacts reads notes back');
});

// ------------------------------------------------------------- team23 P2-1
await check('team23 P2-1: standardized follows current name vs current proposal; failures not recorded', async () => {
  contactsSyncService.resetWebSimulation();
  const s4 = student();
  const audit1 = await contactsSyncService.runAudit([s4]);
  const dup = audit1.items.find((i) => i.id === 'sim_duplicate_1');
  assert.ok(dup, 'simulated duplicate exists');
  const res = await contactsSyncService.executeUpdates([dup!]);
  assert.equal(res.updatedCount, 1);
  const audit2 = await contactsSyncService.runAudit([s4]);
  assert.equal(audit2.items.find((i) => i.id === 'sim_duplicate_1')?.status, 'ALREADY_STANDARDIZED');
  // Proposal changes (Klasse promotion): must be proposed again.
  const audit3 = await contactsSyncService.runAudit([student({ grade: 'Grade 5' })]);
  const promoted = audit3.items.find((i) => i.id === 'sim_duplicate_1');
  assert.notEqual(promoted?.status, 'ALREADY_STANDARDIZED', 'promotion re-proposes');
  assert.ok(promoted?.proposedName.includes('Klasse 5'));
  // A failed rename (unknown contact) counts as failed, not standardized.
  const ghost: any = { ...dup, id: 'ghost', contactId: 'ghost', status: 'NEEDS_UPDATE' };
  const failRes = await contactsSyncService.executeUpdates([ghost]);
  assert.equal(failRes.updatedCount, 0);
  assert.equal(failRes.failedCount, 1);
});

// ------------------------------------------------------------- team23 P3-8
await check('team23 P3-8: AMBIGUOUS never renamed by executeUpdates; UI selection locked', async () => {
  contactsSyncService.resetWebSimulation();
  const audit = await contactsSyncService.runAudit([student()]);
  const item: any = { ...audit.items[0], status: 'AMBIGUOUS' };
  const res = await contactsSyncService.executeUpdates([item]);
  assert.equal(res.updatedCount, 0);
  assert.equal(res.failedCount, 1);
  const modal = read('src/components/ContactsUnificationModal.tsx');
  assert.ok(modal.includes("item.status !== 'AMBIGUOUS'"), 'select-all excludes AMBIGUOUS');
  assert.ok(modal.includes("disabled={item.status === 'MISSING_ENGLISH_NAME' || item.status === 'AMBIGUOUS'}"), 'checkbox disabled');
});

// ------------------------------------------------------------- team23 P2-3 (dedup)
await check('team23 P2-3: createContact dedups by phone key instead of duplicating', async () => {
  contactsSyncService.resetWebSimulation();
  const s = student();
  await contactsSyncService.runAudit([s]); // seeds simulation with the parent contact
  const before = (await contactsSyncService.fetchRawContacts([s])).length;
  const res = await contactsSyncService.createContact({
    displayName: "Ahmed Ali's Mom - Klasse 4",
    phoneNumber: '01012345678', // local format of the same +20 number
  });
  assert.equal(res.success, true);
  assert.equal(res.existed, true, 'existing contact updated, not duplicated');
  const after = (await contactsSyncService.fetchRawContacts([s])).length;
  assert.equal(after, before, 'no new contact inserted');
  const batch = await contactsSyncService.batchCreateContacts([
    { displayName: "Ahmed Ali's Mom - Klasse 4", phoneNumber: '+201012345678' },
    { displayName: "Ahmed Ali's Mom - Klasse 4", phoneNumber: '01012345678' },
  ]);
  assert.equal(batch.failedCount, 0);
  assert.equal((await contactsSyncService.fetchRawContacts([s])).length, before, 'batch also deduped');
  const modal = read('src/components/StudentPhoneSyncModal.tsx');
  assert.ok(modal.includes('getPhoneMatchKey(phoneInputs[s.id]) !== getPhoneMatchKey(s.studentPhone'), 'normalized unsaved check');
  assert.ok(modal.includes('scanFailed'), 'scan failure surfaced + batch blocked');
});

// ------------------------------------------------------------- team23 P2-2
await check('team23 P2-2: roster audit sees all students; DUPLICATE actionable', async () => {
  contactsSyncService.resetWebSimulation();
  const roster = [student()];
  const sibling = student({ id: 's2', name: 'Mariam Ali', certificateName: 'Mariam Ali', grade: 'Grade 2' });
  await contactsSyncService.runAudit([roster[0], sibling]); // seed simulation
  const res = await contactsSyncService.auditRosterContacts(roster, [roster[0], sibling]);
  const names = [...res.needsUpdate, ...res.alreadyStandardized].map((n) => n.item.proposedName);
  assert.ok(names.some((n) => n.includes('Mariam')), `sibling in proposal: ${names.join(' | ')}`);
  assert.ok(res.needsUpdate.some((n) => n.item.status === 'DUPLICATE_ON_PHONE'), 'duplicate included in needsUpdate');
  for (const f of ['src/components/NewGroupContactsPromptModal.tsx', 'src/components/AiImportModal.tsx']) {
    assert.ok(read(f).includes('allStudents)'), `${f} passes all students`);
  }
});

// ------------------------------------------------------------- team23 P3-7
await check('team23 P3-7: web simulation labeled in both modals, synced keys not persisted on web', () => {
  for (const f of ['src/components/StudentPhoneSyncModal.tsx', 'src/components/NewGroupContactsPromptModal.tsx']) {
    assert.ok(read(f).includes('محاكاة'), `${f} labels simulation`);
  }
  const modal = read('src/components/StudentPhoneSyncModal.tsx');
  assert.ok(modal.includes('never persist simulation state on web'), 'no fake persisted state');
});

// ------------------------------------------------------------- team23 P2-4
await check('team23 P2-4: wallet sender phone matches +20-stored parent phone; mixed-format siblings one family', () => {
  const s = student(); // parentPhone +201012345678
  const suggestion = suggestStudentForTransfer(
    { source: 'vodafonecash', senderPhone: '01012345678', senderNameNormalized: '' } as any,
    [s],
    []
  );
  assert.equal(suggestion.studentId, 's1');
  const siblingLocal = student({ id: 's2', parentPhone: '01012345678' });
  const family = familyStudentsFor('s1', [s, siblingLocal]);
  assert.deepEqual(family.map((f) => f.id).sort(), ['s1', 's2']);
});

// ------------------------------------------------------------- team23 P2-5
await check('team23 P2-5: confirm blocked while remainder unrecorded / amount fully recorded', () => {
  const c1: any = { id: 'c1', studentId: 's1', amountDue: 600 };
  const c2: any = { id: 'c2', studentId: 's1', amountDue: 600 };
  const partial: any = { amount: 1200, recordedAllocations: [{ cycleId: 'c1', studentId: 's1', amount: 600 }] };
  assert.equal(confirmRemainderBlock(partial, [c1]), 'unrecorded-remainder');
  assert.equal(confirmRemainderBlock(partial, [c1, c2]), null);
  const full: any = { amount: 600, recordedAllocations: [{ cycleId: 'c1', studentId: 's1', amount: 600 }] };
  assert.equal(confirmRemainderBlock(full, [c1, c2]), 'already-fully-recorded');
  assert.equal(confirmRemainderBlock({ amount: 600 } as any, [c1]), null);
  const card = read('src/components/finance/AutoPaymentDetectionCard.tsx');
  assert.ok(card.includes('confirmRemainderBlock(transfer, selected)'), 'card guards confirm');
});

// ------------------------------------------------------------- team23 P3-6
await check('team23 P3-6: dedup/id namespaced by channel; legacy bare entries still match', async () => {
  const store = createMemoryDetectionStore();
  const base = {
    amount: 500, senderName: 'X', senderNameNormalized: 'x',
    reference: '123456', transferDateIso: '2026-12-01T10:00:00', senderId: 'VF',
  };
  const first = await ingestParsedTransfers(store, [{ ...base, source: 'vodafonecash' } as any], [], []);
  const second = await ingestParsedTransfers(store, [{ ...base, source: 'instapay' } as any], [], []);
  const dupe = await ingestParsedTransfers(store, [{ ...base, source: 'vodafonecash' } as any], [], []);
  assert.equal(first.added, 1);
  assert.equal(second.added, 1, 'same reference, other channel = new transfer');
  assert.equal(dupe.duplicates, 1, 'same channel+reference = duplicate');
  const list = await store.loadDetected();
  assert.deepEqual(list.map((d) => d.id).sort(), ['instapay:123456', 'vodafonecash:123456']);
  await markDetectedConfirmed(store, detectedTransferKey('instapay', '123456'));
  const after = await store.loadDetected();
  assert.equal(after.find((d) => d.source === 'instapay')?.status, 'confirmed');
  assert.equal(after.find((d) => d.source === 'vodafonecash')?.status, 'pending', 'other channel untouched');
  // Legacy bare-id entry: bare key still confirms it.
  const legacy = createMemoryDetectionStore({
    detected: [{ id: 'ref9', reference: 'REF9', source: 'instapay', amount: 100, status: 'pending', detectedAtMs: Date.now() } as any],
  });
  await markDetectedConfirmed(legacy, 'REF9');
  assert.equal((await legacy.loadDetected())[0].status, 'confirmed');
  const card = read('src/components/finance/AutoPaymentDetectionCard.tsx');
  assert.ok(card.includes('markDetectedConfirmed(activeStore, transfer.id)'), 'card passes namespaced id');
});

console.log(`\nreview20Fix165J: ${passed} checks passed`);
