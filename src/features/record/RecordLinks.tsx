import { router, type Href } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { PressableScale } from '@/components/ui/PressableScale';
import { spacing, touch } from '@/theme';

const LINKS: readonly { label: string; href: Href }[] = [
  { label: 'History', href: '/record/history' },
  { label: 'Compare', href: '/record/compare' },
  { label: 'Patterns', href: '/record/patterns' },
  { label: 'Missed doses', href: '/record/missed' },
];

/** "History · Compare · Patterns · Missed doses" (157). */
export function RecordLinks() {
  return (
    <View style={styles.row}>
      {LINKS.map((link, i) => (
        <View key={link.label} style={styles.item}>
          {i > 0 && (
            <AppText tone="textMuted" aria-hidden>
              ·
            </AppText>
          )}
          <PressableScale accessibilityRole="link" onPress={() => router.push(link.href)} style={styles.link}>
            <AppText variant="label" tone="primary">
              {link.label}
            </AppText>
          </PressableScale>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  link: { minHeight: touch.min, justifyContent: 'center', paddingHorizontal: spacing.xs },
});
