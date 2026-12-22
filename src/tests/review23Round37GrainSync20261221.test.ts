import assert from 'node:assert/strict';
/** Review23 R37 Grain/Zoom/Sync. Lead: server isBuiltinCurriculumSetId
 * variant-blind vs client R36. Fresh parity sweep found the whole
 * firebaseAdmin server still raw-comparing deleted/archived/revoked/
 * isActive/published/status/allowReplay — a synced variant tombstone
 * (deleted:'نعم', status:'مغلق', published:'لا', isActive:'لا') was
 * served live to students/parents while the client hid it.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round37GrainSync20261221.test.ts */
const mem = new Map<string,string>();
const ls = { getItem:(k:string)=>mem.get(k)??null, setItem:(k:string,v:string)=>{mem.set(k,String(v))},
  removeItem:(k:string)=>{mem.delete(k)}, clear:()=>mem.clear(),
  key:(i:number)=>[...mem.keys()][i]??null, get length(){return mem.size} };
(globalThis as any).localStorage = ls;
let n=0; const ok=(c:any,m:string)=>{assert.ok(c,m);n++};
const eq=(a:any,b:any,m:string)=>{assert.equal(a,b,m);n++};

const srv = await import('../server/firebaseAdmin.js');
const { isBuiltinCurriculumSetId, __isCacheableServerAssignmentForTesting,
  InMemoryAdminFirestore, setAdminFirestoreOverrideForTesting,
  getAuthoritativePublishedSet, saveAuthoritativePublishedSet,
  getAuthoritativeAssignment, getAuthoritativeShortLink,
  hasRevokedShortLinkForAssignment, areCompletedSubmissionsIdentical } = srv as any;

// 1) builtin parity with client (case/fullwidth/ZW/default-id case)
for (const id of ['curric_a1_1','CURRIC_A1_1','ｃｕｒｒｉｃ_a1','cur​ric_a1','SET_DEF_x',' set_def_x '])
  eq(isBuiltinCurriculumSetId(id), true, `builtin ${id}`);
for (const id of ['my_curric_set','custom1','','curriculum_x'])
  eq(isBuiltinCurriculumSetId(id), false, `custom ${id}`);

// 2) cacheable gate: variant tombstones never cached/served as open
const base = { id:'a1', title:'HW', ownerUid:'t1' };
eq(__isCacheableServerAssignmentForTesting({...base}), true, 'live cacheable');
eq(__isCacheableServerAssignmentForTesting({...base, deleted:'false', isActive:'true', status:'open'}), true, 'live spellings cacheable');
for (const extra of [{deleted:'نعم'},{deleted:'yes'},{deleted:1},{deletedAt:'2026-12-01'},
  {revoked:'true'},{isActive:'لا'},{isActive:'false'},{isActive:0},
  {status:'مغلق'},{status:'Closed'},{status:'محذوف'},{status:'deleted'}])
  eq(__isCacheableServerAssignmentForTesting({...base,...extra}), false, `gone ${JSON.stringify(extra)}`);

// seed in-memory store
const db = new InMemoryAdminFirestore();
setAdminFirestoreOverrideForTesting(db);

// 3) published set: variant deleted/archived/unpublished never served;
//    variant published:'نعم' is published (not invisible)
const sets = db.getSetsMap();
sets.set('s-del', { id:'s-del', title:'X', published:true, deleted:'نعم',
  payloadJson: JSON.stringify({id:'s-del',title:'X',published:true}) });
sets.set('s-arch', { id:'s-arch', title:'X', published:true,
  payloadJson: JSON.stringify({id:'s-arch',title:'X',published:true,isArchived:'yes'}) });
sets.set('s-unpub', { id:'s-unpub', title:'X', published:'لا',
  payloadJson: JSON.stringify({id:'s-unpub',title:'X',published:true}) });
sets.set('s-live', { id:'s-live', title:'X', published:'نعم', deleted:'false',
  payloadJson: JSON.stringify({id:'s-live',title:'X',published:'نعم',deleted:'false'}) });
eq(await getAuthoritativePublishedSet('s-del'), null, 'deleted نعم set hidden');
eq(await getAuthoritativePublishedSet('s-arch'), null, 'archived yes set hidden');
eq(await getAuthoritativePublishedSet('s-unpub'), null, 'published لا beats payload true');
const live = await getAuthoritativePublishedSet('s-live');
ok(live && live.published === true, 'published نعم set served published');

// 4) save: builtin variant + archived variant rejected, nothing stored
await assert.rejects(()=>saveAuthoritativePublishedSet({id:'CURRIC_hack',title:'X'},'t1'), /Built-in/, 'builtin variant save rejected'); n++;
await assert.rejects(()=>saveAuthoritativePublishedSet({id:'s-new',title:'X',isArchived:'نعم'},'t1'), /Archived/, 'archived variant save rejected'); n++;
ok(!sets.has('s-new') && ![...sets.keys()].some(k=>/curric/i.test(k)), 'rejected sets not stored');

// 5) assignment decode: variant tombstone canonicalized gone
const asg = db.getAssignmentsMap();
asg.set('a-del', { id:'a-del', ownerUid:'t1', deleted:'نعم', isActive:'true',
  payloadJson: JSON.stringify({id:'a-del',ownerUid:'t1',title:'HW'}) });
asg.set('a-inactive', { id:'a-inactive', ownerUid:'t1', isActive:'لا',
  payloadJson: JSON.stringify({id:'a-inactive',ownerUid:'t1',title:'HW',isActive:'لا'}) });
asg.set('a-live', { id:'a-live', ownerUid:'t1', deleted:'false', isActive:'true',
  payloadJson: JSON.stringify({id:'a-live',ownerUid:'t1',title:'HW',deleted:'false'}) });
const d1 = await getAuthoritativeAssignment('a-del',{bypassCache:true});
ok(d1.deleted === true && d1.isActive === false, 'deleted نعم decoded gone');
const d2 = await getAuthoritativeAssignment('a-inactive',{bypassCache:true});
eq(d2.isActive, false, 'isActive لا decoded inactive');
const d3 = await getAuthoritativeAssignment('a-live',{bypassCache:true});
ok(d3.deleted === false && d3.isActive === true, 'live spellings stay live');

// 6) short link: variant revoked/deleted/inactive/closed never resolves
const links = db.getShortLinksMap();
links.set('AbC123', { assignmentId:'a-live', deleted:'نعم' });
eq((await getAuthoritativeShortLink('AbC123')).status, 'revoked', 'shortlink deleted نعم revoked');
links.set('AbC124', { assignmentId:'a-live', isActive:'لا' });
eq((await getAuthoritativeShortLink('AbC124')).status, 'revoked', 'shortlink isActive لا revoked');
links.set('AbC125', { assignmentId:'a-gone2',
  payloadJson: JSON.stringify({id:'a-gone2',status:'مغلق',setSnapshot:{items:[]}}) });
eq((await getAuthoritativeShortLink('AbC125')).status, 'revoked', 'snapshot status مغلق revoked');
eq(await hasRevokedShortLinkForAssignment('a-live'), true, 'revoked variant link detected');

// 7) completed identity: variant completed status is completed
eq(areCompletedSubmissionsIdentical(
  { status:'Completed', completedAt:'2026-12-21T10:00:00Z', answers:[1] },
  { status:'مكتملة', completedAt:'2026-12-21T10:00:00Z', answers:[1] }), true,
  'completed variants identical');

// 8) sync merge + zoom occurrence status variants
const { isDeletedSyncRecord, isArchivedSyncRecord } = await import('../services/sync/mergeEngine');
for (const st of ['is_deleted','ｄｅｌｅｔｅｄ','gelöscht',' Deleted '])
  eq(isDeletedSyncRecord({status:st}), true, `sync deleted ${st}`);
for (const st of ['is-archived','archiviert','مؤرشف'])
  eq(isArchivedSyncRecord({status:st}), true, `sync archived ${st}`);
eq(isDeletedSyncRecord({status:'scheduled',deleted:'false'}), false, 'sync live stays');
const { selectZoomOccurrenceForReschedule } = await import('../services/zoomService');
const occ = selectZoomOccurrenceForReschedule({ sessionWeekday:1, sessionStartTime:'18:00',
  originalDate:'2026-12-21', originalTime:'18:00', timezone:'Africa/Cairo',
  detail:{ type:8, occurrences:[{occurrenceId:'o1',startTime:'2026-12-21T16:00:00Z',status:'Deleted'}] } as any });
eq(occ.ok, false, 'zoom Deleted occurrence not rescheduled');

console.log(`review23Round37GrainSync20261221: ${n} checks passed`);
