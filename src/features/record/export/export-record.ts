import type { ReportModel } from '@/domain/record-report';

/**
 * Making the PDF (it-6 D8, extra D-E). Metro picks export-record.native.ts on Android and iOS
 * and export-record.web.ts on the web; this file only gives TypeScript the shared shape.
 */
export type ExportResult =
  /** Native: a PDF in the app cache, ready to share or save. */
  | { kind: 'file'; uri: string; fileName: string }
  /** Web: the browser's print window was opened; whether a file was saved is unknown. */
  | { kind: 'printed' }
  /** Web: the browser was handed the PDF to download; whether it finished is unknown. */
  | { kind: 'downloaded'; fileName: string };

export type ExportRecord = (html: string, fileName: string) => Promise<ExportResult>;
/** Web only: makes the PDF in the page and downloads it straight away. */
export type DownloadRecord = (model: ReportModel, fileName: string) => Promise<ExportResult>;
/** Opens the share sheet for a made PDF; false when sharing is not available. */
export type ShareRecord = (uri: string) => Promise<boolean>;

export { downloadRecord, exportRecord, shareRecord } from './export-record.native';
