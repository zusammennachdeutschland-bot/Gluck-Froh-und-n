import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  exportPageImagesBundle,
  importPageImagesBundle,
  savePageImageRecord,
  deletePageImageRecord,
  serializePageImagesBundle,
  assertPageImagesBundleExportable,
  computePageImageChecksum,
  PageImagesBundleExportError,
  MAX_PAGE_IMAGES_PER_BUNDLE,
  MAX_PAGE_IMAGES_BUNDLE_CHARS,
  type PageImagesBundlePayload,
} from '../shared/lernstudioPageImageStore';
import { appendPaymentHistory } from '../services/financeService';

// Review20 pass5 core fixes #2 + #3.
// #2: textbook page-images bundle export gates on the import caps
//     (>200 images / >64M chars / single image >8M base64 chars) with a
//     coded refusal the surfaces localize ar/en/de; surfaces write the
//     compact serialization only.
// #3: report-save cycle branches + quick-toggle un-pay/re-pay maintain
//     paymentHistory via appendPaymentHistory (AppContext source pins +
//     the exact append sequences those writers now perform).

console.log('--- Running Review20 Fix5 Core Tests ---');
let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  process.stdout.write(`✓ ${name}\n`);
}
const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

function fakeImage(id: string, base64Data: string) {
  return {
    id,
    fileName: `${id}.jpg`,
    mimeType: 'image/jpeg',
    base64Data,
    sizeBytes: Math.round((base64Data.length * 3) / 4),
    createdAt: 1,
    // R23 R30: export now refuses a stale/fake checksum (image_invalid)
    // — the fixture must carry the real checksum like a stored record.
    checksum: computePageImageChecksum(base64Data),
  };
}
function fakeBundle(images: ReturnType<typeof fakeImage>[]): PageImagesBundlePayload {
  return { app: 'GlueckPageImages', version: '1.0.0', exportedAt: '2026-12-18T00:00:00.000Z', images };
}
function exportError(fn: () => void): PageImagesBundleExportError {
  try {
    fn();
  } catch (err) {
    assert.ok(err instanceof PageImagesBundleExportError, `expected coded export error, got ${err}`);
    return err;
  }
  assert.fail('expected export refusal');
}

/* ------------------------------------------------------------ #2 caps */
await check('pass5 #2: >200 images refused at export with coded error (count carried)', () => {
  const images = Array.from({ length: MAX_PAGE_IMAGES_PER_BUNDLE + 1 }, (_, i) => fakeImage(`p${i}`, 'AAAA'));
  const err = exportError(() => assertPageImagesBundleExportable(fakeBundle(images)));
  assert.equal(err.code, 'too_many_images');
  assert.equal(err.imageCount, MAX_PAGE_IMAGES_PER_BUNDLE + 1);
  // Exactly at the cap is exportable.
  assertPageImagesBundleExportable(fakeBundle(images.slice(0, MAX_PAGE_IMAGES_PER_BUNDLE)));
});

await check('pass5 #2: single image over the per-image cap refused (import would skip it)', () => {
  const err = exportError(() =>
    assertPageImagesBundleExportable(fakeBundle([fakeImage('big', 'A'.repeat(8 * 1024 * 1024 + 4))])),
  );
  assert.equal(err.code, 'image_too_large');
});

await check('pass5 #2: bundle over the 64M-char import cap refused before writing', () => {
  // 9 images x ~7.5M chars: each under the per-image cap, total over 64M.
  const chunk = 'A'.repeat(7_500_000);
  const images = Array.from({ length: 9 }, (_, i) => fakeImage(`b${i}`, chunk));
  const err = exportError(() => assertPageImagesBundleExportable(fakeBundle(images)));
  assert.equal(err.code, 'bundle_too_large');
  assert.ok((err.bundleChars || 0) > MAX_PAGE_IMAGES_BUNDLE_CHARS);
});

await check('pass5 #2: exportPageImagesBundle itself refuses a >200 library; small bundle round-trips compact', async () => {
  const ids: string[] = [];
  try {
    for (let i = 0; i < MAX_PAGE_IMAGES_PER_BUNDLE + 1; i++) {
      const id = `fix5_page_${i}`;
      ids.push(id);
      await savePageImageRecord({ ...fakeImage(id, 'QUJD'), checksum: undefined });
    }
    await assert.rejects(
      () => exportPageImagesBundle(ids),
      (err: unknown) => err instanceof PageImagesBundleExportError && err.code === 'too_many_images',
    );
    // A restorable subset exports, serializes compact, and imports back.
    const bundle = await exportPageImagesBundle(ids.slice(0, 2));
    const json = serializePageImagesBundle(bundle);
    assert.equal(json, JSON.stringify(bundle));
    assert.ok(!json.includes('\n'), 'compact serialization has no pretty-print newlines');
    const res = await importPageImagesBundle(json);
    assert.equal(res.invalidCount, 0);
    assert.equal(res.importedCount + res.skippedDuplicates, 2);
  } finally {
    for (const id of ids) await deletePageImageRecord(id);
  }
});

await check('pass5 #2: both export surfaces write compact + localize the refusal ar/en/de', () => {
  const smart = read('src/components/SmartBackupCenter.tsx');
  const grammar = read('src/shared/components/GrammarPageImagesPanel.tsx');
  for (const [name, src] of [['SmartBackupCenter', smart], ['GrammarPageImagesPanel', grammar]] as const) {
    assert.ok(src.includes('serializePageImagesBundle(bundle)'), `${name} writes compact bundle`);
    assert.ok(!src.includes('JSON.stringify(bundle, null, 2)'), `${name} no longer pretty-prints the bundle`);
    assert.ok(src.includes('PageImagesBundleExportError'), `${name} handles the coded refusal`);
    assert.ok(src.includes('too_many_images'), `${name} distinguishes the count cap`);
    assert.ok(src.includes('P2P'), `${name} points at the working P2P transfer`);
  }
  // ar/en/de refusal strings on both surfaces.
  assert.ok(smart.includes('لم يتم التصدير') && smart.includes('Export refused') && smart.includes('Export abgelehnt'));
  assert.ok(grammar.includes('لم يتم التصدير') && grammar.includes('Export refused') && grammar.includes('Export abgelehnt'));
});

/* ------------------------------------------------------- #3 history */
await check('pass5 #3: report-save partial then top-up — each collection keeps its own day', () => {
  // New cycle record seeded at report time (partial 400 of 1600).
  const seeded = appendPaymentHistory({} as never, 0, 400, '2026-12-04');
  assert.deepEqual(seeded, [{ date: '2026-12-04', amount: 400 }]);
  // Later report-save top-up: prior 400 stays on 12-04, delta lands today.
  const topped = appendPaymentHistory(
    { dueDate: '2026-12-11', paymentHistory: seeded } as never,
    400,
    1200,
    '2026-12-11',
  );
  assert.deepEqual(topped, [
    { date: '2026-12-04', amount: 400 },
    { date: '2026-12-11', amount: 1200 },
  ]);
  // Legacy record with no history: prior partial seeds on dueDate, only
  // the new delta lands today (whole sum no longer moves forward).
  const legacy = appendPaymentHistory({ dueDate: '2026-12-04' } as never, 400, 400, '2026-12-11');
  assert.deepEqual(legacy, [
    { date: '2026-12-04', amount: 400 },
    { date: '2026-12-11', amount: 400 },
  ]);
  // 0 collected seeds nothing (0-amount is never paid).
  assert.deepEqual(appendPaymentHistory({} as never, 0, 0, '2026-12-11'), []);
  // Plain re-save (delta 0) keeps original dates.
  assert.deepEqual(
    appendPaymentHistory({ paymentHistory: topped } as never, 1600, 0, '2026-12-18'),
    topped,
  );
});

await check('pass5 #3: quick-toggle un-pay clears history; re-pay seeds today; partial keeps prior dates', () => {
  const paid = {
    paidDate: '2026-11-20',
    paymentHistory: [{ date: '2026-11-20', amount: 1600 }],
  } as never;
  const cleared = appendPaymentHistory(paid, 1600, -1600, '2026-12-18');
  assert.deepEqual(cleared, []);
  // Re-pay after un-pay: full re-collected amount lands today.
  const repaid = appendPaymentHistory({ paymentHistory: cleared } as never, 0, 1600, '2026-12-18');
  assert.deepEqual(repaid, [{ date: '2026-12-18', amount: 1600 }]);
  // Quick-pay of a partial record: prior partial keeps its day, only the
  // remainder lands today.
  const partial = appendPaymentHistory(
    { dueDate: '2026-12-04', paymentHistory: [{ date: '2026-12-04', amount: 400 }] } as never,
    400,
    1200,
    '2026-12-18',
  );
  assert.deepEqual(partial, [
    { date: '2026-12-04', amount: 400 },
    { date: '2026-12-18', amount: 1200 },
  ]);
});

await check('pass5 #3: AppContext writers route through appendPaymentHistory (source pins)', () => {
  const app = read('src/context/AppContext.tsx');
  // Report-save open cycle + already-billed + new record.
  assert.ok(app.includes('paymentHistory: appendPaymentHistory(currentRec, currentRec.amountPaid || 0, round2(curPaid - (currentRec.amountPaid || 0)), today)'));
  assert.ok(app.includes('paymentHistory: appendPaymentHistory(billedRec, billedRec.amountPaid || 0, round2(billedPaid - (billedRec.amountPaid || 0)), today)'));
  assert.ok(app.includes('paymentHistory: appendPaymentHistory({} as PaymentRecord, 0, initPaid, today)'));
  // Quick-toggle un-pay + re-pay.
  assert.ok(app.includes('paymentHistory: appendPaymentHistory(p, p.amountPaid || 0, round2(0 - (p.amountPaid || 0)), today)'));
  assert.ok(app.includes('paymentHistory: appendPaymentHistory(p, p.amountPaid || 0, remainder, today)'));
});

console.log(`✅ All Review20 Fix5 Core Tests Passed Successfully! (${passed} checks)`);
