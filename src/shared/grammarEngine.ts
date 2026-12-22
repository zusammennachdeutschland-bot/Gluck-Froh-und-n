import type {
  ExerciseSourceOrigin,
  GrammarContent,
  GrammarExample,
  GrammarExercise,
  GrammarExerciseType,
  GrammarPageImageRef,
  GrammarRule,
  LernstudioContentOrigin,
  LernstudioExercise,
  LernstudioSet,
  LernstudioSetKind
} from '../types/lernstudio.js';


// R23 R25: 'false'-string booleans are truthy — allowAnswerless and
// ignoreTrailingPunctuation must read them as false.
// R23 R40: synced flags 'نعم'/'١'/fullwidth (allowAnswerless) read
// false and 'لا'/'off'/'ｆａｌｓｅ'/'nein' (ignoreTrailingPunctuation)
// read unset — answerless exercises dropped, punctuation stripped
// against the exercise's own setting.
const grammarFlagKey = (v: unknown): string =>
  typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
        .replace(/ـ/g, '').replace(/[\u064B-\u065F\u0670]/g, '').trim().toLowerCase()
    : '';
const grammarFlag = (v: unknown): boolean =>
  v === true || v === 1 ||
  ['true', 'yes', 'on', '1', '١', 'نعم', 'أيوه', 'ايوه', 'ja'].includes(grammarFlagKey(v));
const grammarExplicitFalse = (v: unknown): boolean =>
  v === false || v === 0 ||
  ['false', 'no', 'off', '0', '٠', 'لا', 'nein'].includes(grammarFlagKey(v));
// R23 R37: source/origin/difficulty/lang spellings (' Generated ',
// ' Builtin ', 'صعب', 'ger') fell to original/teacher_created/medium/Ar.
const grammarKey = (v: unknown): string =>
  typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
        .trim().toLowerCase().replace(/[\s-]+/g, '_')
    : '';

export const VALID_GRAMMAR_EXERCISE_TYPES: readonly GrammarExerciseType[] = [
  'multiple_choice',
  'fill_blank',
  'correct_mistake',
  'choose_correct_sentence',
  'sentence_ordering',
  'short_answer'
];

// R23 R33: hyphen/space/fullwidth/Arabic type labels from AI or
// synced sets matched no exact check, so a fill-blank stored as
// multiple_choice (no options) and grammar content read as vocab.
const GRAMMAR_TYPE_ALIASES: Record<string, GrammarExerciseType> = {
  'اختيار_من_متعدد': 'multiple_choice',
  'أكمل_الفراغ': 'fill_blank',
  'املأ_الفراغ': 'fill_blank',
  'اختر_الجملة_الصحيحة': 'choose_correct_sentence',
  'ترتيب_الجملة': 'sentence_ordering',
  'إجابة_قصيرة': 'short_answer',
  der_die_das: 'multiple_choice',
  plural_match: 'multiple_choice',
  sentence_builder: 'sentence_ordering',
  // R50: AI/synced type labels (mcq/Lückentext/gap-fill/Satzbau)
  // matched nothing, so the exercise stored as vocab/no-options.
  mcq: 'multiple_choice', mc: 'multiple_choice',
  'lückentext': 'fill_blank', lueckentext: 'fill_blank',
  gap_fill: 'fill_blank', fill_in_the_blank: 'fill_blank',
  fill_in_blank: 'fill_blank',
  word_order: 'sentence_ordering', ordering: 'sentence_ordering',
  satzbau: 'sentence_ordering', kurzantwort: 'short_answer',
  // R51: single-choice/Lücke/Ergänzen/Wortstellung/Freitext/أكمل/
  // ترتيب الجمل matched nothing (matching/true-false still no type).
  single_choice: 'multiple_choice', multiple_choice_question: 'multiple_choice',
  'lücke': 'fill_blank', luecke: 'fill_blank',
  'ergänzen': 'fill_blank', 'ergänze': 'fill_blank',
  fill_the_blank: 'fill_blank', fill_the_gaps: 'fill_blank', gap_text: 'fill_blank',
  satzordnung: 'sentence_ordering', wortstellung: 'sentence_ordering',
  build_a_sentence: 'sentence_ordering',
  freitext: 'short_answer', open_question: 'short_answer',
  correct_the_mistake: 'correct_mistake', error_correction: 'correct_mistake',
  choose_the_correct_sentence: 'choose_correct_sentence',
  'أكمل': 'fill_blank', 'ترتيب_الجمل': 'sentence_ordering',
  // R52: cloze/Satz bilden/offene Frage/Fehler korrigieren/
  // اختر الإجابة الصحيحة/رتب الكلمات matched nothing
  // (matching/true-false still have no type — integrator partial).
  cloze: 'fill_blank', cloze_test: 'fill_blank',
  satz_bilden: 'sentence_ordering', 'sätze_ordnen': 'sentence_ordering',
  saetze_ordnen: 'sentence_ordering', 'wörter_ordnen': 'sentence_ordering',
  woerter_ordnen: 'sentence_ordering',
  offene_frage: 'short_answer',
  fehler_korrigieren: 'correct_mistake',
  korrigiere_den_fehler: 'correct_mistake',
  fehler_finden: 'correct_mistake',
  'richtigen_satz_wählen': 'choose_correct_sentence',
  'wähle_den_richtigen_satz': 'choose_correct_sentence',
  waehle_den_richtigen_satz: 'choose_correct_sentence',
  'اختر_الإجابة_الصحيحة': 'multiple_choice',
  'رتب_الكلمات': 'sentence_ordering',
  // R53: Lückensätze/Satzergänzung/Ergänze den Satz/ترتيب الكلمات/
  // أكمل الجملة/سؤال مفتوح/sentence ordering/Fehlerkorrektur/
  // Wähle die richtige Antwort/MC question matched nothing
  // (matching/true-false still have no type — integrator partial).
  'lückensätze': 'fill_blank', lueckensaetze: 'fill_blank',
  'satzergänzung': 'fill_blank', satzergaenzung: 'fill_blank',
  'ergänze_den_satz': 'fill_blank', ergaenze_den_satz: 'fill_blank',
  'fülle_die_lücke_aus': 'fill_blank', fuelle_die_luecke_aus: 'fill_blank',
  'ترتيب_الكلمات': 'sentence_ordering',
  'أكمل_الجملة': 'fill_blank', 'سؤال_مفتوح': 'short_answer',
  sentence_ordering: 'sentence_ordering',
  word_order_exercise: 'sentence_ordering',
  fehlerkorrektur: 'correct_mistake',
  'wähle_die_richtige_antwort': 'multiple_choice',
  waehle_die_richtige_antwort: 'multiple_choice',
  'richtige_antwort_wählen': 'multiple_choice',
  'antwort_wählen': 'multiple_choice',
  mc_question: 'multiple_choice',
  // R54: Satzbildung/Bilde Sätze/Ordne die Wörter/إعادة ترتيب الجمل/
  // Korrigiere den Satz/Ergänze die Lücken/أكمل الفراغات/free
  // answer/Multiple Choice Frage/Ankreuzaufgabe matched nothing
  // (matching/true-false still have no type — integrator partial).
  satzbildung: 'sentence_ordering',
  'bilde_sätze': 'sentence_ordering', bilde_saetze: 'sentence_ordering',
  'ordne_die_wörter': 'sentence_ordering', ordne_die_woerter: 'sentence_ordering',
  'إعادة_ترتيب_الجمل': 'sentence_ordering',
  korrigiere_den_satz: 'correct_mistake',
  'ergänze_die_lücken': 'fill_blank', ergaenze_die_luecken: 'fill_blank',
  'أكمل_الفراغات': 'fill_blank',
  free_answer: 'short_answer',
  multiple_choice_frage: 'multiple_choice',
  ankreuzaufgabe: 'multiple_choice',
  // R55: Lückensatz/إكمال الفراغ/Kreuze an/complete the sentence/
  // صحح الجملة/إجابة مفتوحة matched nothing (matching/true-false
  // still have no type — integrator partial).
  'lückensatz': 'fill_blank', lueckensatz: 'fill_blank',
  'satzlücke': 'fill_blank', 'wortlücke': 'fill_blank',
  'إكمال_الفراغ': 'fill_blank', 'املأ_الفراغات': 'fill_blank',
  'ergänze_den_text': 'fill_blank', ergaenze_den_text: 'fill_blank',
  'أكمل_النص': 'fill_blank',
  sentence_completion: 'fill_blank', complete_the_sentence: 'fill_blank',
  'vervollständige_den_satz': 'fill_blank', vervollstaendige_den_satz: 'fill_blank',
  'اختر_الإجابة': 'multiple_choice', 'اختر_من_متعدد': 'multiple_choice',
  choose_the_answer: 'multiple_choice', pick_the_correct_answer: 'multiple_choice',
  'wähle_aus': 'multiple_choice', waehle_aus: 'multiple_choice',
  kreuze_an: 'multiple_choice', ankreuzen: 'multiple_choice',
  'رتب_الجملة': 'sentence_ordering', ordne_den_satz: 'sentence_ordering',
  correct_the_sentence: 'correct_mistake',
  verbessere_den_satz: 'correct_mistake', 'صحح_الجملة': 'correct_mistake',
  open_answer: 'short_answer', freie_antwort: 'short_answer',
  'إجابة_مفتوحة': 'short_answer',
  // R56: Lückentextaufgabe/Ergänze die Sätze/اختر الصواب/circle the
  // correct answer/Ordne die Sätze/تصحيح الخطأ/short response
  // matched nothing (matching/true-false still no type).
  'lückentextaufgabe': 'fill_blank', lueckentextaufgabe: 'fill_blank',
  'ergänzungsaufgabe': 'fill_blank', ergaenzungsaufgabe: 'fill_blank',
  'ergänze_die_sätze': 'fill_blank', ergaenze_die_saetze: 'fill_blank',
  'fülle_die_lücken_aus': 'fill_blank', fuelle_die_luecken_aus: 'fill_blank',
  'füllen_sie_die_lücken_aus': 'fill_blank',
  'أكمل_الجمل': 'fill_blank', 'إكمال_الجمل': 'fill_blank',
  'تعبئة_الفراغات': 'fill_blank',
  'اختر_الصواب': 'multiple_choice', 'الاختيار_من_متعدد': 'multiple_choice',
  'ضع_علامة_على_الإجابة_الصحيحة': 'multiple_choice',
  'ضع_دائرة_حول_الإجابة_الصحيحة': 'multiple_choice',
  circle_the_correct_answer: 'multiple_choice',
  tick_the_correct_answer: 'multiple_choice',
  mark_the_correct_answer: 'multiple_choice',
  richtiges_ankreuzen: 'multiple_choice', kreuz_an: 'multiple_choice',
  ordne_die_sätze: 'sentence_ordering', ordne_die_saetze: 'sentence_ordering',
  'sätze_in_die_richtige_reihenfolge_bringen': 'sentence_ordering',
  put_the_words_in_order: 'sentence_ordering',
  reorder_the_sentence: 'sentence_ordering',
  'تصحيح_الخطأ': 'correct_mistake', find_the_mistake: 'correct_mistake',
  short_response: 'short_answer', open_response: 'short_answer',
  freie_textantwort: 'short_answer', 'اكتب_إجابة_قصيرة': 'short_answer',
  // R57: Lücken ausfüllen/complete the sentences/اختر/choose the
  // correct answer/رتب الجمل/answer the question matched nothing
  // (matching/true-false still no type — integrator partial).
  'lücken_ausfüllen': 'fill_blank', luecken_ausfuellen: 'fill_blank',
  'vervollständige_die_sätze': 'fill_blank',
  vervollstaendige_die_saetze: 'fill_blank',
  complete_the_sentences: 'fill_blank',
  'املأ_الفراغات_بالكلمة_المناسبة': 'fill_blank',
  'اختر': 'multiple_choice', 'اختر_من_بين_الإجابات': 'multiple_choice',
  choose_the_correct_answer: 'multiple_choice',
  select_the_correct_answer: 'multiple_choice',
  'wähle_die_richtige_antwort_aus': 'multiple_choice',
  waehle_die_richtige_antwort_aus: 'multiple_choice',
  'kreuze_die_richtige_antwort_an': 'multiple_choice',
  'ضع_علامة_صح_على_الإجابة_الصحيحة': 'multiple_choice',
  'bringe_die_wörter_in_die_richtige_reihenfolge': 'sentence_ordering',
  bringe_die_woerter_in_die_richtige_reihenfolge: 'sentence_ordering',
  'رتب_الجمل': 'sentence_ordering', 'رتّب_الجمل': 'sentence_ordering',
  arrange_the_words: 'sentence_ordering',
  order_the_sentences: 'sentence_ordering',
  'ordne_die_wörter_zu_sätzen': 'sentence_ordering',
  ordne_die_woerter_zu_saetzen: 'sentence_ordering',
  'كون_جملة': 'sentence_ordering', 'كوّن_جملا': 'sentence_ordering',
  make_sentences: 'sentence_ordering', form_sentences: 'sentence_ordering',
  fix_the_mistake: 'correct_mistake',
  beantworte_die_frage: 'short_answer',
  'أجب_عن_السؤال': 'short_answer', answer_the_question: 'short_answer',
  schreibe_einen_satz: 'short_answer', 'اكتب_جملة': 'short_answer',
  write_a_sentence: 'short_answer',
  // R58: Setze das richtige Wort ein/fill in the blanks/ضع الكلمة
  // المناسبة/اختر من الاختيارات/reorder the sentences/كون جملا/
  // Finde den Fehler/answer the questions matched nothing
  // (matching/true-false still no type — integrator partial).
  'setze_das_richtige_wort_ein': 'fill_blank',
  fill_in_the_blanks: 'fill_blank', fill_in_the_missing_words: 'fill_blank',
  'ضع_الكلمة_المناسبة': 'fill_blank',
  'اختر_من_الاختيارات': 'multiple_choice',
  'bringe_in_die_richtige_reihenfolge': 'sentence_ordering',
  reorder_the_sentences: 'sentence_ordering',
  'رتب_الكلمات_لتكوين_جملة': 'sentence_ordering',
  'كون_جملا': 'sentence_ordering', make_a_sentence: 'sentence_ordering',
  'finde_den_fehler': 'correct_mistake',
  'صحح_الخطأ': 'correct_mistake', 'اكتشف_الخطأ': 'correct_mistake',
  beantworte_die_fragen: 'short_answer',
  'أجب_عن_الأسئلة': 'short_answer', answer_the_questions: 'short_answer',
  schreibe_sätze: 'short_answer', 'اكتب_جملا': 'short_answer',
  write_sentences: 'short_answer',
  // R59: Ergänze den fehlenden Artikel/Ordne die Sätze in die
  // richtige Reihenfolge/اختر الإجابة المناسبة/choose the right
  // answer/fill in the gap matched nothing (matching/true-false
  // still have no type — integrator partial).
  'ergänze_den_fehlenden_artikel': 'fill_blank',
  ergaenze_den_fehlenden_artikel: 'fill_blank',
  'ordne_die_sätze_in_die_richtige_reihenfolge': 'sentence_ordering',
  ordne_die_saetze_in_die_richtige_reihenfolge: 'sentence_ordering',
  beantworte_die_frage_in_einem_satz: 'short_answer',
  'اختر_الإجابة_المناسبة': 'multiple_choice',
  'صحح_الجملة_الخاطئة': 'correct_mistake',
  'أجب_في_جملة_كاملة': 'short_answer',
  choose_the_right_answer: 'multiple_choice',
  fill_in_the_gap: 'fill_blank',
  // R60: Ergänze das fehlende Wort/Setze den richtigen Artikel ein/
  // اكتب جملة كاملة/put the sentences in order/Wähle den richtigen
  // Artikel/اختر الكلمة الصحيحة matched nothing (matching/true-false
  // still have no type — integrator partial).
  'ergänze_das_fehlende_wort': 'fill_blank',
  ergaenze_das_fehlende_wort: 'fill_blank',
  'ergänze_die_fehlenden_wörter': 'fill_blank',
  ergaenze_die_fehlenden_woerter: 'fill_blank',
  'setze_den_richtigen_artikel_ein': 'fill_blank',
  'اكتب_جملة_كاملة': 'short_answer',
  put_the_sentences_in_order: 'sentence_ordering',
  'wähle_den_richtigen_artikel': 'multiple_choice',
  waehle_den_richtigen_artikel: 'multiple_choice',
  'اختر_الكلمة_الصحيحة': 'multiple_choice',
  choose_the_correct_word: 'multiple_choice',
  // R61: رتّب الكلمات/ضع علامة صح/Markiere/Unterstreiche/ضع خطا
  // تحت/underline/اختر من بين الأقواس matched nothing (matching/
  // true-false still have no type — integrator partial).
  'رتّب_الكلمات': 'sentence_ordering',
  'رتّب_الكلمات_التالية': 'sentence_ordering',
  'ضع_علامة_صح': 'multiple_choice',
  'markiere_die_richtige_antwort': 'multiple_choice',
  'unterstreiche_das_richtige_wort': 'multiple_choice',
  'unterstreiche_die_richtige_antwort': 'multiple_choice',
  'ضع_خطا_تحت_الكلمة_الصحيحة': 'multiple_choice',
  underline_the_correct_word: 'multiple_choice',
  underline_the_right_answer: 'multiple_choice',
  'اختر_من_بين_الأقواس': 'multiple_choice',
  choose_from_the_brackets: 'multiple_choice',
  // R62: رتّب الحروف/Kreise … ein/اختر الإجابة من الأقواس/
  // Wähle aus den Klammern/choose the word in brackets.
  'رتّب_الحروف': 'sentence_ordering',
  'kreise_die_richtige_antwort_ein': 'multiple_choice',
  'اختر_الإجابة_من_الأقواس': 'multiple_choice',
  'wähle_aus_den_klammern': 'multiple_choice',
  choose_the_word_in_brackets: 'multiple_choice',
  // R63: ضع خطا تحت الإجابة الصحيحة/underline the correct answer/
  // ضع الكلمة المناسبة في الفراغ/Setze das passende Wort ein.
  'ضع_خطا_تحت_الإجابة_الصحيحة': 'multiple_choice',
  underline_the_correct_answer: 'multiple_choice',
  'ضع_الكلمة_المناسبة_في_الفراغ': 'fill_blank',
  setze_das_passende_wort_ein: 'fill_blank',
  // R64: اختر الإجابة الصحيحة من بين القوسين/أكمل الفراغ بالكلمة
  // المناسبة/Fülle die Lücke/Ergänze den Satz mit dem passenden Wort.
  'اختر_الإجابة_الصحيحة_من_بين_القوسين': 'multiple_choice',
  'أكمل_الفراغ_بالكلمة_المناسبة': 'fill_blank',
  'fülle_die_lücke_mit_dem_passenden_wort': 'fill_blank',
  fuelle_die_luecke_mit_dem_passenden_wort: 'fill_blank',
  'ergänze_den_satz_mit_dem_passenden_wort': 'fill_blank',
  ergaenze_den_satz_mit_dem_passenden_wort: 'fill_blank',
  complete_the_sentence_with_the_correct_word: 'fill_blank',
  // R65: اختر الإجابة الصحيحة من الاختيارات/Wähle die passende
  // Antwort aus/Setze das richtige Wort in die Lücke ein.
  'اختر_الإجابة_الصحيحة_من_الاختيارات': 'multiple_choice',
  'wähle_die_passende_antwort_aus': 'multiple_choice',
  waehle_die_passende_antwort_aus: 'multiple_choice',
  'اختر_الكلمة_الصحيحة_لإكمال_الجملة': 'multiple_choice',
  'setze_das_richtige_wort_in_die_lücke_ein': 'fill_blank',
  setze_das_richtige_wort_in_die_luecke_ein: 'fill_blank',
  fill_in_the_blank_with_the_correct_word: 'fill_blank',
  'أكمل_الجملة_بالكلمة_الصحيحة': 'fill_blank',
  // R66: اختر الإجابة المناسبة من الاختيارات/حدد الإجابة الصحيحة/
  // Ergänze die Lücke mit dem richtigen Wort/املأ الفراغ بالكلمة الصحيحة.
  'اختر_الإجابة_المناسبة_من_الاختيارات': 'multiple_choice',
  'حدد_الإجابة_الصحيحة': 'multiple_choice',
  complete_the_blank_with_the_correct_word: 'fill_blank',
  'املأ_الفراغ_بالكلمة_الصحيحة': 'fill_blank',
  // R67: اختر الكلمة المناسبة من الاختيارات/Choose the correct
  // answer from the options/Ergänze den Satz mit dem richtigen Wort.
  'اختر_الكلمة_المناسبة_من_الاختيارات': 'multiple_choice',
  choose_the_correct_answer_from_the_options: 'multiple_choice',
  'ergänze_den_satz_mit_dem_richtigen_wort': 'fill_blank',
  ergaenze_den_satz_mit_dem_richtigen_wort: 'fill_blank',
  'أكمل_الجملة_بالكلمة_المناسبة': 'fill_blank',
  fill_in_the_blank_with_the_right_word: 'fill_blank',
  // R68: اختر الإجابة الصحيحة من بين الاختيارات/Wähle die richtige
  // Antwort aus den Optionen/Ergänze die Lücke mit dem passenden Wort.
  'اختر_الإجابة_الصحيحة_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الكلمة_الصحيحة_من_الاختيارات': 'multiple_choice',
  'wähle_die_richtige_antwort_aus_den_optionen': 'multiple_choice',
  waehle_die_richtige_antwort_aus_den_optionen: 'multiple_choice',
  'ergänze_die_lücke_mit_dem_passenden_wort': 'fill_blank',
  ergaenze_die_luecke_mit_dem_passenden_wort: 'fill_blank',
  choose_the_right_word_to_complete_the_sentence: 'fill_blank',
  // R69: اختر الجواب الصحيح من الخيارات/Wähle die passende
  // Antwort/Ergänze die Lücke mit der richtigen Form.
  'اختر_الجواب_الصحيح_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_المناسبة_من_الخيارات': 'multiple_choice',
  'wähle_die_passende_antwort': 'multiple_choice',
  waehle_die_passende_antwort: 'multiple_choice',
  'ergänze_die_lücke_mit_der_richtigen_form': 'fill_blank',
  ergaenze_die_luecke_mit_der_richtigen_form: 'fill_blank',
  complete_the_sentence_with_the_right_word: 'fill_blank',
  // R70: اختر الجواب المناسب من الخيارات/Wähle die richtige
  // Lösung/Ergänze die Lücke mit der passenden Form.
  'اختر_الجواب_المناسب_من_الخيارات': 'multiple_choice',
  'اختر_الكلمة_المناسبة_لإكمال_الجملة': 'multiple_choice',
  'wähle_die_richtige_lösung': 'multiple_choice',
  waehle_die_richtige_loesung: 'multiple_choice',
  'ergänze_die_lücke_mit_der_passenden_form': 'fill_blank',
  ergaenze_die_luecke_mit_der_passenden_form: 'fill_blank',
  fill_in_the_blank_with_the_correct_form: 'fill_blank',
  // R71: اختر الجواب المناسب من بين الاختيارات/Wähle die passende
  // Lösung/Ergänze die Lücke mit der korrekten Form.
  'اختر_الجواب_المناسب_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الصحيحة_لإكمال_الجملة': 'multiple_choice',
  'wähle_die_passende_lösung': 'multiple_choice',
  waehle_die_passende_loesung: 'multiple_choice',
  'ergänze_die_lücke_mit_der_korrekten_form': 'fill_blank',
  ergaenze_die_luecke_mit_der_korrekten_form: 'fill_blank',
  fill_in_the_blank_with_the_right_form: 'fill_blank',
  // R72: اختر الجواب الصحيح من بين الخيارات/Wähle die korrekte
  // Antwort/Ergänze die Lücke mit dem korrekten Wort.
  'اختر_الجواب_الصحيح_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_المناسبة_لإكمال_الجملة': 'multiple_choice',
  'wähle_die_korrekte_antwort': 'multiple_choice',
  waehle_die_korrekte_antwort: 'multiple_choice',
  'wähle_die_korrekte_lösung': 'multiple_choice',
  waehle_die_korrekte_loesung: 'multiple_choice',
  'ergänze_die_lücke_mit_dem_korrekten_wort': 'fill_blank',
  ergaenze_die_luecke_mit_dem_korrekten_wort: 'fill_blank',
  choose_the_correct_answer_to_complete_the_sentence: 'multiple_choice',
  // R73: اختر الجواب المناسب من بين الخيارات/Ergänze die Lücke
  // mit der korrekten Antwort.
  'اختر_الجواب_المناسب_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_المناسبة_من_بين_الخيارات': 'multiple_choice',
  'ergänze_die_lücke_mit_der_korrekten_antwort': 'fill_blank',
  ergaenze_die_luecke_mit_der_korrekten_antwort: 'fill_blank',
  'ergänze_die_lücke_mit_der_passenden_antwort': 'fill_blank',
  ergaenze_die_luecke_mit_der_passenden_antwort: 'fill_blank',
  choose_the_suitable_answer_to_complete_the_sentence: 'multiple_choice',
  // R74: اختر الجواب الأصح من بين الخيارات/Ergänze die Lücke
  // mit der richtigen Antwort.
  'اختر_الجواب_الأصح_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأصح_من_بين_الخيارات': 'multiple_choice',
  'ergänze_die_lücke_mit_der_richtigen_antwort': 'fill_blank',
  ergaenze_die_luecke_mit_der_richtigen_antwort: 'fill_blank',
  'ergänze_die_lücke_mit_dem_richtigen_wort': 'fill_blank',
  ergaenze_die_luecke_mit_dem_richtigen_wort: 'fill_blank',
  select_the_correct_answer_to_complete_the_sentence: 'multiple_choice',
  fill_in_the_blank_with_the_correct_answer: 'fill_blank',
  // R75: اختر الجواب الأفضل من بين الخيارات/Wähle die beste Antwort.
  'اختر_الجواب_الأفضل_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأفضل_من_بين_الخيارات': 'multiple_choice',
  'اختر_أفضل_جواب_من_بين_الخيارات': 'multiple_choice',
  select_the_best_answer_to_complete_the_sentence: 'multiple_choice',
  choose_the_best_answer_from_the_options: 'multiple_choice',
  fill_in_the_blank_with_the_best_answer: 'fill_blank',
  // R76: اختر الجواب الصحيح من الاختيارات/Wähle die richtige Antwort
  // aus den Möglichkeiten/Select the correct answer from the options.
  'اختر_الجواب_الصحيح_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الصحيح_من_بين_الاختيارات': 'multiple_choice',
  'wähle_die_richtige_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_richtige_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  select_the_correct_answer_from_the_options: 'multiple_choice',
  // R77: اختر الإجابة الأصح من بين الاختيارات/Wähle die passendste Antwort.
  'اختر_الإجابة_الأصح_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأصح_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأصح_من_بين_الاختيارات': 'multiple_choice',
  select_the_most_correct_answer_from_the_options: 'multiple_choice',
  choose_the_most_appropriate_answer: 'multiple_choice',
  // R78: اختر الجواب الأصح من الاختيارات/Wähle die korrekteste Antwort.
  'اختر_الجواب_الأصح_من_الاختيارات': 'multiple_choice',
  'wähle_die_korrekteste_antwort': 'multiple_choice',
  waehle_die_korrekteste_antwort: 'multiple_choice',
  'wähle_die_korrekteste_antwort_aus': 'multiple_choice',
  waehle_die_korrekteste_antwort_aus: 'multiple_choice',
  'wähle_die_korrekteste_antwort_aus_den_optionen': 'multiple_choice',
  waehle_die_korrekteste_antwort_aus_den_optionen: 'multiple_choice',
  // R79: اختر الإجابة الأدق من بين الاختيارات/Wähle die genaueste Antwort.
  'wähle_die_genaueste_antwort': 'multiple_choice',
  waehle_die_genaueste_antwort: 'multiple_choice',
  'wähle_die_genaueste_antwort_aus': 'multiple_choice',
  waehle_die_genaueste_antwort_aus: 'multiple_choice',
  'wähle_die_genaueste_antwort_aus_den_optionen': 'multiple_choice',
  waehle_die_genaueste_antwort_aus_den_optionen: 'multiple_choice',
  // R80: اختر الجواب الأدق من بين الاختيارات/Wähle die präziseste Antwort.
  'wähle_die_präziseste_antwort': 'multiple_choice',
  waehle_die_praeziseste_antwort: 'multiple_choice',
  'wähle_die_präziseste_antwort_aus': 'multiple_choice',
  waehle_die_praeziseste_antwort_aus: 'multiple_choice',
  'wähle_die_präziseste_antwort_aus_den_optionen': 'multiple_choice',
  waehle_die_praeziseste_antwort_aus_den_optionen: 'multiple_choice',
  // R81: اختر الإجابة الأوضح من بين الاختيارات/Wähle die klarste Antwort.
  'اختر_الإجابة_الأوضح_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأوضح_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأوضح_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأوضح_من_الاختيارات': 'multiple_choice',
  'wähle_die_klarste_antwort': 'multiple_choice',
  waehle_die_klarste_antwort: 'multiple_choice',
  'wähle_die_klarste_antwort_aus': 'multiple_choice',
  waehle_die_klarste_antwort_aus: 'multiple_choice',
  'wähle_die_klarste_antwort_aus_den_optionen': 'multiple_choice',
  waehle_die_klarste_antwort_aus_den_optionen: 'multiple_choice',
  // R82: اختر الجواب الأوضح من بين الاختيارات (R81)/Wähle die deutlichste Antwort.
  'wähle_die_deutlichste_antwort': 'multiple_choice',
  waehle_die_deutlichste_antwort: 'multiple_choice',
  'wähle_die_deutlichste_antwort_aus': 'multiple_choice',
  waehle_die_deutlichste_antwort_aus: 'multiple_choice',
  'wähle_die_deutlichste_antwort_aus_den_optionen': 'multiple_choice',
  waehle_die_deutlichste_antwort_aus_den_optionen: 'multiple_choice',
  // R83: اختر الإجابة الأبسط من بين الاختيارات/Wähle die einfachste Antwort.
  'wähle_die_einfachste_antwort': 'multiple_choice',
  waehle_die_einfachste_antwort: 'multiple_choice',
  'wähle_die_einfachste_antwort_aus': 'multiple_choice',
  waehle_die_einfachste_antwort_aus: 'multiple_choice',
  'wähle_die_einfachste_antwort_aus_den_optionen': 'multiple_choice',
  waehle_die_einfachste_antwort_aus_den_optionen: 'multiple_choice',
  // R84: اختر الجواب الأبسط من بين الاختيارات (R83)/Wähle die leichteste Antwort.
  'wähle_die_leichteste_antwort': 'multiple_choice',
  waehle_die_leichteste_antwort: 'multiple_choice',
  'wähle_die_leichteste_antwort_aus': 'multiple_choice',
  waehle_die_leichteste_antwort_aus: 'multiple_choice',
  'wähle_die_leichteste_antwort_aus_den_optionen': 'multiple_choice',
  waehle_die_leichteste_antwort_aus_den_optionen: 'multiple_choice',
  // R85: اختر الإجابة الأسهل من بين الاختيارات/Wähle die unkomplizierteste Antwort.
  'wähle_die_unkomplizierteste_antwort': 'multiple_choice',
  waehle_die_unkomplizierteste_antwort: 'multiple_choice',
  'wähle_die_unkomplizierteste_antwort_aus': 'multiple_choice',
  waehle_die_unkomplizierteste_antwort_aus: 'multiple_choice',
  'wähle_die_unkomplizierteste_antwort_aus_den_optionen': 'multiple_choice',
  waehle_die_unkomplizierteste_antwort_aus_den_optionen: 'multiple_choice',
  // R86: اختر الإجابة الأنسب من بين الاختيارات/Wähle die passendste Antwort.
  'wähle_die_passendste_antwort': 'multiple_choice',
  waehle_die_passendste_antwort: 'multiple_choice',
  'wähle_die_passendste_antwort_aus': 'multiple_choice',
  waehle_die_passendste_antwort_aus: 'multiple_choice',
  'wähle_die_passendste_antwort_aus_den_optionen': 'multiple_choice',
  waehle_die_passendste_antwort_aus_den_optionen: 'multiple_choice',  // R87: اختر الإجابة الأقرب من بين الاختيارات/Wähle die nächstliegende Antwort.
  'wähle_die_nächstliegende_antwort': 'multiple_choice',
  waehle_die_naechstliegende_antwort: 'multiple_choice',
  'wähle_die_nächstliegende_antwort_aus': 'multiple_choice',
  waehle_die_naechstliegende_antwort_aus: 'multiple_choice',
  'wähle_die_nächstliegende_antwort_aus_den_optionen': 'multiple_choice',
  waehle_die_naechstliegende_antwort_aus_den_optionen: 'multiple_choice',
  // R90: اختر الإجابة الأقرب (bare/الجواب)/Wähle die zutreffendste Antwort.
  'اختر_الإجابة_الأقرب': 'multiple_choice',
  'اختر_الجواب_الأقرب': 'multiple_choice',
  'wähle_die_zutreffendste_antwort': 'multiple_choice',
  waehle_die_zutreffendste_antwort: 'multiple_choice',
  'wähle_die_zutreffendste_antwort_aus': 'multiple_choice',
  waehle_die_zutreffendste_antwort_aus: 'multiple_choice',
  'wähle_die_zutreffendste_antwort_aus_den_optionen': 'multiple_choice',
  waehle_die_zutreffendste_antwort_aus_den_optionen: 'multiple_choice',
  // R91: اختر الجواب الأقرب (bare, kin of R90)/Wähle die richtigste Antwort.
  'wähle_die_richtigste_antwort': 'multiple_choice',
  waehle_die_richtigste_antwort: 'multiple_choice',
  'wähle_die_richtigste_antwort_aus': 'multiple_choice',
  waehle_die_richtigste_antwort_aus: 'multiple_choice',
  'wähle_die_richtigste_antwort_aus_den_optionen': 'multiple_choice',
  waehle_die_richtigste_antwort_aus_den_optionen: 'multiple_choice',
  // R92: اختر الجواب الأدق (bare kin)/Wähle die beste Antwort.
  'اختر_الجواب_الأدق': 'multiple_choice',
  'اختر_الإجابة_الأدق': 'multiple_choice',
  'wähle_die_beste_antwort': 'multiple_choice',
  waehle_die_beste_antwort: 'multiple_choice',
  'wähle_die_beste_antwort_aus': 'multiple_choice',
  waehle_die_beste_antwort_aus: 'multiple_choice',
  'wähle_die_beste_antwort_aus_den_optionen': 'multiple_choice',
  waehle_die_beste_antwort_aus_den_optionen: 'multiple_choice',
  // R93: اختر الجواب الأوضح (bare kin; من بين الاختيارات since R81)/
  // Wähle die klarste Antwort (since R81).
  'اختر_الجواب_الأوضح': 'multiple_choice',
  'اختر_الإجابة_الأوضح': 'multiple_choice',
  // R94: اختر الجواب الأبسط (bare kin; من بين الاختيارات since R83)/
  // Wähle die einfachste Antwort (since R83).
  'اختر_الجواب_الأبسط': 'multiple_choice',
  'اختر_الإجابة_الأبسط': 'multiple_choice',
  // R95: اختر الجواب الأقصر kin/Wähle die kürzeste Antwort kin.
  'اختر_الجواب_الأقصر': 'multiple_choice',
  'اختر_الإجابة_الأقصر': 'multiple_choice',
  'اختر_الجواب_الأقصر_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأقصر_من_الاختيارات': 'multiple_choice',
  'wähle_die_kürzeste_antwort': 'multiple_choice',
  waehle_die_kuerzeste_antwort: 'multiple_choice',
  'wähle_die_kürzeste_antwort_aus': 'multiple_choice',
  waehle_die_kuerzeste_antwort_aus: 'multiple_choice',
  'wähle_die_kürzeste_antwort_aus_den_optionen': 'multiple_choice',
  // R96: اختر الجواب الأطول kin/Wähle die längste Antwort kin.
  'اختر_الجواب_الأطول': 'multiple_choice',
  'اختر_الإجابة_الأطول': 'multiple_choice',
  'اختر_الجواب_الأطول_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأطول_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأطول_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأطول_من_الاختيارات': 'multiple_choice',
  'wähle_die_längste_antwort': 'multiple_choice',
  waehle_die_laengste_antwort: 'multiple_choice',
  'wähle_die_längste_antwort_aus': 'multiple_choice',
  waehle_die_laengste_antwort_aus: 'multiple_choice',
  'wähle_die_längste_antwort_aus_den_optionen': 'multiple_choice',
  // R97: اختر الجواب الأجمل kin/Wähle die schönste Antwort kin.
  'اختر_الجواب_الأجمل': 'multiple_choice',
  'اختر_الإجابة_الأجمل': 'multiple_choice',
  'اختر_الجواب_الأجمل_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأجمل_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأجمل_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأجمل_من_الاختيارات': 'multiple_choice',
  'wähle_die_schönste_antwort': 'multiple_choice',
  waehle_die_schoenste_antwort: 'multiple_choice',
  'wähle_die_schönste_antwort_aus': 'multiple_choice',
  waehle_die_schoenste_antwort_aus: 'multiple_choice',
  'wähle_die_schönste_antwort_aus_den_optionen': 'multiple_choice',
  waehle_die_schoenste_antwort_aus_den_optionen: 'multiple_choice',
  // R98: اختر الجواب الأنسب kin (German passendste already R77/R86).
  'اختر_الجواب_الأنسب': 'multiple_choice',
  'اختر_الإجابة_الأنسب': 'multiple_choice',
  'اختر_الجواب_الأنسب_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأنسب_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأنسب_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأنسب_من_الاختيارات': 'multiple_choice',
  // R99: اختر الجواب الأوضح من بين الخيارات kin (bare/الاختيارات since
  // R81/R93)/Wähle die klarste Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأوضح_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأوضح_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأوضح_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأوضح_من_الخيارات': 'multiple_choice',
  'wähle_die_klarste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_klarste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R100: اختر الجواب الأقرب من بين الخيارات kin (bare الأقرب already)/Wähle
  // die nächstliegende Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأقرب_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأقرب_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأقرب_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأقرب_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأقرب_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأقرب_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأقرب_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأقرب_من_الخيارات': 'multiple_choice',
  'wähle_die_nächstliegende_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_naechstliegende_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R101: اختر الجواب الأبعد من بين الخيارات kin/Wähle die entfernteste
  // (fernste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأبعد_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأبعد_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبعد_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبعد_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأبعد_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبعد_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبعد_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبعد_من_الخيارات': 'multiple_choice',
  'wähle_die_entfernteste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_entfernteste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_fernste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_fernste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R102: اختر الجواب الأقوى من بين الخيارات kin/Wähle die stärkste
  // (kraftvollste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأقوى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأقوى_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأقوى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأقوى_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأقوى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأقوى_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأقوى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأقوى_من_الخيارات': 'multiple_choice',
  'wähle_die_stärkste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_staerkste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_kraftvollste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_kraftvollste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R103: اختر الجواب الأضعف من بين الخيارات kin/Wähle die schwächste
  // (kraftloseste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأضعف_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأضعف_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأضعف_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأضعف_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأضعف_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأضعف_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأضعف_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأضعف_من_الخيارات': 'multiple_choice',
  'wähle_die_schwächste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_schwaechste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_kraftloseste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_kraftloseste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R104: اختر الجواب الأقصر من بين الخيارات kin/Wähle die kürzeste
  // (knappste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأقصر_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأقصر_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأقصر_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأقصر_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأقصر_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأقصر_من_الاختيارات': 'multiple_choice',
  'wähle_die_kürzeste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  'wähle_die_knappste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_knappste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R105: اختر الجواب الأبين/الأجلى من بين الخيارات kin/Wähle die
  // deutlichste (einleuchtendste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأبين_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبين_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبين_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبين_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبين_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأبين_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأبين_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأجلى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأجلى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبين_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأجلى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأجلى_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأجلى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأجلى_من_الخيارات': 'multiple_choice',
  'wähle_die_deutlichste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_deutlichste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_einleuchtendste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_einleuchtendste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R106: اختر الجواب الأرسخ/الأثبت من بين الخيارات kin/Wähle die
  // festeste (standhafteste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأرسخ_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأرسخ_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأرسخ_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأرسخ_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأرسخ_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأرسخ_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأرسخ_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأثبت_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأثبت_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأثبت_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأثبت_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأثبت_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأثبت_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأثبت_من_الخيارات': 'multiple_choice',
  'wähle_die_festeste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_festeste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_standhafteste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_standhafteste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R107: اختر الجواب الأقوم/الأعدل من بين الخيارات kin/Wähle die
  // gerechteste (aufrichtigste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأقوم_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأقوم_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأقوم_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأقوم_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأقوم_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأقوم_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأقوم_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأقوم_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأعدل_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأعدل_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأعدل_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأعدل_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأعدل_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأعدل_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأعدل_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأعدل_من_الاختيارات': 'multiple_choice',
  'wähle_die_gerechteste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_gerechteste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_aufrichtigste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_aufrichtigste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R108: اختر الجواب الأصدق/الأوفى من بين الخيارات kin/Wähle die
  // ehrlichste (treueste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأصدق_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأصدق_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأصدق_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأصدق_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأصدق_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأصدق_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأصدق_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأصدق_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأوفى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأوفى_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأوفى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأوفى_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأوفى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأوفى_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأوفى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأوفى_من_الاختيارات': 'multiple_choice',
  'wähle_die_ehrlichste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_ehrlichste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_treueste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_treueste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R109: اختر الجواب الأخلص/الأبر من بين الخيارات kin/Wähle die
  // ergebenste (frömmste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأخلص_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأخلص_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأخلص_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأخلص_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأخلص_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأخلص_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأخلص_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأخلص_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأبر_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبر_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبر_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأبر_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبر_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبر_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبر_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبر_من_الاختيارات': 'multiple_choice',
  'wähle_die_ergebenste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_ergebenste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_frömmste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_froemmste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R110: اختر الجواب الأتقى/الأزكى من بين الخيارات kin/Wähle die
  // gottesfürchtigste (reinste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأتقى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأتقى_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأتقى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأتقى_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأتقى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأتقى_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأتقى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأتقى_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأزكى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأزكى_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأزكى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأزكى_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأزكى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأزكى_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأزكى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأزكى_من_الاختيارات': 'multiple_choice',
  'wähle_die_gottesfürchtigste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_gottesfuerchtigste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_reinste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_reinste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R111: اختر الجواب الأقدس/الأطهر من بين الخيارات kin/Wähle die
  // heiligste (lauterste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأقدس_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأقدس_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأقدس_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأقدس_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأقدس_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأقدس_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأقدس_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأقدس_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأطهر_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأطهر_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأطهر_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأطهر_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأطهر_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأطهر_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأطهر_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأطهر_من_الاختيارات': 'multiple_choice',
  'wähle_die_heiligste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_heiligste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_lauterste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_lauterste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R112: اختر الجواب الأبرك/الأنقى من بين الخيارات kin/Wähle die
  // gesegnetste (seligste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأبرك_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبرك_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبرك_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأبرك_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبرك_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبرك_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبرك_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبرك_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأنقى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأنقى_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأنقى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأنقى_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأنقى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأنقى_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأنقى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأنقى_من_الاختيارات': 'multiple_choice',
  'wähle_die_gesegnetste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_gesegnetste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_seligste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_seligste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R113: اختر الجواب الأصفى/الأطيب من بين الخيارات kin/Wähle die
  // gütigste (sanfteste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأصفى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأصفى_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأصفى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأصفى_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأصفى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأصفى_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأصفى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأصفى_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأطيب_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأطيب_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأطيب_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأطيب_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأطيب_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأطيب_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأطيب_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأطيب_من_الاختيارات': 'multiple_choice',
  'wähle_die_gütigste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_guetigste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_sanfteste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_sanfteste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R114: اختر الجواب الأرقى/الأسمى من بين الخيارات kin/Wähle die
  // edelste (vornehmste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأرقى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأرقى_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأرقى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأرقى_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأرقى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأرقى_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأرقى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأرقى_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأسمى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأسمى_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأسمى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأسمى_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأسمى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأسمى_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأسمى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأسمى_من_الاختيارات': 'multiple_choice',
  'wähle_die_edelste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_edelste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_vornehmste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_vornehmste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R115: اختر الجواب الأبهى/الأزهى من بين الخيارات kin/Wähle die
  // glänzendste (strahlendste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأبهى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبهى_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبهى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأبهى_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبهى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبهى_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبهى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبهى_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأزهى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأزهى_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأزهى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأزهى_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأزهى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأزهى_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأزهى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأزهى_من_الاختيارات': 'multiple_choice',
  'wähle_die_glänzendste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_glaenzendste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_strahlendste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_strahlendste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R116: اختر الجواب الأضوأ/الأنور من بين الخيارات kin/Wähle die
  // leuchtendste (schimmerndste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأضوأ_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأضوأ_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأضوأ_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأضوأ_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأضوأ_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأضوأ_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأضوأ_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأضوأ_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأنور_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأنور_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأنور_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأنور_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأنور_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأنور_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأنور_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأنور_من_الاختيارات': 'multiple_choice',
  'wähle_die_leuchtendste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_leuchtendste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_schimmerndste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_schimmerndste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R117: اختر الجواب الأسطع/الألمع من بين الخيارات kin/Wähle die
  // funkelndste (glitzerndste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأسطع_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأسطع_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأسطع_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأسطع_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأسطع_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأسطع_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأسطع_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأسطع_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الألمع_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الألمع_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الألمع_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الألمع_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الألمع_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الألمع_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الألمع_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الألمع_من_الاختيارات': 'multiple_choice',
  'wähle_die_funkelndste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_funkelndste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_glitzerndste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_glitzerndste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R118: اختر الجواب الأوهج/الأبرق من بين الخيارات kin/Wähle die
  // blendendste (gleißendste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأوهج_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأوهج_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأوهج_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأوهج_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأوهج_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأوهج_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأوهج_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأوهج_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأبرق_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبرق_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبرق_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأبرق_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبرق_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبرق_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبرق_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبرق_من_الاختيارات': 'multiple_choice',
  'wähle_die_blendendste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_blendendste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_gleißendste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R119: اختر الجواب الأبرز/الأظهر من بين الخيارات kin/Wähle die
  // hervorstechendste (weißeste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأبرز_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبرز_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبرز_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأبرز_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبرز_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبرز_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبرز_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبرز_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأظهر_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأظهر_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأظهر_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأظهر_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأظهر_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأظهر_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأظهر_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأظهر_من_الاختيارات': 'multiple_choice',
  'wähle_die_hervorstechendste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_hervorstechendste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_weißeste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R120: اختر الجواب الأفصح/الأبلغ من بين الخيارات kin/Wähle die
  // auffälligste (heißeste) Antwort aus den Wahlmöglichkeiten kin.
  'اختر_الجواب_الأفصح_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأفصح_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأفصح_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأفصح_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأفصح_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأفصح_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأفصح_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأفصح_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأبلغ_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبلغ_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبلغ_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأبلغ_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبلغ_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبلغ_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبلغ_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبلغ_من_الاختيارات': 'multiple_choice',
  'wähle_die_auffälligste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_auffaelligste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R121: اختر الجواب الأدق/الأوثق من بين الخيارات kin/Wähle die
  // größte Antwort aus den Wahlmöglichkeiten kin (ß not folded).
  'اختر_الجواب_الأدق_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأدق_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأدق_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأدق_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأدق_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأدق_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأدق_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأدق_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأوثق_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأوثق_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأوثق_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأوثق_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأوثق_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأوثق_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأوثق_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأوثق_من_الاختيارات': 'multiple_choice',
  'wähle_die_größte_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R122: اختر الجواب الأمتن/الأحكم من بين الخيارات kin/Wähle die
  // süßeste Antwort aus den Wahlmöglichkeiten kin (ß not folded).
  'اختر_الجواب_الأمتن_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأمتن_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأمتن_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأمتن_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأمتن_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأمتن_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأمتن_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأمتن_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأحكم_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأحكم_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأحكم_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأحكم_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأحكم_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأحكم_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأحكم_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأحكم_من_الاختيارات': 'multiple_choice',
  'wähle_die_süßeste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R123: اختر الجواب الأرصن/الأحصف من بين الخيارات kin/Wähle die
  // fleißigste Antwort aus den Wahlmöglichkeiten kin (ß not folded).
  'اختر_الجواب_الأرصن_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأرصن_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأرصن_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأرصن_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأرصن_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأرصن_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأرصن_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأرصن_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأحصف_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأحصف_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأحصف_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأحصف_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأحصف_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأحصف_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأحصف_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأحصف_من_الاختيارات': 'multiple_choice',
  'wähle_die_fleißigste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R124: اختر الجواب الأفطن/الأذكى من بين الخيارات kin/Wähle die
  // heißeste Antwort aus den Wahlmöglichkeiten kin (ß not folded).
  'اختر_الجواب_الأفطن_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأفطن_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأفطن_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأفطن_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأفطن_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأفطن_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأفطن_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأفطن_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأذكى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأذكى_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأذكى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأذكى_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأذكى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأذكى_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأذكى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأذكى_من_الاختيارات': 'multiple_choice',
  'wähle_die_heißeste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R125: اختر الجواب الأنجب/الأبرع من بين الخيارات kin/Wähle die
  // äußerste Antwort aus den Wahlmöglichkeiten kin (ß not folded).
  'اختر_الجواب_الأنجب_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأنجب_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأنجب_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأنجب_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأنجب_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأنجب_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأنجب_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأنجب_من_الاختيارات': 'multiple_choice',
  'wähle_die_äußerste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R126: اختر الجواب الأفهم/الأعقل من بين الخيارات kin/Wähle die
  // kälteste Antwort aus den Wahlmöglichkeiten kin (ß/ä not folded).
  'اختر_الجواب_الأفهم_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأفهم_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأفهم_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأفهم_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأفهم_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأفهم_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأفهم_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأفهم_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأعقل_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأعقل_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأعقل_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأعقل_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأعقل_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأعقل_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأعقل_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأعقل_من_الاختيارات': 'multiple_choice',
  'wähle_die_kälteste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R127: اختر الجواب الأرشد/الأوعى من بين الخيارات kin/Wähle die
  // wärmste Antwort aus den Wahlmöglichkeiten kin (ä not folded).
  'اختر_الجواب_الأرشد_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأرشد_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأرشد_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأرشد_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأرشد_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأرشد_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأرشد_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأرشد_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأوعى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأوعى_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأوعى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأوعى_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأوعى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأوعى_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأوعى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأوعى_من_الاختيارات': 'multiple_choice',
  'wähle_die_wärmste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R128: اختر الجواب الأحذق/الأمهر من بين الخيارات kin/Wähle die
  // kühlste Antwort aus den Wahlmöglichkeiten kin (ü not folded).
  'اختر_الجواب_الأحذق_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأحذق_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأحذق_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأحذق_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأحذق_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأحذق_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأحذق_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأحذق_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأمهر_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأمهر_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأمهر_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأمهر_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأمهر_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأمهر_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأمهر_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأمهر_من_الاختيارات': 'multiple_choice',
  'wähle_die_kühlste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R129: اختر الجواب الأبرع/الأقدر من بين الخيارات kin/Wähle die
  // trockenste Antwort aus den Wahlmöglichkeiten kin (ä/ö not folded).
  'اختر_الجواب_الأبرع_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبرع_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبرع_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأبرع_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبرع_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبرع_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبرع_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبرع_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأقدر_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأقدر_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأقدر_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأقدر_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأقدر_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأقدر_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأقدر_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأقدر_من_الاختيارات': 'multiple_choice',
  'wähle_die_trockenste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R130: اختر الجواب الأشهر/الأسرع من بين الخيارات kin/Wähle die
  // nasseste Antwort aus den Wahlmöglichkeiten kin (الأفطن/الأذكى neighbours already work; ä/ö not folded).
  'اختر_الجواب_الأشهر_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأشهر_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأشهر_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأشهر_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأشهر_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأشهر_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأشهر_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأشهر_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأسرع_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأسرع_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأسرع_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأسرع_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأسرع_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأسرع_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأسرع_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأسرع_من_الاختيارات': 'multiple_choice',
  'wähle_die_nasseste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R131: اختر الجواب الأسهل/الأصعب من بين الخيارات kin/Wähle die
  // feuchteste Antwort aus den Wahlmöglichkeiten kin (الأشهر/الأسرع/nasseste neighbours already work; ä/ö not folded).
  'اختر_الجواب_الأسهل_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأسهل_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأسهل_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأسهل_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأسهل_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأسهل_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأسهل_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأسهل_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأصعب_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأصعب_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأصعب_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأصعب_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأصعب_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأصعب_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأصعب_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأصعب_من_الاختيارات': 'multiple_choice',
  'wähle_die_feuchteste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R132: اختر الجواب الأبسط/الأعقد من بين الخيارات kin/Wähle die
  // hellste Antwort aus den Wahlmöglichkeiten kin (الأسهل/الأصعب/feuchteste/kälteste neighbours already work; ä/ö not folded).
  'اختر_الجواب_الأبسط_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبسط_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبسط_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأبسط_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبسط_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبسط_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبسط_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبسط_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأعقد_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأعقد_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأعقد_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأعقد_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأعقد_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأعقد_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأعقد_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأعقد_من_الاختيارات': 'multiple_choice',
  'wähle_die_hellste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R133: اختر الجواب الأغمض من بين الخيارات kin/Wähle die
  // dunkelste Antwort aus den Wahlmöglichkeiten kin (الأوضح/الأبسط/الأعقد/hellste neighbours already work; ä/ö not folded).
  'اختر_الجواب_الأغمض_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأغمض_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأغمض_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأغمض_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأغمض_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأغمض_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأغمض_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأغمض_من_الاختيارات': 'multiple_choice',
  'wähle_die_dunkelste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R134: اختر الجواب الأعمق من بين الخيارات kin/Wähle die
  // tiefste Antwort aus den Wahlmöglichkeiten kin (الأغمض/dunkelste neighbours already work; ä/ö not folded).
  'اختر_الجواب_الأعمق_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأعمق_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأعمق_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأعمق_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأعمق_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأعمق_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأعمق_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأعمق_من_الاختيارات': 'multiple_choice',
  'wähle_die_tiefste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R135: اختر الجواب الأفتح من بين الخيارات kin/Wähle die
  // schärfste Antwort aus den Wahlmöglichkeiten kin (الأعمق/tiefste neighbours already work; ä/ö not folded).
  'اختر_الجواب_الأفتح_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأفتح_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأفتح_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأفتح_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأفتح_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأفتح_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأفتح_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأفتح_من_الاختيارات': 'multiple_choice',
  'wähle_die_schärfste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R136: اختر الجواب الأضيق من بين الخيارات kin/Wähle die
  // engste Antwort aus den Wahlmöglichkeiten kin (الأفتح/schärfste neighbours already work; ä/ö not folded).
  'اختر_الجواب_الأضيق_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأضيق_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأضيق_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأضيق_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأضيق_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأضيق_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأضيق_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأضيق_من_الاختيارات': 'multiple_choice',
  'wähle_die_engste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R137: اختر الجواب الأوسع من بين الخيارات kin/Wähle die
  // weiteste Antwort aus den Wahlmöglichkeiten kin (الأضيق/engste neighbours already work; ä/ö not folded).
  'اختر_الجواب_الأوسع_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأوسع_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأوسع_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأوسع_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأوسع_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأوسع_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأوسع_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأوسع_من_الاختيارات': 'multiple_choice',
  'wähle_die_weiteste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R138: اختر الجواب الأقرب من بين الخيارات kin (already worked)/Wähle die
  // nächste Antwort aus den Wahlmöglichkeiten kin (الأوسع/weiteste neighbours already work; ä/ö not folded).
  'wähle_die_nächste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  'wähle_die_nächste_antwort_aus_den_optionen': 'multiple_choice',
  // R139: اختر الجواب الأبعد من بين الخيارات kin (already worked)/Wähle die
  // fernste Antwort aus den Optionen kin (fernste+Wahlmöglichkeiten already worked; ä not folded).
  'wähle_die_fernste_antwort_aus_den_optionen': 'multiple_choice',
  // R140: اختر الجواب الأطول من بين الخيارات kin (الأطول+الاختيارات already
  // worked R96)/Wähle die längste Antwort aus den Wahlmöglichkeiten kin
  // (längste+Optionen already worked R96; ä not folded).
  'اختر_الجواب_الأطول_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأطول_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأطول_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأطول_من_الخيارات': 'multiple_choice',
  'wähle_die_längste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  // R141: الأقصر/kürzeste الخيارات/Wahlmöglichkeiten already worked (probed),
  // swapped fresh kin اختر الجواب الأصغر من بين الخيارات/Wähle die kleinste
  // Antwort aus den Wahlmöglichkeiten (ä/ö not folded).
  'اختر_الجواب_الأصغر_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأصغر_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأصغر_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأصغر_من_الخيارات': 'multiple_choice',
  'wähle_die_kleinste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  'wähle_die_kleinste_antwort_aus_den_optionen': 'multiple_choice',
  // R142: الأكبر الخيارات fresh (الأصغر already worked); größte+
  // Wahlmöglichkeiten already worked (probed), swapped fresh kin
  // Wähle die größte Antwort aus den Optionen (ä/ö not folded).
  'اختر_الجواب_الأكبر_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأكبر_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأكبر_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأكبر_من_الخيارات': 'multiple_choice',
  'wähle_die_größte_antwort_aus_den_optionen': 'multiple_choice',
  'waehle_die_größte_antwort_aus_den_optionen': 'multiple_choice',
  // R143: الأقوى الخيارات + stärkste Wahlmöglichkeiten already worked
  // (probed), swapped fresh kin Wähle die stärkste Antwort aus den
  // Optionen (ä/ö not folded).
  'wähle_die_stärkste_antwort_aus_den_optionen': 'multiple_choice',
  'waehle_die_stärkste_antwort_aus_den_optionen': 'multiple_choice',
  // R144: الأضعف الخيارات + schwächste Wahlmöglichkeiten already worked
  // (probed), swapped fresh kin Wähle die schwächste Antwort aus den
  // Optionen.
  'wähle_die_schwächste_antwort_aus_den_optionen': 'multiple_choice',
  'waehle_die_schwächste_antwort_aus_den_optionen': 'multiple_choice',
  // R145: الأبطأ الخيارات + langsamste Wahlmöglichkeiten/Optionen probed
  // failing (not already-working swap), schnellste kin too (الأسرع worked).
  'اختر_الجواب_الأبطأ_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبطأ_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأبطأ_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأبطأ_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبطأ_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبطأ_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأبطأ_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأبطأ_من_الاختيارات': 'multiple_choice',
  'wähle_die_langsamste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_langsamste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_langsamste_antwort_aus_den_optionen': 'multiple_choice',
  'waehle_die_langsamste_antwort_aus_den_optionen': 'multiple_choice',
  'wähle_die_schnellste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_schnellste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_schnellste_antwort_aus_den_optionen': 'multiple_choice',
  'waehle_die_schnellste_antwort_aus_den_optionen': 'multiple_choice',
  // R153: schnellste/langsamste + Möglichkeiten (folded Moeglichkeiten)
  // probed null (Wahlmöglichkeiten/Optionen neighbours already worked).
  'wähle_die_schnellste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_schnellste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  'wähle_die_langsamste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_langsamste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  // R154: ruhigste/lauteste + Möglichkeiten (folded Moeglichkeiten)
  // probed null (Wahlmöglichkeiten/Optionen neighbours already worked).
  'wähle_die_ruhigste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_ruhigste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  'wähle_die_lauteste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_lauteste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  // R155: weichste/härteste + Möglichkeiten (folded Moeglichkeiten)
  // probed null (Wahlmöglichkeiten/Optionen neighbours already worked).
  'wähle_die_weichste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_weichste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  'wähle_die_härteste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_haerteste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  'waehle_die_härteste_antwort_aus_den_moeglichkeiten': 'multiple_choice',
  'wähle_die_haerteste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  // R146: الأهدأ الخيارات + ruhigste Wahlmöglichkeiten/Optionen probed
  // failing (not already-working swap), lauteste/الأصخب kin too (الأبطأ/langsamste worked).
  'اختر_الجواب_الأهدأ_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأهدأ_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأهدأ_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأهدأ_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأهدأ_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأهدأ_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأهدأ_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأهدأ_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأصخب_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأصخب_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأصخب_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأصخب_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأصخب_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأصخب_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأصخب_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأصخب_من_الاختيارات': 'multiple_choice',
  'wähle_die_ruhigste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_ruhigste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_ruhigste_antwort_aus_den_optionen': 'multiple_choice',
  'waehle_die_ruhigste_antwort_aus_den_optionen': 'multiple_choice',
  'wähle_die_lauteste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_lauteste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_lauteste_antwort_aus_den_optionen': 'multiple_choice',
  'waehle_die_lauteste_antwort_aus_den_optionen': 'multiple_choice',
  // R147: الألين الخيارات + weichste Wahlmöglichkeiten/Optionen probed
  // failing (not already-working swap), härteste/الأقسى kin too (الأهدأ/ruhigste worked).
  'اختر_الجواب_الألين_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الألين_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الألين_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الألين_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الألين_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الألين_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الألين_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الألين_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأقسى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأقسى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأقسى_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأقسى_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأقسى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأقسى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأقسى_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأقسى_من_الاختيارات': 'multiple_choice',
  'wähle_die_weichste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_weichste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_weichste_antwort_aus_den_optionen': 'multiple_choice',
  'waehle_die_weichste_antwort_aus_den_optionen': 'multiple_choice',
  'wähle_die_härteste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_haerteste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_härteste_antwort_aus_den_optionen': 'multiple_choice',
  'waehle_die_haerteste_antwort_aus_den_optionen': 'multiple_choice',
  // R148: الأثقل الخيارات + schwerste Wahlmöglichkeiten/Optionen probed
  // failing, الأخف/leichteste-Wahl kin too (leichteste Optionen already worked R84).
  'اختر_الجواب_الأثقل_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأثقل_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأثقل_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأثقل_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأثقل_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأثقل_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأثقل_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأثقل_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأخف_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأخف_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأخف_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأخف_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأخف_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأخف_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأخف_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأخف_من_الاختيارات': 'multiple_choice',
  'wähle_die_schwerste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_schwerste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_schwerste_antwort_aus_den_optionen': 'multiple_choice',
  'waehle_die_schwerste_antwort_aus_den_optionen': 'multiple_choice',
  'wähle_die_leichteste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_leichteste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  // R149: الأطول/längste + الأقصر/kürzeste probed already working —
  // neighbours; swapped fresh الأعرض الخيارات + breiteste
  // Wahlmöglichkeiten/Optionen, الأسمك/dickste kin too.
  'اختر_الجواب_الأعرض_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأعرض_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأعرض_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأعرض_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأعرض_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأعرض_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأعرض_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأعرض_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأسمك_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأسمك_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأسمك_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأسمك_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأسمك_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأسمك_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأسمك_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأسمك_من_الاختيارات': 'multiple_choice',
  'wähle_die_breiteste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_breiteste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_breiteste_antwort_aus_den_optionen': 'multiple_choice',
  'waehle_die_breiteste_antwort_aus_den_optionen': 'multiple_choice',
  'wähle_die_dickste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_dickste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_dickste_antwort_aus_den_optionen': 'multiple_choice',
  'waehle_die_dickste_antwort_aus_den_optionen': 'multiple_choice',
  // R150: الأضيق Arabic probed already working — neighbour; schmalste
  // Wahlmöglichkeiten/Optionen fresh, الأرفع/dünnste kin too.
  'اختر_الجواب_الأرفع_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأرفع_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأرفع_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأرفع_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأرفع_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأرفع_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأرفع_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأرفع_من_الاختيارات': 'multiple_choice',
  'wähle_die_schmalste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_schmalste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_schmalste_antwort_aus_den_optionen': 'multiple_choice',
  'waehle_die_schmalste_antwort_aus_den_optionen': 'multiple_choice',
  'wähle_die_dünnste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_duennste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_dünnste_antwort_aus_den_optionen': 'multiple_choice',
  'waehle_die_duennste_antwort_aus_den_optionen': 'multiple_choice',
  // R151: الأعلى/höchste + الأدنى/niedrigste kin all probed fresh
  // (الأرفع/dünnste neighbours already worked).
  'اختر_الجواب_الأعلى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأعلى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأعلى_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأعلى_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأعلى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأعلى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأعلى_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأعلى_من_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأدنى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأدنى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الجواب_الأدنى_من_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأدنى_من_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأدنى_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأدنى_من_بين_الاختيارات': 'multiple_choice',
  'اختر_الإجابة_الأدنى_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأدنى_من_الاختيارات': 'multiple_choice',
  'wähle_die_höchste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_hoechste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_höchste_antwort_aus_den_optionen': 'multiple_choice',
  'waehle_die_hoechste_antwort_aus_den_optionen': 'multiple_choice',
  'wähle_die_niedrigste_antwort_aus_den_wahlmöglichkeiten': 'multiple_choice',
  waehle_die_niedrigste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_niedrigste_antwort_aus_den_optionen': 'multiple_choice',
  'waehle_die_niedrigste_antwort_aus_den_optionen': 'multiple_choice',
  // R152: الأقوى/stärkste + الأضعف/schwächste Arabic and umlaut German
  // probed already working — neighbours; folded staerkste/schwaechste
  // + Optionen were null (Wahlmoeglichkeiten already worked).
  'waehle_die_staerkste_antwort_aus_den_optionen': 'multiple_choice',
  'waehle_die_schwaechste_antwort_aus_den_optionen': 'multiple_choice',
  // R156: leichteste/schwerste + Möglichkeiten (folded Moeglichkeiten)
  // probed null (Wahlmöglichkeiten/Optionen neighbours already worked).
  'wähle_die_leichteste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_leichteste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  'wähle_die_schwerste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_schwerste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  // R157: breiteste/dickste + Möglichkeiten (folded Moeglichkeiten)
  // probed null (Wahlmöglichkeiten/Optionen neighbours already worked).
  'wähle_die_breiteste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_breiteste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  'wähle_die_dickste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_dickste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  // R158: schmalste/dünnste + Möglichkeiten (folded Moeglichkeiten)
  // probed null (Wahlmöglichkeiten/Optionen neighbours already worked).
  'wähle_die_schmalste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_schmalste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  'wähle_die_dünnste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_duennste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  // R159: höchste/niedrigste + Möglichkeiten (folded Moeglichkeiten)
  // probed null (Wahlmöglichkeiten/Optionen neighbours already worked).
  'wähle_die_höchste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_hoechste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  'wähle_die_niedrigste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_niedrigste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  // R160: nächste/fernste + Möglichkeiten (folded Moeglichkeiten)
  // probed null (Wahlmöglichkeiten/Optionen neighbours already worked).
  'wähle_die_nächste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_naechste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  'wähle_die_fernste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_fernste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  waehle_die_naechste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice', // R160: folded nächste neighbour probed null
  waehle_die_naechste_antwort_aus_den_optionen: 'multiple_choice', // R160
  waehle_die_fernste_antwort_aus_den_optionen: 'multiple_choice', // R160
  // R161: größte/kleinste + Möglichkeiten (folded Moeglichkeiten/
  // Wahlmoeglichkeiten/Optionen) probed null (Wahlmöglichkeiten/Optionen
  // neighbours already worked).
  'wähle_die_größte_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_groesste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  waehle_die_groesste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  waehle_die_groesste_antwort_aus_den_optionen: 'multiple_choice',
  'wähle_die_kleinste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_kleinste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  waehle_die_kleinste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  waehle_die_kleinste_antwort_aus_den_optionen: 'multiple_choice',
  // R162: längste/kürzeste + Möglichkeiten (folded Moeglichkeiten/
  // Wahlmoeglichkeiten/Optionen) probed null (Wahlmöglichkeiten/Optionen
  // neighbours already worked).
  'wähle_die_längste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_laengste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  waehle_die_laengste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  waehle_die_laengste_antwort_aus_den_optionen: 'multiple_choice',
  'wähle_die_kürzeste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_kuerzeste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  waehle_die_kuerzeste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  waehle_die_kuerzeste_antwort_aus_den_optionen: 'multiple_choice',
  // R163: stärkste/schwächste + Möglichkeiten (folded/mixed
  // Moeglichkeiten) probed null (Wahlmöglichkeiten/Optionen and folded
  // Wahlmoeglichkeiten/Optionen neighbours already worked).
  'wähle_die_stärkste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_staerkste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  'wähle_die_schwächste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_schwaechste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  // R164: الأوضح/hellste + dunkelste Wahlmöglichkeiten probed already
  // working — neighbours; الأغمق and hellste/dunkelste + Optionen/
  // Möglichkeiten (folded/mixed Moeglichkeiten/Wahlmoeglichkeiten) null.
  'اختر_الجواب_الأغمق_من_بين_الخيارات': 'multiple_choice',
  'اختر_الجواب_الأغمق_من_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأغمق_من_بين_الخيارات': 'multiple_choice',
  'اختر_الإجابة_الأغمق_من_الخيارات': 'multiple_choice',
  'wähle_die_hellste_antwort_aus_den_optionen': 'multiple_choice',
  waehle_die_hellste_antwort_aus_den_optionen: 'multiple_choice',
  'wähle_die_hellste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_hellste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  waehle_die_hellste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
  'wähle_die_dunkelste_antwort_aus_den_optionen': 'multiple_choice',
  waehle_die_dunkelste_antwort_aus_den_optionen: 'multiple_choice',
  'wähle_die_dunkelste_antwort_aus_den_möglichkeiten': 'multiple_choice',
  waehle_die_dunkelste_antwort_aus_den_moeglichkeiten: 'multiple_choice',
  waehle_die_dunkelste_antwort_aus_den_wahlmoeglichkeiten: 'multiple_choice',
};
export function canonicalGrammarExerciseType(val: unknown): GrammarExerciseType | null {
  if (typeof val !== 'string') return null;
  const key = val.normalize('NFKC')
    .replace(/[\u200b-\u200f\ufeff]/g, '')
    .trim().toLowerCase().replace(/[\s-]+/g, '_');
  if ((VALID_GRAMMAR_EXERCISE_TYPES as readonly string[]).includes(key)) {
    return key as GrammarExerciseType;
  }
  // R89: 'Waehle die präziseste Antwort' (mixed transliteration) missed
  // both 'wähle_die_präziseste_antwort' and 'waehle_die_praeziseste_antwort'.
  const folded = key.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue');
  return GRAMMAR_TYPE_ALIASES[key] ?? GRAMMAR_TYPE_ALIASES[folded] ?? null;
}
export function isValidGrammarExerciseType(val: any): val is GrammarExerciseType {
  return canonicalGrammarExerciseType(val) !== null;
}

// R23 R27: hyphen/space kind spellings ('verb-group') from pasted or
// synced sets missed every exact kind check below.
const SET_KIND_ALIASES: Record<string, string> = {
  'قواعد': 'grammar', grammatik: 'grammar',
  'مفردات': 'vocab', 'كلمات': 'vocab', vokabeln: 'vocab', wortschatz: 'vocab',
  'أفعال': 'verb_group', verben: 'verb_group',
  'مختلط': 'mixed', 'شامل': 'mixed', gemischt: 'mixed',
};
const cleanSetKind = (set?: Partial<LernstudioSet> | null): string => {
  if (typeof set?.setKind !== 'string') return '';
  // R23 R33: Arabic/fullwidth/German kind labels matched nothing.
  const key = set.setKind.normalize('NFKC')
    .replace(/[\u200b-\u200f\ufeff]/g, '')
    .trim().toLowerCase().replace(/[\s-]+/g, '_');
  return SET_KIND_ALIASES[key] ?? key;
};
const grammarItemTombstoned = (item: any): boolean => {
  if (!item || typeof item !== 'object') return true;
  // R23 R40: feminine/tatweel status ('محذوفة'/'مؤرشـفة') and
  // archived:'١' read as live vocab rows.
  const status = typeof item.status === 'string'
    ? item.status.normalize('NFKC').replace(/ـ/g, '')
        .replace(/[\u064B-\u065F\u0670]/g, '').trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  return grammarFlag(item.deleted) || grammarFlag(item.isDeleted)
    || grammarFlag(item.archived) || grammarFlag(item.isArchived)
    || ['deleted', 'is_deleted', 'archived', 'is_archived',
      'محذوف', 'محذوفة', 'مؤرشف', 'مؤرشفة'].includes(status);
};

/**
 * Checks whether a set carries structured grammar content or grammar exercises.
 */
export function hasGrammarContent(set?: Partial<LernstudioSet> | null): boolean {
  if (!set) return false;
  if (set.grammarContent) {
    const gc = set.grammarContent;
    // R18: junk-typed gc fields (string rules, numeric explanation)
    // read as grammar content or crashed the check.
    const hasText = (v: unknown) => typeof v === 'string' && Boolean(v.trim());
    if (
      (Array.isArray(gc.rules) && gc.rules.length > 0) ||
      (Array.isArray(gc.examples) && gc.examples.length > 0) ||
      (Array.isArray(gc.exercises) && gc.exercises.length > 0) ||
      hasText(gc.explanationAr) || hasText(gc.explanationDe) || hasText(gc.explanationEn)
    ) {
      return true;
    }
  }
  if (
    Array.isArray(set.customExercises) &&
    set.customExercises.some((ex) => ex && isValidGrammarExerciseType(ex.type))
  ) {
    const hasNoItems = !Array.isArray(set.items) || set.items.length === 0;
    const kind = cleanSetKind(set);
    return kind === 'grammar' || kind === 'mixed' || hasNoItems;
  }
  return false;
}

export function isGrammarSet(set?: Partial<LernstudioSet> | null): boolean {
  if (!set) return false;
  const kind = cleanSetKind(set);
  if (kind === 'grammar') return true;
  if (kind === 'mixed' && hasGrammarContent(set)) return true;
  if (!kind && hasGrammarContent(set) && (!Array.isArray(set.items) || set.items.length === 0)) {
    return true;
  }
  return false;
}

export function isPureGrammarSet(set?: Partial<LernstudioSet> | null): boolean {
  if (!set) return false;
  // R23 R33: a set whose only items are tombstoned is still pure
  // grammar — the dead rows read as vocab content.
  const liveItems = Array.isArray(set.items)
    ? set.items.filter((item) => !grammarItemTombstoned(item)) : [];
  return cleanSetKind(set) === 'grammar' && liveItems.length === 0;
}

export function inferSetKind(set?: Partial<LernstudioSet> | null): LernstudioSetKind {
  if (!set) return 'vocab';
  const kind = cleanSetKind(set);
  if (kind === 'verb_group') return 'verb_group';
  if (kind === 'grammar') {
    if (Array.isArray(set.items) && set.items.length > 0 && hasGrammarContent(set)) {
      // Allow pure grammar sets that carry a small list of anchor items, OR keep explicit 'grammar' if items < 4
      return set.items.length >= 6 ? 'mixed' : 'grammar';
    }
    return 'grammar';
  }
  if (kind === 'mixed') return 'mixed';
  const itemsCount = Array.isArray(set.items) ? set.items.length : 0;
  if (hasGrammarContent(set)) {
    return itemsCount > 0 ? 'mixed' : 'grammar';
  }
  return 'vocab';
}

/** Review20 pass2 #8: inner field caps — a pasted/model exercise with
 * tens of thousands of chars per field must not pass just because the
 * whole JSON stayed under the total cap. Generous vs real content. */
// R23 R27: scalar-only — a junk-object field stringified to
// '[object Object]' (Latin letters!) and passed as a rule title /
// example sentence, like the import capStr guard (R2).
const capField = (v: unknown, max: number): string =>
  typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v))
    ? String(v).trim().slice(0, max) : '';
const firstCapField = (values: unknown[], max: number): string => {
  for (const v of values) {
    const clean = capField(v, max);
    if (clean) return clean;
  }
  return '';
};
export const MAX_GRAMMAR_QUESTION_CHARS = 2000;
export const MAX_GRAMMAR_ANSWER_CHARS = 500;
export const MAX_GRAMMAR_OPTIONS = 8;
export const MAX_GRAMMAR_TOKENS = 30;

export function normalizeGrammarRule(raw: any, index = 0): GrammarRule | null {
  if (!raw || typeof raw !== 'object') return null;
  const title = firstCapField([raw.title, raw.titleAr, raw.titleDe, raw.titleEn], 300) || `قاعدة ${index + 1}`;
  const summaryAr = firstCapField([raw.summaryAr, raw.summary, raw.explanationAr, raw.explanation], 4000);
  const summaryDe = raw.summaryDe ? capField(raw.summaryDe, 4000) : undefined;
  const summaryEn = raw.summaryEn ? capField(raw.summaryEn, 4000) : undefined;
  if (!title && !summaryAr && !summaryDe && !summaryEn) return null;

  let table: GrammarRule['table'] | undefined;
  if (
    raw.table &&
    typeof raw.table === 'object' &&
    Array.isArray(raw.table.headers) &&
    Array.isArray(raw.table.rows)
  ) {
    const headers = raw.table.headers.slice(0, 12).map((h: any) => capField(h, 200));
    const rows = raw.table.rows
      .filter((r: any) => Array.isArray(r))
      .slice(0, 30)
      .map((r: any[]) => r.slice(0, 12).map((cell) => capField(cell, 200)));
    if (headers.length > 0 && rows.length > 0) {
      table = { headers, rows };
    }
  }

  return {
    id: capField(raw.id || `rule_${index + 1}`, 100),
    title,
    ...(raw.titleAr ? { titleAr: capField(raw.titleAr, 300) } : {}),
    ...(raw.titleDe ? { titleDe: capField(raw.titleDe, 300) } : {}),
    ...(raw.titleEn ? { titleEn: capField(raw.titleEn, 300) } : {}),
    summaryAr: summaryAr || summaryDe || summaryEn || title,
    ...(summaryDe ? { summaryDe } : {}),
    ...(summaryEn ? { summaryEn } : {}),
    ...(raw.pattern ? { pattern: capField(raw.pattern, 500) } : {}),
    ...(table ? { table } : {}),
    ...(raw.tipAr ? { tipAr: capField(raw.tipAr, 1000) } : {}),
    ...(raw.tipDe ? { tipDe: capField(raw.tipDe, 1000) } : {}),
    ...(raw.tipEn ? { tipEn: capField(raw.tipEn, 1000) } : {})
  };
}

export function normalizeGrammarExample(raw: any, index = 0): GrammarExample | null {
  if (!raw || typeof raw !== 'object') return null;
  const german = firstCapField([raw.german, raw.de, raw.sentence], 1000).normalize('NFC');
  const arabic = firstCapField([raw.arabic, raw.ar, raw.translation], 1000);
  if (!german) return null;

  return {
    id: capField(raw.id || `gex_${index + 1}`, 100),
    german,
    arabic: arabic || (raw.english ? capField(raw.english, 1000) : german),
    ...(raw.english ? { english: capField(raw.english, 1000) } : {}),
    // FIX165 #5: a highlight that is not in the sentence is stale.
    // R23 R27: an NFD highlight never substring-matched the NFC
    // sentence and was dropped as stale.
    ...(capField(raw.highlight, 300)
      && german.toLowerCase().includes(capField(raw.highlight, 300).normalize('NFC').toLowerCase())
      ? { highlight: capField(raw.highlight, 300).normalize('NFC') }
      : {}),
    ...(raw.noteAr ? { noteAr: capField(raw.noteAr, 1000) } : {}),
    ...(raw.noteDe ? { noteDe: capField(raw.noteDe, 1000) } : {}),
    ...(raw.noteEn ? { noteEn: capField(raw.noteEn, 1000) } : {})
  };
}

export interface NormalizeGrammarOptions {
  allowAnswerless?: boolean;
}

/**
 * Deterministically scrambles sentence ordering tokens using an exercise seed,
 * guaranteeing that arrays of length >= 2 do not stay in the exact expected order.
 */
// Review23 R3: solution comparison must ignore case, spacing and
// trailing punctuation — AI tokens often drop the final '.' (or carry
// multi-word pieces), so an exact token compare let the shuffle land
// on the solved sentence (34/200 seeds) in Teach/worksheet/homework.
const orderingKey = (parts: string[]): string => parts
  .join(' ')
  .toLowerCase()
  .replace(/\s+/g, ' ')
  .replace(/([.!?;:,])\s/g, ' ')
  .replace(/[.!?;:,]+$/g, '')
  .trim();

export function scrambleOrderingTokensDeterministic(
  tokens: string[],
  seedStr: string,
  forbiddenOrder?: string[]
): string[] {
  const clean = (Array.isArray(tokens) ? tokens : []).map((t) => String(t || '').trim()).filter(Boolean);
  if (clean.length <= 1) return clean;

  let hash = 2166136261;
  const s = `${seedStr}|${clean.join('|')}`;
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const nextRand = () => {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    return (hash >>> 0) / 4294967296;
  };

  const out = [...clean];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }

  const forbiddenKey = forbiddenOrder && forbiddenOrder.length > 0
    ? orderingKey(forbiddenOrder) : '';
  // Forbidden (solution) order wins: avoiding the stored order too
  // could swap a scrambled display INTO the solution.
  const matchesReference = forbiddenKey !== ''
    ? orderingKey(out) === forbiddenKey
    : orderingKey(out) === orderingKey(clean);
  if (matchesReference) {
    const diffIdx = out.findIndex(
      (tok, idx) => idx > 0 && orderingKey([tok]) !== orderingKey([out[0]]));
    if (diffIdx > 0) [out[0], out[diffIdx]] = [out[diffIdx], out[0]];
  }
  return out;
}

export function normalizeGrammarExercise(
  raw: any,
  index = 0,
  defaultSource: ExerciseSourceOrigin = 'original',
  normalizeOptions?: NormalizeGrammarOptions
): GrammarExercise | null {
  if (!raw || typeof raw !== 'object') return null;
  const allowAnswerless = grammarFlag(normalizeOptions?.allowAnswerless);
  const question = capField(raw.question || raw.sentenceWithBlank || raw.faultySentence || raw.prompt || '', MAX_GRAMMAR_QUESTION_CHARS);
  const correctAnswer = capField(raw.correctAnswer || '', MAX_GRAMMAR_ANSWER_CHARS);
  if (!question || (!correctAnswer && !allowAnswerless)) return null;

  // Review23 R22: isValidGrammarExerciseType canonicalises for the
  // check but the raw cased type ('Multiple_Choice') was stored —
  // every downstream exact check (options cap, sentence ordering,
  // short-answer) then missed it and options could omit the answer.
  const type: GrammarExerciseType =
    canonicalGrammarExerciseType(raw.type) ?? 'multiple_choice';

  // Team7: dedupe case-insensitively — 'Der' + 'der' both grade correct
  // (comparison is case-insensitive), so they are one option, not two.
  // Review23 R23: the editor text parser already deduped NFD/spacing
  // variants (R15), but this import/sync path keyed on raw lowercase,
  // so 'schön' + NFD 'schön' (and 'im  Park', 'schön.') dealt as
  // separate options that all grade correct. Key on the same
  // normalisation grading uses.
  const answerKey = (v: string) => normalizeGermanGrammarAnswer(v);
  // First occurrence wins: a later 'schön.' variant must not replace
  // the clean stored option text.
  const dedupeByAnswerKey = (values: string[]): string[] => {
    const byKey = new Map<string, string>();
    for (const v of values) {
      const k = answerKey(v);
      if (!byKey.has(k)) byKey.set(k, v);
    }
    return Array.from(byKey.values());
  };
  let options: string[] | undefined = Array.isArray(raw.options)
    ? dedupeByAnswerKey(
        raw.options
          .map((o: any) => capField(o, MAX_GRAMMAR_ANSWER_CHARS))
          .filter(Boolean)
      )
    : undefined;

  if (
    correctAnswer &&
    (type === 'multiple_choice' || type === 'choose_correct_sentence') &&
    options &&
    options.length > 0
  ) {
    if (!options.some((o) => answerKey(o) === answerKey(correctAnswer))) {
      options = [correctAnswer, ...options];
    }
    // Cap AFTER ensuring the correct answer is present (pass2 #8:
    // slice-then-unshift produced 9 options). Review23 R2: a correct
    // answer sitting past the cap in the stored list was sliced off
    // entirely — an unwinnable question. Keep it, drop a distractor.
    if (options.length > MAX_GRAMMAR_OPTIONS) {
      const correctIdx = options.findIndex(
        (o) => answerKey(o) === answerKey(correctAnswer)
      );
      options = options.slice(0, MAX_GRAMMAR_OPTIONS);
      if (correctIdx >= MAX_GRAMMAR_OPTIONS) {
        options[MAX_GRAMMAR_OPTIONS - 1] = correctAnswer;
      }
    }
  }
  if (type === 'short_answer' && options && options.length === 0) {
    options = undefined;
  }

  let tokens: string[] | undefined = Array.isArray(raw.tokens)
    ? raw.tokens
        .slice(0, MAX_GRAMMAR_TOKENS)
        .map((t: any) => capField(t, 100))
        .filter(Boolean)
    : undefined;
  if (type === 'sentence_ordering' && correctAnswer) {
    // FIX165 #5: tokens must be able to compose the correct answer —
    // stale tokens (answer edited after import) made the exercise
    // unwinnable. Rebuild from the answer when the multiset differs.
    const splitTokens = correctAnswer.split(/\s+/).filter(Boolean).slice(0, MAX_GRAMMAR_TOKENS);
    const multiset = (arr: string[]) => [...arr].map((s) => s.toLowerCase()).sort().join('␞');
    if (splitTokens.length >= 2 && (!tokens || multiset(tokens) !== multiset(splitTokens))) {
      tokens = [...splitTokens];
    }
  }


  const acceptedAnswers =
    correctAnswer && Array.isArray(raw.acceptedAnswers)
      ? dedupeByAnswerKey(
          [
            correctAnswer,
            ...raw.acceptedAnswers
              .slice(0, 9)
              .map((a: any) => capField(a, MAX_GRAMMAR_ANSWER_CHARS))
          ].filter(Boolean)
        )
      : undefined;

  // Review23 R3: an accepted variant sitting in options is a second
  // correct choice (grading accepts it) — drop it as a distractor,
  // like buildGrammarExerciseOptions already does for game pools.
  if (options && acceptedAnswers && acceptedAnswers.length > 1) {
    const acceptedKeys = new Set(
      acceptedAnswers
        .filter((a) => answerKey(a) !== answerKey(correctAnswer))
        .map((a) => answerKey(a)));
    if (acceptedKeys.size > 0) {
      options = options.filter((o) => !acceptedKeys.has(answerKey(o)));
    }
  }

  const sourceKey = grammarKey(raw.source);
  const source: ExerciseSourceOrigin =
    ['generated', 'مولد', 'مُولّد'].includes(sourceKey) ? 'generated'
    : ['original', 'أصلي'].includes(sourceKey) ? 'original' : defaultSource;

  return {
    id: capField(raw.id || `gexq_${Date.now()}_${index}`, 100),
    type,
    ...(raw.prompt ? { prompt: capField(raw.prompt, MAX_GRAMMAR_QUESTION_CHARS) } : {}),
    question,
    ...(raw.sentenceWithBlank ? { sentenceWithBlank: capField(raw.sentenceWithBlank, MAX_GRAMMAR_QUESTION_CHARS) } : {}),
    ...(raw.faultySentence ? { faultySentence: capField(raw.faultySentence, MAX_GRAMMAR_QUESTION_CHARS) } : {}),
    ...(tokens && tokens.length > 0 ? { tokens } : {}),
    ...(options && options.length > 0 ? { options } : {}),
    correctAnswer,
    ...(acceptedAnswers && acceptedAnswers.length > 1 ? { acceptedAnswers } : {}),
    ...(raw.explanation ? { explanation: capField(raw.explanation, 2000) } : {}),
    ...(raw.explanationAr ? { explanationAr: capField(raw.explanationAr, 2000) } : {}),
    ...(raw.explanationDe ? { explanationDe: capField(raw.explanationDe, 2000) } : {}),
    ...(raw.explanationEn ? { explanationEn: capField(raw.explanationEn, 2000) } : {}),
    ...(raw.ruleRef ? { ruleRef: capField(raw.ruleRef, 100) } : {}),
    source,
    ...(raw.isUncertain ? { isUncertain: true } : {}),
    ...(raw.uncertaintyReason ? { uncertaintyReason: capField(raw.uncertaintyReason, 500) } : {})
  };
}

export function normalizeGrammarContent(
  raw: any,
  fallbackTitle = 'درس قواعد',
  fallbackTopic = 'Grammatik',
  defaultOrigin: LernstudioContentOrigin = 'teacher_created',
  normalizeOptions?: NormalizeGrammarOptions
): GrammarContent | undefined {
  if (!raw || typeof raw !== 'object') return undefined;

  // R23 R33: duplicate rule/example/exercise ids (synced/AI sets)
  // judged two different entries as one — remint later duplicates,
  // content kept, first id untouched (like set-item save, R23).
  const remintDupIds = <T extends { id: string }>(list: T[], prefix: string): T[] => {
    const seen = new Set<string>();
    return list.map((entry, idx) => {
      const id = typeof entry.id === 'string' ? entry.id.trim() : '';
      if (id && !seen.has(id)) { seen.add(id); return { ...entry, id }; }
      let reminted = `${prefix}_${idx + 1}`;
      let suffix = 2;
      while (seen.has(reminted)) reminted = `${prefix}_${idx + 1}_${suffix++}`;
      seen.add(reminted);
      return { ...entry, id: reminted };
    });
  };
  const rules: GrammarRule[] = remintDupIds(Array.isArray(raw.rules)
    ? raw.rules.map((r: any, idx: number) => normalizeGrammarRule(r, idx)).filter((r): r is GrammarRule => Boolean(r))
    : [], 'rule');
  const examples: GrammarExample[] = remintDupIds(Array.isArray(raw.examples)
    ? raw.examples
        .map((e: any, idx: number) => normalizeGrammarExample(e, idx))
        .filter((e): e is GrammarExample => Boolean(e))
    : [], 'gex');
  const exercises: GrammarExercise[] = remintDupIds(Array.isArray(raw.exercises)
    ? raw.exercises
        .map((ex: any, idx: number) => normalizeGrammarExercise(ex, idx, 'original', normalizeOptions))
        .filter((ex): ex is GrammarExercise => Boolean(ex))
    : [], 'ex');

  // R23 R33: refs kept duplicate/tombstoned ids, script-bearing
  // mimes (svg/html), '[object Object]' names/keys, NaN/negative
  // dimensions, and dropped Arabic-digit dims/order.
  const refNumber = (v: unknown): number | undefined => {
    const n = typeof v === 'number' ? v
      : typeof v === 'string' && v.trim()
        ? Number(v.trim().normalize('NFKC')
            .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10)))
        : NaN;
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined;
  };
  const SAFE_REF_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);
  const seenRefIds = new Set<string>();
  const pageImageRefs: GrammarPageImageRef[] | undefined = Array.isArray(raw.pageImageRefs)
    ? raw.pageImageRefs.flatMap((p: any, idx: number) => {
        if (!p || typeof p !== 'object' || grammarItemTombstoned(p)) return [];
        const id = typeof p.id === 'string' ? p.id.trim()
          : typeof p.id === 'number' && Number.isFinite(p.id) ? String(p.id) : '';
        if (!id || seenRefIds.has(id)) return [];
        seenRefIds.add(id);
        const mime = typeof p.mimeType === 'string'
          ? p.mimeType.split(';')[0].trim().toLowerCase() : '';
        const sizeBytes = refNumber(p.sizeBytes);
        const width = refNumber(p.width);
        const height = refNumber(p.height);
        const localStorageKey = capField(p.localStorageKey, 300);
        const checksum = capField(p.checksum, 300);
        return [{
          id,
          fileName: capField(p.fileName, 300) || `page_${idx + 1}.jpg`,
          mimeType: SAFE_REF_MIMES.has(mime) ? mime : 'image/jpeg',
          ...(sizeBytes !== undefined ? { sizeBytes } : {}),
          ...(width !== undefined ? { width } : {}),
          ...(height !== undefined ? { height } : {}),
          pageOrder: refNumber(p.pageOrder) ?? idx + 1,
          ...(localStorageKey ? { localStorageKey } : {}),
          ...(checksum ? { checksum } : {}),
        }];
      })
    : undefined;

  const originKey = typeof raw.origin === 'string'
    ? raw.origin.normalize('NFKC').trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  const origin: LernstudioContentOrigin =
    originKey === 'builtin' || originKey === 'مدمج' ? 'builtin'
    : originKey === 'teacher_created' ? 'teacher_created' : defaultOrigin;

  return {
    lessonTitle: firstCapField([raw.lessonTitle, raw.lessonTitleAr, raw.lessonTitleDe, fallbackTitle], 300),
    ...(raw.lessonTitleAr ? { lessonTitleAr: capField(raw.lessonTitleAr, 300) } : {}),
    ...(raw.lessonTitleDe ? { lessonTitleDe: capField(raw.lessonTitleDe, 300) } : {}),
    ...(raw.lessonTitleEn ? { lessonTitleEn: capField(raw.lessonTitleEn, 300) } : {}),
    grammarTopic: firstCapField([raw.grammarTopic, raw.grammarTopicDe, raw.grammarTopicAr, fallbackTopic], 300),
    ...(raw.grammarTopicAr ? { grammarTopicAr: capField(raw.grammarTopicAr, 300) } : {}),
    ...(raw.grammarTopicDe ? { grammarTopicDe: capField(raw.grammarTopicDe, 300) } : {}),
    ...(raw.grammarTopicEn ? { grammarTopicEn: capField(raw.grammarTopicEn, 300) } : {}),
    explanationAr: firstCapField([raw.explanationAr, raw.explanation, raw.explanationDe, raw.explanationEn], 8000),
    ...(raw.explanationDe ? { explanationDe: capField(raw.explanationDe, 8000) } : {}),
    ...(raw.explanationEn ? { explanationEn: capField(raw.explanationEn, 8000) } : {}),
    rules,
    examples,
    exercises,
    origin,
    ...(pageImageRefs && pageImageRefs.length > 0 ? { pageImageRefs } : {}),
    ...(raw.sourceBookInfo ? { sourceBookInfo: capField(raw.sourceBookInfo, 500) } : {}),
    ...(raw.extractionConfidenceNote
      ? { extractionConfidenceNote: String(raw.extractionConfidenceNote).trim() }
      : {})
  };
}

/**
 * Non-destructively normalizes any LernstudioSet (including legacy vocab/verb sets).
 */
export function normalizeLernstudioSet(raw: any, normalizeOptions?: NormalizeGrammarOptions): LernstudioSet {
  const safeRaw = raw && typeof raw === 'object' ? raw : {};
  const title = String(safeRaw.title || 'مجموعة بدون اسم').trim();
  const topic = String(safeRaw.topic || safeRaw.category || 'Wortschatz').trim();
  const items = Array.isArray(safeRaw.items) ? safeRaw.items : [];
  const cleanIdKey = grammarKey(safeRaw.id);
  const originDefault: LernstudioContentOrigin =
    cleanIdKey.startsWith('curric_') || cleanIdKey.startsWith('set_def_')
      || ['builtin', 'مدمج'].includes(grammarKey(safeRaw.contentOrigin))
      ? 'builtin'
      : 'teacher_created';

  const grammarContent = safeRaw.grammarContent
    ? normalizeGrammarContent(safeRaw.grammarContent, title, topic, originDefault, normalizeOptions)
    : undefined;

  const allowAnswerless = grammarFlag(normalizeOptions?.allowAnswerless);
  const customExercises: LernstudioExercise[] | undefined = Array.isArray(safeRaw.customExercises)
    ? safeRaw.customExercises.filter(
        (ex: any) => ex && typeof ex === 'object' && ex.question && (ex.correctAnswer || allowAnswerless)
      )
    : undefined;

  // R22: padded id split set identity; a synced B1+ level stayed a
  // playable above-cap set; padded/cased difficulty/kind matched no
  // filter chip. Canonicalise at this choke point (A2 cap, like
  // import/worksheet already do).
  const rawLevel = String(safeRaw.level || '').normalize('NFKC')
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
    .trim().toUpperCase().replace(/[\s-]+/g, '');
  const levelMatch = rawLevel.match(/([ABC])([12])(?:\.[12])?/);
  const cleanDifficulty = grammarKey(safeRaw.difficulty);
  const cleanKind = cleanSetKind(safeRaw);
  const candidate: LernstudioSet = {
    ...safeRaw,
    id: String(safeRaw.id || '').trim() || `set_${Date.now()}`,
    title,
    level: levelMatch && levelMatch[1] === 'A' && levelMatch[2] === '1' ? 'A1' : levelMatch ? 'A2' : 'A1',
    topic,
    difficulty:
      ['hard', 'صعب', 'schwer'].includes(cleanDifficulty) ? 'hard'
      : ['easy', 'سهل', 'leicht'].includes(cleanDifficulty) ? 'easy' : 'medium',
    ...(cleanKind ? { setKind: cleanKind as LernstudioSetKind } : {}),
    items,
    ...(customExercises ? { customExercises } : {}),
    ...(grammarContent ? { grammarContent } : {}),
    contentOrigin: ['builtin', 'مدمج'].includes(grammarKey(safeRaw.contentOrigin))
      ? 'builtin'
      : grammarKey(safeRaw.contentOrigin) === 'teacher_created'
        ? 'teacher_created' : originDefault,
    createdAt: safeRaw.createdAt || new Date().toISOString(),
    // C9: parse an ISO updatedAt with Date.parse FIRST — Number('2026-…')
    // is NaN, so a valid ISO timestamp used to be re-stamped with Date.now()
    // and an old copy looked newest, overwriting a newer peer edit.
    updatedAt: (() => {
      const raw = (safeRaw as any).updatedAt;
      const parsed =
        typeof raw === 'number' ? raw : Date.parse(String(raw ?? ''));
      return Number.isFinite(parsed) && parsed > 0
        ? parsed
        : Number(raw) || Date.now();
    })()
  };

  // Review 17 #41: an unrecognised kind (e.g. Grain's old 'vocabulary')
  // is re-inferred so the editor shows a kind selected instead of none.
  const validKinds: LernstudioSetKind[] = ['vocab', 'verb_group', 'grammar', 'mixed'];
  if (!candidate.setKind || !validKinds.includes(candidate.setKind)) {
    candidate.setKind = inferSetKind(candidate);
  }

  return candidate;
}

/**
 * Returns unified grammar exercises from both `set.grammarContent.exercises`
 * and grammar-compatible `set.customExercises`, deduplicated by id.
 */
export function getGrammarLessonExercises(
  set?: Partial<LernstudioSet> | null,
  normalizeOptions?: NormalizeGrammarOptions
): GrammarExercise[] {
  if (!set) return [];
  const results: GrammarExercise[] = [];
  const seenIds = new Set<string>();
  const allowAnswerless = grammarFlag(normalizeOptions?.allowAnswerless);

  if (set.grammarContent?.exercises && Array.isArray(set.grammarContent.exercises)) {
    set.grammarContent.exercises.forEach((ex, idx) => {
      const normalized = normalizeGrammarExercise(ex, idx, 'original', normalizeOptions);
      if (normalized && !seenIds.has(normalized.id)) {
        seenIds.add(normalized.id);
        results.push(normalized);
      }
    });
  }

  if (Array.isArray(set.customExercises)) {
    set.customExercises.forEach((ex, idx) => {
      if (!ex || !ex.question || (!ex.correctAnswer && !allowAnswerless)) return;
      if (seenIds.has(ex.id)) return;
      const isGrammarOrMc =
        isValidGrammarExerciseType(ex.type) ||
        grammarKey(ex.type) === 'sentence_builder';
      if (!isGrammarOrMc) return;
      const normalized = normalizeGrammarExercise(ex, idx, 'original', normalizeOptions);
      if (normalized && !seenIds.has(normalized.id)) {
        seenIds.add(normalized.id);
        results.push(normalized);
      }
    });
  }

  return results;
}

/**
 * R15-14: built-in grammar exercises store the correct option FIRST
 * (32/32), so any surface rendering options in stored order (worksheet,
 * Teach practice) teaches "pick the first one". Shuffle deterministically
 * per exercise + caller seed (worksheet variant / Teach session) so the
 * answer position varies between exercises and sessions but stays stable
 * within one render/print. Correct-answer tracking is by value, so it is
 * unaffected. Ordering tokens are shuffled too and never left already
 * solved. The stored exercise is never mutated.
 */
export function shuffleGrammarExerciseForDisplay(
  exercise: GrammarExercise,
  seedKey: string
): GrammarExercise {
  let hash = 0;
  const seed = `${seedKey}::${exercise.id || ''}::${exercise.question || ''}`;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  const random = (): number => {
    hash = (hash + 0x6d2b79f5) | 0;
    let t = Math.imul(hash ^ (hash >>> 15), 1 | hash);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const shuffle = <T,>(arr: T[]): T[] => {
    const result = [...arr];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  };

  const next: GrammarExercise = { ...exercise };
  if (Array.isArray(exercise.options) && exercise.options.length > 1) {
    next.options = shuffle(exercise.options);
  }
  if (Array.isArray(exercise.tokens) && exercise.tokens.length > 1) {
    const shuffled = shuffle(exercise.tokens);
    // Review23 R2: avoid the SOLUTION order, not the stored order —
    // stored tokens are often already scrambled (sanitizer/AI import),
    // so avoiding only the stored order landed on the solved sentence
    // (a 2-token exercise was solved 200/200 seeds). Fall back to the
    // stored order when the answer cannot be split into these tokens.
    // R3: compare normalized joins, not raw tokens — punctuation-less
    // or multi-word tokens defeated the exact compare (solved display).
    const solutionKey = orderingKey(
      String(exercise.correctAnswer || '').trim().split(/\s+/).filter(Boolean));
    const alreadySolved = solutionKey !== ''
      ? orderingKey(shuffled) === solutionKey
      : orderingKey(shuffled) === orderingKey(exercise.tokens);
    if (alreadySolved) {
      const swapIdx = shuffled.findIndex(
        (tok) => orderingKey([tok]) !== orderingKey([shuffled[0]])
      );
      if (swapIdx > 0) [shuffled[0], shuffled[swapIdx]] = [shuffled[swapIdx], shuffled[0]];
    }
    next.tokens = shuffled;
  }
  return next;
}

/**
 * R15-39: a sentence-ordering word bank piece is used up once picked.
 * Count-aware so a token that legitimately appears twice in the bank can
 * be picked twice, but never a third time.
 */
export function isOrderingBankPieceUsed(
  bankTokens: string[],
  bankIndex: number,
  usedTokens: string[]
): boolean {
  // R18: junk arrays crashed; NFD used token never matched its NFC
  // bank piece, so a spent piece stayed pickable.
  if (!Array.isArray(bankTokens) || !Array.isArray(usedTokens)) return true;
  const token = bankTokens[bankIndex];
  if (token === undefined) return true;
  const key = (t: unknown) => String(t ?? '').normalize('NFC');
  const rankAmongSame = bankTokens
    .slice(0, bankIndex + 1)
    .filter((tok) => key(tok) === key(token)).length;
  const usedCount = usedTokens.filter((tok) => key(tok) === key(token)).length;
  return rankAmongSame <= usedCount;
}

/**
 * Normalizes student & reference German answers for reliable comparison across exercises:
 * - trims outer whitespace
 * - collapses repeated internal whitespace
 * - unifies typographic quotes/apostrophes/dashes
 * - case-insensitive comparison
 * - optional trailing punctuation tolerance for typed/ordered answers
 */
export function normalizeGermanGrammarAnswer(
  value: string | undefined | null,
  options?: { ignoreTrailingPunctuation?: boolean }
): string {
  // R23 R32: fullwidth Latin (Ｈｕｎｄ from some keyboards), ZWSP
  // copy-paste twins and Arabic-Indic digits graded wrong against
  // their ASCII twin. NFKC folds fullwidth; strip zero-width marks.
  let s = String(value || '')
    .normalize('NFKC')
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
    .normalize('NFC')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!grammarExplicitFalse(options?.ignoreTrailingPunctuation)) {
    // R23 R32: Arabic trailing punctuation (؟ ، ؛) kept the answer wrong.
    s = s.replace(/[.!?;:,؟،؛]+$/g, '').trim();
  }
  return s.toLowerCase();
}

export function evaluateNormalizedGrammarAnswer(
  studentAnswer: string | undefined | null,
  expected: {
    correctAnswer: string;
    acceptedAnswers?: string[];
    ignoreTrailingPunctuation?: boolean;
  }
): boolean {
  if (!expected || typeof expected !== 'object') return false;
  const normStudent = normalizeGermanGrammarAnswer(studentAnswer, {
    ignoreTrailingPunctuation: expected.ignoreTrailingPunctuation
  });
  if (!normStudent) return false;

  // R18: a string acceptedAnswers spread into single chars — any
  // one-letter answer graded correct.
  const candidates = [expected.correctAnswer, ...(Array.isArray(expected.acceptedAnswers) ? expected.acceptedAnswers : [])].filter(Boolean);
  for (const cand of candidates) {
    const normCand = normalizeGermanGrammarAnswer(cand, {
      ignoreTrailingPunctuation: expected.ignoreTrailingPunctuation
    });
    if (normCand && normStudent === normCand) {
      return true;
    }
  }
  return false;
}

export function getLocalizedGrammarField(
  obj: Record<string, any> | undefined | null,
  baseKey: string,
  language: string = 'ar'
): string {
  if (!obj || typeof obj !== 'object') return '';
  // R23 R25: junk object fields printed '[object Object]'; full
  // language names ('german') fell into the Arabic branch.
  const rawLang = grammarKey(typeof language === 'string' ? language : 'ar');
  const lang = ['german', 'deutsch', 'ger', 'de'].includes(rawLang.split('_')[0]) ? 'de'
    : ['english', 'eng', 'en'].includes(rawLang.split('_')[0]) ? 'en'
    : rawLang.split('_')[0];
  const pick = (keys: string[]): string => {
    for (const k of keys) {
      const v = obj[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
      if (typeof v === 'number' && Number.isFinite(v)) return String(v);
    }
    return '';
  };
  if (lang === 'de') return pick([`${baseKey}De`, baseKey, `${baseKey}En`, `${baseKey}Ar`]);
  if (lang === 'en') return pick([`${baseKey}En`, baseKey, `${baseKey}De`, `${baseKey}Ar`]);
  return pick([`${baseKey}Ar`, baseKey, `${baseKey}De`, `${baseKey}En`]);
}

/**
 * Ensures any accidental base64 blobs on grammar set media/items are stripped before sync
 * while preserving lightweight `pageImageRefs` metadata and all rules/examples/exercises.
 */
export function stripHeavyGrammarMediaForSync<T extends Record<string, any>>(setObj: T): T {
  if (!setObj || typeof setObj !== 'object') return setObj;
  const copy: any = { ...setObj };
  // R18: top-level media and ' DATA:' blobs survived the sync strip.
  // R23 R25: the same blobs nested in customExercises / grammar
  // exercises+examples and under data/thumbnail keys in page refs
  // survived and bloated every sync payload.
  // R23 R31: imageData/audioData (the page-image store's own field
  // names) were missing — those blobs survived every sync strip.
  const MEDIA_KEYS = [
    'imageUrl', 'imageDataUrl', 'imageData', 'audioUrl', 'audioDataUrl',
    'audioData', 'videoData', 'videoDataUrl', 'image',
    'thumbnailDataUrl', 'thumbnail', 'base64Data', 'dataUrl',
  ];
  const stripRecord = (rec: any): any => {
    if (!rec || typeof rec !== 'object') return rec;
    const out = { ...rec };
    for (const mediaKey of MEDIA_KEYS) {
      const val = out[mediaKey];
      if (typeof val === 'string' && (val.trim().toLowerCase().startsWith('data:') || val.length > 500)) {
        delete out[mediaKey];
      }
    }
    // A bare `data` field holding a data: blob is media, not metadata.
    if (typeof out.data === 'string' && out.data.trim().toLowerCase().startsWith('data:')) {
      delete out.data;
    }
    return out;
  };
  const stripList = (list: any): any =>
    Array.isArray(list) ? list.map(stripRecord) : list;
  const strippedTop = stripRecord(copy);
  for (const k of Object.keys(copy)) if (!(k in strippedTop)) delete copy[k];
  Object.assign(copy, strippedTop);
  if (Array.isArray(copy.items)) copy.items = stripList(copy.items);
  if (Array.isArray(copy.customExercises)) copy.customExercises = stripList(copy.customExercises);
  if (copy.grammarContent && typeof copy.grammarContent === 'object') {
    const gcCopy = stripRecord({ ...copy.grammarContent });
    if (Array.isArray(gcCopy.exercises)) gcCopy.exercises = stripList(gcCopy.exercises);
    if (Array.isArray(gcCopy.examples)) gcCopy.examples = stripList(gcCopy.examples);
    if (Array.isArray(gcCopy.rules)) gcCopy.rules = stripList(gcCopy.rules);
    if (Array.isArray(gcCopy.pageImageRefs)) {
      gcCopy.pageImageRefs = gcCopy.pageImageRefs.map((ref: any) => {
        if (!ref || typeof ref !== 'object') return ref;
        const rest = stripRecord(ref);
        delete rest.base64Data;
        delete rest.dataUrl;
        return rest;
      });
    }
    delete gcCopy.rawImages;
    delete gcCopy.uploadedImagesBase64;
    copy.grammarContent = gcCopy;
  }
  return copy;
}
