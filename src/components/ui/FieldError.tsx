import { StyleSheet, View } from 'react-native';

import { palette, spacing } from '@/theme';

import { AppIcon } from './AppIcon';
import { AppText } from './AppText';

const ICON_SIZE = 18;

/** A field's inline error: alert icon and text, announced when it appears. */
export function FieldError({ message }: { message: string }) {
  return (
    <View style={styles.row} accessibilityLiveRegion="polite">
      <AppIcon
        name={{ ios: 'exclamationmark.circle', android: 'error', web: 'error' }}
        size={ICON_SIZE}
        tintColor={palette.light.alertStrong}
      />
      <AppText tone="alertStrong" style={styles.text}>
        {message}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  text: { flex: 1 },
});
