import { StyleSheet, View } from 'react-native';

import { MedifyLogo } from '@/components/shell/MedifyLogo';
import { palette, radii, spacing } from '@/theme';

/** Drawn at this size, then scaled down to fit a narrow screen (no horizontal scroll at 320). */
const ART_W = 332;
const ART_H = 300;
const DOT = 14;
const ROWS = ['taken', 'taken', 'due', 'later'] as const;

type HeroIllustrationProps = {
  /** The width available, in px. */
  maxWidth: number;
};

/** Decorative only (C60: no stock photos): two phones made of shapes on a mint disc. */
export function HeroIllustration({ maxWidth }: HeroIllustrationProps) {
  const k = Math.min(1, Math.max(0.5, maxWidth / ART_W));
  return (
    <View
      style={[styles.frame, { width: ART_W * k, height: ART_H * k }]}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      aria-hidden>
      <View style={[styles.art, { transform: [{ scale: k }] }]}>
        <View style={styles.disc} />
        <View style={[styles.phone, styles.back]}>
          {ROWS.map((row, i) => (
            <View key={`${row}-${i}`} style={styles.row}>
              <View style={[styles.dot, DOT_STYLE[row]]} />
              <View style={styles.line} />
            </View>
          ))}
        </View>
        <View style={[styles.phone, styles.front]}>
          <MedifyLogo size={56} hasWordmark={false} />
          <View style={[styles.line, styles.wideLine]} />
          <View style={[styles.line, styles.shortLine]} />
        </View>
      </View>
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  frame: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  art: { width: ART_W, height: ART_H, alignItems: 'center', justifyContent: 'center' },
  disc: { position: 'absolute', width: ART_H, height: ART_H, borderRadius: ART_H / 2, backgroundColor: c.takenSoft },
  phone: {
    position: 'absolute',
    width: 130,
    height: 250,
    borderRadius: radii.lg + spacing.sm,
    borderWidth: 6,
    borderColor: c.brandDark,
    backgroundColor: c.surface,
    padding: spacing.md,
    gap: spacing.md,
  },
  back: { left: spacing.md, top: spacing.lg, transform: [{ rotate: '-8deg' }], paddingTop: spacing.xl },
  front: { right: spacing.md, top: spacing.xxl, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 2 },
  line: { flex: 1, height: 8, borderRadius: radii.pill, backgroundColor: c.surfaceMuted },
  wideLine: { flex: 0, width: '80%' },
  shortLine: { flex: 0, width: '50%' },
});

const DOT_STYLE = StyleSheet.create({
  taken: { backgroundColor: c.takenStrong, borderColor: c.takenStrong },
  due: { backgroundColor: c.accent, borderColor: c.accent },
  later: { backgroundColor: c.surface, borderColor: c.border },
});
