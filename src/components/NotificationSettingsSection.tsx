import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { NotificationSound } from '../types';
import { 
  getNotificationPermission, requestNotificationPermission, 
  openAndroidNotificationSettings, checkExactAlarmPermission,
  openExactAlarmSettings, sendTestOutsideNotification
} from '../services/notificationService';
import { 
  Bell, BellOff, Volume2, Shield, Clock, Calendar, DollarSign, 
  UserCheck, RefreshCw, Trash2, ArrowLeft, ArrowRight,
  Play, Square, Smartphone, Layers, Check, ExternalLink, ChevronDown, ChevronUp
} from 'lucide-react';
import { alarmAudioService, AlarmTone } from '../services/alarmAudioService';

interface Props {
  onBack: () => void;
}

export const NotificationSettingsSection: React.FC<Props> = ({ onBack }) => {
  const { 
    notificationSettings, updateNotificationSettings, 
    pendingScheduledNotifications, cancelSingleScheduledNotification,
    cancelAllPendingScheduledNotifications, rebuildNotificationSchedules,
    language, _t 
  } = useApp();

  const isRtl = language === 'ar';
  const BackIcon = isRtl ? ArrowRight : ArrowLeft;

  const [permissionStatus, setPermissionStatus] = useState<string>('checking');
  const [exactAlarmGranted, setExactAlarmGranted] = useState<boolean>(true);
  const [isRebuilding, setIsRebuilding] = useState<boolean>(false);
  const [customMinutes, setCustomMinutes] = useState<string>(
    notificationSettings.lessonReminderMinutesBefore.toString()
  );
  const [showCustomInput, setShowCustomInput] = useState<boolean>(
    ![5, 10, 15, 30, 60].includes(notificationSettings.lessonReminderMinutesBefore)
  );
  // R20-ui9: custom minutes clamp 1..720, invalid input reverts to the
  // saved value, Enter commits (blur alone left 9999 / blank displayed).
  const commitCustomMinutes = () => {
    const v = parseInt(customMinutes, 10);
    if (!Number.isFinite(v)) {
      setCustomMinutes(notificationSettings.lessonReminderMinutesBefore.toString());
      return;
    }
    const clamped = Math.max(1, Math.min(720, v));
    setCustomMinutes(clamped.toString());
    if (clamped !== notificationSettings.lessonReminderMinutesBefore) {
      updateNotificationSettings({ lessonReminderMinutesBefore: clamped });
    }
  };
  const [isPlayingTest, setIsPlayingTest] = useState<boolean>(false);
  const [showQueue, setShowQueue] = useState<boolean>(false);

  useEffect(() => {
    checkPermissions();
    const unsub = alarmAudioService.onStop(() => setIsPlayingTest(false));
    return () => {
      unsub();
      alarmAudioService.stopAlarm();
    };
  }, []);

  const checkPermissions = async () => {
    const status = await getNotificationPermission();
    setPermissionStatus(status);
    const exactStatus = await checkExactAlarmPermission();
    setExactAlarmGranted(exactStatus);
  };

  const handleToggleMaster = async () => {
    const next = !notificationSettings.masterEnabled;
    if (next && permissionStatus !== 'granted') {
      await requestNotificationPermission();
      await checkPermissions();
    }
    await updateNotificationSettings({ masterEnabled: next });
  };

  const handleTestTone = () => {
    if (isPlayingTest) {
      alarmAudioService.stopAlarm();
      setIsPlayingTest(false);
    } else {
      setIsPlayingTest(true);
      alarmAudioService.startAlarm(notificationSettings.alarmTone || 'digital', 15);
    }
  };

  const handleRebuild = async () => {
    // Pass6 P3-2: ignore taps while rebuilding (button is
    // aria-disabled then, not disabled — see below).
    if (isRebuilding) return;
    setIsRebuilding(true);
    try {
      await rebuildNotificationSchedules();
      /* confetti removed */
    } finally {
      setIsRebuilding(false);
    }
  };

  const timingOptions = [5, 10, 15, 30, 60];
  const tones: { id: AlarmTone; label: string }[] = [
    { id: 'digital', label: _t('رقمي', 'Digital', 'Digital') },
    { id: 'loud_bell', label: _t('جرس', 'Bell', 'Glocke') },
    { id: 'radar', label: _t('رادار', 'Radar', 'Radar') },
    { id: 'gentle_chime', label: _t('هادئ', 'Gentle', 'Sanft') },
  ];

  return (
    <div className="space-y-3.5 max-w-3xl mx-auto pb-8 text-xs select-none">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-surface-border">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBack}
            aria-label={_t('العودة للإعدادات', 'Back to Settings', 'Zurück zu den Einstellungen')}
            className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-surface-hover hover:bg-surface-border text-text-main border border-surface-border cursor-pointer transition-colors shrink-0"
          >
            <BackIcon className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-1.5 font-bold text-sm text-text-main min-w-0">
            <Bell className="w-4 h-4 text-primary" />
            <span className="truncate">{_t('إعدادات الإشعارات والتنبيهات', 'Notification Settings', 'Benachrichtigungen')}</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Pass6 P3-2: aria-disabled, NOT disabled — handleRebuild
              set isRebuilding synchronously, disabling the focused
              button and dropping keyboard/SR focus to <body>.
              44px target too (was ~26px tall). */}
          <button
            type="button"
            onClick={handleRebuild}
            aria-disabled={isRebuilding || undefined}
            className={`min-h-[44px] shrink-0 px-3 rounded-lg bg-surface hover:bg-surface-hover text-text-main border border-surface-border font-medium flex items-center gap-1 ${isRebuilding ? 'opacity-50 cursor-default' : 'cursor-pointer'}`}
            title={_t('إعادة جدولة كل التنبيهات', 'Sync All Alarms', 'Synchronisieren')}
          >
            <RefreshCw className={`w-3.5 h-3.5 text-primary ${isRebuilding ? 'animate-spin' : ''}`} />
            <span>{_t('مزامنة', 'Sync', 'Sync')}</span>
          </button>
        </div>
      </div>

      {/* Master Toggle Bar */}
      <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-surface border border-surface-border shadow-2xs">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className={`p-1.5 rounded-lg shrink-0 ${notificationSettings.masterEnabled ? 'bg-primary/10 text-primary' : 'bg-surface-hover text-text-muted'}`}>
            {notificationSettings.masterEnabled ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
          </div>
          <div>
            <span className="font-bold text-text-main text-xs block">
              {_t('تفعيل التنبيهات والمنبهات', 'Enable Notifications & Alarms', 'Benachrichtigungen aktivieren')}
            </span>
            <span className="text-[11px] text-text-muted">
              {notificationSettings.masterEnabled ? _t('نشط حالياً — شامل الأذان والأذكار', 'Currently active — incl. adhan & azkar', 'Aktiv — inkl. Adhan & Azkar') : _t('معطل بالكامل — شامل الأذان والأذكار', 'Disabled — incl. adhan & azkar', 'Deaktiviert — inkl. Adhan & Azkar')}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggleMaster}
          role="switch"
          aria-checked={notificationSettings.masterEnabled}
          aria-label={_t('تفعيل التنبيهات والمنبهات', 'Enable Notifications & Alarms', 'Benachrichtigungen aktivieren')}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0 cursor-pointer"
        >
          <span className={`w-11 h-6 rounded-full flex items-center px-0.5 transition-colors duration-200 ${notificationSettings.masterEnabled ? 'bg-primary' : 'bg-slate-300 dark:bg-slate-700'}`}>
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                notificationSettings.masterEnabled ? 'ltr:translate-x-5 rtl:-translate-x-5' : 'translate-x-0'
              }`}
            />
          </span>
        </button>
      </div>

      <div className={`space-y-3 ${!notificationSettings.masterEnabled ? 'opacity-40 pointer-events-none' : ''}`}>
        
        {/* Section 1: Pre-Lesson Timing & Alarm Options */}
        <div className="p-3 rounded-xl bg-surface border border-surface-border space-y-3 shadow-2xs">
          {/* Timing Chips */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="font-bold text-text-main flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-primary" />
              <span>{_t('وقت التنبيه المسبق للحصة:', 'Pre-Lesson Reminder:', 'Erinnerung vor Stunde:')}</span>
            </span>

            <div className="flex items-center gap-1.5 flex-wrap">
              {timingOptions.map(m => {
                const isSelected = !showCustomInput && notificationSettings.lessonReminderMinutesBefore === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setShowCustomInput(false);
                      setCustomMinutes(m.toString());
                      updateNotificationSettings({ lessonReminderMinutesBefore: m });
                    }}
                    className={`min-h-[44px] px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-primary text-white shadow-2xs font-bold'
                        : 'bg-surface-hover text-text-muted hover:text-text-main border border-surface-border'
                    }`}
                  >
                    {_t(`${m} د`, `${m}m`, `${m}m`)}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setShowCustomInput(true)}
                className={`min-h-[44px] px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                  showCustomInput
                    ? 'bg-primary text-white shadow-2xs font-bold'
                    : 'bg-surface-hover text-text-muted hover:text-text-main border border-surface-border'
                }`}
              >
                {_t('مخصص', 'Custom', 'Eigener')}
              </button>

              {showCustomInput && (
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min="1"
                    max="720"
                    value={customMinutes}
                    onChange={e => setCustomMinutes(e.target.value)}
                    onBlur={commitCustomMinutes}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitCustomMinutes();
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                    className="w-16 min-h-[44px] px-2 py-1 text-center rounded-lg bg-surface-hover border border-surface-border font-mono font-bold text-text-main text-sm sm:text-xs"
                  />
                  <span className="text-[10px] text-text-muted">{_t('دقيقة', 'min', 'Min')}</span>
                </div>
              )}
            </div>
          </div>

          {/* Alarm Mode & Tone Selection */}
          <div className="pt-2.5 border-t border-surface-border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center justify-between sm:justify-start gap-3 min-w-0">
              <span className="font-bold text-text-main min-w-0">
                {_t('إشعارات تذكير الحصص على الجهاز', 'Device Lesson Reminder Notifications', 'Geräte-Lektionsbenachrichtigungen')}
              </span>
              <button
                type="button"
                onClick={() => updateNotificationSettings({ alarmModeEnabled: notificationSettings.alarmModeEnabled === false ? true : false })}
                role="switch"
                aria-checked={notificationSettings.alarmModeEnabled !== false}
                aria-label={_t('إشعارات تذكير الحصص على الجهاز', 'Device Lesson Reminder Notifications', 'Geräte-Lektionsbenachrichtigungen')}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <span className={`w-9 h-5 rounded-full flex items-center px-0.5 transition-colors ${notificationSettings.alarmModeEnabled !== false ? 'bg-primary' : 'bg-slate-300 dark:bg-slate-700'}`}>
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition ${
                      notificationSettings.alarmModeEnabled !== false ? 'ltr:translate-x-4 rtl:-translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            </div>

            {/* Tone selector */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {tones.map(tone => {
                const isSelected = (notificationSettings.alarmTone || 'digital') === tone.id;
                return (
                  <button
                    key={tone.id}
                    type="button"
                    onClick={() => updateNotificationSettings({ alarmTone: tone.id })}
                    className={`min-h-[44px] px-3 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-primary/15 text-primary border border-primary/40 font-bold'
                        : 'bg-surface-hover text-text-muted hover:text-text-main border border-surface-border'
                    }`}
                  >
                    {tone.label}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={handleTestTone}
                aria-label={_t('تجربة الصوت', 'Test Tone', 'Ton testen')}
                className={`min-h-[44px] min-w-[44px] rounded-lg text-white font-bold cursor-pointer transition-all flex items-center justify-center ${
                  isPlayingTest ? 'bg-rose-500 animate-pulse' : 'bg-primary hover:bg-primary-hover'
                }`}
                title={_t('تجربة الصوت', 'Test Tone', 'Ton testen')}
              >
                {isPlayingTest ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
              </button>
            </div>
          </div>
        </div>

        {/* Section 2: Clean Category Toggles */}
        <div className="p-3 rounded-xl bg-surface border border-surface-border divide-y divide-surface-border shadow-2xs">
          {/* Private Lessons */}
          <div className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-primary shrink-0" />
              <span className="font-semibold text-text-main">
                {_t('تنبيه الحصص الخاصة', 'Private Lesson Reminder', 'Private Lektionen')}
              </span>
            </div>
            <label className="min-h-[44px] min-w-[44px] -me-2 flex items-center justify-center cursor-pointer shrink-0">
              <input
              type="checkbox"
              checked={notificationSettings.lessonReminder?.enabled ?? true}
              aria-label={_t('تنبيه الحصص الخاصة', 'Private Lesson Reminder', 'Private Lektionen')}
              onChange={e => updateNotificationSettings({ lessonReminder: { ...notificationSettings.lessonReminder, enabled: e.target.checked } })}
              className="rounded text-primary focus:ring-primary w-5 h-5 cursor-pointer"
            />
              </label>
          </div>

          {/* School Lessons */}
          <div className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="w-3.5 h-3.5 text-primary shrink-0" />
              <span className="font-semibold text-text-main">
                {_t('تنبيه حصص المدرسة (قبل 5 دقائق)', 'School Lessons Alert (5m)', 'Schulstunden (5m)')}
              </span>
            </div>
            <label className="min-h-[44px] min-w-[44px] -me-2 flex items-center justify-center cursor-pointer shrink-0">
              <input
              type="checkbox"
              checked={notificationSettings.schoolLessonReminder?.enabled ?? true}
              aria-label={_t('تنبيه حصص المدرسة (قبل 5 دقائق)', 'School Lessons Alert (5m)', 'Schulstunden (5m)')}
              onChange={e => updateNotificationSettings({ schoolLessonReminder: { ...notificationSettings.schoolLessonReminder, enabled: e.target.checked } })}
              className="rounded text-primary focus:ring-primary w-5 h-5 cursor-pointer"
            />
              </label>
          </div>

          {/* Lesson Start */}
          <div className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="w-3.5 h-3.5 text-primary shrink-0" />
              <span className="font-semibold text-text-main">
                {_t('تنبيه بدء الحصة في موعدها', 'Lesson Start Alert', 'Lektionsbeginn')}
              </span>
            </div>
            <label className="min-h-[44px] min-w-[44px] -me-2 flex items-center justify-center cursor-pointer shrink-0">
              <input
              type="checkbox"
              checked={notificationSettings.lessonStart?.enabled ?? true}
              aria-label={_t('تنبيه بدء الحصة في موعدها', 'Lesson Start Alert', 'Lektionsbeginn')}
              onChange={e => updateNotificationSettings({ lessonStart: { ...notificationSettings.lessonStart, enabled: e.target.checked } })}
              className="rounded text-primary focus:ring-primary w-5 h-5 cursor-pointer"
            />
              </label>
          </div>

          {/* Payments */}
          <div className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <DollarSign className="w-3.5 h-3.5 text-primary shrink-0" />
              <span className="font-semibold text-text-main">
                {_t('تنبيهات المدفوعات والاشتراكات', 'Payment Reminders', 'Zahlungserinnerungen')}
              </span>
            </div>
            <label className="min-h-[44px] min-w-[44px] -me-2 flex items-center justify-center cursor-pointer shrink-0">
              <input
              type="checkbox"
              checked={notificationSettings.paymentDue?.enabled ?? true}
              aria-label={_t('تنبيهات المدفوعات والاشتراكات', 'Payment Reminders', 'Zahlungserinnerungen')}
              onChange={e => updateNotificationSettings({ paymentDue: { ...notificationSettings.paymentDue, enabled: e.target.checked } })}
              className="rounded text-primary focus:ring-primary w-5 h-5 cursor-pointer"
            />
              </label>
          </div>

          {/* Attendance */}
          <div className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UserCheck className="w-3.5 h-3.5 text-primary shrink-0" />
              <span className="font-semibold text-text-main">
                {_t('تذكير تسجيل الحضور والغياب', 'Attendance Follow-up', 'Anwesenheitserfassung')}
              </span>
            </div>
            <label className="min-h-[44px] min-w-[44px] -me-2 flex items-center justify-center cursor-pointer shrink-0">
              <input
              type="checkbox"
              checked={notificationSettings.attendanceReminder?.enabled ?? true}
              aria-label={_t('تذكير تسجيل الحضور والغياب', 'Attendance Follow-up', 'Anwesenheitserfassung')}
              onChange={e => updateNotificationSettings({ attendanceReminder: { ...notificationSettings.attendanceReminder, enabled: e.target.checked } })}
              className="rounded text-primary focus:ring-primary w-5 h-5 cursor-pointer"
            />
              </label>
          </div>

          {/* Daily Summary */}
          <div className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="w-3.5 h-3.5 text-primary shrink-0" />
              <span className="font-semibold text-text-main">
                {_t('الملخص اليومي الصباحي', 'Daily Summary Report', 'Tägliche Zusammenfassung')}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {notificationSettings.dailySummary?.enabled && (
                <input
                  type="time"
                  value={notificationSettings.dailySummaryTime || '07:30'}
                  onChange={e => updateNotificationSettings({ dailySummaryTime: e.target.value })}
                  className="min-h-[44px] min-w-0 px-2 py-1 rounded-lg bg-surface-hover border border-surface-border text-sm sm:text-xs font-mono font-bold text-text-main"
                />
              )}
              <label className="min-h-[44px] min-w-[44px] -me-2 flex items-center justify-center cursor-pointer shrink-0">
                <input
                type="checkbox"
                checked={notificationSettings.dailySummary?.enabled ?? false}
              aria-label={_t('الملخص اليومي الصباحي', 'Daily Summary Report', 'Tägliche Zusammenfassung')}
                onChange={e => updateNotificationSettings({ dailySummary: { ...notificationSettings.dailySummary, enabled: e.target.checked } })}
                className="rounded text-primary focus:ring-primary w-5 h-5 cursor-pointer"
              />
                </label>
            </div>
          </div>
        </div>

        {/* Section 3: System Permissions & Overlays (Compact Buttons) */}
        <div className="p-3 rounded-xl bg-surface border border-surface-border flex flex-wrap items-center justify-between gap-2 shadow-2xs">
          <div className="flex items-center gap-2">
            <Shield className="w-3.5 h-3.5 text-primary" />
            <span className="font-bold text-text-main">
              {_t('صلاحيات النظام والتطبيقات:', 'System Permissions:', 'Systemberechtigungen:')}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {permissionStatus !== 'granted' ? (
              <button
                type="button"
                onClick={async () => {
                  await requestNotificationPermission();
                  await checkPermissions();
                }}
                className="min-h-[44px] px-3 py-1 rounded-lg bg-primary text-white font-bold text-[11px] cursor-pointer"
              >
                {_t('تفعيل الإشعارات', 'Enable Push', 'Aktivieren')}
              </button>
            ) : (
              <span className="text-text-muted font-bold text-[11px] flex items-center gap-1">
                <Check className="w-3.5 h-3.5 text-primary" />
                {_t('الإشعارات مفعلة', 'Push Granted', 'Aktiviert')}
              </span>
            )}

            <button
              type="button"
              onClick={openExactAlarmSettings}
              className="min-h-[44px] px-3 py-1 rounded-lg bg-surface-hover hover:bg-surface-border text-text-main border border-surface-border font-semibold text-[11px] cursor-pointer transition-colors"
            >
              {exactAlarmGranted ? (
                <span className="flex items-center gap-1">
                  <Check className="w-3 h-3 text-primary" />
                  {_t('المنبهات الدقيقة', 'Exact Alarms', 'Genaue Alarme')}
                </span>
              ) : (
                _t('المنبهات الدقيقة', 'Exact Alarms', 'Genaue Alarme')
              )}
            </button>
          </div>
        </div>

        {/* Section 4: Scheduled Alerts Queue (Collapsible) */}
        <div className="p-3 rounded-xl bg-surface border border-surface-border space-y-2 shadow-2xs">
          <button
            type="button"
            onClick={() => setShowQueue(!showQueue)}
            className="w-full min-h-[44px] flex items-center justify-between cursor-pointer text-text-main font-bold"
          >
            <span className="flex items-center gap-1.5">
              <span>{_t('قائمة التنبيهات المجدولة', 'Scheduled Alerts Queue', 'Geplante Alarme')}</span>
              <span className="px-1.5 py-0.5 rounded-full bg-surface-hover text-text-muted font-mono text-[10px]">
                {pendingScheduledNotifications.length}
              </span>
            </span>
            {showQueue ? <ChevronUp className="w-3.5 h-3.5 text-text-muted" /> : <ChevronDown className="w-3.5 h-3.5 text-text-muted" />}
          </button>

          {showQueue && (
            <div className="pt-2 border-t border-surface-border space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar">
              {pendingScheduledNotifications.length === 0 ? (
                <div className="py-3 text-center text-text-muted text-[11px]">
                  {_t('لا توجد تنبيهات مجدولة حالياً', 'No pending scheduled alerts', 'Keine ausstehenden Alarme')}
                </div>
              ) : (
                <>
                  <div className="flex justify-end pb-1">
                    <button
                      type="button"
                      onClick={cancelAllPendingScheduledNotifications}
                      className="min-h-[44px] px-2 text-rose-600 dark:text-rose-400 font-semibold text-[11px] hover:underline cursor-pointer flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{_t('مسح الكل', 'Clear all', 'Alle löschen')}</span>
                    </button>
                  </div>
                  {pendingScheduledNotifications.map((item, idx) => (
                    <div
                      key={`${item.id}_${item.category || ''}_${idx}`}
                      className="p-2 rounded-lg bg-surface-hover flex items-center justify-between gap-2 text-[11px]"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-semibold text-text-main block truncate">{item.title}</span>
                        <span className="text-[11px] text-text-muted font-mono">{item.scheduledAt}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => cancelSingleScheduledNotification(item.id)}
                        aria-label={_t('حذف', 'Delete', 'Löschen')}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-text-muted hover:text-rose-500 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
        </div>

      </div>
    </div>
  );
};
