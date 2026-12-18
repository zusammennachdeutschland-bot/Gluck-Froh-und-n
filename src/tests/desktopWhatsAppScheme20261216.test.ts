/**
 * PC-only WhatsApp desktop scheme (2026-12-16): in the Electron build,
 * numeric-phone WhatsApp links become whatsapp://send?phone=… so the OS
 * opens the registered desktop client (ZapFast) instead of WhatsApp Web.
 * Android (Capacitor) and plain web keep https://wa.me/… unchanged.
 * Run: npx tsx src/tests/desktopWhatsAppScheme20261216.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildWhatsAppUrl } from '../utils/phoneUtils';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const pc = { electronDesktop: true };
const notPc = { electronDesktop: false };

check('PC: numeric phone + text -> whatsapp://send with %20/%23 encoding', () => {
  assert.equal(
    buildWhatsAppUrl('01120980854', 'Invoice #123 is attached', pc),
    'whatsapp://send?phone=201120980854&text=Invoice%20%23123%20is%20attached',
  );
  assert.equal(
    buildWhatsAppUrl('+20 011 2098 0854', undefined, pc),
    'whatsapp://send?phone=201120980854',
  );
});

check('Android/web (not Electron): wa.me unchanged', () => {
  assert.equal(buildWhatsAppUrl('01120980854', 'Hallo', notPc), 'https://wa.me/201120980854?text=Hallo');
  // No window/electronBridge in this runtime -> default stays wa.me.
  assert.equal(buildWhatsAppUrl('01120980854'), 'https://wa.me/201120980854');
});

check('PC: username and no-phone picker stay on wa.me (scheme needs digits)', () => {
  assert.equal(buildWhatsAppUrl('@omar.student', 'Hallo', pc), 'https://wa.me/omar.student?text=Hallo');
  assert.equal(buildWhatsAppUrl('', 'Hallo', pc), 'https://wa.me/?text=Hallo');
  assert.equal(buildWhatsAppUrl(undefined, undefined, pc), 'https://wa.me/');
});

check('detection is Electron-bridge only, never Capacitor/Android', () => {
  const src = read('src/utils/phoneUtils.ts');
  assert.ok(src.includes('electronBridge?.isElectron'), 'PC detection must use the Electron preload bridge');
  // Code only (the word may appear in explanatory comments): no Capacitor
  // import or API call may drive the branch.
  assert.ok(!/from\s+['"][^'"]*capacitor/i.test(src) && !/\bCapacitor\s*[.(]/.test(src), 'phoneUtils must not branch on Capacitor/Android');
});

check('Electron main: validated whatsapp: only, wa.me/group rewrite, no raw passthrough', () => {
  const main = read('electron/main.cjs');
  assert.ok(main.includes('function toDesktopWhatsAppUrl(parsed)'));
  assert.ok(main.includes("'whatsapp://send?phone=' + phone"));
  assert.ok(main.includes("'https://web.whatsapp.com/accept?code='"));
  assert.ok(main.includes("/^\\d{6,15}$/"), 'phone must be 6-15 digits');
  // whatsapp: is not in the generic allowlist; only the reconstructed URL opens.
  assert.ok(main.includes("new Set(['https:', 'http:', 'mailto:', 'tel:'])"));
  // Pass3 P3-4: opens via the fallback helper (wa.me if no handler),
  // still only the reconstructed whatsapp: URL, never raw passthrough.
  assert.ok(main.includes('openExternalWithFallback('));
  assert.ok(main.includes('whatsappHttpsFallback(desktopWhatsApp)'));
});

check('hardcoded phone wa.me links now go through the builder', () => {
  assert.ok(read('src/components/TeacherAttendanceModal.tsx').includes('buildWhatsAppUrl(secretaryPhone, textToShare)'));
  assert.ok(read('src/components/SettingsView.tsx').includes("buildWhatsAppUrl('201156435802'"));
});

console.log(`\ndesktopWhatsAppScheme20261216: ${passed} checks passed`);
