import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { palette, radii, spacing } from '@/theme';

import type { SlideArt } from './onboarding-copy';

const CIRCLE = 220;
const PERSON = 64;

/** Shape drawings in a mint circle (C60: no stock photos). Decorative, hidden from readers. */
export function OnboardingArt({ art }: { art: SlideArt }) {
  return (
    <View style={styles.circle} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden>
      {art === 'schedule' && <Schedule />}
      {art === 'companion' && <Companion />}
      {art === 'confirm' && <Confirm />}
    </View>
  );
}

function Schedule() {
  return (
    <View style={styles.phone}>
      {[styles.dotTaken, styles.dotDue, styles.dotLater].map((dot, i) => (
        <View key={i} style={styles.row}>
          <View style={[styles.dot, dot]} />
          <View style={styles.line} />
        </View>
      ))}
    </View>
  );
}

function Companion() {
  return (
    <View style={styles.people}>
      <View style={[styles.person, styles.personA]} />
      <View style={styles.link} />
      <View style={[styles.person, styles.personB]} />
    </View>
  );
}

function Confirm() {
  return (
    <View style={styles.capsuleWrap}>
      <View style={styles.capsule}>
        <View style={styles.capsuleTop} />
        <View style={styles.capsuleBottom} />
      </View>
      <View style={styles.check}>
        <AppText variant="title" tone="onPrimary">
          ✓
        </AppText>
      </View>
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  circle: {
    width: CIRCLE,
    height: CIRCLE,
    borderRadius: CIRCLE / 2,
    backgroundColor: c.takenSoft,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  phone: {
    width: 104,
    height: 150,
    borderRadius: radii.lg,
    borderWidth: 5,
    borderColor: c.brandDark,
    backgroundColor: c.surface,
    padding: spacing.md,
    gap: spacing.md,
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2 },
  dotTaken: { backgroundColor: c.takenStrong, borderColor: c.takenStrong },
  dotDue: { backgroundColor: c.accent, borderColor: c.accent },
  dotLater: { backgroundColor: c.surface, borderColor: c.border },
  line: { flex: 1, height: 8, borderRadius: radii.pill, backgroundColor: c.surfaceMuted },
  people: { flexDirection: 'row', alignItems: 'center' },
  person: { width: PERSON, height: PERSON, borderRadius: PERSON / 2, borderWidth: 4, borderColor: c.surface },
  personA: { backgroundColor: c.primary },
  personB: { backgroundColor: c.accent },
  link: { width: spacing.xl, height: 6, borderRadius: 3, backgroundColor: c.brandDark },
  capsuleWrap: { alignItems: 'center', justifyContent: 'center' },
  capsule: { width: 56, height: 110, borderRadius: 28, overflow: 'hidden', transform: [{ rotate: '-30deg' }] },
  capsuleTop: { flex: 1, backgroundColor: c.accent },
  capsuleBottom: { flex: 1, backgroundColor: c.surface },
  check: {
    position: 'absolute',
    right: -spacing.xl,
    bottom: -spacing.sm,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: c.takenStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
