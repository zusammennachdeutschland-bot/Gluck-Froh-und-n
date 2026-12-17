// Group send opens the group directly — 2026-12-12.
// Abdo, second complaint: "بيفتح واتس و بيقولي اختار إنت الجروب"
// (it opens WhatsApp and asks HIM to choose the group).
// Root cause: the group report send ran the card-image share FIRST.
// An image ACTION_SEND cannot name a group chat (no phone; the
// xxx@g.us jid cannot be derived from an invite link), so WhatsApp
// always answered with its chat picker — and when the report fit the
// caption, that picker was the whole send; the invite-link step
// never ran. Fix: with a saved invite link there is no image share
// at all — card PNG saved, text on clipboard, invite link opens the
// group. No saved link keeps the picker flow (nothing names the chat).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groupReportSendPlan } from '../utils/reportCardShare';

const LINK = 'https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv';

// Plan: saved invite link -> direct-open, anything else -> picker.
assert.equal(groupReportSendPlan(LINK), 'direct-open', 'saved invite link opens group directly');
assert.equal(groupReportSendPlan('chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv'), 'direct-open', 'bare invite host still direct');
assert.equal(groupReportSendPlan('  ' + LINK + '  '), 'direct-open', 'whitespace tolerated');
assert.equal(groupReportSendPlan(''), 'image-picker', 'no link keeps picker flow');
assert.equal(groupReportSendPlan(null), 'image-picker', 'null link keeps picker flow');
assert.equal(groupReportSendPlan(undefined), 'image-picker', 'undefined link keeps picker flow');
assert.equal(groupReportSendPlan('https://wa.me/201234567890'), 'image-picker', 'wa.me cannot name a group');
assert.equal(groupReportSendPlan('https://example.com/group'), 'image-picker', 'non-WhatsApp URL rejected');

const share = readFileSync('src/utils/reportCardShare.ts', 'utf8');
assert.ok(share.includes('saveOnly?: boolean'), 'shareLessonReportCard takes saveOnly');
assert.ok(share.includes("if (input.saveOnly) return 'saved';"), 'saveOnly saves the PNG and shares nothing');

const modal = readFileSync('src/components/ArabicParentReportModal.tsx', 'utf8');
assert.ok(
  modal.includes("groupReportSendPlan(effectiveGroupLink) === 'direct-open'"),
  'group send branches on the direct-open plan'
);
assert.ok(
  modal.includes("shareCardForSend('group', groupText, undefined, effectiveGroupLink, true)"),
  'direct-open saves the card only, no image share'
);
assert.ok(
  modal.includes('openWhatsAppUrl(buildWhatsAppGroupUrl(effectiveGroupLink))'),
  'direct-open opens the invite link itself'
);
// The picker flow survives ONLY as the no-link fallback.
const directIdx = modal.indexOf("groupReportSendPlan(effectiveGroupLink) === 'direct-open'");
const pickerIdx = modal.indexOf("accompanyReportSend(() => shareCardForSend('group'");
assert.ok(directIdx > -1 && pickerIdx > directIdx, 'image-picker flow is the else-branch fallback');
// Text is copied before the group opens, so paste works in the chat.
const copyIdx = modal.indexOf('await navigator.clipboard.writeText(groupText);');
assert.ok(copyIdx > -1 && copyIdx < directIdx, 'report text copied to clipboard before opening the group');
// Individual sends unchanged: parent/student still image+caption direct.
assert.ok(modal.includes("shareCardForSend('parent', parentTextToSend, parentPhone)"), 'parent send unchanged');
assert.ok(modal.includes("shareCardForSend('student', studentTextToSend"), 'student send unchanged');

console.log('groupSendDirectOpen20261212: all assertions passed');
