import assert from 'node:assert/strict';
/** Review23 R36 Grain/Zoom/Sync. Leads: aiMeetingExport raw deleted/
 * archived + GrainTitlePicker normTok Arabic. Fresh: zak in export
 * fallbacks, transcript/secret fields spread-persisted on discovered
 * recordings, matchStatus Arabic/variant canonicalization.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round36GrainSync20261221.test.ts */
const mem = new Map<string,string>();
const ls = { getItem:(k:string)=>mem.get(k)??null, setItem:(k:string,v:string)=>{mem.set(k,String(v))},
  removeItem:(k:string)=>{mem.delete(k)}, clear:()=>mem.clear(),
  key:(i:number)=>[...mem.keys()][i]??null, get length(){return mem.size} };
(globalThis as any).localStorage = ls;
(globalThis as any).window = { localStorage:ls, addEventListener:()=>{}, removeEventListener:()=>{},
  dispatchEvent:()=>true, location:{hostname:'localhost',protocol:'http:',origin:'http://localhost',search:'',pathname:'/'} };
const eq=(a:any,b:any,m:string)=>assert.equal(a,b,m);
let n=0; const ok=(c:any,m:string)=>{assert.ok(c,m);n++};

// --- 1) aiMeetingExport: gone variants everywhere, live 'false' stays ---
const { buildAllMeetingsExportForAi } = await import('../services/aiMeetingExportService');
const ref = new Date(2026,11,21,8,0,0); // Mon 2026-12-21 Cairo
const grp=(id:string,extra:any={}):any=>({id,name:id,type:'online',status:'active',
  schedules:[{day:'Mo',time:'18:00'}],lessonDurationMinutes:60,scheduleRecurrence:'weekly',...extra});
const lesson=(id:string,groupId:string,extra:any={}):any=>({id,groupId,date:'2026-12-21',time:'18:00',
  status:'scheduled',type:'online',durationMinutes:60,...extra});
const out = buildAllMeetingsExportForAi({ referenceDate:ref, horizonDays:7,
  groups:[grp('live',{deleted:'false',archived:'false'}),
    grp('g-arch-str',{archived:'true'}), grp('g-arch-ar',{status:'مؤرشف'}),
    grp('g-del-str',{deleted:'yes'}), grp('g-del-at',{deletedAt:'2026-12-01'}),
    grp('g-isarch',{isArchived:1}), grp('g-arch-at',{archivedAt:1765000000000})],
  lessons:[lesson('l-live','live',{deleted:'false',
      meetingLink:'https://zoom.us/j/88123456789?pwd=joinpw&zak=HOSTSECRET36'}),
    lesson('l-arch','g-arch-str'), lesson('l-ardel','live',{time:'19:00',status:'ملغاة'}),
    lesson('l-done','live',{time:'20:00',status:'مكتملة'}),
    lesson('l-delstr','live',{time:'21:00',deleted:'true'}),
    lesson('l-isdel','live',{time:'22:00',isDeleted:true})],
  students:[{id:'s1',name:'Live Kid',groupId:'live',deleted:'false'} as any,
    {id:'s2',name:'Arch Kid',groupId:'live',archived:'true'} as any,
    {id:'s3',name:'ArArch Kid',groupId:'live',status:'مؤرشف'} as any],
  groupWeeklySessions:[{id:'ws-gone',groupId:'live',weekday:1,startTime:'18:00',deleted:'true',
    zoomJoinUrl:'https://zoom.us/j/99999999999?zak=GONESECRET',standardizedTitle:'Gone Title'} as any],
  zoomMeetingRecords:[{id:'zr-gone',sessionId:'ws-gone',status:'محذوف',
    joinUrl:'https://zoom.us/j/88888888888?zak=RECSECRET'} as any],
});
const ids = out.meetings.map(m=>m.id);
ok(ids.includes('l-live'),'live deleted:false lesson exported');
for (const gone of ['l-arch','l-ardel','l-done','l-delstr','l-isdel'])
  ok(!ids.includes(gone),`${gone} excluded`);
const live = out.meetings.find(m=>m.id==='l-live')!;
ok(live.studentName?.includes('Live Kid'),'live student named');
ok(!live.studentName?.includes('Arch Kid') && !live.studentName?.includes('ArArch'),
  'archived variant students unnamed');
ok(!JSON.stringify(out).includes('HOSTSECRET36'),'zak stripped from export join url');
ok(!JSON.stringify(out).includes('GONESECRET') && !JSON.stringify(out).includes('RECSECRET'),
  'gone session/record zak never exported');
ok(live.zoomJoinUrl?.includes('pwd=joinpw'),'join pwd kept (intended join credential)');
ok(live.title!=='Gone Title','deleted:true weekly session not matched');
// horizon poison: NaN/Infinity must not produce Invalid range / empty export
for (const h of [Number.NaN, Number.POSITIVE_INFINITY]) {
  const o2 = buildAllMeetingsExportForAi({referenceDate:ref,horizonDays:h,
    groups:[grp('live')],lessons:[lesson('l-live','live')]});
  ok(o2.meetings.length>=1 && /^\d{4}-\d{2}-\d{2}$/.test(o2.rangeEndDate),`horizon ${h} sane`);
}
// duration Arabic/grouped string + updatedAt shapes in slot dedupe
const o3 = buildAllMeetingsExportForAi({referenceDate:ref,horizonDays:7,groups:[grp('live')],
  lessons:[lesson('dup-old','live',{durationMinutes:'٤٥',updatedAt:'2026-12-20T00:00:00Z',title:'Old'}),
           lesson('dup-new','live',{durationMinutes:'٤٥',updatedAt:{seconds:1797897600},title:'New'})]});
eq(o3.meetings.filter(m=>m.date==='2026-12-21').length,1,'slot deduped');
eq(o3.meetings[0].title,'New','Firestore-seconds updatedAt wins dedupe');
eq(o3.meetings[0].durationMinutes,45,'Arabic-digit duration read');

// --- 2) GrainTitlePicker Arabic normTok + belongsElsewhere variants ---
const { findTrustedGrainRecordingForLesson, findAllPairedGrainRecordings } =
  await import('../components/GrainTitlePicker');
const rec=(id:string,extra:any={}):any=>({id,title:'Monday - 18:00 - live',
  startDatetime:'2026-12-21T16:00:00Z',recordingUrl:`https://grain.com/share/${id}`,
  matchStatus:'automatically_matched',matchReasons:[],...extra});
const L={id:'l-live',groupId:'live',date:'2026-12-21',time:'18:00'};
for (const ms of ['تمت المطابقة تلقائياً','مطابقة تلقائية','Automatically-Matched',' automatically matched ']) {
  const t=findTrustedGrainRecordingForLesson(
    [rec('r1',{matchStatus:ms,confirmedLessonId:' l-live ',cancelledLessonId:'  '})],L);
  eq(t?.id,'r1',`trusted matchStatus ${ms}`); n++;
}
eq(findTrustedGrainRecordingForLesson(
  [rec('r2',{matchStatus:'مرتبط بالفعل',confirmedLessonId:'l-live'})],L)?.id,'r2','already_linked Arabic'); n++;
eq(findTrustedGrainRecordingForLesson(
  [rec('r3',{matchStatus:'مطابقة قوية',suggestedLessonId:'l-live'})],L)?.id,'r3','strong_match Arabic'); n++;
// standardized-session Arabic status
eq(findTrustedGrainRecordingForLesson(
  [rec('r4',{matchStatus:'تمت المطابقة تلقائيا',matchedGroupId:'live',matchedSessionId:'ws1'})],L)?.id,
  'r4','standardized Arabic auto-match'); n++;
// pair leak: other-lesson suggestion in variant spelling must exclude
const p1=rec('p1',{confirmedLessonId:'l-live',detectedPartSlot:'الجزء الأول'});
const leak=rec('p2',{startDatetime:'2026-12-21T16:45:00Z',detectedPartSlot:'الجزء الثاني',
  pairedRecordingId:'p1',suggestedLessonId:' other-lesson ',matchStatus:'Automatically-Matched'});
assert.deepEqual(findAllPairedGrainRecordings([p1,leak],p1,L).map(r=>r.id),[],
  'variant other-lesson pair leak excluded'); n++;
const part2=rec('p3',{startDatetime:'2026-12-21T16:45:00Z',detectedPartSlot:'جزء ٢',
  confirmedLessonId:'l-live'});
assert.deepEqual(findAllPairedGrainRecordings([p1,part2],p1,L).map(r=>r.id),['p3'],
  'Arabic part2 paired'); n++;

// --- 3) grainService hydrate: canonical matchStatus, no transcript/secret persist ---
const grain = await import('../services/grainService');
grain.saveDiscoveredGrainRecordings([
  rec('g1',{matchStatus:'تمت المطابقة تلقائياً',detectedPartSlot:'الجزء الثاني',
    transcript:'SECRET TRANSCRIPT',plainText:'SECRET PLAIN',utterances:[{speaker:'x',text:'SECRET UTT'}],
    transcriptText:'SECRET TT',zak:'HOSTSECRET',token:'GRAINTOKEN',apiKey:'KEYSECRET'}),
  rec('g2',{matchStatus:'غير مرتبط'}), rec('g3',{matchStatus:'junk-status'}),
] as any);
const loaded = grain.loadDiscoveredGrainRecordings({includeRemoved:true});
const g1=loaded.find(r=>r.id==='g1') as any;
eq(g1?.matchStatus,'automatically_matched','Arabic matchStatus canonical on hydrate'); n++;
eq(g1?.detectedPartSlot,'part2','Arabic part slot canonical on hydrate'); n++;
eq(loaded.find(r=>r.id==='g2')?.matchStatus,'unmatched','Arabic unmatched canonical'); n++;
eq(loaded.find(r=>r.id==='g3')?.matchStatus,'unmatched','unknown matchStatus fail-closed unmatched'); n++;
const persisted=[...mem.values()].join('\n');
for (const s of ['SECRET TRANSCRIPT','SECRET PLAIN','SECRET UTT','SECRET TT','HOSTSECRET','GRAINTOKEN','KEYSECRET'])
  ok(!persisted.includes(s),`never persisted: ${s}`);
ok(!('transcript' in g1) && !('plainText' in g1),'transcript fields stripped in memory copy');

// --- 4) library entries Arabic matchStatus recognized ---
const { buildGrainLibraryEntries } = await import('../services/grainRecordingStatus');
const entries=buildGrainLibraryEntries({recordings:[rec('e1',{matchStatus:'مرتبط بالفعل',
  confirmedLessonId:'l-live'})],lessons:[lesson('l-live','live')],groups:[grp('live')]});
eq(entries.length,1,'library entry built'); n++;
eq(entries[0].recognition.source,'linked_lesson','Arabic already_linked recognized in library'); n++;

console.log(`review23Round36GrainSync OK (${n} checks)`);
