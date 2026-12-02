import React, { useEffect, useMemo, useRef, useState } from 'react';
import { VERBS, AR_LOW, getForms, type Level, type VerbInfo } from './verbs';
import { conjugate, TENSES, PRON } from './engine.js';
import { EMOJI, LESSONS } from './extras.js';

type Lang = 'en' | 'ar';
export interface VerbListProps {
  lang: Lang; level?: Level | 'all'; imageBase?: string;      // imageBase default './verb-img/'
  // levels: restrict the in-browser level switcher + search to these levels
  // (host mode: ['A1', 'A2']). Without it the full switcher is shown.
  levels?: string[];
  onOpenVerb?: (inf: string) => void; showCredits?: boolean; initialVerb?: string; initialQuery?: string;
}
const T = {
  en: { title: 'Verb konjugieren', search: 'Search a verb, meaning or form (gehen, go, ging)...', results: 'verbs', none: 'No verb found. You can still type any German infinitive and press Enter.',
    indexing: 'Preparing form search...', back: 'Back', explain: 'How to conjugate', rule: 'Rule-based form, not checked against a dictionary.',
    machineAr: 'Arabic meaning is machine-drafted, not reviewed by a teacher.', lowConf: 'Rare verb: the Arabic meaning is a low-confidence machine draft.', aux: 'Perfekt with', passiveNote: 'Passive only works for verbs with an accusative object.',
    credits: 'Verb data: German Wiktionary (CC BY-SA 4.0). Pictures: generated for this course. Emoji: Twemoji (CC BY 4.0). Levels: deutschlernerblog list. Forms are machine-generated, not yet reviewed by a native teacher. Arabic meanings are AI-drafted.',
    tenses: { praesens: 'Präsens', praeteritum: 'Präteritum', perfekt: 'Perfekt', plusquamperfekt: 'Plusquamperfekt', futur1: 'Futur I', futur2: 'Futur II', k1_praes: 'Konjunktiv I Präsens', k1_perf: 'Konjunktiv I Perfekt', k2_praes: 'Konjunktiv II Präsens', k2_perf: 'Konjunktiv II Vergangenheit', imperativ: 'Imperativ', passiv_praesens: 'Passiv Präsens', passiv_praeteritum: 'Passiv Präteritum', passiv_perfekt: 'Passiv Perfekt', passiv_plusquamperfekt: 'Passiv Plusquamperfekt', passiv_futur1: 'Passiv Futur I' } as Record<string, string>,
    groups: { indikativ: 'Indicative', konjunktiv: 'Subjunctive', imperativ: 'Imperative', passiv: 'Passive' } as Record<string, string>, imperLabels: ['du', 'ihr', 'Sie', 'wir'], all: 'All', unrated: 'unrated', type: { modal: 'modal', irregular: 'irregular', regular: 'regular', separable: 'separable', inseparable: 'inseparable' } as Record<string, string> },
  ar: { title: 'Verb konjugieren', search: 'ابحث عن فعل أو معناه أو صيغته (gehen, go, ging)...', results: 'فعل', none: 'لا يوجد فعل بهذا الاسم. يمكنك كتابة أي مصدر ألماني ثم الضغط على Enter.',
    indexing: 'جارٍ تجهيز البحث بالصيغ...', back: 'رجوع', explain: 'كيف نصرّف الفعل', rule: 'صيغة بالقواعد فقط، غير مراجعة من قاموس.',
    machineAr: 'المعنى العربي مكتوب آليًا وغير مراجع من مدرس.', lowConf: 'فعل نادر: المعنى العربي مسودة آلية منخفضة الثقة.', aux: 'الـ Perfekt مع', passiveNote: 'المبني للمجهول يصلح فقط للأفعال التي لها مفعول به.',
    credits: 'بيانات الأفعال: ويكاموس الألماني (CC BY-SA 4.0). الصور: مولّدة لهذا الكورس. الإيموجي: Twemoji (CC BY 4.0). المستويات: قائمة deutschlernerblog. الصيغ مولّدة آليًا ولم يراجعها مدرس ألماني بعد. المعاني العربية مكتوبة بالذكاء الاصطناعي.',
    tenses: {} as Record<string, string>, groups: { indikativ: 'الإخبار', konjunktiv: 'صيغة الاحتمال', imperativ: 'الأمر', passiv: 'المبني للمجهول' } as Record<string, string>, imperLabels: ['du', 'ihr', 'Sie', 'wir'], all: 'الكل', unrated: 'بدون مستوى', type: { modal: 'مساعد', irregular: 'شاذ', regular: 'منتظم', separable: 'قابل للفصل', inseparable: 'غير قابل للفصل' } as Record<string, string> },
};
T.ar.tenses = T.en.tenses;
const box: React.CSSProperties = { border: '1px solid #d6dbe4', borderRadius: 12, padding: 12, background: '#fff' };
const chip = (bg: string): React.CSSProperties => ({ background: bg, borderRadius: 999, padding: '2px 9px', fontSize: 12, marginInlineEnd: 6, display: 'inline-block' });
const strip = (l: string) => l.replace(/^(ich|du|er\/sie\/es|wir|ihr|sie\/Sie) /, '');

function Pic({ v, base, size }: { v: VerbInfo; base: string; size: number }) {
  const [bad, setBad] = useState(false);
  if (v.hasImage && !bad) return <img src={`${base}${v.inf}.webp`} width={size} height={size} alt="" loading="lazy" onError={() => setBad(true)} style={{ borderRadius: 10, objectFit: 'cover' }} />;
  const em = (EMOJI as Record<string, string>)[v.inf];
  return <div style={{ width: size, height: size, borderRadius: 10, background: '#eef2f8', display: 'grid', placeItems: 'center', fontSize: size * 0.5 }}>{em || v.inf.charAt(0).toUpperCase()}</div>;
}

export function VerbList({ lang, level = 'all', imageBase = './verb-img/', levels, onOpenVerb, showCredits = true, initialVerb, initialQuery }: VerbListProps) {
  const t = T[lang];
  const [q, setQ] = useState(initialQuery || '');
  const [lv, setLv] = useState<string>(level);
  const [sel, setSel] = useState<string | null>(initialVerb || null);
  const [custom, setCustom] = useState<string | null>(null);
  const [indexed, setIndexed] = useState(false);
  const idx = useRef<Map<string, string[]>>(new Map());
  useEffect(() => { setLv(level); }, [level]);
  // When the allowed levels are restricted (host mode), never sit on a
  // level outside them — e.g. an initial level="all" with levels=['A1','A2'].
  useEffect(() => { if (levels && !levels.includes(lv)) setLv(levels[0]); }, [levels, lv]);
  useEffect(() => {            // build reverse index of conjugated forms in small chunks
    let i = 0, dead = false;
    const step = () => {
      if (dead) return;
      const end = Math.min(i + 800, VERBS.length);
      for (; i < end; i++) {
        const c = conjugate(VERBS[i].inf); if (!c) continue;
        const add = (f: string) => { const k = f.toLowerCase(); const a = idx.current.get(k); if (!a) idx.current.set(k, [VERBS[i].inf]); else if (a.length < 80 && !a.includes(VERBS[i].inf)) a.push(VERBS[i].inf); };
        for (const id of ['praesens', 'praeteritum']) c.forms[id]?.forEach((l) => add(strip(l).replace(c.sep ? ' ' + c.sep : '', '')));
        add(c.pp); c.forms.imperativ?.forEach((l) => add(l.replace(/[!]/g, '').split(' ')[0]));
      }
      if (i < VERBS.length) setTimeout(step, 0); else setIndexed(true);
    };
    setTimeout(step, 50);
    return () => { dead = true; };
  }, []);
  const byInf = useMemo(() => new Map(VERBS.map((v) => [v.inf, v])), []);
  const results = useMemo(() => {
    const s = q.trim().toLowerCase().replace(/^sich /, '');
    const pool = lv === 'all' ? VERBS : VERBS.filter((v) => v.level === lv);
    const rank = (v: VerbInfo) => (v.level !== 'unrated' ? 0 : 1) * 100 + (v.hasImage ? 0 : 1) * 50 + (v.sep ? 1 : 0) * 20 + Math.min(v.inf.length, 19);
    if (!s) return [...pool].sort((x, y) => rank(x) - rank(y) || x.inf.localeCompare(y.inf, 'de'));
    const score = new Map<string, number>();
    const put = (v: VerbInfo | undefined, p: number) => { if (v && (lv === 'all' || v.level === lv)) { const old = score.get(v.inf); const sc = p * 1000 + rank(v); if (old === undefined || sc < old) score.set(v.inf, sc); } };
    put(byInf.get(s), 0);
    (idx.current.get(s) || []).forEach((i) => put(byInf.get(i), 1));
    pool.forEach((v) => {
      const gl = v.en.toLowerCase().split('; ');
      if (gl.includes(s)) put(v, 2);
      else if (v.inf.startsWith(s)) put(v, 3);
      else if (gl.some((g) => g.startsWith(s) || g.split(' ').includes(s))) put(v, 4);
      else if (v.ar && v.ar.includes(q.trim())) put(v, 5);
      else if (s.length > 2 && v.inf.includes(s)) put(v, 6);
    });
    return [...score.entries()].sort((x, y) => x[1] - y[1]).map(([k]) => byInf.get(k)!);
  }, [q, lv, indexed, byInf]);
  const [lim, setLim] = useState(120);
  useEffect(() => { setLim(120); }, [q, lv]);
  const open = (inf: string) => { setSel(inf); setCustom(null); onOpenVerb?.(inf); };
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  if (sel || custom) return <Detail inf={(sel || custom)!} lang={lang} base={imageBase} info={byInf.get((sel || custom)!)} back={() => { setSel(null); setCustom(null); }} showCredits={showCredits} levels={levels} />;
  const lvls = levels ?? ['all', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'unrated'];
  return (
    <div dir={dir} style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 720, margin: '0 auto', padding: 12 }}>
      <h2 style={{ margin: '4px 0 10px' }}>{t.title}</h2>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.search} aria-label="search"
        onKeyDown={(e) => { if (e.key === 'Enter' && q.trim() && conjugate(q.trim())) { const known = byInf.get(q.trim().toLowerCase()); if (known && levels && !levels.includes(known.level)) return; if (!results.length || !known) setCustom(q.trim().toLowerCase()); } }}
        style={{ width: '100%', boxSizing: 'border-box', padding: '12px 14px', fontSize: 16, borderRadius: 12, border: '1px solid #b8c1d1' }} />
      <div style={{ margin: '8px 0', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {lvls.map((l) => <button key={l} onClick={() => setLv(l)} style={{ ...chip(lv === l ? '#2f6fed' : '#e8edf6'), color: lv === l ? '#fff' : '#223', border: 0, cursor: 'pointer' }}>{l === 'all' ? t.all : l === 'unrated' ? t.unrated : l}</button>)}
      </div>
      <div style={{ fontSize: 13, color: '#667', marginBottom: 6 }}>{Math.min(lim, results.length)} / {results.length} {t.results}{!indexed && q ? ' · ' + t.indexing : ''}</div>
      {!results.length && <div style={box}>{t.none}</div>}
      <div style={{ display: 'grid', gap: 8 }}>
        {results.slice(0, lim).map((v) => (
          <button key={v.inf} onClick={() => open(v.inf)} style={{ ...box, display: 'flex', gap: 12, alignItems: 'center', textAlign: 'start', cursor: 'pointer' }}>
            <Pic v={v} base={imageBase} size={56} />
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 18, fontWeight: 600 }}>{v.inf}</div>
              <div style={{ fontSize: 14, color: '#445' }}>{v.en.split('; ').join(' · ')}{v.ar ? ' — ' + v.ar : ''}</div>
              <div><span style={chip('#eef2f8')}>{t.type[v.type]}</span>{v.level !== 'unrated' && <span style={chip('#dff3e6')}>{v.level}</span>}</div>
            </div>
          </button>))}
      </div>
      {results.length > lim && <div style={{ textAlign: 'center', margin: '12px 0' }}><button type="button" id="dg-vmore" onClick={() => setLim(lim + 300)} style={{ ...box, cursor: 'pointer', fontWeight: 700 }}>{lang === 'ar' ? 'اعرض المزيد' : 'Show more'} ({results.length - lim})</button></div>}
      {showCredits && <p style={{ fontSize: 13, color: '#4f4d63', marginTop: 16 }}>{t.credits}</p>}
    </div>);
}

function Detail({ inf, lang, base, info, back, showCredits, levels }: { inf: string; lang: Lang; base: string; info?: VerbInfo; back: () => void; showCredits: boolean; levels?: string[] }) {
  const t = T[lang];
  const c = useMemo(() => getForms(inf), [inf]);
  const [lesson, setLesson] = useState(false);
  if (!c) return <div style={box}>?<button onClick={back}>{t.back}</button></div>;
  const v: VerbInfo = info || { inf: c.inf, en: '', ar: '', level: 'unrated', type: 'regular', aux: c.aux, auxVaries: false, sep: c.sep, source: 'wiktionary', hasImage: false };
  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} style={{ fontFamily: 'system-ui, sans-serif', maxWidth: 720, margin: '0 auto', padding: 12 }}>
      <button onClick={back} style={{ ...chip('#e8edf6'), border: 0, cursor: 'pointer', marginBottom: 8 }}>{lang === 'ar' ? '→ ' : '← '}{t.back}</button>
      <div style={{ ...box, display: 'flex', gap: 14, alignItems: 'center' }}>
        <Pic v={v} base={base} size={96} />
        <div>
          <div style={{ fontSize: 26, fontWeight: 700 }}>{c.refl ? 'sich ' : ''}{c.inf}</div>
          <div style={{ color: '#445' }}>{(v.en || '').split('; ').join(' · ')}{v.ar ? ' — ' + v.ar : ''}</div>
          <div style={{ marginTop: 4 }}>
            <span style={chip('#eef2f8')}>{t.type[v.type]}</span>{v.level !== 'unrated' && <span style={chip('#dff3e6')}>{v.level}</span>}
            <span style={chip('#fff4d6')}><bdi>Perfekt</bdi> {lang === 'ar' ? 'مع' : 'with'} <bdi>{c.aux}{v.auxVaries ? ' / haben' : ''}</bdi></span>
          </div>
          <div dir="ltr" style={{ marginTop: 4, fontSize: 14, textAlign: lang === 'ar' ? 'right' : 'left' }}>Partizip II: <b>{c.pp}</b> · Partizip I: {c.partizip1}</div>
        </div>
      </div>
      {c.source === 'rule' && <div style={{ ...box, background: '#fff4f0', marginTop: 8 }}>⚠️ {t.rule}</div>}
      {v.ar && AR_LOW.has(v.inf) && lang === 'ar' && <div style={{ fontSize: 12, color: '#a60', margin: '6px 0' }}>{t.lowConf}</div>}
      <button onClick={() => setLesson(!lesson)} style={{ ...chip('#e8edf6'), border: 0, cursor: 'pointer', margin: '10px 0' }}>{t.explain} ▾</button>
      {lesson && <Lessons lang={lang} levels={levels} />}
      {TENSES.map(([g, ids]) => (
        <section key={g}>
          <h3 style={{ margin: '14px 0 6px' }}>{t.groups[g]}</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 8 }}>
            {ids.filter((id) => c.forms[id]).map((id) => (
              <div key={id} style={box}>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>{t.tenses[id]}</div>
                {c.forms[id].map((line, i) => <div key={i} dir="ltr" style={{ fontSize: 15, padding: '2px 0', textAlign: lang === 'ar' ? 'right' : 'left' }}>{line}</div>)}
              </div>))}
          </div>
          {g === 'passiv' && <div style={{ fontSize: 13, color: '#4f4d63', marginTop: 4 }}>{t.passiveNote}</div>}
        </section>))}
      {showCredits && <p style={{ fontSize: 13, color: '#4f4d63', marginTop: 16 }}>{t.credits}</p>}
    </div>);
}

export function Lessons({ lang, level, levels }: { lang: Lang; level?: string; levels?: string[] }) {
  const list = LESSONS.filter((l) => (!level || l.level === level) && (!levels || levels.includes(l.level)));
  return <div style={{ display: 'grid', gap: 8 }}>{list.map((l) => (
    <div key={l.id} style={box}><div style={{ fontWeight: 700 }}>{l.level} · {lang === 'ar' ? l.ar : l.en}</div>
      {l.body[lang].map((p, i) => <p key={i} style={{ margin: '6px 0', lineHeight: 1.6 }}>{p}</p>)}</div>))}</div>;
}
export { PRON };
export default VerbList;
