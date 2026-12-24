import { dexieCacheGet, dexieCachePut, dexieCacheDelete } from './dexieCacheDb';
import { relevantMemory, type MemoryEntry } from '../utils/aiAssistantCore';

/**
 * Boody semantic memory — Abdo 2026-12-20. Transformers.js runs an
 * embedding model ON the device so Boody recalls memories by meaning,
 * not only by shared words («مين بييجي متأخر؟» finds «كارما بتتأخر
 * دايمًا»). His explicit condition: the model downloads from inside
 * the app and is stored on the phone — it must NOT grow the APK.
 * So neither the library nor the model is bundled: the library is
 * loaded at runtime from jsDelivr and the model from Hugging Face,
 * both cached on-device (Transformers.js browser cache), and memory
 * vectors live in the Dexie cache DB. Nothing downloads until Abdo
 * taps download in the soul/memory panel; until then (and on any
 * failure) recall stays the keyword ranking it always was.
 */

export interface SemanticModelOption {
  id: string;
  label: string;
  sizeMb: number;
  arabic: boolean;
}

export const SEMANTIC_MODELS: SemanticModelOption[] = [
  // Small + fast; English-centric, Arabic recall leans on the keyword blend.
  { id: 'Xenova/all-MiniLM-L6-v2', label: 'الصغير', sizeMb: 22, arabic: false },
  // Multilingual incl. Arabic semantics; a much bigger one-time download.
  { id: 'Xenova/paraphrase-multilingual-MiniLM-L12-v2', label: 'العربي الأقوى', sizeMb: 113, arabic: true },
];

const FLAG_KEY = 'gluck_boody_semantic';
const VECTORS_KEY = 'boody-memory-embeddings-v1';
const LIB_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.2/+esm';

export interface SemanticState {
  status: 'off' | 'downloading' | 'ready' | 'error';
  model: string | null;
  progress: number; // 0..100 while downloading
  error?: string;
}

const initialModel = readFlag();
let state: SemanticState = initialModel
  ? { status: 'ready', model: initialModel, progress: 100 }
  : { status: 'off', model: null, progress: 0 };
const listeners = new Set<(s: SemanticState) => void>();
// Keyed by model: a cached extractor for the small model must never
// silently serve the Arabic one (or vice versa) after a switch.
let extractorCache: { model: string; promise: Promise<any> } | null = null;
let extractorInstance: any = null;
// Bumped on every download/remove so a stale in-flight download can
// never resurrect state/flag after the teacher removed the model or
// started a different download.
let generation = 0;
// After a recall failure/timeout (CDN unreachable offline, WASM slow),
// keyword recall answers instantly for a while instead of every Boody
// message paying the full semantic timeout again (team 18).
let semanticCooldownUntil = 0;
const SEMANTIC_COOLDOWN_MS = 60_000;
// Only the newest queued recall actually embeds; superseded asks fall
// back to keyword instead of backing up the serial chain.
let semanticRequestSeq = 0;

function readFlag(): string | null {
  try {
    const raw = JSON.parse(localStorage.getItem(FLAG_KEY) || 'null');
    return raw && SEMANTIC_MODELS.some(m => m.id === raw.model) ? raw.model : null;
  } catch { return null; }
}
function setState(next: SemanticState) {
  state = next;
  listeners.forEach(fn => { try { fn(state); } catch { /* ignore */ } });
}
export function semanticState(): SemanticState { return state; }
export function onSemanticState(fn: (s: SemanticState) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function loadExtractor(model: string, onProgress?: (pct: number) => void): Promise<any> {
  if (extractorCache?.model === model) return extractorCache.promise;
  const gen = generation;
  const entry = {
    model,
    promise: (async () => {
      // Runtime CDN import — deliberately outside the bundle/APK.
      const lib: any = await import(/* @vite-ignore */ LIB_URL);
      lib.env.allowLocalModels = false;
      lib.env.useBrowserCache = true; // model files persist on the phone
      const extractor = await lib.pipeline('feature-extraction', model, {
        dtype: 'q8',
        progress_callback: (p: any) => {
          if (p?.status === 'progress' && typeof p.progress === 'number') onProgress?.(Math.round(p.progress));
        },
      });
      if (gen !== generation) {
        // Removed/superseded while loading (team 18, 2026-12-21): the
        // pipeline may have re-cached model files AFTER remove deleted
        // the cache. Dispose, and if the teacher removed the model
        // (state off) delete the cache again so «امسح النموذج» means
        // the files are actually gone. A newer download keeps its cache.
        try { await extractor?.dispose?.(); } catch { /* ignore */ }
        if (state.status === 'off') {
          try { if (typeof caches !== 'undefined') await caches.delete('transformers-cache'); } catch { /* ignore */ }
        }
        throw new Error('semantic-load-superseded');
      }
      if (extractorCache === entry) extractorInstance = extractor;
      return extractor;
    })(),
  };
  extractorCache = entry;
  entry.promise.catch(() => { if (extractorCache === entry) extractorCache = null; });
  return entry.promise;
}

/**
 * Is the model actually on the phone? The ready flag in localStorage
 * can outlive the Cache Storage entry (OS eviction under storage
 * pressure — this phone's storage is essentially full). Without this
 * check the first chat after eviction would silently re-download up
 * to 113MB, possibly on mobile data, breaking the "nothing downloads
 * until Abdo taps download" rule. In-memory extractor (downloaded
 * this session) counts as present; no Cache Storage API (Electron
 * file://) means persistence cannot be verified, so recall stays
 * keyword until he taps download again in that session.
 */
async function modelCachePresent(model: string): Promise<boolean> {
  if (extractorInstance && extractorCache?.model === model) return true;
  try {
    if (typeof caches === 'undefined') return false;
    if (!(await caches.has('transformers-cache'))) return false;
    const cache = await caches.open('transformers-cache');
    const keys = await cache.keys();
    return keys.some((r) => {
      let url = r.url;
      try { url = decodeURIComponent(url); } catch { /* keep raw */ }
      return url.includes(model) && url.includes('.onnx');
    });
  } catch {
    return false;
  }
}

/** Abdo taps download: fetch library + model once, cache on phone. */
export async function downloadSemanticModel(model: string): Promise<boolean> {
  if (!SEMANTIC_MODELS.some(m => m.id === model)) return false;
  // Double-tap / tap-the-other-model mid-download must not run two
  // model downloads in parallel on his data (team 18, 2026-12-21).
  if (state.status === 'downloading') return false;
  const gen = ++generation;
  extractorCache = null;
  extractorInstance = null;
  setState({ status: 'downloading', model, progress: 0 });
  // progress_callback fires per file, so raw percentages jump
  // backwards between files; show a monotonic bar.
  let shown = 0;
  try {
    const extractor = await loadExtractor(model, pct => {
      shown = Math.max(shown, Math.min(pct, 99));
      if (gen === generation) setState({ status: 'downloading', model, progress: shown });
    });
    await extractor(['تمام'], { pooling: 'mean', normalize: true });
    if (gen !== generation) return false; // removed/superseded mid-download
    // His localStorage is essentially full: if the ready-flag cannot
    // persist, say so in state instead of claiming a durable ready
    // that silently resets next launch (team 18, 2026-12-21).
    let flagSaved = true;
    try { localStorage.setItem(FLAG_KEY, JSON.stringify({ model, at: Date.now() })); } catch { flagSaved = false; }
    semanticCooldownUntil = 0;
    setState({ status: 'ready', model, progress: 100, ...(flagSaved ? {} : { error: 'flag-not-saved' }) });
    return true;
  } catch (e: any) {
    if (gen === generation) {
      setState({ status: 'error', model, progress: 0, error: String(e?.message || e || 'download failed') });
    }
    return false;
  }
}

/** Remove the downloaded model + vectors from the phone. */
export async function removeSemanticModel(): Promise<void> {
  generation += 1; // an in-flight download must not resurrect it
  semanticRequestSeq += 1; // queued recalls bail instead of re-loading it
  semanticCooldownUntil = 0;
  extractorCache = null;
  try { await extractorInstance?.dispose?.(); } catch { /* ignore */ }
  extractorInstance = null;
  try { localStorage.removeItem(FLAG_KEY); } catch { /* ignore */ }
  await dexieCacheDelete(VECTORS_KEY).catch(() => false);
  try {
    if (typeof caches !== 'undefined') await caches.delete('transformers-cache');
  } catch { /* ignore */ }
  setState({ status: 'off', model: null, progress: 0 });
}

export function cosine(a: number[], b: number[]): number {
  // Dimension mismatch (stale vectors from another model build) is
  // no similarity, never a truncated-prefix score.
  if (!a?.length || a.length !== b?.length) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) return 0;
    dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i];
  }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

const hashText = (t: string) => {
  let h1 = 5381;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    h1 = ((h1 << 5) + h1 + c) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x01000193) >>> 0;
  }
  return `${h1.toString(36)}.${h2.toString(36)}.${t.length}`;
};

/** Blend keyword rank with semantic similarity; pure, unit-tested. */
export function blendMemoryRank(
  memory: MemoryEntry[], question: string,
  semanticScores: Map<string, number> | null, limit = 12,
): string[] {
  const keyword = relevantMemory(memory, question, memory.length);
  const kwRank = new Map(keyword.map((t, i) => [t, keyword.length - i]));
  const seen = new Set<string>();
  return [...memory]
    .map((m, idx) => {
      const rawSem = semanticScores?.get(m.text);
      const sem = Number.isFinite(rawSem) ? Math.max(0, rawSem as number) : 0; // NaN score poisoned the sort (round-2)
      const kw = (kwRank.get(m.text) || 0) / Math.max(memory.length, 1);
      const boost = m.kind === 'correction' || m.kind === 'preference' ? 0.15 : m.kind === 'decision' ? 0.08 : 0;
      return { m, score: sem * 2 + kw + boost + idx / Math.max(memory.length, 1) * 0.1 };
    })
    .sort((a, b) => b.score - a.score)
    .map(x => x.m.text)
    .filter(t => { if (seen.has(t)) return false; seen.add(t); return true; })
    .slice(0, Math.max(0, Math.floor(limit) || 0));
}

interface StoredVectors { model: string; items: Record<string, number[]> }

async function embedTexts(model: string, texts: string[]): Promise<number[][]> {
  const extractor = await loadExtractor(model);
  // Chunked: embedding a whole memory file in one call spikes memory
  // on the phone; 32 at a time keeps the WASM session bounded.
  const vecs: number[][] = [];
  for (let i = 0; i < texts.length; i += 32) {
    const chunk = texts.slice(i, i + 32);
    const out = await extractor(chunk, { pooling: 'mean', normalize: true });
    const rows = out.tolist() as number[][];
    // A shape surprise must fail the recall, never misalign vectors
    // onto the wrong memories (team 18, 2026-12-21).
    if (!Array.isArray(rows) || rows.length !== chunk.length
      || rows.some(r => !Array.isArray(r) || !r.length || r.some(n => !Number.isFinite(n)))) {
      throw new Error('semantic-embed-shape');
    }
    vecs.push(...rows);
  }
  return vecs;
}

// Serialize semantic work: concurrent asks must not duplicate the
// embedding pass or race Dexie vector writes (last writer winning
// could drop freshly computed vectors).
let semanticChain: Promise<unknown> = Promise.resolve();

/**
 * Semantic memory texts for the prompt, or null to fall back to the
 * keyword ranking (model not downloaded, error, or too slow — Boody
 * must never hang waiting for memory).
 */
export async function semanticMemoryTexts(
  memory: MemoryEntry[], question: string, limit = 12, timeoutMs = 4000,
): Promise<string[] | null> {
  const entries = (memory || []).filter(m => m && typeof m.text === 'string' && m.text.trim());
  if (!entries.length) {
    // All memories forgotten/deleted: their vectors must not linger
    // in Dexie just because recall short-circuits (team 18).
    void dexieCacheDelete(VECTORS_KEY).catch(() => false);
    return null;
  }
  if (!String(question || '').trim()) return null;
  // Ready only: while downloading/removing/errored, recall stays
  // keyword instead of competing with the download or resurrecting
  // a removed model from the flag.
  const model = state.status === 'ready' ? state.model : null;
  if (!model) return null;
  if (Date.now() < semanticCooldownUntil) return null;
  const gen = generation;
  const seq = ++semanticRequestSeq;
  const run = async (): Promise<string[] | null> => {
    // Superseded by a newer ask, removed, or in failure cooldown:
    // bail before embedding anything (stale work used to back up the
    // serial chain and re-download a just-removed model).
    if (seq !== semanticRequestSeq || gen !== generation) return null;
    if (Date.now() < semanticCooldownUntil) return null;
    if (!(await modelCachePresent(model))) {
      // Flag survived but the model files did not (cache eviction):
      // never silently re-download — surface the download choice.
      if (state.status === 'ready' && state.model === model) {
        setState({ status: 'error', model, progress: 0, error: 'model-cache-missing' });
      }
      return null;
    }
    if (gen !== generation || state.status !== 'ready' || state.model !== model) return null;
    const stored = await dexieCacheGet<StoredVectors>(VECTORS_KEY).catch(() => null);
    if (gen !== generation) return null;
    const items: Record<string, number[]> = {};
    if (stored && stored.model === model && stored.items) {
      for (const [k, v] of Object.entries(stored.items)) {
        if (Array.isArray(v) && v.length && v.every((n) => Number.isFinite(n))) items[k] = v;
      }
    }
    // Vectors from a different-dimension build are stale: drop them
    // so they are re-embedded instead of scoring 0 forever.
    const dims = new Map<number, number>();
    Object.values(items).forEach(v => dims.set(v.length, (dims.get(v.length) || 0) + 1));
    if (dims.size > 1) {
      const keepDim = [...dims.entries()].sort((a, b) => b[1] - a[1])[0][0];
      Object.keys(items).forEach(k => { if (items[k].length !== keepDim) delete items[k]; });
    }
    const live = new Set(entries.map(m => hashText(m.text)));
    const hadStale = Object.keys(items).some(k => !live.has(k));
    Object.keys(items).forEach(k => { if (!live.has(k)) delete items[k]; });
    const missing = entries.filter(m => !items[hashText(m.text)]);
    if (missing.length) {
      if (gen !== generation) return null;
      const vecs = await embedTexts(model, missing.map(m => m.text));
      if (gen !== generation) return null; // removed mid-embed: write nothing
      missing.forEach((m, i) => { if (vecs[i]) items[hashText(m.text)] = vecs[i]; });
      void dexieCachePut(VECTORS_KEY, { model, items } satisfies StoredVectors).catch(() => false);
    } else if (hadStale) {
      // Prune forgotten vectors even when nothing new was embedded.
      void dexieCachePut(VECTORS_KEY, { model, items } satisfies StoredVectors).catch(() => false);
    }
    if (gen !== generation) return null;
    const [qVec] = await embedTexts(model, [question]);
    if (!qVec) return null;
    const scores = new Map(entries.map(m => [m.text, cosine(qVec, items[hashText(m.text)] || [])]));
    return blendMemoryRank(entries, question, scores, limit);
  };
  const work = semanticChain.then(run, run);
  semanticChain = work.then(() => undefined, () => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      work,
      new Promise<null>(resolve => {
        timer = setTimeout(() => {
          // Too slow once = keyword instantly for a minute, not a
          // fresh 4s stall on every following message.
          semanticCooldownUntil = Date.now() + SEMANTIC_COOLDOWN_MS;
          resolve(null);
        }, Math.max(250, timeoutMs));
      }),
    ]);
    if (result) semanticCooldownUntil = 0;
    return result;
  } catch {
    semanticCooldownUntil = Date.now() + SEMANTIC_COOLDOWN_MS;
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
