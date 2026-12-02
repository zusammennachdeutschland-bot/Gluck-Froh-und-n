/* German verb conjugation engine. Rule-based + irregular table. No dependencies. */
'use strict';
// inf|du|er|preterite(er)|pp|aux|konjII  ("-" = regular / none)
const TABLE = `
sein|-|-|war|gewesen|s|wäre
haben|-|-|hatte|gehabt|h|hätte
werden|-|-|wurde|geworden|s|würde
können|-|-|konnte|gekonnt|h|könnte
müssen|-|-|musste|gemusst|h|müsste
dürfen|-|-|durfte|gedurft|h|dürfte
wollen|-|-|wollte|gewollt|h|wollte
sollen|-|-|sollte|gesollt|h|sollte
mögen|-|-|mochte|gemocht|h|möchte
wissen|-|-|wusste|gewusst|h|wüsste
tun|-|-|tat|getan|h|täte
beginnen|-|-|begann|begonnen|h|-
beißen|-|-|biss|gebissen|h|-
bieten|-|-|bot|geboten|h|-
binden|-|-|band|gebunden|h|-
bitten|-|-|bat|gebeten|h|-
biegen|-|-|bog|gebogen|s|-
bleiben|-|-|blieb|geblieben|s|bliebe
braten|brätst|brät|briet|gebraten|h|-
brechen|brichst|bricht|brach|gebrochen|h|-
bringen|-|-|brachte|gebracht|h|brächte
denken|-|-|dachte|gedacht|h|dächte
empfehlen|empfiehlst|empfiehlt|empfahl|empfohlen|h|-
entscheiden|-|-|entschied|entschieden|h|-
essen|isst|isst|aß|gegessen|h|äße
fahren|fährst|fährt|fuhr|gefahren|s|führe
fallen|fällst|fällt|fiel|gefallen|s|-
fangen|fängst|fängt|fing|gefangen|h|-
finden|-|-|fand|gefunden|h|fände
fliegen|-|-|flog|geflogen|s|-
fließen|-|-|floss|geflossen|s|-
fressen|frisst|frisst|fraß|gefressen|h|-
geben|gibst|gibt|gab|gegeben|h|gäbe
gefallen|gefällst|gefällt|gefiel|gefallen|h|-
gehen|-|-|ging|gegangen|s|ginge
gelten|giltst|gilt|galt|gegolten|h|-
genießen|-|-|genoss|genossen|h|-
geschehen|-|geschieht|geschah|geschehen|s|-
gewinnen|-|-|gewann|gewonnen|h|-
gießen|-|-|goss|gegossen|h|-
greifen|-|-|griff|gegriffen|h|-
halten|hältst|hält|hielt|gehalten|h|-
hängen|-|-|hing|gehangen|h|-
heben|-|-|hob|gehoben|h|-
heißen|-|-|hieß|geheißen|h|hieße
helfen|hilfst|hilft|half|geholfen|h|-
kennen|-|-|kannte|gekannt|h|-
klingen|-|-|klang|geklungen|h|-
kommen|-|-|kam|gekommen|s|käme
laden|lädst|lädt|lud|geladen|h|-
lassen|lässt|lässt|ließ|gelassen|h|ließe
laufen|läufst|läuft|lief|gelaufen|s|liefe
leiden|-|-|litt|gelitten|h|-
leihen|-|-|lieh|geliehen|h|-
lesen|liest|liest|las|gelesen|h|läse
liegen|-|-|lag|gelegen|h|läge
lügen|-|-|log|gelogen|h|-
messen|misst|misst|maß|gemessen|h|-
nehmen|nimmst|nimmt|nahm|genommen|h|nähme
nennen|-|-|nannte|genannt|h|-
raten|rätst|rät|riet|geraten|h|-
reiten|-|-|ritt|geritten|s|-
rennen|-|-|rannte|gerannt|s|-
riechen|-|-|roch|gerochen|h|-
rufen|-|-|rief|gerufen|h|-
scheinen|-|-|schien|geschienen|h|-
schieben|-|-|schob|geschoben|h|-
schlafen|schläfst|schläft|schlief|geschlafen|h|schliefe
schlagen|schlägst|schlägt|schlug|geschlagen|h|-
schließen|-|-|schloss|geschlossen|h|-
schneiden|-|-|schnitt|geschnitten|h|-
schreiben|-|-|schrieb|geschrieben|h|schriebe
schreien|-|-|schrie|geschrien|h|-
schweigen|-|-|schwieg|geschwiegen|h|-
schwimmen|-|-|schwamm|geschwommen|s|-
sehen|siehst|sieht|sah|gesehen|h|sähe
singen|-|-|sang|gesungen|h|-
sinken|-|-|sank|gesunken|s|-
sitzen|-|-|saß|gesessen|h|säße
sprechen|sprichst|spricht|sprach|gesprochen|h|spräche
springen|-|-|sprang|gesprungen|s|-
stehen|-|-|stand|gestanden|h|stünde
stehlen|stiehlst|stiehlt|stahl|gestohlen|h|-
steigen|-|-|stieg|gestiegen|s|-
sterben|stirbst|stirbt|starb|gestorben|s|-
streiten|-|-|stritt|gestritten|h|-
tragen|trägst|trägt|trug|getragen|h|-
treffen|triffst|trifft|traf|getroffen|h|-
treiben|-|-|trieb|getrieben|h|-
treten|trittst|tritt|trat|getreten|s|-
trinken|-|-|trank|getrunken|h|tränke
unterscheiden|-|-|unterschied|unterschieden|h|-
vergessen|vergisst|vergisst|vergaß|vergessen|h|-
verbieten|-|-|verbot|verboten|h|-
vermeiden|-|-|vermied|vermieden|h|-
verlieren|-|-|verlor|verloren|h|-
verschwinden|-|-|verschwand|verschwunden|s|-
wachsen|wächst|wächst|wuchs|gewachsen|s|-
waschen|wäschst|wäscht|wusch|gewaschen|h|-
werfen|wirfst|wirft|warf|geworfen|h|-
ziehen|-|-|zog|gezogen|h|-
zwingen|-|-|zwang|gezwungen|h|-
`;
// regular (weak) verbs that act as bases or are common; pp/pret by rule
const WEAK = `machen spielen lernen arbeiten kaufen wohnen sagen fragen antworten hören holen suchen brauchen
glauben lieben leben lachen weinen tanzen kochen putzen räumen stellen legen setzen zeigen öffnen
schicken schenken reisen wandern landen folgen begegnen passieren bezahlen besuchen bestellen erzählen
erklären verstehen? gehören gebrauchen bereiten wiederholen übersetzen überlegen entschuldigen vergleichen
lösen kosten lernen zählen warten rechnen wecken waschen? duschen baden freuen ärgern fühlen
treffen? danken telefonieren studieren buchstabieren fotografieren reparieren probieren kontrollieren
interessieren organisieren diskutieren servieren reservieren markieren funktionieren
meinen planen packen parken fehlen feiern heiraten stören stimmen zahlen malen mieten nutzen
benutzen erlauben verkaufen vergessen?`.split(/\s+/).filter(w => !w.endsWith('?'));
const AUX_S = new Set(['aufstehen','aufwachen','einschlafen','reisen','wandern','passieren','folgen','begegnen','landen',
  'entkommen','entstehen','erscheinen','erwachen','ertrinken','verreisen','einsteigen','aussteigen','umsteigen']);
const AUX_H_OVERRIDE = new Set(['bekommen','verfahren','überfahren','befahren','gefallen']);
const SEP = ['zusammen','zurück','heraus','herein','hinaus','hinein','vorbei','weiter','statt','fest','fort','heim','los','weg','mit','nach','vor','zu','auf','aus','ein','bei','ab','an','her','hin','um','durch'];
const INSEP = ['miss','emp','ent','ver','zer','über','unter','hinter','wider','be','er','ge'];
const INSEP_EXCEPT_SEP = new Set(['umarmen','umgeben','durchsuchen']); // treat as inseparable (um-/durch- prefix)
const PRES6 = {
  sein:['bin','bist','ist','sind','seid','sind'], haben:['habe','hast','hat','haben','habt','haben'],
  werden:['werde','wirst','wird','werden','werdet','werden'], wissen:['weiß','weißt','weiß','wissen','wisst','wissen'],
  können:['kann','kannst','kann','können','könnt','können'], müssen:['muss','musst','muss','müssen','müsst','müssen'],
  dürfen:['darf','darfst','darf','dürfen','dürft','dürfen'], wollen:['will','willst','will','wollen','wollt','wollen'],
  sollen:['soll','sollst','soll','sollen','sollt','sollen'], mögen:['mag','magst','mag','mögen','mögt','mögen'],
  tun:['tue','tust','tut','tun','tut','tun']
};
const IMP_SPECIAL = { sein:['sei','seid'], haben:['hab','habt'], werden:['werde','werdet'], wissen:['wisse','wisst'], tun:['tu','tut'] };
const MODALS = new Set(['können','müssen','dürfen','wollen','sollen','mögen']);
const NOPASSIVE = new Set(['sein','haben','werden','wissen','können','müssen','dürfen','wollen','sollen','mögen','tun','bleiben','gehen','kommen','geschehen']);
const PRON = ['ich','du','er/sie/es','wir','ihr','sie/Sie'];
const REFL = ['mich','dich','sich','uns','euch','sich'];

const ENTRIES = {};
TABLE.trim().split('\n').forEach(l => { const [inf,du,er,pret,pp,aux,k2] = l.split('|'); ENTRIES[inf] = {inf, du: du==='-'?null:du, er: er==='-'?null:er, pret, pp, aux, k2: k2==='-'?null:k2}; });
const WEAKSET = new Set(WEAK);

const needsE = s => /[dt]$/.test(s) || /(ch|ck|[^aeiouäöüyhlrmn])[mn]$/.test(s) && !/[mn][mn]$/.test(s) || /[^aeiouäöüyhlrmn]n$/.test(s);
function stemOf(inf) { return /(eln|ern)$/.test(inf) ? inf.slice(0,-1) : (inf.endsWith('en') ? inf.slice(0,-2) : inf.slice(0,-1)); }
function insepGuess(inf) {
  if (/ieren$/.test(inf)) return true;
  return inf.length > 5 && INSEP.some(p => inf.startsWith(p) && inf.length > p.length + 2);
}
function regPres(inf, du, er) {
  if (/(eln|ern)$/.test(inf)) {
    const s = inf.slice(0,-1), ich = /eln$/.test(inf) ? s.slice(0,-2)+'le' : s+'e';
    return [ich, s+'st', s+'t', inf, s+'t', inf];
  }
  const s = stemOf(inf), e = needsE(s);
  const duR = e ? s+'est' : /[sßxz]$/.test(s) ? s+'t' : s+'st';
  return [s+'e', du || duR, er || (e ? s+'et' : s+'t'), inf, e ? s+'et' : s+'t', inf];
}
function strongEnds(p) { // preterite endings for strong/irregular stem
  const dt = /[dt]$/.test(p), sz = /[sßxz]$/.test(p);
  return [p, p + (dt || sz ? 'est' : 'st'), p, p + 'en', p + (dt ? 'et' : 't'), p + 'en'];
}
function weakEnds(p) { return [p, p+'st', p, p+'n', p+'t', p+'n']; } // p ends in -e
function mk6(b) { return [b, b+'st', b, b+'n', b+'t', b+'n']; }
function firstVowel(w) { const m = w.match(/[aeiouäöüy]+/); return m ? m[0] : ''; }

function makeCore(inf, e) {
  const c = { inf, aux: 'h', notes: [], sep: '' };
  const s = stemOf(inf);
  c.k2fix = 0;
  c.pres = PRES6[inf] || regPres(inf, e && e.du, e && e.er);
  if (e) {
    c.aux = e.aux; c.pp = e.pp;
    c.pret = /e$/.test(e.pret) ? weakEnds(e.pret) : strongEnds(e.pret);
    c.k2 = e.k2 ? mk6(e.k2) : null;
    if (e.k2 === 'wäre') c.k2[1] = 'wärst';
  } else {
    const t = needsE(s) || /[dt]$/.test(s) ? s+'et' : s+'t';
    const pt = /(eln|ern)$/.test(inf) ? stemOf(inf)+'te' : (needsE(s) ? s+'ete' : s+'te');
    c.pret = weakEnds(pt); c.k2 = null;
    const core = /(eln|ern)$/.test(inf) ? stemOf(inf)+'t' : t;
    c.pp = insepGuess(inf) ? core : 'ge' + core;
    c.guess = !WEAKSET.has(inf);
    if (AUX_S.has(inf)) c.aux = 's';
  }
  // imperative du / ihr
  if (MODALS.has(inf)) c.imp = null;
  else if (IMP_SPECIAL[inf]) c.imp = IMP_SPECIAL[inf];
  else {
    let du;
    const er = c.pres[2];
    const regEr = regPres(inf)[2];
    if (er !== regEr && /^(ie|i)$/.test(firstVowel(er)) && /^e/.test(firstVowel(inf)) && !PRES6[inf]) {
      du = /tt$/.test(er) ? er : er.replace(/t$/, '');
    } else if (/eln$/.test(inf)) du = s.slice(0,-2)+'le';
    else if (/ern$/.test(inf)) du = s+'e';
    else du = needsE(s) ? s+'e' : s;
    c.imp = [du, c.pres[4]];
  }
  c.k1 = konj1(inf, c);
  return c;
}
function konj1(inf, c) {
  if (inf === 'sein') return ['sei','seiest','sei','seien','seiet','seien'];
  if (inf === 'tun') return ['tue','tuest','tue','tun','tuet','tun'];
  if (/eln$/.test(inf)) { const b = stemOf(inf).slice(0,-2)+'l'; return [b+'e', b+'est', b+'e', inf, b+'et', inf]; }
  if (/ern$/.test(inf)) { const b = stemOf(inf); return [b+'e', b+'est', b+'e', inf, b+'et', inf]; }
  const b = stemOf(inf);
  return [b+'e', b+'est', b+'e', inf, b+'et', inf];
}
function wrapInsep(c, p) {
  const f = a => a && a.map(x => p + x);
  const o = Object.assign({}, c);
  o.inf = p + c.inf; o.pres = f(c.pres); o.pret = f(c.pret); o.k2 = f(c.k2); o.k1 = f(c.k1);
  o.imp = c.imp && c.imp.map(x => p + x);
  o.pp = p + c.pp.replace(/^ge/, '');
  o.aux = (AUX_S.has(o.inf)) ? 's' : (c.aux === 's' && !AUX_H_OVERRIDE.has(o.inf) && ENTRIES[o.inf] ? c.aux : 'h');
  o.aux = AUX_S.has(o.inf) ? 's' : 'h';
  o.prefixKind = 'inseparable'; o.prefix = p;
  return o;
}
function wrapSep(c, p) {
  const o = Object.assign({}, c);
  o.inf = p + c.inf; o.sep = p; o.pp = p + c.pp;
  o.aux = AUX_S.has(o.inf) ? 's' : (c.aux === 's' ? 's' : 'h');
  if (o.inf === 'aufstehen') o.aux = 's';
  o.prefixKind = 'separable'; o.prefix = p;
  return o;
}
function resolveCore(inf, depth) {
  depth = depth || 0;
  if (ENTRIES[inf]) return makeCore(inf, ENTRIES[inf]);
  if (WEAKSET.has(inf)) return makeCore(inf, null);
  if (depth < 2 && !INSEP_EXCEPT_SEP.has(inf)) {
    for (const p of SEP.slice().sort((a,b)=>b.length-a.length)) {
      if (inf.startsWith(p) && inf.length > p.length + 2) {
        const rest = inf.slice(p.length);
        if (ENTRIES[rest] || WEAKSET.has(rest) || (depth===0 && resolvable(rest))) {
          const base = resolveCore(rest, depth + 1);
          const w = wrapSep(base, p); if (base.guess) w.guess = true; return w;
        }
      }
    }
    for (const p of INSEP.slice().sort((a,b)=>b.length-a.length)) {
      if (inf.startsWith(p) && inf.length > p.length + 2) {
        const rest = inf.slice(p.length);
        if (ENTRIES[rest]) { const w = wrapInsep(makeCore(rest, ENTRIES[rest]), p); return w; }
      }
    }
  }
  const c = makeCore(inf, null);
  c.guess = true;
  return c;
}
function resolvable(r) { return !!(ENTRIES[r] || WEAKSET.has(r)); }

let DATA = {};
function setData(rows) { DATA = {}; rows.forEach(r => { DATA[r[0]] = r; }); api.ALLVERBS = Array.from(new Set(Object.keys(ENTRIES).concat(WEAK, Object.keys(DATA)))).sort((a,b)=>a.localeCompare(b,'de')); }
function dataCore(inf, r) {
  const sep = r[1], base = sep ? inf.slice(sep.length) : inf;
  const both = /b$/.test(r[7]);
  const strongPret = !/e$/.test(r[4]);
  const e = { inf: base, du: r[2], er: r[3], pret: r[4], pp: r[6], aux: r[7][0], k2: (r[5] && r[5] !== r[4]) || strongPret && r[5] ? r[5] : null };
  const c = makeCore(base, e);
  if (/e$/.test(r[4]) && r[5] === r[4]) c.k2 = null;
  if (base === 'sein' || e.k2 === 'wäre') { if (c.k2) c.k2[1] = 'wärst'; }
  c.inf = inf; c.sep = sep; c.guess = false; c.fromData = true;
  c.pp = r[6];
  if (!MODALS.has(base) && !IMP_SPECIAL[base] && r[8]) c.imp = [r[8], c.pres[4]];
  if (both) c.notes.push('aux_varies');
  c.en = r[9];
  if (r[10] && !PRES6[base]) { c.pres = c.pres.slice(); c.pres[0] = r[10]; }
  return c;
}
function conjugate(input, opts) {
  opts = opts || {};
  let inf = String(input).trim().toLowerCase().replace(/\s+/g, ' ');
  let refl = false;
  if (inf.startsWith('sich ')) { refl = true; inf = inf.slice(5); }
  if (!/^[a-zäöüß]+$/.test(inf) || !/n$/.test(inf)) return null;
  const c = DATA[inf] ? dataCore(inf, DATA[inf]) : resolveCore(inf);
  const sepT = c.sep ? ' ' + c.sep : '';
  const R = i => refl ? ' ' + REFL[i] : '';
  const line = (i, fin, tail) => `${PRON[i]} ${fin}${R(i)}${tail ? ' ' + tail : ''}`;
  const auxCore = resolveCore(c.aux === 's' ? 'sein' : 'haben');
  const auxInf = c.aux === 's' ? 'sein' : 'haben';
  const wer = resolveCore('werden');
  const wuerde = ['würde','würdest','würde','würden','würdet','würden'];
  const six = fn => [0,1,2,3,4,5].map(fn);
  const T = {};
  T.praesens = six(i => line(i, c.pres[i], c.sep));
  T.praeteritum = six(i => line(i, c.pret[i], c.sep));
  T.perfekt = six(i => line(i, auxCore.pres[i], c.pp));
  T.plusquamperfekt = six(i => line(i, auxCore.pret[i], c.pp));
  T.futur1 = six(i => line(i, wer.pres[i], c.inf));
  T.futur2 = six(i => line(i, wer.pres[i], c.pp + ' ' + auxInf));
  T.k1_praes = six(i => line(i, c.k1[i], c.sep));
  T.k1_perf = six(i => line(i, auxCore.k1[i], c.pp));
  T.k2_praes = c.k2 ? six(i => line(i, c.k2[i], c.sep)) : six(i => line(i, wuerde[i], c.inf));
  T.k2_perf = six(i => line(i, auxCore.k2[i], c.pp));
  if (c.imp) {
    const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
    T.imperativ = [
      cap(c.imp[0]) + (refl ? ' dich' : '') + sepT + '!',
      cap(c.imp[1]) + (refl ? ' euch' : '') + sepT + '!',
      cap(c.pres[3]) + ' Sie' + (refl ? ' sich' : '') + sepT + '!',
      cap(c.pres[3]) + ' wir' + (refl ? ' uns' : '') + sepT + '!'
    ];
  }
  const noPas = refl || NOPASSIVE.has(c.inf) || MODALS.has(c.inf);
  if (!noPas) {
    T.passiv_praesens = six(i => line(i, wer.pres[i], c.pp));
    T.passiv_praeteritum = six(i => line(i, wer.pret[i], c.pp));
    T.passiv_perfekt = six(i => line(i, resolveCore('sein').pres[i], c.pp + ' worden'));
    T.passiv_plusquamperfekt = six(i => line(i, resolveCore('sein').pret[i], c.pp + ' worden'));
    T.passiv_futur1 = six(i => line(i, wer.pres[i], c.pp + ' werden'));
  }
  const notes = [];
  if (c.guess) notes.push('rule');
  if (c.notes.includes('aux_varies')) notes.push('aux_varies');
  if (MODALS.has(c.inf)) notes.push('modal');
  if (c.sep) notes.push('separable');
  if (c.aux === 's' && /^(fahren|treten|ziehen|schwimmen)$/.test(c.inf.replace(c.sep,''))) notes.push('aux_varies');
  if (!noPas) notes.push('passive_transitive');
  return {
    input: (refl ? 'sich ' : '') + c.inf, inf: c.inf, refl, aux: auxInf, pp: c.pp, sep: c.sep,
    partizip1: c.inf + 'd', infPerfekt: c.pp + ' ' + auxInf,
    source: c.guess ? 'rule' : (c.fromData ? 'wiktionary' : 'table'), en: c.en || '', notes, forms: T
  };
}
const TENSES = [
  ['indikativ', ['praesens','praeteritum','perfekt','plusquamperfekt','futur1','futur2']],
  ['konjunktiv', ['k1_praes','k1_perf','k2_praes','k2_perf']],
  ['imperativ', ['imperativ']],
  ['passiv', ['passiv_praesens','passiv_praeteritum','passiv_perfekt','passiv_plusquamperfekt','passiv_futur1']]
];

const api = { ALLVERBS: Array.from(new Set(Object.keys(ENTRIES).concat(WEAK))).sort((a,b)=>a.localeCompare(b,'de')), setData, conjugate, TENSES, PRON, IRREGULAR: Object.keys(ENTRIES), WEAK, REFL };
export { setData, conjugate, TENSES, PRON, REFL };
export const IRREGULAR = api.IRREGULAR;
export function allVerbs() { return api.ALLVERBS; }
export default api;
