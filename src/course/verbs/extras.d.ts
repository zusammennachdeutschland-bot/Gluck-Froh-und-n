export const AR: Record<string, string>;
export const EMOJI: Record<string, string>;
export interface Lesson { level: 'A1'|'A2'|'B1'|'B2'; id: string; en: string; ar: string; body: { en: string[]; ar: string[] } }
export const LESSONS: Lesson[];
