import { TeacherProfile, Group, Student, Lesson, PaymentRecord, NotificationItem, GradeLevel, NotificationSettings } from '../types';

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  masterEnabled: true,
  lessonReminder: { enabled: true, sound: 'beep', priority: 'high' },
  lessonStart: { enabled: true, sound: 'default', priority: 'max' },
  paymentDue: { enabled: true, sound: 'default', priority: 'normal' },
  dailySummary: { enabled: true, sound: 'gentle', priority: 'normal' },
  attendanceReminder: { enabled: true, sound: 'chime', priority: 'normal' },
  schoolLessonReminder: { enabled: true, sound: 'beep', priority: 'high' },

  lessonReminderMinutesBefore: 15,

  // Alarm Mode Defaults
  alarmModeEnabled: true,
  alarmDurationSeconds: 60,
  alarmTone: 'digital',
  alarmAutoSnoozeMinutes: 5,

  dailySummaryTime: '20:00',
  dailySummaryIncludeLessons: true,
  dailySummaryIncludeIncome: true,
  dailySummaryIncludePendingPayments: true,
};

export const COURSE_LEVELS: GradeLevel[] = [
  'A1', 'A2', 'B1', 'B2', 'C1', 'C2'
];

export const SCHOOL_GRADES: GradeLevel[] = [
  'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4',
  'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8',
  'Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'
];

export const PREDEFINED_GRADES: GradeLevel[] = [
  ...COURSE_LEVELS,
  ...SCHOOL_GRADES
];

export const INITIAL_TEACHER_PROFILE: TeacherProfile = {
  id: 't1',
  displayName: '',
  displayNameAr: '',
  displayNameEn: '',
  email: '',
  avatarUrl: '',
  currency: 'EGP',
  language: 'ar',
  phone: '',
  instaPayId: '',
  vodafoneCashNumber: '',
  bankAccount: '',
  paymentLink: '',
  whatsappNumber: '',
  isGoogleConnected: false,
  lastSyncedAt: new Date().toISOString(),

  weeklyWorkingHours: {
    0: { isOff: true, startTime: '09:00', endTime: '21:00' },
    1: { isOff: false, startTime: '09:00', endTime: '21:00' },
    2: { isOff: false, startTime: '09:00', endTime: '21:00' },
    3: { isOff: false, startTime: '09:00', endTime: '21:00' },
    4: { isOff: false, startTime: '09:00', endTime: '21:00' },
    5: { isOff: false, startTime: '09:00', endTime: '21:00' },
    6: { isOff: false, startTime: '09:00', endTime: '21:00' },
  },
  workingHours: {
    workingDays: [1, 2, 3, 4, 5, 6], // Mon - Sat
    startTime: '09:00',
    endTime: '21:00'
  },
  defaultZoomLink: '',
  defaultMeetLink: '',
  enableLessonAlerts: true,
  enableBrowserPush: false,
  schoolSettings: {
    schoolName: 'مدرسة الألسن للغات',
    departmentName: 'قسم اللغة الألمانية',
    academicYear: '2025 / 2026',
    currentTerm: 'الفصل الدراسي الأول',
    hodName: '',
    presence: {
      '0': { active: true, arrivalTime: '07:30', departureTime: '14:30' },
      '1': { active: true, arrivalTime: '07:30', departureTime: '14:30' },
      '2': { active: true, arrivalTime: '07:30', departureTime: '14:30' },
      '3': { active: true, arrivalTime: '07:30', departureTime: '14:30' },
      '4': { active: true, arrivalTime: '07:30', departureTime: '14:30' },
      '5': { active: false, arrivalTime: '07:30', departureTime: '14:30' },
      '6': { active: false, arrivalTime: '07:30', departureTime: '14:30' }
    },
    periodSettings: {
      periodsCount: 7,
      firstPeriodStart: '08:00',
      defaultDuration: 45,
      customDurations: {}
    },
    schedule: {
      '0': [],
      '1': [],
      '2': [],
      '3': [],
      '4': [],
      '5': [],
      '6': []
    }
  }
};

export const INITIAL_GROUPS: Group[] = [];
export const INITIAL_STUDENTS: Student[] = [];
export const INITIAL_LESSONS: Lesson[] = [];
export const INITIAL_PAYMENT_RECORDS: PaymentRecord[] = [];
export const INITIAL_NOTIFICATIONS: NotificationItem[] = [];
export const INITIAL_TODOS: any[] = [];
export const INITIAL_CERTIFICATES: any[] = [];
export const INITIAL_SCHOOL_NOTES: any[] = [];
export const INITIAL_HOD_STUDENTS: any[] = [];
export const INITIAL_HOD_VISITS: any[] = [];
export const INITIAL_HOD_ACTION_PLANS: any[] = [];
export const INITIAL_HOD_COMPLAINTS: any[] = [];
export const INITIAL_FINANCE_ACCOUNTS: any[] = [];
export const INITIAL_FINANCE_TRANSACTIONS: any[] = [];
export const INITIAL_FINANCE_RECURRING: any[] = [];
export const INITIAL_FINANCE_INSTALLMENTS: any[] = [];
export const INITIAL_FINANCE_NOTIFICATIONS: any[] = [];
