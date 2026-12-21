import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TEACHER_BRAND_NAME,
  TEACHER_BRAND_NAME_AR,
  resolveCertificateTeacherName
} from '../utils/teacherUtils';
import { buildWorksheetData, buildWorksheetHtml } from '../shared/lernstudioWorksheetBuilder';
import { buildReportCardData, buildReportCardSvg } from '../utils/reportCardImage';

// Team 34 (2026-12-21): certificates / PDF / branding ALWAYS show.
// Logo + teacher name + signature must survive blank/whitespace/generic
// legacy values on every surface: all certificate templates, worksheet
// PDF, report-card image, WhatsApp certificate message.
// Run: npx tsx src/tests/team34CertificatesBranding20261221.test.ts

let count = 0;
function check(name: string, fn: () => void): void {
  fn();
  count += 1;
  process.stdout.write(`✓ ${name}\n`);
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

// --- Resolver: blank / whitespace / generic placeholders -> brand name ---
check('blank teacher name resolves to brand (de/en)', () => {
  assert.equal(resolveCertificateTeacherName({}, 'de'), TEACHER_BRAND_NAME);
  assert.equal(resolveCertificateTeacherName({ teacherName: '   ' }, 'en'), TEACHER_BRAND_NAME);
  assert.equal(resolveCertificateTeacherName({ teacherName: '', instructorName: '  ' }, undefined), TEACHER_BRAND_NAME);
});
check('blank teacher name resolves to Arabic brand (ar)', () => {
  assert.equal(resolveCertificateTeacherName({}, 'ar'), TEACHER_BRAND_NAME_AR);
  assert.equal(resolveCertificateTeacherName({ teacherName: ' ' }, 'ar'), TEACHER_BRAND_NAME_AR);
});
check('generic placeholders saved by old code resolve to brand', () => {
  for (const generic of ['Teacher', 'Instructor', 'Lehrkraft', 'Fachlehrkraft', 'Lehrer/in', 'Deutschlehrer', 'Authorized Instructor']) {
    assert.equal(resolveCertificateTeacherName({ teacherName: generic }, 'de'), TEACHER_BRAND_NAME, generic);
  }
  for (const generic of ['المعلم', 'المعلم المشرف', 'المشرف التقني', 'المعلم الفاضل', 'المعلم المعتمد', 'الأستاذ الفاضل']) {
    assert.equal(resolveCertificateTeacherName({ teacherName: generic }, 'ar'), TEACHER_BRAND_NAME_AR, generic);
  }
});
check('real teacher name is preserved (trimmed), generic instructor skipped', () => {
  assert.equal(
    resolveCertificateTeacherName({ teacherName: '  Herr Abdul-rahman Ghareeb  ' }, 'de'),
    'Herr Abdul-rahman Ghareeb'
  );
  assert.equal(
    resolveCertificateTeacherName({ teacherName: 'Lehrer/in', instructorName: 'أ. عبد الرحمن غريب' }, 'ar'),
    'أ. عبد الرحمن غريب'
  );
});

// --- Every template: signature component + signature image pass-through ---
check('all 15 templates render signature and pass signatureUrl', () => {
  const dir = join(root, 'src/components/certificates/templates');
  const templates = readdirSync(dir).filter(
    (f) => f.endsWith('Template.tsx')
  );
  assert.equal(templates.length, 15, `expected 15 templates, got ${templates.length}`);
  for (const f of templates) {
    const src = readFileSync(join(dir, f), 'utf8');
    assert.ok(src.includes('CertificateTeacherSignature'), `${f} renders the signature`);
    assert.ok(src.includes('signatureUrl={certificate.signatureUrl}'), `${f} passes signatureUrl`);
    assert.ok(!src.includes('hideTeacherBranding'), `${f} has no branding-hide option`);
  }
});
check('signature component resolves brand name and renders signature image', () => {
  const src = read('src/components/certificates/templates/CertificateTeacherSignature.tsx');
  assert.ok(src.includes('resolveCertificateTeacherName'), 'signature resolves through the brand resolver');
  assert.ok(src.includes('<img'), 'signatureUrl image is rendered, not dropped');
});
check('renderer normalizes teacher name and always renders crest', () => {
  const src = read('src/components/certificates/templates/CertificateRenderer.tsx');
  assert.ok(src.includes('TeacherCrestLogo'), 'crest always rendered');
  assert.ok(src.includes('resolveCertificateTeacherName'), 'renderer normalizes blank/generic names before templates');
  assert.ok(!src.includes('hideTeacherBranding'), 'no branding-hide option in renderer');
});
check('no fake sample teacher name in AI background preview', () => {
  const src = read('src/components/certificates/AIBackgroundDesignerModal.tsx');
  assert.ok(!src.includes('Omar Hassan'), 'preview must not sign with a fake name');
  assert.ok(!src.includes('عمر حسن'), 'preview must not sign with a fake Arabic name');
});

// --- Worksheet PDF branding ---
const wsSet: any = {
  id: 'ws34', title: 'Tiere', topic: 'Tiere', level: 'A1',
  items: [
    { id: '1', german: 'die Katze', arabic: 'القطة', article: 'die', wordType: 'noun' },
    { id: '2', german: 'der Hund', arabic: 'الكلب', article: 'der', wordType: 'noun' },
    { id: '3', german: 'das Pferd', arabic: 'الحصان', article: 'das', wordType: 'noun' }
  ]
};
check('worksheet with no teacher name still brands Lehrer/in line', () => {
  const data = buildWorksheetData(wsSet, {});
  assert.equal(data.teacherName, TEACHER_BRAND_NAME);
  assert.ok(buildWorksheetHtml(wsSet, {}).includes(TEACHER_BRAND_NAME), 'worksheet HTML carries the brand name');
});
check('worksheet teacher == school name does not blank the branding line', () => {
  const data = buildWorksheetData(wsSet, { schoolName: 'Glück Lernstudio', teacherName: 'Glück Lernstudio' });
  assert.equal(data.teacherName, TEACHER_BRAND_NAME);
});
check('worksheet real teacher name preserved', () => {
  const data = buildWorksheetData(wsSet, { teacherName: '  Herr Abdul-rahman  ' });
  assert.equal(data.teacherName, 'Herr Abdul-rahman');
});

// --- Report-card image branding ---
check('report card without logo file still shows crest fallback + name', () => {
  const svg = buildReportCardSvg(buildReportCardData({ title: 'مجموعة', isOnline: false }));
  assert.ok(svg.includes('HERR ABDUL-RAHMAN'), 'brand name on card');
  assert.ok(svg.includes('H·A'), 'crest fallback medallion when logo fetch failed');
});
check('report card with logo embeds the logo image', () => {
  const svg = buildReportCardSvg(
    buildReportCardData({ title: 'مجموعة', isOnline: false }),
    'data:image/png;base64,AAAA'
  );
  assert.ok(svg.includes('<image href="data:image/png;base64,AAAA"'), 'logo image embedded');
});

// --- Export path: crest image waited for on element-id exports too ---
check('certificate export waits for images on both record and element paths', () => {
  const src = read('src/utils/certificateExportUtils.ts');
  assert.ok(src.includes('waitForCertificateImages'), 'shared image wait helper');
  const uses = src.split('waitForCertificateImages(').length - 1;
  assert.ok(uses >= 3, `helper defined + used on both paths (found ${uses})`);
  assert.ok(!src.includes("'Deutschlehrer'"), 'WhatsApp message never signed with generic placeholder');
});

console.log(`\n✅ Team34 certificates/branding: ${count} checks passed`);
