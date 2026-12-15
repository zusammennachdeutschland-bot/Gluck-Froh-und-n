import assert from 'node:assert';
import { readFileSync } from 'node:fs';
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const index = read('index.html');
assert.ok(index.includes('family=Alexandria') && index.includes('family=Cairo'), 'UI fonts kept');
assert.ok(!index.includes('Cinzel') && !index.includes('Dancing'), 'decorative fonts trimmed');
assert.ok(read('src/shared/decorativeFonts.ts').includes('ensureDecorativeFonts'));
assert.ok(read('src/shared/firebaseCloudSync.ts').includes('persistentLocalCache'));
assert.ok(!read('src/shared/firebaseCloudSync.ts').includes('memoryLocalCache'));
// 2026-12-15: multi-tab manager writes shared client state to
// localStorage; full localStorage crashed Firestore (Elternportal 0/71).
// Native Android (single WebView) must use the single-tab manager and
// prune the legacy multi-tab keys; web keeps multi-tab.
const cloudSync = read('src/shared/firebaseCloudSync.ts');
assert.ok(cloudSync.includes('persistentSingleTabManager(undefined)'), 'native single-tab manager');
assert.ok(cloudSync.includes('isAndroidNativePlatform()'), 'tab manager chosen by platform');
assert.ok(cloudSync.includes('pruneLegacyMultitabLocalStorageKeys'), 'legacy multi-tab keys pruned');
assert.ok(cloudSync.includes("'firestore_clients_'"), 'prunes firestore_clients keys');
const loading = read('src/components/LoadingScreen.tsx');
assert.ok(loading.includes('HomeSkeleton') && !loading.includes('animate-spin'), 'home skeleton, no spinner');
assert.ok(read('src/components/Skeleton.tsx').includes('skeleton-shimmer'));
assert.ok(read('src/pages/ParentPortalPage.tsx').includes('pp-skel-wrap'));
assert.ok(read('src/components/GrainRecordingsLibraryView.tsx').includes('SkeletonList'));
assert.ok(index.includes("localStorage.getItem('dl_accent_color')") && index.includes("localStorage.getItem('dl_theme')"), 'theme applied before first paint');
assert.ok(index.indexOf('dl_accent_color') < index.indexOf('/src/main.tsx'), 'early theme script precedes app bundle');
console.log('speed/skeleton pins passed');
