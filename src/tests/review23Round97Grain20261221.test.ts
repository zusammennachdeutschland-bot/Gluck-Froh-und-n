import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R97 Grain/Zoom/sync/OTA/storage — NEW beyond R96
 * (probe: What we showcased together today, اللي عرضناه مع
 * بعض النهاردة, singing exercise home, فاتن, absolutely
 * electrifying, رتل واجبه, كلمة سر ملعب الأونلاين,
 * athleteSegment/athleteTurn, castro episode, Size of the
 * newest software download, الثامنة وخمسون/واثنا عشر/
 * وخمسة عشر مساء, Part➿➰2, امتلأت تماما مساحة الطابعة,
 * shred-wanted/protected-wanted pass as neighbours; their
 * kin below failed):
 * (1) title built/constructed/assembled/crafted/made/formed/
 *     shaped/molded/moulded/carved/sewed/knitted/baked/
 *     cooked/planted/measured together/in class + اللي
 *     عملناه/شكلناه/نحتناه/نسجناه/خيطناه/طبخناه/خبزناه/
 *     زرعناه/قسناه/رتبناه/نظمناه/حضرناه مع بعض + عملناه/
 *     رتبناه النهاردة في الحصة dropped/kept.
 * (2) homework Humming exercise for home variants labels
 *     kept (Singing neighbour).
 * (3) مدهش/مدهشة (+تماما), قبيح/قبيحة, شنيع/شنيعة, نتن/
 *     نتنة, absolutely radiant/glorious/superb/exquisite/
 *     sublime/divine/heavenly/magical/despicable/
 *     contemptible/wretched/miserable/pathetic/pitiful/
 *     deplorable/woeful levels vanished (electrifying
 *     neighbour).
 * (4) همهم/صفر/صفق/رقص/قرأ/حفظ/ذاكر/راجع/سلم/قدم/عرض/
 *     شرح الواجب kin unmarked (done); ما همهمش/لسه ما
 *     صفرتش/ما صفقش/لسه ما رقصتش/ما حفظش/لسه ما ذاكرتش
 *     kin unmarked (not done).
 * (5) كلمة سر مصنع/مزرعة/بستان/شاطئ/جزيرة/جبل/وادي/
 *     صحراء/غابة/بحيرة/نهر الأونلاين (+ال/أونلاين kin):
 *     leaked Grain+Zoom (+Python).
 * (6) waiter/cashier/viewer/member/chief/boss/worker/
 *     helper/janitor/plumber/electrician/carpenter/tailor/
 *     barber/butcher/grocer/florist Segment/Turn survived
 *     sync/backup privacy sanitize, counts kept (dancer
 *     neighbour).
 * (7) كلمة سر مصنع/مزرعة/شاطئ/جزيرة/غابة/نهر الأونلاين
 *     kin: (Grain+Zoom) label glued; ملعب neighbour passes.
 * (8) overcast itunes + apple podcast + spotify show +
 *     google podcasts feed + podcastrepublic/antennapod/
 *     podtail podcast + chartable/goodpods podcasts +
 *     podverse/fountain episode + truefans recording links
 *     unharvestable; listennotes neighbour passes,
 *     homepages skipped. Drive material.
 * (9) OTA new/recent/updated/up-to-date/modern software/
 *     program/application version + software/application
 *     release/package null (newest software download
 *     neighbour).
 * (10) Zoom teen minutes وأحد عشر/وثلاثة عشر/وأربعة عشر/
 *     وثلاث عشرة/وأربع عشرة/وخمس عشرة/وست عشرة/وسبع
 *     عشرة (+bare, دقيقة, إلا) fell back to 17:00
 *     (وخمسون/واثنا عشر/وخمسة عشر neighbours pass).
 * (11) mirror 'Gruppe A Part➰➿2'/'Teil➰➿2' (U+27B0+U+27BF
 *     kin of R96 ➿➰) suffix polluted runner group +
 *     Python, dashed and dash-less; core accepted.
 *     '(Part-2)' terminal.
 * (12) storage quota تماما مساحة الثلاجة/الغسالة/المكيف/
 *     المروحة permutations unrecognised (الطابعة
 *     neighbour).
 * (13) tombstone cut/cutting-wanted, مقصوص/محذوف/ملغي/
 *     ممسوح مطلوب(ة) and kept/keeping/saved/saving/stored/
 *     storing-wanted, مخزن/مؤرشف/مصان مطلوب(ة) status sync
 *     tombstones resurrected (shred/protected neighbours).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round97Grain20261221.test.ts */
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
for (const v of ['built', 'constructed', 'assembled', 'crafted',
  'made', 'formed', 'shaped', 'molded', 'moulded', 'carved',
  'sewed', 'knitted', 'baked', 'cooked', 'planted', 'measured',
  'showcased']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي عملناه مع بعض النهاردة',
  'اللي شكلناه مع بعض النهاردة',
  'اللي نحتناه مع بعض النهاردة',
  'اللي نسجناه مع بعض النهاردة',
  'اللي خيطناه مع بعض النهاردة',
  'اللي طبخناه مع بعض النهاردة',
  'اللي خبزناه مع بعض النهاردة',
  'اللي زرعناه مع بعض النهاردة',
  'اللي قسناه مع بعض النهاردة',
  'اللي رتبناه مع بعض النهاردة',
  'اللي نظمناه مع بعض النهاردة',
  'اللي حضرناه مع بعض النهاردة',
  'اللي عملناه النهاردة في الحصة',
  'اللي رتبناه النهاردة في الحصة',
  'اللي عرضناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Humming exercises for home: اكتب الكلمات',
  'Humming exercise for home: راجع الدرس',
  'Exercise for humming at home: حل التمرين',
  'Home humming exercise: ذاكر الكلمات',
  'Humming homework for home: اكتب الجمل',
  'Hummed exercise for home: راجع الكلمات',
  'Summübung zuhause: احفظ الكلمات',
  'Humming task for home: اكتب الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|احفظ الكلمات|اكتب الحروف',
  'composer homework labels R97');
eq(comp.parseLectureHomeworkOptions(['Humming assignment for home: راجع الحروف'])[0],
  'راجع الحروف', 'composer homework label humming assignment');
eq(comp.parseLectureHomeworkOptions(['Whistling exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label whistling');
eq(comp.parseLectureHomeworkOptions(['Clapping exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label clapping');
eq(comp.parseLectureHomeworkOptions(['Dancing exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label dancing');
eq(comp.parseLectureHomeworkOptions(['Painting exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label painting');
eq(comp.parseLectureHomeworkOptions(['Drawing exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label drawing');
eq(comp.parseLectureHomeworkOptions(['Singing exercise for home: ذاكر الدرس'])[0],
  'ذاكر الدرس', 'composer homework label singing neighbour');
for (const [level, ar] of [['مدهش', 'ممتاز'],
  ['مدهشة', 'ممتاز'],
  ['مدهش تماما', 'ممتاز'],
  ['مدهش تماماً', 'ممتاز'],
  ['مدهشة تماما', 'ممتاز'],
  ['مدهشة تماماً', 'ممتاز'],
  ['قبيح', 'يحتاج دعم'],
  ['قبيحة', 'يحتاج دعم'],
  ['شنيع', 'يحتاج دعم'],
  ['شنيعة', 'يحتاج دعم'],
  ['نتن', 'يحتاج دعم'],
  ['نتنة', 'يحتاج دعم'],
  ['absolutely radiant', 'ممتاز'],
  ['absolutely glorious', 'ممتاز'],
  ['absolutely superb', 'ممتاز'],
  ['absolutely exquisite', 'ممتاز'],
  ['absolutely sublime', 'ممتاز'],
  ['absolutely divine', 'ممتاز'],
  ['absolutely heavenly', 'ممتاز'],
  ['absolutely magical', 'ممتاز'],
  ['absolutely despicable', 'يحتاج دعم'],
  ['absolutely contemptible', 'يحتاج دعم'],
  ['absolutely wretched', 'يحتاج دعم'],
  ['absolutely miserable', 'يحتاج دعم'],
  ['absolutely pathetic', 'يحتاج دعم'],
  ['absolutely pitiful', 'يحتاج دعم'],
  ['absolutely deplorable', 'يحتاج دعم'],
  ['absolutely woeful', 'يحتاج دعم'],
  ['absolutely electrifying', 'ممتاز'],
  ['فاتن', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['همهم واجبه', 'همهم واجبها', 'همهمت الواجب', 'صفر الواجب',
  'صفق الواجب', 'رقص الواجب', 'قرأ الواجب', 'حفظ الواجب', 'ذاكر الواجب',
  'راجع الواجب', 'سلم الواجب', 'قدم الواجب', 'عرض الواجب', 'شرح الواجب',
  'رتل واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما همهمش واجبه', 'لسه ما صفرتش الواجب', 'ما صفقش واجبه',
  'لسه ما رقصتش الواجب', 'ما حفظش واجبه', 'لسه ما ذاكرتش الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const noun of ['مصنع', 'مزرعة', 'بستان', 'شاطئ', 'جزيرة', 'جبل',
  'وادي', 'صحراء', 'غابة', 'بحيرة', 'نهر']) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر ملعب الأونلاين', 'كلمة سر مكتبة الأونلاين',
  'كلمة سر قاعة الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر مصنع الأونلاين')
  && pySrc.includes('كلمة سر ملعب الأونلاين'),
  'py sanitize pin R97');
const stems = ['waiter', 'cashier', 'viewer', 'member', 'chief',
  'boss', 'worker', 'helper', 'janitor', 'plumber', 'electrician',
  'carpenter', 'tailor', 'barber', 'butcher', 'grocer', 'florist',
  'dancer'];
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
for (const tpl of ['كلمة سر مصنع الأونلاين: ',
  'كلمة سر المصنع أونلاين: ',
  'كلمة سر مزرعة الأونلاين: ',
  'كلمة سر شاطئ الأونلاين: ',
  'كلمة سر جزيرة الأونلاين: ',
  'كلمة سر غابة الأونلاين: ',
  'كلمة سر نهر الأونلاين: ',
  'كلمة سر ملعب الأونلاين: ',
  'كلمة سر قاعة الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://overcast.fm/itunes123/abc',
  'https://podcasts.apple.com/podcast/abc',
  'https://open.spotify.com/show/abc',
  'https://podcasts.google.com/feed/abc',
  'https://podcastrepublic.net/podcast/abc',
  'https://www.podcastrepublic.net/podcast/abc',
  'https://antennapod.org/podcast/abc',
  'https://podtail.com/podcast/abc',
  'https://www.podtail.com/en/podcast/abc',
  'https://chartable.com/podcasts/abc',
  'https://goodpods.com/podcasts/abc',
  'https://www.goodpods.com/podcasts/abc',
  'https://podverse.fm/episode/abc',
  'https://fountain.fm/episode/abc',
  'https://www.fountain.fm/episode/abc',
  'https://truefans.fm/abc',
  'https://listennotes.com/podcasts/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://overcast.fm/', 'https://podtail.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['new', 'recent', 'updated', 'up-to-date', 'modern']) {
  for (const noun of ['software version', 'program version',
    'application version', 'software release', 'application release',
    'software package', 'application package']) {
    const s = `Size of the ${adj} ${noun}: 5 MB`;
    eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
  }
}
eq(ota.otaManifestSizeBytes('Size of the newest software download: 5 MB'),
  5000000, 'ota size newest software download neighbour');
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة وأحد عشر مساء'), '20:11', 'الثامنة وأحد عشر مساء');
eq(zstd.normalize24HourTime('الثامنة وثلاثة عشر مساء'), '20:13', 'الثامنة وثلاثة عشر مساء');
eq(zstd.normalize24HourTime('الثامنة وأربعة عشر مساء'), '20:14', 'الثامنة وأربعة عشر مساء');
eq(zstd.normalize24HourTime('الثامنة وثلاث عشرة مساء'), '20:13', 'الثامنة وثلاث عشرة مساء');
eq(zstd.normalize24HourTime('الثامنة وأربع عشرة مساء'), '20:14', 'الثامنة وأربع عشرة مساء');
eq(zstd.normalize24HourTime('الثامنة وخمس عشرة مساء'), '20:15', 'الثامنة وخمس عشرة مساء');
eq(zstd.normalize24HourTime('الثامنة وست عشرة مساء'), '20:16', 'الثامنة وست عشرة مساء');
eq(zstd.normalize24HourTime('الثامنة وسبع عشرة مساء'), '20:17', 'الثامنة وسبع عشرة مساء');
eq(zstd.normalize24HourTime('الثامنة أحد عشر مساء'), '20:11', 'الثامنة أحد عشر مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثة عشر مساء'), '20:13', 'الثامنة ثلاثة عشر مساء');
eq(zstd.normalize24HourTime('الثامنة وأحد عشر دقيقة مساء'), '20:11', 'الثامنة وأحد عشر دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة وثلاثة عشر دقيقة مساء'), '20:13', 'الثامنة وثلاثة عشر دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة إلا أحد عشر مساء'), '19:49', 'الثامنة إلا أحد عشر مساء');
eq(zstd.normalize24HourTime('الثامنة إلا ثلاثة عشر مساء'), '19:47', 'الثامنة إلا ثلاثة عشر مساء');
eq(zstd.normalize24HourTime('الثامنة إلا أربعة عشر مساء'), '19:46', 'الثامنة إلا أربعة عشر مساء');
eq(zstd.normalize24HourTime('الثامنة وخمسون مساء'), '20:50', 'الثامنة وخمسون مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة واثنا عشر مساء'), '20:12', 'الثامنة واثنا عشر مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة وخمسة عشر مساء'), '20:15', 'الثامنة وخمسة عشر مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➰➿2', 'Teil➰➿2', 'Part➰➿ 2', 'Part ➰➿2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➰➿2', 'Teil➰➿2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➰➿')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R97');
const storage: any = await import('../services/storageService');
for (const dev of ['الثلاجة', 'الغسالة', 'المكيف', 'المروحة']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة الطابعة')), true, 'quota طابعة neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['cut-wanted', 'cutting-wanted',
  'مقصوص مطلوب', 'مقصوص مطلوبة', 'مقصوصة مطلوبة', 'مقصوصة مطلوب',
  'محذوف مطلوب', 'محذوف مطلوبة', 'محذوفة مطلوبة', 'محذوفة مطلوب',
  'ملغي مطلوب', 'ملغي مطلوبة', 'ملغية مطلوبة', 'ملغية مطلوب',
  'ممسوح مطلوب', 'ممسوح مطلوبة', 'ممسوحة مطلوبة', 'ممسوحة مطلوب',
  'shred-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['kept-wanted', 'keeping-wanted',
  'saved-wanted', 'saving-wanted', 'stored-wanted', 'storing-wanted',
  'مخزن مطلوب', 'مخزن مطلوبة', 'مخزنة مطلوبة', 'مخزنة مطلوب',
  'مؤرشف مطلوب', 'مؤرشف مطلوبة', 'مؤرشفة مطلوبة', 'مؤرشفة مطلوب',
  'مصان مطلوب', 'مصان مطلوبة', 'مصانة مطلوبة', 'مصانة مطلوب',
  'protected-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round97Grain20261221: ${n} checks passed`);
