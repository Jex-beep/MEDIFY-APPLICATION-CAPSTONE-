import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import type { AuthMessage } from '@/data/auth/auth-errors';
import { palette, radii, spacing } from '@/theme';

/** The error box above the fields (144/169): bold title, then the body. Announced. */
export function AuthErrorBox({ message }: { message: AuthMessage }) {
  return (
    <View style={styles.box} role="alert" accessibilityLiveRegion="assertive">
      <AppText variant="bodyStrong" tone="alertStrong">
        {message.title}
      </AppText>
      {message.body && <AppText tone="alertStrong">{message.body}</AppText>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: palette.light.alertBorder,
    backgroundColor: palette.light.alertSoft,
  },
});
