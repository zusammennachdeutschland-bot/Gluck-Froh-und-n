import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveGroupInviteLink } from '../utils/whatsappSend.js';

// Abdo 2026-12-11 19:41 EET — share modal "Unterrichtsbericht teilen"
// (Nour und Linda): tapping "An WhatsApp-Gruppe senden" did NOT open
// the group chat — it made him search for the group.
//
// Root cause (code-proven):
//  1. A group has no phone, so the card image share can never name its
//     chat with a `jid` — WhatsAppDirectSharePlugin fired ACTION_SEND
//     with no recipient, so WhatsApp opened its own chat picker.
//  2. The plugin tried com.whatsapp.w4b (Business) FIRST, always —
//     when the group lives in the other installed WhatsApp app, the
//     picker opens where the group does not exist at all.
//  3. The text step only used the group's invite link when one was
//     saved AND the caption did not fit; with no saved link it fell
//     back to wa.me with no phone (a second contact picker). The share
//     modal itself offered NO way to save the link (unlike the
//     reminder / lesson-control modals), so groups without a saved
//     link could never send directly.
//
// Fix: the invite link (chat.whatsapp.com/…) is the only address that
// opens a group chat directly. The modal now captures it once (saved
// on the group, used immediately); the text step always prefers it;
// the native plugin routes the image share to the WhatsApp app that
// handles the link, i.e. where the group lives.

function read(p: string): string {
  return readFileSync(new URL(p, import.meta.url), 'utf8');
}

/** resolveGroupInviteLink: only a real chat.whatsapp.com invite opens a group. */
{
  assert.equal(
    resolveGroupInviteLink('https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv'),
    'https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv',
    'full invite link kept'
  );
  assert.equal(
    resolveGroupInviteLink('chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv'),
    'https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv',
    'bare invite link gets https prefix'
  );
  assert.equal(
    resolveGroupInviteLink('  https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv  '),
    'https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv',
    'surrounding whitespace trimmed'
  );
  assert.equal(
    resolveGroupInviteLink('https://CHAT.WHATSAPP.COM/AbCdEfGhIjKlMnOpQrStUv'),
    'https://CHAT.WHATSAPP.COM/AbCdEfGhIjKlMnOpQrStUv',
    'uppercase host accepted'
  );
  assert.equal(resolveGroupInviteLink('https://wa.me/201234567890'), '', 'wa.me is not a group link');
  assert.equal(resolveGroupInviteLink('https://chat.whatsapp.com.evil.com/AbCd'), '', 'lookalike host rejected');
  assert.equal(resolveGroupInviteLink('https://example.com/group'), '', 'non-WhatsApp URL rejected');
  assert.equal(resolveGroupInviteLink('AbCdEfGhIjKlMnOpQrStUv'), '', 'bare code (no host) rejected');
  assert.equal(resolveGroupInviteLink(''), '', 'empty rejected');
  assert.equal(resolveGroupInviteLink(null), '', 'null rejected');
  assert.equal(resolveGroupInviteLink(undefined), '', 'undefined rejected');
}

/** reportCardShare forwards the invite link to the native plugin — via the
 *  single WhatsApp sending module (whatsappSend), which validates the link
 *  and makes the plugin call. */
{
  const share = read('../utils/reportCardShare.ts');
  const send = read('../utils/whatsappSend.ts');
  assert.ok(share.includes('groupInviteLink?: string'), 'shareLessonReportCard takes groupInviteLink');
  assert.ok(share.includes('shareImageToWhatsAppChat'), 'card share routes through the single sending module');
  assert.ok(share.includes('inviteLink: input.groupInviteLink'), 'raw link handed to the sending module');
  assert.ok(send.includes('inviteLink?: string'), 'plugin interface carries inviteLink');
  assert.ok(
    send.includes('...(inviteLink ? { inviteLink } : {})'),
    'plugin call forwards inviteLink when present'
  );
  assert.ok(
    send.includes('resolveGroupInviteLink(options.inviteLink)'),
    'link is validated before forwarding'
  );
  assert.ok(
    send.includes('export function resolveGroupInviteLink'),
    'resolveGroupInviteLink exported'
  );
}

/** Native plugin: invite-link handler decides the package order for groups. */
{
  const java = read('../../android/app/src/main/java/com/glueck/app/WhatsAppDirectSharePlugin.java');
  assert.ok(java.includes('resolveInviteLinkPackage'), 'invite-link package resolution exists');
  assert.ok(java.includes('Intent.ACTION_VIEW'), 'link resolved via ACTION_VIEW');
  assert.ok(java.includes('MATCH_DEFAULT_ONLY'), 'default handler (not chooser) decides');
  assert.ok(java.includes('orderedPackages'), 'package order is built dynamically');
  assert.ok(
    java.includes('if (linkPackage != null) orderedPackages.add(linkPackage)'),
    'resolved handler tried first'
  );
  assert.ok(java.includes('call.getString("inviteLink", "")'), 'plugin reads inviteLink from the call');
  // Individual sends are untouched: jid still names the chat, fixed order still the fallback.
  assert.ok(java.includes('digits + "@s.whatsapp.net"'), 'jid extra for phone sends unchanged');
  assert.ok(java.includes('private static final String[] PACKAGES'), 'fixed order still exists as fallback');
}

/** Modal: group send prefers the invite link; link can be saved inline. */
{
  const modal = read('../components/ArabicParentReportModal.tsx');
  assert.ok(modal.includes('resolveGroupInviteLink'), 'modal validates the link');
  assert.ok(modal.includes('effectiveGroupWhatsAppLink'), 'effective link computed once');
  assert.ok(
    modal.includes("shareCardForSend('group', groupText, undefined, effectiveGroupLink"),
    'group card share receives the invite link'
  );
  assert.ok(
    modal.includes('const groupOpenUrl = effectiveGroupLink'),
    'group text step opens the invite link directly when saved'
  );
  assert.ok(
    !modal.includes("if (groupWhatsAppLink) {"),
    'old link-or-picker branch is gone'
  );
  assert.ok(
    modal.includes("updateGroup(groupId, { whatsAppGroupLink: link })"),
    'inline save persists the link on the group'
  );
  assert.ok(
    modal.includes('setGroupLinkOverride(link)'),
    'just-saved link is used for this very send'
  );
  assert.ok(
    modal.includes("placeholder=\"https://chat.whatsapp.com/…\""),
    'inline input shown when no link is saved'
  );
  // Individual flows untouched: parent/student still go by phone jid.
  assert.ok(
    modal.includes('buildWhatsAppUrl(parentPhone, parentTextToSend)'),
    'parent send still uses the parent phone'
  );
  assert.ok(
    modal.includes('buildWhatsAppUrl('),
    'wa.me still used for phone sends'
  );
  assert.ok(
    modal.includes("buildWhatsAppUrl('', groupText)"),
    'wa.me picker remains ONLY as the no-link fallback'
  );
}
