import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R105 Grain/Zoom/sync/OTA/storage — NEW beyond R104
 * (probe: What we taped together today, اللي صنفرناه مع
 * بعض النهاردة, wheezing/sneezing exercise home, أسنى,
 * absolutely effulgent, صنفر واجبه, كلمة سر كنيسة/مطار
 * الأونلاين, thatcherSegment/thatcherTurn, veoh bare,
 * Size of the ensuing/upcoming software build, الثامنة
 * عشرين واثنان/ثلاثين وثلاث مساء, Part➿➿➿➿➿➿➿➿2,
 * امتلأت تماما مساحة الروبوت, bulldozed-wanted/
 * piling-wanted pass as neighbours; kin below failed):
 * (1) title swept/mopped/dusted/vacuumed/rinsed/scrubbed/
 *     wiped/hung/sorted/tidied/brushed/combed/laundered/
 *     bleached/starched together/in class + اللي كنسناه/
 *     مسحناه/نفضناه/شطفناه/دعكناه/نشفناه/فرشناه/
 *     مشطناه/رقعناه/غزلناه مع بعض + كنسناه/مسحناه/
 *     نفضناه/شطفناه النهاردة في الحصة dropped/kept.
 * (2) homework Burping exercise for home variants labels
 *     kept; Hiccoughing/Sniffling/Belching/Mumbling/
 *     Muttering exercise labels kept (Wheezing neighbour).
 * (3) أزهى (+تماما), أرقى, أنقى, أصفى, أطهر, أشرف, أنبل,
 *     أكرم, أجود, أمتن, أصلب, أثبت, أرسخ, متواني/متوانية,
 *     متباطئ/متباطئة, متثاقل/متثاقلة, متلكئ/متلكئة,
 *     absolutely scintillant/fulgurant/irradiant/
 *     pearlescent/nacreous levels vanished (أسنى neighbour).
 * (4) كنس/مسح/نفض/شطف/دعك/نشف/مشط/رقع/غزل الواجب kin
 *     unmarked (done); ما كنسش/لسه ما مسحتش/ما نفضش/لسه
 *     ما شطفتش/ما دعكش/لسه ما نشفتش/ما مشطش/لسه ما
 *     رقعتش/ما غزلش kin unmarked (not done).
 * (5) كلمة سر مرفأ/صومعة/طاحونة/معصرة/منجم/محجر/مصفاة/
 *     فرن/مغارة/حقل/كراج/مرآب/إسطبل/حظيرة/قن/دفيئة/
 *     مشتل الأونلاين (+ال/أونلاين kin): leaked Grain+Zoom
 *     (+Python).
 * (6) fuller/ropemaker/basketmaker/brushmaker/buttonmaker/
 *     needlemaker/pinmaker/combmaker/soapboiler/glassblower/
 *     papermaker/typesetter/lithographer/saltmaker/
 *     hornworker Segment/Turn survived sync/backup privacy
 *     sanitize, counts kept (thatcher neighbour).
 * (7) كلمة سر مرفأ/صومعة/طاحونة/معصرة/منجم/محجر/مصفاة/
 *     فرن الأونلاين kin: (Grain+Zoom) label glued; كنيسة
 *     neighbour passes.
 * (8) smotrim/ivi/kinopoisk/megogo/pluto/tubi/freevee/
 *     crackle/plex/roku/fubo/sling/philo/hayu/britbox/
 *     acorn/peertube bare recording links unharvestable;
 *     veoh neighbour passes, homepages skipped. Drive
 *     material.
 * (9) OTA concluding/terminal/closing/initial/opening/
 *     prior/preceding software/program/application build/
 *     installer/bundle/archive/distribution/version/release/
 *     package + beginning/former/antecedent/foregoing/
 *     aforementioned/aforesaid/selfsame/principal/chief/
 *     leading/foremost software build null (ensuing
 *     neighbour).
 * (10) Zoom oblique tens + dual عشرين/ثلاثين/أربعين/خمسين
 *     واثنتين/واثنين and tanwin units عشرين وواحداً/وواحدةً/
 *     وثلاثاً/وثلاثةً/وأربعاً/وأربعةً, ثلاثين وخمساً/وخمسةً,
 *     أربعين وستاً, خمسين وتسعاً/وتسعةً and و-less عشرين
 *     اثنتين/اثنين/ثلاثاً fell back to 17:00 (عشرين واثنان
 *     neighbour passes).
 * (11) mirror 'Gruppe A Part➿➿➿➿➿➿➿➿➿2'/'Teil➿➿➿➿➿➿➿➿➿2'
 *     (nona glyph kin of R104 ➿➿➿➿➿➿➿➿) + Part➰➰➰➰➰➰➰➰➰2/
 *     Teil➰➰➰➰➰➰➰➰➰2 + mixed Part➿➰➿➰➿➰➿➰➿2/
 *     Part➰➿➰➿➰➿➰➿➰2 suffix polluted runner group +
 *     Python, dashed and dash-less; core accepted.
 *     '(Part-2)' terminal.
 * (12) storage quota تماما مساحة الفلتر/الثريا/الستارة/
 *     السجادة/الكنبة/الترابيزة/الكرسي/الدولاب/السرير/
 *     المكتب/الكومودينو/التسريحة/الشماعة/المراية
 *     permutations unrecognised (الروبوت neighbour).
 * (13) tombstone vaporised/atomised-wanted, مهدود/منصهر/
 *     متبخر/متفجر/متفحم مطلوب(ة) and sorted/sorting/
 *     arranged/arranging/stashing/labelled/labeling/tagged/
 *     tagging-wanted, مختم/ملصق/محزوم مطلوب(ة) status sync
 *     tombstones resurrected (bulldozed/piling neighbours).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round105Grain20261221.test.ts */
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
for (const v of ['swept', 'mopped', 'dusted', 'vacuumed',
  'rinsed', 'scrubbed', 'wiped', 'hung', 'sorted', 'tidied',
  'brushed', 'combed', 'laundered', 'bleached', 'starched',
  'taped']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي كنسناه مع بعض النهاردة',
  'اللي مسحناه مع بعض النهاردة',
  'اللي نفضناه مع بعض النهاردة',
  'اللي شطفناه مع بعض النهاردة',
  'اللي دعكناه مع بعض النهاردة',
  'اللي نشفناه مع بعض النهاردة',
  'اللي فرشناه مع بعض النهاردة',
  'اللي مشطناه مع بعض النهاردة',
  'اللي رقعناه مع بعض النهاردة',
  'اللي غزلناه مع بعض النهاردة',
  'اللي كنسناه النهاردة في الحصة',
  'اللي مسحناه النهاردة في الحصة',
  'اللي نفضناه النهاردة في الحصة',
  'اللي شطفناه النهاردة في الحصة',
  'اللي صنفرناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Burping exercises for home: اكتب الكلمات',
  'Burping exercise for home: راجع الدرس',
  'Exercise for burping at home: حل التمرين',
  'Home burping exercise: ذاكر الكلمات',
  'Burping homework for home: اكتب الجمل',
  'Burped exercise for home: راجع الكلمات',
  'Burping task for home: اكتب الحروف',
  'Burping assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R105');
for (const l of ['Hiccoughing exercise for home: ذاكر الدرس',
  'Sniffling exercise for home: ذاكر الدرس',
  'Belching exercise for home: ذاكر الدرس',
  'Mumbling exercise for home: ذاكر الدرس',
  'Muttering exercise for home: ذاكر الدرس',
  'Wheezing exercise for home: ذاكر الدرس',
  'Sneezing exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['أزهى', 'ممتاز'],
  ['أزهى تماما', 'ممتاز'],
  ['أزهى تماماً', 'ممتاز'],
  ['أرقى', 'ممتاز'],
  ['أنقى', 'ممتاز'],
  ['أصفى', 'ممتاز'],
  ['أطهر', 'ممتاز'],
  ['أشرف', 'ممتاز'],
  ['أنبل', 'ممتاز'],
  ['أكرم', 'ممتاز'],
  ['أجود', 'ممتاز'],
  ['أمتن', 'ممتاز'],
  ['أصلب', 'ممتاز'],
  ['أثبت', 'ممتاز'],
  ['أرسخ', 'ممتاز'],
  ['متواني', 'يحتاج دعم'],
  ['متوانية', 'يحتاج دعم'],
  ['متباطئ', 'يحتاج دعم'],
  ['متباطئة', 'يحتاج دعم'],
  ['متثاقل', 'يحتاج دعم'],
  ['متثاقلة', 'يحتاج دعم'],
  ['متلكئ', 'يحتاج دعم'],
  ['متلكئة', 'يحتاج دعم'],
  ['absolutely scintillant', 'ممتاز'],
  ['absolutely fulgurant', 'ممتاز'],
  ['absolutely irradiant', 'ممتاز'],
  ['absolutely pearlescent', 'ممتاز'],
  ['absolutely nacreous', 'ممتاز'],
  ['absolutely effulgent', 'ممتاز'],
  ['أسنى', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['كنس الواجب', 'كنس واجبه', 'كنس واجبها', 'مسح الواجب',
  'نفض الواجب', 'شطف الواجب', 'دعك الواجب', 'نشف الواجب',
  'مشط الواجب', 'رقع الواجب', 'غزل الواجب', 'صنفر الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما كنسش واجبه', 'لسه ما مسحتش الواجب', 'ما نفضش واجبه',
  'لسه ما شطفتش الواجب', 'ما دعكش واجبه', 'لسه ما نشفتش الواجب',
  'ما مشطش واجبه', 'لسه ما رقعتش الواجب', 'ما غزلش واجبه',
  'ما صنفرش واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const noun of ['مرفأ', 'صومعة', 'طاحونة', 'معصرة', 'منجم',
  'محجر', 'مصفاة', 'فرن', 'مغارة', 'حقل', 'كراج', 'مرآب',
  'إسطبل', 'حظيرة', 'قن', 'دفيئة', 'مشتل']) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر كنيسة الأونلاين', 'كلمة سر مطار الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر مرفأ الأونلاين')
  && pySrc.includes('كلمة سر كنيسة الأونلاين'),
  'py sanitize pin R105');
const stems = ['fuller', 'ropemaker', 'basketmaker', 'brushmaker',
  'buttonmaker', 'needlemaker', 'pinmaker', 'combmaker',
  'soapboiler', 'glassblower', 'papermaker', 'typesetter',
  'lithographer', 'saltmaker', 'hornworker', 'thatcher'];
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
for (const tpl of ['كلمة سر مرفأ الأونلاين: ',
  'كلمة سر المرفأ أونلاين: ',
  'كلمة سر صومعة الأونلاين: ',
  'كلمة سر طاحونة الأونلاين: ',
  'كلمة سر معصرة الأونلاين: ',
  'كلمة سر منجم الأونلاين: ',
  'كلمة سر محجر الأونلاين: ',
  'كلمة سر مصفاة الأونلاين: ',
  'كلمة سر فرن الأونلاين: ',
  'كلمة سر كنيسة الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://smotrim.ru/abc',
  'https://ivi.ru/abc',
  'https://kinopoisk.ru/abc',
  'https://megogo.net/abc',
  'https://pluto.tv/abc',
  'https://tubi.tv/abc',
  'https://freevee.com/abc',
  'https://crackle.com/abc',
  'https://plex.tv/abc',
  'https://roku.com/abc',
  'https://fubo.tv/abc',
  'https://sling.com/abc',
  'https://philo.com/abc',
  'https://hayu.com/abc',
  'https://britbox.com/abc',
  'https://acorn.tv/abc',
  'https://peertube.tv/abc',
  'https://veoh.com/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://smotrim.ru/', 'https://plex.tv/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['concluding', 'terminal', 'closing',
  'initial', 'opening', 'prior', 'preceding']) {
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
for (const adj of ['beginning', 'former', 'antecedent', 'foregoing',
  'aforementioned', 'aforesaid', 'selfsame', 'principal', 'chief',
  'leading', 'foremost', 'ensuing', 'upcoming']) {
  const s = `Size of the ${adj} software build: 5 MB`;
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتين مساء'), '20:22', 'الثامنة عشرين واثنتين مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين واثنتين مساء'), '20:32', 'الثامنة ثلاثين واثنتين مساء');
eq(zstd.normalize24HourTime('الثامنة أربعين واثنتين مساء'), '20:42', 'الثامنة أربعين واثنتين مساء');
eq(zstd.normalize24HourTime('الثامنة خمسين واثنتين مساء'), '20:52', 'الثامنة خمسين واثنتين مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنين مساء'), '20:22', 'الثامنة عشرين واثنين مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين واثنين مساء'), '20:32', 'الثامنة ثلاثين واثنين مساء');
eq(zstd.normalize24HourTime('الثامنة أربعين واثنين مساء'), '20:42', 'الثامنة أربعين واثنين مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وواحداً مساء'), '20:21', 'الثامنة عشرين وواحداً مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وواحدةً مساء'), '20:21', 'الثامنة عشرين وواحدةً مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وثلاثاً مساء'), '20:23', 'الثامنة عشرين وثلاثاً مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وثلاثةً مساء'), '20:23', 'الثامنة عشرين وثلاثةً مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وأربعاً مساء'), '20:24', 'الثامنة عشرين وأربعاً مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وأربعةً مساء'), '20:24', 'الثامنة عشرين وأربعةً مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين وخمساً مساء'), '20:35', 'الثامنة ثلاثين وخمساً مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين وخمسةً مساء'), '20:35', 'الثامنة ثلاثين وخمسةً مساء');
eq(zstd.normalize24HourTime('الثامنة أربعين وستاً مساء'), '20:46', 'الثامنة أربعين وستاً مساء');
eq(zstd.normalize24HourTime('الثامنة خمسين وتسعاً مساء'), '20:59', 'الثامنة خمسين وتسعاً مساء');
eq(zstd.normalize24HourTime('الثامنة خمسين وتسعةً مساء'), '20:59', 'الثامنة خمسين وتسعةً مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتين دقائق مساء'), '20:22', 'الثامنة عشرين واثنتين دقائق مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين اثنتين مساء'), '20:22', 'الثامنة عشرين اثنتين مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين اثنين مساء'), '20:22', 'الثامنة عشرين اثنين مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ثلاثاً مساء'), '20:23', 'الثامنة عشرين ثلاثاً مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنان مساء'), '20:22', 'الثامنة عشرين واثنان مساء neighbour');
eq(zstd.normalize24HourTime('الثامنة ثلاثين وثلاث مساء'), '20:33', 'الثامنة ثلاثين وثلاث مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➿➿➿➿➿➿➿➿➿2', 'Teil➿➿➿➿➿➿➿➿➿2', 'Part➰➰➰➰➰➰➰➰➰2',
  'Teil➰➰➰➰➰➰➰➰➰2', 'Part➿➰➿➰➿➰➿➰➿2', 'Part➰➿➰➿➰➿➰➿➰2',
  'Part➿➿➿➿➿➿➿➿➿ 2', 'Part ➿➿➿➿➿➿➿➿➿2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➿➿➿➿➿➿➿➿➿2', 'Teil➿➿➿➿➿➿➿➿➿2', 'Part➰➰➰➰➰➰➰➰➰2',
  'Teil➰➰➰➰➰➰➰➰➰2', 'Part➿➰➿➰➿➰➿➰➿2', 'Part➰➿➰➿➰➿➰➿➰2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➿➿➿➿➿➿➿➿➿')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R105');
const storage: any = await import('../services/storageService');
for (const dev of ['الفلتر', 'الثريا', 'الستارة', 'السجادة',
  'الكنبة', 'الترابيزة', 'الكرسي', 'الدولاب', 'السرير',
  'المكتب', 'الكومودينو', 'التسريحة', 'الشماعة', 'المراية']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة الروبوت')), true, 'quota روبوت neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['vaporised-wanted', 'atomised-wanted',
  'مهدود مطلوب', 'مهدود مطلوبة', 'مهدودة مطلوبة', 'مهدودة مطلوب',
  'منصهر مطلوب', 'منصهر مطلوبة', 'منصهرة مطلوبة', 'منصهرة مطلوب',
  'متبخر مطلوب', 'متبخر مطلوبة', 'متبخرة مطلوبة', 'متبخرة مطلوب',
  'متفجر مطلوب', 'متفجر مطلوبة', 'متفجرة مطلوبة', 'متفجرة مطلوب',
  'متفحم مطلوب', 'متفحم مطلوبة', 'متفحمة مطلوبة', 'متفحمة مطلوب',
  'bulldozed-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['sorted-wanted', 'sorting-wanted',
  'arranged-wanted', 'arranging-wanted', 'stashing-wanted',
  'labelled-wanted', 'labeling-wanted', 'tagged-wanted',
  'tagging-wanted',
  'مختم مطلوب', 'مختم مطلوبة', 'مختمة مطلوبة', 'مختمة مطلوب',
  'ملصق مطلوب', 'ملصق مطلوبة', 'ملصقة مطلوبة', 'ملصقة مطلوب',
  'محزوم مطلوب', 'محزوم مطلوبة', 'محزومة مطلوبة', 'محزومة مطلوب',
  'piling-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round105Grain20261221: ${n} checks passed`);
