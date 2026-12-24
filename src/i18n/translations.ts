// Bundle team E (2026-12-23): translations split by language so the
// entry chunk parses only the Arabic pack; en/de load on demand.
// Barrel preserving the original API for tests/full importers.
// Production entry code must NOT import this barrel statically
// (it re-merges all three language packs into the entry chunk);
// AppContext imports translationsAr + dynamic en/de instead.
import type { AppLanguage } from '../types';
import type { TranslationKey } from './translationTypes';
import { arTranslations } from './translationsAr';
import { enTranslations } from './translationsEn';
import { deTranslations } from './translationsDe';

export type { TranslationKey } from './translationTypes';
export { arTranslations } from './translationsAr';
export { enTranslations } from './translationsEn';
export { deTranslations } from './translationsDe';

export const translations: Record<AppLanguage, Record<TranslationKey, string>> = {
  ar: arTranslations,
  en: enTranslations,
  de: deTranslations,
};
