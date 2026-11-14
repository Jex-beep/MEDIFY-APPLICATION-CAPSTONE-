import { useRef, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

import { repositories } from '@/data';
import type { AccountProfile } from '@/data/auth/auth-repository';
import type { Clock, MedicineRepository } from '@/data/repository';
import type { Medicine } from '@/data/types';
import { LOAD_FAILED, NOTHING_TO_ADD, SAVE_FAILED, savedNotice } from '@/domain/calendar-copy';
import { scheduleFileName } from '@/domain/calendar-file-name';
import { buildIcs } from '@/domain/calendar-ics';
import { planCalendar } from '@/domain/calendar-plan';
import { resolveTimeZone } from '@/lib/ics/zoned-time';

import { saveCalendar, type SaveCalendar, type SaveCalendarResult } from './save-calendar';

/** Shown when this phone cannot work out wall-clock times for the account's zone (Risks). */
export const TIMEZONE_FAILED =
  'Medify could not work out your timezone on this phone. Save your schedule from the website instead.';

export interface CalendarExportDeps {
  /** The signed-in person; null disables the button. */
  profile: Pick<AccountProfile, 'displayName' | 'timezone'> | null;
  repo?: MedicineRepository;
  clock?: Clock;
  saver?: SaveCalendar;
}

export interface CalendarExport {
  run(): Promise<void>;
  isBusy: boolean;
  isAvailable: boolean;
  result: SaveCalendarResult | null;
  errorMessage: string | null;
  dismiss(): void;
}

type Person = NonNullable<CalendarExportDeps['profile']>;

type Made = { ok: true; text: string; fileName: string } | { ok: false; message: string };

/** Plans and writes the file text. Pure apart from the clock reading passed in. */
function makeFile(medicines: readonly Medicine[], profile: Person, now: Date): Made {
  try {
    const timeZone = resolveTimeZone(profile.timezone);
    const specs = planCalendar({ medicines, now, timeZone });
    if (specs.length === 0) return { ok: false, message: NOTHING_TO_ADD };
    return { ok: true, text: buildIcs({ specs, timeZone, now }), fileName: scheduleFileName(profile.displayName, now, timeZone) };
  } catch {
    return { ok: false, message: TIMEZONE_FAILED };
  }
}

/**
 * "Save my schedule" (it-8 D7; FR-42, FR-43): a fresh medicine list, planned and written on
 * the device, then downloaded (web) or shared (native). One file per tap, however many taps.
 */
export function useCalendarExport({
  profile,
  repo = repositories.medicines,
  clock = repositories.clock,
  saver = saveCalendar,
}: CalendarExportDeps): CalendarExport {
  const inFlight = useRef(false);
  const [isBusy, setIsBusy] = useState(false);
  const [result, setResult] = useState<SaveCalendarResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const finish = (next: SaveCalendarResult | null, message: string | null) => {
    setResult(next);
    setErrorMessage(message);
    const spoken = next ? savedNotice(next.kind, 'fileName' in next ? next.fileName : null).title : message;
    // Android and web read the notice through its live region; iOS has none, so speak it.
    if (spoken && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(spoken);
  };

  const attempt = async (who: Person) => {
    let medicines: Medicine[];
    try {
      medicines = await repo.list();
    } catch {
      return finish(null, LOAD_FAILED);
    }
    const made = makeFile(medicines, who, clock.now());
    if (!made.ok) return finish(null, made.message);
    try {
      finish(await saver(made.text, made.fileName), null);
    } catch {
      finish(null, SAVE_FAILED);
    }
  };

  const run = async () => {
    if (inFlight.current || !profile) return;
    inFlight.current = true;
    setIsBusy(true);
    setResult(null);
    setErrorMessage(null);
    try {
      await attempt(profile);
    } finally {
      inFlight.current = false;
      setIsBusy(false);
    }
  };

  return {
    run,
    isBusy,
    isAvailable: profile !== null,
    result,
    errorMessage,
    dismiss: () => {
      setResult(null);
      setErrorMessage(null);
    },
  };
}
