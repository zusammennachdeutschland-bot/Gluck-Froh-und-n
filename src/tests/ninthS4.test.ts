import assert from 'node:assert/strict';
import {
  mergeConcurrentEntityFields,
  mergeIdKeyedArrays
} from '../services/sync/mergeEngine.js';

// N9-S4: concurrent edits to the same Lernstudio set on two devices lose
// one side's words entirely (whole-array last-write-wins on `items`).

console.log('--- Running Ninth-Pass S4 Unit Tests (N9-S4) ---');

type SetRec = {
  id: string;
  title: string;
  items: { id: string; german: string; arabic: string }[];
  updatedAt: number;
  originRevision: number;
};

const baseItems = [
  { id: 'w1', german: 'die Katze', arabic: 'القطة' },
  { id: 'w2', german: 'der Hund', arabic: 'الكلب' }
];

// --- direct array merge: add on one side + edit on the other, both kept ---
const localArr = [
  { id: 'w1', german: 'die Katze', arabic: 'القطة' },
  { id: 'w2', german: 'der Hund', arabic: 'الكلب' },
  { id: 'w3', german: 'der Vogel', arabic: 'الطائر' } // added on phone
];
const incomingArr = [
  { id: 'w1', german: 'die Katze', arabic: 'القطة — مصححة' }, // edited on tablet
  { id: 'w2', german: 'der Hund', arabic: 'الكلب' }
];
const merged = mergeIdKeyedArrays(localArr, incomingArr, 'remote');
assert.deepEqual(
  merged.merged.map((w) => w.id),
  ['w1', 'w2', 'w3'],
  'N9-S4: the phone-added word survives alongside the tablet edit (winner order + loser-only items appended)'
);
assert.equal(
  merged.merged.find((w) => w.id === 'w1')?.arabic,
  'القطة — مصححة',
  'N9-S4: the newer (winner) edit to the shared word wins'
);
assert.equal(merged.changed, true, 'merge reports a change vs the winner array');

// --- same-id edit on both sides without a base: winner wins, loser fields rescued when winner left them empty ---
const bothEdited = mergeIdKeyedArrays(
  [{ id: 'w1', german: 'die Katze', arabic: '' }],
  [{ id: 'w1', german: 'die Katze', arabic: 'القطة' }],
  'local'
);
assert.equal(
  bothEdited.merged[0].arabic,
  'القطة',
  'N9-S4: a non-empty loser field the winner left empty is rescued'
);

// --- with a base: a delete on the winner side stays deleted ---
const withBase = mergeIdKeyedArrays(
  [
    { id: 'w1', german: 'die Katze', arabic: 'القطة' }
    // w2 deleted locally
  ],
  [
    { id: 'w1', german: 'die Katze', arabic: 'القطة' },
    { id: 'w2', german: 'der Hund', arabic: 'الكلب' } // unchanged on loser
  ],
  'local',
  baseItems
);
assert.deepEqual(
  withBase.merged.map((w) => w.id),
  ['w1'],
  'N9-S4: an item the winner deleted (in base, unchanged on loser) stays deleted'
);

// --- with a base: delete-vs-edit conflict keeps the edit ---
const deleteVsEdit = mergeIdKeyedArrays(
  [
    { id: 'w1', german: 'die Katze', arabic: 'القطة' }
    // w2 deleted locally
  ],
  [
    { id: 'w1', german: 'die Katze', arabic: 'القطة' },
    { id: 'w2', german: 'der Hund', arabic: 'الكلب — مصححة' } // edited on loser
  ],
  'local',
  baseItems
);
assert.deepEqual(
  deleteVsEdit.merged.map((w) => w.id),
  ['w1', 'w2'],
  'N9-S4: an item edited on the loser survives the winner-side delete'
);

// --- end-to-end through mergeConcurrentEntityFields: the reported case ---
// Phone adds w3 (stamped later), tablet fixes w1's arabic (stamped earlier).
// The winner here is the tablet side ('remote'): its array lacks the
// phone-added word, so the merge must rescue w3 from the loser.
// Old code: the later whole-array stamp won and one side's words vanished.
const localSet: SetRec = {
  id: 'set_tiere',
  title: 'الحيوانات',
  items: localArr,
  updatedAt: 2000,
  originRevision: 5
};
const incomingSet: SetRec = {
  id: 'set_tiere',
  title: 'الحيوانات',
  items: incomingArr,
  updatedAt: 1000,
  originRevision: 4
};
// Simulate the field stamps stampFieldTimestamps would produce: both sides
// changed `items`, local later.
(localSet as any)._fieldUpdatedAt = { items: 2000 };
(incomingSet as any)._fieldUpdatedAt = { items: 1000 };

const fieldMerged = mergeConcurrentEntityFields(localSet, incomingSet, 'remote');
const mergedIds = (fieldMerged.merged.items as { id: string }[]).map((w) => w.id);
assert.deepEqual(
  mergedIds,
  ['w1', 'w2', 'w3'],
  'N9-S4: field merge keeps BOTH the phone-added word and the tablet edit instead of whole-array last-write-wins'
);
assert.equal(
  (fieldMerged.merged.items as { id: string; arabic: string }[]).find((w) => w.id === 'w1')?.arabic,
  'القطة — مصححة',
  'N9-S4: the winner-side edit to the shared word is kept in the merged array'
);
assert.equal(
  fieldMerged.usedFieldMerge,
  true,
  'N9-S4: the array merge is reported as a field merge (not a silent winner-takes-all)'
);

// --- no-op case: identical arrays merge to the same array ---
const identical = mergeConcurrentEntityFields(
  { ...localSet, items: baseItems },
  { ...incomingSet, items: baseItems },
  'local'
);
assert.deepEqual(
  (identical.merged.items as { id: string }[]).map((w) => w.id),
  ['w1', 'w2'],
  'identical item arrays stay identical'
);

console.log('All Ninth-Pass S4 tests passed.');
