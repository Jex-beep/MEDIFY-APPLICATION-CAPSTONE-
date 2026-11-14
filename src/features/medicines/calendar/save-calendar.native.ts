import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import type { SaveCalendarResult } from './save-calendar';

const OWN_FILE = /^Medify-schedule-.*\.ics$/;

/** Earlier schedule files in the cache are removed first. Best effort. */
function removeOlderFiles(): void {
  try {
    Paths.cache.list().forEach((entry) => {
      if (entry instanceof File && OWN_FILE.test(entry.name)) entry.delete();
    });
  } catch {
    // A leftover file is harmless: the system clears the cache when it needs space.
  }
}

/**
 * Writes the calendar text to the app cache (expo-file-system File API, SDK 58), then opens
 * the share sheet so the person can save it or open it in a calendar app.
 */
export async function saveCalendar(text: string, fileName: string): Promise<SaveCalendarResult> {
  removeOlderFiles();
  const file = new File(Paths.cache, fileName);
  if (file.exists) file.delete();
  file.create();
  await file.write(text);
  if (!(await Sharing.isAvailableAsync())) return { kind: 'shareUnavailable' };
  await Sharing.shareAsync(file.uri, {
    mimeType: 'text/calendar',
    UTI: 'com.apple.ical.ics',
    dialogTitle: 'Save or share your schedule',
  });
  return { kind: 'shared', fileName };
}
