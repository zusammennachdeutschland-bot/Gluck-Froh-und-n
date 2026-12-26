import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseLocalCommand } from '../utils/aiAssistant';
const timeline = readFileSync('src/components/TodaysProgressTimeline.tsx', 'utf8');
const boody = readFileSync('src/components/AiAssistantView.tsx', 'utf8');
assert.ok(timeline.includes('const visibleLessons = processedLessons.filter(p => !isFinished(p))'));
assert.ok(!timeline.includes('lastFinishedIdx'));
assert.ok(timeline.includes('aria-controls="finished-lessons-dropdown"'));
assert.ok(timeline.includes('aria-expanded={showFinished}'));
assert.ok(timeline.includes('الحصص المنتهية'));
assert.ok(!timeline.includes('Abgeschlossene Lektionen (${finishedLessons.length})'), 'no separate finished-lessons card; Heute header is the toggle');
assert.equal((timeline.match(/aria-controls="finished-lessons-dropdown"/g) || []).length, 1);
const r: any = parseLocalCommand('اعرض الحصص اللي خلصت', { students: [], groups: [] });
assert.equal(r?.kind, 'actions');
assert.deepEqual(
  { type: r.actions[0].type, tab: r.actions[0].tab, sub: r.actions[0].sub },
  { type: 'navigate', tab: 'home', sub: 'finished-lessons' });
assert.ok(timeline.includes("d?.sub === 'finished-lessons'"));
assert.ok(boody.includes('اعرض الحصص اللي خلصت'));
assert.ok(boody.includes('w-8 h-12 md:bottom-24 md:w-9 md:h-9'));
assert.ok(!boody.includes('w-[52px] h-[76px]') && !boody.includes('w-11 h-16'));
console.log('hideFinishedHome20261226: ok');
