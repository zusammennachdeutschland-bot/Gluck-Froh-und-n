import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// OPEN-PORTAL BUTTON ON THE PORTAL MANAGEMENT PAGE (2026-12-04, Abdo:
// "في صفحة إدارة البورتال عايز اوبشن فتح البورتال نفسها بدل ما أخد كوبي و
// أروح المتصفح"): each student row with an active link gets an "Open
// portal" button next to Copy that opens THAT student's portal link
// directly in the browser — the same token-based URL the copy button
// copies (family links included). No open button for link-less students.
// Mechanism is the app's established window.open(url, '_blank') pattern
// (same as handleWhatsApp on this page and GroupProfileModal /
// StudentProfileModal elsewhere). Run with:
//   npx tsx src/tests/parentPortalOpenLink.test.ts

console.log('--- Running Parent-Portal Open-Link Tests ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

const pageSrc = read('src/pages/ParentPortalManagementPage.tsx');

// PP-OPEN-1: handleOpen resolves the link via linkFor and opens exactly
// one tab with it; a missing/revoked link opens nothing.
check('PP-OPEN-1: handleOpen opens the linkFor URL in a new tab', () => {
  const at = pageSrc.indexOf('const handleOpen = (studentId: string)');
  assert.ok(at > 0, 'handleOpen must exist');
  const nextFn = pageSrc.indexOf('const handleWhatsApp = ', at);
  const body = pageSrc.slice(at, nextFn);
  assert.ok(body.includes('const link = linkFor(studentId);'), 'handleOpen must resolve the link via linkFor (same URL as copy)');
  assert.ok(body.includes('if (!link) return;'), 'handleOpen must do nothing without a link');
  assert.ok(body.includes("window.open(link, '_blank')"), 'handleOpen must open the link with window.open(url, _blank)');
  assert.equal(
    body.split("window.open(link, '_blank')").length - 1,
    1,
    'Exactly one tab opened per open action'
  );
});

// PP-OPEN-2: the button sits in the link branch, right after Copy.
check('PP-OPEN-2: open button renders next to Copy, only when a link exists', () => {
  const branchAt = pageSrc.indexOf('{!link ? (');
  assert.ok(branchAt > 0, 'link/no-link branch must exist');
  const linkBranch = pageSrc.slice(branchAt);
  const copyAt = linkBranch.indexOf('نسخ الرابط');
  const openAt = linkBranch.indexOf('فتح البورتال');
  const waAt = linkBranch.indexOf('إرسال واتساب');
  assert.ok(copyAt > 0 && openAt > 0 && waAt > 0, 'Copy, Open and WhatsApp buttons must all be in the link branch');
  assert.ok(copyAt < openAt && openAt < waAt, 'Open button must sit between Copy and WhatsApp in the link branch');
  assert.ok(linkBranch.includes('<ExternalLink className="w-3.5 h-3.5" />'), 'Open button must use the ExternalLink icon');
  assert.ok(
    linkBranch.includes("{_t('فتح البورتال', 'Open portal', 'Portal öffnen')}"),
    'Open button must be labelled in ar/en/de'
  );
  assert.ok(
    linkBranch.includes('onClick={() => handleOpen(student.id)}'),
    'Open button must call handleOpen for this student'
  );
  assert.ok(linkBranch.includes('disabled={busy}'), 'Open button must respect the busy state like its siblings');
});

// PP-OPEN-3: the no-link branch offers only "create link" — no dead
// open button for students without a link.
check('PP-OPEN-3: no open button in the no-link branch', () => {
  const branchAt = pageSrc.indexOf('{!link ? (');
  const elseAt = pageSrc.indexOf(') : (', branchAt);
  const noLinkBranch = pageSrc.slice(branchAt, elseAt);
  assert.ok(noLinkBranch.includes('إنشاء الرابط'), 'No-link branch must offer creating a link');
  assert.ok(!noLinkBranch.includes('فتح البورتال'), 'No-link branch must not offer opening a portal');
  assert.ok(!noLinkBranch.includes('handleOpen'), 'No-link branch must not call handleOpen');
});

// PP-OPEN-4: copy and open use the SAME link — the opened URL is the
// copied URL (token-based, family link included via linkFor).
check('PP-OPEN-4: copy and open share the same linkFor URL', () => {
  const copyAt = pageSrc.indexOf('const handleCopy = async');
  const copyBody = pageSrc.slice(copyAt, pageSrc.indexOf('const handleOpen', copyAt));
  assert.ok(copyBody.includes('const link = linkFor(studentId);'), 'handleCopy must resolve via linkFor');
  assert.ok(copyBody.includes('await navigator.clipboard.writeText(link);'), 'handleCopy must copy that link');
  const linkForAt = pageSrc.indexOf('const linkFor = (studentId: string)');
  const linkForBody = pageSrc.slice(linkForAt, pageSrc.indexOf('const handleCopy', linkForAt));
  assert.ok(linkForBody.includes('if (!doc || doc.revoked) return null;'), 'linkFor must return null for missing/revoked links');
  assert.ok(
    linkForBody.includes('buildParentPortalLink(getVercelPublicDomain(), doc.token)'),
    'linkFor must build the token-based portal URL (family token included)'
  );
});

// PP-OPEN-5: ExternalLink icon is imported from lucide-react.
check('PP-OPEN-5: ExternalLink imported from lucide-react', () => {
  assert.ok(pageSrc.includes('ExternalLink,'), 'ExternalLink must be imported');
  const importAt = pageSrc.indexOf("} from 'lucide-react';");
  const importBlock = pageSrc.slice(0, importAt);
  assert.ok(importBlock.includes('ExternalLink'), 'ExternalLink must come from the lucide-react import');
});

// PP-OPEN-6: the link text itself stays plain text (no accidental
// second open affordance), and nothing else on the page changed its
// copy/WhatsApp behaviour.
check('PP-OPEN-6: copy and WhatsApp actions untouched', () => {
  assert.ok(pageSrc.includes("await navigator.clipboard.writeText(link);"), 'Copy action must still copy the link');
  assert.ok(
    pageSrc.includes("window.open(buildWhatsAppUrl(phone, message), '_blank')"),
    'WhatsApp action must still open wa.me'
  );
  const pAt = pageSrc.indexOf('<p className="text-[11px] font-mono');
  assert.ok(pAt > 0, 'Link display paragraph must still exist');
  const pEnd = pageSrc.indexOf('</p>', pAt);
  assert.ok(!pageSrc.slice(pAt, pEnd).includes('<a '), 'Link text must stay plain text (no anchor tag)');
});

console.log('🎉 ALL PARENT-PORTAL OPEN-LINK TESTS PASSED!');
