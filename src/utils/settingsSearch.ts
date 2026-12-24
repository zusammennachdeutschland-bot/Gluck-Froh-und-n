// Settings search matching with Arabic normalization (ة/ه, ي/ى, إ/ا)
// so "الاعدادات" finds "الإعدادات" and "مدرسه" finds "مدرسة".
export function normalizeSettingsSearchText(value: string): string {
  return (value || '')
    .toLowerCase()
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[إأآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface SettingsSearchableItem {
  title: string;
  description: string;
  keywords: string;
}

export function matchesSettingsSearch(item: SettingsSearchableItem, query: string): boolean {
  const q = normalizeSettingsSearchText(query);
  if (!q) return true;
  const haystack = normalizeSettingsSearchText(`${item.title} ${item.description} ${item.keywords}`);
  return q.split(' ').every((word) => haystack.includes(word));
}
