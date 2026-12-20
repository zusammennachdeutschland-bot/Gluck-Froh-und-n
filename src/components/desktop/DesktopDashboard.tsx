import React from 'react';
import { InspirationCardWidget } from '../InspirationCardWidget';
import { PrayerHomeCard } from '../PrayerHomeCard';
import { UiMountBoundary } from '../BottomNav';
import { TodaysProgressTimeline } from '../TodaysProgressTimeline';
import { SmartDailySummaryWidget } from '../SmartDailySummaryWidget';
import { HomeworkFollowUpWidget } from '../HomeworkFollowUpWidget';
import { AppUpdateBanner } from '../AppUpdateBanner';
import { TomorrowsLessonsWidget } from '../TomorrowsLessonsWidget';
import { AvailableTodayWidget } from '../AvailableTodayWidget';
import { DailyStats } from '../DailyStats';
import { PaymentAlertsCard } from '../PaymentAlertsCard';
import { QuickTodoWidget } from '../QuickTodoWidget';
import { SchoolTodayCard } from '../SchoolTodayCard';

export const DesktopDashboard: React.FC = () => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Primary Column: Today's Timeline, AI Summaries & Tomorrow's Lessons (7 cols) */}
      <div className="lg:col-span-7 space-y-6">
        {/* Next prayer + Hijri date (same card as mobile home) */}
        <UiMountBoundary label="prayer-card-desktop"><PrayerHomeCard /></UiMountBoundary>

        {/* Daily Inspiration */}
        <InspirationCardWidget />

        {/* Homework Follow Up Card */}
        <HomeworkFollowUpWidget />

        {/* New-version alert banner (local, teacher-only) */}
        <AppUpdateBanner />

        {/* Morning confirm icon lives in the timeline header
            (TodaysProgressTimeline), not as a bar here. */}

        {/* Today's Progress Timeline */}
        <TodaysProgressTimeline />

        {/* Smart Daily Summary */}
        <SmartDailySummaryWidget />

        {/* Tomorrow's Lessons */}
        <TomorrowsLessonsWidget />
      </div>

      {/* Secondary Column: School Card, Stats, Financial Alerts, To-Dos, and Free Slots (5 cols) */}
      <div className="lg:col-span-5 space-y-6">
        {/* School Today Card */}
        <SchoolTodayCard />

        {/* Quick Todo Scratchpad */}
        <QuickTodoWidget />

        {/* Performance & Revenue Metrics */}
        <DailyStats />

        {/* Urgent Payment Alerts */}
        <PaymentAlertsCard />

        {/* Available Today Time Slots */}
        <AvailableTodayWidget />
      </div>
    </div>
  );
};
