import React from 'react';
import i0 from './emo/1f50a.png';
import i1 from './emo/270f.png';
import i2 from './emo/1f512.png';
import i3 from './emo/26a1.png';
import i4 from './emo/2b50.png';
import i5 from './emo/1f441.png';
import i6 from './emo/1f648.png';
import i7 from './emo/1f467.png';
import i8 from './emo/1f466.png';
import i9 from './emo/23f1.png';
import i10 from './emo/2764.png';
import i99 from './emo/1f4a1.png';
import i11 from './emo/1f44b.png';
import i12 from './emo/1f522.png';
import i13 from './emo/1f30d.png';
import i14 from './emo/1f3a8.png';
import i15 from './emo/1f34e.png';
import i16 from './emo/1f51f.png';
import i17 from './emo/1f4c5.png';
import i18 from './emo/1f3e0.png';
import i19 from './emo/1f468-200d-1f469-200d-1f467.png';
import n1f524 from './emo/1f524.png';
import n1f4d6 from './emo/1f4d6.png';
import n1f9d2 from './emo/1f9d2.png';
import n2699 from './emo/2699.png';
import n1f331 from './emo/1f331.png';
import n1f33f from './emo/1f33f.png';
import n1f333 from './emo/1f333.png';
import n1f680 from './emo/1f680.png';
import n1f4da from './emo/1f4da.png';
import n1f4ac from './emo/1f4ac.png';
import n1f3c3 from './emo/1f3c3.png';
import n1f9e9 from './emo/1f9e9.png';
import n1f4dd from './emo/1f4dd.png';
const MAP: Record<string, string> = {
    '🔊': i0,
    '🔤': n1f524,
    '📖': n1f4d6,
    '🧒': n1f9d2,
    '⚙': n2699,
    '🌱': n1f331,
    '🌿': n1f33f,
    '🌳': n1f333,
    '🚀': n1f680,
    '📚': n1f4da,
    '💬': n1f4ac,
    '🏃': n1f3c3,
    '🧩': n1f9e9,
    '📝': n1f4dd,

    '✏': i1,
    '🔒': i2,
    '⚡': i3,
    '⭐': i4,
    '👁': i5,
    '🙈': i6,
    '👧': i7,
    '👦': i8,
    '⏱': i9,
    '❤': i10,
    '👋': i11,
    '🔢': i12,
    '🌍': i13,
    '🎨': i14,
    '🍎': i15,
    '🔟': i16,
    '📅': i17,
    '🏠': i18,
    '💡': i99,
    '👨‍👩‍👧': i19,
};
const KEYS = Object.keys(MAP).sort((a, b) => b.length - a.length);
const RE = new RegExp('(' + KEYS.join('|') + ')\\uFE0F?', 'g');
export function EM({ s }: { s: string }) {
    const out: React.ReactNode[] = []; let last = 0; let m: RegExpExecArray | null; RE.lastIndex = 0;
    while ((m = RE.exec(s))) { if (m.index > last) out.push(s.slice(last, m.index)); out.push(<img key={m.index} className="dg-emo" src={MAP[m[1]]} alt="" aria-hidden="true" />); last = m.index + m[0].length; }
    if (last < s.length) out.push(s.slice(last));
    return <>{out}</>;
}
