import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { palette, spacing } from '@/theme';

type MedifyLogoProps = {
  /** Tile size in px. The capsule and dot scale with it. */
  size?: number;
  hasWordmark?: boolean;
  /** A lower text size cap for the wordmark (the header on a phone, it-19 review). */
  wordmarkMaxScale?: number;
};

const BASE_SIZE = 36;

/** Dark green tile with a capsule (coral top, white bottom) under a dot, plus the wordmark. */
export function MedifyLogo({ size = BASE_SIZE, hasWordmark = true, wordmarkMaxScale }: MedifyLogoProps) {
  const k = size / BASE_SIZE;
  const tile = { width: size, height: size, borderRadius: 10 * k };
  const dot = { width: 6 * k, height: 6 * k, borderRadius: 3 * k, marginBottom: 2 * k };
  const capsule = { width: 10 * k, height: 18 * k, borderRadius: 5 * k };
  return (
    <View
      style={styles.row}
      accessible
      accessibilityRole="image"
      accessibilityLabel="Medify">
      <View style={[styles.tile, tile]}>
        <View style={[styles.dot, dot]} />
        <View style={[styles.capsule, capsule]}>
          <View style={styles.capsuleTop} />
          <View style={styles.capsuleBottom} />
        </View>
      </View>
      {hasWordmark && (
        <AppText variant="title" tone="brandDark" maxScale={wordmarkMaxScale}>
          Medify
        </AppText>
      )}
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  tile: {
    backgroundColor: c.brandDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { backgroundColor: c.surface },
  capsule: { overflow: 'hidden' },
  capsuleTop: { flex: 1, backgroundColor: c.accent },
  capsuleBottom: { flex: 1, backgroundColor: c.surface },
});
