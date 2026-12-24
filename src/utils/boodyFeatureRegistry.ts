import type { AssistantAction } from './aiAssistant';

/**
 * STANDING RULE (Abdo, 2026-12-20): «أي حاجة جديدة أحطها خليه ليه
 * أوبشن ليها» — every new feature added to Gluck must ship with a
 * Boody option/action for it in the SAME change. Boody acts in the
 * program as Abdo does; a feature he cannot reach or operate through
 * Boody is not finished.
 *
 * How to comply when adding a feature:
 * 1. Add/extend the Boody action in src/utils/aiAssistant.ts
 *    (AssistantAction + ALL_ACTION_TYPES + Zod schema + validator +
 *    executor + prompt), with the confirmation card for anything
 *    destructive or money-moving.
 * 2. Register it below: a new tab/sub/modal gets a registry entry;
 *    a new component/page/service file gets a
 *    BOODY_FEATURE_FILE_COVERAGE entry naming its Boody action(s).
 * 3. `src/tests/boodyFeatureGuard20261220.test.ts` fails until both
 *    are done. Do NOT add new files to the frozen 2026-12-20 baseline
 *    lists — the guard hashes them precisely to stop that shortcut.
 *
 * `access: 'open' | 'read'` is only for genuinely read-only surfaces
 * and must carry an `exemption` explaining why there is nothing to
 * execute. Everything else needs at least one non-navigation action.
 */
export type BoodyActionType = AssistantAction['type'];
export type BoodyFeatureKind = 'tab' | 'sub' | 'modal' | 'file';
export type BoodyFeatureAccess = 'execute' | 'open' | 'read';

export interface BoodyFeatureCoverage {
  id: string;
  kind: BoodyFeatureKind;
  labelAr: string;
  actions: readonly BoodyActionType[];
  access: BoodyFeatureAccess;
  exemption?: string;
}

export interface BoodyFileCoverage {
  labelAr: string;
  actions: readonly BoodyActionType[];
  access: BoodyFeatureAccess;
  exemption?: string;
}

export const BOODY_FEATURE_RULE_AR =
  'أي ميزة جديدة في البرنامج لازم يكون لبودي أوبشن/فعل ليها في نفس التغيير.';

/**
 * Redundant screens hidden behind Boody (Abdo, 2026-12-20: «الباقي
 * تمام» after the redundant-screens audit). Entry points are hidden
 * from the primary UI; the components/code stay as fallback and Boody
 * is the primary door. Flip SHOW_REDUNDANT_SCREENS to true to bring
 * every entry point back in one move — nothing was deleted.
 * Explicitly NOT hidden, by Abdo's word: dock reorder
 * (ReorderBottomNavModal, «لا عادي سيبها») and the setup wizard
 * (SetupWizard, «لا خليه»). SelectParentCallModal also stays: it is
 * the functional who-to-message picker in the lesson card, not a
 * form Boody replaces.
 */
export const SHOW_REDUNDANT_SCREENS = false;
export const HIDDEN_REDUNDANT_SCREEN_IDS = [
  'name_transliteration',
  'quick_gender',
  'free_time',
  'group_analytics',
  'global_search',
  'custom_color',
  'ai_import',
  'certificate_background_designer',
  'contacts_unification',
  'student_phone_sync',
  'data_health',
  'smart_data_cleanup',
  'grain_matcher',
  'zoom_cleanup',
  'export_screens',
  'downloaded_files',
] as const;
export type HiddenRedundantScreenId = (typeof HIDDEN_REDUNDANT_SCREEN_IDS)[number];
export const isRedundantScreenHidden = (id: HiddenRedundantScreenId): boolean =>
  !SHOW_REDUNDANT_SCREENS && (HIDDEN_REDUNDANT_SCREEN_IDS as readonly string[]).includes(id);

const tab = (
  id: string,
  labelAr: string,
  actions: readonly BoodyActionType[],
  access: BoodyFeatureAccess = 'execute',
  exemption?: string,
): BoodyFeatureCoverage => ({ id, kind: 'tab', labelAr, actions, access, exemption });
const sub = (
  id: string,
  labelAr: string,
  actions: readonly BoodyActionType[],
  access: BoodyFeatureAccess = 'execute',
  exemption?: string,
): BoodyFeatureCoverage => ({ id, kind: 'sub', labelAr, actions, access, exemption });
const modal = (
  id: string,
  labelAr: string,
  actions: readonly BoodyActionType[],
  access: BoodyFeatureAccess = 'execute',
  exemption?: string,
): BoodyFeatureCoverage => ({ id, kind: 'modal', labelAr, actions, access, exemption });

export const BOODY_TAB_COVERAGE: readonly BoodyFeatureCoverage[] = [
  tab('home', 'الرئيسية', ['navigate', 'add_todo', 'toggle_todo', 'delete_todo', 'add_task', 'cancel_task', 'complete_task', 'refresh_data']),
  tab('schedule', 'الجدول', ['navigate', 'add_lesson', 'reschedule_lesson', 'cancel_lesson', 'delete_lesson', 'complete_lesson', 'open_lesson', 'change_group_time', 'start_lesson_timer', 'lesson_timer']),
  tab('students', 'الطلاب والمجموعات', ['navigate', 'open_student', 'open_group', 'add_student', 'update_student', 'move_student', 'archive_student', 'delete_student', 'unarchive_student', 'add_group', 'update_group', 'archive_group', 'delete_group', 'unarchive_group', 'duplicate_group', 'app_command']),
  tab('parentPortal', 'بوابة أولياء الأمور', ['navigate', 'portal_link']),
  tab('payments', 'المالية', ['navigate', 'record_payment', 'advance_payment', 'exempt_lesson', 'update_payment_plan', 'add_finance', 'add_finance_account', 'update_finance_account', 'add_finance_category', 'add_finance_recurring', 'delete_finance_recurring', 'add_finance_installment', 'delete_finance_installment', 'delete_finance_transaction']),
  tab('reports', 'التقارير', ['navigate', 'save_lesson_report', 'fetch_grain_recordings', 'portal_link']),
  tab('settings', 'الإعدادات', ['navigate', 'set_appearance', 'set_auto_sync', 'sync_now', 'backup_now', 'export_backup', 'verify_backup', 'refresh_data', 'add_inspiration', 'mark_notifications_read', 'clear_notifications', 'rebuild_notifications']),
  tab('worship', 'العبادة', ['navigate'], 'open', 'سطح عبادة شخصي للعرض والمتابعة؛ لا تنفيذ داخل بيانات البرنامج حتى الآن.'),
  tab('freeTime', 'الأوقات الفاضية', ['navigate', 'add_lesson']),
  tab('certificates', 'الشهادات', ['navigate', 'add_certificate', 'delete_certificate']),
  tab('schoolSchedule', 'جدول المدرسة', ['navigate', 'add_school_note', 'update_school_note', 'delete_school_note']),
  tab('hod', 'الإشراف', ['navigate', 'add_school_note', 'update_school_note', 'delete_school_note']),
  tab('lernstudio', 'مجموعات التعلم', ['navigate', 'add_set_words', 'update_set_word', 'delete_set_word', 'update_set', 'delete_set', 'duplicate_set', 'archive_set']),
  tab('grainRecordings', 'التسجيلات', ['navigate', 'fetch_grain_recordings']),
  tab('history', 'السجل', ['navigate', 'restore_item']),
];

export const BOODY_SUB_COVERAGE: readonly BoodyFeatureCoverage[] = [
  sub('payments:dashboard', 'لوحة المالية', ['navigate', 'add_finance']),
  sub('payments:accounts', 'الحسابات', ['navigate', 'add_finance_account', 'update_finance_account']),
  sub('payments:investments', 'الاستثمارات', ['navigate'], 'open', 'عرض استثمارات قائم؛ أي تنفيذ مالي جديد هنا لازم يضيف فعل بودي.'),
  sub('payments:transactions', 'المعاملات', ['navigate', 'add_finance', 'delete_finance_transaction']),
  sub('payments:student-payments', 'دفع الطلاب', ['navigate', 'record_payment', 'advance_payment', 'update_payment_plan']),
  sub('payments:recurring', 'المتكرر', ['navigate', 'add_finance_recurring', 'delete_finance_recurring']),
  sub('payments:installments', 'الأقساط', ['navigate', 'add_finance_installment', 'delete_finance_installment']),
  sub('students:summary', 'ملخص الطلاب', ['navigate', 'open_student', 'add_student', 'update_student']),
  sub('students:students', 'الطلاب', ['navigate', 'add_student', 'update_student', 'archive_student', 'delete_student']),
  sub('students:groups', 'المجموعات وتحويل أسمائها للإنجليزي وتكرارها كل أسبوع/أسبوعين وأيام مواعيدها الثابتة', ['navigate', 'add_group', 'update_group', 'change_group_time', 'archive_group', 'delete_group', 'duplicate_group', 'app_command']),
  sub('students:archive', 'الأرشيف', ['navigate', 'unarchive_student', 'unarchive_group', 'restore_item']),
  sub('hod:overview', 'نظرة عامة على الإشراف', ['navigate'], 'read', 'ملخص إشراف للقراءة.'),
  sub('hod:timetables', 'جداول الإشراف', ['navigate'], 'open', 'عرض جداول؛ تعديلها الجديد لازم يضيف فعل بودي.'),
  sub('hod:stage_managers', 'مسؤولي المراحل', ['navigate'], 'open', 'عرض مسؤولي مراحل؛ أي تعديل جديد لازم يضيف فعل بودي.'),
  sub('hod:plans', 'الخطط', ['navigate', 'add_school_note']),
  sub('hod:term_visit_planner', 'زيارات الترم', ['navigate', 'add_school_note']),
  sub('hod:action_plans', 'خطط العمل', ['navigate', 'add_todo', 'add_task']),
  sub('hod:staff', 'الطاقم', ['navigate'], 'open', 'عرض طاقم؛ أي تعديل جديد لازم يضيف فعل بودي.'),
  sub('hod:students', 'طلاب الإشراف', ['navigate', 'open_student', 'update_student']),
  sub('hod:complaints', 'الشكاوى', ['navigate', 'add_school_note']),
  sub('settings:sync', 'المزامنة', ['navigate', 'sync_now', 'set_auto_sync']),
  sub('settings:zoom', 'زوم', ['navigate', 'fetch_grain_recordings']),
  sub('settings:repair', 'الإصلاح', ['navigate', 'refresh_data', 'verify_backup']),
  sub('settings:profile', 'الملف الشخصي', ['navigate'], 'open', 'بيانات ملف شخصي؛ أي حقل جديد قابل للتعديل لازم يضيف فعل بودي.'),
  sub('settings:school', 'المدرسة', ['navigate', 'add_school_note', 'update_school_note', 'delete_school_note']),
  sub('settings:payment', 'الدفع', ['navigate', 'record_payment', 'update_payment_plan']),
  sub('settings:grain', 'Grain', ['navigate', 'fetch_grain_recordings']),
  sub('settings:cloud', 'السحابة', ['navigate', 'sync_now', 'backup_now']),
  sub('settings:messages', 'الرسائل', ['navigate'], 'open', 'قوالب رسائل؛ أي تعديل جديد لازم يضيف فعل بودي.'),
  sub('settings:contacts', 'جهات الاتصال', ['navigate', 'open_student', 'update_student']),
  sub('settings:language', 'اللغة والمظهر', ['navigate', 'set_appearance']),
  sub('settings:notifications', 'الإشعارات', ['navigate', 'mark_notifications_read', 'mark_notification_read', 'clear_notifications', 'rebuild_notifications']),
  sub('settings:inspiration', 'الإلهام', ['navigate', 'add_inspiration']),
  sub('settings:downloaded_files', 'الملفات المحملة', ['navigate'], 'open', 'عرض ملفات محملة؛ أي إجراء جديد عليها لازم يضيف فعل بودي.'),
  sub('settings:backup', 'النسخ الاحتياطي', ['navigate', 'backup_now', 'export_backup', 'verify_backup', 'restore_item']),
  sub('settings:about', 'حول والتحديث', ['navigate', 'refresh_data']),
  sub('settings:danger', 'منطقة الخطر', ['navigate', 'backup_now', 'verify_backup']),
  sub('worship:tracker', 'متابعة العبادة', ['navigate'], 'open', 'متابعة شخصية؛ أي تسجيل جديد لازم يضيف فعل بودي.'),
  sub('worship:race', 'سباق العبادة', ['navigate'], 'read', 'لوحة سباق للقراءة.'),
  sub('worship:prayer', 'مواقيت الصلاة', ['navigate'], 'read', 'مواقيت للقراءة وبودي يجيبها في الشات.'),
  sub('worship:hisn', 'حصن المسلم', ['navigate'], 'read', 'محتوى أذكار للقراءة.'),
  sub('worship:quran', 'القرآن', ['navigate'], 'read', 'محتوى قرآن للقراءة.'),
  sub('worship:tasbih', 'التسبيح', ['navigate'], 'open', 'عداد تسبيح شخصي.'),
  sub('worship:settings', 'إعدادات العبادة', ['navigate'], 'open', 'إعدادات عبادة شخصية؛ أي إعداد جديد لازم يضيف فعل بودي.'),
];

export const BOODY_MODAL_COVERAGE: readonly BoodyFeatureCoverage[] = [
  modal('add_student', 'إضافة طالب', ['open_modal', 'add_student']),
  modal('add_group', 'إضافة مجموعة', ['open_modal', 'add_group']),
  modal('add_lesson', 'إضافة حصة', ['open_modal', 'add_lesson']),
  modal('add_quick_lesson', 'إضافة حصة سريعة', ['open_modal', 'add_lesson']),
  modal('start_lesson', 'بدء حصة', ['open_modal', 'start_lesson_timer', 'open_lesson']),
  modal('backup', 'النسخ الاحتياطي', ['open_modal', 'backup_now', 'export_backup', 'verify_backup']),
  modal('search', 'البحث', ['open_modal', 'open_student', 'open_group'], 'read', 'بحث وفتح نتائج؛ التنفيذ يتم بأفعال الطالب والمجموعة نفسها.'),
  modal('trash', 'المحذوفات', ['open_modal', 'restore_item']),
  modal('notifications', 'الإشعارات', ['open_modal', 'mark_notifications_read', 'mark_notification_read', 'clear_notifications']),
  modal('sync', 'المزامنة', ['open_modal', 'sync_now', 'set_auto_sync']),
  modal('reorder_nav', 'ترتيب الشريط', ['open_modal', 'navigate'], 'open', 'ترتيب بصري بالسحب؛ أي ترتيب جديد لازم يضيف فعل بودي.'),
];

/**
 * Coverage for feature files added AFTER the frozen baseline below.
 * Example:
 *   'src/components/NewFeatureView.tsx': {
 *     labelAr: 'الميزة الجديدة',
 *     actions: ['navigate', 'new_feature_action'],
 *     access: 'execute',
 *   },
 */
export const BOODY_FEATURE_FILE_COVERAGE: Readonly<Record<string, BoodyFileCoverage>> = {
  // Student in two groups (2026-12-22): Boody sets extraGroupIds via
  // update_student (same action as the edit-modal multi-select).
  'src/services/sync/revisionCounterCoalescer.ts': { labelAr: 'تجميع عدّاد مراجعة المزامنة', actions: ['sync_now', 'app_command'], access: 'execute' },
  'src/services/sync/trashCount.ts': { labelAr: 'عدّ المحذوفات الموحد', actions: ['open_modal', 'restore_item'], access: 'execute' },
  'src/utils/studentGroups.ts': { labelAr: 'طالب في مجموعتين (مجموعات إضافية)', actions: ['update_student', 'move_student'], access: 'execute' },
  'src/services/integrationSyncState.ts': { labelAr: 'مزامنة حالة تكاملات جوجل وزوم وGrain', actions: ['app_command', 'sync_now'], access: 'execute' },
  'src/utils/boodyParity.ts': { labelAr: 'أفعال بودي الشاملة app_command', actions: ['app_command'], access: 'execute' },
  'src/services/backupLocalState.ts': { labelAr: 'حالة محلية داخل النسخة الاحتياطية (عبادة وروح/ذاكرة بودي)', actions: ['backup_now', 'export_backup', 'verify_backup'], access: 'execute' },
  // Pronunciation/dictation practice (2026-12-21): Boody action
  // `open_dictation_practice` executes it for a named learning set
  // (executor bridges via sessionStorage + gluck-open-dictation event
  // into LernstudioView/WordsModal).
  'src/shared/germanDictation.ts': {
    labelAr: 'منطق تدريب النطق والإملاء الألماني للطلاب',
    actions: ['open_dictation_practice'],
    access: 'execute',
  },
  'src/shared/components/GermanDictationPractice.tsx': {
    labelAr: 'شاشة تدريب النطق والإملاء الألماني للطلاب',
    actions: ['open_dictation_practice'],
    access: 'execute',
  },
  // Wake phrase + spoken briefing (2026-12-21): Boody action
  // `speak_briefing` executes speakMorningBriefing(manual) from the
  // live snapshot; wake listening is an explicit opt-in toggle in
  // AiAssistantView (never default, quota/privacy warning shown).
  // Bundle D (2026-12-23): lazy host for the MCP teacher-command
  // inbox; Boody's app_command parity surface executes the same
  // teacher commands, confirmation card stays Abdo's tap.
  'src/components/TeacherCommandHost.tsx': { labelAr: 'مضيف أوامر المعلم (MCP)', actions: ['app_command'], access: 'execute' },
  'src/services/boodyWakeBriefing.ts': {
    labelAr: 'ملخص الصباح المنطوق ومطابقة يا بودي وبوابة الاستماع',
    actions: ['speak_briefing'],
    access: 'execute',
  },
};

export function findUncoveredBoodyFeatureFiles(
  files: readonly string[],
  baseline: readonly string[],
  coverage: Readonly<Record<string, BoodyFileCoverage>>,
): string[] {
  const known = new Set(baseline);
  return files.filter((file) => !known.has(file) && !(file in coverage)).sort();
}

/** Frozen 2026-12-20 baseline — do not append new features here. */
export const BOODY_UI_FILE_BASELINE_20261220: readonly string[] = [
  "src/components/ActionPlansView.tsx",
  "src/components/AddGroupModal.tsx",
  "src/components/AddLessonModal.tsx",
  "src/components/AddQuickLessonModal.tsx",
  "src/components/AddStudentModal.tsx",
  "src/components/AiAssistantView.tsx",
  "src/components/AiImportModal.tsx",
  "src/components/AppUpdateBanner.tsx",
  "src/components/AppUpdateCard.tsx",
  "src/components/ArabicParentReportModal.tsx",
  "src/components/AvailableTodayWidget.tsx",
  "src/components/AvatarImage.tsx",
  "src/components/BackupModal.tsx",
  "src/components/BottomNav.tsx",
  "src/components/BulkObservationExportModal.tsx",
  "src/components/CascadeDeleteGroupModal.tsx",
  "src/components/ComplaintsSystemView.tsx",
  "src/components/ContactsUnificationModal.tsx",
  "src/components/CustomColorPickerModal.tsx",
  "src/components/DailyStats.tsx",
  "src/components/DataHealthCenterModal.tsx",
  "src/components/DeleteConfirmModal.tsx",
  "src/components/DeleteSessionConfirmModal.tsx",
  "src/components/DetailedStaffAttendanceModal.tsx",
  "src/components/DownloadedFilesSection.tsx",
  "src/components/ErrorBoundary.tsx",
  "src/components/ExportMonthlyCalendarModal.tsx",
  "src/components/FloatingNetworkMonitor.tsx",
  "src/components/FreeTimeSlotsView.tsx",
  "src/components/GlobalSearchModal.tsx",
  "src/components/GoogleCloudSyncCard.tsx",
  "src/components/GrainLessonMatcherPanel.tsx",
  "src/components/GrainRecordingActionSheets.tsx",
  "src/components/GrainRecordingDetailsSheet.tsx",
  "src/components/GrainRecordingsLibraryView.tsx",
  "src/components/GrainSettingsCard.tsx",
  "src/components/GrainTitlePicker.tsx",
  "src/components/GroupAnalyticsModal.tsx",
  "src/components/GroupForm.tsx",
  "src/components/GroupProfileModal.tsx",
  "src/components/GroupWeeklySessionsPanel.tsx",
  "src/components/Header.tsx",
  "src/components/HodFamiliesView.tsx",
  "src/components/HodHubView.tsx",
  "src/components/HodStudentsView.tsx",
  "src/components/HomeworkFollowUpModal.tsx",
  "src/components/HomeworkFollowUpWidget.tsx",
  "src/components/InspirationCardWidget.tsx",
  "src/components/LessonControlModal.tsx",
  "src/components/LessonReminderModal.tsx",
  "src/components/LoadingScreen.tsx",
  "src/components/MirrorPortalStalenessNote.tsx",
  "src/components/MonthlyOverviewWidget.tsx",
  "src/components/MorningConfirmButton.tsx",
  "src/components/NewGroupContactsPromptModal.tsx",
  "src/components/NotificationSettingsSection.tsx",
  "src/components/NotificationsModal.tsx",
  "src/components/ObservationFormModal.tsx",
  "src/components/OtaApprovalBanner.tsx",
  "src/components/PaymentAlertsCard.tsx",
  "src/components/PrayerHomeCard.tsx",
  "src/components/PullToRefresh.tsx",
  "src/components/QuickGenderAssignModal.tsx",
  "src/components/QuickTodoWidget.tsx",
  "src/components/RandomStudentPickerModal.tsx",
  "src/components/RecentlyDeletedModal.tsx",
  "src/components/ReorderBottomNavModal.tsx",
  "src/components/ReportLanguageToggle.tsx",
  "src/components/ReportsView.tsx",
  "src/components/ScheduleView.tsx",
  "src/components/SchoolLessonNotesModal.tsx",
  "src/components/SchoolScheduleExportModal.tsx",
  "src/components/SchoolScheduleView.tsx",
  "src/components/SchoolSettingsSection.tsx",
  "src/components/SchoolTodayCard.tsx",
  "src/components/SelectParentCallModal.tsx",
  "src/components/SessionHistoryView.tsx",
  "src/components/SettingsView.tsx",
  "src/components/SetupWizard.tsx",
  "src/components/Skeleton.tsx",
  "src/components/SmartBackupCenter.tsx",
  "src/components/SmartDailySummaryWidget.tsx",
  "src/components/SmartDataCleanupCard.tsx",
  "src/components/StageCommunicationView.tsx",
  "src/components/StartLessonNowModal.tsx",
  "src/components/StudentPhoneSyncModal.tsx",
  "src/components/StudentProfileModal.tsx",
  "src/components/StudentSessionPerformanceSelector.tsx",
  "src/components/StudentsView.tsx",
  "src/components/TeacherAttendanceModal.tsx",
  "src/components/TeacherCommandConfirmModal.tsx",
  "src/components/TeacherProfileSection.tsx",
  "src/components/TermVisitPlannerView.tsx",
  "src/components/TodaysProgressTimeline.tsx",
  "src/components/TomorrowsLessonsWidget.tsx",
  "src/components/WeatherAnimatedIcon.tsx",
  "src/components/WeeklyOverviewWidget.tsx",
  "src/components/WhatsAppDispatchQueueModal.tsx",
  "src/components/WorshipView.tsx",
  "src/components/ZoomCleanupRebuildSection.tsx",
  "src/components/ZoomIntegrationsManager.tsx",
  "src/components/certificates/AIBackgroundDesignerModal.tsx",
  "src/components/certificates/AINameTransliterationModal.tsx",
  "src/components/certificates/BulkCertificateModal.tsx",
  "src/components/certificates/CertificateCenter.tsx",
  "src/components/certificates/CertificatePreviewModal.tsx",
  "src/components/certificates/CertificateTemplateThumbnail.tsx",
  "src/components/certificates/CreateCertificateModal.tsx",
  "src/components/certificates/templates/BoysChampionTemplate.tsx",
  "src/components/certificates/templates/CertificateRenderer.tsx",
  "src/components/certificates/templates/CertificateStudentName.tsx",
  "src/components/certificates/templates/CertificateTeacherSignature.tsx",
  "src/components/certificates/templates/ClassicTemplate.tsx",
  "src/components/certificates/templates/CustomAIBackgroundTemplate.tsx",
  "src/components/certificates/templates/ElegantTemplate.tsx",
  "src/components/certificates/templates/FutureTechTemplate.tsx",
  "src/components/certificates/templates/GermanThemedTemplate.tsx",
  "src/components/certificates/templates/GirlsPrincessTemplate.tsx",
  "src/components/certificates/templates/GoldenOlympicTemplate.tsx",
  "src/components/certificates/templates/IslamicHeritageTemplate.tsx",
  "src/components/certificates/templates/KidsTemplate.tsx",
  "src/components/certificates/templates/ModernTemplate.tsx",
  "src/components/certificates/templates/NeutralTemplate.tsx",
  "src/components/certificates/templates/RoyalEmeraldTemplate.tsx",
  "src/components/certificates/templates/SpaceExplorerTemplate.tsx",
  "src/components/certificates/templates/VintageScrollTemplate.tsx",
  "src/components/common/Pagination.tsx",
  "src/components/desktop/DesktopDashboard.tsx",
  "src/components/desktop/DesktopSidebar.tsx",
  "src/components/desktop/DesktopTopBar.tsx",
  "src/components/finance/AutoPaymentDetectionCard.tsx",
  "src/components/finance/BankCard.tsx",
  "src/components/finance/FinanceAccounts.tsx",
  "src/components/finance/FinanceDashboard.tsx",
  "src/components/finance/FinanceInstallments.tsx",
  "src/components/finance/FinanceRecurring.tsx",
  "src/components/finance/FinanceStudentPayments.tsx",
  "src/components/finance/FinanceTransactions.tsx",
  "src/components/finance/FinanceView.tsx",
  "src/components/finance/investments/FinanceInvestmentsView.tsx",
  "src/components/finance/modals/AddFinanceAccountModal.tsx",
  "src/components/finance/modals/AddFinanceInstallmentModal.tsx",
  "src/components/finance/modals/AddFinanceRecurringModal.tsx",
  "src/components/finance/modals/AddFinanceTransactionModal.tsx",
  "src/components/finance/modals/BalanceAdjustmentModal.tsx",
  "src/components/finance/modals/FinanceCategoryManagerModal.tsx",
  "src/components/sync/CopyableBlock.tsx",
  "src/components/sync/DiagnosticsCenter.tsx",
  "src/components/sync/LinkedDevicesHub.tsx",
  "src/components/sync/OutboxInspector.tsx",
  "src/components/sync/PairingWizard.tsx",
  "src/components/sync/RecoveryTools.tsx",
  "src/components/sync/SyncCenterModal.tsx",
  "src/components/sync/SyncHeaderButton.tsx",
  "src/components/sync/SyncHistoryTimeline.tsx",
  "src/pages/HomeworkPlayerPage.tsx",
  "src/pages/ParentPortalManagementPage.tsx",
  "src/pages/ParentPortalPage.tsx",
];

/** Frozen 2026-12-20 baseline — do not append new features here. */
export const BOODY_SERVICE_FILE_BASELINE_20261220: readonly string[] = [
  "src/services/aiLogicService.ts",
  "src/services/aiMeetingExportService.ts",
  "src/services/alarmAudioService.ts",
  "src/services/autoBackupSnapshots.ts",
  "src/services/autoPaymentDetectionService.ts",
  "src/services/boodySemanticMemory.ts",
  "src/services/boodyVoice.ts",
  "src/services/calendarSyncService.ts",
  "src/services/contactsSyncService.ts",
  "src/services/dataSanitizer.ts",
  "src/services/dexieCacheDb.ts",
  "src/services/downloadedFilesService.ts",
  "src/services/financeService.ts",
  "src/services/financeSnapshotAuthTrigger.ts",
  "src/services/financeSnapshotService.ts",
  "src/services/firebaseWorkspaceSync.ts",
  "src/services/grainCardCache.ts",
  "src/services/grainRecordingStatus.ts",
  "src/services/grainService.ts",
  "src/services/grainSummaryComposer.ts",
  "src/services/groqService.ts",
  "src/services/lessonCleanupService.ts",
  "src/services/lessonPersistenceEngine.ts",
  "src/services/liveTimerPlugin.ts",
  "src/services/masterScheduleExportService.ts",
  "src/services/migrationService.ts",
  "src/services/networkMonitorService.ts",
  "src/services/notificationService.ts",
  "src/services/parentPortalSnapshotPublisher.ts",
  "src/services/schoolScheduleExportService.ts",
  "src/services/storageService.ts",
  "src/services/sync/autoSyncEngine.ts",
  "src/services/sync/backupSafetyService.ts",
  "src/services/sync/benchmarkSync.ts",
  "src/services/sync/connectivityEngine.ts",
  "src/services/sync/deltaBuilder.ts",
  "src/services/sync/discoveryService.ts",
  "src/services/sync/hlcClock.ts",
  "src/services/sync/localServer.ts",
  "src/services/sync/mergeEngine.ts",
  "src/services/sync/mutationTracker.ts",
  "src/services/sync/peerAuth.ts",
  "src/services/sync/peerNetwork.ts",
  "src/services/sync/presenceRoom.ts",
  "src/services/sync/presenceService.ts",
  "src/services/sync/protocolNegotiator.ts",
  "src/services/sync/qrCodeService.ts",
  "src/services/sync/syncClient.ts",
  "src/services/sync/syncEventQueue.ts",
  "src/services/sync/syncHistoryService.ts",
  "src/services/sync/syncMigration.ts",
  "src/services/sync/syncOrchestrator.ts",
  "src/services/teacherCommandExecutors.ts",
  "src/services/teacherCommandListener.ts",
  "src/services/termVisitPlannerService.ts",
  "src/services/widgetService.ts",
  "src/services/worship/adhanNative.ts",
  "src/services/worship/azkarData.ts",
  "src/services/worship/azkarProgress.ts",
  "src/services/worship/prayerTimes.ts",
  "src/services/worship/quranService.ts",
  "src/services/worship/raceTracker.ts",
  "src/services/worship/tasbih.ts",
  "src/services/worship/weather.ts",
  "src/services/worship/worshipNav.ts",
  "src/services/worship/worshipNotifications.ts",
  "src/services/worship/worshipSettings.ts",
  "src/services/worship/worshipSync.ts",
  "src/services/zoomCalendarCleanupRebuildService.ts",
  "src/services/zoomService.ts",
  "src/services/zoomSessionStandardizer.ts",
];
