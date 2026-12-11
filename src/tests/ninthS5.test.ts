import assert from 'node:assert/strict';
import {
  findGermanVoice,
  decideWebSpeechVoice
} from '../shared/audioSpeechUtils.js';

// N9-S5: on the web, German spoken with no German voice installed is read
// in the wrong voice with no warning and no fallback.

console.log('--- Running Ninth-Pass S5 Unit Tests (N9-S5) ---');

const voice = (lang: string): SpeechSynthesisVoice =>
  ({ lang, name: `Voice (${lang})`, voiceURI: `test:${lang}`, localService: true, default: false }) as unknown as SpeechSynthesisVoice;

// --- findGermanVoice prefers an exact de-DE match, then any de-* voice ---
assert.equal(findGermanVoice([]), null, 'no voices → no German voice');
assert.equal(
  findGermanVoice([voice('en-US'), voice('ar-EG')]),
  null,
  'English + Arabic voices only → no German voice'
);
assert.equal(
  findGermanVoice([voice('en-US'), voice('de-DE')])?.lang,
  'de-DE',
  'de-DE is found among other voices'
);
assert.equal(
  findGermanVoice([voice('de-AT'), voice('de-DE')])?.lang,
  'de-DE',
  'exact de-DE wins over de-AT'
);
assert.equal(
  findGermanVoice([voice('de-CH')])?.lang,
  'de-CH',
  'any de-* voice counts as German'
);
assert.equal(
  findGermanVoice([voice('en-US'), voice('de_DE')])?.lang,
  'de_DE',
  'underscore locale de_DE is recognised'
);

// --- decideWebSpeechVoice: German voice present → speak with it ---
const de = decideWebSpeechVoice([voice('en-US'), voice('de-DE')]);
assert.equal(de.useWebSpeech, true, 'German voice present → use Web Speech');
assert.equal(de.voice?.lang, 'de-DE', 'the German voice is selected');
assert.equal(de.warnNoGermanVoice, false, 'no warning when a German voice exists');

// --- a cached German voice is trusted even if the fresh list is empty ---
const cached = decideWebSpeechVoice([], voice('de-DE'));
assert.equal(cached.useWebSpeech, true, 'cached German voice → use Web Speech');
assert.equal(cached.voice?.lang, 'de-DE', 'cached voice is used');
assert.equal(cached.warnNoGermanVoice, false, 'no warning with a cached German voice');

// --- voices loaded, none German → fall back to cloud audio AND warn ---
const none = decideWebSpeechVoice([voice('en-US'), voice('ar-EG'), voice('fr-FR')]);
assert.equal(
  none.useWebSpeech,
  false,
  'N9-S5: no German voice → do NOT speak with a wrong voice'
);
assert.equal(none.voice, null, 'no voice selected');
assert.equal(
  none.warnNoGermanVoice,
  true,
  'N9-S5: warn about the missing German voice pack'
);

// --- voices not loaded yet (empty list) → fall back silently, no false alarm ---
const notLoaded = decideWebSpeechVoice([]);
assert.equal(
  notLoaded.useWebSpeech,
  false,
  'N9-S5: empty voice list → do not guess with a wrong voice; use the /api/tts fallback'
);
assert.equal(
  notLoaded.warnNoGermanVoice,
  false,
  'N9-S5: no warning when voices simply have not loaded yet (a German pack may exist)'
);

console.log('All Ninth-Pass S5 tests passed.');
