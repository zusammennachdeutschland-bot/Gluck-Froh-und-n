/**
 * Small safe batch (2026-12-20): qrcode + adhan-js + Open-Meteo
 * attribution/cache. Golden checks: pairing QR round-trips through
 * jsQR decode, adhan Egyptian times match known Cairo values and
 * stay ordered all year, attribution constants present.
 */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import jsQR from 'jsqr';
import {
  createPairingPayload, createQrMatrix, generateQrSvg, parsePairingPayload,
} from '../services/sync/qrCodeService';
import {
  EGYPTIAN_CITIES, PRAYER_NAMES, computePrayerTimes,
} from '../services/worship/prayerTimes';
import {
  OPEN_METEO_ATTRIBUTION, WEATHER_REFRESH_MS,
} from '../services/worship/weather';

// QR: matrix decodes back to the exact pairing payload (jsQR).
const payload = createPairingPayload('dev-1', 'Honor 600', '123456', 2, Date.now());
const matrix = createQrMatrix(payload);
const scale = 8; const quiet = 4;
const dim = (matrix.length + quiet * 2) * scale;
const data = new Uint8ClampedArray(dim * dim * 4).fill(255);
matrix.forEach((row, r) => row.forEach((on, c) => {
  if (!on) return;
  for (let y = 0; y < scale; y++) for (let x = 0; x < scale; x++) {
    const i = (((r + quiet) * scale + y) * dim + (c + quiet) * scale + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = 0;
  }
}));
assert.equal(jsQR(data, dim, dim)?.data, payload, 'QR round-trip');
assert.ok(parsePairingPayload(payload).valid);
assert.match(generateQrSvg(payload, 192), /<svg[^>]+width="192"/);

// Adhan: known Cairo day (Egyptian method, Dhuhr +1 adjustment).
const cairo = computePrayerTimes('2026-12-20', {});
assert.equal(cairo.times.fajr.toISOString(), '2026-12-20T03:13:00.000Z');
assert.equal(cairo.times.maghrib.toISOString(), '2026-12-20T14:59:00.000Z');
assert.equal(cairo.times.isha.toISOString(), '2026-12-20T16:22:00.000Z');
// Ordered + sane for every city, sampled through the year, both madhab.
for (const city of EGYPTIAN_CITIES) {
  for (let i = 0; i < 365; i += 31) {
    const ds = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    for (const asrMethod of ['shafi', 'hanafi'] as const) {
      const day = computePrayerTimes(ds, { cityId: city.id, asrMethod });
      const stamps = PRAYER_NAMES.map((n) => day.times[n].getTime());
      assert.ok(stamps.every((t, j) => j === 0 || t > stamps[j - 1]),
        `${city.id} ${ds} ${asrMethod} ordered`);
    }
  }
}
const hanafi = computePrayerTimes('2026-12-20', { asrMethod: 'hanafi' });
assert.ok(hanafi.times.asr.getTime() > cairo.times.asr.getTime(), 'hanafi asr later');

// Open-Meteo: attribution + harder cache, shown on the card.
assert.equal(OPEN_METEO_ATTRIBUTION.label, 'Open-Meteo');
assert.equal(WEATHER_REFRESH_MS, 30 * 60 * 1000);
const card = readFileSync(new URL('../components/PrayerHomeCard.tsx', import.meta.url), 'utf8');
// 2026-12-22 device bug: attribution link on the card ejected Abdo
// to open-meteo.com; card keeps plain text, link lives in About.
assert.ok(card.includes('OPEN_METEO_ATTRIBUTION.label'), 'attribution text on card');
assert.ok(!card.includes('OPEN_METEO_ATTRIBUTION.url'), 'no external attribution link on card');

console.log('small safe batch ok');
