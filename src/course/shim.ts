import React, { useCallback, useState } from 'react';
// Storage check: write, read back, remove. Returns '' when storage works, else a reason code.
const probe = (): string => {
    try {
        const k = 'dg-probe';
        localStorage.setItem(k, '1');
        const ok = localStorage.getItem(k) === '1';
        localStorage.removeItem(k);
        return ok ? '' : 'readback';
    } catch { return 'blocked'; }
};
export function useLocalState<T>(key: string, initial: T): [T, (v: T) => void, { ready: boolean; message: string }] {
    const [err, setErr] = useState<string>(() => probe());
    const [v, setV] = useState<T>(() => { try { const s = localStorage.getItem(key); return s ? (JSON.parse(s) as T) : initial; } catch { return initial; } });
    const set = useCallback((n: T) => {
        // Phase 2: progress also syncs to Firestore (POST
        // /api/parent/course-progress, best-result-only, on completion).
        // Until then localStorage is the only store — nothing leaves the
        // device except the WhatsApp share buttons the child taps.
        setV(n);
        try {
            const s = JSON.stringify(n);
            localStorage.setItem(key, s);
            if (localStorage.getItem(key) !== s) setErr('readback');
        } catch { setErr('blocked'); }
    }, [key]);
    return [v, set, { ready: true, message: err }];
}
export const FileRouter = ({ children }: { children: React.ReactNode }) => children;
