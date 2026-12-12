import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getLessonsForDate } from '../utils/dailyLessonUtils';

const timeline = readFileSync(new URL('../components/TodaysProgressTimeline.tsx', import.meta.url), 'utf8');
const appContext = readFileSync(new URL('../context/AppContext.tsx', import.meta.url), 'utf8');

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

// Captured shape from Abdo's 2026-12-08 21:34 screenshot: today's upcoming
// online lesson is shown on Home even when no stored lesson row exists yet
// (the projector creates it). Names are synthetic here.
check('Home can show a projected lesson that is not in stored lessons', () => {
  const group: any = {
    id: 'g-outside-cancel',
    name: 'Synthetic Group',
    type: 'online',
    scheduleDays: ['Tuesday'],
    scheduleTime: '22:00',
    lessonDurationMinutes: 60,
    sessionCount: 4,
    monthlyPackagePrice: 0,
  };
  const shown = getLessonsForDate('2026-12-08', [], [group], [], { includeCancelled: true });
  assert.equal(shown.length, 1);
  assert.equal(shown[0].id, 'l_auto_g-outside-cancel_2026-12-08_2200');
  assert.equal(shown[0].status, 'scheduled');
});

check('outside quick-cancel passes the shown lesson snapshot, not only its id', () => {
  assert.ok(
    timeline.includes('cancelLesson(targetLesson.id, undefined, targetLesson)'),
    'quick-cancel must pass targetLesson so a projected lesson can be materialized as cancelled'
  );
});

check('cancelLesson accepts and uses a lesson snapshot fallback', () => {
  assert.ok(
    appContext.includes('cancelLesson: (lessonId: string, notes?: string, lessonSnapshot?: Lesson) => void'),
    'context type must expose the snapshot parameter'
  );
  // cancelLesson lives in the lessons domain now (AppContext keeps a thin
  // useCallback wrapper over cancelLessonImpl); the body is unchanged.
  const lessonsSrc = readFileSync(new URL('../context/domains/lessons.ts', import.meta.url), 'utf8');
  assert.ok(
    lessonsSrc.includes('export function cancelLessonImpl(ctx: AppCtx, lessonId: string, notes?: string, lessonSnapshot?: Lesson)'),
    'cancelLesson implementation must accept the snapshot'
  );
  assert.ok(
    lessonsSrc.includes('lessonSnapshot?.id === lessonId ? lessonSnapshot : null'),
    'cancel target/updater must fall back to the snapshot when the lesson is not stored/selected'
  );
});

check('outside quick actions use an in-app confirmation, not window.confirm', () => {
  assert.ok(!timeline.includes('window.confirm('), 'window.confirm can be swallowed in the Android WebView');
  assert.ok(timeline.includes('pendingQuickAction'), 'quick actions must arm an in-app confirmation');
  assert.ok(timeline.includes('data-testid="quick-action-confirm"'), 'confirmation dialog must render in-app');
});

console.log(`outsideQuickCancel: ${passed} checks passed`);
