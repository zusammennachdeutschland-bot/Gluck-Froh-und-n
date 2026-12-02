export interface Conjugation {
  input: string; inf: string; refl: boolean; aux: 'sein' | 'haben'; pp: string; sep: string;
  partizip1: string; infPerfekt: string; en: string;
  source: 'wiktionary' | 'table' | 'rule';   // 'rule' = rule-based guess, not checked
  notes: string[];
  forms: Record<string, string[]>;            // tense id -> lines (6 persons; imperativ: du, ihr, Sie, wir)
}
export const TENSES: [string, string[]][];
export const PRON: string[];
export const REFL: string[];
export const IRREGULAR: string[];
export function setData(rows: any[][]): void;
export function conjugate(input: string): Conjugation | null;
export function allVerbs(): string[];
declare const api: any; export default api;
