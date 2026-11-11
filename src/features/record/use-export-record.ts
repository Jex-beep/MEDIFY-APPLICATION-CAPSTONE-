import { useRef, useState } from 'react';

import type { HistoryRow, RecordContext } from '@/data/record-types';
import type { RecordRepository } from '@/data/repository';
import { ReadError } from '@/data/supabase/read-error';
import { recordFileName } from '@/domain/record-file-name';
import { RANGE_ERRORS, validateRange, type DayRange } from '@/domain/record-range';
import { buildReportModel, REPORT_ROW_CAP, type ReportOptions } from '@/domain/record-report';
import { renderReportHtml } from '@/domain/record-report-html';

import {
  downloadRecord as defaultDownloader,
  exportRecord as defaultExporter,
  type DownloadRecord,
  type ExportRecord,
  type ExportResult,
} from './export/export-record';
import { PdfLoadError } from './export/pdf-load-error';
import { RECORD_LOAD_ERROR } from './use-record-read';

export const EXPORT_FAILED = 'Medify could not make the PDF. Try again.';
export const DOWNLOAD_FAILED = 'Medify could not make the PDF. Try again, or use Print.';
export const PDF_LOAD_FAILED =
  'Medify could not load what it needs to make the PDF. Check your internet connection and try again, or use Print.';

const SELF = { kind: 'self' } as const;
const PAGE = 100;

/** 'export': print (web) or Save as PDF (native); 'download': the web's direct PDF download. */
export type ExportMode = 'export' | 'download';

export interface FieldErrors {
  from: string | null;
  to: string | null;
}

export interface ExportDeps {
  exporter?: ExportRecord;
  downloader?: DownloadRecord;
  now?: () => Date;
}

const NO_FIELD_ERRORS: FieldErrors = { from: null, to: null };

function failureText(e: unknown, mode: ExportMode): string {
  if (e instanceof ReadError) return e.message || RECORD_LOAD_ERROR;
  if (e instanceof PdfLoadError) return PDF_LOAD_FAILED;
  return mode === 'download' ? DOWNLOAD_FAILED : EXPORT_FAILED;
}

/**
 * The PDF flow (D8, extra D-E): validate, read in parallel, name the file, model, then print
 * or download. One export per tap, across both buttons.
 */
export function useExportRecord(context: RecordContext, repo: RecordRepository, deps: ExportDeps = {}) {
  const { exporter = defaultExporter, downloader = defaultDownloader, now = () => new Date() } = deps;
  const [busyMode, setBusyMode] = useState<ExportMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>(NO_FIELD_ERRORS);
  const [result, setResult] = useState<ExportResult | null>(null);
  const inFlight = useRef(false);

  const notConfirmed = async (range: DayRange): Promise<{ rows: HistoryRow[]; total: number }> => {
    const query = { ...range, outcome: 'notConfirmed' as const, sort: 'dateAsc' as const, limit: PAGE };
    const first = await repo.history(SELF, { ...query, offset: 0 });
    if (first.total <= PAGE) return { rows: [...first.rows], total: first.total };
    const second = await repo.history(SELF, { ...query, offset: PAGE });
    return { rows: [...first.rows, ...second.rows].slice(0, REPORT_ROW_CAP), total: first.total };
  };

  const run = async (range: DayRange, options: ReportOptions, mode: ExportMode = 'export'): Promise<ExportResult | null> => {
    const check = validateRange(range, context.localToday);
    if (!check.ok) {
      setFieldErrors(check.error === RANGE_ERRORS.future ? { from: null, to: check.error } : { from: check.error, to: null });
      return null;
    }
    if (inFlight.current) return null;
    inFlight.current = true;
    setFieldErrors(NO_FIELD_ERRORS);
    setError(null);
    setResult(null);
    setBusyMode(mode);
    try {
      const [summary, missed] = await Promise.all([repo.summary(SELF, range.from, range.to), notConfirmed(range)]);
      const clock = now();
      const fileName = recordFileName({
        range,
        displayName: context.displayName,
        generatedLocal: summary.generatedLocal,
        seconds: clock.getSeconds(),
        fallbackNow: clock,
      });
      const model = buildReportModel({ context, summary, notConfirmed: missed.rows, notConfirmedTotal: missed.total, options, fileName });
      const done = mode === 'download' ? await downloader(model, fileName) : await exporter(renderReportHtml(model), fileName);
      setResult(done);
      return done;
    } catch (e) {
      setError(failureText(e, mode));
      return null;
    } finally {
      inFlight.current = false;
      setBusyMode(null);
    }
  };

  return {
    isBusy: busyMode !== null,
    busyMode,
    error,
    fieldErrors,
    result,
    run,
    clearResult: () => setResult(null),
    clearFieldErrors: () => setFieldErrors(NO_FIELD_ERRORS),
  };
}
