import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import type { Notice } from '@/data/companion-types';
import { noticeText } from '@/domain/companion-copy';
import { palette, radii, spacing } from '@/theme';

import { unreadNotices, useCompanions } from './use-companions';

/** The newest unread alert about a dose first, otherwise the newest unread notice. */
export function bannerFor(notices: readonly Notice[]): { text: string; isAlert: boolean } | null {
  const unread = unreadNotices(notices);
  if (unread.length === 0) return null;
  const alert = unread.find((n) => n.kind === 'doseNotConfirmed');
  const lead = alert ?? unread[0];
  const more = unread.length - 1;
  return {
    text: more > 0 ? `${noticeText(lead).title} and ${more} more` : noticeText(lead).title,
    isAlert: alert !== undefined,
  };
}

/**
 * Shown on Today, Medicines and Companions while unread notices exist (D14). No dismiss:
 * it goes once the alerts have been seen. Announced politely when its text changes.
 */
export function CompanionAlertBanner() {
  const { notices } = useCompanions();
  const banner = bannerFor(notices);
  if (!banner) return null;
  return (
    <View style={[styles.banner, banner.isAlert ? styles.alert : styles.info]}>
      <View style={styles.text}>
        <AppText
          variant="bodyStrong"
          tone={banner.isAlert ? 'alertStrong' : 'infoStrong'}
          accessibilityLiveRegion="polite"
          role="status">
          {banner.text}
        </AppText>
      </View>
      <Button variant="secondary" label="See alerts" onPress={() => router.push('/companions/alerts')} />
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    paddingLeft: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  alert: { backgroundColor: c.alertSoft, borderColor: c.alertBorder },
  info: { backgroundColor: c.infoSoft, borderColor: c.infoStrong },
  text: { flexGrow: 1, flexShrink: 1, flexBasis: 200 },
});
