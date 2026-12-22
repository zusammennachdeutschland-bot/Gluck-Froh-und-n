import { LernstudioSet, LernstudioSetKind, LernstudioItem } from '../types/lernstudio';
import type { HomeworkContentSource } from './homeworkTypes';
import { hasGrammarContent, isGrammarSet, isPureGrammarSet } from './grammarEngine';
import { isVerbGroupSet } from './verbGroupSync';
import { normalizeSearchText } from '../utils/nameUtils';

export type AppLanguage = 'ar' | 'en' | 'de';

export interface LernstudioTranslations {
  // App Bar & Hub
  hubTitle: string;
  hubSubtitle: string;
  createSet: string;
  aiImport: string;
  library: string;
  themePicker: string;
  searchPlaceholder: string;
  allLevels: string;
  allGroups: string;
  noSetsFound: string;
  noSetsDesc: string;

  // Set Cards
  vocabularyCount: string;
  gradeLabel: string;
  levelLabel: string;
  playGame: string;
  teachMode: string;
  viewWords: string;
  wordsModalTitle: string;
  searchWordsPlaceholder: string;
  classroomBoard: string;
  printWorksheet: string;
  editSet: string;
  shareWhatsApp: string;
  duplicateSet: string;
  copyJson: string;
  deleteSet: string;

  // Games Portal
  gamesPortalTitle: string;
  gamesPortalBack: string;
  teamContestsSection: string;
  soloPracticeSection: string;
  teamLabel: string;
  soloLabel: string;
  startBtn: string;
  unavailableBtn: string;
  availableNouns: string;
  noNounsMsg: string;
  classroomQuizTitle: string;
  classroomQuizCategory: string;
  wheelGameTitle: string;
  wheelGameCategory: string;
  raceGameTitle: string;
  raceGameCategory: string;
  teamSentenceTitle: string;
  teamSentenceCategory: string;
  soloSentenceTitle: string;
  soloSentenceCategory: string;
  sortingGameTitle: string;
  sortingGameCategory: string;
  memoryGameTitle: string;
  memoryGameCategory: string;
  comprehensivePracticeTitle: string;
  comprehensivePracticeCategory: string;

  // Sentence Game
  sentenceGameHeader: string;
  targetTranslationLabel: string;
  dragOrTapWords: string;
  undoBtnLabel: string;
  resetBtnLabel: string;
  hintBtnLabel: string;
  nextQuestionBtn: string;
  sentenceVictoryTitle: string;

  // Sorting Game
  sortingGameHeader: string;
  sortingSubTitle: string;
  sortingEmptyWarning: string;

  // Teach Mode & Worksheets
  teachModeTitle: string;
  prevSlide: string;
  nextSlide: string;
  showTranslation: string;
  hideTranslation: string;
  listenAudio: string;
  worksheetModalTitle: string;
  printBtn: string;
  downloadPdf: string;

  // Classroom Board Setup
  boardTitle: string;
  selectGameMode: string;
  modeClassicTitle: string;
  modeClassicDesc: string;
  modeQuizTitle: string;
  modeQuizDesc: string;
  modePartyTitle: string;
  modePartyDesc: string;

  selectGroupHeader: string;
  currentClassBtn: string;
  currentClassActiveNote: string;
  noCurrentClassFound: string;
  filterByDay: string;
  filterByTime: string;
  allDays: string;
  allTimes: string;
  morningTime: string;
  afternoonTime: string;
  eveningTime: string;

  playStyleHeader: string;
  splitGroupTeams: string;
  individualStudents: string;
  customTeams: string;
  teamsCount: string;
  tilesCount: string;
  timerSettingLabel: string;
  noTimer: string;
  launchBoardBtn: string;

  // Classroom Board In-Game
  remainingTiles: string;
  undoBtn: string;
  fullscreen: string;
  minimize: string;
  settingsBtn: string;
  endGameBtn: string;
  currentTurn: string;
  scorePts: string;
  applyPowerupBtn: string;
  showAnswerBtn: string;
  correctAnswerLabel: string;
  correctBtn: string;
  wrongBtn: string;
  secondsText: string;
  winnerTitle: string;
  winnerFirstPlace: string;
  winnerScore: string;
  playNewGame: string;
  adjustSettings: string;

  // Power Cards
  powerGiftTitle: string;
  powerGiftDesc: string;
  powerStealTitle: string;
  powerStealDesc: string;
  powerSwapTitle: string;
  powerSwapDesc: string;
  powerRocketTitle: string;
  powerRocketDesc: string;
  powerBombTitle: string;
  powerBombDesc: string;
  powerZeroTitle: string;
  powerZeroDesc: string;
  powerDoubleTitle: string;
  powerDoubleDesc: string;
  powerGiveTitle: string;
  powerGiveDesc: string;
  powerSkipTitle: string;
  powerSkipDesc: string;

  // Game Runner
  tabMultipleChoice: string;
  tabMissingLetter: string;
  tabSentenceBuilder: string;
  tabEmojiVocab: string;
  tabScrambledLetters: string;
  pointsLabel: string;
  streakLabel: string;
  questionProgress: string;
  mcPrompt: string;
  missingLetterPrompt: string;
  sentenceBuilderPrompt: string;
  emojiVocabPrompt: string;
  scrambledPrompt: string;
  checkAnswerBtn: string;
  teacherPassBtn: string;
  rightAnswerMsg: string;
  wrongAnswerMsg: string;
  perfectSentenceMsg: string;
  reorderSolutionMsg: string;
  targetWordMsg: string;
  completedGameTitle: string;
  completedGameDesc: string;
  restartGameBtn: string;
  returnToSetsBtn: string;

  // New Game Keys
  balloonPopTitle: string;
  balloonPopCategory: string;
  tictactoeTitle: string;
  tictactoeCategory: string;
  ultimateTictactoeTitle: string;
  ultimateTictactoeCategory: string;
  basketCatchTitle: string;
  basketCatchCategory: string;
  spaceDefenseTitle: string;
  spaceDefenseCategory: string;
  wordDetectiveTitle: string;
  wordDetectiveCategory: string;
  whackAMoleTitle: string;
  whackAMoleCategory: string;
  tugOfWarTitle: string;
  tugOfWarCategory: string;
  wordNinjaTitle: string;
  wordNinjaCategory: string;
  bridgeBuilderTitle: string;
  bridgeBuilderCategory: string;
  colorMasterTitle: string;
  colorMasterCategory: string;
  factoryMachineTitle: string;
  factoryMachineCategory: string;
  followCluesTitle: string;
  followCluesCategory: string;
  islandCrossingTitle: string;
  islandCrossingCategory: string;
  pitStopTitle: string;
  pitStopCategory: string;
  puzzleMastersTitle: string;
  puzzleMastersCategory: string;
  robotRepairTitle: string;
  robotRepairCategory: string;
  rocketCountdownTitle: string;
  rocketCountdownCategory: string;
  spaceFleetTitle: string;
  spaceFleetCategory: string;
  submarineExploreTitle: string;
  submarineExploreCategory: string;
  targetAttackTitle: string;
  targetAttackCategory: string;
  teamAuctionTitle: string;
  teamAuctionCategory: string;
  towerArchitectsTitle: string;
  towerArchitectsCategory: string;
  vendingMachineTitle: string;
  vendingMachineCategory: string;
  whatsInBoxTitle: string;
  whatsInBoxCategory: string;
  wordRhythmTitle: string;
  wordRhythmCategory: string;
  wordWashTitle: string;
  wordWashCategory: string;
  allEducationalLevels: string;
  allTopicsAndCategories: string;
  germanSetsForKids: string;
  curriculumSubtitle: string;
  displayedResults: string;
  setsUnit: string;
  resetFilters: string;

  // Common Shared Games Keys
  playAgain: string;
  backToGames: string;
  mainMenu: string;
  retryBtn: string;
  notEnoughWords: string;
  pronounceWord: string;
  teamsLabel: string;
  pointsUnit: string;
  scoreLabel: string;
  currentTurnLabel: string;
  tieGame: string;
  vsBot: string;
  smartBot: string;
  thinkingBot: string;
  teacherVerdict: string;
  markCorrect: string;
  markWrong: string;
  teamRed: string;
  teamBlue: string;
  teamGreen: string;
  teamYellow: string;
  confirmSentenceAnswer: string;
  arrangeWordsOrder: string;
  wheelSpinNow: string;
  wheelSpinning: string;
  spinWheelFor: string;
  pointsStolenAlert: string;
  luckyBonusAlert: string;
  speedChallenge: string;
  goldenQuestion: string;
  doublePoints: string;
  luckyBonus: string;
  freePass: string;
  stealPoints: string;
  fromOpponent: string;
  soundMute: string;
  soundUnmute: string;
  leaderboardTitle: string;
  activeTurnBadge: string;
  teamNumber: string;
  turnNowOn: string;
  teamQuestion: string;

  // Unified Grammar & Set Kind Integration
  setKindAll: string;
  setKindVocab: string;
  setKindVerbGroup: string;
  setKindGrammar: string;
  setKindMixed: string;
  createFromBookImage: string;
  grammarRulesCount: string;
  grammarExercisesCount: string;
  vocabTeachingTab: string;
  grammarLessonTab: string;
  grammarRulesOverviewTab: string;
  grammarExamplesTab: string;
  grammarPracticeTab: string;
  grammarGamesTab: string;
  ruleExplanation: string;
  examplesHeader: string;
  practiceHeader: string;
  showHint: string;
  hideHint: string;
  revealAnswer: string;
  checkExerciseAnswer: string;
  recommendedGames: string;
  adaptedForGrammar: string;
  unsupportedForGrammar: string;
}

const translations: Record<AppLanguage, LernstudioTranslations> = {
  ar: {
    hubTitle: 'Glück – Lernstudio 🇩🇪',
    hubSubtitle: 'استوديو المجموعات والألعاب التعليمية',
    createSet: 'إنشاء Set جديدة',
    aiImport: 'استيراد بالذكاء الاصطناعي 🤖',
    library: 'المكتبة التعليمية 📚',
    themePicker: 'تغيير الثيم',
    searchPlaceholder: 'بحث باسم المجموعة، الكلمة، أو الصف...',
    allLevels: 'جميع الصفوف (من 1 إلى 12)',
    allGroups: 'جميع المجموعات',
    noSetsFound: 'لا توجد مجموعات تعليمية تطابق البحث',
    noSetsDesc: 'يمكنك إنشاء مجموعة جديدة يدويًا أو توليدها عبر الذكاء الاصطناعي.',

    vocabularyCount: 'مفردات',
    gradeLabel: 'الصف:',
    levelLabel: 'المستوى:',
    playGame: 'الألعاب والمسابقات 🎮🏆',
    teachMode: 'مود الشرح 📖',
    viewWords: 'عرض المفردات 👁️',
    wordsModalTitle: 'مفردات المجموعة',
    searchWordsPlaceholder: 'بحث في الكلمات...',
    classroomBoard: 'لعبة السبورة 🏫',
    printWorksheet: 'ورقة عمل 📄',
    editSet: 'تعديل',
    shareWhatsApp: 'مشاركة عبر واتساب',
    duplicateSet: 'نسخ المجموعة',
    copyJson: 'نسخ JSON',
    deleteSet: 'حذف',

    gamesPortalTitle: 'الألعاب والمسابقات',
    gamesPortalBack: 'العودة',
    teamContestsSection: 'مسابقات الفصل والفرق',
    soloPracticeSection: 'الألعاب والتدريب الفردي',
    teamLabel: 'جماعي',
    soloLabel: 'فردي',
    startBtn: 'تشغيل',
    unavailableBtn: 'غير متاح',
    availableNouns: 'متاح',
    noNounsMsg: 'غير متاح (لا تحتوي على أسماء)',
    classroomQuizTitle: 'مسابقة الفصل الذكية',
    classroomQuizCategory: 'جماعي / الفصل',
    wheelGameTitle: 'عجلة الحظ والتحديات',
    wheelGameCategory: '2 - 4 فرق',
    raceGameTitle: 'سباق السيارات والفرق',
    raceGameCategory: '2 - 4 فرق',
    teamSentenceTitle: 'تحدي ترتيب الجمل للفرق',
    teamSentenceCategory: 'تنافس فرق',
    soloSentenceTitle: 'ترتيب الجمل والنحو',
    soloSentenceCategory: 'تدريب فردي',
    sortingGameTitle: 'فرز أدوات التعريف (der / die / das)',
    sortingGameCategory: 'قواعد وأدوات',
    memoryGameTitle: 'بطاقات الذاكرة والمطابقة',
    memoryGameCategory: 'فردي / ثنائي',
    comprehensivePracticeTitle: 'التدريب الفردي الشامل',
    comprehensivePracticeCategory: 'اختبار سريع',
    balloonPopTitle: 'فرقعة البالونات 🎈',
    balloonPopCategory: 'تحدي السرعة الفردي',
    tictactoeTitle: 'لعبة X-O الكلمات ❌⭕',
    tictactoeCategory: 'مواجهة فرق أو ضد الحاسوب',
    ultimateTictactoeTitle: 'Ultimate XO – إكس أو الاستراتيجية (9×9) 👑',
    ultimateTictactoeCategory: '٩ لوحات متداخلة • لاعبان أو ضد الذكاء الاصطناعي (٣ مستويات)',
    basketCatchTitle: 'التقاط المفردات بالسلة 🧺',
    basketCatchCategory: 'التقاط المطر الصوتي الفردي',
    spaceDefenseTitle: 'معركة الدفاع الفضائي 🚀',
    spaceDefenseCategory: 'جماعي أو فردي / تصويب',
    wordDetectiveTitle: 'المحقق وكلمة السر 🕵️‍♂️',
    wordDetectiveCategory: 'تخمين الحروف والألغاز',
    whackAMoleTitle: 'اضرب الخلد والمفردات 🔨',
    whackAMoleCategory: 'تحدي السرعة الفردي',
    tugOfWarTitle: 'تحدي شد الحبل 🪢',
    tugOfWarCategory: 'تنافس فرق حماسي / أو ضد الآلي',
    wordNinjaTitle: 'نينجا تقطيع المفردات 🥷',
    wordNinjaCategory: 'تحدي السرعة والتركيز الفردي',
    bridgeBuilderTitle: 'بناء الجسر 🌉',
    bridgeBuilderCategory: 'تحدي الفردي والفرق لتجميع الألواح',
    colorMasterTitle: 'سيد الألوان 🎨',
    colorMasterCategory: 'مطابقة المفردات بالألوان المضيئة',
    factoryMachineTitle: 'آلة المصنع الذكية 🏭',
    factoryMachineCategory: 'توجيه الكلمات للسيور الخمسة',
    followCluesTitle: 'تتبع الأدلة 🔍',
    followCluesCategory: 'استكشاف المفردات عبر التلميحات المتتابعة',
    islandCrossingTitle: 'عبور الجزر 🏝️',
    islandCrossingCategory: 'القفز عبر الجزر بالوصول للترجمة',
    pitStopTitle: 'محطة الصيانة والسباق 🏁',
    pitStopCategory: 'تبديل الإطارات بفك الشفرات المفرداتية',
    puzzleMastersTitle: 'سادة الألغاز 🧩',
    puzzleMastersCategory: 'تركيب قطع الصورة وربط الكلمة',
    robotRepairTitle: 'صيانة الروبوتات 🤖',
    robotRepairCategory: 'إصلاح الدوائر الكهربائية البرمجية',
    rocketCountdownTitle: 'عد تنازلي للصاروخ 🚀',
    rocketCountdownCategory: 'تجهيز المنصة قبل نفاد الوقت',
    spaceFleetTitle: 'أسطول المجرة 🌌',
    spaceFleetCategory: 'قيادة السفن وحماية المدار المفرداتي',
    submarineExploreTitle: 'مستكشف الغواصة 🌊',
    submarineExploreCategory: 'الغوص للأعماق واكتشاف الكنوز',
    targetAttackTitle: 'هجوم الأهداف 🎯',
    targetAttackCategory: 'تصويب ودقة إصابة الهدف المطلوب',
    teamAuctionTitle: 'مزاد الفرق 🔨',
    teamAuctionCategory: 'المزايدة والتنافس التكتيكي بين الفرق',
    towerArchitectsTitle: 'مهندسو الأبراج 🏰',
    towerArchitectsCategory: 'بناء الطوابق بصف الكلمات الصحيحة',
    vendingMachineTitle: 'آلة المشروبات 🥤',
    vendingMachineCategory: 'إدخال العملة البرمجية واختيار الكلمة',
    whatsInBoxTitle: 'ماذا يوجد في الصندوق؟ 📦',
    whatsInBoxCategory: 'تخمين المحتوى والتفاعل السريع',
    wordRhythmTitle: 'إيقاع المفردات 🎵',
    wordRhythmCategory: 'مطابقة الكلمات مع النغمات والإيقاع',
    wordWashTitle: 'غسيل المفردات 🧼',
    wordWashCategory: 'تنظيف وتلميع الكلمات الألمانية',
    allEducationalLevels: 'كل المراحل التعليمية',
    allTopicsAndCategories: 'كل الموضوعات والمجالات',
    germanSetsForKids: 'مجموعة ألمانية للأطفال',
    curriculumSubtitle: '10 مفردات منتقاة لكل مجموعة مع الترجمة والصوت والأمثلة',
    displayedResults: 'النتائج المعروضة:',
    setsUnit: 'مجموعة',
    resetFilters: 'إعادة تعيين الفلاتر',

    sentenceGameHeader: 'تحدي ترتيب الجمل الألمانية 🧩',
    targetTranslationLabel: 'الترتيب المطلوب:',
    dragOrTapWords: 'اسحب الكلمات أو اضغط عليها لرص الجملة:',
    undoBtnLabel: 'تراجع',
    resetBtnLabel: 'إعادة',
    hintBtnLabel: 'تلميح',
    nextQuestionBtn: 'السؤال التالي',
    sentenceVictoryTitle: 'أحسنت! أكملت تحدي الجمل بنجاح 🎉',

    sortingGameHeader: 'لعبة فرز الأدوات (der / die / das) 📦',
    sortingSubTitle: 'اسحب الكلمة أو اضغط على الصندوق المناسب:',
    sortingEmptyWarning: 'عذراً، هذه المجموعة لا تحتوي على أسماء معرفة (der/die/das) تناسب لعبة الفرز.',

    teachModeTitle: 'العرض التقديمي ومود الشرح 📖',
    prevSlide: 'السابق',
    nextSlide: 'التالي',
    showTranslation: 'إظهار الترجمة',
    hideTranslation: 'إخفاء الترجمة',
    listenAudio: 'استمع للكلمة 🔊',
    worksheetModalTitle: 'طباعة ورقة عمل تفاعلية 📄',
    printBtn: 'طباعة 🖨️',
    downloadPdf: 'تحميل PDF 📥',

    boardTitle: 'إعداد لعبة السبورة التنافسية (Baamboozle Style) 🎮',
    selectGameMode: '1. اختر نظام اللعبة:',
    modeClassicTitle: 'Baamboozle Classic 🚀',
    modeClassicDesc: 'أسئلة + بطاقات المفاجآت (سرقة النقاط، الهدية، الصاروخ والمضاعفة).',
    modeQuizTitle: 'Quiz Mode ❓',
    modeQuizDesc: 'أسئلة فقط بدون بطاقات مفاجآت (مناسب للاختبارات).',
    modePartyTitle: 'Party Mode ⚡',
    modePartyDesc: 'وضع المفاجآت السريعة والترفيه للفصل.',

    selectGroupHeader: '2. اختيار المجموعات والطلاب من التطبيق:',
    currentClassBtn: 'الجروب الحالي حسب الوقت ⚡',
    currentClassActiveNote: 'تم تحديد الجروب النشط حالياً بناءً على الجدول الزمني!',
    noCurrentClassFound: 'لا توجد حصة مسجلة في الوقت الحالي. يرجى اختيار الجروب يدويًا.',
    filterByDay: 'اليوم:',
    filterByTime: 'الفترة:',
    allDays: 'جميع الأيام',
    allTimes: 'جميع الأوقات',
    morningTime: 'صباحًا (8-12)',
    afternoonTime: 'ظهراً (12-5)',
    eveningTime: 'مساءً (5+)',

    playStyleHeader: '3. نمط توزيع الفرق والمتنافسين:',
    splitGroupTeams: 'تقسيم الطلاب لفرق متوازنة',
    individualStudents: 'لعب فردي (لكل طالب كارت)',
    customTeams: 'فرق ألوان مخصصة',
    teamsCount: 'عدد الفرق:',
    tilesCount: '4. عدد المربعات على الشاشة:',
    timerSettingLabel: '5. المؤقت الزمني لكل سؤال:',
    noTimer: 'بدون مؤقت (مفتوح)',
    launchBoardBtn: 'بدء اللعبة وتجهيز الشاشة 🚀',

    remainingTiles: 'المتبقي:',
    undoBtn: 'تراجع',
    fullscreen: 'ملء الشاشة',
    minimize: 'تصغير',
    settingsBtn: 'الإعدادات',
    endGameBtn: 'إنهاء اللعبة',
    currentTurn: 'الدور الحسابي الآن لـ:',
    scorePts: 'النقاط:',
    applyPowerupBtn: 'تطبيق المفاجأة ومتابعة الدور!',
    showAnswerBtn: 'كشف الإجابة (Show Answer)',
    correctAnswerLabel: 'الإجابة الصحيحة:',
    correctBtn: 'إجابة صحيحة (Okay)',
    wrongBtn: 'إجابة خاطئة (Oops)',
    secondsText: 'ثانية',
    winnerTitle: 'نهاية اللعبة والنتيجة النهائية',
    winnerFirstPlace: 'الفائز بالمركز الأول:',
    winnerScore: 'برصيد',
    playNewGame: 'لعب مباراة جديدة',
    adjustSettings: 'تعديل الإعدادات',

    powerGiftTitle: 'هدية مجانية! 🎁',
    powerGiftDesc: 'حصل فريقك على +25 نقطة مجانية بدون سؤال!',
    powerStealTitle: 'سرقة نقاط! 🏴‍☠️',
    powerStealDesc: 'سرقة 15 نقطة فورية من الفريق المنافس وإضافتها لفريقك!',
    powerSwapTitle: 'تبديل النقاط! 🔄',
    powerSwapDesc: 'مفاجأة غيرت الموازين! تبادل نتيجة فريقك بالكامل مع الفريق الآخر!',
    powerRocketTitle: 'انطلاق الصاروخ! 🚀',
    powerRocketDesc: 'قفزة صاروخية للمركز الأول مع +10 نقاط إضافية!',
    powerBombTitle: 'انفجار قنبلة! 💥',
    powerBombDesc: 'سوء حظ! خسارة -15 نقطة لفريقك!',
    powerZeroTitle: 'المساحة السحرية! 🧹',
    powerZeroDesc: 'أوه لا! تصفير نقاط فريقك والعودة إلى 0!',
    powerDoubleTitle: 'المضاعفة الذهبية! 🌟',
    powerDoubleDesc: 'مضاعفة نتيجة فريقك الحالية x2!',
    powerGiveTitle: 'كرم وأخلاق! 💖',
    powerGiveDesc: 'اهدِ 15 نقطة مجانية للفريق الآخر!',
    powerSkipTitle: 'التمساح الكسول! 🐊',
    powerSkipDesc: 'لا توجد أسئلة، لكن تخطي الدور الحالي بدون نقاط!',

    tabMultipleChoice: '1. خيارات متعددة 📝',
    tabMissingLetter: '2. الحرف الناقص 🔤',
    tabSentenceBuilder: '3. بناء الجملة (4) 🧩',
    tabEmojiVocab: '4. تخمين الإيموجي 😃',
    tabScrambledLetters: '5. ترتيب الحروف 🔀',
    pointsLabel: 'النقاط:',
    streakLabel: 'السلسلة:',
    questionProgress: 'السؤال',
    mcPrompt: 'اختر الكلمة الألمانية المناسبة:',
    missingLetterPrompt: 'أدخل الحرف الناقص أو الكلمة كاملة باللغة الألمانية:',
    sentenceBuilderPrompt: 'رتب العناصر الـ 4 لتكوين جملة ألمانية صحيحة:',
    emojiVocabPrompt: 'اكتب الكلمة الألمانية المطابقة للإيموجي:',
    scrambledPrompt: 'رتب الحروف التالية لتكوين الكلمة الألمانية الصحيحة:',
    checkAnswerBtn: 'تحقق من الإجابة ✓',
    teacherPassBtn: 'احتساب صحيحة للمدرس',
    rightAnswerMsg: 'Richtig! إجابة صحيحة ممتازة 👏',
    wrongAnswerMsg: 'إجابة خاطئة. الكلمة الألمانية الصحيحة هي:',
    perfectSentenceMsg: 'Perfekt! جملة ألمانية صحيحة ومضبوطة 🌟',
    reorderSolutionMsg: 'الترتيب الموصى به:',
    targetWordMsg: 'الكلمة المستهدفة:',
    completedGameTitle: 'ممتاز! أكملت التدريب بنجاح 🎉',
    completedGameDesc: 'حققت نتيجة ممتازة في هذا الموضوع.',
    restartGameBtn: 'إعادة اللعب من جديد',
    returnToSetsBtn: 'العودة لقائمة المجموعات',

    playAgain: 'إعادة اللعب',
    backToGames: 'بوابة الألعاب',
    mainMenu: 'القائمة الرئيسية',
    retryBtn: 'إعادة المحاولة',
    notEnoughWords: 'هذه المجموعة تحتاج إلى كلمات إضافية للعب.',
    pronounceWord: 'نطق الكلمة',
    teamsLabel: 'الفرق:',
    pointsUnit: 'نقطة',
    scoreLabel: 'النقاط:',
    currentTurnLabel: 'الدور:',
    tieGame: 'تعادل ملحمي بين الفريقين! 🤝',
    vsBot: 'ضد الروبوت 🤖',
    smartBot: 'الروبوت الذكي 🤖',
    thinkingBot: 'يفكر...',
    teacherVerdict: 'تحكيم المعلم المباشر:',
    markCorrect: 'احتساب صح',
    markWrong: 'احتساب خطأ',
    teamRed: 'الفريق الأحمر 🦁',
    teamBlue: 'الفريق الأزرق 🦅',
    teamGreen: 'الفريق الأخضر 🐊',
    teamYellow: 'الفريق الأصفر ⚡',
    confirmSentenceAnswer: 'تأكيد إجابة الجملة',
    arrangeWordsOrder: 'اضغط على الكلمات بالترتيب لتكوين الجملة',
    wheelSpinNow: 'دَوّر الآن',
    wheelSpinning: 'تدور...',
    spinWheelFor: 'تدوير العجلة لـ',
    pointsStolenAlert: 'سرقة نقاط!',
    luckyBonusAlert: 'مكافأة حظ سعيدة!',
    speedChallenge: 'تحدي سريع',
    goldenQuestion: 'سؤال ذهبي',
    doublePoints: 'مضاعفة x2',
    luckyBonus: 'مكافأة حظ',
    freePass: 'بدون سؤال',
    stealPoints: 'سرقة نقاط',
    fromOpponent: 'من الخصم',
    soundMute: 'كتم الصوت',
    soundUnmute: 'تشغيل الصوت',
    leaderboardTitle: 'لوحة نقاط الفرق',
    activeTurnBadge: 'الدور الحالي',
    teamNumber: 'فريق رقم',
    turnNowOn: 'الدور الآن على:',
    teamQuestion: 'سؤال',

    setKindAll: 'كل الأنواع',
    setKindVocab: 'مفردات',
    setKindVerbGroup: 'أفعال',
    setKindGrammar: 'قواعد',
    setKindMixed: 'مختلط',
    createFromBookImage: 'إنشاء سيت من صورة كتاب 📷',
    grammarRulesCount: 'قاعدة',
    grammarExercisesCount: 'تمرين',
    vocabTeachingTab: 'تدريس المفردات',
    grammarLessonTab: 'درس القواعد التفاعلي',
    grammarRulesOverviewTab: 'الشرح والقواعد',
    grammarExamplesTab: 'الأمثلة المترجمة',
    grammarPracticeTab: 'تدريب القواعد التفاعلي',
    grammarGamesTab: 'الألعاب المتوافقة',
    ruleExplanation: 'شرح القاعدة',
    examplesHeader: 'الأمثلة التطبيقية',
    practiceHeader: 'تدريب تفاعلي على القواعد',
    showHint: 'إظهار التلميح 💡',
    hideHint: 'إخفاء التلميح',
    revealAnswer: 'كشف الإجابة 👁️',
    checkExerciseAnswer: 'تحقق من الحل ✓',
    recommendedGames: 'ألعاب متوافقة مع هذا الدرس',
    adaptedForGrammar: 'مكيّف للقواعد',
    unsupportedForGrammar: 'غير متاح لهذا النوع من المجموعات'
  },

  en: {
    hubTitle: 'Glück – Lernstudio 🇩🇪',
    hubSubtitle: 'German Sets & Classroom Games Studio',
    createSet: 'New Set',
    aiImport: 'AI Generator & Import 🤖',
    library: 'Study Library 📚',
    themePicker: 'Themes',
    searchPlaceholder: 'Search set title, German word, or grade...',
    allLevels: 'All Grades (Grade 1 - 12)',
    allGroups: 'All Classes',
    noSetsFound: 'No learning sets match your search',
    noSetsDesc: 'Create a new set manually or generate one with AI.',

    vocabularyCount: 'words',
    gradeLabel: 'Grade:',
    levelLabel: 'Level:',
    playGame: 'Games & Competitions 🎮🏆',
    teachMode: 'Teach Mode 📖',
    viewWords: 'View Words 👁️',
    wordsModalTitle: 'Set Vocabulary',
    searchWordsPlaceholder: 'Search words...',
    classroomBoard: 'Classroom Board 🏫',
    printWorksheet: 'Worksheet 📄',
    editSet: 'Edit',
    shareWhatsApp: 'Share via WhatsApp',
    duplicateSet: 'Duplicate Set',
    copyJson: 'Copy JSON',
    deleteSet: 'Delete',

    gamesPortalTitle: 'Games & Competitions',
    gamesPortalBack: 'Back',
    teamContestsSection: 'Classroom & Team Contests',
    soloPracticeSection: 'Solo Practice & Games',
    teamLabel: 'Teams',
    soloLabel: 'Solo',
    startBtn: 'Start',
    unavailableBtn: 'Unavailable',
    availableNouns: 'Available',
    noNounsMsg: 'Unavailable (No nouns)',
    classroomQuizTitle: 'Smart Classroom Quiz',
    classroomQuizCategory: 'Class / Group',
    wheelGameTitle: 'Spin Wheel Challenge',
    wheelGameCategory: '2-4 Teams',
    raceGameTitle: 'Team Car Race',
    raceGameCategory: '2-4 Teams',
    teamSentenceTitle: 'Team Sentence Builder',
    teamSentenceCategory: 'Team Contest',
    soloSentenceTitle: 'Sentence Builder & Grammar',
    soloSentenceCategory: 'Solo Practice',
    sortingGameTitle: 'Article Sorting Bins (der/die/das)',
    sortingGameCategory: 'Grammar & Articles',
    memoryGameTitle: 'Memory Match Cards',
    memoryGameCategory: 'Solo / Pair',
    comprehensivePracticeTitle: 'Comprehensive Solo Practice',
    comprehensivePracticeCategory: 'Quick Quiz',
    balloonPopTitle: 'Balloon Pop 🎈',
    balloonPopCategory: 'Solo Speed Challenge',
    tictactoeTitle: 'Word Tic-Tac-Toe ❌⭕',
    tictactoeCategory: 'Team Duel or vs AI',
    ultimateTictactoeTitle: 'Ultimate XO – Das ultimative Tic-Tac-Toe 👑',
    ultimateTictactoeCategory: '9x9 Strategic Grid • 2 Players or vs Smart AI',
    basketCatchTitle: 'Vocab Basket Catch 🧺',
    basketCatchCategory: 'Solo Falling Words',
    spaceDefenseTitle: 'Space Defender 🚀',
    spaceDefenseCategory: 'Team or Solo / Blaster',
    wordDetectiveTitle: 'Word Detective 🕵️‍♂️',
    wordDetectiveCategory: 'Letter Guessing & Mystery',
    whackAMoleTitle: 'Whack-A-Word 🔨',
    whackAMoleCategory: 'Solo Reflex Challenge',
    tugOfWarTitle: 'Tug of War 🪢',
    tugOfWarCategory: 'Thrilling Team Pull or vs CPU',
    wordNinjaTitle: 'Word Ninja 🥷',
    wordNinjaCategory: 'Slice & Dice Solo Challenge',
    bridgeBuilderTitle: 'Bridge Builder 🌉',
    bridgeBuilderCategory: 'Plank Collecting Solo/Team Challenge',
    colorMasterTitle: 'Color Master 🎨',
    colorMasterCategory: 'Neon Palette Word Matching',
    factoryMachineTitle: 'Factory Machine 🏭',
    factoryMachineCategory: 'Conveyor Belt Sorting & Routing',
    followCluesTitle: 'Follow the Clues 🔍',
    followCluesCategory: 'Sequential Clue & Discovery Game',
    islandCrossingTitle: 'Island Crossing 🏝️',
    islandCrossingCategory: 'Hop Islands via German Translations',
    pitStopTitle: 'Race Pit Stop 🏁',
    pitStopCategory: 'Tire Change & Decoding Challenge',
    puzzleMastersTitle: 'Puzzle Masters 🧩',
    puzzleMastersCategory: 'Assemble Image & Connect Words',
    robotRepairTitle: 'Robot Repair 🤖',
    robotRepairCategory: 'Fix Circuit Boards with Vocab',
    rocketCountdownTitle: 'Rocket Launch 🚀',
    rocketCountdownCategory: 'Platform Prep before Liftoff',
    spaceFleetTitle: 'Galaxy Space Fleet 🌌',
    spaceFleetCategory: 'Starship Fleet Orbit Defense',
    submarineExploreTitle: 'Submarine Explorer 🌊',
    submarineExploreCategory: 'Deep Sea Treasure Hunting',
    targetAttackTitle: 'Target Attack 🎯',
    targetAttackCategory: 'Precision Archery Target Hitting',
    teamAuctionTitle: 'Team Auction 🔨',
    teamAuctionCategory: 'Tactical Bidding & Vocabulary',
    towerArchitectsTitle: 'Tower Architects 🏰',
    towerArchitectsCategory: 'Stack Floors with Correct Words',
    vendingMachineTitle: 'Vending Machine 🥤',
    vendingMachineCategory: 'Insert Coin & Select Vocabulary',
    whatsInBoxTitle: "What's in the Box? 📦",
    whatsInBoxCategory: 'Mystery Box Guessing Game',
    wordRhythmTitle: 'Word Rhythm 🎵',
    wordRhythmCategory: 'Musical Rhythm & Word Matching',
    wordWashTitle: 'Word Wash 🧼',
    wordWashCategory: 'Scrub & Shine German Words',
    allEducationalLevels: 'All Educational Levels',
    allTopicsAndCategories: 'All Topics & Categories',
    germanSetsForKids: 'German Sets for Kids',
    curriculumSubtitle: '10 curated vocabulary items per set with audio, translation & examples',
    displayedResults: 'Displayed results:',
    setsUnit: 'sets',
    resetFilters: 'Reset Filters',

    sentenceGameHeader: 'German Sentence Builder Challenge 🧩',
    targetTranslationLabel: 'Target Translation:',
    dragOrTapWords: 'Tap or drag words to construct sentence:',
    undoBtnLabel: 'Undo',
    resetBtnLabel: 'Reset',
    hintBtnLabel: 'Hint',
    nextQuestionBtn: 'Next Question',
    sentenceVictoryTitle: 'Great job! Completed Sentence Builder! 🎉',

    sortingGameHeader: 'Article Sorting Bins (der / die / das) 📦',
    sortingSubTitle: 'Drag word or tap matching bin:',
    sortingEmptyWarning: 'Sorry, this set does not contain nouns with articles for the sorting game.',

    teachModeTitle: 'Presentation & Teach Mode 📖',
    prevSlide: 'Previous',
    nextSlide: 'Next',
    showTranslation: 'Show Translation',
    hideTranslation: 'Hide Translation',
    listenAudio: 'Listen 🔊',
    worksheetModalTitle: 'Print Interactive Worksheet 📄',
    printBtn: 'Print 🖨️',
    downloadPdf: 'Download PDF 📥',

    boardTitle: 'Competitive Classroom Board Setup (Baamboozle Style) 🎮',
    selectGameMode: '1. Select Game Mode:',
    modeClassicTitle: 'Baamboozle Classic 🚀',
    modeClassicDesc: 'Questions + Power Cards (Steal, Free Gift, Rocket & Double).',
    modeQuizTitle: 'Quiz Mode ❓',
    modeQuizDesc: 'Questions only without surprise power cards.',
    modePartyTitle: 'Party Mode ⚡',
    modePartyDesc: 'Fast surprise power cards for class fun.',

    selectGroupHeader: '2. Choose Class & Students from App:',
    currentClassBtn: 'Current Active Class ⚡',
    currentClassActiveNote: 'Auto-detected active scheduled class based on current time!',
    noCurrentClassFound: 'No class scheduled right now. Please select a group manually.',
    filterByDay: 'Day:',
    filterByTime: 'Time:',
    allDays: 'All Days',
    allTimes: 'All Times',
    morningTime: 'Morning (8-12)',
    afternoonTime: 'Afternoon (12-5)',
    eveningTime: 'Evening (5+)',

    playStyleHeader: '3. Team Setup & Roster Mode:',
    splitGroupTeams: 'Split Class into Balanced Teams',
    individualStudents: 'Individual Student Mode (1 Card per Student)',
    customTeams: 'Custom Color Teams',
    teamsCount: 'Number of Teams:',
    tilesCount: '4. Number of Board Tiles:',
    timerSettingLabel: '5. Question Timer:',
    noTimer: 'No Timer (Unlimited)',
    launchBoardBtn: 'Launch Classroom Board 🚀',

    remainingTiles: 'Remaining:',
    undoBtn: 'Undo',
    fullscreen: 'Fullscreen',
    minimize: 'Exit Fullscreen',
    settingsBtn: 'Settings',
    endGameBtn: 'End Game',
    currentTurn: 'Current Turn:',
    scorePts: 'Score:',
    applyPowerupBtn: 'Apply Power-up & Continue!',
    showAnswerBtn: 'Show Answer',
    correctAnswerLabel: 'Correct Answer:',
    correctBtn: 'Correct (Okay)',
    wrongBtn: 'Incorrect (Oops)',
    secondsText: 'sec',
    winnerTitle: 'Game Over - Final Results',
    winnerFirstPlace: 'Winner:',
    winnerScore: 'Score:',
    playNewGame: 'Play New Game',
    adjustSettings: 'Adjust Setup',

    powerGiftTitle: 'Free Gift! 🎁',
    powerGiftDesc: 'Your team gets +25 free points without answering!',
    powerStealTitle: 'Steal Points! 🏴‍☠️',
    powerStealDesc: 'Steal 15 points instantly from the rival team!',
    powerSwapTitle: 'Swap Scores! 🔄',
    powerSwapDesc: 'Game changer! Swap your total score with the rival team!',
    powerRocketTitle: 'Rocket Boost! 🚀',
    powerRocketDesc: 'Rocket jump to 1st place with +10 bonus points!',
    powerBombTitle: 'Bomb Explosion! 💥',
    powerBombDesc: 'Bad luck! Lose 15 points from your team!',
    powerZeroTitle: 'Magic Eraser! 🧹',
    powerZeroDesc: 'Oh no! Reset your team score to 0!',
    powerDoubleTitle: 'Golden Double! 🌟',
    powerDoubleDesc: 'Double your team score x2!',
    powerGiveTitle: 'Kindness Gift! 💖',
    powerGiveDesc: 'Gift 15 points to the other team!',
    powerSkipTitle: 'Lazy Crocodile! 🐊',
    powerSkipDesc: 'No question, but skip turn with 0 points!',

    tabMultipleChoice: '1. Multiple Choice 📝',
    tabMissingLetter: '2. Missing Letter 🔤',
    tabSentenceBuilder: '3. Sentence Builder (4) 🧩',
    tabEmojiVocab: '4. Emoji Vocab 😃',
    tabScrambledLetters: '5. Scrambled Letters 🔀',
    pointsLabel: 'Points:',
    streakLabel: 'Streak:',
    questionProgress: 'Question',
    mcPrompt: 'Choose the correct German word:',
    missingLetterPrompt: 'Enter the missing letter or full German word:',
    sentenceBuilderPrompt: 'Arrange the 4 parts to form a correct German sentence:',
    emojiVocabPrompt: 'Type the matching German word for the emoji:',
    scrambledPrompt: 'Unscramble letters to spell the German word:',
    checkAnswerBtn: 'Check Answer ✓',
    teacherPassBtn: 'Teacher Pass',
    rightAnswerMsg: 'Richtig! Excellent answer 👏',
    wrongAnswerMsg: 'Incorrect. The correct German word is:',
    perfectSentenceMsg: 'Perfekt! Correct German sentence 🌟',
    reorderSolutionMsg: 'Recommended order:',
    targetWordMsg: 'Target word:',
    completedGameTitle: 'Great job! Practice completed 🎉',
    completedGameDesc: 'You achieved a great score in this topic.',
    restartGameBtn: 'Play Again',
    returnToSetsBtn: 'Back to Sets',

    playAgain: 'Play Again',
    backToGames: 'Games Portal',
    mainMenu: 'Main Menu',
    retryBtn: 'Try Again',
    notEnoughWords: 'This set needs more vocabulary items to play.',
    pronounceWord: 'Pronounce Word',
    teamsLabel: 'Teams:',
    pointsUnit: 'pts',
    scoreLabel: 'Score:',
    currentTurnLabel: 'Turn:',
    tieGame: 'Epic Tie between Teams! 🤝',
    vsBot: 'vs. Bot 🤖',
    smartBot: 'Smart Bot 🤖',
    thinkingBot: 'Thinking...',
    teacherVerdict: 'Teacher Verdict:',
    markCorrect: 'Mark Correct',
    markWrong: 'Mark Wrong',
    teamRed: 'Team Red 🦁',
    teamBlue: 'Team Blue 🦅',
    teamGreen: 'Team Green 🐊',
    teamYellow: 'Team Yellow ⚡',
    confirmSentenceAnswer: 'Confirm Sentence Answer',
    arrangeWordsOrder: 'Tap the words in order to form the sentence',
    wheelSpinNow: 'Spin Now',
    wheelSpinning: 'Spinning...',
    spinWheelFor: 'Spin Wheel for',
    pointsStolenAlert: 'Points Stolen!',
    luckyBonusAlert: 'Lucky Bonus!',
    speedChallenge: 'Speed Challenge',
    goldenQuestion: 'Golden Question',
    doublePoints: 'Double x2',
    luckyBonus: 'Lucky Bonus',
    freePass: 'Free Pass',
    stealPoints: 'Steal Points',
    fromOpponent: 'From Opponent',
    soundMute: 'Mute Sound',
    soundUnmute: 'Unmute Sound',
    leaderboardTitle: 'Team Scoreboard',
    activeTurnBadge: 'Active Turn',
    teamNumber: 'Team #',
    turnNowOn: 'Current Turn:',
    teamQuestion: 'Question for',

    setKindAll: 'All Types',
    setKindVocab: 'Vocabulary',
    setKindVerbGroup: 'Verbs',
    setKindGrammar: 'Grammar',
    setKindMixed: 'Mixed',
    createFromBookImage: 'Create Set from Book Image 📷',
    grammarRulesCount: 'rules',
    grammarExercisesCount: 'exercises',
    vocabTeachingTab: 'Vocabulary Study',
    grammarLessonTab: 'Grammar Lesson',
    grammarRulesOverviewTab: 'Rules & Explanation',
    grammarExamplesTab: 'Bilingual Examples',
    grammarPracticeTab: 'Interactive Practice',
    grammarGamesTab: 'Compatible Games',
    ruleExplanation: 'Rule Explanation',
    examplesHeader: 'Worked Examples',
    practiceHeader: 'Interactive Grammar Practice',
    showHint: 'Show Hint 💡',
    hideHint: 'Hide Hint',
    revealAnswer: 'Reveal Answer 👁️',
    checkExerciseAnswer: 'Check Answer ✓',
    recommendedGames: 'Compatible Games for This Lesson',
    adaptedForGrammar: 'Adapted for Grammar',
    unsupportedForGrammar: 'Unavailable for this set type'
  },

  de: {
    hubTitle: 'Glück – Lernstudio 🇩🇪',
    hubSubtitle: 'Studio für Deutsch-Lernsets & Klassenspiele',
    createSet: 'Neues Set',
    aiImport: 'KI Generator & Import 🤖',
    library: 'Lernbibliothek 📚',
    themePicker: 'Designs',
    searchPlaceholder: 'Suche nach Thema, deutschem Wort oder Klasse...',
    allLevels: 'Alle Klassen (Klasse 1 - 12)',
    allGroups: 'Alle Klassen',
    noSetsFound: 'Keine Lernsets entsprechen deiner Suche',
    noSetsDesc: 'Erstelle manuell ein neues Set oder generiere eines mit KI.',

    vocabularyCount: 'Wörter',
    gradeLabel: 'Klasse:',
    levelLabel: 'Niveau:',
    playGame: 'Spiele & Wettbewerbe 🎮🏆',
    teachMode: 'Lehrmodus 📖',
    viewWords: 'Wörter anzeigen 👁️',
    wordsModalTitle: 'Vokabelliste des Sets',
    searchWordsPlaceholder: 'Wörter suchen...',
    classroomBoard: 'Klassenzimmer-Spiel 🏫',
    printWorksheet: 'Arbeitsblatt 📄',
    editSet: 'Bearbeiten',
    shareWhatsApp: 'Auf WhatsApp teilen',
    duplicateSet: 'Set duplizieren',
    copyJson: 'JSON kopieren',
    deleteSet: 'Löschen',

    gamesPortalTitle: 'Spiele & Wettbewerbe',
    gamesPortalBack: 'Zurück',
    teamContestsSection: 'Klassenzimmer- & Team-Wettbewerbe',
    soloPracticeSection: 'Einzelübungen & Spiele',
    teamLabel: 'Teams',
    soloLabel: 'Einzel',
    startBtn: 'Starten',
    unavailableBtn: 'Inaktiv',
    availableNouns: 'Verfügbar',
    noNounsMsg: 'Nicht verfügbar (Keine Nomen)',
    classroomQuizTitle: 'Smartes Klassenzimmer-Quiz',
    classroomQuizCategory: 'Klasse / Gruppe',
    wheelGameTitle: 'Glücksrad-Challenge',
    wheelGameCategory: '2-4 Teams',
    raceGameTitle: 'Team-Auto-Rennen',
    raceGameCategory: '2-4 Teams',
    teamSentenceTitle: 'Team-Satzbau-Challenge',
    teamSentenceCategory: 'Teamwettbewerb',
    soloSentenceTitle: 'Satzbau & Grammatik',
    soloSentenceCategory: 'Einzelübung',
    sortingGameTitle: 'Artikel Sortieren (der / die / das)',
    sortingGameCategory: 'Grammatik & Artikel',
    memoryGameTitle: 'Memory-Karten',
    memoryGameCategory: 'Einzel / Paar',
    comprehensivePracticeTitle: 'Umfassendes Einzel-Training',
    comprehensivePracticeCategory: 'Schnell-Quiz',
    balloonPopTitle: 'Ballon-Platzer 🎈',
    balloonPopCategory: 'Einzelschnelligkeit',
    tictactoeTitle: 'Wort-Tic-Tac-Toe ❌⭕',
    tictactoeCategory: 'Teamduell oder gegen KI',
    ultimateTictactoeTitle: 'Ultimate XO – Das ultimative Tic-Tac-Toe 👑',
    ultimateTictactoeCategory: '9×9 Strategie-Arena • 2 Spieler oder gegen KI',
    basketCatchTitle: 'Wort-Korb Fangen 🧺',
    basketCatchCategory: 'Einzel-Regen-Spiel',
    spaceDefenseTitle: 'Weltraum-Verteidiger 🚀',
    spaceDefenseCategory: 'Team oder Einzeln / Shooter',
    wordDetectiveTitle: 'Wort-Detektiv 🕵️‍♂️',
    wordDetectiveCategory: 'Buchstabenrätsel',
    whackAMoleTitle: 'Hau-den-Maulwurf 🔨',
    whackAMoleCategory: 'Reflex-Spiel',
    tugOfWarTitle: 'Tauziehen-Duell 🪢',
    tugOfWarCategory: 'Spannender Team-Wettkampf',
    wordNinjaTitle: 'Wort-Ninja 🥷',
    wordNinjaCategory: 'Schneide-Challenge',
    bridgeBuilderTitle: 'Brückenbauer 🌉',
    bridgeBuilderCategory: 'Planken-Sammeln Challenge',
    colorMasterTitle: 'Farbmeister 🎨',
    colorMasterCategory: 'Leuchtende Wort-Zuordnung',
    factoryMachineTitle: 'Fabrikmaschine 🏭',
    factoryMachineCategory: 'Fließband-Sortieraufgabe',
    followCluesTitle: 'Spuren Folgen 🔍',
    followCluesCategory: 'Entdeckungsreise mit Hinweisen',
    islandCrossingTitle: 'Inselhüpfen 🏝️',
    islandCrossingCategory: 'Von Insel zu Insel springen',
    pitStopTitle: 'Renn-Boxenstopp 🏁',
    pitStopCategory: 'Reifenwechsel & Rätsel',
    puzzleMastersTitle: 'Puzzle-Meister 🧩',
    puzzleMastersCategory: 'Bild zusammensetzen & Begriffe lernen',
    robotRepairTitle: 'Roboter-Reparatur 🤖',
    robotRepairCategory: 'Schaltkreise reparieren',
    rocketCountdownTitle: 'Raketen-Countdown 🚀',
    rocketCountdownCategory: 'Startrampe vorbereiten',
    spaceFleetTitle: 'Galaxie-Flotte 🌌',
    spaceFleetCategory: 'Raumschiff-Orbit-Verteidigung',
    submarineExploreTitle: 'U-Boot Entdecker 🌊',
    submarineExploreCategory: 'Tiefsee-Schatzsuche',
    targetAttackTitle: 'Zielscheiben-Angriff 🎯',
    targetAttackCategory: 'Präzisions-Bogenschießen',
    teamAuctionTitle: 'Team-Auktion 🔨',
    teamAuctionCategory: 'Taktisches Bieten & Vokabeln',
    towerArchitectsTitle: 'Turm-Architekten 🏰',
    towerArchitectsCategory: 'Stockwerke mit Wörtern bauen',
    vendingMachineTitle: 'Getränkeautomat 🥤',
    vendingMachineCategory: 'Münze einwerfen & Wort wählen',
    whatsInBoxTitle: 'Was ist in der Box? 📦',
    whatsInBoxCategory: 'Geheimnisvolles Box-Rätsel',
    wordRhythmTitle: 'Wort-Rhythmus 🎵',
    wordRhythmCategory: 'Musikalischer Rhythmus & Wörter',
    wordWashTitle: 'Wort-Wäsche 🧼',
    wordWashCategory: 'Deutsche Wörter sauber schrubben',
    allEducationalLevels: 'Alle Bildungsstufen',
    allTopicsAndCategories: 'Alle Themen & Kategorien',
    germanSetsForKids: 'Deutsche Lernsets für Kinder',
    curriculumSubtitle: '10 ausgewählte Vokabeln pro Set mit Audio, Übersetzung & Beispielen',
    displayedResults: 'Angezeigte Ergebnisse:',
    setsUnit: 'Sets',
    resetFilters: 'Filter zurücksetzen',

    sentenceGameHeader: 'Deutscher Satzbau-Challenge 🧩',
    targetTranslationLabel: 'Zielübersetzung:',
    dragOrTapWords: 'Wörter antippen oder ziehen, um Satz zu bauen:',
    undoBtnLabel: 'Rückgängig',
    resetBtnLabel: 'Zurücksetzen',
    hintBtnLabel: 'Hinweis',
    nextQuestionBtn: 'Nächste Frage',
    sentenceVictoryTitle: 'Super! Satzbau-Challenge bestanden! 🎉',

    sortingGameHeader: 'Artikel Sortierboxen (der / die / das) 📦',
    sortingSubTitle: 'Ziehe das Wort oder tippe auf die richtige Box:',
    sortingEmptyWarning: 'Entschuldigung, dieses Set enthält keine Nomen mit Artikeln für das Sortierspiel.',

    teachModeTitle: 'Präsentations- & Lehrmodus 📖',
    prevSlide: 'Zurück',
    nextSlide: 'Weiter',
    showTranslation: 'Übersetzung anzeigen',
    hideTranslation: 'Übersetzung verbergen',
    listenAudio: 'Anhören 🔊',
    worksheetModalTitle: 'Interaktives Arbeitsblatt drucken 📄',
    printBtn: 'Drucken 🖨️',
    downloadPdf: 'PDF herunterladen 📥',

    boardTitle: 'Klassenzimmer-Tafelspiel Setup (Baamboozle Style) 🎮',
    selectGameMode: '1. Spielmodus wählen:',
    modeClassicTitle: 'Baamboozle Classic 🚀',
    modeClassicDesc: 'Fragen + Überraschungskarten (Punkte stehlen, Geschenk, Rakete).',
    modeQuizTitle: 'Quiz-Modus ❓',
    modeQuizDesc: 'Nur Fragen ohne Überraschungskarten.',
    modePartyTitle: 'Party-Modus ⚡',
    modePartyDesc: 'Schnelle Überraschungskarten für Spaß in der Klasse.',

    selectGroupHeader: '2. Klasse & Schüler auswählen:',
    currentClassBtn: 'Aktuelle Gruppe nach Zeit ⚡',
    currentClassActiveNote: 'Automatisch erkannte aktive Gruppe basierend auf der Uhrzeit!',
    noCurrentClassFound: 'Derzeit ist keine Unterrichtsstunde angesetzt. Bitte wähle eine Gruppe manuell aus.',
    filterByDay: 'Tag:',
    filterByTime: 'Zeit:',
    allDays: 'Alle Tage',
    allTimes: 'Alle Zeiten',
    morningTime: 'Morgens (8-12)',
    afternoonTime: 'Nachmittags (12-5)',
    eveningTime: 'Abends (5+)',

    playStyleHeader: '3. Team-Aufteilung & Schülermodus:',
    splitGroupTeams: 'Klasse in ausgewogene Teams aufteilen',
    individualStudents: 'Einzelner Schülermodus (1 Karte pro Schüler)',
    customTeams: 'Eigene Farbteams',
    teamsCount: 'Anzahl der Teams:',
    tilesCount: '4. Anzahl der Kacheln:',
    timerSettingLabel: '5. Timer pro Frage:',
    noTimer: 'Kein Timer (Unbegrenzt)',
    launchBoardBtn: 'Tafelspiel starten 🚀',

    remainingTiles: 'Verbleibend:',
    undoBtn: 'Rückgängig',
    fullscreen: 'Vollbild',
    minimize: 'Vollbild beenden',
    settingsBtn: 'Einstellungen',
    endGameBtn: 'Spiel beenden',
    currentTurn: 'Am Zug ist:',
    scorePts: 'Punkte:',
    applyPowerupBtn: 'Überraschung anwenden!',
    showAnswerBtn: 'Antwort anzeigen',
    correctAnswerLabel: 'Richtige Antwort:',
    correctBtn: 'Richtig (Okay)',
    wrongBtn: 'Falsch (Oops)',
    secondsText: 'Sek',
    winnerTitle: 'Spielende - Endergebnis',
    winnerFirstPlace: 'Gewinner:',
    winnerScore: 'Punkte:',
    playNewGame: 'Neues Spiel',
    adjustSettings: 'Setup anpassen',

    powerGiftTitle: 'Kostenloses Geschenk! 🎁',
    powerGiftDesc: 'Dein Team erhält +25 Punkte gratis!',
    powerStealTitle: 'Punkte stehlen! 🏴‍☠️',
    powerStealDesc: 'Stehle dem Gegner-Team sofort 15 Punkte!',
    powerSwapTitle: 'Punkte tauschen! 🔄',
    powerSwapDesc: 'Überraschung! Tausche das Gesamtergebnis mit dem Gegner-Team!',
    powerRocketTitle: 'Raketenstart! 🚀',
    powerRocketDesc: 'Sprung auf Platz 1 mit +10 Bonuspunkten!',
    powerBombTitle: 'Bombenexplosion! 💥',
    powerBombDesc: 'Pech gehabt! -15 Punkte für dein Team!',
    powerZeroTitle: 'Zauberschwamm! 🧹',
    powerZeroDesc: 'Oh nein! Punktestand auf 0 zurückgesetzt!',
    powerDoubleTitle: 'Goldene Verdopplung! 🌟',
    powerDoubleDesc: 'Verdopple den Punktestand deines Teams x2!',
    powerGiveTitle: 'Großzügiges Geschenk! 💖',
    powerGiveDesc: 'Schenke dem anderen Team 15 Punkte!',
    powerSkipTitle: 'Faules Krokodil! 🐊',
    powerSkipDesc: 'Keine Frage, aber Aussetzen ohne Punkte!',

    tabMultipleChoice: '1. Mehrfachauswahl 📝',
    tabMissingLetter: '2. Fehlender Buchstabe 🔤',
    tabSentenceBuilder: '3. Satzbau (4) 🧩',
    tabEmojiVocab: '4. Emoji-Rätsel 😃',
    tabScrambledLetters: '5. Buchstabensalat 🔀',
    pointsLabel: 'Punkte:',
    streakLabel: 'Serie:',
    questionProgress: 'Frage',
    mcPrompt: 'Wähle das richtige deutsche Wort:',
    missingLetterPrompt: 'Gib den fehlenden Buchstaben oder das ganze Wort ein:',
    sentenceBuilderPrompt: 'Bringe die 4 Teile in die richtige Reihenfolge:',
    emojiVocabPrompt: 'Schreibe das passende deutsche Wort zum Emoji:',
    scrambledPrompt: 'Ordne die Buchstaben zu einem deutschen Wort:',
    checkAnswerBtn: 'Antwort prüfen ✓',
    teacherPassBtn: 'Lehrer-Freigabe',
    rightAnswerMsg: 'Richtig! Hervorragende Antwort 👏',
    wrongAnswerMsg: 'Falsch. Das richtige deutsche Wort lautet:',
    perfectSentenceMsg: 'Perfekt! Korrekter deutscher Satz 🌟',
    reorderSolutionMsg: 'Empfohlene Reihenfolge:',
    targetWordMsg: 'Zielwort:',
    completedGameTitle: 'Super! Übung erfolgreich beendet 🎉',
    completedGameDesc: 'Du hast ein tolles Ergebnis erzielt.',
    restartGameBtn: 'Erneut spielen',
    returnToSetsBtn: 'Zurück zu den Sets',

    playAgain: 'Erneut spielen',
    backToGames: 'Spiele-Portal',
    mainMenu: 'Hauptmenü',
    retryBtn: 'Wiederholen',
    notEnoughWords: 'Dieses Set benötigt mehr Vokabeln zum Spielen.',
    pronounceWord: 'Wort vorlesen',
    teamsLabel: 'Teams:',
    pointsUnit: 'Pkt',
    scoreLabel: 'Punkte:',
    currentTurnLabel: 'Am Zug:',
    tieGame: 'Unentschieden zwischen den Teams! 🤝',
    vsBot: 'gegen Bot 🤖',
    smartBot: 'Smarter Bot 🤖',
    thinkingBot: 'Überlegt...',
    teacherVerdict: 'Lehrer-Entscheidung:',
    markCorrect: 'Als Richtig werten',
    markWrong: 'Als Falsch werten',
    teamRed: 'Team Rot 🦁',
    teamBlue: 'Team Blau 🦅',
    teamGreen: 'Team Grün 🐊',
    teamYellow: 'Team Gelb ⚡',
    confirmSentenceAnswer: 'Satzantwort bestätigen',
    arrangeWordsOrder: 'Tippe die Wörter in der richtigen Reihenfolge an',
    wheelSpinNow: 'Jetzt drehen',
    wheelSpinning: 'Dreht sich...',
    spinWheelFor: 'Glücksrad drehen für',
    pointsStolenAlert: 'Punkte gestohlen!',
    luckyBonusAlert: 'Glücks-Bonus!',
    speedChallenge: 'Blitz-Duell',
    goldenQuestion: 'Goldene Frage',
    doublePoints: 'Doppelt x2',
    luckyBonus: 'Glücks-Bonus',
    freePass: 'Ohne Frage',
    stealPoints: 'Punkte-Diebstahl',
    fromOpponent: 'Vom Gegner',
    soundMute: 'Stummschalten',
    soundUnmute: 'Ton an',
    leaderboardTitle: 'Team-Bestenliste',
    activeTurnBadge: 'Am Zug',
    teamNumber: 'Team #',
    turnNowOn: 'Aktueller Zug:',
    teamQuestion: 'Frage für',

    setKindAll: 'Alle Typen',
    setKindVocab: 'Wortschatz',
    setKindVerbGroup: 'Verben',
    setKindGrammar: 'Grammatik',
    setKindMixed: 'Gemischt',
    createFromBookImage: 'Lern-Set aus Buchseite 📷',
    grammarRulesCount: 'Regeln',
    grammarExercisesCount: 'Übungen',
    vocabTeachingTab: 'Wortschatz lernen',
    grammarLessonTab: 'Grammatik-Lektion',
    grammarRulesOverviewTab: 'Regeln & Erklärung',
    grammarExamplesTab: 'Beispiele',
    grammarPracticeTab: 'Interaktive Übungen',
    grammarGamesTab: 'Passende Spiele',
    ruleExplanation: 'Regelerklärung',
    examplesHeader: 'Beispiele mit Übersetzung',
    practiceHeader: 'Interaktive Grammatik-Übung',
    showHint: 'Hinweis zeigen 💡',
    hideHint: 'Hinweis ausblenden',
    revealAnswer: 'Lösung zeigen 👁️',
    checkExerciseAnswer: 'Antwort prüfen ✓',
    recommendedGames: 'Passende Spiele für dieses Thema',
    adaptedForGrammar: 'Für Grammatik angepasst',
    unsupportedForGrammar: 'Für diesen Set-Typ nicht verfügbar'
  }
};

export interface WheelSegment {
  id: string;
  label: string;
  subLabel?: string;
  color: string;
  textColor: string;
  type: 'points' | 'bonus' | 'double' | 'steal' | 'challenge';
  value: number;
}

// R23 R14: locale variants ('de-DE', 'en-US') fell through to Arabic
// in every helper below — normalize to the primary subtag once.
function normalizeAppLang(lang?: string | null): AppLanguage {
  // R23 R34: 'Deutsch'/'English'/'العربية'/fullwidth 'ｄｅ' fell
  // through to Arabic in every helper.
  const rawLang = (typeof lang === 'string' ? lang : '')
    .normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
    .trim().toLowerCase();
  if (['deutsch', 'german', 'الألمانية', 'الماني', 'ألماني'].includes(rawLang)) return 'de';
  if (['english', 'الإنجليزية', 'انجليزي', 'إنجليزي'].includes(rawLang)) return 'en';
  if (['arabic', 'العربية', 'عربي', 'العربيه'].includes(rawLang)) return 'ar';
  const primary = rawLang.split(/[-_]/)[0];
  return primary === 'de' || primary === 'en' || primary === 'ar'
    ? (primary as AppLanguage)
    : 'ar';
}

export function getWheelSegments(lang?: string): WheelSegment[] {
  const safeLang = normalizeAppLang(lang);
  if (safeLang === 'de') {
    return [
      { id: '1', label: '100 Pkt', color: '#3B82F6', textColor: '#FFFFFF', type: 'points', value: 100 },
      { id: '2', label: 'Blitz-Duell', subLabel: 'Goldene Frage', color: '#EC4899', textColor: '#FFFFFF', type: 'challenge', value: 250 },
      { id: '3', label: '50 Pkt', color: '#10B981', textColor: '#FFFFFF', type: 'points', value: 50 },
      { id: '4', label: 'Doppelt x2', subLabel: '2x Punkte', color: '#F59E0B', textColor: '#FFFFFF', type: 'double', value: 2 },
      { id: '5', label: '150 Pkt', color: '#8B5CF6', textColor: '#FFFFFF', type: 'points', value: 150 },
      { id: '6', label: 'Punkte-Diebstahl', subLabel: 'Vom Gegner', color: '#EF4444', textColor: '#FFFFFF', type: 'steal', value: 50 },
      { id: '7', label: '200 Pkt', color: '#06B6D4', textColor: '#FFFFFF', type: 'points', value: 200 },
      { id: '8', label: 'Glücks-Bonus', subLabel: 'Ohne Frage', color: '#14B8A6', textColor: '#FFFFFF', type: 'bonus', value: 100 },
    ];
  }
  if (safeLang === 'en') {
    return [
      { id: '1', label: '100 Pts', color: '#3B82F6', textColor: '#FFFFFF', type: 'points', value: 100 },
      { id: '2', label: 'Speed Quiz', subLabel: 'Golden Question', color: '#EC4899', textColor: '#FFFFFF', type: 'challenge', value: 250 },
      { id: '3', label: '50 Pts', color: '#10B981', textColor: '#FFFFFF', type: 'points', value: 50 },
      { id: '4', label: 'Double x2', subLabel: '2x Points', color: '#F59E0B', textColor: '#FFFFFF', type: 'double', value: 2 },
      { id: '5', label: '150 Pts', color: '#8B5CF6', textColor: '#FFFFFF', type: 'points', value: 150 },
      { id: '6', label: 'Steal Points', subLabel: 'From Rival', color: '#EF4444', textColor: '#FFFFFF', type: 'steal', value: 50 },
      { id: '7', label: '200 Pts', color: '#06B6D4', textColor: '#FFFFFF', type: 'points', value: 200 },
      { id: '8', label: 'Lucky Bonus', subLabel: 'Free Pass', color: '#14B8A6', textColor: '#FFFFFF', type: 'bonus', value: 100 },
    ];
  }
  return [
    { id: '1', label: '100 نقطة', color: '#3B82F6', textColor: '#FFFFFF', type: 'points', value: 100 },
    { id: '2', label: 'تحدي سريع', subLabel: 'سؤال ذهبي', color: '#EC4899', textColor: '#FFFFFF', type: 'challenge', value: 250 },
    { id: '3', label: '50 نقطة', color: '#10B981', textColor: '#FFFFFF', type: 'points', value: 50 },
    { id: '4', label: 'مضاعفة x2', subLabel: 'ضعف النقاط', color: '#F59E0B', textColor: '#FFFFFF', type: 'double', value: 2 },
    { id: '5', label: '150 نقطة', color: '#8B5CF6', textColor: '#FFFFFF', type: 'points', value: 150 },
    { id: '6', label: 'سرقة نقاط', subLabel: 'من الخصم', color: '#EF4444', textColor: '#FFFFFF', type: 'steal', value: 50 },
    { id: '7', label: '200 نقطة', color: '#06B6D4', textColor: '#FFFFFF', type: 'points', value: 200 },
    { id: '8', label: 'مكافأة حظ', subLabel: 'بدون سؤال', color: '#14B8A6', textColor: '#FFFFFF', type: 'bonus', value: 100 },
  ];
}

/**
 * Review 17 #44: the most points one wheel turn can award — the challenge
 * segment pays 250, so a maxScore built on 200/turn let a team pass 100%.
 * The double segment's value is the multiplier (2); its award is 200.
 */
export function getWheelMaxPointsPerTurn(lang?: string): number {
  return getWheelSegments(lang).reduce(
    (max, seg) => Math.max(max, seg.type === 'double' ? 200 : seg.value),
    0
  );
}

export function getLocalizedTeamName(teamKey: string, lang?: string, fallback?: string): string {
  const safeLang = normalizeAppLang(lang);
  const key = (typeof teamKey === 'string' ? teamKey : '').trim().toLowerCase();
  // R23 R14: substring traps — a custom team named 'Redwood' /
  // 'Blueberry' / 'Botanical' was renamed to the colour/bot team.
  // Colour words match as whole tokens (camelCase split included).
  const tokens = new Set(
    key
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .split(/[^a-z\u0600-\u06FF]+/i)
      .filter(Boolean)
      .map((t) => t.toLowerCase())
  );
  const has = (...words: string[]) => words.some((w) => tokens.has(w));
  // R23 R34: German colour names + hamza-less Arabic missed.
  if (has('red', 'rot', 'أحمر', 'احمر') || key === 'team_2' || key === 'team_red' || key === 'teamred') {
    return safeLang === 'ar' ? 'الفريق الأحمر 🦁' : safeLang === 'de' ? 'Team Rot 🦁' : 'Team Red 🦁';
  }
  if (has('blue', 'blau', 'أزرق', 'ازرق') || key === 'team_1' || key === 'team_blue' || key === 'teamblue') {
    return safeLang === 'ar' ? 'الفريق الأزرق 🦅' : safeLang === 'de' ? 'Team Blau 🦅' : 'Team Blue 🦅';
  }
  if (has('green', 'grün', 'gruen', 'أخضر', 'اخضر') || key === 'team_3' || key === 'team_green' || key === 'teamgreen') {
    return safeLang === 'ar' ? 'الفريق الأخضر 🐊' : safeLang === 'de' ? 'Team Grün 🐊' : 'Team Green 🐊';
  }
  if (has('yellow', 'gelb', 'أصفر', 'اصفر') || key === 'team_4' || key === 'team_yellow' || key === 'teamyellow') {
    return safeLang === 'ar' ? 'الفريق الأصفر ⚡' : safeLang === 'de' ? 'Team Gelb ⚡' : 'Team Yellow ⚡';
  }
  if (has('bot', 'روبوت') || key === 'vs_bot') {
    return safeLang === 'ar' ? 'الروبوت الذكي 🤖' : safeLang === 'de' ? 'Smarter Bot 🤖' : 'Smart Bot 🤖';
  }
  return fallback || (safeLang === 'ar' ? 'الفريق' : safeLang === 'de' ? 'Team' : 'Team');
}

export function getLernstudioTranslations(lang?: string): LernstudioTranslations {
  return translations[normalizeAppLang(lang)] || translations.ar;
}

export function getLocalizedGrade(grade?: string, lang?: string): string {
  if (typeof grade !== 'string' || !grade) return ''; // R23 R24: junk synced grade crashed
  const safeLang = normalizeAppLang(lang);
  if (safeLang === 'ar') return grade;

  const categoryMap: Record<string, { en: string; de: string }> = {
    'المستوى الأول: الكلمات الأساسية': { en: 'Level 1: Essential Words', de: 'Stufe 1: Grundwortschatz' },
    'المستوى الثاني: الطفل والبيت': { en: 'Level 2: Child & Home', de: 'Stufe 2: Kind & Zuhause' },
    'المستوى الثالث: الطعام والحيوانات': { en: 'Level 3: Food & Animals', de: 'Stufe 3: Essen & Tiere' },
    'المستوى الرابع: الحياة اليومية': { en: 'Level 4: Daily Life', de: 'Stufe 4: Alltag' },
    'المستوى الخامس: العالم من حولنا': { en: 'Level 5: The World Around Us', de: 'Stufe 5: Welt um uns herum' },
    'المستوى السادس: الأفعال والصفات والمفاهيم': { en: 'Level 6: Verbs, Adjectives & Concepts', de: 'Stufe 6: Verben, Adjektive & Konzepte' },
    'المستوى السابع: موضوعات إضافية للأنشطة': { en: 'Level 7: Activity Topics', de: 'Stufe 7: Weitere Themen & Aktivitäten' }
  };

  for (const [key, val] of Object.entries(categoryMap)) {
    if (grade.includes(key)) {
      return grade.replace(key, val[safeLang as 'en' | 'de'] || key);
    }
  }

  return grade;
}

export function getLocalizedSetTitle(set?: Partial<LernstudioSet> | null, lang?: string): string {
  if (!set) return '';
  const safeLang = normalizeAppLang(lang);
  // R23 R16: a whitespace-only translation blanked the set title.
  const translatedTitle = set.titleTranslations?.[safeLang];
  if (typeof translatedTitle === 'string' && translatedTitle.trim()) {
    return translatedTitle;
  }
  let title = (typeof set.title === 'string' && set.title.trim() ? set.title
    : typeof set.topic === 'string' ? set.topic : '') || ''; // R23 R24: junk topic crashed .replace
  if (safeLang === 'en') {
    title = title.replace(/\(نسخة\)/g, '(Copy)');
  } else if (safeLang === 'ar') {
    title = title.replace(/\(Copy\)/g, '(نسخة)');
  }
  return title;
}

export function getLocalizedSetTopic(set?: Partial<LernstudioSet> | null, lang?: string): string {
  if (!set) return '';
  const safeLang = normalizeAppLang(lang);
  
  const translatedTopic = set.topicTranslations?.[safeLang];
  if (typeof translatedTopic === 'string' && translatedTopic.trim()) {
    return translatedTopic;
  }

  // R23 R16: padded/NFD topics missed the dictionary entirely.
  const rawTopic = (typeof set.topic === 'string' && set.topic.trim() ? set.topic
    : typeof set.title === 'string' ? set.title : '').normalize('NFC').trim(); // R23 R24: junk topic crashed
  if (safeLang === 'ar') return rawTopic;

  const topicDictionary: Record<string, { en: string; de: string }> = {
    'التحيات والوداع': { en: 'Greetings & Farewells', de: 'Begrüßungen & Verabschiedungen' },
    'Begrüßungen und Verabschiedungen': { en: 'Greetings & Farewells', de: 'Begrüßungen und Verabschiedungen' },
    'الألوان': { en: 'Colors', de: 'Farben' },
    'Farben': { en: 'Colors', de: 'Farben' },
    'الأرقام': { en: 'Numbers', de: 'Zahlen' },
    'Zahlen': { en: 'Numbers', de: 'Zahlen' },
    'العائلة': { en: 'Family', de: 'Familie' },
    'Meine Familie': { en: 'My Family', de: 'Meine Familie' },
    'الجسم': { en: 'Body', de: 'Körper' },
    'Mein Körper': { en: 'My Body', de: 'Mein Körper' },
    'الحيوانات': { en: 'Animals', de: 'Tiere' },
    'Tiere': { en: 'Animals', de: 'Tiere' },
    'الطعام': { en: 'Food', de: 'Essen' },
    'Lebensmittel': { en: 'Food', de: 'Lebensmittel' },
    'الملابس': { en: 'Clothing', de: 'Kleidung' },
    'Kleidung': { en: 'Clothing', de: 'Kleidung' },
    'البيت': { en: 'Home', de: 'Zuhause' },
    'Mein Zuhause': { en: 'My Home', de: 'Mein Zuhause' },
    'المدرسة': { en: 'School', de: 'Schule' },
    'Schule': { en: 'School', de: 'Schule' },
    'الوقت': { en: 'Time', de: 'Uhrzeit' },
    'Die Uhrzeit': { en: 'Time', de: 'Die Uhrzeit' },
    'الطقس': { en: 'Weather', de: 'Wetter' },
    'Das Wetter': { en: 'Weather', de: 'Das Wetter' }
  };

  if (topicDictionary[rawTopic]) {
    return topicDictionary[rawTopic][safeLang as 'en' | 'de'] || rawTopic;
  }

  return rawTopic;
}

export function getItemTranslation(item?: Partial<LernstudioItem> | null, lang?: string): string {
  if (!item || typeof item !== 'object') return '';
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const safeLang = normalizeAppLang(lang);
  if (safeLang === 'en') {
    return text(item.english) || text(item.arabic) || text(item.german);
  }
  // For German learning, return Arabic or English meaning so quiz questions do not display identical German prompt and choices
  return text(item.arabic) || text(item.english) || text(item.german);
}

export function getLocalizedSetDescription(set?: Partial<LernstudioSet> | null, lang?: string): string {
  if (!set) return '';
  const safeLang = normalizeAppLang(lang);

  // R23 R16: an existing translation was unreachable when the raw
  // description was empty; a blank translation blanked the text.
  const translatedDesc = set.descriptionTranslations?.[safeLang];
  if (typeof translatedDesc === 'string' && translatedDesc.trim()) {
    return translatedDesc;
  }
  if (!set.description) return '';

  const rawDesc = set.description;
  if (safeLang === 'ar') return rawDesc;

  const descMap: Record<string, { en: string; de: string }> = {
    'تعلم أهم عبارات التحية والوداع باللغة الألمانية للأطفال.': {
      en: 'Learn essential German greetings and farewells for kids.',
      de: 'Lerne die wichtigsten deutschen Begrüßungs- und Verabschiedungsformeln für Kinder.'
    }
  };

  if (descMap[rawDesc]) {
    return descMap[rawDesc][safeLang as 'en' | 'de'] || rawDesc;
  }

  return rawDesc;
}

export interface ProgramGrade {
  id: string;
  num: number;
  labelAr: string;
  labelEn: string;
  labelDe: string;
  keywords: string[];
}

export const PROGRAM_GRADES: ProgramGrade[] = [
  { id: 'preschool', num: 0, labelAr: 'روضة أطفال (Preschool / KG)', labelEn: 'Preschool / KG', labelDe: 'Vorschule / Kindergarten', keywords: ['روضة', 'تمهيدي', 'preschool', 'kg', 'vorschule'] },
  { id: 'grade_1', num: 1, labelAr: 'جريد 1 (الصف الأول)', labelEn: 'Grade 1', labelDe: 'Klasse 1', keywords: ['1', 'الأول', 'الاول', 'المستوى الأول', 'grade 1'] },
  { id: 'grade_2', num: 2, labelAr: 'جريد 2 (الصف الثاني)', labelEn: 'Grade 2', labelDe: 'Klasse 2', keywords: ['2', 'الثاني', 'المستوى الثاني', 'grade 2'] },
  { id: 'grade_3', num: 3, labelAr: 'جريد 3 (الصف الثالث)', labelEn: 'Grade 3', labelDe: 'Klasse 3', keywords: ['3', 'الثالث', 'المستوى الثالث', 'grade 3'] },
  { id: 'grade_4', num: 4, labelAr: 'جريد 4 (الصف الرابع)', labelEn: 'Grade 4', labelDe: 'Klasse 4', keywords: ['4', 'الرابع', 'المستوى الرابع', 'grade 4'] },
  { id: 'grade_5', num: 5, labelAr: 'جريد 5 (الصف الخامس)', labelEn: 'Grade 5', labelDe: 'Klasse 5', keywords: ['5', 'الخامس', 'المستوى الخامس', 'grade 5'] },
  { id: 'grade_6', num: 6, labelAr: 'جريد 6 (الصف السادس)', labelEn: 'Grade 6', labelDe: 'Klasse 6', keywords: ['6', 'السادس', 'المستوى السادس', 'grade 6'] },
  { id: 'level_a1', num: 101, labelAr: 'مستوى مبتدئ (A1)', labelEn: 'Beginner A1', labelDe: 'Anfänger A1', keywords: ['a1', 'مبتدئ', 'beginner'] },
  { id: 'level_a2', num: 102, labelAr: 'مستوى أساسي (A2)', labelEn: 'Elementary A2', labelDe: 'Grundstufe A2', keywords: ['a2', 'أساسي', 'elementary'] },
];

export function matchesGradeFilter(set: Partial<LernstudioSet>, gradeFilterId: string): boolean {
  // R23 R16: padded/cased filter ids fell to the unknown branch,
  // which returned true — every set matched every chip.
  gradeFilterId = typeof gradeFilterId === 'string' ? gradeFilterId.trim().toLowerCase() : '';
  if (!gradeFilterId || gradeFilterId === 'all') return true;
  if (!set || typeof set !== 'object') return false;
  const str = (v: unknown) => (typeof v === 'string' ? v : '');

  if (gradeFilterId === 'preschool') {
    const text = `${str(set.grade)} ${str(set.title)}`.toLowerCase();
    // R23 R14: 'KG1' / 'KG Farben' sets never matched the preschool
    // chip (PROGRAM_GRADES lists 'kg' as a keyword; this branch
    // forgot it). KG as a token/grade prefix only, not inside a word.
    return (
      text.includes('روضة') ||
      text.includes('preschool') ||
      text.includes('vorschule') ||
      /(?:^|[^a-z])kg\s*[12]?(?:[^a-z]|$)/.test(text)
    );
  }
  // R23 R14: grade 'A10' matched level A1 by substring, and a
  // lowercase stored level 'a1' matched nothing. Level token must be
  // bounded (A1.2 still counts, A10 does not), case-insensitive.
  const levelMatches = (level: string) => {
    // R23 R38: fullwidth/Arabic-digit stored level matched no chip.
    const foldedLevel = str(set.level).normalize('NFKC')
      .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
      .replace(/[\u200b-\u200f\ufeff\s_-]+/g, '').trim().toUpperCase();
    if (foldedLevel === level) return true;
    const re = new RegExp(`(?:^|[^a-z0-9])${level.toLowerCase()}(?![0-9])`);
    return re.test(str(set.grade).normalize('NFKC').toLowerCase());
  };
  if (gradeFilterId === 'level_a1') return levelMatches('A1');
  if (gradeFilterId === 'level_a2') return levelMatches('A2');

  const targetGrade = PROGRAM_GRADES.find((g) => g.id === gradeFilterId);
  if (!targetGrade) return false;

  // R23 R16: Arabic-Indic digits ('جريد ١') never parsed as a grade.
  const foldDigits = (v: string) =>
    v.replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10));
  const setGrade = foldDigits(str(set.grade).toLowerCase());
  const setTitle = foldDigits(str(set.title).toLowerCase());
  const setTopic = foldDigits(str(set.topic).toLowerCase());
  const fullText = `${setGrade} ${setTitle} ${setTopic}`;

  // X-P1-11: never match a grade by a bare digit substring. A '1' inside
  // 'A1.2', '15' or 'Klasse 11' is not grade 1. A grade number only counts
  // when it directly follows a grade word (grade / klasse / جريد / صف), or
  // when the grade field itself is a bare number (e.g. grade: '3').
  const mentionedGrades = new Set<number>();
  for (const m of fullText.matchAll(/(?:grade|klasse|جريد|صف)\s*(\d{1,2})(?!\d)/g)) {
    mentionedGrades.add(Number(m[1]));
  }
  const bareGrade = setGrade.trim().match(/^(\d{1,2})$/);
  if (bareGrade) mentionedGrades.add(Number(bareGrade[1]));
  if (mentionedGrades.has(targetGrade.num)) return true;

  // Arabic ordinal words ('الأول' … 'السادس', 'المستوى الأول' …) only match
  // as whole tokens, never as substrings.
  const tokens = fullText.split(/[\s\-–—_,.;:()\/\\!؟?]+/).filter(Boolean);
  const matchesKeyword = (kw: string): boolean => {
    const kwTokens = kw.toLowerCase().split(/[\s\-–—_,.;:()\/\\!؟?]+/).filter(Boolean);
    if (kwTokens.length === 0) return false;
    if (kwTokens.length === 1) return tokens.includes(kwTokens[0]);
    return tokens.some((_, i) => kwTokens.every((t, j) => tokens[i + j] === t));
  };
  return targetGrade.keywords.some((kw) => {
    // Digit keywords ('1' … '6') are handled by the grade-number parse
    // above; a bare digit must never match as a token either ('15' and
    // 'A1.2' tokenise to '15' / 'a1' / '2', never to '1').
    if (/^\d+$/.test(kw)) return false;
    return matchesKeyword(kw);
  });
}

/**
 * Filters Lernstudio vocabulary sets by search query matching title, localized titles,
 * topic, grade, level, creator teacher name, or included vocabulary words.
 */
export function filterLernstudioSetsByQuery<T extends Partial<LernstudioSet>>(
  sets: readonly T[],
  query: string
): T[] {
  if (!Array.isArray(sets)) return [];
  const q = normalizeSearchText(typeof query === 'string' ? query : '');
  if (!q) return sets.filter((s) => s && typeof s === 'object');

  return sets.filter((set) => {
    if (!set) return false;
    if (normalizeSearchText(set.title || '').includes(q)) return true;
    if (set.titleTranslations) {
      if (normalizeSearchText(set.titleTranslations.ar || '').includes(q)) return true;
      if (normalizeSearchText(set.titleTranslations.en || '').includes(q)) return true;
      if (normalizeSearchText(set.titleTranslations.de || '').includes(q)) return true;
    }
    if (normalizeSearchText(set.topic || '').includes(q)) return true;
    if (normalizeSearchText(set.grade || '').includes(q)) return true;
    if (normalizeSearchText(set.level || '').includes(q)) return true;
    if (normalizeSearchText(set.createdByTeacherName || '').includes(q)) return true;
    if (
      Array.isArray(set.items) &&
      set.items.some(
        (it) =>
          it &&
          // R23 R16: picker search missed english/plural the library
          // search finds ('dog' / 'Hunde' found nothing here).
          (normalizeSearchText(typeof it.german === 'string' ? it.german : '').includes(q) ||
            normalizeSearchText(typeof it.arabic === 'string' ? it.arabic : '').includes(q) ||
            normalizeSearchText(typeof it.english === 'string' ? it.english : '').includes(q) ||
            normalizeSearchText(typeof it.plural === 'string' ? it.plural : '').includes(q))
      )
    ) {
      return true;
    }
    return false;
  });
}

/**
 * F-P1-8: the sets a homework content source can pick from in the set picker
 * (LernstudioHomeworkModal). Pure verb-group sets are selectable from the
 * vocab/mixed picker — they used to live in neither the vocab list (which
 * excludes them) nor the grammar list (which needs grammar content), so the
 * 'أفعال' (verb_group) filter chip always matched nothing.
 */
/**
 * R23 R10: ONE live-set predicate. Legacy copies may carry
 * archived:true or status:'archived'/'deleted' instead of the
 * canonical isArchived/deleted booleans — every picker/library
 * filter must agree or a dead set resurfaces in one list.
 */
export function isLiveLernstudioSet(
  set: Partial<LernstudioSet> | null | undefined
): boolean {
  if (!set) return false;
  const legacy = set as {
    archived?: unknown; status?: string;
    archivedAt?: unknown; deletedAt?: unknown; isDeleted?: unknown;
  };
  // R23 R16: padded/cased status (' Deleted ') and string archived
  // flags from sync resurfaced dead sets in every picker.
  // R23 R31: 'yes'/'on'/'1' flags, archivedAt/deletedAt stamps and
  // status:'is_archived' still resurfaced — archived sets became
  // assignable homework again. False-ish stamps stay live.
  const flag = (v: unknown) => v === true || v === 1
    || (typeof v === 'string'
      && ['true', 'yes', 'on', '1'].includes(v.trim().toLowerCase()));
  const stamp = (v: unknown) => (typeof v === 'number' && v > 0)
    || (typeof v === 'string' && v.trim() !== ''
      && !['false', 'no', 'off', '0', 'null', 'undefined']
        .includes(v.trim().toLowerCase()));
  const status = typeof legacy.status === 'string'
    ? legacy.status.trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  return (
    !flag(set.isArchived) &&
    !flag(set.deleted) &&
    !flag(legacy.archived) &&
    !flag(legacy.isDeleted) &&
    !stamp(legacy.archivedAt) &&
    !stamp(legacy.deletedAt) &&
    status !== 'archived' &&
    status !== 'is_archived' &&
    status !== 'deleted' &&
    status !== 'is_deleted'
  );
}

export function buildSelectableHomeworkSets(
  sets: readonly LernstudioSet[],
  contentSource: HomeworkContentSource
): LernstudioSet[] {
  // Archived sets are never assignable as new homework, whatever the
  // source (they stay readable for old assignments elsewhere).
  // R23 R9: deleted sets slipped through the same gate.
  const live = (Array.isArray(sets) ? sets : []).filter(isLiveLernstudioSet);
  // R23 R24: padded/cased source fell into the vocab branch.
  const source = typeof contentSource === 'string' ? contentSource.trim().toLowerCase() : '';
  if (source === 'grammar') {
    return live.filter((s) => isGrammarSet(s) || hasGrammarContent(s));
  }
  // Vocab + mixed (the verb-library source shares this list, its dropdown is
  // hidden): every set except pure grammar lessons — i.e. vocab sets plus
  // pure verb-group sets.
  return live.filter((s) => !isPureGrammarSet(s) || isVerbGroupSet(s));
}

// Set-picker filters (online homework creation, LernstudioHomeworkModal):
// resolve a set's kind even when setKind was never stored (older / builtin
// sets), then newest first.
export type HomeworkSetKindFilter = 'all' | LernstudioSetKind;

export function resolveHomeworkSetKind(set: LernstudioSet): LernstudioSetKind {
  // R23 R14: a junk stored setKind ('junk-kind' from sync/AI) was
  // returned verbatim, so the set matched no kind chip and vanished
  // from every filtered picker list. Only known kinds are trusted.
  // R23 R24: padded/cased stored kind was distrusted and re-inferred
  // (verb_group -> vocab, explicit vocab+grammar content -> mixed).
  const storedKind = typeof set?.setKind === 'string'
    ? set.setKind.trim().toLowerCase() : '';
  if (
    storedKind === 'vocab' ||
    storedKind === 'grammar' ||
    storedKind === 'mixed' ||
    storedKind === 'verb_group'
  ) {
    return storedKind as LernstudioSetKind;
  }
  if (isVerbGroupSet(set)) return 'verb_group';
  if (isGrammarSet(set)) return 'grammar';
  if (hasGrammarContent(set)) return 'mixed';
  return 'vocab';
}

export function filterAndSortHomeworkSets(
  source: readonly LernstudioSet[],
  query: string,
  kindFilter: HomeworkSetKindFilter
): LernstudioSet[] {
  const byQuery = filterLernstudioSetsByQuery(source, query);
  // R23 R24: padded/cased chip id matched no set at all.
  const kind = typeof kindFilter === 'string' ? kindFilter.trim().toLowerCase() : 'all';
  // R23 R32: this picker list trusted its input to be pre-filtered —
  // an archived/deleted set handed straight in became assignable
  // homework again. Archived sets are never assignable (standing rule).
  const live = byQuery.filter(isLiveLernstudioSet);
  const byKind =
    kind === 'all'
      ? live
      : live.filter((s) => resolveHomeworkSetKind(s) === kind);
  return [...byKind].sort((a, b) => {
    // R23 R14: a far-future createdAt (year 2999, corrupt sync)
    // pinned that set first in the picker forever. Beyond a day of
    // clock skew sorts as oldest, like certificates (R6).
    const stamp = (v: unknown) => {
      const t = typeof v === 'string' ? Date.parse(v) : NaN;
      return Number.isFinite(t) && t <= Date.now() + 24 * 60 * 60 * 1000 ? t : 0;
    };
    return stamp(b?.createdAt) - stamp(a?.createdAt);
  });
}
