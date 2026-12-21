import type { Complaint } from '../types';
import { normalizeDateToISO } from './timeUtils';
import { isHodRecordDeleted } from './hodRecordUtils'; // R23R35

/**
 * Team35: complaints live in two stores — hod_complaints storage
 * (ComplaintsSystemView) and profile.schoolSettings.complaints
 * (StageCommunicationView dispatch marks weeklyReportSent there
 * only). Loading either copy alone resurrects the other's stale
 * state: a complaint dispatched from the stage view reappeared as
 * unsent in the complaints view and was dispatched again.
 * Merge by id; sent-ness is monotonic (once sent, stays sent).
 */
export function mergeComplaintSources(
  stored: Complaint[] | null | undefined,
  profileComplaints: Complaint[] | null | undefined
): Complaint[] {
  const map = new Map<string, Complaint>();
  const put = (c: any) => {
    if (!c || typeof c !== 'object' || !c.id) return;
    // R23R8: one store may carry a numeric id, the other its string
    // form — keying by the raw value kept both copies (double dispatch).
    const key = String(c.id);
    const prev = map.get(key);
    if (!prev) {
      // F3: an unsent complaint must not carry a stale sent date.
      map.set(key, c.weeklyReportSent ? c : { ...c, weeklyReportDate: null });
      return;
    }
    const sent = !!(prev.weeklyReportSent || c.weeklyReportSent);
    // R23R8: lexicographic sort across formats picked the stale
    // date ('05.10.2026' > '2026-10-06…'); compare normalized days,
    // keep the winning original value.
    const dated = [prev.weeklyReportDate, c.weeklyReportDate]
      .filter(Boolean)
      .map((d: any) => ({ raw: d, iso: normalizeDateToISO(String(d)) }))
      .sort((a, b) => a.iso.localeCompare(b.iso));
    const sentDate = sent ? dated.pop()?.raw || null : null;
    // F3: deletion is monotonic too — a tombstone in either store
    // was overwritten by the other store's stale live copy (spread
    // order decided), resurrecting a deleted complaint.
    const deleted = isHodRecordDeleted(prev) || isHodRecordDeleted(c); // R23R35 variant tombstone; deleted:'false' is live
    // R23R9: stored-wins spread ignored freshness — a newer profile
    // copy (stage-view edit) lost every field to the stale stored
    // copy. Order by HLC stamp when present, else updatedAt (the
    // SyncableRecord LWW fields); unstamped/tied copies keep the
    // legacy stored-wins order. Sent/deleted stay monotonic above.
    const stamp = (r: any): [number, number] => {
      const h = r?.hlc;
      if (h && Number.isFinite(h.pt) && h.pt > 0) {
        return [h.pt, Number.isFinite(h.c) ? h.c : 0];
      }
      const u = typeof r?.updatedAt === 'number' ? r.updatedAt
        : typeof r?.updatedAt === 'string' ? Date.parse(r.updatedAt) : NaN;
      return [Number.isFinite(u) && u > 0 ? u : 0, 0];
    };
    const [prevPt, prevC] = stamp(prev);
    const [cPt, cC] = stamp(c);
    const prevNewer = prevPt > cPt || (prevPt === cPt && prevC > cC);
    const base = prevNewer ? { ...c, ...prev } : { ...prev, ...c };
    map.set(key, {
      ...base, weeklyReportSent: sent, weeklyReportDate: sentDate, deleted,
    });
  };
  (Array.isArray(profileComplaints) ? profileComplaints : []).forEach(put);
  (Array.isArray(stored) ? stored : []).forEach(put);
  return Array.from(map.values()).filter((c: any) => !isHodRecordDeleted(c)); // R23R35
}
