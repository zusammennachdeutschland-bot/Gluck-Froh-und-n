/**
 * Web (Vercel) WhatsApp external-app setting (2026-12-17): Abdo uses
 * the Vercel web build on his PC, so a device-local Settings toggle
 * makes WhatsApp links whatsapp://send?… for ZapFast instead of
 * WhatsApp Web. Off by default; hard-off in the native Android app;
 * group invites convert too; usernames/picker stay on wa.me.
 * Run: npx tsx src/tests/whatsappExternalAppWeb20261217.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildWhatsAppGroupUrl,
  buildWhatsAppUrl,
  encodeWhatsAppText,
  isWhatsAppExternalAppEnabled,
  setWhatsAppExternalAppEnabled,
  whatsAppLinkTarget,
  WHATSAPP_EXTERNAL_APP_STORAGE_KEY,
} from '../utils/phoneUtils';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const on = { electronDesktop: false, externalApp: true };
const off = { electronDesktop: false, externalApp: false };

check('web setting ON: numeric phone -> whatsapp://send with %20/%23 encoding', () => {
  assert.equal(
    buildWhatsAppUrl('01120980854', 'Invoice #123 is attached', on),
    'whatsapp://send?phone=201120980854&text=Invoice%20%23123%20is%20attached',
  );
  assert.equal(buildWhatsAppUrl('01120980854', undefined, on), 'whatsapp://send?phone=201120980854');
});

check('strict encoding: formatting/specials survive whatsapp:// exact', () => {
  const text = "*Bold* _italic_ ~strike~\nLine 2 & # + % 'quoted' (x) ! 🎉";
  const url = buildWhatsAppUrl('01120980854', text, on);
  assert.ok(!/[!'()*]/.test(url.split('&text=')[1]), 'no raw !\'()* in query');
  assert.equal(decodeURIComponent(url.split('&text=')[1]), text, 'round-trips exact');
  assert.ok(url.includes('%2ABold%2A'), 'asterisks escaped');
  assert.ok(url.includes('%0A'), 'newline escaped');
  assert.ok(url.includes('%26') && url.includes('%23') && url.includes('%2B') && url.includes('%25'));
  // Arabic + German round-trip.
  const ar = 'مرحباً يا بودي، Übung für morgen';
  assert.equal(decodeURIComponent(encodeWhatsAppText(ar)), ar);
  // Broken emoji (lone surrogate) must not throw URIError.
  assert.equal(decodeURIComponent(encodeWhatsAppText('a\uD800b')), 'a\uFFFD'+'b');
  // Electron main uses the same strict encoder.
  assert.ok(read('electron/main.cjs').includes('function encodeWhatsAppText(text)'));
});

check('web setting OFF (default): wa.me unchanged', () => {
  assert.equal(buildWhatsAppUrl('01120980854', 'Hallo', off), 'https://wa.me/201120980854?text=Hallo');
  // No window/localStorage in this runtime -> default stays wa.me.
  assert.equal(buildWhatsAppUrl('01120980854'), 'https://wa.me/201120980854');
  assert.equal(isWhatsAppExternalAppEnabled(), false);
});

check('setting ON: username stays on wa.me, no-phone picker opens WhatsApp Web', () => {
  assert.equal(buildWhatsAppUrl('@omar.student', 'Hallo', on), 'https://wa.me/omar.student?text=Hallo');
  assert.equal(buildWhatsAppUrl('', 'Hallo', on), 'whatsapp://send?text=Hallo');
});

check('group invite converts only when external app is in play', () => {
  const invite = 'https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv';
  assert.equal(buildWhatsAppGroupUrl(invite, on), 'whatsapp://chat?code=AbCdEfGhIjKlMnOpQrStUv');
  assert.equal(buildWhatsAppGroupUrl(invite, off), invite);
  assert.equal(buildWhatsAppGroupUrl('chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv', on), 'whatsapp://chat?code=AbCdEfGhIjKlMnOpQrStUv');
  // Not an invite / bad code: untouched, never a guessed scheme URL.
  assert.equal(buildWhatsAppGroupUrl('https://example.com/AbCdEfGhIjKlMnOpQrStUv', on), '', 'pass2: invalid invite never opens');
  assert.equal(buildWhatsAppGroupUrl('https://chat.whatsapp.com/short', on), '', 'pass2: short code rejected');
  assert.equal(buildWhatsAppGroupUrl('', on), '');
});

check('anchor target: scheme same-tab, https new tab', () => {
  assert.equal(whatsAppLinkTarget('whatsapp://send?phone=201120980854'), undefined);
  assert.equal(whatsAppLinkTarget('https://wa.me/201120980854'), '_blank');
});

check('flag is device-local and hard-off on native Android', () => {
  const store = new Map<string, string>();
  const fakeWindow: Record<string, unknown> = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    },
  };
  (globalThis as Record<string, unknown>).window = fakeWindow;
  try {
    assert.equal(isWhatsAppExternalAppEnabled(), true, 'web default ON (PC build, no scheme landing page)');
    setWhatsAppExternalAppEnabled(true);
    assert.equal(store.get(WHATSAPP_EXTERNAL_APP_STORAGE_KEY), '1');
    assert.equal(isWhatsAppExternalAppEnabled(), true);
    assert.equal(buildWhatsAppUrl('01120980854', 'Hallo'), 'whatsapp://send?phone=201120980854&text=Hallo');
    // Native Android app: flag ignored even when set — mobile unchanged.
    fakeWindow.Capacitor = { isNativePlatform: () => true };
    assert.equal(isWhatsAppExternalAppEnabled(), false);
    assert.equal(buildWhatsAppUrl('01120980854', 'Hallo'), 'https://wa.me/201120980854?text=Hallo');
    delete fakeWindow.Capacitor;
    setWhatsAppExternalAppEnabled(false);
    assert.equal(isWhatsAppExternalAppEnabled(), false);
  } finally {
    delete (globalThis as Record<string, unknown>).window;
  }
});

check('Settings toggle: web-only, wired to the device-local flag', () => {
  const settings = read('src/components/SettingsView.tsx');
  assert.ok(settings.includes('showWhatsAppExternalAppToggle = !Capacitor.isNativePlatform() && !isElectronDesktop()'));
  assert.ok(settings.includes('setWhatsAppExternalAppEnabled(next)'));
  assert.ok(settings.includes('فتح واتساب في ZapFast على الكمبيوتر'));
  assert.ok(settings.includes('role="switch"'));
});

check('send sites open through openWhatsAppUrl, group sends convert invites', () => {
  assert.ok(read('src/components/ArabicParentReportModal.tsx').includes('openWhatsAppUrl(buildWhatsAppGroupUrl(effectiveGroupLink))'));
  assert.ok(read('src/components/WhatsAppDispatchQueueModal.tsx').includes('openWhatsAppUrl(groupLink ? buildWhatsAppGroupUrl(groupLink)'));
  const phone = read('src/utils/phoneUtils.ts');
  assert.ok(phone.includes('toPcWhatsAppWebUrl'), 'stored/hardcoded links rewritten to ZapFast scheme on PC');
  assert.ok(!phone.includes('whatsapp://send/?'), 'no slash form ZapFast/Kio chokes on');
  assert.ok(!phone.includes('whatsapp://chat/?'), 'group form is chat?code, no slash');
});

console.log(`\nwhatsappExternalAppWeb20261217: ${passed} checks passed`);
