import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { CheckboxRow } from '@/components/ui/CheckboxRow';
import { DateField } from '@/components/ui/DateField';
import type { RecordContext, RecordSummary } from '@/data/record-types';
import type { RecordRepository } from '@/data/repository';
import { boundsAround, RECORD_DAY_BOUNDS, setFrom, setTo, type RangeEdit } from '@/domain/date-range-input';
import { doses, previewLine } from '@/domain/record-copy';
import { kindOfRange, rangeLabel, validateRange, type DayRange } from '@/domain/record-range';
import { fromDayKey } from '@/lib/dates';
import { palette, radii, spacing } from '@/theme';

import { ExportDoneDialog } from './ExportDoneDialog';
import type { DownloadRecord, ExportRecord, ShareRecord } from './export/export-record';
import { SaveRecordActions } from './SaveRecordActions';
import { useExportRecord, type ExportMode } from './use-export-record';

export const SAVE_NOTE =
  'Saving this record makes a file on your own device, which you may find useful to bring to your next consultation. A companion you have accepted can see your dose record but cannot change it.';

const PREVIEW_MS = 300;
const TITLES = { week: 'Weekly record', month: 'Monthly record', custom: 'Record' } as const;

type SaveRecordFormProps = {
  context: RecordContext;
  repository: RecordRepository;
  initialRange: DayRange;
  onCancel?: () => void;
  /** After the native "PDF ready" dialog closes. */
  onDone?: () => void;
  exporter?: ExportRecord;
  downloader?: DownloadRecord;
  share?: ShareRecord;
  /** Tests only: the device clock (the seconds in the file name). */
  now?: () => Date;
  /** Tests only: defaults to the running platform. */
  platform?: 'web' | 'native';
};

/** A debounced summary for the preview line; null while the range is invalid or loading. */
function usePreview(repo: RecordRepository, range: DayRange, today: string): RecordSummary | null {
  const [preview, setPreview] = useState<RecordSummary | null>(null);
  const latest = useRef(0);
  const isValid = validateRange(range, today).ok;
  useEffect(() => {
    const request = ++latest.current;
    if (!isValid) return;
    const timer = setTimeout(() => {
      repo
        .summary({ kind: 'self' }, range.from, range.to)
        .then((s) => request === latest.current && setPreview(s))
        .catch(() => request === latest.current && setPreview(null));
    }, PREVIEW_MS);
    return () => clearTimeout(timer);
  }, [repo, range.from, range.to, isValid]);
  return isValid && preview?.from === range.from && preview.to === range.to ? preview : null;
}

/** Save this record (157 bottom, 180): dates, the preview, what to include, and Save as PDF. */
export function SaveRecordForm(props: SaveRecordFormProps) {
  const { context, repository, initialRange, onCancel, onDone, exporter, downloader, share, now, platform } = props;
  const [range, setRange] = useState<DayRange>(initialRange);
  const [includeNotConfirmed, setIncludeNotConfirmed] = useState(true);
  const [includePeriods, setIncludePeriods] = useState(true);
  const exp = useExportRecord(context, repository, { exporter, downloader, now });
  const preview = usePreview(repository, range, context.localToday);
  const today = fromDayKey(context.localToday);
  const isWeb = (platform ?? (Platform.OS === 'web' ? 'web' : 'native')) === 'web';

  const change = (next: DayRange) => {
    exp.clearFieldErrors();
    setRange(next);
  };
  // it-19 D7: "To" follows a later "From" and is never before it.
  const bounds = boundsAround(context.localToday, RECORD_DAY_BOUNDS);
  const edit = ({ range: next, announcement }: RangeEdit) => {
    change(next);
    if (announcement) AccessibilityInfo.announceForAccessibility(announcement);
  };
  const start = (mode: ExportMode) => () => void exp.run(range, { includeNotConfirmed, includePeriods }, mode);
  const file = exp.result?.kind === 'file' ? exp.result : null;

  return (
    <View style={styles.form}>
      <View style={styles.dates}>
        <View style={styles.date}>
          <DateField label="From" value={range.from} onChange={(day) => edit(setFrom(range, day, bounds))}
            today={today} minDays={RECORD_DAY_BOUNDS.minDays} maxDays={RECORD_DAY_BOUNDS.maxDays}
            error={exp.fieldErrors.from} />
        </View>
        <View style={styles.date}>
          <DateField label="To" value={range.to} onChange={(day) => edit(setTo(range, day, bounds))}
            today={today} minDays={RECORD_DAY_BOUNDS.minDays} maxDays={RECORD_DAY_BOUNDS.maxDays}
            minValue={range.from} error={exp.fieldErrors.to} />
        </View>
      </View>
      {preview && (
        <View style={styles.preview} accessibilityLiveRegion="polite">
          <AppText variant="bodyStrong" tone="takenStrong">
            {previewLine(range, preview.byMedicine.length, preview.totals)}
          </AppText>
        </View>
      )}
      <View>
        <AppText variant="label">Also include</AppText>
        <CheckboxRow
          label="Doses not confirmed"
          description={preview ? `${doses(preview.totals.notConfirmed)}, with the day and time` : 'With the day and time'}
          isChecked={includeNotConfirmed}
          onChange={setIncludeNotConfirmed}
        />
        <CheckboxRow
          label="Morning, afternoon and evening"
          description="When doses were most often missed"
          isChecked={includePeriods}
          onChange={setIncludePeriods}
        />
      </View>
      {exp.error && (
        <AppText tone="alertStrong" variant="bodyStrong" role="alert">
          {exp.error}
        </AppText>
      )}
      <SaveRecordActions
        isWeb={isWeb}
        isBusy={exp.isBusy}
        busyMode={exp.busyMode}
        onDownload={start('download')}
        onPrint={start('export')}
        onSave={start('export')}
        onCancel={onCancel}
        result={exp.result}
      />
      <AppText tone="textMuted">{SAVE_NOTE}</AppText>
      {file && (
        <ExportDoneDialog
          isVisible
          title={TITLES[kindOfRange(range)]}
          periodLabel={rangeLabel(range)}
          uri={file.uri}
          share={share}
          onClose={() => {
            exp.clearResult();
            onDone?.();
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
  dates: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg },
  date: { flexGrow: 1, flexBasis: 260 },
  preview: { padding: spacing.md, borderRadius: radii.md, backgroundColor: palette.light.takenSoft },
});
