import assert from 'node:assert/strict';
import { buildReportCardData, buildReportCardSvg } from '../utils/reportCardImage.js';
import { buildLessonReportCardData } from '../utils/reportCardShare.js';

// Abdo 2026-12-11 08:40 EET — report card for Abdullah Ahmed, Grade 4,
// Fri 11/12/2026: the "new words" pills (die Bücher / die Hände /
// die Tafel) overflowed the card's left edge, and the words come from
// Grain wrongly anyway. Decision: NO new words on the card at all,
// and no element may overflow the 1080-wide canvas.

/** Every positioned element in the SVG must sit inside the canvas. */
function assertSvgInsideCanvas(svg: string, label: string): void {
  const h = Number(svg.match(/<svg[^>]*height="(\d+)"/)?.[1]);
  assert.ok(h >= 1350, `${label}: canvas height readable (got ${h})`);
  for (const m of svg.matchAll(/<(rect|image) [^>]*>/g)) {
    const tag = m[0];
    const x = Number(tag.match(/ x="([\d.]+)"/)?.[1] ?? 0);
    const y = Number(tag.match(/ y="([\d.]+)"/)?.[1] ?? 0);
    const w = Number(tag.match(/ width="([\d.]+)"/)?.[1] ?? 0);
    const ht = Number(tag.match(/ height="([\d.]+)"/)?.[1] ?? 0);
    assert.ok(x >= 0 && y >= 0, `${label}: ${m[1]} at (${x},${y}) is inside`);
    assert.ok(x + w <= 1080, `${label}: ${m[1]} right edge ${x + w} <= 1080`);
    assert.ok(y + ht <= h, `${label}: ${m[1]} bottom ${y + ht} <= H ${h}`);
  }
  for (const m of svg.matchAll(/<circle [^>]*>/g)) {
    const tag = m[0];
    const cx = Number(tag.match(/ cx="([\d.]+)"/)?.[1] ?? 0);
    const cy = Number(tag.match(/ cy="([\d.]+)"/)?.[1] ?? 0);
    const r = Number(tag.match(/ r="([\d.]+)"/)?.[1] ?? 0);
    assert.ok(cx - r >= 0 && cx + r <= 1080, `${label}: circle cx=${cx} r=${r} inside width`);
    assert.ok(cy - r >= 0 && cy + r <= h, `${label}: circle cy=${cy} r=${r} inside height`);
  }
  for (const m of svg.matchAll(/<text [^>]*>/g)) {
    const tag = m[0];
    const x = Number(tag.match(/ x="([\d.]+)"/)?.[1] ?? 0);
    const y = Number(tag.match(/ y="([\d.]+)"/)?.[1] ?? 0);
    assert.ok(x >= 0 && x <= 1080, `${label}: text x=${x} inside width`);
    assert.ok(y >= 0 && y <= h, `${label}: text y=${y} inside height`);
  }
  for (const m of svg.matchAll(/<line [^>]*>/g)) {
    const tag = m[0];
    for (const attr of ['x1', 'x2']) {
      const v = Number(tag.match(new RegExp(`${attr}="([\\d.]+)"`))?.[1] ?? 0);
      assert.ok(v >= 0 && v <= 1080, `${label}: line ${attr}=${v} inside width`);
    }
    for (const attr of ['y1', 'y2']) {
      const v = Number(tag.match(new RegExp(`${attr}="([\\d.]+)"`))?.[1] ?? 0);
      assert.ok(v >= 0 && v <= h, `${label}: line ${attr}=${v} inside height`);
    }
  }
}

const GRAIN_WORDS = ['die Bücher', 'die Hände', 'die Tafel'];

// Screenshot reproduction: Abdullah Ahmed, Grade 4, Fri 11/12/2026,
// Grain vocabulary present on the lesson — it must NOT reach the card.
const lesson: any = {
  id: 'les-abd', groupId: 'g4', groupName: 'Abdullah Ahmed', title: 'Abdullah Ahmed',
  date: '2026-12-11', time: '07:30', type: 'online', grade: '4',
  grainMeta: {
    approvedVocabulary: [
      { article: 'die', german: 'Bücher' },
      { article: 'die', german: 'Hände' },
      { article: 'die', german: 'Tafel' }
    ],
    extractedLessonContent: {
      neueWoerterUndRedemittel: [{ article: 'die', german: 'Bücher' }]
    }
  },
  report: {
    arabicTopicsExplained: 'شرح المفردات والتطبيقات اللغوية الجديدة إلى الرقم حتى 100',
    arabicHomeworkRequired: 'حفظ الكلمات الجديدة',
    studentAttendance: { s1: 'present' },
    studentHomeworkDone: { s1: 'yes' },
    studentPerformance: {
      s1: { participationScore: 10, understandingScore: 10, speakingScore: 10 }
    }
  }
};
const student: any = { id: 's1', name: 'عبد الله أحمد', groupId: 'g4' };
const group: any = { id: 'g4', name: 'Abdullah Ahmed', grade: '4', type: 'online' };

for (const mode of ['individual', 'group'] as const) {
  const card = buildLessonReportCardData({
    lesson, group, students: [student],
    ...(mode === 'individual' ? { student } : {}),
    mode
  });
  assert.ok(!('words' in card), `${mode}: card data carries no words field`);
  const svg = buildReportCardSvg(card);
  for (const w of GRAIN_WORDS) {
    assert.ok(!svg.includes(w), `${mode}: Grain word "${w}" is not on the card`);
  }
  assert.ok(svg.includes('شرح المفردات'), `${mode}: topic still on the card`);
  assert.ok(svg.includes('حفظ الكلمات الجديدة'), `${mode}: homework still on the card`);
  assertSvgInsideCanvas(svg, `${mode} Abdullah card`);
}

// Dispatch-queue path builds through the same builder: a lesson whose
// report also carries grainMeta must not leak words either.
const dispatchCard = buildLessonReportCardData({
  lesson: {
    ...lesson,
    grainMeta: undefined,
    report: {
      ...lesson.report,
      grainMeta: {
        extractedLessonContent: {
          neueWoerterUndRedemittel: [{ article: 'das', german: 'Buch' }]
        }
      }
    }
  },
  group, students: [student], student, mode: 'individual'
});
assert.ok(!buildReportCardSvg(dispatchCard).includes('das Buch'), 'report grainMeta words stay off the card');
assertSvgInsideCanvas(buildReportCardSvg(dispatchCard), 'dispatch Abdullah card');

// Dimensions: a full card (long topic + homework + stats) still fits,
// and a very long chip label is truncated instead of overflowing.
const fullCard = buildReportCardData({
  title: 'Bana und Layan und Arwa und Fairoz und Lojain',
  dateLabel: 'الخميس 10/12/2026', grade: 5, isOnline: true,
  topic: 'Akkusativ mit bestimmten Artikeln und Präpositionen im Satz und Wortschatz',
  homework: 'حل تدريبات الدرس من صفحة خمسة وثلاثين إلى صفحة أربعين مع مراجعة الكلمات الجديدة كلها',
  presentCount: 5, totalCount: 5,
  homeworkDoneCount: 4, homeworkTotalCount: 5,
  averageScore10: 8, ratedSkillCount: 5
});
assertSvgInsideCanvas(buildReportCardSvg(fullCard), 'full card');
const longChip = buildReportCardSvg(buildReportCardData({
  title: 'X', dateLabel: 'الجمعة 11/12/2026 — حصة إضافية طويلة جداً في الصباح الباكر',
  grade: 10, isOnline: true
}));
assert.ok(longChip.includes('…'), 'over-long chip is truncated with an ellipsis');
assertSvgInsideCanvas(longChip, 'long-chip card');

console.log('reportCardNoWords20261211: all checks passed');
