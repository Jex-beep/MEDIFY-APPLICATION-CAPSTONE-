/**
 * Saving the calendar file (it-8 D6). Metro picks save-calendar.native.ts on Android and iOS
 * and save-calendar.web.ts on the web; this file only gives TypeScript the shared shape.
 * No calendar permission and no calendar module anywhere (NFR-20): it is only a file.
 */
export type SaveCalendarResult =
  /** Web: the browser was handed the file; whether it finished is unknown. */
  | { kind: 'downloaded'; fileName: string }
  /** Native: the share sheet was opened; whether the person saved it is unknown. */
  | { kind: 'shared'; fileName: string }
  /** Native: this device cannot share files, so nothing was saved. */
  | { kind: 'shareUnavailable' };

export type SaveCalendar = (text: string, fileName: string) => Promise<SaveCalendarResult>;

export { saveCalendar } from './save-calendar.native';
