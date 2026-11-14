import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { savedNotice } from '@/domain/calendar-copy';
import { palette, radii, spacing } from '@/theme';
import { useMotion } from '@/theme/motion';

import type { SaveCalendarResult } from './save-calendar';

type CalendarSavedNoticeProps = {
  result: SaveCalendarResult;
  onDismiss: () => void;
};

/**
 * After Save my schedule (152, 176). Honest per platform (C54): the browser or the share sheet
 * decides whether a file is kept, so the copy never says it was saved.
 */
export function CalendarSavedNotice({ result, onDismiss }: CalendarSavedNoticeProps) {
  const motion = useMotion();
  const copy = savedNotice(result.kind, 'fileName' in result ? result.fileName : null);
  const tone = result.kind === 'shareUnavailable' ? 'lateStrong' : 'takenStrong';
  return (
    <Animated.View
      entering={motion.fadeIn}
      style={[styles.box, result.kind === 'shareUnavailable' ? styles.late : styles.taken]}>
      <View style={styles.text} accessible accessibilityLiveRegion="polite" role="status">
        <AppText variant="bodyStrong" tone={tone}>
          {copy.title}
        </AppText>
        {copy.body && <AppText tone={tone}>{copy.body}</AppText>}
      </View>
      <Button variant="ghost" label="Dismiss" accessibilityLabel="Dismiss calendar message" onPress={onDismiss} />
    </Animated.View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  taken: { borderColor: c.takenBorder, backgroundColor: c.takenSoft },
  late: { borderColor: c.lateBorder, backgroundColor: c.lateSoft },
  text: { gap: spacing.xs, flexGrow: 1, flexShrink: 1, flexBasis: 220 },
});
