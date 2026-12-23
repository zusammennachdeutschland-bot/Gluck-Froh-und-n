import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { storage } from '../services/storageService';
import { PREDEFINED_GRADES, COURSE_LEVELS, SCHOOL_GRADES } from '../data/initialData';
import { GradeLevel, ScheduleRecurrence, PaymentDueTiming } from '../types';
import { DEFAULT_PAYMENT_DUE_TIMING } from '../shared/paymentDueTiming';
import { filterSelectableGroups, isSelectableGroup, resolveDefaultGrade, resolveGroupOptionLabel } from '../utils/lessonUtils';
import { X, UserPlus, Info, Phone, AtSign, Sparkles, Repeat, RotateCcw } from 'lucide-react';
import { isWhatsAppUsername, cleanWhatsAppUsername } from '../utils/phoneUtils';
import { isLikelyFemaleStudent } from '../utils/genderUtils';
import { transliterateArabicNameToEnglish, ensureTwoPartName } from '../utils/nameUtils';
import { normalizeEgyptianPhone, isPlausiblePhoneNumber } from '../utils/contactsStandardizer';
import { findDuplicateNameInGroup, isStrictWhatsAppUsernameInput } from '../utils/studentGroupGuards';
import { normalizeExtraGroupIds, toggleExtraGroupId } from '../utils/studentGroups';

interface AddStudentModalProps {
  onClose: () => void;
  initialGroupId?: string;
}

export const AddStudentModal: React.FC<AddStudentModalProps> = ({ onClose, initialGroupId }) => {
  const { groups, students, addStudent, t, _t, language, profile } = useApp();

  // Helper for inline translations
  
  const [name, setName] = useState('');
  const [gender, setGender] = useState<'male' | 'female'>('male');
  const [hasManualGender, setHasManualGender] = useState(false);
  const [certificateName, setCertificateName] = useState('');
  // S8-159: last auto-generated Latin suggestion; Arabic-name edits only
  // overwrite certificateName while it still equals that suggestion (or
  // is empty), never a manual correction.
  const lastAutoCertNameRef = useRef('');
  const submittingRef = useRef(false);
  // Review19 #29: archived/deleted groups are never offered or chosen
  // by default — a student saved into one gets no expected lessons and
  // vanishes from the active group views.
  const selectableGroups = filterSelectableGroups(groups);
  const initialSelectableGroup =
    (initialGroupId && isSelectableGroup(groups.find(x => x.id === initialGroupId))
      ? groups.find(x => x.id === initialGroupId)
      : undefined) || selectableGroups[0];
  const [groupId, setGroupId] = useState(initialSelectableGroup?.id || '');
  // Sandbox 2026-12-22: extra groups at creation (was edit-only, so a
  // two-group student needed a second save after creating).
  const [extraGroupIds, setExtraGroupIds] = useState<string[]>([]);
  const [grade, setGrade] = useState<GradeLevel>(() => {
    if (initialSelectableGroup?.grade) return initialSelectableGroup.grade;
    return resolveDefaultGrade(groups, profile.defaultGrade);
  });
  const [parentName, setParentName] = useState('');
  // Q35: explicit father/mother choice — the auto-generated contact name follows it ("أبو {name}" vs "أم {name}").
  const [parentRelation, setParentRelation] = useState<'father' | 'mother'>('mother');
  const [parentContactType, setParentContactType] = useState<'phone' | 'username'>('phone');
  const [parentPhone, setParentPhone] = useState('');
  const [studentContactType, setStudentContactType] = useState<'phone' | 'username'>('phone');
  const [studentPhone, setStudentPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [scheduleRecurrence, setScheduleRecurrence] = useState<ScheduleRecurrence>(() => {
    if (initialSelectableGroup?.scheduleRecurrence && initialSelectableGroup.scheduleRecurrence !== 'weekly') {
      return initialSelectableGroup.scheduleRecurrence;
    }
    return 'weekly';
  });
  // When this student's cycle/package fee is due (default: on cycle completion).
  const [paymentDueTiming, setPaymentDueTiming] = useState<PaymentDueTiming>(DEFAULT_PAYMENT_DUE_TIMING);

  const selectedGroup = groups.find(g => g.id === groupId);

  // Track filled / entered fields
  const isNameFilled = !!name.trim();
  const isCertNameFilled = !!certificateName.trim();
  const isParentNameFilled = !!parentName.trim();
  const isParentPhoneFilled = !!parentPhone.trim();
  const isStudentPhoneFilled = !!studentPhone.trim();
  const isNotesFilled = !!notes.trim();

  const filledFieldsCount = [
    isNameFilled,
    isCertNameFilled,
    isParentNameFilled,
    isParentPhoneFilled,
    isStudentPhoneFilled,
    isNotesFilled
  ].filter(Boolean).length;

  const handleClearForm = async () => {
    setName('');
    setCertificateName('');
    lastAutoCertNameRef.current = '';
    setGender('male');
    setHasManualGender(false);
    setParentName('');
    setParentRelation('mother');
    setParentPhone('');
    setParentContactType('phone');
    setStudentPhone('');
    setStudentContactType('phone');
    setNotes('');
    setPaymentDueTiming(DEFAULT_PAYMENT_DUE_TIMING);
    // Round-4: "clear everything and start over" also resets the
    // group/grade/rhythm the draft (or a manual pick) had set, and
    // the stale form error — they used to survive the clear, so the
    // "fresh" form silently targeted the cleared draft's group.
    setGroupId(initialSelectableGroup?.id || '');
    setGrade(initialSelectableGroup?.grade || resolveDefaultGrade(groups, profile.defaultGrade));
    setScheduleRecurrence(
      initialSelectableGroup?.scheduleRecurrence && initialSelectableGroup.scheduleRecurrence !== 'weekly'
        ? initialSelectableGroup.scheduleRecurrence
        : 'weekly'
    );
    setFormError(null);
    // Round-3: clearing before the async draft load lands must win —
    // loadDraft may already hold the stored draft and would re-apply
    // it over the cleared form.
    draftTouchedRef.current = true;
    await storage.removeItem('dl_draft_add_student');
  };

  // Draft load/save coordination: typing before the async draft load
  // lands must not be overwritten by it, and clearing every field
  // must clear the stored draft too (it used to resurrect on reopen).
  const draftLoadedRef = useRef(false);
  const draftTouchedRef = useRef(false);
  // Round-3: first-render values of the non-text fields, so a change
  // to ONLY gender/group/grade/timing before the draft loads also
  // counts as touched (it used to be overwritten by the draft).
  const initialDraftFieldsRef = useRef({ groupId, grade, scheduleRecurrence });
  const [draftReady, setDraftReady] = useState(false);

  // Load draft on mount
  useEffect(() => {
    async function loadDraft() {
      let draft: any = null;
      try {
        draft = await storage.getItem<any>('dl_draft_add_student');
      } catch {
        draft = null; // unreadable draft: start fresh, saving still works
      }
      draftLoadedRef.current = true;
      setDraftReady(true);
      if (draft && !draftTouchedRef.current) {
        if (draft.name) setName(draft.name);
        // Gender rides the draft (manual pick included); a legacy
        // draft without it re-derives from the name like typing does
        // — a girl's draft used to reopen as 'male'.
        if (draft.gender === 'male' || draft.gender === 'female') {
          setGender(draft.gender);
          setHasManualGender(draft.hasManualGender === true);
        } else if (draft.name) {
          setGender(isLikelyFemaleStudent(draft.name) ? 'female' : 'male');
        }
        if (draft.certificateName) {
          setCertificateName(draft.certificateName);
          // Discovery A3: a restored AUTO suggestion must stay
          // auto — without this, editing the Arabic name after
          // reopening left the certificate name stale (old name).
          // A manual correction (≠ transliteration) stays manual.
          if (draft.name && draft.certificateName === transliterateArabicNameToEnglish(draft.name)) {
            lastAutoCertNameRef.current = draft.certificateName;
          }
        }
        // S8-158: the group this modal was opened for wins over a stale
        // draft's group; also ignore a draft group that no longer exists.
        if (!initialGroupId && draft.groupId && isSelectableGroup(groups.find(g => g.id === draft.groupId))) setGroupId(draft.groupId);
        if (!initialGroupId && draft.scheduleRecurrence) setScheduleRecurrence(draft.scheduleRecurrence); // Review21: opening group's rhythm wins over stale draft
        if (draft.paymentDueTiming === 'upfront' || draft.paymentDueTiming === 'on_completion') setPaymentDueTiming(draft.paymentDueTiming);
        if (!initialGroupId && draft.grade) setGrade(draft.grade); // S8-158 keep opening group's grade
        if (draft.parentName) setParentName(draft.parentName);
        if (draft.parentRelation === 'father' || draft.parentRelation === 'mother') setParentRelation(draft.parentRelation);
        if (draft.parentContactType) setParentContactType(draft.parentContactType);
        if (draft.parentPhone) {
          setParentPhone(draft.parentPhone);
          if (isWhatsAppUsername(draft.parentPhone) || draft.parentPhone.startsWith('@')) {
            setParentContactType('username');
          }
        }
        if (draft.studentContactType) setStudentContactType(draft.studentContactType);
        if (draft.studentPhone) {
          setStudentPhone(draft.studentPhone);
          if (isWhatsAppUsername(draft.studentPhone) || draft.studentPhone.startsWith('@')) {
            setStudentContactType('username');
          }
        }
        if (draft.notes) setNotes(draft.notes);
      }
    }
    loadDraft();
  }, []);

  // Save draft on state changes
  useEffect(() => {
    // Round-2: never write before the stored draft has loaded —
    // typing one character first used to overwrite the stored draft
    // with defaults for every other field (parent phone, group,
    // gender…) before loadDraft even read it. draftReady in deps
    // re-runs this once loading lands, persisting what was typed
    // (or clearing a draft the teacher already erased by hand).
    if (!draftLoadedRef.current) {
      const init = initialDraftFieldsRef.current;
      if (
        name || certificateName || parentName || parentPhone || studentPhone || notes ||
        gender !== 'male' || hasManualGender || parentRelation !== 'mother' ||
        parentContactType !== 'phone' || studentContactType !== 'phone' ||
        paymentDueTiming !== DEFAULT_PAYMENT_DUE_TIMING ||
        groupId !== init.groupId || grade !== init.grade ||
        scheduleRecurrence !== init.scheduleRecurrence
      ) {
        draftTouchedRef.current = true;
      }
      return;
    }
    if (name || certificateName || parentName || parentPhone || studentPhone || notes) {
      storage.setItem('dl_draft_add_student', {
        name, certificateName, gender, hasManualGender, groupId, scheduleRecurrence, paymentDueTiming, grade, parentName, parentRelation, parentContactType, parentPhone, studentContactType, studentPhone, notes
      });
    } else {
      // Every field cleared by hand — the stored draft goes too, or
      // reopening resurrects what the teacher just erased. (Guarded
      // by draftLoadedRef so the empty first render cannot delete a
      // draft that has not loaded yet.)
      void storage.removeItem('dl_draft_add_student');
    }
  }, [draftReady, name, certificateName, gender, hasManualGender, groupId, scheduleRecurrence, paymentDueTiming, grade, parentName, parentRelation, parentContactType, parentPhone, studentContactType, studentPhone, notes]);

  // Discovery A3: the username auto-switch was one-way — typing a
  // username, clearing it and typing a real mobile left the toggle on
  // 'username' and the number saved as "@01…" (a fake username, every
  // WhatsApp send broken). A plausible mobile switches back to phone.
  const handleParentPhoneChange = (val: string) => {
    setParentPhone(val);
    if (isPlausiblePhoneNumber(val)) {
      setParentContactType('phone');
    } else if (val.startsWith('@') || (val.length > 2 && /[a-zA-Z]/.test(val))) {
      setParentContactType('username');
    }
  };

  const handleStudentPhoneChange = (val: string) => {
    setStudentPhone(val);
    if (isPlausiblePhoneNumber(val)) {
      setStudentContactType('phone');
    } else if (val.startsWith('@') || (val.length > 2 && /[a-zA-Z]/.test(val))) {
      setStudentContactType('username');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !groupId || !isSelectableGroup(selectedGroup)) {
      setFormError(
        selectableGroups.length === 0
          ? _t('مفيش مجموعات نشطة — اعمل مجموعة الأول وبعدين ضيف الطالب.', 'No active groups yet — create a group first, then add the student.', 'Keine aktiven Gruppen vorhanden — bitte zuerst eine Gruppe erstellen.')
          : _t('اكتب اسم الطالب واختار مجموعة نشطة الأول.', 'Enter the student name and pick an active group first.', 'Bitte Schülername eingeben und eine aktive Gruppe wählen.')
      );
      return;
    }
    if (!certificateName.trim()) {
      setFormError(_t('اسم الطالب بالإنجليزية مطلوب للشهادات!', 'Student English name is required for certificates!', 'Der englische Name des Schülers ist für Zertifikate erforderlich!'));
      return;
    }
    if (!parentPhone.trim()) {
      setFormError(_t(
        'رقم هاتف أو يوزر نيم ولي الأمر مطلوب!',
        'Parent phone number or WhatsApp username is required!',
        'Telefonnummer oder WhatsApp-Benutzername der Eltern ist erforderlich!'
      ));
      return;
    }
    // S8-80 + Review21: archived = doesn't exist, never blocks.
    // Discovery A3: shared guard — Arabic respellings / double spaces
    // of the same full name in this group are duplicates too.
    const cleanExtras = normalizeExtraGroupIds(extraGroupIds, groupId)
      .filter((gid) => isSelectableGroup(groups.find((g) => g.id === gid)));
    const isDuplicate = !!findDuplicateNameInGroup(students, name, groupId || '')
      || cleanExtras.some((gid) => !!findDuplicateNameInGroup(students, name, gid));
    if (isDuplicate) {
      setFormError(_t(
        'يوجد طالب بنفس الاسم بالفعل! لا يمكن إضافة اسم مكرر.',
        'A student with the same name already exists! Duplicate names are blocked.',
        'Ein Schüler mit demselben Namen existiert bereits!'
      ));
      return;
    }
    // Review21: real mobile or real username only — "@" alone and
    // "123" used to save as the parent's contact.
    // Discovery A3: a plausible mobile is a PHONE even if the toggle
    // is stale on 'username' (never saved as "@01…"), and a username
    // must be valid exactly as typed — never silently cleaned into a
    // different username.
    const parentIsUserCheck = !isPlausiblePhoneNumber(parentPhone)
      && (parentContactType === 'username' || isWhatsAppUsername(parentPhone));
    if (parentIsUserCheck ? !isStrictWhatsAppUsernameInput(parentPhone) : !isPlausiblePhoneNumber(parentPhone)) {
      setFormError(_t('رقم هاتف ولي الأمر غير صالح — اكتب رقم موبايل صحيح أو يوزر نيم.', 'Parent phone is invalid — enter a real mobile number or username.', 'Ungültige Eltern-Telefonnummer.'));
      return;
    }
    if (studentPhone.trim()) {
      const studentIsUserCheck = !isPlausiblePhoneNumber(studentPhone)
        && (studentContactType === 'username' || isWhatsAppUsername(studentPhone));
      if (studentIsUserCheck ? !isStrictWhatsAppUsernameInput(studentPhone) : !isPlausiblePhoneNumber(studentPhone)) {
        setFormError(_t('رقم هاتف الطالب غير صالح.', 'Student phone is invalid.', 'Ungültige Schüler-Telefonnummer.'));
        return;
      }
    }
    if (submittingRef.current) return; // Review21: double-tap duplicate
    submittingRef.current = true;
    setFormError(null);

    const isParentUser = parentIsUserCheck;
    const cleanParentUser = cleanWhatsAppUsername(parentPhone);
    const finalParentPhone = isParentUser ? `@${cleanParentUser}` : normalizeEgyptianPhone(parentPhone);

    const hasStudentVal = !!studentPhone.trim();
    const isStudentUser = hasStudentVal && !isPlausiblePhoneNumber(studentPhone)
      && (studentContactType === 'username' || isWhatsAppUsername(studentPhone));
    const cleanStudentUser = hasStudentVal ? cleanWhatsAppUsername(studentPhone) : '';
    const finalStudentPhone = hasStudentVal ? (isStudentUser ? `@${cleanStudentUser}` : normalizeEgyptianPhone(studentPhone)) : '';

    const finalParentName = parentName.trim() || (parentRelation === 'father' ? `أبو ${name.trim()}` : `أم ${name.trim()}`);

    addStudent({
      name: name.trim(),
      certificateName: certificateName.trim(),
      gender,
      groupId,
      extraGroupIds: cleanExtras,
      scheduleRecurrence,
      paymentDueTiming,
      grade: grade || selectedGroup?.grade || resolveDefaultGrade(groups, profile.defaultGrade),
      parentName: finalParentName,
      parentPhone: finalParentPhone,
      parentUsername: isParentUser ? cleanParentUser : undefined,
      parentContactType: isParentUser ? 'username' : 'phone',
      studentPhone: finalStudentPhone,
      studentUsername: isStudentUser ? cleanStudentUser : undefined,
      studentContactType: isStudentUser ? 'username' : (hasStudentVal ? 'phone' : undefined),
      notes: notes.trim(),
      avatarUrl: ''
    });

    storage.removeItem('dl_draft_add_student');
    /* confetti removed */
    onClose();
  };

  return (
    <div 
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center pt-[max(24px,env(safe-area-inset-top,24px))] p-0 sm:p-4 pb-0"
    >
      <div role="dialog" aria-modal="true" aria-label={t('auto_add_new_student')} 
        onClick={(e) => e.stopPropagation()}
        className="bg-surface border border-surface-border rounded-t-[28px] sm:rounded-xl pb-safe-bottom sm:pb-0 mb-0 max-h-[calc(100dvh-max(24px,env(safe-area-inset-top,24px)))] overflow-y-auto overscroll-contain w-full max-w-md shadow-2xl overflow-x-hidden animate-scale-up"
      >
        <div data-sheet-handle className="w-12 h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full mx-auto mt-2.5 mb-1 sm:hidden shrink-0" />
        {/* Header */}
        <div className="bg-surface-hover/30 border-b border-surface-border px-3.5 py-2.5 sm:p-4 text-text-main flex items-center justify-between">
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="p-1.5 sm:p-2 bg-primary-soft rounded-lg sm:rounded-xl shrink-0">
              <UserPlus className="w-4 h-4 sm:w-5 sm:h-5 text-primary" />
            </div>
            <h2 className="text-xs sm:text-sm font-black">{t('auto_add_new_student')}</h2>
          </div>
          <button aria-label={_t('إغلاق', 'Close', 'Schließen')} onClick={onClose} className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-1 hover:bg-surface-hover rounded-full transition-colors cursor-pointer">
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-3.5 sm:p-5 space-y-3 sm:space-y-4 max-h-[78vh] overflow-y-auto">
          {formError && (
            <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl p-3 text-xs font-bold text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}
          {/* Top Status & Clear Draft Banner */}
          {filledFieldsCount > 0 ? (
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-2xl flex items-center justify-between text-xs gap-2 shadow-2xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-black text-emerald-900 dark:text-emerald-200">
                      {_t(`تم تعبئة ${filledFieldsCount} حقول`, `${filledFieldsCount} fields filled`, `${filledFieldsCount} Felder ausgefüllt`)}
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                      {_t('مسوّدة نشطة', 'Draft active', 'Entwurf aktiv')}
                    </span>
                  </div>
                  <p className="text-[10px] text-emerald-700 dark:text-emerald-400 truncate mt-0.5">
                    {_t('تُحفظ البيانات تلقائياً، يمكنك المسح للبدء بطالب جديد', 'Saved automatically. Click reset for new student.', 'Automatisch gespeichert.')}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleClearForm}
                className="min-h-[44px] px-2.5 py-1.5 text-xs font-bold bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl transition-all cursor-pointer flex items-center gap-1 shrink-0 shadow-2xs"
                title={_t('مسح كافة البيانات والبدء من جديد', 'Clear form and reset draft', 'Formular zurücksetzen')}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{_t('مسح النموذج', 'Reset', 'Leeren')}</span>
              </button>
            </div>
          ) : (
            <div className="p-2.5 bg-surface-hover/80 border border-surface-border rounded-xl text-center text-[11px] text-text-muted font-medium">
              <span>💡 {_t('أدخل اسم الطالب ورقم ولي الأمر لإضافته للمجموعة', 'Fill student name & parent phone to add student.', 'Geben Sie Name & Telefon ein.')}</span>
            </div>
          )}

          {/* Student Name */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-text-main flex items-center gap-1.5">
                <span>{t('auto_student_name')} <span className="text-rose-500">*</span></span>
                {isNameFilled ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                    <span>✓ {_t('مُدخَل', 'Filled', 'Ausgefüllt')}</span>
                    <button type="button" onClick={() => setName('')} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('مسح', 'Clear', 'Löschen')}>✕</button>
                  </span>
                ) : (
                  <span className="text-[10px] text-text-muted/60">{_t('فارغ', 'Empty', 'Leer')}</span>
                )}
              </label>
              {name.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    const formatted = ensureTwoPartName(name);
                    setName(formatted);
                    if (!certificateName.trim() || certificateName === transliterateArabicNameToEnglish(name)) {
                      const autoEn = transliterateArabicNameToEnglish(formatted);
                      lastAutoCertNameRef.current = autoEn;
                      setCertificateName(autoEn);
                    }
                  }}
                  className="min-h-[44px] text-[10px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                  title={_t('تحويل إلى اسم ثنائي نقي (الاسم + اسم الأب)', 'Format as 2-part name', 'Als 2-teiligen Namen formatieren')}
                >
                  <Sparkles className="w-3 h-3 text-primary" />
                  <span>{_t('ضبط كاسم ثنائي', '2-Part Name', '2-Teiliger Name')}</span>
                </button>
              )}
            </div>
            <input
              type="text"
              required
              placeholder={t('auto_e_g_ahmed_ali')}
              value={name}
              onChange={(e) => {
                const val = e.target.value;
                setName(val);
                if (!hasManualGender && val.trim()) {
                  const predicted = isLikelyFemaleStudent(val) ? 'female' : 'male';
                  setGender(predicted);
                }
                // S8-159: auto-suggest only while certificateName is empty
                // or still equals the previous auto suggestion.
                if (val.trim() && (!certificateName.trim() || certificateName === lastAutoCertNameRef.current)) {
                  const autoEn = transliterateArabicNameToEnglish(val);
                  lastAutoCertNameRef.current = autoEn;
                  setCertificateName(autoEn);
                }
              }}
              className={`min-h-[44px] w-full px-3.5 py-2.5 bg-surface-hover border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary transition-all ${
                isNameFilled ? 'ring-2 ring-emerald-500/30 border-emerald-500/50 bg-emerald-500/5' : 'border-surface-border dark:border-surface-border-soft'
              }`}
            />

            {/* Gender Selector with AI suggestion */}
            <div className="pt-1 flex items-center justify-between gap-2 bg-surface p-2 rounded-xl border border-surface-border">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-text-muted">
                  {_t('جنس الطالب:', 'Gender:', 'Geschlecht:')}
                </span>
                {!hasManualGender && name.trim() && (
                  <span className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded flex items-center gap-1">
                    <Sparkles className="w-2.5 h-2.5" />
                    <span>{_t('اقتراح ذكي من الاسم', 'AI Suggested', 'KI-Vorschlag')}</span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setGender('male');
                    setHasManualGender(true);
                  }}
                  className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center gap-1 border ${
                    gender === 'male'
                      ? 'bg-blue-600 text-white border-blue-500 shadow-2xs'
                      : 'bg-surface hover:bg-surface-hover text-text-muted border-surface-border'
                  }`}
                >
                  <span>👦</span>
                  <span>{_t('ولد (طالب)', 'Boy', 'Junge')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setGender('female');
                    setHasManualGender(true);
                  }}
                  className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center gap-1 border ${
                    gender === 'female'
                      ? 'bg-rose-600 text-white border-rose-500 shadow-2xs'
                      : 'bg-surface hover:bg-surface-hover text-text-muted border-surface-border'
                  }`}
                >
                  <span>👧</span>
                  <span>{_t('بنت (طالبة)', 'Girl', 'Mädchen')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* English/Latin Name for Certificates */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-text-main flex items-center gap-1.5">
                <span>{_t('اسم الطالب بالإنجليزية للشهادات', 'Student English Name (for Certificates)', 'Englischer Name des Schülers')}</span>
                <span className="text-rose-500 text-[10px] font-black font-mono">* REQUIRED</span>
                {isCertNameFilled ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                    <span>✓ {_t('مُدخَل', 'Filled', 'Ausgefüllt')}</span>
                    <button type="button" onClick={() => setCertificateName('')} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('مسح', 'Clear', 'Löschen')}>✕</button>
                  </span>
                ) : (
                  <span className="text-[10px] text-text-muted/60">{_t('فارغ', 'Empty', 'Leer')}</span>
                )}
              </label>
              {certificateName.trim() && (
                <button
                  type="button"
                  onClick={() => setCertificateName(ensureTwoPartName(certificateName))}
                  className="min-h-[44px] text-[10px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 text-primary" />
                  <span>{_t('ضبط كاسم ثنائي', '2-Part Name', '2-Teiliger Name')}</span>
                </button>
              )}
            </div>
            <input
              type="text"
              required
              placeholder={_t('مثال: Ahmed Ali', 'e.g. Ahmed Ali', 'z.B. Ahmed Ali')}
              value={certificateName}
              onChange={(e) => setCertificateName(e.target.value)}
              className={`min-h-[44px] w-full px-3.5 py-2.5 bg-surface-hover border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary font-mono tracking-wide transition-all ${
                isCertNameFilled ? 'ring-2 ring-emerald-500/30 border-emerald-500/50 bg-emerald-500/5' : 'border-surface-border dark:border-surface-border-soft'
              }`}
            />
          </div>

          {/* Group Selection */}
          <div className="space-y-1">
            <label htmlFor="fld-addstudentmodal-1" className="text-xs font-bold text-text-main">
              {t('auto_assigned_group')}
            </label>
            <select id="fld-addstudentmodal-1"
              value={groupId}
              onChange={(e) => {
                const newGId = e.target.value;
                setGroupId(newGId);
                const g = groups.find(item => item.id === newGId);
                if (g) {
                  setGrade(g.grade);
                  if (g.scheduleRecurrence && g.scheduleRecurrence !== 'weekly') {
                    setScheduleRecurrence(g.scheduleRecurrence);
                  }
                }
              }}
              className="min-h-[44px] w-full px-3.5 py-2.5 bg-surface-hover border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary"
            >
              {selectableGroups.map(g => {
                const recBadge = g.scheduleRecurrence === 'biweekly_a'
                  ? '🅰️ أسبوع وآسبوع (أ)'
                  : g.scheduleRecurrence === 'biweekly_b'
                    ? '🅱️ أسبوع وآسبوع (ب)'
                    : '';
                return (
                  <option key={g.id} value={g.id}>
                    {resolveGroupOptionLabel(g, _t('مجموعة بدون اسم', 'Unnamed group', 'Gruppe ohne Namen'), { includeType: true, extra: recBadge })}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Extra groups (student also attends these; money stays on primary) */}
          {selectableGroups.filter((g) => g.id !== groupId).length > 0 && (
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-text-main block">
                {_t('مجموعات إضافية بيحضرها كمان (اختياري)', 'Also attends these groups (optional)', 'Besucht auch diese Gruppen (optional)')}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {selectableGroups.filter((g) => g.id !== groupId).map((g) => (
                  <label key={g.id} className="min-h-[44px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-surface-border bg-surface-hover text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={extraGroupIds.includes(g.id)}
                      onChange={() => setExtraGroupIds((prev) => toggleExtraGroupId(prev, g.id, groupId))}
                      className="w-4 h-4 accent-primary"
                    />
                    <span>{resolveGroupOptionLabel(g, _t('مجموعة بدون اسم', 'Unnamed group', 'Gruppe ohne Namen'))}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Alternating Week Attendance (أسبوع وآسبوع / أسبوع آه وأسبوع لأ) */}
          <div className="space-y-1.5 p-3 rounded-xl bg-surface-hover/80 border border-surface-border">
            <label className="text-xs font-bold text-text-main flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Repeat className="w-3.5 h-3.5 text-primary" />
                {_t('نظام حضور الطالب (أسبوعي / أسبوع وآسبوع)', 'Attendance Recurrence', 'Teilnahme-Rhythmus')}
              </span>
              <span className="text-[10px] text-text-muted font-normal">
                {_t('أسبوع آه وأسبوع لأ', 'Alternating weeks', 'Alle 2 Wochen')}
              </span>
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setScheduleRecurrence('weekly')}
                className={`min-h-[44px] py-2 px-1.5 rounded-lg text-xs font-bold border transition-all text-center cursor-pointer ${
                  scheduleRecurrence === 'weekly'
                    ? 'bg-primary text-white border-primary shadow-xs'
                    : 'bg-surface text-text-muted hover:text-text-main border-surface-border'
                }`}
              >
                <div>{_t('كل أسبوع', 'Every Week', 'Jede Woche')}</div>
                <div className="text-[9px] opacity-80 font-normal">{_t('حضور أسبوعي', 'Weekly', 'Wöchentlich')}</div>
              </button>
              <button
                type="button"
                onClick={() => setScheduleRecurrence('biweekly_a')}
                className={`min-h-[44px] py-2 px-1.5 rounded-lg text-xs font-bold border transition-all text-center cursor-pointer ${
                  scheduleRecurrence === 'biweekly_a'
                    ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                    : 'bg-surface text-text-muted hover:text-text-main border-surface-border'
                }`}
              >
                <div>🅰️ {_t('أسبوع (أ)', 'Week A', 'Woche A')}</div>
                <div className="text-[9px] opacity-80 font-normal">{_t('هذا الأسبوع', 'This week', 'Diese Woche')}</div>
              </button>
              <button
                type="button"
                onClick={() => setScheduleRecurrence('biweekly_b')}
                className={`min-h-[44px] py-2 px-1.5 rounded-lg text-xs font-bold border transition-all text-center cursor-pointer ${
                  scheduleRecurrence === 'biweekly_b'
                    ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                    : 'bg-surface text-text-muted hover:text-text-main border-surface-border'
                }`}
              >
                <div>🅱️ {_t('أسبوع (ب)', 'Week B', 'Woche B')}</div>
                <div className="text-[9px] opacity-80 font-normal">{_t('الأسبوع القادم', 'Next week', 'Nächste Woche')}</div>
              </button>
            </div>
            {scheduleRecurrence === 'biweekly_a' && (
              <p className="text-[10px] text-primary font-medium mt-1">
                {_t('يحضر هذا الطالب في أسبوع (أ) فقط بالتناوب. متوافق مع جدول الحصص والمالية.', 'Attends on Week A only. Synced with schedule & finance.', 'Nimmt nur an Woche A teil.')}
              </p>
            )}
            {scheduleRecurrence === 'biweekly_b' && (
              <p className="text-[10px] text-primary font-medium mt-1">
                {_t('يحضر هذا الطالب في أسبوع (ب) فقط بالتناوب. متوافق مع جدول الحصص والمالية.', 'Attends on Week B only. Synced with schedule & finance.', 'Nimmt nur an Woche B teil.')}
              </p>
            )}
          </div>

          {/* Pricing Info Inherited Notice */}
          {selectedGroup && (
            <div className="bg-primary-soft dark:bg-primary-soft/40 border border-primary-border/80 dark:border-primary-border/60 rounded-xl p-3 flex items-start gap-2 text-xs text-primary-hover dark:text-primary/70 transition-all">
              <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">{t('auto_inherited_pricing')}</p>
                <p className="text-[11px] text-primary dark:text-primary mt-0.5">
                  {t('auto_package')}
                  <span className="font-mono font-bold">{selectedGroup.monthlyPackagePrice} EGP</span> / {selectedGroup.sessionCount} {t('auto_sessions')}.
                  {_t(` يتم التوريث تلقائياً من ${selectedGroup.name}.`, ` Inherited automatically from ${selectedGroup.name}.`, ` Preis wird automatisch von ${selectedGroup.name} übernommen.`)}
                </p>
                {selectedGroup.scheduleRecurrence && selectedGroup.scheduleRecurrence !== 'weekly' && (
                  <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-primary/10 border border-primary/20 text-[10px] font-black text-primary">
                    <span>{selectedGroup.scheduleRecurrence === 'biweekly_a' ? '🅰️' : '🅱️'}</span>
                    <span>
                      {selectedGroup.scheduleRecurrence === 'biweekly_a'
                        ? _t('نظام أسبوع وآسبوع (أ): الحصص تُحسب وتُجدول في أسبوع (أ) فقط بالتناوب.', 'Bi-weekly (A): Lessons scheduled on Week A only.', 'Alle 2 Wochen (A): Unterricht in Woche A.')
                        : _t('نظام أسبوع وآسبوع (ب): الحصص تُحسب وتُجدول في أسبوع (ب) فقط بالتناوب.', 'Bi-weekly (B): Lessons scheduled on Week B only.', 'Alle 2 Wochen (B): Unterricht in Woche B.')}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Payment Due Timing — when this student's cycle/package fee is due */}
          <div className="space-y-1.5 p-3 rounded-xl bg-surface-hover/80 border border-surface-border">
            <label className="text-xs font-bold text-text-main flex items-center justify-between">
              <span>{_t('الدفع', 'Payment Due', 'Zahlung fällig')}</span>
              <span className="text-[10px] text-text-muted font-normal">
                {_t('موعد استحقاق رسوم السايكل', 'Cycle fee due date', 'Fälligkeit der Paketgebühr')}
              </span>
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setPaymentDueTiming('upfront')}
                className={`min-h-[44px] py-2 px-1.5 rounded-lg text-xs font-bold border transition-all text-center cursor-pointer ${
                  paymentDueTiming === 'upfront'
                    ? 'bg-primary text-white border-primary shadow-xs'
                    : 'bg-surface text-text-muted hover:text-text-main border-surface-border'
                }`}
              >
                <div>{_t('مقدماً مع بداية السايكل', 'Upfront at cycle start', 'Im Voraus')}</div>
                <div className="text-[9px] opacity-80 font-normal">{_t('يستحق مع بداية السايكل', 'Due at cycle start', 'Fällig zu Beginn')}</div>
              </button>
              <button
                type="button"
                onClick={() => setPaymentDueTiming('on_completion')}
                className={`min-h-[44px] py-2 px-1.5 rounded-lg text-xs font-bold border transition-all text-center cursor-pointer ${
                  paymentDueTiming === 'on_completion'
                    ? 'bg-primary text-white border-primary shadow-xs'
                    : 'bg-surface text-text-muted hover:text-text-main border-surface-border'
                }`}
              >
                <div>{_t('مع اكتمال السايكل', 'On cycle completion', 'Nach Abschluss')}</div>
                <div className="text-[9px] opacity-80 font-normal">{_t('يستحق بعد اكتمال السايكل', 'Due after cycle completes', 'Fällig nach Abschluss')}</div>
              </button>
            </div>
          </div>

          {/* Predefined Grade / Course Level */}
          <div className="space-y-1">
            <label htmlFor="fld-addstudentmodal-2" className="text-xs font-bold text-text-main">
              {_t('المستوى / الصف الدراسي (Grade / Level)', 'Grade / Course Level', 'Klassenstufe / Sprachniveau')}
            </label>
            <select id="fld-addstudentmodal-2"
              value={grade}
              onChange={(e) => setGrade(e.target.value as GradeLevel)}
              className="min-h-[44px] w-full px-3.5 py-2.5 bg-surface-hover border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <optgroup label={_t('مستويات الكورسات واللغات (Courses)', 'Language Course Levels (CEFR)', 'Sprachniveaus')}>
                {COURSE_LEVELS.map(g => (
                  <option key={g} value={g}>
                    {g} - {_t(g === 'A1' ? 'A1 (مبتدئ أول)' : g === 'A2' ? 'A2 (مبتدئ متقدم)' : g === 'B1' ? 'B1 (متوسط أول)' : g === 'B2' ? 'B2 (متوسط متقدم)' : g === 'C1' ? 'C1 (متقدم)' : 'C2 (متقن)', g, g)}
                  </option>
                ))}
              </optgroup>
              <optgroup label={_t('الصفوف المدرسية (School Grades)', 'School Grades', 'Schulklassen')}>
                {SCHOOL_GRADES.map(g => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* Parent Name */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-text-main flex items-center gap-1.5">
                <span>{t('auto_parent_name')}</span>
                {isParentNameFilled ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                    <span>✓ {_t('مُدخَل', 'Filled', 'Ausgefüllt')}</span>
                    <button type="button" onClick={() => setParentName('')} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('مسح', 'Clear', 'Löschen')}>✕</button>
                  </span>
                ) : (
                  <span className="text-[10px] text-text-muted/60">{_t('فارغ', 'Empty', 'Leer')}</span>
                )}
              </label>
            </div>
            <input
              type="text"
              placeholder={t('auto_e_g_ali_mahmoud')}
              value={parentName}
              onChange={(e) => setParentName(e.target.value)}
              className={`min-h-[44px] w-full px-3.5 py-2.5 bg-surface-hover border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary transition-all ${
                isParentNameFilled ? 'ring-2 ring-emerald-500/30 border-emerald-500/50 bg-emerald-500/5' : 'border-surface-border dark:border-surface-border-soft'
              }`}
            />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center bg-surface-hover border border-surface-border rounded-lg p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setParentRelation('father')}
                  className={`min-h-[44px] px-2.5 py-1 rounded-md transition-all cursor-pointer ${parentRelation === 'father' ? 'bg-primary text-white shadow-2xs' : 'text-text-muted hover:text-text-main'}`}
                >
                  {_t('والد (أبو)', 'Father', 'Vater')}
                </button>
                <button
                  type="button"
                  onClick={() => setParentRelation('mother')}
                  className={`min-h-[44px] px-2.5 py-1 rounded-md transition-all cursor-pointer ${parentRelation === 'mother' ? 'bg-primary text-white shadow-2xs' : 'text-text-muted hover:text-text-main'}`}
                >
                  {_t('والدة (أم)', 'Mother', 'Mutter')}
                </button>
              </div>
              {!isParentNameFilled && isNameFilled && (
                <span className="text-[10px] text-text-muted font-medium">
                  {_t(`هيتسجل كـ "${parentRelation === 'father' ? 'أبو' : 'أم'} ${name.trim()}"`, `Will be saved as "${parentRelation === 'father' ? 'Father of' : 'Mother of'} ${name.trim()}"`, `Wird gespeichert als "${parentRelation === 'father' ? 'Vater von' : 'Mutter von'} ${name.trim()}"`)}
                </span>
              )}
            </div>
          </div>

          {/* Phone Numbers / WhatsApp Usernames */}
          <div className="space-y-3">
            {/* Parent Contact */}
            <div className={`space-y-1.5 p-2.5 rounded-xl border transition-all ${
              isParentPhoneFilled ? 'bg-emerald-500/5 border-emerald-500/40 ring-2 ring-emerald-500/30' : 'bg-slate-50/50 dark:bg-slate-800/30 border-surface-border-soft'
            }`}>
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-text-main flex items-center gap-1.5">
                  <span>{_t('هاتف أو يوزر نيم ولي الأمر *', 'Parent Phone or WhatsApp Username *', 'Eltern Telefon / WhatsApp-User *')}</span>
                  {isParentPhoneFilled ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                      <span>✓ {_t('مُدخَل', 'Filled', 'Ausgefüllt')}</span>
                      <button type="button" onClick={() => setParentPhone('')} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('مسح', 'Clear', 'Löschen')}>✕</button>
                    </span>
                  ) : (
                    <span className="text-[10px] text-text-muted/60">{_t('فارغ', 'Empty', 'Leer')}</span>
                  )}
                </label>
                <div className="flex items-center bg-surface border border-surface-border rounded-lg p-0.5 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => {
                      setParentContactType('phone');
                      if (parentPhone.startsWith('@')) setParentPhone(parentPhone.replace(/^@/, ''));
                    }}
                    className={`min-h-[44px] px-2 py-0.5 rounded-md flex items-center gap-1 transition-all cursor-pointer ${
                      parentContactType === 'phone'
                        ? 'bg-primary text-white shadow-2xs'
                        : 'text-text-muted hover:text-text-main'
                    }`}
                  >
                    <Phone className="w-2.5 h-2.5" />
                    <span>{_t('هاتف', 'Phone', 'Tel')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setParentContactType('username');
                      if (parentPhone && !parentPhone.startsWith('@')) setParentPhone(`@${parentPhone}`);
                    }}
                    className={`min-h-[44px] px-2 py-0.5 rounded-md flex items-center gap-1 transition-all cursor-pointer ${
                      parentContactType === 'username'
                        ? 'bg-primary text-white shadow-2xs'
                        : 'text-text-muted hover:text-text-main'
                    }`}
                  >
                    <AtSign className="w-2.5 h-2.5" />
                    <span>{_t('يوزر نيم', 'Username', 'User')}</span>
                  </button>
                </div>
              </div>

              <div className="relative">
                <div className="absolute inset-y-0 start-0 ps-3 flex items-center pointer-events-none text-text-muted">
                  {parentContactType === 'username' ? (
                    <AtSign className="w-3.5 h-3.5 text-primary" />
                  ) : (
                    <Phone className="w-3.5 h-3.5 text-primary" />
                  )}
                </div>
                <input
                  type="text"
                  required
                  inputMode={parentContactType === 'phone' ? 'tel' : 'text'}
                  dir="ltr"
                  placeholder={parentContactType === 'username' ? '@username (e.g. @ahmed_ali)' : '+20 100 123 4567'}
                  value={parentPhone}
                  onChange={(e) => handleParentPhoneChange(e.target.value)}
                  className="min-h-[44px] w-full ps-9 pe-3 py-2 bg-surface border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-mono font-medium focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            {/* Student Contact (Optional) */}
            <div className={`space-y-1.5 p-2.5 rounded-xl border transition-all ${
              isStudentPhoneFilled ? 'bg-emerald-500/5 border-emerald-500/40 ring-2 ring-emerald-500/30' : 'bg-slate-50/50 dark:bg-slate-800/30 border-surface-border-soft'
            }`}>
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-text-muted flex items-center gap-1.5">
                  <span>{_t('هاتف أو يوزر نيم الطالب (اختياري)', 'Student Phone or WhatsApp Username (Optional)', 'Schüler Telefon / User (Optional)')}</span>
                  {isStudentPhoneFilled ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                      <span>✓ {_t('مُدخَل', 'Filled', 'Ausgefüllt')}</span>
                      <button type="button" onClick={() => setStudentPhone('')} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('مسح', 'Clear', 'Löschen')}>✕</button>
                    </span>
                  ) : (
                    <span className="text-[10px] text-text-muted/60">{_t('فارغ', 'Empty', 'Leer')}</span>
                  )}
                </label>
                <div className="flex items-center bg-surface border border-surface-border rounded-lg p-0.5 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => {
                      setStudentContactType('phone');
                      if (studentPhone.startsWith('@')) setStudentPhone(studentPhone.replace(/^@/, ''));
                    }}
                    className={`min-h-[44px] px-2 py-0.5 rounded-md flex items-center gap-1 transition-all cursor-pointer ${
                      studentContactType === 'phone'
                        ? 'bg-primary text-white shadow-2xs'
                        : 'text-text-muted hover:text-text-main'
                    }`}
                  >
                    <Phone className="w-2.5 h-2.5" />
                    <span>{_t('هاتف', 'Phone', 'Tel')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStudentContactType('username');
                      if (studentPhone && !studentPhone.startsWith('@')) setStudentPhone(`@${studentPhone}`);
                    }}
                    className={`min-h-[44px] px-2 py-0.5 rounded-md flex items-center gap-1 transition-all cursor-pointer ${
                      studentContactType === 'username'
                        ? 'bg-primary text-white shadow-2xs'
                        : 'text-text-muted hover:text-text-main'
                    }`}
                  >
                    <AtSign className="w-2.5 h-2.5" />
                    <span>{_t('يوزر نيم', 'Username', 'User')}</span>
                  </button>
                </div>
              </div>

              <div className="relative">
                <div className="absolute inset-y-0 start-0 ps-3 flex items-center pointer-events-none text-text-muted">
                  {studentContactType === 'username' ? (
                    <AtSign className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Phone className="w-3.5 h-3.5 text-primary" />
                  )}
                </div>
                <input
                  type="text"
                  inputMode={studentContactType === 'phone' ? 'tel' : 'text'}
                  dir="ltr"
                  placeholder={studentContactType === 'username' ? '@student_username' : '+20 101 123 4567'}
                  value={studentPhone}
                  onChange={(e) => handleStudentPhoneChange(e.target.value)}
                  className="min-h-[44px] w-full ps-9 pe-3 py-2 bg-surface border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-mono font-medium focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-text-main flex items-center gap-1.5">
                <span>{t('auto_student_notes')}</span>
                {isNotesFilled ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                    <span>✓ {_t('مُدخَل', 'Filled', 'Ausgefüllt')}</span>
                    <button type="button" onClick={() => setNotes('')} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('مسح', 'Clear', 'Löschen')}>✕</button>
                  </span>
                ) : (
                  <span className="text-[10px] text-text-muted/60">{_t('فارغ', 'Empty', 'Leer')}</span>
                )}
              </label>
            </div>
            <textarea
              rows={2}
              placeholder={t('auto_special_focus_notes_or_weakn')}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={`min-h-[44px] w-full px-3 py-2 bg-surface-hover border rounded-xl text-xs focus:outline-none transition-all ${
                isNotesFilled ? 'ring-2 ring-emerald-500/30 border-emerald-500/50 bg-emerald-500/5' : 'border-surface-border dark:border-surface-border-soft'
              }`}
            />
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            className="min-h-[44px] w-full bg-primary hover:bg-primary-hover active:scale-95 text-white font-bold text-xs py-3 rounded-lg shadow-md transition-all cursor-pointer active:scale-95 hover:shadow-lg hover:shadow-primary/30"
          >
            {t('auto_save_student')}
          </button>
        </form>
      </div>
    </div>
  );
};
