/**
 * Fix165-L: one clipboard helper returning success, so "Copied ✓" is
 * only shown after the write actually resolves (WebView focus/
 * permission rejections used to claim success and paste stale text).
 * Falls back to a hidden textarea + execCommand where the async
 * clipboard API is unavailable.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    throw new Error('clipboard API unavailable');
  } catch {
    let ta: HTMLTextAreaElement | null = null;
    try {
      ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      // Round18: the textarea may hold a portal link — never leave it
      // in the DOM when select/execCommand throws.
      try { ta?.remove(); } catch { /* already gone */ }
    }
  }
}

export const COPY_FAILED = {
  ar: 'تعذّر النسخ — انسخ النص يدوياً',
  en: 'Copy failed — copy the text manually',
  de: 'Kopieren fehlgeschlagen – Text manuell kopieren',
} as const;
