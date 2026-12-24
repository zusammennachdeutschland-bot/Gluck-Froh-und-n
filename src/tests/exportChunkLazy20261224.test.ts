/**
 * Hang hunt team 5 (2026-12-24): startup + OTA serving + entry /
 * lazy-chunk parse on first navigation.
 *
 * Measured before (vite build of this tree): entry main 11,258 KB
 * (gzip 2,470 KB) + static vendors (firebase 954, react 197,
 * motion 129, icons 94, peerjs 89, capacitor-storage 61) + CSS
 * 476 KB. First entry into a tab additionally parsed every static
 * dep of its chunk: Finance ~3.15 MB new JS, Settings ~1.85 MB,
 * Lernstudio ~1.72 MB, Hod ~1.65 MB, Schedule/Students ~1.5 MB —
 * in each case including the 580 KB vendor-export-pdf
 * (jspdf+html2canvas) via static export-util chains
 * (GroupProfileModal -> StudentProfileModal ->
 * certificateExportUtils; HodHub -> printObservationUtils;
 * Lernstudio -> worksheet pdf utils), although export code only
 * runs on an export tap.
 *
 * Pins: jspdf/html2canvas are dynamic-imported at export time only,
 * no manual chunk re-groups them, certificate modals are lazy in
 * the three surfaces that embed them, and the one-tap prefill
 * builder lives in a light util.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

const jspdfFiles = [
  '../services/masterScheduleExportService.ts',
  '../services/schoolScheduleExportService.ts',
  '../shared/lernstudioPdfUtils.ts',
  '../utils/certificateExportUtils.ts',
  '../utils/lernstudioPdfUtils.ts',
  '../utils/printObservationUtils.ts',
  '../utils/termVisitPrintUtils.ts',
  '../utils/weeklyPlanPrintUtils.ts',
];
for (const rel of jspdfFiles) {
  const src = read(rel);
  assert.ok(!/^import\s+(?:\{\s*jsPDF\s*\}|jsPDF)\s+from\s+'jspdf';/m.test(src),
    `${rel}: no static jspdf value import`);
  assert.ok(src.includes('await loadJsPdf()'), `${rel}: jsPDF loaded lazily at export time`);
}

const sanitize = read('../utils/html2canvasColorSanitize.ts');
assert.ok(!/^import html2canvas from 'html2canvas';/m.test(sanitize),
  'html2canvas: no static value import');
assert.ok(sanitize.includes("await import('html2canvas')"),
  'html2canvas dynamic-imported inside the render path');

const loader = read('../utils/loadJsPdf.ts');
assert.ok(loader.includes("await import('jspdf')"), 'loadJsPdf dynamic-imports jspdf');

const vite = read('../../vite.config.ts');
assert.ok(!vite.includes("return 'vendor-export-pdf'"),
  'vite does not pin jspdf/html2canvas into one manual chunk');

for (const rel of [
  '../components/StudentProfileModal.tsx',
  '../components/ArabicParentReportModal.tsx',
  '../components/LessonControlModal.tsx',
]) {
  const src = read(rel);
  assert.ok(!src.includes("from './certificates/CreateCertificateModal'"),
    `${rel}: CreateCertificateModal not statically imported`);
  assert.ok(src.includes("React.lazy(() =>\n  import('./certificates/CreateCertificateModal')"),
    `${rel}: CreateCertificateModal is React.lazy`);
  assert.ok(src.includes("from '../utils/certificatePrefill'"),
    `${rel}: prefill builder from the light util`);
}

const profile = read('../components/StudentProfileModal.tsx');
assert.ok(!profile.includes("from './certificates/CertificatePreviewModal'"),
  'CertificatePreviewModal not statically imported in StudentProfileModal');
assert.ok(!profile.includes("import { downloadCertificatePDF"),
  'certificate export fns not statically imported in StudentProfileModal');

const prefill = read('../utils/certificatePrefill.ts');
assert.ok(prefill.includes('export function buildOneTapCertificatePrefill'),
  'prefill builder lives in utils/certificatePrefill');
const createModal = read('../components/certificates/CreateCertificateModal.tsx');
assert.ok(createModal.includes("export { buildOneTapCertificatePrefill } from '../../utils/certificatePrefill'"),
  'CreateCertificateModal re-exports the builder for compatibility');

for (const rel of [
  '../components/ScheduleView.tsx',
  '../components/StudentsView.tsx',
  '../components/finance/FinanceStudentPayments.tsx',
  '../components/GrainRecordingsLibraryView.tsx',
  '../components/DataHealthCenterModal.tsx',
  '../components/ArabicParentReportModal.tsx',
  '../components/LessonControlModal.tsx',
]) {
  const src = read(rel);
  assert.ok(!/^import \{ GroupProfileModal \}/m.test(src),
    `${rel}: GroupProfileModal not statically imported`);
  assert.ok(src.includes('const GroupProfileModal = React.lazy'),
    `${rel}: GroupProfileModal is React.lazy`);
}
const settings = read('../components/SettingsView.tsx');
assert.ok(!/^import \{ DataHealthCenterModal \}/m.test(settings),
  'Settings: DataHealthCenterModal not statically imported');

console.log('exportChunkLazy20261224: all checks passed');
