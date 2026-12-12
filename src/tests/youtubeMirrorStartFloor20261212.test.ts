/**
 * Start-date floor for the Grain → YouTube mirror (Abdo's rule,
 * 2026-12-12: "يبدأ يرفع من تاريخ إمبارح" — start uploading from
 * yesterday, 2026-12-11). The automatic YouTube queue skips
 * recordings whose lesson date (Africa/Cairo) is before
 * MIRROR_START_DATE, so the daily budget stops draining into the
 * older backlog. Explicit teacher upload requests are exempt.
 *
 * Run: npx tsx src/tests/youtubeMirrorStartFloor20261212.test.ts
 */
import assert from 'node:assert/strict';
import {
  MIRROR_START_DATE,
  resolveMirrorStartDate,
  isBeforeMirrorStart,
  applyMirrorStartFloor
} from '../../scripts/grain-youtube-mirror.mjs';

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

const rec = (id: string, startDatetime: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: `Freitag - 09:00 - Group ${id}`,
  startDatetime,
  ...extra
});

async function main(): Promise<void> {
  check('floor constant is yesterday, 2026-12-11', () => {
    assert.equal(MIRROR_START_DATE, '2026-12-11');
  });

  check('Dec 10 lesson is before the floor (skipped)', () => {
    assert.equal(isBeforeMirrorStart(rec('thu', '2026-12-10T17:30:00+02:00')), true);
  });

  check('Dec 11 lesson is on the floor (uploaded)', () => {
    assert.equal(isBeforeMirrorStart(rec('fri', '2026-12-11T09:00:00+02:00')), false);
  });

  check('Dec 12 lesson is after the floor (uploaded)', () => {
    assert.equal(isBeforeMirrorStart(rec('sat', '2026-12-12T10:00:00+02:00')), false);
  });

  check('floor uses the Cairo lesson date, not UTC', () => {
    // 2026-12-10T23:30Z is already Dec 11 in Cairo (+02) → kept.
    assert.equal(isBeforeMirrorStart(rec('late', '2026-12-10T23:30:00Z')), false);
    // 2026-12-10T21:30Z is still Dec 10 23:30 in Cairo → skipped.
    assert.equal(isBeforeMirrorStart(rec('early', '2026-12-10T21:30:00Z')), true);
  });

  check('undated recording is not proven old (kept, existing flows handle it)', () => {
    assert.equal(isBeforeMirrorStart(rec('nodate', '')), false);
    assert.equal(isBeforeMirrorStart({ id: 'x' }), false);
  });

  check('applyMirrorStartFloor splits Dec 10 / 11 / 12 and preserves order', () => {
    const queue = [
      rec('dec04', '2026-12-04T09:00:00+02:00'),
      rec('dec10', '2026-12-10T17:30:00+02:00'),
      rec('dec11', '2026-12-11T09:00:00+02:00'),
      rec('dec12', '2026-12-12T10:00:00+02:00')
    ];
    const { kept, skipped } = applyMirrorStartFloor(queue);
    assert.deepEqual(skipped.map((r) => r.id), ['dec04', 'dec10']);
    assert.deepEqual(kept.map((r) => r.id), ['dec11', 'dec12']);
  });

  check('explicit teacher upload request is exempt from the floor', () => {
    const queue = [
      rec('old-auto', '2026-12-04T09:00:00+02:00'),
      rec('old-tapped', '2026-12-04T10:00:00+02:00', { explicitYoutubeRequest: true })
    ];
    const { kept, skipped } = applyMirrorStartFloor(queue);
    assert.deepEqual(kept.map((r) => r.id), ['old-tapped']);
    assert.deepEqual(skipped.map((r) => r.id), ['old-auto']);
  });

  check('custom startDate moves the floor', () => {
    const queue = [rec('dec11', '2026-12-11T09:00:00+02:00')];
    assert.equal(applyMirrorStartFloor(queue, { startDate: '2026-12-12' }).skipped.length, 1);
    assert.equal(applyMirrorStartFloor(queue, { startDate: '2026-12-01' }).kept.length, 1);
  });

  check('resolveMirrorStartDate: valid override wins, garbage falls back to the constant', () => {
    assert.equal(resolveMirrorStartDate('2026-12-01'), '2026-12-01');
    assert.equal(resolveMirrorStartDate(''), MIRROR_START_DATE);
    assert.equal(resolveMirrorStartDate(undefined), MIRROR_START_DATE);
    assert.equal(resolveMirrorStartDate('yesterday'), MIRROR_START_DATE);
    assert.equal(resolveMirrorStartDate('2026-13-40'), MIRROR_START_DATE);
  });

  check('empty / missing queue is safe', () => {
    assert.deepEqual(applyMirrorStartFloor([]), { kept: [], skipped: [] });
    assert.deepEqual(applyMirrorStartFloor(undefined), { kept: [], skipped: [] });
  });

  console.log(`\n${passed} passed, 0 failed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
