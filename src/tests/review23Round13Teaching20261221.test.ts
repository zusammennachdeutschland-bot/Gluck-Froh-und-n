// Review23 ROUND13 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-12 deduped): timeline locationAddress, NFD umlauts
// in letter games/teach, set fingerprint content fields, weekly-plan
// name prefixes, report-card counts, verb-table prototype keys,
// portal-tour prototype lang, certificate reserved filenames, game
// NaN guards.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo tsx src/tests/review23Round13Teaching20261221.test.ts`.
import assert from 'node:assert/strict';
import {
  buildOfflineMapsUrl,
  resolveOfflineLessonLocation
} from '../utils/timelineCardUtils';
import { wordDetectiveRequiredChars } from '../shared/components/games/LernstudioWordDetectiveGame';
import {
  splitGermanIntoSyllables,
  teachLetterTiles
} from '../shared/components/LernstudioTeachPage';
import { getSetContentFingerprint } from '../shared/components/LernstudioView';
import {
  cleanHodName,
  cleanSecretaryName
} from '../utils/weeklyPlanPrintUtils';
import { buildReportCardData } from '../utils/reportCardImage';
import { resolveStemPraesens } from '../shared/verbLibrary/verbConjugationTable';
import { buildPortalTourSteps } from '../utils/parentPortalTour';
import { sanitizeCertificateFilename } from '../utils/certificateExportUtils';
import { isGameStartDisabled } from '../shared/components/LernstudioGameSetupScreen';
import {
  classroomAccuracy,
  computeClassroomMaxScore
} from '../shared/components/LernstudioClassroomBoard';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

check('timeline: locationAddress wins, offline placeholder + bad coords ignored', () => {
  const lesson = { location: 'home', locationAddress: '12 Nile St, Giza' } as any;
  const group = { name: 'G', address: 'Group Addr' } as any;
  const resolved = resolveOfflineLessonLocation(lesson, group);
  assert.equal(resolved.displayLocation, '12 Nile St, Giza');
  assert.ok(buildOfflineMapsUrl(lesson, group).includes(encodeURIComponent('12 Nile St, Giza')));
  // 'offline' is a mode placeholder (TodaysProgressTimeline treats it so),
  // never a maps query / display address.
  const off = resolveOfflineLessonLocation(
    { location: 'offline' } as any,
    { name: 'G', address: 'offline' } as any
  );
  assert.equal(off.displayLocation, '');
  assert.equal(off.hasSpecificLocation, false);
  // 0,0 / out-of-range coordinates are placeholders, not a place.
  for (const coordinates of [{ lat: 0, lng: 0 }, { lat: 999, lng: 31 }, { lat: 30, lng: -999 }]) {
    const url = buildOfflineMapsUrl({} as any, { name: 'G', coordinates } as any);
    assert.ok(!url.includes('maps?q='), `bad coords not used: ${url}`);
  }
});

check('NFD umlauts: letter games + teach see one Ä, not A + combining mark', () => {
  const nfd = 'Mädchen'; // a + combining diaeresis
  assert.deepEqual(wordDetectiveRequiredChars(nfd), ['M', 'Ä', 'D', 'C', 'H', 'E', 'N']);
  assert.deepEqual(teachLetterTiles(nfd), ['M', 'ä', 'd', 'c', 'h', 'e', 'n']);
  assert.equal(splitGermanIntoSyllables(nfd).join(''), 'M\u00e4dchen');
});

check('set fingerprint: syllables/image/emoji/mask/sentence/example differ; NFD copy collapses', () => {
  const base = {
    items: [{ id: '1', german: 'die Schule', arabic: 'المدرسة', syllables: ['Schu', 'le'] }]
  } as any;
  const variants = [
    { syllables: ['Schul', 'e'] },
    { imageUrl: 'https://example.com/schule.png' },
    { emoji: '🏫' },
    { missingLetterWord: 'Sch_le' },
    { sentence4Elements: ['Ich', 'gehe', 'zur', 'Schule'] },
    { example: 'Die Schule ist groß.' }
  ];
  for (const patch of variants) {
    const other = { items: [{ ...base.items[0], ...patch }] } as any;
    assert.notEqual(
      getSetContentFingerprint(other),
      getSetContentFingerprint(base),
      `differing only in ${Object.keys(patch)[0]} is a different set`
    );
  }
  const nfc = { items: [{ id: '1', german: 'sch\u00f6n', arabic: 'جميل' }] } as any;
  const nfd = { items: [{ id: '2', german: 'scho\u0308n', arabic: 'جميل' }] } as any;
  assert.equal(getSetContentFingerprint(nfd), getSetContentFingerprint(nfc));
});

check('weekly plan: Herr/Frau prefix strip never eats a real name', () => {
  assert.equal(cleanSecretaryName('Herrmann'), 'Herrmann');
  assert.equal(cleanSecretaryName('Frauke'), 'Frauke');
  assert.equal(cleanSecretaryName('Frau Mona'), 'Mona');
  assert.equal(cleanHodName('Herrmann'), 'Herrmann');
  assert.equal(cleanHodName('Herr Ahmed'), 'Ahmed');
});

check('report card: counts clamped, NaN never printed to parents', () => {
  const card = buildReportCardData({
    title: 'G', isOnline: true,
    presentCount: 5, totalCount: 3,
    homeworkDoneCount: 7, homeworkTotalCount: 4
  });
  assert.equal(card.attendanceLabel, '3 / 3');
  assert.equal(card.homeworkPctLabel, '100%');
  const junk = buildReportCardData({
    title: 'G', isOnline: true,
    presentCount: NaN, totalCount: 3,
    homeworkDoneCount: NaN, homeworkTotalCount: 4
  });
  assert.ok(!junk.attendanceLabel.includes('NaN'), junk.attendanceLabel);
  assert.ok(!junk.homeworkPctLabel.includes('NaN'), junk.homeworkPctLabel);
  const negative = buildReportCardData({
    title: 'G', isOnline: false,
    presentCount: -2, totalCount: 3,
    homeworkDoneCount: -1, homeworkTotalCount: 4
  });
  assert.equal(negative.attendanceLabel, '0 / 3');
  assert.equal(negative.homeworkPctLabel, '0%');
});

check('verb table: prototype keys are not irregular verbs', () => {
  for (const inf of ['constructor', 'toString', '__proto__']) {
    const { forms } = resolveStemPraesens(inf);
    assert.equal(typeof forms.ich, 'string', inf);
    assert.ok(forms.ich.length > 0, inf);
  }
  // A real irregular still resolves exactly.
  assert.equal(resolveStemPraesens('sein').forms.ich, 'bin');
});

check('portal tour: prototype lang falls back to English steps', () => {
  for (const lang of ['constructor', '__proto__', 'toString']) {
    assert.equal(buildPortalTourSteps(lang as any).length, 3, lang);
  }
  assert.equal(buildPortalTourSteps('ar').length, 3);
});

check('certificate filename: reserved device name with a dot is still reserved', () => {
  for (const raw of ['con.txt', 'aux.backup', 'com1.cert', 'nul']) {
    const out = sanitizeCertificateFilename(raw, 'pdf');
    assert.ok(!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(out), `${raw} -> ${out}`);
  }
  assert.equal(sanitizeCertificateFilename('Ahmed Cert', 'pdf'), 'Ahmed_Cert.pdf');
});

check('games: NaN pool/points/accuracy fail closed, never a free start or NaN cap', () => {
  assert.equal(isGameStartDisabled(NaN), true);
  assert.equal(isGameStartDisabled(4), false);
  assert.equal(classroomAccuracy(NaN, 10), 0);
  assert.equal(classroomAccuracy(-3, 10), 0);
  const cap = computeClassroomMaxScore(
    [ { points: Infinity }, { points: 20 }] as any,
    Infinity
  );
  assert.ok(Number.isFinite(cap) && cap >= 20, `cap=${cap}`);
});

console.log(`\n${passed} checks passed`);
