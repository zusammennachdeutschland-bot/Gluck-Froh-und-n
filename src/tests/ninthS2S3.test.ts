import assert from 'node:assert/strict';
import {
  mergeBackupPayloadIntoWorkspace,
  isLernstudioSetPristine
} from '../utils/backupEngine.js';
import { DEFAULT_LERNSTUDIO_SETS } from '../data/defaultLernstudioSets.js';
import { loadDefaultLernstudioSets } from '../shared/defaultLernstudioSetsLoader.js';
// Defaults lazy-load in the app; prime so pristine/restore merges see them.
await loadDefaultLernstudioSets();

// N9-S2: restoring a backup strips embedded images from learning sets
// (local and incoming) — a restore must reproduce the backup, not mutate
// live data.
// N9-S3: restoring a backup silently reverts teacher edits to built-in
// curriculum sets to pristine defaults.

console.log('--- Running Ninth-Pass S2/S3 Unit Tests (N9-S2, N9-S3) ---');

const DATA_IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const mediaSet: any = {
  id: 'custom_media',
  title: 'صور',
  level: 'A1',
  topic: 'general',
  difficulty: 'easy',
  items: [
    { id: 'it_a', german: 'die Katze', arabic: 'القطة', imageUrl: DATA_IMG },
    { id: 'it_b', german: 'der Hund', arabic: 'الكلب', audioUrl: 'data:audio/mp3;base64,AAAA' }
  ],
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: 1000
};

const localWorkspace: any = {
  groups: [],
  students: [],
  lessons: [],
  payments: [],
  recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [] },
  lernstudioSets: [mediaSet]
};

// --- N9-S2a: a restore that does NOT contain the set must leave the LOCAL
// set (with its embedded media) untouched ---
const untouched = mergeBackupPayloadIntoWorkspace(localWorkspace, {
  version: '2.0.0',
  data: { groups: [], students: [], lessons: [], payments: [], lernstudioSets: [] }
});
assert.equal(untouched.isValid, true, 'restore without sets stays valid');
const keptLocal = (untouched.mergedWorkspace.lernstudioSets as any[]).find(
  (s) => s.id === 'custom_media'
);
assert.ok(keptLocal, 'local media set survives a restore');
assert.equal(
  keptLocal.items[0].imageUrl,
  DATA_IMG,
  'N9-S2: local embedded item imageUrl survives restore (was stripped)'
);
assert.equal(
  keptLocal.items[1].audioUrl,
  'data:audio/mp3;base64,AAAA',
  'N9-S2: local embedded item audioUrl survives restore (was stripped)'
);

// --- N9-S2b: media inside the BACKUP itself is reproduced verbatim ---
const incomingOnly = mergeBackupPayloadIntoWorkspace(
  {
    groups: [],
    students: [],
    lessons: [],
    payments: [],
    recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [] },
    lernstudioSets: []
  } as any,
  {
    version: '2.0.0',
    data: {
      groups: [],
      students: [],
      lessons: [],
      payments: [],
      lernstudioSets: [mediaSet]
    }
  }
);
assert.equal(incomingOnly.isValid, true, 'restore with a media set stays valid');
const keptIncoming = (incomingOnly.mergedWorkspace.lernstudioSets as any[]).find(
  (s) => s.id === 'custom_media'
);
assert.ok(keptIncoming, 'incoming media set is restored');
assert.equal(
  keptIncoming.items[0].imageUrl,
  DATA_IMG,
  'N9-S2: incoming embedded item imageUrl survives restore (was stripped)'
);

// --- N9-S3: a teacher edit to a built-in set survives restore ---
const pristine = DEFAULT_LERNSTUDIO_SETS[0];
assert.ok(pristine, 'a pristine default set exists for the test');
assert.equal(
  isLernstudioSetPristine(pristine),
  true,
  'N9-S3: an untouched default is pristine'
);
assert.equal(
  isLernstudioSetPristine({ ...pristine, updatedAt: Date.now(), version: 99 }),
  true,
  'N9-S3: a mere re-save (new updatedAt/version, same content) is still pristine'
);
const editedBuiltin: any = {
  ...pristine,
  title: `${pristine.title} (fixed typo)`,
  items: [
    { ...(pristine.items?.[0] || {}), arabic: 'مرحباً — تم التصحيح' },
    ...(pristine.items || []).slice(1)
  ],
  updatedAt: Date.now()
};
assert.equal(
  isLernstudioSetPristine(editedBuiltin),
  false,
  'N9-S3: a content edit to a built-in is NOT pristine'
);

const editedRestore = mergeBackupPayloadIntoWorkspace(
  {
    groups: [],
    students: [],
    lessons: [],
    payments: [],
    recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [] },
    lernstudioSets: [editedBuiltin]
  } as any,
  {
    version: '2.0.0',
    data: {
      groups: [],
      students: [],
      lessons: [],
      payments: [],
      lernstudioSets: [editedBuiltin]
    }
  }
);
assert.equal(editedRestore.isValid, true, 'restore with an edited built-in stays valid');
const keptEdited = (editedRestore.mergedWorkspace.lernstudioSets as any[]).find(
  (s) => s.id === pristine.id
);
assert.ok(keptEdited, 'edited built-in survives restore');
assert.equal(
  keptEdited.title,
  editedBuiltin.title,
  'N9-S3: the teacher edit to a built-in set is kept (was reverted to the pristine title)'
);
assert.equal(
  keptEdited.items[0].arabic,
  'مرحباً — تم التصحيح',
  'N9-S3: the edited built-in item is kept'
);

// --- N9-S3b: an UNTOUCHED built-in still resolves to the pristine default ---
const pristineRestore = mergeBackupPayloadIntoWorkspace(
  {
    groups: [],
    students: [],
    lessons: [],
    payments: [],
    recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [] },
    lernstudioSets: [pristine]
  } as any,
  {
    version: '2.0.0',
    data: {
      groups: [],
      students: [],
      lessons: [],
      payments: [],
      lernstudioSets: [pristine]
    }
  }
);
const keptPristine = (pristineRestore.mergedWorkspace.lernstudioSets as any[]).find(
  (s) => s.id === pristine.id
);
assert.ok(keptPristine, 'pristine built-in is present after restore');
assert.equal(
  keptPristine.title,
  pristine.title,
  'N9-S3: an untouched built-in still comes back as the pristine default'
);

console.log('All Ninth-Pass S2/S3 tests passed.');
