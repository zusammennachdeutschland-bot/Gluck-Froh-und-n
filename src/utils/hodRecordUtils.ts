// R23R30: supervision records reach HodHubView raw from sync /
// localStorage (backup restore canonicalizes, the live read path
// did not) — exact compares miscounted variant spellings: a note
// typed 'Student'/'طالب' vanished from its filter tab, pinned:
// 'false' (truthy) counted pinned, deleted:'false' hid a live
// note while isDeleted/deletedAt/status:'deleted' resurrected,
// 'active'/نشطة action plans and 'Resolved'/تم الحل complaints
// miscounted, and غياب/ABSENCE attendance rows matched nothing.
// One shared reading, mirroring backupEngine's sanitizers.
import { isDeletedRecord } from './studentGroupGuards';
import type { SchoolNoteType } from '../types';

const norm = (v: unknown): string =>
  typeof v === 'string'
    // R23R52: Arabic-digit counts (٥ حصص) read undefined.
    ? v.trim().toLowerCase().replace(/[-\s]+/g, '_')
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    : '';

const boolish = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string'
    // R23R34: نعم/ايوه/ja flag spellings counted live here.
    && ['true', 'yes', 'on', 'y', '1', 'نعم', 'ايوه', 'أيوه', 'ja',
      // R23R37: t/✓/صح/wahr/١ counted live here.
      't', '✓', '✔', 'صح', 'wahr', '١',
      // R23R38: checkbox x/✅/☑/checked, si/oui, 1.0/01 and
      // trailing punctuation counted live here.
      'x', '✅', '☑', 'checked', 'si', 'oui', '1.0', '01',
      // R23R38b: VS16 checkbox forms, تمام/أكيد/jawohl/sí/sim/
      // evet/yep/yeah and 01.0/1,0 counted live here.
      '✔️', '☑️', 'تمام', 'أكيد', 'jawohl', 'sí', 'sim',
      'evet', 'yep', 'yeah', '01.0', '1,0',
      // R23R39: VS15 checkbox forms, 🗸/🗹/👍, تماماً/ماشي/
      // حاضر/طبعا/بالتأكيد, gewiss/klar/genau/stimmt, correct/
      // affirmative/yup/aye/okay and ۱/①/１ counted live here.
      '✔︎', '☑︎', '🗸', '🗹', '👍', '👍🏽', 'تماماً', 'ماشي',
      'حاضر', 'طبعا', 'طبعاً', 'بالتأكيد', 'gewiss',
      'sicherlich', 'klar', 'genau', 'richtig', 'stimmt',
      'correct', 'right', 'affirmative', 'yup', 'aye',
      'okey', 'okay', '۱', '①', '１',
      // R23R40: 🆗/👌/💯/✅︎, أيوا/آه/طيب/خلاص,
      // selbstverständlich/natürlich/sicher, definitely/
      // certainly/sure and ⑴/⒈/𝟏/𝟙 counted live here.
      '🆗', '👌', '💯', '✅︎', 'أيوا', 'ايوا', 'آه', 'اه',
      'طيب', 'خلاص', 'selbstverständlich', 'natürlich',
      'freilich', 'sicher', 'absolut', 'definitely',
      'certainly', 'sure', '⑴', '⒈', '𝟏', '𝟙',
      // R23R41: 🟢/تمام التمام/اكيد/②/Ⅰ/ⅰ/⓵/❶/➊/yes
      // please counted live here.
      '🟢', 'تمام التمام', 'اكيد', '②', 'Ⅰ', 'ⅰ', '⓵',
      '❶', '➊', 'yes please',
      // R23R42: 🟩/👍👍 counted live here.
      '🟩', '👍👍',
      // R23R43: doubled boolish + تمام جدا/ايوه صح/ja klar/
      // yes yes counted live here.
      '🟢🟢', '✅✅', '✔✔', '👌👌', '☑☑', 'تمام جدا',
      'ايوه صح', 'ja klar', 'yes yes',
      // R23R44: doubled boolish counted live here.
      'yep yep', 'ok ok', 'ja ja', 'تمام تمام', 'ايوه ايوه',
      'نعم نعم', '🆗🆗',
      // R23R45: doubled boolish counted live here.
      'sure sure', 'klar klar', 'ماشي ماشي', 'طيب طيب',
      'أكيد أكيد', 'صح صح', '💯💯', '✔️✔️',
      // R23R46: yup yup/absolutely/of course/طبعا طبعا/من
      // عيني/alles klar/👍🏻/✅✅✅/roger counted live here.
      'yup yup', 'yeah yeah', 'absolutely', 'of course',
      'for sure', 'طبعا طبعا', 'حاضر حاضر', 'من عيني',
      'تمام اوي', 'ايوه تمام', 'alles klar', '👍🏻',
      '✅✅✅', '🟢🟢🟢', 'okay okay', 'roger',
      // R23R47: sure thing/you bet/by all means/na klar/uh
      // huh/mm hmm/positive counted live here.
      'sure thing', 'you bet', 'by all means', 'na klar',
      'uh huh', 'mm hmm', 'positive',
      // R23R48: roger that/10-4/naturally/klar doch/أيوه
      // طبعا/موافق/ok dokey/yeppers/yea/surely/indeed/
      // without doubt/حتما/بالطبع counted live here.
      'roger that', '10-4', 'naturally', 'klar doch',
      'أيوه طبعا', 'موافق', 'ok dokey', 'yeppers', 'yea',
      'surely', 'indeed', 'without doubt', 'حتما', 'بالطبع',
      // R23R49: you betcha/absolutely yes/oh yes/righto/
      // okey dokey/will do/without a doubt/ja sicher/aber
      // ja/اكيد طبعا/من غير شك/بلا شك/مؤكد/aye aye live here.
      'you betcha', 'absolutely yes', 'yes indeed', 'oh yes',
      'heck yes', 'darn right', 'righto', 'okey dokey',
      'okidoki', 'will do', 'can do', 'count on it',
      'without a doubt', 'no doubt', 'undoubtedly',
      'ja sicher', 'ja genau', 'aber ja', 'na sicher',
      'اكيد طبعا', 'طبعا اكيد', 'من غير شك', 'بلا شك', 'مؤكد',
      'ايوه اكيد', 'certainly yes', 'sure can', 'too right',
      'yessir', 'yes sir', 'aye aye',
      // R23R50: copy that/uh-huh/mm-hmm/yuppers/اكيد اكيد/you
      // got it/consider it done/logisch/ايوه طبعا/أيوه أكيد
      // counted live here.
      'copy that', 'uh-huh', 'mm-hmm', 'yuppers', 'اكيد اكيد',
      'you got it', 'consider it done', 'logisch',
      'ايوه طبعا', 'أيوه أكيد',
      // R23R51: okey-dokey/righty-o/selbstredend/لا شك/ايوه يا
      // فندم/roger dodger counted live here.
      'okey-dokey', 'okay-dokey', 'righty-o', 'okey doke',
      'selbstredend', 'versteht sich', 'لا شك', 'من غير كلام',
      'ايوه يا فندم', 'حاضر يا فندم', 'roger dodger',
      'yessum', 'ja freilich', 'aber sicher', 'طبعا يا فندم',
      'اكيد يا فندم',
      // R23R52: تمام يا فندم/حاضر يا باشا/من عينيا/على راسي/
      // affirmative sir/aber gewiss/ja doch counted live here.
      'تمام يا فندم', 'ماشي يا فندم', 'حاضر يا باشا',
      'ايوه يا باشا', 'تمام يا باشا', 'من عينيا', 'على راسي',
      'حاضرين', 'موافقين', 'affirmative sir', 'yes maam',
      'aber gewiss', 'gewiss doch', 'na klar doch', 'oh ja',
      'ja doch', 'freilich ja', 'selbstverständlich ja',
      'you got it boss', 'sure can do',
      // R23R53: أكيد طبعا/طبعا أكيد/indeed yes/ganz sicher
      // ja/natürlich ja/of course yes counted live here.
      'أكيد طبعا', 'طبعا أكيد', 'indeed yes',
      'ganz sicher ja', 'natürlich ja', 'of course yes',
      // R23R54: surely yes/تمام أكيد/ja natürlich/definitely
      // yes/ايوه أكيد طبعا/yes of course counted live here.
      'surely yes', 'yes surely', 'تمام أكيد', 'أكيد تمام',
      'ja natürlich', 'sicher ja', 'gewiss ja',
      'definitely yes', 'absolutely certainly',
      'ايوه أكيد طبعا', 'طبعا ايوه', 'yes of course',
      'jawohl ja', 'klar doch ja',
      // R23R55: yep sure/ايوه طبعا أكيد/doch ja/yes
      // absolutely/تمام طبعا/ماشي أكيد/ok surely/klar ja/
      // genau ja/right yes/true yes counted live here.
      'yep sure', 'sure yep', 'ايوه طبعا أكيد', 'doch ja',
      'yes absolutely', 'yes certainly', 'تمام طبعا',
      'طبعا تمام', 'ماشي أكيد', 'أكيد ماشي', 'ok surely',
      'surely ok', 'klar ja', 'genau ja', 'right yes',
      'yes right', 'true yes', 'yes true',
      // R23R56: yeah sure/yep absolutely/ok yes/okay yes/
      // jawohl ja/genau doch/sicher doch/ايوه حاضر/تمام
      // حاضر/ماشي حاضر/طبعا حاضر/أكيد حاضر counted live here.
      'yeah sure', 'sure yeah', 'yep absolutely',
      'absolutely yep', 'ok yes', 'yes ok', 'okay yes',
      'yes okay', 'jawohl ja', 'ja jawohl', 'genau doch',
      'doch genau', 'sicher doch', 'doch sicher',
      'ايوه حاضر', 'حاضر ايوه', 'تمام حاضر', 'حاضر تمام',
      'ماشي حاضر', 'طبعا حاضر', 'أكيد حاضر',
      // R23R57: yes yes yes/ja ja ja/doch doch/genau
      // genau/sicher sicher/absolutely absolutely/
      // jawohl jawohl/تمام يا فندم حاضر counted live here.
      'yes yes yes', 'ja ja ja', 'doch doch',
      'genau genau', 'sicher sicher',
      'absolutely absolutely', 'jawohl jawohl',
      'تمام يا فندم حاضر',
      // R23R58: أيوه doubled/with حاضر/تمام/نعم/أكيد/
      // طبعا/ماشي counted live here.
      'أيوه أيوه', 'أيوه حاضر', 'تمام أيوه',
      'أيوه تمام', 'حاضر أيوه', 'نعم أيوه',
      'أيوه نعم', 'أكيد أيوه', 'طبعا أيوه',
      'ماشي أيوه',
      // R23R59: أيوه صح/نعم حاضر/تمام ماشي/ja bitte/
      // genau richtig counted live here.
      'أيوه صح', 'صح أيوه', 'أيوه ماشي', 'أيوه حاضر تمام', 'أيوه تمام حاضر', 'نعم حاضر', 'نعم تمام', 'نعم أكيد', 'نعم طبعا', 'تمام نعم', 'حاضر نعم', 'أكيد نعم', 'طبعا نعم', 'ماشي نعم', 'حاضر أكيد', 'حاضر طبعا', 'حاضر ماشي', 'تمام ماشي', 'ماشي تمام', 'طبعا ماشي', 'تمام طبعا أكيد', 'ja bitte', 'ja gern', 'ja gerne', 'ja danke', 'doch bitte', 'klar bitte', 'sicher bitte', 'genau richtig', 'richtig genau', 'stimmt genau', 'genau stimmt',
      // R23R60: أيوه بالضبط/نعم بالفعل/نعم صحيح/doch
      // natürlich counted live here.
      'أيوه بالضبط', 'بالضبط أيوه', 'نعم بالفعل', 'أيوه بالفعل', 'نعم بالضبط', 'نعم صحيح', 'صحيح نعم', 'doch natürlich', 'natürlich doch',
      // R23R61: yes definitely/نعم بالتأكيد/ja absolut/
      // yes for sure counted live here.
      'yes definitely', 'yes definitely yes', 'نعم بالتأكيد',
      'أيوه بالتأكيد', 'بالتأكيد أيوه', 'ja absolut',
      'absolut ja', 'yes for sure', 'for sure yes',
      'ja doch doch',
      // R23R62: نعم فعلا/yes correct/تمام صح counted live.
      'نعم فعلا', 'فعلا نعم', 'yes correct', 'correct yes',
      'تمام صح', 'صح تمام',
      // R23R63: نعم حتما/ja gewiss/نعم بلا شك/yes truly/
      // نعم حقا counted live here.
      'نعم حتما', 'حتما نعم', 'ja gewiss', 'نعم بلا شك',
      'بلا شك نعم', 'yes truly', 'truly yes', 'نعم حقا',
      'حقا نعم',
      // R23R64: نعم قطعا/ja sicher doch/نعم يقينا/نعم
      // والله/yes absolutely truly counted live here.
      'نعم قطعا', 'قطعا نعم', 'ja sicher doch',
      'نعم بالتأكيد حقا', 'yes absolutely truly', 'نعم يقينا',
      'يقينا نعم', 'ja freilich doch', 'نعم والله',
      'والله نعم', 'yes indeed truly',
      // R23R65: نعم بكل تأكيد/ja gewiss/unbedingt/klar
      // doch/yes certainly/definitely/of course truly/
      // نعم أكيد أكيد counted live here.
      'نعم بكل تأكيد', 'بكل تأكيد نعم', 'ja gewiss doch',
      'ja unbedingt doch', 'yes certainly truly',
      'yes definitely truly', 'نعم أكيد أكيد',
      'ja klar doch', 'yes of course truly',
      // R23R66: بالتأكيد نعم/ja natürlich doch/yes surely
      // truly counted live here.
      'بالتأكيد نعم', 'ja natürlich doch',
      'yes surely truly',
      // R23R67: بالتأكيد طبعا/تمام بالتأكيد counted live.
      'بالتأكيد طبعا', 'تمام بالتأكيد',
      // R23R68: أكيداً/حتماً/قطعا/دون شك/auf jeden
      // fall/اه طبعا/آه أكيد/أيوا أكيد counted live.
      'أكيداً', 'حتماً', 'قطعا', 'قطعاً', 'دون شك',
      'auf jeden fall', 'اه طبعا', 'آه أكيد',
      'أيوا أكيد', 'ايوا طبعا',
      // R23R69: يقيناً/يقينا/بلا/دون أدنى شك/بكل يقين/
      // auf alle Fälle/in jedem Fall/اه اكيد/آه طبعا/
      // aber natürlich/natürlich aber counted live.
      'يقيناً', 'يقينا', 'بلا أدنى شك', 'دون أدنى شك',
      'بكل يقين', 'auf alle fälle', 'in jedem fall',
      'اه اكيد', 'آه طبعا', 'aber natürlich',
      'natürlich aber',
      // R23R70: بدون شك/طبعاً طبعاً/مليون في المية/
      // zweifellos/ohne zweifel/ganz/absolut sicher/
      // bestimmt/hundert prozent/100% counted live.
      'بدون شك', 'طبعاً طبعاً', 'مليون في المية',
      'zweifellos', 'ohne zweifel', 'ganz sicher',
      'absolut sicher', 'bestimmt', 'hundert prozent',
      '100%',
      // R23R71: kein/ohne jeden Zweifel, zweifelsohne,
      // مفيش/ما فيش شك, مليون المية, tausend Prozent,
      // hundred percent, positively, ganz gewiss, mit
      // Sicherheit, بكل تأكيد counted live.
      'kein zweifel', 'ohne jeden zweifel',
      'zweifelsohne', 'مفيش شك', 'ما فيش شك',
      'مليون المية', 'tausend prozent',
      'hundred percent', 'positively', 'ganz gewiss',
      'mit sicherheit', 'بكل تأكيد',
      // R23R72: völlig sicher/متأكد تماما/أكيد مية في
      // المية/one hundred/100 percent/ja auf jeden
      // fall/ganz bestimmt/bestimmt ja counted live.
      'völlig sicher', 'متأكد تماما', 'أكيد مية في المية',
      'one hundred percent', '100 percent',
      'ja auf jeden fall', 'ganz bestimmt', 'bestimmt ja',
      // R23R73: 100% sicher/sicher zu 100%/مؤكد مية
      // في المية/أكيد مية بالمئة/ja zu 100 prozent/
      // definitiv ja/ja definitiv counted live.
      '100% sicher', 'sicher zu 100%',
      'مؤكد مية في المية', 'أكيد مية بالمئة',
      'ja zu 100 prozent', 'definitiv ja', 'ja definitiv',
      // R23R74: sicher zu hundert prozent,
      // hundertprozentig sicher, مؤكد مية بالمئة, ja zu
      // hundert prozent, definitiv/absolut/ganz
      // definitiv, متأكد مية في المية, يقينا أكيد live.
      'sicher zu hundert prozent',
      'hundertprozentig sicher', 'مؤكد مية بالمئة',
      'ja zu hundert prozent', 'definitiv',
      'absolut definitiv', 'ganz definitiv',
      'متأكد مية في المية', 'يقينا أكيد',
      // R23R75: hundert prozent sicher/sicher hundert
      // prozent/ja hundert prozent/hundertprozentig ja,
      // مؤكد/متأكد مائة بالمائة/في المائة, يقينا صحيح,
      // sicher zu/100 prozent sicher, مؤكد 100 بالمئة live.
      'hundert prozent sicher', 'sicher hundert prozent',
      'ja hundert prozent', 'hundertprozentig ja',
      'مؤكد مائة بالمائة', 'متأكد مائة في المائة',
      'يقينا صحيح', 'sicher zu 100 prozent',
      '100 prozent sicher', 'مؤكد 100 بالمئة',
      // R23R76: مؤكد مائة في المائة, متأكد مائة بالمائة,
      // مؤكد/متأكد مئة في المئة/بالمئة, totally/
      // absolutely sure, 100/one hundred percent sure,
      // مؤكد تماما live.
      'مؤكد مائة في المائة', 'متأكد مائة بالمائة',
      'مؤكد مئة في المئة', 'متأكد مئة بالمئة',
      'totally sure', 'absolutely sure',
      '100 percent sure', 'one hundred percent sure',
      'مؤكد تماما',
      // R23R77: متأكد/مؤكد مائة في المية, متأكد مية
      // بالمئة/في المئة, أكيد مائة في المائة,
      // definitely/really/very sure, متأكد جدا/أوي live.
      'متأكد مائة في المية', 'مؤكد مائة في المية',
      'متأكد مية بالمئة', 'متأكد مية في المئة',
      'أكيد مائة في المائة', 'definitely sure',
      'really sure', 'very sure', 'متأكد جدا',
      'متأكد أوي',
      // R23R78: مؤكد مية في المئة, متأكد مائة بالمئة,
      // pretty/quite/so sure, متأكد قوي/خالص live.
      'مؤكد مية في المئة', 'متأكد مائة بالمئة',
      'pretty sure', 'quite sure', 'so sure',
      'متأكد قوي', 'متأكد خالص',
      // R23R79: متأكد/مؤكد/أكيد مائة في المئة,
      // متأكد مئة في المئة live.
      'متأكد مائة في المئة', 'مؤكد مائة في المئة',
      'أكيد مائة في المئة', 'متأكد مئة في المئة',
      // R23R84: أكيد/مؤكد مئة في المئة live.
      'أكيد مئة في المئة', 'مؤكد مئة في المئة',
      // R23R85: مؤكد/أكيد مئة/مائة بالمئة live.
      'مؤكد مئة بالمئة', 'أكيد مئة بالمئة',
      'مؤكد مائة بالمئة', 'أكيد مائة بالمئة']
      .includes(v.trim().toLowerCase().replace(/[.!]+$/, '')));

export function normalizeSchoolNoteType(v: unknown): SchoolNoteType {
  const t = norm(v);
  // R23R33: تلميذ/تلميذة/schüler vanished from the student tab,
  // مجموعة/klasse from the class tab.
  if (['student', 'طالب', 'طالبة', 'تلميذ', 'تلميذة', 'schüler',
    // R23R34: طلاب/طالبات/schülerin vanished from the student tab.
    'schueler', 'طلاب', 'طالبات', 'schülerin', 'schuelerin',
    // R23R35: تلميذات vanished from the student tab.
    'تلميذات', 'schülerinnen',
    // R23R38b: schuelerinnen (digraph) vanished too.
    'schuelerinnen',
    // R23R39: schülerinnen und schüler vanished from the tab.
    'schülerinnen_und_schüler',
    // R23R40: digraph/paired student spellings vanished too.
    'schuelerinnen_und_schueler', 'طالبات_وطلاب',
    'تلاميذ_وتلميذات', 'schülerinnen/schüler',
    // R23R41: paired student spellings vanished too.
    'طالب_وطالبة', 'schüler_und_schülerinnen',
    'تلميذ_وتلميذة', 'الطلاب_والطالبات',
    // R23R42: paired student spellings vanished too.
    'طالبة_وطالب', 'schülerinnen_und_schüler',
    'تلميذات_وتلاميذ',
    // R23R43: paired student spellings vanished too.
    'طالبات_وطلاب', 'schülerinnen_und_schülern',
    'الأولاد_والبنات',
    // R23R44: طالبات المدرسة/أولاد المدرسة/Schülerinnen der
    // Schule vanished from the student tab.
    'طالبات_المدرسة', 'أولاد_المدرسة',
    'schülerinnen_der_schule',
    // R23R45: بنات المدرسة/فتيات المدرسة/تلاميذ المدرسة/
    // Mädchen der Schule vanished from the student tab.
    'بنات_المدرسة', 'فتيات_المدرسة', 'تلاميذ_المدرسة',
    'mädchen_der_schule',
    // R23R46: Schüler/Kinder der Schule/أطفال المدرسة
    // vanished from the student tab.
    'schüler_der_schule', 'kinder_der_schule',
    'أطفال_المدرسة',
    // R23R47: طلاب المدرسة/Jungen der Schule vanished too.
    'طلاب_المدرسة', 'jungen_der_schule',
    // R23R48: أولاد وبنات المدرسة/Schülerinnen und Schüler
    // der Schule vanished from the student tab.
    'أولاد_وبنات_المدرسة',
    'schülerinnen_und_schüler_der_schule',
    // R23R49: طلاب وطالبات المدرسة/Schüler und Schülerinnen
    // der Schule vanished from the student tab.
    'طلاب_وطالبات_المدرسة',
    'schüler_und_schülerinnen_der_schule',
    'تلاميذ_وتلميذات_المدرسة',
    'kinder_und_jugendliche_der_schule', 'أبناء_المدرسة',
    'بنات_وأولاد_المدرسة',
    // R23R50: طلاب الصف/أولياء أمور الطلاب/Eltern der Schüler
    // vanished from the student tab.
    'طلاب_الصف', 'طالبات_الصف', 'schüler_der_klasse',
    'schülerinnen_der_klasse', 'أطفال_الصف',
    'kinder_der_klasse', 'أولياء_أمور_الطلاب',
    'eltern_der_schüler', 'أولياء_الأمور_والطلاب',
    // R23R51: بنات الصف/Mädchen der Klasse/Schulkinder vanished
    // from the student tab.
    'بنات_الصف', 'أولاد_الصف', 'mädchen_der_klasse',
    'jungen_der_klasse', 'تلاميذ_الصف', 'schulkinder',
    'طالبات_الفصل', 'تلميذات_الصف',
    // R23R52: أطفال الفصل/Schüler der Klassen vanished from
    // the student tab.
    'أطفال_الفصل', 'طلاب_الفصول', 'schüler_der_klassen',
    'kinder_der_klassen', 'تلاميذ_الفصول',
    // R23R53: كل الطلاب/alle Schüler vanished from the tab.
    'كل_الطلاب', 'alle_schüler',
    // R23R54: لجميع الطلاب/for all students/an alle Schüler/
    // طلاب الفصل/class students/كل طالب/jeder Schüler/every
    // student vanished from the student tab.
    'لجميع_الطلاب', 'for_all_students', 'an_alle_schüler',
    'طلاب_الفصل', 'class_students', 'كل_طالب',
    'jeder_schüler', 'every_student',
    // R23R55: لكل الطلاب/all students/جميع الطلاب/الطلاب
    // كلهم/whole class/الفصل كله/die ganze Klasse/entire
    // class/كل الفصل/لطلاب الفصل كلهم/for the whole class/
    // an die ganze Klasse/كل طلاب الفصل/students of the
    // class vanished from the student tab.
    'لكل_الطلاب', 'all_students', 'جميع_الطلاب',
    'الطلاب_كلهم', 'whole_class', 'الفصل_كله',
    'die_ganze_klasse', 'entire_class', 'كل_الفصل',
    'لطلاب_الفصل_كلهم', 'for_the_whole_class',
    'an_die_ganze_klasse', 'كل_طلاب_الفصل',
    'students_of_the_class',
    // R23R56: لجميع الطلاب والطالبات/all the students/كل
    // الطلاب والطالبات/alle Schülerinnen und Schüler/
    // students and pupils/الطلاب والطالبات كلهم/for all
    // pupils/لكل تلميذ/every pupil/طلاب المدرسة كلهم/
    // pupils of the class/تلاميذ الفصل كلهم vanished.
    'لجميع_الطلاب_والطالبات', 'all_the_students',
    'كل_الطلاب_والطالبات',
    'alle_schülerinnen_und_schüler', 'students_and_pupils',
    'الطلاب_والطالبات_كلهم', 'for_all_pupils', 'لكل_تلميذ',
    'every_pupil', 'طلاب_المدرسة_كلهم',
    'pupils_of_the_class', 'تلاميذ_الفصل_كلهم',
    // R23R57: لكل الطلبة/لجميع الطلبة/an alle Lernenden/
    // for every learner/all learners/لكل المتعلمين/جميع
    // المتعلمين/alle Lernenden/students of the school/
    // طلبة المدرسة كلهم vanished from the student tab.
    'لكل_الطلبة', 'لجميع_الطلبة', 'an_alle_lernenden',
    'for_every_learner', 'all_learners', 'لكل_المتعلمين',
    'جميع_المتعلمين', 'alle_lernenden',
    'students_of_the_school', 'طلبة_المدرسة_كلهم',
    // R23R58: alle Schülerinnen/لجميع التلاميذ/لكل
    // التلاميذ/طلبة المدرسة vanished from the student tab.
    'alle_schülerinnen', 'لجميع_التلاميذ', 'لكل_التلاميذ',
    'طلبة_المدرسة',
    // R23R59: alle schueler/für alle Schüler/كل التلاميذ/
    // each student vanished from the student tab.
    'alle_schueler', 'für_alle_schüler', 'لجميع_التلاميذ_والطلاب', 'students_all', 'each_student', 'لكل_طالب', 'كل_التلاميذ', 'جميع_التلاميذ',
    // R23R60: لكل التلميذات/alle Kinder/كل الأطفال
    // vanished from the student tab.
    'لكل_التلميذات', 'جميع_التلميذات', 'for_each_pupil',
    'alle_kinder', 'كل_الأطفال', 'لجميع_الأطفال',
    'jeder_lernende',
    // R23R61: لكل ولد/كل الأولاد vanished from student tab.
    'لكل_ولد', 'كل_الأولاد',
    // R23R62: per student/für jeden Schüler/للطالب/per
    // pupil/لكل ولد وبنت vanished from student tab.
    'per_student', 'für_jeden_schüler', 'للطالب',
    'per_pupil', 'لكل_ولد_وبنت',
    // R23R63: لكل طالبة/للتلاميذ/للطلاب/for each student/
    // student note/schülernotiz/pro/je Schüler vanished.
    'لكل_طالبة', 'للتلاميذ', 'للطلاب', 'for_each_student',
    'student_note', 'schülernotiz', 'pro_schüler',
    'je_schüler',
    // R23R64: للطالبات/للتلميذات/for every student/je/pro
    // student/schülerbezogen vanished from student tab.
    'للطالبات', 'للتلميذات', 'for_every_student',
    'je_student', 'pro_student', 'schülerbezogen',
    // R23R65: للطالبة/für Schüler(innen)/for pupils/
    // schülerbezogene vanished from student tab.
    'للطالبة', 'für_schüler', 'für_schülerinnen',
    'for_pupils', 'schülerbezogene',
    // R23R66: للتلميذة/für die Schülerin/für Kinder/for
    // kids/children/kindbezogene/student-/pupil-related
    // vanished from student tab.
    'للتلميذة', 'für_die_schülerin', 'für_kinder',
    'for_kids', 'for_children', 'kindbezogene',
    'student_related', 'pupil_related',
    // R23R67: للتلميذ/für den Schüler/for student(s)/
    // pupil/kindbezogen/للولد/للبنت/للأولاد/للبنات/
    // für den Jungen/das Mädchen/for boy/girl(s)/
    // jungen-/mädchenbezogene vanished from student tab.
    'للتلميذ', 'für_den_schüler', 'for_student',
    'for_students', 'for_pupil', 'kindbezogen', 'للولد',
    'للبنت', 'للأولاد', 'للبنات', 'für_den_jungen',
    'für_das_mädchen', 'for_boy', 'for_girl', 'for_boys',
    'for_girls', 'jungenbezogene', 'mädchenbezogene',
    // R23R68: عن/بخصوص التلميذ/الطالب/الطلاب/for/about
    // the student/about student/schuelerbezogen vanished
    // from the student tab.
    'عن_التلميذ', 'بخصوص_التلميذ', 'عن_الطالب',
    'بخصوص_الطالب', 'for_the_student',
    'about_the_student', 'about_student',
    'schuelerbezogen', 'عن_الطلاب',
    // R23R69: بخصوص/عن التلاميذ/طالب/about pupils/
    // the pupil/schuelerbezogene/عن/بخصوص الأولاد
    // vanished from the student tab.
    'بخصوص_التلاميذ', 'عن_التلاميذ', 'عن_طالب',
    'بخصوص_طالب', 'about_pupils', 'about_the_pupil',
    'schuelerbezogene', 'عن_الأولاد', 'بخصوص_الأولاد',
    // R23R70: بخصوص/عن العيال/الأطفال/about kids/
    // children/kinderbezogene vanished from student tab.
    'بخصوص_العيال', 'عن_العيال', 'بخصوص_الأطفال',
    'عن_الأطفال', 'about_kids', 'about_children',
    'kinderbezogene',
    // R23R71: بخصوص/عن الولاد/البنات/about the
    // boys/girls vanished from student tab.
    'بخصوص_الولاد', 'عن_الولاد', 'بخصوص_البنات',
    'about_the_boys', 'about_the_girls',
    // R23R72: بخصوص الطلاب/about the students/über die
    // Schüler vanished from student tab.
    'بخصوص_الطلاب', 'about_the_students',
    'über_die_schüler',
    // R23R73: about the pupils/über die Kinder/عن
    // الطالبات/regarding students/über die
    // Schülerinnen vanished from student tab.
    'about_the_pupils', 'über_die_kinder',
    'عن_الطالبات', 'regarding_students',
    'über_die_schülerinnen',
    // R23R74: über die Mädchen/عن البنات/regarding
    // pupils/about schoolchildren/عن التلميذات vanished
    // from student tab.
    'über_die_mädchen', 'عن_البنات',
    'regarding_pupils', 'about_schoolchildren',
    'عن_التلميذات',
    // R23R75: über die Jungen/about learners/regarding
    // children vanished from student tab.
    'über_die_jungen', 'about_learners',
    'regarding_children']
    .includes(t)) return 'student';
  // R23R34: فصول/صفوف/klassen vanished from the class tab.
  if (['class', 'فصل', 'صف', 'مجموعة', 'klasse', 'فصول', 'صفوف',
    // R23R35: مجموعات vanished from the class tab.
    'klassen', 'مجموعات',
    // R23R38b: gruppen vanished from the class tab.
    'gruppen',
    // R23R40: فصل دراسي/صف دراسي/Schulklasse vanished too.
    'فصل_دراسي', 'صف_دراسي', 'schulklasse',
    'klassenzimmer',
    // R23R41: الفصل/الصف/الصف الدراسي vanished too.
    'الفصل', 'الصف', 'الصف_الدراسي',
    // R23R50: فصول المدرسة/Klassen der Schule vanished too.
    'فصول_المدرسة', 'klassen_der_schule', 'صفوف_المدرسة',
    'مجموعات_المدرسة', 'فصول_وصفوف_المدرسة', 'schulklassen',
    'alle_klassen', 'كل_الفصول',
    // R23R51: فصول وصفوف/Klassen und Gruppen/alle Gruppen
    // vanished from the class tab.
    'فصول_وصفوف', 'klassen_und_gruppen', 'مجموعات_وفصول',
    'alle_gruppen', 'جميع_الفصول', 'sämtliche_klassen',
    'كل_المجموعات',
    // R23R52: جميع المجموعات/alle Klassen und Gruppen
    // vanished from the class tab.
    'جميع_المجموعات', 'alle_klassen_und_gruppen',
    'sämtliche_gruppen', 'كل_الصفوف',
    'فصول_المدرسة_كلها'].includes(t)) return 'class';
  return 'lesson';
}

export function isSchoolNotePinned(note: any): boolean {
  return boolish(note?.pinned);
}

export function isHodRecordDeleted(rec: any): boolean {
  if (!rec || typeof rec !== 'object') return false;
  // Junk stamps are not tombstones (deletedAt:'undefined' — the
  // shared guard excludes 0/false/null but not 'undefined').
  const stamp = typeof rec.deletedAt === 'string'
    ? rec.deletedAt.trim().toLowerCase() : '';
  if (stamp === 'undefined') {
    return isDeletedRecord({ ...rec, deletedAt: undefined });
  }
  if (isDeletedRecord(rec)) return true;
  // R23R38b: deleted:'تمام'/'✔️' counted live here — the shared
  // guard's boolish set is narrower than this file's.
  if (boolish(rec.deleted) || boolish(rec.isDeleted)) return true;
  // R23R160: taijutsuka/taijutsukas permanently
  // deleted/removed/erased/wiped counted live here
  // (ninjutsuka held).
  if (/^(?:taijutsukas?|iaijutsukas?|battojutsukas?|shurikenjutsukas?|hojutsukas?|kyujutsukas?|jojutsukas?|aikijutsukas?|kusarigamajutsukas?)_permanently_(?:deleted|removed|erased|wiped)$/.test(norm(rec.status))) return true; // R23R162
  // R23R33: gone/wiped/destroyed/disposed spellings (status, flag,
  // stamp) counted live here — the backup reading knows them now.
  if (['gone', 'wiped', 'destroyed', 'disposed', 'expunged',
    'gelöscht', 'entfernt', 'اتمسح', 'اتحذف', 'ممسوح',
    // R23R34: soft_deleted/discarded/in_trash/اتشال/vernichtet
    // counted live here — the backup reading knows them now.
    'soft_deleted', 'discarded', 'in_trash', 'trash', 'اتشال',
    'انحذف', 'تم_حذفه', 'vernichtet',
    // R23R35: binned/recycle_bin/سلة المهملات/papierkorb/geloescht
    // counted live here — the backup reading knows them now.
    'binned', 'in_bin', 'recycle_bin', 'recycled',
    'سلة_المهملات', 'في_السلة', 'تم_مسحه', 'papierkorb',
    'im_papierkorb', 'geloescht',
    // R23R36: hard/permanent-delete, trash-can, محذوفه,
    // weggeworfen/gelöschte counted live here.
    'hard_deleted', 'permanently_deleted', 'deleted_permanently',
    'softdeleted', 'in_trash_can', 'trash_can', 'محذوفه',
    'weggeworfen', 'gelöschte', 'removed_from_system',
    // R23R37: permanent/force-delete + محذوف نهائيا counted live.
    'permanent_delete', 'force_deleted', 'forcedeleted',
    'محذوف_نهائيا', 'حذف_نهائي', 'تم_حذفه_نهائيا',
    'endgültig_gelöscht', 'dauerhaft_gelöscht',
    // R23R38: forever/دائم/للأبد, unwiderruflich/endgültig
    // entfernt, eliminated/annihilated/obliterated and
    // تم إزالته/مزال counted live here.
    'removed_permanently', 'deleted_forever', 'delete_forever',
    'محذوف_للأبد', 'حذف_دائم', 'محذوف_دائما', 'تم_إزالته', 'مزال',
    'unwiderruflich_gelöscht', 'endgültig_entfernt',
    'dauerhaft_entfernt', 'für_immer_gelöscht',
    'gelöscht_endgültig', 'eliminated', 'annihilated',
    'obliterated',
    // R23R38b: تمت إزالته/محذوف من النظام/تم الحذف/انمسح,
    // aus dem System gelöscht/in den Papierkorb/trash-can and
    // permanently removed counted live here.
    'تمت_إزالته', 'تمت_إزالتها', 'محذوف_من_النظام',
    'حذف_من_النظام', 'تم_حذفه_من_النظام', 'تم_الحذف',
    'تم_الحذف_نهائيا', 'انمسح', 'اتمسحت', 'محذوف_نهائياً',
    'حذف_نهائيا', 'محذوفة_نهائيا',
    'aus_dem_system_gelöscht', 'in_den_papierkorb',
    'trash_can', 'permanently_removed', 'removed_forever',
    'gelöscht_für_immer', 'endgültig_vernichtet',
    'ausgelöscht', 'getilgt', 'radiert',
    // R23R39: space permanent-delete, first-person Arabic
    // deletes, محذوف بالكامل/إلغاء نهائي, komplett gelöscht,
    // in den Müll/entsorgt/junked/scrapped and gone forever/
    // no longer exists counted live here.
    'deleted_permanently', 'permanently_erased',
    'erased_forever', 'wiped_out', 'annihilated_forever',
    'مسحته', 'مسحناه', 'حذفته', 'حذفناه', 'شيلته', 'شلناه',
    'أزلته', 'ازالته_نهائيا', 'محذوف_بالكامل', 'حذف_كلي',
    'إلغاء_نهائي', 'ملغي_نهائيا', 'zerstört',
    'komplett_gelöscht', 'vollständig_gelöscht',
    'gänzlich_entfernt', 'restlos_entfernt', 'in_den_müll',
    'im_müll', 'entsorgt', 'thrown_away', 'junked',
    'scrapped', 'trashed_forever', 'gone_forever',
    'no_longer_exists', 'does_not_exist',
    'nicht_mehr_vorhanden', 'existiert_nicht_mehr',
    'لم_يعد_موجودا', 'غير_موجود_نهائيا',
    // R23R40: for-good/completely/tossed/dumped/shredded and
    // Arabic خالص/نهائيا + beseitigt/in den Abfall counted
    // live here.
    'wiped_clean', 'cleared_out', 'deleted_for_good',
    'gone_for_good', 'removed_for_good', 'erased_completely',
    'completely_erased', 'totally_deleted', 'fully_deleted',
    'disposed_of', 'thrown_out', 'tossed', 'dumped',
    'deleted_from_system', 'removed_from_database',
    'beseitigt', 'endgültig_beseitigt', 'in_den_abfall',
    'im_abfall', 'مسحته_نهائيا', 'حذفته_نهائيا',
    'شيلته_خالص', 'اتمسح_خالص', 'محذوف_خالص',
    'اتحذف_نهائيا', 'محذوف_من_قاعدة_البيانات',
    'تم_حذفه_من_قاعدة_البيانات', 'gelöscht_und_entfernt',
    'permanently_wiped', 'wiped_permanently',
    'destroyed_permanently', 'permanently_destroyed',
    'shredded',
    // R23R41: bin/trash/forever spellings counted live here.
    'in_the_bin', 'ditched', 'nuked', 'vaporized',
    'sent_to_trash', 'in_trash', 'in_the_trash',
    'محطوط_في_الزبالة', 'رميته_في_الزبالة', 'اترمى',
    'في_سلة_المهملات', 'gelöscht_und_entsorgt',
    'in_die_tonne', 'killed_off', 'wiped_off',
    'erased_from_existence', 'deleted_forever',
    'اتمسح_للأبد', 'auf_immer_gelöscht',
    // R23R42: garbage/dumpster/bin spellings counted live here.
    'in_the_garbage', 'thrown_in_the_trash', 'put_in_the_bin',
    'sent_to_the_bin', 'in_the_dumpster', 'محطوط_في_الزباله',
    'رميته', 'اترمى_في_الزبالة', 'weggeschmissen',
    'in_den_müll_geworfen',
    // R23R43: dumpster/garbage/bin spellings counted live here.
    'sent_to_the_dumpster', 'put_in_the_garbage',
    'thrown_in_the_bin', 'tossed_in_the_trash', 'في_الزبالة',
    'اترمى_في_الزباله', 'رميتها', 'رميناه',
    'in_den_abfall_geworfen', 'in_die_tonne_geworfen',
    'weggeworfen_und_entsorgt',
    // R23R44: shredder/incinerator spellings counted live here.
    'sent_to_the_shredder', 'put_through_the_shredder',
    'incinerated', 'burned_it', 'torn_up', 'ripped_up',
    'في_المفرمة', 'اتفرم', 'اتحرق', 'اتقطع_واترمي',
    'in_den_reißwolf_geworfen', 'geschreddert', 'verbrannt',
    // R23R45: burn/shred spellings counted live here.
    'fed_to_the_shredder', 'shredded_it', 'burnt', 'burnt_up',
    'set_on_fire', 'torched', 'ripped_to_pieces',
    'torn_to_shreds', 'في_المحرقة', 'حرقته', 'ولعت_فيه',
    'قطعته_ورميته', 'zerrissen', 'in_flammen_aufgegangen',
    // R23R46: got-rid-of/oblivion spellings counted live here.
    'threw_it_away', 'got_rid_of_it', 'gotten_rid_of',
    'اتخلصت_منه', 'تخلصت_منه', 'شيلته_من_عندي',
    'مسحته_من_عندي', 'رميته_بعيد', 'ausgemistet',
    'entsorgt_und_gelöscht', 'für_immer_entfernt',
    'restlos_gelöscht', 'spurlos_verschwunden', 'weg_damit',
    'gelöscht_und_weg', 'removed_completely',
    'completely_removed', 'wiped_from_the_system',
    'scrubbed', 'flushed', 'sent_to_oblivion',
    'written_off', 'struck_off', 'crossed_out',
    // R23R47: binned/trashed/dumped-it spellings counted live.
    'binned_it', 'put_it_in_the_bin', 'trashed_it',
    'dumped_it', 'ditched_it', 'chucked_it', 'tossed_it_out',
    'kicked_it_out', 'purged_from_the_system',
    'in_den_papierkorb_geworfen', 'ausradiert',
    'حطيته_في_الزبالة', 'اتشال_نهائيا', 'sent_to_the_trash',
    'put_in_the_trash', 'ceased_to_exist',
    'erased_from_history', 'wiped_off_the_map',
    // R23R48: flushed/packing/boot spellings counted live.
    'flushed_it', 'sent_it_packing', 'showed_it_the_door',
    'gave_it_the_boot', 'wiped_it_out', 'rubbed_out',
    'scrapped_it', 'junked_it', 'tore_it_up', 'ripped_it_up',
    'مسحته_نهائي', 'حذفته_خالص', 'شيلته_من_البرنامج',
    'demolished', 'pulverized', 'atomized', 'exterminated',
    'liquidated', 'terminated_with_prejudice',
    // R23R49: drain/banish/boot spellings counted live here.
    'wiped_from_existence', 'down_the_drain',
    'sent_down_the_drain', 'banished', 'exiled', 'cast_out',
    'thrown_overboard', 'deep_sixed', 'eighty_sixed', '86ed',
    'kicked_to_the_curb', 'shown_the_door', 'booted_out',
    'booted', 'ejected', 'expelled', 'اترمى_برا', 'رميته_برا',
    'مسحته_من_الوجود', 'اختفى_نهائيا', 'اتشطب', 'مشطوب',
    'شطبته', 'gestrichen', 'ausgetragen', 'رميته_في_الشارع',
    'اترمى_في_الشارع', 'شيلته_من_الوجود', 'محيته_من_الوجود',
    'aus_der_liste_gestrichen', 'von_der_liste_gestrichen',
    // R23R50: packing/boot/aside spellings counted live here.
    'sent_packing', 'given_the_boot', 'kicked_out_the_door',
    'cast_aside', 'اتمسح_من_السيستم', 'verstoßen',
    'rausgeworfen', 'اتشال_من_السيستم', 'مسحته_خالص',
    'dead_and_gone', 'does_not_exist_anymore',
    'مش_موجود_خلاص', 'انتهى_خلاص',
    // R23R51: kicked-out spellings counted live here.
    'booted_out_the_door', 'kicked_out', 'thrown_out_the_door',
    'pushed_out', 'forced_out', 'driven_out', 'chased_out',
    'run_out_of_town', 'sent_away', 'turned_away',
    'turfed_out', 'chucked_out', 'اتطرد', 'طردته',
    'طردته_برا', 'مشيته', 'rausgeschmissen',
    'vor_die_tür_gesetzt', 'hinausgeworfen', 'verbannt',
    'ausgewiesen', 'gone_missing_forever', 'vanished_forever',
    'disappeared_forever', 'اختفى_للأبد', 'مش_موجود_للأبد',
    'never_existed', 'لم_يوجد_أصلا',
    // R23R52: heave-ho/ousted spellings counted live here.
    'given_the_heave_ho', 'heaved_out', 'thrown_to_the_curb',
    'cast_away', 'deported', 'ousted',
    'struck_from_the_register', 'kicked_out_for_good',
    'expelled_for_good', 'اترفد', 'رفدته', 'فصلته',
    'طرد_نهائي', 'مطرود_نهائيا', 'rausgeflogen',
    'ausgeschlossen', 'exmatrikuliert', 'weg_für_immer',
    'für_immer_weg', 'endgültig_ausgewiesen',
    'dauerhaft_ausgeschlossen',
    // R23R53: roll/register spellings counted live here.
    'removed_from_roll', 'crossed_off_the_list',
    'wiped_from_the_register', 'محذوف_من_السجل',
    'اتشال_من_القايمة', 'gelöscht_worden',
    'never_coming_back', 'مش_راجع_تاني', 'خلاص_مشي_نهائي',
    'dropped_from_the_roster', 'erased_from_the_system',
    'شطبناها', 'اتشطبت',
    // R23R54: roll/register spellings counted live here.
    'struck_from_the_roll', 'taken_off_the_register',
    'off_the_roster', 'off_the_list', 'removed_from_the_list',
    'deleted_from_the_list', 'شطب_من_السجل', 'اتشال_من_السجل',
    'محذوف_من_القائمة', 'شطبوه', 'aus_dem_register_gestrichen',
    'aus_der_kartei_gelöscht', 'von_der_rolle_gestrichen',
    'not_coming_back', 'gone_and_not_returning',
    'مش_هييجي_تاني', 'خلاص_سابنا', 'left_for_good',
    'quit_for_good', 'removed_from_the_roster',
    'struck_off_the_roll', 'انشطب', 'محذوف_من_الكشف',
    'اتشال_من_الكشف',
    // R23R55: deregister/expel/quit-school spellings
    // counted live here.
    'deregistered', 'de_registered', 'taken_off_roll',
    'off_roll', 'name_removed_from_register', 'شطب_اسمه',
    'اتشطب_اسمه', 'حذف_اسمه_من_الكشف', 'استبعاد_نهائي',
    'فصل_نهائي', 'منقطع_نهائيا', 'ترك_الدراسة_نهائيا',
    'abgemeldet', 'ausgeschult', 'schule_verlassen',
    'endgültig_abgemeldet', 'expelled_permanently',
    'permanently_expelled', 'disenrolled', 'unenrolled',
    'removed_from_school', 'kicked_out_of_school',
    'اترفد_نهائيا', 'مفصول_نهائيا', 'استبعد_نهائيا',
    'شطب_نهائي', 'never_returning', 'ساب_المدرسة_نهائيا',
    'ترك_المدرسة', 'quit_school', 'dropped_out_permanently',
    'permanent_dropout', 'vom_unterricht_ausgeschlossen',
    // R23R56: school-expulsion spellings counted live here.
    'struck_off_register', 'removed_from_register',
    'name_struck_off', 'off_the_register', 'deregistration',
    'permanently_disenrolled', 'disenrolled_permanently',
    'unenrolled_permanently', 'expelled_from_school',
    'dismissed_from_school', 'permanently_dismissed',
    'school_expulsion', 'طرد_من_المدرسة',
    'مطرود_من_المدرسة', 'فصل_من_المدرسة',
    'مفصول_من_المدرسة', 'استبعاد_من_المدرسة',
    'شطب_من_المدرسة', 'حذف_من_المدرسة',
    'منقطع_عن_الدراسة_نهائيا', 'ترك_التعليم_نهائيا',
    'ساب_التعليم', 'von_der_schule_verwiesen',
    'der_schule_verwiesen', 'schulverweis',
    'endgültig_ausgeschlossen',
    'von_der_schule_ausgeschlossen',
    'aus_der_schule_ausgeschlossen',
    'schule_endgültig_verlassen',
    'endgültig_die_schule_verlassen',
    // R23R57: permanent-removal spellings counted live.
    'removed_from_school_roll', 'name_removed_from_roll',
    'permanently_removed_from_school',
    'permanent_school_exclusion',
    'excluded_from_school_permanently',
    'طرد_نهائي_من_المدرسة', 'فصل_نهائي_من_المدرسة',
    'شطب_نهائي_من_السجل', 'حذف_نهائي_من_السجلات',
    'منقطع_نهائيا_عن_المدرسة', 'ترك_المدرسة_نهائيا',
    'محذوف_نهائيا_من_السجل',
    'انتهت_علاقته_بالمدرسة_نهائيا',
    'dauerhaft_ausgeschlossen', 'endgültiger_schulverweis',
    'von_der_schule_entfernt',
    'aus_der_schülerliste_gestrichen',
    'endgültig_von_der_schule_abgemeldet',
    'schulausschluss_endgültig', 'permanent_expulsion',
    'expulsion_permanent',
    'removed_from_enrollment_permanently',
    'enrollment_terminated_permanently',
    'student_record_purged', 'record_permanently_erased',
    // R23R58: register/قيد spellings counted live.
    'struck_off_the_register', 'removed_from_the_register', 'off_the_school_register',
    'شطب_من_كشوف_المدرسة', 'حذف_من_كشوف_الطلاب', 'استبعاد_نهائي_من_المدرسة',
    'منتهية_قيده', 'انتهى_قيده_بالمدرسة', 'ألغي_قيده',
    'إلغاء_قيد_الطالب', 'قيد_ملغي', 'vom_schulbesuch_ausgeschlossen',
    'aus_der_klasse_entfernt', 'schülerakte_gelöscht', 'permanently_deregistered',
    'deregistered_permanently', 'record_wiped', 'file_purged',
    'no_longer_enrolled', 'not_enrolled_anymore', 'enrollment_cancelled_permanently',
    // R23R59: withdrawn/سحب ملفه/record deleted/struck off
    // roll/شطب من السجلات/registration cancelled counted live.
    'withdrawn_from_school', 'سحب_ملفه', 'سحب_ملف_الطالب', 'نقل_من_المدرسة', 'غادر_المدرسة_نهائيا', 'تم_فصله', 'انقطع_عن_الدراسة', 'dauerhaft_abgemeldet', 'record_deleted', 'account_deleted', 'profile_deleted', 'data_deleted', 'struck_off_roll', 'off_the_roll', 'شطب_من_السجلات', 'حذف_من_السجلات', 'تم_استبعاده', 'تم_شطبه', 'محذوف_نهائيا_من_المدرسة', 'enrollment_terminated', 'terminated_enrollment', 'registration_cancelled', 'registration_canceled', 'cancelled_registration', 'deregistration_complete', 'withdrawal_complete', 'left_the_school_permanently', 'school_leaving_final', 'akte_gelöscht', 'daten_gelöscht', 'konto_gelöscht', 'profil_gelöscht',
    // R23R60: removed from enrollment/dropped out/استبعد
    // من المدرسة/حذف حسابه/account closed/profile removed/
    // record erased/registration terminated counted live.
    'removed_from_enrollment', 'dropped_out', 'dropped_out_of_school', 'استبعد_من_المدرسة', 'تم_استبعاده_من_المدرسة', 'حذف_حسابه', 'أغلق_حسابه', 'حذف_ملفه', 'account_closed', 'profile_removed', 'record_erased', 'data_erased', 'account_erased', 'profile_erased', 'data_removed', 'record_removed', 'registration_terminated', 'enrollment_cancelled', 'enrollment_canceled', 'أزيل_من_السجلات', 'رفع_اسمه_من_السجلات',
    // R23R61: school withdrawal/transferred out/left the
    // school/enrollment ended/admission cancelled/user
    // deleted/student removed/حذف الطالب/سحب الملف/غادر
    // المدرسة/إلغاء التسجيل/von der Schule abgemeldet/
    // Schulabgang/Datensatz gelöscht counted live.
    'school_withdrawal', 'transferred_out', 'left_the_school',
    'enrollment_ended', 'admission_cancelled',
    'admission_canceled', 'admission_withdrawn',
    'user_deleted', 'student_removed', 'removed_student',
    'حذف_الطالب', 'تم_حذف_الطالب', 'سحب_الملف',
    'غادر_المدرسة', 'انقطع_عن_المدرسة', 'تم_شطب_الاسم',
    'إلغاء_التسجيل', 'الغاء_القيد', 'إنهاء_القيد',
    'von_der_schule_abgemeldet', 'schulabgang',
    'ausgeschieden', 'datensatz_gelöscht',
    // R23R62: student expelled/تم طرد الطالب/membership
    // cancelled/إلغاء العضوية/account terminated/user
    // removed/تم حذف الحساب counted live.
    'student_expelled', 'تم_طرد_الطالب',
    'تم_فصله_من_المدرسة', 'membership_cancelled',
    'membership_canceled', 'membership_terminated',
    'إلغاء_العضوية', 'تم_إلغاء_العضوية',
    'mitgliedschaft_gekündigt', 'account_terminated',
    'user_removed', 'تم_حذف_الحساب', 'حذف_المستخدم',
    // R23R63: student dismissed/فصل الطالب/إلغاء الاشتراك/
    // subscription/contract ended/فسخ العقد/konto
    // geschlossen/vertrag gekündigt/unregistered/student
    // withdrawn/سحب التسجيل/إلغاء القبول/admission revoked/
    // name removed/record purged/account wiped live here.
    'student_dismissed', 'فصل_الطالب', 'إلغاء_الاشتراك',
    'subscription_cancelled', 'subscription_canceled',
    'subscription_terminated', 'membership_ended',
    'contract_terminated', 'contract_cancelled',
    'contract_canceled', 'تم_إنهاء_العقد', 'فسخ_العقد',
    'konto_geschlossen', 'mitgliedschaft_beendet',
    'vertrag_gekündigt', 'unregistered',
    'student_withdrawn', 'سحب_التسجيل', 'إلغاء_القبول',
    'admission_revoked', 'enrollment_revoked',
    'تم_سحب_القبول', 'name_removed', 'شطب_الاسم_من_السجل',
    'record_purged', 'data_purged', 'account_wiped',
    // R23R64: permanently suspended/expulsion final/تم
    // إنهاء اشتراكه/membership revoked/account deactivated
    // permanently/registration revoked/enrollment
    // withdrawn/konto gekündigt/subscription ended/record
    // expunged/profile purged counted live here.
    'student_suspended_permanently',
    'permanently_suspended', 'تم_إيقاف_الطالب_نهائيا',
    'expulsion_final', 'final_expulsion',
    'تم_إنهاء_اشتراكه', 'اشتراكه_انتهى_نهائيا',
    'membership_revoked', 'تم_إلغاء_عضويته',
    'account_deactivated_permanently',
    'deactivated_permanently', 'تم_تعطيل_الحساب_نهائيا',
    'registration_revoked', 'تم_سحب_تسجيله',
    'enrollment_withdrawn', 'student_deregistered',
    'تم_إلغاء_قيده_نهائيا', 'konto_gekündigt',
    'vertrag_beendet', 'mitgliedschaft_gekündigt_endgültig',
    'abonnement_gekündigt', 'subscription_ended',
    'plan_cancelled_permanently', 'تم_فسخ_اشتراكه',
    'حذف_اشتراكه', 'record_expunged', 'file_expunged',
    'data_expunged', 'profile_purged', 'user_purged',
    'student_purged',
    // R23R65: expelled/dismissed permanently, تم طرد/فصل
    // الطالب نهائيا, terminated/تم إنهاء الحساب/عضويته/
    // الاشتراك, تم حذف ملفه/إلغاء تسجيله/فسخ العقد/إغلاق
    // الحساب/مسح البيانات/إزالة الطالب نهائيا, record
    // destroyed, data wiped, konto gelöscht/vertrag
    // gekündigt endgültig counted live here.
    'student_expelled_permanently',
    'permanently_expelled', 'تم_طرد_الطالب_نهائيا',
    'تم_فصل_الطالب_نهائيا', 'dismissed_permanently',
    'تم_إنهاء_الحساب', 'profile_deleted_permanently',
    'تم_حذف_ملفه_نهائيا', 'تم_إلغاء_تسجيله_نهائيا',
    'تم_إنهاء_عضويته', 'تم_إنهاء_الاشتراك',
    'contract_terminated_permanently',
    'تم_فسخ_العقد_نهائيا',
    'user_account_closed_permanently',
    'تم_إغلاق_الحساب_نهائيا', 'record_destroyed',
    'تم_إتلاف_السجل', 'data_wiped',
    'تم_مسح_البيانات_نهائيا',
    'student_removed_permanently',
    'تمت_إزالة_الطالب_نهائيا',
    'konto_gelöscht_endgültig',
    'vertrag_gekündigt_endgültig',
    // R23R66: banned/blacklisted/deported/revoked/erased/
    // voided permanently, تم حظر/سحب التسجيل/العضوية/
    // الصلاحية/محو الملف/البيانات/إلغاء القيد/الاشتراك/
    // إبطال العقد/تطهير السجل/ترحيل الطالب نهائيا,
    // konto gesperrt endgültig counted live here.
    'student_banned_permanently', 'تم_حظر_الطالب_نهائيا',
    'account_banned_permanently', 'تم_حظر_الحساب_نهائيا',
    'تم_إلغاء_القيد_نهائيا',
    'registration_revoked_permanently',
    'تم_سحب_التسجيل_نهائيا',
    'student_blacklisted_permanently',
    'تم_إدراج_الطالب_في_القائمة_السوداء_نهائيا',
    'profile_erased_permanently', 'تم_محو_الملف_نهائيا',
    'membership_revoked_permanently',
    'تم_سحب_العضوية_نهائيا',
    'subscription_cancelled_permanently',
    'تم_إلغاء_الاشتراك_نهائيا',
    'contract_voided_permanently', 'تم_إبطال_العقد_نهائيا',
    'تم_تطهير_السجل', 'data_erased_permanently',
    'تم_محو_البيانات_نهائيا', 'konto_gesperrt_endgültig',
    'student_deported_permanently',
    'تم_ترحيل_الطالب_نهائيا', 'access_revoked_permanently',
    'تم_سحب_الصلاحية_نهائيا',
    // R23R67: disenrolled/struck off/record purged/
    // terminated/deregistered/cancelled/withdrawn
    // permanently + Arabic/German forms counted live.
    'student_disenrolled_permanently',
    'تم_إنهاء_التسجيل_نهائيا',
    'student_struck_off_permanently',
    'تم_شطب_الطالب_نهائيا',
    'تم_شطب_قيد_الطالب',
    'record_purged_permanently',
    'تم_حذف_السجل_نهائيا',
    'account_terminated_permanently',
    'تم_إنهاء_الحساب_نهائيا',
    'تم_استبعاد_الطالب_نهائيا',
    'membership_terminated_permanently',
    'تم_إنهاء_العضوية_نهائيا',
    'subscription_terminated_permanently',
    'تم_إنهاء_الاشتراك_نهائيا',
    'تم_إنهاء_العقد_نهائيا',
    'access_terminated_permanently',
    'تم_قطع_الصلاحية_نهائيا',
    'تم_حذف_الملف_نهائيا',
    'konto_gekündigt_endgültig',
    'schüler_ausgeschlossen_endgültig',
    'student_deregistered_permanently',
    'تم_إلغاء_تسجيل_الطالب_نهائيا',
    'registration_cancelled_permanently',
    'تم_إلغاء_التسجيل_نهائيا',
    'student_withdrawn_permanently',
    'تم_سحب_الطالب_نهائيا',
    // R23R68: enrollment/admission revoked, account
    // closed, membership cancelled, unregistered, name
    // removed from register + Arabic/German forms live.
    'enrollment_revoked_permanently',
    'admission_revoked_permanently',
    'account_closed_permanently',
    'membership_cancelled_permanently',
    'student_unregistered_permanently',
    'name_removed_from_register_permanently',
    'تم_إلغاء_الالتحاق_نهائيا', 'تم_إلغاء_العضوية_نهائيا',
    'تم_إلغاء_الحساب_نهائيا', 'تم_إلغاء_العقد_نهائيا',
    'تم_إلغاء_الصلاحية_نهائيا',
    'تم_حذف_اسم_الطالب_من_السجل_نهائيا',
    'تم_إنهاء_الخدمة_نهائيا',
    'schüler_abgemeldet_endgültig',
    'konto_geschlossen_endgültig',
    // R23R69: admission cancelled, profile deactivated/
    // removed, membership suspended, account frozen
    // permanently + Arabic/German forms counted live.
    'admission_cancelled_permanently',
    'profile_deactivated_permanently',
    'membership_suspended_permanently',
    'account_frozen_permanently',
    'profile_removed_permanently',
    'تم_إلغاء_القبول_نهائيا', 'تم_إيقاف_العضوية_نهائيا',
    'تم_حذف_قيد_الطالب_نهائيا', 'تم_إنهاء_التعاقد_نهائيا',
    'تم_إيقاف_قيد_الطالب_نهائيا', 'تم_تجميد_الحساب_نهائيا',
    'تم_حذف_حساب_الطالب_نهائيا',
    'schüler_exmatrikuliert_endgültig',
    'konto_deaktiviert_endgültig',
    'mitgliedschaft_beendet_endgültig',
    // R23R70: enrollment/registration withdrawn, student
    // dismissed permanently + Arabic/German forms live.
    'enrollment_withdrawn_permanently',
    'registration_withdrawn_permanently',
    'student_dismissed_permanently',
    'تم_شطب_قيد_الطالب_نهائيا', 'تم_حذف_ملف_الطالب_نهائيا',
    'registrierung_storniert_endgültig',
    'mitgliedschaft_gelöscht_endgültig',
    'profil_gelöscht_endgültig',
    // R23R71: تم إلغاء اشتراك/إغلاق حساب/منع الطالب
    // نهائيا, zugang gesperrt/entzogen, anmeldung
    // gelöscht, einschreibung storniert endgültig,
    // account blocked permanently live.
    'تم_إلغاء_اشتراك_الطالب_نهائيا',
    'تم_إغلاق_حساب_الطالب_نهائيا', 'تم_منع_الطالب_نهائيا',
    'zugang_gesperrt_endgültig',
    'zugang_entzogen_endgültig',
    'anmeldung_gelöscht_endgültig',
    'einschreibung_storniert_endgültig',
    'account_blocked_permanently',
    // R23R72: konto/zugang endgültig geschlossen,
    // profil endgültig entfernt, benutzerkonto/
    // datensatz gelöscht endgültig, record deleted/
    // subscription ended permanently, حذف/إلغاء نهائي
    // للحساب/للاشتراك, mitgliedschaft endgültig beendet live.
    'konto_endgültig_geschlossen',
    'profil_endgültig_entfernt',
    'zugang_endgültig_geschlossen',
    'benutzerkonto_gelöscht_endgültig',
    'datensatz_gelöscht_endgültig',
    'record_deleted_permanently', 'حذف_نهائي_للحساب',
    'إلغاء_نهائي_للاشتراك',
    'mitgliedschaft_endgültig_beendet',
    'subscription_ended_permanently',
    // R23R73: profil endgültig gelöscht, zugang
    // endgültig entfernt, account permanently closed,
    // profile permanently deleted, user permanently
    // removed, حذف نهائي للملف, إلغاء نهائي للحساب,
    // mitgliedschaft endgültig gekündigt, vertrag
    // endgültig beendet, data permanently erased live.
    'profil_endgültig_gelöscht',
    'zugang_endgültig_entfernt',
    'account_permanently_closed',
    'profile_permanently_deleted',
    'user_permanently_removed', 'حذف_نهائي_للملف',
    'إلغاء_نهائي_للحساب',
    'mitgliedschaft_endgültig_gekündigt',
    'vertrag_endgültig_beendet',
    'data_permanently_erased',
    // R23R74: account permanently erased, profile
    // permanently removed, user/data permanently
    // deleted, konto/zugang endgültig gelöscht, vertrag
    // endgültig gekündigt, حذف نهائي للبيانات/للمستخدم,
    // إغلاق نهائي للحساب, تم حذف الحساب نهائيا,
    // subscription/membership permanently cancelled,
    // account permanently terminated counted live.
    'account_permanently_erased',
    'profile_permanently_removed',
    'user_permanently_deleted',
    'data_permanently_deleted',
    'konto_endgültig_gelöscht',
    'zugang_endgültig_gelöscht',
    'vertrag_endgültig_gekündigt', 'حذف_نهائي_للبيانات',
    'حذف_نهائي_للمستخدم', 'إغلاق_نهائي_للحساب',
    'تم_حذف_الحساب_نهائيا',
    'subscription_permanently_cancelled',
    'membership_permanently_cancelled',
    'account_permanently_terminated',
    // R23R75: account/data/record permanently wiped,
    // student permanently removed, zugang endgültig
    // gesperrt, benutzer/daten endgültig gelöscht,
    // subscription/membership permanently terminated,
    // account permanently cancelled, تم حذف البيانات
    // نهائيا, إغلاق نهائي للاشتراك counted live.
    'account_permanently_wiped',
    'data_permanently_wiped', 'record_permanently_wiped',
    'student_permanently_removed',
    'zugang_endgültig_gesperrt',
    'benutzer_endgültig_gelöscht',
    'daten_endgültig_gelöscht',
    'subscription_permanently_terminated',
    'membership_permanently_terminated',
    'account_permanently_cancelled',
    'تم_حذف_البيانات_نهائيا', 'إغلاق_نهائي_للاشتراك',
    // R23R76: profile/user permanently erased/wiped,
    // تم محو الحساب نهائيا, محو الحساب نهائيا, تم مسح
    // الحساب نهائيا counted live.
    'profile_permanently_erased',
    'user_permanently_erased',
    'profile_permanently_wiped',
    'user_permanently_wiped',
    'تم_محو_الحساب_نهائيا', 'محو_الحساب_نهائيا',
    'تم_مسح_الحساب_نهائيا',
    // R23R77: workspace/account permanently
    // deleted/erased/wiped, إغلاق الحساب نهائيا,
    // حساب مغلق نهائيا, تم حذف مساحة العمل نهائيا live.
    'workspace_permanently_deleted',
    'account_permanently_deleted',
    'workspace_permanently_erased',
    'workspace_permanently_wiped',
    'إغلاق_الحساب_نهائيا', 'حساب_مغلق_نهائيا',
    'تم_حذف_مساحة_العمل_نهائيا',
    // R23R78: organization/organisation/institution
    // permanently deleted/erased/wiped, تم حذف
    // المؤسسة/المنظمة نهائيا, حذف المؤسسة نهائيا,
    // المؤسسة محذوفة نهائيا, تم محو/إغلاق المؤسسة
    // نهائيا counted live.
    'organization_permanently_deleted',
    'organization_permanently_erased',
    'organization_permanently_wiped',
    'organisation_permanently_deleted',
    'institution_permanently_deleted',
    'تم_حذف_المؤسسة_نهائيا', 'تم_حذف_المنظمة_نهائيا',
    'حذف_المؤسسة_نهائيا', 'المؤسسة_محذوفة_نهائيا',
    'تم_محو_المؤسسة_نهائيا', 'إغلاق_المؤسسة_نهائيا',
    // R23R79: team permanently deleted/erased/wiped,
    // تم حذف الفريق نهائيا, حذف الفريق نهائيا, الفريق
    // محذوف نهائيا, تم محو/إغلاق الفريق نهائيا live.
    'team_permanently_deleted',
    'team_permanently_erased', 'team_permanently_wiped',
    'تم_حذف_الفريق_نهائيا', 'حذف_الفريق_نهائيا',
    'الفريق_محذوف_نهائيا', 'تم_محو_الفريق_نهائيا',
    'إغلاق_الفريق_نهائيا',
    // R23R80: group permanently deleted/erased/wiped,
    // تم حذف المجموعة نهائيا, حذف المجموعة نهائيا,
    // المجموعة محذوفة نهائيا, تم محو/إغلاق المجموعة
    // نهائيا live.
    'group_permanently_deleted',
    'group_permanently_erased', 'group_permanently_wiped',
    'تم_حذف_المجموعة_نهائيا', 'حذف_المجموعة_نهائيا',
    'المجموعة_محذوفة_نهائيا', 'تم_محو_المجموعة_نهائيا',
    'إغلاق_المجموعة_نهائيا',
    // R23R81: channel permanently deleted/erased/wiped,
    // تم حذف القناة نهائيا, حذف القناة نهائيا, القناة
    // محذوفة نهائيا, تم محو/إغلاق القناة نهائيا live.
    'channel_permanently_deleted',
    'channel_permanently_erased', 'channel_permanently_wiped',
    'تم_حذف_القناة_نهائيا', 'حذف_القناة_نهائيا',
    'القناة_محذوفة_نهائيا', 'تم_محو_القناة_نهائيا',
    'إغلاق_القناة_نهائيا',
    // R23R82: server permanently deleted/erased/wiped,
    // تم حذف الخادم نهائيا, حذف الخادم نهائيا, الخادم
    // محذوف نهائيا, تم محو/إغلاق الخادم نهائيا live.
    'server_permanently_deleted',
    'server_permanently_erased', 'server_permanently_wiped',
    'تم_حذف_الخادم_نهائيا', 'حذف_الخادم_نهائيا',
    'الخادم_محذوف_نهائيا', 'تم_محو_الخادم_نهائيا',
    'إغلاق_الخادم_نهائيا',
    // R23R83: database permanently deleted/erased/
    // wiped, تم حذف قاعدة البيانات نهائيا, حذف قاعدة
    // البيانات نهائيا, قاعدة البيانات محذوفة نهائيا,
    // تم محو/إغلاق قاعدة البيانات نهائيا live.
    'database_permanently_deleted',
    'database_permanently_erased', 'database_permanently_wiped',
    'تم_حذف_قاعدة_البيانات_نهائيا', 'حذف_قاعدة_البيانات_نهائيا',
    'قاعدة_البيانات_محذوفة_نهائيا', 'تم_محو_قاعدة_البيانات_نهائيا',
    'إغلاق_قاعدة_البيانات_نهائيا',
    // R23R84: backup permanently deleted/erased/wiped,
    // تم حذف النسخة الاحتياطية نهائيا and kin live.
    'backup_permanently_deleted',
    'backup_permanently_erased', 'backup_permanently_wiped',
    'تم_حذف_النسخة_الاحتياطية_نهائيا',
    'حذف_النسخة_الاحتياطية_نهائيا',
    'النسخة_الاحتياطية_محذوفة_نهائيا',
    'تم_محو_النسخة_الاحتياطية_نهائيا',
    'إغلاق_النسخة_الاحتياطية_نهائيا',
    // R23R85: snapshot permanently deleted/erased/wiped,
    // تم حذف اللقطة نهائيا and kin live.
    'snapshot_permanently_deleted',
    'snapshot_permanently_erased', 'snapshot_permanently_wiped',
    'تم_حذف_اللقطة_نهائيا',
    'حذف_اللقطة_نهائيا',
    'اللقطة_محذوفة_نهائيا',
    'تم_محو_اللقطة_نهائيا',
    'إغلاق_اللقطة_نهائيا',
    // R23R86: archive permanently deleted/erased/wiped,
    // تم حذف الأرشيف نهائيا and kin live.
    'archive_permanently_deleted',
    'archive_permanently_erased', 'archive_permanently_wiped',
    'تم_حذف_الأرشيف_نهائيا',
    'حذف_الأرشيف_نهائيا',
    'الأرشيف_محذوف_نهائيا',
    'تم_محو_الأرشيف_نهائيا',
    'إغلاق_الأرشيف_نهائيا',
    // R23R87: folder permanently deleted/erased/wiped,
    // تم حذف المجلد نهائيا and kin live.
    'folder_permanently_deleted',
    'folder_permanently_erased', 'folder_permanently_wiped',
    'تم_حذف_المجلد_نهائيا', 'حذف_المجلد_نهائيا',
    'المجلد_محذوف_نهائيا', 'تم_محو_المجلد_نهائيا',
    'إغلاق_المجلد_نهائيا',
    // R23R88: directory permanently deleted/erased/
    // wiped, تم حذف الدليل نهائيا and kin live.
    'directory_permanently_deleted',
    'directory_permanently_erased',
    'directory_permanently_wiped',
    'تم_حذف_الدليل_نهائيا', 'حذف_الدليل_نهائيا',
    'الدليل_محذوف_نهائيا', 'تم_محو_الدليل_نهائيا',
    'إغلاق_الدليل_نهائيا',
    // R23R89: registry permanently deleted/erased/
    // wiped, تم حذف السجل نهائيا and kin live.
    'registry_permanently_deleted',
    'registry_permanently_erased',
    'registry_permanently_wiped',
    'تم_حذف_السجل_نهائيا', 'حذف_السجل_نهائيا',
    'السجل_محذوف_نهائيا', 'تم_محو_السجل_نهائيا',
    'إغلاق_السجل_نهائيا',
    // R23R90: record permanently deleted/removed,
    // تم مسح/إتلاف/إلغاء السجل نهائيا and نهائياً
    // spellings counted live here too.
    'record_permanently_deleted',
    'record_permanently_removed',
    'records_permanently_deleted',
    'تم_مسح_السجل_نهائيا', 'مسح_السجل_نهائيا',
    'السجل_ممسوح_نهائيا', 'تم_إتلاف_السجل_نهائيا',
    'تم_إلغاء_السجل_نهائيا', 'إلغاء_السجل_نهائيا',
    'تم_حذف_السجل_نهائياً', 'حذف_السجل_نهائياً',
    'السجل_محذوف_نهائياً', 'تم_محو_السجل_نهائياً',
    'إغلاق_السجل_نهائياً',
    // R23R91: entry permanently deleted and kin,
    // تم حذف القيد نهائيا and kin counted live here too.
    'entry_permanently_deleted',
    'entry_permanently_removed',
    'entry_permanently_erased',
    'entry_permanently_wiped',
    'entries_permanently_deleted',
    'entries_permanently_removed',
    'تم_حذف_القيد_نهائيا', 'حذف_القيد_نهائيا',
    'القيد_محذوف_نهائيا', 'تم_مسح_القيد_نهائيا',
    'مسح_القيد_نهائيا', 'القيد_ممسوح_نهائيا',
    'تم_إتلاف_القيد_نهائيا', 'تم_محو_القيد_نهائيا',
    'إغلاق_القيد_نهائيا',
    'تم_حذف_القيد_نهائياً', 'حذف_القيد_نهائياً',
    'القيد_محذوف_نهائياً',
    // R23R92: item permanently deleted and kin,
    // تم حذف البند نهائيا and kin counted live here too.
    'item_permanently_deleted', 'item_permanently_removed',
    'item_permanently_erased', 'item_permanently_wiped',
    'items_permanently_deleted', 'items_permanently_removed',
    'items_permanently_erased', 'items_permanently_wiped',
    'تم_حذف_البند_نهائيا', 'حذف_البند_نهائيا',
    'البند_محذوف_نهائيا', 'تم_مسح_البند_نهائيا',
    'مسح_البند_نهائيا', 'البند_ممسوح_نهائيا',
    'تم_إتلاف_البند_نهائيا', 'تم_محو_البند_نهائيا',
    'إغلاق_البند_نهائيا',
    'تم_حذف_البند_نهائياً', 'حذف_البند_نهائياً',
    'البند_محذوف_نهائياً',
    // R23R93: object permanently deleted and kin,
    // تم حذف العنصر نهائيا and kin counted live here too.
    'object_permanently_deleted',
    'object_permanently_removed',
    'object_permanently_erased',
    'object_permanently_wiped',
    'objects_permanently_deleted',
    'objects_permanently_removed',
    'objects_permanently_erased',
    'objects_permanently_wiped',
    'تم_حذف_العنصر_نهائيا', 'حذف_العنصر_نهائيا',
    'العنصر_محذوف_نهائيا', 'تم_مسح_العنصر_نهائيا',
    'مسح_العنصر_نهائيا', 'العنصر_ممسوح_نهائيا',
    'تم_إتلاف_العنصر_نهائيا', 'تم_محو_العنصر_نهائيا',
    'إغلاق_العنصر_نهائيا',
    'تم_حذف_العنصر_نهائياً', 'حذف_العنصر_نهائياً',
    'العنصر_محذوف_نهائياً',
    // R23R94: document permanently deleted and kin,
    // تم حذف المستند نهائيا and kin counted live here too.
    'document_permanently_deleted',
    'document_permanently_removed',
    'document_permanently_erased',
    'document_permanently_wiped',
    'documents_permanently_deleted',
    'documents_permanently_removed',
    'documents_permanently_erased',
    'documents_permanently_wiped',
    'تم_حذف_المستند_نهائيا', 'حذف_المستند_نهائيا',
    'المستند_محذوف_نهائيا', 'تم_مسح_المستند_نهائيا',
    'مسح_المستند_نهائيا', 'المستند_ممسوح_نهائيا',
    'تم_إتلاف_المستند_نهائيا', 'تم_محو_المستند_نهائيا',
    'إغلاق_المستند_نهائيا',
    'تم_حذف_المستند_نهائياً', 'حذف_المستند_نهائياً',
    'المستند_محذوف_نهائياً',
    // R23R95: file permanently deleted and kin,
    // تم حذف الملف نهائيا and kin counted live here too.
    'file_permanently_deleted', 'file_permanently_removed',
    'file_permanently_erased', 'file_permanently_wiped',
    'files_permanently_deleted', 'files_permanently_removed',
    'files_permanently_erased', 'files_permanently_wiped',
    'تم_حذف_الملف_نهائيا', 'حذف_الملف_نهائيا',
    'الملف_محذوف_نهائيا', 'تم_مسح_الملف_نهائيا',
    'مسح_الملف_نهائيا', 'الملف_ممسوح_نهائيا',
    'تم_إتلاف_الملف_نهائيا', 'تم_محو_الملف_نهائيا',
    'إغلاق_الملف_نهائيا',
    'تم_حذف_الملف_نهائياً', 'حذف_الملف_نهائياً',
    'الملف_محذوف_نهائياً',
    // R23R96: folder permanently removed, folders
    // permanently deleted and kin, تم مسح المجلد
    // نهائيا and kin counted live here too.
    'folder_permanently_removed',
    'folders_permanently_deleted',
    'folders_permanently_removed',
    'folders_permanently_erased',
    'folders_permanently_wiped',
    'تم_مسح_المجلد_نهائيا', 'مسح_المجلد_نهائيا',
    'المجلد_ممسوح_نهائيا', 'تم_إتلاف_المجلد_نهائيا',
    'تم_محو_المجلد_نهائيا',
    'تم_حذف_المجلد_نهائياً', 'حذف_المجلد_نهائياً',
    'المجلد_محذوف_نهائياً',
    // R23R97: attachment/attachments permanently
    // deleted and kin, تم حذف المرفق نهائيا and
    // kin counted live here too.
    'attachment_permanently_deleted',
    'attachment_permanently_removed',
    'attachment_permanently_erased',
    'attachment_permanently_wiped',
    'attachments_permanently_deleted',
    'attachments_permanently_removed',
    'attachments_permanently_erased',
    'attachments_permanently_wiped',
    'تم_حذف_المرفق_نهائيا', 'حذف_المرفق_نهائيا',
    'المرفق_محذوف_نهائيا', 'تم_مسح_المرفق_نهائيا',
    'مسح_المرفق_نهائيا', 'المرفق_ممسوح_نهائيا',
    'تم_إتلاف_المرفق_نهائيا', 'تم_محو_المرفق_نهائيا',
    'إغلاق_المرفق_نهائيا',
    'تم_حذف_المرفق_نهائياً', 'حذف_المرفق_نهائياً',
    'المرفق_محذوف_نهائياً',
    // R23R98: image/images permanently deleted and kin,
    // تم حذف الصورة نهائيا and kin counted live here too.
    'image_permanently_deleted', 'image_permanently_removed',
    'image_permanently_erased', 'image_permanently_wiped',
    'images_permanently_deleted', 'images_permanently_removed',
    'images_permanently_erased', 'images_permanently_wiped',
    'تم_حذف_الصورة_نهائيا', 'حذف_الصورة_نهائيا',
    'الصورة_محذوفة_نهائيا', 'تم_مسح_الصورة_نهائيا',
    'مسح_الصورة_نهائيا', 'الصورة_ممسوحة_نهائيا',
    'تم_إتلاف_الصورة_نهائيا', 'تم_محو_الصورة_نهائيا',
    'إغلاق_الصورة_نهائيا',
    'تم_حذف_الصورة_نهائياً', 'حذف_الصورة_نهائياً',
    'الصورة_محذوفة_نهائياً',
    // R23R99: photo/photos permanently deleted and
    // kin counted live here too.
    'photo_permanently_deleted', 'photo_permanently_removed',
    'photo_permanently_erased', 'photo_permanently_wiped',
    'photos_permanently_deleted', 'photos_permanently_removed',
    'photos_permanently_erased', 'photos_permanently_wiped',
    // R23R100: picture/pictures permanently deleted and
    // kin counted live here too.
    'picture_permanently_deleted', 'picture_permanently_removed',
    'picture_permanently_erased', 'picture_permanently_wiped',
    'pictures_permanently_deleted', 'pictures_permanently_removed',
    'pictures_permanently_erased', 'pictures_permanently_wiped',
    // R23R101: video/videos permanently deleted and kin
    // counted live here (picture permanently deleted held).
    'video_permanently_deleted', 'video_permanently_removed',
    'video_permanently_erased', 'video_permanently_wiped',
    'videos_permanently_deleted', 'videos_permanently_removed',
    'videos_permanently_erased', 'videos_permanently_wiped',
    // R23R102: audio/audios permanently deleted and kin
    // counted live here (video permanently deleted held).
    'audio_permanently_deleted', 'audio_permanently_removed',
    'audio_permanently_erased', 'audio_permanently_wiped',
    'audios_permanently_deleted', 'audios_permanently_removed',
    'audios_permanently_erased', 'audios_permanently_wiped',
    // R23R103: recording/recordings permanently deleted
    // and kin counted live here (audio held).
    'recording_permanently_deleted', 'recording_permanently_removed',
    'recording_permanently_erased', 'recording_permanently_wiped',
    'recordings_permanently_deleted', 'recordings_permanently_removed',
    'recordings_permanently_erased', 'recordings_permanently_wiped',
    // R23R104: voice/voices/clip/clips permanently
    // deleted and kin counted live here (recording held).
    'voice_permanently_deleted', 'voice_permanently_removed',
    'voice_permanently_erased', 'voice_permanently_wiped',
    'voices_permanently_deleted', 'voices_permanently_removed',
    'voices_permanently_erased', 'voices_permanently_wiped',
    'clip_permanently_deleted', 'clip_permanently_removed',
    'clip_permanently_erased', 'clip_permanently_wiped',
    'clips_permanently_deleted', 'clips_permanently_removed',
    'clips_permanently_erased', 'clips_permanently_wiped',
    // R23R105: memo/memos/note/notes permanently
    // deleted and kin counted live here (voice held).
    'memo_permanently_deleted', 'memo_permanently_removed',
    'memo_permanently_erased', 'memo_permanently_wiped',
    'memos_permanently_deleted', 'memos_permanently_removed',
    'memos_permanently_erased', 'memos_permanently_wiped',
    'note_permanently_deleted', 'note_permanently_removed',
    'note_permanently_erased', 'note_permanently_wiped',
    'notes_permanently_deleted', 'notes_permanently_removed',
    'notes_permanently_erased', 'notes_permanently_wiped',
    // R23R106: letter/letters/message/messages
    // permanently deleted and kin counted live here
    // (memo held).
    'letter_permanently_deleted', 'letter_permanently_removed',
    'letter_permanently_erased', 'letter_permanently_wiped',
    'letters_permanently_deleted', 'letters_permanently_removed',
    'letters_permanently_erased', 'letters_permanently_wiped',
    'message_permanently_deleted', 'message_permanently_removed',
    'message_permanently_erased', 'message_permanently_wiped',
    'messages_permanently_deleted', 'messages_permanently_removed',
    'messages_permanently_erased', 'messages_permanently_wiped',
    // R23R107: email/emails/text/texts permanently
    // deleted and kin counted live here (letter held).
    'email_permanently_deleted', 'email_permanently_removed',
    'email_permanently_erased', 'email_permanently_wiped',
    'emails_permanently_deleted', 'emails_permanently_removed',
    'emails_permanently_erased', 'emails_permanently_wiped',
    'text_permanently_deleted', 'text_permanently_removed',
    'text_permanently_erased', 'text_permanently_wiped',
    'texts_permanently_deleted', 'texts_permanently_removed',
    'texts_permanently_erased', 'texts_permanently_wiped',
    // R23R108: post/posts/comment/comments permanently
    // deleted and kin counted live here (email held).
    'post_permanently_deleted', 'post_permanently_removed',
    'post_permanently_erased', 'post_permanently_wiped',
    'posts_permanently_deleted', 'posts_permanently_removed',
    'posts_permanently_erased', 'posts_permanently_wiped',
    'comment_permanently_deleted', 'comment_permanently_removed',
    'comment_permanently_erased', 'comment_permanently_wiped',
    'comments_permanently_deleted', 'comments_permanently_removed',
    'comments_permanently_erased', 'comments_permanently_wiped',
    // R23R109: story/stories/reel/reels permanently
    // deleted and kin counted live here (post held).
    'story_permanently_deleted',
    'story_permanently_removed',
    'story_permanently_erased',
    'story_permanently_wiped',
    'stories_permanently_deleted',
    'stories_permanently_removed',
    'stories_permanently_erased',
    'stories_permanently_wiped',
    'reel_permanently_deleted',
    'reel_permanently_removed',
    'reel_permanently_erased',
    'reel_permanently_wiped',
    'reels_permanently_deleted',
    'reels_permanently_removed',
    'reels_permanently_erased',
    'reels_permanently_wiped',
    // R23R110: album/albums/playlist/playlists
    // permanently deleted and kin counted live here
    // (story held).
    'album_permanently_deleted',
    'album_permanently_removed',
    'album_permanently_erased',
    'album_permanently_wiped',
    'albums_permanently_deleted',
    'albums_permanently_removed',
    'albums_permanently_erased',
    'albums_permanently_wiped',
    'playlist_permanently_deleted',
    'playlist_permanently_removed',
    'playlist_permanently_erased',
    'playlist_permanently_wiped',
    'playlists_permanently_deleted',
    'playlists_permanently_removed',
    'playlists_permanently_erased',
    'playlists_permanently_wiped',
    // R23R111: channel/channels/group/groups
    // permanently deleted and kin counted live here
    // (album held).
    'channel_permanently_deleted',
    'channel_permanently_removed',
    'channel_permanently_erased',
    'channel_permanently_wiped',
    'channels_permanently_deleted',
    'channels_permanently_removed',
    'channels_permanently_erased',
    'channels_permanently_wiped',
    'group_permanently_deleted',
    'group_permanently_removed',
    'group_permanently_erased',
    'group_permanently_wiped',
    'groups_permanently_deleted',
    'groups_permanently_removed',
    'groups_permanently_erased',
    'groups_permanently_wiped',
    // R23R112: page/pages/profiles permanently
    // deleted and kin counted live here
    // (profile/channel held).
    'page_permanently_deleted',
    'page_permanently_removed',
    'page_permanently_erased',
    'page_permanently_wiped',
    'pages_permanently_deleted',
    'pages_permanently_removed',
    'pages_permanently_erased',
    'pages_permanently_wiped',
    'profiles_permanently_deleted',
    'profiles_permanently_removed',
    'profiles_permanently_erased',
    'profiles_permanently_wiped',
    // R23R113: account/accounts/user/users permanently
    // deleted and kin counted live here
    // (page/profiles held).
    'account_permanently_deleted',
    'account_permanently_removed',
    'account_permanently_erased',
    'account_permanently_wiped',
    'accounts_permanently_deleted',
    'accounts_permanently_removed',
    'accounts_permanently_erased',
    'accounts_permanently_wiped',
    'user_permanently_deleted',
    'user_permanently_removed',
    'user_permanently_erased',
    'user_permanently_wiped',
    'users_permanently_deleted',
    'users_permanently_removed',
    'users_permanently_erased',
    'users_permanently_wiped',
    // R23R114: member/members/visitor/visitors
    // permanently deleted and kin counted live here
    // (account/users held).
    'member_permanently_deleted',
    'member_permanently_removed',
    'member_permanently_erased',
    'member_permanently_wiped',
    'members_permanently_deleted',
    'members_permanently_removed',
    'members_permanently_erased',
    'members_permanently_wiped',
    'visitor_permanently_deleted',
    'visitor_permanently_removed',
    'visitor_permanently_erased',
    'visitor_permanently_wiped',
    'visitors_permanently_deleted',
    'visitors_permanently_removed',
    'visitors_permanently_erased',
    'visitors_permanently_wiped',
    // R23R115: participant/participants/attendee/
    // attendees permanently deleted and kin counted
    // live here (member/visitors held).
    'participant_permanently_deleted',
    'participant_permanently_removed',
    'participant_permanently_erased',
    'participant_permanently_wiped',
    'participants_permanently_deleted',
    'participants_permanently_removed',
    'participants_permanently_erased',
    'participants_permanently_wiped',
    'attendee_permanently_deleted',
    'attendee_permanently_removed',
    'attendee_permanently_erased',
    'attendee_permanently_wiped',
    'attendees_permanently_deleted',
    'attendees_permanently_removed',
    'attendees_permanently_erased',
    'attendees_permanently_wiped',
    // R23R116: guest/guests/subscriber/subscribers
    // permanently deleted and kin counted live here
    // (participant/attendees held).
    'guest_permanently_deleted',
    'guest_permanently_removed',
    'guest_permanently_erased',
    'guest_permanently_wiped',
    'guests_permanently_deleted',
    'guests_permanently_removed',
    'guests_permanently_erased',
    'guests_permanently_wiped',
    'subscriber_permanently_deleted',
    'subscriber_permanently_removed',
    'subscriber_permanently_erased',
    'subscriber_permanently_wiped',
    'subscribers_permanently_deleted',
    'subscribers_permanently_removed',
    'subscribers_permanently_erased',
    'subscribers_permanently_wiped',
    // R23R117: follower/followers/friend/friends
    // permanently deleted and kin counted live here
    // (guest/subscribers held).
    'follower_permanently_deleted',
    'follower_permanently_removed',
    'follower_permanently_erased',
    'follower_permanently_wiped',
    'followers_permanently_deleted',
    'followers_permanently_removed',
    'followers_permanently_erased',
    'followers_permanently_wiped',
    'friend_permanently_deleted',
    'friend_permanently_removed',
    'friend_permanently_erased',
    'friend_permanently_wiped',
    'friends_permanently_deleted',
    'friends_permanently_removed',
    'friends_permanently_erased',
    'friends_permanently_wiped',
    // R23R118: viewer/viewers/listener/listeners
    // permanently deleted and kin counted live here
    // (follower/friends held).
    'viewer_permanently_deleted',
    'viewer_permanently_removed',
    'viewer_permanently_erased',
    'viewer_permanently_wiped',
    'viewers_permanently_deleted',
    'viewers_permanently_removed',
    'viewers_permanently_erased',
    'viewers_permanently_wiped',
    'listener_permanently_deleted',
    'listener_permanently_removed',
    'listener_permanently_erased',
    'listener_permanently_wiped',
    'listeners_permanently_deleted',
    'listeners_permanently_removed',
    'listeners_permanently_erased',
    'listeners_permanently_wiped',
    // R23R119: reader/readers/spectator/spectators
    // permanently deleted and kin counted live here
    // (viewer/listeners held).
    'reader_permanently_deleted',
    'reader_permanently_removed',
    'reader_permanently_erased',
    'reader_permanently_wiped',
    'readers_permanently_deleted',
    'readers_permanently_removed',
    'readers_permanently_erased',
    'readers_permanently_wiped',
    'spectator_permanently_deleted',
    'spectator_permanently_removed',
    'spectator_permanently_erased',
    'spectator_permanently_wiped',
    'spectators_permanently_deleted',
    'spectators_permanently_removed',
    'spectators_permanently_erased',
    'spectators_permanently_wiped',
    // R23R120: observer/observers/onlooker/onlookers
    // permanently deleted and kin counted live here
    // (reader/spectators held).
    'observer_permanently_deleted',
    'observer_permanently_removed',
    'observer_permanently_erased',
    'observer_permanently_wiped',
    'observers_permanently_deleted',
    'observers_permanently_removed',
    'observers_permanently_erased',
    'observers_permanently_wiped',
    'onlooker_permanently_deleted',
    'onlooker_permanently_removed',
    'onlooker_permanently_erased',
    'onlooker_permanently_wiped',
    'onlookers_permanently_deleted',
    'onlookers_permanently_removed',
    'onlookers_permanently_erased',
    'onlookers_permanently_wiped',
    // R23R121: bystander/bystanders/witness/witnesses
    // permanently deleted and kin counted live here
    // (observer/onlookers held).
    'bystander_permanently_deleted',
    'bystander_permanently_removed',
    'bystander_permanently_erased',
    'bystander_permanently_wiped',
    'bystanders_permanently_deleted',
    'bystanders_permanently_removed',
    'bystanders_permanently_erased',
    'bystanders_permanently_wiped',
    'witness_permanently_deleted',
    'witness_permanently_removed',
    'witness_permanently_erased',
    'witness_permanently_wiped',
    'witnesses_permanently_deleted',
    'witnesses_permanently_removed',
    'witnesses_permanently_erased',
    'witnesses_permanently_wiped',
    // R23R122: passerby/passersby/eyewitness/
    // eyewitnesses permanently deleted and kin
    // counted live here (bystander/witnesses held).
    'passerby_permanently_deleted',
    'passerby_permanently_removed',
    'passerby_permanently_erased',
    'passerby_permanently_wiped',
    'passersby_permanently_deleted',
    'passersby_permanently_removed',
    'passersby_permanently_erased',
    'passersby_permanently_wiped',
    'eyewitness_permanently_deleted',
    'eyewitness_permanently_removed',
    'eyewitness_permanently_erased',
    'eyewitness_permanently_wiped',
    'eyewitnesses_permanently_deleted',
    'eyewitnesses_permanently_removed',
    'eyewitnesses_permanently_erased',
    'eyewitnesses_permanently_wiped',
    // R23R123: audience/audiences/pedestrian/
    // pedestrians permanently deleted and kin
    // counted live here (passerby/eyewitnesses held).
    'audience_permanently_deleted',
    'audience_permanently_removed',
    'audience_permanently_erased',
    'audience_permanently_wiped',
    'audiences_permanently_deleted',
    'audiences_permanently_removed',
    'audiences_permanently_erased',
    'audiences_permanently_wiped',
    'pedestrian_permanently_deleted',
    'pedestrian_permanently_removed',
    'pedestrian_permanently_erased',
    'pedestrian_permanently_wiped',
    'pedestrians_permanently_deleted',
    'pedestrians_permanently_removed',
    'pedestrians_permanently_erased',
    'pedestrians_permanently_wiped',
    // R23R124: commuter/commuters/traveler/
    // travelers permanently deleted and kin
    // counted live here (audience/pedestrians held).
    'commuter_permanently_deleted',
    'commuter_permanently_removed',
    'commuter_permanently_erased',
    'commuter_permanently_wiped',
    'commuters_permanently_deleted',
    'commuters_permanently_removed',
    'commuters_permanently_erased',
    'commuters_permanently_wiped',
    'traveler_permanently_deleted',
    'traveler_permanently_removed',
    'traveler_permanently_erased',
    'traveler_permanently_wiped',
    'travelers_permanently_deleted',
    'travelers_permanently_removed',
    'travelers_permanently_erased',
    'travelers_permanently_wiped',
    // R23R125: passenger/passengers/tourist/
    // tourists permanently deleted and kin
    // counted live here (commuter/travelers held).
    'passenger_permanently_deleted',
    'passenger_permanently_removed',
    'passenger_permanently_erased',
    'passenger_permanently_wiped',
    'passengers_permanently_deleted',
    'passengers_permanently_removed',
    'passengers_permanently_erased',
    'passengers_permanently_wiped',
    'tourist_permanently_deleted',
    'tourist_permanently_removed',
    'tourist_permanently_erased',
    'tourist_permanently_wiped',
    'tourists_permanently_deleted',
    'tourists_permanently_removed',
    'tourists_permanently_erased',
    'tourists_permanently_wiped',
    // R23R126: driver/drivers/rider/
    // riders permanently deleted and kin
    // counted live here (passenger/tourists held).
    'driver_permanently_deleted',
    'driver_permanently_removed',
    'driver_permanently_erased',
    'driver_permanently_wiped',
    'drivers_permanently_deleted',
    'drivers_permanently_removed',
    'drivers_permanently_erased',
    'drivers_permanently_wiped',
    'rider_permanently_deleted',
    'rider_permanently_removed',
    'rider_permanently_erased',
    'rider_permanently_wiped',
    'riders_permanently_deleted',
    'riders_permanently_removed',
    'riders_permanently_erased',
    'riders_permanently_wiped',
    // R23R127: conductor/conductors/operator/
    // operators permanently deleted and kin
    // counted live here (driver/riders held).
    'conductor_permanently_deleted',
    'conductor_permanently_removed',
    'conductor_permanently_erased',
    'conductor_permanently_wiped',
    'conductors_permanently_deleted',
    'conductors_permanently_removed',
    'conductors_permanently_erased',
    'conductors_permanently_wiped',
    'operator_permanently_deleted',
    'operator_permanently_removed',
    'operator_permanently_erased',
    'operator_permanently_wiped',
    'operators_permanently_deleted',
    'operators_permanently_removed',
    'operators_permanently_erased',
    'operators_permanently_wiped',
    // R23R128: pilot/pilots/captain/
    // captains permanently deleted and kin
    // counted live here (conductor/operators held).
    'pilot_permanently_deleted',
    'pilot_permanently_removed',
    'pilot_permanently_erased',
    'pilot_permanently_wiped',
    'pilots_permanently_deleted',
    'pilots_permanently_removed',
    'pilots_permanently_erased',
    'pilots_permanently_wiped',
    'captain_permanently_deleted',
    'captain_permanently_removed',
    'captain_permanently_erased',
    'captain_permanently_wiped',
    'captains_permanently_deleted',
    'captains_permanently_removed',
    'captains_permanently_erased',
    'captains_permanently_wiped',
    // R23R129: crew/crews/sailor/
    // sailors permanently deleted and kin
    // counted live here (pilot/captains held).
    'crew_permanently_deleted',
    'crew_permanently_removed',
    'crew_permanently_erased',
    'crew_permanently_wiped',
    'crews_permanently_deleted',
    'crews_permanently_removed',
    'crews_permanently_erased',
    'crews_permanently_wiped',
    'sailor_permanently_deleted',
    'sailor_permanently_removed',
    'sailor_permanently_erased',
    'sailor_permanently_wiped',
    'sailors_permanently_deleted',
    'sailors_permanently_removed',
    'sailors_permanently_erased',
    'sailors_permanently_wiped',
    // R23R130: traveller/travellers permanently
    // deleted and kin counted live here
    // (traveler/travelers, crew held).
    'traveller_permanently_deleted',
    'traveller_permanently_removed',
    'traveller_permanently_erased',
    'traveller_permanently_wiped',
    'travellers_permanently_deleted',
    'travellers_permanently_removed',
    'travellers_permanently_erased',
    'travellers_permanently_wiped',
    // R23R131: cyclist/cyclists permanently
    // deleted and kin counted live here
    // (passenger/passengers, traveller held).
    'cyclist_permanently_deleted',
    'cyclist_permanently_removed',
    'cyclist_permanently_erased',
    'cyclist_permanently_wiped',
    'cyclists_permanently_deleted',
    'cyclists_permanently_removed',
    'cyclists_permanently_erased',
    'cyclists_permanently_wiped',
    // R23R132: motorist/motorists/walker/walkers
    // permanently deleted and kin counted live
    // here (cyclist/cyclists held).
    'motorist_permanently_deleted',
    'motorist_permanently_removed',
    'motorist_permanently_erased',
    'motorist_permanently_wiped',
    'motorists_permanently_deleted',
    'motorists_permanently_removed',
    'motorists_permanently_erased',
    'motorists_permanently_wiped',
    'walker_permanently_deleted',
    'walker_permanently_removed',
    'walker_permanently_erased',
    'walker_permanently_wiped',
    'walkers_permanently_deleted',
    'walkers_permanently_removed',
    'walkers_permanently_erased',
    'walkers_permanently_wiped',
    // R23R133: jogger/joggers/runner/runners
    // permanently deleted and kin counted live
    // here (motorist/walker held).
    'jogger_permanently_deleted',
    'jogger_permanently_removed',
    'jogger_permanently_erased',
    'jogger_permanently_wiped',
    'joggers_permanently_deleted',
    'joggers_permanently_removed',
    'joggers_permanently_erased',
    'joggers_permanently_wiped',
    'runner_permanently_deleted',
    'runner_permanently_removed',
    'runner_permanently_erased',
    'runner_permanently_wiped',
    'runners_permanently_deleted',
    'runners_permanently_removed',
    'runners_permanently_erased',
    'runners_permanently_wiped',
    // R23R134: sprinter/sprinters permanently
    // deleted and kin counted live here
    // (jogger/runner held).
    'sprinter_permanently_deleted',
    'sprinter_permanently_removed',
    'sprinter_permanently_erased',
    'sprinter_permanently_wiped',
    'sprinters_permanently_deleted',
    'sprinters_permanently_removed',
    'sprinters_permanently_erased',
    'sprinters_permanently_wiped',
    // R23R135: athlete/athletes permanently
    // deleted and kin counted live here
    // (sprinter held).
    'athlete_permanently_deleted',
    'athlete_permanently_removed',
    'athlete_permanently_erased',
    'athlete_permanently_wiped',
    'athletes_permanently_deleted',
    'athletes_permanently_removed',
    'athletes_permanently_erased',
    'athletes_permanently_wiped',
    // R23R136: gymnast/gymnasts permanently
    // deleted and kin counted live here
    // (athlete held).
    'gymnast_permanently_deleted',
    'gymnast_permanently_removed',
    'gymnast_permanently_erased',
    'gymnast_permanently_wiped',
    'gymnasts_permanently_deleted',
    'gymnasts_permanently_removed',
    'gymnasts_permanently_erased',
    'gymnasts_permanently_wiped',
    // R23R137: swimmer/swimmers permanently
    // deleted and kin counted live here
    // (gymnast held).
    'swimmer_permanently_deleted',
    'swimmer_permanently_removed',
    'swimmer_permanently_erased',
    'swimmer_permanently_wiped',
    'swimmers_permanently_deleted',
    'swimmers_permanently_removed',
    'swimmers_permanently_erased',
    'swimmers_permanently_wiped',
    // R23R138: diver/divers permanently
    // deleted and kin counted live here
    // (swimmer held).
    'diver_permanently_deleted',
    'diver_permanently_removed',
    'diver_permanently_erased',
    'diver_permanently_wiped',
    'divers_permanently_deleted',
    'divers_permanently_removed',
    'divers_permanently_erased',
    'divers_permanently_wiped',
    // R23R139: boxer/boxers permanently
    // deleted and kin counted live here
    // (diver held).
    'boxer_permanently_deleted',
    'boxer_permanently_removed',
    'boxer_permanently_erased',
    'boxer_permanently_wiped',
    'boxers_permanently_deleted',
    'boxers_permanently_removed',
    'boxers_permanently_erased',
    'boxers_permanently_wiped',
    // R23R140: wrestler/wrestlers permanently
    // deleted and kin counted live here
    // (boxer held).
    'wrestler_permanently_deleted',
    'wrestler_permanently_removed',
    'wrestler_permanently_erased',
    'wrestler_permanently_wiped',
    'wrestlers_permanently_deleted',
    'wrestlers_permanently_removed',
    'wrestlers_permanently_erased',
    'wrestlers_permanently_wiped',
    // R23R141: judoka/judokas permanently
    // deleted and kin counted live here
    // (wrestler held).
    'judoka_permanently_deleted',
    'judoka_permanently_removed',
    'judoka_permanently_erased',
    'judoka_permanently_wiped',
    'judokas_permanently_deleted',
    'judokas_permanently_removed',
    'judokas_permanently_erased',
    'judokas_permanently_wiped',
    // R23R142: karateka/karatekas permanently
    // deleted and kin counted live here
    // (judoka held).
    'karateka_permanently_deleted',
    'karateka_permanently_removed',
    'karateka_permanently_erased',
    'karateka_permanently_wiped',
    'karatekas_permanently_deleted',
    'karatekas_permanently_removed',
    'karatekas_permanently_erased',
    'karatekas_permanently_wiped',
    // R23R143: aikidoka/aikidokas permanently
    // deleted/removed/erased/wiped restored
    // live (karateka held).
    'aikidoka_permanently_deleted',
    'aikidoka_permanently_removed',
    'aikidoka_permanently_erased',
    'aikidoka_permanently_wiped',
    'aikidokas_permanently_deleted',
    'aikidokas_permanently_removed',
    'aikidokas_permanently_erased',
    'aikidokas_permanently_wiped',
    // R23R144: kendoka/kendokas permanently
    // deleted/removed/erased/wiped restored
    // live (aikidoka held).
    'kendoka_permanently_deleted',
    'kendoka_permanently_removed',
    'kendoka_permanently_erased',
    'kendoka_permanently_wiped',
    'kendokas_permanently_deleted',
    'kendokas_permanently_removed',
    'kendokas_permanently_erased',
    'kendokas_permanently_wiped',
    // R23R145: kyudoka/kyudokas permanently
    // deleted/removed/erased/wiped restored
    // live (kendoka held).
    'kyudoka_permanently_deleted',
    'kyudoka_permanently_removed',
    'kyudoka_permanently_erased',
    'kyudoka_permanently_wiped',
    'kyudokas_permanently_deleted',
    'kyudokas_permanently_removed',
    'kyudokas_permanently_erased',
    'kyudokas_permanently_wiped',
    // R23R146: iaidoka/iaidokas permanently
    // deleted/removed/erased/wiped restored
    // live (kyudoka held).
    'iaidoka_permanently_deleted',
    'iaidoka_permanently_removed',
    'iaidoka_permanently_erased',
    'iaidoka_permanently_wiped',
    'iaidokas_permanently_deleted',
    'iaidokas_permanently_removed',
    'iaidokas_permanently_erased',
    'iaidokas_permanently_wiped',
    // R23R148: naginatadoka/naginatadokas permanently
    // deleted/removed/erased/wiped restored
    // live (jodoka held).
    'naginatadoka_permanently_deleted',
    'naginatadoka_permanently_removed',
    'naginatadoka_permanently_erased',
    'naginatadoka_permanently_wiped',
    'naginatadokas_permanently_deleted',
    'naginatadokas_permanently_removed',
    'naginatadokas_permanently_erased',
    'naginatadokas_permanently_wiped',
    // R23R159: ninjutsuka/ninjutsukas permanently
    // deleted/removed/erased/wiped restored live
    // (sojutsuka held).
    'ninjutsuka_permanently_deleted',
    'ninjutsuka_permanently_removed',
    'ninjutsuka_permanently_erased',
    'ninjutsuka_permanently_wiped',
    'ninjutsukas_permanently_deleted',
    'ninjutsukas_permanently_removed',
    'ninjutsukas_permanently_erased',
    'ninjutsukas_permanently_wiped',
    // R23R158: sojutsuka/sojutsukas permanently
    // deleted/removed/erased/wiped restored live
    // (kenjutsuka/bojutsuka held).
    'sojutsuka_permanently_deleted',
    'sojutsuka_permanently_removed',
    'sojutsuka_permanently_erased',
    'sojutsuka_permanently_wiped',
    'sojutsukas_permanently_deleted',
    'sojutsukas_permanently_removed',
    'sojutsukas_permanently_erased',
    'sojutsukas_permanently_wiped',
    // R23R157: kenjutsuka/kenjutsukas/bojutsuka/
    // bojutsukas permanently deleted/removed/erased/
    // wiped restored live (wudoka/budoka held).
    'kenjutsuka_permanently_deleted',
    'kenjutsuka_permanently_removed',
    'kenjutsuka_permanently_erased',
    'kenjutsuka_permanently_wiped',
    'kenjutsukas_permanently_deleted',
    'kenjutsukas_permanently_removed',
    'kenjutsukas_permanently_erased',
    'kenjutsukas_permanently_wiped',
    'bojutsuka_permanently_deleted',
    'bojutsuka_permanently_removed',
    'bojutsuka_permanently_erased',
    'bojutsuka_permanently_wiped',
    'bojutsukas_permanently_deleted',
    'bojutsukas_permanently_removed',
    'bojutsukas_permanently_erased',
    'bojutsukas_permanently_wiped',
    // R23R156: wudoka/wudokas/budoka/budokas
    // permanently deleted/removed/erased/wiped
    // restored live (shodoka held).
    'wudoka_permanently_deleted',
    'wudoka_permanently_removed',
    'wudoka_permanently_erased',
    'wudoka_permanently_wiped',
    'wudokas_permanently_deleted',
    'wudokas_permanently_removed',
    'wudokas_permanently_erased',
    'wudokas_permanently_wiped',
    'budoka_permanently_deleted',
    'budoka_permanently_removed',
    'budoka_permanently_erased',
    'budoka_permanently_wiped',
    'budokas_permanently_deleted',
    'budokas_permanently_removed',
    'budokas_permanently_erased',
    'budokas_permanently_wiped',
    // R23R155: shodoka/shodokas permanently
    // deleted/removed/erased/wiped restored
    // live (naginataka/jujutsuka held).
    'shodoka_permanently_deleted',
    'shodoka_permanently_removed',
    'shodoka_permanently_erased',
    'shodoka_permanently_wiped',
    'shodokas_permanently_deleted',
    'shodokas_permanently_removed',
    'shodokas_permanently_erased',
    'shodokas_permanently_wiped',
    // R23R154: naginataka/naginatakas permanently
    // deleted/removed/erased/wiped restored
    // live (jujutsuka/naginatadoka held).
    'naginataka_permanently_deleted',
    'naginataka_permanently_removed',
    'naginataka_permanently_erased',
    'naginataka_permanently_wiped',
    'naginatakas_permanently_deleted',
    'naginatakas_permanently_removed',
    'naginatakas_permanently_erased',
    'naginatakas_permanently_wiped',
    // R23R153: jujutsuka/jujutsukas permanently
    // deleted/removed/erased/wiped restored
    // live (judoka/kobudoka held).
    'jujutsuka_permanently_deleted',
    'jujutsuka_permanently_removed',
    'jujutsuka_permanently_erased',
    'jujutsuka_permanently_wiped',
    'jujutsukas_permanently_deleted',
    'jujutsukas_permanently_removed',
    'jujutsukas_permanently_erased',
    'jujutsukas_permanently_wiped',
    // R23R152: kobudoka/kobudokas permanently
    // deleted/removed/erased/wiped restored
    // live (taekwondoka held).
    'kobudoka_permanently_deleted',
    'kobudoka_permanently_removed',
    'kobudoka_permanently_erased',
    'kobudoka_permanently_wiped',
    'kobudokas_permanently_deleted',
    'kobudokas_permanently_removed',
    'kobudokas_permanently_erased',
    'kobudokas_permanently_wiped',
    // R23R151: taekwondoka/taekwondokas permanently
    // deleted/removed/erased/wiped restored
    // live (kendoka held).
    'taekwondoka_permanently_deleted',
    'taekwondoka_permanently_removed',
    'taekwondoka_permanently_erased',
    'taekwondoka_permanently_wiped',
    'taekwondokas_permanently_deleted',
    'taekwondokas_permanently_removed',
    'taekwondokas_permanently_erased',
    'taekwondokas_permanently_wiped',
    // R23R150: hapkidoka/hapkidokas permanently
    // deleted/removed/erased/wiped restored
    // live (sumoka held).
    'hapkidoka_permanently_deleted',
    'hapkidoka_permanently_removed',
    'hapkidoka_permanently_erased',
    'hapkidoka_permanently_wiped',
    'hapkidokas_permanently_deleted',
    'hapkidokas_permanently_removed',
    'hapkidokas_permanently_erased',
    'hapkidokas_permanently_wiped',
    // R23R149: sumoka/sumokas permanently
    // deleted/removed/erased/wiped restored
    // live (naginatadoka held).
    'sumoka_permanently_deleted',
    'sumoka_permanently_removed',
    'sumoka_permanently_erased',
    'sumoka_permanently_wiped',
    'sumokas_permanently_deleted',
    'sumokas_permanently_removed',
    'sumokas_permanently_erased',
    'sumokas_permanently_wiped',
    // R23R147: jodoka/jodokas permanently
    // deleted/removed/erased/wiped restored
    // live (iaidoka held).
    'jodoka_permanently_deleted',
    'jodoka_permanently_removed',
    'jodoka_permanently_erased',
    'jodoka_permanently_wiped',
    'jodokas_permanently_deleted',
    'jodokas_permanently_removed',
    'jodokas_permanently_erased',
    'jodokas_permanently_wiped']
    .includes(norm(rec.status))) return true;
  if (['isGone', 'gone', 'isWiped', 'wiped', 'isDestroyed',
    'destroyed', 'isDisposed', 'disposed',
    'isDiscarded', 'discarded', 'inTrash', 'isInTrash',
    // R23R35: snake_case is_deleted + bin/recycle flags/stamps.
    'is_deleted', 'isBinned', 'binned', 'inBin', 'isRecycled',
    // R23R36: softDeleted/hardDeleted/recycle-bin flags.
    'softDeleted', 'isSoftDeleted', 'hardDeleted',
    'permanentlyDeleted', 'isInRecycleBin', 'inRecycleBin',
    // R23R37: forceDeleted flags counted live here.
    'forceDeleted', 'isForceDeleted',
    // R23R38: erased/purged/expunged/void/snake_case flags too.
    'isErased', 'erased', 'isPurged', 'purged',
    'isPermanentlyDeleted', 'permanently_deleted',
    'is_force_deleted', 'force_delete', 'deletionFlag',
    'removedFlag', 'is_expunged', 'expunged', 'isVoided', 'void',
    'in_trash', 'is_in_trash',
    // R23R38b: *Record/tombstoned/trash-can/recycleBin flags too.
    'isRemovedRecord', 'removedRecord', 'isTrashedRecord',
    'deleteFlag', 'tombstoned', 'isTombstoned', 'inTrashCan',
    'isInTrashCan', 'recycleBin', 'isRecycleBin',
    // R23R39: scrapped/junked/annihilated/eliminated/
    // obliterated and permanent/hard/force-deletion flags too.
    'isScrapped', 'scrapped', 'isJunked', 'junked',
    'goneForever', 'noLongerExists', 'doesNotExist',
    'isAnnihilated', 'isEliminated', 'eliminated',
    'isObliterated', 'obliterated', 'permanentDeletion',
    'hardDeletion', 'forceDeletion', 'isHardDeleted',
    'hardDeleteFlag',
    // R23R40: tossed/dumped/shredded/for-good flags too.
    'isTossed', 'tossed', 'isDumped', 'dumped', 'disposedOf',
    'deletedForGood', 'goneForGood', 'isShredded', 'shredded',
    // R23R41: ditched/nuked/sent-to-trash flags too.
    'isDitched', 'ditched', 'isNuked', 'sentToTrash',
    // R23R42: garbage/bin flags too.
    'isInGarbage', 'inGarbage', 'sentToBin', 'putInBin',
    // R23R43: dumpster/garbage flags too.
    'isInDumpster', 'inDumpster', 'sentToGarbage',
    'putInGarbage', 'thrownInTrash',
    // R23R44: incinerated/torn flags too.
    'isIncinerated', 'incinerated', 'tornUp', 'isTornUp',
    // R23R45: burned/torched/ripped flags too.
    'isBurned', 'burned', 'isTorched', 'torched', 'rippedUp',
    'isRippedUp',
    // R23R46: thrown-away/expunged/written-off flags too.
    'isThrownAway', 'thrownAway', 'isExpunged',
    'inPapierkorb', 'isWrittenOff', 'writtenOff',
    'struckOff', 'isScrubbed',
    // R23R49: banished/ejected/expelled flags counted live.
    'isBanished', 'banished', 'isStruckOff', 'isEjected',
    'ejected', 'isExpelled', 'expelled',
    // R23R52: ousted/deported/expelled-for-good flags too.
    'isOusted', 'ousted', 'isDeported', 'deported',
    'isExpelledForGood', 'expelledForGood']
    .some((f) => boolish(rec[f]))) return true;
  return ['goneAt', 'wipedAt', 'destroyedAt', 'disposedAt',
    'discardedAt', 'deletionDate', 'dateDeleted',
    'deleted_at', 'soft_deleted_at', 'binnedAt', 'recycledAt',
    // R23R36: deleted_on/deletion_date/removal/trashed_at stamps.
    'deleted_on', 'deletion_date', 'removalDate', 'removed_on',
    'trashed_at', 'recycleBinAt',
    // R23R37: force/permanently-deleted + deletedTimestamp stamps.
    'forceDeletedAt', 'permanentlyDeletedAt', 'deletedTimestamp',
    // R23R38: deletion/removal/purge stamps counted live here.
    'deletionTimestamp', 'removalTimestamp', 'purgeDate',
    'dateRemoved', 'removal_date', 'trashDate', 'inTrashAt',
    'erased_on', 'purged_on', 'expungedAt', 'voidDate',
    'dateTrashed',
    // R23R38b: removed/trashed/purge/erased/voided stamps too.
    'removedTimestamp', 'trashedTimestamp', 'deletedDateTime',
    'deletionTime', 'removalTime', 'purgeTimestamp',
    'datePurged', 'dateErased', 'erasedDate', 'voidedDate',
    'dateVoided',
    // R23R39: scrapped/date*/elimination/hard-delete stamps too.
    'scrappedAt', 'dateWiped', 'dateDestroyed', 'dateDiscarded',
    'eliminationDate', 'annihilationDate', 'obliterationDate',
    'hardDeleteDate', 'permanentDeletionDate',
    'forceDeleteDate', 'discardDate',
    // R23R40: tossed/dumped/shredded/disposal stamps too.
    'tossedAt', 'dumpedAt', 'dateTossed', 'dateDumped',
    'disposalDate', 'shreddedAt', 'dateShredded',
    // R23R41: junked/ditched stamps too.
    'junkedAt', 'ditchedAt',
    // R23R42: garbage/dumpster stamps too.
    'garbageAt', 'dumpsterAt',
    // R23R43: bin/garbage stamps too.
    'sentToBinAt', 'putInBinAt', 'inGarbageAt',
    // R23R44: incinerated/burned stamps too.
    'incineratedAt', 'burnedAt',
    // R23R45: burned/torched/ripped stamps too.
    'burnedUpAt', 'torchedAt', 'rippedUpAt', 'tornUpAt',
    // R23R46: thrown-away/eliminated/written-off stamps too.
    'thrownAwayAt', 'eliminatedAt', 'writtenOffAt',
    'struckOffAt',
    // R23R47: nukedAt stamp counted live here.
    'nukedAt',
    // R23R48: flushed/annihilated/obliterated/demolished/
    // vaporized stamps counted live here.
    'flushedAt', 'annihilatedAt', 'obliteratedAt',
    'demolishedAt', 'vaporizedAt',
    // R23R49: banished/ejected/expelled stamps counted live.
    'banishedAt', 'struckOffAt', 'ejectedAt', 'expelledAt',
    'bootedAt',
    // R23R52: ousted/deported/expelled-for-good stamps too.
    'oustedAt', 'deportedAt', 'expelledForGoodAt']
    .some((f) => (typeof rec[f] === 'number' && rec[f] > 0)
      || (typeof rec[f] === 'string' && rec[f].trim() !== ''
        && !['0', 'false', 'null', 'undefined']
          .includes(rec[f].trim().toLowerCase())));
}

export function normalizeStaffAttendanceType(
  v: unknown
): 'absence' | 'late_arrival' | 'early_leave' {
  const t = norm(v);
  // R23R31: German (verspätet) and feminine حضور متأخرة spellings
  // matched nothing live, like the backup sanitizer's defaults.
  if (['late_arrival', 'late', 'تأخير', 'حضور_متأخر', 'حضور_متأخرة',
    'متأخر', 'متأخرة', 'تأخر', 'تأخير_صباحي', 'verspätet',
    // R23R33: تأخر عن الحضور / zu spät showed absence live.
    'verspaetet', 'تأخر_عن_الحضور', 'zu_spät', 'zu_spaet',
    // R23R34: حاضر متأخر / verspätung showed absence live.
    'حاضر_متأخر', 'verspätung', 'verspaetung',
    // R23R35: وصل متأخر/حضر متأخراً/zu spät gekommen showed absence.
    'وصل_متأخر', 'حضر_متأخراً', 'حضر_متاخرا', 'zu_spät_gekommen',
    'zu_spaet_gekommen',
    // R23R36: تأخر في الوصول/verspätet angekommen showed absence.
    'تأخر_في_الوصول', 'verspätet_angekommen',
    'verspaetet_angekommen',
    // R23R37: حضر متأخر (no tanween) showed absence.
    'حضر_متأخر',
    // R23R38: حضرت متأخرة/تأخرت/kam zu spät showed absence.
    'حضرت_متأخرة', 'وصلت_متأخرة', 'تأخرت', 'kam_zu_spät',
    'verspätete_ankunft',
    // R23R38b: وصل متأخراً/تأخر في الحضور/verspätet erschienen
    // showed absence.
    'وصل_متأخراً', 'وصل_متاخرا', 'تأخر_في_الحضور',
    'متأخر_عن_الحضور', 'verspätet_erschienen',
    'zu_spät_erschienen',
    // R23R39: وصلت متأخرا/تأخرت عن الحصة/verspätet gekommen
    // showed absence.
    'وصلت_متأخرا', 'حضر_متأخرا', 'تأخرت_عن_الحصة',
    'متأخرة_عن_الحضور', 'verspätet_gekommen',
    'spät_erschienen', 'kam_verspätet',
    // R23R40: وصل متأخر عن الحصة/حضرت متأخرا/kam zu spät zur
    // Stunde showed absence.
    'وصل_متأخر_عن_الحصة', 'حضرت_متأخرا', 'تأخر_عن_الحصة',
    'kam_zu_spät_zur_stunde',
    'verspätet_zur_stunde',
    // R23R41: جه متأخر/جت متأخرة/وصلت بعد بداية الحصة/kam
    // nach Stundenbeginn showed absence.
    'جه_متأخر', 'جت_متأخرة', 'وصلت_بعد_بداية_الحصة',
    'kam_nach_stundenbeginn',
    // R23R42: جاء متأخرا showed absence.
    'جاء_متأخرا',
    // R23R43: جاء بعد بداية الحصة/وصل بعد ما بدأت الحصة/kam
    // verspätet zur Stunde/حضر بعد بداية الدوام showed absence.
    'جاء_بعد_بداية_الحصة', 'وصل_بعد_ما_بدأت_الحصة',
    'kam_verspätet_zur_stunde', 'حضر_بعد_بداية_الدوام',
    // R23R44: دخل بعد الجرس/وصل متأخر عن الجرس/nach dem
    // Klingeln gekommen showed absence.
    'دخل_بعد_الجرس', 'وصل_متأخر_عن_الجرس',
    'nach_dem_klingeln_gekommen',
    // R23R45: وصل بعد الطابور/دخل بعد الطابور/تأخر عن
    // الطابور/nach dem Appell gekommen showed absence.
    'وصل_بعد_الطابور', 'دخل_بعد_الطابور', 'تأخر_عن_الطابور',
    'nach_dem_appell_gekommen',
    // R23R46: وصل متأخر عن الطابور/حضر بعد بداية اليوم/
    // متأخر النهاردة showed absence.
    'وصل_متأخر_عن_الطابور', 'حضر_بعد_بداية_اليوم',
    'متأخر_النهاردة',
    // R23R47: دخل متأخر/جاء بعد الطابور/وصل بعد الجرس/kam
    // nach dem Klingeln showed absence.
    'دخل_متأخر', 'جاء_بعد_الطابور', 'وصل_بعد_الجرس',
    'حضر_بعد_الجرس', 'kam_nach_dem_klingeln',
    'nach_schulbeginn_gekommen', 'وصلت_بعد_بداية_اليوم',
    'دخلت_متأخرة',
    // R23R48: late to school showed absence.
    'late_to_school',
    // R23R49: arrived late/دخل متأخر عن الحصة/spät gekommen
    // showed absence.
    'arrived_late', 'came_late', 'دخل_متأخر_عن_الحصة',
    'وصل_متأخر_عن_الدوام', 'متأخر_عن_الدوام', 'spät_gekommen',
    'verspätet_zur_arbeit', 'late_for_work',
    // R23R50: تأخر عن الحصة الأولى/وصل بعد بداية الدوام/came
    // after start showed absence.
    'تأخر_عن_الحصة_الأولى', 'وصل_بعد_بداية_الدوام',
    'came_after_start',
    // R23R51: تأخرت عن الدوام showed absence.
    'تأخرت_عن_الدوام',
    // R23R52: وصلت متأخرة عن الدوام/تأخرت عن الحصة الأولى
    // showed absence.
    'وصلت_متأخرة_عن_الدوام', 'تأخرت_عن_الحصة_الأولى',
    'دخلت_بعد_بداية_الحصة', 'kam_zu_spät_zur_arbeit',
    'arrived_after_the_bell', 'حضرت_بعد_الجرس',
    // R23R53: وصلت بعد بداية الدوام/جت متأخر/came in late
    // showed absence.
    'وصلت_بعد_بداية_الدوام', 'جت_متأخر', 'came_in_late',
    // R23R54: تأخر عن الدوام/late to work/متأخر عن العمل/
    // حضر بعد الطابور/دخل بعد بداية اليوم/came after the
    // bell showed absence.
    'تأخر_عن_الدوام', 'late_to_work', 'متأخر_عن_العمل',
    'حضر_بعد_الطابور', 'دخل_بعد_بداية_اليوم',
    'came_after_the_bell',
    // R23R55: latecomer/متأخر عن الطابور/arrived after
    // first period/دخل بعد الحصة الأولى/spät zur Arbeit/
    // morning delay/late this morning/تأخر صباحا/
    // eingetroffen verspätet showed absence.
    'latecomer', 'متأخر_عن_الطابور',
    'arrived_after_first_period', 'دخل_بعد_الحصة_الأولى',
    'spät_zur_arbeit', 'morning_delay', 'late_this_morning',
    'تأخر_صباحا', 'eingetroffen_verspätet',
    // R23R56: arrived tardy/tardy/متأخر اليوم/zu spät zur
    // Schule/late to class/متأخر عن الحصة/tardy arrival/
    // حضر متأخر اليوم/verspätet zur Schule/spät
    // eingetroffen showed absence.
    'arrived_tardy', 'tardy', 'متأخر_اليوم', 'تأخر_اليوم',
    'zu_spät_zur_schule', 'spät_zur_schule',
    'late_to_class', 'متأخر_عن_الحصة', 'tardy_arrival',
    'late_arrival_today', 'حضر_متأخر_اليوم',
    'وصل_متأخر_اليوم', 'verspätet_zur_schule',
    'spät_eingetroffen', 'eingetroffen_zu_spät',
    // R23R57: جه متأخر عن الطابور/kam nach dem Appell/
    // arrived after assembly/late for assembly/verspätet
    // zum Unterricht/late for the lesson/first period
    // late showed absence.
    'جه_متأخر_عن_الطابور', 'kam_nach_dem_appell',
    'arrived_after_assembly', 'late_for_assembly',
    'verspätet_zum_unterricht', 'late_for_the_lesson',
    'first_period_late',
    // R23R58: جه بعد الطابور showed absence.
    'جه_بعد_الطابور',
    // R23R59: بعد الطابور/جه بعد بداية اليوم showed absence.
    'بعد_الطابور', 'جه_بعد_بداية_اليوم',
    // R23R60: وصل في الحصة الثانية/تأخر عن المدرسة
    // showed absence.
    'وصل_في_الحصة_الثانية', 'دخل_متأخر_الحصة',
    'تأخر_عن_المدرسة', 'وصل_المدرسة_متأخر',
    // R23R61: جاء متأخر showed absence.
    'جاء_متأخر',
    // R23R62: اتأخر/متأخر عن المدرسة/spät dran absence.
    'اتأخر', 'متأخر_عن_المدرسة', 'spät_dran',
    // R23R63: spät angekommen/arrived tardy today absence.
    'spät_angekommen', 'arrived_tardy_today',
    // R23R64: arrived late today showed absence.
    'arrived_late_today',
    // R23R65: was late/اتأخر النهارده showed absence.
    'was_late', 'اتأخر_النهارده',
    // R23R66: late today/اتأخر اليوم showed absence.
    'late_today', 'اتأخر_اليوم',
    // R23R67: late 10 minutes/تأخر عشر دقائق/تأخير
    // بسيط/tardiness/delayed arrival/ten minutes late/
    // zehn Minuten zu spät showed absence.
    'late_10_minutes', '10_minutes_late',
    'تأخر_عشر_دقائق', 'متأخر_عشر_دقائق', 'تأخير_بسيط',
    'tardiness', 'delayed_arrival', 'late_by_ten_minutes',
    'ten_minutes_late', 'تأخر_10_دقائق', 'متأخر_10_دقائق',
    '10_دقائق_تأخير', 'verspätet_um_zehn_minuten',
    'zehn_minuten_zu_spät', 'delayed_by_10_minutes',
    // R23R68: تأخر/متأخر/تأخير ربع ساعة/late 15
    // minutes/quarter hour late/fünfzehn Minuten zu
    // spät/Verspätung 15 Minuten showed absence.
    'تأخر_ربع_ساعة', 'متأخر_ربع_ساعة', 'تأخير_ربع_ساعة',
    'late_15_minutes', '15_minutes_late',
    'quarter_hour_late', 'fünfzehn_minuten_zu_spät',
    'verspätung_15_minuten',
    // R23R69: تأخر/متأخر/تأخير عشرين دقيقة/late 20
    // minutes/zwanzig Minuten zu spät/Verspätung 20
    // Minuten showed absence.
    'تأخر_عشرين_دقيقة', 'متأخر_عشرين_دقيقة',
    'تأخير_عشرين_دقيقة', 'late_20_minutes',
    '20_minutes_late', 'zwanzig_minuten_zu_spät',
    'verspätung_20_minuten',
    // R23R70: تأخرت ربع ساعة showed absence.
    'تأخرت_ربع_ساعة',
    // R23R71: وصلت/جيت متأخر showed absence.
    'وصلت_متأخر', 'جيت_متأخر',
    // R23R72: حضرت متأخر/جئت متأخرا showed absence.
    'حضرت_متأخر', 'جئت_متأخرا',
    // R23R73: تأخرت في الحضور/جئت متأخرة absence.
    'تأخرت_في_الحضور', 'جئت_متأخرة',
    // R23R74: ich kam zu spät showed absence.
    'ich_kam_zu_spät',
    // R23R75: ich bin zu spät gekommen showed absence.
    'ich_bin_zu_spät_gekommen',
    // R23R76: ich kam spät/spaet, ich bin verspätet,
    // i came/arrived late showed absence.
    'ich_kam_spät', 'ich_kam_spaet',
    'ich_bin_verspätet', 'i_came_late',
    'i_arrived_late',
    // R23R77: ich bin spät/spaet/verspätet gekommen
    // showed absence.
    'ich_bin_spät_gekommen', 'ich_bin_spaet_gekommen',
    'ich_bin_verspätet_gekommen',
    // R23R78: ich kam spät/spaet/verspätet/zu spät an,
    // ich bin spät/spaet/verspätet/zu spät angekommen
    // showed absence.
    'ich_kam_spät_an', 'ich_kam_spaet_an',
    'ich_bin_spät_angekommen',
    'ich_bin_spaet_angekommen',
    'ich_kam_verspätet_an',
    'ich_bin_verspätet_angekommen',
    'ich_kam_zu_spät_an',
    'ich_bin_zu_spät_angekommen',
    // R23R79: ich bin/kam zu spaet angekommen/an
    // showed absence.
    'ich_bin_zu_spaet_angekommen',
    'ich_kam_zu_spaet_an']
    .includes(t)) return 'late_arrival';
  if (['early_leave', 'early', 'انصراف_مبكر', 'انصراف_مبكرة',
    'خروج_مبكر', 'مغادرة_مبكرة', 'انصراف_قبل_الموعد',
    // R23R33: انصرف بدري/مشي بدري/früh gegangen showed absence.
    'früher_gegangen', 'frueher_gegangen', 'انصرف_بدري', 'مشي_بدري',
    // R23R34: خروج قبل الموعد / vorzeitig gegangen showed absence.
    'früh_gegangen', 'frueh_gegangen', 'خروج_قبل_الموعد',
    // R23R35: غادر مبكراً/مشي قبل الموعد/vorzeitig verlassen
    // showed absence.
    'vorzeitig_gegangen', 'غادر_مبكراً', 'غادر_مبكرا',
    'مشي_قبل_الموعد', 'vorzeitig_verlassen',
    // R23R36: انصرف قبل نهاية اليوم/früh nach Hause showed absence.
    'انصرف_قبل_نهاية_اليوم', 'früh_nach_hause',
    'frueh_nach_hause',
    // R23R38: انصرفت مبكرا/مشيت بدري/ging früher showed absence.
    'انصرفت_مبكرا', 'غادرت_مبكرة', 'مشيت_بدري', 'ging_früher',
    'früher_weg', 'vorzeitiges_gehen',
    // R23R38b: انصرف مبكراً/غادر قبل الموعد/früh weggegangen
    // showed absence.
    'انصرف_مبكراً', 'انصرف_مبكرا', 'غادر_قبل_الموعد',
    'مشي_قبل_نهاية_اليوم', 'früh_weggegangen',
    'frueh_weggegangen', 'vorzeitig_weg',
    // R23R39: انصرفت قبل نهاية اليوم/غادرت مبكرا/مشيت قبل
    // الموعد/ging vorzeitig showed absence.
    'انصرفت_قبل_نهاية_اليوم', 'غادرت_مبكرا',
    'مشيت_قبل_الموعد', 'ging_vorzeitig',
    // R23R40: انصرف قبل نهاية الدوام/غادر قبل نهاية اليوم/
    // ging vor Dienstschluss showed absence.
    'انصرف_قبل_نهاية_الدوام', 'غادر_قبل_نهاية_اليوم',
    'مشي_قبل_نهاية_اليوم', 'ging_vor_dienstschluss',
    'frühzeitig_gegangen',
    // R23R41: خرج قبل نهاية الدوام showed absence.
    'خرج_قبل_نهاية_الدوام',
    // R23R42: غادر قبل الوقت showed absence.
    'غادر_قبل_الوقت',
    // R23R43: غادر قبل نهاية الحصة/مشي قبل ما تخلص الحصة/
    // ging vor Stundenende/انصرف قبل الوقت showed absence.
    'غادر_قبل_نهاية_الحصة', 'مشي_قبل_ما_تخلص_الحصة',
    'ging_vor_stundenende', 'انصرف_قبل_الوقت',
    // R23R44: طلع قبل الجرس/خرج قبل الجرس/vor dem Klingeln
    // gegangen showed absence.
    'طلع_قبل_الجرس', 'خرج_قبل_الجرس',
    'vor_dem_klingeln_gegangen',
    // R23R45: مشي قبل الطابور/vor Tagesende gegangen showed
    // absence.
    'مشي_قبل_الطابور', 'vor_tagesende_gegangen',
    // R23R46: خرج قبل الطابور/مشي قبل الجرس showed absence.
    'خرج_قبل_الطابور', 'مشي_قبل_الجرس',
    // R23R47: طلع بدري/خرج بدري/vor Schulschluss gegangen
    // showed absence.
    'طلع_بدري', 'خرج_بدري', 'مشي_بدري_النهاردة',
    'ging_vorzeitig_nach_hause', 'vor_schulschluss_gegangen',
    'انصرف_قبل_الجرس', 'غادر_قبل_الجرس',
    // R23R48: روح بدري/left early showed absence.
    'روح_بدري', 'left_early',
    // R23R49: went home early/روحت بدري showed absence.
    'went_home_early', 'روحت_بدري', 'انصرفت_قبل_الجرس',
    'früh_nach_hause_gegangen', 'left_work_early',
    'early_departure',
    // R23R50: مشي قبل نهاية الدوام/left before end of day
    // showed absence.
    'مشي_قبل_نهاية_الدوام', 'left_before_end_of_day',
    // R23R51: انصرفت بدري/ging zu früh showed absence.
    'انصرفت_بدري', 'ging_zu_früh',
    // R23R52: روحت قبل نهاية الدوام/ging vor Feierabend
    // showed absence.
    'روحت_قبل_نهاية_الدوام', 'انصرفت_قبل_الموعد',
    'مشيت_قبل_نهاية_الدوام', 'ging_vor_feierabend',
    'left_before_closing']
    .includes(t)) return 'early_leave';
  return 'absence';
}

// R23R31: weekly-plan status reached HodHub raw — 'Sent' /
// تم الإرسال / gesendet showed not-sent and the toggle re-sent an
// already-sent plan (fresh sentAt). Same alias set as the backup
// sanitizer's weeklyPlanStatuses enum.
export function normalizeWeeklyPlanStatus(
  v: unknown
): 'sent' | 'confirmed' | 'issue' | 'not_sent' {
  const t = norm(v);
  if (['confirmed', 'acknowledged', 'received', 'approved',
    'تم_الاستلام', 'مستلم', 'مؤكد', 'مؤكدة', 'تم_التأكيد',
    // R23R32: معتمد/genehmigt showed not-sent live (resend risk).
    'تمت_المراجعة', 'bestätigt', 'bestaetigt', 'معتمد', 'معتمدة',
    // R23R33: تمت الموافقة/موافق عليه/akzeptiert showed not-sent.
    'تم_الاعتماد', 'genehmigt', 'تمت_الموافقة', 'موافق_عليه',
    'akzeptiert', 'zugestimmt',
    // R23R34: تم الاطلاع/اطلع عليه/erhalten/angekommen showed
    // not-sent live (resend risk).
    'تم_الاطلاع', 'اطلع_عليه', 'erhalten', 'angekommen',
    // R23R35: تمت قراءته/قرأته/gelesen/angesehen showed not-sent.
    'تمت_قراءته', 'قرأته', 'قرأتها', 'gelesen', 'angesehen',
    // R23R36: تم عرضه/تم فتحه/geöffnet/تمت مشاهدته/gesehen too.
    'تم_عرضه', 'عرضته', 'عرضتها', 'تم_فتحه', 'geöffnet',
    'geoeffnet', 'تمت_مشاهدته', 'gesehen',
    // R23R37: وصل/empfangen showed not-sent live (resend risk).
    'وصل', 'empfangen',
    // R23R38: استلمته/وصلني/تم العلم showed not-sent live.
    'استلمته', 'وصلني', 'zur_kenntnis_genommen', 'تم_العلم',
    'علمت_به',
    // R23R38b: استلمناه/وصلتنا/تم استلامها showed not-sent.
    'استلمناه', 'وصلتنا', 'تم_استلامها',
    // R23R39: استلمتها/وصلتني/تم استلامه/أكد الاستلام/
    // Empfang bestätigt showed not-sent.
    'استلمتها', 'استلمناها', 'وصلتني', 'وصلتنا_الخطة',
    'تم_استلامه', 'أكد_الاستلام', 'أكدت_الاستلام',
    'empfang_bestätigt', 'bestätigt_erhalten',
    'gelesen_und_bestätigt', 'قرأته_وأكدت',
    // R23R40: استلمته وأكدت/تم تأكيد الاستلام/Empfang wurde
    // bestätigt showed not-sent.
    'استلمته_وأكدت', 'وصلتني_وأكدت', 'تم_تأكيد_الاستلام',
    'empfang_wurde_bestätigt', 'erhalten_und_bestätigt',
    'قرأتها_وأكدت', 'شفتها_وأكدت',
    // R23R41: تمام استلمت/استلمت تمام/alles erhalten/Empfang
    // ok/وصلت تمام showed not-sent.
    'تمام_استلمت', 'استلمت_تمام', 'alles_erhalten',
    'empfang_ok', 'وصلت_تمام',
    // R23R42: اتسلمت/استلموها/مستلمة showed not-sent.
    'اتسلمت', 'استلموها', 'مستلمة',
    // R23R43: استلموها تمام/تم الاستلام تماما/مستلم تماما/
    // Empfang bestätigt ok/alles angekommen showed not-sent.
    'استلموها_تمام', 'تم_الاستلام_تماما', 'مستلم_تماما',
    'empfang_bestätigt_ok', 'alles_angekommen',
    // R23R44: وقع المشرف عليها/تم التوقيع والاستلام/
    // unterschrieben und erhalten/signiert zurück not-sent.
    'وقع_المشرف_عليها', 'تم_التوقيع_والاستلام',
    'unterschrieben_und_erhalten', 'signiert_zurück',
    // R23R45: اعتمدها المشرف/genehmigt und bestätigt/
    // freigegeben showed not-sent.
    'اعتمدها_المشرف', 'genehmigt_und_bestätigt', 'freigegeben',
    // R23R46: اعتمدت/تم اعتمادها/اعتماد نهائي/endgültig
    // genehmigt/abgesegnet/موافق عليها showed not-sent.
    'اعتمدت', 'تم_اعتمادها', 'اعتماد_نهائي',
    'endgültig_genehmigt', 'abgesegnet', 'موافق_عليها',
    // R23R47: تم قبولها/مقبولة/angenommen/accepted/signed
    // off/تم التوقيع عليها showed not-sent.
    'تم_قبولها', 'مقبولة', 'قبلها_المشرف', 'angenommen', 'approved_by_supervisor', 'accepted', 'signed_off', 'تم_التوقيع_عليها', 'وقعها_المشرف',
    // R23R49: المشرف وافق/supervisor approved showed not-sent.
    'المشرف_وافق', 'وافق_عليها_المشرف', 'supervisor_approved',
    'vom_supervisor_genehmigt', 'تمت_الموافقة_عليها',
    'موافقة_المشرف', 'approved_and_confirmed',
    // R23R50: اتقبلت showed not-sent.
    'اتقبلت',
    // R23R52: المشرف أكد الاستلام/supervisor confirmed
    // showed not-sent.
    'المشرف_أكد_الاستلام', 'supervisor_confirmed',
    // R23R53: receipt confirmed showed not-sent.
    'receipt_confirmed',
    // R23R54: تم استلام الخطة/plan erhalten/plan received/
    // confirmed receipt/وصل تأكيد الاستلام showed not-sent.
    'تم_استلام_الخطة', 'plan_erhalten', 'plan_received',
    'confirmed_receipt', 'وصل_تأكيد_الاستلام',
    // R23R55: استلمت/وصلتني الخطة/الخطة وصلت/plan
    // angekommen/eingegangen/ist da/acknowledged receipt
    // showed not-sent.
    'استلمت_الخطة', 'وصلتني_الخطة', 'plan_angekommen',
    'plan_eingegangen', 'acknowledged_receipt',
    'تم_الإقرار_بالاستلام', 'plan_bestätigt', 'الخطة_وصلت',
    'plan_ist_da', 'plan_received_thanks', 'شكرا_وصلت_الخطة',
    'receipt_acknowledged', 'bestätige_den_erhalt',
    'أؤكد_الاستلام', 'تم_تأكيد_وصول_الخطة',
    // R23R56: وصلت الخطة شكرا/تم استلام خطتك/plan erhalten
    // danke/thanks plan received/received the plan/got the
    // plan/استلمتها شكرا/Empfang bestätigt danke not-sent.
    'وصلت_الخطة_شكرا', 'تم_استلام_خطتك', 'استلمت_خطتك',
    'plan_erhalten_danke', 'danke_plan_erhalten',
    'thanks_plan_received', 'received_the_plan',
    'got_the_plan', 'plan_got_it', 'استلمتها_شكرا',
    'وصلتني_شكرا', 'empfang_bestätigt_danke',
    // R23R57: الخطة وصلت يا مستر/plan ist angekommen/got
    // your plan thanks/استلمت الخطة يا مستر/plan in hand
    // thanks/habe den Plan erhalten showed not-sent.
    'الخطة_وصلت_يا_مستر', 'وصلت_يا_مستر_شكرا',
    'plan_ist_angekommen', 'der_plan_ist_da',
    'plan_angekommen_danke', 'got_your_plan_thanks',
    'your_plan_arrived', 'received_your_plan',
    'استلمت_الخطة_يا_مستر', 'الخطة_عندي_شكرا',
    'plan_in_hand_thanks', 'habe_den_plan_erhalten',
    // R23R58: الخطة وصلتني/شفت الخطة/I have the plan/
    // Plan liegt vor/الخطة بقت عندي showed not-sent.
    'الخطة_وصلتني', 'شفت_الخطة', 'رأيت_الخطة',
    'اطلعت_على_الخطة', 'الخطة_قدامي', 'i_have_the_plan',
    'plan_is_with_me', 'plan_liegt_vor', 'plan_gesehen',
    'habe_den_plan_gesehen', 'الخطة_بقت_عندي', 'تمام_الخطة_وصلت',
    // R23R59: الخطة عندي/شفتها/plan arrived/ich habe den
    // Plan/جاتني الخطة showed not-sent.
    'الخطة_عندي', 'الخطة_وصلت_عندي', 'شفتها', 'رأيتها', 'اطلعت_عليها', 'الخطة_موجودة_عندي', 'plan_arrived', 'plan_is_here', 'ich_habe_den_plan', 'تمام_وصلت', 'الخطة_جاتني', 'جاتني_الخطة',
    // R23R60: الخطة وصلتنا/استلمنا الخطة/plan is
    // received showed not-sent.
    'الخطة_وصلتنا', 'استلمنا_الخطة', 'plan_is_received',
    'plan_wurde_erhalten', 'تم_تسلم_الخطة', 'تسلمت_الخطة',
    // R23R61: الخطة في إيدي/eingegangen showed not-sent.
    'الخطة_في_إيدي', 'الخطة_بقت_في_إيدي', 'eingegangen',
    // R23R62: وصلت الخطة/عندي الخطة/eingetroffen not-sent.
    'وصلت_الخطة', 'عندي_الخطة', 'eingetroffen',
    // R23R63: bei mir/ist da/vorhanden/liegt vor not-sent.
    'bei_mir', 'ist_da', 'vorhanden', 'liegt_vor',
    // R23R64: bei uns/ist eingegangen/bekommen/liegt uns
    // vor/haben wir/وصلت/استلمنا showed not-sent.
    'bei_uns', 'ist_eingegangen', 'bekommen',
    'liegt_uns_vor', 'haben_wir', 'وصلت', 'استلمنا',
    // R23R65: وصلنا/جالنا/عندنا/موجودة عندنا not-sent.
    'وصلنا', 'جالنا', 'عندنا', 'موجودة_عندنا',
    // R23R66: جاءتنا/عندنا الخطة/الخطة عندنا/موجودة
    // لدينا/لدينا/received it/got it showed not-sent.
    'جاءتنا', 'عندنا_الخطة', 'الخطة_عندنا',
    'موجودة_لدينا', 'لدينا', 'received_it', 'got_it',
    // R23R67: وصلت عندنا/لينا/جت/جات لنا/عندنا
    // دلوقتي/معانا الخطة/الخطة معانا showed not-sent.
    'وصلت_عندنا', 'وصلت_لينا', 'جت_لنا', 'جات_لنا',
    'عندنا_دلوقتي', 'معانا_الخطة', 'الخطة_معانا',
    // R23R68: وصلت/وصل إلينا/jت/جات عندي/we/i received
    // it/plan bekommen showed not-sent.
    'وصلت_إلينا', 'وصل_إلينا', 'we_received_it',
    'جت_عندي', 'جات_عندي', 'i_received_it',
    'plan_bekommen',
    // R23R69: we got the plan/wir haben den Plan/haben
    // den Plan erhalten/الخطة بقت عندنا/وصلت/جت الخطة
    // عندي showed not-sent.
    'we_got_the_plan', 'wir_haben_den_plan',
    'haben_den_plan_erhalten', 'الخطة_بقت_عندنا',
    'وصلت_الخطة_عندي', 'جت_الخطة_عندي',
    // R23R70: الخطة معايا/plan bei mir showed not-sent.
    'الخطة_معايا', 'plan_bei_mir',
    // R23R71: plan bei uns/we have it showed not-sent.
    'plan_bei_uns', 'we_have_it',
    // R23R72: plan ist/liegt hier/the plan is here
    // showed not-sent.
    'plan_ist_hier', 'plan_liegt_hier',
    'the_plan_is_here',
    // R23R73: the plan is ready/plan is ready/الخطة
    // جاهزة/الخطة موجودة/plan ist fertig not-sent.
    'the_plan_is_ready', 'plan_is_ready',
    'الخطة_جاهزة', 'الخطة_موجودة', 'plan_ist_fertig',
    // R23R74: plan/the plan is finished, plan/der plan
    // ist bereit, الخطة انتهت/خلصت, plan completed/is
    // complete showed not-sent.
    'plan_is_finished', 'the_plan_is_finished',
    'plan_ist_bereit', 'der_plan_ist_bereit',
    'الخطة_انتهت', 'الخطة_خلصت', 'plan_completed',
    'plan_is_complete',
    // R23R75: plan/the plan is done, plan/der plan ist
    // erledigt, الخطة اكتملت/تمت, plan is completed/the
    // plan is complete, plan finished/ready, der plan
    // ist fertig showed not-sent.
    'plan_is_done', 'the_plan_is_done',
    'plan_ist_erledigt', 'der_plan_ist_erledigt',
    'الخطة_اكتملت', 'plan_is_completed',
    'the_plan_is_complete', 'الخطة_تمت', 'plan_finished',
    'plan_ready', 'der_plan_ist_fertig',
    // R23R76: انتهت/خلصت الخطة, تم الانتهاء من الخطة,
    // the plan completed showed not-sent.
    'انتهت_الخطة', 'خلصت_الخطة',
    'تم_الانتهاء_من_الخطة', 'the_plan_completed']
    .includes(t)) return 'confirmed';
  if (['issue', 'rejected', 'مرفوض', 'مشكلة', 'فيه_مشكلة', 'فيها_مشكلة',
    'يوجد_مشكلة', 'يحتاج_تعديل', 'به_ملاحظات', 'متأخر',
    'متأخرة', 'abgelehnt', 'تم_الرفض', 'يحتاج_مراجعة',
    // R23R35: غير مقبول/فيه ملاحظات/nicht akzeptiert showed
    // not-sent. (غير must not flip issue to confirmed.)
    'غير_مقبول', 'غير_مقبولة', 'فيه_ملاحظات', 'nicht_akzeptiert',
    // R23R36: يحتاج تعديلات/به أخطاء/fehlerhaft showed not-sent.
    'يحتاج_تعديلات', 'به_أخطاء', 'fehlerhaft',
    // R23R37: يحتاج تصحيح/mit Anmerkungen showed not-sent.
    'يحتاج_تصحيح', 'mit_anmerkungen',
    // R23R38: فيه أخطاء/mit Fehlern/يرجى التعديل showed not-sent.
    'فيه_أخطاء', 'mit_fehlern', 'zur_überarbeitung',
    'يرجى_التعديل',
    // R23R38b: يحتاج إعادة/مطلوب تعديل/Korrektur nötig too.
    'يحتاج_إعادة', 'لازم_يتعدل', 'مطلوب_تعديل',
    'bitte_korrigieren', 'korrektur_nötig',
    // R23R39: مطلوب مراجعة/bitte überprüfen/Fehler gefunden/
    // وجدت أخطاء/غير مكتمل/unvollständig showed not-sent.
    'مطلوب_مراجعة', 'يرجى_المراجعة', 'bitte_überprüfen',
    'muss_korrigiert_werden', 'fehler_gefunden',
    'وجدت_أخطاء', 'غير_مكتمل', 'ناقص', 'unvollständig',
    'fehlt_etwas',
    // R23R40: فيها أخطاء كتير/محتاجة تعديل/bitte nachbessern/
    // ناقصة بيانات showed not-sent.
    'فيها_أخطاء_كتير', 'محتاجة_تعديل', 'محتاج_تعديل',
    'bitte_nachbessern', 'nachbesserung_nötig',
    'unvollständig_ausgefüllt', 'ناقصة_بيانات', 'فيه_نقص',
    // R23R41: فيها ملاحظات/عليها ملاحظات/محتاجة تصحيح/فيها
    // غلطات showed not-sent.
    'فيها_ملاحظات', 'عليها_ملاحظات', 'محتاجة_تصحيح',
    'فيها_غلطات',
    // R23R42: فيها أخطاء/رجعت بالتعديلات/zurückgewiesen/
    // مرفوضة showed not-sent.
    'فيها_أخطاء', 'رجعت_بالتعديلات', 'zurückgewiesen',
    'مرفوضة',
    // R23R43: رجعت للتصحيح/zur Korrektur zurück/beanstandet/
    // مرفوضة نهائيا showed not-sent.
    'رجعت_للتصحيح', 'zur_korrektur_zurück', 'beanstandet',
    'مرفوضة_نهائيا',
    // R23R44: طلب تعديلات عليها/تحتاج تعديلات/mit
    // Änderungswünschen zurück showed not-sent.
    'طلب_تعديلات_عليها', 'تحتاج_تعديلات',
    'mit_änderungswünschen_zurück',
    // R23R45: طلب تصحيحها/mit Anmerkungen zurück/
    // korrekturbedürftig showed not-sent.
    'طلب_تصحيحها', 'mit_anmerkungen_zurück',
    'korrekturbedürftig',
    // R23R46: تحتاج تعديل/mit Auflagen zurück/
    // nachbesserungsbedürftig/überarbeitungsbedürftig
    // showed not-sent.
    'تحتاج_تعديل', 'mit_auflagen_zurück',
    'nachbesserungsbedürftig', 'überarbeitungsbedürftig',
    // R23R47: رجعت للتعديل/needs changes/returned for
    // revision showed not-sent.
    'رجعت_للتعديل', 'needs_changes', 'changes_requested', 'returned_for_revision', 'zur_überarbeitung_zurück',
    // R23R48: überarbeiten/needs revision/رجعها المشرف/
    // ملاحظات المشرف showed not-sent.
    'überarbeiten', 'needs_revision', 'رجعها_المشرف',
    'ملاحظات_المشرف',
    // R23R49: طلب تعديل/needs correction/bitte ändern not-sent.
    'طلب_تعديل', 'طلبت_تعديلات', 'المشرف_طلب_تعديل',
    'needs_correction', 'correction_needed', 'bitte_ändern',
    'änderung_nötig', 'رجعها_بتعديلات', 'عليها_تعديلات',
    // R23R50: returned with comments showed not-sent.
    'returned_with_comments',
    // R23R51: رجعت بتعديلات showed not-sent.
    'رجعت_بتعديلات',
    // R23R52: رجعت بملاحظات/returned with corrections
    // showed not-sent.
    'رجعت_بملاحظات', 'فيها_تعديلات',
    'returned_with_corrections', 'sent_back_for_corrections',
    // R23R53: طلب تعديلات showed not-sent.
    'طلب_تعديلات',
    // R23R54: Änderungen angefordert/revision requested
    // showed not-sent.
    'änderungen_angefordert', 'revision_requested',
    // R23R55: changes needed/überarbeitung nötig/في
    // ملاحظات على الخطة/please revise showed not-sent.
    'changes_needed', 'überarbeitung_nötig',
    'korrektur_angefordert', 'في_ملاحظات_على_الخطة',
    'notes_on_the_plan', 'anmerkungen_zum_plan',
    'عايز_تعديلات', 'bitte_überarbeiten', 'please_revise',
    // R23R56: needs revision please/bitte korrigieren Sie/
    // في تعديلات مطلوبة/مطلوب تعديلات/Korrekturen nötig/
    // Änderungen nötig/please make changes/يرجى إجراء
    // التعديلات/عليها تعديلات مطلوبة showed not-sent.
    'needs_revision_please', 'bitte_korrigieren_sie',
    'في_تعديلات_مطلوبة', 'مطلوب_تعديلات',
    'korrekturen_nötig', 'änderungen_nötig',
    'please_make_changes', 'يرجى_إجراء_التعديلات',
    'عليها_تعديلات_مطلوبة',
    // R23R57: الخطة محتاجة تعديل/محتاجة شغل تاني/plan
    // braucht Korrektur/bitte überarbeiten Sie den Plan/
    // plan needs work/needs another look please/راجع
    // الخطة تاني/comments on the plan showed not-sent.
    'الخطة_محتاجة_تعديل', 'محتاجة_شغل_تاني',
    'plan_braucht_korrektur',
    'bitte_überarbeiten_sie_den_plan', 'plan_needs_work',
    'needs_another_look_please', 'راجع_الخطة_تاني',
    'comments_on_the_plan',
    // R23R58: الخطة ناقصة/فيها أخطاء/plan has errors/
    // Plan fehlerhaft/صحح الخطة/الخطة غلط showed not-sent.
    'الخطة_ناقصة', 'ناقصها_حاجة', 'فيها_أخطاء',
    'محتاجة_تصحيح', 'plan_has_errors', 'plan_is_incomplete',
    'incomplete_plan', 'plan_fehlerhaft', 'plan_unvollständig',
    'صحح_الخطة', 'عدل_الخطة', 'الخطة_غلط',
    'wrong_plan',
    // R23R59: الخطة غلطانة/في غلط في الخطة/plan needs
    // fixing/plan korrigieren/مش كاملة showed not-sent.
    'الخطة_غلطانة', 'في_غلط_في_الخطة', 'في_خطأ_في_الخطة', 'الخطة_فيها_غلط', 'عايزة_تصحيح', 'عايزة_تعديل', 'plan_needs_fixing', 'plan_needs_correction', 'fix_the_plan', 'correct_the_plan', 'plan_korrigieren', 'plan_ändern', 'plan_überarbeiten', 'الخطة_مش_كاملة', 'مش_كاملة', 'غير_مكتملة', 'الخطة_غير_مكتملة',
    // R23R60: الخطة محتاجة مراجعة/plan incomplete/الخطة
    // فيها أخطاء showed not-sent.
    'الخطة_محتاجة_مراجعة', 'plan_incomplete',
    'الخطة_فيها_أخطاء', 'محتاجة_مراجعة',
    'plan_needs_review', 'الخطة_عايزة_مراجعة',
    // R23R61: فيها نقص/Fehler im Plan/plan needs changes
    // showed not-sent.
    'فيها_نقص', 'الخطة_فيها_نقص', 'fehler_im_plan',
    'plan_needs_changes', 'الخطة_محتاجة_تغيير',
    // R23R62: ناقصة/incomplete/الخطة فيها ملاحظات not-sent.
    'ناقصة', 'incomplete', 'الخطة_فيها_ملاحظات',
    // R23R63: has errors showed not-sent.
    'has_errors',
    // R23R64: has mistakes/full of errors/بها أخطاء/فيه
    // غلطات showed not-sent.
    'has_mistakes', 'full_of_errors', 'بها_أخطاء',
    'فيه_غلطات',
    // R23R65: voller Fehler/contains errors/فيها/بها
    // أغلاط/غلطات كتير showed not-sent.
    'voller_fehler', 'contains_errors', 'فيها_أغلاط',
    'بها_أغلاط', 'غلطات_كتير',
    // R23R66: أخطاء كثيرة/غلطات كثيرة/many/lots of
    // errors/fehler drin/contains/full of mistakes
    // showed not-sent.
    'أخطاء_كثيرة', 'غلطات_كثيرة', 'many_errors',
    'lots_of_errors', 'fehler_drin', 'contains_mistakes',
    'full_of_mistakes',
    // R23R67: أخطاء/غلطات/errors/mistakes/fehler/viele
    // Fehler/lots/many mistakes/فيها غلط/فيه خطأ/غلطة/
    // error/mistake in plan showed not-sent.
    'أخطاء', 'غلطات', 'errors', 'mistakes', 'fehler',
    'viele_fehler', 'lots_of_mistakes', 'many_mistakes',
    'فيها_غلط', 'فيه_خطأ', 'خطأ_واحد', 'غلطة',
    'fehler_drin_sind', 'error_in_plan', 'mistake_in_plan',
    // R23R68: تحتاج تصحيح/يوجد خطأ/توجد أخطاء/needs
    // fixing showed not-sent.
    'تحتاج_تصحيح', 'يوجد_خطأ', 'توجد_أخطاء',
    'needs_fixing',
    // R23R69: توجد/يوجد مشاكل/has a problem/في مشكلة/
    // مشكلة في الخطة/problem in plan/plan has
    // problems showed not-sent.
    'توجد_مشاكل', 'has_a_problem', 'في_مشكلة',
    'مشكلة_في_الخطة', 'problem_in_plan',
    'plan_has_problems', 'يوجد_مشاكل',
    // R23R70: فيها مشاكل/الخطة فيها مشكلة/errors in
    // plan/plan contains errors showed not-sent.
    'فيها_مشاكل', 'الخطة_فيها_مشكلة', 'errors_in_plan',
    'plan_contains_errors',
    // R23R71: plan has mistakes/mistakes in plan/في
    // الخطة أخطاء/fehlerhafte Planung showed not-sent.
    'plan_has_mistakes', 'mistakes_in_plan',
    'في_الخطة_أخطاء', 'fehlerhafte_planung',
    // R23R72: plan ist fehlerhaft showed not-sent.
    'plan_ist_fehlerhaft',
    // R23R73: plan ist falsch/unvollständig not-sent.
    'plan_ist_falsch', 'plan_ist_unvollständig',
    // R23R74: plan is wrong/enthält fehler not-sent.
    'plan_is_wrong', 'plan_enthält_fehler',
    // R23R75: plan is incorrect/has an error, der plan
    // enthält fehler, plan contains an error, في أخطاء
    // في الخطة showed not-sent.
    'plan_is_incorrect', 'plan_has_an_error',
    'der_plan_enthält_fehler', 'plan_contains_an_error',
    'في_أخطاء_في_الخطة',
    // R23R76: the plan has errors, plan has error,
    // der plan/plan hat fehler, في أخطاء بالخطة,
    // الخطة بها أخطاء showed not-sent.
    'the_plan_has_errors', 'plan_has_error',
    'der_plan_hat_fehler', 'plan_hat_fehler',
    'في_أخطاء_بالخطة', 'الخطة_بها_أخطاء',
    // R23R77: the plan has an error, الخطة بها خطأ,
    // der plan hat einen fehler showed not-sent.
    'the_plan_has_an_error', 'الخطة_بها_خطأ',
    'der_plan_hat_einen_fehler',
    // R23R78: the plan contains error(s), الخطة
    // تحتوي على خطأ/أخطاء, der plan enthält einen
    // fehler showed not-sent.
    'the_plan_contains_errors',
    'the_plan_contains_an_error',
    'الخطة_تحتوي_على_أخطاء', 'الخطة_تحتوي_على_خطأ',
    'der_plan_enthält_einen_fehler',
    // R23R79: the/plan contains error/a mistake/
    // mistakes, الخطة فيها غلطة/غلطات/خطأ not-sent.
    'the_plan_contains_error',
    'the_plan_contains_a_mistake',
    'the_plan_contains_mistakes', 'plan_contains_error',
    'plan_contains_a_mistake', 'plan_contains_mistakes',
    'الخطة_فيها_غلطة', 'الخطة_فيها_غلطات',
    'الخطة_فيها_خطأ',
    // R23R80: the plan has a mistake/mistakes/error,
    // plan has a mistake not-sent.
    'the_plan_has_a_mistake', 'the_plan_has_mistakes',
    'the_plan_has_error', 'plan_has_a_mistake']
    .includes(t)) return 'issue';
  if (['sent', 'delivered', 'submitted', 'تم_الإرسال', 'مرسل',
    'بانتظار_التأكيد', 'قيد_المراجعة', 'أرسل', 'أرسلت',
    'تم_إرسالها', 'gesendet', 'versendet', 'abgesendet',
    // R23R34: قيد التنفيذ / in Bearbeitung showed not-sent live.
    'eingereicht', 'übermittelt', 'uebermittelt', 'قيد_التنفيذ',
    // R23R35: تم رفعه/مرفوع/hochgeladen showed not-sent.
    'in_bearbeitung', 'تم_رفعه', 'تم_رفعها', 'مرفوع', 'مرفوعة',
    'hochgeladen',
    // R23R37: تم إرساله/أرسلته/abgeschickt/تحت المراجعة/
    // in Prüfung showed not-sent live (resend risk).
    'تم_إرساله', 'أرسلته', 'abgeschickt', 'تحت_المراجعة',
    'in_prüfung', 'in_pruefung',
    // R23R38: بعته/بعتها/verschickt/قيد الإرسال showed not-sent.
    'تم_إرسالها_إليه', 'أرسلتها', 'بعته', 'بعتها', 'verschickt',
    'abgesandt', 'قيد_الإرسال', 'جاري_المراجعة',
    'wird_geprüft',
    // R23R38b: بعتناه/أرسلناه/قيد التدقيق/eingesandt showed
    // not-sent (resend risk).
    'بعتناه', 'أرسلناه', 'تم_إرسالها_للمراجعة', 'قيد_التدقيق',
    'eingesandt',
    // R23R39: أرسلناها/بعتها للمراجعة/وصلته/geschickt/
    // zugesandt/weitergeleitet/تم تحويله/قيد الاعتماد showed
    // not-sent (resend risk).
    'أرسلناها', 'بعتها_للمراجعة', 'أرسلته_للمراجعة',
    'وصلته', 'وصلها', 'geschickt', 'zugesandt',
    'weitergeleitet', 'تم_تحويله', 'حولته', 'قيد_الاعتماد',
    'بانتظار_الاعتماد', 'wartet_auf_genehmigung',
    // R23R40: أرسلناها للمراجعة/بعتناها/geschickt worden/
    // قيد الموافقة/vorgelegt showed not-sent (resend risk).
    'أرسلناها_للمراجعة', 'بعتناها', 'أرسلتها_للمراجعة',
    'وصلتهم', 'geschickt_worden', 'abgeschickt_worden',
    'weitergeleitet_worden', 'تم_إرسالها_للمراجعة',
    'قيد_الموافقة', 'بانتظار_الموافقة',
    'wartet_auf_freigabe', 'zur_genehmigung', 'vorgelegt',
    // R23R41: وديتها للمراجعة/سلمتها/abgegeben/zur Prüfung
    // geschickt/في انتظار الاعتماد showed not-sent (resend
    // risk).
    'وديتها_للمراجعة', 'سلمتها', 'abgegeben',
    'zur_prüfung_geschickt', 'في_انتظار_الاعتماد',
    // R23R42: قيد المراجعة النهائية showed not-sent (resend).
    'قيد_المراجعة_النهائية',
    // R23R43: قيد المراجعة الأخيرة/بانتظار المراجعة النهائية/
    // zur Endprüfung geschickt/in der Endprüfung/أرسلتها
    // للاعتماد showed not-sent (resend).
    'قيد_المراجعة_الأخيرة', 'بانتظار_المراجعة_النهائية',
    'zur_endprüfung_geschickt', 'in_der_endprüfung',
    'أرسلتها_للاعتماد',
    // R23R44: بانتظار توقيع المشرف/عند المشرف للتوقيع/beim
    // Supervisor zur Unterschrift/wartet auf Unterschrift
    // showed not-sent (resend).
    'بانتظار_توقيع_المشرف', 'عند_المشرف_للتوقيع',
    'beim_supervisor_zur_unterschrift',
    'wartet_auf_unterschrift',
    // R23R45: بانتظار اعتماد المشرف/عند الإدارة للاعتماد/zur
    // Genehmigung vorgelegt showed not-sent (resend).
    'بانتظار_اعتماد_المشرف', 'عند_الإدارة_للاعتماد',
    'zur_genehmigung_vorgelegt',
    // R23R46: بانتظار المراجعة/zur Prüfung eingereicht/
    // eingereicht und wartet/وصلت للإدارة/عند المشرف
    // showed not-sent (resend).
    'بانتظار_المراجعة', 'zur_prüfung_eingereicht',
    'eingereicht_und_wartet', 'وصلت_للإدارة', 'عند_المشرف',
    // R23R47: في انتظار المراجعة/بانتظار الرد/wartet auf
    // Antwort/عند الإدارة/awaiting review showed not-sent.
    'في_انتظار_المراجعة', 'بانتظار_الرد', 'منتظرة_الرد', 'في_انتظار_الرد', 'wartet_auf_antwort', 'wartet_auf_rückmeldung', 'rückmeldung_ausstehend', 'antwort_ausstehend', 'عند_الإدارة', 'وصلت_للمشرف', 'سلمتها_للمشرف', 'awaiting_review', 'awaiting_feedback', 'pending_review',
    // R23R48: بعتها للمشرف/submitted for review/sent for
    // approval/تم التسليم showed not-sent (resend risk).
    'بعتها_للمشرف', 'submitted_for_review',
    'sent_for_approval', 'تم_التسليم',
    // R23R49: أرسلتها للمشرف/sent to supervisor not-sent.
    'أرسلتها_للمشرف', 'بعتها_للإدارة', 'تم_إرسالها_للمشرف',
    'sent_to_supervisor', 'forwarded_to_supervisor',
    'an_den_supervisor_geschickt', 'dem_supervisor_geschickt',
    'eingereicht_beim_supervisor', 'رفعتها_للمشرف',
    'سلمتها_للإدارة', 'وديتها_للمشرف',
    // R23R50: أرسلت الخطة/تم الرفع/uploaded/submitted the
    // plan showed not-sent (resend risk).
    'أرسلت_الخطة', 'تم_الرفع', 'uploaded', 'بعت_الخطة',
    'رفعت_الخطة', 'submitted_the_plan', 'plan_submitted',
    // R23R51: تم إرسال الخطة/رفعتها/plan uploaded/سلمت
    // الخطة/مرسلة/أرسلت الخطة للمشرف/اتبعتت/اترفعت showed
    // not-sent (resend risk).
    'تم_إرسال_الخطة', 'رفعتها', 'plan_uploaded',
    'سلمت_الخطة', 'خطة_مرسلة', 'مرسلة',
    'أرسلت_الخطة_للمشرف', 'بعت_الخطة_للمشرف',
    'الخطة_اتبعتت', 'اتبعتت', 'اترفعت',
    // R23R52: الخطة اتبعتت للمشرف/بعتها خلاص/plan sent/تم
    // رفع الخطة showed not-sent (resend risk).
    'الخطة_اتبعتت_للمشرف', 'بعتها_خلاص', 'أرسلتها_خلاص',
    'plan_sent', 'sent_the_plan', 'الخطة_مرسلة_للمشرف',
    'تم_رفع_الخطة', 'الخطة_اترفعت', 'plan_hochgeladen',
    // R23R53: الخطة وصلت للمشرف/plan eingereicht showed
    // not-sent (resend risk).
    'الخطة_وصلت_للمشرف', 'plan_eingereicht',
    // R23R54: plan gesendet showed not-sent (resend risk).
    'plan_gesendet',
    // R23R55: plan abgeschickt/versendet/verschickt/
    // submitted plan/habe den Plan gesendet/plan is sent
    // showed not-sent (resend risk).
    'plan_abgeschickt', 'plan_versendet', 'submitted_plan',
    'plan_verschickt', 'habe_den_plan_gesendet',
    'plan_is_sent',
    // R23R56: plan übermittelt/the plan is sent/plan has
    // been sent/sent you the plan/أرسلت لك الخطة/بعتلك
    // الخطة/habe den Plan abgeschickt/plan wurde
    // gesendet/الخطة أرسلت/تم إرسال خطتي showed not-sent.
    'plan_übermittelt', 'the_plan_is_sent',
    'plan_has_been_sent', 'sent_you_the_plan',
    'أرسلت_لك_الخطة', 'بعتلك_الخطة',
    'habe_den_plan_abgeschickt', 'plan_wurde_gesendet',
    'الخطة_أرسلت', 'تم_إرسال_خطتي',
    // R23R57: الخطة اتبعتت خلاص/بعت الخطة خلاص/die
    // Planung ist raus/sent the plan over/plan
    // dispatched/أرسلت الخطة لحضرتك/تم إرسال الخطة
    // للمشرف/plan submitted already showed not-sent.
    'الخطة_اتبعتت_خلاص', 'بعت_الخطة_خلاص',
    'die_planung_ist_raus', 'sent_the_plan_over',
    'plan_dispatched', 'أرسلت_الخطة_لحضرتك',
    'تم_إرسال_الخطة_للمشرف', 'plan_submitted_already',
    // R23R58: الخطة اتبعتت لحضرتك/plan sent to you/I sent
    // the plan/Plan geschickt/uploaded the plan not-sent.
    'الخطة_اتبعتت_لحضرتك', 'plan_sent_to_you', 'i_sent_the_plan',
    'plan_geschickt', 'habe_den_plan_geschickt', 'uploaded_the_plan',
    // R23R59: ارسلت الخطة/اتبعتت الخطة/plan forwarded/
    // plan weitergeleitet showed not-sent.
    'ارسلت_الخطة', 'اتبعتت_الخطة', 'uploaded_plan', 'sent_plan', 'plan_forwarded', 'forwarded_the_plan', 'plan_weitergeleitet', 'تم_ارسال_الخطة',
    // R23R60: بعثت الخطة/أرفقت الخطة/plan attached
    // showed not-sent.
    'بعثت_الخطة', 'أرفقت_الخطة', 'plan_attached',
    'attached_the_plan', 'تم_إرفاق_الخطة', 'بعثتها',
    // R23R61: ارسلتها (no hamza) showed not-sent.
    'ارسلتها',
    // R23R62: تم تسليم الخطة showed not-sent.
    'تم_تسليم_الخطة',
    // R23R63: الإرسال تم/weggeschickt/rausgeschickt not-sent.
    'الإرسال_تم', 'weggeschickt', 'rausgeschickt',
    // R23R64: ارسلناها/أرسلناها/بعتناها showed not-sent.
    'ارسلناها', 'أرسلناها', 'بعتناها',
    // R23R65: تم الارسال showed not-sent.
    'تم_الارسال',
    // R23R66: تم ارسالها/أرسلنا/ارسلنا/بعثنا/sent it
    // showed not-sent.
    'تم_ارسالها', 'أرسلنا', 'ارسلنا', 'بعثنا',
    'sent_it',
    // R23R67: أرسل/ارسل الخطة showed not-sent.
    'أرسل_الخطة', 'ارسل_الخطة',
    // R23R68: الخطة أُرسلت/أرسلنا/ارسلنا/بعتنا الخطة/
    // تم بعث الخطة/we sent the plan/plan wurde
    // verschickt showed not-sent.
    'الخطة_أُرسلت', 'أرسلنا_الخطة', 'ارسلنا_الخطة',
    'بعتنا_الخطة', 'تم_بعث_الخطة', 'we_sent_the_plan',
    'plan_wurde_verschickt',
    // R23R69: we submitted the plan/wir haben den Plan
    // gesendet/haben den Plan gesendet/أرسلنا الخطة
    // للمشرف/plan wurde eingereicht showed not-sent.
    'we_submitted_the_plan', 'wir_haben_den_plan_gesendet',
    'haben_den_plan_gesendet', 'أرسلنا_الخطة_للمشرف',
    'plan_wurde_eingereicht',
    // R23R70: submitted it showed not-sent.
    'submitted_it',
    // R23R71: plan abgesendet showed not-sent.
    'plan_abgesendet',
    // R23R72: تم تقديم الخطة showed not-sent.
    'تم_تقديم_الخطة',
    // R23R73: plan was sent showed not-sent.
    'plan_was_sent',
    // R23R74: der plan wurde geschickt not-sent.
    'der_plan_wurde_geschickt',
    // R23R75: plan wurde geschickt, the plan was sent,
    // der plan wurde gesendet showed not-sent.
    'plan_wurde_geschickt', 'the_plan_was_sent',
    'der_plan_wurde_gesendet']
    .includes(t)) return 'sent';
  return 'not_sent';
}

export function isWeeklyPlanSent(plan: any): boolean {
  const s = normalizeWeeklyPlanStatus(plan?.status);
  return s === 'sent' || s === 'confirmed';
}

// R23R31: absenceStatus/absenceScope reached HodHub raw —
// UNEXCUSED/بدون عذر/unentschuldigt showed excused and a
// LESSON_BASED/حصص absence showed full-day.
export function normalizeAbsenceStatus(
  v: unknown
): 'excused' | 'unexcused' | undefined {
  const t = norm(v);
  if (!t) return undefined;
  // R23R38b: إجازة بدون راتب (unpaid leave) read unexcused via
  // the بدون substring below; annual/special/parental leave,
  // حج/عمرة/زواج and Urlaub forms lost the excused mark.
  if (['إجازة_بدون_راتب', 'اجازة_بدون_راتب', 'إجازة_اعتيادية',
    'إجازة_سنوية', 'urlaub', 'erholungsurlaub', 'sonderurlaub',
    'elternzeit', 'حج', 'عمرة', 'زواج', 'hochzeit',
    // R23R39: إجازة اضطرارية/وضع/رضاعة/Krankschreibung/
    // Arbeitsunfähigkeit/مأمورية/تدريب/Fortbildung/جنازة/
    // عملية جراحية lost the excused mark.
    'إجازة_اضطرارية', 'اجازة_اضطرارية', 'إجازة_وضع',
    'إجازة_رضاعة', 'krankschreibung', 'arbeitsunfähigkeit',
    'dienstlich_abwesend', 'مأمورية', 'تدريب', 'fortbildung',
    'امتحانات', 'begräbnis', 'جنازة', 'عملية_جراحية',
    'operation',
    // R23R40: إجازة حج/عمرة/زواج/وفاة/بدون مرتب, مرافقة
    // مريض, حضور مؤتمر/دورة تدريبية/Konferenz/Schulung lost
    // the excused mark (بدون مرتب read unexcused via بدون).
    'إجازة_حج', 'اجازة_حج', 'إجازة_عمرة', 'إجازة_زواج',
    'إجازة_وفاة', 'إجازة_بدون_مرتب', 'اجازة_بدون_مرتب',
    'مرافقة_مريض', 'إجازة_مرافقة', 'حضور_مؤتمر',
    'konferenz', 'دورة_تدريبية', 'schulung',
    'اجتماع_خارجي', 'auswärtiger_termin',
    // R23R41: إجازة عيد/Feiertag/إجازة امتحانات/
    // Prüfungsurlaub lost the excused mark.
    'إجازة_عيد', 'feiertag', 'إجازة_امتحانات',
    'prüfungsurlaub',
    // R23R42: تعبان/عيان/Krankmeldung lost the excused mark.
    'تعبان', 'عيان', 'krankmeldung',
    // R23R43: مريض/مرضية/إجازة مرض/عنده ظرف/
    // Familienangelegenheit lost the excused mark.
    'مريض', 'مرضية', 'إجازة_مرض', 'عنده_ظرف',
    'familienangelegenheit',
    // R23R44: وفاة في العيلة/عنده امتحان/Trauerfall in der
    // Familie lost the excused mark.
    'وفاة_في_العيلة', 'عنده_امتحان',
    'trauerfall_in_der_familie',
    // R23R45: عنده ظرف عائلي/عنده عملية/Todesfall lost the
    // excused mark.
    'عنده_ظرف_عائلي', 'عنده_عملية', 'todesfall',
    // R23R46: وفاة في العائلة/Todesfall in der Familie/مرض
    // مفاجئ/حادث lost the excused mark.
    'وفاة_في_العائلة', 'todesfall_in_der_familie',
    'مرض_مفاجئ', 'حادث',
    // R23R47: عنده جنازة/Beerdigung/ظرف طارئ/Notfall/في
    // المستشفى/Krankenhaus lost the excused mark.
    'عنده_جنازة', 'beerdigung', 'عنده_ظرف_قهري', 'ظرف_طارئ',
    'حالة_طارئة', 'notfall', 'في_المستشفى',
    'محجوز_في_المستشفى', 'krankenhaus',
    // R23R48: عنده عزاء/sick leave/Familiennotfall/
    // bereavement/funeral leave lost the excused mark.
    'عنده_عزاء', 'sick_leave', 'familiennotfall',
    'bereavement', 'funeral_leave',
    // R23R49: عنده وفاة/إجازة حداد/Trauerurlaub/compassionate
    // leave/medical leave/إجازة طبية lost the excused mark.
    'عنده_وفاة', 'حالة_وفاة_في_الأسرة', 'إجازة_حداد',
    'trauerurlaub', 'compassionate_leave', 'family_emergency',
    'ظرف_عائلي_طارئ', 'medical_leave', 'إجازة_طبية',
    'hospital_leave', 'إجازة_مستشفى',
    // R23R50: parental/maternity/paternity/childcare leave,
    // إجازة أبوة/ابنه عيان/إجازة جنازة/إجازة رعاية طفل lost
    // the excused mark.
    'parental_leave', 'maternity_leave', 'paternity_leave',
    'childcare_leave', 'إجازة_أبوة', 'ابنه_عيان',
    'إجازة_جنازة', 'إجازة_رعاية_طفل',
    // R23R51: sick child/طفل مريض/bereavement leave/ظرف
    // عائلي/ابنها مريض lost the excused mark.
    'sick_child', 'طفل_مريض', 'bereavement_leave',
    'ظرف_عائلي', 'ابنها_مريض', 'بنتها_عيانة',
    // R23R52: childcare emergency/أمر عائلي/وفاة الجدة/
    // medical appointment/موعد طبي/Arzttermin/بنته مريضة
    // lost the excused mark.
    'childcare_emergency', 'family_matter', 'أمر_عائلي',
    'شأن_عائلي', 'وفاة_الجدة', 'وفاة_الجد',
    'إجازة_وفاة_قريب', 'medical_appointment', 'موعد_طبي',
    'عنده_موعد_عند_الدكتور', 'arzttermin',
    'doctor_appointment', 'dental_appointment', 'موعد_أسنان',
    'بنته_مريضة', 'ابنه_مريض',
    // R23R53: krankgeschrieben/وفاة الوالد/emergency leave/
    // إجازة طارئة/valid excuse lost the excused mark.
    'krankgeschrieben', 'وفاة_الوالد', 'emergency_leave',
    'إجازة_طارئة', 'valid_excuse',
    // R23R54: sick/doctor note/medical certificate/شهادة
    // طبية/تقرير طبي/وفاة الأم/وفاة الأب/funeral/عزاء/ظرف
    // قهري/force majeure/höhere Gewalt/family death lost
    // the excused mark.
    'sick_note', 'doctor_note', 'medical_certificate',
    'شهادة_طبية', 'تقرير_طبي', 'وفاة_الأم', 'وفاة_الأب',
    'funeral', 'عزاء', 'ظرف_قهري', 'force_majeure',
    'höhere_gewalt', 'family_death',
    // R23R55: شهادة وفاة/death in family/emergency/مرض
    // الأم/hospital visit/court summons/وفاة العم/uncle
    // died/surgery/car accident lost the excused mark.
    'شهادة_وفاة', 'death_in_family', 'emergency',
    'مرض_الأم', 'مرض_الأب', 'hospital_visit',
    'زيارة_مستشفى', 'court_summons', 'استدعاء_محكمة',
    'gerichtstermin', 'grandmother_died', 'وفاة_العم',
    'وفاة_الخال', 'وفاة_العمة', 'وفاة_الخالة', 'uncle_died',
    'aunt_died', 'مرض_الزوجة', 'مرض_الزوج', 'wife_sick',
    'husband_sick', 'surgery', 'حادث_سيارة', 'car_accident',
    'autounfall', 'إجازة_حداد_عائلي',
    // R23R56: grandfather/father/mother died/وفاة زوجته/
    // son/daughter sick/ابنه في المستشفى/dental/eye
    // surgery/عملية في العين/broken arm/كسر في الذراع/
    // إصابة عمل/work injury/Arbeitsunfall/traffic
    // accident/حادث مرور/Verkehrsunfall/police summons/
    // استدعاء شرطة/military summons/استدعاء جيش lost mark.
    'grandfather_died', 'father_died', 'mother_died',
    'وفاة_زوجته', 'وفاة_زوجها', 'son_sick', 'daughter_sick',
    'ابنه_في_المستشفى', 'بنته_في_المستشفى',
    'dental_surgery', 'eye_surgery', 'عملية_في_العين',
    'broken_arm', 'كسر_في_الذراع', 'fracture',
    'إصابة_عمل', 'work_injury', 'arbeitsunfall',
    'traffic_accident', 'حادث_مرور', 'verkehrsunfall',
    'police_summons', 'استدعاء_شرطة', 'military_summons',
    'استدعاء_جيش',
    // R23R57: جدته توفيت/عمه توفي/خالته توفيت/cousin
    // died/ابن عمه توفي/حادث عربية/car crash/surgery
    // scheduled/موعد عملية/hospital appointment/موعد
    // مستشفى/محكمة/court hearing/جلسة محكمة/امتحان
    // جامعة/university exam lost the excused mark.
    'جدته_توفيت', 'عمه_توفي', 'خالته_توفيت', 'cousin_died',
    'ابن_عمه_توفي', 'حادث_عربية', 'car_crash',
    'surgery_scheduled', 'موعد_عملية',
    'hospital_appointment', 'موعد_مستشفى', 'محكمة',
    'court_hearing', 'جلسة_محكمة', 'امتحان_جامعة',
    'university_exam',
    // R23R58: والده توفي/أبوه مات/Vater verstorben/دخل
    // المستشفى/in hospital/im Krankenhaus/sick/Notfall in
    // der Familie lost the excused mark.
    'والده_توفي', 'والدته_توفيت', 'أبوه_مات',
    'أمه_ماتت', 'جده_توفي', 'vater_verstorben',
    'mutter_verstorben', 'دخل_المستشفى', 'in_hospital',
    'im_krankenhaus', 'sick', 'notfall_in_der_familie',
    // R23R59: والده مات/his father died/Vater gestorben/
    // hospitalized/في عزاء lost the excused mark.
    'والده_مات', 'والدته_ماتت', 'أبوه_توفي', 'أمه_توفيت', 'جده_مات', 'جدته_ماتت', 'أخوه_توفي', 'أخته_توفيت', 'زوجته_توفيت', 'زوجها_توفي', 'ابنه_توفي', 'بنته_توفيت', 'his_father_died', 'her_mother_died', 'vater_gestorben', 'mutter_gestorben', 'großvater_gestorben', 'großmutter_gestorben', 'دخلت_المستشفى', 'بالمستشفى', 'hospitalized', 'hospitalised', 'admitted_to_hospital', 'ins_krankenhaus', 'erkrankt', 'notfall_zu_hause', 'في_عزاء',
    // R23R60: في جنازة/accident/unfall lost the excused
    // mark.
    'في_جنازة', 'حضور_جنازة', 'accident', 'unfall',
    'حادث_طريق', 'road_accident', 'عزاء_قريب',
    // R23R61: عملية/illness/hospital lost excused mark.
    'عملية', 'في_عملية', 'illness', 'hospital',
    'krankenhausaufenthalt',
    // R23R62: كشف طبي/تحاليل/أشعة/رنين/جبس/كسر/إصابة/
    // تسمم/حساسية/ربو lost excused mark.
    'كشف_طبي', 'عنده_كشف', 'كشف_عند_الدكتور', 'تحاليل',
    'أشعة', 'رنين', 'جبس', 'كسر', 'إصابة', 'تسمم',
    'حساسية', 'ربو',
    // R23R63: سخونية/حمى/برد/إنفلونزا/كورونا/صداع/مغص/
    // إسهال/قيء/ترجيع/دوخة/إغماء/جراحة/مستشفى/طوارئ/
    // زفاف/خطوبة/سفر/ظروف خاصة/fieber/erkältung/grippe/
    // kopfschmerzen/reise/ill/fever/flu/headache/wedding/
    // travel lost excused mark.
    'سخونية', 'حمى', 'برد', 'إنفلونزا', 'كورونا', 'صداع',
    'مغص', 'إسهال', 'قيء', 'ترجيع', 'دوخة', 'إغماء',
    'جراحة', 'مستشفى', 'طوارئ', 'زفاف', 'خطوبة', 'سفر',
    'ظروف_خاصة', 'fieber', 'erkältung', 'grippe',
    'kopfschmerzen', 'reise', 'ill', 'fever', 'flu',
    'headache', 'wedding', 'travel',
    // R23R64: وجع بطن/ألم أسنان/ضرس/التواء/ولادة/جلسة
    // محكمة/امتحان/zahnschmerzen/bauchschmerzen/
    // rückenschmerzen/gericht/toothache/stomachache/
    // backache/court lost excused mark.
    'وجع_بطن', 'ألم_أسنان', 'ضرس', 'التواء', 'ولادة',
    'جلسة_محكمة', 'امتحان', 'zahnschmerzen',
    'bauchschmerzen', 'rückenschmerzen', 'gericht',
    'toothache', 'stomachache', 'backache', 'court',
    // R23R65: حرارة/كحة/انفلونزا/cold/migraine/صداع
    // نصفي lost excused mark.
    'حرارة', 'كحة', 'انفلونزا', 'cold', 'migraine',
    'صداع_نصفي',
    // R23R66: زكام/رشح/عطس/وجع/ألم/cough/sore throat/
    // runny nose/vomiting/diarrhea/dizziness/husten lost
    // excused mark.
    'زكام', 'رشح', 'عطس', 'وجع', 'ألم', 'cough',
    'sore_throat', 'runny_nose', 'vomiting', 'diarrhea',
    'dizziness', 'husten',
    // R23R67: سعال/احتقان/التهاب/التهاب الحلق/غثيان/
    // إرهاق/تعب شديد/nausea/exhaustion/fatigue/
    // halsschmerzen/ohrenschmerzen/übelkeit/müdigkeit
    // lost excused mark.
    'سعال', 'احتقان', 'التهاب', 'التهاب_الحلق', 'غثيان',
    'إرهاق', 'تعب_شديد', 'nausea', 'exhaustion',
    'fatigue', 'halsschmerzen', 'ohrenschmerzen',
    'übelkeit', 'müdigkeit',
    // R23R68: pain/schwindel/erbrechen/durchfall/
    // schmerzen lost excused mark.
    'pain', 'schwindel', 'erbrechen', 'durchfall',
    'schmerzen',
    // R23R69: angina/bronchitis/sinusitis/gastritis/
    // arthritis/جيوب أنفية/التهاب معدة lost excused.
    'angina', 'bronchitis', 'sinusitis', 'gastritis',
    'arthritis', 'جيوب_أنفية', 'التهاب_معدة',
    // R23R70: back pain/وجع ضرس/ألم ظهر/التهاب أذن/
    // otitis/conjunctivitis lost excused mark.
    'back_pain', 'وجع_ضرس', 'ألم_ظهر', 'التهاب_أذن',
    'otitis', 'conjunctivitis',
    // R23R71: صداع شديد/severe headache/starke
    // Kopfschmerzen/كسر في الدراع/stomach ache/وجع
    // راس/Kopfweh/Migräne/دوخة شديدة lost excused.
    'صداع_شديد', 'severe_headache',
    'starke_kopfschmerzen', 'كسر_في_الدراع',
    'stomach_ache', 'وجع_راس', 'kopfweh', 'migräne',
    'دوخة_شديدة',
    // R23R72: وجع ضهر/التهاب حلق/زكام شديد/severe
    // cold/starke Erkältung lost excused mark.
    'وجع_ضهر', 'التهاب_حلق', 'زكام_شديد',
    'severe_cold', 'starke_erkältung',
    // R23R73: وجع أسنان/ألم في الظهر lost excused.
    'وجع_أسنان', 'ألم_في_الظهر',
    // R23R74: ألم في الأسنان/حرارة عالية lost excused.
    'ألم_في_الأسنان', 'حرارة_عالية',
    // R23R75: ألم في البطن/حرارة مرتفعة/high fever/
    // hohes Fieber lost excused mark.
    'ألم_في_البطن', 'حرارة_مرتفعة', 'high_fever',
    'hohes_fieber']
    .includes(t))
    return 'excused';
  if (['unexcused', 'unjustified', 'unentschuldigt',
    'ohne_entschuldigung', 'بدون_عذر', 'غير_مبرر', 'غير_مصرح',
    // R23R34: ohne Grund / keine Entschuldigung showed excused.
    'بدون_إذن', 'بدون_اذن', 'ohne_grund', 'keine_entschuldigung',
    // R23R35: ohne Erlaubnis/unentschuldigtes Fehlen showed excused.
    'ohne_erlaubnis', 'unentschuldigtes_fehlen',
    // R23R36: unerlaubtes Fehlen showed excused.
    'unerlaubtes_fehlen', 'unerlaubt', 'unentschuldigt_gefehlt']
    .includes(t)
    || t.includes('بدون') || t.includes('غير')) return 'unexcused';
  if (['excused', 'justified', 'entschuldigt', 'بعذر', 'مبرر',
    // R23R34: معذور/عذر مقبول/mit Entschuldigung lost excused.
    'مصرح', 'بإذن', 'باذن', 'معذور', 'عذر_مقبول',
    // R23R35: عذر طبي/إجازة مرضية/krankgemeldet/ärztlich
    // entschuldigt lost the excused mark.
    'mit_entschuldigung', 'عذر_طبي', 'إجازة_مرضية', 'اجازة_مرضية',
    'krankgemeldet', 'ärztlich_entschuldigt',
    'aerztlich_entschuldigt',
    // R23R36: إجازة رسمية/مهمة رسمية/إجازة عارضة/dienstlich
    // verhindert lost the excused mark.
    'إجازة_رسمية', 'اجازة_رسمية', 'مهمة_رسمية', 'إجازة_عارضة',
    'اجازة_عارضة', 'dienstlich_verhindert',
    // R23R37: شهادة مرضية/ärztliches Attest/ظروف عائلية/
    // وفاة قريب/Trauerfall lost the excused mark.
    'شهادة_مرضية', 'ärztliches_attest', 'aerztliches_attest',
    'ظروف_عائلية', 'وفاة_قريب', 'trauerfall',
    // R23R38: إجازة أمومة/وفاة/ظروف صحية/مرض/krank/إذن lost
    // the excused mark.
    'إجازة_أمومة', 'اجازة_أمومة', 'mutterschutz', 'وفاة',
    'حالة_وفاة', 'ظروف_صحية', 'مرض', 'krank', 'krankheit',
    'إذن', 'اذن', 'بإذن_مسبق', 'mit_erlaubnis'].includes(t)) return 'excused';
  return undefined;
}

export function normalizeAbsenceScope(
  v: unknown
): 'full_day' | 'lesson_based' | undefined {
  const t = norm(v);
  if (['نصف_اليوم', 'teilweise', 'أول_حصتين', 'first_lesson', 'نصف_يوم', 'نص_يوم', 'partial_day', 'einzelne_stunden', 'teil_des_tages', 'ساعة_واحدة', 'single_period', 'eine_unterrichtsstunde', // R23R64 ساعة واحدة/single period undefined; R23R63 نص يوم/partial day/einzelne Stunden undefined; R23R62 نصف اليوم/teilweise undefined
     'half_day', 'halber_tag', 'غياب_جزئي',
    'partial_absence', 'حصص_معينة', 'some_lessons',
    'einige_stunden', 'جزء_من_اليوم', 'part_of_the_day',
    // R23R60: نصف يوم/half day/غياب جزئي/some lessons
    // scope read undefined live.
    'lesson_based', 'lesson', 'period', 'حصة', 'حصة_واحدة',
    // R23R33: حصتين/stunde scope read undefined live.
    // R23R34: فترة واحدة/einzelstunde/بعض الحصص too.
    'حصص', 'حصتين', 'stunde', 'stunden', 'فترة_واحدة',
    // R23R35: فترتين/einzelne Stunde read undefined live.
    'einzelstunde', 'بعض_الحصص', 'فترتين', 'einzelne_stunde',
    // R23R36: حصة واحدة فقط/nur eine Stunde read undefined.
    'حصة_واحدة_فقط', 'nur_eine_stunde',
    // R23R37: أول/آخر حصة read undefined live.
    'أول_حصة', 'آخر_حصة',
    // R23R38: الحصة الأولى/ثاني حصة/erste Stunde undefined.
    'ثاني_حصة', 'ثالث_حصة', 'الحصة_الأولى', 'الحصة_الأخيرة',
    'erste_stunde', 'letzte_stunde', 'حصتين_فقط',
    // R23R39: ثلاث حصص/eine Stunde/zwei Stunden undefined.
    'ثلاث_حصص', 'eine_stunde', 'zwei_stunden',
    // R23R40: أربع/خمس حصص, drei/vier Stunden undefined.
    'أربع_حصص', 'خمس_حصص', 'drei_stunden', 'vier_stunden',
    // R23R41: ست حصص, fünf Stunden undefined.
    'ست_حصص', 'fünf_stunden',
    // R23R42: سبع/ثماني حصص, sechs/sieben/acht Stunden undefined.
    'سبع_حصص', 'ثماني_حصص', 'sechs_stunden',
    'sieben_stunden', 'acht_stunden',
    // R23R43: تسع/عشر حصص, neun/zehn Stunden undefined.
    'تسع_حصص', 'عشر_حصص', 'neun_stunden', 'zehn_stunden',
    // R23R44: إحدى عشرة/اثنتا عشرة حصة, elf/zwölf Stunden,
    // 11/12 حصة undefined.
    'إحدى_عشرة_حصة', 'اثنتا_عشرة_حصة', 'elf_stunden',
    'zwölf_stunden', '11_حصة', '12_حصة',
    // R23R45: ثلاث عشرة/أربع عشرة حصة, dreizehn/vierzehn
    // Stunden, 13/14 حصة undefined.
    'ثلاث_عشرة_حصة', 'أربع_عشرة_حصة', 'dreizehn_stunden',
    'vierzehn_stunden', '13_حصة', '14_حصة',
    // R23R46: خمس عشرة/ست عشرة/سبع عشرة حصة, fünfzehn/
    // sechzehn/siebzehn Stunden, 15/16 حصة undefined.
    'خمس_عشرة_حصة', 'ست_عشرة_حصة', 'سبع_عشرة_حصة',
    'fünfzehn_stunden', 'sechzehn_stunden',
    'siebzehn_stunden', '15_حصة', '16_حصة',
    // R23R47: ثماني عشرة/تسع عشرة/عشرون حصة, achtzehn/
    // neunzehn/zwanzig Stunden, 17/18/20 حصة undefined.
    'ثماني_عشرة_حصة', 'تسع_عشرة_حصة', 'عشرون_حصة',
    'achtzehn_stunden', 'neunzehn_stunden', 'zwanzig_stunden',
    '17_حصة', '18_حصة', '20_حصة',
    // R23R48: إحدى وعشرون/ثلاث وعشرون حصة, einundzwanzig/
    // zweiundzwanzig Stunden, 19/21/22 حصة, one/two lessons
    // undefined.
    'إحدى_وعشرون_حصة', 'ثلاث_وعشرون_حصة',
    'einundzwanzig_stunden', 'zweiundzwanzig_stunden',
    '19_حصة', '21_حصة', '22_حصة', 'one_lesson',
    'two_lessons',
    // R23R49: اثنتان وعشرون حصة/dreiundzwanzig Stunden/23
    // حصة/three lessons undefined.
    'اثنتان_وعشرون_حصة', 'أربع_وعشرون_حصة',
    'dreiundzwanzig_stunden', 'vierundzwanzig_stunden',
    '23_حصة', '24_حصة', 'three_lessons', 'four_lessons',
    'خمس_وعشرون_حصة', 'fünfundzwanzig_stunden', '25_حصة',
    'five_lessons',
    // R23R50: ستة وعشرون…ثلاثون حصة/sechsundzwanzig…dreißig
    // Stunden/26–30 حصة/twenty-six…thirty lessons undefined.
    'ستة_وعشرون_حصة', 'sechsundzwanzig_stunden',
    'twenty_six_lessons', '26_حصة', 'سبعة_وعشرون_حصة',
    'siebenundzwanzig_stunden', 'twenty_seven_lessons',
    'ثمانية_وعشرون_حصة', 'achtundzwanzig_stunden',
    'تسعة_وعشرون_حصة', 'neunundzwanzig_stunden',
    'ثلاثون_حصة', 'dreißig_stunden', 'thirty_lessons',
    '30_حصة',
    // R23R52: periods/فترات scope read undefined.
    'فترة', 'periods', 'خمس_فترات', 'حصة_واحدة_بس',
    'nur_eine_einzige_stunde', 'single_lesson',
    'a_single_lesson', 'one_period',
    // R23R53: double period scope read undefined.
    'double_period',
    // R23R54: double lesson/Doppelstunde scope undefined.
    'double_lesson', 'doppelstunde']
    .includes(t)) return 'lesson_based';
  // R23R51: 31–40 حصة (واحد وثلاثون…أربعون/einunddreißig…
  // vierzig/thirty-one…forty/numeric) read undefined — the
  // enumerated list stopped at 30. Structural count forms
  // (any number of lessons) are lesson-based by shape.
  if (/^\d+_(?:حصة|حصص|lessons?|stunden|periods?|فترات|فترة)$/.test(t)
    || /^(?:one|two|three|four|five|six|seven|eight|nine|ten)_periods$/.test(t)
    || /^(?:واحدة|اثنتان|ثلاث|أربع|خمس|ست|سبع|ثماني|تسع|عشر)_فترات$/.test(t)
    || /^(?:six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:_(?:one|two|three|four|five|six|seven|eight|nine))?_lessons$/.test(t)
    || /^[a-zäöüß]*(?:und)?(?:zwanzig|dreißig|vierzig|fünfzig|sechzig|siebzig|achtzig|neunzig)_stunden$/.test(t)
    || /^(?:.+_)?(?:و?ثلاثون|و?أربعون|و?خمسون|و?ستون|و?سبعون|و?ثمانون|و?تسعون)_حصة$/.test(t))
    return 'lesson_based';
  if (['يوم', 'einen_tag', 'أسبوع_كامل', 'شهر', 'one_month', 'einen_monat', 'أسبوع', 'one_week', 'eine_woche', 'يوم_واحد', 'يومين', 'ثلاثة_أيام', 'أسبوعين', 'شهر_كامل', 'two_days', 'three_days', 'two_weeks', 'zwei_tage', 'drei_tage', 'zwei_wochen', 'أربعة_أيام', 'خمسة_أيام', 'ستة_أيام', 'سبعة_أيام', 'ثلاثة_أسابيع', 'four_days', 'five_days', 'six_days', 'seven_days', 'three_weeks', 'vier_tage', 'fünf_tage', 'sechs_tage', 'sieben_tage', 'drei_wochen', 'ثمانية_أيام', 'تسعة_أيام', 'عشرة_أيام', 'أربعة_أسابيع', 'eight_days', 'nine_days', 'ten_days', 'four_weeks', 'acht_tage', 'neun_tage', 'zehn_tage', 'vier_wochen', 'أحد_عشر_يوما', 'اثنا_عشر_يوما', 'خمسة_أسابيع', 'eleven_days', 'twelve_days', 'five_weeks', 'elf_tage', 'zwölf_tage', 'fünf_wochen', 'ستة_أسابيع', 'six_weeks', 'sechs_wochen', 'ثلاثة_عشر_يوما', 'thirteen_days', 'dreizehn_tage', 'ein_monat', 'سبعة_أسابيع', 'seven_weeks', 'sieben_wochen', 'أربعة_عشر_يوما', 'fourteen_days', 'vierzehn_tage', 'شهران', 'two_months', 'zwei_monate', 'ثمانية_أسابيع', 'eight_weeks', 'acht_wochen', 'خمسة_عشر_يوما', 'fifteen_days', 'fünfzehn_tage', 'ثلاثة_أشهر', 'three_months', 'drei_monate', 'تسعة_أسابيع', 'nine_weeks', 'neun_wochen', 'ستة_عشر_يوما', 'sixteen_days', 'sechzehn_tage', 'أربعة_أشهر', 'four_months', 'vier_monate', 'عشرة_أسابيع', 'ten_weeks', 'zehn_wochen', 'سبعة_عشر_يوما', 'seventeen_days', 'siebzehn_tage', 'ثمانية_عشر_يوما', 'eighteen_days', 'achtzehn_tage', 'تسعة_عشر_يوما', 'nineteen_days', 'neunzehn_tage', 'عشرون_يوما', 'twenty_days', 'zwanzig_tage', 'أحد_عشر_أسبوعا', 'eleven_weeks', 'elf_wochen', 'خمسة_أشهر', 'five_months', 'fünf_monate', 'ستة_أشهر', 'six_months', 'sechs_monate', 'واحد_وعشرون_يوما', 'twenty_one_days', 'einundzwanzig_tage', 'اثنان_وعشرون_يوما', 'twenty_two_days', 'zweiundzwanzig_tage', 'ثلاثون_يوما', 'thirty_days', 'dreißig_tage', 'سبعة_أشهر', 'seven_months', 'sieben_monate', 'اثنا_عشر_أسبوعا', 'twelve_weeks', 'zwölf_wochen', 'ثلاثة_وعشرون_يوما', 'twenty_three_days', 'dreiundzwanzig_tage', 'أربعة_وعشرون_يوما', 'twenty_four_days', 'vierundzwanzig_tage', 'خمسة_وعشرون_يوما', 'twenty_five_days', 'fünfundzwanzig_tage', 'ستة_وعشرون_يوما', 'twenty_six_days', 'sechsundzwanzig_tage', 'سبعة_وعشرون_يوما', 'twenty_seven_days', 'siebenundzwanzig_tage', 'ثمانية_وعشرون_يوما', 'twenty_eight_days', 'achtundzwanzig_tage', 'ثمانية_وعشرين_يوما', 'تسعة_وعشرون_يوما', 'twenty_nine_days', 'neunundzwanzig_tage', 'تسعة_وعشرين_يوما', 'واحد_وثلاثون_يوما', 'واحد_وثلاثين_يوما', 'thirty_one_days', 'einunddreißig_tage', 'einunddreissig_tage', 'اتنين_وثلاثون_يوما', 'اتنين_وثلاثين_يوما', 'اثنين_وثلاثون_يوما', 'اثنان_وثلاثون_يوما', 'thirty_two_days', 'zweiunddreißig_tage', 'zweiunddreissig_tage', 'تلاتة_وثلاثون_يوما', 'ثلاثة_وثلاثون_يوما', 'تلاتة_وثلاثين_يوما', 'ثلاثة_وثلاثين_يوما', 'تلاتة_وتلاتين_يوما', 'thirty_three_days', 'dreiunddreißig_tage', 'dreiunddreissig_tage', 'أربعة_وثلاثون_يوما', 'أربعة_وثلاثين_يوما', 'اربعة_وثلاثون_يوما', 'اربعة_وثلاثين_يوما', 'أربعة_وتلاتين_يوما', 'thirty_four_days', 'vierunddreißig_tage', 'vierunddreissig_tage', 'خمسة_وثلاثون_يوما', 'خمسة_وثلاثين_يوما', 'خمسة_وتلاتين_يوما', 'thirty_five_days', 'fünfunddreißig_tage', 'fuenfunddreissig_tage', 'ستة_وثلاثون_يوما', 'ستة_وثلاثين_يوما', 'ستة_وتلاتين_يوما', 'thirty_six_days', 'sechsunddreißig_tage', 'sechsunddreissig_tage', 'سبعة_وثلاثون_يوما', 'سبعة_وثلاثين_يوما', 'سبعة_وتلاتين_يوما', 'thirty_seven_days', 'siebenunddreißig_tage', 'siebenunddreissig_tage', 'تمانية_وثلاثون_يوما', 'ثمانية_وثلاثون_يوما', 'تمانية_وثلاثين_يوما', 'ثمانية_وثلاثين_يوما', 'تمانية_وتلاتين_يوما', 'thirty_eight_days', 'achtunddreißig_tage', 'achtunddreissig_tage', 'تسعة_وثلاثون_يوما', 'تسعة_وثلاثين_يوما', 'تسعة_وتلاتين_يوما', 'تسع_وثلاثون_يوما', 'thirty_nine_days', 'neununddreißig_tage', 'neununddreissig_tage', 'أربعون_يوما', 'أربعين_يوما', 'اربعون_يوما', 'اربعين_يوما', 'forty_days', 'vierzig_tage', 'واحد_وأربعون_يوما', 'واحد_وأربعين_يوما', 'واحد_واربعون_يوما', 'واحد_واربعين_يوما', 'forty_one_days', 'einundvierzig_tage', 'اتنين_وأربعون_يوما', 'اتنين_وأربعين_يوما', 'اثنين_وأربعون_يوما', 'اثنين_وأربعين_يوما', 'اثنان_وأربعون_يوما', 'اثنان_وأربعين_يوما', 'اتنين_واربعون_يوما', 'اتنين_واربعين_يوما', 'اثنين_واربعون_يوما', 'اثنين_واربعين_يوما', 'اثنان_واربعون_يوما', 'اثنان_واربعين_يوما', 'forty_two_days', 'zweiundvierzig_tage', 'تلاتة_وأربعون_يوما', 'تلاتة_وأربعين_يوما', 'ثلاثة_وأربعون_يوما', 'ثلاثة_وأربعين_يوما', 'تلاتة_واربعون_يوما', 'تلاتة_واربعين_يوما', 'ثلاثة_واربعون_يوما', 'ثلاثة_واربعين_يوما', 'تلاتة_وأربعون', 'ثلاث_وأربعون_يوما', 'forty_three_days', 'dreiundvierzig_tage', 'أربعة_وأربعون_يوما', 'أربعة_وأربعين_يوما', 'اربعة_وأربعون_يوما', 'اربعة_وأربعين_يوما', 'أربعة_واربعون_يوما', 'أربعة_واربعين_يوما', 'اربعة_واربعون_يوما', 'اربعة_واربعين_يوما', 'أربعة_وأربعون', 'أربع_وأربعون_يوما', 'forty_four_days', 'vierundvierzig_tage', 'خمسة_وأربعون_يوما', 'خمسة_وأربعين_يوما', 'خمسه_وأربعون_يوما', 'خمسه_وأربعين_يوما', 'خمسة_واربعون_يوما', 'خمسة_واربعين_يوما', 'خمسه_واربعون_يوما', 'خمسه_واربعين_يوما', 'خمسة_وأربعون', 'خمس_وأربعون_يوما', 'forty_five_days', 'fünfundvierzig_tage', 'ستة_وأربعون_يوما', 'ستة_وأربعين_يوما', 'سته_وأربعون_يوما', 'سته_وأربعين_يوما', 'ستة_واربعون_يوما', 'ستة_واربعين_يوما', 'سته_واربعون_يوما', 'سته_واربعين_يوما', 'ستة_وأربعون', 'ست_وأربعون_يوما', 'forty_six_days', 'sechsundvierzig_tage', 'سبعة_وأربعون_يوما', 'سبعة_وأربعين_يوما', 'سبعه_وأربعون_يوما', 'سبعه_وأربعين_يوما', 'سبعة_واربعون_يوما', 'سبعة_واربعين_يوما', 'سبعه_واربعون_يوما', 'سبعه_واربعين_يوما', 'سبعة_وأربعون', 'سبع_وأربعون_يوما', 'forty_seven_days', 'ثمانية_وأربعون_يوما', 'ثمانية_وأربعين_يوما', 'تمانية_وأربعون_يوما', 'تمانية_وأربعين_يوما', 'ثمانيه_وأربعون_يوما', 'ثمانيه_وأربعين_يوما', 'تمانيه_وأربعون_يوما', 'تمانيه_وأربعين_يوما', 'ثمانية_واربعون_يوما', 'تمانية_واربعين_يوما', 'ثمانية_وأربعون', 'ثمن_وأربعون_يوما', 'forty_eight_days', 'achtundvierzig_tage', 'siebenundvierzig_tage', 'تسعة_وأربعون_يوما', 'تسعة_وأربعين_يوما', 'تسعه_وأربعون_يوما', 'تسعه_وأربعين_يوما', 'تسعة_واربعون_يوما', 'تسعة_واربعين_يوما', 'تسعه_واربعون_يوما', 'تسعه_واربعين_يوما', 'تسعة_وأربعون', 'تسع_وأربعون_يوما', 'forty_nine_days', 'neunundvierzig_tage', 'خمسون_يوما', 'خمسين_يوما', 'fifty_days', 'fünfzig_tage', 'واحد_وخمسون_يوما', 'واحد_وخمسين_يوما', 'احد_وخمسون_يوما', 'احد_وخمسين_يوما', 'أحد_وخمسون_يوما', 'أحد_وخمسين_يوما', 'واحدة_وخمسون_يوما', 'واحدة_وخمسين_يوما', 'إحدى_وخمسون_يوما', 'إحدى_وخمسين_يوما', 'واحد_وخمسون', 'fifty_one_days', 'einundfünfzig_tage', 'اتنين_وخمسون_يوما', 'اتنين_وخمسين_يوما', 'اثنين_وخمسون_يوما', 'اثنين_وخمسين_يوما', 'اثنان_وخمسون_يوما', 'اثنان_وخمسين_يوما', 'اثنتان_وخمسون_يوما', 'اثنتان_وخمسين_يوما', 'اثنتين_وخمسون_يوما', 'اثنتين_وخمسين_يوما', 'اتنين_وخمسون', 'fifty_two_days', 'zweiundfünfzig_tage', 'ثلاثة_وخمسون_يوما', 'ثلاثة_وخمسين_يوما', 'تلاتة_وخمسون_يوما', 'تلاتة_وخمسين_يوما', 'ثلاث_وخمسون_يوما', 'ثلاث_وخمسين_يوما', 'تلات_وخمسون_يوما', 'تلات_وخمسين_يوما', 'ثلاثه_وخمسون_يوما', 'ثلاثه_وخمسين_يوما', 'تلاتة_وخمسون', 'fifty_three_days', 'dreiundfünfzig_tage', 'أربعة_وخمسون_يوما', 'أربعة_وخمسين_يوما', 'اربعة_وخمسون_يوما', 'اربعة_وخمسين_يوما', 'أربع_وخمسون_يوما', 'أربع_وخمسين_يوما', 'اربع_وخمسون_يوما', 'اربع_وخمسين_يوما', 'أربعة_وخمسون', 'fifty_four_days', 'vierundfünfzig_tage', 'خمسة_وخمسون_يوما', 'خمسة_وخمسين_يوما', 'خمسه_وخمسون_يوما', 'خمسه_وخمسين_يوما', 'خمس_وخمسون_يوما', 'خمس_وخمسين_يوما', 'خمسة_وخمسون', 'fifty_five_days', 'fünfundfünfzig_tage', 'ستة_وخمسون_يوما', 'ستة_وخمسين_يوما', 'سته_وخمسون_يوما', 'سته_وخمسين_يوما', 'ست_وخمسون_يوما', 'ست_وخمسين_يوما', 'ستة_وخمسون', 'fifty_six_days', 'sechsundfünfzig_tage', 'سبعة_وخمسون_يوما', 'سبعة_وخمسين_يوما', 'سبعه_وخمسون_يوما', 'سبعه_وخمسين_يوما', 'سبع_وخمسون_يوما', 'سبع_وخمسين_يوما', 'سبعة_وخمسون', 'fifty_seven_days', 'siebenundfünfzig_tage', 'ثمانية_وخمسون_يوما', 'ثمانية_وخمسين_يوما', 'تمانية_وخمسون_يوما', 'تمانية_وخمسين_يوما', 'ثمانيه_وخمسون_يوما', 'ثمانيه_وخمسين_يوما', 'تمانيه_وخمسون_يوما', 'تمانيه_وخمسين_يوما', 'ثمان_وخمسون_يوما', 'ثمان_وخمسين_يوما', 'تمان_وخمسون_يوما', 'تمان_وخمسين_يوما', 'تسعة_وخمسون_يوما', 'تسعة_وخمسين_يوما', 'تسع_وخمسون_يوما', 'تسع_وخمسين_يوما', 'تسعه_وخمسون_يوما', 'تسعه_وخمسين_يوما', 'تسعة_وخمسون', 'fifty_nine_days', 'neunundfünfzig_tage', 'ستين_يوما', 'ستون_يوما', 'ستين', 'ستون', 'sixty_days', 'sechzig_tage', 'واحد_وستين_يوما', 'واحد_وستون_يوما', 'واحدة_وستين_يوما', 'واحدة_وستون_يوما', 'واحد_وستين', 'واحدة_وستين', 'sixty_one_days', 'einundsechzig_tage', 'اتنين_وستين_يوما', 'اتنين_وستون_يوما', 'اثنين_وستين_يوما', 'اثنين_وستون_يوما', 'اثنان_وستين_يوما', 'اثنان_وستون_يوما', 'اتنين_وستين', 'اثنين_وستين', 'sixty_two_days', 'zweiundsechzig_tage', 'تلاتة_وستين_يوما', 'تلاتة_وستون_يوما', 'ثلاثة_وستين_يوما', 'ثلاثة_وستون_يوما', 'ثلاث_وستين_يوما', 'ثلاث_وستون_يوما', 'تلات_وستين_يوما', 'تلات_وستون_يوما', 'ثلاثه_وستين_يوما', 'ثلاثه_وستون_يوما', 'تلاتة_وستين', 'sixty_three_days', 'dreiundsechzig_tage', 'أربعة_وستين_يوما', 'أربعة_وستون_يوما', 'اربعة_وستين_يوما', 'اربعة_وستون_يوما', 'أربع_وستين_يوما', 'أربع_وستون_يوما', 'اربع_وستين_يوما', 'اربع_وستون_يوما', 'أربعة_وستين', 'sixty_four_days', 'vierundsechzig_tage', 'خمسة_وستين_يوما', 'خمسة_وستون_يوما', 'خمس_وستين_يوما', 'خمس_وستون_يوما', 'خمسه_وستين_يوما', 'خمسه_وستون_يوما', 'خمسة_وستين', 'sixty_five_days', 'fünfundsechzig_tage', 'ستة_وستين_يوما', 'ستة_وستون_يوما', 'ست_وستين_يوما', 'ست_وستون_يوما', 'سته_وستين_يوما', 'سته_وستون_يوما', 'ستة_وستين', 'sixty_six_days', 'sechsundsechzig_tage', 'سبعة_وستين_يوما', 'سبعة_وستون_يوما', 'سبع_وستين_يوما', 'سبع_وستون_يوما', 'سبعه_وستين_يوما', 'سبعه_وستون_يوما', 'سبعة_وستين', 'sixty_seven_days', 'siebenundsechzig_tage', 'ثمانية_وستين_يوما', 'ثمانية_وستون_يوما', 'ثمان_وستين_يوما', 'ثمان_وستون_يوما', 'تمانية_وستين_يوما', 'تمانية_وستون_يوما', 'تمان_وستين_يوما', 'تمان_وستون_يوما', 'ثمانيه_وستين_يوما', 'ثمانيه_وستون_يوما', 'تمانيه_وستين_يوما', 'تمانيه_وستون_يوما', 'ثمانية_وستين', 'تمانية_وستين', 'sixty_eight_days', 'achtundsechzig_tage', /* R23R118 ثمانية/ثمان/تمانية/تمان/ثمانيه/تمانيه وستين/وستون يوما, ثمانية/تمانية وستين, sixty eight days, achtundsechzig Tage undefined (سبعة وستين يوما held) */ /* R23R117 سبعة/سبع/سبعه وستين/وستون يوما, سبعة وستين, sixty seven days, siebenundsechzig Tage undefined (ستة وستين يوما held) */ /* R23R116 ستة/ست/سته وستين/وستون يوما, ستة وستين, sixty six days, sechsundsechzig Tage undefined (خمسة وستين يوما held) */ /* R23R115 خمسة/خمس/خمسه وستين/وستون يوما, خمسة وستين, sixty five days, fünfundsechzig Tage undefined (أربعة وستين يوما held) */  /* R23R114 أربعة/اربعة/أربع/اربع وستين/وستون يوما, أربعة وستين, sixty four days, vierundsechzig Tage undefined (تلاتة وستين يوما held) */ /* R23R113 تلاتة/ثلاثة/ثلاث/تلات/ثلاثه وستين/وستون يوما, تلاتة وستين, sixty three days, dreiundsechzig Tage undefined (اتنين وستين يوما held) */ /* R23R112 اتنين/اثنين/اثنان وستين/وستون يوما, اتنين وستين, sixty two days, zweiundsechzig Tage undefined (واحد وستين يوما held) */ /* R23R111 واحد/واحدة وستين/وستون يوما, واحد وستين, sixty one days, einundsechzig Tage undefined (ستين يوما held) */ /* R23R110 ستين/ستون يوما, ستين, ستون, sixty days, sechzig Tage undefined (تسعة وخمسون يوما held) */ /* R23R109 تسعة/تسع/تسعه وخمسون/وخمسين يوما, fifty nine days, neunundfünfzig Tage undefined */ 'سبعين_يوما', 'سبعون_يوما', 'سبعين', 'seventy_days', 'siebzig_tage', /* R23R121 واحد/إحدى وسبعين/وسبعون يوما, واحد وسبعين, seventy one days, einundsiebzig Tage undefined (سبعين يوما held) */ 'واحد_وسبعين_يوما', 'واحد_وسبعون_يوما', 'إحدى_وسبعين_يوما', 'إحدى_وسبعون_يوما', 'احدى_وسبعين_يوما', 'احدى_وسبعون_يوما', 'واحد_وسبعين', 'seventy_one_days', 'einundsiebzig_tage', /* R23R122 اتنين/اثنين/اثنتين وسبعين/وسبعون يوما, اتنين وسبعين, seventy two days, zweiundsiebzig Tage undefined (واحد وسبعين يوما held) */ 'اتنين_وسبعين_يوما', 'اتنين_وسبعون_يوما', 'اثنين_وسبعين_يوما', 'اثنين_وسبعون_يوما', 'اثنتين_وسبعين_يوما', 'اثنتين_وسبعون_يوما', 'اتنين_وسبعين', 'seventy_two_days', 'zweiundsiebzig_tage', /* R23R123 تلاتة/ثلاثة/ثلاث وسبعين/وسبعون يوما, تلاتة وسبعين, seventy three days, dreiundsiebzig Tage undefined (اتنين وسبعين يوما held) */ 'تلاتة_وسبعين_يوما', 'تلاتة_وسبعون_يوما', 'ثلاثة_وسبعين_يوما', 'ثلاثة_وسبعون_يوما', 'ثلاث_وسبعين_يوما', 'ثلاث_وسبعون_يوما', 'تلاتة_وسبعين', 'seventy_three_days', 'dreiundsiebzig_tage', /* R23R124 أربعة/اربعة/أربع وسبعين/وسبعون يوما, أربعة وسبعين, seventy four days, vierundsiebzig Tage undefined (تلاتة وسبعين يوما held) */ 'أربعة_وسبعين_يوما', 'أربعة_وسبعون_يوما', 'اربعة_وسبعين_يوما', 'اربعة_وسبعون_يوما', 'أربع_وسبعين_يوما', 'أربع_وسبعون_يوما', 'أربعة_وسبعين', 'seventy_four_days', 'vierundsiebzig_tage', /* R23R125 خمسة/خمس وسبعين/وسبعون يوما, خمسة وسبعين, seventy five days, fünfundsiebzig Tage undefined (أربعة وسبعين يوما held) */ 'خمسة_وسبعين_يوما', 'خمسة_وسبعون_يوما', 'خمس_وسبعين_يوما', 'خمس_وسبعون_يوما', 'خمسة_وسبعين', 'seventy_five_days', 'fünfundsiebzig_tage', /* R23R126 ستة/ست/سته وسبعين/وسبعون يوما, ستة وسبعين, seventy six days, sechsundsiebzig Tage undefined (خمسة وسبعين يوما held) */ 'ستة_وسبعين_يوما', 'ستة_وسبعون_يوما', 'ست_وسبعين_يوما', 'ست_وسبعون_يوما', 'سته_وسبعين_يوما', 'سته_وسبعون_يوما', 'ستة_وسبعين', 'seventy_six_days', 'sechsundsiebzig_tage', /* R23R127 سبعة/سبع/سبعه وسبعين/وسبعون يوما, سبعة وسبعين, seventy seven days, siebenundsiebzig Tage undefined (ستة وسبعين يوما held) */ 'سبعة_وسبعين_يوما', 'سبعة_وسبعون_يوما', 'سبع_وسبعين_يوما', 'سبع_وسبعون_يوما', 'سبعه_وسبعين_يوما', 'سبعه_وسبعون_يوما', 'سبعة_وسبعين', 'seventy_seven_days', 'siebenundsiebzig_tage', /* R23R128 ثمانية/ثماني/تمانية/تماني وسبعين/وسبعون يوما, ثمانية/تمانية وسبعين, seventy eight days, achtundsiebzig Tage undefined (سبعة وسبعين يوما held) */ 'ثمانية_وسبعين_يوما', 'ثمانية_وسبعون_يوما', 'ثماني_وسبعين_يوما', 'ثماني_وسبعون_يوما', 'تمانية_وسبعين_يوما', 'تمانية_وسبعون_يوما', 'تماني_وسبعين_يوما', 'تماني_وسبعون_يوما', 'ثمانية_وسبعين', 'تمانية_وسبعين', 'seventy_eight_days', 'achtundsiebzig_tage', /* R23R129 تسعة/تسع/تسعه وسبعين/وسبعون يوما, تسعة وسبعين, seventy nine days, neunundsiebzig Tage undefined (ثمانية وسبعين يوما held) */ 'تسعة_وسبعين_يوما', 'تسعة_وسبعون_يوما', 'تسع_وسبعين_يوما', 'تسع_وسبعون_يوما', 'تسعه_وسبعين_يوما', 'تسعه_وسبعون_يوما', 'تسعة_وسبعين', 'seventy_nine_days', 'neunundsiebzig_tage', /* R23R130 تمانين/ثمانين/تمانون/ثمانون يوما, تمانين, ثمانين, eighty days, achtzig Tage undefined (تسعة وسبعين يوما held) */ 'تمانين_يوما', 'ثمانين_يوما', 'تمانون_يوما', 'ثمانون_يوما', 'تمانين', 'ثمانين', 'eighty_days', 'achtzig_tage', /* R23R131 واحد/احد وتمانين/وثمانين/وتمانون/وثمانون يوما, واحد وتمانين, eighty one days, einundachtzig Tage undefined (تمانين يوما held) */ 'واحد_وتمانين_يوما', 'واحد_وثمانين_يوما', 'واحد_وتمانون_يوما', 'واحد_وثمانون_يوما', 'احد_وتمانين_يوما', 'احد_وثمانين_يوما', 'واحد_وتمانين', 'واحد_وثمانين', 'eighty_one_days', 'einundachtzig_tage', /* R23R132 اتنين/اثنين/اتنان/اثنان وتمانين/وثمانين/وتمانون/وثمانون يوما, اتنين وتمانين, eighty two days, zweiundachtzig Tage undefined (واحد وتمانين يوما held) */ 'اتنين_وتمانين_يوما', 'اثنين_وتمانين_يوما', 'اتنان_وتمانين_يوما', 'اثنان_وتمانين_يوما', 'اتنين_وثمانين_يوما', 'اثنين_وثمانين_يوما', 'اتنين_وتمانون_يوما', 'اتنين_وثمانون_يوما', 'اتنين_وتمانين', 'اثنين_وتمانين', 'eighty_two_days', 'zweiundachtzig_tage', /* R23R133 تلاتة/ثلاثة/ثلاث/تلات/ثلاثه وتمانين/وتمانون يوما, تلاتة/ثلاثة وثمانين/وثمانون يوما, تلاتة وتمانين, eighty three days, dreiundachtzig Tage undefined (اتنين وتمانين يوما held) */ 'تلاتة_وتمانين_يوما', 'تلاتة_وتمانون_يوما', 'ثلاثة_وتمانين_يوما', 'ثلاثة_وتمانون_يوما', 'ثلاث_وتمانين_يوما', 'ثلاث_وتمانون_يوما', 'تلات_وتمانين_يوما', 'تلات_وتمانون_يوما', 'ثلاثه_وتمانين_يوما', 'ثلاثه_وتمانون_يوما', 'تلاتة_وثمانين_يوما', 'ثلاثة_وثمانين_يوما', 'تلاتة_وثمانون_يوما', 'تلاتة_وتمانين', 'eighty_three_days', 'dreiundachtzig_tage', /* R23R134 أربعة/اربعة/أربع/أربعه وتمانين/وتمانون يوما, أربعة وثمانين/وثمانون يوما, أربعة وتمانين, eighty four days, vierundachtzig Tage undefined (تلاتة وتمانين يوما held) */ 'أربعة_وتمانين_يوما', 'أربعة_وتمانون_يوما', 'اربعة_وتمانين_يوما', 'اربعة_وتمانون_يوما', 'أربع_وتمانين_يوما', 'أربع_وتمانون_يوما', 'أربعه_وتمانين_يوما', 'أربعه_وتمانون_يوما', 'أربعة_وثمانين_يوما', 'أربعة_وثمانون_يوما', 'أربعة_وتمانين', 'eighty_four_days', 'vierundachtzig_tage', /* R23R135 خمسة/خمسه/خمس وتمانين/وتمانون يوما, خمسة وثمانين/وثمانون يوما, خمسة وتمانين, eighty five days, fünfundachtzig Tage undefined (أربعة وتمانين يوما held) */ 'خمسة_وتمانين_يوما', 'خمسة_وتمانون_يوما', 'خمسه_وتمانين_يوما', 'خمسه_وتمانون_يوما', 'خمس_وتمانين_يوما', 'خمس_وتمانون_يوما', 'خمسة_وثمانين_يوما', 'خمسة_وثمانون_يوما', 'خمسة_وتمانين', 'eighty_five_days', 'fünfundachtzig_tage', /* R23R136 ستة/سته/ست وتمانين/وتمانون يوما, ستة وثمانين/وثمانون يوما, ستة وتمانين, eighty six days, sechsundachtzig Tage undefined (خمسة وتمانين يوما held) */ 'ستة_وتمانين_يوما', 'ستة_وتمانون_يوما', 'سته_وتمانين_يوما', 'سته_وتمانون_يوما', 'ست_وتمانين_يوما', 'ست_وتمانون_يوما', 'ستة_وثمانين_يوما', 'ستة_وثمانون_يوما', 'ستة_وتمانين', 'eighty_six_days', 'sechsundachtzig_tage', /* R23R137 سبعة/سبعه/سبع وتمانين/وتمانون يوما, سبعة وثمانين/وثمانون يوما, سبعة وتمانين, eighty seven days, siebenundachtzig Tage undefined (ستة وتمانين يوما held) */ 'سبعة_وتمانين_يوما', 'سبعة_وتمانون_يوما', 'سبعه_وتمانين_يوما', 'سبعه_وتمانون_يوما', 'سبع_وتمانين_يوما', 'سبع_وتمانون_يوما', 'سبعة_وثمانين_يوما', 'سبعة_وثمانون_يوما', 'سبعة_وتمانين', 'eighty_seven_days', 'siebenundachtzig_tage', /* R23R138 تمانية/تمانيه/تمان وتمانين/وتمانون يوما, تمانية وثمانين/وثمانون يوما, تمانية وتمانين, eighty eight days, achtundachtzig Tage undefined (سبعة وتمانين يوما held) */ 'تمانية_وتمانين_يوما', 'تمانية_وتمانون_يوما', 'تمانيه_وتمانين_يوما', 'تمانيه_وتمانون_يوما', 'تمان_وتمانين_يوما', 'تمان_وتمانون_يوما', 'تمانية_وثمانين_يوما', 'تمانية_وثمانون_يوما', 'تمانية_وتمانين', 'eighty_eight_days', 'achtundachtzig_tage', /* R23R139 تسعة/تسعه/تسع وتمانين/وتمانون يوما, تسعة وثمانين/وثمانون يوما, تسعة وتمانين, eighty nine days, neunundachtzig Tage undefined (تمانية وتمانين يوما held) */ 'تسعة_وتمانين_يوما', 'تسعة_وتمانون_يوما', 'تسعه_وتمانين_يوما', 'تسعه_وتمانون_يوما', 'تسع_وتمانين_يوما', 'تسع_وتمانون_يوما', 'تسعة_وثمانين_يوما', 'تسعة_وثمانون_يوما', 'تسعة_وتمانين', 'eighty_nine_days', 'neunundachtzig_tage', /* R23R140 تسعين/تسعون يوما, تسعين, ninety days, neunzig Tage undefined (تسعة وتمانين يوما held) */ 'تسعين_يوما', 'تسعون_يوما', 'تسعين', 'ninety_days', 'neunzig_tage', /* R23R141 واحد/واحدة وتسعين/وتسعون يوما, واحد وتسعين, ninety one days, einundneunzig Tage undefined (تسعين يوما held) */ 'واحد_وتسعين_يوما', 'واحد_وتسعون_يوما', 'واحدة_وتسعين_يوما', 'واحدة_وتسعون_يوما', 'واحد_وتسعين', 'ninety_one_days', 'einundneunzig_tage', /* R23R142 اثنين/اثنتين وتسعين/وتسعون يوما, اثنين وتسعين, ninety two days, zweiundneunzig Tage undefined (واحد وتسعين يوما held) */ 'اثنين_وتسعين_يوما', 'اثنين_وتسعون_يوما', 'اثنتين_وتسعين_يوما', 'اثنتين_وتسعون_يوما', 'اثنين_وتسعين', 'ninety_two_days', 'zweiundneunzig_tage', /* R23R147 سبعة/سبع وتسعين/وتسعون يوما, سبعة وتسعين, ninety seven days, siebenundneunzig Tage undefined (ستة وتسعين يوما held) */ 'سبعة_وتسعين_يوما', 'سبعة_وتسعون_يوما', 'سبع_وتسعين_يوما', 'سبع_وتسعون_يوما', 'سبعة_وتسعين', 'ninety_seven_days', 'siebenundneunzig_tage', /* R23R148 ثمانية/ثماني/ثمان وتسعين/وتسعون يوما, ثمانية وتسعين, ninety eight days, achtundneunzig Tage undefined (سبعة وتسعين يوما held) */ 'ثمانية_وتسعين_يوما', 'ثمانية_وتسعون_يوما', 'ثماني_وتسعين_يوما', 'ثماني_وتسعون_يوما', 'ثمان_وتسعين_يوما', 'ثمان_وتسعون_يوما', 'ثمانية_وتسعين', 'ninety_eight_days', 'achtundneunzig_tage', /* R23R149 تسعة/تسع وتسعين/وتسعون يوما, تسعة وتسعين, ninety nine days, neunundneunzig Tage undefined (ثمانية وتسعين يوما held) */ 'تسعة_وتسعين_يوما', 'تسعة_وتسعون_يوما', 'تسع_وتسعين_يوما', 'تسع_وتسعون_يوما', 'تسعة_وتسعين', /* R23R150 مائة/مئة يوما, مائة يوم, مائة, one hundred days, hundert Tage undefined (تسعة وتسعين يوما held) */ 'مائة_يوما', 'مائة_يوماً', 'مئة_يوما', 'مئة_يوماً', 'مائة_يوم', 'مائة', 'one_hundred_days', 'hundert_tage', /* R23R151 مائة/مئة وواحد يوما, مائة وواحد يوم, مائة وواحد, one hundred one days, hunderteins Tage undefined (مائة يوما held) */ 'مائة_وواحد_يوما', 'مائة_وواحد_يوماً', 'مئة_وواحد_يوما', 'مئة_وواحد_يوماً', 'مائة_وواحد_يوم', 'مائة_وواحد', 'one_hundred_one_days', 'hunderteins_tage', /* R23R152 مائة/مئة واثنان يوما, مائة واثنان يوم, مائة واثنان, one hundred two days, hundertzwei Tage undefined (مائة وواحد يوما held) */ 'مائة_واثنان_يوما', 'مائة_واثنان_يوماً', 'مئة_واثنان_يوما', 'مئة_واثنان_يوماً', 'مائة_واثنان_يوم', 'مائة_واثنان', 'one_hundred_two_days', 'hundertzwei_tage', /* R23R154 مائة/مئة وأربعة يوما, مائة وأربعة يوم, مائة وأربعة, one hundred four days, hundertvier Tage undefined (مائة وثلاثة يوما held) */ 'مائة_وأربعة_يوما', 'مائة_وأربعة_يوماً', 'مئة_وأربعة_يوما', 'مئة_وأربعة_يوماً', 'مائة_وأربعة_يوم', 'مائة_وأربعة', 'one_hundred_four_days', 'hundertvier_tage', /* R23R155 مائة/مئة وخمسة يوما, مائة وخمسة يوم, مائة وخمسة, one hundred five days, hundertfünf Tage undefined (مائة وأربعة يوما held) */ 'مائة_وخمسة_يوما', 'مائة_وخمسة_يوماً', 'مئة_وخمسة_يوما', 'مئة_وخمسة_يوماً', 'مائة_وخمسة_يوم', 'مائة_وخمسة', 'one_hundred_five_days', 'hundertfünf_tage', /* R23R156 مائة/مئة وستة يوما, مائة وستة يوم, مائة وستة, one hundred six days, hundertsechs Tage undefined (مائة وخمسة يوما held) */ 'مائة_وستة_يوما', 'مائة_وستة_يوماً', 'مئة_وستة_يوما', 'مئة_وستة_يوماً', 'مائة_وستة_يوم', 'مائة_وستة', 'one_hundred_six_days', 'hundertsechs_tage', /* R23R164 مائة/مئة وأربعة عشر يوما, مائة وأربعة عشر يوم, مائة وأربعة عشر, one hundred fourteen days, hundertvierzehn Tage undefined (مائة وثلاثة عشر يوما held) */ 'مائة_وأربعة_عشر_يوما', 'مائة_وأربعة_عشر_يوماً', 'مئة_وأربعة_عشر_يوما', 'مئة_وأربعة_عشر_يوماً', 'مائة_وأربعة_عشر_يوم', 'مائة_وأربعة_عشر', 'one_hundred_fourteen_days', 'hundertvierzehn_tage', 'hundertundvierzehn_tage', /* R23R163 مائة/مئة وثلاثة عشر يوما, مائة وثلاثة عشر يوم, مائة وثلاثة عشر, one hundred thirteen days, hundertdreizehn Tage undefined (مائة واثنا عشر يوما held) */ 'مائة_وثلاثة_عشر_يوما', 'مائة_وثلاثة_عشر_يوماً', 'مئة_وثلاثة_عشر_يوما', 'مئة_وثلاثة_عشر_يوماً', 'مائة_وثلاثة_عشر_يوم', 'مائة_وثلاثة_عشر', 'one_hundred_thirteen_days', 'hundertdreizehn_tage', 'hundertunddreizehn_tage', /* R23R162 مائة/مئة واثنا عشر يوما, مائة واثنا عشر يوم, مائة واثنا عشر, one hundred twelve days, hundertzwölf Tage undefined (مائة وأحد عشر يوما held) */ 'مائة_واثنا_عشر_يوما', 'مائة_واثنا_عشر_يوماً', 'مئة_واثنا_عشر_يوما', 'مئة_واثنا_عشر_يوماً', 'مائة_واثنا_عشر_يوم', 'مائة_واثنا_عشر', 'one_hundred_twelve_days', 'hundertzwölf_tage', /* R23R161 مائة/مئة وأحد عشر يوما, مائة وأحد عشر يوم, مائة وأحد عشر, one hundred eleven days, hundertelf Tage undefined (مائة وعشرة يوما held) */ 'مائة_وأحد_عشر_يوما', 'مائة_وأحد_عشر_يوماً', 'مئة_وأحد_عشر_يوما', 'مئة_وأحد_عشر_يوماً', 'مائة_وأحد_عشر_يوم', 'مائة_وأحد_عشر', 'one_hundred_eleven_days', 'hundertelf_tage', /* R23R160 مائة/مئة وعشرة يوما, مائة وعشرة يوم, مائة وعشرة, one hundred ten days, hundertzehn Tage undefined (مائة وتسعة يوما held) */ 'مائة_وعشرة_يوما', 'مائة_وعشرة_يوماً', 'مئة_وعشرة_يوما', 'مئة_وعشرة_يوماً', 'مائة_وعشرة_يوم', 'مائة_وعشرة', 'one_hundred_ten_days', 'hundertzehn_tage', /* R23R159 مائة/مئة وتسعة يوما, مائة وتسعة يوم, مائة وتسعة, one hundred nine days, hundertneun Tage undefined (مائة وثمانية يوما held) */ 'مائة_وتسعة_يوما', 'مائة_وتسعة_يوماً', 'مئة_وتسعة_يوما', 'مئة_وتسعة_يوماً', 'مائة_وتسعة_يوم', 'مائة_وتسعة', 'one_hundred_nine_days', 'hundertneun_tage', /* R23R158 مائة/مئة وثمانية يوما, مائة وثمانية يوم, مائة وثمانية, one hundred eight days, hundertacht Tage undefined (مائة وسبعة يوما held) */ 'مائة_وثمانية_يوما', 'مائة_وثمانية_يوماً', 'مئة_وثمانية_يوما', 'مئة_وثمانية_يوماً', 'مائة_وثمانية_يوم', 'مائة_وثمانية', 'one_hundred_eight_days', 'hundertacht_tage', /* R23R157 مائة/مئة وسبعة يوما, مائة وسبعة يوم, مائة وسبعة, one hundred seven days, hundertsieben Tage undefined (مائة وستة يوما held) */ 'مائة_وسبعة_يوما', 'مائة_وسبعة_يوماً', 'مئة_وسبعة_يوما', 'مئة_وسبعة_يوماً', 'مائة_وسبعة_يوم', 'مائة_وسبعة', 'one_hundred_seven_days', 'hundertsieben_tage', /* R23R153 مائة/مئة وثلاثة يوما, مائة وثلاثة يوم, مائة وثلاثة, one hundred three days, hundertdrei Tage undefined (مائة واثنان يوما held) */ 'مائة_وثلاثة_يوما', 'مائة_وثلاثة_يوماً', 'مئة_وثلاثة_يوما', 'مئة_وثلاثة_يوماً', 'مائة_وثلاثة_يوم', 'مائة_وثلاثة', 'one_hundred_three_days', 'hundertdrei_tage', 'ninety_nine_days', 'neunundneunzig_tage', /* R23R146 ستة/ست وتسعين/وتسعون يوما, ستة وتسعين, ninety six days, sechsundneunzig Tage undefined (خمسة وتسعين يوما held) */ 'ستة_وتسعين_يوما', 'ستة_وتسعون_يوما', 'ست_وتسعين_يوما', 'ست_وتسعون_يوما', 'ستة_وتسعين', 'ninety_six_days', 'sechsundneunzig_tage', /* R23R145 خمسة/خمس وتسعين/وتسعون يوما, خمسة وتسعين, ninety five days, fünfundneunzig Tage undefined (أربعة وتسعين يوما held) */ 'خمسة_وتسعين_يوما', 'خمسة_وتسعون_يوما', 'خمس_وتسعين_يوما', 'خمس_وتسعون_يوما', 'خمسة_وتسعين', 'ninety_five_days', 'fünfundneunzig_tage', /* R23R144 أربعة/أربع/اربعة وتسعين/وتسعون يوما, أربعة وتسعين, ninety four days, vierundneunzig Tage undefined (ثلاثة وتسعين يوما held) */ 'أربعة_وتسعين_يوما', 'أربعة_وتسعون_يوما', 'أربع_وتسعين_يوما', 'أربع_وتسعون_يوما', 'اربعة_وتسعين_يوما', 'اربعة_وتسعون_يوما', 'أربعة_وتسعين', 'ninety_four_days', 'vierundneunzig_tage', /* R23R143 ثلاثة/ثلاث/تلاتة وتسعين/وتسعون يوما, ثلاثة وتسعين, ninety three days, dreiundneunzig Tage undefined (اثنين وتسعين يوما held) */ 'ثلاثة_وتسعين_يوما', 'ثلاثة_وتسعون_يوما', 'ثلاث_وتسعين_يوما', 'ثلاث_وتسعون_يوما', 'تلاتة_وتسعين_يوما', 'تلاتة_وتسعون_يوما', 'ثلاثة_وتسعين', 'ninety_three_days', 'dreiundneunzig_tage', /* R23R120 سبعين/سبعون يوما, سبعين, seventy days, siebzig Tage undefined (تسعة وستين يوما held) */ 'تسعة_وستين_يوما', 'تسعة_وستون_يوما', 'تسع_وستين_يوما', 'تسع_وستون_يوما', 'تسعه_وستين_يوما', 'تسعه_وستون_يوما', 'تسعة_وستين', 'sixty_nine_days', 'neunundsechzig_tage', /* R23R119 تسعة/تسع/تسعه وستين/وستون يوما, تسعة وستين, sixty nine days, neunundsechzig Tage undefined (ثمانية وستين يوما held) */ 'ثمانية_وخمسون', 'fifty_eight_days', 'achtundfünfzig_tage', // R23R108 ثمانية/تمانية/ثمانيه/تمانيه/ثمان/تمان وخمسون/وخمسين يوما, fifty eight days, achtundfünfzig Tage undefined // R23R107 سبعة/سبعه/سبع وخمسون/وخمسين يوما, fifty seven days, siebenundfünfzig Tage undefined // R23R106 ستة/سته/ست وخمسون/وخمسين يوما, fifty six days, sechsundfünfzig Tage undefined // R23R105 خمسة/خمسه/خمس وخمسون/وخمسين يوما, fifty five days, fünfundfünfzig Tage undefined // R23R104 أربعة/اربعة/أربع/اربع وخمسون/وخمسين يوما, fifty four days, vierundfünfzig Tage undefined // R23R103 ثلاثة/تلاتة/ثلاث/تلات/ثلاثه وخمسون/وخمسين يوما, fifty three days, dreiundfünfzig Tage undefined // R23R102 اتنين/اثنين/اثنان/اثنتان/اثنتين وخمسون/وخمسين يوما, fifty two days, zweiundfünfzig Tage undefined // R23R101 واحد/احد/أحد/واحدة/إحدى وخمسون/وخمسين يوما, fifty one days, einundfünfzig Tage undefined // R23R100 خمسون/خمسين يوما, fifty days, fünfzig Tage undefined // R23R99 تسعة/تسعه/تسع وأربعون/وأربعين/واربعون/واربعين يوما, forty nine days, neunundvierzig Tage undefined // R23R98 ثمانية/تمانية/ثمانيه/تمانيه/ثمن وأربعون/وأربعين/واربعون/واربعين يوما, forty eight days, achtundvierzig Tage undefined // R23R97 سبعة/سبعه/سبع وأربعون/وأربعين/واربعون/واربعين يوما, forty seven days, siebenundvierzig Tage undefined // R23R96 ستة/سته/ست وأربعون/وأربعين/واربعون/واربعين يوما, forty six days, sechsundvierzig Tage undefined // R23R95 خمسة/خمسه وأربعون/وأربعين/واربعون/واربعين يوما, forty five days, fünfundvierzig Tage undefined // R23R94 أربعة/اربعة وأربعون/وأربعين/واربعون/واربعين يوما, forty four days, vierundvierzig Tage undefined // R23R93 تلاتة/ثلاثة وأربعون/وأربعين/واربعون/واربعين يوما, forty three days, dreiundvierzig Tage undefined // R23R92 اتنين/اثنين/اثنان وأربعون/وأربعين/واربعون/واربعين يوما, forty two days, zweiundvierzig Tage undefined // R23R91 واحد وأربعون/وأربعين يوما, forty one days, einundvierzig Tage undefined // R23R90 أربعون/أربعين يوما, forty days, vierzig Tage undefined // R23R89 تسعة وثلاثون/وثلاثين/وتلاتين يوما, thirty nine days, neununddreißig Tage undefined // R23R88 تمانية/ثمانية وثلاثون/وثلاثين/وتلاتين يوما, thirty eight days, achtunddreißig Tage undefined // R23R87 سبعة وثلاثون/وثلاثين/وتلاتين يوما, thirty seven days, siebenunddreißig Tage undefined // R23R86 ستة وثلاثون/وثلاثين/وتلاتين يوما, thirty six days, sechsunddreißig Tage undefined // R23R85 خمسة وثلاثون/وثلاثين/وتلاتين يوما, thirty five days, fünfunddreißig Tage undefined // R23R84 أربعة/اربعة وثلاثون/وثلاثين/وتلاتين يوما, thirty four days, vierunddreißig Tage undefined // R23R83 تلاتة/ثلاثة وثلاثون/وثلاثين/وتلاتين يوما, thirty three days, dreiunddreißig Tage undefined // R23R82 اتنين/اثنين/اثنان وثلاثون/وثلاثين يوما, thirty two days, zweiunddreißig Tage undefined // R23R81 واحد وثلاثون/وثلاثين يوما, thirty one days, einunddreißig Tage undefined // R23R79 ثمانية وعشرون/وعشرين يوما, twenty eight days, achtundzwanzig Tage undefined // R23R78 ستة/سبعة وعشرون يوما, twenty six/seven days, sechs-/siebenundzwanzig Tage undefined // R23R77 ثلاثة/أربعة/خمسة وعشرون يوما, twenty three/four/five days, drei-/vier-/fünfundzwanzig Tage undefined // R23R76 واحد/اثنان وعشرون يوما, twenty one/two days, ein-/zweiundzwanzig Tage, ثلاثون يوما/thirty days/dreißig Tage, سبعة أشهر/seven months, اثنا عشر أسبوعا/twelve weeks undefined // R23R75 سبعة/ثمانية/تسعة عشر/عشرون يوما, seventeen–twenty days, أحد عشر أسبوعا/eleven weeks, خمسة/ستة أشهر/five/six months undefined // R23R74 تسعة/عشرة أسابيع, nine/ten weeks, ستة عشر يوما, sixteen days, أربعة أشهر, four months undefined // R23R73 ثمانية أسابيع/eight weeks/خمسة عشر يوما/fifteen days/ثلاثة أشهر/three months undefined // R23R72 سبعة أسابيع/seven weeks/أربعة عشر يوما/fourteen days/شهران/two months undefined // R23R71 ستة أسابيع/six weeks/ثلاثة عشر يوما/thirteen days/ein Monat undefined; R23R70 أحد عشر يوما/خمسة أسابيع/eleven days/fünf Wochen undefined; R23R69 ثمانية أيام/أربعة أسابيع/eight days undefined; R23R68 أربعة أيام/ثلاثة أسابيع/four days undefined; R23R67 يوم واحد/يومين/أسبوعين/شهر كامل/two days/weeks/zwei Tage undefined; R23R66 يوم/einen Tag/أسبوع كامل/شهر/one month undefined; R23R65 أسبوع/one week/eine Woche undefined
    'full_day', 'full', 'whole_day', 'يوم_كامل',
    // R23R34: اليوم كله/طوال اليوم/ganztägig read undefined.
    'كامل', 'ganzer_tag', 'اليوم_كله', 'طوال_اليوم', 'ganztägig',
    // R23R35: اليوم الدراسي كامل/den ganzen Tag/ganztägige
    // read undefined live. (half-day stays a product call.)
    'ganztags', 'اليوم_الدراسي_كامل', 'den_ganzen_tag',
    'ganztägige', 'ganztägiges',
    // R23R36: اليوم بالكامل/ganztägig abwesend read undefined.
    'اليوم_بالكامل', 'ganztägig_abwesend',
    'ganztaegig_abwesend',
    // R23R37: حصص اليوم/كل الحصص/alle Stunden read undefined.
    'حصص_اليوم', 'كل_الحصص', 'alle_stunden',
    // R23R38: يوم دراسي كامل/ganzer Schultag read undefined.
    'يوم_دراسي_كامل', 'ganzer_schultag', 'كل_اليوم',
    'den_ganzen_schultag',
    // R23R39: الدوام كامل/كامل الدوام/voller Tag undefined.
    'الدوام_كامل', 'كامل_الدوام', 'voller_tag',
    // R23R40: يوم العمل كامل/الدوام بالكامل/ganzer
    // Arbeitstag undefined.
    'يوم_العمل_كامل', 'الدوام_بالكامل', 'ganzer_arbeitstag',
    'voller_arbeitstag', 'طول_الدوام',
    // R23R41: طول اليوم undefined.
    'طول_اليوم',
    // R23R54: all day scope read undefined.
    'all_day',
    // R23R55: full school day/entire/whole school/
    // complete/full working/school day read undefined.
    'full_school_day', 'entire_day', 'whole_school_day',
    'complete_day', 'full_working_day', 'school_day',
    // R23R56: entire school day/whole working day/full day
    // at school/يوم مدرسي كامل/اليوم المدرسي كله/voller
    // Schultag/kompletter Tag/complete school day/دوام
    // كامل read undefined.
    'entire_school_day', 'whole_working_day',
    'full_day_at_school', 'يوم_مدرسي_كامل',
    'اليوم_المدرسي_كله', 'voller_schultag',
    'kompletter_tag', 'complete_school_day', 'دوام_كامل',
    // R23R57: اليوم كله في المدرسة/من أول اليوم لآخره/
    // all school day/the whole school day/يوم كامل في
    // المدرسة/absent all day/غائب اليوم كله undefined.
    'اليوم_كله_في_المدرسة', 'من_أول_اليوم_لآخره',
    'all_school_day', 'the_whole_school_day',
    'يوم_كامل_في_المدرسة', 'absent_all_day',
    'غائب_اليوم_كله',
    // R23R58: اليوم بأكمله/كامل اليوم/full day absent/
    // غايب طول اليوم/من الصبح لآخر اليوم undefined.
    'اليوم_بأكمله', 'كامل_اليوم', 'full_day_absent',
    'غايب_طول_اليوم', 'من_الصبح_لآخر_اليوم',
    // R23R59: غايب اليوم كله/all day absent/ganzen Tag
    // abwesend undefined.
    'غايب_اليوم_كله', 'all_day_absent', 'whole_day_absent', 'absent_the_whole_day', 'ganzen_tag_abwesend', 'von_morgens_bis_abends', 'من_بداية_اليوم_لنهايته', 'كاملا_اليوم']
    .includes(t)) return 'full_day';
  return undefined;
}

const RESOLVED_WORDS = [
  'resolved', 'closed', 'done', 'completed', 'finished', 'rejected',
  'dismissed', 'erledigt', 'abgeschlossen', 'تم_الحل', 'تم_حلها',
  'محلول', 'محلولة', 'مغلق', 'مغلقة', 'منتهية', 'انتهت', 'مرفوضة',
  'مرفوض', 'تم_الإغلاق', 'تم_إغلاقها', 'أغلقت', 'تمت_المعالجة',
  // R23R31: German geschlossen/abgelehnt and تمت تسويتها counted
  // pending live.
  'geschlossen', 'abgelehnt', 'تمت_تسويتها',
  // R23R35: gelöst/behoben/تم إغلاق الشكوى counted pending live.
  'gelöst', 'geloest', 'behoben', 'تم_إغلاق_الشكوى',
  'أغلقت_الشكوى',
  // R23R36: تم التعامل معها counted pending live.
  'تم_التعامل_معها',
  // R23R37: تم حلها نهائيا counted pending live.
  'تم_حلها_نهائيا',
  // R23R38: تم حل الشكوى/انتهت الشكوى counted pending live.
  'تم_حل_الشكوى', 'أغلقت_نهائيا', 'انتهت_الشكوى',
  'تمت_معالجتها', 'عالجتها',
  // R23R38b: تم حل المشكلة/انحلت/gelöst worden counted pending.
  'تم_حل_المشكلة', 'انحلت', 'اتحلت', 'gelöst_worden',
  'erledigt_worden',
  // R23R39: أغلقناها/أغلقتها/قفلناها/خلصت الشكوى pending.
  'أغلقناها', 'أغلقتها', 'قفلناها', 'خلصت_الشكوى',
  // R23R40: أغلقناها نهائيا/قفلتها/خلصناها/تم قفل الشكوى/
  // geschlossen worden counted pending.
  'أغلقناها_نهائيا', 'قفلتها', 'خلصناها', 'تم_قفل_الشكوى',
  'geschlossen_worden', 'abgeschlossen_worden',
  // R23R41: اتقفلت/erledigt und geschlossen counted pending.
  'اتقفلت', 'erledigt_und_geschlossen',
  // R23R42: اتقفلت الشكوى/قفلنا الشكوى/erledigt und
  // abgeschlossen counted pending.
  'اتقفلت_الشكوى', 'قفلنا_الشكوى', 'erledigt_und_abgeschlossen',
  // R23R43: اتقفلت نهائيا/قفلنا الشكوى نهائيا/endgültig
  // geschlossen/abgeschlossen und erledigt counted pending.
  'اتقفلت_نهائيا', 'قفلنا_الشكوى_نهائيا',
  'endgültig_geschlossen', 'abgeschlossen_und_erledigt',
  // R23R44: تمت معالجتها وإغلاقها/اتعالجت واتقفلت/bearbeitet
  // und geschlossen counted pending.
  'تمت_معالجتها_وإغلاقها', 'اتعالجت_واتقفلت',
  'bearbeitet_und_geschlossen',
  // R23R45: تم حلها وإغلاقها/اتحلت واتقفلت/gelöst und
  // geschlossen counted pending.
  'تم_حلها_وإغلاقها', 'اتحلت_واتقفلت',
  'gelöst_und_geschlossen',
  // R23R46: اتحلت نهائيا/تم إغلاقها بعد الحل/abgeschlossen
  // und gelöst counted pending.
  'اتحلت_نهائيا', 'تم_إغلاقها_بعد_الحل',
  'abgeschlossen_und_gelöst',
  // R23R47: تم حلها وغلقها/resolved and closed/تم إنهاؤها
  // counted pending.
  'تم_حلها_وغلقها', 'أغلقت_بعد_الحل', 'resolved_and_closed',
  'closed_after_resolution', 'تم_إنهاؤها',
  'انتهت_وتم_إغلاقها',
  // R23R48: handled counted pending.
  'handled',
  // R23R49: settled counted pending.
  'settled', 'تمت_تسويتها_نهائيا', 'اتسوت', 'finally_resolved',
  'تم_إنهاء_الشكوى', 'انتهت_وتم_حلها',
  // R23R50: reconciled/تم التصالح/beigelegt counted pending.
  'تم_التصالح', 'reconciled', 'beigelegt',
  'gütlich_beigelegt', 'اتصالحوا', 'تمت_المصالحة',
  // R23R51: تمت التسوية/الشكوى اتقفلت counted pending.
  'تمت_التسوية', 'الشكوى_اتقفلت',
  // R23R52: تمت معالجة الشكوى/complaint closed counted pending.
  'تمت_معالجة_الشكوى', 'الشكوى_اتحلت', 'اتحلت_الشكوى',
  'complaint_closed', 'complaint_resolved',
  'beschwerde_erledigt', 'تم_غلق_الشكوى',
  // R23R53: complaint handled/erledigte Beschwerde pending.
  'complaint_handled', 'erledigte_beschwerde',
  // R23R54: Beschwerde gelöst/تم الرد على الشكوى/closed
  // complaint/شكوى منتهية/الشكوى انتهت/Beschwerde
  // abgeschlossen counted pending.
  'beschwerde_gelöst', 'تم_الرد_على_الشكوى',
  'closed_complaint', 'شكوى_منتهية', 'الشكوى_انتهت',
  'beschwerde_abgeschlossen',
  // R23R55: complaint solved/done/is resolved/تم التعامل
  // مع الشكوى/شكوى محلولة/Beschwerde ist erledigt pending.
  'complaint_solved', 'تم_التعامل_مع_الشكوى',
  'شكوى_محلولة', 'complaint_done', 'complaint_is_resolved',
  'resolved_complaint', 'beschwerde_ist_erledigt',
  'شكوى_تم_حلها',
  // R23R56: complaint fixed/تم إصلاح الشكوى/الشكوى
  // اتصلحت/Beschwerde behoben/Beschwerde gelöst worden/
  // issue resolved/تم حل المشكلة نهائيا/complaint
  // settled/شكوى تسوت/تمت تسوية الشكوى counted pending.
  'complaint_fixed', 'تم_إصلاح_الشكوى', 'الشكوى_اتصلحت',
  'beschwerde_behoben', 'beschwerde_gelöst_worden',
  'issue_resolved', 'تم_حل_المشكلة_نهائيا',
  'complaint_settled', 'شكوى_تسوت', 'تمت_تسوية_الشكوى',
  // R23R57: الشكوى خلصت/case closed/الموضوع اتحل/
  // problem sorted/المشكلة خلصت/issue sorted out pending.
  'الشكوى_خلصت', 'case_closed', 'الموضوع_اتحل',
  'problem_sorted', 'المشكلة_خلصت', 'issue_sorted_out',
  // R23R58: خلصنا الموضوع/الموضوع خلص/problem solved/
  // Problem gelöst/المشكلة اتحلت counted pending.
  'خلصنا_الموضوع', 'الموضوع_خلص', 'problem_solved',
  'problem_gelöst', 'المشكلة_اتحلت',
  // R23R59: خلص الموضوع/resolved already/problem behoben/
  // الموضوع اتقفل counted pending.
  'خلص_الموضوع', 'انتهى_الموضوع', 'اتحلت_المشكلة', 'الحل_تم', 'resolved_already', 'already_resolved', 'problem_behoben', 'تسوية_الموضوع', 'الموضوع_اتقفل', 'اتقفل_الموضوع', 'closed_already', 'already_closed',
  // R23R60: المشكلة انتهت/complaint is closed counted
  // pending.
  'المشكلة_انتهت', 'انتهت_المشكلة', 'complaint_is_closed',
  'beschwerde_geschlossen',
  // R23R61: انحلت المشكلة counted pending.
  'انحلت_المشكلة', 'المشكلة_انحلت', 'الشكوى_انحلت',
  // R23R62: حلينا المشكلة/الشكوى counted pending.
  'حلينا_المشكلة', 'حلينا_الشكوى',
  // R23R63: خلصنا الشكوى/complaint finished counted pending.
  'خلصنا_الشكوى', 'complaint_finished',
  // R23R64: أغلقنا الشكوى counted pending.
  'أغلقنا_الشكوى',
];

export function isParentComplaintResolved(rec: any): boolean {
  return RESOLVED_WORDS.includes(norm(rec?.status));
}

export function isActionPlanActive(rec: any): boolean {
  if (!rec || isHodRecordDeleted(rec)) return false;
  const t = norm(rec.status);
  if (!t) return true;
  if (RESOLVED_WORDS.includes(t)
    || ['منجزة', 'مكتملة', 'اكتملت', 'تم_إنهاؤها', 'حلت', 'تم', 'تمت',
      'منجز', 'مكتمل', 'انتهى', 'تم_الانتهاء',
      // R23R31: اكتمل/أنجز/أغلق/حُلت forms counted active live.
      'اكتمل', 'أنجز', 'تم_إنجازه', 'أغلق', 'حُلت', 'تم_حل_المشكلة',
      // R23R34: تم التنفيذ/نفذت/umgesetzt counted active live.
      'انتهت_المتابعة', 'أتمت', 'اكتملت_الخطة', 'تم_التنفيذ',
      // R23R35: أنجزت/تم إنجازها/خلصت/fertiggestellt counted
      // active live. (ملغي/متوقفة stay a product call.)
      'نفذت', 'umgesetzt', 'أنجزت', 'تم_إنجازها', 'خلصت',
      'fertiggestellt',
      // R23R36: أنجزتها/خلصناها/fertig/تم إنجاز الخطة counted
      // active live. (ملغي/متوقفة stay a product call.)
      'أنجزتها', 'خلصناها', 'fertig', 'تم_إنجاز_الخطة',
      // R23R37: خلصتها/أنهيتها counted active live.
      'خلصتها', 'أنهيتها',
      // R23R38: أنجزناها/كملناها counted active live.
      'أنجزناها', 'تم_إنجازها_بنجاح', 'انتهينا_منها', 'كملناها',
      'أكملتها',
      // R23R38b: أنهيناها/كملتها/تم تنفيذها/durchgeführt active.
      'أنهيناها', 'كملتها', 'تم_تنفيذها', 'نفذناها',
      'durchgeführt',
      // R23R39: أنجزناه/أكملناه/خلصناه/انتهينا منه/تم تنفيذ
      // الخطة/نفذتها counted active.
      'أنجزناه', 'أكملناه', 'خلصناه', 'انتهينا_منه',
      'تم_تنفيذ_الخطة', 'نفذتها',
      // R23R40: أنجزناها بالكامل/كملناه/أنهيناه/fertiggestellt
      // worden counted active.
      'أنجزناها_بالكامل', 'كملناه', 'أنهيناه',
      'تم_إنجازه_بالكامل', 'fertiggestellt_worden',
      'abgeschlossen_und_umgesetzt',
      // R23R41: خلصنا/تم تنفيذه counted active.
      'خلصنا', 'تم_تنفيذه',
      // R23R42: تم تنفيذ الخطة بالكامل/أنجزنا الخطة/
      // abgeschlossen und erledigt counted active.
      'تم_تنفيذ_الخطة_بالكامل', 'أنجزنا_الخطة',
      'abgeschlossen_und_erledigt',
      // R23R43: أنجزت الخطة/تم إنجاز الخطة/Plan abgeschlossen/
      // vollständig umgesetzt/نفذنا الخطة counted active.
      'أنجزت_الخطة', 'تم_إنجاز_الخطة', 'plan_abgeschlossen',
      'vollständig_umgesetzt', 'نفذنا_الخطة',
      // R23R44: Ziele erreicht/حققت أهدافها counted active.
      'ziele_erreicht', 'حققت_أهدافها',
      // R23R45: أهدافها تحققت/Alle Ziele erreicht/اكتملت
      // بنجاح counted active.
      'أهدافها_تحققت', 'alle_ziele_erreicht', 'اكتملت_بنجاح',
      // R23R46: انتهت بنجاح/خلصت بنجاح/erfolgreich
      // abgeschlossen/Ziele vollständig erreicht active.
      'انتهت_بنجاح', 'خلصت_بنجاح',
      'erfolgreich_abgeschlossen',
      'ziele_vollständig_erreicht',
      // R23R47: اكتملت الأهداف/goals achieved/أنجزت بنجاح/
      // completed successfully counted active.
      'اكتملت_الأهداف', 'تحققت_الأهداف', 'goals_achieved',
      'objectives_met', 'تم_تحقيق_الهدف', 'أنجزت_بنجاح',
      'completed_successfully', 'finished_successfully',
      // R23R48: انتهت الخطة counted active.
      'انتهت_الخطة',
      // R23R49: اكتملت الخطة بنجاح/plan completed active.
      'اكتملت_الخطة_بنجاح', 'تم_تنفيذها_بالكامل',
      'plan_completed', 'fully_implemented',
      'vollständig_durchgeführt', 'أنجزت_الخطة_بالكامل',
      'خلصت_الخطة',
      // R23R50: أنجزت بالكامل/done and dusted/خلصت تماما/
      // تمت بنجاح counted active.
      'أنجزت_بالكامل', 'done_and_dusted', 'خلصت_تماما',
      'تمت_بنجاح',
      // R23R51: انتهت تماما/fertig erledigt/all done/تمت
      // المهمة/task done counted active.
      'انتهت_تماما', 'fertig_erledigt', 'all_done',
      'تم_إنجازها_بالكامل', 'completed_fully', 'تمت_المهمة',
      'aufgabe_erledigt', 'task_done', 'finished_completely',
      // R23R52: خلصت المهمة/job done counted active.
      'خلصت_المهمة', 'أنهيت_المهمة', 'تم_تنفيذ_المهمة',
      'mission_accomplished', 'work_completed', 'job_done',
      'اكتملت_تماما', 'المهمة_خلصت', 'aufgabe_abgeschlossen',
      // R23R53: المهمة انتهت/task finished/تم إنجاز المهمة
      // counted active.
      'المهمة_انتهت', 'task_finished', 'تم_إنجاز_المهمة',
      // R23R54: انتهت المهمة/task completed/أنجزت المهمة/
      // action completed counted active.
      'انتهت_المهمة', 'task_completed', 'أنجزت_المهمة',
      'action_completed',
      // R23R55: action done/أنجز المهمة/completed task/
      // خلصنا المهمة/task is done/Aufgabe ist erledigt
      // counted active.
      'action_done', 'أنجز_المهمة', 'completed_task',
      'finished_task', 'خلصنا_المهمة', 'المهمة_خلصت_خلاص',
      'task_is_done', 'action_is_complete',
      'aufgabe_ist_erledigt', 'انجزنا_المهمة',
      // R23R56: action finished/المهمة أنجزت/task
      // accomplished/mission done/خلصنا الشغل/الشغل خلص/
      // Arbeit erledigt/Aufgabe fertig/action accomplished/
      // تم إنجاز العمل/العمل أنجز counted active.
      'action_finished', 'المهمة_أنجزت',
      'task_accomplished', 'mission_done', 'خلصنا_الشغل',
      'الشغل_خلص', 'arbeit_erledigt', 'aufgabe_fertig',
      'action_accomplished', 'تم_إنجاز_العمل',
      'العمل_أنجز',
      // R23R57: الشغلانة خلصت/اتعملت خلاص/erledigt und
      // fertig/executed already/task wrapped up/wrapped
      // up/انتهينا من الشغل counted active.
      'الشغلانة_خلصت', 'اتعملت_خلاص', 'erledigt_und_fertig',
      'executed_already', 'task_wrapped_up', 'wrapped_up',
      'انتهينا_من_الشغل',
      // R23R58: انتهينا/نفذنا/done already/already done/
      // completed already/انتهى الشغل counted active.
      'انتهينا', 'نفذنا', 'done_already',
      'already_done', 'completed_already', 'انتهى_الشغل',
      // R23R59: أنجزنا/finished already/work done/خلص
      // الشغل counted active.
      'أنجزنا', 'تم_الإنجاز', 'finished_already', 'already_finished', 'work_done', 'خلص_الشغل', 'خلصنا_منه',
      // R23R60: اكتمل العمل/work is done counted active.
      'اكتمل_العمل', 'العمل_اكتمل', 'work_is_done',
      'تم_إكمال_العمل', 'أكملنا_العمل', 'arbeit_fertig',
      // R23R61: تمت الخطة/العمل انتهى counted active.
      'تمت_الخطة', 'الخطة_اكتملت', 'العمل_انتهى',
      'انتهى_العمل', 'الخطة_خلصت', 'work_finished',
      'alles_erledigt', 'أنجز_العمل',
      // R23R62: plan done/تنفيذ الخطة تم counted active.
      'plan_done', 'تنفيذ_الخطة_تم',
      // R23R63: الخطة أنجزت/plan finished counted active.
      'الخطة_أنجزت', 'plan_finished',
      // R23R64: plan erledigt counted active.
      'plan_erledigt',
      // R23R65: خلصنا الخطة/plan fertig/completed plan
      // counted active.
      'خلصنا_الخطة', 'plan_fertig', 'completed_plan',
      // R23R66: أنهينا الخطة/الخطة انتهت/plan complete/
      // fertig mit dem Plan counted active.
      'أنهينا_الخطة', 'الخطة_انتهت', 'plan_complete',
      'fertig_mit_dem_plan',
      // R23R67: انتهينا/أكملنا الخطة/plan is done/
      // complete/finished/plan ist fertig/wurde
      // abgeschlossen counted active.
      'انتهينا_من_الخطة', 'أكملنا_الخطة', 'plan_is_done',
      'plan_is_complete', 'plan_is_finished',
      'plan_ist_fertig', 'die_plan_ist_fertig',
      'plan_wurde_abgeschlossen',
      // R23R68: أُنجزت/انجزت/تم إكمال الخطة/plan
      // executed/execution complete/fully done/
      // vollständig erledigt/komplett/ganz fertig active.
      'أُنجزت_الخطة', 'انجزت_الخطة', 'تم_إكمال_الخطة',
      'plan_executed', 'execution_complete', 'fully_done',
      'vollständig_erledigt', 'komplett_fertig',
      'ganz_fertig',
      // R23R69: أنهيت/أكملت الخطة/task complete/تم
      // الانتهاء من الخطة counted active.
      'أنهيت_الخطة', 'أكملت_الخطة', 'task_complete',
      'تم_الانتهاء_من_الخطة',
      // R23R70: تم إنهاء الخطة/mission/work complete
      // counted active.
      'تم_إنهاء_الخطة', 'mission_complete',
      'work_complete',
      // R23R71: plan accomplished/goal achieved active.
      'plan_accomplished', 'goal_achieved',
      // R23R72: target reached/ziel erreicht/goal
      // completed counted active.
      'target_reached', 'ziel_erreicht',
      'goal_completed',
      // R23R73: goal reached/ziel fertig/objective
      // completed/هدف تحقق counted active.
      'goal_reached', 'ziel_fertig',
      'objective_completed', 'هدف_تحقق',
      // R23R74: objective achieved/تحقق الهدف/target
      // met/ziel erfüllt counted active.
      'objective_achieved', 'تحقق_الهدف',
      'target_met', 'ziel_erfüllt',
      // R23R75: objective met/target achieved/goal met/
      // objective/target fulfilled counted active.
      'objective_met', 'target_achieved', 'goal_met',
      'objective_fulfilled', 'target_fulfilled',
      // R23R76: the plan is finished/done, plan/the plan
      // is ready, der plan ist fertig counted active.
      'the_plan_is_finished', 'the_plan_is_done',
      'plan_is_ready', 'the_plan_is_ready',
      'der_plan_ist_fertig']
      .includes(t)) return false;
  return true;
}
