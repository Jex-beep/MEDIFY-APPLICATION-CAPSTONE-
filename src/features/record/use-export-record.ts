import { useRef, useState } from 'react';

import type { HistoryRow, RecordContext } from '@/data/record-types';
import type { RecordRepository } from '@/data/repository';
import { ReadError } from '@/data/supabase/read-error';
import { exportFileName, RANGE_ERRORS, validateRange, type DayRange } from '@/domain/record-range';
import { buildReportModel, REPORT_ROW_CAP, type ReportOptions } from '@/domain/record-report';
import { renderReportHtml } from '@/domain/record-report-html';

import { exportRecord as defaultExporter, type ExportRecord, type ExportResult } from './export/export-record';
import { RECORD_LOAD_ERROR } from './use-record-read';

export const EXPORT_FAILED = 'Medify could not make the PDF. Try again.';

const SELF = { kind: 'self' } as const;
const PAGE = 100;

export interface FieldErrors {
  from: string | null;
  to: string | null;
}

const NO_FIELD_ERRORS: FieldErrors = { from: null, to: null };

/** The PDF flow (D8): validate, read in parallel, model, HTML, export. One export per tap. */
export function useExportRecord(context: RecordContext, repo: RecordRepository, exporter: ExportRecord = defaultExporter) {
  const [isBusy, setIsBusy] = useState(false);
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

  const run = async (range: DayRange, options: ReportOptions): Promise<ExportResult | null> => {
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
    setIsBusy(true);
    try {
      const [summary, missed] = await Promise.all([repo.summary(SELF, range.from, range.to), notConfirmed(range)]);
      const html = renderReportHtml(
        buildReportModel({ context, summary, notConfirmed: missed.rows, notConfirmedTotal: missed.total, options }),
      );
      const done = await exporter(html, exportFileName(range));
      setResult(done);
      return done;
    } catch (e) {
      setError(e instanceof ReadError ? e.message || RECORD_LOAD_ERROR : EXPORT_FAILED);
      return null;
    } finally {
      inFlight.current = false;
      setIsBusy(false);
    }
  };

  return {
    isBusy,
    error,
    fieldErrors,
    result,
    run,
    clearResult: () => setResult(null),
    clearFieldErrors: () => setFieldErrors(NO_FIELD_ERRORS),
  };
}
