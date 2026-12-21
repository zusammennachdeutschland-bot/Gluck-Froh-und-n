/**
 * Smart Contacts Synchronization & Audit Service for Glück
 * Bridges between Native Android ContactsManagerPlugin and the UI.
 * Provides full support for native Android and an interactive web simulator for browser preview.
 */

import { registerPlugin, Capacitor } from '@capacitor/core';
import { Student } from '../types';
import {
  normalizeEgyptianPhone,
  getPhoneMatchKey,
  buildStandardizedContactProposal,
  isContactAlreadyStandardized,
  isPlausiblePhoneNumber,
  ContactAuditItem
} from '../utils/contactsStandardizer';
import { isLiveActiveRecord } from '../utils/studentGroupGuards'; // Round33
import { isWhatsAppUsername } from '../utils/phoneUtils';
import { storage } from './storageService';
import { saveToPhoneSubfolderAndRegister } from './downloadedFilesService';

// Round26: synced/imported status spellings (' Cancelled ', ' Archived ')
// classify like the canonical token, as lessons-domain normToken does.
// Round30: separator spellings ('needs-update', 'in progress') and US
// 'canceled' canonicalize like backupEngine does for imported rows.
const normStatusTok = (v: unknown): string => {
  const t = typeof v === 'string' ? v.trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/^_+|_+$/g, '') : '';
  return t === 'canceled' ? 'cancelled' : t;
};

export interface RawDeviceContact {
  id: string;
  rawContactId?: string;
  displayName: string;
  phoneNumbers: Array<{ number: string; normalizedNumber?: string }>;
  accountType?: string;
  accountName?: string;
  isGoogleAccount?: boolean;
  isReadOnly?: boolean;
  note?: string;
}

export interface ContactsAuditResult {
  totalScanned: number;
  needsUpdateCount: number;
  alreadyStandardizedCount: number;
  duplicatesCount: number;
  missingInPhoneCount: number;
  ambiguousCount: number;
  googleAccountsCount: number;
  items: ContactAuditItem[];
  missingStudents: Array<{
    student: Student;
    proposedName: string;
    phone: string;
    reason: string;
  }>;
}

// Register Capacitor plugin
const ContactsManager = registerPlugin<any>('ContactsManager');

/**
 * S8-6: Capacitor's built-in checkPermissions/requestPermissions
 * resolve with the permission ALIAS as key — { contacts: 'granted' |
 * 'denied' | 'prompt' } — not { granted, read, write }. Reading the
 * latter made the permission look permanently denied on Android.
 * Legacy boolean fields are still honoured if a plugin ever sends them.
 */
export function parseContactsPermissionResult(res: any): { granted: boolean; read: boolean; write: boolean } {
  // Round15: a legacy plugin answering only {read:true, write:true}
  // read as permanently denied.
  const granted =
    res?.contacts === 'granted' || res?.granted === true
    || (res?.read === true && res?.write === true);
  return {
    granted,
    read: granted || res?.read === true,
    write: granted || res?.write === true
  };
}

/** Round15: native/synced junk (numbers, objects) in text fields. */
function contactText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'bigint') return String(value);
  return '';
}

function safePhoneNumbers(contact: any): Array<{ number: string; normalizedNumber?: string }> {
  if (!contact || typeof contact !== 'object' || !Array.isArray(contact.phoneNumbers)) return [];
  return contact.phoneNumbers.filter(
    (entry: any) => entry && typeof entry === 'object' && typeof entry.number === 'string',
  );
}

function safeProgress(
  onProgress: ((current: number, total: number, contactName: string) => void) | undefined,
  current: number, total: number, name: string,
): void {
  // Round15: a throwing progress callback aborted the whole batch.
  try { onProgress?.(current, total, name); } catch { /* progress is cosmetic */ }
}

// In-memory web simulation storage to allow live updates during browser testing
let simulatedWebContacts: RawDeviceContact[] | null = null;

/**
 * FIX165-J (team23 P3-9): merging the generated Glück note into a
 * contact must never destroy a note the teacher already kept there.
 * Append the suggested block when an unrelated note exists; keep the
 * existing note untouched when it already contains the suggestion.
 * (The native plugin applies the same rule on-device.)
 */
export function mergeContactNote(existing: string | undefined | null, suggested: string | undefined | null): string {
  const current = contactText(existing).trim();
  const addition = contactText(suggested).trim();
  if (!addition) return current;
  if (!current) return addition;
  if (current.includes(addition)) return current;
  return `${current}\n${addition}`;
}

/**
 * FIX165-J (team23 P2-1): applied standardized name per contact id.
 * Only SUCCESSFUL renames are recorded, and runAudit treats a contact
 * as standardized only when its CURRENT name matches the CURRENT
 * proposal — the old bare-id list marked failed renames standardized
 * forever and hid proposal changes (Klasse promotion, new sibling).
 */
export const STANDARDIZED_CONTACT_NAMES_KEY = 'dl_standardized_contact_names';

export const contactsSyncService = {
  /**
   * Returns whether the current environment is native Android.
   */
  isNativeAndroid(): boolean {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  },

  /**
   * Checks contacts read & write permissions.
   */
  async checkPermissions(): Promise<{ granted: boolean; read: boolean; write: boolean }> {
    if (!this.isNativeAndroid()) {
      return { granted: true, read: true, write: true };
    }
    try {
      const res = await ContactsManager.checkPermissions();
      return parseContactsPermissionResult(res);
    } catch (e) {
      console.warn('Error checking contacts permissions:', e);
      return { granted: false, read: false, write: false };
    }
  },

  /**
   * Requests runtime contacts permissions from the user.
   */
  async requestPermissions(): Promise<{ granted: boolean; read: boolean; write: boolean }> {
    if (!this.isNativeAndroid()) {
      return { granted: true, read: true, write: true };
    }
    try {
      const res = await ContactsManager.requestPermissions();
      return parseContactsPermissionResult(res);
    } catch (e) {
      console.warn('Error requesting contacts permissions:', e);
      return { granted: false, read: false, write: false };
    }
  },

  /**
   * Opens the Android system settings for this app so user can toggle contacts permissions.
   */
  async openSettings(): Promise<void> {
    if (this.isNativeAndroid()) {
      try {
        await ContactsManager.openSettings();
      } catch (e) {
        console.warn('Failed to open app settings:', e);
      }
    }
  },

  /**
   * Checks whether the current browser supports the Web Contact Picker API (Chrome for Android).
   */
  hasWebContactPicker(): boolean {
    return typeof navigator !== 'undefined' && 'contacts' in navigator && 'ContactsManager' in window;
  },

  /**
   * Imports contacts using the Web Contact Picker API in Chrome on Android.
   */
  async pickWebContacts(): Promise<RawDeviceContact[]> {
    if (!this.hasWebContactPicker()) {
      throw new Error('Web Contact Picker API is not supported in this browser');
    }
    const props = ['name', 'tel'];
    const opts = { multiple: true };
    const picked = await (navigator as any).contacts.select(props, opts);
    if (!picked || !Array.isArray(picked)) return [];

    const imported: RawDeviceContact[] = picked
      .filter((c: any) => c && typeof c === 'object')
      .map((c: any, idx: number) => {
      const rawName = Array.isArray(c.name) ? c.name[0] : c.name;
      const displayName = contactText(rawName).trim() || 'بدون اسم';
      const tels = (Array.isArray(c.tel) ? c.tel : (c.tel ? [c.tel] : []))
        .filter((t: unknown) => typeof t === 'string' && t.trim());
      return {
        id: `web_picked_${Date.now()}_${idx}`,
        displayName,
        phoneNumbers: tels.map((t: string) => ({
          number: t,
          normalizedNumber: normalizeEgyptianPhone(t)
        })),
        accountType: 'com.google',
        isGoogleAccount: true,
        isReadOnly: false
      };
    });

    simulatedWebContacts = imported;
    return imported;
  },

  /**
   * Reads all contacts from device or initialized web simulator.
   */
  async fetchRawContacts(studentsFallback: Student[]): Promise<RawDeviceContact[]> {
    if (this.isNativeAndroid()) {
      try {
        const res = await ContactsManager.getContacts();
        // Round15: a malformed native reply is "cannot read", not
        // "phone book is empty" — returning [] made createContact
        // blind-create duplicates and crashed runAudit downstream.
        if (!Array.isArray(res?.contacts)) {
          throw new Error('Native contacts reply was malformed');
        }
        return res.contacts.filter(
          (c: any) => c && typeof c === 'object',
        ) as RawDeviceContact[];
      } catch (e) {
        console.error('Error fetching native contacts:', e);
        throw e;
      }
    }

    // Web simulation mode: generate realistic contacts based on students in Glück
    if (!simulatedWebContacts) {
      simulatedWebContacts = this.generateSimulatedContacts(studentsFallback);
    }
    return simulatedWebContacts;
  },

  /**
   * Generates realistic simulated contacts for web/desktop browser testing.
   */
  generateSimulatedContacts(students: Student[]): RawDeviceContact[] {
    const list: RawDeviceContact[] = [];
    const active = (Array.isArray(students) ? students : [])
      .filter(s => s && typeof s === 'object' && isLiveActiveRecord(s)); // Round11 legacy flag

    // Create realistic sample contacts
    active.forEach((s, idx) => {
      if (typeof s.parentPhone !== 'string' || !s.parentPhone) return;
      const cleanPhone = s.parentPhone.trim();
      let displayName = `ماما ${s.name}`;

      // Mark some as already standardized for testing
      if (idx === 0 && s.certificateName) {
        displayName = `${s.certificateName}'s Mom - Klasse ${contactText(s.grade).replace(/Grade\s+/i, '')}`;
      } else if (idx === 1) {
        displayName = `أم ${s.name} درس ألماني`;
      } else if (idx === 2) {
        displayName = `${s.parentName || s.name} ولي أمر`;
      }

      list.push({
        id: `sim_contact_${s.id}_${idx}`,
        rawContactId: `raw_${idx}`,
        displayName,
        phoneNumbers: [{ number: cleanPhone, normalizedNumber: normalizeEgyptianPhone(cleanPhone) }],
        accountType: idx % 2 === 0 ? 'com.google' : 'vnd.sec.contact.phone',
        accountName: idx % 2 === 0 ? 'teacher.glueck@gmail.com' : 'Device Phone',
        isGoogleAccount: idx % 2 === 0,
        isReadOnly: false
      });
    });

    // Add a duplicate contact for the first phone number to test duplicate detection
    if (active.length > 0 && typeof active[0].parentPhone === 'string' && active[0].parentPhone) {
      list.push({
        id: 'sim_duplicate_1',
        rawContactId: 'raw_dup_1',
        displayName: `${active[0].name} (مكرر)`,
        phoneNumbers: [{ number: active[0].parentPhone, normalizedNumber: normalizeEgyptianPhone(active[0].parentPhone) }],
        accountType: 'com.google',
        accountName: 'teacher.glueck@gmail.com',
        isGoogleAccount: true,
        isReadOnly: false
      });
    }

    return list;
  },

  /**
   * Audits device contacts against all active students in Glück.
   * Categorizes into:
   * - NEEDS_UPDATE
   * - ALREADY_STANDARDIZED
   * - DUPLICATE_ON_PHONE
   * - AMBIGUOUS / MISSING_ENGLISH_NAME
   * - NOT_IN_CONTACTS
   */
  async runAudit(students: Student[]): Promise<ContactsAuditResult> {
    // Review21: dedupe by id — the same student twice became fake
    // "siblings" in the standardized name.
    const seenStudentIds = new Set<string>();
    const activeStudents = (Array.isArray(students) ? students : [])
      .filter(s => s && typeof s === 'object' && isLiveActiveRecord(s) // Round11 legacy flag
      && (!s.id || (seenStudentIds.has(s.id) ? false : (seenStudentIds.add(s.id), true))));
    const rawContacts = await this.fetchRawContacts(activeStudents);

    // 1. Group active students by parent phone match key
    const studentPhoneMap = new Map<string, Student[]>();
    const invalidPhoneStudents: Student[] = [];
    activeStudents.forEach(s => {
      const phone = typeof s.parentPhone === 'string' ? s.parentPhone.trim() : '';
      // P3-7: a WhatsApp username is not a phone number — never offer
      // to create a phone contact / VCF card with '@name' as the number
      // (auditRosterContacts already filtered these).
      if (!phone || isWhatsAppUsername(phone) || s.parentContactType === 'username') return;
      // Review21: garbage numbers ("123") must not match/create
      // contacts — surface them as missing-with-invalid-reason.
      if (!isPlausiblePhoneNumber(phone)) { invalidPhoneStudents.push(s); return; }
      const key = getPhoneMatchKey(phone);
      if (!key) return;

      const arr = studentPhoneMap.get(key) || [];
      arr.push(s);
      studentPhoneMap.set(key, arr);
    });

    // 2. Count contact occurrences per phone key to detect phone-level duplicates
    const phoneContactCountMap = new Map<string, RawDeviceContact[]>();
    rawContacts.forEach(contact => {
      safePhoneNumbers(contact).forEach(p => {
        const key = getPhoneMatchKey(p.number);
        if (!key) return;
        const list = phoneContactCountMap.get(key) || [];
        // P3-7: duplicate detection is per CONTACT, not per number
        // entry — one contact listing a number twice is not a duplicate.
        if (!list.some(c => c.id === contact.id)) list.push(contact);
        phoneContactCountMap.set(key, list);
      });
    });

    // 3. Process matched contacts
    const auditItems: ContactAuditItem[] = [];
    const matchedPhoneKeys = new Set<string>();

    rawContacts.forEach(contact => {
      // P3-7: match ALL numbers of the contact, not just the first —
      // a second family's number on the same contact used to report
      // "missing in phone" and batch-create duplicated it. Each
      // matched number gets its own item; a multi-family contact is
      // AMBIGUOUS (renaming it to one family would mislabel the
      // other), never sibling-merged.
      const matches: Array<{ key: string; phone: string; students: Student[] }> = [];
      for (const p of safePhoneNumbers(contact)) {
        const key = getPhoneMatchKey(p.number);
        if (key && studentPhoneMap.has(key) && !matches.some(m => m.key === key)) {
          matches.push({ key, phone: p.number, students: studentPhoneMap.get(key)! });
          matchedPhoneKeys.add(key);
        }
      }

      for (const match of matches) {
        const matchedStudents = match.students;
        const primaryPhone = match.phone;
        const matchedKey = match.key;
        const isMultiFamilyContact = matches.length > 1;
        const proposal = buildStandardizedContactProposal(matchedStudents, primaryPhone);
        const isDuplicate = (phoneContactCountMap.get(matchedKey) || []).length > 1;
        // FIX165-J (team23 P2-1): standardized means the current name
        // matches the current proposal. A stored "was updated" id
        // alone used to win forever — failed renames never retried
        // and a Klasse promotion / added sibling never re-proposed.
        const isStandardized = isContactAlreadyStandardized(contactText(contact.displayName), proposal.standardizedName);
        const isReadOnly = Boolean(contact.isReadOnly);
        const isGoogle = Boolean(contact.isGoogleAccount);

        let status: ContactAuditItem['status'] = 'NEEDS_UPDATE';
        let statusLabelAr = 'يحتاج توحيد الاسم';
        let statusLabelDe = 'Namen vereinheitlichen';
        let statusDescriptionAr = 'الاسم الحالي غير مطابق للصيغة القياسية المعتمدة.';
        let selectedForUpdate = true;

        if (isMultiFamilyContact) {
          status = 'AMBIGUOUS';
          statusLabelAr = 'جهة اتصال بأرقام لأكثر من أسرة';
          statusLabelDe = 'Kontakt mit Nummern mehrerer Familien';
          statusDescriptionAr = 'جهة الاتصال دي فيها أرقام لأكتر من أسرة — افصلها يدوياً قبل توحيد الاسم عشان رقم أسرة ما يتسماش باسم أسرة تانية.';
          selectedForUpdate = false;
        } else if (proposal.hasAmbiguity) {
          status = 'MISSING_ENGLISH_NAME';
          statusLabelAr = 'ينقصه الاسم الإنجليزي';
          statusLabelDe = 'Englischer Name fehlt';
          statusDescriptionAr = proposal.ambiguityReasons.join(' | ');
          selectedForUpdate = false;
        } else if (isDuplicate && !isStandardized) {
          status = 'DUPLICATE_ON_PHONE';
          statusLabelAr = 'رقم مكرر بجهات الاتصال';
          statusLabelDe = 'Doppelter Kontakt';
          statusDescriptionAr = `يوجد ${phoneContactCountMap.get(matchedKey)!.length} جهات اتصال مسجلة لنفس الرقم. سيتم تطبيق الاسم الموحد.`;
          selectedForUpdate = true;
        } else if (isStandardized) {
          status = 'ALREADY_STANDARDIZED';
          statusLabelAr = 'موحد ومطابق';
          statusLabelDe = 'Bereits standardisiert';
          statusDescriptionAr = 'جهة الاتصال تم تعديلها ومطابقتها مسبقاً.';
          selectedForUpdate = false;
        } else if (isReadOnly && !isGoogle) {
          status = 'NEEDS_UPDATE';
          statusLabelAr = 'حساب خارجي للقراءة فقط';
          statusLabelDe = 'Schreibgeschützt';
          statusDescriptionAr = 'جهة الاتصال تتبع تطبيقاً للقراءة فقط، يمكن محاولة التحديث أو التعديل يدوياً.';
          selectedForUpdate = true;
        }

        auditItems.push({
          id: isMultiFamilyContact ? `${contact.id}::${matchedKey}` : contact.id,
          contactId: contact.id,
          rawContactId: contact.rawContactId,
          currentName: contactText(contact.displayName) || '(بدون اسم)',
          proposedName: proposal.standardizedName,
          suggestedNote: proposal.suggestedNote,
          phone: primaryPhone,
          normalizedPhone: normalizeEgyptianPhone(primaryPhone),
          accountType: contact.accountType,
          accountName: contact.accountName,
          isGoogleAccount: isGoogle,
          isReadOnly,
          status,
          statusLabelAr,
          statusLabelDe,
          statusDescriptionAr,
          students: matchedStudents,
          selectedForUpdate
        });
      }
    });

    // 4. Identify students in Glück with parent phone numbers who DO NOT exist in device contacts
    const missingStudents: ContactsAuditResult['missingStudents'] = [];
    studentPhoneMap.forEach((studentsWithPhone, key) => {
      if (!matchedPhoneKeys.has(key)) {
        const primaryPhone = studentsWithPhone[0].parentPhone;
        const proposal = buildStandardizedContactProposal(studentsWithPhone, primaryPhone);
        missingStudents.push({
          student: studentsWithPhone[0],
          proposedName: proposal.standardizedName || `Mom of ${studentsWithPhone[0].name}`,
          phone: primaryPhone,
          reason: 'الرقم مسجل للطالب في التطبيق ولكن لا يوجد له جهة اتصال محفوظة على الهاتف.'
        });
      }
    });

    invalidPhoneStudents.forEach(s => {
      missingStudents.push({
        student: s,
        proposedName: '',
        phone: s.parentPhone,
        reason: 'رقم هاتف ولي الأمر المسجل غير صالح — صحّحه في بيانات الطالب أولاً، لن يتم إنشاء جهة اتصال برقم وهمي.'
      });
    });

    // Calculate metrics
    const needsUpdateCount = auditItems.filter(i => i.status === 'NEEDS_UPDATE').length;
    const alreadyStandardizedCount = auditItems.filter(i => i.status === 'ALREADY_STANDARDIZED').length;
    const duplicatesCount = auditItems.filter(i => i.status === 'DUPLICATE_ON_PHONE').length;
    const ambiguousCount = auditItems.filter(i => i.status === 'AMBIGUOUS' || i.status === 'MISSING_ENGLISH_NAME').length;
    const googleAccountsCount = auditItems.filter(i => i.isGoogleAccount).length;

    return {
      totalScanned: rawContacts.length,
      needsUpdateCount,
      alreadyStandardizedCount,
      duplicatesCount,
      missingInPhoneCount: missingStudents.length,
      ambiguousCount,
      googleAccountsCount,
      items: auditItems,
      missingStudents
    };
  },

  /**
   * Executes name updates on selected contacts with progress callbacks.
   */
  async executeUpdates(
    itemsToUpdate: ContactAuditItem[],
    onProgress?: (current: number, total: number, contactName: string) => void
  ): Promise<{ updatedCount: number; failedCount: number; errors: string[] }> {
    let updatedCount = 0;
    let failedCount = 0;
    const errors: string[] = [];
    const succeeded: ContactAuditItem[] = [];
    const failedItems: ContactAuditItem[] = [];

    // FIX165-J (team23 P3-8, defense-in-depth): AMBIGUOUS /
    // MISSING_ENGLISH_NAME items are never renamed here, even if a
    // caller selected them — a multi-family contact renamed to one
    // family mislabels the other family's number. The same contact
    // submitted twice with conflicting proposals is skipped whole
    // (last-one-wins was the old behaviour); an exact duplicate is
    // applied once.
    const safeItems = Array.isArray(itemsToUpdate) ? itemsToUpdate : [];
    const proposalsByContact = new Map<string, Set<string>>();
    for (const item of safeItems) {
      if (!item || typeof item !== 'object') continue;
      const cid = item.contactId || item.id;
      const set = proposalsByContact.get(cid) || new Set<string>();
      set.add(item.proposedName);
      proposalsByContact.set(cid, set);
    }
    const seenContacts = new Set<string>();
    const queue: ContactAuditItem[] = [];
    for (const item of safeItems) {
      if (!item || typeof item !== 'object') {
        failedCount++;
        errors.push('تم تخطي عنصر جهة اتصال غير صالح');
        continue;
      }
      const cid = item.contactId || item.id;
      if (typeof item.proposedName !== 'string' || !item.proposedName.trim()) {
        failedCount++;
        failedItems.push(item);
        errors.push(`تم تخطي "${item.currentName}": الاسم المقترح فارغ`);
        continue;
      }
      if (item.status === 'AMBIGUOUS' || item.status === 'MISSING_ENGLISH_NAME') {
        failedCount++;
        failedItems.push(item);
        errors.push(`تم تخطي "${item.currentName}": يحتاج فصل يدوي أو اسم إنجليزي قبل التوحيد`);
        continue;
      }
      if ((proposalsByContact.get(cid)?.size || 0) > 1) {
        if (!seenContacts.has(cid)) {
          seenContacts.add(cid);
          failedCount++;
          failedItems.push(item);
          errors.push(`تم تخطي "${item.currentName}": أكثر من اسم مقترح لنفس جهة الاتصال`);
        }
        continue;
      }
      if (seenContacts.has(cid)) continue;
      seenContacts.add(cid);
      queue.push(item);
    }

    const total = queue.length;
    for (let i = 0; i < total; i++) {
      const item = queue[i];
      safeProgress(onProgress, i + 1, total, item.proposedName);
      try {
        if (this.isNativeAndroid()) {
          await ContactsManager.updateContactName({
            contactId: item.contactId || item.id,
            newDisplayName: item.proposedName,
            note: item.suggestedNote
          });
        } else {
          // Web simulator update loop
          await new Promise(res => setTimeout(res, 80));
          const match = simulatedWebContacts?.find(c => c.id === (item.contactId || item.id));
          if (!match) {
            throw new Error('Contact not found in web simulation');
          }
          match.displayName = item.proposedName;
          // FIX165-J (team23 P3-9): append, never overwrite a note.
          match.note = mergeContactNote(match.note, item.suggestedNote);
        }
        updatedCount++;
        succeeded.push(item);
      } catch (e: any) {
        failedCount++;
        failedItems.push(item);
        errors.push(`خطأ في تعديل "${item.currentName}": ${e?.message || e}`);
      }
    }

    // FIX165-J (team23 P2-1): record ONLY the renames that actually
    // succeeded (applied name per contact id); failures are removed
    // from the record so the next scan offers the retry again.
    try {
      const existing = (await storage.getItem<Record<string, string>>(STANDARDIZED_CONTACT_NAMES_KEY)) || {};
      const next: Record<string, string> = { ...existing };
      for (const item of succeeded) {
        next[item.contactId || item.id] = item.proposedName;
      }
      for (const item of failedItems) {
        delete next[item.contactId || item.id];
      }
      await storage.setItem(STANDARDIZED_CONTACT_NAMES_KEY, next);
    } catch (e) {
      console.warn('Failed to persist standardized contact names:', e);
    }

    return { updatedCount, failedCount, errors };
  },

  /**
   * Creates a single contact directly in device contacts or web simulation.
   */
  async createContact(
    contact: {
      displayName: string;
      phoneNumber: string;
      note?: string;
    },
    opts?: { existingContacts?: RawDeviceContact[] }
  ): Promise<{ success: boolean; existed?: boolean; error?: string }> {
    if (!contact || typeof contact.displayName !== 'string' || !contact.displayName.trim()
      || typeof contact.phoneNumber !== 'string' || !contact.phoneNumber.trim()) {
      return { success: false, error: 'Name and phone number are required' };
    }
    // Review21: never create a phone contact for a username/garbage.
    if (!isPlausiblePhoneNumber(contact.phoneNumber)) {
      return { success: false, error: 'رقم الهاتف غير صالح — لم يتم إنشاء جهة اتصال' };
    }

    // FIX165-J (team23 P2-3): "create" used to insert unconditionally,
    // so the in-contacts "update" button and every batch re-save
    // duplicated the contact. Dedup by phone match key: an existing
    // contact with this number is renamed to the proposed name
    // instead of duplicated. A multi-number contact is left alone
    // (renaming it would mislabel its other numbers) — it already
    // exists, which is what the caller asked to ensure. If the
    // existing contacts cannot be read (permission denied), fail
    // instead of blind-creating duplicates.
    const key = getPhoneMatchKey(contact.phoneNumber);
    let existingContacts = opts?.existingContacts;
    if (!existingContacts) {
      try {
        existingContacts = await this.fetchRawContacts([]);
      } catch (e: any) {
        return {
          success: false,
          error: `تعذر قراءة جهات اتصال الهاتف (إذن مرفوض؟) — لم يتم إنشاء نسخة مكررة: ${e?.message || e}`
        };
      }
    }
    const existing = key
      ? (Array.isArray(existingContacts) ? existingContacts : [])
        .find(c => safePhoneNumbers(c).some(p => getPhoneMatchKey(p.number) === key))
      : undefined;
    if (existing) {
      const distinctKeys = new Set(
        safePhoneNumbers(existing).map(p => getPhoneMatchKey(p.number)).filter(Boolean)
      );
      if (distinctKeys.size > 1) {
        return { success: true, existed: true };
      }
      try {
        if (this.isNativeAndroid()) {
          await ContactsManager.updateContactName({
            contactId: existing.id,
            newDisplayName: contact.displayName.trim(),
            note: contactText(contact.note).trim() || undefined
          });
        } else {
          existing.displayName = contact.displayName.trim();
          existing.note = mergeContactNote(existing.note, contact.note);
        }
        return { success: true, existed: true };
      } catch (e: any) {
        console.error('Failed to update existing contact:', e);
        return { success: false, existed: true, error: e?.message || String(e) };
      }
    }

    if (this.isNativeAndroid()) {
      try {
        await ContactsManager.createContact({
          displayName: contact.displayName.trim(),
          phoneNumber: contact.phoneNumber.trim(),
          note: contactText(contact.note).trim() || undefined
        });
        return { success: true, existed: false };
      } catch (e: any) {
        console.error('Failed to create native contact:', e);
        return { success: false, error: e?.message || String(e) };
      }
    } else {
      // In web simulation, add to simulatedWebContacts
      if (!simulatedWebContacts) {
        simulatedWebContacts = [];
      }
      const newId = `sim_contact_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      simulatedWebContacts.push({
        id: newId,
        displayName: contact.displayName.trim(),
        phoneNumbers: [{
          number: contact.phoneNumber.trim(),
          normalizedNumber: normalizeEgyptianPhone(contact.phoneNumber)
        }],
        note: contactText(contact.note).trim() || undefined,
        isGoogleAccount: true,
        isReadOnly: false
      });
      return { success: true, existed: false };
    }
  },

  /**
   * Batch creates multiple contacts in device storage.
   * FIX165-J (team23 P2-3): deduped by phone match key, within the
   * batch and against the phone — existing numbers are renamed via
   * createContact, only genuinely new numbers are inserted. If the
   * phone contacts cannot be read, everything fails honestly instead
   * of duplicating every number.
   */
  async batchCreateContacts(
    contacts: Array<{ displayName: string; phoneNumber: string; note?: string }>,
    onProgress?: (current: number, total: number, contactName: string) => void
  ): Promise<{ createdCount: number; failedCount: number; errors: string[] }> {
    const safeContacts = Array.isArray(contacts) ? contacts : [];
    const total = safeContacts.length;
    let createdCount = 0;
    let failedCount = 0;
    const errors: string[] = [];

    let existingContacts: RawDeviceContact[];
    try {
      existingContacts = await this.fetchRawContacts([]);
    } catch (e: any) {
      return {
        createdCount: 0,
        failedCount: total,
        errors: [`تعذر قراءة جهات اتصال الهاتف (إذن مرفوض؟) — لم يتم إنشاء أي نسخ مكررة: ${e?.message || e}`]
      };
    }
    const existingKeys = new Set<string>();
    existingContacts.forEach(c => safePhoneNumbers(c).forEach(p => {
      const k = getPhoneMatchKey(p.number);
      if (k) existingKeys.add(k);
    }));

    const seenBatchKeys = new Set<string>();
    const toInsert: typeof contacts = [];
    for (let i = 0; i < total; i++) {
      const c = safeContacts[i];
      safeProgress(onProgress, i + 1, total, contactText(c?.displayName));
      if (!c || typeof c.displayName !== 'string' || !c.displayName.trim()
        || typeof c.phoneNumber !== 'string' || !isPlausiblePhoneNumber(c.phoneNumber)) {
        failedCount++;
        errors.push(`خطأ في حفظ "${contactText(c?.displayName)}": اسم فارغ أو رقم هاتف غير صالح`);
        continue;
      }
      const key = getPhoneMatchKey(c.phoneNumber);
      if (key && seenBatchKeys.has(key)) {
        createdCount++; // same number twice in one batch = one contact
        continue;
      }
      if (key) seenBatchKeys.add(key);
      if (key && existingKeys.has(key)) {
        const res = await this.createContact(c, { existingContacts });
        if (res.success) createdCount++;
        else {
          failedCount++;
          errors.push(`خطأ في حفظ "${c.displayName}": ${res.error}`);
        }
      } else {
        toInsert.push(c);
      }
    }

    if (toInsert.length === 0) {
      return { createdCount, failedCount, errors };
    }

    if (this.isNativeAndroid()) {
      try {
        const res = await ContactsManager.batchCreateContacts({ contacts: toInsert });
        // Round15: clamp native counts — a malformed reply reported
        // negative / more-created-than-sent totals to the teacher.
        const clampCount = (v: unknown): number => Number.isFinite(Number(v))
          ? Math.min(Math.max(Math.floor(Number(v)), 0), toInsert.length)
          : 0;
        return {
          createdCount: createdCount + clampCount(res?.createdCount),
          failedCount: failedCount + clampCount(res?.failedCount),
          errors: [...errors, ...(Array.isArray(res?.errors)
            ? res.errors.filter((e: unknown) => typeof e === 'string')
            : [])]
        };
      } catch (e: any) {
        // Fallback to loop if batch plugin call fails.
        // CROSS165-X10: do NOT pass the stale pre-batch contact list —
        // contacts the native batch inserted before throwing would be
        // blind-recreated as duplicates. createContact re-reads the
        // phone book fresh and dedups against what actually landed.
        for (const c of toInsert) {
          const res = await this.createContact(c);
          if (res.success) createdCount++;
          else {
            failedCount++;
            errors.push(`خطأ في حفظ "${c.displayName}": ${res.error}`);
          }
        }
        return { createdCount, failedCount, errors };
      }
    } else {
      // Web simulation
      if (!simulatedWebContacts) {
        simulatedWebContacts = [];
      }
      for (let i = 0; i < toInsert.length; i++) {
        const c = toInsert[i];
        await new Promise(r => setTimeout(r, 60));
        const newId = `sim_contact_${Date.now()}_${i}`;
        simulatedWebContacts.push({
          id: newId,
          displayName: c.displayName.trim(),
          phoneNumbers: [{
            number: c.phoneNumber.trim(),
            normalizedNumber: normalizeEgyptianPhone(c.phoneNumber)
          }],
          note: c.note?.trim(),
          isGoogleAccount: true,
          isReadOnly: false
        });
        createdCount++;
      }
      return { createdCount, failedCount, errors };
    }
  },

  /**
   * Opens native Contact Editor to let user review/save with prefilled fields.
   */
  async openContactEditor(displayName: string, phoneNumber: string, note?: string): Promise<boolean> {
    if (this.isNativeAndroid()) {
      try {
        await ContactsManager.openContactEditor({ displayName, phoneNumber, note });
        return true;
      } catch (e) {
        console.warn('Failed to open native contact editor:', e);
      }
    }
    return false;
  },

  /**
   * Generates standard vCard (v3.0) content for one or more contacts.
   */
  generateVcf(contacts: Array<{ displayName: string; phoneNumber: string; note?: string }>): string {
    // CROSS165-X10: vCard text escaping — a newline/semicolon/comma
    // in an edited contact name or note injected extra vCard lines
    // (e.g. a second TEL) into the exported file.
    const esc = (v: string): string => v
      .replace(/\\/g, '\\\\')
      .replace(/\r\n|\r|\n/g, '\\n')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,');
    const cards = (Array.isArray(contacts) ? contacts : [])
      .filter(c => c && typeof c === 'object'
        && contactText(c.displayName).trim() && contactText(c.phoneNumber).trim())
      .map(c => {
      const lines = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `FN:${esc(contactText(c.displayName).trim())}`,
        `TEL;TYPE=CELL:${esc(contactText(c.phoneNumber).trim())}`
      ];
      if (contactText(c.note).trim()) {
        lines.push(`NOTE:${esc(contactText(c.note).trim())}`);
      }
      lines.push('END:VCARD');
      return lines.join('\r\n');
    });
    return cards.join('\r\n\r\n');
  },

  /**
   * Triggers download of a .vcf contact card file.
   */
  downloadVcf(filename: string, contacts: Array<{ displayName: string; phoneNumber: string; note?: string }>): void {
    const vcfContent = this.generateVcf(contacts);
    const safeFilename = filename.endsWith('.vcf') ? filename : `${filename}.vcf`;
    void saveToPhoneSubfolderAndRegister({
      title: `ملف جهات اتصال الطلاب وأولياء الأمور (${contacts.length} جهة اتصال)`,
      fileName: safeFilename,
      category: 'backups',
      actionType: 'export_data',
      format: 'vcf',
      textContent: vcfContent,
      showNativeToast: true
    });
    const blob = new Blob([vcfContent], { type: 'text/vcard;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeFilename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },

  /**
   * Audits specifically the contacts for a given roster of students against phone contacts.
   * Useful when creating a group to immediately identify which contacts are missing or need updating.
   */
  async auditRosterContacts(
    rosterStudents: Student[],
    allStudents?: Student[]
  ): Promise<{
    missingInPhone: Array<{ student: Student; proposedName: string; phone: string; note?: string }>;
    needsUpdate: Array<{ contact: RawDeviceContact; item: ContactAuditItem; student: Student }>;
    alreadyStandardized: Array<{ contact: RawDeviceContact; item: ContactAuditItem; student: Student }>;
  }> {
    // FIX165-J (team23 P2-2): audit against ALL active students, then
    // filter to the roster. Auditing the roster alone hid siblings in
    // other groups (proposal built from one child, overwriting the
    // sibling-consolidated name) and hid the second family on a
    // shared contact (NEEDS_UPDATE instead of AMBIGUOUS — one tap
    // renamed another family's number). Roster students are merged
    // in by id so just-created students the caller's list may not
    // contain yet are still audited.
    const mergedById = new Map<string, Student>();
    for (const s of Array.isArray(allStudents) ? allStudents : []) {
      if (s && typeof s === 'object' && s.id) mergedById.set(s.id, s);
    }
    const safeRoster = Array.isArray(rosterStudents) ? rosterStudents : [];
    for (const s of safeRoster) {
      if (s && typeof s === 'object' && s.id) mergedById.set(s.id, s);
    }
    const fullAudit = await this.runAudit([...mergedById.values()]);
    const validStudents = safeRoster.filter(s => s && typeof s.parentPhone === 'string' && s.parentPhone && isLiveActiveRecord(s) && s.parentContactType !== 'username' && !isWhatsAppUsername(s.parentPhone) && isPlausiblePhoneNumber(s.parentPhone));
    const studentPhoneKeys = new Set(validStudents.map(s => getPhoneMatchKey(s.parentPhone)));
    const rosterByKey = new Map<string, Student>();
    for (const s of validStudents) {
      const k = getPhoneMatchKey(s.parentPhone);
      if (k && !rosterByKey.has(k)) rosterByKey.set(k, s);
    }
    const rosterStudentFor = (item: ContactAuditItem): Student =>
      rosterByKey.get(getPhoneMatchKey(item.phone)) || item.students[0];

    const missingInPhone = fullAudit.missingStudents
      .filter(m => studentPhoneKeys.has(getPhoneMatchKey(m.phone)))
      .map(m => ({
        student: rosterByKey.get(getPhoneMatchKey(m.phone)) || m.student,
        proposedName: m.proposedName,
        phone: m.phone,
        note: `طالب في ${(rosterByKey.get(getPhoneMatchKey(m.phone)) || m.student).grade} - تطبيق Glück`
      }));

    // FIX165-J (team23 P2-2): DUPLICATE_ON_PHONE items are actionable
    // here too — they were silently omitted from the roster prompt.
    // AMBIGUOUS stays excluded: it needs a manual split first.
    const needsUpdateItems = fullAudit.items
      .filter(i => (i.status === 'NEEDS_UPDATE' || i.status === 'DUPLICATE_ON_PHONE')
        && studentPhoneKeys.has(getPhoneMatchKey(i.phone)));

    const standardizedItems = fullAudit.items
      .filter(i => i.status === 'ALREADY_STANDARDIZED' && studentPhoneKeys.has(getPhoneMatchKey(i.phone)));

    return {
      missingInPhone,
      needsUpdate: needsUpdateItems.map(i => ({
        contact: {
          id: i.id,
          displayName: i.currentName,
          phoneNumbers: [{ number: i.phone }]
        },
        item: i,
        student: rosterStudentFor(i)
      })),
      alreadyStandardized: standardizedItems.map(i => ({
        contact: {
          id: i.id,
          displayName: i.currentName,
          phoneNumbers: [{ number: i.phone }]
        },
        item: i,
        student: rosterStudentFor(i)
      }))
    };
  },

  /**
   * Resets the web simulation contacts cache.
   */
  resetWebSimulation(): void {
    simulatedWebContacts = null;
  }
};
