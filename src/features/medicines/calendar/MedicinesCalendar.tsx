import type { ReactNode } from 'react';

import type { Medicine } from '@/data/types';
import { hasScheduledTimes } from '@/domain/calendar-plan';
import { useAuth } from '@/features/auth/use-auth';

import { CalendarExportCard } from './CalendarExportCard';
import { CalendarSavedNotice } from './CalendarSavedNotice';
import { useCalendarExport } from './use-calendar-export';

interface Options {
  medicines: readonly Medicine[];
  now: Date;
  isWide: boolean;
  isBackdrop: boolean;
}

/**
 * The calendar card and its notice for the Medicines screen (it-8 D7). The screen places them:
 * wide, both above the list (151, 152); narrow, the notice on top and the card below (176).
 * On the wide form's backdrop the button is shown but never active.
 */
export function useMedicinesCalendar({ medicines, now, isWide, isBackdrop }: Options): {
  card: ReactNode;
  notice: ReactNode;
} {
  const { profile } = useAuth();
  const calendar = useCalendarExport({ profile: isBackdrop ? null : profile });
  const hasCard = medicines.some((m) => hasScheduledTimes(m, now));
  const card = hasCard ? (
    <CalendarExportCard
      isWide={isWide}
      isBusy={calendar.isBusy}
      isDisabled={!calendar.isAvailable}
      errorMessage={isBackdrop ? null : calendar.errorMessage}
      onSave={calendar.run}
    />
  ) : null;
  const notice =
    calendar.result && !isBackdrop ? (
      <CalendarSavedNotice result={calendar.result} onDismiss={calendar.dismiss} />
    ) : null;
  return { card, notice };
}
