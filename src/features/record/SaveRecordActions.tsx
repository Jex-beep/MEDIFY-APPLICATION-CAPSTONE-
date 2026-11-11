import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { NoticeBox } from '@/components/ui/NoticeBox';
import { spacing } from '@/theme';

import type { ExportResult } from './export/export-record';
import type { ExportMode } from './use-export-record';

export const WEB_HINT =
  "Download PDF saves the file straight to your downloads. Print opens your browser's print window instead.";
export const WEB_AFTER = 'If you chose Save as PDF, the file is in your downloads.';

/** Never "saved": the browser does not say whether the download finished. */
export function downloadingText(fileName: string): string {
  return `Downloading ${fileName}. Check your Downloads folder.`;
}

type SaveRecordActionsProps = {
  isWeb: boolean;
  isBusy: boolean;
  busyMode: ExportMode | null;
  onDownload: () => void;
  onPrint: () => void;
  onSave: () => void;
  onCancel?: () => void;
  result: ExportResult | null;
};

/**
 * The save buttons (157, 180). Web: Download PDF first, Print second, both blocked while
 * either runs. Android and iOS: Save as PDF, which ends in the share sheet.
 */
export function SaveRecordActions({ isWeb, isBusy, busyMode, onDownload, onPrint, onSave, onCancel, result }: SaveRecordActionsProps) {
  const cancel = onCancel && <Button label="Cancel" variant="secondary" onPress={onCancel} />;
  if (!isWeb) {
    return (
      <View style={styles.actions}>
        <Button label="Save as PDF" isBusy={isBusy} onPress={onSave} />
        {cancel}
      </View>
    );
  }
  return (
    <View style={styles.group}>
      <View style={styles.actions}>
        <Button label="Download PDF" isBusy={busyMode === 'download'} isDisabled={isBusy} onPress={onDownload} />
        <Button label="Print" variant="secondary" isBusy={busyMode === 'export'} isDisabled={isBusy} onPress={onPrint} />
        {cancel}
      </View>
      <AppText tone="textMuted">{WEB_HINT}</AppText>
      <View accessibilityLiveRegion="polite">
        {result?.kind === 'downloaded' && <NoticeBox tone="info">{downloadingText(result.fileName)}</NoticeBox>}
        {result?.kind === 'printed' && <NoticeBox tone="info">{WEB_AFTER}</NoticeBox>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
});
