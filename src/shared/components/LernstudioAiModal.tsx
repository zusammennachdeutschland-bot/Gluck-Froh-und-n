import React, { useEffect, useState } from 'react';
import { DrillInPageShell } from './DrillInPageShell';
import {
  GrammarExercise,
  GrammarExerciseType,
  LernstudioDifficulty,
  LernstudioItem,
  LernstudioLevel,
  LernstudioSet,
  LernstudioSetKind,
  LernstudioWordType
} from '../../types/lernstudio';
import {
  generateLernstudioPrompt,
  generateUniversalSmartLernstudioPrompt,
  resolveSetKindFromContent,
  validateAndParseLernstudioJson,
  validateLernstudioSetForWorksheet
} from '../../utils/lernstudioAiUtils';
import { auth } from '../firebaseCloudSync';
import {
  AI_APPCHECK_AR,
  AI_NOT_CONFIGURED_AR,
  AI_QUOTA_AR,
  extractLernstudioSetFromImages,
  getTodayAiExtractionCount,
  isAiLogicAppCheckError,
  isAiLogicNotConfiguredError,
  isAiLogicQuotaError
} from '../../services/aiLogicService';
import {
  normalizeGrammarContent,
  normalizeLernstudioSet,
  stripHeavyGrammarMediaForSync,
  VALID_GRAMMAR_EXERCISE_TYPES
} from '../grammarEngine';
import { deletePageImageRecord } from '../lernstudioPageImageStore';
import { partitionSaveableSetItems } from '../lernstudioVocabularyAdapter';
import {
  applyGrammarExampleEdit,
  applyGrammarExerciseEdit,
  applyGrammarRuleEdit,
  applySetItemGermanEdit,
  parseGrammarOptionsText
} from './LernstudioSetEditorModal';
import { inAppConfirm } from '../inAppDialog';
import { SERIES_LIST, SERIES_META, isSeriesId } from '../seriesMeta';
import {
  IMAGE_DECODE_MAX_EDGE_PX,
  IMAGE_DECODE_MAX_PIXELS,
  isImageDimensionWithinDecodeCap,
  probeBlobImageDimensions,
  scaledDimensions
} from '../../utils/fileImportGuards';

export type GrammarExtractionExerciseMode = 'original_only' | 'original_and_similar';
export interface ExtractionPageInput {
  id?: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  pageOrder?: number;
}

/** Review20 #16: supported page-image types + compression bounds. */
export const EXTRACTION_IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';
export const MAX_EXTRACTION_IMAGE_DIMENSION = 1600;
/** Pass9 #5: raw byte cap per page photo (same 15 MiB as the
 * student-document surface) — extraction previously decoded files
 * of any size at full resolution. */
export const MAX_EXTRACTION_IMAGE_BYTES = 15 * 1024 * 1024;
export const MAX_EXTRACTION_IMAGE_DATAURL_CHARS = 1_400_000;
export function computeExtractionImageSize(
  width: number,
  height: number,
  maxDimension: number = MAX_EXTRACTION_IMAGE_DIMENSION
): { width: number; height: number } {
  // R23 R15: NaN/Infinity dimensions (corrupt header probe) produced
  // NaN canvas sizes; a junk cap fell back to the default bound.
  const cap = Number.isFinite(maxDimension) && maxDimension > 0
    ? maxDimension : MAX_EXTRACTION_IMAGE_DIMENSION;
  const safeDim = (v: number) => (Number.isFinite(v) && v > 0 ? v : 1);
  // An infinite edge dominates the aspect: it takes the cap and the
  // other edge collapses to the 1px floor.
  const w = width === Infinity ? cap : height === Infinity ? 1 : safeDim(width);
  const h = height === Infinity ? cap : width === Infinity ? 1 : safeDim(height);
  const scale = Math.min(1, cap / Math.max(1, w, h));
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale))
  };
}

/**
 * Review20 pass2 #10: some Android galleries report a valid JPEG as
 * `image/jpg` or with an empty type. Accept those (the decode below is
 * the real validity check and everything is re-encoded to JPEG);
 * HEIC and friends stay rejected by name.
 */
export function isAcceptedExtractionImageFile(file: { name?: string; type?: string }): boolean {
  // R23 R15: some galleries append parameters ('image/jpeg; ...');
  // a padded filename ('photo.JPG ') was rejected, a bare '.jpg'
  // dotfile accepted.
  const type = String(file?.type || '').trim().toLowerCase().split(';')[0].trim();
  if (type === 'image/jpg') return true;
  if (EXTRACTION_IMAGE_ACCEPT.split(',').includes(type)) return true;
  if (!type) return /[^.\s]\.((jpe?g|png|webp))$/i.test(String(file?.name || '').trim());
  return false;
}

/**
 * Pass9 #5: byte + decoded-dimension gate BEFORE any decode. A
 * small solid-colour panorama PNG (20000x5000, a few hundred KB)
 * full-decoded to hundreds of MB in createImageBitmap before the
 * 1600px bound applied, and there was no byte cap at all. Returns
 * a trilingual rejection naming the file, or null when the file
 * may be decoded (resized, when the header dimensions are known).
 */
export async function extractionImageRejection(
  file: File
): Promise<{ error: string; dims: { width: number; height: number } | null } | { error: null; dims: { width: number; height: number } | null }> {
  if (!(file.size > 0) || file.size > MAX_EXTRACTION_IMAGE_BYTES) {
    const maxMb = Math.round(MAX_EXTRACTION_IMAGE_BYTES / 1024 / 1024);
    return {
      error:
        `الصورة «${file.name}» كبيرة جدًا (${(file.size / 1024 / 1024).toFixed(1)} ميجا) — الحد الأقصى ${maxMb} ميجا للصورة الواحدة. ` +
        `Image "${file.name}" is too large (${(file.size / 1024 / 1024).toFixed(1)} MB) — max ${maxMb} MB per image. ` +
        `Bild „${file.name}" ist zu groß (${(file.size / 1024 / 1024).toFixed(1)} MB) — max. ${maxMb} MB pro Bild.`,
      dims: null
    };
  }
  const dims = await probeBlobImageDimensions(file);
  if (dims && !isImageDimensionWithinDecodeCap(dims)) {
    return {
      error:
        `أبعاد الصورة «${file.name}» كبيرة جدًا (${dims.width}×${dims.height}) — الحد الأقصى ${IMAGE_DECODE_MAX_EDGE_PX} بكسل للضلع و${Math.round(IMAGE_DECODE_MAX_PIXELS / 1000000)} مليون بكسل إجمالاً، اختر صورة أصغر أبعادًا. ` +
        `Image "${file.name}" dimensions too large (${dims.width}x${dims.height}) — max ${IMAGE_DECODE_MAX_EDGE_PX}px per edge and ${Math.round(IMAGE_DECODE_MAX_PIXELS / 1000000)} megapixels total, pick a smaller-dimension image. ` +
        `Bildabmessungen von „${file.name}" zu groß (${dims.width}x${dims.height}) — max. ${IMAGE_DECODE_MAX_EDGE_PX}px pro Kante und ${Math.round(IMAGE_DECODE_MAX_PIXELS / 1000000)} Megapixel insgesamt, bitte ein Bild mit kleineren Abmessungen wählen.`,
      dims
    };
  }
  return { error: null, dims };
}

export async function preparePageImagesForExtraction(files: File[], startIndex: number) {
  const inputs: ExtractionPageInput[] = [];
  // Review20 pass2 #10: one bad file must not fail the whole batch —
  // collect per-file errors and keep the images that worked.
  const errors: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (!isAcceptedExtractionImageFile(file)) {
      errors.push(
        `الصورة «${file.name}» بصيغة غير مدعومة (${file.type || 'غير معروفة'}) — استخدم JPG أو PNG أو WebP.`
      );
      continue;
    }
    // Pass9 #5: byte + dimension gate before decode (see above).
    const rejection = await extractionImageRejection(file);
    if (rejection.error) {
      errors.push(rejection.error);
      continue;
    }
    // Decode + downscale + recompress: six raw camera photos used to go
    // out as one huge base64 request. When the header dimensions are
    // known and exceed the target edge, decode RESIZED so no
    // full-resolution bitmap is materialized.
    const probedDims = rejection.dims;
    const bitmap = probedDims && Math.max(probedDims.width, probedDims.height) > MAX_EXTRACTION_IMAGE_DIMENSION
      ? await createImageBitmap(file, {
          resizeWidth: scaledDimensions(probedDims.width, probedDims.height, MAX_EXTRACTION_IMAGE_DIMENSION).width,
          resizeHeight: scaledDimensions(probedDims.width, probedDims.height, MAX_EXTRACTION_IMAGE_DIMENSION).height,
          resizeQuality: 'high'
        }).catch(() => createImageBitmap(file).catch(() => null))
      : await createImageBitmap(file).catch(() => null);
    if (!bitmap) {
      errors.push(`تعذّرت قراءة الصورة «${file.name}» — جرّب صورة JPG أو PNG أخرى.`);
      continue;
    }
    let { width, height } = computeExtractionImageSize(bitmap.width, bitmap.height);
    let dataUrl = '';
    for (let attempt = 0; attempt < 4; attempt++) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        errors.push('تعذّر ضغط الصورة على هذا الجهاز.');
        break;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);
      dataUrl = canvas.toDataURL('image/jpeg', attempt === 0 ? 0.82 : 0.7);
      if (dataUrl.length <= MAX_EXTRACTION_IMAGE_DATAURL_CHARS) break;
      width = Math.max(1, Math.round(width * 0.75));
      height = Math.max(1, Math.round(height * 0.75));
    }
    bitmap.close?.();
    if (!dataUrl) continue; // compression error already recorded
    if (dataUrl.length > MAX_EXTRACTION_IMAGE_DATAURL_CHARS) {
      errors.push(`الصورة «${file.name}» كبيرة جداً حتى بعد الضغط — صوّرها بدقة أقل.`);
      continue;
    }
    inputs.push({
      id: `page_${Date.now()}_${i}`,
      fileName: file.name,
      mimeType: 'image/jpeg',
      dataUrl,
      pageOrder: startIndex + i
    });
  }
  return { inputs, errors };
}
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  ClipboardPaste,
  Copy,
  Download,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';

/**
 * Scrollable words preview for a pasted set (Smart AI modal, Step 2).
 * Rendered from the parsed set only — grammar rules/exercises are NOT
 * listed here; they stay a count line in the green validation card above.
 * Items without an arabic value show their german text only.
 */
export function AiSetWordsPreviewList({
  items,
  isRtl = false
}: {
  items: LernstudioItem[];
  isRtl?: boolean;
}) {
  if (!items || items.length === 0) return null;
  return (
    <div className="rounded-xl border border-surface-border bg-surface overflow-hidden">
      <div className="max-h-40 overflow-y-auto divide-y divide-surface-border">
        {items.map((item, index) => (
          <div key={item.id || `${item.german}-${index}`} className="px-3 py-2">
            <div dir="ltr" className="text-xs font-bold text-text-main text-left">
              {item.german}
            </div>
            {item.arabic?.trim() ? (
              <div dir="rtl" className="text-[11px] text-text-muted text-right">
                {item.arabic}
              </div>
            ) : null}
          </div>
        ))}
      </div>
      <div className="px-3 py-1.5 text-[10px] text-text-muted text-center border-t border-surface-border">
        {isRtl ? 'مرّر لعرض كل الكلمات' : 'Scroll to see all'}
      </div>
    </div>
  );
}

interface Props {
  isOpen: boolean;
  teacherName?: string;
  language?: string;
  initialTab?: 'generate' | 'import' | 'from_images';
  /** FIX165 #12: folder the teacher created from — new sets inherit it
   * when the import/extraction itself carries no book/grade. */
  initialSeries?: string;
  initialEdition?: string;
  initialGrade?: string;
  onClose: () => void;
  onImportSet: (newSet: LernstudioSet) => void;
}

export const LernstudioAiModal: React.FC<Props> = ({
  isOpen,
  teacherName,
  language = 'ar',
  initialTab = 'generate',
  initialSeries,
  initialEdition,
  initialGrade,
  onClose,
  onImportSet
}) => {
  const defaultCreatorName = teacherName?.trim() || auth?.currentUser?.displayName?.trim() || '';
  const [activeTab, setActiveTab] = useState<'simple' | 'from_images'>(
    initialTab === 'from_images' ? 'from_images' : 'simple'
  );

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab === 'from_images' ? 'from_images' : 'simple');
    }
  }, [isOpen, initialTab]);

  // Universal Smart Prompt State
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [clipboardError, setClipboardError] = useState<string | null>(null);
  const [showPromptText, setShowPromptText] = useState(false);

  // Importer State
  const [pastedJson, setPastedJson] = useState('');
  const [creatorTeacherName, setCreatorTeacherName] = useState(defaultCreatorName);
  const [importError, setImportError] = useState<string | null>(null);
  const [parsedPreview, setParsedPreview] = useState<Partial<LernstudioSet> | null>(null);
  const [validationInfo, setValidationInfo] = useState<{ warnings: string[]; repairedCount: number } | null>(null);
  // FIX165 #3: raw pipe-separated text per draft exercise field — the
  // join/split/trim/filter controlled value ate the separator typed.
  const [draftPipeText, setDraftPipeText] = useState<Record<string, string>>({});

  // Image-to-Set Extractor State — general set creation from photos:
  // camera capture or gallery upload (1–6 pages), any set kind.
  const [level, setLevel] = useState<LernstudioLevel>('A1');
  const [difficulty] = useState<LernstudioDifficulty>('medium');
  const [uploadedPages, setUploadedPages] = useState<ExtractionPageInput[]>([]);
  const [grammarTitleInput, setGrammarTitleInput] = useState('');
  const [grammarTopicInput, setGrammarTopicInput] = useState('');
  const [exerciseMode, setExerciseMode] = useState<GrammarExtractionExerciseMode>('original_and_similar');
  // 'auto' = detect the best set kind from the photos (default).
  const [targetImageSetKind, setTargetImageSetKind] = useState<'auto' | LernstudioSetKind>('auto');
  const [isPreparingImages, setIsPreparingImages] = useState(false);
  const [isExtractingImages, setIsExtractingImages] = useState(false);
  const [extractionError, setExtractionError] = useState<string | null>(null);
  const [extractionWarnings, setExtractionWarnings] = useState<string[]>([]);
  const [extractedDraft, setExtractedDraft] = useState<LernstudioSet | null>(null);
  const [copiedVisionFallbackPrompt, setCopiedVisionFallbackPrompt] = useState(false);
  // Quota fallback: set when the free daily limit (429) is hit. The banner
  // then offers a one-tap switch to the manual paste tab (prompt auto-copied).
  const [quotaFallback, setQuotaFallback] = useState(false);
  // Info only — today's extraction request count, never a block.
  const [todayAiCount, setTodayAiCount] = useState<number>(() => getTodayAiExtractionCount());

  if (!isOpen) return null;

  const isRtl = language === 'ar';

  const generatedPrompt = generateUniversalSmartLernstudioPrompt(
    creatorTeacherName.trim() || defaultCreatorName || undefined
  );

  const handleCopyPrompt = async () => {
    // Army23: only claim "copied" after the write actually resolves.
    try {
      await navigator.clipboard.writeText(generatedPrompt);
      setClipboardError(null);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 3000);
    } catch {
      setCopiedPrompt(false);
      setClipboardError(
        isRtl
          ? 'تعذّر النسخ التلقائي — اعرض نص البرومبت وانسخه يدويًا.'
          : 'Automatic copy failed — show the prompt text and copy it manually.'
      );
      setShowPromptText(true);
    }
  };

  const evaluateJsonInput = (rawText: string) => {
    setPastedJson(rawText);
    setImportError(null);
    setValidationInfo(null);

    if (!rawText.trim()) {
      setParsedPreview(null);
      return null;
    }

    const result = validateAndParseLernstudioJson(rawText);
    if (result.success && result.data) {
      const valRes = validateLernstudioSetForWorksheet(result.data);
      setParsedPreview(valRes.repairedSet);
      if (valRes.repairedSet.createdByTeacherName?.trim() && !creatorTeacherName.trim()) {
        setCreatorTeacherName(valRes.repairedSet.createdByTeacherName.trim());
      }
      setValidationInfo({
        // Review20 pass2 #8: import truncation warnings (caps) show
        // in the preview alongside worksheet-validation warnings.
        warnings: [...(result.warnings || []), ...valRes.warnings],
        repairedCount: valRes.repairedCount
      });
      return valRes.repairedSet;
    } else {
      setParsedPreview(null);
      setImportError(result.error || (isRtl ? 'تنسيق الكود غير مكتمل أو غير صالح.' : 'Invalid JSON format.'));
      return null;
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const clipText = await navigator.clipboard.readText();
      if (clipText) {
        setClipboardError(null);
        evaluateJsonInput(clipText);
      } else {
        setClipboardError(
          isRtl ? 'الحافظة فاضية — انسخ الكود الأول أو الصقه يدويًا.' : 'Clipboard is empty — copy the code first or paste manually.'
        );
      }
    } catch {
      setClipboardError(
        isRtl
          ? 'تعذّرت قراءة الحافظة — الصق الكود يدويًا في الخانة.'
          : 'Could not read the clipboard — paste the code manually.'
      );
    }
  };

  const handleConfirmImport = () => {
    const targetPreview = parsedPreview || evaluateJsonInput(pastedJson);
    if (!targetPreview) return;

    const hasVocab = Array.isArray(targetPreview.items) && targetPreview.items.length > 0;
    const hasGrammar =
      Boolean(targetPreview.grammarContent) ||
      (Array.isArray(targetPreview.customExercises) && targetPreview.customExercises.length > 0);
    if (!hasVocab && !hasGrammar) return;

    const resolvedTeacherName =
      creatorTeacherName.trim() ||
      (targetPreview as any).createdByTeacherName?.trim() ||
      teacherName?.trim() ||
      auth?.currentUser?.displayName?.trim() ||
      undefined;

    const fullSet: LernstudioSet = stripHeavyGrammarMediaForSync(
      normalizeLernstudioSet({
        id: `set_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        title: targetPreview.title || (isRtl ? 'مجموعة مستوردة' : 'Imported Set'),
        topic: targetPreview.topic || targetPreview.title || 'ألماني',
        grade: targetPreview.grade || initialGrade || undefined,
        level: targetPreview.level || 'A1',
        // FIX165 #12: creating from inside a folder inherits it when
        // the pasted set carries no book of its own.
        series:
          targetPreview.series && targetPreview.series !== 'general'
            ? targetPreview.series
            : initialSeries || targetPreview.series || 'general',
        edition:
          targetPreview.edition ||
          (initialSeries && (!targetPreview.series || targetPreview.series === 'general')
            ? initialEdition
            : undefined),
        difficulty: targetPreview.difficulty || 'medium',
        setKind: targetPreview.setKind,
        // Army-learning #5: paste-import must keep what the parser kept —
        // translations, verb linkage and folder/category identity.
        ...(targetPreview.titleTranslations ? { titleTranslations: targetPreview.titleTranslations } : {}),
        ...(targetPreview.topicTranslations ? { topicTranslations: targetPreview.topicTranslations } : {}),
        ...(targetPreview.descriptionTranslations
          ? { descriptionTranslations: targetPreview.descriptionTranslations }
          : {}),
        ...(targetPreview.category ? { category: targetPreview.category } : {}),
        ...(targetPreview.verbIds?.length ? { verbIds: targetPreview.verbIds } : {}),
        ...(targetPreview.basedOnBuiltinGroupId
          ? { basedOnBuiltinGroupId: targetPreview.basedOnBuiltinGroupId }
          : {}),
        contentOrigin: 'teacher_created',
        hasArticles: targetPreview.hasArticles,
        sentenceBuilderSupported: targetPreview.sentenceBuilderSupported,
        ...(resolvedTeacherName ? { createdByTeacherName: resolvedTeacherName } : {}),
        description: targetPreview.description || `مجموعة ${targetPreview.title || ''}`,
        items: targetPreview.items || [],
        customExercises: targetPreview.customExercises,
        grammarContent: targetPreview.grammarContent,
        createdAt: new Date().toISOString(),
        updatedAt: Date.now()
      })
    );

    onImportSet(fullSet);
    onClose();
  };

  const handlePageFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const remainingSlots = Math.max(0, 6 - uploadedPages.length);
    const allFiles = Array.from(fileList);
    const chosen = allFiles.slice(0, remainingSlots);
    e.target.value = '';
    // Team10 real 2026-12-22: selecting 8 page photos kept 6 and
    // silently dropped 2 (and selecting more at 6/6 did nothing at
    // all) — extraction then missed pages the teacher thought were in.
    const droppedFiles = allFiles.length - chosen.length;
    const droppedMsg = droppedFiles > 0
      ? (isRtl
          ? `الاستخراج بياخد 6 صور بالكتير — ${droppedFiles} صورة من اللي اخترتها ما اتضافتش. اعملها في مجموعة تانية لو محتاجها.`
          : `Extraction takes at most 6 page photos — ${droppedFiles} of the selected photos were not added. Put them in a second set if you need them.`)
      : '';
    if (droppedMsg) setExtractionError(droppedMsg);
    if (chosen.length === 0) return;

    setIsPreparingImages(true);
    if (!droppedMsg) setExtractionError(null);
    try {
      const { inputs, errors } = await preparePageImagesForExtraction(chosen, uploadedPages.length + 1);
      if (inputs.length > 0) {
        setUploadedPages((prev) =>
          [...prev, ...inputs].map((p, idx) => ({ ...p, pageOrder: idx + 1 }))
        );
      }
      // Partial success is shown, not hidden: good pages are kept and
      // the rejected ones are named (kept alongside the >6 drop note).
      if (errors.length > 0) {
        setExtractionError([droppedMsg, ...errors].filter(Boolean).join(' '));
      }
    } catch (err: any) {
      setExtractionError(
        err?.message ||
          (isRtl ? 'تعذرت قراءة وضغط الصور المختارة.' : 'Failed to read and compress selected images.')
      );
    } finally {
      setIsPreparingImages(false);
    }
  };

  const handleMovePage = (idx: number, direction: -1 | 1) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= uploadedPages.length) return;
    setUploadedPages((prev) => {
      const next = [...prev];
      const temp = next[idx];
      next[idx] = next[targetIdx];
      next[targetIdx] = temp;
      return next.map((p, order) => ({ ...p, pageOrder: order + 1 }));
    });
  };

  const handleRemovePage = (idx: number) => {
    const target = uploadedPages[idx];
    if (target?.id) {
      deletePageImageRecord(target.id).catch(() => {});
    }
    setUploadedPages((prev) =>
      prev.filter((_, i) => i !== idx).map((p, order) => ({ ...p, pageOrder: order + 1 }))
    );
  };

  const handleExtractSetFromImages = async () => {
    if (uploadedPages.length === 0 || isExtractingImages) return;
    setIsExtractingImages(true);
    setExtractionError(null);
    setExtractionWarnings([]);
    setExtractedDraft(null);
    setQuotaFallback(false);

    try {
      // All pages (max 6) go in ONE generateContent call — one quota unit.
      const pages = uploadedPages.slice(0, 6).map((p) => {
        const commaIdx = p.dataUrl.indexOf(',');
        const base64Data =
          p.dataUrl.startsWith('data:') && commaIdx >= 0 ? p.dataUrl.slice(commaIdx + 1) : p.dataUrl;
        return { mimeType: p.mimeType || 'image/jpeg', base64Data };
      });

      const { draft, warnings } = await extractLernstudioSetFromImages(
        pages,
        generatedPrompt,
        {
          title: grammarTitleInput.trim() || undefined,
          topic: grammarTopicInput.trim() || undefined,
          level,
          difficulty,
          // 'auto' = let the model detect the kind from the photos.
          setKind: targetImageSetKind === 'auto' ? undefined : targetImageSetKind,
          teacherName: creatorTeacherName.trim() || defaultCreatorName || undefined,
          // Grammar exercises only make sense for grammar-bearing sets.
          exerciseMode:
            targetImageSetKind === 'vocab' || targetImageSetKind === 'verb_group'
              ? undefined
              : exerciseMode
        }
      );

      // Draft only — nothing is imported here. The teacher reviews/edits the
      // draft below and only handleSaveExtractedDraft imports it.
      // FIX165 #12: inherit the folder created from (draft book/grade
      // selects still let the teacher change it before saving).
      setDraftPipeText({});
      setExtractedDraft({
        ...draft,
        ...(!draft.series || draft.series === 'general'
          ? {
              ...(initialSeries ? { series: initialSeries } : {}),
              ...(initialSeries && initialEdition ? { edition: initialEdition } : {})
            }
          : {}),
        ...(draft.grade ? {} : initialGrade ? { grade: initialGrade } : {})
      });
      setExtractionWarnings(warnings);
    } catch (err: any) {
      if (isAiLogicQuotaError(err)) {
        setExtractionError(AI_QUOTA_AR);
        setQuotaFallback(true);
        // Copy the prompt automatically so the paste tab is ready to use.
        try {
          await navigator.clipboard.writeText(generatedPrompt);
        } catch {
          // Clipboard unavailable; the banner button still copies on tap.
        }
      } else if (isAiLogicAppCheckError(err)) {
        setExtractionError(AI_APPCHECK_AR);
      } else if (isAiLogicNotConfiguredError(err)) {
        setExtractionError(AI_NOT_CONFIGURED_AR);
      } else {
        setExtractionError(
          err?.message ||
            (isRtl
              ? 'تعذّر الاستخراج التلقائي — حاول مرة أخرى أو استخدم لصق الكود اليدوي.'
              : 'Automatic extraction failed — try again or use manual code paste.')
        );
      }
    } finally {
      // Never spin forever: the service enforces a 120s timeout.
      setIsExtractingImages(false);
      setTodayAiCount(getTodayAiExtractionCount());
    }
  };

  // One-tap quota fallback: copy the prompt and switch to the paste tab.
  const handleQuotaFallbackToPaste = async () => {
    try {
      await navigator.clipboard.writeText(generatedPrompt);
    } catch {
      // Clipboard unavailable; user can still copy from the paste tab.
    }
    setActiveTab('simple');
  };

  const handleCopyVisionFallbackPrompt = async () => {
    const prompt = generateLernstudioPrompt({
      topic:
        grammarTopicInput.trim() ||
        grammarTitleInput.trim() ||
        'استخراج مجموعة تعلّم من صور صفحات الكتاب المرفقة',
      level,
      difficulty,
      itemCount: 'auto',
      teacherName: creatorTeacherName.trim() || defaultCreatorName || undefined,
      setMode: 'auto'
    });
    try {
      await navigator.clipboard.writeText(prompt);
      setClipboardError(null);
      setCopiedVisionFallbackPrompt(true);
      setTimeout(() => setCopiedVisionFallbackPrompt(false), 2500);
    } catch {
      setCopiedVisionFallbackPrompt(false);
      setClipboardError(
        isRtl ? 'تعذّر النسخ التلقائي — انسخ البرومبت يدويًا.' : 'Automatic copy failed — copy the prompt manually.'
      );
    }
  };

  const handleUpdateDraftExercise = (idx: number, patch: Partial<GrammarExercise>) => {
    if (!extractedDraft?.grammarContent) return;
    const nextExercises = extractedDraft.grammarContent.exercises.map((ex, i) =>
      i === idx ? applyGrammarExerciseEdit(ex, patch) : ex
    );
    setExtractedDraft({
      ...extractedDraft,
      grammarContent: {
        ...extractedDraft.grammarContent,
        exercises: nextExercises
      }
    });
  };

  const handleRemoveDraftExercise = (idx: number) => {
    if (!extractedDraft?.grammarContent) return;
    setExtractedDraft({
      ...extractedDraft,
      grammarContent: {
        ...extractedDraft.grammarContent,
        exercises: extractedDraft.grammarContent.exercises.filter((_, i) => i !== idx)
      }
    });
  };

  const handleAddDraftExercise = () => {
    if (!extractedDraft?.grammarContent) return;
    const newEx: GrammarExercise = {
      id: `gexq_manual_${Date.now()}`,
      type: 'multiple_choice',
      question: '',
      options: ['', '', ''],
      correctAnswer: '',
      explanationAr: '',
      source: 'original'
    };
    setExtractedDraft({
      ...extractedDraft,
      grammarContent: {
        ...extractedDraft.grammarContent,
        exercises: [...extractedDraft.grammarContent.exercises, newEx]
      }
    });
  };

  const handleAddDraftRule = () => {
    if (!extractedDraft?.grammarContent) return;
    setExtractedDraft({
      ...extractedDraft,
      grammarContent: {
        ...extractedDraft.grammarContent,
        rules: [
          ...extractedDraft.grammarContent.rules,
          { id: `rule_manual_${Date.now()}`, title: '', pattern: '', summaryAr: '' }
        ]
      }
    });
  };

  const handleUpdateDraftRule = (idx: number, patch: Partial<{ title: string; pattern: string; summaryAr: string }>) => {
    if (!extractedDraft?.grammarContent) return;
    setExtractedDraft({
      ...extractedDraft,
      grammarContent: {
        ...extractedDraft.grammarContent,
        rules: extractedDraft.grammarContent.rules.map((r, i) => (i === idx ? applyGrammarRuleEdit(r, patch) : r))
      }
    });
  };

  const handleRemoveDraftRule = (idx: number) => {
    if (!extractedDraft?.grammarContent) return;
    setExtractedDraft({
      ...extractedDraft,
      grammarContent: {
        ...extractedDraft.grammarContent,
        rules: extractedDraft.grammarContent.rules.filter((_, i) => i !== idx)
      }
    });
  };

  const handleAddDraftExample = () => {
    if (!extractedDraft?.grammarContent) return;
    setExtractedDraft({
      ...extractedDraft,
      grammarContent: {
        ...extractedDraft.grammarContent,
        examples: [
          ...extractedDraft.grammarContent.examples,
          { id: `gex_manual_${Date.now()}`, german: '', arabic: '' }
        ]
      }
    });
  };

  const handleUpdateDraftExample = (idx: number, patch: Partial<{ german: string; arabic: string }>) => {
    if (!extractedDraft?.grammarContent) return;
    setExtractedDraft({
      ...extractedDraft,
      grammarContent: {
        ...extractedDraft.grammarContent,
        examples: extractedDraft.grammarContent.examples.map((ex, i) => (i === idx ? applyGrammarExampleEdit(ex, patch) : ex))
      }
    });
  };

  const handleRemoveDraftExample = (idx: number) => {
    if (!extractedDraft?.grammarContent) return;
    setExtractedDraft({
      ...extractedDraft,
      grammarContent: {
        ...extractedDraft.grammarContent,
        examples: extractedDraft.grammarContent.examples.filter((_, i) => i !== idx)
      }
    });
  };

  // Editable extracted items (vocab / verb sets): add / edit / remove words.
  const handleAddDraftItem = () => {
    if (!extractedDraft) return;
    const newItem: LernstudioItem = {
      id: `item_manual_${Date.now()}`,
      german: '',
      arabic: '',
      wordType: 'noun'
    };
    setExtractedDraft({ ...extractedDraft, items: [...(extractedDraft.items || []), newItem] });
  };

  const handleUpdateDraftItem = (idx: number, patch: Partial<LernstudioItem>) => {
    if (!extractedDraft) return;
    setExtractedDraft({
      ...extractedDraft,
      // Review19 #30: editing the German word in the photo/AI draft
      // must regenerate/clear the old word's article, missing-letter
      // mask, plural, examples and sentence-builder elements — the
      // same rule as the set editor, not a plain spread.
      items: (extractedDraft.items || []).map((it, i) =>
        i === idx ? applySetItemGermanEdit(it, patch) : it
      )
    });
  };

  const handleRemoveDraftItem = (idx: number) => {
    if (!extractedDraft) return;
    setExtractedDraft({
      ...extractedDraft,
      items: (extractedDraft.items || []).filter((_, i) => i !== idx)
    });
  };

  const handleSaveExtractedDraft = async () => {
    if (!extractedDraft) return;
    // FIX165 #11: a cleared title/topic is a validation error, not a
    // silent unnamed-set fallback at normalize time.
    if (!extractedDraft.title.trim()) {
      setExtractionError(isRtl ? 'يرجى إدخال عنوان المجموعة قبل الحفظ.' : 'Please enter a set title before saving.');
      return;
    }
    const draftTopic = (extractedDraft.grammarContent?.grammarTopic || extractedDraft.topic || '').trim();
    if (!draftTopic) {
      setExtractionError(isRtl ? 'يرجى إدخال موضوع المجموعة قبل الحفظ.' : 'Please enter a set topic before saving.');
      return;
    }
    const resolvedTeacherName =
      creatorTeacherName.trim() ||
      extractedDraft.createdByTeacherName?.trim() ||
      teacherName?.trim() ||
      auth?.currentUser?.displayName?.trim() ||
      undefined;

    // Review 17 #47: same save rules as the set editor — words without a
    // translation are named in a confirm instead of vanishing silently
    // from questions later, and a draft with nothing left cannot save.
    const { validItems, droppedCount } = partitionSaveableSetItems(extractedDraft.items || []);
    if (
      droppedCount > 0 &&
      !(await inAppConfirm(
        isRtl
          ? `فيه ${droppedCount} عنصر ناقص (بدون كلمة ألمانية أو بدون معنى عربي/إنجليزي) وهيتحذف عند الحفظ. تكمل الحفظ؟`
          : `${droppedCount} incomplete item(s) (no German word, or no Arabic/English meaning) will be removed on save. Continue?`
      ))
    ) {
      return;
    }

    const validExercises = (extractedDraft.grammarContent?.exercises || []).filter(
      (ex) => ex.question.trim() && ex.correctAnswer.trim()
    );
    const validRules = (extractedDraft.grammarContent?.rules || []).filter(
      (r) => r.title?.trim() || r.summaryAr?.trim()
    );
    const validExamples = (extractedDraft.grammarContent?.examples || []).filter((ex) =>
      ex.german?.trim()
    );
    // FIX165 #11: incomplete grammar content drops only after a
    // confirm naming the counts (mirrors the set editor).
    const droppedGrammarBits: string[] = [];
    const droppedExCount = (extractedDraft.grammarContent?.exercises.length || 0) - validExercises.length;
    const droppedRuleCount = (extractedDraft.grammarContent?.rules.length || 0) - validRules.length;
    const droppedExampleCount =
      (extractedDraft.grammarContent?.examples.length || 0) - validExamples.length;
    if (droppedExCount > 0)
      droppedGrammarBits.push(isRtl ? `${droppedExCount} تمرين ناقص` : `${droppedExCount} incomplete exercise(s)`);
    if (droppedRuleCount > 0)
      droppedGrammarBits.push(isRtl ? `${droppedRuleCount} قاعدة ناقصة` : `${droppedRuleCount} incomplete rule(s)`);
    if (droppedExampleCount > 0)
      droppedGrammarBits.push(isRtl ? `${droppedExampleCount} مثال ناقص` : `${droppedExampleCount} incomplete example(s)`);
    if (
      droppedGrammarBits.length > 0 &&
      !(await inAppConfirm(
        isRtl
          ? `فيه ${droppedGrammarBits.join(' و')} (بدون سؤال/إجابة أو نص) وهيتحذف عند الحفظ. تكمل الحفظ؟`
          : `${droppedGrammarBits.join(', ')} will be removed on save. Continue?`
      ))
    ) {
      return;
    }
    const gc = extractedDraft.grammarContent;
    const hasGrammarContent = Boolean(
      gc &&
        (validExercises.length > 0 ||
          (gc.rules || []).some((r) => r.title?.trim() || r.summaryAr?.trim()) ||
          (gc.examples || []).some((ex) => ex.german?.trim()) ||
          gc.explanationAr?.trim() ||
          gc.explanationDe?.trim())
    );
    if (validItems.length === 0 && !hasGrammarContent) {
      setExtractionError(
        isRtl
          ? 'المجموعة فاضية — ضيف كلمة بترجمتها أو تمرين واحد على الأقل قبل الحفظ.'
          : 'The set is empty — add at least one word with its translation or one exercise before saving.'
      );
      return;
    }
    setExtractionError(null);

    // Grammar is normalised only when the draft actually has grammar
    // content — a pure vocab/verb set keeps grammarContent undefined
    // (no phantom empty grammar object attached to it).
    // FIX165 #11: gate on hasGrammarContent itself — an all-empty
    // grammar object must not attach a phantom grammarContent.
    const normalizedGrammar =
      extractedDraft.grammarContent && hasGrammarContent
      ? normalizeGrammarContent(
          {
            ...extractedDraft.grammarContent,
            rules: validRules,
            examples: validExamples,
            exercises: validExercises,
            origin: 'teacher_created'
          },
          extractedDraft.title,
          extractedDraft.topic,
          'teacher_created'
        )
      : undefined;

    // FIX165-I: teacher edits may have removed all items/exercises
    // — re-derive the kind from the final content at save.
    const finalKind = resolveSetKindFromContent(
      extractedDraft.setKind,
      validItems,
      hasGrammarContent
    );
    const finalSet = stripHeavyGrammarMediaForSync(
      normalizeLernstudioSet({
        ...extractedDraft,
        ...(resolvedTeacherName ? { createdByTeacherName: resolvedTeacherName } : {}),
        setKind: finalKind,
        items: validItems,
        grammarContent:
          hasGrammarContent && finalKind !== 'vocab' && finalKind !== 'verb_group'
            ? normalizedGrammar
            : undefined,
        contentOrigin: 'teacher_created',
        updatedAt: Date.now()
      })
    );

    onImportSet(finalSet);
    onClose();
  };

  const setKindLabelAr = (kind?: string) => {
    if (kind === 'grammar') return 'قواعد (Grammar)';
    if (kind === 'verb_group') return 'أفعال وتصريف (Verbs)';
    if (kind === 'mixed') return 'شامل: كلمات + قواعد (Mixed)';
    return 'كلمات ومفردات (Vocab)';
  };

  // Army23: closing with unsaved paste/draft/pages must confirm discard.
  const handleRequestClose = async () => {
    const hasUnsaved =
      Boolean(pastedJson.trim()) ||
      Boolean(extractedDraft) ||
      uploadedPages.length > 0 ||
      // Army23 #2: closing mid-extraction burns the quota call and
      // loses the draft — warn even if pages were cleared meanwhile.
      isExtractingImages;
    if (
      hasUnsaved &&
      !(await inAppConfirm(
        isRtl
          ? 'فيه محتوى لسه ما اتحفظش (كود ملصوق / صور / مسودة مستخرجة). تخرج وتفقده؟'
          : 'There is unsaved content (pasted code / pages / extracted draft). Leave and discard it?'
      ))
    ) {
      return;
    }
    onClose();
  };

  return (
    <DrillInPageShell
      pageId="lernstudio-set-ai"
      title={isRtl ? 'إضافة مجموعة بالذكاء الاصطناعي' : 'Smart AI Learning Set'}
      onBack={() => void handleRequestClose()}
      backLabel={isRtl ? 'رجوع' : language === 'de' ? 'Zurück' : 'Back'}
      width="narrow"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <div className="bg-surface w-full flex-1 min-h-0 overflow-hidden flex flex-col">

        {/* Body Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {clipboardError && (
            <div role="alert" className="p-3 bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 rounded-xl text-xs font-bold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{clipboardError}</span>
            </div>
          )}
          {activeTab === 'simple' && (
            <div className="space-y-5">
              {/* STEP 1: Copy Smart Prompt */}
              <div className="p-4 bg-surface-hover border border-surface-border rounded-2xl space-y-3">
                <div className="space-y-1">
                  <h3 className="text-xs sm:text-sm font-black text-text-main">
                    {isRtl
                      ? '1. انسخ البرومبت الذكي وصوّر الدرس للـ AI'
                      : '1. Copy Smart Prompt & Send Lesson Photo to AI'}
                  </h3>
                  <p className="text-xs text-text-muted leading-relaxed">
                    {isRtl
                      ? 'انسخ البرومبت الشامل وابعته مع صورة الدرس لأي ذكاء اصطناعي (ChatGPT أو Gemini) — هو هيختار كل حاجة لوحده، ولو معرفش هيسألك عن نوع السيت والجريد.'
                      : 'Copy this universal prompt and send it with a photo of the lesson page to any AI. It will detect everything automatically or ask you for the Set Type and Grade if unclear.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleCopyPrompt}
                  className={`w-full py-3 px-4 rounded-xl text-xs sm:text-sm font-black shadow-xs transition-all cursor-pointer flex items-center justify-center gap-2 ${
                    copiedPrompt
                      ? 'bg-emerald-600 text-white'
                      : 'bg-primary hover:bg-primary-hover text-white'
                  }`}
                >
                  {copiedPrompt ? <Check className="w-4 h-4 shrink-0" /> : <Copy className="w-4 h-4 shrink-0" />}
                  <span>
                    {copiedPrompt
                      ? isRtl
                        ? 'تم نسخ البرومبت الشامل! ابعته الآن مع صورة الدرس للـ AI'
                        : 'Copied! Send it with your lesson photo to AI'
                      : isRtl
                      ? 'نسخ البرومبت الشامل (Copy Prompt)'
                      : 'Copy Universal Smart Prompt'}
                  </span>
                </button>

                <div className="flex items-center justify-between pt-0.5">
                  <button
                    type="button"
                    onClick={() => setShowPromptText((prev) => !prev)}
                    className="text-[11px] font-bold text-text-muted hover:text-text-main inline-flex items-center gap-1 cursor-pointer"
                  >
                    {showPromptText ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>
                      {showPromptText
                        ? isRtl
                          ? 'إخفاء نص البرومبت'
                          : 'Hide prompt text'
                        : isRtl
                        ? 'معاينة نص البرومبت (اختياري)'
                        : 'Preview prompt text (optional)'}
                    </span>
                  </button>
                </div>

                {showPromptText && (
                  <textarea
                    readOnly
                    value={generatedPrompt}
                    rows={6}
                    dir="rtl"
                    className="w-full p-3 bg-surface border border-surface-border rounded-xl text-[11px] font-mono text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary resize-none"
                  />
                )}
              </div>

              {/* STEP 2: Paste JSON & Save */}
              <div className="p-4 bg-surface-hover border border-surface-border rounded-2xl space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-xs sm:text-sm font-black text-text-main">
                    {isRtl
                      ? '2. الصق كود الـ JSON اللي طلعه الـ AI هنا'
                      : '2. Paste the AI JSON Code Here'}
                  </h3>

                  <button
                    type="button"
                    onClick={handlePasteFromClipboard}
                    className="px-3 py-1.5 rounded-lg bg-surface hover:bg-surface-border/40 border border-surface-border text-primary text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 transition-colors"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    <span>{isRtl ? 'لصق الكود' : 'Paste Code'}</span>
                  </button>
                </div>

                <textarea
                  value={pastedJson}
                  onChange={(e) => evaluateJsonInput(e.target.value)}
                  rows={6}
                  dir="ltr"
                  placeholder='{\n  "title": "...",\n  "setKind": "vocab | grammar | mixed",\n  "grade": "جريد 4",\n  ...\n}'
                  className="w-full p-3 bg-surface border border-surface-border rounded-xl text-xs font-mono text-text-main focus:outline-none focus:border-primary resize-none"
                />

                {importError && (
                  <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 rounded-xl text-xs font-bold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{importError}</span>
                  </div>
                )}

                {parsedPreview && (
                  <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs space-y-1">
                    <div className="font-bold text-emerald-700 dark:text-emerald-300">
                      ✓ {parsedPreview.title} · {setKindLabelAr(parsedPreview.setKind)}
                      {parsedPreview.grade ? ` · ${parsedPreview.grade}` : ''}
                    </div>
                    <div className="text-[11px] text-text-muted">
                      {parsedPreview.items?.length || 0} {isRtl ? 'كلمة' : 'items'}
                      {parsedPreview.grammarContent
                        ? ` · ${parsedPreview.grammarContent.rules.length} ${isRtl ? 'قواعد' : 'rules'} · ${parsedPreview.grammarContent.exercises.length} ${isRtl ? 'تمارين قواعد' : 'exercises'}`
                        : ''}
                    </div>
                  </div>
                )}

                {/* FIX165 #1: import warnings (truncation caps, dropped
                    items, missing article/plural...) were computed but
                    never rendered — show them before the teacher saves. */}
                {validationInfo && (validationInfo.warnings.length > 0 || validationInfo.repairedCount > 0) && (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-[11px] text-amber-800 dark:text-amber-200 space-y-1">
                    <span className="font-black flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'تنبيهات الاستيراد:' : 'Import Warnings:'}</span>
                    </span>
                    <ul className="list-disc list-inside space-y-0.5">
                      {validationInfo.warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                      {validationInfo.repairedCount > 0 && (
                        <li>
                          {isRtl
                            ? `تم إصلاح ${validationInfo.repairedCount} عنصر تلقائياً أثناء الاستيراد.`
                            : `${validationInfo.repairedCount} item(s) were auto-repaired during import.`}
                        </li>
                      )}
                    </ul>
                  </div>
                )}

                {parsedPreview && parsedPreview.items && parsedPreview.items.length > 0 && (
                  <AiSetWordsPreviewList items={parsedPreview.items} isRtl={isRtl} />
                )}

                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={!pastedJson.trim() || Boolean(importError)}
                  className="w-full py-3 px-4 bg-primary hover:bg-primary-hover disabled:opacity-40 text-white rounded-xl text-xs sm:text-sm font-black shadow-xs transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>
                    {isRtl ? 'حفظ وإضافة السيت الآن' : 'Save & Import Set Now'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'from_images' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('simple')}
                  className="px-3 py-1.5 rounded-lg bg-surface-hover border border-surface-border text-xs font-bold text-primary cursor-pointer"
                >
                  {isRtl ? '← العودة لنسخ البرومبت الشامل ولصق الكود' : '← Back to Simple Copy Prompt & Paste JSON'}
                </button>
              </div>
              <div className="p-3.5 bg-primary/5 border border-primary/20 rounded-xl space-y-1">
                <h3 className="text-xs font-black text-primary flex items-center gap-1.5">
                  <Camera className="w-4 h-4" />
                  <span>
                    {isRtl
                      ? 'تحويل صور صفحات الكتاب إلى مجموعة تعلّم'
                      : 'Turn Textbook Page Photos into a Learning Set'}
                  </span>
                </h3>
                <p className="text-[11px] text-text-muted leading-relaxed">
                  {isRtl
                    ? 'صوّر أو ارفع من 1 إلى 6 صور لصفحات الكتاب — مفردات أو أفعال أو قواعد أو تمارين. يتم تحليل الصور واستخراج المجموعة، مع إمكانية المراجعة والتعديل قبل الحفظ.'
                    : 'Photograph or upload 1–6 textbook pages — vocabulary, verbs, grammar or exercises. The set is extracted for review and editing before saving.'}
                </p>
              </div>

              {/* Upload Controls & Metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-bold text-text-muted block mb-1">
                    {isRtl ? 'عنوان المجموعة (اختياري):' : 'Set Title (optional):'}
                  </label>
                  <input
                    type="text"
                    value={grammarTitleInput}
                    onChange={(e) => setGrammarTitleInput(e.target.value)}
                    placeholder="مثال: Wortschatz – Familie"
                    className="w-full px-3 py-2 rounded-lg border border-surface-border bg-surface text-text-main text-xs font-bold focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-text-muted block mb-1">
                    {isRtl ? 'الموضوع (اختياري):' : 'Topic (optional):'}
                  </label>
                  <input
                    type="text"
                    value={grammarTopicInput}
                    onChange={(e) => setGrammarTopicInput(e.target.value)}
                    placeholder="مثال: Familie / Akkusativ"
                    className="w-full px-3 py-2 rounded-lg border border-surface-border bg-surface text-text-main text-xs font-bold focus:outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-text-muted block mb-1">
                    {isRtl ? 'المستوى:' : 'CEFR Level:'}
                  </label>
                  <select
                    value={level}
                    onChange={(e) => setLevel(e.target.value as LernstudioLevel)}
                    className="w-full px-3 py-2 rounded-lg border border-surface-border bg-surface text-text-main text-xs font-bold focus:outline-none focus:border-primary"
                  >
                    <option value="A1">A1</option>
                    <option value="A2">A2</option>
                  </select>
                </div>
              </div>

              {/* Extraction Options */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Grammar exercises only apply to grammar-bearing sets. */}
                {(targetImageSetKind === 'auto' ||
                  targetImageSetKind === 'grammar' ||
                  targetImageSetKind === 'mixed') && (
                  <div className="p-3 bg-surface-hover border border-surface-border rounded-xl space-y-2">
                  <span className="text-[11px] font-black text-text-main block">
                    {isRtl ? 'نطاق استخراج التمارين:' : 'Exercise Extraction Mode:'}
                  </span>
                  <label className="flex items-start gap-2 text-xs cursor-pointer">
                    <input
                      type="radio"
                      name="exerciseMode"
                      checked={exerciseMode === 'original_only'}
                      onChange={() => setExerciseMode('original_only')}
                      className="mt-0.5"
                    />
                    <span>
                      <strong className="block">{isRtl ? 'حفظ تمارين الصفحة الأصلية فقط' : 'Original Page Exercises Only'}</strong>
                      <span className="text-[10.5px] text-text-muted">
                        {isRtl ? 'دون إضافة تمارين مولّدة إضافية' : 'No extra AI-generated items'}
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2 text-xs cursor-pointer">
                    <input
                      type="radio"
                      name="exerciseMode"
                      checked={exerciseMode === 'original_and_similar'}
                      onChange={() => setExerciseMode('original_and_similar')}
                      className="mt-0.5"
                    />
                    <span>
                      <strong className="block">
                        {isRtl ? 'تمارين الصفحة + تمارين مشابهة بالذكاء الاصطناعي' : 'Original + Similar AI Practice'}
                      </strong>
                      <span className="text-[10.5px] text-text-muted">
                        {isRtl ? 'مع شارة واضحة تميّز الأصلي عن المولّد' : 'Separately badged original vs generated'}
                      </span>
                    </span>
                  </label>
                  </div>
                )}

                <div className="p-3 bg-surface-hover border border-surface-border rounded-xl space-y-2">
                  <span className="text-[11px] font-black text-text-main block">
                    {isRtl ? 'نوع المجموعة الناتجة:' : 'Result Set Type:'}
                  </span>
                  {(
                    [
                      {
                        value: 'auto',
                        arTitle: 'تلقائي حسب الصورة (افتراضي)',
                        arDesc: 'يحدد النوع الأنسب من الصورة',
                        enTitle: 'Auto-detect from Photo (default)',
                        enDesc: 'Best kind for the photo'
                      },
                      {
                        value: 'vocab',
                        arTitle: 'مفردات (Vocab)',
                        arDesc: 'كلمات ومعانيها بالأداة والجمع',
                        enTitle: 'Vocabulary (Vocab)',
                        enDesc: 'Words with article, plural, meaning'
                      },
                      {
                        value: 'verb_group',
                        arTitle: 'أفعال (Verbs)',
                        arDesc: 'أفعال وتصريفها',
                        enTitle: 'Verbs',
                        enDesc: 'Verbs with conjugation'
                      },
                      {
                        value: 'grammar',
                        arTitle: 'قواعد (Grammar)',
                        arDesc: 'شرح قواعد وأمثلة وتمارين',
                        enTitle: 'Grammar',
                        enDesc: 'Explanation, examples, exercises'
                      },
                      {
                        value: 'mixed',
                        arTitle: 'مختلط (Mixed)',
                        arDesc: 'كلمات + قواعد معاً',
                        enTitle: 'Mixed',
                        enDesc: 'Words + grammar together'
                      }
                    ] as const
                  ).map((opt) => (
                    <label key={opt.value} className="flex items-start gap-2 text-xs cursor-pointer">
                      <input
                        type="radio"
                        name="targetImageSetKind"
                        checked={targetImageSetKind === opt.value}
                        onChange={() => setTargetImageSetKind(opt.value)}
                        className="mt-0.5"
                      />
                      <span>
                        <strong className="block">{isRtl ? opt.arTitle : opt.enTitle}</strong>
                        <span className="text-[10.5px] text-text-muted">
                          {isRtl ? opt.arDesc : opt.enDesc}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Multi-Page File Picker */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-surface-hover hover:bg-surface border border-dashed border-primary/50 text-xs font-bold text-primary cursor-pointer transition-colors">
                    {isPreparingImages ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4" />}
                    <span>
                      {isRtl
                        ? `اختيار صور الصفحات (${uploadedPages.length}/6)`
                        : `Select Page Images (${uploadedPages.length}/6)`}
                    </span>
                    <input
                      type="file"
                      accept={EXTRACTION_IMAGE_ACCEPT}
                      multiple
                      disabled={uploadedPages.length >= 6 || isPreparingImages}
                      onChange={handlePageFilesSelected}
                      className="hidden"
                    />
                  </label>

                  <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary/10 hover:bg-primary/20 border border-primary/50 text-xs font-bold text-primary cursor-pointer transition-colors">
                    <Camera className="w-4 h-4" />
                    <span>
                      {isRtl
                        ? `تصوير بالكاميرا (${uploadedPages.length}/6)`
                        : `Take Photo (${uploadedPages.length}/6)`}
                    </span>
                    <input
                      type="file"
                      accept={EXTRACTION_IMAGE_ACCEPT}
                      capture="environment"
                      disabled={uploadedPages.length >= 6 || isPreparingImages}
                      onChange={handlePageFilesSelected}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={handleExtractSetFromImages}
                    disabled={uploadedPages.length === 0 || isExtractingImages}
                    className="px-5 py-2 bg-primary hover:bg-primary-hover disabled:opacity-50 text-white rounded-xl text-xs font-black shadow-xs cursor-pointer inline-flex items-center gap-1.5 transition-colors"
                  >
                    {isExtractingImages ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    <span>
                      {isExtractingImages
                        ? isRtl
                          ? 'جارٍ تحليل الصفحات...'
                          : 'Analyzing Pages...'
                        : isRtl
                        ? 'استخراج المجموعة'
                        : 'Extract Set'}
                    </span>
                  </button>
                </div>

                {todayAiCount > 0 && (
                  <p className="text-[11px] text-text-muted">
                    {isRtl
                      ? `استخدمت ${todayAiCount} ${todayAiCount === 1 ? 'طلباً' : 'طلبات'} استخراج اليوم (معلومة فقط — الحد اليومي المجاني يُصفَّر بعد منتصف الليل بتوقيت المحيط الهادئ).`
                      : `Used ${todayAiCount} extraction request(s) today (info only — the free daily limit resets after midnight Pacific Time).`}
                  </p>
                )}

                {uploadedPages.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {uploadedPages.map((page, idx) => (
                      <div
                        key={page.id || idx}
                        className="relative rounded-xl border border-surface-border bg-surface-hover overflow-hidden p-1.5 space-y-1"
                      >
                        <img
                          src={page.dataUrl}
                          alt={page.fileName}
                          className="w-full h-28 object-cover rounded-lg border border-surface-border/60"
                        />
                        <div className="flex items-center justify-between gap-1 text-[10px] font-bold text-text-muted px-0.5">
                          <span className="truncate">
                            #{idx + 1} {page.fileName}
                          </span>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleMovePage(idx, -1)}
                              disabled={idx === 0}
                              className="p-0.5 rounded hover:bg-surface disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMovePage(idx, 1)}
                              disabled={idx === uploadedPages.length - 1}
                              className="p-0.5 rounded hover:bg-surface disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemovePage(idx)}
                              className="p-0.5 rounded text-red-500 hover:bg-red-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Error Banner (Honest Feedback + Manual Fallback Option) */}
              {extractionError && (
                <div className="p-3.5 bg-red-500/10 border border-red-500/30 text-red-700 dark:text-red-300 rounded-xl text-xs space-y-2">
                  <div className="flex items-start gap-2 font-bold">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{extractionError}</span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap pt-1">
                    <button
                      type="button"
                      onClick={handleCopyVisionFallbackPrompt}
                      className="px-3 py-1.5 rounded-lg bg-surface border border-surface-border text-text-main text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                    >
                      {copiedVisionFallbackPrompt ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>
                        {copiedVisionFallbackPrompt
                          ? isRtl
                            ? 'تم نسخ البرومبت'
                            : 'Copied Prompt'
                          : isRtl
                          ? 'نسخ برومبت لاستخدامه مع ذكاء اصطناعي خارجي'
                          : 'Copy Prompt for External AI'}
                      </span>
                    </button>
                    {quotaFallback && (
                      <button
                        type="button"
                        onClick={handleQuotaFallbackToPaste}
                        className="px-3 py-1.5 rounded-lg bg-primary text-white text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                      >
                        <ClipboardPaste className="w-3 h-3" />
                        <span>
                          {isRtl
                            ? 'تم نسخ البرومبت — انتقل للصق الكود ←'
                            : 'Prompt copied — go to Paste Code →'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveTab('simple')}
                      className="px-3 py-1.5 rounded-lg bg-primary/15 text-primary text-[11px] font-bold cursor-pointer"
                    >
                      {isRtl ? 'الانتقال إلى لصق الكود →' : 'Go to Paste Code →'}
                    </button>
                  </div>
                </div>
              )}

              {/* Editable Extracted Set Preview — any set kind, not grammar-only */}
              {extractedDraft && (
                <div className="p-4 bg-emerald-500/5 border border-emerald-500/30 rounded-2xl space-y-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <span className="text-xs font-black text-emerald-700 dark:text-emerald-300 block">
                        ✓ {isRtl ? 'تم استخراج المجموعة — راجع وعدّل قبل الحفظ:' : 'Extracted Set Draft — Review & Edit:'}
                      </span>
                      <span className="text-[11px] text-text-muted">
                        {[
                          isRtl
                            ? setKindLabelAr(extractedDraft.setKind)
                            : extractedDraft.setKind,
                          ...(extractedDraft.items?.length
                            ? [
                                isRtl
                                  ? `${extractedDraft.items.length} كلمة`
                                  : `${extractedDraft.items.length} words`
                              ]
                            : []),
                          ...(extractedDraft.grammarContent
                            ? [
                                isRtl
                                  ? `${extractedDraft.grammarContent.rules.length} قواعد · ${extractedDraft.grammarContent.examples.length} أمثلة · ${extractedDraft.grammarContent.exercises.length} تمرين`
                                  : `${extractedDraft.grammarContent.rules.length} rules · ${extractedDraft.grammarContent.examples.length} examples · ${extractedDraft.grammarContent.exercises.length} exercises`
                              ]
                            : [])
                        ].join(' · ')}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleSaveExtractedDraft}
                      className="px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black shadow-xs cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isRtl ? 'حفظ واعتماد المجموعة' : 'Save Set'}</span>
                    </button>
                  </div>

                  {extractionWarnings.length > 0 && (
                    <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-[11px] text-amber-800 dark:text-amber-200 space-y-1">
                      <span className="font-black flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>{isRtl ? 'تنبيهات المراجعة:' : 'Review Warnings:'}</span>
                      </span>
                      <ul className="list-disc list-inside space-y-0.5">
                        {extractionWarnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Editable Header Fields */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[10.5px] font-bold text-text-muted block mb-1">
                        {isRtl ? 'عنوان المجموعة:' : 'Set Title:'}
                      </label>
                      <input
                        type="text"
                        value={extractedDraft.title}
                        onChange={(e) => setExtractedDraft({ ...extractedDraft, title: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-surface-border bg-surface text-xs font-bold text-text-main"
                      />
                    </div>
                    {extractedDraft.grammarContent ? (
                      <div>
                        <label className="text-[10.5px] font-bold text-text-muted block mb-1">
                          {isRtl ? 'موضوع القاعدة:' : 'Grammar Topic:'}
                        </label>
                        <input
                          type="text"
                          value={extractedDraft.grammarContent.grammarTopic}
                          onChange={(e) =>
                            setExtractedDraft({
                              ...extractedDraft,
                              topic: e.target.value,
                              grammarContent: {
                                ...extractedDraft.grammarContent!,
                                grammarTopic: e.target.value
                              }
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-surface-border bg-surface text-xs font-bold text-text-main"
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="text-[10.5px] font-bold text-text-muted block mb-1">
                          {isRtl ? 'الموضوع:' : 'Topic:'}
                        </label>
                        <input
                          type="text"
                          value={extractedDraft.topic}
                          onChange={(e) => setExtractedDraft({ ...extractedDraft, topic: e.target.value })}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-surface-border bg-surface text-xs font-bold text-text-main"
                        />
                      </div>
                    )}
                    <div>
                      <label className="text-[10.5px] font-bold text-text-muted block mb-1">
                        {isRtl ? 'الكتاب (اختياري):' : 'Book (optional):'}
                      </label>
                      <select
                        value={extractedDraft.series || 'general'}
                        onChange={(e) =>
                          setExtractedDraft({ ...extractedDraft, series: e.target.value, edition: undefined })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-surface-border bg-surface text-xs font-bold text-text-main"
                      >
                        {SERIES_LIST.map((s) => (
                          <option key={s.id} value={s.id}>
                            {isRtl ? s.nameAr : s.nameDe}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[10.5px] font-bold text-text-muted block mb-1">
                        {isRtl ? 'المرحلة (اختياري):' : 'Stage (optional):'}
                      </label>
                      <select
                        value={extractedDraft.edition || ''}
                        disabled={
                          SERIES_META[isSeriesId(extractedDraft.series) ? extractedDraft.series : 'general']
                            .stages.length === 0
                        }
                        onChange={(e) =>
                          setExtractedDraft({ ...extractedDraft, edition: e.target.value || undefined })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-surface-border bg-surface text-xs font-bold text-text-main disabled:opacity-50"
                      >
                        <option value="">{isRtl ? '-- اختر المرحلة --' : '-- Select Stage --'}</option>
                        {SERIES_META[
                          isSeriesId(extractedDraft.series) ? extractedDraft.series : 'general'
                        ].stages.map((st) => (
                          <option key={st.id} value={st.id}>
                            {isRtl ? st.labelAr : st.labelDe}
                          </option>
                        ))}
                      </select>
                    </div>
                    {extractedDraft.grammarContent && (
                      <div className="sm:col-span-2">
                        <label className="text-[10.5px] font-bold text-text-muted block mb-1">
                          {isRtl ? 'ملخص الشرح بالعربية:' : 'Arabic Explanation:'}
                        </label>
                        <textarea
                          rows={2}
                          value={extractedDraft.grammarContent.explanationAr}
                          onChange={(e) =>
                            setExtractedDraft({
                              ...extractedDraft,
                              grammarContent: {
                                ...extractedDraft.grammarContent!,
                                explanationAr: e.target.value
                              }
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-surface-border bg-surface text-xs text-text-main"
                        />
                      </div>
                    )}
                  </div>

                  {/* Editable Extracted Items (vocab / verb sets) */}
                  {(extractedDraft.items.length > 0 ||
                    extractedDraft.setKind === 'vocab' ||
                    extractedDraft.setKind === 'verb_group') && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-text-main">
                          {isRtl
                            ? `الكلمات المستخرجة (${extractedDraft.items.length}):`
                            : `Extracted Words (${extractedDraft.items.length}):`}
                        </span>
                        <button
                          type="button"
                          onClick={handleAddDraftItem}
                          className="px-2.5 py-1 rounded-lg bg-surface border border-surface-border text-primary text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                        >
                          <Plus className="w-3 h-3" />
                          <span>{isRtl ? 'إضافة كلمة' : 'Add Word'}</span>
                        </button>
                      </div>
                      {extractedDraft.items.map((item, iIdx) => (
                        <div
                          key={item.id || iIdx}
                          className="p-2 rounded-xl bg-surface border border-surface-border grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                        >
                          <input
                            type="text"
                            value={item.german}
                            onChange={(e) => handleUpdateDraftItem(iIdx, { german: e.target.value })}
                            placeholder="Haus"
                            dir="ltr"
                            className="sm:col-span-3 px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs font-bold"
                          />
                          <input
                            type="text"
                            value={item.arabic}
                            onChange={(e) => handleUpdateDraftItem(iIdx, { arabic: e.target.value })}
                            placeholder="بيت"
                            className="sm:col-span-3 px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs"
                          />
                          <select
                            value={item.article || ''}
                            onChange={(e) =>
                              handleUpdateDraftItem(iIdx, {
                                article: e.target.value
                                  ? (e.target.value as 'der' | 'die' | 'das')
                                  : undefined
                              })
                            }
                            className="sm:col-span-2 px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs font-bold"
                          >
                            <option value="">—</option>
                            <option value="der">der</option>
                            <option value="die">die</option>
                            <option value="das">das</option>
                          </select>
                          <input
                            type="text"
                            value={item.plural || ''}
                            onChange={(e) => handleUpdateDraftItem(iIdx, { plural: e.target.value })}
                            placeholder="Häuser"
                            dir="ltr"
                            className="sm:col-span-2 px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs"
                          />
                          <select
                            value={item.wordType || 'other'}
                            onChange={(e) =>
                              handleUpdateDraftItem(iIdx, { wordType: e.target.value as LernstudioWordType })
                            }
                            className="sm:col-span-1 px-1 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs font-bold"
                          >
                            {(['noun', 'verb', 'adjective', 'phrase', 'other'] as const).map((wt) => (
                              <option key={wt} value={wt}>
                                {wt}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => handleRemoveDraftItem(iIdx)}
                            className="sm:col-span-1 p-1 text-text-muted hover:text-red-500 justify-self-end cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Extracted Rules Editable List — grammar sets only */}
                  {extractedDraft.grammarContent && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-text-main">
                        {isRtl
                          ? `القواعد المستخرجة (${extractedDraft.grammarContent.rules.length}):`
                          : `Extracted Rules (${extractedDraft.grammarContent.rules.length}):`}
                      </span>
                      <button
                        type="button"
                        onClick={handleAddDraftRule}
                        className="px-2.5 py-1 rounded-lg bg-surface border border-surface-border text-primary text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{isRtl ? 'إضافة قاعدة' : 'Add Rule'}</span>
                      </button>
                    </div>
                    {extractedDraft.grammarContent.rules.map((r, rIdx) => (
                      <div
                        key={r.id || rIdx}
                        className="p-2 rounded-xl bg-surface border border-surface-border grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                      >
                        <input
                          type="text"
                          value={r.title}
                          onChange={(e) => handleUpdateDraftRule(rIdx, { title: e.target.value })}
                          placeholder={isRtl ? 'عنوان القاعدة' : 'Rule title'}
                          className="sm:col-span-3 px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs font-bold"
                        />
                        <input
                          type="text"
                          value={r.pattern || ''}
                          onChange={(e) => handleUpdateDraftRule(rIdx, { pattern: e.target.value })}
                          placeholder="Subjekt + Verb..."
                          dir="ltr"
                          className="sm:col-span-3 px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs font-mono"
                        />
                        <input
                          type="text"
                          value={r.summaryAr}
                          onChange={(e) => handleUpdateDraftRule(rIdx, { summaryAr: e.target.value })}
                          placeholder={isRtl ? 'شرح القاعدة بالعربية' : 'Arabic summary'}
                          className="sm:col-span-5 px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveDraftRule(rIdx)}
                          className="sm:col-span-1 p-1 text-text-muted hover:text-red-500 justify-self-end cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  )}

                  {/* Extracted Examples Editable List — grammar sets only */}
                  {extractedDraft.grammarContent && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-text-main">
                        {isRtl
                          ? `الأمثلة المستخرجة (${extractedDraft.grammarContent.examples.length}):`
                          : `Extracted Examples (${extractedDraft.grammarContent.examples.length}):`}
                      </span>
                      <button
                        type="button"
                        onClick={handleAddDraftExample}
                        className="px-2.5 py-1 rounded-lg bg-surface border border-surface-border text-primary text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{isRtl ? 'إضافة مثال' : 'Add Example'}</span>
                      </button>
                    </div>
                    {extractedDraft.grammarContent.examples.map((ex, eIdx) => (
                      <div
                        key={ex.id || eIdx}
                        className="p-2 rounded-xl bg-surface border border-surface-border grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                      >
                        <input
                          type="text"
                          value={ex.german}
                          onChange={(e) => handleUpdateDraftExample(eIdx, { german: e.target.value })}
                          placeholder="Ich habe einen Hund."
                          dir="ltr"
                          className="sm:col-span-6 px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs font-bold"
                        />
                        <input
                          type="text"
                          value={ex.arabic}
                          onChange={(e) => handleUpdateDraftExample(eIdx, { arabic: e.target.value })}
                          placeholder="أنا لدي كلب."
                          className="sm:col-span-5 px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveDraftExample(eIdx)}
                          className="sm:col-span-1 p-1 text-text-muted hover:text-red-500 justify-self-end cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  )}

                  {/* Extracted Exercises Editable List — grammar sets only */}
                  {extractedDraft.grammarContent && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-text-main">
                        {isRtl
                          ? `التمارين المستخرجة والمولّدة (${extractedDraft.grammarContent.exercises.length}):`
                          : `Extracted & Generated Exercises (${extractedDraft.grammarContent.exercises.length}):`}
                      </span>
                      <button
                        type="button"
                        onClick={handleAddDraftExercise}
                        className="px-2.5 py-1 rounded-lg bg-primary/10 text-primary text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{isRtl ? 'إضافة تمرين' : 'Add Exercise'}</span>
                      </button>
                    </div>

                    <div className="max-h-80 overflow-y-auto space-y-2.5 pr-1">
                      {extractedDraft.grammarContent.exercises.map((ex, idx) => (
                        <div
                          key={ex.id || idx}
                          className={`p-3 rounded-xl border bg-surface space-y-2 ${
                            ex.isUncertain ? 'border-amber-500/60' : 'border-surface-border'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[11px] font-black text-primary">#{idx + 1}</span>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                                  ex.source === 'generated'
                                    ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                }`}
                              >
                                {ex.source === 'generated'
                                  ? isRtl
                                    ? '✨ مولّد بالذكاء الاصطناعي'
                                    : 'AI Generated'
                                  : isRtl
                                  ? '📄 أصلي من الكتاب'
                                  : 'Original from Page'}
                              </span>
                              {ex.isUncertain && (
                                <button
                                  type="button"
                                  onClick={() => handleUpdateDraftExercise(idx, { isUncertain: false })}
                                  className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-800 dark:text-amber-200 text-[10px] font-black inline-flex items-center gap-1 cursor-pointer"
                                  title={isRtl ? 'اضغط لتأكيد المراجعة' : 'Click to mark reviewed'}
                                >
                                  <AlertTriangle className="w-3 h-3" />
                                  <span>{isRtl ? 'يحتاج مراجعة (تأكيد ✓)' : 'Needs Review (Confirm ✓)'}</span>
                                </button>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <select
                                value={ex.type}
                                onChange={(e) =>
                                  handleUpdateDraftExercise(idx, {
                                    type: e.target.value as GrammarExerciseType
                                  })
                                }
                                className="px-2 py-0.5 rounded-lg border border-surface-border bg-surface-hover text-[10.5px] font-bold"
                              >
                                {VALID_GRAMMAR_EXERCISE_TYPES.map((t) => (
                                  <option key={t} value={t}>
                                    {t}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => handleRemoveDraftExercise(idx)}
                                className="p-1 text-text-muted hover:text-red-500 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {ex.isUncertain && ex.uncertaintyReason && (
                            <p className="text-[10.5px] font-bold text-amber-700 dark:text-amber-300 bg-amber-500/10 px-2 py-1 rounded-lg">
                              {ex.uncertaintyReason}
                            </p>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <label className="text-[10px] font-bold text-text-muted block">
                                {isRtl ? 'نص السؤال / الجملة:' : 'Question:'}
                              </label>
                              <input
                                type="text"
                                value={ex.question}
                                onChange={(e) => handleUpdateDraftExercise(idx, { question: e.target.value })}
                                dir="ltr"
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
                                  handleUpdateDraftExercise(idx, {
                                    correctAnswer: e.target.value,
                                    isUncertain: false
                                  })
                                }
                                dir="ltr"
                                className="w-full px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs font-bold"
                              />
                            </div>

                            {(ex.type === 'multiple_choice' ||
                              ex.type === 'choose_correct_sentence' ||
                              ex.type === 'fill_blank' ||
                              ex.type === 'correct_mistake') && (
                              <div>
                                <label className="text-[10px] font-bold text-text-muted block">
                                  {isRtl ? 'الخيارات (افصل بـ |):' : 'Options (separate with |):'}
                                </label>
                                <input
                                  type="text"
                                  value={draftPipeText[`${ex.id}:options`] ?? (ex.options || []).join(' | ')}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    setDraftPipeText((prev) => ({ ...prev, [`${ex.id}:options`]: raw }));
                                    handleUpdateDraftExercise(idx, { options: parseGrammarOptionsText(raw) });
                                  }}
                                  dir="ltr"
                                  placeholder="habe | hast | hat"
                                  className="w-full px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs"
                                />
                              </div>
                            )}

                            {ex.type === 'sentence_ordering' && (
                              <div>
                                <label className="text-[10px] font-bold text-text-muted block">
                                  {isRtl ? 'كلمات الترتيب (افصل بـ |):' : 'Ordering Tokens (separate with |):'}
                                </label>
                                <input
                                  type="text"
                                  value={draftPipeText[`${ex.id}:tokens`] ?? (ex.tokens || []).join(' | ')}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    setDraftPipeText((prev) => ({ ...prev, [`${ex.id}:tokens`]: raw }));
                                    handleUpdateDraftExercise(idx, { tokens: parseGrammarOptionsText(raw) });
                                  }}
                                  dir="ltr"
                                  placeholder="Ich | gehe | heute | ins | Kino."
                                  className="w-full px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs"
                                />
                              </div>
                            )}

                            <div>
                              <label className="text-[10px] font-bold text-text-muted block">
                                {isRtl ? 'إجابات بديلة مقبولة (افصل بـ |):' : 'Accepted Alternatives (|):'}
                              </label>
                              <input
                                type="text"
                                value={draftPipeText[`${ex.id}:acceptedAnswers`] ?? (ex.acceptedAnswers || []).join(' | ')}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  setDraftPipeText((prev) => ({ ...prev, [`${ex.id}:acceptedAnswers`]: raw }));
                                  handleUpdateDraftExercise(idx, { acceptedAnswers: parseGrammarOptionsText(raw) });
                                }}
                                dir="ltr"
                                placeholder="alternative answer 1 | variant 2"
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
                                onChange={(e) => handleUpdateDraftExercise(idx, { explanationAr: e.target.value })}
                                placeholder="شرح مختصر لسبب صحة الإجابة..."
                                className="w-full px-2 py-1 rounded-lg border border-surface-border bg-surface-hover text-xs"
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </DrillInPageShell>
  );
};
