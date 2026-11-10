import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { palette, radii, spacing } from '@/theme';

import { shareRecord as defaultShare, type ShareRecord } from './export/export-record';

type ExportDoneDialogProps = {
  isVisible: boolean;
  /** "Weekly record", "Monthly record" or "Record". */
  title: string;
  /** "14 – 20 September 2026". */
  periodLabel: string;
  uri: string;
  onClose: () => void;
  share?: ShareRecord;
};

const ICON = 20;
const UNAVAILABLE = "Sharing isn't available on this device. Try again on your phone.";
const SHARE_FAILED = 'Medify could not open the share sheet. Try again.';

/**
 * Native only (160, D8 [SIGN-OFF]): "PDF ready", not "PDF saved". The file is in the app's
 * cache until it is shared or saved somewhere.
 */
export function ExportDoneDialog({ isVisible, title, periodLabel, uri, onClose, share = defaultShare }: ExportDoneDialogProps) {
  const [isSharing, setIsSharing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const handleShare = async () => {
    if (isSharing) return;
    setIsSharing(true);
    setMessage(null);
    try {
      if (!(await share(uri))) setMessage(UNAVAILABLE);
    } catch {
      setMessage(SHARE_FAILED);
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <Dialog
      isVisible={isVisible}
      onClose={onClose}
      title="PDF ready"
      actions={
        <>
          <Button label="Share or save" isBusy={isSharing} onPress={() => void handleShare()} />
          <Button label="Done" variant="secondary" onPress={onClose} />
        </>
      }>
      <AppText style={styles.center}>
        Medify made a PDF of your record. Share it to save it in Files or send it, or show it at your next
        consultation.
      </AppText>
      <View style={styles.file} accessible accessibilityLabel={`${title}, PDF, ${periodLabel}`}>
        <SymbolView
          name={{ ios: 'doc.text', android: 'description', web: 'description' }}
          size={ICON}
          tintColor={palette.light.textMuted}
          fallback={null}
        />
        <View>
          <AppText variant="bodyStrong">{title} · PDF</AppText>
          <AppText tone="textMuted">{periodLabel}</AppText>
        </View>
      </View>
      {message && (
        <AppText tone="alertStrong" role="alert">
          {message}
        </AppText>
      )}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    alignSelf: 'stretch',
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: palette.light.surfaceMuted,
  },
});
