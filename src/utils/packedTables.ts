// Packed synonym tables (bundle team C, 2026-12-23).
//
// The review rounds left huge string->string dictionaries and string
// lists inline in entry-chunk modules (lessonUtils alone carried
// ~600 KB of them). As object/array literals they cost parse time and
// AST memory on every cold start even when the lookup that needs them
// never runs. Packed into one string literal each, the parser sees a
// single token; the table is decoded lazily on first use and cached.
//
// Format: the first character(s) name the separator(s), chosen by
// scripts/pack-synonym-tables.cjs to be absent from the table content.
// A dictionary is "<kvSep><entrySep>key<kvSep>value<entrySep>...";
// a list is "<entrySep>item<entrySep>item...". The script only packs
// tables with no duplicate or __proto__/constructor keys, and callers
// must treat the decoded object/array as read-only: it is shared from
// the cache (exactly how the original literals were used — audited
// 2026-12-23, no packed table is mutated anywhere).

const dictCache = new Map<string, Record<string, string>>();
const listCache = new Map<string, string[]>();

export function unpackStringDict<T extends string = string>(packed: string): Record<string, T> {
  const hit = dictCache.get(packed);
  if (hit) return hit as Record<string, T>;
  const out: Record<string, string> = {};
  const kvSep = packed[0];
  const entrySep = packed[1];
  const body = packed.slice(2);
  if (body) {
    for (const entry of body.split(entrySep)) {
      const i = entry.indexOf(kvSep);
      out[entry.slice(0, i)] = entry.slice(i + 1);
    }
  }
  dictCache.set(packed, out);
  return out as Record<string, T>;
}

export function unpackStringList<T extends string = string>(packed: string): T[] {
  const hit = listCache.get(packed);
  if (hit) return hit as T[];
  const body = packed.slice(1);
  const out = body ? body.split(packed[0]) : [];
  listCache.set(packed, out);
  return out as T[];
}
