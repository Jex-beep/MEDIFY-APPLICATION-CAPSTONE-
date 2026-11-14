import { triggerDownload } from '@/lib/download-file';

import type { SaveCalendarResult } from './save-calendar';

/** Web: the browser downloads the file straight away. Nothing is sent anywhere. */
export async function saveCalendar(text: string, fileName: string): Promise<SaveCalendarResult> {
  triggerDownload(text, fileName, 'text/calendar;charset=utf-8');
  return { kind: 'downloaded', fileName };
}
