/** Decorative/certificate fonts load on demand only (keeps startup light).
 * UI fonts (Alexandria + Cairo) stay in index.html. */
const HREF =
  'https://fonts.googleapis.com/css2?family=Alex+Brush&family=Amiri:ital,wght@0,400;0,700;1,400;1,700&family=Aref+Ruqaa:wght@400;700&family=Caveat:wght@400..700&family=Cinzel:wght@400..900&family=Dancing+Script:wght@400..700&family=Great+Vibes&family=Pinyon+Script&family=Playfair+Display:ital,wght@0,400..900;1,400..900&family=Plus+Jakarta+Sans:ital,wght@0,300..800;1,300..800&display=swap';

let pending: Promise<void> | null = null;

export function ensureDecorativeFonts(): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve();
  if (document.getElementById('decorative-fonts')) return pending ?? Promise.resolve();
  pending = new Promise((resolve) => {
    const link = document.createElement('link');
    link.id = 'decorative-fonts';
    link.rel = 'stylesheet';
    link.href = HREF;
    link.onload = () => resolve();
    link.onerror = () => resolve(); // fall back to serif/cursive stacks
    document.head.appendChild(link);
  });
  return pending;
}
