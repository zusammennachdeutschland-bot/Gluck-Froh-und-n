// Course practice sets — Herr Abdul-rahman course inside the teacher app's SETS.
// GENERATED FILE — do not hand-edit. Re-run ~/workspace/review/gen-course-sets-2026-12-04.ts
// to regenerate from the frozen course source.
//
// Source: ~/workspace/portal-course-frozen/herr-abdul-rahman-portal-source/web/src/
//   sets.ts (44 practice sets) + gcards.ts (47 grammar cards), snapshot b5f0a3d254da.
//   Approved 2026-12-04 (Abdo "أعمل ال 3", item 3) — the SETS half of his 2026-12-02
//   request. The portal half (Learn tab) shipped as Phase 1; the 380 lessons stay
//   in the course path and are NOT converted to sets (plan §9).
//
// Contents: 41 sets — 22 practice sets (listen 8, read 6, write 4, speak 4) + 19 grammar-card sets (1 A1 card skipped by dedup: 'trenn' = Trennbare Verben, already covered by curric_b08_220_separable_verbs).
//   Practice exercises: 88 (Q/F/C) + 19 grammar exercises.
// Excluded by the A2 cap: 22 B1/B2 practice sets (s323–s344) + 27 B1/B2 grammar cards.
// Content rules enforced by the generator (it fails loudly otherwise):
// - A1/A2 only; kids-safe denylist (only 'جنس' as grammatical gender, once);
// - no low-confidence glosses (PSets/GCards carry no gloss data — the 8,464
//   low-confidence glosses live in the verb DB, untouched by this integration);
// - no title/id collisions with the existing 337 builtin sets
//   (dedup checked at generation time);
// - no audio URLs: listen sets play via the teach page's existing TTS speak
//   button; native recordings stay in the portal player (streamed).
// - Speak sets are adapted: the original task is speaking aloud, here the child
//   picks the fitting model sentence (multiple choice, rotated position) and
//   says it aloud; see the set description.

import type { LernstudioSet } from '../../types/lernstudio.js';

export const COURSE_PRACTICE_SETS: LernstudioSet[] = [
  {
    "id": "course_pset_s301",
    "title": "Answering machine: the dentist (المجيب الآلي: دكتور الأسنان)",
    "titleTranslations": {
      "en": "Answering machine: the dentist",
      "ar": "المجيب الآلي: دكتور الأسنان",
      "de": "Answering machine: the dentist"
    },
    "description": "اسمع مرتين. اختار الإجابة الصح.",
    "descriptionTranslations": {
      "ar": "اسمع مرتين. اختار الإجابة الصح.",
      "de": "Listen twice. Choose the right answer.",
      "en": "Listen twice. Choose the right answer."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Hören",
    "topicTranslations": {
      "de": "Hören",
      "ar": "استماع",
      "en": "Listening"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s301_q1",
        "type": "multiple_choice",
        "prompt": "Ansage: Guten Tag. Hier ist die Zahnarztpraxis Berger.\nAnsage: Wir sind am Montag, Dienstag und Donnerstag von acht bis zwölf Uhr da.\nAnsage: Heute ist die Praxis geschlossen. Bitte rufen Sie morgen wieder an.",
        "question": "Wann ist die Praxis offen?",
        "options": [
          "Jeden Tag",
          "Montag, Dienstag und Donnerstag",
          "Samstag und Sonntag"
        ],
        "correctAnswer": "Montag, Dienstag und Donnerstag",
        "explanationAr": "الاتنين والتلات والخميس",
        "explanationDe": "Montag, Dienstag und Donnerstag",
        "explanationEn": "Monday, Tuesday and Thursday",
        "source": "original"
      },
      {
        "id": "course_pset_s301_q2",
        "type": "multiple_choice",
        "prompt": "Ansage: Guten Tag. Hier ist die Zahnarztpraxis Berger.\nAnsage: Wir sind am Montag, Dienstag und Donnerstag von acht bis zwölf Uhr da.\nAnsage: Heute ist die Praxis geschlossen. Bitte rufen Sie morgen wieder an.",
        "question": "Die Praxis ist heute offen.",
        "options": [
          "Richtig",
          "Falsch"
        ],
        "correctAnswer": "Falsch",
        "explanationAr": "غلط",
        "explanationDe": "Falsch",
        "explanationEn": "False",
        "source": "original"
      },
      {
        "id": "course_pset_s301_q3",
        "type": "multiple_choice",
        "prompt": "Ansage: Guten Tag. Hier ist die Zahnarztpraxis Berger.\nAnsage: Wir sind am Montag, Dienstag und Donnerstag von acht bis zwölf Uhr da.\nAnsage: Heute ist die Praxis geschlossen. Bitte rufen Sie morgen wieder an.",
        "question": "Was soll man tun?",
        "options": [
          "Eine E-Mail schreiben",
          "Heute kommen",
          "Morgen wieder anrufen"
        ],
        "correctAnswer": "Morgen wieder anrufen",
        "explanationAr": "تتصل تاني بكرة",
        "explanationDe": "Morgen wieder anrufen",
        "explanationEn": "Call again tomorrow",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "Answering machine: the dentist",
      "lessonTitleAr": "المجيب الآلي: دكتور الأسنان",
      "lessonTitleDe": "Answering machine: the dentist",
      "lessonTitleEn": "Answering machine: the dentist",
      "grammarTopic": "Hören",
      "grammarTopicAr": "استماع",
      "grammarTopicDe": "Hören",
      "grammarTopicEn": "Listening",
      "explanationAr": "اسمع مرتين. اختار الإجابة الصح.\n\nAnsage: صباح الخير. دي عيادة أسنان برجر.\nAnsage: إحنا موجودين الاتنين والتلات والخميس من تمانية لاتناشر.\nAnsage: العيادة النهارده مقفولة. من فضلك اتصل تاني بكرة.",
      "explanationDe": "Ansage: Guten Tag. Hier ist die Zahnarztpraxis Berger.\nAnsage: Wir sind am Montag, Dienstag und Donnerstag von acht bis zwölf Uhr da.\nAnsage: Heute ist die Praxis geschlossen. Bitte rufen Sie morgen wieder an.",
      "explanationEn": "Listen twice. Choose the right answer.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s302",
    "title": "Station announcement (إعلان في محطة القطر)",
    "titleTranslations": {
      "en": "Station announcement",
      "ar": "إعلان في محطة القطر",
      "de": "Station announcement"
    },
    "description": "اسمع مرتين. اختار الإجابة الصح.",
    "descriptionTranslations": {
      "ar": "اسمع مرتين. اختار الإجابة الصح.",
      "de": "Listen twice. Choose the right answer.",
      "en": "Listen twice. Choose the right answer."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Hören",
    "topicTranslations": {
      "de": "Hören",
      "ar": "استماع",
      "en": "Listening"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s302_q1",
        "type": "multiple_choice",
        "prompt": "Ansage: Achtung, liebe Reisende. Der Zug nach München fährt heute von Gleis sieben.\nAnsage: Abfahrt ist um 15 Uhr 20. Wir wünschen eine gute Reise.",
        "question": "Wohin fährt der Zug?",
        "options": [
          "Nach Berlin",
          "Nach Hamburg",
          "Nach München"
        ],
        "correctAnswer": "Nach München",
        "explanationAr": "ميونخ",
        "explanationDe": "Nach München",
        "explanationEn": "To Munich",
        "source": "original"
      },
      {
        "id": "course_pset_s302_q2",
        "type": "multiple_choice",
        "prompt": "Ansage: Achtung, liebe Reisende. Der Zug nach München fährt heute von Gleis sieben.\nAnsage: Abfahrt ist um 15 Uhr 20. Wir wünschen eine gute Reise.",
        "question": "Von welchem Gleis fährt der Zug?",
        "options": [
          "Gleis vier",
          "Gleis sieben",
          "Gleis drei"
        ],
        "correctAnswer": "Gleis sieben",
        "explanationAr": "رصيف سبعة",
        "explanationDe": "Gleis sieben",
        "explanationEn": "Platform seven",
        "source": "original"
      },
      {
        "id": "course_pset_s302_q3",
        "type": "multiple_choice",
        "prompt": "Ansage: Achtung, liebe Reisende. Der Zug nach München fährt heute von Gleis sieben.\nAnsage: Abfahrt ist um 15 Uhr 20. Wir wünschen eine gute Reise.",
        "question": "Wann fährt der Zug ab?",
        "options": [
          "Um 15 Uhr 20",
          "Um 16 Uhr 20",
          "Um 14 Uhr 20"
        ],
        "correctAnswer": "Um 15 Uhr 20",
        "explanationAr": "3 وعشرين",
        "explanationDe": "Um 15 Uhr 20",
        "explanationEn": "At 15:20",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "Station announcement",
      "lessonTitleAr": "إعلان في محطة القطر",
      "lessonTitleDe": "Station announcement",
      "lessonTitleEn": "Station announcement",
      "grammarTopic": "Hören",
      "grammarTopicAr": "استماع",
      "grammarTopicDe": "Hören",
      "grammarTopicEn": "Listening",
      "explanationAr": "اسمع مرتين. اختار الإجابة الصح.\n\nAnsage: انتباه يا مسافرين. القطر المتجه لميونخ هيتحرك النهارده من رصيف سبعة.\nAnsage: معاد التحرك الساعة 3 وعشرين دقيقة العصر. نتمنى لكم رحلة سعيدة.",
      "explanationDe": "Ansage: Achtung, liebe Reisende. Der Zug nach München fährt heute von Gleis sieben.\nAnsage: Abfahrt ist um 15 Uhr 20. Wir wünschen eine gute Reise.",
      "explanationEn": "Listen twice. Choose the right answer.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s303",
    "title": "Plans for Saturday (خطط يوم السبت)",
    "titleTranslations": {
      "en": "Plans for Saturday",
      "ar": "خطط يوم السبت",
      "de": "Plans for Saturday"
    },
    "description": "اسمع مرتين. اختار الإجابة الصح.",
    "descriptionTranslations": {
      "ar": "اسمع مرتين. اختار الإجابة الصح.",
      "de": "Listen twice. Choose the right answer.",
      "en": "Listen twice. Choose the right answer."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Hören",
    "topicTranslations": {
      "de": "Hören",
      "ar": "استماع",
      "en": "Listening"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s303_q1",
        "type": "multiple_choice",
        "prompt": "Anna: Hallo Ben, was machst du am Samstag?\nBen: Ich spiele Fußball. Und du?\nAnna: Ich gehe mit meiner Schwester ins Schwimmbad.\nBen: Super! Wann geht ihr?\nAnna: Um zehn Uhr.",
        "question": "Was macht Ben am Samstag?",
        "options": [
          "Er geht ins Kino",
          "Er spielt Fußball",
          "Er hört Musik"
        ],
        "correctAnswer": "Er spielt Fußball",
        "explanationAr": "يلعب كورة",
        "explanationDe": "Er spielt Fußball",
        "explanationEn": "He plays football",
        "source": "original"
      },
      {
        "id": "course_pset_s303_q2",
        "type": "multiple_choice",
        "prompt": "Anna: Hallo Ben, was machst du am Samstag?\nBen: Ich spiele Fußball. Und du?\nAnna: Ich gehe mit meiner Schwester ins Schwimmbad.\nBen: Super! Wann geht ihr?\nAnna: Um zehn Uhr.",
        "question": "Mit wem geht Anna ins Schwimmbad?",
        "options": [
          "Mit ihrer Schwester",
          "Mit Ben",
          "Mit ihrer Mutter"
        ],
        "correctAnswer": "Mit ihrer Schwester",
        "explanationAr": "مع أختها",
        "explanationDe": "Mit ihrer Schwester",
        "explanationEn": "With her sister",
        "source": "original"
      },
      {
        "id": "course_pset_s303_q3",
        "type": "multiple_choice",
        "prompt": "Anna: Hallo Ben, was machst du am Samstag?\nBen: Ich spiele Fußball. Und du?\nAnna: Ich gehe mit meiner Schwester ins Schwimmbad.\nBen: Super! Wann geht ihr?\nAnna: Um zehn Uhr.",
        "question": "Wann geht Anna?",
        "options": [
          "Um neun Uhr",
          "Um elf Uhr",
          "Um zehn Uhr"
        ],
        "correctAnswer": "Um zehn Uhr",
        "explanationAr": "العشرة",
        "explanationDe": "Um zehn Uhr",
        "explanationEn": "At ten",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "Plans for Saturday",
      "lessonTitleAr": "خطط يوم السبت",
      "lessonTitleDe": "Plans for Saturday",
      "lessonTitleEn": "Plans for Saturday",
      "grammarTopic": "Hören",
      "grammarTopicAr": "استماع",
      "grammarTopicDe": "Hören",
      "grammarTopicEn": "Listening",
      "explanationAr": "اسمع مرتين. اختار الإجابة الصح.\n\nAnna: أهلا بن، هتعمل إيه يوم السبت؟\nBen: هلعب كورة. وإنتي؟\nAnna: هروح حمام السباحة مع أختي.\nBen: حلو! هتروحوا امتى؟\nAnna: الساعة عشرة.",
      "explanationDe": "Anna: Hallo Ben, was machst du am Samstag?\nBen: Ich spiele Fußball. Und du?\nAnna: Ich gehe mit meiner Schwester ins Schwimmbad.\nBen: Super! Wann geht ihr?\nAnna: Um zehn Uhr.",
      "explanationEn": "Listen twice. Choose the right answer.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s304",
    "title": "At the bakery (في المخبز)",
    "titleTranslations": {
      "en": "At the bakery",
      "ar": "في المخبز",
      "de": "At the bakery"
    },
    "description": "اسمع مرتين. اختار الإجابة الصح.",
    "descriptionTranslations": {
      "ar": "اسمع مرتين. اختار الإجابة الصح.",
      "de": "Listen twice. Choose the right answer.",
      "en": "Listen twice. Choose the right answer."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Hören",
    "topicTranslations": {
      "de": "Hören",
      "ar": "استماع",
      "en": "Listening"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s304_q1",
        "type": "multiple_choice",
        "prompt": "Ben: Guten Tag. Was möchten Sie?\nAnna: Zwei Brötchen und ein Brot, bitte.\nBen: Sonst noch etwas?\nAnna: Nein, danke. Was kostet das?\nBen: Das macht vier Euro fünfzig.",
        "question": "Was kauft Anna?",
        "options": [
          "Kuchen und Brot",
          "Brötchen und Kaffee",
          "Brötchen und Brot"
        ],
        "correctAnswer": "Brötchen und Brot",
        "explanationAr": "عيش صغير ورغيف",
        "explanationDe": "Brötchen und Brot",
        "explanationEn": "Rolls and bread",
        "source": "original"
      },
      {
        "id": "course_pset_s304_q2",
        "type": "multiple_choice",
        "prompt": "Ben: Guten Tag. Was möchten Sie?\nAnna: Zwei Brötchen und ein Brot, bitte.\nBen: Sonst noch etwas?\nAnna: Nein, danke. Was kostet das?\nBen: Das macht vier Euro fünfzig.",
        "question": "Was kostet es?",
        "options": [
          "4 Euro 50",
          "5 Euro 40",
          "4 Euro 5"
        ],
        "correctAnswer": "4 Euro 50",
        "explanationAr": "4 يورو ونص",
        "explanationDe": "4 Euro 50",
        "explanationEn": "4 euros 50",
        "source": "original"
      },
      {
        "id": "course_pset_s304_q3",
        "type": "multiple_choice",
        "prompt": "Ben: Guten Tag. Was möchten Sie?\nAnna: Zwei Brötchen und ein Brot, bitte.\nBen: Sonst noch etwas?\nAnna: Nein, danke. Was kostet das?\nBen: Das macht vier Euro fünfzig.",
        "question": "Anna möchte noch etwas kaufen.",
        "options": [
          "Richtig",
          "Falsch"
        ],
        "correctAnswer": "Falsch",
        "explanationAr": "غلط",
        "explanationDe": "Falsch",
        "explanationEn": "False",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "At the bakery",
      "lessonTitleAr": "في المخبز",
      "lessonTitleDe": "At the bakery",
      "lessonTitleEn": "At the bakery",
      "grammarTopic": "Hören",
      "grammarTopicAr": "استماع",
      "grammarTopicDe": "Hören",
      "grammarTopicEn": "Listening",
      "explanationAr": "اسمع مرتين. اختار الإجابة الصح.\n\nBen: صباح الخير. تحب تاخد إيه؟\nAnna: اتنين عيش صغير ورغيف، لو سمحت.\nBen: أي حاجة تانية؟\nAnna: لأ، شكرا. بكام ده؟\nBen: ده بأربعة يورو ونص.",
      "explanationDe": "Ben: Guten Tag. Was möchten Sie?\nAnna: Zwei Brötchen und ein Brot, bitte.\nBen: Sonst noch etwas?\nAnna: Nein, danke. Was kostet das?\nBen: Das macht vier Euro fünfzig.",
      "explanationEn": "Listen twice. Choose the right answer.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s305",
    "title": "Ad: bike for sale (إعلان: عجلة للبيع)",
    "titleTranslations": {
      "en": "Ad: bike for sale",
      "ar": "إعلان: عجلة للبيع",
      "de": "Ad: bike for sale"
    },
    "description": "اقرا النص. اختار الإجابة الصح.",
    "descriptionTranslations": {
      "ar": "اقرا النص. اختار الإجابة الصح.",
      "de": "Read the text. Choose the right answer.",
      "en": "Read the text. Choose the right answer."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Lesen",
    "topicTranslations": {
      "de": "Lesen",
      "ar": "قراءة",
      "en": "Reading"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s305_q1",
        "type": "multiple_choice",
        "prompt": "Zu verkaufen: Rotes Fahrrad für Kinder. Sehr gut. Nur 60 Euro.\nRufen Sie bitte nach 18 Uhr an: 0170 555 123. Das Fahrrad steht in der Gartenstraße 5.",
        "question": "Was kostet das Fahrrad?",
        "options": [
          "16 Euro",
          "80 Euro",
          "60 Euro"
        ],
        "correctAnswer": "60 Euro",
        "explanationAr": "60 يورو",
        "explanationDe": "60 Euro",
        "explanationEn": "60 euros",
        "source": "original"
      },
      {
        "id": "course_pset_s305_q2",
        "type": "multiple_choice",
        "prompt": "Zu verkaufen: Rotes Fahrrad für Kinder. Sehr gut. Nur 60 Euro.\nRufen Sie bitte nach 18 Uhr an: 0170 555 123. Das Fahrrad steht in der Gartenstraße 5.",
        "question": "Wann soll man anrufen?",
        "options": [
          "Nach 18 Uhr",
          "Vor 18 Uhr"
        ],
        "correctAnswer": "Nach 18 Uhr",
        "explanationAr": "بعد 6 بالليل",
        "explanationDe": "Nach 18 Uhr",
        "explanationEn": "After 18:00",
        "source": "original"
      },
      {
        "id": "course_pset_s305_q3",
        "type": "multiple_choice",
        "prompt": "Zu verkaufen: Rotes Fahrrad für Kinder. Sehr gut. Nur 60 Euro.\nRufen Sie bitte nach 18 Uhr an: 0170 555 123. Das Fahrrad steht in der Gartenstraße 5.",
        "question": "Das Fahrrad ist für Erwachsene.",
        "options": [
          "Richtig",
          "Falsch"
        ],
        "correctAnswer": "Falsch",
        "explanationAr": "غلط",
        "explanationDe": "Falsch",
        "explanationEn": "False",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "Ad: bike for sale",
      "lessonTitleAr": "إعلان: عجلة للبيع",
      "lessonTitleDe": "Ad: bike for sale",
      "lessonTitleEn": "Ad: bike for sale",
      "grammarTopic": "Lesen",
      "grammarTopicAr": "قراءة",
      "grammarTopicDe": "Lesen",
      "grammarTopicEn": "Reading",
      "explanationAr": "اقرا النص. اختار الإجابة الصح.\n\nللبيع: عجلة حمرا للأطفال. كويسة جدا. بس 60 يورو.\nاتصل بعد الساعة 6 بالليل: 0170 555 123. العجلة في شارع جارتن 5.",
      "explanationDe": "Zu verkaufen: Rotes Fahrrad für Kinder. Sehr gut. Nur 60 Euro.\nRufen Sie bitte nach 18 Uhr an: 0170 555 123. Das Fahrrad steht in der Gartenstraße 5.",
      "explanationEn": "Read the text. Choose the right answer.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s306",
    "title": "Postcard from Italy (كارت بوستال من إيطاليا)",
    "titleTranslations": {
      "en": "Postcard from Italy",
      "ar": "كارت بوستال من إيطاليا",
      "de": "Postcard from Italy"
    },
    "description": "اقرا النص. اختار الإجابة الصح.",
    "descriptionTranslations": {
      "ar": "اقرا النص. اختار الإجابة الصح.",
      "de": "Read the text. Choose the right answer.",
      "en": "Read the text. Choose the right answer."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Lesen",
    "topicTranslations": {
      "de": "Lesen",
      "ar": "قراءة",
      "en": "Reading"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s306_q1",
        "type": "multiple_choice",
        "prompt": "Liebe Anna, viele Grüße aus Italien! Das Wetter ist schön und das Essen ist super.\nWir schwimmen jeden Tag im Meer. Am Sonntag fahren wir nach Hause. Bis bald! Deine Lena",
        "question": "Wo ist Lena?",
        "options": [
          "In Italien",
          "In Spanien",
          "In Wien"
        ],
        "correctAnswer": "In Italien",
        "explanationAr": "في إيطاليا",
        "explanationDe": "In Italien",
        "explanationEn": "In Italy",
        "source": "original"
      },
      {
        "id": "course_pset_s306_q2",
        "type": "multiple_choice",
        "prompt": "Liebe Anna, viele Grüße aus Italien! Das Wetter ist schön und das Essen ist super.\nWir schwimmen jeden Tag im Meer. Am Sonntag fahren wir nach Hause. Bis bald! Deine Lena",
        "question": "Das Wetter ist schlecht.",
        "options": [
          "Richtig",
          "Falsch"
        ],
        "correctAnswer": "Falsch",
        "explanationAr": "غلط",
        "explanationDe": "Falsch",
        "explanationEn": "False",
        "source": "original"
      },
      {
        "id": "course_pset_s306_q3",
        "type": "multiple_choice",
        "prompt": "Liebe Anna, viele Grüße aus Italien! Das Wetter ist schön und das Essen ist super.\nWir schwimmen jeden Tag im Meer. Am Sonntag fahren wir nach Hause. Bis bald! Deine Lena",
        "question": "Wann fahren sie nach Hause?",
        "options": [
          "Am Freitag",
          "Am Samstag",
          "Am Sonntag"
        ],
        "correctAnswer": "Am Sonntag",
        "explanationAr": "يوم الأحد",
        "explanationDe": "Am Sonntag",
        "explanationEn": "On Sunday",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "Postcard from Italy",
      "lessonTitleAr": "كارت بوستال من إيطاليا",
      "lessonTitleDe": "Postcard from Italy",
      "lessonTitleEn": "Postcard from Italy",
      "grammarTopic": "Lesen",
      "grammarTopicAr": "قراءة",
      "grammarTopicDe": "Lesen",
      "grammarTopicEn": "Reading",
      "explanationAr": "اقرا النص. اختار الإجابة الصح.\n\nعزيزتي آنا، تحياتي الكتيرة من إيطاليا! الجو حلو والأكل تحفة.\nبنسبح في البحر كل يوم. يوم الأحد راجعين البيت. أشوفك قريب! لينا بتاعتك",
      "explanationDe": "Liebe Anna, viele Grüße aus Italien! Das Wetter ist schön und das Essen ist super.\nWir schwimmen jeden Tag im Meer. Am Sonntag fahren wir nach Hause. Bis bald! Deine Lena",
      "explanationEn": "Read the text. Choose the right answer.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s307",
    "title": "E-mail: birthday party (إيميل: حفلة عيد ميلاد)",
    "titleTranslations": {
      "en": "E-mail: birthday party",
      "ar": "إيميل: حفلة عيد ميلاد",
      "de": "E-mail: birthday party"
    },
    "description": "اقرا النص. اختار الإجابة الصح.",
    "descriptionTranslations": {
      "ar": "اقرا النص. اختار الإجابة الصح.",
      "de": "Read the text. Choose the right answer.",
      "en": "Read the text. Choose the right answer."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Lesen",
    "topicTranslations": {
      "de": "Lesen",
      "ar": "قراءة",
      "en": "Reading"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s307_q1",
        "type": "multiple_choice",
        "prompt": "Hallo Tom, am Freitag habe ich Geburtstag.\nIch mache eine Party bei mir zu Hause. Sie beginnt um 19 Uhr. Kommst du? Bitte bring Musik mit. Liebe Grüße, Sara",
        "question": "Was ist am Freitag?",
        "options": [
          "Eine Party",
          "Ein Test",
          "Ein Konzert"
        ],
        "correctAnswer": "Eine Party",
        "explanationAr": "حفلة",
        "explanationDe": "Eine Party",
        "explanationEn": "A party",
        "source": "original"
      },
      {
        "id": "course_pset_s307_q2",
        "type": "multiple_choice",
        "prompt": "Hallo Tom, am Freitag habe ich Geburtstag.\nIch mache eine Party bei mir zu Hause. Sie beginnt um 19 Uhr. Kommst du? Bitte bring Musik mit. Liebe Grüße, Sara",
        "question": "Wann beginnt es?",
        "options": [
          "Um 17 Uhr",
          "Um 20 Uhr",
          "Um 19 Uhr"
        ],
        "correctAnswer": "Um 19 Uhr",
        "explanationAr": "7 بالليل",
        "explanationDe": "Um 19 Uhr",
        "explanationEn": "At 19:00",
        "source": "original"
      },
      {
        "id": "course_pset_s307_q3",
        "type": "multiple_choice",
        "prompt": "Hallo Tom, am Freitag habe ich Geburtstag.\nIch mache eine Party bei mir zu Hause. Sie beginnt um 19 Uhr. Kommst du? Bitte bring Musik mit. Liebe Grüße, Sara",
        "question": "Tom soll Essen mitbringen.",
        "options": [
          "Richtig",
          "Falsch"
        ],
        "correctAnswer": "Falsch",
        "explanationAr": "غلط",
        "explanationDe": "Falsch",
        "explanationEn": "False",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "E-mail: birthday party",
      "lessonTitleAr": "إيميل: حفلة عيد ميلاد",
      "lessonTitleDe": "E-mail: birthday party",
      "lessonTitleEn": "E-mail: birthday party",
      "grammarTopic": "Lesen",
      "grammarTopicAr": "قراءة",
      "grammarTopicDe": "Lesen",
      "grammarTopicEn": "Reading",
      "explanationAr": "اقرا النص. اختار الإجابة الصح.\n\nأهلا توم، يوم الجمعة عيد ميلادي.\nهعمل حفلة في بيتي. بتبدأ الساعة 7 بالليل. هتيجي؟ من فضلك هات موسيقى معاك. تحياتي، سارة",
      "explanationDe": "Hallo Tom, am Freitag habe ich Geburtstag.\nIch mache eine Party bei mir zu Hause. Sie beginnt um 19 Uhr. Kommst du? Bitte bring Musik mit. Liebe Grüße, Sara",
      "explanationEn": "Read the text. Choose the right answer.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s308",
    "title": "Form: language course (استمارة: كورس لغة)",
    "titleTranslations": {
      "en": "Form: language course",
      "ar": "استمارة: كورس لغة",
      "de": "Form: language course"
    },
    "description": "املا الفراغات. اكتب كلمة واحدة في كل فراغ.",
    "descriptionTranslations": {
      "ar": "املا الفراغات. اكتب كلمة واحدة في كل فراغ.",
      "de": "Fill in the gaps. Type one word in each gap.",
      "en": "Fill in the gaps. Type one word in each gap."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Schreiben",
    "topicTranslations": {
      "de": "Schreiben",
      "ar": "كتابة",
      "en": "Writing"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s308_f1",
        "type": "fill_blank",
        "prompt": "You fill in a form for a language course. Your data: Anna Müller, 22 years old, lives in Berlin, phone 030 123456.",
        "question": "Vorname: ___",
        "sentenceWithBlank": "Vorname: ___",
        "correctAnswer": "Anna",
        "acceptedAnswers": [
          "Anna"
        ],
        "explanationAr": "الاسم الأول: Anna. اسم العيلة: Müller. السن: 22. مكان السكن: برلين. التليفون: 030 123456.",
        "explanationDe": "Vorname: Anna. Familienname: Müller. Alter: 22 Jahre. Wohnort: Berlin. Telefon: 030 123456.",
        "explanationEn": "First name: Anna. Surname: Müller. Age: 22. Place of residence: Berlin. Phone: 030 123456.",
        "source": "original"
      },
      {
        "id": "course_pset_s308_f2",
        "type": "fill_blank",
        "prompt": "You fill in a form for a language course. Your data: Anna Müller, 22 years old, lives in Berlin, phone 030 123456.",
        "question": "Familienname: ___",
        "sentenceWithBlank": "Familienname: ___",
        "correctAnswer": "Müller",
        "acceptedAnswers": [
          "Müller",
          "Mueller"
        ],
        "explanationAr": "الاسم الأول: Anna. اسم العيلة: Müller. السن: 22. مكان السكن: برلين. التليفون: 030 123456.",
        "explanationDe": "Vorname: Anna. Familienname: Müller. Alter: 22 Jahre. Wohnort: Berlin. Telefon: 030 123456.",
        "explanationEn": "First name: Anna. Surname: Müller. Age: 22. Place of residence: Berlin. Phone: 030 123456.",
        "source": "original"
      },
      {
        "id": "course_pset_s308_f3",
        "type": "fill_blank",
        "prompt": "You fill in a form for a language course. Your data: Anna Müller, 22 years old, lives in Berlin, phone 030 123456.",
        "question": "Alter: ___ Jahre",
        "sentenceWithBlank": "Alter: ___ Jahre",
        "correctAnswer": "22",
        "acceptedAnswers": [
          "22"
        ],
        "explanationAr": "الاسم الأول: Anna. اسم العيلة: Müller. السن: 22. مكان السكن: برلين. التليفون: 030 123456.",
        "explanationDe": "Vorname: Anna. Familienname: Müller. Alter: 22 Jahre. Wohnort: Berlin. Telefon: 030 123456.",
        "explanationEn": "First name: Anna. Surname: Müller. Age: 22. Place of residence: Berlin. Phone: 030 123456.",
        "source": "original"
      },
      {
        "id": "course_pset_s308_f4",
        "type": "fill_blank",
        "prompt": "You fill in a form for a language course. Your data: Anna Müller, 22 years old, lives in Berlin, phone 030 123456.",
        "question": "Wohnort: ___",
        "sentenceWithBlank": "Wohnort: ___",
        "correctAnswer": "Berlin",
        "acceptedAnswers": [
          "Berlin"
        ],
        "explanationAr": "الاسم الأول: Anna. اسم العيلة: Müller. السن: 22. مكان السكن: برلين. التليفون: 030 123456.",
        "explanationDe": "Vorname: Anna. Familienname: Müller. Alter: 22 Jahre. Wohnort: Berlin. Telefon: 030 123456.",
        "explanationEn": "First name: Anna. Surname: Müller. Age: 22. Place of residence: Berlin. Phone: 030 123456.",
        "source": "original"
      },
      {
        "id": "course_pset_s308_f5",
        "type": "fill_blank",
        "prompt": "You fill in a form for a language course. Your data: Anna Müller, 22 years old, lives in Berlin, phone 030 123456.",
        "question": "Telefon: ___",
        "sentenceWithBlank": "Telefon: ___",
        "correctAnswer": "030 123456",
        "acceptedAnswers": [
          "030 123456",
          "030123456"
        ],
        "explanationAr": "الاسم الأول: Anna. اسم العيلة: Müller. السن: 22. مكان السكن: برلين. التليفون: 030 123456.",
        "explanationDe": "Vorname: Anna. Familienname: Müller. Alter: 22 Jahre. Wohnort: Berlin. Telefon: 030 123456.",
        "explanationEn": "First name: Anna. Surname: Müller. Age: 22. Place of residence: Berlin. Phone: 030 123456.",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "Form: language course",
      "lessonTitleAr": "استمارة: كورس لغة",
      "lessonTitleDe": "Form: language course",
      "lessonTitleEn": "Form: language course",
      "grammarTopic": "Schreiben",
      "grammarTopicAr": "كتابة",
      "grammarTopicDe": "Schreiben",
      "grammarTopicEn": "Writing",
      "explanationAr": "املا الفراغات. اكتب كلمة واحدة في كل فراغ.\n\nundefined",
      "explanationDe": "You fill in a form for a language course. Your data: Anna Müller, 22 years old, lives in Berlin, phone 030 123456.",
      "explanationEn": "Fill in the gaps. Type one word in each gap.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s309",
    "title": "Postcard from Vienna (كارت بوستال من فيينا)",
    "titleTranslations": {
      "en": "Postcard from Vienna",
      "ar": "كارت بوستال من فيينا",
      "de": "Postcard from Vienna"
    },
    "description": "املا الفراغات. اكتب كلمة واحدة في كل فراغ.",
    "descriptionTranslations": {
      "ar": "املا الفراغات. اكتب كلمة واحدة في كل فراغ.",
      "de": "Fill in the gaps. Type one word in each gap.",
      "en": "Fill in the gaps. Type one word in each gap."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Schreiben",
    "topicTranslations": {
      "de": "Schreiben",
      "ar": "كتابة",
      "en": "Writing"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s309_f1",
        "type": "fill_blank",
        "prompt": "You are on holiday in Vienna (Wien). You write to your grandmother. The weather is good, the hotel is big. You say: see you soon.",
        "question": "Liebe Oma, viele ___ aus Wien!",
        "sentenceWithBlank": "Liebe Oma, viele ___ aus Wien!",
        "correctAnswer": "Grüße",
        "acceptedAnswers": [
          "Grüße",
          "Gruesse"
        ],
        "explanationAr": "عزيزتي تيتة، تحياتي الكتيرة من فيينا! الجو كويس. الفندق كبير. أنا في فيينا. أشوفك قريب! بول بتاعك",
        "explanationDe": "Liebe Oma, viele Grüße aus Wien! Das Wetter ist gut. Das Hotel ist groß. Ich bin in Wien. Bis bald! Dein Paul",
        "explanationEn": "Dear Grandma, many greetings from Vienna! The weather is good. The hotel is big. I am in Vienna. See you soon! Your Paul",
        "source": "original"
      },
      {
        "id": "course_pset_s309_f2",
        "type": "fill_blank",
        "prompt": "You are on holiday in Vienna (Wien). You write to your grandmother. The weather is good, the hotel is big. You say: see you soon.",
        "question": "Das Wetter ist ___.",
        "sentenceWithBlank": "Das Wetter ist ___.",
        "correctAnswer": "gut",
        "acceptedAnswers": [
          "gut",
          "schön",
          "schoen"
        ],
        "explanationAr": "عزيزتي تيتة، تحياتي الكتيرة من فيينا! الجو كويس. الفندق كبير. أنا في فيينا. أشوفك قريب! بول بتاعك",
        "explanationDe": "Liebe Oma, viele Grüße aus Wien! Das Wetter ist gut. Das Hotel ist groß. Ich bin in Wien. Bis bald! Dein Paul",
        "explanationEn": "Dear Grandma, many greetings from Vienna! The weather is good. The hotel is big. I am in Vienna. See you soon! Your Paul",
        "source": "original"
      },
      {
        "id": "course_pset_s309_f3",
        "type": "fill_blank",
        "prompt": "You are on holiday in Vienna (Wien). You write to your grandmother. The weather is good, the hotel is big. You say: see you soon.",
        "question": "Das Hotel ist ___.",
        "sentenceWithBlank": "Das Hotel ist ___.",
        "correctAnswer": "groß",
        "acceptedAnswers": [
          "groß",
          "gross"
        ],
        "explanationAr": "عزيزتي تيتة، تحياتي الكتيرة من فيينا! الجو كويس. الفندق كبير. أنا في فيينا. أشوفك قريب! بول بتاعك",
        "explanationDe": "Liebe Oma, viele Grüße aus Wien! Das Wetter ist gut. Das Hotel ist groß. Ich bin in Wien. Bis bald! Dein Paul",
        "explanationEn": "Dear Grandma, many greetings from Vienna! The weather is good. The hotel is big. I am in Vienna. See you soon! Your Paul",
        "source": "original"
      },
      {
        "id": "course_pset_s309_f4",
        "type": "fill_blank",
        "prompt": "You are on holiday in Vienna (Wien). You write to your grandmother. The weather is good, the hotel is big. You say: see you soon.",
        "question": "Ich ___ in Wien.",
        "sentenceWithBlank": "Ich ___ in Wien.",
        "correctAnswer": "bin",
        "acceptedAnswers": [
          "bin"
        ],
        "explanationAr": "عزيزتي تيتة، تحياتي الكتيرة من فيينا! الجو كويس. الفندق كبير. أنا في فيينا. أشوفك قريب! بول بتاعك",
        "explanationDe": "Liebe Oma, viele Grüße aus Wien! Das Wetter ist gut. Das Hotel ist groß. Ich bin in Wien. Bis bald! Dein Paul",
        "explanationEn": "Dear Grandma, many greetings from Vienna! The weather is good. The hotel is big. I am in Vienna. See you soon! Your Paul",
        "source": "original"
      },
      {
        "id": "course_pset_s309_f5",
        "type": "fill_blank",
        "prompt": "You are on holiday in Vienna (Wien). You write to your grandmother. The weather is good, the hotel is big. You say: see you soon.",
        "question": "Bis ___! Dein Paul",
        "sentenceWithBlank": "Bis ___! Dein Paul",
        "correctAnswer": "bald",
        "acceptedAnswers": [
          "bald"
        ],
        "explanationAr": "عزيزتي تيتة، تحياتي الكتيرة من فيينا! الجو كويس. الفندق كبير. أنا في فيينا. أشوفك قريب! بول بتاعك",
        "explanationDe": "Liebe Oma, viele Grüße aus Wien! Das Wetter ist gut. Das Hotel ist groß. Ich bin in Wien. Bis bald! Dein Paul",
        "explanationEn": "Dear Grandma, many greetings from Vienna! The weather is good. The hotel is big. I am in Vienna. See you soon! Your Paul",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "Postcard from Vienna",
      "lessonTitleAr": "كارت بوستال من فيينا",
      "lessonTitleDe": "Postcard from Vienna",
      "lessonTitleEn": "Postcard from Vienna",
      "grammarTopic": "Schreiben",
      "grammarTopicAr": "كتابة",
      "grammarTopicDe": "Schreiben",
      "grammarTopicEn": "Writing",
      "explanationAr": "املا الفراغات. اكتب كلمة واحدة في كل فراغ.\n\nundefined",
      "explanationDe": "You are on holiday in Vienna (Wien). You write to your grandmother. The weather is good, the hotel is big. You say: see you soon.",
      "explanationEn": "Fill in the gaps. Type one word in each gap.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s310",
    "title": "Introduce yourself (عرّف بنفسك)",
    "titleTranslations": {
      "en": "Introduce yourself",
      "ar": "عرّف بنفسك",
      "de": "Introduce yourself"
    },
    "description": "اسمع الجملة النموذجية، وبعدين قولها بصوت عالي. — التمرين الأصلي كلام: اختار الجملة المناسبة وقولها بصوت عالي.",
    "descriptionTranslations": {
      "ar": "اسمع الجملة النموذجية، وبعدين قولها بصوت عالي. — التمرين الأصلي كلام: اختار الجملة المناسبة وقولها بصوت عالي.",
      "de": "Listen to the model, then say it aloud.",
      "en": "Listen to the model, then say it aloud."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Sprechen",
    "topicTranslations": {
      "de": "Sprechen",
      "ar": "تحدث",
      "en": "Speaking"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s310_c1",
        "type": "multiple_choice",
        "prompt": "قول اسمك وإنت منين.",
        "question": "Sagen Sie Ihren Namen und woher Sie kommen.",
        "options": [
          "Ich heiße Sara. Ich komme aus Kairo.",
          "Ich bin 25 Jahre alt. Ich wohne in Kairo.",
          "Wie heißt du?",
          "Welche Sprachen sprichst du?",
          "Ich spreche Arabisch, Englisch und ein bisschen Deutsch."
        ],
        "correctAnswer": "Ich heiße Sara. Ich komme aus Kairo.",
        "explanationAr": "اسمي سارة. أنا من القاهرة.",
        "explanationDe": "Ich heiße Sara. Ich komme aus Kairo.",
        "explanationEn": "My name is Sara. I come from Cairo.",
        "source": "original"
      },
      {
        "id": "course_pset_s310_c2",
        "type": "multiple_choice",
        "prompt": "قول سنك وساكن فين.",
        "question": "Sagen Sie Ihr Alter und wo Sie wohnen.",
        "options": [
          "Ich bin 25 Jahre alt. Ich wohne in Kairo.",
          "Wie heißt du?",
          "Welche Sprachen sprichst du?",
          "Ich spreche Arabisch, Englisch und ein bisschen Deutsch.",
          "Ich heiße Sara. Ich komme aus Kairo."
        ],
        "correctAnswer": "Ich bin 25 Jahre alt. Ich wohne in Kairo.",
        "explanationAr": "أنا عندي 25 سنة. أنا ساكن في القاهرة.",
        "explanationDe": "Ich bin 25 Jahre alt. Ich wohne in Kairo.",
        "explanationEn": "I am 25 years old. I live in Cairo.",
        "source": "original"
      },
      {
        "id": "course_pset_s310_c3",
        "type": "multiple_choice",
        "prompt": "اسأل عن الاسم.",
        "question": "Fragen Sie nach dem Namen.",
        "options": [
          "Wie heißt du?",
          "Welche Sprachen sprichst du?",
          "Ich spreche Arabisch, Englisch und ein bisschen Deutsch.",
          "Ich heiße Sara. Ich komme aus Kairo.",
          "Ich bin 25 Jahre alt. Ich wohne in Kairo."
        ],
        "correctAnswer": "Wie heißt du?",
        "explanationAr": "اسمك إيه؟",
        "explanationDe": "Wie heißt du?",
        "explanationEn": "What is your name?",
        "source": "original"
      },
      {
        "id": "course_pset_s310_c4",
        "type": "multiple_choice",
        "prompt": "اسأل عن اللغات.",
        "question": "Fragen Sie nach den Sprachen.",
        "options": [
          "Welche Sprachen sprichst du?",
          "Ich spreche Arabisch, Englisch und ein bisschen Deutsch.",
          "Ich heiße Sara. Ich komme aus Kairo.",
          "Ich bin 25 Jahre alt. Ich wohne in Kairo.",
          "Wie heißt du?"
        ],
        "correctAnswer": "Welche Sprachen sprichst du?",
        "explanationAr": "بتتكلم لغات إيه؟",
        "explanationDe": "Welche Sprachen sprichst du?",
        "explanationEn": "Which languages do you speak?",
        "source": "original"
      },
      {
        "id": "course_pset_s310_c5",
        "type": "multiple_choice",
        "prompt": "قول بتتكلم لغات إيه.",
        "question": "Sagen Sie, welche Sprachen Sie sprechen.",
        "options": [
          "Ich spreche Arabisch, Englisch und ein bisschen Deutsch.",
          "Ich heiße Sara. Ich komme aus Kairo.",
          "Ich bin 25 Jahre alt. Ich wohne in Kairo.",
          "Wie heißt du?",
          "Welche Sprachen sprichst du?"
        ],
        "correctAnswer": "Ich spreche Arabisch, Englisch und ein bisschen Deutsch.",
        "explanationAr": "أنا بتكلم عربي وإنجليزي وشوية ألماني.",
        "explanationDe": "Ich spreche Arabisch, Englisch und ein bisschen Deutsch.",
        "explanationEn": "I speak Arabic, English and a little German.",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "Introduce yourself",
      "lessonTitleAr": "عرّف بنفسك",
      "lessonTitleDe": "Introduce yourself",
      "lessonTitleEn": "Introduce yourself",
      "grammarTopic": "Sprechen",
      "grammarTopicAr": "تحدث",
      "grammarTopicDe": "Sprechen",
      "grammarTopicEn": "Speaking",
      "explanationAr": "اسمع الجملة النموذجية، وبعدين قولها بصوت عالي.\n\nاسمي سارة. أنا من القاهرة.\nأنا عندي 25 سنة. أنا ساكن في القاهرة.\nاسمك إيه؟\nبتتكلم لغات إيه؟\nأنا بتكلم عربي وإنجليزي وشوية ألماني.",
      "explanationDe": "Ich heiße Sara. Ich komme aus Kairo.\nIch bin 25 Jahre alt. Ich wohne in Kairo.\nWie heißt du?\nWelche Sprachen sprichst du?\nIch spreche Arabisch, Englisch und ein bisschen Deutsch.",
      "explanationEn": "Listen to the model, then say it aloud.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s311",
    "title": "Asking for something (اطلب حاجة)",
    "titleTranslations": {
      "en": "Asking for something",
      "ar": "اطلب حاجة",
      "de": "Asking for something"
    },
    "description": "اسمع الجملة النموذجية، وبعدين قولها بصوت عالي. — التمرين الأصلي كلام: اختار الجملة المناسبة وقولها بصوت عالي.",
    "descriptionTranslations": {
      "ar": "اسمع الجملة النموذجية، وبعدين قولها بصوت عالي. — التمرين الأصلي كلام: اختار الجملة المناسبة وقولها بصوت عالي.",
      "de": "Listen to the model, then say it aloud.",
      "en": "Listen to the model, then say it aloud."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Sprechen",
    "topicTranslations": {
      "de": "Sprechen",
      "ar": "تحدث",
      "en": "Speaking"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s311_c1",
        "type": "multiple_choice",
        "prompt": "اطلب كوباية مية.",
        "question": "Bestellen Sie ein Glas Wasser.",
        "options": [
          "Ein Glas Wasser, bitte.",
          "Was kostet das?",
          "Entschuldigung, können Sie mir bitte helfen?",
          "Wo ist der Bahnhof, bitte?",
          "Noch einmal, bitte. Langsam, bitte."
        ],
        "correctAnswer": "Ein Glas Wasser, bitte.",
        "explanationAr": "كوباية مية، لو سمحت.",
        "explanationDe": "Ein Glas Wasser, bitte.",
        "explanationEn": "A glass of water, please.",
        "source": "original"
      },
      {
        "id": "course_pset_s311_c2",
        "type": "multiple_choice",
        "prompt": "اسأل عن السعر.",
        "question": "Fragen Sie nach dem Preis.",
        "options": [
          "Was kostet das?",
          "Entschuldigung, können Sie mir bitte helfen?",
          "Wo ist der Bahnhof, bitte?",
          "Noch einmal, bitte. Langsam, bitte.",
          "Ein Glas Wasser, bitte."
        ],
        "correctAnswer": "Was kostet das?",
        "explanationAr": "ده بكام؟",
        "explanationDe": "Was kostet das?",
        "explanationEn": "How much is that?",
        "source": "original"
      },
      {
        "id": "course_pset_s311_c3",
        "type": "multiple_choice",
        "prompt": "اطلب مساعدة.",
        "question": "Bitten Sie um Hilfe.",
        "options": [
          "Entschuldigung, können Sie mir bitte helfen?",
          "Wo ist der Bahnhof, bitte?",
          "Noch einmal, bitte. Langsam, bitte.",
          "Ein Glas Wasser, bitte.",
          "Was kostet das?"
        ],
        "correctAnswer": "Entschuldigung, können Sie mir bitte helfen?",
        "explanationAr": "لو سمحت، ممكن تساعدني؟",
        "explanationDe": "Entschuldigung, können Sie mir bitte helfen?",
        "explanationEn": "Excuse me, can you help me please?",
        "source": "original"
      },
      {
        "id": "course_pset_s311_c4",
        "type": "multiple_choice",
        "prompt": "اسأل عن الطريق للمحطة.",
        "question": "Fragen Sie nach dem Weg zum Bahnhof.",
        "options": [
          "Wo ist der Bahnhof, bitte?",
          "Noch einmal, bitte. Langsam, bitte.",
          "Ein Glas Wasser, bitte.",
          "Was kostet das?",
          "Entschuldigung, können Sie mir bitte helfen?"
        ],
        "correctAnswer": "Wo ist der Bahnhof, bitte?",
        "explanationAr": "فين المحطة لو سمحت؟",
        "explanationDe": "Wo ist der Bahnhof, bitte?",
        "explanationEn": "Where is the station, please?",
        "source": "original"
      },
      {
        "id": "course_pset_s311_c5",
        "type": "multiple_choice",
        "prompt": "اطلب إنه يعيد.",
        "question": "Bitten Sie, es zu wiederholen.",
        "options": [
          "Noch einmal, bitte. Langsam, bitte.",
          "Ein Glas Wasser, bitte.",
          "Was kostet das?",
          "Entschuldigung, können Sie mir bitte helfen?",
          "Wo ist der Bahnhof, bitte?"
        ],
        "correctAnswer": "Noch einmal, bitte. Langsam, bitte.",
        "explanationAr": "تاني لو سمحت. ببطء لو سمحت.",
        "explanationDe": "Noch einmal, bitte. Langsam, bitte.",
        "explanationEn": "Once more, please. Slowly, please.",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "Asking for something",
      "lessonTitleAr": "اطلب حاجة",
      "lessonTitleDe": "Asking for something",
      "lessonTitleEn": "Asking for something",
      "grammarTopic": "Sprechen",
      "grammarTopicAr": "تحدث",
      "grammarTopicDe": "Sprechen",
      "grammarTopicEn": "Speaking",
      "explanationAr": "اسمع الجملة النموذجية، وبعدين قولها بصوت عالي.\n\nكوباية مية، لو سمحت.\nده بكام؟\nلو سمحت، ممكن تساعدني؟\nفين المحطة لو سمحت؟\nتاني لو سمحت. ببطء لو سمحت.",
      "explanationDe": "Ein Glas Wasser, bitte.\nWas kostet das?\nEntschuldigung, können Sie mir bitte helfen?\nWo ist der Bahnhof, bitte?\nNoch einmal, bitte. Langsam, bitte.",
      "explanationEn": "Listen to the model, then say it aloud.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s312",
    "title": "Supermarket announcement (إعلان في السوبر ماركت)",
    "titleTranslations": {
      "en": "Supermarket announcement",
      "ar": "إعلان في السوبر ماركت",
      "de": "Supermarket announcement"
    },
    "description": "اسمع مرتين. اختار الإجابة الصح.",
    "descriptionTranslations": {
      "ar": "اسمع مرتين. اختار الإجابة الصح.",
      "de": "Listen twice. Choose the right answer.",
      "en": "Listen twice. Choose the right answer."
    },
    "grade": "أساسي A2 (Elementary)",
    "level": "A2",
    "topic": "Hören",
    "topicTranslations": {
      "de": "Hören",
      "ar": "استماع",
      "en": "Listening"
    },
    "series": "herr_abdul_rahman",
    "edition": "A2",
    "difficulty": "medium",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s312_q1",
        "type": "multiple_choice",
        "prompt": "Ansage: Liebe Kunden, herzlich willkommen im Supermarkt Frisch.\nAnsage: Heute haben wir Äpfel im Angebot. Ein Kilo kostet nur zwei Euro.\nAnsage: Das Obst finden Sie links neben dem Eingang.\nAnsage: Bitte beachten Sie: Der Supermarkt schließt heute schon um 18 Uhr.\nAnsage: Wir danken Ihnen für Ihren Einkauf.",
        "question": "Was ist im Angebot?",
        "options": [
          "Äpfel",
          "Birnen",
          "Bananen"
        ],
        "correctAnswer": "Äpfel",
        "explanationAr": "تفاح",
        "explanationDe": "Äpfel",
        "explanationEn": "Apples",
        "source": "original"
      },
      {
        "id": "course_pset_s312_q2",
        "type": "multiple_choice",
        "prompt": "Ansage: Liebe Kunden, herzlich willkommen im Supermarkt Frisch.\nAnsage: Heute haben wir Äpfel im Angebot. Ein Kilo kostet nur zwei Euro.\nAnsage: Das Obst finden Sie links neben dem Eingang.\nAnsage: Bitte beachten Sie: Der Supermarkt schließt heute schon um 18 Uhr.\nAnsage: Wir danken Ihnen für Ihren Einkauf.",
        "question": "Was kostet ein Kilo?",
        "options": [
          "Ein Euro",
          "Zwei Euro",
          "Drei Euro"
        ],
        "correctAnswer": "Zwei Euro",
        "explanationAr": "يورويْن",
        "explanationDe": "Zwei Euro",
        "explanationEn": "Two euros",
        "source": "original"
      },
      {
        "id": "course_pset_s312_q3",
        "type": "multiple_choice",
        "prompt": "Ansage: Liebe Kunden, herzlich willkommen im Supermarkt Frisch.\nAnsage: Heute haben wir Äpfel im Angebot. Ein Kilo kostet nur zwei Euro.\nAnsage: Das Obst finden Sie links neben dem Eingang.\nAnsage: Bitte beachten Sie: Der Supermarkt schließt heute schon um 18 Uhr.\nAnsage: Wir danken Ihnen für Ihren Einkauf.",
        "question": "Wo ist das Obst?",
        "options": [
          "Rechts neben der Kasse",
          "Hinten im Supermarkt",
          "Links neben dem Eingang"
        ],
        "correctAnswer": "Links neben dem Eingang",
        "explanationAr": "على الشمال جنب المدخل",
        "explanationDe": "Links neben dem Eingang",
        "explanationEn": "Left next to the entrance",
        "source": "original"
      },
      {
        "id": "course_pset_s312_q4",
        "type": "multiple_choice",
        "prompt": "Ansage: Liebe Kunden, herzlich willkommen im Supermarkt Frisch.\nAnsage: Heute haben wir Äpfel im Angebot. Ein Kilo kostet nur zwei Euro.\nAnsage: Das Obst finden Sie links neben dem Eingang.\nAnsage: Bitte beachten Sie: Der Supermarkt schließt heute schon um 18 Uhr.\nAnsage: Wir danken Ihnen für Ihren Einkauf.",
        "question": "Der Supermarkt schließt heute um 18 Uhr.",
        "options": [
          "Richtig",
          "Falsch"
        ],
        "correctAnswer": "Richtig",
        "explanationAr": "صح",
        "explanationDe": "Richtig",
        "explanationEn": "True",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "Supermarket announcement",
      "lessonTitleAr": "إعلان في السوبر ماركت",
      "lessonTitleDe": "Supermarket announcement",
      "lessonTitleEn": "Supermarket announcement",
      "grammarTopic": "Hören",
      "grammarTopicAr": "استماع",
      "grammarTopicDe": "Hören",
      "grammarTopicEn": "Listening",
      "explanationAr": "اسمع مرتين. اختار الإجابة الصح.\n\nAnsage: عملاءنا الأعزاء، أهلا بيكم في سوبر ماركت فريش.\nAnsage: النهارده عندنا عروض على التفاح. الكيلو بيورو بس.\nAnsage: الفاكهة هتلاقوها على الشمال جنب المدخل.\nAnsage: من فضلكم خدوا بالكم: السوبر ماركت هيقفل النهارده الساعة 6 المغرب.\nAnsage: شكرا لتسوقكم.",
      "explanationDe": "Ansage: Liebe Kunden, herzlich willkommen im Supermarkt Frisch.\nAnsage: Heute haben wir Äpfel im Angebot. Ein Kilo kostet nur zwei Euro.\nAnsage: Das Obst finden Sie links neben dem Eingang.\nAnsage: Bitte beachten Sie: Der Supermarkt schließt heute schon um 18 Uhr.\nAnsage: Wir danken Ihnen für Ihren Einkauf.",
      "explanationEn": "Listen twice. Choose the right answer.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s313",
    "title": "Phone call: meeting up (مكالمة: نتقابل)",
    "titleTranslations": {
      "en": "Phone call: meeting up",
      "ar": "مكالمة: نتقابل",
      "de": "Phone call: meeting up"
    },
    "description": "اسمع مرتين. اختار الإجابة الصح.",
    "descriptionTranslations": {
      "ar": "اسمع مرتين. اختار الإجابة الصح.",
      "de": "Listen twice. Choose the right answer.",
      "en": "Listen twice. Choose the right answer."
    },
    "grade": "أساسي A2 (Elementary)",
    "level": "A2",
    "topic": "Hören",
    "topicTranslations": {
      "de": "Hören",
      "ar": "استماع",
      "en": "Listening"
    },
    "series": "herr_abdul_rahman",
    "edition": "A2",
    "difficulty": "medium",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s313_q1",
        "type": "multiple_choice",
        "prompt": "Anna: Hallo Ben, hast du morgen Zeit?\nBen: Morgen Vormittag muss ich arbeiten. Aber am Nachmittag habe ich Zeit.\nAnna: Prima. Wollen wir ins Café gehen?\nBen: Gern. Treffen wir uns um drei vor dem Bahnhof?\nAnna: Nein, lieber um vier. Ich muss vorher noch zum Arzt.\nBen: Gut, dann um vier. Bis morgen!",
        "question": "Wann hat Ben Zeit?",
        "options": [
          "Am Vormittag",
          "Am Nachmittag",
          "Am Abend"
        ],
        "correctAnswer": "Am Nachmittag",
        "explanationAr": "بعد الضهر",
        "explanationDe": "Am Nachmittag",
        "explanationEn": "In the afternoon",
        "source": "original"
      },
      {
        "id": "course_pset_s313_q2",
        "type": "multiple_choice",
        "prompt": "Anna: Hallo Ben, hast du morgen Zeit?\nBen: Morgen Vormittag muss ich arbeiten. Aber am Nachmittag habe ich Zeit.\nAnna: Prima. Wollen wir ins Café gehen?\nBen: Gern. Treffen wir uns um drei vor dem Bahnhof?\nAnna: Nein, lieber um vier. Ich muss vorher noch zum Arzt.\nBen: Gut, dann um vier. Bis morgen!",
        "question": "Wohin wollen sie gehen?",
        "options": [
          "Ins Café",
          "Ins Kino",
          "Ins Museum"
        ],
        "correctAnswer": "Ins Café",
        "explanationAr": "كافيه",
        "explanationDe": "Ins Café",
        "explanationEn": "To a café",
        "source": "original"
      },
      {
        "id": "course_pset_s313_q3",
        "type": "multiple_choice",
        "prompt": "Anna: Hallo Ben, hast du morgen Zeit?\nBen: Morgen Vormittag muss ich arbeiten. Aber am Nachmittag habe ich Zeit.\nAnna: Prima. Wollen wir ins Café gehen?\nBen: Gern. Treffen wir uns um drei vor dem Bahnhof?\nAnna: Nein, lieber um vier. Ich muss vorher noch zum Arzt.\nBen: Gut, dann um vier. Bis morgen!",
        "question": "Wann treffen sie sich?",
        "options": [
          "Um drei",
          "Um fünf",
          "Um vier"
        ],
        "correctAnswer": "Um vier",
        "explanationAr": "الساعة 4",
        "explanationDe": "Um vier",
        "explanationEn": "At four",
        "source": "original"
      },
      {
        "id": "course_pset_s313_q4",
        "type": "multiple_choice",
        "prompt": "Anna: Hallo Ben, hast du morgen Zeit?\nBen: Morgen Vormittag muss ich arbeiten. Aber am Nachmittag habe ich Zeit.\nAnna: Prima. Wollen wir ins Café gehen?\nBen: Gern. Treffen wir uns um drei vor dem Bahnhof?\nAnna: Nein, lieber um vier. Ich muss vorher noch zum Arzt.\nBen: Gut, dann um vier. Bis morgen!",
        "question": "Warum nicht um drei?",
        "options": [
          "Ben muss arbeiten",
          "Das Café ist zu",
          "Anna muss vorher zum Arzt"
        ],
        "correctAnswer": "Anna muss vorher zum Arzt",
        "explanationAr": "آنا لازم تروح للدكتور قبلها",
        "explanationDe": "Anna muss vorher zum Arzt",
        "explanationEn": "Anna has to see the doctor first",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "Phone call: meeting up",
      "lessonTitleAr": "مكالمة: نتقابل",
      "lessonTitleDe": "Phone call: meeting up",
      "lessonTitleEn": "Phone call: meeting up",
      "grammarTopic": "Hören",
      "grammarTopicAr": "استماع",
      "grammarTopicDe": "Hören",
      "grammarTopicEn": "Listening",
      "explanationAr": "اسمع مرتين. اختار الإجابة الصح.\n\nAnna: أهلا بن، عندك وقت بكرة؟\nBen: بكرة الصبح لازم أشتغل. بس بعد الضهر عندي وقت.\nAnna: تمام. نروح كافيه؟\nBen: ماشي. نتقابل الساعة تلاتة قدام المحطة؟\nAnna: لأ، الأحسن أربعة. لازم أروح للدكتور قبلها.\nBen: حلو، يبقى أربعة. أشوفك بكرة!",
      "explanationDe": "Anna: Hallo Ben, hast du morgen Zeit?\nBen: Morgen Vormittag muss ich arbeiten. Aber am Nachmittag habe ich Zeit.\nAnna: Prima. Wollen wir ins Café gehen?\nBen: Gern. Treffen wir uns um drei vor dem Bahnhof?\nAnna: Nein, lieber um vier. Ich muss vorher noch zum Arzt.\nBen: Gut, dann um vier. Bis morgen!",
      "explanationEn": "Listen twice. Choose the right answer.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s314",
    "title": "At the doctor (عند الدكتور)",
    "titleTranslations": {
      "en": "At the doctor",
      "ar": "عند الدكتور",
      "de": "At the doctor"
    },
    "description": "اسمع مرتين. اختار الإجابة الصح.",
    "descriptionTranslations": {
      "ar": "اسمع مرتين. اختار الإجابة الصح.",
      "de": "Listen twice. Choose the right answer.",
      "en": "Listen twice. Choose the right answer."
    },
    "grade": "أساسي A2 (Elementary)",
    "level": "A2",
    "topic": "Hören",
    "topicTranslations": {
      "de": "Hören",
      "ar": "استماع",
      "en": "Listening"
    },
    "series": "herr_abdul_rahman",
    "edition": "A2",
    "difficulty": "medium",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s314_q1",
        "type": "multiple_choice",
        "prompt": "Ben: Guten Tag, Frau Weber. Was fehlt Ihnen?\nAnna: Ich habe seit drei Tagen Halsschmerzen und Fieber.\nBen: Haben Sie auch Husten?\nAnna: Ja, ein bisschen. Ich kann nachts nicht gut schlafen.\nBen: Sie haben eine Erkältung. Nehmen Sie diese Tabletten, dreimal am Tag.\nAnna: Muss ich im Bett bleiben?\nBen: Ja, bitte bleiben Sie zwei Tage zu Hause und trinken Sie viel Tee.",
        "question": "Seit wann ist Frau Weber krank?",
        "options": [
          "Seit gestern",
          "Seit einer Woche",
          "Seit drei Tagen"
        ],
        "correctAnswer": "Seit drei Tagen",
        "explanationAr": "من تلات أيام",
        "explanationDe": "Seit drei Tagen",
        "explanationEn": "For three days",
        "source": "original"
      },
      {
        "id": "course_pset_s314_q2",
        "type": "multiple_choice",
        "prompt": "Ben: Guten Tag, Frau Weber. Was fehlt Ihnen?\nAnna: Ich habe seit drei Tagen Halsschmerzen und Fieber.\nBen: Haben Sie auch Husten?\nAnna: Ja, ein bisschen. Ich kann nachts nicht gut schlafen.\nBen: Sie haben eine Erkältung. Nehmen Sie diese Tabletten, dreimal am Tag.\nAnna: Muss ich im Bett bleiben?\nBen: Ja, bitte bleiben Sie zwei Tage zu Hause und trinken Sie viel Tee.",
        "question": "Was hat sie?",
        "options": [
          "Eine Erkältung",
          "Magenschmerzen",
          "Rückenschmerzen"
        ],
        "correctAnswer": "Eine Erkältung",
        "explanationAr": "برد",
        "explanationDe": "Eine Erkältung",
        "explanationEn": "A cold",
        "source": "original"
      },
      {
        "id": "course_pset_s314_q3",
        "type": "multiple_choice",
        "prompt": "Ben: Guten Tag, Frau Weber. Was fehlt Ihnen?\nAnna: Ich habe seit drei Tagen Halsschmerzen und Fieber.\nBen: Haben Sie auch Husten?\nAnna: Ja, ein bisschen. Ich kann nachts nicht gut schlafen.\nBen: Sie haben eine Erkältung. Nehmen Sie diese Tabletten, dreimal am Tag.\nAnna: Muss ich im Bett bleiben?\nBen: Ja, bitte bleiben Sie zwei Tage zu Hause und trinken Sie viel Tee.",
        "question": "Wie oft soll sie die Tabletten nehmen?",
        "options": [
          "Zweimal am Tag",
          "Dreimal am Tag",
          "Viermal am Tag"
        ],
        "correctAnswer": "Dreimal am Tag",
        "explanationAr": "تلات مرات في اليوم",
        "explanationDe": "Dreimal am Tag",
        "explanationEn": "Three times a day",
        "source": "original"
      },
      {
        "id": "course_pset_s314_q4",
        "type": "multiple_choice",
        "prompt": "Ben: Guten Tag, Frau Weber. Was fehlt Ihnen?\nAnna: Ich habe seit drei Tagen Halsschmerzen und Fieber.\nBen: Haben Sie auch Husten?\nAnna: Ja, ein bisschen. Ich kann nachts nicht gut schlafen.\nBen: Sie haben eine Erkältung. Nehmen Sie diese Tabletten, dreimal am Tag.\nAnna: Muss ich im Bett bleiben?\nBen: Ja, bitte bleiben Sie zwei Tage zu Hause und trinken Sie viel Tee.",
        "question": "Sie soll zwei Tage zu Hause bleiben.",
        "options": [
          "Richtig",
          "Falsch"
        ],
        "correctAnswer": "Richtig",
        "explanationAr": "صح",
        "explanationDe": "Richtig",
        "explanationEn": "True",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "At the doctor",
      "lessonTitleAr": "عند الدكتور",
      "lessonTitleDe": "At the doctor",
      "lessonTitleEn": "At the doctor",
      "grammarTopic": "Hören",
      "grammarTopicAr": "استماع",
      "grammarTopicDe": "Hören",
      "grammarTopicEn": "Listening",
      "explanationAr": "اسمع مرتين. اختار الإجابة الصح.\n\nBen: صباح الخير يا مدام فيبر. إيه اللي تعبك؟\nAnna: عندي وجع في زوري وسخونية من تلات أيام.\nBen: وعندك كحة كمان؟\nAnna: أيوه، شوية. مش بعرف أنام كويس بالليل.\nBen: عندك برد. خدي الأقراص دي، تلات مرات في اليوم.\nAnna: لازم أفضل في السرير؟\nBen: أيوه، من فضلك خليكي في البيت يومين واشربي شاي كتير.",
      "explanationDe": "Ben: Guten Tag, Frau Weber. Was fehlt Ihnen?\nAnna: Ich habe seit drei Tagen Halsschmerzen und Fieber.\nBen: Haben Sie auch Husten?\nAnna: Ja, ein bisschen. Ich kann nachts nicht gut schlafen.\nBen: Sie haben eine Erkältung. Nehmen Sie diese Tabletten, dreimal am Tag.\nAnna: Muss ich im Bett bleiben?\nBen: Ja, bitte bleiben Sie zwei Tage zu Hause und trinken Sie viel Tee.",
      "explanationEn": "Listen twice. Choose the right answer.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s315",
    "title": "Message: no cinema tonight (رسالة: مفيش سينما الليلة)",
    "titleTranslations": {
      "en": "Message: no cinema tonight",
      "ar": "رسالة: مفيش سينما الليلة",
      "de": "Message: no cinema tonight"
    },
    "description": "اسمع مرتين. اختار الإجابة الصح.",
    "descriptionTranslations": {
      "ar": "اسمع مرتين. اختار الإجابة الصح.",
      "de": "Listen twice. Choose the right answer.",
      "en": "Listen twice. Choose the right answer."
    },
    "grade": "أساسي A2 (Elementary)",
    "level": "A2",
    "topic": "Hören",
    "topicTranslations": {
      "de": "Hören",
      "ar": "استماع",
      "en": "Listening"
    },
    "series": "herr_abdul_rahman",
    "edition": "A2",
    "difficulty": "medium",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s315_q1",
        "type": "multiple_choice",
        "prompt": "Ben: Hallo Anna, hier ist Ben. Ich habe heute Abend leider keine Zeit für das Kino.\nBen: Mein Chef hat gesagt, ich muss länger arbeiten.\nBen: Wollen wir morgen gehen? Der Film beginnt um 20 Uhr.\nBen: Ruf mich bitte bis sechs Uhr zurück. Tschüs!",
        "question": "Warum hat Ben keine Zeit?",
        "options": [
          "Er ist krank",
          "Er muss länger arbeiten",
          "Er hat Besuch"
        ],
        "correctAnswer": "Er muss länger arbeiten",
        "explanationAr": "لازم يشتغل أكتر",
        "explanationDe": "Er muss länger arbeiten",
        "explanationEn": "He has to work longer",
        "source": "original"
      },
      {
        "id": "course_pset_s315_q2",
        "type": "multiple_choice",
        "prompt": "Ben: Hallo Anna, hier ist Ben. Ich habe heute Abend leider keine Zeit für das Kino.\nBen: Mein Chef hat gesagt, ich muss länger arbeiten.\nBen: Wollen wir morgen gehen? Der Film beginnt um 20 Uhr.\nBen: Ruf mich bitte bis sechs Uhr zurück. Tschüs!",
        "question": "Wann will Ben ins Kino gehen?",
        "options": [
          "Heute Abend",
          "Am Wochenende",
          "Morgen"
        ],
        "correctAnswer": "Morgen",
        "explanationAr": "بكرة",
        "explanationDe": "Morgen",
        "explanationEn": "Tomorrow",
        "source": "original"
      },
      {
        "id": "course_pset_s315_q3",
        "type": "multiple_choice",
        "prompt": "Ben: Hallo Anna, hier ist Ben. Ich habe heute Abend leider keine Zeit für das Kino.\nBen: Mein Chef hat gesagt, ich muss länger arbeiten.\nBen: Wollen wir morgen gehen? Der Film beginnt um 20 Uhr.\nBen: Ruf mich bitte bis sechs Uhr zurück. Tschüs!",
        "question": "Anna soll bis sechs Uhr zurückrufen.",
        "options": [
          "Richtig",
          "Falsch"
        ],
        "correctAnswer": "Richtig",
        "explanationAr": "صح",
        "explanationDe": "Richtig",
        "explanationEn": "True",
        "source": "original"
      },
      {
        "id": "course_pset_s315_q4",
        "type": "multiple_choice",
        "prompt": "Ben: Hallo Anna, hier ist Ben. Ich habe heute Abend leider keine Zeit für das Kino.\nBen: Mein Chef hat gesagt, ich muss länger arbeiten.\nBen: Wollen wir morgen gehen? Der Film beginnt um 20 Uhr.\nBen: Ruf mich bitte bis sechs Uhr zurück. Tschüs!",
        "question": "Der Film beginnt um 18 Uhr.",
        "options": [
          "Richtig",
          "Falsch"
        ],
        "correctAnswer": "Falsch",
        "explanationAr": "غلط",
        "explanationDe": "Falsch",
        "explanationEn": "False",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "Message: no cinema tonight",
      "lessonTitleAr": "رسالة: مفيش سينما الليلة",
      "lessonTitleDe": "Message: no cinema tonight",
      "lessonTitleEn": "Message: no cinema tonight",
      "grammarTopic": "Hören",
      "grammarTopicAr": "استماع",
      "grammarTopicDe": "Hören",
      "grammarTopicEn": "Listening",
      "explanationAr": "اسمع مرتين. اختار الإجابة الصح.\n\nBen: أهلا آنا، أنا بن. للأسف مش فاضي للسينما الليلة.\nBen: المدير قال إني لازم أشتغل أكتر.\nBen: نروح بكرة؟ الفيلم بيبدأ الساعة 8 بالليل.\nBen: كلميني قبل الساعة 6 لو سمحتي. سلام!",
      "explanationDe": "Ben: Hallo Anna, hier ist Ben. Ich habe heute Abend leider keine Zeit für das Kino.\nBen: Mein Chef hat gesagt, ich muss länger arbeiten.\nBen: Wollen wir morgen gehen? Der Film beginnt um 20 Uhr.\nBen: Ruf mich bitte bis sechs Uhr zurück. Tschüs!",
      "explanationEn": "Listen twice. Choose the right answer.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s316",
    "title": "Ad: room in a shared flat (إعلان: أوضة في شقة مشتركة)",
    "titleTranslations": {
      "en": "Ad: room in a shared flat",
      "ar": "إعلان: أوضة في شقة مشتركة",
      "de": "Ad: room in a shared flat"
    },
    "description": "اقرا النص. اختار الإجابة الصح.",
    "descriptionTranslations": {
      "ar": "اقرا النص. اختار الإجابة الصح.",
      "de": "Read the text. Choose the right answer.",
      "en": "Read the text. Choose the right answer."
    },
    "grade": "أساسي A2 (Elementary)",
    "level": "A2",
    "topic": "Lesen",
    "topicTranslations": {
      "de": "Lesen",
      "ar": "قراءة",
      "en": "Reading"
    },
    "series": "herr_abdul_rahman",
    "edition": "A2",
    "difficulty": "medium",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s316_q1",
        "type": "multiple_choice",
        "prompt": "Zimmer in WG zu vermieten. Das Zimmer ist 14 Quadratmeter groß und hell. Es kostet 320 Euro im Monat mit Nebenkosten.\nDie Wohnung ist im zweiten Stock, es gibt keinen Aufzug. Die U-Bahn ist nur fünf Minuten entfernt. Wir sind drei Studenten und suchen noch eine Mitbewohnerin. Besichtigung ist am Samstag um 11 Uhr möglich. Telefon: 0176 555 987.",
        "question": "Wie viel kostet das Zimmer im Monat?",
        "options": [
          "230 Euro",
          "400 Euro",
          "320 Euro"
        ],
        "correctAnswer": "320 Euro",
        "explanationAr": "320 يورو",
        "explanationDe": "320 Euro",
        "explanationEn": "320 euros",
        "source": "original"
      },
      {
        "id": "course_pset_s316_q2",
        "type": "multiple_choice",
        "prompt": "Zimmer in WG zu vermieten. Das Zimmer ist 14 Quadratmeter groß und hell. Es kostet 320 Euro im Monat mit Nebenkosten.\nDie Wohnung ist im zweiten Stock, es gibt keinen Aufzug. Die U-Bahn ist nur fünf Minuten entfernt. Wir sind drei Studenten und suchen noch eine Mitbewohnerin. Besichtigung ist am Samstag um 11 Uhr möglich. Telefon: 0176 555 987.",
        "question": "Es gibt einen Aufzug.",
        "options": [
          "Richtig",
          "Falsch"
        ],
        "correctAnswer": "Falsch",
        "explanationAr": "غلط",
        "explanationDe": "Falsch",
        "explanationEn": "False",
        "source": "original"
      },
      {
        "id": "course_pset_s316_q3",
        "type": "multiple_choice",
        "prompt": "Zimmer in WG zu vermieten. Das Zimmer ist 14 Quadratmeter groß und hell. Es kostet 320 Euro im Monat mit Nebenkosten.\nDie Wohnung ist im zweiten Stock, es gibt keinen Aufzug. Die U-Bahn ist nur fünf Minuten entfernt. Wir sind drei Studenten und suchen noch eine Mitbewohnerin. Besichtigung ist am Samstag um 11 Uhr möglich. Telefon: 0176 555 987.",
        "question": "Wen suchen die Studenten?",
        "options": [
          "Eine Mitbewohnerin",
          "Einen Hausmeister",
          "Eine Familie"
        ],
        "correctAnswer": "Eine Mitbewohnerin",
        "explanationAr": "زميلة سكن",
        "explanationDe": "Eine Mitbewohnerin",
        "explanationEn": "A female flatmate",
        "source": "original"
      },
      {
        "id": "course_pset_s316_q4",
        "type": "multiple_choice",
        "prompt": "Zimmer in WG zu vermieten. Das Zimmer ist 14 Quadratmeter groß und hell. Es kostet 320 Euro im Monat mit Nebenkosten.\nDie Wohnung ist im zweiten Stock, es gibt keinen Aufzug. Die U-Bahn ist nur fünf Minuten entfernt. Wir sind drei Studenten und suchen noch eine Mitbewohnerin. Besichtigung ist am Samstag um 11 Uhr möglich. Telefon: 0176 555 987.",
        "question": "Wann ist die Besichtigung?",
        "options": [
          "Am Freitag um 11 Uhr",
          "Am Samstag um 11 Uhr",
          "Am Samstag um 9 Uhr"
        ],
        "correctAnswer": "Am Samstag um 11 Uhr",
        "explanationAr": "السبت الساعة 11",
        "explanationDe": "Am Samstag um 11 Uhr",
        "explanationEn": "On Saturday at 11:00",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "Ad: room in a shared flat",
      "lessonTitleAr": "إعلان: أوضة في شقة مشتركة",
      "lessonTitleDe": "Ad: room in a shared flat",
      "lessonTitleEn": "Ad: room in a shared flat",
      "grammarTopic": "Lesen",
      "grammarTopicAr": "قراءة",
      "grammarTopicDe": "Lesen",
      "grammarTopicEn": "Reading",
      "explanationAr": "اقرا النص. اختار الإجابة الصح.\n\nأوضة للإيجار في شقة مشتركة. الأوضة 14 متر مربع ومنورة. إيجارها 320 يورو في الشهر شامل المصاريف.\nالشقة في الدور التاني، ومفيش أسانسير. المترو على بعد خمس دقايق بس. إحنا تلات طلبة وبندور على زميلة سكن. المعاينة ممكنة يوم السبت الساعة 11. تليفون: 0176 555 987.",
      "explanationDe": "Zimmer in WG zu vermieten. Das Zimmer ist 14 Quadratmeter groß und hell. Es kostet 320 Euro im Monat mit Nebenkosten.\nDie Wohnung ist im zweiten Stock, es gibt keinen Aufzug. Die U-Bahn ist nur fünf Minuten entfernt. Wir sind drei Studenten und suchen noch eine Mitbewohnerin. Besichtigung ist am Samstag um 11 Uhr möglich. Telefon: 0176 555 987.",
      "explanationEn": "Read the text. Choose the right answer.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s317",
    "title": "E-mail: moving an appointment (إيميل: تأجيل ميعاد)",
    "titleTranslations": {
      "en": "E-mail: moving an appointment",
      "ar": "إيميل: تأجيل ميعاد",
      "de": "E-mail: moving an appointment"
    },
    "description": "اقرا النص. اختار الإجابة الصح.",
    "descriptionTranslations": {
      "ar": "اقرا النص. اختار الإجابة الصح.",
      "de": "Read the text. Choose the right answer.",
      "en": "Read the text. Choose the right answer."
    },
    "grade": "أساسي A2 (Elementary)",
    "level": "A2",
    "topic": "Lesen",
    "topicTranslations": {
      "de": "Lesen",
      "ar": "قراءة",
      "en": "Reading"
    },
    "series": "herr_abdul_rahman",
    "edition": "A2",
    "difficulty": "medium",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s317_q1",
        "type": "multiple_choice",
        "prompt": "Liebe Frau Schneider, vielen Dank für Ihre Nachricht. Leider kann ich am Dienstag nicht zum Termin kommen, weil mein Sohn krank ist.\nKönnten wir den Termin auf Donnerstag verschieben? Ich habe den ganzen Tag Zeit, am besten vormittags. Bitte schreiben Sie mir kurz, ob das geht. Mit freundlichen Grüßen, Petra Klein",
        "question": "Warum kann Frau Klein am Dienstag nicht kommen?",
        "options": [
          "Ihr Sohn ist krank",
          "Sie muss arbeiten",
          "Ihr Auto ist kaputt"
        ],
        "correctAnswer": "Ihr Sohn ist krank",
        "explanationAr": "ابنها عيّان",
        "explanationDe": "Ihr Sohn ist krank",
        "explanationEn": "Her son is ill",
        "source": "original"
      },
      {
        "id": "course_pset_s317_q2",
        "type": "multiple_choice",
        "prompt": "Liebe Frau Schneider, vielen Dank für Ihre Nachricht. Leider kann ich am Dienstag nicht zum Termin kommen, weil mein Sohn krank ist.\nKönnten wir den Termin auf Donnerstag verschieben? Ich habe den ganzen Tag Zeit, am besten vormittags. Bitte schreiben Sie mir kurz, ob das geht. Mit freundlichen Grüßen, Petra Klein",
        "question": "Auf welchen Tag möchte sie den Termin verschieben?",
        "options": [
          "Mittwoch",
          "Freitag",
          "Donnerstag"
        ],
        "correctAnswer": "Donnerstag",
        "explanationAr": "الخميس",
        "explanationDe": "Donnerstag",
        "explanationEn": "Thursday",
        "source": "original"
      },
      {
        "id": "course_pset_s317_q3",
        "type": "multiple_choice",
        "prompt": "Liebe Frau Schneider, vielen Dank für Ihre Nachricht. Leider kann ich am Dienstag nicht zum Termin kommen, weil mein Sohn krank ist.\nKönnten wir den Termin auf Donnerstag verschieben? Ich habe den ganzen Tag Zeit, am besten vormittags. Bitte schreiben Sie mir kurz, ob das geht. Mit freundlichen Grüßen, Petra Klein",
        "question": "Frau Klein schreibt, dass sie am Dienstag kommen kann.",
        "options": [
          "Richtig",
          "Falsch"
        ],
        "correctAnswer": "Falsch",
        "explanationAr": "غلط",
        "explanationDe": "Falsch",
        "explanationEn": "False",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "E-mail: moving an appointment",
      "lessonTitleAr": "إيميل: تأجيل ميعاد",
      "lessonTitleDe": "E-mail: moving an appointment",
      "lessonTitleEn": "E-mail: moving an appointment",
      "grammarTopic": "Lesen",
      "grammarTopicAr": "قراءة",
      "grammarTopicDe": "Lesen",
      "grammarTopicEn": "Reading",
      "explanationAr": "اقرا النص. اختار الإجابة الصح.\n\nعزيزتي مدام شنايدر، شكرا على رسالتك. للأسف مش هقدر آجي للميعاد يوم التلات لأن ابني عيّان.\nممكن نأجل الميعاد ليوم الخميس؟ أنا فاضية طول اليوم، والأفضل الصبح. من فضلك اكتبيلي باختصار لو ده مناسب. مع تحياتي، بيترا كلاين",
      "explanationDe": "Liebe Frau Schneider, vielen Dank für Ihre Nachricht. Leider kann ich am Dienstag nicht zum Termin kommen, weil mein Sohn krank ist.\nKönnten wir den Termin auf Donnerstag verschieben? Ich habe den ganzen Tag Zeit, am besten vormittags. Bitte schreiben Sie mir kurz, ob das geht. Mit freundlichen Grüßen, Petra Klein",
      "explanationEn": "Read the text. Choose the right answer.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s318",
    "title": "Short article: by bike to work (مقال قصير: بالعجلة للشغل)",
    "titleTranslations": {
      "en": "Short article: by bike to work",
      "ar": "مقال قصير: بالعجلة للشغل",
      "de": "Short article: by bike to work"
    },
    "description": "اقرا النص. اختار الإجابة الصح.",
    "descriptionTranslations": {
      "ar": "اقرا النص. اختار الإجابة الصح.",
      "de": "Read the text. Choose the right answer.",
      "en": "Read the text. Choose the right answer."
    },
    "grade": "أساسي A2 (Elementary)",
    "level": "A2",
    "topic": "Lesen",
    "topicTranslations": {
      "de": "Lesen",
      "ar": "قراءة",
      "en": "Reading"
    },
    "series": "herr_abdul_rahman",
    "edition": "A2",
    "difficulty": "medium",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s318_q1",
        "type": "multiple_choice",
        "prompt": "Viele Menschen fahren mit dem Fahrrad zur Arbeit. In vielen Städten gibt es neue Radwege. Das ist gesund und gut für die Umwelt.\nAußerdem spart man Geld, denn Benzin und Parkplätze sind teuer. Bei Regen oder Schnee nehmen viele lieber den Bus.",
        "question": "Wie fahren viele Menschen zur Arbeit?",
        "options": [
          "Mit dem Zug",
          "Mit dem Auto",
          "Mit dem Fahrrad"
        ],
        "correctAnswer": "Mit dem Fahrrad",
        "explanationAr": "بالعجلة",
        "explanationDe": "Mit dem Fahrrad",
        "explanationEn": "By bike",
        "source": "original"
      },
      {
        "id": "course_pset_s318_q2",
        "type": "multiple_choice",
        "prompt": "Viele Menschen fahren mit dem Fahrrad zur Arbeit. In vielen Städten gibt es neue Radwege. Das ist gesund und gut für die Umwelt.\nAußerdem spart man Geld, denn Benzin und Parkplätze sind teuer. Bei Regen oder Schnee nehmen viele lieber den Bus.",
        "question": "Warum spart man Geld?",
        "options": [
          "Fahrräder sind sehr teuer",
          "Benzin und Parkplätze sind teuer",
          "Der Bus ist kostenlos"
        ],
        "correctAnswer": "Benzin und Parkplätze sind teuer",
        "explanationAr": "البنزين والركنة غاليين",
        "explanationDe": "Benzin und Parkplätze sind teuer",
        "explanationEn": "Petrol and parking are expensive",
        "source": "original"
      },
      {
        "id": "course_pset_s318_q3",
        "type": "multiple_choice",
        "prompt": "Viele Menschen fahren mit dem Fahrrad zur Arbeit. In vielen Städten gibt es neue Radwege. Das ist gesund und gut für die Umwelt.\nAußerdem spart man Geld, denn Benzin und Parkplätze sind teuer. Bei Regen oder Schnee nehmen viele lieber den Bus.",
        "question": "Radfahren ist schlecht für die Umwelt.",
        "options": [
          "Richtig",
          "Falsch"
        ],
        "correctAnswer": "Falsch",
        "explanationAr": "غلط",
        "explanationDe": "Falsch",
        "explanationEn": "False",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "Short article: by bike to work",
      "lessonTitleAr": "مقال قصير: بالعجلة للشغل",
      "lessonTitleDe": "Short article: by bike to work",
      "lessonTitleEn": "Short article: by bike to work",
      "grammarTopic": "Lesen",
      "grammarTopicAr": "قراءة",
      "grammarTopicDe": "Lesen",
      "grammarTopicEn": "Reading",
      "explanationAr": "اقرا النص. اختار الإجابة الصح.\n\nناس كتير بتروح الشغل بالعجلة. في مدن كتير فيه مسارات جديدة للعجل. ده صحي وكويس للبيئة.\nوكمان بتوفر فلوس، لأن البنزين والركنة غاليين. لما بتمطر أو بتتلج، ناس كتير بتفضل الأتوبيس.",
      "explanationDe": "Viele Menschen fahren mit dem Fahrrad zur Arbeit. In vielen Städten gibt es neue Radwege. Das ist gesund und gut für die Umwelt.\nAußerdem spart man Geld, denn Benzin und Parkplätze sind teuer. Bei Regen oder Schnee nehmen viele lieber den Bus.",
      "explanationEn": "Read the text. Choose the right answer.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s319",
    "title": "E-mail: cancel and move a date (إيميل: إلغاء وتأجيل ميعاد)",
    "titleTranslations": {
      "en": "E-mail: cancel and move a date",
      "ar": "إيميل: إلغاء وتأجيل ميعاد",
      "de": "E-mail: cancel and move a date"
    },
    "description": "املا الفراغات. اكتب كلمة واحدة في كل فراغ.",
    "descriptionTranslations": {
      "ar": "املا الفراغات. اكتب كلمة واحدة في كل فراغ.",
      "de": "Fill in the gaps. Type one word in each gap.",
      "en": "Fill in the gaps. Type one word in each gap."
    },
    "grade": "أساسي A2 (Elementary)",
    "level": "A2",
    "topic": "Schreiben",
    "topicTranslations": {
      "de": "Schreiben",
      "ar": "كتابة",
      "en": "Writing"
    },
    "series": "herr_abdul_rahman",
    "edition": "A2",
    "difficulty": "medium",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s319_f1",
        "type": "fill_blank",
        "prompt": "You write to your neighbour Mrs Braun. You cannot come on Monday because you are ill. You ask to move the date. You have time on Wednesday.",
        "question": "Liebe Frau Braun, ich kann am Montag leider nicht ___.",
        "sentenceWithBlank": "Liebe Frau Braun, ich kann am Montag leider nicht ___.",
        "correctAnswer": "kommen",
        "acceptedAnswers": [
          "kommen"
        ],
        "explanationAr": "عزيزتي مدام براون، للأسف مش هقدر آجي يوم الاتنين. أنا عيّان ولازم أفضل في السرير. ممكن نأجل الميعاد؟ أنا فاضي يوم الأربع. شكرا جزيلا وتحياتي",
        "explanationDe": "Liebe Frau Braun, ich kann am Montag leider nicht kommen. Ich bin krank und muss im Bett bleiben. Können wir den Termin verschieben? Ich habe am Mittwoch Zeit. Vielen Dank und viele Grüße",
        "explanationEn": "Dear Mrs Braun, unfortunately I cannot come on Monday. I am ill and have to stay in bed. Can we move the appointment? I have time on Wednesday. Many thanks and best wishes",
        "source": "original"
      },
      {
        "id": "course_pset_s319_f2",
        "type": "fill_blank",
        "prompt": "You write to your neighbour Mrs Braun. You cannot come on Monday because you are ill. You ask to move the date. You have time on Wednesday.",
        "question": "Ich bin ___ und muss im Bett bleiben.",
        "sentenceWithBlank": "Ich bin ___ und muss im Bett bleiben.",
        "correctAnswer": "krank",
        "acceptedAnswers": [
          "krank"
        ],
        "explanationAr": "عزيزتي مدام براون، للأسف مش هقدر آجي يوم الاتنين. أنا عيّان ولازم أفضل في السرير. ممكن نأجل الميعاد؟ أنا فاضي يوم الأربع. شكرا جزيلا وتحياتي",
        "explanationDe": "Liebe Frau Braun, ich kann am Montag leider nicht kommen. Ich bin krank und muss im Bett bleiben. Können wir den Termin verschieben? Ich habe am Mittwoch Zeit. Vielen Dank und viele Grüße",
        "explanationEn": "Dear Mrs Braun, unfortunately I cannot come on Monday. I am ill and have to stay in bed. Can we move the appointment? I have time on Wednesday. Many thanks and best wishes",
        "source": "original"
      },
      {
        "id": "course_pset_s319_f3",
        "type": "fill_blank",
        "prompt": "You write to your neighbour Mrs Braun. You cannot come on Monday because you are ill. You ask to move the date. You have time on Wednesday.",
        "question": "Können wir den Termin ___?",
        "sentenceWithBlank": "Können wir den Termin ___?",
        "correctAnswer": "verschieben",
        "acceptedAnswers": [
          "verschieben"
        ],
        "explanationAr": "عزيزتي مدام براون، للأسف مش هقدر آجي يوم الاتنين. أنا عيّان ولازم أفضل في السرير. ممكن نأجل الميعاد؟ أنا فاضي يوم الأربع. شكرا جزيلا وتحياتي",
        "explanationDe": "Liebe Frau Braun, ich kann am Montag leider nicht kommen. Ich bin krank und muss im Bett bleiben. Können wir den Termin verschieben? Ich habe am Mittwoch Zeit. Vielen Dank und viele Grüße",
        "explanationEn": "Dear Mrs Braun, unfortunately I cannot come on Monday. I am ill and have to stay in bed. Can we move the appointment? I have time on Wednesday. Many thanks and best wishes",
        "source": "original"
      },
      {
        "id": "course_pset_s319_f4",
        "type": "fill_blank",
        "prompt": "You write to your neighbour Mrs Braun. You cannot come on Monday because you are ill. You ask to move the date. You have time on Wednesday.",
        "question": "Ich habe am ___ Zeit.",
        "sentenceWithBlank": "Ich habe am ___ Zeit.",
        "correctAnswer": "Mittwoch",
        "acceptedAnswers": [
          "Mittwoch"
        ],
        "explanationAr": "عزيزتي مدام براون، للأسف مش هقدر آجي يوم الاتنين. أنا عيّان ولازم أفضل في السرير. ممكن نأجل الميعاد؟ أنا فاضي يوم الأربع. شكرا جزيلا وتحياتي",
        "explanationDe": "Liebe Frau Braun, ich kann am Montag leider nicht kommen. Ich bin krank und muss im Bett bleiben. Können wir den Termin verschieben? Ich habe am Mittwoch Zeit. Vielen Dank und viele Grüße",
        "explanationEn": "Dear Mrs Braun, unfortunately I cannot come on Monday. I am ill and have to stay in bed. Can we move the appointment? I have time on Wednesday. Many thanks and best wishes",
        "source": "original"
      },
      {
        "id": "course_pset_s319_f5",
        "type": "fill_blank",
        "prompt": "You write to your neighbour Mrs Braun. You cannot come on Monday because you are ill. You ask to move the date. You have time on Wednesday.",
        "question": "Vielen ___ und viele Grüße",
        "sentenceWithBlank": "Vielen ___ und viele Grüße",
        "correctAnswer": "Dank",
        "acceptedAnswers": [
          "Dank"
        ],
        "explanationAr": "عزيزتي مدام براون، للأسف مش هقدر آجي يوم الاتنين. أنا عيّان ولازم أفضل في السرير. ممكن نأجل الميعاد؟ أنا فاضي يوم الأربع. شكرا جزيلا وتحياتي",
        "explanationDe": "Liebe Frau Braun, ich kann am Montag leider nicht kommen. Ich bin krank und muss im Bett bleiben. Können wir den Termin verschieben? Ich habe am Mittwoch Zeit. Vielen Dank und viele Grüße",
        "explanationEn": "Dear Mrs Braun, unfortunately I cannot come on Monday. I am ill and have to stay in bed. Can we move the appointment? I have time on Wednesday. Many thanks and best wishes",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "E-mail: cancel and move a date",
      "lessonTitleAr": "إيميل: إلغاء وتأجيل ميعاد",
      "lessonTitleDe": "E-mail: cancel and move a date",
      "lessonTitleEn": "E-mail: cancel and move a date",
      "grammarTopic": "Schreiben",
      "grammarTopicAr": "كتابة",
      "grammarTopicDe": "Schreiben",
      "grammarTopicEn": "Writing",
      "explanationAr": "املا الفراغات. اكتب كلمة واحدة في كل فراغ.\n\nundefined",
      "explanationDe": "You write to your neighbour Mrs Braun. You cannot come on Monday because you are ill. You ask to move the date. You have time on Wednesday.",
      "explanationEn": "Fill in the gaps. Type one word in each gap.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s320",
    "title": "Message to a friend: cinema (رسالة لصاحب: السينما)",
    "titleTranslations": {
      "en": "Message to a friend: cinema",
      "ar": "رسالة لصاحب: السينما",
      "de": "Message to a friend: cinema"
    },
    "description": "املا الفراغات. اكتب كلمة واحدة في كل فراغ.",
    "descriptionTranslations": {
      "ar": "املا الفراغات. اكتب كلمة واحدة في كل فراغ.",
      "de": "Fill in the gaps. Type one word in each gap.",
      "en": "Fill in the gaps. Type one word in each gap."
    },
    "grade": "أساسي A2 (Elementary)",
    "level": "A2",
    "topic": "Schreiben",
    "topicTranslations": {
      "de": "Schreiben",
      "ar": "كتابة",
      "en": "Writing"
    },
    "series": "herr_abdul_rahman",
    "edition": "A2",
    "difficulty": "medium",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s320_f1",
        "type": "fill_blank",
        "prompt": "You write to your friend Tim. You invite him to the cinema on Saturday. The film starts at eight.",
        "question": "Hallo Tim, hast du am ___ Zeit?",
        "sentenceWithBlank": "Hallo Tim, hast du am ___ Zeit?",
        "correctAnswer": "Samstag",
        "acceptedAnswers": [
          "Samstag"
        ],
        "explanationAr": "أهلا تيم، عندك وقت يوم السبت؟ نقدر نروح السينما. الفيلم بيبدأ الساعة تمانية. هتيجي معانا؟ أشوفك قريب!",
        "explanationDe": "Hallo Tim, hast du am Samstag Zeit? Wir können ins Kino gehen. Der Film beginnt um acht Uhr. Kommst du mit? Bis bald!",
        "explanationEn": "Hello Tim, do you have time on Saturday? We can go to the cinema. The film starts at eight. Are you coming along? See you soon!",
        "source": "original"
      },
      {
        "id": "course_pset_s320_f2",
        "type": "fill_blank",
        "prompt": "You write to your friend Tim. You invite him to the cinema on Saturday. The film starts at eight.",
        "question": "Wir können ins ___ gehen.",
        "sentenceWithBlank": "Wir können ins ___ gehen.",
        "correctAnswer": "Kino",
        "acceptedAnswers": [
          "Kino"
        ],
        "explanationAr": "أهلا تيم، عندك وقت يوم السبت؟ نقدر نروح السينما. الفيلم بيبدأ الساعة تمانية. هتيجي معانا؟ أشوفك قريب!",
        "explanationDe": "Hallo Tim, hast du am Samstag Zeit? Wir können ins Kino gehen. Der Film beginnt um acht Uhr. Kommst du mit? Bis bald!",
        "explanationEn": "Hello Tim, do you have time on Saturday? We can go to the cinema. The film starts at eight. Are you coming along? See you soon!",
        "source": "original"
      },
      {
        "id": "course_pset_s320_f3",
        "type": "fill_blank",
        "prompt": "You write to your friend Tim. You invite him to the cinema on Saturday. The film starts at eight.",
        "question": "Der Film beginnt um ___ Uhr.",
        "sentenceWithBlank": "Der Film beginnt um ___ Uhr.",
        "correctAnswer": "acht",
        "acceptedAnswers": [
          "acht",
          "8",
          "20"
        ],
        "explanationAr": "أهلا تيم، عندك وقت يوم السبت؟ نقدر نروح السينما. الفيلم بيبدأ الساعة تمانية. هتيجي معانا؟ أشوفك قريب!",
        "explanationDe": "Hallo Tim, hast du am Samstag Zeit? Wir können ins Kino gehen. Der Film beginnt um acht Uhr. Kommst du mit? Bis bald!",
        "explanationEn": "Hello Tim, do you have time on Saturday? We can go to the cinema. The film starts at eight. Are you coming along? See you soon!",
        "source": "original"
      },
      {
        "id": "course_pset_s320_f4",
        "type": "fill_blank",
        "prompt": "You write to your friend Tim. You invite him to the cinema on Saturday. The film starts at eight.",
        "question": "Kommst du ___?",
        "sentenceWithBlank": "Kommst du ___?",
        "correctAnswer": "mit",
        "acceptedAnswers": [
          "mit"
        ],
        "explanationAr": "أهلا تيم، عندك وقت يوم السبت؟ نقدر نروح السينما. الفيلم بيبدأ الساعة تمانية. هتيجي معانا؟ أشوفك قريب!",
        "explanationDe": "Hallo Tim, hast du am Samstag Zeit? Wir können ins Kino gehen. Der Film beginnt um acht Uhr. Kommst du mit? Bis bald!",
        "explanationEn": "Hello Tim, do you have time on Saturday? We can go to the cinema. The film starts at eight. Are you coming along? See you soon!",
        "source": "original"
      },
      {
        "id": "course_pset_s320_f5",
        "type": "fill_blank",
        "prompt": "You write to your friend Tim. You invite him to the cinema on Saturday. The film starts at eight.",
        "question": "Bis ___!",
        "sentenceWithBlank": "Bis ___!",
        "correctAnswer": "bald",
        "acceptedAnswers": [
          "bald",
          "Samstag"
        ],
        "explanationAr": "أهلا تيم، عندك وقت يوم السبت؟ نقدر نروح السينما. الفيلم بيبدأ الساعة تمانية. هتيجي معانا؟ أشوفك قريب!",
        "explanationDe": "Hallo Tim, hast du am Samstag Zeit? Wir können ins Kino gehen. Der Film beginnt um acht Uhr. Kommst du mit? Bis bald!",
        "explanationEn": "Hello Tim, do you have time on Saturday? We can go to the cinema. The film starts at eight. Are you coming along? See you soon!",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "Message to a friend: cinema",
      "lessonTitleAr": "رسالة لصاحب: السينما",
      "lessonTitleDe": "Message to a friend: cinema",
      "lessonTitleEn": "Message to a friend: cinema",
      "grammarTopic": "Schreiben",
      "grammarTopicAr": "كتابة",
      "grammarTopicDe": "Schreiben",
      "grammarTopicEn": "Writing",
      "explanationAr": "املا الفراغات. اكتب كلمة واحدة في كل فراغ.\n\nundefined",
      "explanationDe": "You write to your friend Tim. You invite him to the cinema on Saturday. The film starts at eight.",
      "explanationEn": "Fill in the gaps. Type one word in each gap.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s321",
    "title": "Plan something together (خططوا لحاجة مع بعض)",
    "titleTranslations": {
      "en": "Plan something together",
      "ar": "خططوا لحاجة مع بعض",
      "de": "Plan something together"
    },
    "description": "اسمع الجملة النموذجية، وبعدين قولها بصوت عالي. — التمرين الأصلي كلام: اختار الجملة المناسبة وقولها بصوت عالي.",
    "descriptionTranslations": {
      "ar": "اسمع الجملة النموذجية، وبعدين قولها بصوت عالي. — التمرين الأصلي كلام: اختار الجملة المناسبة وقولها بصوت عالي.",
      "de": "Listen to the model, then say it aloud.",
      "en": "Listen to the model, then say it aloud."
    },
    "grade": "أساسي A2 (Elementary)",
    "level": "A2",
    "topic": "Sprechen",
    "topicTranslations": {
      "de": "Sprechen",
      "ar": "تحدث",
      "en": "Speaking"
    },
    "series": "herr_abdul_rahman",
    "edition": "A2",
    "difficulty": "medium",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s321_c1",
        "type": "multiple_choice",
        "prompt": "اقترح حاجة للويك إند.",
        "question": "Schlagen Sie etwas für das Wochenende vor.",
        "options": [
          "Wollen wir am Samstag ins Kino gehen?",
          "Ich habe am Nachmittag Zeit.",
          "Treffen wir uns um drei vor dem Café?",
          "Das geht leider nicht. Wie wäre es mit Sonntag?",
          "Gut, das passt. Bis Samstag!"
        ],
        "correctAnswer": "Wollen wir am Samstag ins Kino gehen?",
        "explanationAr": "نروح السينما يوم السبت؟",
        "explanationDe": "Wollen wir am Samstag ins Kino gehen?",
        "explanationEn": "Shall we go to the cinema on Saturday?",
        "source": "original"
      },
      {
        "id": "course_pset_s321_c2",
        "type": "multiple_choice",
        "prompt": "قول إنت فاضي امتى.",
        "question": "Sagen Sie, wann Sie Zeit haben.",
        "options": [
          "Ich habe am Nachmittag Zeit.",
          "Treffen wir uns um drei vor dem Café?",
          "Das geht leider nicht. Wie wäre es mit Sonntag?",
          "Gut, das passt. Bis Samstag!",
          "Wollen wir am Samstag ins Kino gehen?"
        ],
        "correctAnswer": "Ich habe am Nachmittag Zeit.",
        "explanationAr": "أنا فاضي بعد الضهر.",
        "explanationDe": "Ich habe am Nachmittag Zeit.",
        "explanationEn": "I have time in the afternoon.",
        "source": "original"
      },
      {
        "id": "course_pset_s321_c3",
        "type": "multiple_choice",
        "prompt": "اقترح مكان وميعاد للمقابلة.",
        "question": "Schlagen Sie einen Treffpunkt und eine Uhrzeit vor.",
        "options": [
          "Treffen wir uns um drei vor dem Café?",
          "Das geht leider nicht. Wie wäre es mit Sonntag?",
          "Gut, das passt. Bis Samstag!",
          "Wollen wir am Samstag ins Kino gehen?",
          "Ich habe am Nachmittag Zeit."
        ],
        "correctAnswer": "Treffen wir uns um drei vor dem Café?",
        "explanationAr": "نتقابل الساعة تلاتة قدام الكافيه؟",
        "explanationDe": "Treffen wir uns um drei vor dem Café?",
        "explanationEn": "Shall we meet at three in front of the café?",
        "source": "original"
      },
      {
        "id": "course_pset_s321_c4",
        "type": "multiple_choice",
        "prompt": "قول لأ واقترح يوم تاني.",
        "question": "Sagen Sie nein und schlagen Sie einen anderen Tag vor.",
        "options": [
          "Das geht leider nicht. Wie wäre es mit Sonntag?",
          "Gut, das passt. Bis Samstag!",
          "Wollen wir am Samstag ins Kino gehen?",
          "Ich habe am Nachmittag Zeit.",
          "Treffen wir uns um drei vor dem Café?"
        ],
        "correctAnswer": "Das geht leider nicht. Wie wäre es mit Sonntag?",
        "explanationAr": "للأسف ده مش هينفع. إيه رأيك في الأحد؟",
        "explanationDe": "Das geht leider nicht. Wie wäre es mit Sonntag?",
        "explanationEn": "Unfortunately that does not work. How about Sunday?",
        "source": "original"
      },
      {
        "id": "course_pset_s321_c5",
        "type": "multiple_choice",
        "prompt": "وافق.",
        "question": "Stimmen Sie zu.",
        "options": [
          "Gut, das passt. Bis Samstag!",
          "Wollen wir am Samstag ins Kino gehen?",
          "Ich habe am Nachmittag Zeit.",
          "Treffen wir uns um drei vor dem Café?",
          "Das geht leider nicht. Wie wäre es mit Sonntag?"
        ],
        "correctAnswer": "Gut, das passt. Bis Samstag!",
        "explanationAr": "حلو، ده مناسب. أشوفك يوم السبت!",
        "explanationDe": "Gut, das passt. Bis Samstag!",
        "explanationEn": "Good, that suits me. See you on Saturday!",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "Plan something together",
      "lessonTitleAr": "خططوا لحاجة مع بعض",
      "lessonTitleDe": "Plan something together",
      "lessonTitleEn": "Plan something together",
      "grammarTopic": "Sprechen",
      "grammarTopicAr": "تحدث",
      "grammarTopicDe": "Sprechen",
      "grammarTopicEn": "Speaking",
      "explanationAr": "اسمع الجملة النموذجية، وبعدين قولها بصوت عالي.\n\nنروح السينما يوم السبت؟\nأنا فاضي بعد الضهر.\nنتقابل الساعة تلاتة قدام الكافيه؟\nللأسف ده مش هينفع. إيه رأيك في الأحد؟\nحلو، ده مناسب. أشوفك يوم السبت!",
      "explanationDe": "Wollen wir am Samstag ins Kino gehen?\nIch habe am Nachmittag Zeit.\nTreffen wir uns um drei vor dem Café?\nDas geht leider nicht. Wie wäre es mit Sonntag?\nGut, das passt. Bis Samstag!",
      "explanationEn": "Listen to the model, then say it aloud.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_pset_s322",
    "title": "My daily routine (يومي العادي)",
    "titleTranslations": {
      "en": "My daily routine",
      "ar": "يومي العادي",
      "de": "My daily routine"
    },
    "description": "اسمع الجملة النموذجية، وبعدين قولها بصوت عالي. — التمرين الأصلي كلام: اختار الجملة المناسبة وقولها بصوت عالي.",
    "descriptionTranslations": {
      "ar": "اسمع الجملة النموذجية، وبعدين قولها بصوت عالي. — التمرين الأصلي كلام: اختار الجملة المناسبة وقولها بصوت عالي.",
      "de": "Listen to the model, then say it aloud.",
      "en": "Listen to the model, then say it aloud."
    },
    "grade": "أساسي A2 (Elementary)",
    "level": "A2",
    "topic": "Sprechen",
    "topicTranslations": {
      "de": "Sprechen",
      "ar": "تحدث",
      "en": "Speaking"
    },
    "series": "herr_abdul_rahman",
    "edition": "A2",
    "difficulty": "medium",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "mixed",
    "contentOrigin": "builtin",
    "items": [],
    "customExercises": [
      {
        "id": "course_pset_s322_c1",
        "type": "multiple_choice",
        "prompt": "قول بتصحى امتى.",
        "question": "Sagen Sie, wann Sie aufstehen.",
        "options": [
          "Ich stehe jeden Morgen um sieben Uhr auf.",
          "Dann frühstücke ich und gehe zur Arbeit.",
          "Mittags esse ich oft mit meinen Kollegen.",
          "Am Abend koche ich und sehe ein bisschen fern.",
          "Wann stehst du normalerweise auf?",
          "Am Wochenende schlafe ich länger."
        ],
        "correctAnswer": "Ich stehe jeden Morgen um sieben Uhr auf.",
        "explanationAr": "أنا بصحى كل يوم الساعة 7 الصبح.",
        "explanationDe": "Ich stehe jeden Morgen um sieben Uhr auf.",
        "explanationEn": "I get up at seven every morning.",
        "source": "original"
      },
      {
        "id": "course_pset_s322_c2",
        "type": "multiple_choice",
        "prompt": "قول بتعمل إيه بعد ما بتصحى.",
        "question": "Sagen Sie, was Sie nach dem Aufstehen machen.",
        "options": [
          "Dann frühstücke ich und gehe zur Arbeit.",
          "Mittags esse ich oft mit meinen Kollegen.",
          "Am Abend koche ich und sehe ein bisschen fern.",
          "Wann stehst du normalerweise auf?",
          "Am Wochenende schlafe ich länger.",
          "Ich stehe jeden Morgen um sieben Uhr auf."
        ],
        "correctAnswer": "Dann frühstücke ich und gehe zur Arbeit.",
        "explanationAr": "وبعدين بفطر وبروح الشغل.",
        "explanationDe": "Dann frühstücke ich und gehe zur Arbeit.",
        "explanationEn": "Then I have breakfast and go to work.",
        "source": "original"
      },
      {
        "id": "course_pset_s322_c3",
        "type": "multiple_choice",
        "prompt": "قول بتعمل إيه وقت الغدا.",
        "question": "Sagen Sie, was Sie mittags machen.",
        "options": [
          "Mittags esse ich oft mit meinen Kollegen.",
          "Am Abend koche ich und sehe ein bisschen fern.",
          "Wann stehst du normalerweise auf?",
          "Am Wochenende schlafe ich länger.",
          "Ich stehe jeden Morgen um sieben Uhr auf.",
          "Dann frühstücke ich und gehe zur Arbeit."
        ],
        "correctAnswer": "Mittags esse ich oft mit meinen Kollegen.",
        "explanationAr": "وقت الغدا بتغدى كتير مع زمايلي.",
        "explanationDe": "Mittags esse ich oft mit meinen Kollegen.",
        "explanationEn": "At lunchtime I often eat with my colleagues.",
        "source": "original"
      },
      {
        "id": "course_pset_s322_c4",
        "type": "multiple_choice",
        "prompt": "قول بتعمل إيه بالليل.",
        "question": "Sagen Sie, was Sie am Abend machen.",
        "options": [
          "Am Abend koche ich und sehe ein bisschen fern.",
          "Wann stehst du normalerweise auf?",
          "Am Wochenende schlafe ich länger.",
          "Ich stehe jeden Morgen um sieben Uhr auf.",
          "Dann frühstücke ich und gehe zur Arbeit.",
          "Mittags esse ich oft mit meinen Kollegen."
        ],
        "correctAnswer": "Am Abend koche ich und sehe ein bisschen fern.",
        "explanationAr": "بالليل بطبخ وبتفرج على التليفزيون شوية.",
        "explanationDe": "Am Abend koche ich und sehe ein bisschen fern.",
        "explanationEn": "In the evening I cook and watch a little TV.",
        "source": "original"
      },
      {
        "id": "course_pset_s322_c5",
        "type": "multiple_choice",
        "prompt": "اسأل الشخص التاني بيصحى امتى.",
        "question": "Fragen Sie, wann die andere Person aufsteht.",
        "options": [
          "Wann stehst du normalerweise auf?",
          "Am Wochenende schlafe ich länger.",
          "Ich stehe jeden Morgen um sieben Uhr auf.",
          "Dann frühstücke ich und gehe zur Arbeit.",
          "Mittags esse ich oft mit meinen Kollegen.",
          "Am Abend koche ich und sehe ein bisschen fern."
        ],
        "correctAnswer": "Wann stehst du normalerweise auf?",
        "explanationAr": "بتصحى امتى عادةً؟",
        "explanationDe": "Wann stehst du normalerweise auf?",
        "explanationEn": "When do you normally get up?",
        "source": "original"
      },
      {
        "id": "course_pset_s322_c6",
        "type": "multiple_choice",
        "prompt": "قول بتعمل إيه في الويك إند.",
        "question": "Sagen Sie, was Sie am Wochenende machen.",
        "options": [
          "Am Wochenende schlafe ich länger.",
          "Ich stehe jeden Morgen um sieben Uhr auf.",
          "Dann frühstücke ich und gehe zur Arbeit.",
          "Mittags esse ich oft mit meinen Kollegen.",
          "Am Abend koche ich und sehe ein bisschen fern.",
          "Wann stehst du normalerweise auf?"
        ],
        "correctAnswer": "Am Wochenende schlafe ich länger.",
        "explanationAr": "في الويك إند بنام أكتر.",
        "explanationDe": "Am Wochenende schlafe ich länger.",
        "explanationEn": "At the weekend I sleep longer.",
        "source": "original"
      }
    ],
    "grammarContent": {
      "lessonTitle": "My daily routine",
      "lessonTitleAr": "يومي العادي",
      "lessonTitleDe": "My daily routine",
      "lessonTitleEn": "My daily routine",
      "grammarTopic": "Sprechen",
      "grammarTopicAr": "تحدث",
      "grammarTopicDe": "Sprechen",
      "grammarTopicEn": "Speaking",
      "explanationAr": "اسمع الجملة النموذجية، وبعدين قولها بصوت عالي.\n\nأنا بصحى كل يوم الساعة 7 الصبح.\nوبعدين بفطر وبروح الشغل.\nوقت الغدا بتغدى كتير مع زمايلي.\nبالليل بطبخ وبتفرج على التليفزيون شوية.\nبتصحى امتى عادةً؟\nفي الويك إند بنام أكتر.",
      "explanationDe": "Ich stehe jeden Morgen um sieben Uhr auf.\nDann frühstücke ich und gehe zur Arbeit.\nMittags esse ich oft mit meinen Kollegen.\nAm Abend koche ich und sehe ein bisschen fern.\nWann stehst du normalerweise auf?\nAm Wochenende schlafe ich länger.",
      "explanationEn": "Listen to the model, then say it aloud.",
      "rules": [],
      "examples": [],
      "exercises": [],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_gcard_a1_verb",
    "title": "Verbendungen (نهايات الفعل)",
    "titleTranslations": {
      "ar": "نهايات الفعل",
      "de": "Verbendungen",
      "en": "Verb endings"
    },
    "description": "نهاية الفعل بتتغير حسب الشخص.\nجذر + نهاية: mach + e, mach + st ...",
    "descriptionTranslations": {
      "ar": "نهاية الفعل بتتغير حسب الشخص.\nجذر + نهاية: mach + e, mach + st ...",
      "de": "The verb ending changes with the person.\nStem + ending: mach + e, mach + st ...",
      "en": "The verb ending changes with the person.\nStem + ending: mach + e, mach + st ..."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Grammatik",
    "topicTranslations": {
      "ar": "القواعد",
      "de": "Grammatik",
      "en": "Grammar"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "grammar",
    "contentOrigin": "builtin",
    "items": [],
    "grammarContent": {
      "lessonTitle": "Verbendungen",
      "lessonTitleAr": "نهايات الفعل",
      "lessonTitleDe": "Verbendungen",
      "lessonTitleEn": "Verb endings",
      "grammarTopic": "Verbendungen",
      "grammarTopicAr": "نهايات الفعل",
      "grammarTopicDe": "Verbendungen",
      "grammarTopicEn": "Verb endings",
      "explanationAr": "نهاية الفعل بتتغير حسب الشخص.\nجذر + نهاية: mach + e, mach + st ...",
      "explanationDe": "The verb ending changes with the person.\nStem + ending: mach + e, mach + st ...",
      "explanationEn": "The verb ending changes with the person.\nStem + ending: mach + e, mach + st ...",
      "rules": [
        {
          "id": "course_rule_a1_verb",
          "title": "نهايات الفعل",
          "titleAr": "نهايات الفعل",
          "titleDe": "Verbendungen",
          "titleEn": "Verb endings",
          "summaryAr": "نهاية الفعل بتتغير حسب الشخص.\nجذر + نهاية: mach + e, mach + st ...",
          "summaryDe": "The verb ending changes with the person.\nStem + ending: mach + e, mach + st ...",
          "summaryEn": "The verb ending changes with the person.\nStem + ending: mach + e, mach + st ...",
          "table": {
            "headers": [
              "",
              "machen"
            ],
            "rows": [
              [
                "ich",
                "mach-e"
              ],
              [
                "du",
                "mach-st"
              ],
              [
                "er/sie/es",
                "mach-t"
              ],
              [
                "wir",
                "mach-en"
              ],
              [
                "ihr",
                "mach-t"
              ],
              [
                "sie/Sie",
                "mach-en"
              ]
            ]
          }
        }
      ],
      "examples": [
        {
          "id": "course_gcard_a1_verb_ex1",
          "german": "Ich mache Hausaufgaben.",
          "arabic": "أنا بعمل الواجب.",
          "english": "I do homework."
        },
        {
          "id": "course_gcard_a1_verb_ex2",
          "german": "Du lernst Deutsch.",
          "arabic": "إنت بتتعلم ألماني.",
          "english": "You learn German."
        },
        {
          "id": "course_gcard_a1_verb_ex3",
          "german": "Wir wohnen in Kairo.",
          "arabic": "إحنا ساكنين في القاهرة.",
          "english": "We live in Cairo."
        }
      ],
      "exercises": [
        {
          "id": "course_gcard_a1_verb_q1",
          "type": "fill_blank",
          "prompt": "نهايات الفعل",
          "question": "Er ___ Tee.  (trinken)",
          "sentenceWithBlank": "Er ___ Tee.  (trinken)",
          "options": [
            "trinke",
            "trinkt",
            "trinken"
          ],
          "correctAnswer": "trinkt",
          "ruleRef": "course_rule_a1_verb",
          "source": "original"
        }
      ],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_gcard_a1_sein",
    "title": "sein (sein (يكون))",
    "titleTranslations": {
      "ar": "sein (يكون)",
      "de": "sein",
      "en": "sein (to be)"
    },
    "description": "sein فعل شاذ. احفظه زي ما هو.\nفي الألماني لازم تقول الفعل دايمًا.",
    "descriptionTranslations": {
      "ar": "sein فعل شاذ. احفظه زي ما هو.\nفي الألماني لازم تقول الفعل دايمًا.",
      "de": "sein is irregular. Learn it by heart.\nYou cannot leave the verb out in German.",
      "en": "sein is irregular. Learn it by heart.\nYou cannot leave the verb out in German."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Grammatik",
    "topicTranslations": {
      "ar": "القواعد",
      "de": "Grammatik",
      "en": "Grammar"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "grammar",
    "contentOrigin": "builtin",
    "items": [],
    "grammarContent": {
      "lessonTitle": "sein",
      "lessonTitleAr": "sein (يكون)",
      "lessonTitleDe": "sein",
      "lessonTitleEn": "sein (to be)",
      "grammarTopic": "sein",
      "grammarTopicAr": "sein (يكون)",
      "grammarTopicDe": "sein",
      "grammarTopicEn": "sein (to be)",
      "explanationAr": "sein فعل شاذ. احفظه زي ما هو.\nفي الألماني لازم تقول الفعل دايمًا.",
      "explanationDe": "sein is irregular. Learn it by heart.\nYou cannot leave the verb out in German.",
      "explanationEn": "sein is irregular. Learn it by heart.\nYou cannot leave the verb out in German.",
      "rules": [
        {
          "id": "course_rule_a1_sein",
          "title": "sein (يكون)",
          "titleAr": "sein (يكون)",
          "titleDe": "sein",
          "titleEn": "sein (to be)",
          "summaryAr": "sein فعل شاذ. احفظه زي ما هو.\nفي الألماني لازم تقول الفعل دايمًا.",
          "summaryDe": "sein is irregular. Learn it by heart.\nYou cannot leave the verb out in German.",
          "summaryEn": "sein is irregular. Learn it by heart.\nYou cannot leave the verb out in German.",
          "table": {
            "headers": [
              "",
              "sein"
            ],
            "rows": [
              [
                "ich",
                "bin"
              ],
              [
                "du",
                "bist"
              ],
              [
                "er/sie/es",
                "ist"
              ],
              [
                "wir",
                "sind"
              ],
              [
                "ihr",
                "seid"
              ],
              [
                "sie/Sie",
                "sind"
              ]
            ]
          }
        }
      ],
      "examples": [
        {
          "id": "course_gcard_a1_sein_ex1",
          "german": "Ich bin Abdul.",
          "arabic": "أنا عبد الرحمن.",
          "english": "I am Abdul."
        },
        {
          "id": "course_gcard_a1_sein_ex2",
          "german": "Du bist müde.",
          "arabic": "إنت تعبان.",
          "english": "You are tired."
        },
        {
          "id": "course_gcard_a1_sein_ex3",
          "german": "Wir sind Freunde.",
          "arabic": "إحنا أصحاب.",
          "english": "We are friends."
        }
      ],
      "exercises": [
        {
          "id": "course_gcard_a1_sein_q1",
          "type": "fill_blank",
          "prompt": "sein (يكون)",
          "question": "Wir ___ aus Ägypten.",
          "sentenceWithBlank": "Wir ___ aus Ägypten.",
          "options": [
            "bin",
            "ist",
            "sind"
          ],
          "correctAnswer": "sind",
          "ruleRef": "course_rule_a1_sein",
          "source": "original"
        }
      ],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_gcard_a1_haben",
    "title": "haben (haben (عنده))",
    "titleTranslations": {
      "ar": "haben (عنده)",
      "de": "haben",
      "en": "haben (to have)"
    },
    "description": "haben كمان شاذ: du hast, er hat.\nبنستخدمه للحاجات اللي معانا.",
    "descriptionTranslations": {
      "ar": "haben كمان شاذ: du hast, er hat.\nبنستخدمه للحاجات اللي معانا.",
      "de": "haben is also irregular: du hast, er hat.\nUse it for things you own.",
      "en": "haben is also irregular: du hast, er hat.\nUse it for things you own."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Grammatik",
    "topicTranslations": {
      "ar": "القواعد",
      "de": "Grammatik",
      "en": "Grammar"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "grammar",
    "contentOrigin": "builtin",
    "items": [],
    "grammarContent": {
      "lessonTitle": "haben",
      "lessonTitleAr": "haben (عنده)",
      "lessonTitleDe": "haben",
      "lessonTitleEn": "haben (to have)",
      "grammarTopic": "haben",
      "grammarTopicAr": "haben (عنده)",
      "grammarTopicDe": "haben",
      "grammarTopicEn": "haben (to have)",
      "explanationAr": "haben كمان شاذ: du hast, er hat.\nبنستخدمه للحاجات اللي معانا.",
      "explanationDe": "haben is also irregular: du hast, er hat.\nUse it for things you own.",
      "explanationEn": "haben is also irregular: du hast, er hat.\nUse it for things you own.",
      "rules": [
        {
          "id": "course_rule_a1_haben",
          "title": "haben (عنده)",
          "titleAr": "haben (عنده)",
          "titleDe": "haben",
          "titleEn": "haben (to have)",
          "summaryAr": "haben كمان شاذ: du hast, er hat.\nبنستخدمه للحاجات اللي معانا.",
          "summaryDe": "haben is also irregular: du hast, er hat.\nUse it for things you own.",
          "summaryEn": "haben is also irregular: du hast, er hat.\nUse it for things you own.",
          "table": {
            "headers": [
              "",
              "haben"
            ],
            "rows": [
              [
                "ich",
                "habe"
              ],
              [
                "du",
                "hast"
              ],
              [
                "er/sie/es",
                "hat"
              ],
              [
                "wir",
                "haben"
              ],
              [
                "ihr",
                "habt"
              ],
              [
                "sie/Sie",
                "haben"
              ]
            ]
          }
        }
      ],
      "examples": [
        {
          "id": "course_gcard_a1_haben_ex1",
          "german": "Ich habe einen Bruder.",
          "arabic": "عندي أخ.",
          "english": "I have a brother."
        },
        {
          "id": "course_gcard_a1_haben_ex2",
          "german": "Hast du Zeit?",
          "arabic": "معاك وقت؟",
          "english": "Do you have time?"
        },
        {
          "id": "course_gcard_a1_haben_ex3",
          "german": "Sie hat ein Auto.",
          "arabic": "هي عندها عربية.",
          "english": "She has a car."
        }
      ],
      "exercises": [
        {
          "id": "course_gcard_a1_haben_q1",
          "type": "fill_blank",
          "prompt": "haben (عنده)",
          "question": "Er ___ Hunger.",
          "sentenceWithBlank": "Er ___ Hunger.",
          "options": [
            "hat",
            "hast",
            "habe"
          ],
          "correctAnswer": "hat",
          "ruleRef": "course_rule_a1_haben",
          "source": "original"
        }
      ],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_gcard_a1_artikel",
    "title": "der, die, das (der, die, das)",
    "titleTranslations": {
      "ar": "der, die, das",
      "de": "der, die, das",
      "en": "der, die, das"
    },
    "description": "كل اسم له جنس. احفظ الاسم مع أداته.\nالجمع دايمًا die.",
    "descriptionTranslations": {
      "ar": "كل اسم له جنس. احفظ الاسم مع أداته.\nالجمع دايمًا die.",
      "de": "Every noun has a gender. Learn the noun with its article.\nPlural is always die.",
      "en": "Every noun has a gender. Learn the noun with its article.\nPlural is always die."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Grammatik",
    "topicTranslations": {
      "ar": "القواعد",
      "de": "Grammatik",
      "en": "Grammar"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "grammar",
    "contentOrigin": "builtin",
    "items": [],
    "grammarContent": {
      "lessonTitle": "der, die, das",
      "lessonTitleAr": "der, die, das",
      "lessonTitleDe": "der, die, das",
      "lessonTitleEn": "der, die, das",
      "grammarTopic": "der, die, das",
      "grammarTopicAr": "der, die, das",
      "grammarTopicDe": "der, die, das",
      "grammarTopicEn": "der, die, das",
      "explanationAr": "كل اسم له جنس. احفظ الاسم مع أداته.\nالجمع دايمًا die.",
      "explanationDe": "Every noun has a gender. Learn the noun with its article.\nPlural is always die.",
      "explanationEn": "Every noun has a gender. Learn the noun with its article.\nPlural is always die.",
      "rules": [
        {
          "id": "course_rule_a1_artikel",
          "title": "der, die, das",
          "titleAr": "der, die, das",
          "titleDe": "der, die, das",
          "titleEn": "der, die, das",
          "summaryAr": "كل اسم له جنس. احفظ الاسم مع أداته.\nالجمع دايمًا die.",
          "summaryDe": "Every noun has a gender. Learn the noun with its article.\nPlural is always die.",
          "summaryEn": "Every noun has a gender. Learn the noun with its article.\nPlural is always die.",
          "table": {
            "headers": [
              "",
              "the",
              "a"
            ],
            "rows": [
              [
                "m.",
                "der Tisch",
                "ein Tisch"
              ],
              [
                "f.",
                "die Lampe",
                "eine Lampe"
              ],
              [
                "n.",
                "das Buch",
                "ein Buch"
              ],
              [
                "pl.",
                "die Bücher",
                "–"
              ]
            ]
          }
        }
      ],
      "examples": [
        {
          "id": "course_gcard_a1_artikel_ex1",
          "german": "Der Tisch ist groß.",
          "arabic": "الترابيزة كبيرة.",
          "english": "The table is big."
        },
        {
          "id": "course_gcard_a1_artikel_ex2",
          "german": "Die Lampe ist neu.",
          "arabic": "اللمبة جديدة.",
          "english": "The lamp is new."
        },
        {
          "id": "course_gcard_a1_artikel_ex3",
          "german": "Das Buch ist gut.",
          "arabic": "الكتاب كويس.",
          "english": "The book is good."
        }
      ],
      "exercises": [
        {
          "id": "course_gcard_a1_artikel_q1",
          "type": "fill_blank",
          "prompt": "der, die, das",
          "question": "___ Buch ist gut.",
          "sentenceWithBlank": "___ Buch ist gut.",
          "options": [
            "Der",
            "Die",
            "Das"
          ],
          "correctAnswer": "Das",
          "ruleRef": "course_rule_a1_artikel",
          "source": "original"
        }
      ],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_gcard_a1_wort2",
    "title": "Wortstellung: Verb auf Position 2 (ترتيب الجملة: الفعل في المكان التاني)",
    "titleTranslations": {
      "ar": "ترتيب الجملة: الفعل في المكان التاني",
      "de": "Wortstellung: Verb auf Position 2",
      "en": "Word order: verb in position 2"
    },
    "description": "في الجملة الخبرية الفعل في المكان التاني.\nلو بدأت بالوقت، الفاعل بييجي بعد الفعل.",
    "descriptionTranslations": {
      "ar": "في الجملة الخبرية الفعل في المكان التاني.\nلو بدأت بالوقت، الفاعل بييجي بعد الفعل.",
      "de": "In a statement the verb is the 2nd element.\nIf you start with time, the subject comes after the verb.",
      "en": "In a statement the verb is the 2nd element.\nIf you start with time, the subject comes after the verb."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Grammatik",
    "topicTranslations": {
      "ar": "القواعد",
      "de": "Grammatik",
      "en": "Grammar"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "grammar",
    "contentOrigin": "builtin",
    "items": [],
    "grammarContent": {
      "lessonTitle": "Wortstellung: Verb auf Position 2",
      "lessonTitleAr": "ترتيب الجملة: الفعل في المكان التاني",
      "lessonTitleDe": "Wortstellung: Verb auf Position 2",
      "lessonTitleEn": "Word order: verb in position 2",
      "grammarTopic": "Wortstellung: Verb auf Position 2",
      "grammarTopicAr": "ترتيب الجملة: الفعل في المكان التاني",
      "grammarTopicDe": "Wortstellung: Verb auf Position 2",
      "grammarTopicEn": "Word order: verb in position 2",
      "explanationAr": "في الجملة الخبرية الفعل في المكان التاني.\nلو بدأت بالوقت، الفاعل بييجي بعد الفعل.",
      "explanationDe": "In a statement the verb is the 2nd element.\nIf you start with time, the subject comes after the verb.",
      "explanationEn": "In a statement the verb is the 2nd element.\nIf you start with time, the subject comes after the verb.",
      "rules": [
        {
          "id": "course_rule_a1_wort2",
          "title": "ترتيب الجملة: الفعل في المكان التاني",
          "titleAr": "ترتيب الجملة: الفعل في المكان التاني",
          "titleDe": "Wortstellung: Verb auf Position 2",
          "titleEn": "Word order: verb in position 2",
          "summaryAr": "في الجملة الخبرية الفعل في المكان التاني.\nلو بدأت بالوقت، الفاعل بييجي بعد الفعل.",
          "summaryDe": "In a statement the verb is the 2nd element.\nIf you start with time, the subject comes after the verb.",
          "summaryEn": "In a statement the verb is the 2nd element.\nIf you start with time, the subject comes after the verb.",
          "table": {
            "headers": [
              "1",
              "2 (verb)",
              "3"
            ],
            "rows": [
              [
                "Ich",
                "lerne",
                "heute Deutsch."
              ],
              [
                "Heute",
                "lerne",
                "ich Deutsch."
              ]
            ]
          }
        }
      ],
      "examples": [
        {
          "id": "course_gcard_a1_wort2_ex1",
          "german": "Ich trinke Kaffee.",
          "arabic": "أنا بشرب قهوة.",
          "english": "I drink coffee."
        },
        {
          "id": "course_gcard_a1_wort2_ex2",
          "german": "Heute gehe ich nach Hause.",
          "arabic": "النهارده هروح البيت.",
          "english": "Today I go home."
        },
        {
          "id": "course_gcard_a1_wort2_ex3",
          "german": "Am Montag arbeite ich.",
          "arabic": "يوم الاتنين بشتغل.",
          "english": "On Monday I work."
        }
      ],
      "exercises": [
        {
          "id": "course_gcard_a1_wort2_q1",
          "type": "fill_blank",
          "prompt": "ترتيب الجملة: الفعل في المكان التاني",
          "question": "Morgen ___ ich Deutsch.",
          "sentenceWithBlank": "Morgen ___ ich Deutsch.",
          "options": [
            "lerne",
            "ich lerne",
            "lernen"
          ],
          "correctAnswer": "lerne",
          "ruleRef": "course_rule_a1_wort2",
          "source": "original"
        }
      ],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_gcard_a1_frage",
    "title": "Fragen (الأسئلة)",
    "titleTranslations": {
      "ar": "الأسئلة",
      "de": "Fragen",
      "en": "Questions"
    },
    "description": "سؤال نعم/لا: الفعل الأول.\nسؤال بأداة استفهام: الأداة وبعدها الفعل.",
    "descriptionTranslations": {
      "ar": "سؤال نعم/لا: الفعل الأول.\nسؤال بأداة استفهام: الأداة وبعدها الفعل.",
      "de": "Yes/no question: verb first.\nW-question: question word, then the verb.",
      "en": "Yes/no question: verb first.\nW-question: question word, then the verb."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Grammatik",
    "topicTranslations": {
      "ar": "القواعد",
      "de": "Grammatik",
      "en": "Grammar"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "grammar",
    "contentOrigin": "builtin",
    "items": [],
    "grammarContent": {
      "lessonTitle": "Fragen",
      "lessonTitleAr": "الأسئلة",
      "lessonTitleDe": "Fragen",
      "lessonTitleEn": "Questions",
      "grammarTopic": "Fragen",
      "grammarTopicAr": "الأسئلة",
      "grammarTopicDe": "Fragen",
      "grammarTopicEn": "Questions",
      "explanationAr": "سؤال نعم/لا: الفعل الأول.\nسؤال بأداة استفهام: الأداة وبعدها الفعل.",
      "explanationDe": "Yes/no question: verb first.\nW-question: question word, then the verb.",
      "explanationEn": "Yes/no question: verb first.\nW-question: question word, then the verb.",
      "rules": [
        {
          "id": "course_rule_a1_frage",
          "title": "الأسئلة",
          "titleAr": "الأسئلة",
          "titleDe": "Fragen",
          "titleEn": "Questions",
          "summaryAr": "سؤال نعم/لا: الفعل الأول.\nسؤال بأداة استفهام: الأداة وبعدها الفعل.",
          "summaryDe": "Yes/no question: verb first.\nW-question: question word, then the verb.",
          "summaryEn": "Yes/no question: verb first.\nW-question: question word, then the verb.",
          "table": {
            "headers": [
              "Q-word",
              "meaning"
            ],
            "rows": [
              [
                "wer",
                "who"
              ],
              [
                "was",
                "what"
              ],
              [
                "wo",
                "where"
              ],
              [
                "woher",
                "from where"
              ],
              [
                "wie",
                "how"
              ],
              [
                "wann",
                "when"
              ]
            ]
          }
        }
      ],
      "examples": [
        {
          "id": "course_gcard_a1_frage_ex1",
          "german": "Kommst du aus Ägypten?",
          "arabic": "إنت من مصر؟",
          "english": "Are you from Egypt?"
        },
        {
          "id": "course_gcard_a1_frage_ex2",
          "german": "Wo wohnst du?",
          "arabic": "إنت ساكن فين؟",
          "english": "Where do you live?"
        },
        {
          "id": "course_gcard_a1_frage_ex3",
          "german": "Wie heißt du?",
          "arabic": "اسمك إيه؟",
          "english": "What is your name?"
        }
      ],
      "exercises": [
        {
          "id": "course_gcard_a1_frage_q1",
          "type": "fill_blank",
          "prompt": "الأسئلة",
          "question": "___ wohnst du?  (where)",
          "sentenceWithBlank": "___ wohnst du?  (where)",
          "options": [
            "Wo",
            "Wer",
            "Wann"
          ],
          "correctAnswer": "Wo",
          "ruleRef": "course_rule_a1_frage",
          "source": "original"
        }
      ],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_gcard_a1_nicht",
    "title": "nicht und kein (nicht و kein)",
    "titleTranslations": {
      "ar": "nicht و kein",
      "de": "nicht und kein",
      "en": "nicht and kein"
    },
    "description": "kein بينفي الاسم (اللي معاه ein أو من غير أداة).\nnicht بينفي الفعل والصفة وباقي الجملة.",
    "descriptionTranslations": {
      "ar": "kein بينفي الاسم (اللي معاه ein أو من غير أداة).\nnicht بينفي الفعل والصفة وباقي الجملة.",
      "de": "kein negates a noun (a/no article).\nnicht negates verbs, adjectives and the rest.",
      "en": "kein negates a noun (a/no article).\nnicht negates verbs, adjectives and the rest."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Grammatik",
    "topicTranslations": {
      "ar": "القواعد",
      "de": "Grammatik",
      "en": "Grammar"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "grammar",
    "contentOrigin": "builtin",
    "items": [],
    "grammarContent": {
      "lessonTitle": "nicht und kein",
      "lessonTitleAr": "nicht و kein",
      "lessonTitleDe": "nicht und kein",
      "lessonTitleEn": "nicht and kein",
      "grammarTopic": "nicht und kein",
      "grammarTopicAr": "nicht و kein",
      "grammarTopicDe": "nicht und kein",
      "grammarTopicEn": "nicht and kein",
      "explanationAr": "kein بينفي الاسم (اللي معاه ein أو من غير أداة).\nnicht بينفي الفعل والصفة وباقي الجملة.",
      "explanationDe": "kein negates a noun (a/no article).\nnicht negates verbs, adjectives and the rest.",
      "explanationEn": "kein negates a noun (a/no article).\nnicht negates verbs, adjectives and the rest.",
      "rules": [
        {
          "id": "course_rule_a1_nicht",
          "title": "nicht و kein",
          "titleAr": "nicht و kein",
          "titleDe": "nicht und kein",
          "titleEn": "nicht and kein",
          "summaryAr": "kein بينفي الاسم (اللي معاه ein أو من غير أداة).\nnicht بينفي الفعل والصفة وباقي الجملة.",
          "summaryDe": "kein negates a noun (a/no article).\nnicht negates verbs, adjectives and the rest.",
          "summaryEn": "kein negates a noun (a/no article).\nnicht negates verbs, adjectives and the rest.",
          "table": {
            "headers": [
              "",
              "example"
            ],
            "rows": [
              [
                "kein",
                "Ich habe kein Auto."
              ],
              [
                "nicht",
                "Ich komme nicht."
              ],
              [
                "nicht",
                "Das ist nicht gut."
              ]
            ]
          }
        }
      ],
      "examples": [
        {
          "id": "course_gcard_a1_nicht_ex1",
          "german": "Ich habe keine Zeit.",
          "arabic": "معنديش وقت.",
          "english": "I have no time."
        },
        {
          "id": "course_gcard_a1_nicht_ex2",
          "german": "Er kommt nicht.",
          "arabic": "هو مش جاي.",
          "english": "He is not coming."
        },
        {
          "id": "course_gcard_a1_nicht_ex3",
          "german": "Das ist nicht teuer.",
          "arabic": "ده مش غالي.",
          "english": "That is not expensive."
        }
      ],
      "exercises": [
        {
          "id": "course_gcard_a1_nicht_q1",
          "type": "fill_blank",
          "prompt": "nicht و kein",
          "question": "Ich habe ___ Hunger.",
          "sentenceWithBlank": "Ich habe ___ Hunger.",
          "options": [
            "nicht",
            "kein",
            "keinen"
          ],
          "correctAnswer": "kein",
          "ruleRef": "course_rule_a1_nicht",
          "source": "original"
        }
      ],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_gcard_a1_akk",
    "title": "Akkusativ (المفعول به (Akkusativ))",
    "titleTranslations": {
      "ar": "المفعول به (Akkusativ)",
      "de": "Akkusativ",
      "en": "Accusative (the object)"
    },
    "description": "المفعول به بيتحط في الـ Akkusativ.\nالمذكر بس هو اللي بيتغير: der → den, ein → einen.",
    "descriptionTranslations": {
      "ar": "المفعول به بيتحط في الـ Akkusativ.\nالمذكر بس هو اللي بيتغير: der → den, ein → einen.",
      "de": "The object takes the accusative.\nOnly masculine changes: der → den, ein → einen.",
      "en": "The object takes the accusative.\nOnly masculine changes: der → den, ein → einen."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Grammatik",
    "topicTranslations": {
      "ar": "القواعد",
      "de": "Grammatik",
      "en": "Grammar"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "grammar",
    "contentOrigin": "builtin",
    "items": [],
    "grammarContent": {
      "lessonTitle": "Akkusativ",
      "lessonTitleAr": "المفعول به (Akkusativ)",
      "lessonTitleDe": "Akkusativ",
      "lessonTitleEn": "Accusative (the object)",
      "grammarTopic": "Akkusativ",
      "grammarTopicAr": "المفعول به (Akkusativ)",
      "grammarTopicDe": "Akkusativ",
      "grammarTopicEn": "Accusative (the object)",
      "explanationAr": "المفعول به بيتحط في الـ Akkusativ.\nالمذكر بس هو اللي بيتغير: der → den, ein → einen.",
      "explanationDe": "The object takes the accusative.\nOnly masculine changes: der → den, ein → einen.",
      "explanationEn": "The object takes the accusative.\nOnly masculine changes: der → den, ein → einen.",
      "rules": [
        {
          "id": "course_rule_a1_akk",
          "title": "المفعول به (Akkusativ)",
          "titleAr": "المفعول به (Akkusativ)",
          "titleDe": "Akkusativ",
          "titleEn": "Accusative (the object)",
          "summaryAr": "المفعول به بيتحط في الـ Akkusativ.\nالمذكر بس هو اللي بيتغير: der → den, ein → einen.",
          "summaryDe": "The object takes the accusative.\nOnly masculine changes: der → den, ein → einen.",
          "summaryEn": "The object takes the accusative.\nOnly masculine changes: der → den, ein → einen.",
          "table": {
            "headers": [
              "",
              "Nominativ",
              "Akkusativ"
            ],
            "rows": [
              [
                "m.",
                "der / ein",
                "den / einen"
              ],
              [
                "f.",
                "die / eine",
                "die / eine"
              ],
              [
                "n.",
                "das / ein",
                "das / ein"
              ],
              [
                "pl.",
                "die",
                "die"
              ]
            ]
          }
        }
      ],
      "examples": [
        {
          "id": "course_gcard_a1_akk_ex1",
          "german": "Ich kaufe den Apfel.",
          "arabic": "أنا بشتري التفاحة.",
          "english": "I buy the apple."
        },
        {
          "id": "course_gcard_a1_akk_ex2",
          "german": "Ich sehe einen Hund.",
          "arabic": "أنا شايف كلب.",
          "english": "I see a dog."
        },
        {
          "id": "course_gcard_a1_akk_ex3",
          "german": "Sie liest ein Buch.",
          "arabic": "هي بتقرأ كتاب.",
          "english": "She reads a book."
        }
      ],
      "exercises": [
        {
          "id": "course_gcard_a1_akk_q1",
          "type": "fill_blank",
          "prompt": "المفعول به (Akkusativ)",
          "question": "Ich habe ___ Bruder.",
          "sentenceWithBlank": "Ich habe ___ Bruder.",
          "options": [
            "ein",
            "einen",
            "eine"
          ],
          "correctAnswer": "einen",
          "ruleRef": "course_rule_a1_akk",
          "source": "original"
        }
      ],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_gcard_a1_moechte",
    "title": "möchte (möchte (عايز / نفسي))",
    "titleTranslations": {
      "ar": "möchte (عايز / نفسي)",
      "de": "möchte",
      "en": "möchte (would like)"
    },
    "description": "möchte + الفعل التاني في آخر الجملة بصيغة المصدر.\nطريقة مهذبة تطلب بيها حاجة.",
    "descriptionTranslations": {
      "ar": "möchte + الفعل التاني في آخر الجملة بصيغة المصدر.\nطريقة مهذبة تطلب بيها حاجة.",
      "de": "möchte + second verb at the end, in the infinitive.\nPolite way to ask for something.",
      "en": "möchte + second verb at the end, in the infinitive.\nPolite way to ask for something."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Grammatik",
    "topicTranslations": {
      "ar": "القواعد",
      "de": "Grammatik",
      "en": "Grammar"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "grammar",
    "contentOrigin": "builtin",
    "items": [],
    "grammarContent": {
      "lessonTitle": "möchte",
      "lessonTitleAr": "möchte (عايز / نفسي)",
      "lessonTitleDe": "möchte",
      "lessonTitleEn": "möchte (would like)",
      "grammarTopic": "möchte",
      "grammarTopicAr": "möchte (عايز / نفسي)",
      "grammarTopicDe": "möchte",
      "grammarTopicEn": "möchte (would like)",
      "explanationAr": "möchte + الفعل التاني في آخر الجملة بصيغة المصدر.\nطريقة مهذبة تطلب بيها حاجة.",
      "explanationDe": "möchte + second verb at the end, in the infinitive.\nPolite way to ask for something.",
      "explanationEn": "möchte + second verb at the end, in the infinitive.\nPolite way to ask for something.",
      "rules": [
        {
          "id": "course_rule_a1_moechte",
          "title": "möchte (عايز / نفسي)",
          "titleAr": "möchte (عايز / نفسي)",
          "titleDe": "möchte",
          "titleEn": "möchte (would like)",
          "summaryAr": "möchte + الفعل التاني في آخر الجملة بصيغة المصدر.\nطريقة مهذبة تطلب بيها حاجة.",
          "summaryDe": "möchte + second verb at the end, in the infinitive.\nPolite way to ask for something.",
          "summaryEn": "möchte + second verb at the end, in the infinitive.\nPolite way to ask for something.",
          "table": {
            "headers": [
              "",
              "möchte"
            ],
            "rows": [
              [
                "ich",
                "möchte"
              ],
              [
                "du",
                "möchtest"
              ],
              [
                "er/sie/es",
                "möchte"
              ],
              [
                "wir",
                "möchten"
              ],
              [
                "ihr",
                "möchtet"
              ],
              [
                "sie/Sie",
                "möchten"
              ]
            ]
          }
        }
      ],
      "examples": [
        {
          "id": "course_gcard_a1_moechte_ex1",
          "german": "Ich möchte einen Tee.",
          "arabic": "عايز شاي لو سمحت.",
          "english": "I would like a tea."
        },
        {
          "id": "course_gcard_a1_moechte_ex2",
          "german": "Wir möchten zahlen.",
          "arabic": "عايزين نحاسب.",
          "english": "We would like to pay."
        },
        {
          "id": "course_gcard_a1_moechte_ex3",
          "german": "Möchtest du Wasser trinken?",
          "arabic": "تحب تشرب مية؟",
          "english": "Would you like to drink water?"
        }
      ],
      "exercises": [
        {
          "id": "course_gcard_a1_moechte_q1",
          "type": "fill_blank",
          "prompt": "möchte (عايز / نفسي)",
          "question": "Ich möchte Deutsch ___.",
          "sentenceWithBlank": "Ich möchte Deutsch ___.",
          "options": [
            "lerne",
            "lernen",
            "lernt"
          ],
          "correctAnswer": "lernen",
          "ruleRef": "course_rule_a1_moechte",
          "source": "original"
        }
      ],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_gcard_a1_poss",
    "title": "mein, dein ... (mein, dein ... (الملكية))",
    "titleTranslations": {
      "ar": "mein, dein ... (الملكية)",
      "de": "mein, dein ...",
      "en": "mein, dein ..."
    },
    "description": "mein/dein زي ein: بنزود -e للمؤنث والجمع.\nmein Vater, meine Mutter.",
    "descriptionTranslations": {
      "ar": "mein/dein زي ein: بنزود -e للمؤنث والجمع.\nmein Vater, meine Mutter.",
      "de": "mein/dein are like ein: add -e for feminine and plural.\nmein Vater, meine Mutter.",
      "en": "mein/dein are like ein: add -e for feminine and plural.\nmein Vater, meine Mutter."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Grammatik",
    "topicTranslations": {
      "ar": "القواعد",
      "de": "Grammatik",
      "en": "Grammar"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "grammar",
    "contentOrigin": "builtin",
    "items": [],
    "grammarContent": {
      "lessonTitle": "mein, dein ...",
      "lessonTitleAr": "mein, dein ... (الملكية)",
      "lessonTitleDe": "mein, dein ...",
      "lessonTitleEn": "mein, dein ...",
      "grammarTopic": "mein, dein ...",
      "grammarTopicAr": "mein, dein ... (الملكية)",
      "grammarTopicDe": "mein, dein ...",
      "grammarTopicEn": "mein, dein ...",
      "explanationAr": "mein/dein زي ein: بنزود -e للمؤنث والجمع.\nmein Vater, meine Mutter.",
      "explanationDe": "mein/dein are like ein: add -e for feminine and plural.\nmein Vater, meine Mutter.",
      "explanationEn": "mein/dein are like ein: add -e for feminine and plural.\nmein Vater, meine Mutter.",
      "rules": [
        {
          "id": "course_rule_a1_poss",
          "title": "mein, dein ... (الملكية)",
          "titleAr": "mein, dein ... (الملكية)",
          "titleDe": "mein, dein ...",
          "titleEn": "mein, dein ...",
          "summaryAr": "mein/dein زي ein: بنزود -e للمؤنث والجمع.\nmein Vater, meine Mutter.",
          "summaryDe": "mein/dein are like ein: add -e for feminine and plural.\nmein Vater, meine Mutter.",
          "summaryEn": "mein/dein are like ein: add -e for feminine and plural.\nmein Vater, meine Mutter.",
          "table": {
            "headers": [
              "",
              "m. / n.",
              "f. / pl."
            ],
            "rows": [
              [
                "my",
                "mein",
                "meine"
              ],
              [
                "your",
                "dein",
                "deine"
              ],
              [
                "his",
                "sein",
                "seine"
              ],
              [
                "her",
                "ihr",
                "ihre"
              ]
            ]
          }
        }
      ],
      "examples": [
        {
          "id": "course_gcard_a1_poss_ex1",
          "german": "Das ist mein Vater.",
          "arabic": "ده أبويا.",
          "english": "That is my father."
        },
        {
          "id": "course_gcard_a1_poss_ex2",
          "german": "Das ist meine Mutter.",
          "arabic": "دي أمي.",
          "english": "That is my mother."
        },
        {
          "id": "course_gcard_a1_poss_ex3",
          "german": "Wo sind deine Schlüssel?",
          "arabic": "فين مفاتيحك؟",
          "english": "Where are your keys?"
        }
      ],
      "exercises": [
        {
          "id": "course_gcard_a1_poss_q1",
          "type": "fill_blank",
          "prompt": "mein, dein ... (الملكية)",
          "question": "Das ist ___ Schwester.  (my)",
          "sentenceWithBlank": "Das ist ___ Schwester.  (my)",
          "options": [
            "mein",
            "meine",
            "meinen"
          ],
          "correctAnswer": "meine",
          "ruleRef": "course_rule_a1_poss",
          "source": "original"
        }
      ],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_gcard_a1_plural",
    "title": "Plural (الجمع)",
    "titleTranslations": {
      "ar": "الجمع",
      "de": "Plural",
      "en": "Plural"
    },
    "description": "فيه كذا نهاية للجمع. احفظ كل اسم مع جمعه.\nالأداة دايمًا die.",
    "descriptionTranslations": {
      "ar": "فيه كذا نهاية للجمع. احفظ كل اسم مع جمعه.\nالأداة دايمًا die.",
      "de": "There are several plural endings. Learn each noun with its plural.\nThe article is always die.",
      "en": "There are several plural endings. Learn each noun with its plural.\nThe article is always die."
    },
    "grade": "مبتدئ A1 (Beginner)",
    "level": "A1",
    "topic": "Grammatik",
    "topicTranslations": {
      "ar": "القواعد",
      "de": "Grammatik",
      "en": "Grammar"
    },
    "series": "herr_abdul_rahman",
    "edition": "A1",
    "difficulty": "easy",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "grammar",
    "contentOrigin": "builtin",
    "items": [],
    "grammarContent": {
      "lessonTitle": "Plural",
      "lessonTitleAr": "الجمع",
      "lessonTitleDe": "Plural",
      "lessonTitleEn": "Plural",
      "grammarTopic": "Plural",
      "grammarTopicAr": "الجمع",
      "grammarTopicDe": "Plural",
      "grammarTopicEn": "Plural",
      "explanationAr": "فيه كذا نهاية للجمع. احفظ كل اسم مع جمعه.\nالأداة دايمًا die.",
      "explanationDe": "There are several plural endings. Learn each noun with its plural.\nThe article is always die.",
      "explanationEn": "There are several plural endings. Learn each noun with its plural.\nThe article is always die.",
      "rules": [
        {
          "id": "course_rule_a1_plural",
          "title": "الجمع",
          "titleAr": "الجمع",
          "titleDe": "Plural",
          "titleEn": "Plural",
          "summaryAr": "فيه كذا نهاية للجمع. احفظ كل اسم مع جمعه.\nالأداة دايمًا die.",
          "summaryDe": "There are several plural endings. Learn each noun with its plural.\nThe article is always die.",
          "summaryEn": "There are several plural endings. Learn each noun with its plural.\nThe article is always die.",
          "table": {
            "headers": [
              "singular",
              "plural"
            ],
            "rows": [
              [
                "der Tisch",
                "die Tische"
              ],
              [
                "die Lampe",
                "die Lampen"
              ],
              [
                "das Buch",
                "die Bücher"
              ],
              [
                "der Apfel",
                "die Äpfel"
              ],
              [
                "das Auto",
                "die Autos"
              ]
            ]
          }
        }
      ],
      "examples": [
        {
          "id": "course_gcard_a1_plural_ex1",
          "german": "Ich habe zwei Brüder.",
          "arabic": "عندي أخين.",
          "english": "I have two brothers."
        },
        {
          "id": "course_gcard_a1_plural_ex2",
          "german": "Die Bücher sind neu.",
          "arabic": "الكتب جديدة.",
          "english": "The books are new."
        },
        {
          "id": "course_gcard_a1_plural_ex3",
          "german": "Wir haben drei Autos.",
          "arabic": "عندنا تلات عربيات.",
          "english": "We have three cars."
        }
      ],
      "exercises": [
        {
          "id": "course_gcard_a1_plural_q1",
          "type": "fill_blank",
          "prompt": "الجمع",
          "question": "das Buch → die ___",
          "sentenceWithBlank": "das Buch → die ___",
          "options": [
            "Buchen",
            "Bücher",
            "Buchs"
          ],
          "correctAnswer": "Bücher",
          "ruleRef": "course_rule_a1_plural",
          "source": "original"
        }
      ],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_gcard_a2_perf",
    "title": "Perfekt (الماضي (Perfekt))",
    "titleTranslations": {
      "ar": "الماضي (Perfekt)",
      "de": "Perfekt",
      "en": "Perfekt (past)"
    },
    "description": "haben/sein (مكان 2) + التصريفة التالتة في الآخر.\nمعظم الأفعال مع haben، وأفعال الحركة والتغيير مع sein.",
    "descriptionTranslations": {
      "ar": "haben/sein (مكان 2) + التصريفة التالتة في الآخر.\nمعظم الأفعال مع haben، وأفعال الحركة والتغيير مع sein.",
      "de": "haben/sein (position 2) + participle at the end.\nMost verbs use haben; movement and change use sein.",
      "en": "haben/sein (position 2) + participle at the end.\nMost verbs use haben; movement and change use sein."
    },
    "grade": "أساسي A2 (Elementary)",
    "level": "A2",
    "topic": "Grammatik",
    "topicTranslations": {
      "ar": "القواعد",
      "de": "Grammatik",
      "en": "Grammar"
    },
    "series": "herr_abdul_rahman",
    "edition": "A2",
    "difficulty": "medium",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "grammar",
    "contentOrigin": "builtin",
    "items": [],
    "grammarContent": {
      "lessonTitle": "Perfekt",
      "lessonTitleAr": "الماضي (Perfekt)",
      "lessonTitleDe": "Perfekt",
      "lessonTitleEn": "Perfekt (past)",
      "grammarTopic": "Perfekt",
      "grammarTopicAr": "الماضي (Perfekt)",
      "grammarTopicDe": "Perfekt",
      "grammarTopicEn": "Perfekt (past)",
      "explanationAr": "haben/sein (مكان 2) + التصريفة التالتة في الآخر.\nمعظم الأفعال مع haben، وأفعال الحركة والتغيير مع sein.",
      "explanationDe": "haben/sein (position 2) + participle at the end.\nMost verbs use haben; movement and change use sein.",
      "explanationEn": "haben/sein (position 2) + participle at the end.\nMost verbs use haben; movement and change use sein.",
      "rules": [
        {
          "id": "course_rule_a2_perf",
          "title": "الماضي (Perfekt)",
          "titleAr": "الماضي (Perfekt)",
          "titleDe": "Perfekt",
          "titleEn": "Perfekt (past)",
          "summaryAr": "haben/sein (مكان 2) + التصريفة التالتة في الآخر.\nمعظم الأفعال مع haben، وأفعال الحركة والتغيير مع sein.",
          "summaryDe": "haben/sein (position 2) + participle at the end.\nMost verbs use haben; movement and change use sein.",
          "summaryEn": "haben/sein (position 2) + participle at the end.\nMost verbs use haben; movement and change use sein.",
          "table": {
            "headers": [
              "infinitive",
              "Partizip II"
            ],
            "rows": [
              [
                "machen",
                "gemacht"
              ],
              [
                "lernen",
                "gelernt"
              ],
              [
                "essen",
                "gegessen"
              ],
              [
                "gehen",
                "gegangen"
              ],
              [
                "fahren",
                "gefahren"
              ]
            ]
          }
        }
      ],
      "examples": [
        {
          "id": "course_gcard_a2_perf_ex1",
          "german": "Ich habe Pizza gegessen.",
          "arabic": "أنا أكلت بيتزا.",
          "english": "I ate pizza."
        },
        {
          "id": "course_gcard_a2_perf_ex2",
          "german": "Wir sind nach Hause gegangen.",
          "arabic": "إحنا روحنا البيت.",
          "english": "We went home."
        },
        {
          "id": "course_gcard_a2_perf_ex3",
          "german": "Hast du schon gelernt?",
          "arabic": "إنت ذاكرت قبل كده؟",
          "english": "Have you studied already?"
        }
      ],
      "exercises": [
        {
          "id": "course_gcard_a2_perf_q1",
          "type": "fill_blank",
          "prompt": "الماضي (Perfekt)",
          "question": "Ich ___ ins Kino gegangen.",
          "sentenceWithBlank": "Ich ___ ins Kino gegangen.",
          "options": [
            "habe",
            "bin",
            "war"
          ],
          "correctAnswer": "bin",
          "ruleRef": "course_rule_a2_perf",
          "source": "original"
        }
      ],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_gcard_a2_praet",
    "title": "Präteritum: war, hatte (Präteritum: war, hatte)",
    "titleTranslations": {
      "ar": "Präteritum: war, hatte",
      "de": "Präteritum: war, hatte",
      "en": "Präteritum: war, hatte"
    },
    "description": "مع sein و haben بنستخدم الماضي البسيط في الغالب.\nقصير ومنتشر جدًا.",
    "descriptionTranslations": {
      "ar": "مع sein و haben بنستخدم الماضي البسيط في الغالب.\nقصير ومنتشر جدًا.",
      "de": "For sein and haben we usually use the simple past.\nIt is short and very common.",
      "en": "For sein and haben we usually use the simple past.\nIt is short and very common."
    },
    "grade": "أساسي A2 (Elementary)",
    "level": "A2",
    "topic": "Grammatik",
    "topicTranslations": {
      "ar": "القواعد",
      "de": "Grammatik",
      "en": "Grammar"
    },
    "series": "herr_abdul_rahman",
    "edition": "A2",
    "difficulty": "medium",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "grammar",
    "contentOrigin": "builtin",
    "items": [],
    "grammarContent": {
      "lessonTitle": "Präteritum: war, hatte",
      "lessonTitleAr": "Präteritum: war, hatte",
      "lessonTitleDe": "Präteritum: war, hatte",
      "lessonTitleEn": "Präteritum: war, hatte",
      "grammarTopic": "Präteritum: war, hatte",
      "grammarTopicAr": "Präteritum: war, hatte",
      "grammarTopicDe": "Präteritum: war, hatte",
      "grammarTopicEn": "Präteritum: war, hatte",
      "explanationAr": "مع sein و haben بنستخدم الماضي البسيط في الغالب.\nقصير ومنتشر جدًا.",
      "explanationDe": "For sein and haben we usually use the simple past.\nIt is short and very common.",
      "explanationEn": "For sein and haben we usually use the simple past.\nIt is short and very common.",
      "rules": [
        {
          "id": "course_rule_a2_praet",
          "title": "Präteritum: war, hatte",
          "titleAr": "Präteritum: war, hatte",
          "titleDe": "Präteritum: war, hatte",
          "titleEn": "Präteritum: war, hatte",
          "summaryAr": "مع sein و haben بنستخدم الماضي البسيط في الغالب.\nقصير ومنتشر جدًا.",
          "summaryDe": "For sein and haben we usually use the simple past.\nIt is short and very common.",
          "summaryEn": "For sein and haben we usually use the simple past.\nIt is short and very common.",
          "table": {
            "headers": [
              "",
              "sein",
              "haben"
            ],
            "rows": [
              [
                "ich",
                "war",
                "hatte"
              ],
              [
                "du",
                "warst",
                "hattest"
              ],
              [
                "er/sie/es",
                "war",
                "hatte"
              ],
              [
                "wir",
                "waren",
                "hatten"
              ]
            ]
          }
        }
      ],
      "examples": [
        {
          "id": "course_gcard_a2_praet_ex1",
          "german": "Gestern war ich müde.",
          "arabic": "إمبارح كنت تعبان.",
          "english": "Yesterday I was tired."
        },
        {
          "id": "course_gcard_a2_praet_ex2",
          "german": "Wir hatten keine Zeit.",
          "arabic": "ماكانش عندنا وقت.",
          "english": "We had no time."
        },
        {
          "id": "course_gcard_a2_praet_ex3",
          "german": "Wo warst du?",
          "arabic": "كنت فين؟",
          "english": "Where were you?"
        }
      ],
      "exercises": [
        {
          "id": "course_gcard_a2_praet_q1",
          "type": "fill_blank",
          "prompt": "Präteritum: war, hatte",
          "question": "Gestern ___ ich krank.",
          "sentenceWithBlank": "Gestern ___ ich krank.",
          "options": [
            "bin",
            "war",
            "hatte"
          ],
          "correctAnswer": "war",
          "ruleRef": "course_rule_a2_praet",
          "source": "original"
        }
      ],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_gcard_a2_modal",
    "title": "Modalverben (الأفعال المساعدة (Modalverben))",
    "titleTranslations": {
      "ar": "الأفعال المساعدة (Modalverben)",
      "de": "Modalverben",
      "en": "Modal verbs"
    },
    "description": "الفعل المساعد في المكان التاني، والفعل الأساسي في الآخر (مصدر).\nkönnen, müssen, wollen, dürfen, sollen.",
    "descriptionTranslations": {
      "ar": "الفعل المساعد في المكان التاني، والفعل الأساسي في الآخر (مصدر).\nkönnen, müssen, wollen, dürfen, sollen.",
      "de": "Modal verb in position 2, main verb at the end (infinitive).\nkönnen, müssen, wollen, dürfen, sollen.",
      "en": "Modal verb in position 2, main verb at the end (infinitive).\nkönnen, müssen, wollen, dürfen, sollen."
    },
    "grade": "أساسي A2 (Elementary)",
    "level": "A2",
    "topic": "Grammatik",
    "topicTranslations": {
      "ar": "القواعد",
      "de": "Grammatik",
      "en": "Grammar"
    },
    "series": "herr_abdul_rahman",
    "edition": "A2",
    "difficulty": "medium",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "grammar",
    "contentOrigin": "builtin",
    "items": [],
    "grammarContent": {
      "lessonTitle": "Modalverben",
      "lessonTitleAr": "الأفعال المساعدة (Modalverben)",
      "lessonTitleDe": "Modalverben",
      "lessonTitleEn": "Modal verbs",
      "grammarTopic": "Modalverben",
      "grammarTopicAr": "الأفعال المساعدة (Modalverben)",
      "grammarTopicDe": "Modalverben",
      "grammarTopicEn": "Modal verbs",
      "explanationAr": "الفعل المساعد في المكان التاني، والفعل الأساسي في الآخر (مصدر).\nkönnen, müssen, wollen, dürfen, sollen.",
      "explanationDe": "Modal verb in position 2, main verb at the end (infinitive).\nkönnen, müssen, wollen, dürfen, sollen.",
      "explanationEn": "Modal verb in position 2, main verb at the end (infinitive).\nkönnen, müssen, wollen, dürfen, sollen.",
      "rules": [
        {
          "id": "course_rule_a2_modal",
          "title": "الأفعال المساعدة (Modalverben)",
          "titleAr": "الأفعال المساعدة (Modalverben)",
          "titleDe": "Modalverben",
          "titleEn": "Modal verbs",
          "summaryAr": "الفعل المساعد في المكان التاني، والفعل الأساسي في الآخر (مصدر).\nkönnen, müssen, wollen, dürfen, sollen.",
          "summaryDe": "Modal verb in position 2, main verb at the end (infinitive).\nkönnen, müssen, wollen, dürfen, sollen.",
          "summaryEn": "Modal verb in position 2, main verb at the end (infinitive).\nkönnen, müssen, wollen, dürfen, sollen.",
          "table": {
            "headers": [
              "",
              "können",
              "müssen",
              "wollen"
            ],
            "rows": [
              [
                "ich",
                "kann",
                "muss",
                "will"
              ],
              [
                "du",
                "kannst",
                "musst",
                "willst"
              ],
              [
                "er/sie/es",
                "kann",
                "muss",
                "will"
              ],
              [
                "wir",
                "können",
                "müssen",
                "wollen"
              ]
            ]
          }
        }
      ],
      "examples": [
        {
          "id": "course_gcard_a2_modal_ex1",
          "german": "Ich kann gut schwimmen.",
          "arabic": "أنا بعرف أعوم كويس.",
          "english": "I can swim well."
        },
        {
          "id": "course_gcard_a2_modal_ex2",
          "german": "Du musst früh aufstehen.",
          "arabic": "لازم تصحى بدري.",
          "english": "You have to get up early."
        },
        {
          "id": "course_gcard_a2_modal_ex3",
          "german": "Wir wollen ins Kino gehen.",
          "arabic": "عايزين نروح السينما.",
          "english": "We want to go to the cinema."
        }
      ],
      "exercises": [
        {
          "id": "course_gcard_a2_modal_q1",
          "type": "fill_blank",
          "prompt": "الأفعال المساعدة (Modalverben)",
          "question": "Er ___ heute arbeiten.  (müssen)",
          "sentenceWithBlank": "Er ___ heute arbeiten.  (müssen)",
          "options": [
            "muss",
            "musst",
            "müssen"
          ],
          "correctAnswer": "muss",
          "ruleRef": "course_rule_a2_modal",
          "source": "original"
        }
      ],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_gcard_a2_dativ",
    "title": "Dativ (Dativ (لمين؟))",
    "titleTranslations": {
      "ar": "Dativ (لمين؟)",
      "de": "Dativ",
      "en": "Dativ (to whom?)"
    },
    "description": "الـ Dativ بيجاوب \"لمين؟\" وبييجي بعد mit, bei, nach, zu, von, aus.\nمذكر/محايد dem، مؤنث der، جمع den (+n).",
    "descriptionTranslations": {
      "ar": "الـ Dativ بيجاوب \"لمين؟\" وبييجي بعد mit, bei, nach, zu, von, aus.\nمذكر/محايد dem، مؤنث der، جمع den (+n).",
      "de": "Dativ answers \"to whom?\" and follows mit, bei, nach, zu, von, aus.\nm./n. dem, f. der, plural den (+n).",
      "en": "Dativ answers \"to whom?\" and follows mit, bei, nach, zu, von, aus.\nm./n. dem, f. der, plural den (+n)."
    },
    "grade": "أساسي A2 (Elementary)",
    "level": "A2",
    "topic": "Grammatik",
    "topicTranslations": {
      "ar": "القواعد",
      "de": "Grammatik",
      "en": "Grammar"
    },
    "series": "herr_abdul_rahman",
    "edition": "A2",
    "difficulty": "medium",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "grammar",
    "contentOrigin": "builtin",
    "items": [],
    "grammarContent": {
      "lessonTitle": "Dativ",
      "lessonTitleAr": "Dativ (لمين؟)",
      "lessonTitleDe": "Dativ",
      "lessonTitleEn": "Dativ (to whom?)",
      "grammarTopic": "Dativ",
      "grammarTopicAr": "Dativ (لمين؟)",
      "grammarTopicDe": "Dativ",
      "grammarTopicEn": "Dativ (to whom?)",
      "explanationAr": "الـ Dativ بيجاوب \"لمين؟\" وبييجي بعد mit, bei, nach, zu, von, aus.\nمذكر/محايد dem، مؤنث der، جمع den (+n).",
      "explanationDe": "Dativ answers \"to whom?\" and follows mit, bei, nach, zu, von, aus.\nm./n. dem, f. der, plural den (+n).",
      "explanationEn": "Dativ answers \"to whom?\" and follows mit, bei, nach, zu, von, aus.\nm./n. dem, f. der, plural den (+n).",
      "rules": [
        {
          "id": "course_rule_a2_dativ",
          "title": "Dativ (لمين؟)",
          "titleAr": "Dativ (لمين؟)",
          "titleDe": "Dativ",
          "titleEn": "Dativ (to whom?)",
          "summaryAr": "الـ Dativ بيجاوب \"لمين؟\" وبييجي بعد mit, bei, nach, zu, von, aus.\nمذكر/محايد dem، مؤنث der، جمع den (+n).",
          "summaryDe": "Dativ answers \"to whom?\" and follows mit, bei, nach, zu, von, aus.\nm./n. dem, f. der, plural den (+n).",
          "summaryEn": "Dativ answers \"to whom?\" and follows mit, bei, nach, zu, von, aus.\nm./n. dem, f. der, plural den (+n).",
          "table": {
            "headers": [
              "",
              "Nominativ",
              "Dativ"
            ],
            "rows": [
              [
                "m.",
                "der",
                "dem"
              ],
              [
                "f.",
                "die",
                "der"
              ],
              [
                "n.",
                "das",
                "dem"
              ],
              [
                "pl.",
                "die",
                "den (+n)"
              ]
            ]
          }
        }
      ],
      "examples": [
        {
          "id": "course_gcard_a2_dativ_ex1",
          "german": "Ich fahre mit dem Bus.",
          "arabic": "أنا رايح بالأتوبيس.",
          "english": "I go by bus."
        },
        {
          "id": "course_gcard_a2_dativ_ex2",
          "german": "Ich helfe der Frau.",
          "arabic": "أنا بساعد السيدة.",
          "english": "I help the woman."
        },
        {
          "id": "course_gcard_a2_dativ_ex3",
          "german": "Er kommt aus der Schule.",
          "arabic": "هو جاي من المدرسة.",
          "english": "He comes from school."
        }
      ],
      "exercises": [
        {
          "id": "course_gcard_a2_dativ_q1",
          "type": "fill_blank",
          "prompt": "Dativ (لمين؟)",
          "question": "Ich gehe mit ___ Freund.",
          "sentenceWithBlank": "Ich gehe mit ___ Freund.",
          "options": [
            "dem",
            "den",
            "der"
          ],
          "correctAnswer": "dem",
          "ruleRef": "course_rule_a2_dativ",
          "source": "original"
        }
      ],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_gcard_a2_wechsel",
    "title": "Wechselpräpositionen (in, auf, an: فين ولا لفين؟)",
    "titleTranslations": {
      "ar": "in, auf, an: فين ولا لفين؟",
      "de": "Wechselpräpositionen",
      "en": "in, auf, an: where or where to?"
    },
    "description": "فين؟ (مكان ثابت) = Dativ. لفين؟ (حركة) = Akkusativ.\nIch bin in der Küche. Ich gehe in die Küche.",
    "descriptionTranslations": {
      "ar": "فين؟ (مكان ثابت) = Dativ. لفين؟ (حركة) = Akkusativ.\nIch bin in der Küche. Ich gehe in die Küche.",
      "de": "Where? (position) = Dativ. Where to? (movement) = Akkusativ.\nIch bin in der Küche. Ich gehe in die Küche.",
      "en": "Where? (position) = Dativ. Where to? (movement) = Akkusativ.\nIch bin in der Küche. Ich gehe in die Küche."
    },
    "grade": "أساسي A2 (Elementary)",
    "level": "A2",
    "topic": "Grammatik",
    "topicTranslations": {
      "ar": "القواعد",
      "de": "Grammatik",
      "en": "Grammar"
    },
    "series": "herr_abdul_rahman",
    "edition": "A2",
    "difficulty": "medium",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "grammar",
    "contentOrigin": "builtin",
    "items": [],
    "grammarContent": {
      "lessonTitle": "Wechselpräpositionen",
      "lessonTitleAr": "in, auf, an: فين ولا لفين؟",
      "lessonTitleDe": "Wechselpräpositionen",
      "lessonTitleEn": "in, auf, an: where or where to?",
      "grammarTopic": "Wechselpräpositionen",
      "grammarTopicAr": "in, auf, an: فين ولا لفين؟",
      "grammarTopicDe": "Wechselpräpositionen",
      "grammarTopicEn": "in, auf, an: where or where to?",
      "explanationAr": "فين؟ (مكان ثابت) = Dativ. لفين؟ (حركة) = Akkusativ.\nIch bin in der Küche. Ich gehe in die Küche.",
      "explanationDe": "Where? (position) = Dativ. Where to? (movement) = Akkusativ.\nIch bin in der Küche. Ich gehe in die Küche.",
      "explanationEn": "Where? (position) = Dativ. Where to? (movement) = Akkusativ.\nIch bin in der Küche. Ich gehe in die Küche.",
      "rules": [
        {
          "id": "course_rule_a2_wechsel",
          "title": "in, auf, an: فين ولا لفين؟",
          "titleAr": "in, auf, an: فين ولا لفين؟",
          "titleDe": "Wechselpräpositionen",
          "titleEn": "in, auf, an: where or where to?",
          "summaryAr": "فين؟ (مكان ثابت) = Dativ. لفين؟ (حركة) = Akkusativ.\nIch bin in der Küche. Ich gehe in die Küche.",
          "summaryDe": "Where? (position) = Dativ. Where to? (movement) = Akkusativ.\nIch bin in der Küche. Ich gehe in die Küche.",
          "summaryEn": "Where? (position) = Dativ. Where to? (movement) = Akkusativ.\nIch bin in der Küche. Ich gehe in die Küche.",
          "table": {
            "headers": [
              "question",
              "case",
              "example"
            ],
            "rows": [
              [
                "Wo?",
                "Dativ",
                "im Park"
              ],
              [
                "Wohin?",
                "Akkusativ",
                "in den Park"
              ]
            ]
          }
        }
      ],
      "examples": [
        {
          "id": "course_gcard_a2_wechsel_ex1",
          "german": "Ich bin im Park.",
          "arabic": "أنا في الحديقة.",
          "english": "I am in the park."
        },
        {
          "id": "course_gcard_a2_wechsel_ex2",
          "german": "Ich gehe in den Park.",
          "arabic": "أنا رايح الحديقة.",
          "english": "I go into the park."
        },
        {
          "id": "course_gcard_a2_wechsel_ex3",
          "german": "Das Buch liegt auf dem Tisch.",
          "arabic": "الكتاب على الترابيزة.",
          "english": "The book is on the table."
        }
      ],
      "exercises": [
        {
          "id": "course_gcard_a2_wechsel_q1",
          "type": "fill_blank",
          "prompt": "in, auf, an: فين ولا لفين؟",
          "question": "Wir gehen in ___ Kino.",
          "sentenceWithBlank": "Wir gehen in ___ Kino.",
          "options": [
            "das",
            "dem",
            "der"
          ],
          "correctAnswer": "das",
          "ruleRef": "course_rule_a2_wechsel",
          "source": "original"
        }
      ],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_gcard_a2_weil",
    "title": "weil und dass (weil و dass)",
    "titleTranslations": {
      "ar": "weil و dass",
      "de": "weil und dass",
      "en": "weil and dass"
    },
    "description": "بعد weil و dass الفعل بيروح آخر الجملة.\nIch bleibe zu Hause, weil ich krank bin.",
    "descriptionTranslations": {
      "ar": "بعد weil و dass الفعل بيروح آخر الجملة.\nIch bleibe zu Hause, weil ich krank bin.",
      "de": "After weil and dass the verb goes to the end.\nIch bleibe zu Hause, weil ich krank bin.",
      "en": "After weil and dass the verb goes to the end.\nIch bleibe zu Hause, weil ich krank bin."
    },
    "grade": "أساسي A2 (Elementary)",
    "level": "A2",
    "topic": "Grammatik",
    "topicTranslations": {
      "ar": "القواعد",
      "de": "Grammatik",
      "en": "Grammar"
    },
    "series": "herr_abdul_rahman",
    "edition": "A2",
    "difficulty": "medium",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "grammar",
    "contentOrigin": "builtin",
    "items": [],
    "grammarContent": {
      "lessonTitle": "weil und dass",
      "lessonTitleAr": "weil و dass",
      "lessonTitleDe": "weil und dass",
      "lessonTitleEn": "weil and dass",
      "grammarTopic": "weil und dass",
      "grammarTopicAr": "weil و dass",
      "grammarTopicDe": "weil und dass",
      "grammarTopicEn": "weil and dass",
      "explanationAr": "بعد weil و dass الفعل بيروح آخر الجملة.\nIch bleibe zu Hause, weil ich krank bin.",
      "explanationDe": "After weil and dass the verb goes to the end.\nIch bleibe zu Hause, weil ich krank bin.",
      "explanationEn": "After weil and dass the verb goes to the end.\nIch bleibe zu Hause, weil ich krank bin.",
      "rules": [
        {
          "id": "course_rule_a2_weil",
          "title": "weil و dass",
          "titleAr": "weil و dass",
          "titleDe": "weil und dass",
          "titleEn": "weil and dass",
          "summaryAr": "بعد weil و dass الفعل بيروح آخر الجملة.\nIch bleibe zu Hause, weil ich krank bin.",
          "summaryDe": "After weil and dass the verb goes to the end.\nIch bleibe zu Hause, weil ich krank bin.",
          "summaryEn": "After weil and dass the verb goes to the end.\nIch bleibe zu Hause, weil ich krank bin.",
          "table": {
            "headers": [
              "main clause",
              "weil-clause"
            ],
            "rows": [
              [
                "Ich lerne Deutsch,",
                "weil ich in Berlin arbeite."
              ],
              [
                "Ich denke,",
                "dass du Recht hast."
              ]
            ]
          }
        }
      ],
      "examples": [
        {
          "id": "course_gcard_a2_weil_ex1",
          "german": "Ich komme nicht, weil ich arbeite.",
          "arabic": "مش جاي عشان بشتغل.",
          "english": "I am not coming because I work."
        },
        {
          "id": "course_gcard_a2_weil_ex2",
          "german": "Ich glaube, dass er krank ist.",
          "arabic": "أعتقد إنه تعبان.",
          "english": "I think that he is ill."
        },
        {
          "id": "course_gcard_a2_weil_ex3",
          "german": "Er lernt, weil er Deutsch mag.",
          "arabic": "بيذاكر عشان بيحب الألماني.",
          "english": "He studies because he likes German."
        }
      ],
      "exercises": [
        {
          "id": "course_gcard_a2_weil_q1",
          "type": "fill_blank",
          "prompt": "weil و dass",
          "question": "Ich bleibe hier, weil ich müde ___.",
          "sentenceWithBlank": "Ich bleibe hier, weil ich müde ___.",
          "options": [
            "bin",
            "ich bin",
            "sein"
          ],
          "correctAnswer": "bin",
          "ruleRef": "course_rule_a2_weil",
          "source": "original"
        }
      ],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_gcard_a2_reflex",
    "title": "Reflexive Verben (الأفعال المنعكسة)",
    "titleTranslations": {
      "ar": "الأفعال المنعكسة",
      "de": "Reflexive Verben",
      "en": "Reflexive verbs"
    },
    "description": "بعض الأفعال بتحتاج mich, dich, sich ...\nich freue mich, du freust dich.",
    "descriptionTranslations": {
      "ar": "بعض الأفعال بتحتاج mich, dich, sich ...\nich freue mich, du freust dich.",
      "de": "Some verbs need mich, dich, sich ...\nich freue mich, du freust dich.",
      "en": "Some verbs need mich, dich, sich ...\nich freue mich, du freust dich."
    },
    "grade": "أساسي A2 (Elementary)",
    "level": "A2",
    "topic": "Grammatik",
    "topicTranslations": {
      "ar": "القواعد",
      "de": "Grammatik",
      "en": "Grammar"
    },
    "series": "herr_abdul_rahman",
    "edition": "A2",
    "difficulty": "medium",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "grammar",
    "contentOrigin": "builtin",
    "items": [],
    "grammarContent": {
      "lessonTitle": "Reflexive Verben",
      "lessonTitleAr": "الأفعال المنعكسة",
      "lessonTitleDe": "Reflexive Verben",
      "lessonTitleEn": "Reflexive verbs",
      "grammarTopic": "Reflexive Verben",
      "grammarTopicAr": "الأفعال المنعكسة",
      "grammarTopicDe": "Reflexive Verben",
      "grammarTopicEn": "Reflexive verbs",
      "explanationAr": "بعض الأفعال بتحتاج mich, dich, sich ...\nich freue mich, du freust dich.",
      "explanationDe": "Some verbs need mich, dich, sich ...\nich freue mich, du freust dich.",
      "explanationEn": "Some verbs need mich, dich, sich ...\nich freue mich, du freust dich.",
      "rules": [
        {
          "id": "course_rule_a2_reflex",
          "title": "الأفعال المنعكسة",
          "titleAr": "الأفعال المنعكسة",
          "titleDe": "Reflexive Verben",
          "titleEn": "Reflexive verbs",
          "summaryAr": "بعض الأفعال بتحتاج mich, dich, sich ...\nich freue mich, du freust dich.",
          "summaryDe": "Some verbs need mich, dich, sich ...\nich freue mich, du freust dich.",
          "summaryEn": "Some verbs need mich, dich, sich ...\nich freue mich, du freust dich.",
          "table": {
            "headers": [
              "",
              "sich freuen"
            ],
            "rows": [
              [
                "ich",
                "freue mich"
              ],
              [
                "du",
                "freust dich"
              ],
              [
                "er/sie/es",
                "freut sich"
              ],
              [
                "wir",
                "freuen uns"
              ]
            ]
          }
        }
      ],
      "examples": [
        {
          "id": "course_gcard_a2_reflex_ex1",
          "german": "Ich freue mich auf das Wochenende.",
          "arabic": "متحمس لنهاية الأسبوع.",
          "english": "I look forward to the weekend."
        },
        {
          "id": "course_gcard_a2_reflex_ex2",
          "german": "Er wäscht sich die Hände.",
          "arabic": "هو بيغسل إيديه.",
          "english": "He washes his hands."
        },
        {
          "id": "course_gcard_a2_reflex_ex3",
          "german": "Wir treffen uns um acht.",
          "arabic": "هنتقابل الساعة تمانية.",
          "english": "We meet at eight."
        }
      ],
      "exercises": [
        {
          "id": "course_gcard_a2_reflex_q1",
          "type": "fill_blank",
          "prompt": "الأفعال المنعكسة",
          "question": "Du freust ___.",
          "sentenceWithBlank": "Du freust ___.",
          "options": [
            "mich",
            "dich",
            "sich"
          ],
          "correctAnswer": "dich",
          "ruleRef": "course_rule_a2_reflex",
          "source": "original"
        }
      ],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  },
  {
    "id": "course_gcard_a2_komp",
    "title": "Steigerung (المقارنة: -er, am -sten)",
    "titleTranslations": {
      "ar": "المقارنة: -er, am -sten",
      "de": "Steigerung",
      "en": "Comparing: -er, am -sten"
    },
    "description": "زوّد -er للمقارنة وam ...-sten للأكثر.\ngroß, größer, am größten. شواذ: gut, besser, am besten.",
    "descriptionTranslations": {
      "ar": "زوّد -er للمقارنة وam ...-sten للأكثر.\ngroß, größer, am größten. شواذ: gut, besser, am besten.",
      "de": "Add -er to compare, am ...-sten for the most.\ngroß, größer, am größten. Special: gut, besser, am besten.",
      "en": "Add -er to compare, am ...-sten for the most.\ngroß, größer, am größten. Special: gut, besser, am besten."
    },
    "grade": "أساسي A2 (Elementary)",
    "level": "A2",
    "topic": "Grammatik",
    "topicTranslations": {
      "ar": "القواعد",
      "de": "Grammatik",
      "en": "Grammar"
    },
    "series": "herr_abdul_rahman",
    "edition": "A2",
    "difficulty": "medium",
    "hasArticles": false,
    "sentenceBuilderSupported": false,
    "setKind": "grammar",
    "contentOrigin": "builtin",
    "items": [],
    "grammarContent": {
      "lessonTitle": "Steigerung",
      "lessonTitleAr": "المقارنة: -er, am -sten",
      "lessonTitleDe": "Steigerung",
      "lessonTitleEn": "Comparing: -er, am -sten",
      "grammarTopic": "Steigerung",
      "grammarTopicAr": "المقارنة: -er, am -sten",
      "grammarTopicDe": "Steigerung",
      "grammarTopicEn": "Comparing: -er, am -sten",
      "explanationAr": "زوّد -er للمقارنة وam ...-sten للأكثر.\ngroß, größer, am größten. شواذ: gut, besser, am besten.",
      "explanationDe": "Add -er to compare, am ...-sten for the most.\ngroß, größer, am größten. Special: gut, besser, am besten.",
      "explanationEn": "Add -er to compare, am ...-sten for the most.\ngroß, größer, am größten. Special: gut, besser, am besten.",
      "rules": [
        {
          "id": "course_rule_a2_komp",
          "title": "المقارنة: -er, am -sten",
          "titleAr": "المقارنة: -er, am -sten",
          "titleDe": "Steigerung",
          "titleEn": "Comparing: -er, am -sten",
          "summaryAr": "زوّد -er للمقارنة وam ...-sten للأكثر.\ngroß, größer, am größten. شواذ: gut, besser, am besten.",
          "summaryDe": "Add -er to compare, am ...-sten for the most.\ngroß, größer, am größten. Special: gut, besser, am besten.",
          "summaryEn": "Add -er to compare, am ...-sten for the most.\ngroß, größer, am größten. Special: gut, besser, am besten.",
          "table": {
            "headers": [
              "",
              "comparative",
              "superlative"
            ],
            "rows": [
              [
                "klein",
                "kleiner",
                "am kleinsten"
              ],
              [
                "groß",
                "größer",
                "am größten"
              ],
              [
                "gut",
                "besser",
                "am besten"
              ],
              [
                "viel",
                "mehr",
                "am meisten"
              ]
            ]
          }
        }
      ],
      "examples": [
        {
          "id": "course_gcard_a2_komp_ex1",
          "german": "Kairo ist größer als Berlin.",
          "arabic": "القاهرة أكبر من برلين.",
          "english": "Cairo is bigger than Berlin."
        },
        {
          "id": "course_gcard_a2_komp_ex2",
          "german": "Mein Bruder ist am ältesten.",
          "arabic": "أخويا هو الأكبر.",
          "english": "My brother is the oldest."
        },
        {
          "id": "course_gcard_a2_komp_ex3",
          "german": "Das Auto ist besser.",
          "arabic": "العربية أحسن.",
          "english": "The car is better."
        }
      ],
      "exercises": [
        {
          "id": "course_gcard_a2_komp_q1",
          "type": "fill_blank",
          "prompt": "المقارنة: -er, am -sten",
          "question": "Tee ist ___ als Kaffee.  (gut)",
          "sentenceWithBlank": "Tee ist ___ als Kaffee.  (gut)",
          "options": [
            "gut",
            "besser",
            "am besten"
          ],
          "correctAnswer": "besser",
          "ruleRef": "course_rule_a2_komp",
          "source": "original"
        }
      ],
      "origin": "builtin"
    },
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": 1796169600000
  }
]
