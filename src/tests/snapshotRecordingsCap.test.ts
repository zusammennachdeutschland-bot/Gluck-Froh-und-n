/**
 * N4 pin test (third-pass review 2026-12-07): the portal snapshot's
 * recordings cap must agree between the publisher and firestore.rules.
 *
 * R1-28 raised the snapshot to 20 recordings but the rules still capped
 * recordings at 5, so every publish for a student with 6+ recordings was
 * rejected with PERMISSION_DENIED — and the auto-pass retried it forever.
 * This test reads both caps out of the source files and asserts they
 * agree, so a future cap change in one place fails loudly until the
 * other place is changed to match. It does NOT deploy the rules.
 *
 * Run: ./node_modules/.bin/tsx src/tests/snapshotRecordingsCap.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed += 1;
      console.log(`ok - ${name}`);
    })
    .catch((err) => {
      console.error(`FAIL - ${name}`);
      throw err;
    });
}

async function main(): Promise<void> {
  await check('publisher recordings cap == firestore.rules recordings cap (N4)', () => {
    const publisherSrc = read('src/services/parentPortalSnapshotPublisher.ts');
    const publisherMatch = publisherSrc.match(/if \(recordings\.length >= (\d+)\) break;/);
    assert.ok(
      publisherMatch,
      'publisher must cap the recordings loop with `if (recordings.length >= N) break;`'
    );
    const publisherCap = Number(publisherMatch![1]);
    assert.ok(Number.isInteger(publisherCap) && publisherCap > 0, 'publisher cap must be a positive integer');

    const rulesSrc = read('firestore.rules');
    const rulesMatch = rulesSrc.match(/data\.recordings\.size\(\) <= (\d+)/);
    assert.ok(
      rulesMatch,
      'firestore.rules (isValidParentPortalSnapshot) must cap recordings with `data.recordings.size() <= N`'
    );
    const rulesCap = Number(rulesMatch![1]);
    assert.ok(Number.isInteger(rulesCap) && rulesCap > 0, 'rules cap must be a positive integer');

    assert.equal(
      publisherCap,
      rulesCap,
      `publisher cap (${publisherCap}) must equal the firestore.rules cap (${rulesCap}) — otherwise snapshots with more recordings than the rules allow are rejected with PERMISSION_DENIED`
    );
  });

  await check('portal DTO recordings cap matches the publisher cap', () => {
    // The server DTO slices snapshot.recordings before serving the
    // portal; a DTO cap below the publisher cap would silently hide
    // recordings the snapshot legitimately carries.
    const publisherSrc = read('src/services/parentPortalSnapshotPublisher.ts');
    const publisherCap = Number(publisherSrc.match(/if \(recordings\.length >= (\d+)\) break;/)![1]);
    const serverSrc = read('src/api/expressApp.ts');
    const dtoMatch = serverSrc.match(
      /dto\.recordings = \(Array\.isArray\(snapAny\.recordings\)[^;]*?\)\s*\.slice\(0, (\d+)\)/
    );
    assert.ok(dtoMatch, 'server DTO must slice snapshot.recordings with `.slice(0, N)`');
    assert.equal(
      Number(dtoMatch![1]),
      publisherCap,
      `DTO recordings cap (${dtoMatch![1]}) must equal the publisher cap (${publisherCap})`
    );
  });

  console.log(`✅ Snapshot recordings cap pin passed (${passed} checks)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
