// Bundle team E (2026-12-23): isHodRecordDeleted extracted verbatim
// (with its norm/boolish helpers) from hodRecordUtils so entry-graph
// importers (SchoolTodayCard, hodVisitMigration) no longer pull the
// whole 251 KB hodRecordUtils into the entry chunk. hodRecordUtils
// re-exports it, preserving the original API exactly.
import { isDeletedRecord } from './studentGroupGuards';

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

