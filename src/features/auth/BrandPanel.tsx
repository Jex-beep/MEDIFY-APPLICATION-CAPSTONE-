import { StyleSheet, View } from 'react-native';

import { MedifyLogo } from '@/components/shell/MedifyLogo';
import { AppText } from '@/components/ui/AppText';
import { palette, spacing } from '@/theme';

const LOGO_SIZE = 96;
const TAGLINE_MAX = 420;

/**
 * The wide-layout brand panel (144/146). [SIGN-OFF, minor] replaces the stock photos: no image
 * assets or licences. Decorative, so hidden from screen readers.
 */
export function BrandPanel() {
  return (
    <View
      style={styles.panel}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden>
      <MedifyLogo size={LOGO_SIZE} hasWordmark={false} />
      <AppText variant="title" tone="onPrimary" style={styles.tagline}>
        Confidence in every dose — for you and the people who care about you.
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xxl,
    padding: spacing.xxxl,
    backgroundColor: palette.light.primary,
    backgroundImage: `linear-gradient(160deg, ${palette.light.primary}, ${palette.light.takenBorder})`,
  },
  tagline: { textAlign: 'center', maxWidth: TAGLINE_MAX },
});
