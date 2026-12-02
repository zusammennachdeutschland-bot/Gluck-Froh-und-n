import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocalState } from './shim';
import { EM } from './emo';
import { UI_DE, NS_DE, DE_MISC } from './de';
import { DE_TEXT } from './de-text';
import logo from './logo.png';
import { VideosPage, GamesPage } from './portal';
import scene from './img/scene-meet.jpg';
import morning from './img/t-morning.jpg';
import dayImg from './img/t-day.jpg';
import evening from './img/t-evening.jpg';
import cRot from './img/t-col-rot.jpg';
import cBlau from './img/t-col-blau.jpg';
import cGruen from './img/t-col-gruen.jpg';
import cGelb from './img/t-col-gelb.jpg';
import cSchwarz from './img/t-col-schwarz.jpg';
import cWeiss from './img/t-col-weiss.jpg';
import sceneFamily from './img/scene-family.png';
import sceneFood from './img/scene-food.png';
import fBrot from './img/t-food-brot.png';
import fMilch from './img/t-food-milch.png';
import fWasser from './img/t-food-wasser.png';
import fApfel from './img/t-food-apfel.png';
import fTee from './img/t-food-tee.png';
import fSaft from './img/t-food-saft.png';
import AUDIO from './audio';
import { GCARDS, type GCard } from './gcards';
import { LETTERS, UMLAUTS, SOUNDS, LTEXT } from './letters-data';
import { Creator, Custom, EMPTY, buildPlan, norm, normSent } from './creator';
import { PSet, SETS, SETTEXT } from './sets';
import { PLACE } from './placement';
import { VerbList, Lessons as VerbGrammar } from './verbs/VerbList';
import { AUDIO_BY_TEXT, Ex, LESSONS, LINES, LS, Lang, WORDS } from './data';
import { capLevel, capPlacementLevel, openLevels, openVerbLevels, readEr4Host, resolveDeepLessonId, validHostLang, type ER4Host, type ER4Theme } from './hostGate';

const IMGS: Record<string, string> = { morning, day: dayImg, evening, rot: cRot, blau: cBlau, gruen: cGruen, gelb: cGelb, schwarz: cSchwarz, weiss: cWeiss, brot: fBrot, milch: fMilch, wasser: fWasser, apfel: fApfel, tee: fTee, saft: fSaft };
const SCENES: Record<string, string> = { meet: scene, family: sceneFamily, food: sceneFood };
type Save = { lang: Lang; xp: number; best: number; bests?: Record<string, number>; last?: string; lvl?: string };
const INITIAL: Save = { lang: 'en', xp: 0, best: 0, bests: {} };

const UI: Record<string, { en: string; ar: string }> = {
    unit: { en: 'A1 · Lesson 1', ar: 'A1 · الدرس ١' },
    title: { en: 'Hallo! Meet Anna and Ben', ar: 'Hallo! قابل آنا وبن' },
    sub: { en: 'Greet people, say your name, ask "How are you?" and say goodbye.', ar: 'سلّم على الناس، قول اسمك، اسأل "كيف حالك؟" وودّع.' },
    start: { en: 'Start lesson', ar: 'ابدأ الدرس' },
    s1: { en: 'Watch the dialogue', ar: 'شاهد الحوار' },
    s2: { en: 'Learn 10 phrases', ar: 'اتعلم ١٠ عبارات' },
    s3: { en: 'Play 10 challenges', ar: 'العب ١٠ تحديات' },
    next2: { en: 'Next: the phrases', ar: 'التالي: العبارات' },
    next3: { en: 'Start playing', ar: 'ابدأ اللعب' },
    playAll: { en: 'Play whole dialogue', ar: 'شغّل الحوار كله' },
    stop: { en: 'Stop', ar: 'إيقاف' },
    tapLine: { en: 'Tap a line to hear it. Tap the eye to show or hide the translation.', ar: 'اضغط على أي سطر لتسمعه. العين تظهر أو تخفي الترجمة.' },
    tapLineB: { en: 'Tap a line to hear it.', ar: 'اضغط على أي سطر لتسمعه.' },
    cont: { en: 'Continue', ar: 'كمّل' },
    check: { en: 'Check', ar: 'تأكد' },
    right: { en: 'Richtig!', ar: 'Richtig! صح' },
    wrong: { en: 'Not quite. Correct:', ar: 'مش دقيق. الصح:' },
    listenQ: { en: 'Listen. What do you hear?', ar: 'اسمع. إيه اللي سمعته؟' },
    foodQ: { en: 'What is this?', ar: 'ده إيه؟' },
    colorQ: { en: 'Which color is the ball?', ar: 'الكورة دي لونها إيه؟' },
    imgQ: { en: 'Which greeting fits the picture?', ar: 'أنهي تحية تناسب الصورة؟' },
    replyQ: { en: 'Anna says this. What does Ben answer?', ar: 'آنا بتقول كده. بن هيرد بإيه؟' },
    buildQ: { en: 'Build the sentence in German', ar: 'ركّب الجملة بالألماني' },
    matchQ: { en: 'Match the pairs. Be fast!', ar: 'وصّل الأزواج. بسرعة!' },
    chatQ: { en: 'You are Ben. Reply to Anna!', ar: 'أنت بن. رد على آنا!' },
    time: { en: 'Time', ar: 'الوقت' },
    won: { en: 'Lesson complete!', ar: 'خلصت الدرس!' },
    lost: { en: 'Out of hearts. Try again, you can do it.', ar: 'القلوب خلصت. جرّب تاني، تقدر.' },
    again: { en: 'Play again', ar: 'العب تاني' },
    review: { en: 'Review: what to remember', ar: 'مراجعة: اللي تفتكره' },
    missHeard: { en: 'You heard', ar: 'اللي سمعته' },
    missPic: { en: 'Picture', ar: 'الصورة' },
    missPairs: { en: 'Pairs', ar: 'الأزواج' },
    perfect: { en: 'No mistakes. Perfect!', ar: 'من غير أخطاء. ممتاز!' },
    soon: { en: 'More lessons are coming soon', ar: 'دروس تانية جاية قريب' },
    menuT: { en: 'Choose a lesson', ar: 'اختار درس' },
    menuS: { en: 'Short lessons: listen, build, match and chat. Go at your own pace.', ar: 'دروس قصيرة: اسمع، ركّب، وصّل وادردش. امشي على راحتك.' },
    nextLesson: { en: 'Next lesson', ar: 'الدرس اللي بعده' },
    allLessons: { en: 'All lessons', ar: 'كل الدروس' },
    back: { en: 'Back to lessons', ar: 'رجوع للدروس' },
    xp: { en: 'XP', ar: 'نقاط' },
    close: { en: 'Close', ar: 'إغلاق' },
    mistakes: { en: 'mistakes', ar: 'أخطاء' },
    miss_tf: { en: 'True or false', ar: 'صح ولا غلط' },
    miss_missing: { en: 'Missing letter', ar: 'الحرف الناقص' },
    miss_spell: { en: 'Spelling', ar: 'الكتابة' },
    miss_read: { en: 'Reading answer', ar: 'إجابة القراءة' },
    miss_odd: { en: 'Odd one out', ar: 'الكلمة المختلفة' },
    miss_write: { en: 'Your sentence', ar: 'جملتك' },
    miss_form: { en: 'Form', ar: 'الاستمارة' },
    cr_writeq: { en: 'Write the sentence in German', ar: 'اكتب الجملة بالألماني' },
    cr_formq: { en: 'Fill in the form from the card', ar: 'املا الاستمارة من البطاقة' },
    cr_cardn: { en: 'Name', ar: 'الاسم' },
    cr_carda: { en: 'Age', ar: 'السن' },
    cr_cardc: { en: 'City', ar: 'المدينة' },
    cr_cardl: { en: 'Country', ar: 'البلد' },
    cr_writeh: { en: 'Capital letters and the full stop do not matter. ä = ae is fine.', ar: 'الحروف الكبيرة والنقطة مش مهمة. ä = ae مقبولة.' },
    miss_message: { en: 'Model message', ar: 'الرسالة النموذجية' },
    cr_msgq: { en: 'Write a short message in German', ar: 'اكتب رسالة قصيرة بالألماني' },
    cr_msgh: { en: 'Write 2 or 3 short sentences. Cover every point.', ar: 'اكتب ٢ أو ٣ جمل قصيرة. غطّي كل نقطة.' },
    cr_msgn: { en: 'The app only looks for key words. It cannot judge your grammar. Compare your text with the model message.', ar: 'التطبيق بيدوّر على كلمات أساسية بس. مش بيقيّم القواعد. قارن رسالتك بالرسالة النموذجية.' },
    cr_msgf: { en: 'Found', ar: 'موجود' },
    cr_msgm: { en: 'Not found', ar: 'مش موجود' },
    cr_msgs: { en: 'Too short. Write a bit more.', ar: 'قصيرة قوي. اكتب أكتر شوية.' },
    cr_msgp: { en: 'Model message', ar: 'الرسالة النموذجية' },
    cr_gapq: { en: 'Choose the right word for the gap', ar: 'اختار الكلمة الصح للفراغ' },
    miss_gap: { en: 'Grammar', ar: 'القواعد' },
    cr_tip: { en: 'Grammar tip', ar: 'نصيحة قواعد' },
    cr_tipgo: { en: 'Got it, start the challenges', ar: 'تمام، ابدأ التحديات' },
    miss_sent: { en: 'Sentence', ar: 'الجملة' },
    cr_menu: { en: 'Game creator', ar: 'صانع الألعاب' },
    cr_menuS: { en: 'Make your own game from your words', ar: 'اعمل لعبتك من كلماتك' },
    cr_title: { en: 'Game creator', ar: 'صانع الألعاب' },
    cr_sub: { en: 'Add your words. The game asks: hear and pick, true or false, missing letter, write the whole word.', ar: 'ضيف كلماتك. اللعبة بتسأل: اسمع واختار، صح ولا غلط، الحرف الناقص، واكتب الكلمة كاملة.' },
    cr_words: { en: 'Words (at least 2)', ar: 'الكلمات (٢ على الأقل)' },
    cr_de: { en: 'German word', ar: 'الكلمة بالألماني' },
    cr_mean: { en: 'Meaning', ar: 'المعنى' },
    cr_add: { en: '+ Add word', ar: '+ ضيف كلمة' },
    cr_odd: { en: 'Was passt hier nicht? Tap the odd one out', ar: 'Was passt hier nicht؟ اختار الكلمة المختلفة' },
    cr_oddadd: { en: '+ Add question', ar: '+ ضيف سؤال' },
    cr_sents: { en: 'Arrange the sentence: one correct sentence per line', ar: 'رتّب الجملة: جملة صحيحة في كل سطر' },
    cr_play: { en: 'Play my game', ar: 'العب لعبتي' },
    cr_save: { en: 'Save', ar: 'احفظ' },
    cr_saved: { en: 'Saved on this device', ar: 'اتحفظ على الجهاز ده' },
    cr_code: { en: 'Share code', ar: 'كود المشاركة' },
    cr_make: { en: 'Make code', ar: 'اعمل كود' },
    cr_load: { en: 'Load code', ar: 'حمّل الكود' },
    cr_bad: { en: 'This code is not valid', ar: 'الكود ده مش صحيح' },
    cr_need: { en: 'Add at least 2 words, or an odd-one-out question, or a sentence.', ar: 'ضيف كلمتين على الأقل، أو سؤال الكلمة المختلفة، أو جملة.' },
    cr_voice: { en: 'Your words are read aloud by the phone\'s German voice.', ar: 'كلماتك بيقراها صوت الموبايل الألماني.' },
    cr_tfq: { en: 'True or false?', ar: 'صح ولا غلط؟' },
    cr_true: { en: 'True', ar: 'صح' },
    cr_false: { en: 'False', ar: 'غلط' },
    cr_missq: { en: 'Type the missing letter', ar: 'اكتب الحرف الناقص' },
    cr_spellq: { en: 'Write the whole word', ar: 'اكتب الكلمة كاملة' },
    cr_oddq: { en: 'Was passt hier nicht?', ar: 'Was passt hier nicht؟ (إيه المختلف؟)' },
    cr_sentq: { en: 'Put the words in order', ar: 'رتّب الكلمات' },
    cr_hint: { en: 'Also accepted:|ä=ae  ö=oe  ü=ue  ß=ss', ar: 'مقبول كمان:|ä=ae  ö=oe  ü=ue  ß=ss' },
    cr_back: { en: 'Back', ar: 'رجوع' },
    cr_del: { en: 'Delete', ar: 'احذف' },
    cr_send: { en: 'Send my result to my teacher (WhatsApp)', ar: 'ابعت نتيجتي للمدرس (واتساب)' },
    cr_name: { en: 'Your name', ar: 'اسمك' },
    cr_round: { en: 'Round', ar: 'مرحلة' },
    retry: { en: 'Retry round', ar: 'جولة إعادة' },
};

export const PREF = { speed: 1, sound: true, help: 'en' as 'en' | 'ar', voice: 'm' as 'm' | 'f' | 'p' };
// Voice clips (male m, female f, dialogue d) are optional extra files. Any line without one plays the older clip.
const VKEYS: Record<string, Set<string>> = { m: new Set(), f: new Set(), d: new Set() };
let VOFF: Record<string, number[]> = {};
const voicesReady = fetch('/voices.json').then(r => (r.ok ? r.json() : null)).then((j: (Record<string, string[]> & { off?: Record<string, number[]> }) | null) => { if (j) { for (const k of ['m', 'f', 'd']) VKEYS[k] = new Set(j[k] || []); VOFF = j.off || {}; } }).catch(() => { /* ignore */ });
const srcFor = (key: string) => clipUrl((PREF.voice !== 'p' ? (VKEYS.d.has(key) ? 'https://dme-course.pages.dev/audio/d/' + key + '.mp3' : VKEYS[PREF.voice].has(key) ? 'https://dme-course.pages.dev/audio/' + PREF.voice + '/' + key + '.mp3' : '') : '') || AUDIO[key]);
let current: HTMLAudioElement | null = null;
let el: HTMLAudioElement | null = null;
let audioTicket = 0; let audioBlob = '';
const note = (m: string) => { try { document.body.dataset.audio = m; document.dispatchEvent(new CustomEvent('dg-audio', { detail: m })); } catch { /* ignore */ } };
const textOf = (key: string) => { const hit = Object.entries(AUDIO_BY_TEXT).find(([, k]) => k === key); return hit ? hit[0] : ''; };
function stopAudio() { audioTicket++; try { el?.pause(); } catch { /* ignore */ } try { window.speechSynthesis?.cancel(); } catch { /* ignore */ } }
// Teacher-made words have no recorded clip: they are spoken by the device's own German voice (quality varies by phone).
function speakText(txt: string, onEnd?: () => void, onFail?: () => void) {
    try { el?.pause(); } catch { /* ignore */ }
    try {
        const ss = window.speechSynthesis;
        if (ss && txt) {
            ss.cancel();
            const u = new SpeechSynthesisUtterance(txt); u.lang = 'de-DE'; u.rate = 0.8 * PREF.speed;
            u.onstart = () => document.dispatchEvent(new CustomEvent('dg-audio-ok'));
            u.onend = () => onEnd?.();
            u.onerror = () => { document.dispatchEvent(new CustomEvent('dg-audio-fail')); onFail?.(); };
            ss.speak(u); return;
        }
    } catch { /* fall through */ }
    document.dispatchEvent(new CustomEvent('dg-audio-fail')); onFail?.();
}
// Reuses ONE audio element so a phone that unlocks sound on the first tap keeps it unlocked.
// If the sound cannot start, it never pretends it played: it tries the device voice, then reports the failure.
function play(key: string | undefined, onEnd?: () => void, onFail?: () => void) {
    if (!PREF.sound) { onEnd?.(); return; }
    if (key && key.startsWith('say:')) { speakText(key.slice(4), onEnd, onFail); return; }
    if (!key || !AUDIO[key]) { onEnd?.(); return; }
    let settled = false; let tried = false;
    const fail = (why: string) => {
        if (settled) return; settled = true;
        note('fail:' + key + ':' + why);
        const txt = textOf(key) || SETTEXT[key] || LTEXT[key] || (LINES[key] ? LINES[key].de : WORDS[key] ? WORDS[key].de : '');
        try {
            const ss = window.speechSynthesis;
            if (ss && txt) {
                ss.cancel();
                const u = new SpeechSynthesisUtterance(txt); u.lang = 'de-DE'; u.rate = 0.8 * PREF.speed;
                u.onstart = () => document.dispatchEvent(new CustomEvent('dg-audio-ok'));
                u.onend = () => { note('tts-ended:' + key); onEnd?.(); };
                u.onerror = () => { note('tts-error:' + key); document.dispatchEvent(new CustomEvent('dg-audio-fail')); onFail?.(); };
                note('tts:' + key); ss.speak(u); return;
            }
        } catch { /* fall through */ }
        document.dispatchEvent(new CustomEvent('dg-audio-fail')); onFail?.();
    };
    const ticket = ++audioTicket;
    void (async () => { try {
        const url = await cachedAudioUrl(srcFor(key));
        if (ticket !== audioTicket) { if (url.startsWith('blob:')) URL.revokeObjectURL(url); return; }
        if (audioBlob) URL.revokeObjectURL(audioBlob); audioBlob = url.startsWith('blob:') ? url : '';
        if (!el) el = new Audio();
        const a = el; current = a;
        a.onended = null; a.onerror = null; a.onplaying = null;
        a.pause(); a.defaultPlaybackRate = PREF.speed; a.src = url; a.playbackRate = PREF.speed; a.currentTime = 0;
        a.onended = () => { if (settled) return; settled = true; note('ended:' + key + ':' + a.duration.toFixed(2)); onEnd?.(); };
        a.onerror = () => { if (!tried) { tried = true; void cachedAudioUrl(clipUrl(AUDIO[key])).then(u => { if (ticket !== audioTicket) { if (u.startsWith('blob:')) URL.revokeObjectURL(u); return; } if (audioBlob) URL.revokeObjectURL(audioBlob); audioBlob = u.startsWith('blob:') ? u : ''; a.src = u; a.play().catch(() => fail('fallback')); }); return; } fail('error' + (a.error ? a.error.code : '?')); };
        a.onplaying = () => { note('playing:' + key); document.dispatchEvent(new CustomEvent('dg-audio-ok')); };
        const p = a.play();
        if (p && p.catch) p.catch((e: unknown) => fail('blocked' + ((e as { name?: string })?.name || '')));
    } catch (e) { fail('exception'); } })();
}
const shuffle = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
// German UI: every {en, ar} text without a German version falls back to the English one; real German is added from de.ts.
const trDe = (e: string) => e.replace(/^Check:/, 'Test:').replace(/\bLessons\b/g, 'Lektionen').replace(/\bLesson\b/g, 'Lektion').replace(/ check$/, ' Test')
    .replace(/^Learn (\d+) (words|phrases)$/, (_m, n, w) => n + (w === 'words' ? ' Wörter lernen' : ' Wendungen lernen')).replace(/^Play (\d+) challenges$/, '$1 Aufgaben spielen').replace(/^Play challenges$/, 'Aufgaben spielen');
const fillDe = (o: unknown, key = '', seen = new Set<unknown>()): void => {
    if (!o || typeof o !== 'object' || seen.has(o)) return; seen.add(o);
    const r = o as Record<string, unknown>;
    if (!Array.isArray(o) && typeof r.en === 'string' && typeof r.ar === 'string' && !('de' in r)) {
        // "Write in German: <English sentence>" is a translation task: the German sentence must not be shown, so the task text keeps the help-language sentence.
        if (/^Write in German:/.test(r.en)) Object.defineProperty(r, 'de', { enumerable: false, get: () => 'Schreibe auf Deutsch: ' + (PREF.help === 'ar' ? (r.ar as string).replace(/^[^:]*:\s*/, '') : (r.en as string).replace(/^Write in German:\s*/, '')) });
        else { const d = DE_TEXT[r.en]; r.de = d ? (['title', 'unit'].includes(key) ? trDe(d) : d) : (['unit', 'title', 's2', 's3'].includes(key) ? trDe(r.en) : r.en); }
    }
    for (const [k, v] of Object.entries(r)) fillDe(v, k, seen);
};
fillDe(LESSONS); fillDe(WORDS); fillDe(LINES); fillDe(UI);
for (const [k, v] of Object.entries(UI_DE)) if (UI[k]) (UI[k] as Record<string, string>).de = v;
const gloss = (t: { en: string; ar: string }, l: Lang) => (l === 'ar' || (l === 'de' && PREF.help === 'ar') ? t.ar : t.en);
// Fully German from B1: no translation next to words and lines (build and match tasks keep theirs, they need it as the prompt).
const hideGl = (l: Lang) => l === 'de' && !!LS.cur && LS.cur.unit.en.startsWith('B1');
type Miss = { k: 'heard' | 'build' | 'match' | 'chat' | 'img' | 'reply' | 'tf' | 'missing' | 'spell' | 'odd' | 'sent' | 'read' | 'write' | 'form' | 'gap' | 'message'; line?: string; note?: string; de?: string; img?: string };
const missKey = (m: Miss) => m.k + (m.line || '') + (m.de || '');
const withGloss = (de: string, l: Lang) => { const hit = [...Object.values(WORDS), ...Object.values(LINES)].find(x => x.de.replace(/[!.]/g, '') === de.replace(/[!.]/g, '')); return hit ? de + ' (' + gloss(hit, l) + ')' : de; };

function Speaker({ k, label = 'Listen', big }: { k?: string; label?: string; big?: boolean }) {
    return <button type="button" data-k={k} className={'dg-spk' + (big ? ' is-big' : '')} aria-label={label} onClick={() => play(k)}>{<EM s="🔊" />}</button>;
}

function AudioBanner({ lang }: { lang: Lang }) {
    const [bad, setBad] = useState(false);
    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const f = () => { setBad(true); if (timer) clearTimeout(timer); timer = setTimeout(() => setBad(false), 8000); };
        const g = () => { if (timer) clearTimeout(timer); setBad(false); };
        document.addEventListener('dg-audio-fail', f); document.addEventListener('dg-audio-ok', g);
        return () => { if (timer) clearTimeout(timer); document.removeEventListener('dg-audio-fail', f); document.removeEventListener('dg-audio-ok', g); };
    }, []);
    if (!bad) return null;
    return <p className="dg-audiobad" role="alert">{lang === 'de' ? DE_MISC.audioBad : lang === 'ar' ? 'الصوت ماشتغلش على الجهاز ده. اتأكد إن صوت الوسائط مفتوح والموبايل مش صامت، وبعدين دوس على أي جملة تاني.' : "Sound didn't start on this device. Check that media volume is up and the phone isn't on silent, then tap a line again."}</p>;
}

type Prefs = { theme: 'light' | 'dark' | 'auto'; accent: 'classic' | 'ocean' | 'forest' | 'plum'; fs: 's' | 'm' | 'l' | 'xl'; ff: 'system' | 'serif' | 'rounded' | 'roomy'; speed: number; sound: boolean; help: 'en' | 'ar'; voice: 'm' | 'f' | 'p'; level: 'all' | 'A1' | 'A2' | 'B1' | 'B2' };
const PREFS0: Prefs = { theme: 'light', accent: 'classic', fs: 'm', ff: 'system', speed: 1, sound: true, help: 'en', voice: 'm', level: 'all' };
type Bi = { en: string; ar: string };
const NS: Record<string, Bi> = {
    setsH: { en: 'Practice sets', ar: 'مجموعات تمرين' }, kListen: { en: 'Listening', ar: 'استماع' }, kRead: { en: 'Reading', ar: 'قراءة' }, kWrite: { en: 'Writing', ar: 'كتابة' }, kSpeak: { en: 'Speaking', ar: 'كلام' },
    playN: { en: 'Play', ar: 'شغّل' }, playsLeft: { en: 'plays left', ar: 'مرات متبقية' }, noPlays: { en: 'No plays left. Answer from what you heard.', ar: 'خلصت المرات. جاوب من اللي سمعته.' },
    checkIt: { en: 'Check', ar: 'تحقق' }, scoreT: { en: 'Score', ar: 'النتيجة' }, transcript: { en: 'Transcript', ar: 'النص' }, modelH: { en: 'Model answer', ar: 'إجابة نموذجية' },
    hearModel: { en: 'Hear the model', ar: 'اسمع النموذج' }, saidIt: { en: 'I said it aloud', ar: 'قلتها بصوت عالي' }, nextCard: { en: 'Next card', ar: 'الكارت التالي' }, cardOf: { en: 'Card', ar: 'كارت' },
    noScore: { en: 'Practice only. The app does not hear or score your speaking.', ar: 'تمرين بس. التطبيق مش بيسمع كلامك ولا بيقيّمه.' },
    writeNote: { en: 'Each gap is checked against the listed answers (capitals and extra spaces are ignored). Free writing grammar is not checked.', ar: 'كل فراغ بيتقارن بالإجابات المحددة (الحروف الكبيرة والمسافات الزيادة مش مهمة). قواعد الكتابة الحرة مش بتتصحح.' },
    setDone: { en: 'Set finished', ar: 'خلصت المجموعة' }, setAgain: { en: 'Try again', ar: 'جرب تاني' }, setBack: { en: 'Back to the list', ar: 'ارجع للقائمة' },
    pending: { en: 'No sets here yet.', ar: 'مفيش مجموعات هنا لسه.' }, showTr: { en: 'Translation', ar: 'الترجمة' }, answerAll: { en: 'Answer every question first.', ar: 'جاوب على كل الأسئلة الأول.' },
    menu: { en: 'Menu', ar: 'القائمة' }, close: { en: 'Close', ar: 'اقفل' },
    levels: { en: 'Levels', ar: 'المستويات' }, all: { en: 'All levels', ar: 'كل المستويات' },
    a1: { en: 'A1', ar: 'A1' }, a2: { en: 'A2', ar: 'A2' }, b1: { en: 'B1', ar: 'B1' }, b2: { en: 'B2', ar: 'B2' },
    lessons: { en: 'lessons', ar: 'درس' }, checks: { en: 'checks and reviews', ar: 'اختبار ومراجعة' },
    settings: { en: 'Settings', ar: 'الإعدادات' }, back: { en: 'Back to lessons', ar: 'ارجع للدروس' },
    appearance: { en: 'Appearance', ar: 'الشكل' }, theme: { en: 'Mode', ar: 'الوضع' },
    light: { en: 'Light', ar: 'فاتح' }, dark: { en: 'Dark', ar: 'داكن' }, auto: { en: 'Match phone', ar: 'زي الموبايل' },
    accent: { en: 'Colour theme', ar: 'لون التطبيق' }, classic: { en: 'Classic', ar: 'كلاسيك' }, ocean: { en: 'Ocean', ar: 'محيط' }, forest: { en: 'Forest', ar: 'غابة' }, plum: { en: 'Plum', ar: 'برقوقي' },
    fs: { en: 'Text size', ar: 'حجم الخط' }, fsS: { en: 'Small', ar: 'صغير' }, fsM: { en: 'Normal', ar: 'عادي' }, fsL: { en: 'Large', ar: 'كبير' }, fsXL: { en: 'Extra large', ar: 'كبير جدا' },
    ff: { en: 'Text style', ar: 'شكل الخط' }, system: { en: 'Default', ar: 'عادي' }, serif: { en: 'Serif', ar: 'بخطوط' }, rounded: { en: 'Rounded', ar: 'مدوّر' }, roomy: { en: 'Roomy', ar: 'مريح' },
    ffNote: { en: 'Uses fonts already on your phone, so it works offline.', ar: 'بيستخدم خطوط موجودة على موبايلك، فبيشتغل أوفلاين.' },
    voice: { en: 'Voice', ar: 'الصوت (رجل / ست)' }, vM: { en: 'Male', ar: 'رجل' }, vF: { en: 'Female', ar: 'ست' }, vP: { en: 'Old voice', ar: 'الصوت القديم' },
    pron: { en: 'Pronunciation', ar: 'النطق' }, sound: { en: 'Sound', ar: 'الصوت' }, on: { en: 'On', ar: 'شغّال' }, off: { en: 'Off', ar: 'مقفول' },
    speed: { en: 'Voice speed', ar: 'سرعة الصوت' }, slow: { en: 'Slow', ar: 'بطيء' }, norm: { en: 'Normal', ar: 'عادي' }, fast: { en: 'Fast', ar: 'سريع' },
    try: { en: 'Hear a sample', ar: 'اسمع مثال' },
    voiceNote: { en: 'There is one recorded German voice (computer-made, not a native speaker). Speed applies to it. Teacher-made words use your phone\'s own German voice.', ar: 'فيه صوت ألماني واحد مسجّل (متولّد بالكمبيوتر مش متحدث أصلي). السرعة بتتطبق عليه. الكلمات اللي المدرس بيضيفها بتتنطق بصوت الألماني اللي في موبايلك.' },
    help: { en: 'Help language', ar: 'لغة المساعدة' }, helpNote: { en: 'Translations next to new words (A1, A2) and in exercises.', ar: 'الترجمة جنب الكلمات الجديدة (A1، A2) وفي التمارين.' },
    draftNote: { en: 'The German text and the voice are machine-made drafts. A native speaker has not reviewed them yet.', ar: 'النص الألماني والصوت متعملين بالآلة كمسودة. مفيش متحدث أصلي راجعهم لسه.' },
    app: { en: 'App', ar: 'التطبيق' },
    progress: { en: 'Your progress stays on this phone and is not touched by these settings.', ar: 'تقدمك محفوظ على الموبايل ده والإعدادات دي مابتمسهوش.' },
};
for (const [k, v] of Object.entries(NS_DE)) if (NS[k]) (NS[k] as unknown as Record<string, string>).de = v;
const ns = (k: string, l: Lang) => NS[k][l];
const levelOf = (l: { unit: Bi }) => l.unit.en.split(' ')[0];
const LEVELS = ['A1', 'A2', 'B1', 'B2'];
// A student's level: the one they chose; older students with progress get the highest level they have completed something in.
const lvlOf = (sv: Save): string | null => {
    if (sv.lvl && LEVELS.includes(sv.lvl)) return sv.lvl;
    let hi = -1;
    for (const l of LESSONS) { if (((sv.bests || {})[l.id] || 0) > 0) hi = Math.max(hi, LEVELS.indexOf(levelOf(l))); }
    return hi >= 0 ? LEVELS[hi] : null;
};
// All lessons of the student's level are open (no sequential lock).
const unlockedIds = (_sv: Save, lv: string): Set<string> => new Set(LESSONS.filter(l => levelOf(l) === lv).map(l => l.id));

function Seg<T extends string | number | boolean>({ value, opts, onPick, label }: { value: T; opts: [T, string][]; onPick: (v: T) => void; label: string }) {
    return <div className="dg-seg" role="radiogroup" aria-label={label}>{opts.map(([v, txt]) => <button key={String(v)} type="button" role="radio" aria-checked={v === value} className={v === value ? 'is-on' : ''} onClick={() => onPick(v)}>{txt}</button>)}</div>;
}

// ---------- Letters and sounds ----------
type Tr3 = { en: string; ar: string; de: string };
const X: Record<string, Tr3> = {
    pAll: { en: 'Play all letters', ar: 'شغّل كل الحروف', de: 'Alle Buchstaben abspielen' }, sAll: { en: 'Stop', ar: 'وقّف', de: 'Stopp' },
    pAllN: { en: 'One track, A to Z, then Ä Ö Ü ß. Each letter lights up when you hear it. Letter sounds only, no example words.', ar: 'ملف صوت واحد: من A لـ Z وبعدين Ä Ö Ü ß. كل حرف بيظهر كبير وقت ما تسمعه. أصوات الحروف بس، من غير كلمات.', de: 'Eine Aufnahme, A bis Z, dann Ä Ö Ü ß. Jeder Buchstabe leuchtet, wenn du ihn hörst. Nur Buchstabennamen, keine Beispielwörter.' },
    lt: { en: 'Letters and sounds', ar: 'الحروف والأصوات', de: 'Buchstaben und Laute' },
    lts: { en: 'A–Z · ä ö ü ß · sounds', ar: 'A–Z · ä ö ü ß · أصوات', de: 'A–Z · ä ö ü ß · Laute' },
    ltsub: { en: 'Learn the German alphabet, the umlauts and ß, and the sounds that are different from English and Arabic. Tap a button to hear the letter or the word.', ar: 'اتعلّم الأبجدية الألمانية والأوملاوت وß والأصوات المختلفة عن الإنجليزي والعربي. دوس على الزر تسمع الحرف أو الكلمة.', de: 'Lerne das deutsche Alphabet, die Umlaute, ß und die Laute, die anders sind. Tippe auf einen Knopf: Buchstabe oder Wort.' },
    tAbc: { en: 'A–Z', ar: 'A–Z', de: 'A–Z' }, tUm: { en: 'ä ö ü ß', ar: 'ä ö ü ß', de: 'ä ö ü ß' }, tSnd: { en: 'Sounds', ar: 'أصوات', de: 'Laute' }, tQuiz: { en: 'Quiz', ar: 'اختبار', de: 'Quiz' },
    name: { en: 'Name', ar: 'اسم الحرف', de: 'Name' }, bLtr: { en: 'Letter', ar: 'الحرف', de: 'Buchstabe' }, bWord: { en: 'Word', ar: 'الكلمة', de: 'Wort' },
    qH: { en: 'Hear the letter. Which one is it?', ar: 'اسمع الحرف. هو انهي واحد؟', de: 'Hör zu. Welcher Buchstabe ist das?' },
    qStart: { en: 'Start the quiz (10 letters)', ar: 'ابدأ الاختبار (١٠ حروف)', de: 'Quiz starten (10 Buchstaben)' }, qHear: { en: 'Hear again', ar: 'اسمع تاني', de: 'Nochmal hören' },
    qOk: { en: 'Right!', ar: 'صح!', de: 'Richtig!' }, qNo: { en: 'Not quite. It was', ar: 'مش بالظبط. كان', de: 'Nicht ganz. Es war' }, qNext: { en: 'Continue', ar: 'كمّل', de: 'Weiter' },
    qScore: { en: 'Score', ar: 'النتيجة', de: 'Ergebnis' }, qAgain: { en: 'Try again', ar: 'جرب تاني', de: 'Nochmal' },
    qNote: { en: 'Practice only. Nothing is saved.', ar: 'تمرين بس. مفيش حاجة بتتحفظ.', de: 'Nur zum Üben. Nichts wird gespeichert.' },
    here: { en: 'Start here', ar: 'ابدأ من هنا', de: 'Hier starten' }, stuH: { en: 'Students', ar: 'الطلاب', de: 'Lernende' },
    stuT: { en: 'Students', ar: 'الطلاب', de: 'Lernende' },
    stuSub: { en: 'Each student has their own progress on this phone. Names are kept on this phone only.', ar: 'كل طالب ليه تقدمه الخاص على الموبايل ده. الأسماء بتتحفظ على الموبايل ده بس.', de: 'Jede Person hat einen eigenen Fortschritt auf diesem Handy. Namen bleiben nur auf diesem Handy.' },
    zero: { en: 'Start from zero (A1)', ar: 'ابدأ من الصفر (A1)', de: 'Bei null anfangen (A1)' }, zeroS: { en: 'New to German? Begin with the first lesson.', ar: 'جديد في الألماني؟ ابدأ بأول درس.', de: 'Neu im Deutschen? Beginne mit der ersten Lektion.' },
    plBtn: { en: 'Find my level (placement test)', ar: 'اعرف مستواي (اختبار تحديد المستوى)', de: 'Mein Niveau finden (Einstufungstest)' }, plBtnS: { en: '30 questions per level, A1 to B2, with listening. It stops when a level is too hard. An estimate only.', ar: '٣٠ سؤال لكل مستوى من A1 لـ B2، فيها استماع. بيقف لما المستوى يبقى صعب. تقدير بس.', de: '30 Fragen pro Niveau, A1 bis B2, mit Hören. Der Test endet, wenn ein Niveau zu schwer ist. Nur eine Schätzung.' },
    lvlOwn: { en: 'Or choose a level yourself', ar: 'أو اختار مستوى بنفسك', de: 'Oder wähle selbst ein Niveau' },
    plH: { en: 'Placement test', ar: 'اختبار تحديد المستوى', de: 'Einstufungstest' }, plS: { en: 'Choose one answer for each question. Listening questions have a play button: press it as often as you like. This is an estimate of your level, not an exam.', ar: 'اختار إجابة واحدة لكل سؤال. أسئلة الاستماع فيها زرار تشغيل: دوس عليه قد ما تحب. ده تقدير لمستواك مش امتحان.', de: 'Wähle für jede Frage eine Antwort. Bei den Hörfragen kannst du den Knopf so oft drücken, wie du willst. Das ist eine Schätzung deines Niveaus, keine Prüfung.' },
    plGo: { en: 'See my level', ar: 'شوف مستواي', de: 'Mein Niveau zeigen' }, plBack: { en: 'Back', ar: 'رجوع', de: 'Zurück' }, answerAll2: { en: 'Answer every question first.', ar: 'جاوب على كل الأسئلة الأول.', de: 'Beantworte zuerst alle Fragen.' },
    plR: { en: 'Estimated level', ar: 'المستوى المقدّر', de: 'Geschätztes Niveau' }, plStart: { en: 'Start at', ar: 'ابدأ من', de: 'Starten bei' },
    plEst: { en: 'This is only an estimate. A level counts when you answer at least 21 of its 30 questions correctly, and the test stops at the first level that is too hard. Starting at a higher level skips the earlier lessons. You can change your level any time in the menu.', ar: 'ده تقدير بس. المستوى بيتحسب لما تجاوب ٢١ من ٣٠ صح على الأقل، والاختبار بيقف عند أول مستوى صعب. لو بدأت من مستوى أعلى هتتخطى الدروس اللي قبله. تقدر تغيّر مستواك في أي وقت من القائمة.', de: 'Das ist nur eine Schätzung. Ein Niveau zählt, wenn du mindestens 21 von 30 Fragen richtig beantwortest. Der Test endet beim ersten Niveau, das zu schwer ist. Wer höher startet, überspringt die früheren Lektionen. Du kannst dein Niveau jederzeit im Menü ändern.' },
    tL: { en: 'Lessons', ar: 'الدروس', de: 'Lektionen' }, tW: { en: 'Words', ar: 'الكلمات', de: 'Wörter' }, tV: { en: 'Verbs', ar: 'الأفعال', de: 'Verben' }, tG: { en: 'Grammar', ar: 'القواعد', de: 'Grammatik' },
    vAll: { en: 'All verbs', ar: 'كل الأفعال', de: 'Alle Verben' }, vAllS: { en: 'Search verbs and conjugations', ar: 'ابحث في الأفعال وتصريفها', de: 'Verben und Konjugationen suchen' },
    vNote: { en: 'Verb forms are machine-generated from checked principal parts and are not yet reviewed by a native teacher. The verb tables are in English and Arabic.', ar: 'صيغ الأفعال متولّدة آليا من أشكال أساسية تم فحصها ولم يراجعها مدرس ألماني بعد. جداول الأفعال بالإنجليزي والعربي.', de: 'Die Verbformen sind maschinell erzeugt (aus geprüften Stammformen) und noch nicht von einer Lehrkraft geprüft. Die Verbtabellen sind auf Englisch und Arabisch.' },
    wN: { en: 'words in this level', ar: 'كلمة في المستوى ده', de: 'Wörter in diesem Niveau' }, wS: { en: 'Search words', ar: 'ابحث في الكلمات', de: 'Wörter suchen' }, wMore: { en: 'Show all', ar: 'اعرض الكل', de: 'Alle zeigen' }, wNone: { en: 'No word found.', ar: 'مفيش كلمة.', de: 'Kein Wort gefunden.' },
    gOver: { en: 'Grammar explanations', ar: 'شرح القواعد', de: 'Grammatik-Erklärungen' }, gTips: { en: 'Tips from the lessons', ar: 'نصايح من الدروس', de: 'Tipps aus den Lektionen' },
    gNote: { en: 'Grammar texts are original, machine-drafted and not yet reviewed by a native teacher.', ar: 'نصوص القواعد أصلية ومكتوبة آليا ولم يراجعها مدرس ألماني بعد.', de: 'Die Grammatiktexte sind eigene, maschinell erstellte Entwürfe und noch nicht von einer Lehrkraft geprüft.' },
    plBlock: { en: 'Part', ar: 'جزء', de: 'Teil' }, plListen: { en: 'Listen and choose the sentence you hear.', ar: 'اسمع واختار الجملة اللي سمعتها.', de: 'Hör zu und wähle den Satz, den du hörst.' },
    myLvl: { en: 'My level', ar: 'مستواي', de: 'Mein Niveau' },
    lockedS: { en: 'Finish the lesson before it first', ar: 'خلّص الدرس اللي قبله الأول', de: 'Schließe zuerst die Lektion davor ab' },
    lvlH: { en: 'Choose your level', ar: 'اختار مستواك', de: 'Wähle dein Niveau' },
    lvlS: { en: 'You will see only this level, and every lesson in it is open. You can change your level later in the menu.', ar: 'هتشوف المستوى ده بس، وكل دروسه مفتوحة. تقدر تغيّر مستواك بعدين من القائمة.', de: 'Du siehst nur dieses Niveau, und alle Lektionen darin sind offen. Das Niveau kannst du später im Menü ändern.' },
    lvlDA1: { en: 'Beginner: start here', ar: 'مبتدئ: ابدأ من هنا', de: 'Anfänger: hier starten' }, lvlDA2: { en: 'Elementary', ar: 'أساسي', de: 'Grundlagen' }, lvlDB1: { en: 'Intermediate', ar: 'متوسط', de: 'Mittelstufe' }, lvlDB2: { en: 'Upper intermediate', ar: 'فوق المتوسط', de: 'Obere Mittelstufe' },
    lvlN: { en: 'Your progress is kept when you change level.', ar: 'تقدمك بيتحفظ لما تغيّر المستوى.', de: 'Dein Fortschritt bleibt erhalten, wenn du das Niveau wechselst.' },
    stu1: { en: 'Student 1', ar: 'طالب ١', de: 'Lernende/r 1' }, migr: { en: 'Your earlier progress is saved under "Student 1". Tap Rename to put a name on it.', ar: 'تقدمك القديم محفوظ تحت "طالب ١". دوس "غيّر الاسم" عشان تحط اسم.', de: 'Dein bisheriger Fortschritt ist unter „Lernende/r 1“ gespeichert. Mit „Umbenennen“ gibst du ihm einen Namen.' },
    active: { en: 'Active', ar: 'الحالي', de: 'Aktiv' }, addH: { en: 'Add a student', ar: 'أضف طالب', de: 'Person hinzufügen' }, ph: { en: 'Name', ar: 'الاسم', de: 'Name' },
    add: { en: 'Add', ar: 'أضف', de: 'Hinzufügen' }, ren: { en: 'Rename', ar: 'غيّر الاسم', de: 'Umbenennen' }, save: { en: 'Save', ar: 'احفظ', de: 'Speichern' }, cancel: { en: 'Cancel', ar: 'إلغاء', de: 'Abbrechen' },
    del: { en: 'Delete', ar: 'امسح', de: 'Löschen' }, yesDel: { en: 'Yes, delete', ar: 'أيوه امسح', de: 'Ja, löschen' },
    delQ: { en: 'Delete this student and all their progress on this phone? This cannot be undone.', ar: 'تمسح الطالب ده وكل تقدمه على الموبايل ده؟ مش هينفع ترجّعه.', de: 'Diese Person und den ganzen Fortschritt auf diesem Handy löschen? Das geht nicht rückgängig.' },
    dup: { en: 'That name is already used.', ar: 'الاسم ده مستخدم.', de: 'Dieser Name ist schon vergeben.' }, empty: { en: 'Type a name first.', ar: 'اكتب الاسم الأول.', de: 'Gib zuerst einen Namen ein.' },
    lim: { en: 'Up to 20 students.', ar: 'لحد ٢٠ طالب.', de: 'Bis zu 20 Lernende.' }, only: { en: 'The last student cannot be deleted.', ar: 'آخر طالب مينفعش يتمسح.', de: 'Die letzte Person kann nicht gelöscht werden.' },
    chks: { en: 'checks', ar: 'اختبار', de: 'Tests' }, sets: { en: 'sets', ar: 'مجموعات', de: 'Sets' }, manage: { en: 'Manage students', ar: 'إدارة الطلاب', de: 'Lernende verwalten' },
    cont: { en: 'Continue where you stopped', ar: 'كمّل من حيث وقفت', de: 'Weitermachen, wo du warst' }, who: { en: 'Student', ar: 'الطالب', de: 'Lernende/r' }, chg: { en: 'change', ar: 'غيّر', de: 'wechseln' },
    pickH: { en: 'Who is learning?', ar: 'مين بيتعلم؟', de: 'Wer lernt?' }, pickS: { en: 'Pick your name to continue with your own progress, or add a new student.', ar: 'اختار اسمك تكمّل بتقدمك، أو أضف طالب جديد.', de: 'Wähle deinen Namen und mach mit deinem Fortschritt weiter, oder füge eine Person hinzu.' },
    pickF: { en: 'Type your name to start. Your progress is saved under your name on this phone.', ar: 'اكتب اسمك عشان تبدأ. تقدمك هيتحفظ باسمك على الموبايل ده.', de: 'Gib deinen Namen ein, um zu starten. Dein Fortschritt wird unter deinem Namen auf diesem Handy gespeichert.' }, nameH: { en: 'Your name', ar: 'اسمك', de: 'Dein Name' },
    send: { en: 'Send my progress to my teacher', ar: 'ابعت تقدمي للمدرس', de: 'Meinen Fortschritt an meinen Lehrer senden' }, sendNote: { en: 'Opens WhatsApp with a message you can read and edit. Nothing is sent until you press send in WhatsApp.', ar: 'بيفتح واتساب برسالة تقدر تقراها وتعدلها. مفيش حاجة بتتبعت غير لما تدوس إرسال في واتساب.', de: 'Öffnet WhatsApp mit einer Nachricht, die du lesen und ändern kannst. Es wird erst gesendet, wenn du in WhatsApp auf Senden tippst.' },
    privacy: { en: 'Progress and names stay in this browser on this phone. Nothing is sent to a server.', ar: 'التقدم والأسماء بتفضل في المتصفح على الموبايل ده. مفيش حاجة بتتبعت لسيرفر.', de: 'Fortschritt und Namen bleiben in diesem Browser auf diesem Handy. Nichts wird an einen Server gesendet.' },
};
const xs = (k: string, l: Lang) => X[k][l];
type LCard = { id: string; big: string; nm?: string; a?: string; word: string; wk: string; tr: { en: string; ar: string }; hint?: { de: string; en: string; ar: string } };
const SND_SHORT: Record<string, { big: string; en: string; ar: string }> = {"Sch1": {"big": "ch", "en": "Soft, tongue forward, like h in \"huge\".", "ar": "ناعمة، اللسان قدّام، بين ه وش."}, "Sch2": {"big": "ch", "en": "From the throat, like خ in خبز.", "ar": "من الحلق، زي خ في خبز."}, "Ssch": {"big": "sch", "en": "Always sh, like ش.", "ar": "دايمًا ش."}, "Ssp": {"big": "sp", "en": "Word start: shp, like شْب.", "ar": "أول الكلمة: شْب."}, "Sst": {"big": "st", "en": "Word start: sht, like شْت.", "ar": "أول الكلمة: شْت."}, "Ss": {"big": "s + vowel", "en": "Soft, like z in \"zoo\", like ز.", "ar": "ناعمة زي ز."}, "Sz": {"big": "z", "en": "Always ts, like تس.", "ar": "دايمًا تس."}, "Sw": {"big": "w", "en": "Like English v, like ڤ.", "ar": "زي ڤ."}, "Sv": {"big": "v", "en": "Mostly f, like ف.", "ar": "غالبًا ف."}, "Sj": {"big": "j", "en": "Like y in \"yes\", like ي.", "ar": "زي ي."}, "Sr": {"big": "r", "en": "From the throat, soft, near غ.", "ar": "من الحلق، ناعمة، قريبة من غ."}, "Squ": {"big": "qu", "en": "Like kv, كڤ.", "ar": "كڤ."}, "Spf": {"big": "pf", "en": "p and f fast together.", "ar": "p وf بسرعة مع بعض."}, "Stsch": {"big": "tsch", "en": "Like ch in \"chat\", تش.", "ar": "زي تش."}, "Sei": {"big": "ei", "en": "Like \"eye\", آي.", "ar": "آي."}, "Sie": {"big": "ie", "en": "Long ee, إي طويلة.", "ar": "إي طويلة."}, "Seu": {"big": "eu / äu", "en": "Like \"oy\" in boy, أُوي.", "ar": "أُوي."}, "Saa": {"big": "aa ee oo", "en": "Doubled vowel: long.", "ar": "حرف مكرر: بيتمد."}, "Sh": {"big": "h after vowel", "en": "Silent h, the vowel is long.", "ar": "h ساكتة والحرف بيتمد."}, "Send": {"big": "b d g at end", "en": "Word end: b=p, d=t, g=k.", "ar": "آخر الكلمة: b=p، d=t، g=k."}};
function LetterRow({ c, lang, noWord }: { c: LCard; lang: Lang; noWord?: boolean }) {
    return <li className="dg-lc">
        <span className="dg-lbig" lang="de" dir="ltr">{SND_SHORT[c.id]?.big || c.big}</span>
        <div className="dg-lm">
            {!noWord && <span><b lang="de" dir="ltr">{c.word}</b> <small>{gloss(c.tr, lang)}</small></span>}
            {c.nm && <small>{xs('name', lang)}: <bdi dir="ltr">{c.nm}</bdi></small>}
            {SND_SHORT[c.id] ? <small className="dg-lh" dir={lang === 'ar' || (lang === 'de' && PREF.help === 'ar') ? 'rtl' : 'ltr'}>{SND_SHORT[c.id][lang === 'ar' || (lang === 'de' && PREF.help === 'ar') ? 'ar' : 'en']}</small> : c.hint && <small className="dg-lh">{lang === 'de' ? c.hint.de : c.hint[lang]}{lang === 'de' && <i className="dg-tr">{c.hint[PREF.help]}</i>}</small>}
            <span className="dg-lbt">
                {c.a && <button type="button" className="dg-pill" data-k={c.a} onClick={() => play(c.a)}><EM s="🔊" /> {xs('bLtr', lang)}</button>}
                {!noWord && <button type="button" className="dg-pill" data-k={c.wk} onClick={() => play(c.wk)}><EM s="🔊" /> {xs('bWord', lang)}</button>}
            </span>
        </div>
    </li>;
}
function LetterQuiz({ lang }: { lang: Lang }) {
    const pool = useMemo(() => [...LETTERS, ...UMLAUTS] as LCard[], []);
    const mk = () => shuffle(pool).slice(0, 10).map(c => ({ c, opts: shuffle([c, ...shuffle(pool.filter(x => x.id !== c.id)).slice(0, 3)]) }));
    const [qs, setQs] = useState(mk);
    const [i, setI] = useState(-1);
    const [pick, setPick] = useState<string | null>(null);
    const [ok, setOk] = useState(0);
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    useEffect(() => () => clearTimeout(timer.current), []);
    const next = () => { clearTimeout(timer.current); setPick(null); const n = i + 1; setI(n); if (n < qs.length) play(qs[n].c.a); };
    const answer = (c: LCard) => { if (pick) return; setPick(c.id); if (c.id === qs[i].c.id) setOk(o => o + 1); timer.current = setTimeout(next, 2500); };
    if (i < 0) return <section className="dg-qz"><p>{xs('qH', lang)}</p><button type="button" className="dg-pill" onClick={next}>{xs('qStart', lang)}</button></section>;
    if (i >= qs.length) return <section className="dg-qz"><h2>{xs('qScore', lang)}: {ok} / {qs.length}</h2><button type="button" className="dg-pill" onClick={() => { setQs(mk()); setI(-1); setOk(0); setPick(null); }}>{xs('qAgain', lang)}</button></section>;
    const q = qs[i];
    return <section className="dg-qz">
        <p className="dg-hint">{i + 1} / {qs.length}</p>
        <h2 className="dg-qt">{xs('qH', lang)}</h2>
        <div className="dg-center"><Speaker k={q.c.a} big label={xs('qHear', lang)} /></div>
        <div className="dg-opts dg-opts2">
            {q.opts.map(o => <button type="button" key={o.id} disabled={!!pick} className={'dg-opt dg-lopt' + (pick && o.id === q.c.id ? ' is-right' : '') + (pick === o.id && o.id !== q.c.id ? ' is-wrong' : '')} onClick={() => answer(o)}><bdi dir="ltr">{o.big}</bdi></button>)}
        </div>
        {pick && <><p className="dg-lfb" role="status">{pick === q.c.id ? xs('qOk', lang) : <>{xs('qNo', lang)} <bdi dir="ltr">{q.c.big}</bdi></>}</p><button type="button" className="dg-pill" onClick={next}>{xs('qNext', lang)}</button></>}
    </section>;
}
const LT_OFF = [0, 1.15, 2.28, 3.6, 4.79, 5.94, 7.02, 8.19, 9.35, 10.51, 11.61, 12.76, 13.95, 15.1, 16.31, 17.47, 18.7, 19.87, 21.02, 22.27, 23.52, 24.63, 25.92, 27.05, 28.28, 29.86, 31.13, 32.28, 33.42, 34.57];
const LT_BIG = ['A','B','C','D','E','F','G','H','I','J','K','L','M','N','O','P','Q','R','S','T','U','V','W','X','Y','Z','Ä','Ö','Ü','ß'];
function LetterShow({ lang }: { lang: Lang }) {
    const [on, setOn] = useState(false);
    const [idx, setIdx] = useState(-1);
    const au = useRef<HTMLAudioElement | null>(null);
    const stop = () => { const a = au.current; if (a) { a.pause(); a.ontimeupdate = null; a.onended = null; } setOn(false); setIdx(-1); };
    useEffect(() => () => { const a = au.current; if (a) { a.pause(); a.ontimeupdate = null; a.onended = null; } }, []);
    const start = () => {
        if (!PREF.sound) return;
        try { stopAudio(); } catch { /* ignore */ }
        const a = au.current || (au.current = new Audio());
        a.pause(); a.src = srcFor('ltr_all'); a.playbackRate = PREF.speed; a.currentTime = 0;
        a.ontimeupdate = () => { let k = 0; const offs = (PREF.voice !== 'p' && VKEYS[PREF.voice].has('ltr_all') && VOFF[PREF.voice]) || LT_OFF; for (let i = 0; i < offs.length; i++) if (a.currentTime >= offs[i]) k = i; setIdx(k); };
        a.onended = () => { a.ontimeupdate = null; setOn(false); setIdx(-1); };
        a.onerror = () => { setOn(false); setIdx(-1); };
        setOn(true); setIdx(0);
        const p = a.play(); if (p && p.catch) p.catch(() => { setOn(false); setIdx(-1); });
    };
    return <section className="dg-lshow" id="dg-lshow">
        <button type="button" className="dg-pill" id="dg-playall" onClick={on ? stop : start}><EM s={on ? '⏹' : '🔊'} /> {on ? xs('sAll', lang) : xs('pAll', lang)}</button>
        {on && idx >= 0 && <div className="dg-lbigshow" id="dg-lbigshow" aria-live="polite" lang="de" dir="ltr">{LT_BIG[idx]}{LT_BIG[idx] !== 'ß' ? LT_BIG[idx].toLowerCase() : ''}</div>}
        <ol className="dg-lstrip" dir="ltr">{LT_BIG.map((c, i) => <li key={c} className={i === idx ? 'is-on' : ''}>{c}</li>)}</ol>
    </section>;
}
function Letters({ lang, onBack }: { lang: Lang; onBack: () => void }) {
    const [tab, setTab] = useState<'abc' | 'um' | 'snd' | 'quiz'>('abc');
    const tabs: ['abc' | 'um' | 'snd' | 'quiz', string][] = [['abc', xs('tAbc', lang)], ['um', xs('tUm', lang)], ['snd', xs('tSnd', lang)], ['quiz', xs('tQuiz', lang)]];
    return <main className="dg-main dg-set" id="dg-letters">
        <button type="button" className="dg-link" onClick={onBack}>{lang === 'ar' ? '→ ' : '← '}{ns('back', lang)}</button>
        <h1 className="dg-h1">{xs('lt', lang)}</h1>
        {(tab === 'abc' || tab === 'um') && <LetterShow lang={lang} />}
        <Seg value={tab} opts={tabs} onPick={setTab} label={xs('lt', lang)} />
        {tab === 'abc' && <ul className="dg-lcl">{(LETTERS as LCard[]).map(c => <LetterRow key={c.id} c={c} lang={lang} noWord />)}</ul>}
        {tab === 'um' && <ul className="dg-lcl">{(UMLAUTS as LCard[]).map(c => <LetterRow key={c.id} c={c} lang={lang} noWord />)}</ul>}
        {tab === 'snd' && <ul className="dg-lcl">{(SOUNDS as LCard[]).map(c => <LetterRow key={c.id} c={c} lang={lang} />)}</ul>}
        {tab === 'quiz' && <LetterQuiz lang={lang} />}
        <p className="dg-hint">{ns('draftNote', lang)}</p>
    </main>;
}

// ---------- Students (profiles). Names and progress live in this browser only. ----------
type Prof = { id: string; name: string };
type Reg = { v: 1; active: string; n: number; list: Prof[] };
const REG0: Reg = { v: 1, active: 'p1', n: 1, list: [{ id: 'p1', name: '' }] };
const keyS = (pid: string) => (pid === 'p1' ? 'dg-lesson1.v1' : 'dg-lesson1.v1.' + pid);
const keyC = (pid: string) => (pid === 'p1' ? 'dg-custom.v1' : 'dg-custom.v1.' + pid);
const IS_CHECK = new Map(LESSONS.map(l => [l.id, !!l.review] as [string, boolean]));
const SET_IDS = new Set(SETS.map(s => s.id));
const countOf = (o: Save | null) => {
    let n = 0, c = 0, s = 0, xp = 0, last = '';
    if (o) { xp = o.xp || 0; last = o.last || ''; for (const [id, v] of Object.entries(o.bests || {})) { if (!(v > 0)) continue; if (SET_IDS.has(id)) s++; else if (IS_CHECK.has(id)) { if (IS_CHECK.get(id)) c++; else n++; } } }
    return { n, c, s, xp, last };
};
const statsOf = (pid: string) => {
    try { return countOf(JSON.parse(localStorage.getItem(keyS(pid)) || 'null') as Save | null); } catch { return countOf(null); }
};
// Host-facing shape: the same numbers, named for ER4's student record.
const hostStats = (o: Save | null) => { const t = countOf(o); return { lessons: t.n, checks: t.c, sets: t.s, xp: t.xp, last: t.last }; };
const profName = (p: Prof, l: Lang) => p.name || xs('stu1', l);
const waLink = (p: Prof) => { const t = statsOf(p.id); const msg = ['Hallo Herr Abdul-rahman, this is my progress.', 'Name: ' + (p.name || 'Student 1'), 'Lessons done: ' + t.n, 'Checks done: ' + t.c, 'Practice sets done: ' + t.s, 'XP: ' + t.xp].join('\n'); return 'https://wa.me/?text=' + encodeURIComponent(msg); };
const statLine = (pid: string, l: Lang) => { const t = statsOf(pid); return t.n + ' ' + ns('lessons', l) + ' · ' + t.c + ' ' + xs('chks', l) + ' · ' + t.s + ' ' + xs('sets', l) + ' · ' + t.xp + ' XP'; };
type ProfApi = { list: Prof[]; active: string; switchTo: (id: string) => void; add: (name: string, lang: Lang) => void; rename: (id: string, name: string) => void; del: (id: string) => void };
function Students({ lang, api, onBack }: { lang: Lang; api: ProfApi; onBack: () => void }) {
    const [name, setName] = useState('');
    const [err, setErr] = useState('');
    const [edit, setEdit] = useState<string | null>(null);
    const [en, setEn] = useState('');
    const [confirm, setConfirm] = useState<string | null>(null);
    const norm1 = (s: string) => s.trim().replace(/\s+/g, ' ').slice(0, 30);
    const taken = (s: string, except?: string) => api.list.some(p => p.id !== except && profName(p, lang).toLowerCase() === s.toLowerCase());
    const doAdd = () => { const s = norm1(name); if (!s) { setErr(xs('empty', lang)); return; } if (taken(s)) { setErr(xs('dup', lang)); return; } if (api.list.length >= 20) { setErr(xs('lim', lang)); return; } setErr(''); setName(''); api.add(s, lang); };
    const doRen = (id: string) => { const s = norm1(en); if (!s) { setErr(xs('empty', lang)); return; } if (taken(s, id)) { setErr(xs('dup', lang)); return; } setErr(''); setEdit(null); api.rename(id, s); };
    return <main className="dg-main dg-set" id="dg-students">
        <button type="button" className="dg-link" onClick={onBack}>{lang === 'ar' ? '→ ' : '← '}{ns('back', lang)}</button>
        <h1 className="dg-h1">{xs('stuT', lang)}</h1>
        <ul className="dg-menu dg-prl">
            {api.list.map(p => <li key={p.id} className={'dg-pr' + (p.id === api.active ? ' is-on' : '')}>
                <button type="button" className="dg-prb" onClick={() => api.switchTo(p.id)}><span className="dg-mi"><EM s="👦" /></span><span className="dg-mt"><b>{profName(p, lang)}</b><small>{statLine(p.id, lang)}</small></span>{p.id === api.active && <span className="dg-badge">{xs('active', lang)}</span>}</button>
                {edit === p.id ? <div className="dg-row"><input className="dg-in" aria-label={xs('ph', lang)} maxLength={30} value={en} onChange={e => setEn(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') doRen(p.id); }} /><button type="button" className="dg-pill" onClick={() => doRen(p.id)}>{xs('save', lang)}</button><button type="button" className="dg-ghost" onClick={() => { setEdit(null); setErr(''); }}>{xs('cancel', lang)}</button></div>
                    : confirm === p.id ? <div><p className="dg-hint">{xs('delQ', lang)}</p><div className="dg-btns2"><button type="button" className="dg-ghost dg-danger" onClick={() => { setConfirm(null); api.del(p.id); }}>{xs('yesDel', lang)}</button><button type="button" className="dg-ghost" onClick={() => setConfirm(null)}>{xs('cancel', lang)}</button></div></div>
                        : <div className="dg-btns2"><button type="button" className="dg-ghost" onClick={() => { setEdit(p.id); setEn(p.name); setErr(''); setConfirm(null); }}>{xs('ren', lang)}</button>
                            <button type="button" className="dg-ghost" disabled={api.list.length < 2} onClick={() => { setConfirm(p.id); setEdit(null); }}>{xs('del', lang)}</button></div>}
            </li>)}
        </ul>
        {!HOST_HIDE_UI && <section><a className="dg-pill dg-send" id="dg-send" href={waLink(api.list.find(p => p.id === api.active) || api.list[0])} target="_blank" rel="noopener noreferrer">{xs('send', lang)}</a><p className="dg-hint">{xs('sendNote', lang)}</p></section>}
        <section><h2>{xs('addH', lang)}</h2>
            <div className="dg-row"><input className="dg-in" aria-label={xs('ph', lang)} placeholder={xs('ph', lang)} maxLength={30} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') doAdd(); }} /><button type="button" className="dg-pill" onClick={doAdd}>{xs('add', lang)}</button></div>
            {err && <p className="dg-hint dg-err" role="alert">{err}</p>}
        </section>
    </main>;
}

const LVEM: Record<string, string> = { A1: '🌱', A2: '🌿', B1: '🌳', B2: '🚀' };
const TABEM: Record<string, string> = { lessons: '📚', words: '💬', verbs: '🏃', grammar: '🧩' };
function Drawer({ lang, lvl, levels, onLevel, onSettings, onClose, api, onLetters, onManage }: { lang: Lang; lvl: string; levels: string[]; onLevel: (v: string) => void; onSettings: () => void; onClose: () => void; api: ProfApi; onLetters: () => void; onManage: () => void }) {
    const lv: [string, string][] = levels.map(v => [v, ns(v.toLowerCase(), lang)] as [string, string]);
    const cnt = (v: string) => { const xs = LESSONS.filter(l => v === 'all' || levelOf(l) === v); return { n: xs.filter(l => !l.review).length, c: xs.filter(l => l.review).length }; };
    return <div className="dg-ovl" onClick={onClose}>
        <nav className="dg-drawer" role="dialog" aria-label={ns('menu', lang)} onClick={e => e.stopPropagation()} dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang}>
            <div className="dg-dh"><b>{ns('menu', lang)}</b><button type="button" className="dg-x" aria-label={ns('close', lang)} onClick={onClose}>✕</button></div>
            <p className="dg-dt">{xs('here', lang)}</p>
            <ul className="dg-dl"><li><button type="button" id="dg-dl-letters" onClick={onLetters}><b><EM s="🔤" /> {xs('lt', lang)}</b><small>{xs('lts', lang)}</small></button></li></ul>
            {!HOST_HIDE_UI && <><p className="dg-dt">{xs('stuH', lang)}</p>
            <ul className="dg-dl" id="dg-dl-stu">{api.list.map(p => <li key={p.id}><button type="button" className={p.id === api.active ? 'is-on' : ''} onClick={() => api.switchTo(p.id)}><b><EM s="🧒" /> {profName(p, lang)}</b><small>{statLine(p.id, lang)}</small></button></li>)}
                <li><button type="button" onClick={onManage}><b>{xs('manage', lang)}</b></button></li></ul></>}
            <p className="dg-dt">{xs('myLvl', lang)}</p>
            <ul className="dg-dl">{lv.map(([v, txt]) => { const c = cnt(v); return <li key={v}><button type="button" className={lvl === v ? 'is-on' : ''} onClick={() => onLevel(v)}><b><EM s={LVEM[v]} /> {txt}</b><small>{c.n} {ns('lessons', lang)}{c.c ? ' · ' + c.c + ' ' + ns('checks', lang) : ''}</small></button></li>; })}</ul>
            <p className="dg-dt">{ns('app', lang)}</p>
            <ul className="dg-dl"><li><button type="button" onClick={onSettings}><b><EM s="⚙" /> {ns('settings', lang)}</b></button></li></ul>
            {!HOST_HIDE_BRAND && <div className="dg-df"><img className="dg-logo" src={logo} alt="Herr Abdul-rahman" /><small>Herr Abdul-rahman</small></div>}
        </nav>
    </div>;
}

function Settings({ lang, prefs, setPrefs, onBack, setLang }: { setLang: (l: Lang) => void; lang: Lang; prefs: Prefs; setPrefs: (p: Prefs) => void; onBack: () => void }) {
    const set = (patch: Partial<Prefs>) => setPrefs({ ...prefs, ...patch });
    // Host mode: language, theme and accent come from the portal — each
    // control below is hidden whenever the host provides that value. The
    // course has no update check or Service Worker any more: Gluck owns
    // updates (the version.txt fetch, SW registration/watch and the
    // "Check for update" UI were removed in the Phase 1 merge).
    const hostOwnsLang = !!HOST && !!validHostLang(HOST.theme?.lang);
    const hostOwnsTheme = !!HOST && !!HOST.theme?.theme;
    const hostOwnsAccent = !!HOST && !!HOST.theme?.accent;
    const speeds: [number, string][] = [[0.7, ns('slow', lang)], [0.85, '0.85x'], [1, ns('norm', lang)], [1.15, ns('fast', lang)]];
    return <main className="dg-main dg-set">
        <button type="button" className="dg-link" onClick={onBack}>{lang === 'ar' ? '→ ' : '← '}{ns('back', lang)}</button>
        <h1 className="dg-h1">{ns('settings', lang)}</h1>
        <section><h2>{ns('appearance', lang)}</h2>
            {!hostOwnsLang && <><p className="dg-sl">Language · Sprache · اللغة</p>
            <Seg label="language" value={lang} onPick={v => setLang(v)} opts={[['en', 'English'], ['de', 'Deutsch'], ['ar', 'عربي']]} /></>}
            {lang === 'de' && <><p className="dg-sl">{ns('help', lang)}</p><Seg label="help" value={prefs.help || 'en'} onPick={v => set({ help: v })} opts={[['en', 'English'], ['ar', 'عربي']]} /><p className="dg-hint">{ns('helpNote', lang)}</p></>}
            {!hostOwnsTheme && <><p className="dg-sl">{ns('theme', lang)}</p>
            <Seg label="mode" value={prefs.theme} onPick={v => set({ theme: v })} opts={[['light', ns('light', lang)], ['dark', ns('dark', lang)], ['auto', ns('auto', lang)]]} /></>}
            {!hostOwnsAccent && <><p className="dg-sl">{ns('accent', lang)}</p>
            <div className="dg-sw" role="radiogroup" aria-label="colour">{(['classic', 'ocean', 'forest', 'plum'] as const).map(a => <button key={a} type="button" role="radio" aria-checked={prefs.accent === a} data-a={a} className={prefs.accent === a ? 'is-on' : ''} onClick={() => set({ accent: a })}><i /><span>{ns(a, lang)}</span></button>)}</div></>}
            <p className="dg-sl">{ns('fs', lang)}</p>
            <Seg label="size" value={prefs.fs} onPick={v => set({ fs: v })} opts={[['s', ns('fsS', lang)], ['m', ns('fsM', lang)], ['l', ns('fsL', lang)], ['xl', ns('fsXL', lang)]]} />
            <p className="dg-sl">{ns('ff', lang)}</p>
            <Seg label="style" value={prefs.ff} onPick={v => set({ ff: v })} opts={[['system', ns('system', lang)], ['serif', ns('serif', lang)], ['rounded', ns('rounded', lang)], ['roomy', ns('roomy', lang)]]} />
        </section>
        <section><h2>{ns('pron', lang)}</h2>
            <p className="dg-sl">{ns('sound', lang)}</p>
            <Seg label="sound" value={prefs.sound} onPick={v => set({ sound: v })} opts={[[true, ns('on', lang)], [false, ns('off', lang)]]} />
            <p className="dg-sl">{ns('voice', lang)}</p>
            <Seg label="voice" value={prefs.voice || 'm'} onPick={v => { set({ voice: v }); try { PREF.voice = v; } catch { /* ignore */ } }} opts={[['m', ns('vM', lang)], ['f', ns('vF', lang)], ['p', ns('vP', lang)]]} />
            <p className="dg-sl">{ns('speed', lang)}</p>
            <Seg label="speed" value={prefs.speed} onPick={v => set({ speed: v })} opts={speeds} />
            <button type="button" className="dg-pill dg-try" onClick={() => play('w_welchertag')}>{ns('try', lang)}</button>
        </section>
        <section><h2>{ns('app', lang)}</h2>
            <p className="dg-hint" id="dg-draft">{ns('draftNote', lang)}</p>
            <p className="dg-hint">{ns('progress', lang)}</p>
        </section>
    </main>;
}

function Picker({ api, onDone }: { api: ProfApi; onDone: () => void }) {
    const lang = useMemo<Lang>(() => { try { const o = JSON.parse(localStorage.getItem(keyS(api.active)) || 'null'); return o && (o.lang === 'ar' || o.lang === 'de') ? o.lang : 'en'; } catch { return 'en'; } }, [api.active]);
    useEffect(() => { try { const pr = { ...PREFS0, ...JSON.parse(localStorage.getItem('dg-prefs.v1') || '{}') } as Prefs; const r = document.documentElement; r.dataset.theme = pr.theme === 'auto' ? (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : pr.theme; r.dataset.accent = pr.accent; r.dataset.fs = pr.fs; r.dataset.ff = pr.ff; } catch { /* ignore */ } }, []);
    const [name, setName] = useState(''); const [err, setErr] = useState('');
    const norm1 = (x: string) => x.trim().replace(/\s+/g, ' ').slice(0, 30);
    const fresh = api.list.length === 1 && !api.list[0].name && (() => { const t = statsOf(api.list[0].id); return t.n + t.c + t.s + t.xp === 0; })();
    const doAdd = () => { const x = norm1(name); if (!x) { setErr(xs('empty', lang)); return; } if (!fresh && api.list.some(p => profName(p, lang).toLowerCase() === x.toLowerCase())) { setErr(xs('dup', lang)); return; } if (api.list.length >= 20) { setErr(xs('lim', lang)); return; } if (fresh) api.rename(api.list[0].id, x); else api.add(x, lang); onDone(); };
    return <div className="dg-app" dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang}>
        <div className="dg-flag"><i /><i /><i /></div>
        {!HOST_HIDE_BRAND && <header className="dg-head"><div className="dg-brand"><img className="dg-logo" src={logo} alt="Herr Abdul-rahman" /><div><b>Herr Abdul-rahman</b></div></div></header>}
        <main className="dg-main dg-set" id="dg-picker">
            <h1 className="dg-h1">{xs('pickH', lang)}</h1>
            {!fresh && <ul className="dg-menu dg-prl">{api.list.map(p => <li key={p.id} className={'dg-pr' + (p.id === api.active ? ' is-on' : '')}><button type="button" className="dg-prb" onClick={() => { api.switchTo(p.id); onDone(); }}><span className="dg-mi"><EM s="👦" /></span><span className="dg-mt"><b>{profName(p, lang)}</b><small>{statLine(p.id, lang)}</small></span></button></li>)}</ul>}
            <section><h2>{fresh ? xs('nameH', lang) : xs('addH', lang)}</h2>
                <div className="dg-row"><input className="dg-in" aria-label={xs('ph', lang)} placeholder={xs('ph', lang)} maxLength={30} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') doAdd(); }} /><button type="button" className="dg-pill" onClick={doAdd}>{xs('add', lang)}</button></div>
                {err && <p className="dg-hint dg-err" role="alert">{err}</p>}
            </section>
        </main>
    </div>;
}
// Inert unless the host sets window.__ER4_COURSE before this bundle runs.
// A host object owns identity even before a student is selected. Empty identity uses an isolated guest slot.
//
// Phase 1 (Gluck host mode): the host config is read LAZILY, not once at
// module scope — the portal wrapper sets window.__ER4_COURSE before the
// lazy import, and a remount with a different student (siblings switching
// child) must pick up the NEW identity. refreshHost() re-reads it on every
// App mount; the progress key er4.<studentId> always follows the current
// student. Derived values live in module `let`s so clipUrl and the
// __er4CourseSnapshot closure below always see the current host.
const readRawHost = (): ER4Host | null => {
    try { return readEr4Host((window as unknown as { __ER4_COURSE?: unknown }).__ER4_COURSE); } catch { return null; }
};
let HOST: ER4Host | null = readRawHost();
let HOST_PID = '';
let HOST_HIDE_UI = false;
let HOST_HIDE_BRAND = false;
let HOST_HIDE_MENU = false;
let HOST_AUDIO = '';
const deriveHost = () => {
    HOST_PID = HOST ? (HOST.studentId ? 'er4.' + HOST.studentId : 'er4-guest') : '';
    HOST_HIDE_UI = !!(HOST && HOST.hideIdentityUi);
    HOST_HIDE_BRAND = !!(HOST && HOST.hideBrandBar);
    HOST_HIDE_MENU = !!(HOST && HOST.hideMenu);
    HOST_AUDIO = HOST && typeof HOST.audioBase === 'string' && HOST.audioBase ? HOST.audioBase.replace(/\/+$/, '') + '/' : '';
};
deriveHost();
// The course root element (the .dg-app rendered by AppInner). Theme and
// accent are applied HERE, never on documentElement — Gluck owns
// html[data-theme] for its own theme and must not be restyled by the course.
const courseRootEl = (): HTMLElement | null => {
    try { return document.getElementById('dg-root'); } catch { return null; }
};
// With audioBase set, clips load from the host's origin; otherwise from the frame's own directory.
const clipUrl = (p: string) => (!p ? p : HOST_AUDIO ? HOST_AUDIO + p.replace(/^https?:\/\/[^/]+\/audio\//, '').replace(/^\.?\/*audio\//, '') : p);
const hexTint = (hex: string) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim()); if (!m) return '';
    const n = parseInt(m[1], 16); const mix = (c: number) => Math.round(c + (255 - c) * 0.72);
    const r = mix((n >> 16) & 255), g = mix((n >> 8) & 255), b = mix(n & 255);
    return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
};
const applyHostTheme = (th?: ER4Theme) => {
    if (!th) return;
    try {
        // Theme lives on the course root element. Standalone mode (no host)
        // keeps the old documentElement target so the course still themes
        // itself when run on its own page; in host mode the root is used
        // and documentElement is never touched.
        const r = courseRootEl() || (HOST ? null : document.documentElement);
        if (!r) return;
        if (th.theme === 'light' || th.theme === 'dark' || th.theme === 'auto') {
            const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
            r.dataset.theme = th.theme === 'auto' ? (mq && mq.matches ? 'dark' : 'light') : th.theme;
        }
        if (th.accent) {
            if (th.accent.charAt(0) === '#') { r.style.setProperty('--a2', th.accent); const tint = hexTint(th.accent); if (tint) r.style.setProperty('--a1', tint); r.removeAttribute('data-accent'); }
            else r.dataset.accent = th.accent;
        }
        if (th.fs && ['s', 'm', 'l', 'xl'].indexOf(th.fs) >= 0) r.dataset.fs = th.fs;
        if (th.ff) r.dataset.ff = th.ff === 'sans' ? 'system' : th.ff;
    } catch { /* ignore */ }
};
let hostHooksInstalled = false;
const installHostHooks = () => {
    if (!HOST || hostHooksInstalled) return;
    hostHooksInstalled = true;
    applyHostTheme(HOST.theme);
    try {
        window.addEventListener('message', (e: MessageEvent) => {
            const d = e.data as { t?: string; theme?: string; accent?: string; fs?: string; ff?: string } | null;
            if (d && d.t === 'er4-theme') applyHostTheme({ theme: d.theme, accent: d.accent, fs: d.fs, ff: d.ff });
        });
    } catch { /* ignore */ }
    try {
        (window as unknown as { __er4CourseSnapshot?: () => unknown }).__er4CourseSnapshot = () => {
            let save: Save = INITIAL, custom: Custom = EMPTY;
            try { const s = localStorage.getItem(keyS(HOST_PID)); if (s) save = JSON.parse(s) as Save; } catch { /* ignore */ }
            try { const c = localStorage.getItem(keyC(HOST_PID)); if (c) custom = JSON.parse(c) as Custom; } catch { /* ignore */ }
            return { profileId: HOST_PID, save, custom, stats: hostStats(save) };
        };
    } catch { /* ignore */ }
};
if (HOST) installHostHooks();
// Re-read the host config (identity, theme, deep link, level gate). Called
// on every App mount so a remount with a new window.__ER4_COURSE uses the
// new student instead of the stale module-level one. A missing/invalid host
// value never wipes an already-known identity.
export function refreshHost() {
    const h = readRawHost();
    if (h || !HOST) HOST = h;
    deriveHost();
    if (HOST) { installHostHooks(); installCacheHook(); applyHostTheme(HOST.theme); }
}
const LESSON_AUDIO_CACHE = 'er4-lesson-audio-v1';
const lessonClipKeys = (id: string): string[] => {
    const lesson = LESSONS.find(l => l.id === id); if (!lesson) return [];
    const keys = new Set<string>();
    const scan = (v: unknown): void => {
        if (typeof v === 'string') { if (AUDIO[v]) keys.add(v); const k = AUDIO_BY_TEXT[v]; if (k && AUDIO[k]) keys.add(k); }
        else if (Array.isArray(v)) v.forEach(scan);
        else if (v && typeof v === 'object') Object.values(v).forEach(scan);
    };
    scan(lesson); return [...keys].sort();
};
const cachedAudioUrl = async (url: string): Promise<string> => {
    if (!url || !('caches' in window)) return url;
    try { const c = await caches.open(LESSON_AUDIO_CACHE); const r = await c.match(new URL(url, location.href).href); if (r) return URL.createObjectURL(await r.blob()); } catch { /* stream instead */ }
    return url;
};
const cacheLesson = async (id: string): Promise<{ ok: boolean; n: number }> => {
    const keys = lessonClipKeys(id); if (!keys.length || !('caches' in window)) return { ok: false, n: 0 };
    let n = 0;
    try {
        await voicesReady;
        const c = await caches.open(LESSON_AUDIO_CACHE); const urls = new Set<string>();
        for (const k of keys) {
            urls.add(new URL(clipUrl(AUDIO[k]), location.href).href);
            for (const v of ['d', 'm', 'f']) if (VKEYS[v].has(k)) urls.add(new URL(clipUrl('https://dme-course.pages.dev/audio/' + v + '/' + k + '.mp3'), location.href).href);
        }
        for (const u of urls) {
            if (!(await c.match(u))) {
                const r = await fetch(u, { signal: AbortSignal.timeout(30000) });
                if (!r.ok || r.status !== 200 || !(r.headers.get('content-type') || '').includes('audio')) throw new Error('audio unavailable');
                const bytes = await r.arrayBuffer(); if (!bytes.byteLength) throw new Error('empty audio');
                await c.put(u, new Response(bytes, { headers: { 'Content-Type': r.headers.get('content-type') || 'audio/mpeg' } }));
            }
            n++;
        }
        return { ok: true, n };
    } catch { return { ok: false, n }; }
};
// er4-cache listener (registered once; also re-installed by refreshHost if
// the host only appears after this module first loaded).
let cacheHookInstalled = false;
const installCacheHook = () => {
    if (!HOST || cacheHookInstalled) return;
    cacheHookInstalled = true;
    const w = window as unknown as { __er4LessonKeys: typeof lessonClipKeys; __er4OpenLesson: () => string | null };
    w.__er4LessonKeys = lessonClipKeys; w.__er4OpenLesson = () => null;
    window.addEventListener('message', (e: MessageEvent) => {
        const d = e.data;
        if (!d || d.t !== 'er4-cache' || typeof d.lesson !== 'string') return;
        void cacheLesson(d.lesson).then(result => {
            const msg = { t: 'er4-cache-done', lesson: d.lesson, ...result };
            window.dispatchEvent(new CustomEvent('er4-cache-done', { detail: msg }));
            if (e.source && 'postMessage' in e.source) (e.source as Window).postMessage(msg, e.origin === 'null' ? '*' : e.origin);
            else window.postMessage(msg, location.origin);
        });
    });
};
if (HOST) installCacheHook();

export function App() {
    // Re-read window.__ER4_COURSE on every mount: a remount with a
    // different student (siblings switching child) must use the new
    // identity, not the module-level value from the first import.
    refreshHost();
    const [reg, setReg] = useLocalState<Reg>('dg-profiles.v1', REG0);
    const list: Prof[] = HOST ? [{ id: HOST_PID, name: HOST.studentName || '' }] : (reg.list && reg.list.length ? reg.list : REG0.list);
    const active = HOST ? HOST_PID : (list.some(p => p.id === reg.active) ? reg.active : list[0].id);
    const api: ProfApi = {
        list, active,
        switchTo: id => { if (!HOST && id !== active) setReg({ ...reg, list, active: id }); },
        add: (name, lang) => { if (HOST) return; const n = Math.max(reg.n || 1, ...list.map(p => parseInt(p.id.slice(1), 10) || 1)) + 1; const id = 'p' + n; try { localStorage.setItem(keyS(id), JSON.stringify({ ...INITIAL, lang })); } catch { /* ignore */ } setReg({ v: 1, n, active: id, list: [...list, { id, name }] }); },
        rename: (id, name) => { if (HOST) return; setReg({ ...reg, list: list.map(p => (p.id === id ? { ...p, name } : p)) }); },
        del: id => { if (HOST || list.length < 2) return; try { localStorage.removeItem(keyS(id)); localStorage.removeItem(keyC(id)); } catch { /* ignore */ } const nl = list.filter(p => p.id !== id); setReg({ ...reg, list: nl, active: active === id ? nl[0].id : active }); },
    };
    const [picked, setPicked] = useState(() => { try { return HOST ? true : sessionStorage.getItem('dg-picked') === '1'; } catch { return !!HOST; } });
    const done = () => { try { sessionStorage.setItem('dg-picked', '1'); } catch { /* ignore */ } setPicked(true); };
    if (!picked) return <Picker api={api} onDone={done} />;
    return <AppInner key={active} pid={active} api={api} />;
}
function AppInner({ pid, api }: { pid: string; api: ProfApi }) {
    const [save, setSave, saved] = useLocalState<Save>(keyS(pid), INITIAL);
    // Host mode: the portal owns identity, language and the level gate.
    const hostMode = !!HOST;
    const b1b2Open = !!(HOST && HOST.b1b2Open);
    const hostLang = HOST ? validHostLang(HOST.theme?.lang) : null;
    // In host mode the portal's saved language is the UI language — there
    // is no second language picker inside the course.
    const lang: Lang = hostLang ?? save.lang;
    const t = (k: string) => UI[k][lang];
    const [stage, setStage] = useState<'menu' | 'letters' | 'students' | 'settings' | 'creator' | 'home' | 'watch' | 'learn' | 'tip' | 'game' | 'end' | 'set' | 'verbs' | 'levels' | 'videos' | 'games'>('menu');
    const [curSet, setCurSet] = useState<PSet | null>(null);
    const [prefs, setPrefs] = useLocalState<Prefs>('dg-prefs.v1', PREFS0);
    const [drawer, setDrawer] = useState(false);
    useEffect(() => {
        if (!HOST) return;
        const lesson = ['home', 'watch', 'learn', 'tip', 'game', 'end'].includes(stage) ? LS.cur.id : null;
        (window as unknown as { __er4OpenLesson: () => string | null }).__er4OpenLesson = () => lesson;
        window.dispatchEvent(new CustomEvent('er4-course-screen', { detail: { screen: stage, lesson } }));
    }, [stage, save.last]);

    const P: Prefs = { ...PREFS0, ...prefs };
    PREF.speed = P.speed; PREF.sound = P.sound; PREF.help = P.help; PREF.voice = P.voice || 'm';
    // Effective theme: the host's theme/accent win when provided, the
    // child's prefs fill the gaps. Attributes live on the course root
    // element (#dg-root, rendered below) — never on documentElement, which
    // Gluck owns for its own theme. Render-time attributes apply before
    // first paint; applyHostTheme (below + the er4-theme listener) covers
    // hex accents and later host theme changes.
    const effThemeRaw = HOST?.theme?.theme === 'light' || HOST?.theme?.theme === 'dark' ? HOST.theme.theme : HOST?.theme?.theme === 'auto' ? 'auto' : P.theme;
    const effAccent = HOST?.theme?.accent || P.accent;
    const effFs = HOST?.theme?.fs && ['s', 'm', 'l', 'xl'].indexOf(HOST.theme.fs) >= 0 ? HOST.theme.fs : P.fs;
    const effFf = HOST?.theme?.ff ? (HOST.theme.ff === 'sans' ? 'system' : HOST.theme.ff) : P.ff;
    const effTheme = effThemeRaw === 'auto' ? (() => { try { return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch { return 'light'; } })() : effThemeRaw;
    useEffect(() => {
        // 'auto' follows the phone while the course is open.
        if (effThemeRaw !== 'auto') return;
        const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
        const ap = () => { const root = courseRootEl(); if (root) root.dataset.theme = mq && mq.matches ? 'dark' : 'light'; };
        mq?.addEventListener?.('change', ap); return () => mq?.removeEventListener?.('change', ap);
    }, [effThemeRaw]);
    useEffect(() => { if (HOST && HOST.theme) applyHostTheme(HOST.theme); }, [P.theme, P.accent, P.fs, P.ff]);
    const [custom, setCustom, customSaved] = useLocalState<Custom>(keyC(pid), EMPTY);
    // ER4 owns the menu when hideMenu is on: it opens these two screens through a message.
    useEffect(() => {
        if (!HOST) return;
        const onMsg = (e: MessageEvent) => {
            const d = e.data as { t?: string; screen?: string } | null;
            if (!d || d.t !== 'er4-open') return;
            if (d.screen === 'settings') { setDrawer(false); setStage('settings'); }
            else if (d.screen === 'levels') { setDrawer(false); setStage('levels'); }
        };
        window.addEventListener('message', onMsg);
        return () => window.removeEventListener('message', onMsg);
    }, []);
    // ER4: hand a finished lesson or set to the host. Completion only, never per answer.
    // Phase 2: this completion is also synced to Firestore (POST
    // /api/parent/course-progress, best-result-only). Until then progress
    // lives in localStorage under er4.<studentId> on this device only.
    const emitHostSave = (sv: Save) => {
        if (!HOST) return;
        try { window.dispatchEvent(new CustomEvent('er4-course-save', { detail: { profileId: pid, save: sv, custom, stats: hostStats(sv) } })); } catch { /* ignore */ }
    };
    const storageBad = !!(saved.message || customSaved.message);
    const [outcome, setOutcome] = useState<{ won: boolean; xp: number; missed: Miss[]; stars: number }>({ won: true, xp: 0, missed: [], stars: 0 });
    const setLang = (l: Lang) => { if (hostLang) return; if (saved.ready) setSave({ ...save, lang: l }); else setSaveLocal(l); };
    const [tmpLang, setTmpLang] = useState<Lang | null>(null);
    const setSaveLocal = (l: Lang) => setTmpLang(l);
    const L: Lang = tmpLang ?? lang;
    const [, bump] = useState(0);
    const lvl = (() => { const raw = lvlOf(save); return raw ? capLevel(raw, b1b2Open) : null; })(); const needLevel = saved.ready && !lvl;
    const open = lvl ? unlockedIds(save, lvl) : new Set<string>();
    const pick = (id: string) => { if (!open.has(id)) return; if (saved.ready && save.last !== id) setSave({ ...save, last: id }); LS.cur = LESSONS.find(x => x.id === id)!; bump(n => n + 1); setStage(LS.cur.review ? 'game' : 'home'); };
    // Deep links use literal ids. Content edits must never renumber or reuse an existing id.
    // Gluck routes in the hash (#/parent/<token>/learn?lesson=l351), so the
    // id can come from the host (initialLesson), the hash, or the search
    // string. Unknown ids and closed-level (B1/B2) lessons are refused, and
    // a deep link never sets the child's saved level to a closed level.
    const routeOpened = useRef(false);
    useEffect(() => {
        if (!saved.ready || routeOpened.current) return;
        routeOpened.current = true;
        const id = resolveDeepLessonId({
            initialLesson: HOST?.initialLesson,
            hash: window.location.hash,
            search: window.location.search,
            lessonExists: x => LESSONS.some(l => l.id === x),
            lessonLevel: x => { const l = LESSONS.find(l => l.id === x); return l ? levelOf(l) : undefined; },
            b1b2Open,
        });
        if (!id) return;
        const lesson = LESSONS.find(l => l.id === id)!;
        LS.cur = lesson;
        setSave({ ...save, lvl: capLevel(levelOf(lesson), b1b2Open), last: lesson.id });
        bump(n => n + 1);
        setStage(lesson.review ? 'game' : 'home');
    }, [saved.ready]);
    const nextL = LESSONS[LESSONS.findIndex(x => x.id === LS.cur.id) + 1];
    const tt = (k: string) => (['unit', 'title', 'sub', 's2', 's3'].includes(k) ? (LS.cur as unknown as Record<string, { en: string; ar: string }>)[k][L] : UI[k][L]);
    const finish = (won: boolean, xp: number, missed: Miss[]) => {
        const stars = !won ? 0 : missed.length === 0 ? 3 : missed.length <= 2 ? 2 : 1;
        setOutcome({ won, xp, missed, stars });
        if (won && saved.ready) { const nv: Save = { ...save, xp: save.xp + xp, best: Math.max(save.best, stars), bests: { ...(save.bests || {}), [LS.cur.id]: Math.max((save.bests || {})[LS.cur.id] || 0, stars) } }; setSave(nv); emitHostSave(nv); }
        setStage('end');
    };
    return (
        <div className="dg-app" id="dg-root" dir={L === 'ar' ? 'rtl' : 'ltr'} lang={L} data-theme={effTheme} data-accent={effAccent} data-fs={effFs} data-ff={effFf}>
            <div className="dg-flag"><i /><i /><i /></div>
            <header className="dg-head">
                <div className="dg-brand">{!HOST_HIDE_MENU && <button type="button" className="dg-burger" aria-label={ns('menu', L)} onClick={() => setDrawer(true)}><i /><i /><i /></button>}{!HOST_HIDE_BRAND && <><img className="dg-logo" src={logo} alt="Herr Abdul-rahman" /><div><b>Herr Abdul-rahman</b></div></>}</div>
                
            </header>
            {drawer && <Drawer lang={L} lvl={lvl || 'A1'} levels={openLevels(b1b2Open)} onLevel={v => { if (saved.ready) setSave({ ...save, lvl: v }); setDrawer(false); setStage('menu'); }} onSettings={() => { setDrawer(false); setStage('settings'); }} onClose={() => setDrawer(false)} api={{ ...api, switchTo: id => { setDrawer(false); api.switchTo(id); } }} onLetters={() => { setDrawer(false); setStage('letters'); }} onManage={() => { setDrawer(false); setStage('students'); }} />}
            {storageBad && <p className="dg-audiobad" role="alert">{L === 'de' ? DE_MISC.storageBad : L === 'ar' ? 'التقدم مش بيتحفظ على الجهاز ده، وهيضيع لما تقفل التطبيق.' : 'Progress cannot be saved on this device. It will be lost when you close the app.'}</p>}
            <AudioBanner lang={L} />
            {stage === 'settings' && <Settings setLang={setLang} lang={L} prefs={P} setPrefs={setPrefs} onBack={() => setStage('menu')} />}
            {stage === 'videos' && <VideosPage lang={L} onBack={() => setStage('menu')} />}
            {stage === 'games' && <GamesPage lang={L} onBack={() => setStage('menu')} />}
            {stage === 'verbs' && <VerbsPage lang={L} onBack={() => setStage('menu')} />}
            {stage === 'letters' && <Letters lang={L} onBack={() => setStage('menu')} />}
            {stage === 'levels' && <div><button type="button" className="dg-link" onClick={() => setStage('menu')}>{L === 'ar' ? '→ ' : '← '}{ns('back', L)}</button><LevelPick lang={L} b1b2Open={b1b2Open} onPick={v => { if (saved.ready) setSave({ ...save, lvl: v }); setStage('menu'); }} /></div>}
            {stage === 'students' && !HOST_HIDE_UI && <Students lang={L} api={api} onBack={() => setStage('menu')} />}
            {needLevel && <LevelPick lang={L} b1b2Open={b1b2Open} onPick={v => { if (saved.ready) setSave({ ...save, lvl: v }); }} />}
            {stage === 'menu' && !needLevel && lvl && <Menu level={lvl} open={open} top={<MenuTop lang={L} api={api} last={save.last} onStudents={() => setStage('students')} onLetters={() => setStage('letters')} onVerbs={() => setStage('verbs')} onVideos={() => setStage('videos')} onGames={() => setStage('games')} onContinue={id => { if (SETS.some(x => x.id === id)) { setCurSet(SETS.find(x => x.id === id) || null); setStage('set'); } else pick(id); }} />} t={tt} lang={L} save={save} onPick={pick} onSet={id => { if (saved.ready && save.last !== id) setSave({ ...save, last: id }); setCurSet(SETS.find(x => x.id === id) || null); setStage('set'); }} onCreator={() => setStage('creator')} />}
            {stage === 'creator' && <Creator t={tt} ready={customSaved.ready} saved={custom} onSave={c => { if (customSaved.ready) setCustom(c); }} onBack={() => setStage('menu')} onPlay={c => { LS.cur = customLesson(buildPlan(c)); bump(n => n + 1); setStage('game'); }} />}
            {stage === 'set' && curSet && <SetRunner key={curSet.id} set={curSet} lang={L} onBack={() => setStage('menu')} onDone={stars => { if (saved.ready) { const nv: Save = { ...save, bests: { ...(save.bests || {}), [curSet.id]: Math.max((save.bests || {})[curSet.id] || 0, stars) } }; setSave(nv); emitHostSave(nv); } }} />}
            {stage === 'home' && <Home t={tt} save={save} onStart={() => setStage('watch')} onSkip={() => setStage('game')} onBack={() => setStage('menu')} />}
            {stage === 'watch' && <Watch t={tt} lang={L} onNext={() => setStage('learn')} />}
            {stage === 'learn' && <Learn t={tt} lang={L} onNext={() => setStage(LS.cur.tip ? 'tip' : 'game')} />}
            {stage === 'tip' && <Tip t={tt} lang={L} onNext={() => setStage('game')} />}
            {stage === 'game' && <Game t={tt} lang={L} onDone={finish} onQuit={() => setStage(LS.cur.id === 'custom' ? 'creator' : 'menu')} />}
            {stage === 'end' && <End t={tt} lang={L} o={outcome} onAgain={() => setStage('game')} onHome={() => setStage(LS.cur.id === 'custom' ? 'creator' : 'menu')} onNext={LS.cur.id !== 'custom' && outcome.won && nextL ? () => pick(nextL.id) : undefined} />}
            {!HOST_HIDE_BRAND && <footer className="dg-foot">Herr Abdul-rahman</footer>}
        </div>
    );
}

// help-language text for a [en, ar] pair; German UI uses the chosen help language
const hb = (x: [string, string], l: Lang) => (l === 'ar' ? x[1] : l === 'de' ? (PREF.help === 'ar' ? x[1] : x[0]) : x[0]);
const trOf = (x: [string, string, string], l: Lang) => (l === 'ar' ? x[2] : l === 'de' ? (PREF.help === 'ar' ? x[2] : x[1]) : x[1]);
const normG = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
function QList({ Q, lang, showTr, res, pick, setPick }: { Q: PSet['Q']; lang: Lang; showTr: boolean; res: boolean; pick: (number | null)[]; setPick: (p: (number | null)[]) => void }) {
    return <div>{(Q || []).map((q, i) => <section key={i} className="dg-q"><h3 className="dg-qt"><bdi dir="ltr">{i + 1}. {q.q[0]}</bdi></h3>{showTr && <em className="dg-tr">{trOf(q.q, lang)}</em>}
        <div className="dg-opts">{q.o.map((o, j) => <button type="button" key={j} disabled={res} className={'dg-opt' + (res && j === q.a ? ' is-right' : '') + (res && pick[i] === j && j !== q.a ? ' is-wrong' : '') + (!res && pick[i] === j ? ' is-pick' : '')}
            onClick={() => { const p = [...pick]; p[i] = j; setPick(p); }}><bdi dir="ltr">{o[0]}</bdi>{showTr && <small className="dg-tr"> {trOf(o, lang)}</small>}</button>)}</div></section>)}</div>;
}
function SetRunner({ set, lang, onBack, onDone }: { set: PSet; lang: Lang; onBack: () => void; onDone: (stars: number) => void }) {
    const showTr = !(lang === 'de' && (set.lv === 'B1' || set.lv === 'B2'));
    const [plays, setPlays] = useState(2);
    const [pick, setPick] = useState<(number | null)[]>(() => (set.Q || []).map(() => null));
    const [res, setRes] = useState(false);
    const [gaps, setGaps] = useState<string[]>(() => (set.F || []).map(() => ''));
    const [card, setCard] = useState(0);
    const [spoken, setSpoken] = useState(false);
    const [score, setScore] = useState<[number, number]>([0, 0]);
    const [msg, setMsg] = useState('');
    const stars = (ok: number, n: number) => (n && ok === n ? 3 : n && ok / n >= 0.7 ? 2 : n && ok / n >= 0.5 ? 1 : 0);
    const finishQ = () => { if (pick.some(x => x === null)) { setMsg(ns('answerAll', lang)); return; } const ok = (set.Q || []).filter((q, i) => pick[i] === q.a).length; setScore([ok, (set.Q || []).length]); setRes(true); setMsg(''); onDone(stars(ok, (set.Q || []).length)); };
    const finishW = () => { const F = set.F || []; const ok = F.filter((f, i) => f[1].some(a => normG(a) === normG(gaps[i]))).length; setScore([ok, F.length]); setRes(true); onDone(stars(ok, F.length)); };
    const again = () => { setPlays(2); setPick((set.Q || []).map(() => null)); setRes(false); setGaps((set.F || []).map(() => '')); setCard(0); setSpoken(false); setMsg(''); };
    const playAll = (n: number, i = 1) => { if (i > n) return; play(set.p + i, () => playAll(n, i + 1)); };
    const kn = set.kind === 'listen' ? 'kListen' : set.kind === 'read' ? 'kRead' : set.kind === 'write' ? 'kWrite' : 'kSpeak';
    return <main className="dg-main">
        <button type="button" className="dg-link" onClick={onBack}>{lang === 'ar' ? '→ ' : '← '}{ns('setBack', lang)}</button>
        <div className="dg-eyebrow">{set.lv} · {ns(kn, lang)}</div>
        <h1 className="dg-h1">{hb(set.title, lang)}</h1>
        <p className="dg-sub">{hb(set.task, lang)}</p>
        {set.kind === 'listen' && <>
            <div className="dg-center"><button type="button" className="dg-cta" disabled={plays <= 0} onClick={() => { setPlays(plays - 1); playAll((set.L || []).length); }}><EM s="🔊" /> {ns('playN', lang)} ({plays} {ns('playsLeft', lang)})</button></div>
            <QList Q={set.Q} lang={lang} showTr={showTr} res={res} pick={pick} setPick={setPick} />
            {res && <section className="dg-q"><h3>{ns('transcript', lang)}</h3>{(set.L || []).map((l, i) => <p key={i}><button type="button" className="dg-link" onClick={() => play(set.p + (i + 1))}><EM s="🔊" /> <b>{l[0]}:</b> <bdi dir="ltr">{l[1]}</bdi></button>{showTr && <em className="dg-tr"> {lang === 'ar' ? l[3] : lang === 'de' && PREF.help === 'ar' ? l[3] : l[2]}</em>}</p>)}</section>}
        </>}
        {set.kind === 'read' && <>
            <section className="dg-q">{(set.T || []).map((t, i) => <p key={i}><button type="button" className="dg-link" onClick={() => play(set.p + (i + 1))}><EM s="🔊" /> <bdi dir="ltr">{t[0]}</bdi></button>{showTr && <em className="dg-tr"> {trOf(t, lang)}</em>}</p>)}</section>
            <QList Q={set.Q} lang={lang} showTr={showTr} res={res} pick={pick} setPick={setPick} />
        </>}
        {(set.kind === 'listen' || set.kind === 'read') && !res && <div className="dg-center"><button type="button" className="dg-cta" onClick={finishQ}>{ns('checkIt', lang)}</button></div>}
        {set.kind === 'write' && <>
            <p className="dg-sub">{set.prompt ? hb(set.prompt, lang) : ''}</p>
            <section className="dg-q">{(set.F || []).map((f, i) => { const ok = res && f[1].some(a => normG(a) === normG(gaps[i])); return <p key={i} className="dg-gap" dir="ltr"><span>{f[0]}</span> <input value={gaps[i]} disabled={res} aria-label={'gap ' + (i + 1)} className={'dg-in' + (res ? (ok ? ' is-right' : ' is-wrong') : '')} onChange={e => { const g = [...gaps]; g[i] = e.target.value; setGaps(g); }} /> <span>{f[2]}</span>{res && !ok && <small className="dg-tr"> {f[1][0]}</small>}</p>; })}</section>
            {!res && <div className="dg-center"><button type="button" className="dg-cta" onClick={finishW}>{ns('checkIt', lang)}</button></div>}
            {res && set.model && <section className="dg-q"><h3>{ns('modelH', lang)}</h3><p><button type="button" className="dg-link" onClick={() => play(set.p + '1')}><EM s="🔊" /> <bdi dir="ltr">{set.model[0]}</bdi></button>{showTr && <em className="dg-tr"> {trOf(set.model, lang)}</em>}</p></section>}
        </>}
        {set.kind === 'speak' && <>
            {!res && (() => { const c = (set.C || [])[card]; if (!c) return null; return <section className="dg-q"><div className="dg-eyebrow">{ns('cardOf', lang)} {card + 1} / {(set.C || []).length}</div>
                <h3 className="dg-qt"><bdi dir="ltr">{c.prompt[0]}</bdi></h3>{showTr && <em className="dg-tr">{trOf(c.prompt, lang)}</em>}
                <div className="dg-center"><button type="button" className="dg-pill" onClick={() => { play(set.p + (card + 1)); setSpoken(true); }}><EM s="🔊" /> {ns('hearModel', lang)}</button></div>
                {spoken && <><p><b>{ns('modelH', lang)}:</b> <bdi dir="ltr">{c.model[0]}</bdi>{showTr && <em className="dg-tr"> {trOf(c.model, lang)}</em>}</p>
                    <div className="dg-center"><button type="button" className="dg-cta" onClick={() => { setSpoken(false); if (card + 1 >= (set.C || []).length) { setRes(true); onDone(1); } else setCard(card + 1); }}>{ns('saidIt', lang)}</button></div></>}</section>; })()}
        </>}
        {msg && <p className="dg-hint" role="alert">{msg}</p>}
        {res && <section className="dg-q" role="status"><h3>{ns('setDone', lang)}{set.kind !== 'speak' ? ': ' + ns('scoreT', lang) + ' ' + score[0] + ' / ' + score[1] : ''}</h3>
            <div className="dg-center"><button type="button" className="dg-pill" onClick={again}>{ns('setAgain', lang)}</button> <button type="button" className="dg-pill" onClick={onBack}>{ns('setBack', lang)}</button></div></section>}
    </main>;
}
const PASS = 21; // of 30 per level (70%)
const placeLevel = (sc: number[]) => { let r = 'A1'; for (let k = 0; k < sc.length; k++) { if (sc[k] >= PASS) r = LEVELS[k]; else break; } return r; };
function LevelWords({ level, lang }: { level: string; lang: Lang }) {
    const [q, setQ] = useState(''); const [more, setMore] = useState(false);
    const rows = useMemo(() => { const seen = new Set<string>(); const o: { k: string; de: string; en: string; ar: string }[] = []; for (const l of LESSONS) { if (levelOf(l) !== level) continue; for (const k of l.words) { const w = WORDS[k]; if (!w || seen.has(w.de)) continue; seen.add(w.de); o.push({ k, de: w.de, en: w.en, ar: w.ar }); } } return o; }, [level]);
    const s = q.trim().toLowerCase(); const f = s ? rows.filter(r => (r.de + ' ' + r.en + ' ' + r.ar).toLowerCase().includes(s)) : rows; const shown = more || s ? f : f.slice(0, 120);
    return <section id="dg-words"><p className="dg-sub">{rows.length} {xs('wN', lang)}</p>
        <input className="dg-in" type="search" aria-label={xs('wS', lang)} placeholder={xs('wS', lang)} value={q} onChange={e => setQ(e.target.value)} />
        <ul className="dg-menu">{shown.map(r => <li key={r.k}><div className="dg-wrow"><Speaker k={r.k} /><span className="dg-mt"><b dir="ltr">{r.de}</b><small dir={lang === 'ar' ? 'rtl' : 'ltr'}>{lang === 'ar' ? r.ar : r.en}</small></span></div></li>)}</ul>
        {!more && !s && f.length > 120 && <div className="dg-center"><button type="button" className="dg-pill" onClick={() => setMore(true)}>{xs('wMore', lang)} ({f.length})</button></div>}
        {f.length === 0 && <p className="dg-hint">{xs('wNone', lang)}</p>}
    </section>;
}
function GramCard({ c, lang }: { c: GCard; lang: Lang }) {
    const hl: 'en' | 'ar' = lang === 'ar' ? 'ar' : (PREF.help === 'ar' ? 'ar' : 'en');
    const [pick, setPick] = useState<number | null>(null);
    const title = lang === 'de' ? c.t.de : c.t[lang];
    return <li className="dg-gc" id={'dg-gc-' + c.id}>
        <h4 className="dg-gct" lang={lang === 'ar' ? 'ar' : undefined}><EM s="📝" /> {title}</h4>
        <p className="dg-gcr" dir={hl === 'ar' ? 'rtl' : 'ltr'}>{c.rule[hl]}</p>
        {c.table && <table className="dg-gtab" dir="ltr"><thead><tr>{c.table.head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{c.table.rows.map((r, i) => <tr key={i}>{r.map((x, j) => <td key={j} lang="de">{x}</td>)}</tr>)}</tbody></table>}
        <ul className="dg-gex">{c.ex.map((e, i) => <li key={i}><button type="button" className="dg-pill dg-gsp" aria-label="play" data-k={'gr_' + c.id + '_' + (i + 1)} onClick={() => play('gr_' + c.id + '_' + (i + 1))}><EM s="🔊" /></button><span><b lang="de" dir="ltr">{e.de}</b><small dir={hl === 'ar' ? 'rtl' : 'ltr'}>{e[hl]}</small></span></li>)}</ul>
        <div className="dg-gq"><b lang="de" dir="ltr">{c.q.de}</b>
            <div className="dg-gopts">{c.q.opts.map((o, i) => <button type="button" key={i} disabled={pick !== null && pick === c.q.ok} className={'dg-opt dg-gopt' + (pick === i ? (i === c.q.ok ? ' is-right' : ' is-wrong') : '')} onClick={() => setPick(i)} lang="de" dir="ltr">{o}</button>)}</div>
            {pick !== null && <small role="status">{pick === c.q.ok ? ({ en: 'Correct!', ar: 'صح!', de: 'Richtig!' })[lang] : ({ en: 'Not quite. Try again.', ar: 'لأ. جرّب تاني.', de: 'Nicht ganz. Versuch es nochmal.' })[lang]}</small>}
        </div>
    </li>;
}
function LevelGrammar({ level, lang }: { level: string; lang: Lang }) {
    const hl: 'en' | 'ar' = lang === 'ar' ? 'ar' : 'en';
    const tips = LESSONS.filter(l => levelOf(l) === level && l.tip);
    const pick = (t: Bi) => ((t as unknown as Record<string, string>)[lang] || t.en);
    if (GCARDS[level]) return <section id="dg-grammar"><ul className="dg-gcl">{GCARDS[level].map(c => <GramCard key={c.id} c={c} lang={lang} />)}</ul><p className="dg-hint">{xs('gNote', lang)}</p></section>;
    return <section id="dg-grammar">
        <h3 className="dg-h2">{xs('gOver', lang)}</h3>
        <div className="dg-vwrap" dir={lang === 'ar' ? 'rtl' : 'ltr'}><VerbGrammar lang={hl} level={level} /></div>
        {tips.length > 0 && <><h3 className="dg-h2">{xs('gTips', lang)}</h3>
            <ul className="dg-menu">{tips.map(l => <li key={l.id}><div className="dg-wrow"><span className="dg-mt"><small>{l.unit[lang]}</small><b>{pick(l.tip!.title as Bi)}</b><span>{pick(l.tip!.body as Bi)}</span></span></div></li>)}</ul></>}
        <p className="dg-hint">{xs('gNote', lang)}</p>
    </section>;
}
function VerbsPage({ lang, onBack }: { lang: Lang; onBack: () => void }) {
    const hl: 'en' | 'ar' = lang === 'ar' ? 'ar' : 'en';
    // Host mode: the verb browser is capped at the open levels (A1/A2 in
    // Phase 1) — level is never 'all'/B1/B2, and the in-browser level
    // switcher only offers the open levels. Full denylist + low-confidence
    // gloss handling is Phase 5.
    const levels = HOST ? openVerbLevels(!!(HOST && HOST.b1b2Open)) : undefined;
    return <main className="dg-main dg-set" id="dg-verbs">
        <button type="button" className="dg-link" onClick={onBack}>{lang === 'ar' ? '→ ' : '← '}{ns('back', lang)}</button>
        <h1 className="dg-h1">{xs('vAll', lang)}</h1>
        <div className="dg-vwrap" dir="ltr"><VerbList lang={hl} level={HOST ? 'A1' : 'all'} levels={levels} imageBase="/verb-img/" /></div>
    </main>;
}
// Placement intro when B1/B2 are closed: the test only covers A1–A2.
const plBtnSClosed = (lang: Lang) => lang === 'ar' ? '٣٠ سؤال لكل مستوى من A1 لـ A2، فيها استماع. بيقف لما المستوى يبقى صعب. تقدير بس.' : lang === 'de' ? '30 Fragen pro Niveau, A1 bis A2, mit Hören. Der Test endet, wenn ein Niveau zu schwer ist. Nur eine Schätzung.' : '30 questions per level, A1 to A2, with listening. It stops when a level is too hard. An estimate only.';
function LevelPick({ lang, onPick, b1b2Open }: { lang: Lang; onPick: (v: string) => void; b1b2Open?: boolean }) {
    const [mode, setMode] = useState<'home' | 'test' | 'res'>('home');
    const [bi, setBi] = useState(0);
    const [ans, setAns] = useState<Record<number, number>>({});
    const [miss, setMiss] = useState(false);
    const [sc, setSc] = useState<number[]>([]);
    // B1/B2 are closed in host mode (Phase 1): the chooser offers A1/A2
    // only, the placement test only runs the open blocks, and its result
    // never exceeds A2.
    const LVLS = useMemo(() => openLevels(b1b2Open), [b1b2Open]);
    const cnt = (v: string) => LESSONS.filter(l => levelOf(l) === v && !l.review).length;
    const block = useMemo(() => PLACE.map((p, g) => ({ p, g })).filter(x => x.p.l === LVLS[bi]), [bi, LVLS]);
    const order = (g: number, n: number) => Array.from({ length: n }, (_, j) => j).sort((x, y) => ((x * 7 + g * 3) % 5) - ((y * 7 + g * 3) % 5) || x - y);
    const top = () => { try { window.scrollTo(0, 0); } catch { /* ignore */ } };
    const grade = () => {
        if (block.some((_, k) => ans[k] === undefined)) { setMiss(true); return; }
        const n = block.reduce((s, x, k) => s + (ans[k] === 0 ? 1 : 0), 0); const ns2 = [...sc.slice(0, bi), n];
        setSc(ns2); setMiss(false);
        if (n >= PASS && bi < LVLS.length - 1) { setBi(bi + 1); setAns({}); top(); } else { setMode('res'); top(); }
    };
    const restart = () => { setMode('home'); setBi(0); setAns({}); setSc([]); setMiss(false); };
    if (mode === 'test') return <main className="dg-main dg-set" id="dg-place">
        <h1 className="dg-h1">{xs('plH', lang)}: {LVLS[bi]}</h1>
        <p className="dg-sub">{xs('plBlock', lang)} {bi + 1} / {LVLS.length}. {xs('plS', lang)}</p>
        {block.map((x, k) => <fieldset key={x.g} className="dg-pq"><legend><b>{k + 1}.</b> {x.p.a ? <span><span>{xs('plListen', lang)}</span> <Speaker k={x.p.a} big /></span> : <span dir="ltr">{x.p.q}</span>}</legend>
            {order(x.g, x.p.o.length).map(j => <label key={j} className="dg-pqo" dir="ltr"><input type="radio" name={'pq' + x.g} checked={ans[k] === j} onChange={() => setAns({ ...ans, [k]: j })} /> <span>{x.p.o[j]}</span></label>)}
        </fieldset>)}
        {miss && <p className="dg-hint dg-err" role="alert">{xs('answerAll2', lang)}</p>}
        <div className="dg-btns2"><button type="button" className="dg-pill" id="dg-place-go" onClick={grade}>{xs('plGo', lang)}</button><button type="button" className="dg-ghost" onClick={restart}>{xs('plBack', lang)}</button></div>
    </main>;
    if (mode === 'res') { const lv = capPlacementLevel(placeLevel(sc), b1b2Open); return <main className="dg-main dg-set" id="dg-place-res">
        <h1 className="dg-h1">{xs('plR', lang)}: {lv}</h1>
        <p className="dg-sub">{sc.map((n, k) => LEVELS[k] + ': ' + n + ' / 30').join(' · ')}</p>
        <div className="dg-btns2"><button type="button" className="dg-pill" id="dg-place-start" onClick={() => onPick(lv)}>{xs('plStart', lang)} {lv}</button>{lv !== 'A1' && <button type="button" className="dg-ghost" onClick={() => onPick('A1')}>{xs('zero', lang)}</button>}<button type="button" className="dg-ghost" onClick={restart}>{xs('plBack', lang)}</button></div>
    </main>; }
    return <main className="dg-main dg-set" id="dg-levelpick">
        <h1 className="dg-h1">{xs('lvlH', lang)}</h1>
        <ul className="dg-menu">
            <li><button type="button" id="dg-lv-zero" onClick={() => onPick('A1')}><span className="dg-mi" dir="ltr">A1</span><span className="dg-mt"><small>{xs('zeroS', lang)}</small><b>{xs('zero', lang)}</b></span></button></li>
            <li><button type="button" id="dg-lv-test" onClick={() => setMode('test')}><span className="dg-mi"><EM s="✏️" /></span><span className="dg-mt"><small>{b1b2Open ? xs('plBtnS', lang) : plBtnSClosed(lang)}</small><b>{xs('plBtn', lang)}</b></span></button></li>
        </ul>
        <h2 className="dg-h2">{xs('lvlOwn', lang)}</h2>
        <ul className="dg-menu">{LVLS.map(v => <li key={v}><button type="button" id={'dg-lv-' + v} onClick={() => onPick(v)}><span className="dg-mi" dir="ltr"><EM s={LVEM[v]} /></span><span className="dg-mt"><small>{xs('lvlD' + v, lang)}</small><b>{ns(v.toLowerCase(), lang)}</b></span><span className="dg-ms">{cnt(v)}</span></button></li>)}</ul>
    </main>;
}
function MenuTop({ lang, api, last, onStudents, onLetters, onVerbs, onVideos, onGames, onContinue }: { onVideos: () => void; onGames: () => void; lang: Lang; api: ProfApi; last?: string; onStudents: () => void; onLetters: () => void; onVerbs: () => void; onContinue: (id: string) => void }) {
    const cur = api.list.find(p => p.id === api.active) || api.list[0];
    const les = last ? LESSONS.find(l => l.id === last) : undefined; const st = last ? SETS.find(x => x.id === last) : undefined;
    const lt = les ? les.title[lang] : st ? hb(st.title, lang) : null;
    return <div className="dg-top2">
        {!HOST_HIDE_UI && <button type="button" className="dg-stuchip" id="dg-chip" onClick={onStudents}><EM s="👦" /> <span>{xs('who', lang)}: <b>{profName(cur, lang)}</b></span> <small>{xs('chg', lang)}</small></button>}
        {!HOST_HIDE_UI && <a className="dg-stuchip dg-sendchip" id="dg-send2" href={waLink(cur)} target="_blank" rel="noopener noreferrer">{xs('send', lang)}</a>}
        <button type="button" className="dg-lettersbtn" id="dg-lbtn" onClick={onLetters}><span className="dg-mi" dir="ltr"><EM s="🔤" /></span><span className="dg-mt"><b>{xs('lt', lang)}</b><small>{xs('lts', lang)}</small></span></button>
        <button type="button" className="dg-lettersbtn" id="dg-vbtn" onClick={onVerbs}><span className="dg-mi" dir="ltr"><EM s="📖" /></span><span className="dg-mt"><b>{xs('vAll', lang)}</b><small>{xs('vAllS', lang)}</small></span></button>
        <button type="button" className="dg-lettersbtn" id="dg-vidbtn" onClick={onVideos}><span className="dg-mi" dir="ltr"><EM s="▶" /></span><span className="dg-mt"><b>{lang === 'ar' ? 'فيديوهات القناة' : lang === 'de' ? 'Videos vom Kanal' : 'Channel videos'}</b><small>{lang === 'ar' ? 'حسب الصف' : lang === 'de' ? 'nach Klasse' : 'by grade'}</small></span></button>
        <button type="button" className="dg-lettersbtn" id="dg-gamebtn" onClick={onGames}><span className="dg-mi" dir="ltr"><EM s="🎮" /></span><span className="dg-mt"><b>{lang === 'ar' ? 'ألعاب تعليمية' : lang === 'de' ? 'Lernspiele' : 'Learning games'}</b><small>{lang === 'ar' ? 'حسب الصف' : lang === 'de' ? 'nach Klasse' : 'by grade'}</small></span></button>
        {lt && <button type="button" className="dg-lettersbtn" id="dg-resume" onClick={() => onContinue(last as string)}><span className="dg-mi"><span aria-hidden="true">▶</span></span><span className="dg-mt"><small>{xs('cont', lang)}</small><b>{lt}</b></span></button>}
    </div>;
}
function Menu({ level, open, t, lang, save, onPick, onSet, onCreator, top }: { top?: React.ReactNode; level: string; open: Set<string>; t: (k: string) => string; lang: Lang; save: Save; onPick: (id: string) => void; onSet: (id: string) => void; onCreator: () => void }) {
    const sets = SETS.filter(x => x.lv === level);
    const [sub, setSub] = useState<'lessons' | 'words' | 'verbs' | 'grammar'>('lessons');
    const tabs: ['lessons' | 'words' | 'verbs' | 'grammar', string][] = [['lessons', xs('tL', lang)], ['words', xs('tW', lang)], ['verbs', xs('tV', lang)], ['grammar', xs('tG', lang)]];
    const hl: 'en' | 'ar' = lang === 'ar' ? 'ar' : 'en';
    return <main className="dg-main">
        {top}
        <h2 className="dg-h2" id="dg-lvh">{ns(level.toLowerCase(), lang)}</h2>
        <div className="dg-seg dg-subtabs" role="tablist" aria-label={ns(level.toLowerCase(), lang)}>{tabs.map(([k, txt]) => <button key={k} type="button" role="tab" id={'dg-tab-' + k} aria-selected={sub === k} className={sub === k ? 'is-on' : ''} onClick={() => setSub(k)}><EM s={TABEM[k]} /><span>{txt}</span></button>)}</div>
        {sub === 'words' && <LevelWords level={level} lang={lang} />}
        {sub === 'verbs' && <div className="dg-vwrap" dir="ltr"><VerbList lang={hl} level={level as 'A1'} levels={HOST ? openVerbLevels(!!(HOST && HOST.b1b2Open)) : undefined} imageBase="/verb-img/" /></div>}
        {sub === 'grammar' && <LevelGrammar level={level} lang={lang} />}
        {sub === 'lessons' && <>
        <img className="dg-hero" src={scene} alt="Anna and Ben wave hello in a park" />
        <h1 className="dg-h1">{t('menuT')}</h1>
        <ul className="dg-menu">
            {LESSONS.filter(l => levelOf(l) === level).map(l => { const st = (save.bests || {})[l.id] || 0; const lk = !open.has(l.id); return <li key={l.id}><button type="button" className={lk ? 'dg-locked' : ''} disabled={lk} aria-disabled={lk} onClick={() => onPick(l.id)}>
                <span className="dg-mi"><EM s={lk ? '🔒' : l.emoji} /></span><span className="dg-mt"><small>{l.unit[lang]}{lk ? ' · ' + xs('lockedS', lang) : ''}</small><b>{l.title[lang]}</b></span><span className="dg-ms">{lk ? '' : '★'.repeat(st) + '☆'.repeat(3 - st)}</span></button></li>; })}
            <li><button type="button" onClick={onCreator}><span className="dg-mi"><EM s="✏️" /></span><span className="dg-mt"><small>{t('cr_menuS')}</small><b>{t('cr_menu')}</b></span></button></li>
        </ul>
        {sets.length > 0 && <><h2 className="dg-h2">{ns('setsH', lang)}</h2><ul className="dg-menu">{sets.map(x => { const st = (save.bests || {})[x.id] || 0; return <li key={x.id}><button type="button" onClick={() => onSet(x.id)}>
            <span className="dg-mi"><EM s={x.kind === 'listen' ? '🎧' : x.kind === 'read' ? '📖' : x.kind === 'write' ? '✍️' : '🗣'} /></span><span className="dg-mt"><small>{x.lv} · {ns(x.kind === 'listen' ? 'kListen' : x.kind === 'read' ? 'kRead' : x.kind === 'write' ? 'kWrite' : 'kSpeak', lang)}</small><b>{hb(x.title, lang)}</b></span><span className="dg-ms">{x.kind === 'speak' ? (st ? '✓' : '') : '★'.repeat(st) + '☆'.repeat(3 - st)}</span></button></li>; })}</ul></>}
        <p className="dg-soon"><EM s="🔒" /> {t('soon')}</p>
        <div className="dg-stats"><span><EM s="⚡" /> {save.xp} {t('xp')}</span></div>
        </>}
    </main>;
}

function SceneImg({ cls }: { cls: string }) {
    const c = LS.cur;
    // Photo scenes only where they match the topic (greetings, age, origin, family, food). Other lessons get a neutral emoji card.
    if (c.scene || ['l1', 'l2', 'l3'].includes(c.id)) return <img className={cls} src={SCENES[c.scene || 'meet']} alt="" />;
    if (HOST_HIDE_BRAND) return <div className={cls + ' dg-neutral'} aria-hidden="true"><span className="dg-neutral-emo">{c.emoji || '📘'}</span></div>;
    return <div className={cls + ' dg-neutral'} aria-hidden="true"><img className="dg-neutral-logo" src={logo} alt="" /></div>;
}

function Home({ t, save, onStart, onSkip, onBack }: { t: (k: string) => string; save: Save; onStart: () => void; onSkip: () => void; onBack: () => void }) {
    return <main className="dg-main">
        <SceneImg cls="dg-hero" />
        <div className="dg-eyebrow">{t('unit')}</div>
        <h1 className="dg-h1">{t('title')}</h1>
        <ol className="dg-steps"><li><span>1</span>{t('s1')}</li><li><span>2</span>{t('s2')}</li><li><span>3</span>{t('s3')}</li></ol>
        <button type="button" className="dg-cta" onClick={onStart}>{t('start')}</button>
        <div className="dg-stats"><span><EM s="⭐" /> {save.best}/3</span><span><EM s="⚡" /> {save.xp} {t('xp')}</span></div>
        <button type="button" className="dg-link" onClick={onSkip}>Skip to the games</button>
        <button type="button" className="dg-link" onClick={onBack}>{t('back')}</button>
    </main>;
}

function Watch({ t, lang, onNext }: { t: (k: string) => string; lang: Lang; onNext: () => void }) {
    const [show, setShow] = useState(true);
    const [idx, setIdx] = useState<number | null>(null);
    const playing = useRef(false);
    const seq = (i: number) => {
        if (!playing.current || i >= LS.cur.dialogue.length) { playing.current = false; setIdx(null); return; }
        setIdx(i); play(LS.cur.dialogue[i], () => setTimeout(() => seq(i + 1), 900), () => setTimeout(() => seq(i + 1), 300));
    };
    const toggle = () => { if (playing.current) { playing.current = false; stopAudio(); setIdx(null); } else { playing.current = true; seq(0); } };
    useEffect(() => () => { playing.current = false; stopAudio(); }, []);
    return <main className="dg-main">
        <Steps n={1} t={t} />
        <SceneImg cls="dg-scene" />
        <div className="dg-row">
            <button type="button" className="dg-pill" onClick={toggle}>{idx !== null ? '⏹ ' + t('stop') : '▶ ' + t('playAll')}</button>
            {!hideGl(lang) && <button type="button" className="dg-pill is-ghost" aria-pressed={show} onClick={() => setShow(!show)}><EM s={show ? '👁' : '🙈'} /></button>}
        </div>
        <ul className="dg-chat">
            {LS.cur.dialogue.map((id, i) => { const l = LINES[id]; return <li key={id} className={'dg-bub ' + (l.who === 'Anna' ? 'is-a' : 'is-b') + (idx === i ? ' is-live' : '')}>
                <button type="button" onClick={() => { playing.current = false; setIdx(i); play(id, () => setIdx(null), () => setIdx(null)); }} aria-label={'Play: ' + l.de}>
                    <small><EM s={l.who === 'Anna' ? '👧 Anna' : '👦 Ben'} /></small>
                    <b dir="ltr">{l.de}</b>
                    {show && !hideGl(lang) && <em>{gloss(l, lang)}</em>}
                </button></li>; })}
        </ul>
        <button type="button" className="dg-cta" onClick={onNext}>{t('next2')}</button>
    </main>;
}

function Steps({ n, t }: { n: number; t: (k: string) => string }) {
    return <div className="dg-stepbar">{[1, 2, 3].map(i => <span key={i} className={i === n ? 'is-on' : i < n ? 'is-done' : ''}>{t('s' + i)}</span>)}</div>;
}

function Learn({ t, lang, onNext }: { t: (k: string) => string; lang: Lang; onNext: () => void }) {
    const [heard, setHeard] = useState<string[]>([]);
    return <main className="dg-main">
        <Steps n={2} t={t} />
        <ul className="dg-cards">
            {LS.cur.words.map(id => { const w = WORDS[id]; return <li key={id}><button type="button" className={heard.includes(id) ? 'is-heard' : ''} onClick={() => { play(id); if (!heard.includes(id)) setHeard([...heard, id]); }}>
                <span className="dg-spk"><EM s="🔊" /></span><b dir="ltr">{w.de}</b>{!hideGl(lang) && <em>{gloss(w, lang)}</em>}</button></li>; })}
        </ul>
        <button type="button" className="dg-cta" onClick={onNext}>{t('next3')}</button>
    </main>;
}

type Item = Ex & { retry?: boolean; key: string };

const customLesson = (plan: Ex[]) => ({ id: 'custom', unit: { en: '', ar: '' }, title: { en: 'My game', ar: 'لعبتي' }, sub: { en: '', ar: '' }, s2: { en: '', ar: '' }, s3: { en: '', ar: '' }, emoji: '✏️', review: true, dialogue: [], words: [], match: [], plan, chat: [] }) as unknown as typeof LS.cur;

function Game({ t, lang, onDone, onQuit }: { t: (k: string) => string; lang: Lang; onDone: (won: boolean, xp: number, missed: Miss[]) => void; onQuit: () => void }) {
    const [queue, setQueue] = useState<Item[]>(() => LS.cur.plan.map((e, i) => ({ ...e, key: 'e' + i })));
    const [pos, setPos] = useState(0);
    const [xp, setXp] = useState(0);
    const missedRef = useRef<Miss[]>([]);
    const miss = (m: Miss) => { if (!missedRef.current.some(x => missKey(x) === missKey(m))) missedRef.current = [...missedRef.current, m]; };
    const [fb, setFb] = useState<null | { ok: boolean; answer: string }>(null);
    const total = LS.cur.plan.length;
    const item = queue[pos];
    const answered = (ok: boolean, answer: string, m: Miss) => {
        setFb({ ok, answer });
        if (ok) { setXp(x => x + (item.retry ? 5 : 10)); { let n = 0; const tick = () => { if (el && !el.paused && !el.ended && n++ < 24) autoRef.current = window.setTimeout(tick, 250); else advanceRef.current(); }; autoRef.current = window.setTimeout(tick, 1100); } }
        else {
            miss(m);
            if (!item.retry) setQueue(q => [...q, { ...item, retry: true, key: item.key + 'r' }]);
            window.clearTimeout(autoRef.current); autoRef.current = window.setTimeout(() => advanceRef.current(), 3000);
        }
    };
    const advance = () => {
        window.clearTimeout(autoRef.current);
        const wasOk = fb?.ok;
        setFb(null);
        if (pos + 1 >= queue.length) { onDone(true, xp + 20, missedRef.current); return; }
        setPos(pos + 1);
    };
    const autoRef = useRef<number>(0);
    const advanceRef = useRef<() => void>(() => undefined);
    advanceRef.current = advance;
    useEffect(() => () => window.clearTimeout(autoRef.current), []);
    const fbRef = useRef<HTMLDivElement>(null);
    useEffect(() => { if (fb) fbRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [fb]);
    const done = queue.filter((_, i) => i < pos).filter(q => !q.retry).length;
    return <main className="dg-main dg-game">
        <div className="dg-top">
            <button type="button" className="dg-x" aria-label={t('close')} onClick={onQuit}>✕</button>
            <div className="dg-bar"><i style={{ width: Math.min(100, ((pos + (fb?.ok ? 1 : 0)) / queue.length) * 100) + '%' }} /></div>
        </div>
        <div className="dg-count">{Math.min(done + 1, total)}/{total}{item.retry ? ' · ' + t('retry') : ''} · <EM s="⚡" /> {xp}</div>
        <section key={item.key} className="dg-q" data-ex={item.key}>
            {item.k === 'listen' && <ChoiceEx q={item.q ? item.q[lang] : t('listenQ')} audio={item.audio} options={item.options} answer={item.answer} fb={fb} onAnswer={a => answered(a === item.answer, item.answer, { k: 'heard', de: item.answer })} />}
            {item.k === 'img' && <ChoiceEx q={t(item.q || 'imgQ')} img={IMGS[item.img]} options={item.options} answer={item.answer} fb={fb} onAnswer={a => answered(a === item.answer, item.answer, { k: 'img', img: item.img, de: item.answer })} />}
            {item.k === 'reply' && <ReplyEx t={t} lang={lang} item={item} fb={fb} onAnswer={a => answered(a === item.answer, item.answer, { k: 'reply', line: item.line, de: item.answer })} />}
            {item.k === 'build' && <BuildEx t={t} lang={lang} item={item} fb={fb} onAnswer={(ok, ans) => answered(ok, ans, { k: 'build', line: item.line })} />}
            {item.k === 'match' && <MatchEx t={t} lang={lang} fb={fb} onAnswer={(ok) => answered(ok, '', { k: 'match' })} />}
            {item.k === 'tf' && <TfEx t={t} item={item} fb={fb} lang={lang} onAnswer={ok => answered(ok, item.truth ? t('cr_true') : t('cr_false'), { k: 'tf', de: item.truth ? item.de + ' = ' + item.mean : item.de + ' ≠ ' + item.mean })} />}
            {item.k === 'missing' && <TypeEx t={t} lang={lang} mode="missing" item={item} fb={fb} onAnswer={ok => answered(ok, item.word, { k: 'missing', de: item.word })} />}
            {item.k === 'spell' && <TypeEx t={t} lang={lang} mode="spell" item={item} fb={fb} onAnswer={ok => answered(ok, item.word, { k: 'spell', de: item.word })} />}
            {item.k === 'odd' && <ChoiceEx q={t('cr_oddq')} options={item.options} answer={item.answer} fb={fb} onAnswer={a => answered(a === item.answer, item.answer, { k: 'odd', de: item.answer })} />}
            {item.k === 'sent' && <BuildEx t={t} lang={lang} item={{ k: 'build', line: '', tokens: item.sentence.split(' '), extra: [] }} custom={item} fb={fb} onAnswer={(ok, ans) => answered(ok, ans, { k: 'sent', de: item.sentence })} />}
            {item.k === 'read' && <><p className="dg-text" dir="ltr" lang="de">{item.text}</p><ChoiceEx q={item.q[lang]} options={item.options} answer={item.answer} fb={fb} onAnswer={a => answered(a === item.answer, item.answer, { k: 'read', de: item.answer })} /></>}
            {item.k === 'write' && <WriteEx t={t} lang={lang} item={item} fb={fb} onAnswer={ok => answered(ok, item.answers[0], { k: 'write', de: item.answers[0] })} />}
            {item.k === 'form' && <FormEx t={t} item={item} fb={fb} onAnswer={ok => answered(ok, item.card.name + ', ' + item.card.age + ', ' + item.card.city + ', ' + item.card.country, { k: 'form', de: item.card.name + ', ' + item.card.age + ', ' + item.card.city + ', ' + item.card.country })} />}
            {item.k === 'message' && <MessageEx t={t} lang={lang} item={item} fb={fb} onAnswer={ok => answered(ok, item.model, { k: 'message', de: item.model })} />}
            {item.k === 'gap' && <><p className="dg-text dg-gap" dir="ltr" lang="de">{item.before} <span className="dg-blank-s">{fb ? item.answer : '____'}</span>{item.after}</p><ChoiceEx q={t('cr_gapq')} options={item.options} answer={item.answer} fb={fb} onAnswer={a => answered(a === item.answer, item.answer, { k: 'gap', de: (item.before + ' ' + item.answer + item.after).trim(), note: item.note[lang] })} />{fb && <p className="dg-hint" dir="auto">{item.note[lang]}</p>}</>}
            {item.k === 'chat' && <ChatEx t={t} lang={lang} fb={fb} onHeart={(m) => { miss(m); }} onFinish={ok => answered(ok, '', { k: 'match' })} />}
        </section>
        {fb && <div ref={fbRef} className={'dg-fb ' + (fb.ok ? 'is-ok' : 'is-bad')} role="status">
            <div><b>{fb.ok ? t('right') : (t('wrong') + (fb.answer ? ' ' + fb.answer : ''))}</b></div>
            {!fb.ok && <button type="button" className="dg-cta" onClick={advance}>{t('cont')}</button>}
        </div>}
    </main>;
}

function ChoiceEx({ q, audio, img, options, answer, fb, onAnswer }: { q: string; audio?: string; img?: string; options: string[]; answer: string; fb: null | { ok: boolean }; onAnswer: (a: string) => void }) {
    const opts = useMemo(() => shuffle(options), [options]);
    const [pick, setPick] = useState<string | null>(null);
    useEffect(() => { if (audio) play(audio); }, [audio]);
    return <>
        <h2 className="dg-qt">{q}</h2>
        {audio && <div className="dg-center"><Speaker k={audio} big /></div>}
        {img && <img className="dg-qimg" src={img} alt="Scene to name" />}
        <div className="dg-opts">
            {opts.map(o => <button type="button" key={o} disabled={!!fb} className={'dg-opt' + (fb && o === answer ? ' is-right' : '') + (fb && pick === o && o !== answer ? ' is-wrong' : '')}
                onClick={() => { setPick(o); play(AUDIO_BY_TEXT[o]); onAnswer(o); }}><bdi dir="ltr">{o}</bdi></button>)}
        </div>
    </>;
}

function ReplyEx({ t, lang, item, fb, onAnswer }: { t: (k: string) => string; lang: Lang; item: Extract<Ex, { k: 'reply' }>; fb: null | { ok: boolean }; onAnswer: (a: string) => void }) {
    const l = LINES[item.line];
    const opts = useMemo(() => shuffle(item.options), [item]);
    const [pick, setPick] = useState<string | null>(null);
    useEffect(() => { play(item.line); }, [item.line]);
    return <>
        <h2 className="dg-qt">{t('replyQ')}</h2>
        <div className="dg-chat"><div className="dg-bub is-a"><button type="button" onClick={() => play(item.line)}><small><EM s="👧 Anna 🔊" /></small><b>{l.de}</b>{!hideGl(lang) && <em>{gloss(l, lang)}</em>}</button></div></div>
        <div className="dg-opts">
            {opts.map(o => <button type="button" key={o} disabled={!!fb} className={'dg-opt' + (fb && o === item.answer ? ' is-right' : '') + (fb && pick === o && o !== item.answer ? ' is-wrong' : '')}
                onClick={() => { setPick(o); play(AUDIO_BY_TEXT[o]); onAnswer(o); }}><bdi dir="ltr">{o}</bdi></button>)}
        </div>
    </>;
}

function BuildEx({ t, lang, item, fb, onAnswer, custom }: { custom?: Extract<Ex, { k: 'sent' }>; t: (k: string) => string; lang: Lang; item: Extract<Ex, { k: 'build' }>; fb: null | { ok: boolean }; onAnswer: (ok: boolean, ans: string) => void }) {
    const l = LINES[item.line];
    const bank = useMemo(() => (custom ? custom.tokens : shuffle([...item.tokens, ...item.extra])).map((w, i) => ({ w, i })), [item]);
    const [chosen, setChosen] = useState<number[]>([]);
    const words = chosen.map(i => bank.find(b => b.i === i)!.w);
    const answer = item.tokens.join(' ');
    return <>
        <h2 className="dg-qt">{custom ? t('cr_sentq') : t('buildQ')}</h2>
        {custom ? <div className="dg-center"><Speaker k={'say:' + custom.sentence} big /></div> : <p className="dg-target">“{gloss(l, lang)}”</p>}
        <div dir="ltr" className="dg-tray" aria-label="Your sentence">
            {words.length === 0 && <span className="dg-ph">…</span>}
            {chosen.map(i => <button type="button" key={i} disabled={!!fb} className="dg-tok is-in" onClick={() => setChosen(chosen.filter(c => c !== i))}>{bank.find(b => b.i === i)!.w}</button>)}
        </div>
        <div dir="ltr" className="dg-bank">
            {bank.map(b => <button type="button" key={b.i} disabled={!!fb || chosen.includes(b.i)} className={'dg-tok' + (chosen.includes(b.i) ? ' is-used' : '')} onClick={() => setChosen([...chosen, b.i])}>{b.w}</button>)}
        </div>
        {!fb && <button type="button" className="dg-cta" disabled={words.length === 0} onClick={() => { const ok = custom ? normSent(words.join(' ')) === normSent(answer) : words.join(' ') === answer; play(custom ? 'say:' + custom.sentence : item.line); onAnswer(ok, answer); }}>{t('check')}</button>}
    </>;
}

function TfEx({ t, item, fb, lang, onAnswer }: { t: (k: string) => string; lang: Lang; item: Extract<Ex, { k: 'tf' }>; fb: null | { ok: boolean }; onAnswer: (ok: boolean) => void }) {
    const [pick, setPick] = useState<boolean | null>(null);
    useEffect(() => { play('say:' + item.de); }, [item.de]);
    return <>
        <h2 className="dg-qt">{t('cr_tfq')}</h2>
        <div className="dg-center"><Speaker k={'say:' + item.de} big /></div>
        <p className="dg-target"><bdi dir="ltr">{item.de}</bdi> = <bdi dir="auto">{item.mean}</bdi></p>
        <div className="dg-opts">
            {[true, false].map(v => <button type="button" key={String(v)} disabled={!!fb} className={'dg-opt' + (fb && v === item.truth ? ' is-right' : '') + (fb && pick === v && v !== item.truth ? ' is-wrong' : '')} onClick={() => { setPick(v); onAnswer(v === item.truth); }}>{v ? '✔ ' + t('cr_true') : '✘ ' + t('cr_false')}</button>)}
        </div>
    </>;
}

function TypeEx({ t, lang, mode, item, fb, onAnswer }: { t: (k: string) => string; lang?: Lang; mode: 'missing' | 'spell'; item: { word: string; mean: string; idx?: number; audio?: string }; fb: null | { ok: boolean }; onAnswer: (ok: boolean) => void }) {
    const [v, setV] = useState('');
    const chars = [...item.word];
    const shown = mode === 'missing' ? chars.map((c, i) => (i === item.idx ? '_' : c)).join('') : '';
    const check = () => {
        if (!v.trim() || fb) return;
        const ok = mode === 'missing' ? norm(v) === norm(chars[item.idx!]) || norm(v) === norm(item.word) : norm(v) === norm(item.word);
        play(item.audio || 'say:' + item.word); onAnswer(ok);
    };
    return <>
        <h2 className="dg-qt">{t(mode === 'missing' ? 'cr_missq' : 'cr_spellq')}</h2>
        <div className="dg-center"><Speaker k={item.audio || 'say:' + item.word} big /></div>
        <p className="dg-target"><bdi dir="auto">{lang === 'ar' && item.audio && WORDS[item.audio] ? WORDS[item.audio].ar : item.mean}</bdi></p>
        {mode === 'missing' && <p className="dg-blank" dir="ltr">{shown}</p>}
        <input className="dg-type" dir="ltr" lang="de" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-label={t('cr_missq')} disabled={!!fb} maxLength={mode === 'missing' ? 2 : 30} value={v} onChange={e => setV(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') check(); }} />
        <p className="dg-hint">{t('cr_hint').split('|')[0]}<br /><bdi dir="ltr">{t('cr_hint').split('|')[1]}</bdi></p>
        {!fb && <button type="button" className="dg-cta" disabled={!v.trim()} onClick={check}>{t('check')}</button>}
    </>;
}

function WriteEx({ t, lang, item, fb, onAnswer }: { t: (k: string) => string; lang: Lang; item: { prompt: { en: string; ar: string }; answers: string[]; audio?: string }; fb: null | { ok: boolean }; onAnswer: (ok: boolean) => void }) {
    const [v, setV] = useState('');
    const check = () => {
        if (!v.trim() || fb) return;
        const ok = item.answers.some(a => normSent(a) === normSent(v));
        play(item.audio || 'say:' + item.answers[0]); onAnswer(ok);
    };
    return <>
        <h2 className="dg-qt">{t('cr_writeq')}</h2>
        <p className="dg-target"><bdi dir="auto">{item.prompt[lang]}</bdi></p>
        <textarea className="dg-type dg-write" rows={2} dir="ltr" lang="de" autoCapitalize="sentences" autoCorrect="off" spellCheck={false} aria-label={t('cr_writeq')} disabled={!!fb} maxLength={80} value={v} onChange={e => setV(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); check(); } }} />
        <p className="dg-hint">{t('cr_writeh')}</p>
        {!fb && <button type="button" className="dg-cta" disabled={!v.trim()} onClick={check}>{t('check')}</button>}
    </>;
}

function MessageEx({ t, lang, item, fb, onAnswer }: { t: (k: string) => string; lang: Lang; item: { prompt: { en: string; ar: string }; points: { label: { en: string; ar: string }; any: string[] }[]; model: string; min: number; audio?: string }; fb: null | { ok: boolean }; onAnswer: (ok: boolean) => void }) {
    const [v, setV] = useState('');
    const [res, setRes] = useState<null | { found: boolean[]; words: number }>(null);
    const check = () => {
        if (!v.trim() || res) return;
        const hay = ' ' + normSent(v) + ' ';
        const found = item.points.map(p => p.any.some(w => hay.includes(' ' + normSent(w) + ' ')));
        setRes({ found, words: normSent(v).split(' ').filter(Boolean).length });
        play(item.audio || 'say:' + item.model);
    };
    const ok = !!res && res.found.every(Boolean) && res.words >= item.min;
    return <>
        <h2 className="dg-qt">{t('cr_msgq')}</h2>
        <p className="dg-target"><bdi dir="auto">{item.prompt[lang]}</bdi></p>
        <ul className="dg-pts" dir="auto">{item.points.map((p, i) => <li key={i} className={res ? (res.found[i] ? 'dg-pt-ok' : 'dg-pt-no') : ''}>{res ? (res.found[i] ? '✔ ' : '✘ ') : '• '}<bdi dir="auto">{p.label[lang]}</bdi>{res ? ' · ' + t(res.found[i] ? 'cr_msgf' : 'cr_msgm') : ''}</li>)}</ul>
        <textarea className="dg-type dg-msg" rows={4} dir="ltr" lang="de" autoCapitalize="sentences" autoCorrect="off" spellCheck={false} aria-label={t('cr_msgq')} disabled={!!res || !!fb} maxLength={240} value={v} onChange={e => setV(e.target.value)} />
        {!res && <p className="dg-hint">{t('cr_msgh')}</p>}
        {res && <div className="dg-card" dir="auto">{res.words < item.min && <p>{t('cr_msgs')}</p>}<p><b>{t('cr_msgp')}:</b> <bdi dir="ltr" lang="de">{item.model}</bdi></p><p className="dg-hint">{t('cr_msgn')}</p></div>}
        {!res && <button type="button" className="dg-cta" disabled={!v.trim()} onClick={check}>{t('check')}</button>}
        {res && !fb && <button type="button" className="dg-cta" ref={el => { if (el) el.scrollIntoView({ block: 'nearest' }); }} onClick={() => onAnswer(ok)}>{t('cont')}</button>}
    </>;
}

function FormEx({ t, item, fb, onAnswer }: { t: (k: string) => string; item: { card: { name: string; age: string; city: string; country: string } }; fb: null | { ok: boolean }; onAnswer: (ok: boolean) => void }) {
    const [f, setF] = useState({ name: '', age: '', city: '', country: '' });
    const rows: [keyof typeof f, string, string][] = [['name', 'Name', 'cr_cardn'], ['age', 'Alter', 'cr_carda'], ['city', 'Wohnort', 'cr_cardc'], ['country', 'Land', 'cr_cardl']];
    const full = rows.every(([k]) => f[k].trim());
    const check = () => { if (!full || fb) return; const ok = rows.every(([k]) => norm(f[k]) === norm(item.card[k])); onAnswer(ok); };
    return <>
        <h2 className="dg-qt">{t('cr_formq')}</h2>
        <div className="dg-card" dir="auto">{rows.map(([k, , lk]) => <p key={k}><b>{t(lk)}:</b> <bdi dir="ltr">{item.card[k]}</bdi></p>)}</div>
        <div className="dg-form" dir="ltr">{rows.map(([k, de]) => <label key={k}><span lang="de">{de}</span><input className="dg-type dg-field" dir="ltr" lang="de" autoCorrect="off" spellCheck={false} data-f={k} disabled={!!fb} maxLength={30} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>)}</div>
        {!fb && <button type="button" className="dg-cta" disabled={!full} onClick={check}>{t('check')}</button>}
    </>;
}

const ltrRuns = (s: string) => s.split(/([A-Za-zÄÖÜäöüß]+(?:[ -][A-Za-zÄÖÜäöüß]+)*(?:\/[A-Za-zÄÖÜäöüß]+)?)/).map((p, i) => i % 2 ? <bdi key={i} dir="ltr" lang="de">{p}</bdi> : p);

function Tip({ t, lang, onNext }: { t: (k: string) => string; lang: Lang; onNext: () => void }) {
    const tip = LS.cur.tip!;
    return <main className="dg-main dg-tipv">
        <h2 className="dg-qt"><EM s="💡" /> {t('cr_tip')}</h2>
        <h3 className="dg-tiptitle" dir="auto">{ltrRuns(tip.title[lang])}</h3>
        <p className="dg-tipbody" dir="auto">{ltrRuns(tip.body[lang])}</p>
        <div className="dg-tiprows">{tip.rows.map(r => <div key={r.de} className="dg-tiprow"><button type="button" className="dg-tipde" dir="ltr" lang="de" onClick={() => play('say:' + r.de.split('→').pop()!.trim())}>{r.de}</button><span dir="auto">{lang === 'ar' ? r.ar : r.en}</span></div>)}</div>
        <button type="button" className="dg-cta dg-tipgo" onClick={onNext}>{t('cr_tipgo')}</button>
    </main>;
}

function MatchEx({ t, lang, fb, onAnswer }: { t: (k: string) => string; lang: Lang; fb: null | { ok: boolean }; onAnswer: (ok: boolean) => void }) {
    const left = useMemo(() => shuffle(LS.cur.match), []);
    const right = useMemo(() => shuffle(LS.cur.match), []);
    const [sel, setSel] = useState<string | null>(null);
    const [done, setDone] = useState<string[]>([]);
    const [bad, setBad] = useState<string | null>(null);
    const [errs, setErrs] = useState(0);
    const [secs, setSecs] = useState(0);
    const finished = done.length === LS.cur.match.length;
    useEffect(() => { if (finished || fb) return; const h = setInterval(() => setSecs(s => s + 1), 1000); return () => clearInterval(h); }, [finished, fb]);
    useEffect(() => { if (finished && !fb) setTimeout(() => onAnswer(errs <= 2), 500); }, [finished]);
    const tapL = (id: string) => { if (done.includes(id) || fb) return; play(id); setSel(id); };
    const tapR = (id: string) => {
        if (done.includes(id) || !sel || fb) return;
        if (sel === id) { setDone([...done, id]); setSel(null); }
        else { setErrs(e => e + 1); setBad(id); setTimeout(() => setBad(null), 500); }
    };
    return <>
        <h2 className="dg-qt">{t('matchQ')}</h2>
        <div className="dg-timer"><EM s="⏱" /> {secs}s · ✕ {errs}</div>
        <div className="dg-match">
            <div>{left.map(id => <button type="button" key={id} disabled={done.includes(id)} className={'dg-m' + (sel === id ? ' is-sel' : '') + (done.includes(id) ? ' is-ok' : '')} onClick={() => tapL(id)}>{WORDS[id].de} <EM s="🔊" /></button>)}</div>
            <div>{right.map(id => <button type="button" key={id} disabled={done.includes(id)} className={'dg-m' + (bad === id ? ' is-bad' : '') + (done.includes(id) ? ' is-ok' : '')} onClick={() => tapR(id)}>{gloss(WORDS[id], lang)}</button>)}</div>
        </div>
    </>;
}

function ChatEx({ t, lang, fb, onHeart, onFinish }: { t: (k: string) => string; lang: Lang; fb: null | { ok: boolean }; onHeart: (m: Miss) => void; onFinish: (ok: boolean) => void }) {
    const [turn, setTurn] = useState(0);
    const [log, setLog] = useState<{ who: 'A' | 'B'; de: string; en: string; ar: string }[]>([]);
    const [errs, setErrs] = useState(0);
    const [bad, setBad] = useState<string | null>(null);
    const opts = useMemo(() => (turn < LS.cur.chat.length ? shuffle(LS.cur.chat[turn].options) : []), [turn]);
    const scroll = useRef<HTMLDivElement>(null);
    useEffect(() => { if (turn < LS.cur.chat.length) { const l = LINES[LS.cur.chat[turn].line]; setLog(g => [...g, { ...l, who: 'A' as const }]); play(LS.cur.chat[turn].line); } }, [turn]);
    useEffect(() => { scroll.current?.scrollTo({ top: 9999 }); }, [log]);
    const pick = (o: string) => {
        const c = LS.cur.chat[turn];
        if (o === c.answer) {
            const next = c.reply;
            setLog(g => [...g, { ...LINES[next], who: 'B' as const }]); setBad(null);
            if (turn + 1 >= LS.cur.chat.length) { setTurn(turn + 1); setTimeout(() => onFinish(true), 600); } else setTimeout(() => setTurn(turn + 1), 700);
            play(next);
        } else { setErrs(e => e + 1); setBad(o); onHeart({ k: 'chat', line: c.line, de: c.answer }); }
    };
    return <>
        <h2 className="dg-qt">{t('chatQ')}</h2>
        <div className="dg-chat dg-live" ref={scroll}>
            {log.map((m, i) => <div key={i} className={'dg-bub ' + (m.who === 'A' ? 'is-a' : 'is-b')}><div><small><EM s={m.who === 'A' ? '👧 Anna' : '👦 Ben'} /></small><b>{m.de}</b>{!hideGl(lang) && <em>{gloss(m, lang)}</em>}</div></div>)}
        </div>
        {turn < LS.cur.chat.length && !fb && <div className="dg-opts">
            {opts.map(o => <button type="button" key={o} className={'dg-opt' + (bad === o ? ' is-wrong' : '')} onClick={() => pick(o)}><bdi dir="ltr">{o}</bdi></button>)}
        </div>}
    </>;
}

const missView = (m: Miss, l: Lang, t: (k: string) => string) => {
    const ak = (de: string) => AUDIO_BY_TEXT[de] || AUDIO_BY_TEXT[de.replace(/[!.]/g, '')];
    if (m.k === 'heard') return { q: t('missHeard'), qd: 'auto' as const, a: <bdi dir="ltr">{withGloss(m.de!, l)}</bdi>, k: ak(m.de!) };
    if (m.k === 'tf' || m.k === 'missing' || m.k === 'spell' || m.k === 'odd' || m.k === 'sent' || m.k === 'read' || m.k === 'write' || m.k === 'form' || m.k === 'gap' || m.k === 'message') return { q: t('miss_' + m.k), qd: 'auto' as const, a: <bdi dir="ltr">{m.de}</bdi>, k: m.k === 'odd' || m.k === 'read' || m.k === 'form' || m.k === 'message' ? undefined : 'say:' + (m.de || '').split(' = ')[0] };
    if (m.k === 'build') { const L = LINES[m.line!]; return { q: gloss(L, l), qd: 'auto' as const, a: <bdi dir="ltr">{L.de}</bdi>, k: ak(L.de) }; }
    if (m.k === 'img') return { q: <>{t('missPic')} <img className="dg-mini" src={IMGS[m.img!]} alt="" /></>, qd: 'auto' as const, a: <bdi dir="ltr">{withGloss(m.de!, l)}</bdi>, k: ak(m.de!) };
    if (m.k === 'chat' || m.k === 'reply') return { q: <>{l === 'ar' ? 'آنا: ' : 'Anna: '}<bdi dir="ltr">{LINES[m.line!].de}</bdi></>, qd: 'auto' as const, a: <bdi dir="ltr">{withGloss(m.de!, l)}</bdi>, k: ak(m.de!) };
    return { q: t('missPairs'), qd: 'auto' as const, a: <>{LS.cur.match.map(id => <span key={id} className="dg-pr"><bdi dir="ltr">{WORDS[id].de}</bdi> = <bdi dir="auto">{gloss(WORDS[id], l)}</bdi></span>)}</>, k: undefined };
};
function SendResult({ t, o }: { t: (k: string) => string; o: { won: boolean; xp: number; missed: { k: string; de?: string }[]; stars: number } }) {
    const [name, setName] = useState('');
    const go = () => {
        const txt = 'Deutsch spielen: ' + (name.trim() || '?') + '\n' + (o.won ? '✔' : '✘') + ' ' + '★'.repeat(o.stars) + '☆'.repeat(3 - o.stars) + ' · ⚡ ' + o.xp + '\n' + (o.missed.length ? 'Fehler: ' + o.missed.map(m => m.k + ': ' + (m.de || '')).join(' | ') : 'Keine Fehler');
        window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank');
    };
    return <div className="dg-send"><input dir="auto" placeholder={t('cr_name')} aria-label={t('cr_name')} maxLength={30} value={name} onChange={e => setName(e.target.value)} /><button type="button" className="dg-ghost" onClick={go}>📲 {t('cr_send')}</button></div>;
}
function End({ t, lang, o, onAgain, onHome, onNext }: { t: (k: string) => string; lang: Lang; o: { won: boolean; xp: number; missed: Miss[]; stars: number }; onAgain: () => void; onHome: () => void; onNext?: () => void }) {
    return <main className="dg-main dg-end">
        <div className="dg-bigstars" aria-label={o.stars + ' stars'}>{[1, 2, 3].map(i => <span key={i} className={i <= o.stars ? 'is-on' : ''}>★</span>)}</div>
        <h1 className="dg-h1">{o.won ? t('won') : t('lost')}</h1>
        {o.won && <p className="dg-sub"><EM s="⚡" /> {o.xp} {t('xp')}</p>}
        {o.missed.length ? <div className="dg-rev"><b>{t('review')}</b><ul>{o.missed.map(m => { const r = missView(m, lang, t); return <li key={missKey(m)}><small>{r.q}</small><b>{r.a}</b>{r.k && <Speaker k={r.k} />}</li>; })}</ul></div> : o.won ? <p className="dg-sub">{t('perfect')}</p> : null}
        {LS.cur.id === 'custom' && <SendResult t={t} o={o} />}
        {onNext && <button type="button" className="dg-cta" onClick={onNext}>{t('nextLesson')} ▶</button>}
        <button type="button" className={onNext ? 'dg-ghost' : 'dg-cta'} onClick={onAgain}>{t('again')}</button>
        <button type="button" className="dg-link" onClick={onHome}>{t('allLessons')}</button>
        {!onNext && LS.cur.id !== 'custom' && <p className="dg-soon"><EM s="🔒" /> {t('soon')}</p>}
    </main>;
}
