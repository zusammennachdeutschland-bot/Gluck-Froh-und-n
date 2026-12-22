import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R100 Grain/Zoom/sync/OTA/storage — NEW beyond R99
 * (probe: What we cooked together today, اللي طبخناه مع
 * بعض النهاردة, chirping exercise home, وضيء, absolutely
 * resplendent, نظف واجبه, كلمة سر سفينة الأونلاين,
 * engraverSegment/engraverTurn, acast show, Size of the
 * available software build, الثامنة عشرين مساء,
 * Part➿➿➿2, امتلأت تماما مساحة المصباح, purged-wanted/
 * vaulted-wanted pass as neighbours; kin below failed):
 * (1) title fried/boiled/roasted/grilled/toasted/brewed/
 *     poured/served/tasted/smelled/seasoned/sliced/peeled/
 *     stirred together/in class + اللي قليناه/سلقناه/شويناه/
 *     حمصناه/دقناه مع بعض + طبخناه/خبزناه/قليناه/سلقناه
 *     النهاردة في الحصة dropped/kept.
 * (2) homework Hooting exercise for home variants labels
 *     kept (Chirping neighbour).
 * (3) منور/منورة (+تماما), لامع/لامعة, براق/براقة, متوهج/
 *     متوهجة, بغيض/بغيضة, absolutely glowing/shining/
 *     beaming/twinkling/coruscating/fulgent/lambent/lucent/
 *     horrid levels vanished (resplendent neighbour).
 * (4) طبخ/خبز/قلى/سلق/شوى/حمص/داق/عجن/فرد/حشى/تبل الواجب
 *     kin unmarked (done); ما طبخش/لسه ما خبزتش/ما قلاش/
 *     لسه ما سلقتش/ما شواش/لسه ما حمصتش kin unmarked
 *     (not done).
 * (5) كلمة سر بحر/محيط/كهف/شلال/بركان/قمة/سهل/هضبة
 *     الأونلاين (+ال/أونلاين kin): leaked Grain+Zoom
 *     (+Python).
 * (6) fishmonger/cheesemonger/brewer/distiller/vintner/
 *     miller/confectioner/chocolatier/patissier/sommelier/
 *     barista/bartender/cook/caterer/restaurateur Segment/
 *     Turn survived sync/backup privacy sanitize, counts
 *     kept (engraver neighbour).
 * (7) كلمة سر بحر/محيط/كهف/شلال/بركان/قمة/سهل/هضبة
 *     الأونلاين kin: (Grain+Zoom) label glued; سفينة
 *     neighbour passes.
 * (8) wistia/kick/trovo/dlive/nebula/floatplane/kapwing/
 *     panopto/kaltura/brightcove/jwplayer/echo360/yuja/
 *     mediasite/curiositystream/magellantv/watchnebula
 *     recording links unharvestable; acast neighbour
 *     passes, homepages skipped. Drive material.
 * (9) OTA planned/scheduled/announced/anticipated/
 *     expected/imminent/arriving/landing/rolling/shipping/
 *     deploying/launching/next software/program/application
 *     build/installer/bundle/archive/distribution/version/
 *     release/package null (available neighbour).
 * (10) Zoom spaced-و minutes واحد و عشرين .. خمسة و خمسين
 *     (+دقيقة) and tens-first عشرين وواحد/وخمسة, ثلاثين/
 *     أربعين/خمسين وخمسة fell back to 17:00 (عشرين
 *     neighbour passes).
 * (11) mirror 'Gruppe A Part➿➿➿➿2'/'Teil➿➿➿➿2' (quad
 *     glyph kin of R99 ➿➿➿) + Part➰➰➰➰2/Teil➰➰➰➰2 +
 *     mixed Part➿➰➿➰2/Part➰➿➰➿2 suffix polluted runner
 *     group + Python, dashed and dash-less; core accepted.
 *     '(Part-2)' terminal.
 * (12) storage quota تماما مساحة النشافة/الراديو/الماسح/
 *     الميكروفون/الستيريو/المسجل/المشغل/البروجكتور/
 *     السكانر/الفاكس/الريموت/الشاحن/البطارية/اللمبة
 *     permutations unrecognised (المصباح neighbour).
 * (13) tombstone pulverized/pulverizing/vaporized/
 *     vaporising/atomized/disintegrated/dissolved/
 *     dissolving/melted/melting-wanted, مفتت/مسحوق/مذاب/
 *     مبخر/مطحون مطلوب(ة) and sealed/sealing/wrapped/
 *     wrapping/taped/taping/strapped/cased/casing/
 *     canistered/tinned/jarred-wanted, مختوم/ملفوف/ملزق/
 *     معلب/محكم مطلوب(ة) status sync tombstones
 *     resurrected (purged/vaulted neighbours).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round100Grain20261221.test.ts */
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
for (const v of ['fried', 'boiled', 'roasted', 'grilled',
  'toasted', 'brewed', 'poured', 'served', 'tasted', 'smelled',
  'seasoned', 'sliced', 'peeled', 'stirred', 'cooked']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي قليناه مع بعض النهاردة',
  'اللي سلقناه مع بعض النهاردة',
  'اللي شويناه مع بعض النهاردة',
  'اللي حمصناه مع بعض النهاردة',
  'اللي دقناه مع بعض النهاردة',
  'اللي طبخناه النهاردة في الحصة',
  'اللي خبزناه النهاردة في الحصة',
  'اللي قليناه النهاردة في الحصة',
  'اللي سلقناه النهاردة في الحصة',
  'اللي طبخناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Hooting exercises for home: اكتب الكلمات',
  'Hooting exercise for home: راجع الدرس',
  'Exercise for hooting at home: حل التمرين',
  'Home hooting exercise: ذاكر الكلمات',
  'Hooting homework for home: اكتب الجمل',
  'Hooted exercise for home: راجع الكلمات',
  'Hooting task for home: اكتب الحروف',
  'Hooting assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R100');
for (const l of ['Howling exercise for home: ذاكر الدرس',
  'Trilling exercise for home: ذاكر الدرس',
  'Warbling exercise for home: ذاكر الدرس',
  'Cooing exercise for home: ذاكر الدرس',
  'Cawing exercise for home: ذاكر الدرس',
  'Screeching exercise for home: ذاكر الدرس',
  'Snorting exercise for home: ذاكر الدرس',
  'Grunting exercise for home: ذاكر الدرس',
  'Bleating exercise for home: ذاكر الدرس',
  'Neighing exercise for home: ذاكر الدرس',
  'Mooing exercise for home: ذاكر الدرس',
  'Oinking exercise for home: ذاكر الدرس',
  'Quacking exercise for home: ذاكر الدرس',
  'Honking exercise for home: ذاكر الدرس',
  'Chirping exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['منور', 'ممتاز'],
  ['منورة', 'ممتاز'],
  ['منور تماما', 'ممتاز'],
  ['منور تماماً', 'ممتاز'],
  ['منورة تماما', 'ممتاز'],
  ['منورة تماماً', 'ممتاز'],
  ['لامع', 'ممتاز'],
  ['لامعة', 'ممتاز'],
  ['براق', 'ممتاز'],
  ['براقة', 'ممتاز'],
  ['متوهج', 'ممتاز'],
  ['متوهجة', 'ممتاز'],
  ['بغيض', 'يحتاج دعم'],
  ['بغيضة', 'يحتاج دعم'],
  ['absolutely glowing', 'ممتاز'],
  ['absolutely shining', 'ممتاز'],
  ['absolutely beaming', 'ممتاز'],
  ['absolutely twinkling', 'ممتاز'],
  ['absolutely coruscating', 'ممتاز'],
  ['absolutely fulgent', 'ممتاز'],
  ['absolutely lambent', 'ممتاز'],
  ['absolutely lucent', 'ممتاز'],
  ['absolutely horrid', 'يحتاج دعم'],
  ['absolutely resplendent', 'ممتاز'],
  ['وضيء', 'ممتاز']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['طبخ الواجب', 'طبخ واجبه', 'طبخ واجبها', 'خبز الواجب',
  'قلى الواجب', 'سلق الواجب', 'شوى الواجب', 'حمص الواجب', 'داق الواجب',
  'عجن الواجب', 'فرد الواجب', 'حشى الواجب', 'تبل الواجب', 'نظف واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما طبخش واجبه', 'لسه ما خبزتش الواجب', 'ما قلاش واجبه',
  'لسه ما سلقتش الواجب', 'ما شواش واجبه', 'لسه ما حمصتش الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const noun of ['بحر', 'محيط', 'كهف', 'شلال', 'بركان',
  'قمة', 'سهل', 'هضبة']) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر سفينة الأونلاين', 'كلمة سر مخزن الأونلاين',
  'كلمة سر قاعة الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر بحر الأونلاين')
  && pySrc.includes('كلمة سر سفينة الأونلاين'),
  'py sanitize pin R100');
const stems = ['fishmonger', 'cheesemonger', 'brewer', 'distiller',
  'vintner', 'miller', 'confectioner', 'chocolatier', 'patissier',
  'sommelier', 'barista', 'bartender', 'cook', 'caterer',
  'restaurateur', 'engraver'];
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
for (const tpl of ['كلمة سر بحر الأونلاين: ',
  'كلمة سر البحر أونلاين: ',
  'كلمة سر محيط الأونلاين: ',
  'كلمة سر كهف الأونلاين: ',
  'كلمة سر شلال الأونلاين: ',
  'كلمة سر بركان الأونلاين: ',
  'كلمة سر قمة الأونلاين: ',
  'كلمة سر سهل الأونلاين: ',
  'كلمة سر هضبة الأونلاين: ',
  'كلمة سر سفينة الأونلاين: ',
  'كلمة سر قاعة الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://wistia.com/medias/abc',
  'https://fast.wistia.net/embed/abc',
  'https://kick.com/abc',
  'https://trovo.live/s/abc',
  'https://dlive.tv/abc',
  'https://nebula.tv/videos/abc',
  'https://floatplane.com/post/abc',
  'https://kapwing.com/videos/abc',
  'https://panopto.com/abc',
  'https://kaltura.com/media/abc',
  'https://brightcove.com/abc',
  'https://jwplayer.com/abc',
  'https://echo360.org/media/abc',
  'https://yuja.com/abc',
  'https://mediasite.com/abc',
  'https://curiositystream.com/video/abc',
  'https://magellantv.com/abc',
  'https://watchnebula.com/videos/abc',
  'https://acast.com/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://wistia.com/', 'https://kick.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['planned', 'scheduled', 'announced',
  'anticipated', 'expected', 'imminent', 'arriving', 'landing',
  'rolling', 'shipping', 'deploying', 'launching', 'next']) {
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
eq(ota.otaManifestSizeBytes('Size of the available software build: 5 MB'),
  5000000, 'ota size available software build neighbour');
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة واحد و عشرين مساء'), '20:21', 'الثامنة واحد و عشرين مساء');
eq(zstd.normalize24HourTime('الثامنة اثنين و عشرين مساء'), '20:22', 'الثامنة اثنين و عشرين مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثة و عشرين مساء'), '20:23', 'الثامنة ثلاثة و عشرين مساء');
eq(zstd.normalize24HourTime('الثامنة خمسة و عشرين مساء'), '20:25', 'الثامنة خمسة و عشرين مساء');
eq(zstd.normalize24HourTime('الثامنة تسعة و عشرين مساء'), '20:29', 'الثامنة تسعة و عشرين مساء');
eq(zstd.normalize24HourTime('الثامنة واحد و ثلاثين مساء'), '20:31', 'الثامنة واحد و ثلاثين مساء');
eq(zstd.normalize24HourTime('الثامنة خمسة و أربعين مساء'), '20:45', 'الثامنة خمسة و أربعين مساء');
eq(zstd.normalize24HourTime('الثامنة خمسة و خمسين مساء'), '20:55', 'الثامنة خمسة و خمسين مساء');
eq(zstd.normalize24HourTime('الثامنة واحد و عشرين دقيقة مساء'), '20:21', 'الثامنة واحد و عشرين دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة خمسة و عشرين دقيقة مساء'), '20:25', 'الثامنة خمسة و عشرين دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وواحد مساء'), '20:21', 'الثامنة عشرين وواحد مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين وخمسة مساء'), '20:25', 'الثامنة عشرين وخمسة مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين وخمسة مساء'), '20:35', 'الثامنة ثلاثين وخمسة مساء');
eq(zstd.normalize24HourTime('الثامنة أربعين وخمسة مساء'), '20:45', 'الثامنة أربعين وخمسة مساء');
eq(zstd.normalize24HourTime('الثامنة خمسين وخمسة مساء'), '20:55', 'الثامنة خمسين وخمسة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين مساء'), '20:20', 'الثامنة عشرين مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part➿➿➿➿2', 'Teil➿➿➿➿2', 'Part➰➰➰➰2',
  'Teil➰➰➰➰2', 'Part➿➰➿➰2', 'Part➰➿➰➿2',
  'Part➿➿➿➿ 2', 'Part ➿➿➿➿2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part➿➿➿➿2', 'Teil➿➿➿➿2', 'Part➰➰➰➰2',
  'Teil➰➰➰➰2', 'Part➿➰➿➰2', 'Part➰➿➰➿2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*➿➿➿➿')
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R100');
const storage: any = await import('../services/storageService');
for (const dev of ['النشافة', 'الراديو', 'الماسح', 'الميكروفون',
  'الستيريو', 'المسجل', 'المشغل', 'البروجكتور', 'السكانر',
  'الفاكس', 'الريموت', 'الشاحن', 'البطارية', 'اللمبة']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة المصباح')), true, 'quota مصباح neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['pulverized-wanted', 'pulverizing-wanted',
  'vaporized-wanted', 'vaporising-wanted', 'atomized-wanted',
  'disintegrated-wanted', 'dissolved-wanted', 'dissolving-wanted',
  'melted-wanted', 'melting-wanted',
  'مفتت مطلوب', 'مفتت مطلوبة', 'مفتتة مطلوبة', 'مفتتة مطلوب',
  'مسحوق مطلوب', 'مسحوق مطلوبة', 'مسحوقة مطلوبة', 'مسحوقة مطلوب',
  'مذاب مطلوب', 'مذاب مطلوبة', 'مذابة مطلوبة', 'مذابة مطلوب',
  'مبخر مطلوب', 'مبخر مطلوبة', 'مبخرة مطلوبة', 'مبخرة مطلوب',
  'مطحون مطلوب', 'مطحون مطلوبة', 'مطحونة مطلوبة', 'مطحونة مطلوب',
  'purged-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['sealed-wanted', 'sealing-wanted',
  'wrapped-wanted', 'wrapping-wanted', 'taped-wanted', 'taping-wanted',
  'strapped-wanted', 'cased-wanted', 'casing-wanted',
  'canistered-wanted', 'tinned-wanted', 'jarred-wanted',
  'مختوم مطلوب', 'مختوم مطلوبة', 'مختومة مطلوبة', 'مختومة مطلوب',
  'ملفوف مطلوب', 'ملفوف مطلوبة', 'ملفوفة مطلوبة', 'ملفوفة مطلوب',
  'ملزق مطلوب', 'ملزق مطلوبة', 'ملزقة مطلوبة', 'ملزقة مطلوب',
  'معلب مطلوب', 'معلب مطلوبة', 'معلبة مطلوبة', 'معلبة مطلوب',
  'محكم مطلوب', 'محكم مطلوبة', 'محكمة مطلوبة', 'محكمة مطلوب',
  'vaulted-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round100Grain20261221: ${n} checks passed`);
