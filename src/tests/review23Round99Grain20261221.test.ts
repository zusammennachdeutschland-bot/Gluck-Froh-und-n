import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R99 Grain/Zoom/sync/OTA/storage — NEW beyond R98
 * (probe: What we polished together today, اللي عرضناه مع
 * بعض النهاردة, buzzing exercise home, بهي, absolutely
 * electrifying, صلح واجبه, كلمة سر مخزن الأونلاين,
 * jewelerSegment/jewelerTurn, spreaker show, Size of the
 * fresh software build, الثامنة عشرون/وخمسون مساء,
 * Part➿➿2, امتلأت تماما مساحة السخان, erased-wanted/
 * retained-wanted pass as neighbours; kin below failed):
 * (1) title cleaned/washed/dried/ironed/stitched/
 *     embroidered/woven/spun/dyed/printed/photographed/
 *     filmed/recorded/edited/mixed together/in class + اللي
 *     نظفناه/غسلناه/جففناه/كويناه/طرزناه/صبغناه/طبعناه/
 *     صورناه/سجلناه/علقناه/نشرناه مع بعض + نظفناه/غسلناه
 *     النهاردة في الحصة dropped/kept.
 * (2) homework Chirping exercise for home variants labels
 *     kept (Buzzing neighbour).
 * (3) وضيء/وضيئة (+تماما), مشرق/مشرقة, منير/منيرة, ملوث/
 *     ملوثة, نجس/نجسة, دنس/دنسة, absolutely resplendent/
 *     effulgent/luminous/glittering/sparkling/shimmering/
 *     gleaming/abhorrent/odious/execrable/heinous levels
 *     vanished (electrifying neighbour).
 * (4) نظف/غسل/جفف/كوى/خيط/طرز/نسج/صبغ/نشر/علق الواجب
 *     kin unmarked (done); ما نظفش/لسه ما غسلتش/ما جففش/
 *     لسه ما طرزتش/ما صبغش/لسه ما علقتش kin unmarked
 *     (not done).
 * (5) كلمة سر سفينة/طائرة/قطار/حافلة/دراجة/سيارة/مركبة/
 *     زورق/يخت/غواصة/منطاد/مروحية/شاحنة الأونلاين (+ال/
 *     أونلاين kin): leaked Grain+Zoom (+Python).
 * (6) engraver/printer/bookbinder/shoemaker/dressmaker/
 *     milliner/cooper/wheelwright/bricklayer/tiler/
 *     upholsterer/cabinetmaker/joiner/turner/grinder/
 *     polisher/gilder/lapidary/stonecutter Segment/Turn
 *     survived sync/backup privacy sanitize, counts kept
 *     (jeweler neighbour).
 * (7) كلمة سر سفينة/طائرة/قطار/حافلة/دراجة/سيارة/زورق
 *     الأونلاين kin: (Grain+Zoom) label glued; مخزن
 *     neighbour passes.
 * (8) acast/podigee/podcastle/riverside/zencastr/
 *     squadcast/descript/streamyard/restream/rumble/odysee
 *     recording links unharvestable; spreaker neighbour
 *     passes, homepages skipped. Drive material.
 * (9) OTA available/incoming/forthcoming/upcoming/pending/
 *     downloadable/ready/prepared/published/released/
 *     issued/posted software/program/application build/
 *     installer/bundle/archive/distribution/version/
 *     release/package null (fresh software build neighbour).
 * (10) Zoom bare tens عشرين/ثلاثين/أربعين/خمسين (+دقيقة)
 *     fell back to 17:00 (عشرون/وخمسون neighbours pass).
 * (11) mirror 'Gruppe A Part➿➿➿2'/'Teil➿➿➿2' (triple
 *     glyph kin of R98 ➿➿) + Part➰➰➰2/Teil➰➰➰2 +
 *     mixed Part➿➰➿2/Part➰➿➰2 suffix polluted runner
 *     group + Python, dashed and dash-less; core accepted.
 *     '(Part-2)' terminal.
 * (12) storage quota تماما مساحة المصباح/المكنسة/المكواة/
 *     الغلاية/المجفف/العصارة/المطحنة/الشفاط/المدفأة/
 *     المبرد/الفريزر/البوتاجاز permutations unrecognised
 *     (السخان neighbour).
 * (13) tombstone purged/purging/expunged/expunging/
 *     obliterated/obliterating/annihilated/demolished/
 *     demolishing/razed/razing/incinerated-wanted, ممحو/
 *     مزال/مطهر/منظف/مغسول مطلوب(ة) and vaulted/vaulting/
 *     boxed/boxing/crated/packed/packing/bundled/bundling/
 *     stacked/stacking-wanted, معبأ/مغلف/مربوط/مكدس
 *     مطلوب(ة) status sync tombstones resurrected
 *     (erased/retained neighbours).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round99Grain20261221.test.ts */
const mem = new Map<string, string>();
const ls = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); }, clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null, get length() { return mem.size; } };
(globalThis as any).localStorage = ls;
(globalThis as any).window = { localStorage: ls, addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => true, location: { hostname: 'localhost', protocol: 'http:', origin: 'http://localhost', search: '', pathname: '/' } };
(globalThis as any).document = { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: 'visible', hidden: false };
let n = 0; const ok = (c: any, m: string) => { assert.ok(c, m); n++; };
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const SECRET = 'ZZSECRETZZ9';
const comp: any = await import('../services/grainSummaryComposer');
const pad = ['Die Zahlen üben', 'Die Farben lernen'];
for (const v of ['cleaned', 'washed', 'dried', 'ironed',
  'stitched', 'embroidered', 'woven', 'spun', 'dyed', 'printed',
  'photographed', 'filmed', 'recorded', 'edited', 'mixed',
  'polished']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي نظفناه مع بعض النهاردة',
  'اللي غسلناه مع بعض النهاردة',
  'اللي جففناه مع بعض النهاردة',
  'اللي كويناه مع بعض النهاردة',
  'اللي طرزناه مع بعض النهاردة',
  'اللي صبغناه مع بعض النهاردة',
  'اللي طبعناه مع بعض النهاردة',
  'اللي صورناه مع بعض النهاردة',
  'اللي سجلناه مع بعض النهاردة',
  'اللي علقناه مع بعض النهاردة',
  'اللي نشرناه مع بعض النهاردة',
  'اللي نظفناه النهاردة في الحصة',
  'اللي غسلناه النهاردة في الحصة',
  'اللي عرضناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Chirping exercises for home: اكتب الكلمات',
  'Chirping exercise for home: راجع الدرس',
  'Exercise for chirping at home: حل التمرين',
  'Home chirping exercise: ذاكر الكلمات',
  'Chirping homework for home: اكتب الجمل',
  'Chirped exercise for home: راجع الكلمات',
  'Chirping task for home: اكتب الحروف',
  'Chirping assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R99');
for (const l of ['Croaking exercise for home: ذاكر الدرس',
  'Roaring exercise for home: ذاكر الدرس',
  'Growling exercise for home: ذاكر الدرس',
  'Purring exercise for home: ذاكر الدرس',
  'Barking exercise for home: ذاكر الدرس',
  'Meowing exercise for home: ذاكر الدرس',
  'Buzzing exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['وضيء', 'ممتاز'],
  ['وضيئة', 'ممتاز'],
  ['وضيء تماما', 'ممتاز'],
  ['وضيء تماماً', 'ممتاز'],
  ['وضيئة تماما', 'ممتاز'],
  ['وضيئة تماماً', 'ممتاز'],
  ['مشرق', 'ممتاز'],
  ['مشرقة', 'ممتاز'],
  ['منير', 'ممتاز'],
  ['منيرة', 'ممتاز'],
  ['ملوث', 'يحتاج دعم'],
  ['ملوثة', 'يحتاج دعم'],
  ['نجس', 'يحتاج دعم'],
  ['نجسة', 'يحتاج دعم'],
  ['دنس', 'يحتاج دعم'],
  ['دنسة', 'يحتاج دعم'],
  ['absolutely resplendent', 'ممتاز'],
  ['absolutely effulgent', 'ممتاز'],
  ['absolutely luminous', 'ممتاز'],
  ['absolutely glittering', 'ممتاز'],
  ['absolutely sparkling', 'ممتاز'],
  ['absolutely shimmering', 'ممتاز'],
  ['absolutely gleaming', 'ممتاز'],
  ['absolutely abhorrent', 'يحتاج دعم'],
  ['absolutely odious', 'يحتاج دعم'],
  ['absolutely execrable', 'يحتاج دعم'],
  ['absolutely heinous', 'يحتاج دعم'],
  ['absolutely electrifying', 'ممتاز'],
  ['بهي', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['نظف الواجب', 'نظف واجبه', 'نظف واجبها', 'غسل الواجب',
  'جفف الواجب', 'كوى الواجب', 'خيط الواجب', 'طرز الواجب', 'نسج الواجب',
  'صبغ الواجب', 'نشر الواجب', 'علق الواجب', 'صلح واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما نظفش واجبه', 'لسه ما غسلتش الواجب', 'ما جففش واجبه',
  'لسه ما طرزتش الواجب', 'ما صبغش واجبه', 'لسه ما علقتش الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const noun of ['سفينة', 'طائرة', 'قطار', 'حافلة', 'دراجة',
  'سيارة', 'مركبة', 'زورق', 'يخت', 'غواصة', 'منطاد', 'مروحية',
  'شاحنة']) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر مخزن الأونلاين', 'كلمة سر مصنع الأونلاين',
  'كلمة سر قاعة الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر سفينة الأونلاين')
  && pySrc.includes('كلمة سر مخزن الأونلاين'),
  'py sanitize pin R99');
const stems = ['engraver', 'printer', 'bookbinder', 'shoemaker',
  'dressmaker', 'milliner', 'cooper', 'wheelwright', 'bricklayer',
  'tiler', 'upholsterer', 'cabinetmaker', 'joiner', 'turner',
  'grinder', 'polisher', 'gilder', 'lapidary', 'stonecutter',
  'jeweler'];
const entity: any = { keep: 1 };
for (const st of stems) {
  entity[st + 'Segment'] = 'T'; entity[st + 'Turn'] = 'T';
  entity[st + 'SegmentCount'] = 3; entity[st + 'TurnCount'] = 4;
}
const clean = grain.sanitizeEntityForGrainPrivacy(entity);
for (const st of stems) {
  eq(clean[st + 'Segment'], undefined, `privacy ${st}Segment stripped`);
  eq(clean[st + 'Turn'], undefined, `privacy ${st}Turn stripped`);
  eq(clean[st + 'SegmentCount'], 3, `privacy ${st}SegmentCount kept`);
  eq(clean[st + 'TurnCount'], 4, `privacy ${st}TurnCount kept`);
}
eq(clean.keep, 1, 'privacy keep kept');
for (const tpl of ['كلمة سر سفينة الأونلاين: ',
  'كلمة سر السفينة أونلاين: ',
  'كلمة سر طائرة الأونلاين: ',
  'كلمة سر قطار الأونلاين: ',
  'كلمة سر حافلة الأونلاين: ',
  'كلمة سر دراجة الأونلاين: ',
  'كلمة سر سيارة الأونلاين: ',
  'كلمة سر زورق الأونلاين: ',
  'كلمة سر مخزن الأونلاين: ',
  'كلمة سر قاعة الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://acast.com/abc',
  'https://www.acast.com/abc',
  'https://podigee.io/abc',
  'https://podcastle.ai/abc',
  'https://riverside.fm/abc',
  'https://www.riverside.fm/abc',
  'https://zencastr.com/abc',
  'https://squadcast.fm/abc',
  'https://descript.com/abc',
  'https://streamyard.com/abc',
  'https://restream.io/abc',
  'https://rumble.com/abc',
  'https://odysee.com/abc',
  'https://spreaker.com/show/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://acast.com/', 'https://rumble.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['available', 'incoming', 'forthcoming',
  'upcoming', 'pending', 'downloadable', 'ready', 'prepared',
  'published', 'released', 'issued', 'posted']) {
  for (const noun of ['software build', 'program build',
    'application build', 'software installer', 'application installer',
    'software bundle', 'application bundle', 'software archive',
    'application archive', 'software distribution',
    'application distribution', 'software version',
    'software release', 'software package']) {
    const s = `Size of the ${adj} ${noun}: 5 MB`;
    eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
  }
}
eq(ota.otaManifestSizeBytes('Size of the fresh software build: 5 MB'),
  5000000, 'ota size fresh software build neighbour');
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة عشرين مساء'), '20:20', 'الثامنة عشرين مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين مساء'), '20:30', 'الثامنة ثلاثين مساء');
eq(zstd.normalize24HourTime('الثامنة أربعين مساء'), '20:40', 'الثامنة أربعين مساء');
eq(zstd.normalize24HourTime('الثامنة خمسين مساء'), '20:50', 'الثامنة خمسين مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'الثامنة عشرين دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين دقيقة مساء'), '20:30', 'الثامنة ثلاثين دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة أربعين دقيقة مساء'), '20:40', 'الثامنة أربعين دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة خمسين دقيقة مساء'), '20:50', 'الثامنة خمسين دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرون مساء'), '20:20', 'الثامنة عشرون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة وخمسون مساء'), '20:50', 'الثامنة وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➿➿➿2', 'Teil➿➿➿2', 'Part➰➰➰2',
  'Teil➰➰➰2', 'Part➿➰➿2', 'Part➰➿➰2',
  'Part➿➿➿ 2', 'Part ➿➿➿2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➿➿➿2', 'Teil➿➿➿2', 'Part➰➰➰2',
  'Teil➰➰➰2', 'Part➿➰➿2', 'Part➰➿➰2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➿➿➿')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R99');
const storage: any = await import('../services/storageService');
for (const dev of ['المصباح', 'المكنسة', 'المكواة', 'الغلاية',
  'المجفف', 'العصارة', 'المطحنة', 'الشفاط', 'المدفأة', 'المبرد',
  'الفريزر', 'البوتاجاز']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة السخان')), true, 'quota سخان neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['purged-wanted', 'purging-wanted',
  'expunged-wanted', 'expunging-wanted', 'obliterated-wanted',
  'obliterating-wanted', 'annihilated-wanted', 'demolished-wanted',
  'demolishing-wanted', 'razed-wanted', 'razing-wanted',
  'incinerated-wanted',
  'ممحو مطلوب', 'ممحو مطلوبة', 'ممحوة مطلوبة', 'ممحوة مطلوب',
  'مزال مطلوب', 'مزال مطلوبة', 'مزالة مطلوبة', 'مزالة مطلوب',
  'مطهر مطلوب', 'مطهر مطلوبة', 'مطهرة مطلوبة', 'مطهرة مطلوب',
  'منظف مطلوب', 'منظف مطلوبة', 'منظفة مطلوبة', 'منظفة مطلوب',
  'مغسول مطلوب', 'مغسول مطلوبة', 'مغسولة مطلوبة', 'مغسولة مطلوب',
  'erased-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['vaulted-wanted', 'vaulting-wanted',
  'boxed-wanted', 'boxing-wanted', 'crated-wanted', 'packed-wanted',
  'packing-wanted', 'bundled-wanted', 'bundling-wanted',
  'stacked-wanted', 'stacking-wanted',
  'معبأ مطلوب', 'معبأ مطلوبة', 'معبأة مطلوبة', 'معبأة مطلوب',
  'مغلف مطلوب', 'مغلف مطلوبة', 'مغلفة مطلوبة', 'مغلفة مطلوب',
  'مربوط مطلوب', 'مربوط مطلوبة', 'مربوطة مطلوبة', 'مربوطة مطلوب',
  'مكدس مطلوب', 'مكدس مطلوبة', 'مكدسة مطلوبة', 'مكدسة مطلوب',
  'retained-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round99Grain20261221: ${n} checks passed`);
