import {
  LernstudioSet,
  LernstudioItem,
  LernstudioLevel,
  LernstudioDifficulty,
  LernstudioExercise,
  LernstudioWordType,
  LernstudioSetKind,
  VerbConjugationForms
} from '../types/lernstudio';
import {
  rebuildSentence4Elements,
  isSentence4ElementsValid,
  conjugateGermanVerb,
  detectWordType
} from './lernstudioWorksheetBuilder';
import {
  getGrammarLessonExercises,
  hasGrammarContent,
  isGrammarSet,
  isValidGrammarExerciseType,
  normalizeGrammarContent,
  normalizeGrammarExercise,
  stripHeavyGrammarMediaForSync
} from './grammarEngine';
import { sanitizeSeriesEdition } from './seriesMeta';
import { buildMissingLetterMask } from './lernstudioVocabularyAdapter';

// R23 R37: difficulty 'Hard'/'صعب'/fullwidth demoted to medium/easy,
// hasArticles:'false' enabled the article game, setKind 'Verb-Group'
// was dropped before resolveSetKindFromContent could read it.
const aiKey = (v: unknown): string =>
  typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
        .trim().toLowerCase().replace(/[\s-]+/g, '_')
    : '';
const canonDifficulty = (v: unknown): LernstudioDifficulty => {
  const k = aiKey(v);
  if (['hard', 'صعب', 'schwer'].includes(k)) return 'hard';
  if (['easy', 'سهل', 'leicht'].includes(k)) return 'easy';
  return 'medium';
};
const aiFlag = (v: unknown): boolean =>
  v === true || v === 1 ||
  ['true', 'yes', 'on', '1', '١', 'نعم', 'أيوه', 'ايوه'].includes(aiKey(v));

export interface PromptGenConfig {
  topic: string;
  grade?: string;
  level: LernstudioLevel;
  difficulty: LernstudioDifficulty;
  itemCount: number | 'auto';
  teacherName?: string;
  setMode?: 'auto' | 'vocab' | 'verb' | 'grammar' | 'mixed';
  includeSentences?: boolean;
  includeExercises?: boolean;
  includeVerbConjugation?: boolean;
}

export function generateUniversalSmartLernstudioPrompt(teacherName?: string): string {
  // R23 R33: backslash/newline/control in the teacher name broke
  // the JSON template the model is told to copy.
  const cleanTeacher = (typeof teacherName === 'string' ? teacherName : '')
    .replace(/[\\"\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return `أنت خبير مناهج لغة ألمانية ومصمم محتوى تعليمي تفاعلي لتطبيق (Glück Teacher – Lernstudio).
سأرسل لك الآن صورة (أو عدة صور / نص) من درس في كتاب اللغة الألمانية أو كراسة التدريبات.

مهمتك الذكية (التصرف التلقائي خطوة بخطوة):
1. افحص صورة الدرس المرفقة جيداً واستنتج تلقائياً:
   - عنوان الدرس وموضوعه (title & topic)
   - المستوى الأوروبي المناسب (level: A1 أو A2) ومستوى الصعوبة (difficulty: easy أو medium أو hard)
   - نوع السيت الأنسب لمحتوى الصورة (setKind):
     * "vocab" -> إذا كانت الصفحة تركز على كلمات ومفردات جديدة.
     * "verb_group" -> إذا كانت الصفحة تركز على أفعال وتصريف الأفعال (Konjugation).
     * "grammar" -> إذا كانت الصفحة تشرح قاعدة نحوية أو تدريبات قواعد فقط.
     * "mixed" -> إذا كانت الصفحة تجمع بين كلمات جديدة + شرح وتدريبات قواعد معاً.
   - الصف الدراسي المستهدف (grade: من "جريد 1" إلى "جريد 12").
   - الكتاب والمرحلة إن كانا واضحين من الصورة (series: sonnenschein أو dabei أو beste_freunde أو deutsch_profis أو schritte أو ping_pong، و edition: المرحلة داخل الكتاب مثل A1.1 أو A1.2 أو A2.1 أو A2.2 أو grade1 إلى grade6 أو grade10 أو vol1 إلى vol3) — وإن لم يكونا واضحين اتركهما وسيُحفظ السيت في "المنهج العام" (general).

2. قاعدة السؤال الذكي قبل التوليد (مهم جداً):
   - إذا لم أذكر لك (نوع السيت) أو (الصف الدراسي / الجريد) مع الصورة، ولم تكن واضحة بنسبة 100% من الصورة، توقف واسألني أولاً بالعربية في رسالة قصيرة جداً ومباشرة:
     "قبل استخراج الكود، فضلاً حدد لي:
      1️⃣ نوع السيت المطلوب؟ (كلمات Vocab / أفعال Verbs / قواعد Grammar / شامل Mixed)
      2️⃣ دا جريد كام؟ (من جريد 1 إلى جريد 12)"
   - أما إذا كتبتُ لك النوع والجريد مع الصورة (أو بمجرد أن أرد عليك)، ابدأ فوراً بإخراج كود JSON النهائي فقط بدون أي كلام إضافي.

3. قواعد استخراج المحتوى الصارمة (بدون تأليف عشوائي):
   - التزم تماماً بالكلمات والأفعال والقواعد والتمارين الموجودة في صورة الدرس المرفقة.
   - في حالة وجود كلمات أو أفعال ("vocab" أو "verb_group" أو "mixed")، املأ مصفوفة "items" بحيث يحتوي كل عنصر على:
     * "german": الكلمة بالألمانية مع الأرتيكل للأسماء (مثل "der Hund", "die Schule", "das Buch", "spielen").
     * "article": فقط للأسماء ("der" أو "die" أو "das") وبدون أرتيكل للأفعال والصفات.
     * "arabic": الترجمة العربية الدقيقة.
     * "syllables": تقسيم الكلمة (بدون الأرتيكل) إلى مقطعين صوتيين أو أكثر (مثل ["Schu", "le"] أو ["fah", "ren"]).
     * "plural": صيغة الجمع مع الأرتيكل للأسماء (مثل "die Bücher").
     * "wordType": نوع الكلمة ("noun" | "verb" | "adjective" | "phrase" | "other").
     * "conjugation": للأفعال فقط في المضارع Präsens بالحقول {"ich","du","er_sie_es","wir","ihr","sie_Sie"} مع مراعاة تغير الحروف المتحركة.
     * "exampleSentenceGerman": جملة مثال ألمانية صحيحة من 4 أجزاء.
     * "exampleSentenceArabic": ترجمة الجملة للعربية.
     * "sentence4Elements": نفس جملة "exampleSentenceGerman" مقسمة بالضبط إلى 4 عناصر في مصفوفة (مجموعها بمسافات يطابق الجملة تماماً).
     * "missingLetterWord": الكلمة بدون أرتيكل مع إخفاء حرف واحد بعلامة "_" (مثل "B_ch").
     * "emoji": إيموجي معبر.
   - في حالة وجود قواعد ("grammar" أو "mixed")، املأ كائن "grammarContent" كاملاً (ويمكن ترك "items": [] إذا كان السيت قواعد فقط "grammar"):
     * "lessonTitle", "lessonTitleAr", "grammarTopic", "explanationAr" (شرح عربي واضح ومبسط للقاعدة), "explanationDe"
     * "rules": مصفوفة قواعد منظمة (كل قاعدة بها "id", "title", "titleAr", "summaryAr", "pattern", واختيارياً جدول "table": {"headers":[...],"rows":[[...]]} و "tipAr").
     * "examples": من 4 إلى 6 أمثلة ("id", "german", "arabic", "highlight").
     * "exercises": جميع تمارين الصفحة الأصلية (مع وضع "source": "original") + تمارين إضافية مشابهة للتدريب (مع وضع "source": "generated") باستخدام الأنواع التالية:
       - "multiple_choice" (مع 4 خيارات في "options" و "correctAnswer")
       - "fill_blank" (أكمل الفراغ مع "options" و "correctAnswer")
       - "correct_mistake" (صحح الخطأ مع "faultySentence" و "options" و "correctAnswer")
       - "choose_correct_sentence" (اختر الجملة الصحيحة من "options")
       - "sentence_ordering" (ترتيب جملة مع مصفوفة الكلمات المبعثرة في "tokens" والجملة الكاملة في "correctAnswer")
       - "short_answer" (إجابة كتابية مع "correctAnswer" وبدائل مقبولة في "acceptedAnswers")
   - أضف أيضاً من 3 إلى 6 تمارين اختيار من متعدد في "customExercises" (مع تنويع الفاعل في جمل الأفعال مثل الأسماء المفردة "Ahmed"، والمركبة "Mona und Sara"، و"du und ich").

4. قواعد تنسيق JSON الصارمة:
   - عند توليد النتيجة، أخرج كود JSON خام وصالح 100% فقط (بدون علامات \`\`\`json وبدون أي نص قبل أو بعد الكود).
   - لا تستخدم أبداً فواصل زائدة (Trailing Commas) ولا تهرب الأقواس (لا تكتب \\[ أو \\{).

نموذج هيكل الـ JSON المطلوب إخراجه:
{
  "title": "عنوان الدرس المستخرج",
  "topic": "موضوع الدرس",
  "grade": "جريد 4",
  "level": "A1",
  "series": "dabei",
  "edition": "A1.2",
  "difficulty": "medium",
  "setKind": "vocab | verb_group | grammar | mixed",
  "contentOrigin": "teacher_created",
  "createdByTeacherName": "${cleanTeacher}",
  "hasArticles": true,
  "sentenceBuilderSupported": true,
  "description": "وصف مختصر للدرس",
  "items": [
    {
      "german": "das Buch",
      "article": "das",
      "arabic": "الكتاب",
      "syllables": ["Bu", "ch"],
      "plural": "die Bücher",
      "wordType": "noun",
      "exampleSentenceGerman": "Mona liest ein Buch.",
      "exampleSentenceArabic": "منى تقرأ كتاباً.",
      "emoji": "📖",
      "missingLetterWord": "B_ch",
      "sentence4Elements": ["Mona", "liest", "ein", "Buch."]
    },
    {
      "german": "lesen",
      "arabic": "يقرأ",
      "syllables": ["le", "sen"],
      "wordType": "verb",
      "conjugation": {
        "ich": "lese",
        "du": "liest",
        "er_sie_es": "liest",
        "wir": "lesen",
        "ihr": "lest",
        "sie_Sie": "lesen"
      },
      "exampleSentenceGerman": "Ahmed liest heute viel.",
      "exampleSentenceArabic": "أحمد يقرأ كثيراً اليوم.",
      "emoji": "📚",
      "missingLetterWord": "l_sen",
      "sentence4Elements": ["Ahmed", "liest", "heute", "viel."]
    }
  ],
  "grammarContent": {
    "lessonTitle": "عنوان القاعدة (إن وجد)",
    "lessonTitleAr": "عنوان القاعدة بالعربية",
    "grammarTopic": "اسم القاعدة",
    "origin": "teacher_created",
    "explanationAr": "شرح مبسط وواضح للقاعدة باللغة العربية.",
    "explanationDe": "Kurze deutsche Erklärung.",
    "rules": [
      {
        "id": "rule_1",
        "title": "Grundregel",
        "titleAr": "القاعدة الأساسية",
        "summaryAr": "ملخص القاعدة بالعربية.",
        "pattern": "Subjekt + Verb + ...",
        "table": {
          "headers": ["Pronomen", "Verb"],
          "rows": [["ich", "lese"], ["du", "liest"]]
        }
      }
    ],
    "examples": [
      {
        "id": "ex_1",
        "german": "Mona liest ein Buch.",
        "arabic": "منى تقرأ كتاباً.",
        "highlight": "liest"
      }
    ],
    "exercises": [
      {
        "id": "q_1",
        "type": "multiple_choice",
        "prompt": "اختر الإجابة الصحيحة:",
        "question": "Mona ______ heute ein Buch.",
        "options": ["liest", "lese", "lest", "lesen"],
        "correctAnswer": "liest",
        "explanationAr": "Mona = sie -> liest",
        "source": "original"
      },
      {
        "id": "q_2",
        "type": "sentence_ordering",
        "prompt": "رتب الكلمات لتكوين جملة صحيحة:",
        "question": "أحمد يقرأ كثيراً اليوم.",
        "tokens": ["heute", "Ahmed", "viel.", "liest"],
        "correctAnswer": "Ahmed liest heute viel.",
        "explanationAr": "الفعل في المركز الثاني.",
        "source": "generated"
      }
    ]
  },
  "customExercises": [
    {
      "type": "multiple_choice",
      "question": "Du und ich ______ (lesen) zusammen.",
      "options": ["lesen", "liest", "lese", "lest"],
      "correctAnswer": "lesen",
      "explanation": "Du und ich = wir -> lesen."
    }
  ]
}`;
}

export function generateLernstudioPrompt(config: PromptGenConfig): string {
  // R23 R32: a B1/C1 level printed verbatim into the prompt (above
  // the kids' A2 cap), a padded/Arabic setMode (' قواعد ') fell into
  // the vocab prompt, and an Arabic-digit/NaN itemCount printed
  // 'genau NaN'. Normalise once; every template below reads cfg.
  const raw: any = config && typeof config === 'object' ? config : {};
  const modeKey = typeof raw.setMode === 'string'
    ? raw.setMode.trim().toLowerCase() : '';
  const setMode = (['auto', 'تلقائي'].includes(modeKey) ? 'auto'
    : ['grammar', 'قواعد', 'قاعدة'].includes(modeKey) ? 'grammar'
    : ['mixed', 'مختلط'].includes(modeKey) ? 'mixed'
    : ['verb', 'verbs', 'أفعال', 'فعل'].includes(modeKey) ? 'verb'
    : ['vocab', 'مفردات', 'كلمات'].includes(modeKey) ? 'vocab'
    : undefined) as PromptGenConfig['setMode'];
  const countNum = typeof raw.itemCount === 'string'
    ? Number(raw.itemCount.trim()
        .replace(/[٠-٩۰-۹]/g, (d: string) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10)))
    : raw.itemCount;
  const itemCount: number | 'auto' = Number.isFinite(countNum) && countNum > 0
    ? Math.min(50, Math.max(1, Math.round(countNum))) : 'auto';
  const difficultyKey = aiKey(raw.difficulty);
  const cfg: PromptGenConfig = {
    ...raw,
    topic: typeof raw.topic === 'string' ? raw.topic : '',
    grade: typeof raw.grade === 'string' ? raw.grade : undefined,
    level: clampLernstudioLevel(raw.level),
    difficulty: difficultyKey ? canonDifficulty(difficultyKey) : 'easy',
    itemCount,
    teacherName: typeof raw.teacherName === 'string' ? raw.teacherName : undefined,
    setMode,
    includeVerbConjugation: aiFlag(raw.includeVerbConjugation),
  };
  if (cfg.setMode === 'auto') {
    return generateUniversalSmartLernstudioPrompt(cfg.teacherName);
  }
  const effectiveMode: 'vocab' | 'verb' | 'grammar' | 'mixed' =
    cfg.setMode || (cfg.includeVerbConjugation ? 'verb' : 'vocab');

  const isAuto = cfg.itemCount === 'auto';
  const countInstruction = isAuto
    ? 'Der KI-Assistent wählt automatisch die optimale Anzahl an Begriffen (z.B. 6, 8, 10, 12 oder 15 Wörter) basierend auf der hochgeladenen Lektion oder dem bereitgestellten Bild.'
    : `Erstelle genau ${cfg.itemCount} Wortschatz-Einträge.`;

  if (effectiveMode === 'grammar' || effectiveMode === 'mixed') {
    const isMixed = effectiveMode === 'mixed';
    return `Du bist ein pädagogischer Deutschlehrer und Lehrplanentwickler für Lernstudio (Glück Teacher).
Erstelle ein vollständiges, didaktisch strukturiertes ${
      isMixed ? 'Gemischtes Lern-Set (Wortschatz + Grammatik)' : 'Grammatik-Lern-Set (setKind: "grammar")'
    } im reinen JSON-Format.

Thema / Grammatikthema: ${cfg.topic}
Ziel-Klasse / الصف الدراسي: ${cfg.grade || 'جريد 3 - 6 / A1-A2'}
Niveau / المستوى: ${cfg.level}
Schwierigkeit: ${cfg.difficulty}

STRENGSTE REGELN:
1. Wenn der Benutzer Bilder oder Text einer Lehrbuchseite bereitstellt, extrahiere ALLE sichtbaren Erklärungen, Regeln, Beispiele und Original-Übungen exakt und markiere Original-Übungen mit "source": "original".
2. Zusätzliche selbst erstellte Übungen müssen klar mit "source": "generated" markiert werden.
3. Falls ein Ausschnitt im Bild unklar/unsicher ist, setze "isUncertain": true und erkläre den Grund in "uncertaintyReason".
4. Erstelle im Objekt "grammarContent":
   - "lessonTitle" (Deutsch), "lessonTitleAr" (Arabisch), "lessonTitleEn" (Englisch)
   - "grammarTopic", "explanationAr" (klare, schülergerechte arabische Erklärung), "explanationDe", "explanationEn"
   - "rules": 1-4 strukturierte Regel-Karten (mit "titleAr", "summaryAr", optional "pattern", optional "table": {"headers":[...],"rows":[[...]]}, optional "tipAr")
   - "examples": 4-6 zweisprachige Beispielsätze ("german", "arabic", "english", optional "highlight", "noteAr")
   - "exercises": 6-10 abwechslungsreiche Grammatikübungen mit den Typen:
     * "multiple_choice" (mit "options": [4 Optionen], "correctAnswer")
     * "fill_blank" (mit "sentenceWithBlank", optional "options", "correctAnswer")
     * "correct_mistake" (mit "faultySentence", optional "options", "correctAnswer")
     * "choose_correct_sentence" (mit "options": [3-4 Sätze], "correctAnswer")
     * "sentence_ordering" (mit "tokens": [einzelne Wörter/Blöcke], "correctAnswer": kompletter Satz)
     * "short_answer" (mit "correctAnswer", optional "acceptedAnswers": [...], OHNE Pflicht zu options)
   - "origin": "teacher_created"
${
  isMixed
    ? `5. Erstelle ZUSÄTZLICH mindestens 6-10 passende Wortschatz-Einträge in "items" (inkl. "german", "arabic", "article", "syllables", "exampleSentenceGerman", "exampleSentenceArabic", "sentence4Elements").`
    : `5. "items" darf ein leeres Array [] bleiben, da es ein reines Grammatik-Set ("setKind": "grammar") ist (oder optional 2-4 Schlüsselwörter enthalten).`
}

STRENGE JSON-REGELN:
- Gib AUSSCHLIESSLICH reines, valides JSON ohne \`\`\`json Code-Blöcke zurück.
- Keine Kommentare, keine Trailing Commas, keine maskierten Klammern (\\[ oder \\{).

JSON-VORLAGE:
{
  "title": "${cfg.topic}",
  "topic": "${cfg.topic}",
  "grade": "${cfg.grade || 'جريد 4 (Grade 4)'}",
  "level": "${cfg.level}",
  "difficulty": "${cfg.difficulty}",
  "setKind": "${isMixed ? 'mixed' : 'grammar'}",
  "contentOrigin": "teacher_created",
  "createdByTeacherName": "${(cfg.teacherName || '').replace(/"/g, '')}",
  "sentenceBuilderSupported": true,
  "description": "Grammatik-Set: ${cfg.topic} (${cfg.level})",
  "items": [],
  "grammarContent": {
    "lessonTitle": "${cfg.topic}",
    "lessonTitleAr": "${cfg.topic}",
    "grammarTopic": "${cfg.topic}",
    "origin": "teacher_created",
    "explanationAr": "شرح القاعدة باللغة العربية بأسلوب مبسط مع الأمثلة.",
    "explanationDe": "Kurze deutsche Zusammenfassung der Regel.",
    "explanationEn": "Clear English summary of the grammar rule.",
    "rules": [
      {
        "id": "rule_1",
        "title": "Grundregel",
        "titleAr": "القاعدة الأساسية",
        "summaryAr": "تفصيل القاعدة وكيفية التطبيق.",
        "pattern": "Subjekt + Verb (Pos. 2) + ...",
        "table": {
          "headers": ["Pronomen", "Endung", "Beispiel"],
          "rows": [["ich", "-e", "lerne"], ["du", "-st", "lernst"]]
        },
        "tipAr": "ملاحظة هامة للطلاب."
      }
    ],
    "examples": [
      {
        "id": "ex_1",
        "german": "Ich lerne heute Deutsch.",
        "arabic": "أنا أتعلم الألمانية اليوم.",
        "english": "I am learning German today.",
        "highlight": "lerne"
      }
    ],
    "exercises": [
      {
        "id": "q_1",
        "type": "multiple_choice",
        "prompt": "اختر الإجابة الصحيحة:",
        "question": "Mona ______ heute ein Buch.",
        "options": ["liest", "lese", "lest", "lesen"],
        "correctAnswer": "liest",
        "explanationAr": "Mona تعادل sie (هي)، والفعل lesen يتغير فيه e إلى ie.",
        "source": "original",
        "isUncertain": false
      },
      {
        "id": "q_2",
        "type": "sentence_ordering",
        "prompt": "رتب الكلمات لتكوين جملة صحيحة:",
        "question": "نحن نلعب كرة القدم غداً.",
        "tokens": ["spielen", "Wir", "morgen", "Fußball."],
        "correctAnswer": "Wir spielen morgen Fußball.",
        "explanationAr": "الفعل في المركز الثاني.",
        "source": "generated"
      }
    ]
  }
}`;
  }

  const verbInstructionBlock =
    effectiveMode === 'verb' || cfg.includeVerbConjugation
      ? `
WICHTIGE ANWEISUNG ZUR VERB-KONJUGATION (PRÄSENS SCHWERPUNKT):
DIESES SET SIND VERB-KONJUGATIONS-ÜBUNGEN IM PRÄSENS!
1. STRENGE EXTRAKTION: Identifiziere und extrahiere AUSSCHLIESSLICH Verben, die im bereitgestellten Lehrbuchtext, Arbeitsblatt oder Bild vorkommen (z.B. fahren, lesen, spielen, sprechen, lernen, essen, trinken, sein, haben, kochen). Erfinde KEINE unpassenden Verben!
2. AUSSCHLIESSLICH PRÄSENS: Teste ausschließlich die Gegenwart (Präsens), einschließlich regelmäßiger Verben, unregelmäßiger Verben und Verben mit Vokalwechsel (z.B. fahren -> du fährst, lesen -> er liest, sprechen -> du sprichst, sehen -> er sieht, sein -> ich bin/du bist/er ist, haben -> du hast/er hat).
3. VARIATION DER SUBJEKTE (SEHR WICHTIG):
   Verwende NICHT nur einfache Pronomen (ich, du, er/sie/es, wir, ihr, sie/Sie). Mische abwechslungsreich:
   - Personalpronomen: "Ich", "du", "wir", "ihr", "er", "sie"
   - Einzelnamen: z.B. "Ahmed", "Mona", "Lukas"
   - Mehrere Namen: z.B. "Ahmed und Mona", "Sara und Lisa"
   - Kombinierte Subjekte: z.B. "du und ich" (= wir -> spielen), "Ahmed und ich" (= wir -> lernen)
   - Nomen aus der Lektion: z.B. "Die Kinder", "Der Lehrer", "Die Katze"
4. FORMAT DER VERBKONJUGATIONS-ÜBUNGEN (customExercises):
   Erstelle in "customExercises" Satz-Vervollständigungsaufgaben (type: "multiple_choice") mit Lücke "______ (Verb in Grundform)" und genau 4 grammatikalisch plausiblen Antwortoptionen (verschiedene Konjugationsformen) mit korrekter Subjekt-Verb-Kongruenz.
`
      : `
WICHTIGE ANWEISUNG ZUR VERB-KONJUGATION (PRÄSENS):
Falls die Lektion Verben enthält, erstelle auch Übungen zur Verbkonjugation im Präsens (mit variierten Subjekten wie Einzelnamen "Ahmed", mehreren Namen "Ahmed und Mona", kombinierten Subjekten "du und ich" und Pronomen).
`;

  return `Du bist ein pädagogischer Deutschlehrer, Spieledesigner und Ersteller von interaktivem Lehrmaterial für Lernstudio (Glueck Teacher).
Erstelle ein extrem reichhaltiges, vollständiges Lern- und Spiel-Set im JSON-Format, das alle 8 interaktiven Lernstufen (1. Lernen, 2. Richtig/Falsch, 3. Zwei Optionen, 4. Alle Wörter, 5. Fehlender Buchstabe, 6. Buchstabenfolge, 7. Wort vervollständigen, 8. Spiele) sowie alle Spielmodi (Satzbau/ترتيب الجمل, Glücksrad/Spin Wheel, Team-Rennen/Team Race, Memory-Karten, Artikel-Sortierboxen der-die-das, und Quiz-Spiele) optimal antreibt.

Thema: ${cfg.topic}
Ziel-Klasse/الصف الدراسي: ${cfg.grade || 'غير حدد (اسأل المستخدم: دا جريد كام؟ / Grade 1 - 12)'}
Niveau/المستوى: ${cfg.level}
Schwierigkeit: ${cfg.difficulty}
Anzahl der Begriffe: ${isAuto ? 'Automatisch durch KI gewählt (6-15 Begriffe je nach Text/Bild)' : cfg.itemCount}

WICHTIGE ANWEISUNG ZUR KLASSE (GRADE 1 - GRADE 12):
1. Falls der Benutzer die Zielklasse nicht angegeben hat, frage ihn zuerst höflich: "أي صف دراسي (دا جريد كام من جريد 1 إلى جريد 12) يستهدف هذا الدرس؟" bevor du antwortest.
2. Wenn die Klasse bekannt ist oder aus dem Bild/Text eindeutig hervorgeht, ordne das Set im Feld "grade" streng einer Klasse von "جريد 1" bis "جريد 12" zu (z.B. "جريد 1", "جريد 2", "جريد 5", etc.).

STRENGSTE REGEL - KEINE ZUFÄLLIGEN INHALTE:
1. Verwende AUSSCHLIESSLICH die Begriffe und Texte aus dem vom Benutzer bereitgestellten BILD (oder dem gesendeten Lektionstext)!
2. Füge KEINE zufälligen, erfundenen oder externen Wörter hinzu, die nicht im gesendeten Bild/Material vorkommen!
3. Wenn der Benutzer ein Bild oder Foto einer Buchseite sendet, extrahiere streng nur die Vokabeln und Verben aus diesem Bild.
${verbInstructionBlock}
WICHTIGE SATZBAU- UND TRANSLATION-REGEL (STRENG BINDEND):
1. "sentence4Elements" MUSS EXAKT der Satz aus "exampleSentenceGerman" sein, aufgeteilt in genau 4 Wortblöcke in der korrekten Reihenfolge.
2. Die 4 Blöcke von "sentence4Elements" zusammengefügt mit Leerzeichen MÜSSEN IDENTISCH mit "exampleSentenceGerman" sein (z.B. ["Die Katze", "schläft", "auf dem", "Sofa."]).
3. "exampleSentenceArabic" MUSS die Übersetzung genau dieses Satzes sein. Der Satz muss das Wort/die Vokabel der Karte enthalten.

WICHTIGE SILBEN-AUFTEILUNGS-REGEL (STRENG BINDEND FOR SYLLABLE PUZZLE):
1. Jeder Begriff in "items" MUSS zwingend das Feld "syllables" enthalten.
2. "syllables" ist ein Array aus 2 oder mehr deutschen Silben bzw. Lautblöcken des reinen Wortes (ohne Artikel), die zusammengesetzt exakt das Wort ergeben.
3. BEISPIELE FÜR SILBEN-AUFTEILUNG ("syllables"):
   - "Fleisch" -> ["Flei", "sch"]
   - "Schule" -> ["Schu", "le"]
   - "Banane" -> ["Ba", "na", "ne"]
   - "Brot" -> ["Bro", "t"]
   - "Krankenhaus" -> ["Kran", "ken", "haus"]

WICHTIGE REGEL FÜR ARTIKEL UND WORTARTEN:
1. Für alle Nomen MUSS der bestimmte Artikel im Feld "article" angegeben werden ("der", "die" oder "das") UND im Feld "german" vorangestellt werden (z.B. german: "das Fleisch", article: "das").
2. Für Verben und Adjektive lasse "article" null oder weglassen (z.B. german: "fahren", article: null).
3. Für Nomen MUSS auch der Plural mit Artikel angegeben werden (z.B. plural: "die Katzen").

ANFORDERUNGEN AN JEDEN EINZELNEN BEGRIFF (items):
1. ${countInstruction}
2. Jeder Begriff benötigt zwingend:
   - "german": Der deutsche Begriff inkl. bestimmtem Artikel falls Nomen (z.B. "die Katze", "das Buch", "der Tisch", "spielen", "schnell").
   - "article": Exakt "der", "die" oder "das" falls es ein Nomen ist (oder null/weglassen falls Verb/Adjektiv).
   - "arabic": Die genaue arabische Übersetzung (z.B. "القطة", "الكتاب", "يلعب").
   - "syllables": Array aus 2+ deutschen Silben/Lautblöcken des reinen Wortes (z.B. ["Flei", "sch"] oder ["Schu", "le"]).
   - "english": Optionale englische Übersetzung (z.B. "the cat").
   - "plural": Der Plural mit Artikel falls Nomen (z.B. "die Katzen", "die Bücher").
   - "wordType": "noun" | "verb" | "adjective" | "phrase" | "other"
   - "conjugation": für Verben {"ich","du","er_sie_es","wir","ihr","sie_Sie"} im Präsens (korrekt mit Vokalwechsel z.B. fahren: fahre, fährst, fährt, fahren, fahrt, fahren)
   - "exampleSentenceGerman": Ein klarer, grammatikalisch korrekter deutscher Beispielsatz (z.B. "Die Katze schläft auf dem Sofa.").
   - "exampleSentenceArabic": Die arabische Übersetzung des Beispielsatzes.
   - "emoji": Ein passendes Emoji (z.B. "🐱", "📖").
   - "missingLetterWord": Das Wort mit genau einer Lücke "_" für das Buchstabenspiel (z.B. "K_tze" oder "B_ch").
   - "sentence4Elements": EXAKT der Satz von "exampleSentenceGerman" aufgeteilt in 4 Wortblöcke (z.B. ["Die Katze", "schläft", "auf dem", "Sofa."]).

ANFORDERUNGEN AN ZUSÄTZLICHE ÜBUNGEN (customExercises):
Erstelle 3 bis 6 abwechslungsreiche Übungen (Interaktive Multiple-Choice Fragen) zur Grammatik, Wortschatz oder Satzbau der Lektion:
- "type": "multiple_choice"
- "question": Fragetext mit Lücke "______"
- "options": Genau 4 Antwortoptionen
- "correctAnswer": Die korrekte Antwort aus den Options
- "explanation": Kurze Erklärung auf Arabisch/Deutsch

Gib AUSSCHLIESSLICH ein valides, reines JSON-Objekt zurück.

STRENGE REGELN ZUR JSON-SYNTAX (WICHTIG):
1. Gib AUSSCHLIESSLICH ein valides, reines JSON-Objekt zurück ohne Markdown-Formatierung (KEINE Code-Blöcke wie \`\`\`json oder \`\`\`).
2. Escape NIEMALS eckige Klammern [ oder ] mit Backslashes (schreibe IMMER [ und ], NIEMALS \\[ oder \\]).
3. Escape NIEMALS geschweifte Klammern { oder } com Backslashes (schreibe IMMER { und }, NIEMALS \\{ oder \\}).
4. Verwende ausschließlich standardmäßige gerade doppelte Anführungszeichen (") für Keys und Strings, niemals geschwungene Anführungszeichen.
5. Keine Kommentare (kein // oder /* */) und keine abschließenden Kommas (keine Trailing Commas vor ] oder }).

JSON-STRUKTUR:
{
  "title": "${cfg.topic}",
  "topic": "${cfg.topic}",
  "grade": "${cfg.grade || ''}",
  "level": "${cfg.level}",
  "difficulty": "${cfg.difficulty}",
  "setKind": "${effectiveMode === 'verb' ? 'verb_group' : 'vocab'}",
  "createdByTeacherName": "${(cfg.teacherName || '').replace(/"/g, '')}",
  "hasArticles": true,
  "sentenceBuilderSupported": true,
  "description": "Lern-Set zum Thema ${cfg.topic} (${cfg.level})",
  "items": [
    {
      "german": "das Fleisch",
      "article": "das",
      "arabic": "اللحم",
      "syllables": ["Flei", "sch"],
      "plural": "die Fleische",
      "wordType": "noun",
      "category": "food",
      "exampleSentenceGerman": "Mona isst gern Fleisch.",
      "exampleSentenceArabic": "منى تحب أكل اللحم.",
      "emoji": "🥩",
      "missingLetterWord": "Fl_isch",
      "sentence4Elements": ["Mona", "isst", "gern", "Fleisch."]
    },
    {
      "german": "fahren",
      "arabic": "يركب / يسافر",
      "syllables": ["fah", "ren"],
      "wordType": "verb",
      "category": "transport",
      "conjugation": {
        "ich": "fahre",
        "du": "fährst",
        "er_sie_es": "fährt",
        "wir": "fahren",
        "ihr": "fahrt",
        "sie_Sie": "fahren"
      },
      "exampleSentenceGerman": "Ahmed fährt morgen nach Berlin.",
      "exampleSentenceArabic": "أحمد يسافر غداً إلى برلين.",
      "emoji": "🚗",
      "missingLetterWord": "f_hren",
      "sentence4Elements": ["Ahmed", "fährt", "morgen", "nach Berlin."]
    }
  ],
  "customExercises": [
    {
      "type": "multiple_choice",
      "question": "Mona ______ (essen) gern Fleisch.",
      "options": ["isst", "esse", "esst", "essen"],
      "correctAnswer": "isst",
      "explanation": "Mona = sie -> isst (Vokalwechsel e -> i)."
    }
  ]
}`;
}

/**
 * Team32: strip // and block comments plus trailing commas ONLY
 * outside string literals. The old regexes ate `//` inside a string
 * value (e.g. a title "a // b" or an example sentence) whenever the
 * first parse failed for another reason, turning a repairable paste
 * into an unterminated-string error.
 */
function stripJsonCommentsAndTrailingCommas(text: string): string {
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (ch === '\\') {
        if (i + 1 < text.length) out += text[++i];
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out += ch;
      continue;
    }
    if (ch === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      i--; // keep the newline
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end === -1 ? text.length : end + 1;
      continue;
    }
    if (ch === ',') {
      let j = i + 1;
      while (j < text.length && /\s/.test(text[j])) j++;
      if (text[j] === ']' || text[j] === '}') continue; // trailing comma
    }
    out += ch;
  }
  return out;
}

// R23 R30: AI pastes with Arabic-Indic JSON numbers ({\"count\": ٥})
// threw; digits inside string values are content and stay untouched.
function convertArabicDigitsOutsideStrings(text: string): string {
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (ch === '\\' && i + 1 < text.length) out += text[++i];
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; out += ch; continue; }
    const code = ch.charCodeAt(0);
    if (code >= 0x660 && code <= 0x669) out += String(code - 0x660);
    else if (code >= 0x6f0 && code <= 0x6f9) out += String(code - 0x6f0);
    else if (ch === '٬') continue; // thousands separator in a number
    else if (ch === '٫') out += '.';
    else out += ch;
  }
  return out;
}

export function safeParseLernstudioJsonString(rawText: string): any {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('النص المدخل فارغ. يرجى لصق كود JSON الناتج من الذكاء الاصطناعي.');
  }

  let text = rawText.trim();
  text = text.replace(/^```[a-z0-9_-]*\s*/i, '').replace(/\s*```$/, '').trim();

  try {
    return JSON.parse(text);
  } catch {
    // Continue
  }

  // R23 R30: an ARRAY payload in prose was sliced from its first
  // '{' and unwrapped to the first element object.
  const firstBrace = text.indexOf('{');
  const firstBracket = text.indexOf('[');
  if (firstBracket !== -1 && (firstBrace === -1 || firstBracket < firstBrace)) {
    const lastBracket = text.lastIndexOf(']');
    if (lastBracket > firstBracket) {
      text = text.slice(firstBracket, lastBracket + 1);
      try {
        return JSON.parse(text);
      } catch {
        // Continue to repair below with the sliced array.
      }
    }
  } else {
    const lastBrace = text.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      text = text.slice(firstBrace, lastBrace + 1);
      try {
        return JSON.parse(text);
      } catch {
        // Continue
      }
    }
  }

  let repaired = convertArabicDigitsOutsideStrings(text)
    .replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g, '"')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'");

  repaired = repaired.replace(/(\\+)([\[\]{}])/g, (match, slashes, bracket) => {
    if (slashes.length % 2 === 1) {
      return slashes.slice(0, -1) + bracket;
    }
    return match;
  });

  repaired = repaired.replace(/\\'/g, "'");

  try {
    return JSON.parse(repaired);
  } catch {
    // Continue
  }

  repaired = stripJsonCommentsAndTrailingCommas(repaired);

  try {
    return JSON.parse(repaired);
  } catch {
    // Continue
  }

  repaired = repaired.replace(/(\\+)([^"\\\/bfnrtu])/g, (match, slashes, char) => {
    if (slashes.length % 2 === 1) {
      return slashes.slice(0, -1) + char;
    }
    return match;
  });

  return JSON.parse(repaired);
}

/**
 * S7-57: imported sets are capped at A2 (the prompt only ever asks for
 * A1/A2). A pasted B1–C2 level clamps down to A2 instead of being kept;
 * unknown values fall back to A1.
 */
export function clampLernstudioLevel(raw: unknown): LernstudioLevel {
  // Review21: sub-levels are real input (series stages are A1.1/A1.2/
  // A2.1/A2.2, pasted JSON may say B1.1) — parse the CEFR prefix
  // instead of exact-matching, which silently demoted A2.1/B1.1 to A1.
  // R23 R27: real spellings ('A 2', 'a-1', 'Level B1', 'CEFR A2.1',
  // Arabic-digit 'A٢') missed the anchored match and demoted an A2
  // (or capped B1) set to A1. Find the CEFR token anywhere, with an
  // optional separator between letter and digit.
  // R23 R32: fullwidth 'Ａ２' / ZWSP 'A\u200b2' demoted an A2 set to A1.
  const level = String(raw || '')
    .normalize('NFKC')
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
    .trim().toUpperCase();
  const m = level.match(/\b([ABC])[\s.-]?([12])(?:\.[12])?\b/);
  if (!m) return 'A1';
  if (m[1] === 'A' && m[2] === '1') return 'A1';
  return 'A2';
}


/** Review20 #18: hard bounds for pasted/model JSON. */
export const MAX_PASTED_JSON_CHARS = 1_000_000;
export const MAX_IMPORTED_ITEMS = 500;
export const MAX_IMPORTED_EXERCISES = 200;
// Round2: scalar-only — an object/array field stringified to
// "[object Object]" (Latin letters!) and imported as a drillable
// junk item/title. Numbers keep working (grade 5); booleans/objects/
// arrays read as absent so the incomplete-item path drops them.
const capStr = (v: unknown, max: number): string =>
  typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v))
    ? String(v).trim().slice(0, max)
    : '';
function sanitizeTranslations(raw: unknown): { ar?: string; de?: string; en?: string } | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: { ar?: string; de?: string; en?: string } = {};
  for (const k of ['ar', 'de', 'en'] as const) {
    const v = (raw as any)[k];
    if (typeof v === 'string' && v.trim()) out[k] = v.trim().slice(0, 200);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
function sanitizeStringArray(raw: unknown, maxItems: number, maxChars: number): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const v of raw) {
    if (typeof v !== 'string') continue;
    const clean = v.trim().slice(0, maxChars);
    if (clean && !out.includes(clean)) out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

/**
 * FIX165-I (team22 P2): setKind is derived from the ACTUAL content,
 * never trusted from the model/pasted JSON alone — a 'grammar' label
 * over items-only (or 'vocab' over grammar content) mislabels the set
 * with no warning. 'verb_group' survives only when the items really
 * are verbs; a grammar set may keep a few (<6) anchor items.
 */
export function resolveSetKindFromContent(
  claimedKind: LernstudioSetKind | undefined,
  items: Array<{ wordType?: string; verbId?: string; conjugation?: { ich?: string } }>,
  hasGrammar: boolean
): LernstudioSetKind {
  // R23 R27: padded/hyphen claimed kind and padded/cased wordType
  // from pasted JSON derived 'vocab' for a verb-group/grammar set,
  // a 'false'-string hasGrammar labelled vocab as grammar, and a
  // junk null item entry crashed the filter.
  const kind = typeof claimedKind === 'string'
    ? claimedKind.trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  const grammar = hasGrammar === true || (hasGrammar as unknown) === 1
    || (typeof hasGrammar === 'string'
      && ['true', '1', 'yes'].includes((hasGrammar as string).trim().toLowerCase()));
  const safeItems = Array.isArray(items) ? items : [];
  const hasItems = safeItems.length > 0;
  if (hasItems && grammar) {
    return kind === 'grammar' && safeItems.length < 6 ? 'grammar' : 'mixed';
  }
  if (grammar) return 'grammar';
  if (hasItems && kind === 'verb_group') {
    const verbCount = safeItems.filter(
      (i) => i && typeof i === 'object' && (
        (typeof i.wordType === 'string' && i.wordType.trim().toLowerCase() === 'verb')
        || Boolean(i.verbId) || Boolean(i.conjugation?.ich))
    ).length;
    if (verbCount > 0 && verbCount === safeItems.length) return 'verb_group';
  }
  return 'vocab';
}

/**
 * Team32: a garbage grade ("Grade 99", "banana") used to save as-is —
 * the set then matched no grade folder and blocked the modal's
 * folder-grade inheritance. Keep only recognisable grades (1–12,
 * preschool/KG, A1/A2); anything else is dropped with a warning so
 * the folder/teacher choice fills it instead.
 */
export function sanitizeImportedSetGrade(raw: unknown): string | undefined {
  const grade = capStr(raw, 50);
  if (!grade) return undefined;
  // R23 R20: Arabic-Indic digits (جريد ٣) were dropped; B1/B2 grades
  // passed although the learner program caps at A2 and no grade
  // folder matches them (same trap as 'Grade 99').
  const lower = grade.toLowerCase().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  if (/\b[bc][12]\b/.test(lower)) return undefined;
  if (/روضة|تمهيدي|preschool|kindergarten|vorschule|\bkg\b/.test(lower)) return grade;
  // Review23 R23: KG1/KG2 (the Egyptian kindergarten years, sorted
  // before grade 1 everywhere else) were dropped, so an imported
  // KG set lost its preschool folder. KG3+ is not a real year.
  if (/\bkg\s*[12]\b/.test(lower)) return grade;
  if (/\ba[12]\b/.test(lower) && !/\d{2,}/.test(lower)) return grade;
  const m = lower.match(/(?:grade|klasse|جريد|صف|class)\s*(\d{1,2})(?!\d)/)
    // German ordinal format: '5. Klasse'.
    || lower.match(/(\d{1,2})\.\s*(?:klasse|grade|class)\b/)
    || lower.match(/^(\d{1,2})$/);
  if (m) {
    const num = Number(m[1]);
    return num >= 1 && num <= 12 ? grade : undefined;
  }
  if (/الأول|الاول|الثاني|الثانى|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر/.test(grade)) return grade;
  return undefined;
}

export function validateAndParseLernstudioJson(
  jsonText: string
): { success: boolean; data?: Partial<LernstudioSet>; error?: string; warnings?: string[] } {
  try {
    if (typeof jsonText !== 'string' || jsonText.length > MAX_PASTED_JSON_CHARS) {
      return { success: false, error: 'حجم كود JSON كبير جداً — قسّمه إلى مجموعات أصغر.' };
    }
    let parsed = safeParseLernstudioJsonString(jsonText);

    if (!parsed || typeof parsed !== 'object') {
      return { success: false, error: 'تنسيق البيانات غير صحيح (ليس كائن JSON).' };
    }
    // Team32: models sometimes wrap the set in a one-element array or
    // a {set: {...}} envelope — unwrap instead of rejecting a valid
    // extraction the teacher already paid quota for.
    let droppedWrappedSets = 0;
    if (Array.isArray(parsed)) {
      const inners = parsed.filter((p) => p && typeof p === 'object' && !Array.isArray(p));
      if (inners.length === 0) {
        return { success: false, error: 'تنسيق البيانات غير صحيح (ليس كائن JSON).' };
      }
      // Round2: [{set1},{set2}] used to import set1 and silently lose
      // the rest — count them for the warnings below.
      droppedWrappedSets = inners.length - 1;
      parsed = inners[0];
    } else if (
      !(Array.isArray(parsed.items) && parsed.items.length > 0) &&
      !parsed.words && !parsed.vocabulary && !parsed.grammarContent &&
      parsed.set && typeof parsed.set === 'object' && !Array.isArray(parsed.set)
    ) {
      parsed = parsed.set;
    }

    // R23 R12: items: [] is truthy and shadowed a real words list.
    const itemsRaw =
      [parsed.items, parsed.words, parsed.vocabulary].find(
        (v) => Array.isArray(v) && v.length > 0
      ) ||
      parsed.items ||
      parsed.words ||
      parsed.vocabulary ||
      [];
    const hasGrammarBlock = Boolean(
      parsed.grammarContent &&
        typeof parsed.grammarContent === 'object' &&
        (
          (Array.isArray(parsed.grammarContent.rules) && parsed.grammarContent.rules.length > 0) ||
          (Array.isArray(parsed.grammarContent.examples) && parsed.grammarContent.examples.length > 0) ||
          (Array.isArray(parsed.grammarContent.exercises) && parsed.grammarContent.exercises.length > 0) ||
          Boolean(parsed.grammarContent.explanationAr || parsed.grammarContent.explanationDe)
        )
    );
    const hasCustomExBlock = Array.isArray(parsed.customExercises) && parsed.customExercises.length > 0;

    if ((!Array.isArray(itemsRaw) || itemsRaw.length === 0) && !hasGrammarBlock && !hasCustomExBlock) {
      return {
        success: false,
        error: 'لم يتم العثور على مفردات (items) أو محتوى قواعد (grammarContent) أو تمارين صالحة داخل كود JSON.'
      };
    }

    // Review20 pass2 #8: truncation is never silent — every cap that
    // drops content names the dropped count in `warnings`, which the
    // import preview / extraction draft surfaces to the teacher.
    const warnings: string[] = [];
    // Team10 real 2026-12-22: a model reply carrying BOTH items and
    // words/vocabulary (page split across two lists) imported only the
    // first non-empty list — the other list's words vanished silently.
    const wordLists = (['items', 'words', 'vocabulary'] as const)
      .map((k) => ({ k, v: parsed[k] }))
      .filter(({ v }) => Array.isArray(v) && v.length > 0);
    if (wordLists.length > 1) {
      const ignored = wordLists.slice(1);
      warnings.push(
        `الكود فيه الكلمات متقسمة على أكتر من قائمة (${wordLists.map(({ k }) => k).join(' + ')}) — تم استيراد قائمة ${wordLists[0].k} بس، و${ignored.reduce((n, { v }) => n + v.length, 0)} كلمة في ${ignored.map(({ k }) => k).join(' و')} ما اتستوردتش. ادمجهم في قائمة items واحدة والصق تاني لو محتاجهم.`
      );
    }
    if (droppedWrappedSets > 0) {
      warnings.push(
        `الكود فيه ${droppedWrappedSets + 1} مجموعة في قائمة واحدة — تم استيراد أول مجموعة فقط، والصق الباقي كل مجموعة لوحدها.`
      );
    }
    // Round2: items as an object map (not a list) beside a grammar
    // block used to vanish silently.
    if (itemsRaw && !Array.isArray(itemsRaw) && typeof itemsRaw === 'object' && Object.keys(itemsRaw).length > 0) {
      warnings.push('الكلمات في الكود مش في قائمة (items) صالحة — لم تُستورد الكلمات، راجع تنسيق الكود.');
    }
    if (Array.isArray(itemsRaw) && itemsRaw.length > MAX_IMPORTED_ITEMS) {
      warnings.push(
        `الكود فيه ${itemsRaw.length} كلمة والحد الأقصى ${MAX_IMPORTED_ITEMS} — آخر ${itemsRaw.length - MAX_IMPORTED_ITEMS} كلمة لن تُستورد. قسّمها على مجموعتين لو محتاجها كلها.`
      );
    }
    if (Array.isArray(parsed.customExercises) && parsed.customExercises.length > MAX_IMPORTED_EXERCISES) {
      warnings.push(
        `الكود فيه ${parsed.customExercises.length} تمرين إضافي والحد الأقصى ${MAX_IMPORTED_EXERCISES} — الباقي لن يُستورد.`
      );
    }
    const rawGrammar = parsed.grammarContent && typeof parsed.grammarContent === 'object' ? parsed.grammarContent : null;
    if (rawGrammar) {
      if (Array.isArray(rawGrammar.exercises) && rawGrammar.exercises.length > MAX_IMPORTED_EXERCISES)
        warnings.push(`تمارين القواعد ${rawGrammar.exercises.length} والحد الأقصى ${MAX_IMPORTED_EXERCISES} — الباقي لن يُستورد.`);
      if (Array.isArray(rawGrammar.rules) && rawGrammar.rules.length > 50)
        warnings.push(`قواعد الشرح ${rawGrammar.rules.length} والحد الأقصى 50 — الباقي لن يُستورد.`);
      if (Array.isArray(rawGrammar.examples) && rawGrammar.examples.length > 100)
        warnings.push(`الأمثلة ${rawGrammar.examples.length} والحد الأقصى 100 — الباقي لن يُستورد.`);
    }
    const sanitizedItems: LernstudioItem[] = [];
    // FIX165 #10: nothing drops silently — count incomplete/duplicate
    // items and exercises and name them in warnings below.
    let droppedIncompleteItems = 0;
    let droppedDuplicateItems = 0;
    let droppedCustomExercises = 0;
    let swappedFieldItems = 0;
    let articleContradictionItems = 0;
    let droppedItemImages = 0;
    let droppedExerciseOptions = 0;
    // S7-57: duplicate pasted ids are reminted — shared ids break React
    // keys, distractor filtering and answered-question tracking.
    const seenItemIds = new Set<string>();
    const seenItemContent = new Set<string>();
    if (Array.isArray(itemsRaw)) {
      for (let i = 0; i < Math.min(itemsRaw.length, MAX_IMPORTED_ITEMS); i++) {
        const it = itemsRaw[i];
        if (!it || typeof it !== 'object') { droppedIncompleteItems++; continue; }

        let german = capStr(it.german || it.word || it.term || '', 200);
        let arabic = capStr(it.arabic || it.meaning || it.translation || '', 200);
        // Team32: swapped fields (Arabic in `german`, German in
        // `arabic`) taught the word backwards. A German field with
        // Arabic script and no Latin letter, facing a Latin meaning,
        // is unambiguously swapped — swap it back and warn.
        if (
          /[؀-ۿ]/.test(german) && !/[A-Za-zÄÖÜäöüß]/.test(german) &&
          /[A-Za-zÄÖÜäöüß]/.test(arabic)
        ) {
          [german, arabic] = [arabic, german];
          swappedFieldItems++;
        }
        // FIX165 #10: English-only items are kept (the editor keeps
        // them too) instead of vanishing at import.
        const englishOnly = !arabic && it.english ? capStr(it.english, 200) : '';

        // Team32: junk with no Latin letter ("123", "...") is not a
        // German word — it imported as a drillable item.
        if (!german || !/[A-Za-zÄÖÜäöüß]/.test(german) || (!arabic && !englishOnly)) { droppedIncompleteItems++; continue; }
        // Review20 #18 + pass2 #8: exact duplicates collapse, but the
        // article is part of the identity — homonyms with the same
        // meaning and a different article (der See / die See) are two
        // words, not one.
        // F1: printed article wins; key on BARE noun + BOTH meanings
        // (mirror partitionSaveableSetItems).
        const dupArticle =
          (german.match(/^(der|die|das)\b/i)?.[1].toLowerCase() ?? '') ||
          String(it.article || '').toLowerCase().trim();
        const bareGerman = german.replace(/^(der|die|das)\s+/i, '').toLowerCase().replace(/\s+/g, ' ');
        const dupKey = `${dupArticle}␞${bareGerman}␞${arabic.toLowerCase()}␞${(it.english ? capStr(it.english, 200) : '').toLowerCase()}`;
        if (seenItemContent.has(dupKey)) { droppedDuplicateItems++; continue; }
        seenItemContent.add(dupKey);

        let article: 'der' | 'die' | 'das' | undefined = undefined;
        const rawArticle = String(it.article || '').toLowerCase().trim();
        if (['der', 'die', 'das'].includes(rawArticle)) {
          article = rawArticle as 'der' | 'die' | 'das';
        } else {
          const match = german.match(/^(der|die|das)\b/i);
          if (match) {
            article = match[1].toLowerCase() as 'der' | 'die' | 'das';
          }
        }

        // WordType validation
        let wordType: LernstudioWordType | undefined = undefined;
        const validWordTypes = ['noun', 'verb', 'adjective', 'phrase', 'other'];
        if (it.wordType && validWordTypes.includes(String(it.wordType).toLowerCase())) {
          wordType = String(it.wordType).toLowerCase() as LernstudioWordType;
        }

        // S7-57: article consistency — the article visible in the German
        // text wins over a contradicting `article` field, and non-nouns
        // carry no article.
        const prefixMatch = german.match(/^(der|die|das)\s+/i);
        if (prefixMatch) {
          // Real 2026-12-22: model wrote "die Hund" with article:'der'
          // — printed article won silently, so a wrong article taught
          // with no flag in the editable draft. Count it for a warning.
          if (['der', 'die', 'das'].includes(rawArticle)
            && rawArticle !== prefixMatch[1].toLowerCase()) {
            articleContradictionItems++;
          }
          article = prefixMatch[1].toLowerCase() as 'der' | 'die' | 'das';
          if (wordType === 'verb' || wordType === 'adjective') wordType = 'noun';
        } else if (wordType && wordType !== 'noun') {
          article = undefined;
        }

        // Conjugation validation
        let conjugation: VerbConjugationForms | undefined = undefined;
        if (it.conjugation && typeof it.conjugation === 'object') {
          const c = it.conjugation;
          const forms = {
            ich: capStr(c.ich, 100),
            du: capStr(c.du, 100),
            er_sie_es: capStr(c.er_sie_es, 100),
            wir: capStr(c.wir, 100),
            ihr: capStr(c.ihr, 100),
            sie_Sie: capStr(c.sie_Sie, 100)
          };
          // Object-valued forms capStr'd to '' yet counted present,
          // blocking regeneration and drilling empty conjugations.
          if (Object.values(forms).every(Boolean)) conjugation = forms;
        }
        if (!conjugation && wordType === 'verb') {
          conjugation = conjugateGermanVerb(german) || undefined;
        }

        // 4-element sentence structure
        let sentence4: [string, string, string, string] | undefined = undefined;
        const exGerman = it.exampleSentenceGerman ? capStr(it.exampleSentenceGerman, 500) : undefined;

        if (Array.isArray(it.sentence4Elements) && it.sentence4Elements.length === 4) {
          const rawBlocks: [string, string, string, string] = [
            capStr(it.sentence4Elements[0], 200),
            capStr(it.sentence4Elements[1], 200),
            capStr(it.sentence4Elements[2], 200),
            capStr(it.sentence4Elements[3], 200)
          ];
          if (rawBlocks.some((b) => !b)) {
            sentence4 = exGerman ? rebuildSentence4Elements(exGerman) || undefined : undefined;
          } else if (exGerman && isSentence4ElementsValid(exGerman, rawBlocks)) {
            sentence4 = rawBlocks;
          } else if (exGerman) {
            sentence4 = rebuildSentence4Elements(exGerman) || rawBlocks;
          } else {
            sentence4 = rawBlocks;
          }
        } else if (exGerman) {
          sentence4 = rebuildSentence4Elements(exGerman) || undefined;
        }

        if (!sentence4 || sentence4.some((c) => !c)) {
          // Review20 #20: only a noun gets the synthetic naming sentence
          // (with its article); verbs/phrases/adjectives get none rather
          // than an ungrammatical drill sentence.
          sentence4 =
            wordType === 'noun' || (!wordType && article)
              ? ['Das', 'Wort', 'heißt', article && !/^(der|die|das)\s/i.test(german) ? `${article} ${german}` : german]
              : undefined;
        }

        // S7-57: the mask must actually be a mask of the word (same
        // length, exactly one '_', every other letter matching). A
        // contradicting mask is regenerated instead of teaching a wrong
        // spelling. An article-prefixed mask is normalized to the word.
        const cleanWord = german.replace(/^(der|die|das)\s+/i, '');
        let missingLetterWord = String(it.missingLetterWord || '')
          .trim()
          .replace(/^(der|die|das)\s+/i, '');
        const maskBlankAt = missingLetterWord.indexOf('_');
        const isValidMask =
          // R22: a phrase mask ('guten Mo_gen') passed every check
          // and drilled a whole phrase as one missing letter.
          !/\s/.test(cleanWord) &&
          missingLetterWord.length === cleanWord.length &&
          maskBlankAt > 0 &&
          maskBlankAt < cleanWord.length - 1 &&
          /[bcdfghjklmnpqrstvwxyzß]/i.test(cleanWord[maskBlankAt] || '') &&
          (missingLetterWord.match(/_/g) || []).length === 1 &&
          missingLetterWord
            .split('')
            .every(
              (ch, idx) =>
                ch === '_' || ch.toLowerCase() === cleanWord[idx]?.toLowerCase()
            );
        if (!isValidMask) {
          if (cleanWord.length > 2) {
            // Review20 #20: mask a consonant, never the middle vowel.
            missingLetterWord = buildMissingLetterMask(german);
          } else {
            // Review 17 #48: a two-letter word (Ei) got a trailing '_',
            // drilling a word that does not exist. No mask = the
            // missing-letter question is skipped for this item.
            missingLetterWord = '';
          }
        }

        let syllables: string[] | undefined = undefined;
        const rawSyl = it.syllables || it.syllableParts || it.silben;
        if (Array.isArray(rawSyl) && rawSyl.length >= 2) {
          const cleanedSyl = rawSyl.map((s: any) => String(s).trim()).filter(Boolean);
          // S7-57: syllables that do not join back to the word are
          // dropped; the teach page regenerates a split instead of
          // drilling a wrong spelling.
          if (
            cleanedSyl.length >= 2 &&
            cleanedSyl.join('').toLowerCase() === cleanWord.toLowerCase()
          ) {
            syllables = cleanedSyl;
          }
        }

        let itemId = it.id ? capStr(it.id, 100) : '';
        if (!itemId || seenItemIds.has(itemId)) {
          itemId = `item_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 6)}`;
        }
        seenItemIds.add(itemId);

        sanitizedItems.push({
          id: itemId,
          german,
          article,
          arabic,
          english: it.english ? capStr(it.english, 200) : undefined,
          plural: it.plural ? capStr(it.plural, 200) : undefined,
          exampleSentenceGerman: exGerman,
          exampleSentenceArabic: it.exampleSentenceArabic ? capStr(it.exampleSentenceArabic, 500) : undefined,
          ...(it.example ? { example: capStr(it.example, 500) } : {}),
          emoji: it.emoji ? capStr(it.emoji, 16) : wordType === 'verb' ? '🔤' : '📚',
          missingLetterWord,
          sentence4Elements: sentence4,
          wordType,
          conjugation,
          category: it.category ? capStr(it.category, 100) : undefined,
          syllables,
          ...(typeof it.verbId === 'string' && it.verbId.trim() ? { verbId: capStr(it.verbId, 100) } : {}),
          ...(sanitizeStringArray(it.classifications, 20, 100).length > 0 ? { classifications: sanitizeStringArray(it.classifications, 20, 100) as any } : {}),
          ...(it.separablePrefix ? { separablePrefix: capStr(it.separablePrefix, 50) } : {}),
          ...(it.preposition ? { preposition: capStr(it.preposition, 50) } : {}),
          ...(it.prepositionCase ? { prepositionCase: capStr(it.prepositionCase, 50) } : {}),
          // FIX165 #14: short external image URLs survive export->import
          // (data: blobs stay out — sync stripping drops them anyway).
          // Team10: a dropped image (data:/over-long) was silent — count it.
          ...(() => {
            const rawImg = typeof it.imageUrl === 'string' ? it.imageUrl.trim() : '';
            if (rawImg && (/^https?:\/\//i.test(rawImg) && rawImg.length <= 500)) {
              return { imageUrl: rawImg };
            }
            if (rawImg) droppedItemImages++;
            return {};
          })()
        });
      }
    }

    const sanitizedExercises: LernstudioExercise[] = [];
    const seenExerciseIds = new Set<string>();
    if (Array.isArray(parsed.customExercises) && parsed.customExercises.length > 0) {
      parsed.customExercises.slice(0, MAX_IMPORTED_EXERCISES).forEach((ex: any, idx: number) => {
        if (!ex || (!ex.question && !ex.sentenceWithBlank && !ex.faultySentence) || !ex.correctAnswer) {
          droppedCustomExercises++;
          return;
        }
        const correctAns = capStr(ex.correctAnswer, 500);
        // Object/array correctAnswer is truthy but not an answer —
        // it imported as "[object Object]" via the grammar path.
        if (!correctAns) {
          droppedCustomExercises++;
          return;
        }
        const exType = ex.type || 'multiple_choice';
        const requiresMcOptions = exType === 'multiple_choice' || exType === 'choose_correct_sentence';
        let opts: string[] | undefined = Array.isArray(ex.options)
          ? [...new Set<string>(ex.options.map((opt: any) => capStr(opt, 500)).filter((opt: string) => Boolean(opt)))]
          : undefined;

        if (opts && opts.length > 0 && requiresMcOptions && !opts.includes(correctAns)) {
          opts.unshift(correctAns);
        }
        // Review20 pass2 #8: cap AFTER unshifting the correct answer —
        // slice(0,8)-then-unshift produced 9 options.
        // Team10: options past the 8 cap dropped silently — count them.
        if (opts && opts.length > 8) droppedExerciseOptions += opts.length - 8;
        if (opts) opts = opts.slice(0, 8);
        if (exType === 'short_answer' && opts && opts.length === 0) {
          opts = undefined;
        }

        const grammarNorm = isValidGrammarExerciseType(exType)
          ? normalizeGrammarExercise(ex, idx, ex.source === 'generated' ? 'generated' : 'original')
          : null;

        if (grammarNorm) {
          sanitizedExercises.push(grammarNorm);
        } else {
          sanitizedExercises.push({
            id: ex.id ? capStr(ex.id, 100) : `ex_${Date.now()}_${idx}`,
            type: exType,
            ...(ex.prompt ? { prompt: capStr(ex.prompt, 2000) } : {}),
            question: capStr(ex.question || ex.sentenceWithBlank || '', 2000),
            ...(opts && opts.length > 0 ? { options: opts } : {}),
            correctAnswer: correctAns,
            ...(ex.explanation ? { explanation: capStr(ex.explanation, 2000) } : {}),
            ...(ex.source === 'generated' || ex.source === 'original' ? { source: ex.source } : {}),
            ...(ex.isUncertain ? { isUncertain: true } : {}),
            ...(ex.uncertaintyReason ? { uncertaintyReason: capStr(ex.uncertaintyReason, 500) } : {})
          });
        }
      });
    }

    // S7-57: remint duplicate custom-exercise ids as well.
    for (let exIdx = 0; exIdx < sanitizedExercises.length; exIdx++) {
      const exId = sanitizedExercises[exIdx].id;
      if (!exId || seenExerciseIds.has(exId)) {
        sanitizedExercises[exIdx] = {
          ...sanitizedExercises[exIdx],
          id: `ex_${Date.now()}_${exIdx}_${Math.random().toString(36).substring(2, 6)}`
        };
      }
      seenExerciseIds.add(sanitizedExercises[exIdx].id);
    }

    const title = capStr(parsed.title || parsed.grammarContent?.lessonTitle || parsed.topic || 'مجموعة جديدة', 200);
    const topic = capStr(parsed.topic || parsed.grammarContent?.grammarTopic || title, 200);
    const level: LernstudioLevel = clampLernstudioLevel(parsed.level);
    // Team10 real 2026-12-22: a B1+ page (older Klasse-11 material)
    // clamped to the A2 cap silently — the teacher saved it believing
    // the level survived. An unrecognisable level silently became A1.
    if (typeof parsed.level === 'string' && parsed.level.trim()) {
      const cefr = parsed.level.normalize('NFKC').toUpperCase()
        .match(/\b([ABC])[\s.-]?([12])(?:\.[12])?\b/);
      if (!cefr) {
        warnings.push(
          `المستوى المذكور في الكود («${capStr(parsed.level, 30)}») مش مستوى معروف — اتحط A1، اختار المستوى الصح قبل الحفظ.`
        );
      } else if (cefr[1] !== 'A') {
        warnings.push(
          `المستوى المذكور في الكود (${cefr[1]}${cefr[2]}) أعلى من حد البرنامج A2 — اتحط A2، راجع إن المحتوى مناسب للأطفال قبل الحفظ.`
        );
      }
    }
    const difficulty: LernstudioDifficulty = canonDifficulty(parsed.difficulty);
    const { series, edition } = sanitizeSeriesEdition(parsed.series, parsed.edition);
    // Real 2026-12-22: an unknown series ('menschen' from an old
    // export) or a non-stage edition ('Band 2' for Dabei) was dropped
    // silently — the set landed in the general folder / no stage with
    // no flag. Warn so the teacher picks the folder before saving.
    if (typeof parsed.series === 'string' && parsed.series.trim()
      && series === 'general'
      && parsed.series.trim().toLowerCase().replace(/[\s-]+/g, '_') !== 'general') {
      warnings.push(
        `الكتاب المذكور في الكود («${capStr(parsed.series, 50)}») مش من كتب البرنامج — المجموعة هتتحط في المنهج العام، اختار الكتاب الصح قبل الحفظ.`
      );
    }
    if ((typeof parsed.edition === 'string' && parsed.edition.trim())
      || (typeof parsed.edition === 'number' && Number.isFinite(parsed.edition))) {
      if (!edition) {
        warnings.push(
          `المرحلة المذكورة في الكود («${capStr(parsed.edition, 50)}») مش مرحلة في الكتاب ده — تم تجاهلها، اختار المرحلة الصح قبل الحفظ.`
        );
      }
    }

    const grammarContentRaw = parsed.grammarContent
      ? normalizeGrammarContent(parsed.grammarContent, title, topic, 'teacher_created')
      : undefined;
    // Review20 #18: bound grammar sub-collections + explanation length.
    const grammarContent = grammarContentRaw
      ? {
          ...grammarContentRaw,
          explanationAr: capStr(grammarContentRaw.explanationAr, 4000),
          ...(grammarContentRaw.explanationDe ? { explanationDe: capStr(grammarContentRaw.explanationDe, 4000) } : {}),
          rules: (grammarContentRaw.rules || []).slice(0, 50),
          examples: (grammarContentRaw.examples || []).slice(0, 100),
          exercises: (grammarContentRaw.exercises || []).slice(0, MAX_IMPORTED_EXERCISES)
        }
      : undefined;

    if (droppedIncompleteItems > 0)
      warnings.push(`تم تخطي ${droppedIncompleteItems} كلمة ناقصة (بدون كلمة ألمانية أو بدون معنى عربي/إنجليزي) ولم تُستورد.`);
    if (droppedDuplicateItems > 0)
      warnings.push(`تم تخطي ${droppedDuplicateItems} كلمة مكررة بالضبط ولم تُستورد مرة تانية.`);
    if (swappedFieldItems > 0)
      warnings.push(`فيه ${swappedFieldItems} كلمة كانت الألماني والعربي فيها متبدلين — تم تبديلهم، راجعهم قبل الحفظ.`);
    if (articleContradictionItems > 0)
      warnings.push(`فيه ${articleContradictionItems} كلمة الأرتيكل المكتوب قدامها مختلف عن حقل الأرتيكل — اتاخد المكتوب قدام الكلمة، راجعهم قبل الحفظ.`);
    if (droppedCustomExercises > 0)
      warnings.push(`تم تخطي ${droppedCustomExercises} تمرين إضافي ناقص (بدون سؤال أو بدون إجابة صحيحة) ولم يُستورد.`);
    if (droppedItemImages > 0)
      warnings.push(`فيه ${droppedItemImages} صورة كلمة ما اتستوردتش (رابطها مش http قصير) — الكلمات نفسها موجودة من غير صور.`);
    if (droppedExerciseOptions > 0)
      warnings.push(`فيه ${droppedExerciseOptions} اختيار زيادة عن حد 8 اختيارات للسؤال ما اتستوردش — راجع أسئلة الاختيار من متعدد قبل الحفظ.`);
    // FIX165 #10: grammar sub-collections dropped by normalization
    // (incomplete rules/examples/exercises) are counted too. Caps
    // already warned above, so compare against the capped raw counts.
    if (rawGrammar && grammarContent) {
      const droppedGrammarExercises =
        Math.min(Array.isArray(rawGrammar.exercises) ? rawGrammar.exercises.length : 0, MAX_IMPORTED_EXERCISES) -
        grammarContent.exercises.length;
      const droppedRules =
        Math.min(Array.isArray(rawGrammar.rules) ? rawGrammar.rules.length : 0, 50) -
        grammarContent.rules.length;
      const droppedExamples =
        Math.min(Array.isArray(rawGrammar.examples) ? rawGrammar.examples.length : 0, 100) -
        grammarContent.examples.length;
      if (droppedGrammarExercises > 0)
        warnings.push(`تم تخطي ${droppedGrammarExercises} تمرين قواعد ناقص (بدون سؤال أو بدون إجابة صحيحة) ولم يُستورد.`);
      if (droppedRules > 0)
        warnings.push(`تم تخطي ${droppedRules} قاعدة شرح ناقصة ولم تُستورد.`);
      if (droppedExamples > 0)
        warnings.push(`تم تخطي ${droppedExamples} مثال ناقص ولم يُستورد.`);
    }

    // Team32: exact-duplicate exercises imported twice (items were
    // deduped, exercises were not) — the same question twice in one
    // homework/game pool. Collapse by type+question+answer, and warn
    // (never silently drop) about choice questions with fewer than
    // two distinct options, one-token ordering and blank-less
    // fill-blank: the teacher can fix them in the draft/editor.
    const dedupeExercises = <T extends { type?: string; question?: string; correctAnswer?: string; options?: string[] }>(list: T[]): { kept: T[]; dropped: number } => {
      const seen = new Set<string>();
      const kept: T[] = [];
      let dropped = 0;
      for (const ex of list) {
        // Round2: options are part of identity — same question+answer
        // with different distractors is a different exercise, and the
        // warning calls these "exact" duplicates.
        const optsKey = [...new Set((ex.options || []).map((o) => String(o).trim().toLowerCase()).filter(Boolean))].sort().join('␟');
        const key = `${ex.type || ''}␞${String(ex.question || '').trim().toLowerCase()}␞${String(ex.correctAnswer || '').trim().toLowerCase()}␞${optsKey}`;
        if (seen.has(key)) { dropped++; continue; }
        seen.add(key);
        kept.push(ex);
      }
      return { kept, dropped };
    };
    const dedupedCustom = dedupeExercises(sanitizedExercises);
    if (dedupedCustom.dropped > 0) {
      sanitizedExercises.splice(0, sanitizedExercises.length, ...dedupedCustom.kept);
      warnings.push(`تم تخطي ${dedupedCustom.dropped} تمرين إضافي مكرر بالضبط ولم يُستورد مرة تانية.`);
    }
    if (grammarContent && grammarContent.exercises.length > 0) {
      const dedupedGrammar = dedupeExercises(grammarContent.exercises);
      if (dedupedGrammar.dropped > 0) {
        grammarContent.exercises = dedupedGrammar.kept;
        warnings.push(`تم تخطي ${dedupedGrammar.dropped} تمرين قواعد مكرر بالضبط ولم يُستورد مرة تانية.`);
      }
    }
    // Round2: grammar-exercise ids were never checked against custom
    // exercise ids (or each other) — a shared id breaks answered-
    // question tracking across the two pools. Remint collisions.
    if (grammarContent && grammarContent.exercises.length > 0) {
      const takenIds = new Set(sanitizedExercises.map((ex) => ex.id));
      grammarContent.exercises = grammarContent.exercises.map((ex, exIdx) => {
        if (ex.id && !takenIds.has(ex.id)) {
          takenIds.add(ex.id);
          return ex;
        }
        const reminted = { ...ex, id: `gex_${Date.now()}_${exIdx}_${Math.random().toString(36).substring(2, 6)}` };
        takenIds.add(reminted.id);
        return reminted;
      });
    }
    const allImportedExercises: Array<{ type?: string; question?: string; options?: string[]; tokens?: string[] }> = [
      ...sanitizedExercises,
      ...(grammarContent?.exercises || [])
    ];
    const thinChoiceCount = allImportedExercises.filter(
      (ex) =>
        (ex.type === 'multiple_choice' || ex.type === 'choose_correct_sentence') &&
        new Set((ex.options || []).map((o) => String(o).trim().toLowerCase()).filter(Boolean)).size < 2
    ).length;
    if (thinChoiceCount > 0)
      warnings.push(`فيه ${thinChoiceCount} سؤال اختيار من متعدد بأقل من اختيارين — راجعه وضيف اختيارات قبل الحفظ.`);
    const thinOrderingCount = allImportedExercises.filter(
      (ex) => ex.type === 'sentence_ordering' && (ex.tokens || []).length < 2
    ).length;
    if (thinOrderingCount > 0)
      warnings.push(`فيه ${thinOrderingCount} سؤال ترتيب جملة بأقل من كلمتين — راجعه قبل الحفظ.`);
    const blanklessFillCount = allImportedExercises.filter(
      (ex) => ex.type === 'fill_blank' && !/_{2,}|\.{3}|…/.test(String(ex.question || ''))
    ).length;
    if (blanklessFillCount > 0)
      warnings.push(`فيه ${blanklessFillCount} سؤال أكمل الفراغ من غير فراغ واضح (____) في السؤال — راجعه قبل الحفظ.`);

    if (
      sanitizedItems.length === 0 &&
      (!grammarContent ||
        (grammarContent.rules.length === 0 &&
          grammarContent.examples.length === 0 &&
          grammarContent.exercises.length === 0 &&
          !grammarContent.explanationAr)) &&
      sanitizedExercises.length === 0
    ) {
      return {
        success: false,
        error: 'الكلمات أو تمارين القواعد المدخلة غير مكتملة أو تفتقر للإجابات الصحيحة.'
      };
    }

    const itemsWithRealArticles = sanitizedItems.filter(
      (it) => it.article && ['der', 'die', 'das'].includes(String(it.article).toLowerCase())
    );
    const hasArticles =
      parsed.hasArticles !== undefined
        ? aiFlag(parsed.hasArticles) && itemsWithRealArticles.length >= 1
        : itemsWithRealArticles.length >= 2;

    const rawTeacherName =
      parsed.createdByTeacherName || parsed.teacherName || parsed.creatorName || parsed.author;
    const cleanedTeacherName =
      typeof rawTeacherName === 'string' && rawTeacherName.trim() ? rawTeacherName.trim() : undefined;

    const validSetKinds: LernstudioSetKind[] = ['vocab', 'verb_group', 'grammar', 'mixed'];
    const kindKey = aiKey(parsed.setKind) as LernstudioSetKind;
    const rawKind = validSetKinds.includes(kindKey) ? kindKey : undefined;
    const hasGrammarContent = Boolean(
      grammarContent &&
        ((grammarContent.exercises?.length || 0) > 0 ||
          (grammarContent.rules?.length || 0) > 0 ||
          (grammarContent.examples?.length || 0) > 0 ||
          grammarContent.explanationAr)
    );
    const resolvedSetKind: LernstudioSetKind = resolveSetKindFromContent(
      rawKind,
      sanitizedItems,
      hasGrammarContent
    );
    if (rawKind && rawKind !== resolvedSetKind) {
      warnings.push(
        'نوع المجموعة المذكور في الكود مش مطابق للمحتوى الفعلي — تم تصنيفها حسب المحتوى الفعلي.'
      );
    }

    const sanitizedGrade = sanitizeImportedSetGrade(parsed.grade);
    if (parsed.grade && !sanitizedGrade) {
      warnings.push(
        `الجريد المذكور في الكود («${capStr(parsed.grade, 50)}») مش جريد معروف — تم تجاهله، اختار الجريد الصح قبل الحفظ.`
      );
    }

    const newSet: Partial<LernstudioSet> = stripHeavyGrammarMediaForSync({
      title,
      topic,
      grade: sanitizedGrade,
      level,
      difficulty,
      series,
      ...(edition ? { edition } : {}),
      ...(sanitizeTranslations(parsed.titleTranslations) ? { titleTranslations: sanitizeTranslations(parsed.titleTranslations) } : {}),
      ...(sanitizeTranslations(parsed.topicTranslations) ? { topicTranslations: sanitizeTranslations(parsed.topicTranslations) } : {}),
      ...(cleanedTeacherName ? { createdByTeacherName: cleanedTeacherName } : {}),
      hasArticles,
      // Army23: preserve exported fields instead of forcing/dropping them.
      sentenceBuilderSupported:
        typeof parsed.sentenceBuilderSupported === 'boolean' ? parsed.sentenceBuilderSupported : true,
      ...(parsed.category ? { category: capStr(parsed.category, 100) } : {}),
      ...(sanitizeTranslations(parsed.descriptionTranslations)
        ? { descriptionTranslations: sanitizeTranslations(parsed.descriptionTranslations) }
        : {}),
      description: parsed.description
        ? capStr(parsed.description, 1000)
        : `مجموعة ${topic} (${level})`,
      items: sanitizedItems,
      ...(sanitizedExercises.length > 0 ? { customExercises: sanitizedExercises } : {}),
      ...(grammarContent ? { grammarContent } : {}),
      contentOrigin: parsed.contentOrigin === 'builtin' ? 'builtin' : 'teacher_created',
      setKind: resolvedSetKind,
      ...(sanitizeStringArray(parsed.verbIds, MAX_IMPORTED_ITEMS, 100).length > 0 ? { verbIds: sanitizeStringArray(parsed.verbIds, MAX_IMPORTED_ITEMS, 100) } : {}),
      ...(parsed.basedOnBuiltinGroupId
        ? { basedOnBuiltinGroupId: capStr(parsed.basedOnBuiltinGroupId, 100) }
        : {})
    });

    return { success: true, data: newSet, ...(warnings.length > 0 ? { warnings } : {}) };
  } catch (err: any) {
    return { success: false, error: `خطأ في تحليل كود JSON: ${err?.message || 'تنسيق غير صالح'}` };
  }
}

// ==========================================
// WORKSHEET SET VALIDATION & AUTO-REPAIR
// ==========================================

export interface WorksheetValidationResult {
  warnings: string[];
  repairedCount: number;
  repairedSet: Partial<LernstudioSet>;
}

export function validateLernstudioSetForWorksheet(set: Partial<LernstudioSet>): WorksheetValidationResult {
  const warnings: string[] = [];
  let repairedCount = 0;

  const isGrammar = isGrammarSet(set) || hasGrammarContent(set);
  const grammarExCount = getGrammarLessonExercises(set).length;

  if (!set || ((!Array.isArray(set.items) || set.items.length === 0) && (!isGrammar || grammarExCount === 0))) {
    return {
      warnings: ['المجموعة لا تحتوي على كلمات أو تمارين قواعد كافية.'],
      repairedCount: 0,
      repairedSet: set || {}
    };
  }

  // R23 R30: junk rows (null / numeric german), an archived set and
  // a B1 level all validated CLEAN, and article ' Der ' / plural ' '
  // counted as present. Warn + drop junk + canonicalise the article.
  const setAny = set as any;
  // R23 R35: isArchived:'نعم'/status:'gelöscht' validated clean, while
  // archivedAt:'لا' (negated stamp) warned on a live set.
  const wsKey = (v: unknown) => typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
        .trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  const wsFlag = (v: unknown) => v === true || v === 1 ||
    ['true', 'yes', 'on', '1', '١', 'نعم', 'أيوه', 'ايوه', 'محذوف', 'مؤرشف']
      .includes(wsKey(v));
  const wsStamp = (v: unknown) => (typeof v === 'number' && v > 0) ||
    (typeof v === 'string' && v.trim() !== '' &&
      !['false', 'no', 'off', '0', 'null', 'undefined', 'لا'].includes(wsKey(v)));
  const gone = wsFlag(setAny.archived) || wsFlag(setAny.isArchived) ||
    wsFlag(setAny.deleted) || wsFlag(setAny.isDeleted) ||
    wsStamp(setAny.archivedAt) || wsStamp(setAny.deletedAt) ||
    ['archived', 'is_archived', 'deleted', 'is_deleted',
      'محذوف', 'مؤرشف', 'gelöscht', 'archiviert'].includes(wsKey(setAny.status));
  if (gone) warnings.push('المجموعة مؤرشفة/محذوفة — لا تُستخدم في ورقة عمل جديدة.');
  const levelMatch = String(setAny.level || '').normalize('NFKC')
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
    .trim().toUpperCase().match(/([ABC])[\s_-]*([12])/);
  if (levelMatch && !(levelMatch[1] === 'A')) {
    warnings.push('مستوى المجموعة أعلى من A2 — برنامج الأطفال بحد أقصى A2.');
  }
  const repairedItems = (set.items || []).flatMap((item) => {
    if (!item || typeof item !== 'object'
      || typeof (item as any).german !== 'string' || !(item as any).german.trim()) {
      warnings.push('تم تجاهل عنصر تالف بدون كلمة ألمانية صالحة.');
      repairedCount++;
      return [];
    }
    const newItem = { ...item };
    const rawArticle = typeof newItem.article === 'string'
      ? newItem.article.trim().toLowerCase() : '';
    if (rawArticle && ['der', 'die', 'das'].includes(rawArticle)) {
      newItem.article = rawArticle as typeof newItem.article;
    } else if (newItem.article) {
      warnings.push(`أرتيكل غير صالح "${String(newItem.article)}" للكلمة "${newItem.german}".`);
      newItem.article = undefined;
    }
    if (typeof newItem.plural === 'string' && !newItem.plural.trim()) {
      newItem.plural = undefined;
    }

    if (newItem.exampleSentenceGerman && newItem.sentence4Elements) {
      if (!isSentence4ElementsValid(newItem.exampleSentenceGerman, newItem.sentence4Elements)) {
        const rebuilt = rebuildSentence4Elements(newItem.exampleSentenceGerman);
        if (rebuilt) {
          newItem.sentence4Elements = rebuilt;
          repairedCount++;
        }
      }
    }

    const wType = detectWordType(newItem);
    if (wType === 'noun') {
      if (!newItem.article) {
        warnings.push(`الكلمة الاسمية "${newItem.german}" تفتقر إلى الأرتيكل (der / die / das).`);
      }
      if (!newItem.plural) {
        warnings.push(`الكلمة الاسمية "${newItem.german}" تفتقر إلى صيغة الجمع.`);
      }
    } else if (wType === 'verb') {
      if (!newItem.conjugation && !conjugateGermanVerb(newItem.german)) {
        warnings.push(`الفعل "${newItem.german}" يفتقر إلى تصريف الأفعال.`);
      }
    }

    return [newItem];
  });

  if (!isGrammar && repairedItems.length < 3) {
    warnings.push('تحذير: عدد العناصر الصالحة أقل من 3، قد يتم تخطي بعض التمارين في ورقة العمل.');
  }

  return {
    warnings: Array.from(new Set(warnings)),
    repairedCount,
    repairedSet: {
      ...set,
      items: repairedItems
    }
  };
}
