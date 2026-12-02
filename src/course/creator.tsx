import { EM } from './emo';
import React, { useEffect, useMemo, useState } from 'react';
import type { Ex } from './data';

export type Custom = { words: { de: string; mean: string }[]; odd: { w: string[]; o: number }[]; sents: string };
export const EMPTY: Custom = { words: [{ de: '', mean: '' }, { de: '', mean: '' }], odd: [], sents: '' };
export const MAX_WORDS = 12, MAX_ODD = 4, MAX_SENTS = 6;

export const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
export const normSent = (s: string) => norm(s).replace(/[.!?,;:]+/g, '').replace(/ +/g, ' ').trim();
const shuf = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

export const clean = (c: Custom): Custom => ({
    words: c.words.map(w => ({ de: w.de.trim(), mean: w.mean.trim() })).filter(w => w.de && w.mean).slice(0, MAX_WORDS),
    odd: c.odd.map(q => ({ w: q.w.map(x => x.trim()), o: q.o })).filter(q => q.w.length === 4 && q.w.every(Boolean)).slice(0, MAX_ODD),
    sents: c.sents.split('\n').map(s => s.trim()).filter(s => s.split(' ').length >= 2).slice(0, MAX_SENTS).join('\n'),
});
export const playable = (c: Custom) => c.words.length >= 2 || c.odd.length > 0 || c.sents.length > 0;
export const encode = (c: Custom) => btoa(unescape(encodeURIComponent(JSON.stringify(c))));
export const decode = (s: string): Custom | null => {
    try {
        const j = JSON.parse(decodeURIComponent(escape(atob(s.trim()))));
        if (!j || !Array.isArray(j.words) || !Array.isArray(j.odd) || typeof j.sents !== 'string') return null;
        return clean(j);
    } catch { return null; }
};

// Stages run as rounds, in the order the teacher asked: hear+pick, true/false, missing letter, write the whole word.
export function buildPlan(c0: Custom): Ex[] {
    const c = clean(c0), W = c.words, plan: Ex[] = [];
    if (W.length >= 2) {
        for (const w of shuf(W)) {
            const others = shuf(W.filter(x => x !== w)).slice(0, 3).map(x => x.de);
            plan.push({ k: 'listen', audio: 'say:' + w.de, answer: w.de, options: [w.de, ...others] });
        }
        shuf(W).forEach((w, i) => {
            const truth = i % 2 === 0;
            const other = W.filter(x => x.mean !== w.mean)[(i >> 1) % Math.max(1, W.filter(x => x.mean !== w.mean).length)];
            plan.push({ k: 'tf', de: w.de, mean: truth || !other ? w.mean : other.mean, truth: truth || !other });
        });
        for (const w of shuf(W)) {
            const idxs = [...w.de].map((ch, i) => (/\p{L}/u.test(ch) ? i : -1)).filter(i => i >= 0);
            plan.push({ k: 'missing', word: w.de, mean: w.mean, idx: idxs[Math.floor(Math.random() * idxs.length)] ?? 0 });
        }
        for (const w of shuf(W)) plan.push({ k: 'spell', word: w.de, mean: w.mean });
    }
    for (const q of c.odd) plan.push({ k: 'odd', options: q.w, answer: q.w[q.o] });
    for (const s of c.sents.split('\n').filter(Boolean)) {
        const toks = s.split(' ');
        let sh = shuf(toks), n = 0;
        while (sh.join(' ') === toks.join(' ') && n++ < 10) sh = shuf(toks);
        plan.push({ k: 'sent', sentence: s, tokens: sh });
    }
    return plan;
}

type T = (k: string) => string;
export function Creator({ t, ready, saved, onSave, onPlay, onBack }: { t: T; ready: boolean; saved: Custom; onSave: (c: Custom) => void; onPlay: (c: Custom) => void; onBack: () => void }) {
    const [d, setD] = useState<Custom>(EMPTY);
    const [loaded, setLoaded] = useState(false);
    const [code, setCode] = useState('');
    const [msg, setMsg] = useState('');
    useEffect(() => { if (ready && !loaded) { setLoaded(true); if (saved && saved.words) setD({ ...EMPTY, ...saved, words: saved.words.length ? saved.words : EMPTY.words }); } }, [ready]);
    const setW = (i: number, f: 'de' | 'mean', v: string) => setD({ ...d, words: d.words.map((w, j) => (j === i ? { ...w, [f]: v } : w)) });
    const setO = (i: number, j: number | 'o', v: string | number) => setD({ ...d, odd: d.odd.map((q, k) => (k !== i ? q : j === 'o' ? { ...q, o: v as number } : { ...q, w: q.w.map((x, m) => (m === j ? (v as string) : x)) })) });
    const cl = useMemo(() => clean(d), [d]);
    const ok = playable(cl);
    return <main className="dg-main dg-cr">
        <h1 className="dg-h1"><EM s="✏️" /> {t('cr_title')}</h1>
        <h2 className="dg-h2">{t('cr_words')}</h2>
        {d.words.map((w, i) => <div className="dg-row" key={i}>
            <input dir="ltr" lang="de" aria-label={t('cr_de')} placeholder={t('cr_de')} value={w.de} maxLength={30} onChange={e => setW(i, 'de', e.target.value)} />
            <input dir="auto" aria-label={t('cr_mean')} placeholder={t('cr_mean')} value={w.mean} maxLength={40} onChange={e => setW(i, 'mean', e.target.value)} />
            <button type="button" className="dg-x2" aria-label={t('cr_del')} onClick={() => setD({ ...d, words: d.words.filter((_, j) => j !== i) })}>✕</button>
        </div>)}
        {d.words.length < MAX_WORDS && <button type="button" className="dg-ghost" onClick={() => setD({ ...d, words: [...d.words, { de: '', mean: '' }] })}>{t('cr_add')}</button>}
        <h2 className="dg-h2">{t('cr_odd')}</h2>
        {d.odd.map((q, i) => <div className="dg-odd" key={i}>
            {q.w.map((x, j) => <div className="dg-orow" key={j}>
                <input type="radio" name={'odd' + i} aria-label={'odd ' + (j + 1)} checked={q.o === j} onChange={() => setO(i, 'o', j)} />
                <input dir="ltr" lang="de" placeholder={'Wort ' + (j + 1)} value={x} maxLength={30} onChange={e => setO(i, j, e.target.value)} />
            </div>)}
            <button type="button" className="dg-x2" aria-label={t('cr_del')} onClick={() => setD({ ...d, odd: d.odd.filter((_, k) => k !== i) })}>✕</button>
        </div>)}
        {d.odd.length < MAX_ODD && <button type="button" className="dg-ghost" onClick={() => setD({ ...d, odd: [...d.odd, { w: ['', '', '', ''], o: 3 }] })}>{t('cr_oddadd')}</button>}
        <h2 className="dg-h2">{t('cr_sents')}</h2>
        <textarea dir="ltr" lang="de" rows={3} placeholder="Ich heiße Ben." value={d.sents} maxLength={600} onChange={e => setD({ ...d, sents: e.target.value })} />
        <button type="button" className="dg-cta" disabled={!ok} onClick={() => { onSave(cl); onPlay(cl); }}>▶ {t('cr_play')}</button>
        {!ok && <p className="dg-hint">{t('cr_need')}</p>}
        <div className="dg-btns2">
            <button type="button" className="dg-ghost" onClick={() => { onSave(cl); setMsg(t('cr_saved')); }}>{t('cr_save')}</button>
            <button type="button" className="dg-ghost" onClick={() => { setCode(encode(cl)); setMsg(''); }}>{t('cr_make')}</button>
            <button type="button" className="dg-ghost" onClick={() => { const c = decode(code); if (c) { setD({ words: c.words.length ? c.words : EMPTY.words, odd: c.odd, sents: c.sents }); setMsg(t('cr_saved').replace(/.*/, '✓')); } else setMsg(t('cr_bad')); }}>{t('cr_load')}</button>
        </div>
        <textarea dir="ltr" rows={3} aria-label={t('cr_code')} placeholder={t('cr_code')} value={code} onChange={e => setCode(e.target.value)} />
        {msg && <p className="dg-hint" role="status">{msg}</p>}
        <button type="button" className="dg-link" onClick={onBack}>{t('cr_back')}</button>
    </main>;
}
