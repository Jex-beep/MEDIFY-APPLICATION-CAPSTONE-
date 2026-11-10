import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { CheckboxRow } from '@/components/ui/CheckboxRow';
import { DateStepper } from '@/components/ui/DateStepper';
import { NoticeBox } from '@/components/ui/NoticeBox';
import type { RecordContext, RecordSummary } from '@/data/record-types';
import type { RecordRepository } from '@/data/repository';
import { doses, previewLine } from '@/domain/record-copy';
import { kindOfRange, rangeLabel, validateRange, type DayRange } from '@/domain/record-range';
import { fromDayKey } from '@/lib/dates';
import { palette, radii, spacing } from '@/theme';

import { ExportDoneDialog } from './ExportDoneDialog';
import type { ExportRecord, ShareRecord } from './export/export-record';
import { useExportRecord } from './use-export-record';

export const SAVE_NOTE =
  'Saving this record makes a file on your own device, which you may find useful to bring to your next consultation. A companion you have accepted can see your dose record but cannot change it.';
export const WEB_HINT = "Your browser's print window opens. Choose Save as PDF as the destination.";
export const WEB_AFTER = 'If you chose Save as PDF, the file is in your downloads.';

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
  share?: ShareRecord;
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
export function SaveRecordForm({ context, repository, initialRange, onCancel, onDone, exporter, share }: SaveRecordFormProps) {
  const [range, setRange] = useState<DayRange>(initialRange);
  const [includeNotConfirmed, setIncludeNotConfirmed] = useState(true);
  const [includePeriods, setIncludePeriods] = useState(true);
  const exp = useExportRecord(context, repository, exporter);
  const preview = usePreview(repository, range, context.localToday);
  const today = fromDayKey(context.localToday);
  const isWeb = Platform.OS === 'web';

  const change = (next: DayRange) => {
    exp.clearFieldErrors();
    setRange(next);
  };
  const save = () => void exp.run(range, { includeNotConfirmed, includePeriods });
  const file = exp.result?.kind === 'file' ? exp.result : null;

  return (
    <View style={styles.form}>
      <View style={styles.dates}>
        <View style={styles.date}>
          <DateStepper label="From" value={range.from} onChange={(from) => change({ ...range, from })} today={today}
            minDays={-366} maxDays={0} error={exp.fieldErrors.from} />
        </View>
        <View style={styles.date}>
          <DateStepper label="To" value={range.to} onChange={(to) => change({ ...range, to })} today={today}
            minDays={-366} maxDays={0} error={exp.fieldErrors.to} />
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
      <View style={styles.actions}>
        <Button label="Save as PDF" isBusy={exp.isBusy} onPress={save} />
        {onCancel && <Button label="Cancel" variant="secondary" onPress={onCancel} />}
      </View>
      {isWeb && <AppText tone="textMuted">{WEB_HINT}</AppText>}
      {exp.result?.kind === 'printed' && <NoticeBox tone="info">{WEB_AFTER}</NoticeBox>}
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
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
});
