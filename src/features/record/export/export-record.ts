/**
 * Making the PDF (it-6 D8). Metro picks export-record.native.ts on Android and iOS and
 * export-record.web.ts on the web; this file only gives TypeScript the shared shape.
 */
export type ExportResult =
  /** Native: a PDF in the app cache, ready to share or save. */
  | { kind: 'file'; uri: string; fileName: string }
  /** Web: the browser's print window was opened; whether a file was saved is unknown. */
  | { kind: 'printed' };

export type ExportRecord = (html: string, fileName: string) => Promise<ExportResult>;
/** Opens the share sheet for a made PDF; false when sharing is not available. */
export type ShareRecord = (uri: string) => Promise<boolean>;

export { exportRecord, shareRecord } from './export-record.native';
