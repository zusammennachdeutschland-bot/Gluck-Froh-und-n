/**
 * Report summary-card image (Abdo 2026-12-10, v2 dark navy + gold).
 * Pure data mapping + SVG builder (unit-tested); PNG rendering uses
 * the platform Image/canvas only — no new dependencies. The text
 * report is unchanged; the image is shared as a file alongside it.
 */
export interface ReportCardData {
  title: string;
  dateLabel: string;
  gradeLabel: string;
  modeLabel: string;
  topic: string;
  homework: string;
  attendanceLabel: string;
  homeworkPctLabel: string;
  stars: number; // 0..5, 0 = hide
  ratingLabel: string;
  /** Recordings footer (Telegram/YouTube/Grain) is online-only. */
  isOnline: boolean;
}

const clean = (v: unknown): string => String(v ?? '').replace(/\s+/g, ' ').trim();

export function buildReportCardData(input: {
  title: string;
  dateLabel?: string;
  grade?: string | number | null;
  isOnline: boolean;
  topic?: string;
  homework?: string;
  presentCount?: number;
  totalCount?: number;
  homeworkDoneCount?: number;
  homeworkTotalCount?: number;
  /** Average skill score 0..10 when available. */
  averageScore10?: number | null;
  /**
   * N9-L12: how many distinct skills the average covers. Stars are hidden
   * when fewer than MIN_RATED_SKILLS_FOR_STARS were rated — one 10/10
   * skill must never read as a 5★ "ممتاز". Null = unknown (legacy callers
   * keep the old stars-from-average behaviour).
   */
  ratedSkillCount?: number | null;
}): ReportCardData {
  // Abdo 2026-12-11: NO new-words pills on the card at all — the words
  // came from Grain wrongly anyway, and the pills overflowed the card
  // edge (three long pills laid right-to-left from x=880 ran past the
  // white card's left edge). The `words` input was removed entirely.
  // R23 R13: counts are parent-facing — clamp to [0, total] and treat
  // NaN/Infinity as 0, never print '5 / 3', '175%' or 'NaN%'.
  const count = (v: unknown): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
  const total = count(input.totalCount);
  const hwTotal = count(input.homeworkTotalCount);
  const present = Math.min(total, count(input.presentCount));
  // R42: a half-done homework counts 0.5 — flooring it showed 0%.
  const hwDoneRaw = typeof input.homeworkDoneCount === 'number' && Number.isFinite(input.homeworkDoneCount)
    ? Math.max(0, input.homeworkDoneCount) : 0;
  const hwDone = Math.min(hwTotal, hwDoneRaw);
  const score = typeof input.averageScore10 === 'number' && Number.isFinite(input.averageScore10)
    ? Math.max(0, Math.min(10, input.averageScore10))
    : null;
  const ratedCount = typeof input.ratedSkillCount === 'number' && Number.isFinite(input.ratedSkillCount)
    ? input.ratedSkillCount
    : input.ratedSkillCount == null ? null : 0;
  const stars = score === null || (ratedCount !== null && ratedCount < MIN_RATED_SKILLS_FOR_STARS)
    ? 0
    : Math.max(1, Math.min(5, Math.round(score / 2)));
  return {
    title: clean(input.title) || 'مجموعة اللغة الألمانية',
    dateLabel: clean(input.dateLabel),
    gradeLabel: input.grade === null || input.grade === undefined || clean(input.grade) === ''
      ? ''
      : `Grade ${clean(input.grade).replace(/^grade\s*/i, '')}`,
    modeLabel: input.isOnline ? 'أونلاين' : 'حضوري',
    topic: clean(input.topic),
    homework: clean(input.homework),
    attendanceLabel: total > 0 ? `${present} / ${total}` : '',
    homeworkPctLabel: hwTotal > 0
      ? `${Math.round((hwDone / hwTotal) * 100)}%`
      : '',
    stars,
    ratingLabel: stars >= 5 ? 'ممتاز' : stars === 4 ? 'جيد جداً' : stars === 3 ? 'جيد' : stars > 0 ? 'يحتاج متابعة' : '',
    isOnline: input.isOnline
  };
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** N9-L12: stars need coverage — fewer rated skills than this hides them. */
export const MIN_RATED_SKILLS_FOR_STARS = 3;

/**
 * Review 14 #68: split into grapheme clusters so chunking/truncation
 * never cuts a surrogate pair or ZWJ emoji sequence in half (the old
 * UTF-16 length/slice/regex chunking did). Falls back to code points
 * where Intl.Segmenter is unavailable.
 */
export function graphemeClusters(text: string): string[] {
  const Segmenter = (Intl as any)?.Segmenter;
  if (typeof Segmenter === 'function') {
    return Array.from(new Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (s: any) => s.segment);
  }
  return Array.from(text);
}

const clusterLength = (text: string): number => graphemeClusters(text).length;

/** Naive word wrap by character budget (mixed ar/de text). */
export function wrapCardText(text: string, maxChars: number, maxLines: number): string[] {
  // N9-L6: a single word longer than the budget is chunked — wrapping on
  // spaces only let it overflow the card horizontally.
  const words = clean(text).split(' ').filter(Boolean).flatMap((w) => {
    const clusters = graphemeClusters(w);
    if (clusters.length <= maxChars) return [w];
    const chunks: string[] = [];
    for (let i = 0; i < clusters.length; i += maxChars) {
      chunks.push(clusters.slice(i, i + maxChars).join(''));
    }
    return chunks;
  });
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    if (line && clusterLength(line) + 1 + clusterLength(w) > maxChars) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines) break;
    } else {
      line = line ? `${line} ${w}` : w;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    // N9-L6: the ellipsis fits INSIDE the budget — appending it used to
    // push the last line one char past the card edge.
    const last = lines[maxLines - 1].replace(/…?$/, '');
    lines[maxLines - 1] = `${graphemeClusters(last).slice(0, Math.max(0, maxChars - 1)).join('')}…`;
  }
  return lines;
}

export const REPORT_CARD_FONT_FAMILY = "'Cairo', 'Alexandria', 'Noto Sans Arabic', system-ui, 'Segoe UI', Tahoma, Arial, sans-serif";

export function buildReportCardSvg(data: ReportCardData, logoDataUrl?: string, fontCss?: string): string {
  const W = 1080;
  // N9-L6: H is computed from the laid-out content below (was a fixed
  // 1350) — a full card overflowed it and collided with the footer.
  let H = 1350;
  // Abdo 2026-12-11 (dimensions): chips are laid right-to-left from
  // x=W-70 with estimated widths — a long date label could push the
  // leftmost chip past the card edge, exactly like the word pills did.
  // Drop chips from the leftmost end (mode, then grade) until the row
  // fits the 940px available; the date chip is never dropped.
  const chips = [data.dateLabel, data.gradeLabel, data.modeLabel].filter(Boolean);
  const chipWidths = chips.map((c) => Math.max(140, clusterLength(c) * 23 + 44));
  let chipTotal = chipWidths.reduce((a, b) => a + b, 0) + Math.max(0, chips.length - 1) * 18;
  while (chips.length > 1 && chipTotal > 940) {
    chipTotal -= chipWidths.pop()! + 18;
    chips.pop();
  }
  let chipX = W - 70;
  // A single chip wider than the row is truncated with an ellipsis
  // instead of running past the left edge.
  const chipSvg = chips.map((c) => {
    const label = clusterLength(c) > 38 ? `${graphemeClusters(c).slice(0, 37).join('')}…` : c;
    const w = Math.max(140, clusterLength(label) * 23 + 44);
    chipX -= w;
    const x = chipX;
    chipX -= 18;
    return `<g><rect x="${x}" y="292" width="${w}" height="58" rx="31" fill="none" stroke="#c9a227" stroke-width="2"/><text x="${x + w / 2}" y="331" text-anchor="middle" font-size="27" fill="#f5f0e1">${esc(label)}</text></g>`;
  }).join('');
  const titleLines = wrapCardText(data.title, 40, 2);
  const topicLines = data.topic ? wrapCardText(data.topic, 30, 3) : [];
  const hwLines = data.homework ? wrapCardText(data.homework, 38, 3) : [];
  let y = 438;
  const titleSvg = titleLines.map((l) => {
    const t = `<text x="${W / 2}" y="${y}" text-anchor="middle" font-size="42" font-weight="700" fill="#ffffff">${esc(l)}</text>`;
    y += 52;
    return t;
  }).join('');
  const cardY = y + 6;
  let cy = cardY + 72;
  let body = '';
  if (topicLines.length) {
    body += `<circle cx="930" cy="${cy - 16}" r="34" fill="#7c3aed"/><text x="880" y="${cy}" text-anchor="end" font-size="42" font-weight="700" fill="#141b34">اللي اتشرح النهاردة</text>`;
    cy += 58;
    for (const l of topicLines) {
      body += `<text x="880" y="${cy}" text-anchor="end" font-size="44" font-weight="700" fill="#141b34">${esc(l)}</text>`;
      cy += 50;
    }
  }
  // (No word pills — removed 2026-12-11, see buildReportCardData.)
  if (hwLines.length) {
    body += `<line x1="150" y1="${cy}" x2="930" y2="${cy}" stroke="#e2d9c4" stroke-width="2"/>`;
    cy += 64;
    body += `<circle cx="930" cy="${cy - 16}" r="34" fill="#0d9488"/><text x="880" y="${cy}" text-anchor="end" font-size="42" font-weight="700" fill="#141b34">الواجب</text>`;
    cy += 54;
    for (const l of hwLines) {
      body += `<text x="880" y="${cy}" text-anchor="end" font-size="38" fill="#141b34">${esc(l)}</text>`;
      cy += 46;
    }
  }
  const stats: Array<[string, string, string]> = [];
  if (data.stars > 0) {
    stats.push(['تقييم الحصة', '★★★★★'.slice(0, data.stars) + '☆☆☆☆☆'.slice(0, 5 - data.stars), data.ratingLabel]);
  }
  if (data.attendanceLabel) stats.push(['الحضور', data.attendanceLabel, 'حاضر']);
  if (data.homeworkPctLabel) stats.push(['إنجاز الواجب', data.homeworkPctLabel, 'مكتمل']);
  let statsSvg = '';
  if (stats.length) {
    cy += 20;
    body += `<line x1="150" y1="${cy}" x2="930" y2="${cy}" stroke="#e2d9c4" stroke-width="2"/>`;
    cy += 50;
    const colW = 780 / stats.length;
    statsSvg = stats.map(([label, value, sub], i) => {
      const cx = 930 - colW * i - colW / 2;
      const color = label === 'الحضور' ? '#059669' : label === 'إنجاز الواجب' ? '#2563eb' : '#d97706';
      return `<text x="${cx}" y="${cy}" text-anchor="middle" font-size="30" fill="#64748b">${esc(label)}</text>` +
        `<text x="${cx}" y="${cy + 58}" text-anchor="middle" font-size="46" font-weight="800" fill="${color}">${esc(value)}</text>` +
        (sub ? `<text x="${cx}" y="${cy + 104}" text-anchor="middle" font-size="30" fill="#059669">${esc(sub)}</text>` : '');
    }).join('');
    cy += 112;
  }
  const cardH = Math.max(320, cy - cardY + 30);
  // N9-L6: the canvas grows with the content so the white card bottom
  // (cardY + cardH) always clears the footer band by 170px — the footer
  // text (H-150) and buttons (H-122..H-80) are positioned from H.
  H = Math.max(1350, cardY + cardH + 170);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${REPORT_CARD_FONT_FAMILY}">${fontCss ? `<style>${fontCss}</style>` : ''}
<rect width="${W}" height="${H}" fill="#0b1026"/>
<rect x="26" y="26" width="${W - 52}" height="${H - 52}" rx="44" fill="none" stroke="#c9a227" stroke-width="3"/>
${logoDataUrl ? `<clipPath id="logoClip"><circle cx="880" cy="170" r="108"/></clipPath><image href="${logoDataUrl}" x="772" y="62" width="216" height="216" clip-path="url(#logoClip)"/><circle cx="880" cy="170" r="108" fill="none" stroke="#c9a227" stroke-width="4"/>` : `<circle cx="880" cy="170" r="108" fill="#162032" stroke="#c9a227" stroke-width="4"/><text x="880" y="196" text-anchor="middle" font-size="72" font-weight="800" fill="#f3d078">H·A</text>`}
<text x="730" y="168" text-anchor="end" font-size="88" font-weight="800" fill="#ffffff">تقرير الحصة</text>
<text x="730" y="228" text-anchor="end" font-size="34" letter-spacing="4" fill="#e7c65a">HERR ABDUL-RAHMAN</text>
<line x1="330" y1="256" x2="730" y2="256" stroke="#c9a227" stroke-width="3"/><circle cx="330" cy="256" r="8" fill="#e11d48"/>
${chipSvg}
${titleSvg}
<rect x="70" y="${cardY}" width="940" height="${cardH}" rx="40" fill="#faf7ef"/>
<rect x="70" y="${cardY}" width="940" height="12" rx="6" fill="#c9a227"/>
${body}${statsSvg}
${data.isOnline ? `<text x="1010" y="${H - 150}" text-anchor="end" font-size="32" fill="#f5f0e1">التسجيل واللينكات في رسالة التقرير</text>
<g font-size="30" font-weight="700"><rect x="70" y="${H - 122}" width="250" height="64" rx="32" fill="none" stroke="#38bdf8" stroke-width="2"/><text x="195" y="${H - 80}" text-anchor="middle" fill="#ffffff">✈ Telegram</text><rect x="340" y="${H - 122}" width="250" height="64" rx="32" fill="none" stroke="#ef4444" stroke-width="2"/><text x="465" y="${H - 80}" text-anchor="middle" fill="#ffffff">▶ YouTube</text><rect x="610" y="${H - 122}" width="220" height="64" rx="32" fill="none" stroke="#a78bfa" stroke-width="2"/><text x="720" y="${H - 80}" text-anchor="middle" fill="#ffffff">🎥 Grain</text></g>` : ''}
</svg>`;
}

let fontCssPromise: Promise<string> | null = null;

/**
 * Cairo is already loaded by the app (index.html), but an SVG drawn
 * through <img> is isolated from document fonts, so embed the arabic
 * subsets as data URLs. Best-effort with a short timeout: offline
 * falls back to the system Arabic font, never blocks the report.
 */
export function loadReportCardFontCss(): Promise<string> {
  if (!fontCssPromise) {
    const attempt = (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      try {
        const cssRes = await fetch(
          'https://fonts.googleapis.com/css2?family=Cairo:wght@400;700;800&display=swap',
          { signal: controller.signal }
        );
        if (!cssRes.ok) return '';
        const css = await cssRes.text();
        const blocks = css.match(/\/\* arabic \*\/\s*@font-face \{[^}]+\}/g)
          || css.match(/@font-face \{[^}]+\}/g) || [];
        const embedded: string[] = [];
        for (const block of blocks.slice(0, 3)) {
          const url = block.match(/url\((https:[^)]+)\)/)?.[1];
          const weight = block.match(/font-weight:\s*(\d+)/)?.[1] || '400';
          if (!url) continue;
          const fontRes = await fetch(url, { signal: controller.signal });
          if (!fontRes.ok) continue;
          const buf = new Uint8Array(await fontRes.arrayBuffer());
          let binary = '';
          for (let i = 0; i < buf.length; i += 0x8000) {
            binary += String.fromCharCode(...buf.subarray(i, i + 0x8000));
          }
          const format = url.endsWith('.woff2') ? 'woff2' : 'truetype';
          embedded.push(
            `@font-face{font-family:'Cairo';font-style:normal;font-weight:${weight};` +
            `src:url(data:font/${format};base64,${btoa(binary)}) format('${format}');}`
          );
        }
        // Partial embed (a weight failed) counts as failure for caching:
        // the caller still gets what loaded, the next card retries.
        return embedded.length >= Math.min(3, blocks.length) ? embedded.join('') : '';
      } catch {
        return '';
      } finally {
        clearTimeout(timer);
      }
    })();
    fontCssPromise = attempt;
    // Review 14 #61: a failed first load (offline/timeout) used to be
    // cached for the whole session — every later card silently fell
    // back to the system font. Clear the cache on failure so the next
    // render retries; a successful load stays cached.
    void attempt.then((css) => {
      if (!css && fontCssPromise === attempt) fontCssPromise = null;
    });
  }
  return fontCssPromise;
}

/** Render the card to a PNG data URL (browser/Android WebView). */
export async function renderReportCardPng(data: ReportCardData): Promise<string> {
  let logoDataUrl = '';
  try {
    const base = (import.meta as any).env?.BASE_URL || '/';
    const res = await fetch(`${base}assets/brand/teacher-crest-logo.png`);
    if (res.ok) {
      const blob = await res.blob();
      logoDataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => resolve('');
        reader.readAsDataURL(blob);
      });
    }
  } catch { /* Team34: crest fallback medallion renders instead — branding always shows */ }
  try { await document.fonts?.load("700 40px Cairo"); } catch { /* embedded css below */ }
  const fontCss = await loadReportCardFontCss();
  const svg = buildReportCardSvg(data, logoDataUrl || undefined, fontCss || undefined);
  // N9-L6: the SVG height is dynamic now — size the canvas from it.
  const heightMatch = svg.match(/height="(\d+)"/);
  const canvasHeight = heightMatch ? parseInt(heightMatch[1], 10) : 1350;
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = canvasHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas unavailable');
    ctx.drawImage(img, 0, 0, 1080, canvasHeight);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}
