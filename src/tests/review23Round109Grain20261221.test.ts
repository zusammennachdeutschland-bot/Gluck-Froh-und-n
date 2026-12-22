import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R109 Grain/Zoom/sync/OTA/storage — NEW beyond R108
 * (probe: What we fished together today, اللي اصطدناه مع
 * بعض النهاردة, Snort exercise home, أفتن, absolutely
 * stainless, صاد واجبه, كلمة سر تراس الأونلاين, clothier
 * Segment/Turn, ustream bare, Size of the canonical
 * software build, الثامنة عشرين ودقيقتينٍ مساء, Part➿×12,
 * امتلأت تماما مساحة الطاولة, blasting/depositing-wanted
 * pass as neighbours; kin below failed):
 * (1) title sailed/rowed/paddled/canoed/kayaked/surfed/
 *     dived/swam/floated together/in class + اللي أبحرناه/
 *     جدفناه/غصناه/سبحناه/طفناه/رسيناه/أقلعناه/خضناه/
 *     عبرناه مع بعض + أبحرناه/جدفناه/غصناه/سبحناه
 *     النهاردة في الحصة dropped/kept (fished/اصطدناه pass).
 * (2) homework Hum exercise for home variants labels kept;
 *     Croak/Woof/Squall/Murmur/Whisper/Shout/Scream/Yell/
 *     Cry/Sob/Wail/Moan/Groan/Sigh/Gasp exercise labels kept
 *     (Snort neighbour).
 * (3) أشجى (+تماما), أطرب, ألحن, أندى, أشدى, أرخم, أجهر,
 *     أصدح, أرنم, أعزف, أوقع, ساهي/ساهية, لاهي/لاهية,
 *     غافل/غافلة, ناسي/ناسية, بليد/بليدة, absolutely
 *     perfect/untarnished/uncorrupted/undefiled/unpolluted/
 *     uncontaminated/pure/clean levels vanished (أفتن kin).
 * (4) أبحر/جدف/غاص/سبح/طاف/رسا/أقلع/خاض/عبر الواجب kin
 *     unmarked (done); ما أبحرش/لسه ما جدفتش/ما غاصش/لسه
 *     ما سبحتش/ما طافش/ما رساش/لسه ما أقلعتش/ما خاضش/لسه
 *     ما عبرتش kin unmarked (not done).
 * (5) كلمة سر جراج/مصعد/أسانسير/شباك/باب/حيطة/سقف/أرضية/
 *     جدار/حائط/عمود/درابزين/قفل الأونلاين (+ال/أونلاين
 *     kin): leaked Grain+Zoom (+Python).
 * (6) coachmaker/harnessmaker/hatter/capmaker/perukemaker/
 *     lacemaker/ribbonmaker/slater/pavior/paver/inkmaker/
 *     glassmaker/brickmaker/tilemaker/pipemaker/broommaker/
 *     matchmaker/typefounder/maltster/skinner/leatherdresser/
 *     saddletreemaker/whipmaker Segment/Turn survived
 *     sync/backup privacy sanitize, counts kept
 *     (clothier neighbour).
 * (7) كلمة سر جراج/مصعد/أسانسير/شباك/باب/حيطة/سقف/أرضية/
 *     جدار/حائط/عمود/درابزين/قفل الأونلاين kin: (Grain+Zoom)
 *     label glued; تراس neighbour passes.
 * (8) owncast/streamlabs/fastpix/castr/golightstream/vimeo/
 *     joinpeertube/sohu/naver/stream.me/azubu/mlg/vid.me/vine/
 *     periscope/younow/liveme/bigo/tango/imo/diode/tilvids/
 *     spectra bare recording links unharvestable; ustream
 *     neighbour passes, homepages skipped. Drive material.
 * (9) OTA combined/merged/unified/joint/collective/shared/
 *     sole/single/only/lone/unique/singular/exclusive/
 *     dedicated/special/particular/specific/certain
 *     software/program/application build/installer/bundle/
 *     archive/distribution/version/release/package null
 *     (canonical neighbour).
 * (10) Zoom tens + دقيقتينًا/دقيقةً/اثنتينًا/اثنتانًا/
 *     دقيقتانٍ/دقيقتينِ/دقيقتينُ/دقيقتينَ/دقيقتانِ/
 *     دقيقتانُ/دقيقتانَ fatha-tanwin/harakat units, unit-
 *     first, tail and و-less forms fell back to 17:00
 *     (دقيقتينٍ neighbour, عشرين دقيقة stays 20:20).
 * (11) mirror 'Gruppe A Part➿×13'/'Teil➿×13' (trideca
 *     glyph kin of R108 ×12) + Part➰×13/Teil➰×13 + mixed
 *     alternating ×13 suffix polluted runner group +
 *     Python, dashed and dash-less; core accepted.
 *     '(Part-2)' terminal.
 * (12) storage quota تماما مساحة البشكير/المنشفة/الموكيت/
 *     البرنس/الروب/البيجامة/الجلابية/العباية/الطرحة/
 *     الحجاب/القميص permutations unrecognised
 *     (الطاولة neighbour).
 * (13) tombstone charring/scorching/searing/singeing/
 *     igniting/kindling/smouldering/smoldering/flaming/
 *     blazing/glowing/thawing/freezing/cracking/splitting-
 *     wanted, ذائب/متجمد/متشقق/متكسر/مفحم/متوهج
 *     مطلوب(ة) and scheduled/scheduling/booked/booking/
 *     reserved/reserving/appointed/assigned/allocated/
 *     designated/nominated-wanted, معين/مخصص/مرشح
 *     مطلوب(ة) status sync tombstones resurrected
 *     (blasting/depositing neighbours).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round109Grain20261221.test.ts */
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
for (const v of ['sailed', 'rowed', 'paddled', 'canoed',
  'kayaked', 'surfed', 'dived', 'swam', 'floated',
  'fished']) {
  for (const ctx of ['together today', 'in class today']) {
    const l = `What we ${v} ${ctx}`;
    eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
      'Die Berufe lernen', `title label ${l}`);
  }
}
for (const l of ['اللي أبحرناه مع بعض النهاردة',
  'اللي جدفناه مع بعض النهاردة',
  'اللي غصناه مع بعض النهاردة',
  'اللي سبحناه مع بعض النهاردة',
  'اللي طفناه مع بعض النهاردة',
  'اللي رسيناه مع بعض النهاردة',
  'اللي أقلعناه مع بعض النهاردة',
  'اللي خضناه مع بعض النهاردة',
  'اللي عبرناه مع بعض النهاردة',
  'اللي أبحرناه النهاردة في الحصة',
  'اللي جدفناه النهاردة في الحصة',
  'اللي غصناه النهاردة في الحصة',
  'اللي سبحناه النهاردة في الحصة',
  'اللي اصطدناه مع بعض النهاردة',
  'اللي حصدناه مع بعض النهاردة']) {
  eq(comp.parseLectureTitleOptions([l + ': Die Berufe lernen', ...pad])[0],
    'Die Berufe lernen', `title label ${l}`);
}
eq(comp.parseLectureHomeworkOptions(['Hum exercises for home: اكتب الكلمات',
  'Hum exercise for home: راجع الدرس',
  'Exercise for hum at home: حل التمرين',
  'Home hum exercise: ذاكر الكلمات',
  'Hum homework for home: اكتب الجمل',
  'Hummed exercise for home: راجع الكلمات',
  'Hum task for home: اكتب الحروف',
  'Hum assignment for home: راجع الحروف']).join('|'),
  'اكتب الكلمات|راجع الدرس|حل التمرين|ذاكر الكلمات|اكتب الجمل|راجع الكلمات|اكتب الحروف|راجع الحروف',
  'composer homework labels R109');
for (const l of ['Croak exercise for home: ذاكر الدرس',
  'Woof exercise for home: ذاكر الدرس',
  'Squall exercise for home: ذاكر الدرس',
  'Murmur exercise for home: ذاكر الدرس',
  'Whisper exercise for home: ذاكر الدرس',
  'Shout exercise for home: ذاكر الدرس',
  'Scream exercise for home: ذاكر الدرس',
  'Yell exercise for home: ذاكر الدرس',
  'Cry exercise for home: ذاكر الدرس',
  'Sob exercise for home: ذاكر الدرس',
  'Wail exercise for home: ذاكر الدرس',
  'Moan exercise for home: ذاكر الدرس',
  'Groan exercise for home: ذاكر الدرس',
  'Sigh exercise for home: ذاكر الدرس',
  'Gasp exercise for home: ذاكر الدرس',
  'Snort exercise for home: ذاكر الدرس',
  'Neigh exercise for home: ذاكر الدرس']) {
  eq(comp.parseLectureHomeworkOptions([l])[0],
    'ذاكر الدرس', `composer homework label ${l}`);
}
for (const [level, ar] of [['أشجى', 'ممتاز'],
  ['أشجى تماما', 'ممتاز'],
  ['أشجى تماماً', 'ممتاز'],
  ['أطرب', 'ممتاز'],
  ['ألحن', 'ممتاز'],
  ['أندى', 'ممتاز'],
  ['أشدى', 'ممتاز'],
  ['أرخم', 'ممتاز'],
  ['أجهر', 'ممتاز'],
  ['أصدح', 'ممتاز'],
  ['أرنم', 'ممتاز'],
  ['أعزف', 'ممتاز'],
  ['أوقع', 'ممتاز'],
  ['ساهي', 'يحتاج دعم'],
  ['ساهية', 'يحتاج دعم'],
  ['لاهي', 'يحتاج دعم'],
  ['لاهية', 'يحتاج دعم'],
  ['غافل', 'يحتاج دعم'],
  ['غافلة', 'يحتاج دعم'],
  ['ناسي', 'يحتاج دعم'],
  ['ناسية', 'يحتاج دعم'],
  ['بليد', 'يحتاج دعم'],
  ['بليدة', 'يحتاج دعم'],
  ['absolutely perfect', 'ممتاز'],
  ['absolutely untarnished', 'ممتاز'],
  ['absolutely uncorrupted', 'ممتاز'],
  ['absolutely undefiled', 'ممتاز'],
  ['absolutely unpolluted', 'ممتاز'],
  ['absolutely uncontaminated', 'ممتاز'],
  ['absolutely pure', 'ممتاز'],
  ['absolutely clean', 'ممتاز'],
  ['absolutely stainless', 'ممتاز'],
  ['أفتن', 'ممتاز'],
  ['متسيب', 'يحتاج دعم']] as const) {
  ok(comp.formatStudentEvaluationAr({ level }, null, null)?.includes(ar), `composer level ${level}`);
}
for (const l of ['أبحر الواجب', 'جدف الواجب', 'غاص الواجب', 'سبح الواجب',
  'طاف الواجب', 'رسا الواجب', 'أقلع الواجب', 'خاض الواجب',
  'عبر الواجب', 'صاد الواجب', 'حصد الواجب']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: تم'), `hwDone yes ${l}`);
}
for (const l of ['ما أبحرش واجبه', 'لسه ما أبحرتش الواجب', 'ما جدفش واجبه',
  'لسه ما جدفتش الواجب', 'ما غاصش واجبه', 'لسه ما غصتش الواجب',
  'ما سبحش واجبه', 'لسه ما سبحتش الواجب', 'ما طافش واجبه',
  'لسه ما طفتش الواجب', 'ما رساش واجبه', 'لسه ما رسيتش الواجب',
  'ما أقلعش واجبه', 'لسه ما أقلعتش الواجب', 'ما خاضش واجبه',
  'لسه ما خضتش الواجب', 'ما عبرش واجبه', 'لسه ما عبرتش الواجب',
  'ما صادش واجبه']) {
  ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, l)?.includes('الواجب السابق: لم يتم'), `hwDone no ${l}`);
}
const grain: any = await import('../services/grainService');
const zoom: any = await import('../services/zoomService');
for (const noun of ['جراج', 'مصعد', 'أسانسير', 'شباك', 'باب',
  'حيطة', 'سقف', 'أرضية', 'جدار', 'حائط', 'عمود', 'درابزين',
  'قفل']) {
  for (const form of [noun, 'ال' + noun]) {
    for (const suf of ['الأونلاين', 'أونلاين']) {
      const l = `كلمة سر ${form} ${suf}`;
      ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
      ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
    }
  }
}
for (const l of ['كلمة سر تراس الأونلاين', 'كلمة سر عطفة الأونلاين']) {
  ok(!grain.redactGrainSecrets(l + ': ' + SECRET).includes(SECRET), `grain redact ${l}`);
  ok(!zoom.redactZoomSecrets(l + ': ' + SECRET).includes(SECRET), `zoom redact ${l}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('كلمة سر جراج الأونلاين')
  && pySrc.includes('كلمة سر تراس الأونلاين'),
  'py sanitize pin R109');
const stems = ['coachmaker', 'harnessmaker', 'hatter',
  'capmaker', 'perukemaker', 'lacemaker', 'ribbonmaker',
  'slater', 'pavior', 'paver', 'inkmaker', 'glassmaker',
  'brickmaker', 'tilemaker', 'pipemaker', 'broommaker',
  'matchmaker', 'typefounder', 'maltster', 'skinner',
  'leatherdresser', 'saddletreemaker', 'whipmaker',
  'clothier'];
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
for (const tpl of ['كلمة سر جراج الأونلاين: ',
  'كلمة سر الجراج أونلاين: ',
  'كلمة سر مصعد الأونلاين: ',
  'كلمة سر أسانسير الأونلاين: ',
  'كلمة سر شباك الأونلاين: ',
  'كلمة سر باب الأونلاين: ',
  'كلمة سر حيطة الأونلاين: ',
  'كلمة سر سقف الأونلاين: ',
  'كلمة سر أرضية الأونلاين: ',
  'كلمة سر جدار الأونلاين: ',
  'كلمة سر حائط الأونلاين: ',
  'كلمة سر عمود الأونلاين: ',
  'كلمة سر درابزين الأونلاين: ',
  'كلمة سر قفل الأونلاين: ',
  'كلمة سر تراس الأونلاين: ']) {
  eq(grain.normalizeGrainPersonalTokenInput(tpl + 'abc123'), 'abc123', `grain token ${tpl.trim()}`);
  eq(zoom.normalizeZoomCredentialInput(tpl + 'abc123'), 'abc123', `zoom credential ${tpl.trim()}`);
}
const link: any = await import('../utils/recordingLinkUtils');
for (const u of ['https://owncast.online/abc',
  'https://streamlabs.com/abc',
  'https://fastpix.io/abc',
  'https://castr.com/abc',
  'https://golightstream.com/abc',
  'https://vimeo.com/abc',
  'https://joinpeertube.org/abc',
  'https://sohu.com/abc',
  'https://naver.com/abc',
  'https://stream.me/abc',
  'https://azubu.tv/abc',
  'https://mlg.tv/abc',
  'https://vid.me/abc',
  'https://vine.co/abc',
  'https://periscope.tv/abc',
  'https://younow.com/abc',
  'https://liveme.com/abc',
  'https://bigo.tv/abc',
  'https://tango.me/abc',
  'https://imo.im/abc',
  'https://diode.zone/abc',
  'https://tilvids.com/abc',
  'https://spectra.video/abc',
  'https://ustream.tv/abc']) {
  eq(link.pickRecordingLinkFromMessageText('التسجيل ' + u + ' هنا'), u, `link ${u}`);
}
for (const u of ['https://owncast.online/', 'https://vimeo.com/']) {
  eq(link.pickRecordingLinkFromMessageText(u), undefined, `link homepage ${u}`);
}
eq(link.pickRecordingLinkFromMessageText('https://drive.google.com/file/d/abc123/view'),
  undefined, 'link drive stays material');
const ota: any = await import('../shared/otaUpdate');
for (const adj of ['combined', 'merged', 'unified', 'joint',
  'collective', 'shared', 'sole', 'single', 'only', 'lone',
  'unique', 'singular', 'exclusive', 'dedicated', 'special',
  'particular', 'specific', 'certain']) {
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
for (const adj of ['canonical', 'head', 'top', 'focal',
  'pivotal', 'crucial']) {
  const s = `Size of the ${adj} software build: 5 MB`;
  eq(ota.otaManifestSizeBytes(s), 5000000, `ota size ${s}`);
}
const zstd: any = await import('../services/zoomSessionStandardizer');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتينًا مساء'), '20:22', 'الثامنة عشرين ودقيقتينًا مساء');
eq(zstd.normalize24HourTime('الثامنة ثلاثين ودقيقتينًا مساء'), '20:32', 'الثامنة ثلاثين ودقيقتينًا مساء');
eq(zstd.normalize24HourTime('الثامنة أربعين ودقيقتينًا مساء'), '20:42', 'الثامنة أربعين ودقيقتينًا مساء');
eq(zstd.normalize24HourTime('الثامنة خمسين ودقيقتينًا مساء'), '20:52', 'الثامنة خمسين ودقيقتينًا مساء');
eq(zstd.normalize24HourTime('الثامنة أربعين ودقيقةً مساء'), '20:41', 'الثامنة أربعين ودقيقةً مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقةً مساء'), '20:21', 'الثامنة عشرين ودقيقةً مساء');
eq(zstd.normalize24HourTime('الثامنة دقيقتينًا وعشرين مساء'), '20:22', 'الثامنة دقيقتينًا وعشرين مساء');
eq(zstd.normalize24HourTime('الثامنة دقيقةً وعشرين مساء'), '20:21', 'الثامنة دقيقةً وعشرين مساء');
eq(zstd.normalize24HourTime('الثامنة اثنتينًا وعشرين مساء'), '20:22', 'الثامنة اثنتينًا وعشرين مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتينًا مساء'), '20:22', 'الثامنة عشرين واثنتينًا مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتانًا مساء'), '20:22', 'الثامنة عشرين واثنتانًا مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتانٍ مساء'), '20:22', 'الثامنة عشرين ودقيقتانٍ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتينِ مساء'), '20:22', 'الثامنة عشرين ودقيقتينِ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتينُ مساء'), '20:22', 'الثامنة عشرين ودقيقتينُ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتينَ مساء'), '20:22', 'الثامنة عشرين ودقيقتينَ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتانِ مساء'), '20:22', 'الثامنة عشرين ودقيقتانِ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتانُ مساء'), '20:22', 'الثامنة عشرين ودقيقتانُ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتانَ مساء'), '20:22', 'الثامنة عشرين ودقيقتانَ مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتينًا دقيقة مساء'), '20:22', 'الثامنة عشرين ودقيقتينًا دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين واثنتينًا دقيقة مساء'), '20:22', 'الثامنة عشرين واثنتينًا دقيقة مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقتينًا مساء'), '20:22', 'الثامنة عشرين دقيقتينًا مساء');
eq(zstd.normalize24HourTime('الثامنة عشرين دقيقة مساء'), '20:20', 'الثامنة عشرين دقيقة مساء bare-tens minute noun neighbour');
eq(zstd.normalize24HourTime('الثامنة عشرين ودقيقتينٍ مساء'), '20:22', 'الثامنة عشرين ودقيقتينٍ مساء neighbour');
eq(zstd.normalize24HourTime('7'), '17:00', 'bare small hour fallback');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
const core: any = await import('../shared/recordingMirrorCore');
for (const suf of ['Part' + '➿'.repeat(13) + '2', 'Teil' + '➿'.repeat(13) + '2',
  'Part' + '➰'.repeat(13) + '2', 'Teil' + '➰'.repeat(13) + '2',
  'Part' + '➿➰'.repeat(6) + '➿2', 'Part' + '➰➿'.repeat(6) + '➰2',
  'Part' + '➿'.repeat(13) + ' 2', 'Part ' + '➿'.repeat(13) + '2']) {
  const t = 'Friday - 19:00 - Gruppe A ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner dash-less suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core dash-less suffix ${suf}`);
}
for (const suf of ['Part' + '➿'.repeat(13) + '2', 'Teil' + '➿'.repeat(13) + '2',
  'Part' + '➰'.repeat(13) + '2', 'Teil' + '➰'.repeat(13) + '2',
  'Part' + '➿➰'.repeat(6) + '➿2', 'Part' + '➰➿'.repeat(6) + '➰2']) {
  const t = 'Friday - 19:00 - Gruppe A - ' + suf;
  eq(common.parseStandardizedMirrorTitle(t)?.groupName, 'Gruppe A', `mirror runner suffix ${suf}`);
  eq(core.isStandardizedMirrorTitle(t), true, `mirror core suffix ${suf}`);
}
eq(core.isStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), false, 'mirror (Part-2) terminal');
eq(common.parseStandardizedMirrorTitle('Friday - 19:00 - Gruppe A (Part-2)'), null, 'mirror runner (Part-2) terminal');
ok(pySrc.includes('(?:Part|Teil)\\s*' + '➿'.repeat(13))
  && pySrc.includes('الجزء\\s*[-:]?')
  && pySrc.includes('\\(Part[\\s-]'), 'py mirror suffix pin R109');
const storage: any = await import('../services/storageService');
for (const dev of ['البشكير', 'المنشفة', 'الموكيت', 'البرنس',
  'الروب', 'البيجامة', 'الجلابية', 'العباية', 'الطرحة',
  'الحجاب', 'القميص']) {
  for (const m of [`امتلأت تماما مساحة ${dev}`,
    `امتلأت تماماً مساحة ${dev}`,
    `امتلأت مساحة ${dev} تماما`,
    `امتلأت مساحة ${dev} تماماً`]) {
    eq(storage.isQuotaExceededError(new Error(m)), true, `quota ${m}`);
  }
}
eq(storage.isQuotaExceededError(new Error('امتلأت تماما مساحة الطاولة')), true, 'quota طاولة neighbour');
eq(storage.isQuotaExceededError(new Error('network timeout')), false, 'quota negative');
const merge: any = await import('../services/sync/mergeEngine');
for (const s of ['charring-wanted', 'scorching-wanted',
  'searing-wanted', 'singeing-wanted', 'igniting-wanted',
  'kindling-wanted', 'smouldering-wanted', 'smoldering-wanted',
  'flaming-wanted', 'blazing-wanted', 'glowing-wanted',
  'thawing-wanted', 'freezing-wanted', 'cracking-wanted',
  'splitting-wanted',
  'ذائب مطلوب', 'ذائب مطلوبة', 'ذائبة مطلوبة', 'ذائبة مطلوب',
  'متجمد مطلوب', 'متجمد مطلوبة', 'متجمدة مطلوبة', 'متجمدة مطلوب',
  'متشقق مطلوب', 'متشقق مطلوبة', 'متشققة مطلوبة', 'متشققة مطلوب',
  'متكسر مطلوب', 'متكسر مطلوبة', 'متكسرة مطلوبة', 'متكسرة مطلوب',
  'مفحم مطلوب', 'مفحم مطلوبة', 'مفحمة مطلوبة', 'مفحمة مطلوب',
  'متوهج مطلوب', 'متوهج مطلوبة', 'متوهجة مطلوبة', 'متوهجة مطلوب',
  'blasting-wanted']) {
  eq(merge.isDeletedSyncRecord({ status: s }), true, `sync deleted ${s}`);
}
for (const s of ['scheduled-wanted', 'scheduling-wanted',
  'booked-wanted', 'booking-wanted', 'reserved-wanted',
  'reserving-wanted', 'appointed-wanted', 'assigned-wanted',
  'allocated-wanted', 'designated-wanted', 'nominated-wanted',
  'معين مطلوب', 'معين مطلوبة', 'معينة مطلوبة', 'معينة مطلوب',
  'مخصص مطلوب', 'مخصص مطلوبة', 'مخصصة مطلوبة', 'مخصصة مطلوب',
  'مرشح مطلوب', 'مرشح مطلوبة', 'مرشحة مطلوبة', 'مرشحة مطلوب',
  'depositing-wanted']) {
  eq(merge.isArchivedSyncRecord({ status: s }), true, `sync archived ${s}`);
}
eq(merge.isDeletedSyncRecord({ status: 'active' }), false, 'sync active not deleted');
eq(merge.isDeletedSyncRecord({ deleted: 'false' }), false, 'sync false flag not deleted');
console.log(`review23Round109Grain20261221: ${n} checks passed`);
