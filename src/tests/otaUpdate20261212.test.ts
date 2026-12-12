import assert from 'node:assert';
// @ts-ignore - pure helper only; plugin import is side-effect free under tsx
import { shouldApplyOta } from '../shared/otaUpdate';

const sum = 'a'.repeat(64);
assert.equal(shouldApplyOta({ version: 'abc', url: '/ota/bundle.zip', checksum: sum }, 'bundled', null), true);
assert.equal(shouldApplyOta({ version: 'abc', url: '/ota/bundle.zip', checksum: sum }, 'abc', null), false, 'same version skipped');
assert.equal(shouldApplyOta({ version: 'abc', url: '/ota/bundle.zip', checksum: sum }, 'bundled', 'abc'), false, 'failed version not retried');
assert.equal(shouldApplyOta({ version: 'abc', url: '/ota/bundle.zip', checksum: 'nope' }, 'bundled', null), false, 'bad checksum rejected');
assert.equal(shouldApplyOta(null, 'bundled', null), false);
assert.equal(shouldApplyOta({}, 'bundled', null), false);
console.log('otaUpdate20261212: all assertions passed');
