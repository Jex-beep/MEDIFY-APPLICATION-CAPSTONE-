import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import type { ExportResult } from './export-record';

/** A4 at 72 points per inch. */
const A4 = { width: 595, height: 842 } as const;
const OWN_FILE = /^Medify-record-.*\.pdf$/;

/** Earlier reports in the cache are removed first, so old copies do not pile up. Best effort. */
function removeOlderReports(): void {
  try {
    Paths.cache.list().forEach((entry) => {
      if (entry instanceof File && OWN_FILE.test(entry.name)) entry.delete();
    });
  } catch {
    // A leftover file is harmless: the system clears the cache when it needs space.
  }
}

/**
 * Prints the report HTML to a PDF in the app cache (expo-print, SDK 58), then names it
 * `Medify-record-….pdf` with the expo-file-system File API. If the rename fails, the cache
 * name is kept: the share sheet still works.
 */
export async function exportRecord(html: string, fileName: string): Promise<ExportResult> {
  removeOlderReports();
  const { uri } = await Print.printToFileAsync({ html, ...A4 });
  try {
    const source = new File(uri);
    const target = new File(Paths.cache, fileName);
    if (target.exists) target.delete();
    await source.move(target);
    return { kind: 'file', uri: source.uri, fileName };
  } catch {
    return { kind: 'file', uri, fileName };
  }
}

/** Native has no direct download: the share sheet saves the file. The UI never calls this. */
export async function downloadRecord(): Promise<ExportResult> {
  throw new Error('Download is web only');
}

export async function shareRecord(uri: string): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  await Sharing.shareAsync(uri, {
    mimeType: 'application/pdf',
    UTI: 'com.adobe.pdf',
    dialogTitle: 'Save or share your record',
  });
  return true;
}
