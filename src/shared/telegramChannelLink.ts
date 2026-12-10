/**
 * Telegram group-channel invite link for the parent report
 * (Abdo 2026-12-10: "حطلي في التقرير قناة التلجرام").
 *
 * Source of truth: Firestore telegram_channels/{groupId} (fallback
 * 'name:<slug>'), families[studentId].inviteLink — the same doc the
 * parent portal reads server-side. Rules allow owner get-by-id, so
 * the teacher app reads it one-shot. Invite links are per family:
 * an individual report carries that student's family link; a bulk
 * group report only carries a link when EVERY student in the group
 * has the identical one (never expose one family's link to others).
 * Missing/unreadable -> '' (line omitted, never invented).
 */
export function telegramChannelSlug(groupName: string): string {
  return String(groupName || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function extractTelegramInviteLink(docData: unknown, studentId: string): string {
  if (!docData || typeof docData !== 'object') return '';
  const families = (docData as Record<string, unknown>).families;
  if (!families || typeof families !== 'object') return '';
  const entry = (families as Record<string, unknown>)[studentId];
  if (!entry || typeof entry !== 'object') return '';
  const link = String((entry as Record<string, unknown>).inviteLink || '').trim();
  return /^https:\/\/t\.me\//i.test(link) ? link : '';
}

/** Unanimous invite across students, or '' (bulk-report safety). */
export function unanimousTelegramInviteLink(
  docData: unknown,
  studentIds: readonly string[]
): string {
  const ids = (studentIds || []).filter(Boolean);
  if (!ids.length) return '';
  const links = ids.map((id) => extractTelegramInviteLink(docData, id));
  if (links.some((l) => !l)) return '';
  return links.every((l) => l === links[0]) ? links[0] : '';
}

export interface TelegramInviteLinks {
  /** Per-student family invite (individual report). */
  byStudent: Record<string, string>;
  /** Identical-for-everyone invite (bulk group report), else ''. */
  unanimous: string;
}

export async function loadTelegramInviteLinks(args: {
  groupId?: string | null;
  groupName?: string | null;
  studentIds: readonly string[];
}): Promise<TelegramInviteLinks> {
  const empty: TelegramInviteLinks = { byStudent: {}, unanimous: '' };
  const ids = (args.studentIds || []).filter(Boolean);
  if (!ids.length) return empty;
  try {
    const [{ doc, getDoc }, { db }] = await Promise.all([
      import('firebase/firestore'),
      import('./firebaseCloudSync')
    ]);
    const slug = telegramChannelSlug(args.groupName || '');
    const keys = [
      ...(args.groupId ? [String(args.groupId)] : []),
      ...(slug ? [`name:${slug}`] : [])
    ];
    for (const key of keys) {
      const snap = await getDoc(doc(db, 'telegram_channels', key));
      if (!snap.exists()) continue;
      const data = snap.data();
      const byStudent: Record<string, string> = {};
      for (const id of ids) {
        const link = extractTelegramInviteLink(data, id);
        if (link) byStudent[id] = link;
      }
      if (Object.keys(byStudent).length) {
        return { byStudent, unanimous: unanimousTelegramInviteLink(data, ids) };
      }
    }
  } catch {
    // Offline / not signed in: omit the line, never break the report.
  }
  return empty;
}
