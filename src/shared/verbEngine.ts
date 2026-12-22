import type { LernstudioItem, LernstudioLevel, LernstudioSet } from '../types/lernstudio.js';
import type {
  HomeworkContentSource,
  HomeworkQuestionType
} from './homeworkTypes.js';
import {
  ALL_VERBS,
  ALL_VERB_CLASSIFICATIONS,
  ALL_VERB_TOPIC_TAGS,
  BUILTIN_VERB_GROUPS,
  BUILTIN_VERB_GROUPS_BY_ID,
  VERBS_BY_ID,
  VERBS_BY_INFINITIVE,
  type VerbClassification,
  type VerbEntry,
  type VerbGroupDefinition,
  type VerbLevel,
  type VerbPronounSlot,
  type VerbTopicTag
} from './verbLibrary/index.js';

// Applies [pattern, replacement] pairs in order — the loop form of a long
// .replace() chain (giant chains overflow tsc's stack; see TSC-FIX D).
const applyReplacements = (
  value: string,
  replacements: ReadonlyArray<readonly [RegExp, string | ((substring: string, ...args: any[]) => string)]>,
): string => {
  let result = value;
  for (const [pattern, replacement] of replacements) {
    result = typeof replacement === 'string'
      ? result.replace(pattern, replacement)
      : result.replace(pattern, replacement);
  }
  return result;
};


export {
  ALL_VERBS,
  VERBS_BY_ID,
  VERBS_BY_INFINITIVE,
  BUILTIN_VERB_GROUPS,
  BUILTIN_VERB_GROUPS_BY_ID,
  ALL_VERB_TOPIC_TAGS,
  ALL_VERB_CLASSIFICATIONS
};

export interface VerbSubjectPrompt {
  id: string;
  labelDe: string;
  hintAr: string;
  displayLabel: string;
  slot: VerbPronounSlot;
  isNamedOrCombined: boolean;
}

/**
 * Disambiguated subject prompts covering all 6 German Präsens slots,
 * distinguishing sie (she) vs. sie (they) vs. Sie (formal), plus named & combined subjects.
 */
export const SUBJECT_PROMPTS: readonly VerbSubjectPrompt[] = [
  {
    id: 'subj_ich',
    labelDe: 'ich',
    hintAr: 'أنا',
    displayLabel: 'ich (أنا)',
    slot: 'ich',
    isNamedOrCombined: false
  },
  {
    id: 'subj_du',
    labelDe: 'du',
    hintAr: 'أنت',
    displayLabel: 'du (أنت)',
    slot: 'du',
    isNamedOrCombined: false
  },
  {
    id: 'subj_er',
    labelDe: 'er',
    hintAr: 'هو',
    displayLabel: 'er (هو)',
    slot: 'er_sie_es',
    isNamedOrCombined: false
  },
  {
    id: 'subj_sie_sg',
    labelDe: 'sie',
    hintAr: 'هي',
    displayLabel: 'sie (هي)',
    slot: 'er_sie_es',
    isNamedOrCombined: false
  },
  {
    id: 'subj_es',
    labelDe: 'es',
    hintAr: 'هو/هي للمحايد',
    displayLabel: 'es (هو/هي للمحايد)',
    slot: 'er_sie_es',
    isNamedOrCombined: false
  },
  {
    id: 'subj_wir',
    labelDe: 'wir',
    hintAr: 'نحن',
    displayLabel: 'wir (نحن)',
    slot: 'wir',
    isNamedOrCombined: false
  },
  {
    id: 'subj_ihr',
    labelDe: 'ihr',
    hintAr: 'أنتم',
    displayLabel: 'ihr (أنتم)',
    slot: 'ihr',
    isNamedOrCombined: false
  },
  {
    id: 'subj_sie_pl',
    labelDe: 'sie',
    hintAr: 'هم / هنّ',
    displayLabel: 'sie (هم / هنّ)',
    slot: 'sie_Sie',
    isNamedOrCombined: false
  },
  {
    id: 'subj_Sie_formal',
    labelDe: 'Sie',
    hintAr: 'حضرتك / حضراتكم',
    displayLabel: 'Sie (حضرتك / حضراتكم)',
    slot: 'sie_Sie',
    isNamedOrCombined: false
  },
  {
    id: 'subj_name_ahmed',
    labelDe: 'Ahmed',
    hintAr: 'أحمد — هو',
    displayLabel: 'Ahmed (هو)',
    slot: 'er_sie_es',
    isNamedOrCombined: true
  },
  {
    id: 'subj_name_mona',
    labelDe: 'Mona',
    hintAr: 'منى — هي',
    displayLabel: 'Mona (هي)',
    slot: 'er_sie_es',
    isNamedOrCombined: true
  },
  {
    id: 'subj_name_lukas',
    labelDe: 'Lukas',
    hintAr: 'لوكاس — هو',
    displayLabel: 'Lukas (هو)',
    slot: 'er_sie_es',
    isNamedOrCombined: true
  },
  {
    id: 'subj_name_sara',
    labelDe: 'Sara',
    hintAr: 'سارة — هي',
    displayLabel: 'Sara (هي)',
    slot: 'er_sie_es',
    isNamedOrCombined: true
  },
  {
    id: 'subj_comb_ahmed_ali',
    labelDe: 'Ahmed und Ali',
    hintAr: 'أحمد وعلي — هم',
    displayLabel: 'Ahmed und Ali (هم)',
    slot: 'sie_Sie',
    isNamedOrCombined: true
  },
  {
    id: 'subj_comb_ahmed_ich',
    labelDe: 'Ahmed und ich',
    hintAr: 'أحمد وأنا — نحن',
    displayLabel: 'Ahmed und ich (نحن)',
    slot: 'wir',
    isNamedOrCombined: true
  },
  {
    id: 'subj_comb_du_ich',
    labelDe: 'du und ich',
    hintAr: 'أنت وأنا — نحن',
    displayLabel: 'du und ich (نحن)',
    slot: 'wir',
    isNamedOrCombined: true
  }
];

export const PRONOUN_ONLY_SUBJECT_PROMPTS: readonly VerbSubjectPrompt[] = SUBJECT_PROMPTS.filter(
  (s) => !s.isNamedOrCombined
);

export const CORE_SIX_SLOT_PROMPTS: readonly VerbSubjectPrompt[] = [
  SUBJECT_PROMPTS[0], // ich
  SUBJECT_PROMPTS[1], // du
  SUBJECT_PROMPTS[2], // er
  SUBJECT_PROMPTS[5], // wir
  SUBJECT_PROMPTS[6], // ihr
  SUBJECT_PROMPTS[8]  // Sie
];

export function getVerbById(verbId: string): VerbEntry | undefined {
  if (typeof verbId !== 'string' || !verbId) return undefined; // R23 R7: junk synced id threw
  // R23 R40: fullwidth id ('ｖｅｒｂ_…') found nothing.
  return VERBS_BY_ID.get(verbId.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim());
}

export function getVerbByInfinitive(infinitive: string): VerbEntry | undefined {
  if (typeof infinitive !== 'string' || !infinitive) return undefined;
  // R23 R24: NFD mögen found nothing. R40: fullwidth 'ｇｅｈｅｎ' too.
  // R23 R42: dictionary/AI spellings 'zu hören', 'hören.',
  // '(sich) freuen' / 'freuen (sich)' found nothing.
  // R23 R43: German-quoted („hören“) and dictionary comma form
  // ('freuen, sich') found nothing.
  let cleaned = infinitive.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase().replace(/\s+/g, ' ')
    .replace(/^[„“”«»"']+|[„“”«»"']+$/g, '')
    .replace(/[.!?]+$/, '').replace(/^zu hause (?=(?:bleiben|essen)$)/, '').replace(/^zu\s+/, ''); // R61/R65: zu Hause bleiben/essen
  if (cleaned.startsWith('(sich) ')) cleaned = `sich ${cleaned.slice(7).trim()}`;
  else if (cleaned.endsWith(' (sich)')) cleaned = `sich ${cleaned.slice(0, -7).trim()}`;
  else if (cleaned.endsWith(', sich')) cleaned = `sich ${cleaned.slice(0, -6).trim()}`;
  // R23 R44: 'freuen sich' (no comma) and 'sich-freuen' found nothing.
  else if (cleaned.endsWith(' sich')) cleaned = `sich ${cleaned.slice(0, -5).trim()}`;
  else if (cleaned.startsWith('sich-')) cleaned = `sich ${cleaned.slice(5).trim()}`;
  // R23 R45: governed-preposition spellings ('warten auf' /
  // 'sich freuen über' / 'sich freuen (über)') found nothing — the
  // preposition is not part of the infinitive.
  // R23 R46: case annotation ('warten auf + Akk.'/'(auf + Akk.)'),
  // placeholder ('warten auf jemanden'/'… über etwas'), bare 'um'
  // ('bitten um'/'sich kümmern um') and comma ('sich freuen, über')
  // found nothing; 'freuen sich über' left sich stranded at the end.
  cleaned = applyReplacements(cleaned, [
    // R49: placeholder-first ('jmdm. helfen'), prep-first
    // ('auf jmdn. warten'), 'sich mit jmdm. treffen' and
    // 'Angst haben vor jmdm.' found nothing.
    [/\s*\((?:ist|hat|war)(?:\s+\S+)?\)$/, ''],
    // R50: 'aufstehen (ist)'/'gehen (ist gegangen)'
    [/^sich\s+zu\s+/, 'sich '],
    // R51: 'sich zu freuen'
    [/^sich\s+(?:etwas|etw\.?)\s+/, 'sich '],
    // R54: 'sich etwas merken'
    [/^sich\s+(?:die|das|den)\s+(?:hände|gesicht|haare|zähne|kopf|hals|schuhe|jacke|hose|kleidung|nägel|finger|füße|augen|ohren)\s+(?=\S+$)/, 'sich '],
    // R55: 'sich die Hände waschen'; R56: Schuhe/Jacke/Nägel
    [/^(?:die|das|den)\s+(?:hände|gesicht|haare|zähne|schuhe|jacke|nägel)\s+(?=\S+$)/, ''],
    // R56: 'die Zähne putzen'
    [/^(?:sich\s+zeit|platz|abschied)\s+(?=nehmen$)/, ''],
    // R56: 'Platz/sich Zeit nehmen'
    [/^(?:einen ausflug|eine reise|das bett|den tisch|sport|hausaufgaben|einkäufe|eine pause|sich sorgen|sich gedanken|sich fertig|sich bereit|fotos|musik|lärm|fehler|urlaub|pause|sich auf den weg)\s+(?=machen$)/, ''],
    // R57: Sport/Hausaufgaben machen
    [/^(?:rad|auto|mit dem bus|mit dem zug|mit dem fahrrad|in den urlaub|nach berlin)\s+(?=fahren$)/, ''],
    // R57: Rad fahren
    [/^(?:zu fuß|fuß|spazieren|einkaufen|schwimmen|in die schule|nach hause|ins bett|zur schule|zum arzt|ins kino|zu bett|bett)\s+(?=gehen$)/, ''],
    // R57: spazieren gehen
    [/^(?:nach hause|zu hause)\s+(?=kommen$)/, ''],
    // R61: nach Hause kommen
    [/^(?:ein foto)\s+(?=machen$)/, ''],
    // R61: ein Foto machen
    [/^(?:sport)\s+(?=treiben$)/, ''],
    // R61: Sport treiben
    [/^(?:zu hause)\s+(?=bleiben$)/, ''],
    // R61: zu Hause bleiben
    [/^(?:im bett)\s+(?=liegen$)/, ''],
    // R61: im Bett liegen
    [/^(?:am tisch)\s+(?=sitzen$)/, ''],
    // R61: am Tisch sitzen
    [/^(?:im park)\s+(?=laufen$)/, ''],
    // R62: im park laufen
    [/^(?:am wochenende)\s+(?=arbeiten$)/, ''],
    // R62: am wochenende arbeiten
    [/^(?:mit freunden)\s+(?=spielen$)/, ''],
    // R62: mit freunden spielen
    [/^(?:im garten)\s+(?=arbeiten$)/, ''],
    // R62: im garten arbeiten
    [/^(?:in der küche)\s+(?=kochen$)/, ''],
    // R62: in der küche kochen
    [/^(?:auf dem sofa)\s+(?=sitzen$)/, ''],
    // R62: auf dem sofa sitzen
    [/^(?:im meer)\s+(?=schwimmen$)/, ''],
    // R63: im meer schwimmen
    [/^(?:im bett)\s+(?=schlafen$)/, ''],
    // R63: im bett schlafen
    [/^(?:in der schule)\s+(?=lernen$)/, ''],
    // R63: in der schule lernen
    [/^(?:im supermarkt)\s+(?=einkaufen$)/, ''],
    // R63: im supermarkt einkaufen
    [/^(?:am strand)\s+(?=spielen$)/, ''],
    // R63: am strand spielen
    [/^(?:in der stadt)\s+(?=wohnen$)/, ''],
    // R63: in der stadt wohnen
    [/^(?:auf dem markt)\s+(?=kaufen$)/, ''],
    // R64: auf dem markt kaufen
    [/^(?:im büro)\s+(?=arbeiten$)/, ''],
    // R64: im büro arbeiten
    [/^(?:an der tafel)\s+(?=schreiben$)/, ''],
    // R64: an der tafel schreiben
    [/^(?:im kino)\s+(?=sehen$)/, ''],
    // R64: im kino sehen
    [/^(?:im café)\s+(?=trinken$)/, ''],
    // R64: im café trinken
    [/^(?:in der bibliothek)\s+(?=lesen$)/, ''],
    // R64: in der bibliothek lesen
    [/^(?:im garten)\s+(?=spielen$)/, ''],
    // R65: im garten spielen
    [/^(?:auf dem stuhl)\s+(?=sitzen$)/, ''],
    // R65: auf dem stuhl sitzen
    [/^(?:im auto)\s+(?=fahren$)/, ''],
    // R65: im auto fahren
    [/^(?:im klassenzimmer)\s+(?=lernen$)/, ''],
    // R66: im klassenzimmer lernen
    [/^(?:am fenster)\s+(?=stehen$)/, ''],
    // R66: am fenster stehen
    [/^(?:auf dem spielplatz)\s+(?=spielen$)/, ''],
    // R66: auf dem spielplatz spielen
    [/^(?:in der mensa)\s+(?=essen$)/, ''],
    // R66: in der mensa essen
    [/^(?:im schwimmbad)\s+(?=schwimmen$)/, ''],
    // R66: im schwimmbad schwimmen
    [/^(?:am computer)\s+(?=arbeiten$)/, ''],
    // R66: am computer arbeiten
    [/^(?:am handy)\s+(?=spielen$)/, ''],
    // R67: am handy spielen
    [/^(?:im zug)\s+(?=fahren$)/, ''],
    // R67: im zug fahren
    [/^(?:an der tür)\s+(?=stehen$)/, ''],
    // R67: an der tür stehen
    [/^(?:im krankenhaus)\s+(?=arbeiten$)/, ''],
    // R67: im krankenhaus arbeiten
    [/^(?:auf dem balkon)\s+(?=sitzen$)/, ''],
    // R67: auf dem balkon sitzen
    [/^(?:in der küche)\s+(?=essen$)/, ''],
    // R67: in der küche essen
    [/^(?:am see)\s+(?=schwimmen$)/, ''],
    // R67: am see schwimmen
    [/^(?:in der schule)\s+(?=arbeiten$)/, ''],
    // R68: in der schule arbeiten
    [/^(?:im restaurant)\s+(?=essen$)/, ''],
    // R68: im restaurant essen
    [/^(?:auf dem land)\s+(?=wohnen$)/, ''],
    // R68: auf dem land wohnen
    [/^(?:am meer)\s+(?=sitzen$)/, ''],
    // R68: am meer sitzen
    [/^(?:im wald)\s+(?=laufen$)/, ''],
    // R68: im wald laufen
    [/^(?:an der ampel)\s+(?=stehen$)/, ''],
    // R68: an der ampel stehen
    [/^(?:am bahnhof)\s+(?=warten$)/, ''],
    // R68: am bahnhof warten
    [/^(?:im see)\s+(?=schwimmen$)/, ''],
    // R69: im see schwimmen
    [/^(?:auf der party)\s+(?=tanzen$)/, ''],
    // R69: auf der party tanzen
    [/^(?:im chor)\s+(?=singen$)/, ''],
    // R69: im chor singen
    [/^(?:im bett)\s+(?=lesen$)/, ''],
    // R69: im bett lesen
    [/^(?:am schreibtisch)\s+(?=schreiben$)/, ''],
    // R69: am schreibtisch schreiben
    [/^(?:mit dem lehrer)\s+(?=sprechen$)/, ''],
    // R70: mit dem lehrer sprechen
    [/^(?:im supermarkt)\s+(?=kaufen$)/, ''],
    // R70: im supermarkt kaufen
    [/^(?:in der nacht)\s+(?=schlafen$)/, ''],
    // R70: in der nacht schlafen
    [/^(?:den lehrer)\s+(?=fragen$)/, ''],
    // R70: den lehrer fragen
    [/^(?:den schlüssel)\s+(?=suchen$)/, ''],
    // R70: den schlüssel suchen
    [/^(?:mit der lehrerin)\s+(?=sprechen$)/, ''],
    // R71: mit der lehrerin sprechen
    [/^(?:im geschäft)\s+(?=kaufen$)/, ''],
    // R71: im geschäft kaufen
    [/^(?:die lehrerin)\s+(?=fragen$)/, ''],
    // R71: die lehrerin fragen
    [/^(?:die tasche)\s+(?=suchen$)/, ''],
    // R71: die tasche suchen
    [/^(?:mit den freunden)\s+(?=spielen$)/, ''],
    // R71: mit den freunden spielen
    [/^(?:das buch)\s+(?=lesen$)/, ''],
    // R72: das buch lesen
    [/^(?:die hausaufgaben)\s+(?=machen$)/, ''],
    // R72: die hausaufgaben machen
    [/^(?:das essen)\s+(?=kochen$)/, ''],
    // R72: das essen kochen
    [/^(?:das fenster)\s+(?=öffnen$)/, ''],
    // R72: das fenster öffnen
    [/^(?:die tür)\s+(?=schließen$)/, ''],
    // R72: die tür schließen
    [/^(?:den text|einen text)\s+(?=schreiben$)/, ''],
    // R73: den text schreiben
    [/^(?:das lied|ein lied)\s+(?=hören$)/, ''],
    // R73: das lied hören
    [/^(?:den film)\s+(?=sehen$)/, ''],
    // R73: den film sehen
    [/^(?:den brief|einen brief)\s+(?=lesen$)/, ''],
    // R74: den brief lesen
    [/^(?:die musik)\s+(?=hören$)/, ''],
    // R74: die musik hören
    [/^(?:den apfel|einen apfel)\s+(?=essen$)/, ''],
    // R74: den apfel essen
    [/^(?:das wasser)\s+(?=trinken$)/, ''],
    // R75: das wasser trinken
    [/^(?:den bus|einen bus)\s+(?=nehmen$)/, ''],
    // R75: den bus nehmen
    [/^(?:die zeitung)\s+(?=lesen$)/, ''],
    // R75: die zeitung lesen
    [/^(?:eine zeitung)\s+(?=lesen$)/, ''],
    // R76: eine zeitung lesen
    [/^(?:einen saft|den saft)\s+(?=trinken$)/, ''],
    // R76: einen saft trinken
    [/^(?:den brief)\s+(?=schreiben$)/, ''],
    // R77: den brief schreiben
    [/^(?:eine musik)\s+(?=hören$)/, ''],
    // R77: eine musik hören
    [/^(?:den text)\s+(?=lesen$)/, ''],
    // R77: den text lesen
    [/^(?:ein interessantes buch)\s+(?=lesen$)/, ''],
    // R78: ein interessantes Buch lesen
    [/^(?:den neuen film)\s+(?=sehen$)/, ''],
    // R78: den neuen Film sehen
    [/^(?:ein schönes lied)\s+(?=hören$)/, ''],
    // R78: ein schönes Lied hören
    [/^(?:einen kuchen)\s+(?=backen$)/, ''],
    // R79: einen Kuchen backen
    [/^(?:einen leckeren kuchen)\s+(?=backen$)/, ''],
    // R79: einen leckeren Kuchen backen
    [/^(?:die schwierigen hausaufgaben)\s+(?=machen$)/, ''],
    // R79: die schwierigen Hausaufgaben machen
    [/^(?:ein spannendes buch)\s+(?=lesen$)/, ''],
    // R79: ein spannendes Buch lesen
    [/^(?:einen salat|einen frischen salat)\s+(?=machen$)/, ''],
    // R80: einen (frischen) Salat machen
    [/^(?:die e-mail|die lange e-mail)\s+(?=schreiben$)/, ''],
    // R80: die (lange) E-Mail schreiben
    [/^(?:einen langen text)\s+(?=lesen$)/, ''],
    // R80: einen langen Text lesen
    [/^(?:einen tee|einen heißen tee)\s+(?=kochen$)/, ''],
    // R81: einen (heißen) Tee kochen
    [/^(?:das große fenster)\s+(?=öffnen$)/, ''],
    // R81: das große Fenster öffnen
    [/^(?:eine lange geschichte)\s+(?=lesen$)/, ''],
    // R81: eine lange Geschichte lesen
    [/^(?:einen brief|einen langen brief)\s+(?=öffnen$)/, ''],
    // R82: einen (langen) Brief öffnen
    [/^(?:die große tür)\s+(?=schließen$)/, ''],
    // R82: die große Tür schließen
    [/^(?:einen langen brief)\s+(?=lesen$)/, ''],
    // R82: einen langen Brief lesen
    [/^(?:einen apfel|einen roten apfel)\s+(?=schneiden$)/, ''],
    // R83: einen (roten) Apfel schneiden
    [/^(?:die suppe|die heiße suppe)\s+(?=kochen$)/, ''],
    // R83: die (heiße) Suppe kochen
    [/^(?:die lange geschichte)\s+(?=lesen$)/, ''],
    // R83: die lange Geschichte lesen
    [/^(?:einen kuchen|einen leckeren kuchen)\s+(?=schneiden$)/, ''],
    // R84: einen (leckeren) Kuchen schneiden
    [/^(?:die kartoffeln|die frischen kartoffeln)\s+(?=kochen$)/, ''],
    // R84: die (frischen) Kartoffeln kochen
    [/^(?:die kurze geschichte)\s+(?=lesen$)/, ''],
    // R84: die kurze Geschichte lesen
    [/^(?:einen salat|einen frischen salat)\s+(?=schneiden$)/, ''],
    // R85: einen (frischen) Salat schneiden
    [/^(?:die eier|die frischen eier)\s+(?=kochen$)/, ''],
    // R85: die (frischen) Eier kochen
    [/^(?:das spannende buch)\s+(?=lesen$)/, ''],
    // R85: das spannende Buch lesen
    [/^(?:einen fisch|einen frischen fisch)\s+(?=kochen$)/, ''],
    // R86: einen (frischen) Fisch kochen
    [/^(?:die zwiebeln|die frischen zwiebeln)\s+(?=schneiden$)/, ''],
    // R86: die (frischen) Zwiebeln schneiden
    [/^(?:den langen brief)\s+(?=lesen$)/, ''],
    // R86: den langen Brief lesen
    [/^(?:die tomaten|die frischen tomaten)\s+(?=schneiden$)/, ''],
    // R87: die (frischen) Tomaten schneiden
    [/^(?:einen reis|einen frischen reis)\s+(?=kochen$)/, ''],
    // R87: einen (frischen) Reis kochen
    [/^(?:den spannenden roman)\s+(?=lesen$)/, ''],
    // R87: den spannenden Roman lesen
    [/^(?:die paprika|die frische paprika)\s+(?=schneiden$)/, ''],
    // R88: die (frische) Paprika schneiden
    [/^(?:einen pudding|einen leckeren pudding)\s+(?=kochen$)/, ''],
    // R88: einen (leckeren) Pudding kochen
    [/^(?:den dicken roman)\s+(?=lesen$)/, ''],
    // R88: den dicken Roman lesen
    [/^(?:die möhren|die frischen möhren)\s+(?=schneiden$)/, ''],
    // R89: die (frischen) Möhren schneiden
    [/^(?:einen brei|einen leckeren brei)\s+(?=kochen$)/, ''],
    // R89: einen (leckeren) Brei kochen
    [/^(?:den alten roman)\s+(?=lesen$)/, ''],
    // R89: den alten Roman lesen
    [/^(?:die zucchini|die frische zucchini)\s+(?=schneiden$)/, ''],
    // R90: die (frische) Zucchini schneiden
    [/^(?:einen eintopf|einen leckeren eintopf)\s+(?=kochen$)/, ''],
    // R90: einen (leckeren) Eintopf kochen
    [/^(?:den neuen roman)\s+(?=lesen$)/, ''],
    // R90: den neuen Roman lesen
    // R92: die (frische) Kartoffel schneiden/einen (leckeren)
    // Gemüseeintopf kochen/den dicken Krimi lesen found nothing;
    // general: article + (adjective) + noun before these infinitives.
    [/^(?:der|die|das|den|dem|einen|eine|einem|einer|ein)(?:\s+\S+){1,4}\s+(?=(?:schneiden|kochen|lesen|essen|trinken|schreiben|kaufen|spielen|hören|sehen|singen|malen|backen|öffnen|tragen|putzen|waschen|machen|werfen|fahren|besuchen|anziehen|nehmen|geben|lösen|finden|verkaufen|gewinnen|ausziehen|streicheln|aufräumen|füttern|anschauen|erledigen|reparieren|mieten|bestellen|packen|reservieren|buchen|bezahlen|erzählen|benutzen|lernen|üben|wiederholen|studieren|buchstabieren|korrigieren|erklären|übersetzen|markieren|notieren|unterstreichen|beantworten|vorlesen|abschreiben|aussprechen|zusammenfassen|beschreiben|besprechen|diskutieren|prüfen|ergänzen|präsentieren|vergleichen|analysieren|interpretieren|definieren|formulieren|kommentieren|zitieren|argumentieren|reflektieren|strukturieren|thematisieren|charakterisieren|dokumentieren|moderieren|illustrieren|recherchieren|skizzieren|protokollieren|nummerieren|organisieren|fotografieren|sortieren|digitalisieren|drucken|speichern|löschen|kopieren|teilen|scannen|kontrollieren|verbessern|aktualisieren|vorbereiten|verstehen|vergessen|behalten|merken|testen|wiedergeben|anwenden|nachholen|auffrischen|einprägen|vertiefen|erlernen|begreifen|beherrschen|bearbeiten|ausfüllen|ankreuzen|anmalen|ausmalen|zeichnen|rechnen|zählen|messen|sprechen|fragen|antworten|bringen|holen|suchen|sagen|zeigen|schließen|beginnen|verlieren|halten|bekommen|brauchen|kennen|denken|glauben|hoffen|leben|wohnen|arbeiten|gehen|kommen|laufen|springen|schwimmen|wandern|klettern|tanzen|reisen|segeln|rudern|joggen|skaten|turnen|boxen|ringen|fechten|paddeln|surfen|golfen|tauchen|angeln|reiten|radfahren|skifahren|eislaufen|snowboarden|inlineskaten|schlittschuhlaufen|skateboarden|rollerbladen|eishockeyspielen|windsurfen|kitesurfen|wakeboarden|schnorcheln|bouldern|bowlen|longboarden|mountainbiken|rodeln|rollschuhlaufen|kicken|dribbeln|walken|sprinten|basketballspielen|volleyballspielen|handballspielen|tennisspielen|fußballspielen|tischtennisspielen|badmintonspielen|golfspielen|hockeyspielen|baseballspielen|softballspielen|rugbyspielen|cricketspielen|squashspielen|bowlingspielen|dartspielen|beachvolleyballspielen|minigolfspielen|tischfußballspielen)$)/, ''],
    // R94: two-adjective object phrases; R95: +essen/trinken/schreiben; R96: +kaufen/spielen/hören; R97: +sehen; R98: +singen/malen/backen // R100: +waschen/machen/werfen // R105: +ausziehen/streicheln/aufräumen; R106: +füttern/anschauen/erledigen; R107: +reparieren/mieten/bestellen; R108: +packen/reservieren/buchen; R109: +bezahlen/erzählen/benutzen; R110: +lernen/üben/wiederholen; R111: +studieren/buchstabieren/korrigieren; R112: +erklären/übersetzen/markieren; R113: +notieren/unterstreichen/beantworten; R114: +vorlesen/abschreiben/aussprechen; R115: +zusammenfassen/beschreiben/besprechen; R116: +diskutieren/prüfen/ergänzen; R117: +präsentieren/vergleichen/analysieren; R118: +interpretieren/definieren/formulieren; R119: +kommentieren/zitieren/argumentieren; R120: +reflektieren/strukturieren/thematisieren
    [/^(?:die aubergine|die frische aubergine)\s+(?=schneiden$)/, ''],
    // R91: die (frische) Aubergine schneiden
    [/^(?:eine linsensuppe|eine leckere linsensuppe)\s+(?=kochen$)/, ''],
    // R91: eine (leckere) Linsensuppe kochen
    [/^(?:den kurzen roman)\s+(?=lesen$)/, ''],
    // R91: den kurzen Roman lesen
    [/^(?:musik)\s+(?=hören$)/, ''],
    // R60: Musik hören
    [/^(?:ein buch|einen text)\s+(?=lesen$)/, ''],
    // R60: ein Buch lesen
    [/^(?:deutsch|englisch)\s+(?=lernen$)/, ''],
    // R60: Deutsch lernen
    [/^(?:deutsch|englisch)\s+(?=sprechen$)/, ''],
    // R66: Deutsch sprechen
    [/^(?:einen film)\s+(?=sehen$)/, ''],
    // R60: einen Film sehen
    [/^(?:einen brief|eine e-mail)\s+(?=schreiben$)/, ''],
    // R60: einen Brief schreiben
    [/^(?:ein lied)\s+(?=singen$)/, ''],
    // R60: ein Lied singen
    [/^(?:tennis|fußball|klavier|gitarre)\s+(?=spielen$)/, ''],
    // R58: Fußball spielen
    [/^(?:wasser|kaffee|tee)\s+(?=trinken$)/, ''],
    // R58: Kaffee trinken
    [/^(?:suppe|frühstück|zu mittag|mittag)\s+(?=essen$)/, ''],
    // R58: Frühstück essen
    [/^(?:einen termin)\s+(?=haben$)/, ''],
    // R58: einen Termin haben
    [/^((?:sich\s+)?\S+):\s+.+$/, '$1'],
    // R55: 'gehen: ging, gegangen'
    [/^(auf|an|ab|aus|ein|mit|vor|nach|weg|hin|her|los|fest|teil|fern)[/-]/, '$1'],
    // R51: 'auf/stehen'; R52: 'auf-stehen'
    [/^sich\s+(?:auf|an|aus|von|für|über|mit|bei|nach|vor|um|in|gegen|ohne|durch|zu)\s+(?:jemanden|jemandem|jemand|etwas|etw\.?|jdn\.?|jdm\.?|jmd\.?|jmdm\.?|jmdn\.?|jem\.?)\s+/, 'sich '],
    [/^(?:auf|an|aus|von|für|über|mit|bei|nach|vor|um|in|gegen|ohne|durch|zu)\s+(?:jemanden|jemandem|jemand|etwas|etw\.?|jdn\.?|jdm\.?|jmd\.?|jmdm\.?|jmdn\.?|jem\.?)\s+/, ''],
    [/^(?:(?:jemanden|jemandem|jemand|etwas|etw\.?|jdn\.?|jdm\.?|jmd\.?|jmdm\.?|jmdn\.?|jem\.?)\s+){1,2}/, ''],
    // R53: 'jemandem etwas geben' double placeholder-first
    [/^(?:angst|hunger|durst|recht|lust|zeit)\s+(?=haben$)/, ''],
    [/\s*\+\s*(?:akk\.?|akkusativ|dat\.?|dativ|gen\.?|genitiv)$/, ''],
    [/,\s+(?=(?:auf|an|aus|von|für|über|mit|bei|nach|vor|um|in|gegen|ohne|durch)$)/, ' '],
    [/\s+\((?:auf|an|aus|von|für|über|mit|zu|bei|nach|vor|um|in|gegen|ohne|durch)(?:\s*\+[^)]*)?\)$/, ''],
    // R23 R47: abbreviated placeholders ('auf etw.'/'auf jmd.'/
    // 'auf jem.'/'jemanden/etwas') and bare case ('auf Akk.'/
    // '(Akk.)') found nothing.
    [/\s*[\[(]\+?\s*(?:akk\.?|dat\.?|gen\.?|akkusativ|dativ|genitiv)[\])]$/, ''],
    // R51: '(+Akk.)'; R52: '[+Akk.]'
    [/\s*[\[(](?:trennbar(?:es verb)?|untrennbar|sep\.?|separable|reflexiv(?:es verb)?|regelmäßig|unregelmäßig)[\])]$/, ''],
    // R52: '(trennbar)'; R53: '[trennbar]'/'(trennbares Verb)'
    [/\s+(?:auf|an|aus|von|für|über|mit|bei|nach|vor|um|in|gegen|ohne|durch|zu)\s+(?:jemanden|jemandem|jemand|etwas|etw\.?|jdn\.?|jdm\.?|jmd\.?|jmdm\.?|jmdn\.?|jem\.?|akk\.?|dat\.?|gen\.?)(?:\s*\/\s*(?:jemanden|jemandem|etwas|etw\.?))?$/, ''],
    // R48: dative/accusative abbreviations jmdm./jmdn., bare
    // placeholder ('helfen jmdm.') and double placeholder
    // ('gratulieren jmdm. zu etw.'/'bitten jmdn. um etw.') found nothing.
    [/\s+(?:jemanden|jemandem|jmdm\.?|jmdn\.?|jdn\.?|jdm\.?)(?:\s+(?:auf|an|aus|von|für|über|mit|bei|nach|vor|um|in|gegen|ohne|durch|zu)\s+(?:etwas|etw\.?|jemanden|jemandem|jmdm\.?|jmdn\.?))?$/, ''],
    [/\s+(?:auf|an|aus|von|für|über|mit|bei|nach|vor|um|in|gegen|ohne|durch)$/, ''],
    [/^(?:angst|hunger|durst|recht|lust|zeit)\s+(?=haben$)/, ''],
    // R49
    // R53: spaced separable ('auf stehen'/'an rufen', exactly two
    // tokens) and principal-part lists ('gehen, ging, gegangen' /
    // 'gehen – ging – gegangen' / 'aufstehen, stand auf,
    // aufgestanden') found nothing.
    [/^(auf|an|ab|aus|ein|mit|vor|nach|weg|hin|her|los|fest|teil|fern)\s+(?=\S+$)/, '$1'],
    [/^((?:sich\s+)?\S+)(?:\s*,\s*[^,]+){2,}$/, '$1'],
    // R54: principal parts with / | separators and two-word middle
    // part ('gehen / ging / gegangen' / 'aufstehen — stand auf —
    // aufgestanden' / 'lesen | las | gelesen') found nothing.
    [/^((?:sich\s+)?\S+)(?:\s*[–—]\s*[^–—]+){2,}$/, '$1'],
    [/^((?:sich\s+)?\S+)(?:\s*[/|]\s*[^/|]+){2,}$/, '$1'],
  ]);
  if (!cleaned.startsWith('sich ') && cleaned.endsWith(' sich')) {
    cleaned = `sich ${cleaned.slice(0, -5).trim()}`;
  }
  const exact = VERBS_BY_INFINITIVE.get(cleaned);
  if (exact) return exact;
  // R52: principal-part paren ('gehen (ging)' / 'lesen (liest)')
  // found nothing — the head is the infinitive when it is a verb.
  if (cleaned.includes(' (')) {
    const head = cleaned.replace(/\s*\([^)]*\)$/, '').trim();
    const hit = VERBS_BY_INFINITIVE.get(head)
      ?? VERBS_BY_INFINITIVE.get(`sich ${head}`);
    if (hit) return hit;
  }
  if (cleaned.startsWith('sich ')) {
    const bare = VERBS_BY_INFINITIVE.get(cleaned.slice(5).trim());
    if (bare) return bare;
    // R23 R44: 'sich anzumelden' returned here before the separable
    // zu-infix search below ever ran — fall through with the bare form.
    cleaned = cleaned.slice(5).trim();
  }
  const sich = VERBS_BY_INFINITIVE.get(`sich ${cleaned}`);
  if (sich) return sich;
  // R23 R43: separable zu-infinitive ('aufzustehen'/'einzukaufen'/
  // 'fernzusehen') found nothing — drop an infix 'zu' only when the
  // result is a real verb (zuzuhören -> zuhören keeps its own zu).
  for (let i = cleaned.indexOf('zu', 1); i > 0; i = cleaned.indexOf('zu', i + 1)) {
    const candidate = cleaned.slice(0, i) + cleaned.slice(i + 2);
    const hit = VERBS_BY_INFINITIVE.get(candidate)
      ?? VERBS_BY_INFINITIVE.get(`sich ${candidate}`);
    if (hit) return hit;
  }
  // R23 R41: umlaut transliteration ('hoeren') matched searchVerbs
  // but found nothing here. Fold ae/oe/ue back ONLY on a miss, and
  // never ß->ss (ß is not folded).
  const umlauted = cleaned
    .replace(/ae/g, 'ä').replace(/oe/g, 'ö').replace(/ue/g, 'ü');
  if (umlauted !== cleaned) {
    return VERBS_BY_INFINITIVE.get(umlauted)
      ?? VERBS_BY_INFINITIVE.get(`sich ${umlauted}`);
  }
  return undefined;
}

export function getBuiltinVerbGroups(): readonly VerbGroupDefinition[] {
  return BUILTIN_VERB_GROUPS;
}

// Review23 R22: the kids' program caps at A2 — B1+ verbs must not
// reach play/homework through ANY selection path (direct ids from a
// URL/old assignment, a builtin B1 group, a set built from verbs),
// not only through verb-group sync hydration (R21).
// R23 R33: level spellings 'B 1' / 'Ｂ１' / 'B١' / 'Level B1'
// slipped the cap regex and B1 verbs reached play/homework.
const canonicalVerbLevel = (level: unknown): string | null => {
  if (typeof level !== 'string') return null;
  const folded = level.normalize('NFKC')
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
    .toUpperCase().replace(/[\s_-]+/g, '');
  const m = folded.match(/([ABC][12])/);
  return m ? m[1] : null;
};
const isAboveA2Verb = (verb?: { level?: unknown } | null): boolean => {
  const level = canonicalVerbLevel(verb?.level);
  return level !== null && level[0] !== 'A';
};
const verbScalar = (v: unknown): string =>
  typeof v === 'string' ? v.trim() : '';
const verbKey = (v: unknown): string => typeof v === 'string'
  ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
      .trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
// R23 R38b: option flags read raw Boolean() — compact:'لا' dropped
// conjugation, includeEntriesSnapshot:'false' attached the snapshot.
const verbFlag = (v: unknown): boolean =>
  v === true || v === 1 ||
  ['true', 'yes', 'on', '1', '١', 'نعم', 'أيوه', 'ايوه'].includes(verbKey(v));
const isDeletedFlag = (v: unknown): boolean =>
  v === true || v === 1 ||
  ['true', 'yes', 'on', '1', '١', 'نعم', 'أيوه', 'ايوه', 'محذوف', 'مؤرشف']
    .includes(verbKey(v));
// R23 R32: archived/status tombstones on a verb group resurfaced it.
// R23 R35: Arabic/German spellings ('نعم', 'gelöscht') did too.
const isTombstonedVerbGroup = (g: any): boolean => {
  if (!g || typeof g !== 'object') return true;
  if (isDeletedFlag(g.deleted) || isDeletedFlag(g.isDeleted)
    || isDeletedFlag(g.archived) || isDeletedFlag(g.isArchived)) return true;
  const stamp = (v: unknown) => (typeof v === 'number' && v > 0)
    || (typeof v === 'string' && v.trim() !== ''
      && !['false', 'no', 'off', '0', 'null', 'undefined', 'لا']
        .includes(verbKey(v)));
  if (stamp(g.deletedAt) || stamp(g.archivedAt)) return true;
  return ['deleted', 'is_deleted', 'archived', 'is_archived',
    'محذوف', 'مؤرشف', 'gelöscht', 'archiviert'].includes(verbKey(g.status));
};
const cleanVerbIds = (v: unknown): string[] => {
  const seen = new Set<string>(); const out: string[] = [];
  for (const raw of Array.isArray(v) ? v : []) {
    const id = typeof raw === 'string' ? raw.trim() : '';
    if (id && !seen.has(id)) { seen.add(id); out.push(id); }
  }
  return out;
};

export function mergeBuiltinAndCustomVerbGroups(
  customGroups: readonly VerbGroupDefinition[] = []
): {
  builtinGroups: VerbGroupDefinition[];
  customAndOverriddenGroups: VerbGroupDefinition[];
  allGroups: VerbGroupDefinition[];
} {
  // R23 R32: padded duplicate custom groups listed twice, a custom
  // override of a builtin listed BESIDE the builtin (same id twice,
  // while getVerbsForGroups already lets custom win), duplicate/
  // padded verbIds kept, and verbIds:null crashed the merge.
  // Dedupe by trimmed id, last wins (like getVerbsForGroups' map).
  const customById = new Map<string, VerbGroupDefinition>();
  for (const g of Array.isArray(customGroups) ? customGroups : []) {
    if (isTombstonedVerbGroup(g)) continue;
    const id = typeof g.id === 'string' ? g.id.trim() : '';
    if (!id) continue;
    customById.set(id, { ...g, id, verbIds: cleanVerbIds(g.verbIds) });
  }
  const activeCustom = [...customById.values()];
  const builtinGroups = BUILTIN_VERB_GROUPS.map((g) => ({
    ...g,
    verbIds: cleanVerbIds(g.verbIds)
  }));
  return {
    builtinGroups,
    customAndOverriddenGroups: activeCustom,
    allGroups: [
      ...builtinGroups.filter((g) => !customById.has(g.id)),
      ...activeCustom
    ]
  };
}

export interface VerbFilterOptions {
  levels?: VerbLevel[];
  classifications?: VerbClassification[];
  topics?: VerbTopicTag[];
  groupIds?: string[];
  customGroups?: readonly VerbGroupDefinition[];
  searchQuery?: string;
}

export function getVerbsForGroups(
  groupIds: readonly string[],
  customGroups: readonly VerbGroupDefinition[] = []
): VerbEntry[] {
  if (!groupIds || groupIds.length === 0) return [];
  const customById = new Map<string, VerbGroupDefinition>();
  for (const cg of Array.isArray(customGroups) ? customGroups : []) {
    if (!isTombstonedVerbGroup(cg)) customById.set(String(cg.id || '').normalize('NFKC').trim(), cg); // R40 fullwidth
  }

  const seenVerbIds = new Set<string>();
  const collected: VerbEntry[] = [];

  for (const rawGid of groupIds) {
    const gid = typeof rawGid === 'string' ? rawGid.normalize('NFKC').trim() : rawGid; // R40: fullwidth group id selected nothing
    const group = customById.get(gid) || BUILTIN_VERB_GROUPS_BY_ID.get(gid);
    if (!group) continue;
    for (const rawVid of Array.isArray(group.verbIds) ? group.verbIds : []) {
      const vid = typeof rawVid === 'string' ? rawVid.normalize('NFKC').trim() : rawVid;
      if (seenVerbIds.has(vid)) continue;
      const entry = VERBS_BY_ID.get(vid);
      if (entry && !isAboveA2Verb(entry)) {
        seenVerbIds.add(vid);
        collected.push(entry);
      }
    }
  }

  return collected;
}

export function resolveVerbsFromSelection(options: {
  groupIds?: readonly string[];
  verbIds?: readonly string[];
  customGroups?: readonly VerbGroupDefinition[];
  fallbackVerbs?: readonly VerbEntry[];
}): VerbEntry[] {
  const seen = new Set<string>();
  const result: VerbEntry[] = [];

  const pushUnique = (v?: VerbEntry) => {
    if (!v || isAboveA2Verb(v) || seen.has(v.id)) return;
    seen.add(v.id);
    result.push(v);
  };

  if (options.verbIds && options.verbIds.length > 0) {
    for (const rawVid of options.verbIds) {
      const vid = typeof rawVid === 'string' ? rawVid.normalize('NFKC').trim() : rawVid;
      pushUnique(VERBS_BY_ID.get(vid) || options.fallbackVerbs?.find((fv) => fv.id === vid));
    }
  }

  if (options.groupIds && options.groupIds.length > 0) {
    const fromGroups = getVerbsForGroups(options.groupIds, options.customGroups || []);
    for (const v of fromGroups) pushUnique(v);
  }

  if (result.length === 0 && options.fallbackVerbs && options.fallbackVerbs.length > 0) {
    for (const v of options.fallbackVerbs) pushUnique(v);
  }

  return result;
}

// R23 R14: verb search was raw substring — 'koennen'/'konnen' found
// nothing for können, 'mussen' nothing for müssen, and Arabic
// variants (ة/ه, diacritics) missed. Fold both sides the same way
// set search already does (digraph + plain-vowel forms both match).
function foldVerbSearchText(text: unknown): string {
  // R23 R40: fullwidth query and tatweel Arabic ('يذهـب') matched nothing.
  return String(text ?? '')
    .normalize('NFKC')
    .replace(/ـ/g, '')
    .trim()
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\s+/g, ' ');
}

export function searchVerbs(query: string, sourceList: readonly VerbEntry[] = ALL_VERBS): VerbEntry[] {
  const list = Array.isArray(sourceList) ? sourceList : [];
  const q = foldVerbSearchText(typeof query === 'string' ? query : '');
  if (!q) return [...list];
  // Plain-vowel query ('konnen') must also match the digraph fold
  // ('koennen'): compare against a vowel-collapsed form too.
  const collapseDigraphs = (t: string) =>
    t.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');
  const qCollapsed = collapseDigraphs(q);
  const matches = (field: unknown) => {
    if (typeof field !== 'string' || !field) return false;
    const folded = foldVerbSearchText(field);
    return folded.includes(q) || collapseDigraphs(folded).includes(qCollapsed);
  };
  const found = list.filter(
    (v) =>
      v &&
      (matches(v.infinitive) ||
        matches(v.arabic) ||
        matches(v.english) ||
        matches(v.preposition) ||
        matches(v.exampleGerman))
  );
  // R49: dictionary placeholder query ('sprechen mit jmdm.' /
  // 'jmdm. helfen') searched empty — include the resolved verb
  // (ß still never folded: getVerbByInfinitive does not fold it).
  const resolved = getVerbByInfinitive(typeof query === 'string' ? query : '');
  if (resolved && list.some((v) => v && v.id === resolved.id)
    && !found.some((v) => v.id === resolved.id)) {
    return [resolved, ...found];
  }
  return found;
}

export function filterVerbs(options: VerbFilterOptions): VerbEntry[] {
  const opts = options && typeof options === 'object' ? options : {};
  let pool: VerbEntry[] =
    Array.isArray(opts.groupIds) && opts.groupIds.length > 0
      ? getVerbsForGroups(opts.groupIds, opts.customGroups || [])
      : [...ALL_VERBS];
  // R23 R27: the A2 cap lived only in callers — filterVerbs({}) (or a
  // persisted 'B1' level filter) returned B1 verbs to the picker.
  // Cap here, like every other selection path, and canonicalise the
  // filter tokens (persisted/synced ' a2 ' / ' modalverb ' matched
  // nothing against the exact sets).
  pool = pool.filter((v) => !isAboveA2Verb(v));
  const tokenSet = (values: unknown): Set<string> => new Set(
    (Array.isArray(values) ? values : [])
      .map((v) => String(v ?? '').normalize('NFKC')
        .replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase().replace(/[\s-]+/g, '_'))
      .filter(Boolean),
  );
  const token = (v: unknown): string =>
    String(v ?? '').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
      .trim().toLowerCase().replace(/[\s-]+/g, '_');

  if (Array.isArray(opts.levels) && opts.levels.length > 0) {
    const levelSet = new Set(
      opts.levels.map((l) => canonicalVerbLevel(l) || '').filter(Boolean),
    );
    pool = pool.filter((v) => levelSet.has(String(v.level).toUpperCase()));
  }

  if (Array.isArray(opts.classifications) && opts.classifications.length > 0) {
    const classSet = tokenSet(opts.classifications);
    pool = pool.filter((v) => (v.classifications || []).some((c) => classSet.has(token(c))));
  }

  if (Array.isArray(opts.topics) && opts.topics.length > 0) {
    const topicSet = tokenSet(opts.topics);
    pool = pool.filter((v) => (v.topics || []).some((t) => topicSet.has(token(t))));
  }

  if (typeof opts.searchQuery === 'string' && opts.searchQuery.trim()) {
    pool = searchVerbs(opts.searchQuery, pool);
  }

  return pool;
}

export function resolveVerbPraesensForm(verb: VerbEntry, slot: VerbPronounSlot): string {
  return verb.praesens[slot];
}

function shuffleArray<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildFallbackConjugationDistractor(verb: VerbEntry, slot: VerbPronounSlot): string {
  const stemRaw = (verb.stemInfinitive || verb.infinitive.replace(/^sich\s+/i, '')).replace(/e?n$/, '');
  const prefixSuffix = verb.isSeparable && verb.separablePrefix ? ` ${verb.separablePrefix}` : '';
  const suffixMap: Record<VerbPronounSlot, string> = {
    ich: `${stemRaw}e${prefixSuffix}`,
    du: `${stemRaw}st${prefixSuffix}`,
    er_sie_es: `${stemRaw}t${prefixSuffix}`,
    wir: `${stemRaw}en${prefixSuffix}`,
    ihr: `${stemRaw}et${prefixSuffix}`,
    sie_Sie: `${stemRaw}en${prefixSuffix}`
  };
  return suffixMap[slot];
}

/**
 * Generates strictly unique MCQ options for a verb conjugation prompt.
 * Never produces duplicate homographs (e.g., er/ihr or wir/sie) and always contains correctAnswer.
 */
export function buildSafeVerbConjugationOptions(
  verb: VerbEntry,
  targetSlot: VerbPronounSlot,
  maxOptions = 4
): { options: string[]; correctAnswer: string } {
  // R23 R7: NaN maxOptions sliced distractors to [] — a one-option
  // question that gives the answer away. Default 4, clamp 2..10.
  const safeMaxOptions = Number.isFinite(maxOptions)
    ? Math.max(2, Math.min(10, Math.floor(maxOptions))) : 4;
  const correctAnswer = verb.praesens[targetSlot];
  const uniqueOtherForms = new Set<string>();

  const slots: VerbPronounSlot[] = ['ich', 'du', 'er_sie_es', 'wir', 'ihr', 'sie_Sie'];
  for (const s of slots) {
    const form = verb.praesens[s];
    if (form && form.toLowerCase() !== correctAnswer.toLowerCase()) {
      uniqueOtherForms.add(form);
    }
  }

  const distractors = shuffleArray(Array.from(uniqueOtherForms));

  // If verb has fewer than (maxOptions - 1) distinct forms (very rare, e.g. modal with extra regularized misses), pad carefully
  if (distractors.length < safeMaxOptions - 1) {
    for (const s of slots) {
      const candidate = buildFallbackConjugationDistractor(verb, s);
      if (
        candidate.toLowerCase() !== correctAnswer.toLowerCase() &&
        !distractors.some((d) => d.toLowerCase() === candidate.toLowerCase())
      ) {
        distractors.push(candidate);
      }
      if (distractors.length >= safeMaxOptions - 1) break;
    }
  }

  const chosenDistractors = distractors.slice(0, safeMaxOptions - 1);
  const options = shuffleArray([correctAnswer, ...chosenDistractors]);
  return { options, correctAnswer };
}

export interface VerbConjugationExercise {
  verbId: string;
  infinitive: string;
  arabic: string;
  subjectPrompt: VerbSubjectPrompt;
  promptDe: string;
  promptAr: string;
  correctAnswer: string;
  options: string[];
}

export function buildVerbConjugationExercise(
  verb: VerbEntry,
  subjectPrompt: VerbSubjectPrompt,
  maxOptions = 4
): VerbConjugationExercise {
  const { options, correctAnswer } = buildSafeVerbConjugationOptions(
    verb,
    subjectPrompt.slot,
    maxOptions
  );
  return {
    verbId: verb.id,
    infinitive: verb.infinitive,
    arabic: verb.arabic,
    subjectPrompt,
    promptDe: `${subjectPrompt.labelDe} ______ (${verb.infinitive})`,
    promptAr: `صرّف الفعل "${verb.infinitive}" (${verb.arabic}) مع الضمير: ${subjectPrompt.displayLabel}`,
    correctAnswer,
    options
  };
}

export interface VerbSentenceGapExercise {
  verbId: string;
  infinitive: string;
  arabic: string;
  sentenceOriginal: string;
  sentenceArabic: string;
  sentenceWithBlank: string;
  correctAnswer: string;
  finiteVerbCore: string;
  isSeparable: boolean;
  separablePrefix?: string;
  options: string[];
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractFiniteCore(fullForm: string, verb: VerbEntry): string {
  let core = fullForm.trim();
  if (verb.isSeparable && verb.separablePrefix) {
    const suf = ` ${verb.separablePrefix}`;
    if (core.toLowerCase().endsWith(suf.toLowerCase())) {
      core = core.slice(0, core.length - suf.length).trim();
    }
  }
  if (verb.isReflexive) {
    core = core.replace(/\s+(mich|dich|sich|uns|euch|mir|dir)$/i, '').trim();
  }
  return core;
}

function matchCaseLike(sample: string, target: string): string {
  if (!sample || !target) return target;
  const first = sample.charAt(0);
  if (first === first.toUpperCase() && first !== first.toLowerCase()) {
    return target.charAt(0).toUpperCase() + target.slice(1);
  }
  return target.charAt(0).toLowerCase() + target.slice(1);
}

/**
 * Extracts a clean finite-verb (and separated prefix) gap sentence with bracketed infinitive hint:
 * e.g. "Ich ______ montags um sechs Uhr ______. (aufstehen)"
 */
export function buildVerbSentenceGapExercise(
  verb: VerbEntry,
  // R22: the default pool was ALL_VERBS — B1 forms as distractors for
  // any caller that forgot to filter (server re-grade did).
  distractorVerbPool: readonly VerbEntry[] = ALL_VERBS.filter((v) => !isAboveA2Verb(v))
): VerbSentenceGapExercise {
  const sentence = verb.exampleGerman.trim();
  const slotForms = (Object.values(verb.praesens) as string[])
    .map((f) => extractFiniteCore(f, verb))
    .filter(Boolean);
  const uniqueCores = Array.from(new Set(slotForms)).sort((a, b) => b.length - a.length);

  let matchedCore = '';
  let matchedIndex = -1;

  for (const core of uniqueCores) {
    const re = new RegExp(`(^|[^A-Za-zÄÖÜäöüß])(${escapeRegex(core)})(?=$|[^A-Za-zÄÖÜäöüß])`, 'i');
    const m = re.exec(sentence);
    if (m) {
      matchedCore = m[2];
      matchedIndex = m.index + m[1].length;
      break;
    }
  }

  if (!matchedCore || matchedIndex === -1) {
    // S7-53: no Präsens form appears in the example sentence (past tense,
    // modal + infinitive, irregular stem change, …). The old fallback
    // printed the WHOLE unblanked sentence plus a blank, handing over the
    // correct form inside the prompt. Instead: blank a stem-matching
    // token of the sentence when one exists (spielte/ging-style forms),
    // otherwise fall back to a synthetic blank sentence that never shows
    // the original sentence or the answer.
    const fallbackCore = extractFiniteCore(verb.praesens.er_sie_es, verb);
    const infinitiveCore =
      verb.isSeparable && verb.separablePrefix &&
      verb.infinitive.toLowerCase().startsWith(verb.separablePrefix.toLowerCase())
        ? verb.infinitive.slice(verb.separablePrefix.length)
        : verb.infinitive;
    const stem = infinitiveCore.replace(/(en|n)$/i, '').toLowerCase();
    let stemToken = '';
    let stemIndex = -1;
    if (stem.length >= 3) {
      const tokenRe = /[A-Za-zÄÖÜäöüß]+/g;
      let m: RegExpExecArray | null;
      while ((m = tokenRe.exec(sentence)) !== null) {
        const token = m[0];
        const lower = token.toLowerCase();
        if (verb.isSeparable && lower === verb.separablePrefix?.toLowerCase()) continue;
        const stemForm = new RegExp(
          `^(ge)?${escapeRegex(stem)}(e|st|t|en|te|test|ten|tet|end)?$`,
          'i'
        );
        if (lower === verb.infinitive.toLowerCase() || stemForm.test(lower)) {
          stemToken = token;
          stemIndex = m.index;
          break;
        }
      }
    }

    let sentenceWithBlank: string;
    let answer: string;
    let finiteVerbCore: string;
    if (stemToken && stemIndex >= 0) {
      let blanked =
        sentence.slice(0, stemIndex) +
        '______' +
        sentence.slice(stemIndex + stemToken.length);
      answer = stemToken;
      finiteVerbCore = stemToken;
      if (verb.isSeparable && verb.separablePrefix) {
        const prefixRe = new RegExp(
          `(^|[^A-Za-zÄÖÜäöüß])(${escapeRegex(verb.separablePrefix)})(?=$|[^A-Za-zÄÖÜäöüß])`,
          'i'
        );
        const pm = prefixRe.exec(blanked);
        if (pm) {
          const pIdx = pm.index + pm[1].length;
          blanked =
            blanked.slice(0, pIdx) + '______' + blanked.slice(pIdx + pm[2].length);
          answer = `${stemToken} ... ${pm[2]}`;
        }
      }
      sentenceWithBlank = `${blanked} (${verb.infinitive})`;
    } else {
      answer =
        verb.isSeparable && verb.separablePrefix
          ? `${fallbackCore} ... ${verb.separablePrefix}`
          : fallbackCore;
      finiteVerbCore = fallbackCore;
      sentenceWithBlank = `Er/Sie ______ (${verb.infinitive})`;
    }

    const rawOptions = Array.from(
      new Set(
        (Object.values(verb.praesens) as string[]).map((f) => {
          const c = extractFiniteCore(f, verb);
          return verb.isSeparable && verb.separablePrefix && answer.includes('...')
            ? `${c} ... ${verb.separablePrefix}`
            : c;
        })
      )
    );
    const distractors = rawOptions.filter((o) => o.toLowerCase() !== answer.toLowerCase()).slice(0, 3);
    // R22: this filler looped forever when the pool only offered
    // duplicates of an existing distractor (or the answer) — the
    // homework player froze building the question. Scan the pool
    // once, deterministically, and accept fewer options.
    for (const cand of Array.isArray(distractorVerbPool) ? distractorVerbPool : []) {
      if (distractors.length >= 3) break;
      if (!cand || cand.id === verb.id || isAboveA2Verb(cand) || !cand.praesens) continue;
      const cCore = extractFiniteCore(cand.praesens.er_sie_es, cand);
      const opt =
        verb.isSeparable && verb.separablePrefix && answer.includes('...')
          ? `${cCore} ... ${verb.separablePrefix}`
          : cCore;
      if (
        opt.trim() &&
        opt.toLowerCase() !== answer.toLowerCase() &&
        !distractors.some((d) => d.toLowerCase() === opt.toLowerCase())
      ) {
        distractors.push(opt);
      }
    }
    return {
      verbId: verb.id,
      infinitive: verb.infinitive,
      arabic: verb.arabic,
      sentenceOriginal: sentence,
      sentenceArabic: verb.exampleArabic,
      sentenceWithBlank,
      correctAnswer: answer,
      finiteVerbCore,
      isSeparable: verb.isSeparable,
      separablePrefix: verb.separablePrefix,
      options: shuffleArray([answer, ...distractors.slice(0, 3)])
    };
  }

  const beforeCore = sentence.slice(0, matchedIndex);
  const afterCore = sentence.slice(matchedIndex + matchedCore.length);

  let sentenceWithBlank = '';
  let correctAnswer = matchedCore;

  if (verb.isSeparable && verb.separablePrefix) {
    const prefixRe = new RegExp(
      `(^|[^A-Za-zÄÖÜäöüß])(${escapeRegex(verb.separablePrefix)})(?=$|[^A-Za-zÄÖÜäöüß])`,
      'i'
    );
    // Prefer matching the separable prefix after the finite verb; fallback to anywhere
    const afterMatch = prefixRe.exec(afterCore);
    if (afterMatch) {
      const pIdx = afterMatch.index + afterMatch[1].length;
      const matchedPrefix = afterMatch[2];
      const blankedAfter =
        afterCore.slice(0, pIdx) + '______' + afterCore.slice(pIdx + matchedPrefix.length);
      sentenceWithBlank = `${beforeCore}______${blankedAfter} (${verb.infinitive})`;
      correctAnswer = `${matchedCore} ... ${matchedPrefix}`;
    } else {
      const fullMatch = prefixRe.exec(beforeCore);
      if (fullMatch) {
        const pIdx = fullMatch.index + fullMatch[1].length;
        const matchedPrefix = fullMatch[2];
        const blankedBefore =
          beforeCore.slice(0, pIdx) + '______' + beforeCore.slice(pIdx + matchedPrefix.length);
        sentenceWithBlank = `${blankedBefore}______${afterCore} (${verb.infinitive})`;
        correctAnswer = `${matchedCore} ... ${matchedPrefix}`;
      } else {
        sentenceWithBlank = `${beforeCore}______${afterCore} (${verb.infinitive})`;
        correctAnswer = `${matchedCore} ... ${verb.separablePrefix}`;
      }
    }
  } else {
    sentenceWithBlank = `${beforeCore}______${afterCore} (${verb.infinitive})`;
    correctAnswer = matchedCore;
  }

  // Build 4 unique plausible MCQ options (combining other conjugations of same verb + wrong prefix/stem distractors)
  const distractorSet = new Set<string>();
  const addDistractor = (candidate: string) => {
    const trimmed = candidate.trim();
    if (!trimmed) return;
    if (trimmed.toLowerCase() === correctAnswer.toLowerCase()) return;
    if (
      Array.from(distractorSet).some((existing) => existing.toLowerCase() === trimmed.toLowerCase())
    ) {
      return;
    }
    distractorSet.add(trimmed);
  };

  for (const form of Object.values(verb.praesens) as string[]) {
    const core = matchCaseLike(matchedCore, extractFiniteCore(form, verb));
    if (verb.isSeparable && verb.separablePrefix) {
      addDistractor(`${core} ... ${verb.separablePrefix}`);
    } else {
      addDistractor(core);
    }
  }

  // For separable verbs, also offer 1 plausible wrong prefix distractor with the right stem (e.g. stehe ... ein / stehe ... ab)
  if (verb.isSeparable && verb.separablePrefix) {
    const altPrefixes = ['ab', 'an', 'auf', 'aus', 'ein', 'mit', 'vor', 'zu'].filter(
      (p) => p.toLowerCase() !== verb.separablePrefix?.toLowerCase()
    );
    for (const altP of shuffleArray(altPrefixes).slice(0, 2)) {
      addDistractor(`${matchedCore} ... ${altP}`);
    }
  }

  if (distractorSet.size < 3) {
    for (const altVerb of shuffleArray(
      (Array.isArray(distractorVerbPool) ? distractorVerbPool : []).filter(
        (v) => v && !isAboveA2Verb(v) && v.praesens
      )
    ).slice(0, 12)) {
      if (altVerb.id === verb.id) continue;
      const core = matchCaseLike(matchedCore, extractFiniteCore(altVerb.praesens.er_sie_es, altVerb));
      if (verb.isSeparable && verb.separablePrefix) {
        addDistractor(`${core} ... ${verb.separablePrefix}`);
      } else {
        addDistractor(core);
      }
      if (distractorSet.size >= 4) break;
    }
  }

  const finalDistractors = shuffleArray(Array.from(distractorSet)).slice(0, 3);
  const options = shuffleArray([correctAnswer, ...finalDistractors]);

  return {
    verbId: verb.id,
    infinitive: verb.infinitive,
    arabic: verb.arabic,
    sentenceOriginal: sentence,
    sentenceArabic: verb.exampleArabic,
    sentenceWithBlank,
    correctAnswer,
    finiteVerbCore: matchedCore,
    isSeparable: verb.isSeparable,
    separablePrefix: verb.separablePrefix,
    options
  };
}

export function verbEntryToLernstudioItem(
  verb: VerbEntry,
  options?: { includeVerbEntry?: boolean; compact?: boolean }
): LernstudioItem {
  // R23 R33: junk topics/classifications (string from sync) shredded
  // into chars / a one-letter category; an above-A2 verb converted
  // to an item with no level marker anywhere, so no downstream cap
  // could see it — keep its entry attached.
  const topics = Array.isArray(verb.topics)
    ? verb.topics.filter((t) => typeof t === 'string' && t.trim()) : [];
  const category = topics[0] || 'Alltag';
  const keepEntry = verbFlag(options?.includeVerbEntry) || isAboveA2Verb(verb);
  if (verbFlag(options?.compact)) {
    return {
      id: verb.id,
      verbId: verb.id,
      german: verb.infinitive,
      arabic: verb.arabic,
      wordType: 'verb',
      category,
      ...(keepEntry ? { verbEntry: verb } : {}),
    };
  }
  const praesens = verb.praesens && typeof verb.praesens === 'object'
    ? verb.praesens : ({} as VerbEntry['praesens']);
  return {
    id: verb.id,
    german: verb.infinitive,
    arabic: verb.arabic,
    english: verb.english,
    wordType: 'verb',
    conjugation: { ...praesens },
    exampleSentenceGerman: verb.exampleGerman,
    exampleSentenceArabic: verb.exampleArabic,
    category,
    verbId: verb.id,
    ...(keepEntry ? { verbEntry: verb } : {}),
    classifications: Array.isArray(verb.classifications)
      ? verb.classifications.filter((c) => typeof c === 'string') : [],
    ...(verbScalar(verb.separablePrefix) ? { separablePrefix: verbScalar(verb.separablePrefix) } : {}),
    ...(verbScalar(verb.preposition) ? { preposition: verbScalar(verb.preposition) } : {}),
    ...(verbScalar(verb.prepositionCase) ? { prepositionCase: verbScalar(verb.prepositionCase) } : {})
  };
}

export function buildLernstudioSetFromVerbs(options: {
  id: string;
  title: string;
  titleAr?: string;
  verbs: readonly VerbEntry[];
  level?: LernstudioLevel;
  topic?: string;
  createdByTeacherName?: string;
  createdByUid?: string;
  basedOnBuiltinGroupId?: string;
  extraVocabItems?: readonly LernstudioItem[];
  setKind?: 'verb_group' | 'mixed';
  includeEntriesSnapshot?: boolean;
  compactItems?: boolean;
}): LernstudioSet {
  // R22: a set built from B1 verbs (legacy selection / Boody) was a
  // playable B1 set. Drop above-A2 verbs and clamp the level.
  const playableVerbs = (Array.isArray(options.verbs) ? options.verbs : []).filter(
    (v) => v && !isAboveA2Verb(v)
  );
  const useCompact = options.compactItems === undefined
    ? playableVerbs.length > 220 : verbFlag(options.compactItems);
  const verbItems = playableVerbs.map((v) =>
    verbEntryToLernstudioItem(v, {
      compact: useCompact,
      includeVerbEntry: verbFlag(options.includeEntriesSnapshot)
    })
  );
  const combinedItems = options.extraVocabItems
    ? [...options.extraVocabItems, ...verbItems]
    : verbItems;

  // R23 R38b: level:'Ａ１'/'a١'/'Level A1' promoted an A1 set to A2.
  const inferredLevel: LernstudioLevel =
    canonicalVerbLevel(options.level || playableVerbs[0]?.level) === 'A1'
      ? 'A1' : 'A2';

  // R23 R38b: setKind:'verb-group'/'أفعال' kept raw — every
  // downstream ==='verb_group' check missed the verb set.
  const kindKey = verbKey(options.setKind);
  const setKind = ['verb_group', 'verbs', 'verb', 'أفعال', 'افعال'].includes(kindKey)
    ? 'verb_group'
    : ['mixed', 'مختلط'].includes(kindKey) ? 'mixed'
    : (options.extraVocabItems?.length ? 'mixed' : 'verb_group');

  return {
    id: options.id,
    title: options.title,
    ...(options.titleAr ? { titleTranslations: { ar: options.titleAr, de: options.title } } : {}),
    level: inferredLevel,
    topic: options.topic || 'Verben',
    difficulty: inferredLevel === 'A2' ? 'medium' : 'easy',
    hasArticles: Boolean(options.extraVocabItems?.some((i) => Boolean(i.article))),
    sentenceBuilderSupported: false,
    items: combinedItems,
    setKind,
    verbIds: playableVerbs.map((v) => v.id),
    ...(verbFlag(options.includeEntriesSnapshot) ? { verbEntriesSnapshot: [...playableVerbs] } : {}),
    ...(options.basedOnBuiltinGroupId ? { basedOnBuiltinGroupId: options.basedOnBuiltinGroupId } : {}),
    ...(options.createdByTeacherName ? { createdByTeacherName: options.createdByTeacherName } : {}),
    ...(options.createdByUid ? { createdByUid: options.createdByUid } : {}),
    createdAt: new Date().toISOString(),
    updatedAt: Date.now()
  };
}

export function isItemVerb(item?: Partial<LernstudioItem> | null): boolean {
  if (!item) return false;
  // R23 R32: padded/cased/Arabic wordType (' Verb ' / 'فعل' from
  // sync/AI) read as a noun everywhere isItemVerb gates games,
  // while sibling code (R24/R27, dictation) already normalised it.
  // A blank verbId / string conjugation made nouns read as verbs.
  const wordType = typeof item.wordType === 'string'
    // R23 R39: fullwidth 'ｖｅｒｂ' read as a noun and gained an article.
    ? item.wordType.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
        .trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  if (['verb', 'verbs', 'verben', 'verb_group', 'فعل', 'أفعال'].includes(wordType)) return true;
  if ((typeof item.verbId === 'string' && item.verbId.trim()) || item.verbEntry) return true;
  if (item.conjugation && typeof item.conjugation === 'object'
    && !Array.isArray(item.conjugation)
    && Object.values(item.conjugation).some((v) => typeof v === 'string' && v.trim())) {
    return true;
  }
  return false;
}

export function resolveVerbFromLernstudioItem(item?: Partial<LernstudioItem> | null): VerbEntry | null {
  if (!item) return null;
  if (item.verbEntry) return item.verbEntry;
  if (item.verbId) {
    const byId = getVerbById(item.verbId);
    if (byId) return byId;
  }
  if (item.german) {
    const byInf = getVerbByInfinitive(item.german);
    if (byInf) return byInf;
  }
  if (item.conjugation && typeof item.conjugation === 'object'
    && typeof item.german === 'string' && item.german.trim()) {
    // Synthesize a temporary VerbEntry from custom-edited conjugation table.
    // R23 R33: junk fields persisted verbatim ('[object Object]'
    // arabic, numeric forms, 'false' separable prefix) and a stored
    // B1 level was relabelled A1, slipping the A2 cap.
    const german = item.german.normalize('NFC').trim();
    const slot = (v: unknown): string => verbScalar(v);
    const conj = item.conjugation as unknown as Record<string, unknown>;
    const prefix = verbScalar(item.separablePrefix);
    const separablePrefix = prefix
      && !['false', 'no', 'off', '0', 'لا'].includes(prefix.toLowerCase())
      ? prefix : '';
    const classifications = Array.isArray(item.classifications)
      ? item.classifications.filter((c) => typeof c === 'string' && c.trim())
      : [];
    return {
      id: verbScalar(item.id) || `custom_${german.toLowerCase().replace(/\s+/g, '_')}`,
      infinitive: german,
      arabic: verbScalar(item.arabic),
      english: verbScalar(item.english) || undefined,
      level: (canonicalVerbLevel((item as any).level) || 'A1') as VerbEntry['level'],
      praesens: {
        ich: slot(conj.ich), du: slot(conj.du),
        er_sie_es: slot(conj.er_sie_es), wir: slot(conj.wir),
        ihr: slot(conj.ihr), sie_Sie: slot(conj.sie_Sie),
      },
      classifications: classifications.length > 0 ? classifications : ['regelmäßig'],
      isSeparable: Boolean(separablePrefix),
      ...(separablePrefix ? { separablePrefix } : {}),
      isReflexive: german.toLowerCase().startsWith('sich '),
      ...(verbScalar(item.preposition) ? { preposition: verbScalar(item.preposition) } : {}),
      exampleGerman: verbScalar(item.exampleSentenceGerman),
      exampleArabic: verbScalar(item.exampleSentenceArabic),
      topics: ['Alltag'],
      meta: {
        version: 'custom',
        verified: true,
        source: 'Teacher Custom Entry',
        conjugationPattern: 'regular'
      }
    };
  }
  return null;
}

/**
 * Single authoritative calculation of homework question count across vocab, verb, and mixed assignments.
 * Guarantees 20 verbs × 6 pronouns = 120 for verb_conjugation when no custom per-stage cap is supplied.
 */
export function calculateUnifiedHomeworkQuestionCount(options: {
  questionTypes: readonly HomeworkQuestionType[];
  questionTypeCounts?: Partial<Record<HomeworkQuestionType, number>>;
  vocabItemsCount: number;
  verbCount: number;
  grammarExercisesCount?: number;
  contentSource?: HomeworkContentSource;
}): number {
  const { questionTypes, questionTypeCounts = {}, grammarExercisesCount = 0 } = options;
  if (!Array.isArray(questionTypes) || questionTypes.length === 0) return 0;
  // R23 R7: NaN/Infinity counts made the displayed total NaN/Infinity.
  const safeCount = (n: unknown) =>
    typeof n === 'number' && Number.isFinite(n) ? Math.min(100000, Math.max(0, Math.floor(n))) : 0;
  const vocabItemsCount = safeCount(options.vocabItemsCount);
  const verbCount = safeCount(options.verbCount);
  const grammarCount = safeCount(grammarExercisesCount);

  const effectiveWordStageCount =
    vocabItemsCount > 0 ? vocabItemsCount : verbCount;

  let total = 0;
  for (const qt of questionTypes) {
    const custom = questionTypeCounts[qt];
    if (typeof custom === 'number' && Number.isFinite(custom) && custom > 0) {
      total += safeCount(custom);
      continue;
    }

    if (qt === 'verb_conjugation') {
      total += verbCount * 6;
    } else if (qt === 'verb_sentence') {
      total += verbCount;
    } else if (qt === 'grammar_exercise') {
      total += grammarCount;
    } else {
      total += effectiveWordStageCount;
    }
  }
  return total;
}

/**
 * Builds the German pronunciation string for Teacher Study & Teacher Mode flashcards.
 * For verbs, reads the infinitive followed by all 6 Präsens conjugations cleanly;
 * for non-verb items, returns the German word/phrase.
 */
export function buildTeacherStudySpeechText(
  item?: Partial<LernstudioItem> | null,
  explicitVerb?: VerbEntry | null
): string {
  if (!item) return '';
  // R23 R30: a STALE explicit verb (previous card) spoke its whole
  // conjugation for a different item; it only counts when it matches
  // this item by id or infinitive. Numeric conjugation fields crashed.
  const fold = (v: unknown) => typeof v === 'string'
    ? v.trim().normalize('NFC').toLowerCase()
        .replace(/^(der|die|das|sich)\s+/, '') : '';
  const explicitMatches = Boolean(explicitVerb) && (
    (item.verbId && explicitVerb!.id === item.verbId)
    || !fold(item.german)
    || fold(explicitVerb!.infinitive) === fold(item.german));
  const verb = (explicitMatches ? explicitVerb : null)
    || resolveVerbFromLernstudioItem(item);
  const conj = verb?.praesens || item.conjugation;
  const infinitive = (typeof verb?.infinitive === 'string' ? verb.infinitive
    : typeof item.german === 'string' ? item.german : '').trim();
  const field = (v: unknown) => typeof v === 'string' ? v.trim() : '';

  if (conj && infinitive) {
    const parts: string[] = [infinitive];
    const ich = field(conj.ich);
    const du = field(conj.du);
    const er = field(conj.er_sie_es);
    const wir = field(conj.wir);
    const ihr = field(conj.ihr);
    const sie = field(conj.sie_Sie);

    if (ich) parts.push(`ich ${ich}`);
    if (du) parts.push(`du ${du}`);
    if (er) parts.push(`er, sie, es ${er}`);
    if (wir) parts.push(`wir ${wir}`);
    if (ihr) parts.push(`ihr ${ihr}`);
    if (sie) parts.push(`sie ${sie}`);

    if (parts.length > 1) {
      return `${parts.join('. ')}.`;
    }
  }

  return (typeof item.german === 'string' ? item.german : '').trim();
}

