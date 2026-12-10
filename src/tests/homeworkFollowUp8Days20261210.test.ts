import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  HOMEWORK_FOLLOWUP_MAX_AGE_DAYS,
  isHomeworkAssignmentWithinFollowUpWindow,
} from '../utils/homeworkFollowUpUtils';

let checks = 0;
const ok = (cond: unknown, msg: string) => { assert.ok(cond, msg); checks++; };

const now = Date.parse('2026-12-10T09:17:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const at = (msAgo: number) => ({ createdAt: new Date(now - msAgo).toISOString() });

ok(HOMEWORK_FOLLOWUP_MAX_AGE_DAYS === 8, 'window is 8 days');
ok(isHomeworkAssignmentWithinFollowUpWindow(at(0), now), 'today visible');
ok(isHomeworkAssignmentWithinFollowUpWindow(at(8 * DAY), now), 'exactly 8 days stays');
ok(!isHomeworkAssignmentWithinFollowUpWindow(at(8 * DAY + 1), now), 'over 8 days hidden');
ok(!isHomeworkAssignmentWithinFollowUpWindow(at(30 * DAY), now), '30 days hidden');
ok(isHomeworkAssignmentWithinFollowUpWindow(at(-DAY), now), 'future date visible');
ok(isHomeworkAssignmentWithinFollowUpWindow({}, now), 'missing createdAt visible');
ok(isHomeworkAssignmentWithinFollowUpWindow({ createdAt: 'not-a-date' }, now), 'invalid createdAt visible');
ok(isHomeworkAssignmentWithinFollowUpWindow(null, now), 'null assignment visible');

// Modal wiring: list + tab count use the same filtered set.
const src = readFileSync(
  join(process.cwd(), 'src/shared/components/LernstudioHomeworkModal.tsx'),
  'utf8'
);
ok(src.includes('isHomeworkAssignmentWithinFollowUpWindow(a)'), 'follow-up list filters by age');
ok(src.includes('متابعة الواجبات ({followUpAssignments.length})'), 'tab count uses filtered set');
ok(src.includes('جميع الواجبات ({filteredAssignments.length})'), 'all-count uses filtered list');

console.log(`homeworkFollowUp8Days20261210: ${checks} checks passed`);
