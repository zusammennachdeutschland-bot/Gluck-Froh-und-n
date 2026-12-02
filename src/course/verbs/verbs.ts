import rows from './verbs-data.json';
import levels from './levels.json';
import { setData, conjugate, type Conjugation } from './engine.js';
import { AR as AR_CORE } from './extras.js';
import arExtra from './ar-glosses.json';
import arLow from './ar-lowconf.json';
export const AR_LOW: Set<string> = new Set(arLow as string[]);
const AR: Record<string, string> = { ...(AR_CORE as Record<string, string>), ...(arExtra as Record<string, string>) };

export type Level = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2' | 'unrated';
export type VerbType = 'modal' | 'irregular' | 'regular' | 'separable' | 'inseparable';
export interface VerbInfo {
  inf: string; en: string; ar: string;
  level: Level;            // from the deutschlernerblog list of irregular verbs; 'unrated' = not on it
  type: VerbType; aux: 'sein' | 'haben'; auxVaries: boolean; sep: string;
  source: 'wiktionary';    // principal parts checked against German Wiktionary
  hasImage: boolean;
}
setData(rows as any[][]);
export const IMAGE_KEYS: Set<string> = new Set(['ankommen','anrufen','arbeiten','aufhören','aufräumen','aufstehen','aussteigen','backen','beginnen','bestellen','besuchen','bezahlen','bleiben','braten','denken','duschen','einkaufen','einladen','einsteigen','essen','fahren','fallen','feiern','finden','fliegen','fotografieren','fragen','frieren','geben','gehen','gewinnen','heiraten','helfen','hören','kaufen','klettern','kochen','kommen','küssen','lachen','laufen','lernen','lesen','lieben','liegen','lächeln','malen','mieten','nehmen','parken','putzen','rechnen','reisen','rufen','sagen','schenken','schicken','schlafen','schließen','schneiden','schreiben','schwimmen','sehen','singen','sitzen','sparen','spielen','sprechen','stehen','steigen','studieren','suchen','tanzen','tragen','treffen','trinken','umarmen','verkaufen','verlieren','wandern','warten','waschen','weinen','werfen','wohnen','zeichnen','zeigen','zuhören','zählen','öffnen']);
const MODALS = new Set(['können', 'müssen', 'dürfen', 'wollen', 'sollen', 'mögen']);
const INSEP = /^(be|emp|ent|er|ge|miss|ver|zer|über|unter|hinter|wider)/;
function typeOf(r: any[]): VerbType {
  const inf: string = r[0], sep: string = r[1], pret: string = r[4];
  if (MODALS.has(inf)) return 'modal';
  if (sep) return 'separable';
  const base = /(eln|ern)$/.test(inf) ? inf.slice(0, -1) : inf.slice(0, -2);
  const regular = pret === base + 'te' || pret === base + 'ete' || (/(eln|ern)$/.test(inf) && pret === base + 'te');
  if (!regular) return 'irregular';
  return INSEP.test(inf) && inf.length > 5 ? 'inseparable' : 'regular';
}
export const VERBS: VerbInfo[] = (rows as any[][]).map((r) => ({
  inf: r[0], en: r[9] || '', ar: AR[r[0]] || '',
  level: ((levels as Record<string, string>)[r[0]] as Level) || 'unrated',
  type: typeOf(r), aux: r[7][0] === 's' ? 'sein' : 'haben', auxVaries: /b$/.test(r[7]), sep: r[1],
  source: 'wiktionary', hasImage: IMAGE_KEYS.has(r[0]),
}));
/** All tenses for one verb, generated on demand from the checked principal parts (same result as a precomputed table, ~100x smaller bundle). */
export function getForms(inf: string): Conjugation | null { return conjugate(inf); }
export { conjugate };
