import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  __redactLiveLinksFromTextForTesting as R,
  __redactPhonesFromTextForTesting as P,
  __stripCredentialKeysForTesting as S,
} from '../api/mcpServer';

/**
 * Team 9/12 real-scenario review 2026-12-22 (settings/supervision/MCP):
 * payment destinations and pairing credentials Abdo actually handles,
 * in the forms they actually appear in notes/exports.
 */
const clean = (s: string) => P(R(s));

// InstaPay payment link (what he sends parents) — scheme + schemeless.
assert.ok(!clean('ادفع هنا https://ipn.eg/S/abdo/instapay/ABC123XYZ').includes('ipn.eg'));
assert.ok(!clean('ادفع ipn.eg/S/abdo/instapay/ABC123').includes('ABC123'));
assert.ok(!clean('instapay://pay?handle=abdo@instapay').includes('abdo'));
// Ordinary text mentioning the service stays.
assert.equal(clean('دفعت انستاباي امبارح'), 'دفعت انستاباي امبارح');

// Labelled pairing/sync + Fawry codes.
assert.ok(!clean('كود الاقتران: 482-913').includes('482'));
assert.ok(!clean('رمز الاقتران 482913').includes('482913'));
assert.ok(!clean('pairing code: 482913').includes('482913'));
assert.ok(!clean('كود المزامنة: 482913').includes('482913'));
assert.ok(!clean('كود فوري: 123456789').includes('123456789'));
// Prose without a code stays.
assert.equal(clean('كود المزامنة مطلوب'), 'كود المزامنة مطلوب');

// Bare Egyptian national ID (valid birth-date part) redacts;
// a 14-digit number with an impossible date stays.
assert.ok(!clean('29901011234567').includes('2990101'));
assert.equal(clean('29913011234567'), '29913011234567');

// Bare wallet keys strip like their suffixed forms.
const stripped = S({
  paymentMethods: {
    vodafoneCash: '01001234567', orangeCash: '01201234567',
    etisalatCash: '01101234567', meeza: '1234567890123456',
    fawry: '123456789', instapay: 'abdo@instapay',
  },
}) as any;
assert.deepEqual(stripped.paymentMethods, {});

// get_finance_accounts redacts the account NAME (wallet number in name).
const mcp = readFileSync('src/api/mcpServer.ts', 'utf8');
assert.ok(mcp.includes('name: redactPhonesFromText(redactLiveLinksFromText(String(a?.name'),
  'finance account name redacted');

// Supervision: whitespace-only complaint/teacher no longer saves blank.
const hod = readFileSync('src/components/HodHubView.tsx', 'utf8');
assert.ok(hod.includes('!complaintForm.studentName.trim()'));
assert.ok(hod.includes('!complaintForm.description.trim()'));
assert.ok(hod.includes('if (!teacherName.trim()) return;'));

console.log('team9 settings/supervision/mcp ok');
