import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import type { Notice } from '@/data/companion-types';
import { noticePrimaryName, noticeText, noticeTimeLabel } from '@/domain/companion-copy';
import { elevation, palette, radii, spacing } from '@/theme';

type NoticeCardProps = {
  notice: Notice;
  now: Date;
  /** Shows "New" (kept for the whole visit, even once marked read). */
  isNew: boolean;
  /** Opens the person's medicines; only passed while that pairing is active. */
  onViewPerson?: () => void;
};

/** One alert or notice in the Alerts list (172, 173, 174). */
export function NoticeCard({ notice, now, isNew, onViewPerson }: NoticeCardProps) {
  const { title, body } = noticeText(notice);
  const isAlert = notice.kind === 'doseNotConfirmed';
  const person = noticePrimaryName(notice);
  return (
    <View style={[styles.card, isAlert && styles.alert]}>
      <View style={styles.top}>
        {isNew && <View style={styles.dot} accessibilityElementsHidden importantForAccessibility="no" />}
        <AppText tone="textMuted" style={styles.time}>
          {noticeTimeLabel(notice.createdAt, now)}
        </AppText>
        {isNew && <Chip label="New" tone="info" />}
      </View>
      <AppText variant="bodyStrong" accessibilityRole="header">
        {title}
      </AppText>
      {body && <AppText>{body}</AppText>}
      {onViewPerson && person && (
        <Button
          variant="secondary"
          label={`View ${person}'s medicines`}
          onPress={onViewPerson}
          style={styles.action}
        />
      )}
    </View>
  );
}

const c = palette.light;
const DOT = 10;

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    boxShadow: elevation.card,
  },
  alert: { borderColor: c.alertBorder },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: c.infoStrong },
  time: { flexShrink: 1 },
  action: { alignSelf: 'flex-start' },
});
