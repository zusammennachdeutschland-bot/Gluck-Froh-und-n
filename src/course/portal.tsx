import { useState } from 'react';
import { VIDEOS, GAMES } from './portal-data';
type Lang = 'en' | 'ar' | 'de';
const GR = ['1', '2', '3', '4', '5', '6'];
const T = {
    back: { en: 'Back', ar: 'رجوع', de: 'Zurück' },
    vt: { en: 'Channel videos', ar: 'فيديوهات القناة', de: 'Videos vom Kanal' },
    gt: { en: 'Learning games', ar: 'ألعاب تعليمية', de: 'Lernspiele' },
    gr: { en: 'Grade', ar: 'الصف', de: 'Klasse' },
    none: { en: 'Nothing here yet.', ar: 'لسه مفيش حاجة هنا.', de: 'Noch nichts hier.' },
    w: { en: 'Words', ar: 'كلمات', de: 'Wörter' }, h: { en: 'Listening', ar: 'استماع', de: 'Hören' },
    g: { en: 'Game', ar: 'لعبة', de: 'Spiel' },
    tapVideo: { en: 'Tap a video to watch it here.', ar: 'دوس على فيديو عشان تشوفه هنا.', de: 'Tippe auf ein Video, um es hier zu sehen.' },
    tapGame: { en: 'Tap a game to play it here.', ar: 'دوس على لعبة عشان تلعبها هنا.', de: 'Tippe auf ein Spiel, um es hier zu spielen.' },
};
function Tabs({ g, setG, lang }: { g: string; setG: (g: string) => void; lang: Lang }) {
    return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '12px 0' }}>{GR.map(x => <button key={x} type="button" onClick={() => setG(x)} style={{ padding: '10px 16px', borderRadius: 12, fontWeight: 800, border: '2px solid #111', background: g === x ? '#ffce00' : '#fff', color: '#111' }}>{T.gr[lang]} {x}</button>)}</div>;
}
// Videos are EMBEDDED (privacy-enhanced YouTube, no cookies) — the child
// never leaves the portal. The frame-src CSP entry for
// youtube-nocookie.com is added by the portal deployment config.
export function VideosPage({ lang, onBack }: { lang: Lang; onBack: () => void }) {
    const [g, setG] = useState('1');
    const [active, setActive] = useState<string | null>(null);
    const list = VIDEOS[g] || [];
    const cur = active ? list.find(([id]) => id === active) : undefined;
    return <main className="dg-main dg-set" id="dg-videos">
        <button type="button" className="dg-link" onClick={onBack}>{lang === 'ar' ? '→ ' : '← '}{T.back[lang]}</button>
        <h1 className="dg-h1">{T.vt[lang]}</h1>
        <Tabs g={g} setG={x => { setG(x); setActive(null); }} lang={lang} />
        {list.length === 0 && <p>{T.none[lang]}</p>}
        {cur && <div style={{ margin: '4px 0 12px' }}>
            <div style={{ position: 'relative', paddingBottom: '56.25%', height: 0, overflow: 'hidden', borderRadius: 12 }}>
                <iframe src={'https://www.youtube-nocookie.com/embed/' + cur[0]} title={cur[1]} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 0 }} />
            </div>
            <p style={{ fontWeight: 800, margin: '8px 0 0' }}>{cur[1]}</p>
        </div>}
        {!cur && list.length > 0 && <p>{T.tapVideo[lang]}</p>}
        <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 12 }}>{list.map(([id, t]) => <li key={id}>
            <button type="button" onClick={() => setActive(id)} style={{ display: 'flex', gap: 12, alignItems: 'center', color: 'inherit', background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'start', width: '100%' }}>
                <img src={'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg'} alt="" loading="lazy" width={128} height={72} style={{ borderRadius: 8, background: '#111', flex: 'none' }} />
                <b style={{ fontSize: 16 }}>{t}</b></button></li>)}</ul>
    </main>;
}
// Games are EMBEDDED (LearningApps watch view) — the child never leaves
// the portal. The frame-src CSP entry for learningapps.org is added by
// the portal deployment config.
export function GamesPage({ lang, onBack }: { lang: Lang; onBack: () => void }) {
    const [g, setG] = useState('1');
    const [active, setActive] = useState<{ id: string; label: string } | null>(null);
    const list = GAMES[g] || [];
    return <main className="dg-main dg-set" id="dg-games">
        <button type="button" className="dg-link" onClick={onBack}>{lang === 'ar' ? '→ ' : '← '}{T.back[lang]}</button>
        <h1 className="dg-h1">{T.gt[lang]}</h1>
        <Tabs g={g} setG={x => { setG(x); setActive(null); }} lang={lang} />
        {list.length === 0 && <p>{T.none[lang]}</p>}
        {active && <div style={{ margin: '4px 0 12px' }}>
            <div style={{ position: 'relative', paddingBottom: '75%', height: 0, overflow: 'hidden', borderRadius: 12 }}>
                <iframe src={'https://learningapps.org/watch?v=' + active.id} title={active.label} allowFullScreen style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', border: 0 }} />
            </div>
            <p style={{ fontWeight: 800, margin: '8px 0 0' }}>{active.label}</p>
        </div>}
        {!active && list.length > 0 && <p>{T.tapGame[lang]}</p>}
        {list.map(x => <section key={x.t} style={{ margin: '14px 0' }}>
            <h2 style={{ fontSize: 18, margin: '0 0 8px' }}>{x.t}</h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{x.g.map(([k, id], i) => { const label = k === 'كلمات' ? T.w[lang] : k === 'استماع' ? T.h[lang] : T.g[lang] + ' ' + (i + 1); return <button key={id} type="button" onClick={() => setActive({ id, label: x.t + ' · ' + label })} style={{ padding: '10px 14px', borderRadius: 12, border: '2px solid #111', background: active?.id === id ? '#ffce00' : '#fff', color: '#111', fontWeight: 700, cursor: 'pointer' }}>🎮 {label}</button>; })}</div>
        </section>)}
    </main>;
}
