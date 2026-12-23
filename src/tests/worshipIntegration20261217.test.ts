import assert from 'node:assert';
import { readFileSync } from 'node:fs';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
};
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

check('worship tab wired in context, nav, drawer, desktop, reorder', () => {
  assert.ok(read('src/context/AppContext.tsx').includes("'worship'"));
  assert.ok(read('src/components/BottomNav.tsx').includes('MoonStar'));
  assert.ok(read('src/components/Header.tsx').includes("activeTab === 'worship'"));
  assert.ok(read('src/components/desktop/DesktopSidebar.tsx').includes("'worship'"));
  assert.ok(read('src/components/ReorderBottomNavModal.tsx').includes('worship:'));
});

check('home card + view route + sync init in App', () => {
  const app = read('src/App.tsx');
  assert.ok(app.includes('<PrayerHomeCard />'));
  assert.ok(app.includes("case 'worship': return <WorshipView />"), 'worship route in keep-alive switch (2026-12-23)');
  assert.ok(app.includes('initWorshipSync()'));
  assert.ok(app.includes('extra?.worship'));
});

check('lesson rebuild cannot cancel worship notifications', () => {
  const svc = read('src/services/notificationService.ts');
  assert.ok(svc.includes('20000000'));
  assert.ok(svc.includes('extra?.worship'));
});

check('native adhan receiver is not exported (er4 hole not copied)', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const idx = manifest.indexOf('.AdhanReceiver');
  assert.ok(idx > 0);
  assert.ok(manifest.slice(idx, idx + 200).includes('android:exported="false"'));
  assert.ok(manifest.includes('.PrayerTimesWidget'));
  assert.ok(manifest.includes('.AdhanService'));
});

check('full adhan setting defaults on, native only path', () => {
  assert.ok(read('src/services/worship/worshipSettings.ts').includes('fullAdhanEnabled: true'));
  assert.ok(read('src/services/worship/worshipSync.ts').includes('scheduleFullAdhanAlarms'));
});

check('MainActivity string literals are valid Java (no escaped quotes)', () => {
  const main = read('android/app/src/main/java/com/glueck/app/MainActivity.java');
  assert.ok(!main.includes('\\"'), 'MainActivity must not contain \\" outside a string');
  assert.ok(main.includes('registerPlugin(WorshipPlugin.class)'));
});

console.log(`worshipIntegration20261217: ${passed} checks passed`);
