import { AICertificateBackground } from '../types';
import { storage } from '../services/storageService';
import {
  CERTIFICATE_BACKGROUND_MAX_DIMENSION_PX,
  CERTIFICATE_BACKGROUND_MAX_RAW_BYTES,
  CERTIFICATE_BACKGROUND_MAX_STORED_BYTES,
  IMAGE_DECODE_MAX_EDGE_PX,
  IMAGE_DECODE_MAX_PIXELS,
  dataUrlApproxBytes,
  isCertificateBackgroundFileSizeValid,
  isImageDimensionWithinDecodeCap,
  probeBlobImageDimensions,
  isCertificateBackgroundStoredSizeValid,
  scaledDimensions,
} from './fileImportGuards';

export const STORAGE_KEY_AI_BACKGROUNDS = 'dl_custom_ai_backgrounds';

export interface BackgroundValidationResult {
  isValid: boolean;
  isPerfectRatio: boolean;
  width: number;
  height: number;
  aspectRatio: number;
  aspectRatioLabel: string;
  dataUrl: string;
  fileSizeKB: number;
  warning?: string;
  errorMessage?: string;
}

export type AIBackgroundStyleKey = 
  | 'luxury_gold_navy'
  | 'modern_minimal_geometric'
  | 'classic_academic_parchment'
  | 'german_academic_excellence'
  | 'kids_joyful_stars'
  | 'princess_floral_watercolor'
  | 'sports_champion_victory'
  | 'cyber_futuristic_neon';

export interface PromptGeneratorOptions {
  style: AIBackgroundStyleKey;
  aiPlatform: 'general' | 'midjourney' | 'dalle' | 'firefly' | 'bing';
  colorPalette?: string;
  extraDetails?: string;
}

export const AI_STYLE_PRESETS: Record<AIBackgroundStyleKey, {
  name: { ar: string; en: string; de: string };
  description: { ar: string; en: string; de: string };
  recommendedTextColor: 'light' | 'dark' | 'gold_on_dark';
  promptKeywords: string;
  negativeKeywords: string;
  previewBg: string;
}> = {
  luxury_gold_navy: {
    name: {
      ar: 'ملكي فاخر (ذهب وكحلي داكن)',
      en: 'Royal Luxury Gold & Deep Navy',
      de: 'Königliches Gold & Dunkelblau'
    },
    description: {
      ar: 'إطار ذهبي فاخر، خلفية كحلية ملكية، زخارف ناعمة على الحواف مع مساحة وسطية فارغة وواضحة',
      en: 'Opulent gold foil ornate borders, deep midnight navy background, clean open center',
      de: 'Edler Goldrahmen, mitternachtsblauer Hintergrund, saubere zentrale Freifläche'
    },
    recommendedTextColor: 'gold_on_dark',
    promptKeywords: 'luxury certificate background frame, ornate 24k metallic gold filigree borders, deep midnight navy blue textured background, royal certificate border layout, elegant subtle gold corner ornaments, spacious clean empty center for text, ultra-high resolution, 8k render, professional graphic design masterpiece',
    negativeKeywords: 'text, typography, letters, words, watermark, signature, certificate title, fake names, lorem ipsum, symbols in the middle, busy center',
    previewBg: 'linear-gradient(135deg, #0b132b 0%, #1c2541 100%)'
  },
  modern_minimal_geometric: {
    name: {
      ar: 'عصري هندسي مينيمالي',
      en: 'Modern Minimalist Geometric',
      de: 'Modernes Minimalistisches Design'
    },
    description: {
      ar: 'خطوط هندسية رفيعة وأنيقة، تدرج لوني ناعم وخفيف، مساحة بيضاء واسعة جداً وواضحة',
      en: 'Clean geometric lines, subtle modern pastel gradient, vast white open space',
      de: 'Klare geometrische Linien, dezente Farbverläufe, großzügiger Freiraum'
    },
    recommendedTextColor: 'dark',
    promptKeywords: 'modern minimalist certificate background, clean geometric border lines, subtle soft abstract pastel gradients, elegant fine metallic lines framing, crisp pure white empty canvas in the center, professional corporate award background, high-end Swiss typography style layout, ultra clean aesthetic',
    negativeKeywords: 'text, typography, writing, letters, words, logo, badges, signature, names, dates, busy textures, heavy ornaments',
    previewBg: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)'
  },
  classic_academic_parchment: {
    name: {
      ar: 'أكاديمي كلاسيكي (ورق بردي فاخر)',
      en: 'Classic Academic Parchment',
      de: 'Klassisches Akademisches Pergament'
    },
    description: {
      ar: 'إطار تقليدي كلاسيكي محفور بزخارف الجيلوش الفاخرة، خلفية عاجية دافئة ناعمة',
      en: 'Vintage luxury ivory parchment background, intricate guilloche borders, classical university diploma layout',
      de: 'Klassisches Pergament-Design, feine Guilloche-Rahmen, traditionelles Diplom'
    },
    recommendedTextColor: 'dark',
    promptKeywords: 'vintage luxury diploma certificate background, intricate classic guilloche security borders, warm ivory cream parchment paper texture, elegant vintage filigree corner decorations, empty wide center safe zone, prestige university certificate backdrop, timeless academic aesthetic',
    negativeKeywords: 'text, typography, cursive writing, fake signature, university name, recipient name, seal text, date, numbers',
    previewBg: 'linear-gradient(135deg, #fefae0 0%, #faedcd 100%)'
  },
  german_academic_excellence: {
    name: {
      ar: 'طراز التميز الألماني',
      en: 'German Academic Excellence',
      de: 'Deutsche Akademische Exzellenz'
    },
    description: {
      ar: 'ألوان راقية مستوحاة من العلم الألماني بلمسات ذهبية متناسقة وإطار أكاديمي أوروبي رفيع',
      en: 'Refined German excellence palette with subtle black, ruby red and gold metallic accents, prestigious European academic frame',
      de: 'Deutsches Exzellenz-Design, dezente Gold- und Rubin-Akzente, seriöser akademischer Rahmen'
    },
    recommendedTextColor: 'dark',
    promptKeywords: 'prestigious European German academic certificate background, subtle modern black ruby-red and brushed gold border accents, elegant clean off-white parchment center, sophisticated diploma layout, clean symmetrical framing, ample empty safe zone for dynamic text',
    negativeKeywords: 'text, typography, letters, words, stamps, fake signature, German words, flags, coats of arms with text',
    previewBg: 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)'
  },
  kids_joyful_stars: {
    name: {
      ar: 'أطفال ونجوم مبهجة',
      en: 'Kids Joyful & Cheerful Stars',
      de: 'Fröhliche Kinder & Sterne'
    },
    description: {
      ar: 'نجوم مضيئة ملونة، شرائط احتفالية مبهجة، إطار مرح مع مساحة بيضاء صافية في الوسط',
      en: 'Playful colorful stars, cheerful celebration ribbons, whimsical borders, clean bright center',
      de: 'Bunte Sterne, fröhliche Schleifen, verspielter Rahmen mit heller Mitte'
    },
    recommendedTextColor: 'dark',
    promptKeywords: 'cheerful kids award certificate background, joyful colorful shooting stars, playful pastel ribbons and confetti along the edges, bright fun modern border frame, completely clean white center area for recipient name, adorable celebration illustration, high resolution vector style',
    negativeKeywords: 'text, typography, writing, letters, names, numbers, "certificate", "winner", watermarks, crowded middle area',
    previewBg: 'linear-gradient(135deg, #fef08a 0%, #fed7aa 100%)'
  },
  princess_floral_watercolor: {
    name: {
      ar: 'ورود مائية وتاج أميرة (بنات)',
      en: 'Princess Floral Watercolor & Rose Gold',
      de: 'Prinzessin & Blumen-Aquarell'
    },
    description: {
      ar: 'زهور مائية رقيقة باللون الوردي واللافندر، إطار ذهبي وردي أنيق، مساحة وسطية مضيئة',
      en: 'Delicate soft pastel watercolor floral bouquet borders, elegant rose gold geometric frame, bright clear center',
      de: 'Zarte Aquarellblumen in Rosa und Lavendel, eleganter Roségold-Rahmen'
    },
    recommendedTextColor: 'dark',
    promptKeywords: 'delicate pastel watercolor floral certificate background, soft pink peonies and lavender blossoms framing the corners, elegant thin rose-gold metallic border, clean glowing white open center, enchanting fairytale aesthetic, high quality artistic botanical illustration',
    negativeKeywords: 'text, letters, words, cursive script, signatures, typography, watermark, flowers obstructing the middle',
    previewBg: 'linear-gradient(135deg, #fce7f3 0%, #f3e8ff 100%)'
  },
  sports_champion_victory: {
    name: {
      ar: 'بطولة ورياضي (أبطال وتفوق)',
      en: 'Champion Hero & Sports Victory',
      de: 'Champion Held & Siegerehrung'
    },
    description: {
      ar: 'إطار أزرق ملكي وفضي ديناميكي، إكليل غار ذهبي أنيق على الحواف، تصميم بطولي مشرق',
      en: 'Dynamic royal blue and silver shield frame, subtle gold laurel wreath corner accents, energetic champion aesthetic',
      de: 'Dynamisches Königsblau-Design, Lorbeerkranz-Akzente, Sieger-Optik'
    },
    recommendedTextColor: 'dark',
    promptKeywords: 'championship certificate background, dynamic royal blue and metallic silver borders, subtle gold laurel wreath embellishments in corners, bold prestigious award backdrop, large clean open light-gray center, victory celebration theme, modern crisp graphic layout',
    negativeKeywords: 'text, words, typography, letters, numbers, medals with text, logos, cluttered center',
    previewBg: 'linear-gradient(135deg, #dbeafe 0%, #bfdbfe 100%)'
  },
  cyber_futuristic_neon: {
    name: {
      ar: 'مستقبلي حديث ونيون أنيق',
      en: 'Futuristic Neon & Tech Excellence',
      de: 'Futuristisches Tech-Design'
    },
    description: {
      ar: 'خلفية داكنة مع خطوط نيون زرقاء وذهبية مضيئة على الحواف فقط، مساحة مظلمة هادئة في المنتصف',
      en: 'Sleek dark cyberpunk tech certificate background, luminous cyan and amber circuit borders, dark matte safe center',
      de: 'Dunkles Tech-Design, dezente leuchtende Cyan-Linien am Rand'
    },
    recommendedTextColor: 'light',
    promptKeywords: 'futuristic dark technology certificate background, glowing cyan and gold neon fiber optic border lines, subtle matte slate-dark backdrop, sleek sci-fi digital diploma frame, ultra clean dark empty central area, 8k render, modern cutting edge design',
    negativeKeywords: 'text, typography, letters, words, placeholder, code text, watermarks, bright center glare',
    previewBg: 'linear-gradient(135deg, #020617 0%, #0f172a 100%)'
  }
};

/**
 * Generates an optimized, highly descriptive prompt tailored for external AI image generators.
 */
export function generateAIBackgroundPrompt(options: PromptGeneratorOptions): string {
  const preset = AI_STYLE_PRESETS[options.style] || AI_STYLE_PRESETS.luxury_gold_navy;

  const orientationSection = `A4 Landscape format certificate background design (aspect ratio 1.414:1, 2480x1754 pixels).`;

  const safeZonesSection = `
EXACT SAFE ZONES SPECIFICATION (CRITICAL):
- Top 20%: Reserved for Certificate Title and Header.
- Center 35%: Completely EMPTY and UNCLUTTERED safe zone for Student Name (MUST be clear, high contrast, with zero textures, zero illustrations, and zero clutter).
- Mid-Bottom 25%: Clean empty area for Certificate Description and Achievement Statement.
- Bottom 20%: Empty left and right safe zones for Issue Date, Teacher Handwriting Signature, and Center Stamp.
`;

  const negativeMandate = `
STRICT NEGATIVE CONSTRAINTS (VERY IMPORTANT):
- DO NOT generate ANY text, words, letters, numbers, or dummy placeholder typography (no "Certificate", no "Award", no "John Doe", no "Lorem Ipsum").
- DO NOT generate fake handwritten signatures or mock dates.
- DO NOT add watermarks, stock photo stamps, or logos.
- Leave all central text areas 100% BLANK. This image is strictly a background canvas layer that will have dynamic data and typography overlaid programmatically by our software.
`;

  let prompt = `${preset.promptKeywords}. ${orientationSection} ${safeZonesSection} ${negativeMandate}`;

  if (options.colorPalette && options.colorPalette.trim()) {
    prompt += ` Custom Color Palette: ${options.colorPalette.trim()}.`;
  }

  if (options.extraDetails && options.extraDetails.trim()) {
    prompt += ` Extra Design Touch: ${options.extraDetails.trim()}.`;
  }

  // Platform specific tuning
  if (options.aiPlatform === 'midjourney') {
    prompt += ` --ar 141:100 --v 6.1 --style raw --no text, typography, letters, words, watermark, signature, font, handwriting, numbers, label, logo, fake name`;
  } else if (options.aiPlatform === 'dalle') {
    prompt = `Create a pure background illustration for a certificate: ${prompt} Do not include any text or words anywhere in the image.`;
  }

  return prompt.trim();
}

/**
 * Review20 pass7 core #5: downscale/re-encode a certificate
 * background so what gets STORED is bounded (max edge 1920px, max
 * ~1.5 MB data URL) instead of persisting the raw pick whole into
 * synced storage. Returns null when it cannot get under the cap
 * (caller refuses honestly ar/en/de).
 */
function downscaleCertificateBackground(
  img: CanvasImageSource,
  originalDataUrl: string,
  width: number,
  height: number
): { dataUrl: string; width: number; height: number } | null {
  const withinStoredCap = dataUrlApproxBytes(originalDataUrl) <= CERTIFICATE_BACKGROUND_MAX_STORED_BYTES;
  const withinDimension = Math.max(width, height) <= CERTIFICATE_BACKGROUND_MAX_DIMENSION_PX;
  if (withinStoredCap && withinDimension) {
    return { dataUrl: originalDataUrl, width, height };
  }
  if (typeof document === 'undefined') return null;
  let target = scaledDimensions(width, height, CERTIFICATE_BACKGROUND_MAX_DIMENSION_PX);
  for (let attempt = 0; attempt < 6; attempt++) {
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    // Certificate backgrounds are opaque; flatten alpha on white so
    // JPEG re-encode never turns transparent areas black.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.88, 0.8, 0.72, 0.64]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrlApproxBytes(dataUrl) <= CERTIFICATE_BACKGROUND_MAX_STORED_BYTES) {
        return { dataUrl, width: target.width, height: target.height };
      }
    }
    if (target.width <= 960) break;
    target = scaledDimensions(target.width, target.height, Math.max(960, Math.floor(target.width * 0.85)));
  }
  return null;
}

const CERT_BG_TOO_LARGE_MESSAGE = (sizeBytes: number) => {
  const sizeMb = (sizeBytes / 1024 / 1024).toFixed(1);
  const limitMb = Math.round(CERTIFICATE_BACKGROUND_MAX_RAW_BYTES / 1024 / 1024);
  return `الصورة كبيرة جدًا (${sizeMb} ميجا) — الحد الأقصى ${limitMb} ميجا، اختر صورة أصغر. ` +
    `Image too large (${sizeMb} MB) — max ${limitMb} MB, pick a smaller image. ` +
    `Bild zu groß (${sizeMb} MB) — max. ${limitMb} MB, bitte ein kleineres Bild wählen.`;
};

/**
 * Validates an uploaded background image file for resolution, aspect ratio, and file format.
 * Review20 pass7 core #5: file.size is gated BEFORE readAsDataURL,
 * and the returned dataUrl is downscaled to the stored cap — the
 * raw pick is never persisted whole.
 */
export async function validateCertificateBackgroundFile(file: File): Promise<BackgroundValidationResult> {
  const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
  if (!allowedTypes.includes(file.type.toLowerCase())) {
    return {
      isValid: false,
      isPerfectRatio: false,
      width: 0,
      height: 0,
      aspectRatio: 0,
      aspectRatioLabel: '0:0',
      dataUrl: '',
      fileSizeKB: Math.round(file.size / 1024),
      errorMessage: 'صيغة الملف غير مدعومة. يرجى اختيار صورة بصيغة PNG أو JPG أو WebP. Unsupported file type — pick a PNG, JPG or WebP image. Nicht unterstützter Dateityp — bitte ein PNG-, JPG- oder WebP-Bild wählen.'
    };
  }

  if (!isCertificateBackgroundFileSizeValid(file.size)) {
    return {
      isValid: false,
      isPerfectRatio: false,
      width: 0,
      height: 0,
      aspectRatio: 0,
      aspectRatioLabel: '0:0',
      dataUrl: '',
      fileSizeKB: Math.round(file.size / 1024),
      errorMessage: CERT_BG_TOO_LARGE_MESSAGE(file.size)
    };
  }

  // Pass8 #5: bound DECODED dimensions from the header before any
  // read/decode — a small panorama/crafted PNG full-decoded to
  // hundreds of MB before the downscale below could apply.
  const probedDims = await probeBlobImageDimensions(file);
  if (probedDims && !isImageDimensionWithinDecodeCap(probedDims)) {
    return {
      isValid: false,
      isPerfectRatio: false,
      width: probedDims.width,
      height: probedDims.height,
      aspectRatio: probedDims.width / Math.max(1, probedDims.height),
      aspectRatioLabel: '0:0',
      dataUrl: '',
      fileSizeKB: Math.round(file.size / 1024),
      errorMessage:
        `أبعاد الصورة كبيرة جدًا (${probedDims.width}×${probedDims.height}) — الحد الأقصى ${IMAGE_DECODE_MAX_EDGE_PX} بكسل للضلع و${Math.round(IMAGE_DECODE_MAX_PIXELS / 1000000)} مليون بكسل إجمالاً، اختر صورة أصغر أبعادًا. ` +
        `Image dimensions too large (${probedDims.width}x${probedDims.height}) — max ${IMAGE_DECODE_MAX_EDGE_PX}px per edge and ${Math.round(IMAGE_DECODE_MAX_PIXELS / 1000000)} megapixels total, pick a smaller-dimension image. ` +
        `Bildabmessungen zu groß (${probedDims.width}x${probedDims.height}) — max. ${IMAGE_DECODE_MAX_EDGE_PX}px pro Kante und ${Math.round(IMAGE_DECODE_MAX_PIXELS / 1000000)} Megapixel insgesamt, bitte ein Bild mit kleineren Abmessungen wählen.`
    };
  }

  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = e => {
      const dataUrl = e.target?.result as string;
      if (!dataUrl) {
        resolve({
          isValid: false,
          isPerfectRatio: false,
          width: 0,
          height: 0,
          aspectRatio: 0,
          aspectRatioLabel: '0:0',
          dataUrl: '',
          fileSizeKB: Math.round(file.size / 1024),
          errorMessage: 'فشل في قراءة ملف الصورة.'
        });
        return;
      }

      const finishWithSource = (source: CanvasImageSource, width: number, height: number) => {
        const ratio = width / Math.max(1, height);
        const ratioLabel = `${ratio.toFixed(2)}:1`;
        const fileSizeKB = Math.round(file.size / 1024);

        // A4 Landscape is ~1.414. Standard landscape range is 1.25 to 1.65
        const isLandscape = width > height;
        const isIdealRatio = ratio >= 1.30 && ratio <= 1.55;
        const isAcceptableRatio = ratio >= 1.20 && ratio <= 1.75;

        if (!isLandscape) {
          resolve({
            isValid: false,
            isPerfectRatio: false,
            width,
            height,
            aspectRatio: ratio,
            aspectRatioLabel: ratioLabel,
            dataUrl,
            fileSizeKB,
            errorMessage: 'الصورة رأسية (Portrait). شهادات التقدير تتطلب صورة أفقية (Landscape) بأبعاد A4.'
          });
          return;
        }

        let warning: string | undefined;
        if (!isIdealRatio) {
          warning = `نسبة أبعاد الصورة (${ratioLabel}) تختلف قليلاً عن النسبة القياسية لشهادات A4 (1.41:1). سيتم احتواء الصورة وتوسيطها بأناقة دون قص عشوائي.`;
        }

        if (width < 1200) {
          warning = (warning ? `${warning} ` : '') + 'دقة الصورة أقل من 1200 بكسل. للحصول على طباعة فائقة الجودة لشهادة PDF يُفضل دقة 1920x1080 أو أعلى.';
        }

        // Bound what will be stored: downscale/re-encode to the
        // stored cap, or refuse honestly instead of persisting a
        // multi-MB data URL into synced storage.
        const stored = downscaleCertificateBackground(source, dataUrl, width, height);
        if (!stored) {
          resolve({
            isValid: false,
            isPerfectRatio: false,
            width,
            height,
            aspectRatio: ratio,
            aspectRatioLabel: ratioLabel,
            dataUrl: '',
            fileSizeKB,
            errorMessage: `تعذر ضغط الصورة تحت حد التخزين (${(CERTIFICATE_BACKGROUND_MAX_STORED_BYTES / 1024 / 1024).toFixed(1)} ميجا) — اختر صورة أصغر أو أبسط. ` +
              `Could not compress the image under the storage limit (${(CERTIFICATE_BACKGROUND_MAX_STORED_BYTES / 1024 / 1024).toFixed(1)} MB) — pick a smaller or simpler image. ` +
              `Bild konnte nicht unter das Speicherlimit (${(CERTIFICATE_BACKGROUND_MAX_STORED_BYTES / 1024 / 1024).toFixed(1)} MB) komprimiert werden — bitte ein kleineres Bild wählen.`
          });
          return;
        }
        if (stored.dataUrl !== dataUrl) {
          warning = (warning ? `${warning} ` : '') +
            `تم تصغير الصورة إلى ${stored.width}×${stored.height} (${Math.round(dataUrlApproxBytes(stored.dataUrl) / 1024)} كيلوبايت) قبل الحفظ لتوفير مساحة التخزين.`;
        }

        resolve({
          isValid: true,
          isPerfectRatio: isIdealRatio,
          width: stored.width,
          height: stored.height,
          aspectRatio: ratio,
          aspectRatioLabel: ratioLabel,
          dataUrl: stored.dataUrl,
          fileSizeKB: Math.round(dataUrlApproxBytes(stored.dataUrl) / 1024),
          warning
        });
      };

      const failDecode = () => {
        resolve({
          isValid: false,
          isPerfectRatio: false,
          width: 0,
          height: 0,
          aspectRatio: 0,
          aspectRatioLabel: '0:0',
          dataUrl: '',
          fileSizeKB: Math.round(file.size / 1024),
          errorMessage: 'ملف الصورة تالف أو غير صالح للاستخدام.'
        });
      };

      // Pass8 #5: when the header probe knows the dimensions and
      // they exceed the stored edge, decode RESIZED via
      // createImageBitmap so no full-resolution bitmap is
      // materialized; fall back to the Image decode (still under
      // the dimension cap above) when that is unavailable/fails.
      const decodeViaImage = () => {
        const img = new Image();
        img.onload = () => finishWithSource(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
        img.onerror = failDecode;
        img.src = dataUrl;
      };
      if (
        probedDims &&
        Math.max(probedDims.width, probedDims.height) > CERTIFICATE_BACKGROUND_MAX_DIMENSION_PX &&
        typeof createImageBitmap === 'function'
      ) {
        const target = scaledDimensions(probedDims.width, probedDims.height, CERTIFICATE_BACKGROUND_MAX_DIMENSION_PX);
        createImageBitmap(file, {
          resizeWidth: target.width,
          resizeHeight: target.height,
          resizeQuality: 'high',
        })
          .then(bitmap => {
            try {
              // EXIF orientation can swap the axes vs the header;
              // trust the decoded bitmap's aspect for the ratio.
              const swapped =
                (bitmap.width > bitmap.height) !== (probedDims.width > probedDims.height);
              finishWithSource(
                bitmap,
                swapped ? probedDims.height : probedDims.width,
                swapped ? probedDims.width : probedDims.height
              );
            } finally {
              bitmap.close?.();
            }
          })
          .catch(decodeViaImage);
      } else {
        decodeViaImage();
      }
    };

    reader.onerror = () => {
      resolve({
        isValid: false,
        isPerfectRatio: false,
        width: 0,
        height: 0,
        aspectRatio: 0,
        aspectRatioLabel: '0:0',
        dataUrl: '',
        fileSizeKB: Math.round(file.size / 1024),
        errorMessage: 'تعذر قراءة ملف الصورة من جهازك.'
      });
    };

    reader.readAsDataURL(file);
  });
}

/**
 * Retrieves all AI Certificate Backgrounds including soft-deleted P2P tombstones.
 */
export async function getAllAIBackgroundsIncludingDeleted(): Promise<AICertificateBackground[]> {
  try {
    const list = await storage.getItem<AICertificateBackground[]>(STORAGE_KEY_AI_BACKGROUNDS);
    return Array.isArray(list) ? list.filter((b) => b && b.id) : [];
  } catch (err) {
    console.error('Failed to get AI backgrounds:', err);
    return [];
  }
}

/**
 * Retrieves all active (non-deleted) AI Certificate Backgrounds from storage.
 */
export async function getSavedAIBackgrounds(): Promise<AICertificateBackground[]> {
  const all = await getAllAIBackgroundsIncludingDeleted();
  return all.filter((b) => !b.deleted);
}

function notifyAiBackgroundsMutated(recordId: string): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent('gluck-ai-backgrounds-mutated', { detail: { id: recordId } }));
      window.dispatchEvent(new CustomEvent('gluck-local-data-mutated', { detail: { source: 'customAiBackgrounds', id: recordId } }));
    } catch {
      // Ignore event dispatch errors
    }
  }
}

/**
 * Saves a new AI Certificate Background to persistent storage.
 */
export async function saveAIBackground(bg: Omit<AICertificateBackground, 'id' | 'createdAt'> & { id?: string }): Promise<AICertificateBackground> {
  // Review20 pass7 core #5: storage bound backstop — an uncapped
  // data URL must never enter synced storage, whatever the caller.
  if (!isCertificateBackgroundStoredSizeValid(bg.imageUrl)) {
    throw new Error(CERT_BG_TOO_LARGE_MESSAGE(dataUrlApproxBytes(bg.imageUrl)));
  }
  const current = await getAllAIBackgroundsIncludingDeleted();
  const now = Date.now();
  const newBg: AICertificateBackground = {
    ...bg,
    id: bg.id || `ai_bg_${now}_${Math.random().toString(36).substring(2, 6)}`,
    createdAt: (bg as any).createdAt || now,
    updatedAt: now,
    deleted: false
  };

  const updated = [newBg, ...current.filter(b => b.id !== newBg.id)];
  await storage.setItem(STORAGE_KEY_AI_BACKGROUNDS, updated);
  notifyAiBackgroundsMutated(newBg.id);
  return newBg;
}

/**
 * Updates an existing AI Certificate Background.
 */
export async function updateAIBackground(id: string, updates: Partial<AICertificateBackground>): Promise<AICertificateBackground[]> {
  if (updates.imageUrl !== undefined && !isCertificateBackgroundStoredSizeValid(updates.imageUrl)) {
    throw new Error(CERT_BG_TOO_LARGE_MESSAGE(dataUrlApproxBytes(updates.imageUrl)));
  }
  const current = await getAllAIBackgroundsIncludingDeleted();
  const now = Date.now();
  const updated = current.map(b => b.id === id ? { ...b, ...updates, updatedAt: now } : b);
  await storage.setItem(STORAGE_KEY_AI_BACKGROUNDS, updated);
  notifyAiBackgroundsMutated(id);
  return updated.filter(b => !b.deleted);
}

/**
 * Soft-deletes an AI Certificate Background by ID so P2P sync propagates the deletion.
 */
export async function deleteAIBackground(id: string): Promise<AICertificateBackground[]> {
  const current = await getAllAIBackgroundsIncludingDeleted();
  const now = Date.now();
  const updated = current.map(b =>
    b.id === id ? { ...b, deleted: true, updatedAt: now, deletedAt: now } : b
  );
  await storage.setItem(STORAGE_KEY_AI_BACKGROUNDS, updated);
  notifyAiBackgroundsMutated(id);
  return updated.filter(b => !b.deleted);
}

