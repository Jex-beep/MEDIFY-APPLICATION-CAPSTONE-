import { SymbolView } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { palette, spacing } from '@/theme';

type RefillSavedDialogProps = {
  title: string;
  body: string;
  onClose: () => void;
};

const ICON_SIZE = 22;

/** "Refill saved" (156): states the count the user now has, never "added" (D10). */
export function RefillSavedDialog({ title, body, onClose }: RefillSavedDialogProps) {
  return (
    <Dialog isVisible onClose={onClose} title={title} actions={<Button label="Got it" onPress={onClose} />}>
      <View style={styles.row}>
        <SymbolView
          name={{ ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' }}
          size={ICON_SIZE}
          tintColor={palette.light.takenStrong}
          fallback={null}
        />
        <AppText style={styles.text}>{body}</AppText>
      </View>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  text: { flex: 1 },
});
