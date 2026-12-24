/**
 * Lazy jsPDF loader (hang hunt team 5, 2026-12-24).
 *
 * jsPDF (~360 KB minified) used to be statically imported by every
 * export util (certificate, observation, weekly-plan, term-visit,
 * Lernstudio sheets, school/master schedule). Those utils are
 * statically reachable from ordinary tab views — e.g.
 * Schedule/Students/Finance/Settings -> GroupProfileModal ->
 * StudentProfileModal -> certificateExportUtils -> jspdf, and
 * HodHub -> printObservationUtils -> jspdf — so Rollup put
 * jspdf+html2canvas in a 580 KB vendor-export-pdf chunk that was
 * fetched + parsed + executed on FIRST ENTRY into six tabs, even
 * though it is only needed when Abdo actually taps an export.
 * That first-entry parse is part of the "hang while navigating"
 * report. Loading jsPDF through this dynamic import keeps it in
 * its own chunk that only an export tap pays for (and the idle
 * prefetch / SW cache then make repeat exports instant).
 */
export async function loadJsPdf(): Promise<typeof import('jspdf').jsPDF> {
  const mod = await import('jspdf');
  return mod.jsPDF ?? (mod as any).default;
}
