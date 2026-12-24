
import { SchoolSettings, TeacherProfile, AppLanguage, CustomTimedSession } from '../types';
import { calculatePeriodsTimings, getCustomSessionsForPeriod, getUnmatchedCustomSessions, customSessionBelongsToTeacher, pdfImageSliceOffsets, getActiveSchoolDayKeys } from '../utils/schoolUtils';
import { loadJsPdf } from '../utils/loadJsPdf';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { dataUrlToBlob } from '../utils/certificateExportUtils';
import { renderWithHtml2Canvas } from '../utils/html2canvasColorSanitize';
import { SchoolScheduleExportOptions } from './schoolScheduleExportService';
import { escapeHtml } from '../utils/securityUtils';
import { saveToPhoneSubfolderAndRegister, shareFileNative } from './downloadedFilesService';
import { wirePrintWindow } from '../utils/printWindow';

export type MasterScheduleExportMode = 'save' | 'share';

/**
 * Review20 fix26 #3: save and share are different actions. Save must
 * only save/download; share additionally opens the share sheet. The
 * old single path always opened the native share sheet, so tapping
 * Save on the phone popped Share, and tapping Share on web silently
 * downloaded instead.
 */
export async function exportMasterSchedule(
  settings: SchoolSettings,
  profile: TeacherProfile,
  options: SchoolScheduleExportOptions,
  type: 'pdf' | 'image',
  mode: MasterScheduleExportMode = 'save'
): Promise<{ success: boolean; filename?: string; shared?: boolean; error?: string }> {
  let tempContainer: HTMLElement | null = null;
  try {
    const isRtl = options.language === 'ar' || profile.language === 'ar';
    tempContainer = createMasterExportDomElement(settings, options, isRtl, profile);
    document.body.appendChild(tempContainer);
    
    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch {}
    }
    await new Promise(resolve => setTimeout(resolve, 80));

    const canvas = await renderWithHtml2Canvas(tempContainer, {
      scale: 2.5,
      useCORS: true,
      allowTaint: false,
      logging: false,
      backgroundColor: '#ffffff',
      width: tempContainer.offsetWidth,
      height: tempContainer.offsetHeight,
      onclone: (clonedDoc) => {
        clonedDoc.documentElement.classList.remove('dark');
        if (clonedDoc.body) {
          clonedDoc.body.classList.remove('dark');
          clonedDoc.body.style.backgroundColor = '#ffffff';
        }
      }
    });

    const title = options.language === 'ar' ? 'الجدول الموحد' : 'Master Schedule';
    const filenameBase = `Master_Schedule_${Date.now()}`;

    if (type === 'pdf') {
      const imgData = canvas.toDataURL('image/jpeg', 0.98);
      const jsPDF = await loadJsPdf();
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      // Review20 #5: keep the canvas aspect and paginate — force-fitting
      // 5 days x all periods into one landscape page squashed the text.
      const imgHeight = (canvas.height * pageWidth) / canvas.width;
      pdfImageSliceOffsets(imgHeight, pageHeight).forEach((yOffset, sliceIdx) => {
        if (sliceIdx > 0) pdf.addPage('a4', 'landscape');
        pdf.addImage(imgData, 'JPEG', 0, yOffset, pageWidth, imgHeight, undefined, 'FAST');
      });
      const filename = `${filenameBase}.pdf`;
      const pdfDataUri = pdf.output('datauristring');

      const reg = await saveToPhoneSubfolderAndRegister({
        title: `الجدول الموحد الشامل (PDF): ${title}`,
        fileName: filename,
        category: 'schedules',
        actionType: 'download_pdf',
        format: 'pdf',
        base64OrDataUrl: pdfDataUri,
        showNativeToast: true
      });
      
      if (mode === 'share') {
        const shared = await shareMasterFile(reg.nativeUri, filename, () => pdf.output('blob'), 'application/pdf');
        return { success: shared, filename, shared, ...(shared ? {} : { error: 'Share failed; file was saved' }) };
      }
      if (!Capacitor.isNativePlatform()) {
        pdf.save(filename);
      }
      return { success: true, filename, shared: false };
    } else {
      const format = options.format === 'jpeg' ? 'jpeg' : 'png';
      const mimeType = format === 'jpeg' ? 'image/jpeg' : 'image/png';
      const dataUrl = canvas.toDataURL(mimeType, 0.98);
      const ext = format === 'jpeg' ? 'jpg' : 'png';
      const filename = `${filenameBase}.${ext}`;

      const reg = await saveToPhoneSubfolderAndRegister({
        title: `الجدول الموحد الشامل (صورة): ${title}`,
        fileName: filename,
        category: 'schedules',
        actionType: 'download_image',
        format: ext,
        base64OrDataUrl: dataUrl,
        showNativeToast: true
      });

      if (mode === 'share') {
        const shared = await shareMasterFile(reg.nativeUri, filename, () => dataUrlToBlob(dataUrl), mimeType);
        return { success: shared, filename, shared, ...(shared ? {} : { error: 'Share failed; file was saved' }) };
      }
      if (!Capacitor.isNativePlatform()) {
        downloadBlob(dataUrlToBlob(dataUrl), filename);
      }
      return { success: true, filename, shared: false };
    }
  } catch (err: any) {
    console.error(err);
    return { success: false, error: err.message };
  } finally {
    // Review20 fix26 #5: temp container leaked when rendering threw.
    if (tempContainer && document.body.contains(tempContainer)) {
      document.body.removeChild(tempContainer);
    }
  }
}

/**
 * Review20 fix2 (crossF P2-2): Print in master scope printed the
 * personal schedule. Print the master DOM through the same print
 * window pattern as the personal schedule.
 */
export function printMasterSchedule(
  settings: SchoolSettings,
  profile: TeacherProfile,
  options: SchoolScheduleExportOptions
): { success: boolean; error?: string } {
  try {
    const isRtl = options.language === 'ar' || profile.language === 'ar';
    const element = createMasterExportDomElement(settings, options, isRtl, profile);
    void saveToPhoneSubfolderAndRegister({
      title: 'طباعة الجدول الموحد للقسم',
      fileName: `Master_Schedule_Print_${Date.now()}.html`,
      category: 'schedules',
      actionType: 'print',
      format: 'html',
      textContent: element.outerHTML
    });
    const printWindow = window.open('', '_blank');
    if (!printWindow) return { success: false, error: 'Print window blocked' };
    printWindow.document.write(`<!DOCTYPE html><html dir="${isRtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${escapeHtml(isRtl ? 'الجدول الموحد للقسم' : 'Unified Department Master Schedule')}</title><style>@page{size:A4 landscape;margin:6mm}*{box-sizing:border-box;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}body{margin:0;background:#fff}#print-wrapper>div{position:static!important;left:auto!important;top:auto!important;width:100%!important;min-height:auto!important;padding:10px!important}</style></head><body><div id="print-wrapper">${element.outerHTML}</div></body></html>`);
    printWindow.document.close();
    wirePrintWindow(printWindow, { delayMs: 250 });
    return { success: true };
  } catch (err: any) {
    console.error('Master print failed:', err);
    return { success: false, error: err?.message || 'Print failed' };
  }
}

function downloadBlob(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    if (document.body.contains(link)) document.body.removeChild(link);
    URL.revokeObjectURL(objectUrl);
  }, 1000);
}

/** Share only; returns false on a real failure (file stays saved). */
async function shareMasterFile(
  nativeUri: string | undefined,
  filename: string,
  makeBlob: () => Blob,
  mimeType: string
): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    if (!nativeUri) return false;
    const result = await shareFileNative(nativeUri, filename, 'مشاركة الجدول الموحد');
    return result !== 'failed';
  }
  const blob = makeBlob();
  if (typeof navigator !== 'undefined' && navigator.share && typeof navigator.canShare === 'function') {
    try {
      const file = new File([blob], filename, { type: mimeType });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename });
        return true;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return true; // user dismissed
      console.warn('Web share failed, falling back to download:', err);
    }
  }
  downloadBlob(blob, filename);
  return true;
}

/** Review20 #6: master schedule days follow presence settings (Fri/Sat included when active). */
export function getMasterScheduleDays(
  settings: SchoolSettings,
  isRtl: boolean
): { key: string; label: string }[] {
  const namesAr = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const namesEn = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return getActiveSchoolDayKeys(settings)
    .map(key => ({ key, label: isRtl ? namesAr[Number(key)] : namesEn[Number(key)] }));
}

function createMasterExportDomElement(
  settings: SchoolSettings,
  options: SchoolScheduleExportOptions,
  isRtl: boolean,
  profile?: TeacherProfile
): HTMLElement {
  const container = document.createElement('div');
  container.id = `master-export-${Date.now()}`;
  container.style.position = 'fixed';
  container.style.left = '-9999px';
  container.style.top = '-9999px';
  container.style.width = '1480px'; 
  container.style.minHeight = '1046px';
  container.style.backgroundColor = '#ffffff';
  container.style.color = '#000000';
  container.style.fontFamily = isRtl ? "'Cairo', sans-serif" : "sans-serif";
  container.style.direction = isRtl ? 'rtl' : 'ltr';
  container.style.boxSizing = 'border-box';
  container.style.padding = '30px';
  
  const title = document.createElement('h1');
  title.innerText = isRtl ? 'الجدول الأسبوعي الموحد لجميع المعلمين' : 'Unified Weekly Master Schedule';
  title.style.textAlign = 'center';
  title.style.fontSize = '26px';
  title.style.fontWeight = '900';
  title.style.color = '#0f172a';
  title.style.marginBottom = '16px';
  container.appendChild(title);

  const table = document.createElement('table');
  table.style.width = '100%';
  table.style.borderCollapse = 'collapse';
  table.style.tableLayout = 'fixed';
  table.style.border = '2px solid #0f172a';
  
  const thead = document.createElement('thead');
  const trHead = document.createElement('tr');
  
  const thTime = document.createElement('th');
  thTime.innerText = isRtl ? 'الحصة / التوقيت' : 'Period / Time';
  thTime.style.border = '2.5px solid #000000';
  thTime.style.padding = '10px 4px';
  thTime.style.backgroundColor = '#0f172a';
  thTime.style.color = '#ffffff';
  thTime.style.fontSize = '18px';
  thTime.style.fontWeight = '900';
  thTime.style.width = '130px';
  trHead.appendChild(thTime);

  const teachers = settings.teachers || [];
  teachers.forEach(t => {
    const th = document.createElement('th');
    th.innerText = t.name;
    th.style.border = '2.5px solid #000000';
    th.style.padding = '10px 4px';
    th.style.backgroundColor = '#0f172a';
    th.style.color = '#ffffff';
    th.style.fontSize = '18px';
    th.style.fontWeight = '900';
    th.style.overflow = 'hidden';
    th.style.wordBreak = 'break-word';
    trHead.appendChild(th);
  });
  thead.appendChild(trHead);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  const masterDays = getMasterScheduleDays(settings, isRtl);
  const knownTeacherIds = teachers.map(t => t.id);
  const hodIdentity = { legacyIds: [(profile as any)?.id], names: [(settings as any)?.hodName, profile?.displayName, (profile as any)?.name] };

  const periods = calculatePeriodsTimings(settings.periodSettings);

  masterDays.forEach(({ key: day, label: dayLabel }) => {
    const dayTr = document.createElement('tr');
    const dayTd = document.createElement('td');
    dayTd.colSpan = teachers.length + 1;
    dayTd.innerText = dayLabel;
    dayTd.style.backgroundColor = '#0f172a';
    dayTd.style.color = '#ffffff';
    dayTd.style.fontWeight = '900';
    dayTd.style.fontSize = '26px';
    dayTd.style.textAlign = 'center';
    dayTd.style.padding = '10px';
    dayTd.style.border = '2.5px solid #000000';
    dayTr.appendChild(dayTd);
    tbody.appendChild(dayTr);

    // Standard Period Rows
    periods.forEach(p => {
      const tr = document.createElement('tr');
      const tdTime = document.createElement('td');
      tdTime.innerHTML = `
        <div style="font-weight: 900; font-size: 20px; color: #000000; margin-bottom: 3px; line-height: 1;">${isRtl ? 'حصة ' : 'P'}${escapeHtml(p.periodNumber)}</div>
        <div style="font-weight: 900; font-size: 13px; color: #000000; font-family: 'Cairo', monospace, sans-serif; background: #e2e8f0; padding: 2px 6px; border-radius: 4px; border: 1.5px solid #94a3b8; display: inline-block; white-space: nowrap;">${escapeHtml(p.startTime)} - ${escapeHtml(p.endTime)}</div>
      `;
      tdTime.style.border = '2px solid #000000';
      tdTime.style.backgroundColor = '#f8fafc';
      tdTime.style.padding = '6px 2px';
      tdTime.style.textAlign = 'center';
      tr.appendChild(tdTime);

      teachers.forEach(t => {
        const td = document.createElement('td');
        td.style.border = '2px solid #000000';
        td.style.padding = '4px 2px';
        td.style.textAlign = 'center';
        td.style.verticalAlign = 'middle';
        td.style.backgroundColor = '#ffffff';
        
        let lessons: any[] = [];
        if (t.id === 'hod') lessons = settings.schedule?.[day] || [];
        else lessons = settings.teacherSchedules?.[t.id]?.[day] || [];
        
        const lesson = lessons.find((l: any) => l.periodNumber === p.periodNumber && (l.className || l.subjectName));
        const matchingCustoms = getCustomSessionsForPeriod(settings.customTimedSessions, day, p.periodNumber, periods, t.id, knownTeacherIds, hodIdentity);

        let cellContentHtml = '';

        if (lesson) {
          cellContentHtml += `
            <div style="font-weight: 900; font-size: 24px; color: #000000; line-height: 1.1; margin: 0; letter-spacing: -0.3px;">${escapeHtml(lesson.className || '')}</div>
            ${lesson.subjectName ? `<div style="font-weight: 900; font-size: 13px; color: #0f172a; background: #f1f5f9; padding: 2px 6px; border-radius: 4px; border: 1px solid #cbd5e1; margin-top: 3px; display: inline-block;">${escapeHtml(lesson.subjectName)}</div>` : ''}
          `;
        }

        matchingCustoms.forEach((cs: CustomTimedSession) => {
          cellContentHtml += `
            <div style="margin-top: ${lesson ? '4px' : '0'}; padding: 3px 2px; background: #e0e7ff; border: 1.5px solid #818cf8; border-radius: 5px;">
              <div style="font-weight: 900; font-size: 20px; color: #1e1b4b; line-height: 1.1; margin: 0;">${escapeHtml(cs.className || '')}</div>
              <div style="font-weight: 900; font-size: 12px; color: #3730a3; font-family: monospace; margin-top: 2px; display: inline-block;">⏱️ ${escapeHtml(cs.startTime)}-${escapeHtml(cs.endTime)}</div>
              ${cs.subjectName ? `<div style="font-weight: 900; font-size: 12px; color: #312e81; background: #ffffff; padding: 1px 5px; border-radius: 3px; border: 1px solid #c7d2fe; margin-top: 2px; display: inline-block;">${escapeHtml(cs.subjectName)}</div>` : ''}
            </div>
          `;
        });

        td.innerHTML = cellContentHtml;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });

    // Unmatched / Extended Custom Timed Sessions Row for this day if any exist
    const dayUnmatched = getUnmatchedCustomSessions(settings.customTimedSessions, day, periods);
    if (dayUnmatched.length > 0) {
      const customTr = document.createElement('tr');
      const customTdTime = document.createElement('td');
      customTdTime.innerHTML = `
        <div style="font-weight: 900; font-size: 16px; color: #3730a3; margin-bottom: 2px; line-height: 1.1;">⏱️ ${isRtl ? 'مخصص' : 'Custom'}</div>
        <div style="font-weight: 800; font-size: 11px; color: #4338ca;">${isRtl ? 'خارج الحصص' : 'Extended'}</div>
      `;
      customTdTime.style.border = '2px solid #6366f1';
      customTdTime.style.backgroundColor = '#eef2ff';
      customTdTime.style.padding = '6px 2px';
      customTdTime.style.textAlign = 'center';
      customTr.appendChild(customTdTime);

      teachers.forEach(t => {
        const customTd = document.createElement('td');
        customTd.style.border = '2px solid #6366f1';
        customTd.style.padding = '4px 2px';
        customTd.style.textAlign = 'center';
        customTd.style.verticalAlign = 'middle';
        customTd.style.backgroundColor = '#f5f3ff';

        const teacherUnmatched = dayUnmatched.filter(s => customSessionBelongsToTeacher(s, t.id, knownTeacherIds, hodIdentity));
        let customCellHtml = '';

        teacherUnmatched.forEach((cs: CustomTimedSession) => {
          customCellHtml += `
            <div style="padding: 3px 2px; background: #e0e7ff; border: 1.5px solid #818cf8; border-radius: 5px; margin-bottom: 3px;">
              <div style="font-weight: 900; font-size: 20px; color: #1e1b4b; line-height: 1.1; margin: 0;">${escapeHtml(cs.className || '')}</div>
              <div style="font-weight: 900; font-size: 12px; color: #3730a3; font-family: monospace; margin-top: 2px; display: inline-block;">⏱️ ${escapeHtml(cs.startTime)}-${escapeHtml(cs.endTime)}</div>
              ${cs.subjectName ? `<div style="font-weight: 900; font-size: 12px; color: #312e81; background: #ffffff; padding: 1px 5px; border-radius: 3px; border: 1px solid #c7d2fe; margin-top: 2px; display: inline-block;">${escapeHtml(cs.subjectName)}</div>` : ''}
            </div>
          `;
        });

        customTd.innerHTML = customCellHtml;
        customTr.appendChild(customTd);
      });
      tbody.appendChild(customTr);
    }
  });

  table.appendChild(tbody);
  container.appendChild(table);

  return container;
}
