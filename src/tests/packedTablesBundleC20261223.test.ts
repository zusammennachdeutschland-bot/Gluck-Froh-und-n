// Bundle team C (2026-12-23): packed synonym tables + shared
// recorded-token dedupe. Pins the exact deltas verified key-by-key
// against the pre-split dictionaries.
import assert from 'node:assert';
import { unpackStringDict, unpackStringList } from '../utils/packedTables';
import {
  lookupLessonRecordedToken,
  lookupPaymentRecordedToken,
  lookupAr34RecordedToken,
} from '../shared/recordedTokenSynonyms';

// Decoder round-trips and caches (shared, read-only by contract).
const dict = unpackStringDict('~^a~paid^b~not_paid');
assert.deepEqual(dict, { a: 'paid', b: 'not_paid' });
assert.equal(unpackStringDict('~^a~paid^b~not_paid'), dict);
assert.deepEqual(unpackStringList('~x~y~z'), ['x', 'y', 'z']);
assert.deepEqual(unpackStringDict('~^'), {});
assert.deepEqual(unpackStringList('~'), []);

// lessonUtils effective map == payment reading except anzahlung.
assert.equal(lookupLessonRecordedToken('anzahlung_geleistet'), 'partial');
assert.equal(lookupPaymentRecordedToken('anzahlung_geleistet'), 'advance_payment');
assert.equal(lookupLessonRecordedToken('قبضت_مبلغ_التجمع_البيئي_بالكامل'), 'paid');
assert.equal(lookupLessonRecordedToken('حاضر'), 'present');
assert.equal(lookupLessonRecordedToken('not_a_token_xyz'), undefined);

// AR34 subset: membership gates the shared map; deltas win.
assert.equal(lookupAr34RecordedToken('تم_استلام_الكاش'), 'paid');
assert.equal(lookupAr34RecordedToken('anzahlung_geleistet'), 'advance_payment');
// In the full stack but outside the AR34 subset: stays unmapped.
assert.equal(lookupAr34RecordedToken('قبضت_مبلغ_التجمع_البيئي_بالكامل'), undefined);
// Per-consumer deltas (notification/cleanup/persistence canceled,
// whatsappQueueUtils لا_يوجد) only apply when passed.
assert.equal(lookupAr34RecordedToken('canceled'), undefined);
assert.equal(lookupAr34RecordedToken('canceled', { canceled: 'cancelled' }), 'cancelled');
assert.equal(lookupAr34RecordedToken('لا_يوجد', { 'لا_يوجد': 'none' }), 'none');

console.log('packedTablesBundleC20261223: all checks passed');
