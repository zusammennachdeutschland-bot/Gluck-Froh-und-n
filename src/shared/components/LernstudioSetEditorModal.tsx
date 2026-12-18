import React, { useEffect, useRef, useState } from 'react';
import { DrillInPageShell } from './DrillInPageShell';
import { escapeBelongsToOverlayOverPage } from '../backNavigation';
import {
  GrammarContent,
  GrammarExample,
  GrammarExercise,
  GrammarExerciseType,
  GrammarRule,
  LernstudioDifficulty,
  LernstudioItem,
  LernstudioLevel,
  LernstudioSet,
  LernstudioSetKind,
  LernstudioWordType,
  VerbConjugationForms
} from '../../types/lernstudio';
import { Group } from '../../types';
import { PROGRAM_GRADES } from '../../utils/lernstudioTranslations';
import { getVerbByInfinitive } from '../verbEngine';
import { clampLernstudioLevel } from '../lernstudioAiUtils';
import { partitionSaveableGrammarExercises, partitionSaveableSetItems } from '../lernstudioVocabularyAdapter';
import { auth } from '../firebaseCloudSync';
import {
  inferSetKind,
  normalizeGrammarContent,
  normalizeLernstudioSet,
  stripHeavyGrammarMediaForSync,
  VALID_GRAMMAR_EXERCISE_TYPES
} from '../grammarEngine';
import { GrammarPageImagesPanel } from './GrammarPageImagesPanel';
import { SERIES_LIST, SERIES_META, sanitizeSeriesEdition, type SeriesId } from '../seriesMeta';
import { inAppConfirm } from '../inAppDialog';
import { filterSelectableGroups, isSelectableGroup } from '../../utils/lessonUtils';
import { AlertCircle, AlertTriangle, BookOpen, Plus, Save, Sparkles, Trash2, Wand2, X } from 'lucide-react';

interface Props {
  isOpen: boolean;
  setToEdit?: LernstudioSet | null;
  groups: Group[];
  teacherName?: string;
  language?: string;
  onClose: () => void;
  onSaveSet: (set: LernstudioSet) => void;
}

const EMPTY_CONJUGATION: VerbConjugationForms = {
  ich: '',
  du: '',
  er_sie_es: '',
  wir: '',
  ihr: '',
  sie_Sie: ''
};

/** Parse the pipe-separated grammar options field (save-time shape). */
export function parseGrammarOptionsText(text: string): string[] {
  const seen = new Set<string>();
  return text
    .split('|')
    .map((part) => part.trim())
    .filter((part) => {
      const key = part.toLowerCase().replace(/\s+/g, ' ');
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export function dedupeGrammarOptions(options: string[] | undefined, correctAnswer?: string): string[] {
  const deduped = parseGrammarOptionsText((options || []).join(' | '));
  const correct = (correctAnswer || '').trim();
  if (correct && !deduped.some((o) => o.toLowerCase() === correct.toLowerCase())) {
    deduped.unshift(correct);
  }
  return deduped;
}

/**
 * Editing the German word must not leave derived fields from the OLD
 * word behind: article, missing-letter mask, syllables, plural, example
 * sentences and verb conjugation/verbId all describe the previous word
 * and would teach / test the wrong thing (Review16 #21: Katze -> Hund
 * kept "die Katzen" and "Die Katze schläft..."). On a german change
 * they are regenerated or cleared (a known verb re-fills its
 * conjugation from the library); explicit fields in the same update
 * (auto-fill) still win. Plural/example survive only when they still
 * contain the new word, so fixing a typo in place keeps them.
 */
export function applySetItemGermanEdit(
  item: LernstudioItem,
  updates: Partial<LernstudioItem>
): LernstudioItem {
  if (updates.german === undefined || updates.german === item.german) {
    return { ...item, ...updates };
  }
  const german = updates.german.trim();
  const articleMatch = german.match(/^(der|die|das)\s+(.+)$/i);
  const bareWord = (articleMatch ? articleMatch[2] : german).trim();
  const isVerb = (updates.wordType || item.wordType) === 'verb' || Boolean(item.verbId);
  const verbMatch = isVerb && bareWord ? getVerbByInfinitive(bareWord) : null;
  const singleWord = bareWord && !/\s/.test(bareWord) ? bareWord : '';
  const derived: Partial<LernstudioItem> = {
    article: !isVerb && articleMatch
      ? (articleMatch[1].toLowerCase() as 'der' | 'die' | 'das')
      : undefined,
    missingLetterWord:
      singleWord.length >= 3
        ? singleWord.slice(0, Math.floor(singleWord.length / 2)) +
          '_' +
          singleWord.slice(Math.floor(singleWord.length / 2) + 1)
        : '',
    // Syllables that no longer join back to the word are dropped;
    // downstream derives a split from the word itself.
    syllables:
      item.syllables && item.syllables.join('') === bareWord ? item.syllables : undefined,
    // Review16 #21: plural/example of the old word are stale unless they
    // still mention the new bare word (typo-fix keeps them).
    plural:
      bareWord && item.plural && item.plural.toLowerCase().includes(bareWord.toLowerCase())
        ? item.plural
        : undefined,
    exampleSentenceGerman:
      bareWord &&
      item.exampleSentenceGerman &&
      item.exampleSentenceGerman.toLowerCase().includes(bareWord.toLowerCase())
        ? item.exampleSentenceGerman
        : undefined,
    exampleSentenceArabic:
      bareWord &&
      item.exampleSentenceGerman &&
      item.exampleSentenceGerman.toLowerCase().includes(bareWord.toLowerCase())
        ? item.exampleSentenceArabic
        : undefined,
    // Review19 #30: the sentence-builder elements (and the legacy
    // `example` / embedded verbEntry) describe the OLD word too —
    // Katze -> Hund kept a builder sentence built around Katze.
    sentence4Elements:
      bareWord &&
      item.sentence4Elements &&
      item.sentence4Elements.join(' ').toLowerCase().includes(bareWord.toLowerCase())
        ? item.sentence4Elements
        : undefined,
    example:
      bareWord && item.example && item.example.toLowerCase().includes(bareWord.toLowerCase())
        ? item.example
        : undefined,
    verbEntry: undefined,
    ...(isVerb
      ? verbMatch
        ? {
            verbId: verbMatch.id,
            conjugation: { ...verbMatch.praesens },
            classifications: [...verbMatch.classifications],
            separablePrefix: verbMatch.separablePrefix
          }
        : {
            verbId: undefined,
            conjugation: { ...EMPTY_CONJUGATION },
            classifications: undefined,
            separablePrefix: undefined
          }
      : {})
  };
  return { ...item, ...derived, ...updates };
}

/**
 * Review20 pass2 #4: what saving under `setKind` would silently delete
 * from the OTHER kind's content. Returns human-readable loss lines
 * (empty = nothing lost); the save path confirms with these counts
 * before deleting, like the incomplete-item confirms.
 */
export function describeKindSwitchLosses(input: {
  setKind: LernstudioSetKind;
  validItemCount: number;
  verbItemCount: number;
  grammarExerciseCount: number;
  grammarRuleCount: number;
  grammarExampleCount: number;
  hasGrammarExplanation: boolean;
  customExerciseCount: number;
  isRtl: boolean;
}): string[] {
  const losses: string[] = [];
  const grammarBits: string[] = [];
  if (input.hasGrammarExplanation) grammarBits.push(input.isRtl ? 'شرح القاعدة' : 'the grammar explanation');
  if (input.grammarRuleCount > 0) grammarBits.push(input.isRtl ? `${input.grammarRuleCount} قاعدة` : `${input.grammarRuleCount} rule(s)`);
  if (input.grammarExampleCount > 0) grammarBits.push(input.isRtl ? `${input.grammarExampleCount} مثال` : `${input.grammarExampleCount} example(s)`);
  if (input.grammarExerciseCount > 0) grammarBits.push(input.isRtl ? `${input.grammarExerciseCount} تمرين قواعد` : `${input.grammarExerciseCount} grammar exercise(s)`);
  if (input.setKind === 'grammar' && input.validItemCount > 0) {
    losses.push(input.isRtl ? `${input.validItemCount} كلمة` : `${input.validItemCount} word(s)`);
  }
  if (input.setKind === 'verb_group') {
    const nonVerbs = input.validItemCount - input.verbItemCount;
    if (nonVerbs > 0) losses.push(input.isRtl ? `${nonVerbs} عنصر مش فعل` : `${nonVerbs} non-verb item(s)`);
  }
  if ((input.setKind === 'vocab' || input.setKind === 'verb_group') && grammarBits.length > 0) {
    losses.push(grammarBits.join(input.isRtl ? ' و' : ' and '));
  }
  if ((input.setKind === 'vocab' || input.setKind === 'verb_group') && input.customExerciseCount > 0) {
    losses.push(input.isRtl ? `${input.customExerciseCount} تمرين إضافي` : `${input.customExerciseCount} custom exercise(s)`);
  }
  return losses;
}

export const LernstudioSetEditorModal: React.FC<Props> = ({
  isOpen,
  setToEdit,
  groups,
  teacherName,
  language = 'ar',
  onClose,
  onSaveSet
}) => {
  const defaultCreatorName =
    setToEdit?.createdByTeacherName?.trim() ||
    teacherName?.trim() ||
    auth?.currentUser?.displayName?.trim() ||
    '';

  const initialKind: LernstudioSetKind = setToEdit
    ? setToEdit.setKind || inferSetKind(setToEdit)
    : 'vocab';

  const [setKind, setSetKind] = useState<LernstudioSetKind>(initialKind);
  const [title, setTitle] = useState(setToEdit?.title || '');
  const [topic, setTopic] = useState(setToEdit?.topic || '');
  const [grade, setGrade] = useState(setToEdit?.grade || '');
  // S7-57: sets are capped at A2 — clamp a legacy B1+ level on open.
  const [level, setLevel] = useState<LernstudioLevel>(clampLernstudioLevel(setToEdit?.level));
  const initialSeriesEdition = sanitizeSeriesEdition(setToEdit?.series, setToEdit?.edition);
  const [series, setSeries] = useState<SeriesId>(initialSeriesEdition.series);
  const [edition, setEdition] = useState(initialSeriesEdition.edition || '');
  const [difficulty, setDifficulty] = useState<LernstudioDifficulty>(setToEdit?.difficulty || 'medium');
  // Review18 #14: archived/deleted groups are not linkable; a stale
  // link to one is dropped on open instead of silently re-saved.
  const selectableGroups = filterSelectableGroups(groups);
  const [assignedGroupId, setAssignedGroupId] = useState(
    setToEdit?.assignedGroupId &&
      isSelectableGroup(groups.find((g) => g.id === setToEdit.assignedGroupId))
      ? setToEdit.assignedGroupId
      : ''
  );
  const [creatorTeacherName, setCreatorTeacherName] = useState(defaultCreatorName);
  const [description, setDescription] = useState(setToEdit?.description || '');
  const [hasArticles, setHasArticles] = useState<boolean>(setToEdit?.hasArticles ?? true);
  // Raw pipe-separated text per exercise id: the controlled value used
  // to be options.join(' | ') re-parsed with split/trim/filter on every
  // keystroke, which ate the separator the teacher just typed, so a
  // second option could never be entered.
  const [grammarOptionsText, setGrammarOptionsText] = useState<Record<string, string>>({});
  const [autoFillHint, setAutoFillHint] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const activeUid = auth?.currentUser?.uid?.trim() || null;
  const isNonOwned = Boolean(
    setToEdit &&
    setToEdit.createdByUid &&
    activeUid &&
    setToEdit.createdByUid !== activeUid &&
    !setToEdit.id.startsWith('curric_')
  );

  const [items, setItems] = useState<LernstudioItem[]>(
    setToEdit?.items ||
      (initialKind === 'grammar'
        ? []
        : [
            {
              id: `item_${Date.now()}_1`,
              german: 'die Katze',
              arabic: 'القطة',
              plural: 'die Katzen',
              emoji: '🐱',
              exampleSentenceGerman: 'Die Katze schläft auf dem Sofa.',
              exampleSentenceArabic: 'القطة تنام على الأريكة.',
              missingLetterWord: 'K_tze',
              wordType: 'noun'
            }
          ])
  );

  // Grammar Content State
  const [lessonTitle, setLessonTitle] = useState(setToEdit?.grammarContent?.lessonTitle || setToEdit?.title || '');
  const [grammarTopic, setGrammarTopic] = useState(setToEdit?.grammarContent?.grammarTopic || setToEdit?.topic || '');
  const [explanationAr, setExplanationAr] = useState(setToEdit?.grammarContent?.explanationAr || '');
  const [explanationDe, setExplanationDe] = useState(setToEdit?.grammarContent?.explanationDe || '');
  const [rules, setRules] = useState<GrammarRule[]>(setToEdit?.grammarContent?.rules || []);
  const [examples, setExamples] = useState<GrammarExample[]>(setToEdit?.grammarContent?.examples || []);
  const [grammarExercises, setGrammarExercises] = useState<GrammarExercise[]>(
    setToEdit?.grammarContent?.exercises || []
  );

  // P3-48 (2026-12-15): Escape / X / Cancel used to discard unsaved
  // edits silently. Snapshot the form on first render (the modal
  // mounts fresh per open) and confirm before discarding a dirty form.
  // The save path still calls onClose() directly.
  const formSnapshot = JSON.stringify({
    setKind, title, topic, grade, level, series, edition, difficulty,
    assignedGroupId, creatorTeacherName, description, hasArticles,
    grammarOptionsText, items, lessonTitle, grammarTopic, explanationAr,
    explanationDe, rules, examples, grammarExercises
  });
  const initialSnapshotRef = useRef<string | null>(null);
  if (initialSnapshotRef.current === null) initialSnapshotRef.current = formSnapshot;
  const isDirty = formSnapshot !== initialSnapshotRef.current;
  const closeConfirmOpenRef = useRef(false);
  const handleRequestClose = async () => {
    if (closeConfirmOpenRef.current) return;
    if (isDirty) {
      closeConfirmOpenRef.current = true;
      const discard = await inAppConfirm(
        language === 'de'
          ? 'Ungespeicherte Änderungen verwerfen?'
          : language === 'en'
            ? 'Discard unsaved changes?'
            : 'توجد تعديلات غير محفوظة. إغلاق المحرر سيحذفها. متأكد؟'
      );
      closeConfirmOpenRef.current = false;
      if (!discard) return;
    }
    onClose();
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !escapeBelongsToOverlayOverPage()) void handleRequestClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isDirty, language]);

  if (!isOpen) return null;

  const isRtl = language === 'ar';
  // Review20 #10: grammar editor follows the CHOSEN kind only — keeping it
  // visible for vocab/verb_group because the old set had grammar made the
  // kind correction save the old content under the new label.
  const showGrammarEditor = setKind === 'grammar' || setKind === 'mixed';

  const handleAddItem = (wordType: LernstudioWordType = 'noun') => {
    const newItem: LernstudioItem = {
      id: `item_${Date.now()}_${items.length + 1}`,
      german: '',
      arabic: '',
      emoji: wordType === 'verb' ? '🔤' : '📚',
      missingLetterWord: '',
      wordType,
      ...(wordType === 'verb' ? { conjugation: { ...EMPTY_CONJUGATION } } : {})
    };
    setItems((prev) => [...prev, newItem]);
  };

  const handleUpdateItem = (index: number, updates: Partial<LernstudioItem>) => {
    setItems((prev) =>
      prev.map((item, idx) => (idx === index ? applySetItemGermanEdit(item, updates) : item))
    );
  };

  const handleUpdateConjugation = (index: number, slot: keyof VerbConjugationForms, value: string) => {
    setItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        return {
          ...item,
          wordType: 'verb',
          conjugation: {
            ...(item.conjugation || EMPTY_CONJUGATION),
            [slot]: value
          }
        };
      })
    );
  };

  const handleAutoFillFromVerbLibrary = (index: number) => {
    const item = items[index];
    if (!item || !item.german.trim()) return;
    const match = getVerbByInfinitive(item.german.trim());
    if (!match) {
      setAutoFillHint(
        isRtl
          ? `لم يتم العثور على الفعل "${item.german}" في المكتبة المدمجة — يمكنك إدخال تصريفه يدوياً.`
          : `Verb "${item.german}" not found in built-in library — please enter forms manually.`
      );
      setTimeout(() => setAutoFillHint(null), 3500);
      return;
    }

    handleUpdateItem(index, {
      wordType: 'verb',
      verbId: match.id,
      german: match.infinitive,
      arabic: item.arabic.trim() || match.arabic,
      english: item.english || match.english,
      conjugation: { ...match.praesens },
      classifications: [...match.classifications],
      separablePrefix: match.separablePrefix,
      preposition: match.preposition,
      prepositionCase: match.prepositionCase,
      exampleSentenceGerman: item.exampleSentenceGerman || match.exampleGerman,
      exampleSentenceArabic: item.exampleSentenceArabic || match.exampleArabic,
      emoji: item.emoji && item.emoji !== '📚' ? item.emoji : '🔤'
    });
    setAutoFillHint(
      isRtl
        ? `تم ملء تصريف الفعل "${match.infinitive}" ومثاله من مكتبة الأفعال (${match.level}).`
        : `Auto-filled "${match.infinitive}" (${match.level}) from Verb Library.`
    );
    setTimeout(() => setAutoFillHint(null), 3000);
  };

  const handleRemoveItem = (index: number) => {
    if (setKind !== 'grammar' && setKind !== 'mixed' && items.length <= 1) return;
    setItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  // Grammar helpers
  const handleAddRule = () => {
    setRules((prev) => [
      ...prev,
      {
        id: `rule_${Date.now()}_${prev.length + 1}`,
        title: '',
        summaryAr: '',
        pattern: ''
      }
    ]);
  };

  const handleAddExample = () => {
    setExamples((prev) => [
      ...prev,
      {
        id: `gex_${Date.now()}_${prev.length + 1}`,
        german: '',
        arabic: ''
      }
    ]);
  };

  const handleAddGrammarExercise = () => {
    setGrammarExercises((prev) => [
      ...prev,
      {
        id: `gexq_${Date.now()}_${prev.length + 1}`,
        type: 'multiple_choice',
        question: '',
        options: ['', '', ''],
        correctAnswer: '',
        explanationAr: '',
        source: 'original'
      }
    ]);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    if (!title.trim()) {
      setValidationError(isRtl ? 'يرجى إدخال عنوان المجموعة.' : 'Please enter a set title.');
      return;
    }

    // S7-58: English-only items are kept (imported sets used to lose
    // them silently); only items with no German word or no meaning at
    // all are dropped, and only after a confirm that names the count.
    const { validItems: allValidItems, droppedCount } = partitionSaveableSetItems(items);
    // Review20 #10: the chosen kind decides what content survives save.
    // Grammar sets carry no vocab items; verb groups carry verb items
    // only; vocab/verb_group carry no grammar (cleared below).
    const validItems =
      setKind === 'grammar'
        ? []
        : setKind === 'verb_group'
          ? allValidItems.filter(
              (i) => i.wordType === 'verb' || Boolean(i.verbId) || Boolean(i.conjugation?.ich)
            )
          : allValidItems;
    // Review20 pass2 #4: switching kind used to delete the old kind's
    // content silently on save (40 words gone when flipped to Grammar
    // by mistake; grammar explanation/exercises gone when flipped to
    // Vocab). Confirm naming exactly what will be deleted first.
    const kindLosses = describeKindSwitchLosses({
      setKind,
      validItemCount: allValidItems.length,
      verbItemCount: allValidItems.filter(
        (i) => i.wordType === 'verb' || Boolean(i.verbId) || Boolean(i.conjugation?.ich)
      ).length,
      grammarExerciseCount: grammarExercises.filter((ex) => ex.question?.trim()).length,
      grammarRuleCount: rules.filter((r) => r.title.trim() || r.summaryAr.trim()).length,
      grammarExampleCount: examples.filter((ex) => ex.german.trim()).length,
      hasGrammarExplanation: Boolean(explanationAr.trim() || explanationDe.trim()),
      customExerciseCount: setToEdit?.customExercises?.length || 0,
      isRtl
    });
    if (
      kindLosses.length > 0 &&
      !(await inAppConfirm(
        isRtl
          ? `حفظ المجموعة بنوعها الحالي هيحذف نهائياً: ${kindLosses.join('، ')}. تكمل الحفظ؟`
          : `Saving with the current set type will permanently delete: ${kindLosses.join(', ')}. Continue?`
      ))
    ) {
      return;
    }
    if (
      setKind !== 'grammar' &&
      droppedCount > 0 &&
      !(await inAppConfirm(
        isRtl
          ? `فيه ${droppedCount} عنصر ناقص (بدون كلمة ألمانية أو بدون معنى عربي/إنجليزي) وهيتحذف عند الحفظ. تكمل الحفظ؟`
          : `${droppedCount} incomplete item(s) (no German word, or no Arabic/English meaning) will be removed on save. Continue?`
      ))
    ) {
      return;
    }
    const validRules = rules.filter((r) => r.title.trim() || r.summaryAr.trim());
    const validExamples = examples.filter((ex) => ex.german.trim());
    // R15-39: incomplete grammar exercises used to vanish silently on
    // save. Warn with the count and confirm, like incomplete items above.
    const { validExercises: saveableGrammarExercises, droppedCount: droppedGrammarCount } =
      partitionSaveableGrammarExercises(grammarExercises);
    if (
      showGrammarEditor &&
      droppedGrammarCount > 0 &&
      !(await inAppConfirm(
        isRtl
          ? `فيه ${droppedGrammarCount} تمرين قواعد ناقص (بدون سؤال أو بدون إجابة صحيحة) وهيتحذف عند الحفظ. تكمل الحفظ؟`
          : `${droppedGrammarCount} incomplete grammar exercise(s) (no question or no correct answer) will be removed on save. Continue?`
      ))
    ) {
      return;
    }
    const validGrammarExercises = saveableGrammarExercises
      .map((ex) =>
        ex.type === 'sentence_ordering' || ex.type === 'short_answer'
          ? ex
          : { ...ex, options: dedupeGrammarOptions(ex.options, ex.correctAnswer) }
      );

    const hasAnyGrammarContent =
      Boolean(explanationAr.trim() || explanationDe.trim()) ||
      validRules.length > 0 ||
      validExamples.length > 0 ||
      validGrammarExercises.length > 0;

    if (setKind === 'grammar') {
      if (!hasAnyGrammarContent) {
        setValidationError(
          isRtl
            ? 'يرجى إدخال شرح قاعدة أو مثال أو تمرين واحد على الأقل لمجموعة القواعد.'
            : 'Please add at least one grammar explanation, rule, example, or exercise.'
        );
        return;
      }
    } else if (setKind === 'verb_group' && validItems.length === 0) {
      setValidationError(
        isRtl
          ? 'مجموعة الأفعال تحتاج فعلاً واحداً على الأقل بتصريفه.'
          : 'A verb group needs at least one verb item.'
      );
      return;
    } else if (validItems.length === 0 && !(showGrammarEditor && hasAnyGrammarContent)) {
      setValidationError(
        isRtl
          ? 'يرجى إضافة كلمة ألمانية وترجمة عربية واحدة على الأقل (أو محتوى قواعد).'
          : language === 'de'
          ? 'Bitte fügen Sie mindestens ein deutsches Wort mit arabischer Übersetzung hinzu.'
          : 'Please add at least one German word with Arabic translation.'
      );
      return;
    }

    const resolvedTeacherName =
      creatorTeacherName.trim() ||
      setToEdit?.createdByTeacherName?.trim() ||
      teacherName?.trim() ||
      auth?.currentUser?.displayName?.trim() ||
      undefined;

    const allAreVerbs =
      validItems.length > 0 &&
      validItems.every((i) => i.wordType === 'verb' || Boolean(i.verbId) || Boolean(i.conjugation?.ich));
    const hasAnyVerbs = validItems.some(
      (i) => i.wordType === 'verb' || Boolean(i.verbId) || Boolean(i.conjugation?.ich)
    );
    const derivedVerbIds = Array.from(
      new Set(validItems.map((i) => i.verbId).filter((id): id is string => Boolean(id)))
    );

    let nextGrammarContent: GrammarContent | undefined;
    if (showGrammarEditor && hasAnyGrammarContent) {
      nextGrammarContent = normalizeGrammarContent(
        {
          ...(setToEdit?.grammarContent || {}),
          lessonTitle: lessonTitle.trim() || title.trim(),
          grammarTopic: grammarTopic.trim() || topic.trim() || title.trim(),
          explanationAr: explanationAr.trim(),
          // Review 17 #42: explicit undefined clears the German
          // explanation — the conditional spread let the old text survive
          // from the grammarContent spread above (Arabic already cleared).
          explanationDe: explanationDe.trim() || undefined,
          rules: validRules,
          examples: validExamples,
          exercises: validGrammarExercises,
          origin: setToEdit?.grammarContent?.origin || (setToEdit?.id?.startsWith('curric_') ? 'builtin' : 'teacher_created')
        },
        title.trim(),
        topic.trim() || title.trim(),
        setToEdit?.id?.startsWith('curric_') ? 'builtin' : 'teacher_created'
      );
    }

    // Auto-derive only on creation; when editing, the kind the teacher
    // picked in the switcher is a correction and must stick (it used to
    // be silently forced back to verb_group/mixed/grammar).
    let finalKind: LernstudioSetKind = setKind;
    if (!setToEdit && setKind === 'vocab' && allAreVerbs && validItems.length > 0) finalKind = 'verb_group';
    else if (!setToEdit && setKind === 'vocab' && hasAnyVerbs) finalKind = 'mixed';
    else if (!setToEdit && setKind === 'vocab' && nextGrammarContent) finalKind = validItems.length > 0 ? 'mixed' : 'grammar';

    const finalSetId = isNonOwned
      ? `set_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
      : setToEdit?.id || `set_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const finalTitle = isNonOwned && !title.includes('(')
      ? `${title.trim()} (${isRtl ? 'نسختي' : 'Copy'})`
      : title.trim();
    const finalOwnerUid = isNonOwned
      ? activeUid || undefined
      : setToEdit?.createdByUid || activeUid || undefined;

    const updatedSet: LernstudioSet = stripHeavyGrammarMediaForSync(
      normalizeLernstudioSet({
        ...(setToEdit ? setToEdit : {}),
        id: finalSetId,
        title: finalTitle,
        topic: topic.trim() || grammarTopic.trim() || title.trim(),
        grade: grade.trim() || undefined,
        level,
        series,
        edition: edition || undefined,
        difficulty,
        assignedGroupId:
          assignedGroupId && isSelectableGroup(groups.find((g) => g.id === assignedGroupId))
            ? assignedGroupId
            : undefined,
        ...(resolvedTeacherName ? { createdByTeacherName: resolvedTeacherName } : {}),
        ...(finalOwnerUid ? { createdByUid: finalOwnerUid } : {}),
        description: description.trim() || undefined,
        hasArticles: allAreVerbs ? false : hasArticles,
        setKind: finalKind,
        contentOrigin: setToEdit?.contentOrigin || (setToEdit?.id?.startsWith('curric_') ? 'builtin' : 'teacher_created'),
        ...(derivedVerbIds.length > 0 ? { verbIds: derivedVerbIds } : {}),
        items: validItems,
        ...(nextGrammarContent ? { grammarContent: nextGrammarContent } : {}),
        // P18 (fifth-pass): clearing must be explicit — the conditional
        // spreads above only overwrite when new content exists, so the old
        // grammarContent / verbIds survived from the setToEdit spread when
        // everything was deleted. An explicit undefined is dropped by
        // normalizeLernstudioSet / JSON storage, so the field is gone from
        // the saved set. Grammar is only cleared when the grammar editor
        // is shown (otherwise the teacher never touched it).
        ...(derivedVerbIds.length === 0 || finalKind === 'grammar' ? { verbIds: undefined } : {}),
        ...(finalKind === 'vocab' || finalKind === 'verb_group' || (showGrammarEditor && !nextGrammarContent)
          ? { grammarContent: undefined }
          : {}),
        ...(finalKind === 'vocab' || finalKind === 'verb_group'
          ? { customExercises: undefined }
          : {}),
        createdAt: isNonOwned ? new Date().toISOString() : setToEdit?.createdAt || new Date().toISOString(),
        updatedAt: Date.now()
      })
    );

    onSaveSet(updatedSet);
    onClose();
  };

  return (
    <DrillInPageShell
      pageId="lernstudio-set-editor"
      title={setToEdit ? (isRtl ? 'تعديل المجموعة التعليمية' : language === 'de' ? 'Lernset bearbeiten' : 'Edit Learning Set') : (isRtl ? 'إنشاء مجموعة تعليمية جديدة (Set)' : language === 'de' ? 'Neues Lernset erstellen (Set)' : 'Create New Learning Set (Set)')}
      onBack={() => void handleRequestClose()}
      backLabel={isRtl ? 'رجوع' : language === 'de' ? 'Zurück' : 'Back'}
      width="wide"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <div className="bg-surface w-full flex-1 min-h-0 overflow-hidden flex flex-col">

        {/* Form Body */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {isNonOwned && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                {isRtl
                  ? `هذه المجموعة مشتركة ومملوكة للمعلم (أ. ${setToEdit?.createdByTeacherName || 'زميل'}). سيتم حفظ تعديلاتك كنسخة جديدة باسمك دون تعديل الأصل.`
                  : `This set is owned by another teacher. Saving will create your own editable copy without modifying the original.`}
              </span>
            </div>
          )}

          {validationError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Set Kind Switcher */}
          <div className="p-3 bg-surface-hover/70 border border-surface-border rounded-2xl space-y-2">
            <label className="text-xs font-black text-text-main block">
              {isRtl ? 'تصنيف ونوع المجموعة (Set Kind):' : 'Set Type:'}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  ['vocab', isRtl ? 'مفردات (Vocab)' : 'Vocabulary'],
                  ['verb_group', isRtl ? 'مجموعة أفعال (Verbs)' : 'Verb Group'],
                  ['grammar', isRtl ? 'درس قواعد (Grammar)' : 'Grammar Lesson'],
                  ['mixed', isRtl ? 'مختلطة (كلمات + قواعد/أفعال)' : 'Mixed']
                ] as const
              ).map(([kindId, label]) => (
                <button
                  key={kindId}
                  type="button"
                  onClick={() => setSetKind(kindId)}
                  className={`px-3 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    setKind === kindId
                      ? 'bg-primary text-white border-primary shadow-xs'
                      : 'bg-surface text-text-main border-surface-border hover:border-primary/40'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Metadata Section */}
          <div className="p-4 bg-surface-hover/50 border border-surface-border rounded-2xl grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="text-xs font-bold text-text-muted block mb-1">
                {isRtl ? 'عنوان المجموعة (Title): *' : language === 'de' ? 'Titel des Sets: *' : 'Set Title: *'}
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={setKind === 'grammar' ? 'مثال: Akkusativ – المفعول به' : 'مثال: Tiere und Haustiere'}
                className="w-full px-3 py-2 rounded-xl border border-surface-border bg-surface text-text-main text-xs font-bold focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-text-muted block mb-1">
                {isRtl
                  ? 'اسم المدرس مُنشئ المجموعة: *'
                  : language === 'de'
                  ? 'Name des Lehrers: *'
                  : 'Creator Teacher Name: *'}
              </label>
              <input
                type="text"
                required
                value={creatorTeacherName}
                onChange={(e) => setCreatorTeacherName(e.target.value)}
                placeholder={isRtl ? 'مثال: أ. محمد / Herr Ahmed' : 'Lehrername'}
                className="w-full px-3 py-2 rounded-xl border border-surface-border bg-surface text-text-main text-xs font-bold focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-text-muted block mb-1">
                {isRtl ? 'المستوى الأوروبي (CEFR):' : 'CEFR Level:'}
              </label>
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value as LernstudioLevel)}
                className="w-full px-3 py-2 rounded-xl border border-surface-border bg-surface text-text-main text-xs font-bold focus:outline-none focus:border-primary cursor-pointer"
              >
                <option value="A1">A1</option>
                <option value="A2">A2</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-text-muted block mb-1">
                {isRtl ? 'الكتاب (اختياري):' : 'Book (optional):'}
              </label>
              <select
                value={series}
                onChange={(e) => {
                  setSeries(e.target.value as SeriesId);
                  setEdition('');
                }}
                className="w-full px-3 py-2 rounded-xl border border-surface-border bg-surface text-text-main text-xs font-bold focus:outline-none focus:border-primary cursor-pointer"
              >
                {SERIES_LIST.map((s) => (
                  <option key={s.id} value={s.id}>
                    {isRtl ? s.nameAr : s.nameDe}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-text-muted block mb-1">
                {isRtl ? 'المرحلة (اختياري):' : 'Stage (optional):'}
              </label>
              <select
                value={edition}
                disabled={SERIES_META[series].stages.length === 0}
                onChange={(e) => setEdition(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-surface-border bg-surface text-text-main text-xs font-bold focus:outline-none focus:border-primary cursor-pointer disabled:opacity-50"
              >
                <option value="">{isRtl ? '-- اختر المرحلة --' : '-- Select Stage --'}</option>
                {SERIES_META[series].stages.map((st) => (
                  <option key={st.id} value={st.id}>
                    {isRtl ? st.labelAr : st.labelDe}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-text-muted block mb-1">
                {isRtl ? 'الموضوع (Topic):' : 'Topic:'}
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder={setKind === 'grammar' ? 'Akkusativ / Präsens' : 'مثال: المفردات...'}
                className="w-full px-3 py-2 rounded-xl border border-surface-border bg-surface text-text-main text-xs font-bold focus:outline-none focus:border-primary"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-text-muted block mb-1">
                {isRtl ? 'الصف / المنهج (Grade):' : 'Grade:'}
              </label>
              <select
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-surface-border bg-surface text-text-main text-xs font-bold focus:outline-none focus:border-primary cursor-pointer"
              >
                <option value="">{isRtl ? '-- اختر الصف --' : '-- Select Grade --'}</option>
                {PROGRAM_GRADES.map((g) => (
                  <option key={g.id} value={g.labelAr}>
                    {language === 'ar' ? g.labelAr : language === 'de' ? g.labelDe : g.labelEn}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="text-xs font-bold text-text-muted block mb-1">
                {isRtl ? 'ربط بجروب معين (اختياري):' : 'Assign Group (optional):'}
              </label>
              <select
                value={assignedGroupId}
                onChange={(e) => setAssignedGroupId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-surface-border bg-surface text-text-main text-xs font-bold focus:outline-none focus:border-primary cursor-pointer"
              >
                <option value="">{isRtl ? 'بدون ربط (مستقلة)' : 'None (Independent)'}</option>
                {selectableGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.grade})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-text-muted block mb-1">
                {isRtl ? 'الصعوبة:' : 'Difficulty:'}
              </label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as LernstudioDifficulty)}
                className="w-full px-3 py-2 rounded-xl border border-surface-border bg-surface text-text-main text-xs font-bold"
              >
                <option value="easy">{isRtl ? 'سهل' : 'Easy'}</option>
                <option value="medium">{isRtl ? 'متوسط' : 'Medium'}</option>
                <option value="hard">{isRtl ? 'متقدم' : 'Hard'}</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="text-xs font-bold text-text-muted block mb-1">
                {isRtl ? 'وصف المجموعة (اختياري):' : 'Description (optional):'}
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-surface-border bg-surface text-text-main text-xs font-bold focus:outline-none focus:border-primary"
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-bold text-text-main cursor-pointer self-end pb-2">
              <input
                type="checkbox"
                checked={hasArticles}
                onChange={(e) => setHasArticles(e.target.checked)}
                className="w-4 h-4 cursor-pointer"
              />
              <span>{isRtl ? 'الكلمات بأدوات تعريف (der/die/das)' : 'Words have articles (der/die/das)'}</span>
            </label>
          </div>

          {/* Grammar Content Editor Section */}
          {showGrammarEditor && (
            <div className="p-4 bg-primary/5 border border-primary/25 rounded-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black text-primary flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4" />
                  <span>{isRtl ? 'محتوى درس القواعد (الشرح، القواعد، الأمثلة والتمارين)' : 'Grammar Lesson Content'}</span>
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10.5px] font-bold text-text-muted block mb-1">
                    {isRtl ? 'عنوان الدرس النحوي:' : 'Grammar Lesson Title:'}
                  </label>
                  <input
                    type="text"
                    value={lessonTitle}
                    onChange={(e) => setLessonTitle(e.target.value)}
                    placeholder={title || 'مثال: Der Akkusativ'}
                    className="w-full px-3 py-1.5 rounded-lg border border-surface-border bg-surface text-xs font-bold text-text-main"
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-bold text-text-muted block mb-1">
                    {isRtl ? 'اسم القاعدة بالألمانية:' : 'Grammar Topic (DE):'}
                  </label>
                  <input
                    type="text"
                    value={grammarTopic}
                    onChange={(e) => setGrammarTopic(e.target.value)}
                    dir="ltr"
                    placeholder="Präsens / Akkusativ / Modalverben"
                    className="w-full px-3 py-1.5 rounded-lg border border-surface-border bg-surface text-xs font-bold text-text-main"
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-bold text-text-muted block mb-1">
                    {isRtl ? 'شرح القاعدة بالعربية:' : 'Arabic Explanation:'}
                  </label>
                  <textarea
                    rows={2}
                    value={explanationAr}
                    onChange={(e) => setExplanationAr(e.target.value)}
                    placeholder="اشرح متى وكيف نستخدم هذه القاعدة ببساطة..."
                    className="w-full px-3 py-1.5 rounded-lg border border-surface-border bg-surface text-xs text-text-main"
                  />
                </div>
                <div>
                  <label className="text-[10.5px] font-bold text-text-muted block mb-1">
                    {isRtl ? 'ملخص بالألمانية (اختياري):' : 'German Explanation (optional):'}
                  </label>
                  <textarea
                    rows={2}
                    value={explanationDe}
                    onChange={(e) => setExplanationDe(e.target.value)}
                    dir="ltr"
                    placeholder="Kurze Erklärung auf Deutsch..."
                    className="w-full px-3 py-1.5 rounded-lg border border-surface-border bg-surface text-xs text-text-main"
                  />
                </div>
              </div>

              {setToEdit?.grammarContent?.pageImageRefs && setToEdit.grammarContent.pageImageRefs.length > 0 && (
                <GrammarPageImagesPanel
                  pageImageRefs={setToEdit.grammarContent.pageImageRefs}
                  language={language}
                />
              )}

              {/* Rules */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-text-main">
                    {isRtl ? `القواعد الفرعية (${rules.length}):` : `Rules (${rules.length}):`}
                  </span>
                  <button
                    type="button"
                    onClick={handleAddRule}
                    className="px-2.5 py-1 rounded-lg bg-surface border border-surface-border text-primary text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{isRtl ? 'إضافة قاعدة' : 'Add Rule'}</span>
                  </button>
                </div>
                {rules.map((r, rIdx) => (
                  <div key={r.id || rIdx} className="p-2.5 rounded-xl bg-surface border border-surface-border grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={r.title}
                      onChange={(e) =>
                        setRules((prev) => prev.map((it, i) => (i === rIdx ? { ...it, title: e.target.value } : it)))
                      }
                      placeholder={isRtl ? 'عنوان القاعدة' : 'Rule title'}
                      className="sm:col-span-3 px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs font-bold"
                    />
                    <input
                      type="text"
                      value={r.pattern || ''}
                      onChange={(e) =>
                        setRules((prev) => prev.map((it, i) => (i === rIdx ? { ...it, pattern: e.target.value } : it)))
                      }
                      placeholder="Subjekt + Verb + ..."
                      dir="ltr"
                      className="sm:col-span-3 px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs font-mono"
                    />
                    <input
                      type="text"
                      value={r.summaryAr}
                      onChange={(e) =>
                        setRules((prev) => prev.map((it, i) => (i === rIdx ? { ...it, summaryAr: e.target.value } : it)))
                      }
                      placeholder={isRtl ? 'الشرح المختصر بالعربية' : 'Arabic summary'}
                      className="sm:col-span-5 px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setRules((prev) => prev.filter((_, i) => i !== rIdx))}
                      className="sm:col-span-1 p-1 text-text-muted hover:text-red-500 justify-self-end cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Examples */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-text-main">
                    {isRtl ? `أمثلة تطبيقية (${examples.length}):` : `Examples (${examples.length}):`}
                  </span>
                  <button
                    type="button"
                    onClick={handleAddExample}
                    className="px-2.5 py-1 rounded-lg bg-surface border border-surface-border text-primary text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{isRtl ? 'إضافة مثال' : 'Add Example'}</span>
                  </button>
                </div>
                {examples.map((ex, eIdx) => (
                  <div key={ex.id || eIdx} className="p-2.5 rounded-xl bg-surface border border-surface-border grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                    <input
                      type="text"
                      value={ex.german}
                      onChange={(e) =>
                        setExamples((prev) => prev.map((it, i) => (i === eIdx ? { ...it, german: e.target.value } : it)))
                      }
                      placeholder="Ich habe einen Hund."
                      dir="ltr"
                      className="sm:col-span-6 px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs font-bold"
                    />
                    <input
                      type="text"
                      value={ex.arabic}
                      onChange={(e) =>
                        setExamples((prev) => prev.map((it, i) => (i === eIdx ? { ...it, arabic: e.target.value } : it)))
                      }
                      placeholder="أنا لدي كلب."
                      className="sm:col-span-5 px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setExamples((prev) => prev.filter((_, i) => i !== eIdx))}
                      className="sm:col-span-1 p-1 text-text-muted hover:text-red-500 justify-self-end cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Grammar Exercises */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-text-main">
                    {isRtl ? `تمارين القاعدة (${grammarExercises.length}):` : `Grammar Exercises (${grammarExercises.length}):`}
                  </span>
                  <button
                    type="button"
                    onClick={handleAddGrammarExercise}
                    className="px-2.5 py-1 rounded-lg bg-primary text-white text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>{isRtl ? 'إضافة تمرين قواعد' : 'Add Grammar Exercise'}</span>
                  </button>
                </div>

                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                  {grammarExercises.map((ex, idx) => (
                    <div
                      key={ex.id || idx}
                      className={`p-3 rounded-xl bg-surface border space-y-2 ${
                        ex.isUncertain ? 'border-amber-500/60' : 'border-surface-border'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-black text-primary">#{idx + 1}</span>
                          <select
                            value={ex.type}
                            onChange={(e) =>
                              setGrammarExercises((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, type: e.target.value as GrammarExerciseType } : it
                                )
                              )
                            }
                            className="px-2 py-0.5 rounded-lg border border-surface-border bg-surface-hover text-[11px] font-bold"
                          >
                            {VALID_GRAMMAR_EXERCISE_TYPES.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                          <select
                            value={ex.source || 'original'}
                            onChange={(e) =>
                              setGrammarExercises((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, source: e.target.value as 'original' | 'generated' } : it
                                )
                              )
                            }
                            className="px-2 py-0.5 rounded-lg border border-surface-border bg-surface-hover text-[10.5px] font-bold"
                          >
                            <option value="original">{isRtl ? 'أصلي / يدوي' : 'Original'}</option>
                            <option value="generated">{isRtl ? 'مولّد AI' : 'AI Generated'}</option>
                          </select>
                          {ex.isUncertain && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 text-[10px] font-bold inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              <span>{isRtl ? 'مراجعة مطلوبة' : 'Uncertain'}</span>
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setGrammarExercises((prev) => prev.filter((_, i) => i !== idx))}
                          className="p-1 text-text-muted hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="text-[10px] font-bold text-text-muted block">
                            {isRtl ? 'السؤال / الجملة:' : 'Question:'}
                          </label>
                          <input
                            type="text"
                            value={ex.question}
                            onChange={(e) =>
                              setGrammarExercises((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, question: e.target.value } : it))
                              )
                            }
                            dir="ltr"
                            placeholder="Ich ___ einen Bruder. (haben)"
                            className="w-full px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs font-bold"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-text-muted block">
                            {isRtl ? 'الإجابة الصحيحة:' : 'Correct Answer:'}
                          </label>
                          <input
                            type="text"
                            value={ex.correctAnswer}
                            onChange={(e) =>
                              setGrammarExercises((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, correctAnswer: e.target.value, isUncertain: false } : it
                                )
                              )
                            }
                            dir="ltr"
                            placeholder="habe"
                            className="w-full px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs font-bold"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-text-muted block">
                            {isRtl ? 'الخيارات (افصل بـ | للاختيار من متعدد):' : 'Options (separate with |):'}
                          </label>
                          <input
                            type="text"
                            value={grammarOptionsText[ex.id] ?? (ex.options || []).join(' | ')}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setGrammarOptionsText((prev) => ({ ...prev, [ex.id]: raw }));
                              setGrammarExercises((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, options: parseGrammarOptionsText(raw) } : it
                                )
                              );
                            }}
                            dir="ltr"
                            placeholder="habe | hast | hat | haben"
                            className="w-full px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-text-muted block">
                            {isRtl ? 'تعليل / شرح الحل بالعربية:' : 'Explanation (Ar):'}
                          </label>
                          <input
                            type="text"
                            value={ex.explanationAr || ''}
                            onChange={(e) =>
                              setGrammarExercises((prev) =>
                                prev.map((it, i) => (i === idx ? { ...it, explanationAr: e.target.value } : it))
                              )
                            }
                            placeholder="مع الضمير ich نستخدم habe"
                            className="w-full px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {autoFillHint && (
            <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/30 text-xs font-bold text-primary">
              {autoFillHint}
            </div>
          )}

          {/* Vocabulary / Verb Items Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-xs font-black text-text-main uppercase tracking-wider">
                {setKind === 'grammar'
                  ? isRtl
                    ? `مفردات مساعدة اختيارية (${items.length})`
                    : `Optional Anchor Vocabulary (${items.length})`
                  : isRtl
                  ? `قائمة عناصر المجموعة (${items.length})`
                  : `Items List (${items.length})`}
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleAddItem('noun')}
                  className="px-3 py-1.5 bg-primary-soft hover:bg-primary-soft/80 text-primary rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'إضافة كلمة' : 'Add Word'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddItem('verb')}
                  className="px-3 py-1.5 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 border border-indigo-500/25 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isRtl ? 'إضافة فعل' : 'Add Verb'}</span>
                </button>
              </div>
            </div>

            {items.length === 0 ? (
              <p className="text-[11px] text-text-muted p-3 rounded-xl border border-dashed border-surface-border">
                {isRtl
                  ? 'مجموعة القواعد هذه لا تعتمد على قائمة مفردات (items: []). يمكنك حفظها مباشرة أو إضافة مفردات اختيارية.'
                  : 'This grammar set works directly with rules & exercises without requiring vocabulary items.'}
              </p>
            ) : (
              <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                {items.map((item, idx) => {
                  const isVerb =
                    item.wordType === 'verb' ||
                    Boolean(item.verbId) ||
                    Boolean(item.conjugation && Object.values(item.conjugation).some(Boolean));

                  return (
                    <div
                      key={item.id}
                      className="p-3 bg-surface border border-surface-border rounded-2xl space-y-2.5 relative group"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-surface-border/40 pb-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-black text-primary">#{idx + 1}</span>
                          <select
                            value={item.wordType || (isVerb ? 'verb' : 'noun')}
                            onChange={(e) => {
                              const nextType = e.target.value as LernstudioWordType;
                              handleUpdateItem(idx, {
                                wordType: nextType,
                                ...(nextType === 'verb' && !item.conjugation
                                  ? { conjugation: { ...EMPTY_CONJUGATION } }
                                  : {})
                              });
                            }}
                            className="min-h-[44px] px-2 py-0.5 rounded-lg border border-surface-border bg-surface-hover text-[11px] font-bold text-text-main cursor-pointer"
                          >
                            <option value="noun">{isRtl ? 'اسم / مفردة' : 'Noun / Word'}</option>
                            <option value="verb">{isRtl ? 'فعل (Verb)' : 'Verb'}</option>
                            <option value="adjective">{isRtl ? 'صفة' : 'Adjective'}</option>
                            <option value="phrase">{isRtl ? 'عبارة' : 'Phrase'}</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => handleAutoFillFromVerbLibrary(idx)}
                            className="min-h-[44px] px-2 py-0.5 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary text-[10.5px] font-bold cursor-pointer inline-flex items-center gap-1"
                          >
                            <Wand2 className="w-3 h-3" />
                            <span>{isRtl ? 'ملء من مكتبة الأفعال' : 'Auto-fill Verb'}</span>
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(idx)}
                          disabled={setKind !== 'grammar' && setKind !== 'mixed' && items.length <= 1}
                          className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-1 text-text-muted hover:text-red-500 disabled:opacity-30 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="text-[10px] font-bold text-text-muted block">
                            {isVerb
                              ? isRtl
                                ? 'مصدر الفعل (Infinitiv): *'
                                : 'Infinitive: *'
                              : isRtl
                              ? 'الكلمة بالألمانية (German): *'
                              : 'German Word: *'}
                          </label>
                          <input
                            type="text"
                            value={item.german}
                            onChange={(e) => handleUpdateItem(idx, { german: e.target.value })}
                            placeholder={isVerb ? 'einkaufen' : 'die Katze'}
                            dir="ltr"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-surface-border bg-surface text-text-main text-xs font-bold ltr"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-bold text-text-muted block">
                            {isRtl ? 'الترجمة بالعربية: *' : 'Arabic Translation: *'}
                          </label>
                          <input
                            type="text"
                            value={item.arabic}
                            onChange={(e) => handleUpdateItem(idx, { arabic: e.target.value })}
                            placeholder={isVerb ? 'يتسوق' : 'القطة'}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-surface-border bg-surface text-text-main text-xs font-bold"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-bold text-text-muted block">
                            {!isVerb ? (isRtl ? 'الجمع (Plural):' : 'Plural:') : isRtl ? 'حرف الجر:' : 'Preposition:'}
                          </label>
                          <input
                            type="text"
                            value={!isVerb ? item.plural || '' : item.preposition || ''}
                            onChange={(e) =>
                              handleUpdateItem(
                                idx,
                                !isVerb ? { plural: e.target.value } : { preposition: e.target.value }
                              )
                            }
                            dir="ltr"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-surface-border bg-surface text-text-main text-xs font-bold ltr"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-bold text-text-muted block">
                            {isRtl ? 'جملة مثال بالألمانية:' : 'Example (DE):'}
                          </label>
                          <input
                            type="text"
                            value={item.exampleSentenceGerman || ''}
                            onChange={(e) => handleUpdateItem(idx, { exampleSentenceGerman: e.target.value })}
                            dir="ltr"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-surface-border bg-surface text-text-main text-xs font-bold ltr"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-bold text-text-muted block">
                            {isRtl ? 'ترجمة جملة المثال:' : 'Example (AR):'}
                          </label>
                          <input
                            type="text"
                            value={item.exampleSentenceArabic || ''}
                            onChange={(e) => handleUpdateItem(idx, { exampleSentenceArabic: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-surface-border bg-surface text-text-main text-xs font-bold"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-bold text-text-muted block">Emoji:</label>
                          <input
                            type="text"
                            value={item.emoji || ''}
                            onChange={(e) => handleUpdateItem(idx, { emoji: e.target.value })}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-surface-border bg-surface text-text-main text-xs font-bold text-center"
                          />
                        </div>
                      </div>

                      {isVerb && (
                        <div className="p-2.5 rounded-xl bg-surface-hover/70 border border-surface-border space-y-1.5">
                          <span className="text-[10.5px] font-black text-primary block">
                            {isRtl ? 'تصريف المضارع (Präsens):' : 'Präsens Conjugation:'}
                          </span>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" dir="ltr">
                            {(
                              [
                                ['ich', 'ich'],
                                ['du', 'du'],
                                ['er_sie_es', 'er / sie / es'],
                                ['wir', 'wir'],
                                ['ihr', 'ihr'],
                                ['sie_Sie', 'sie / Sie']
                              ] as const
                            ).map(([slot, label]) => (
                              <div key={slot} className="flex items-center gap-1.5">
                                <span className="text-[10px] font-bold text-text-muted w-16 shrink-0">{label}</span>
                                <input
                                  type="text"
                                  value={item.conjugation?.[slot] || ''}
                                  onChange={(e) => handleUpdateConjugation(idx, slot, e.target.value)}
                                  className="flex-1 min-w-0 px-2 py-1 rounded-md border border-surface-border bg-surface text-text-main text-xs font-bold"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-surface-border">
            <button
              type="button"
              onClick={() => void handleRequestClose()}
              className="px-4 py-2 bg-surface hover:bg-surface-hover border border-surface-border text-text-main rounded-xl text-xs font-bold cursor-pointer"
            >
              {isRtl ? 'إلغاء' : language === 'de' ? 'Abbrechen' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="px-6 py-2 bg-primary text-white rounded-xl text-xs font-black shadow-md cursor-pointer inline-flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              <span>{isRtl ? 'حفظ المجموعة' : language === 'de' ? 'Set speichern' : 'Save Set'}</span>
            </button>
          </div>
        </form>
      </div>
    </DrillInPageShell>
  );
};
