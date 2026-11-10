import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { bannerText } from '@/domain/supply-copy';
import { palette, radii, spacing } from '@/theme';

import { useSupply } from './use-supply';

/**
 * The in-app low-supply notice on Today (it-5 D7): derived from the counts, so it cannot be
 * lost and goes away after a refill. No dismiss. Announced politely when its text changes.
 */
export function SupplyLowBanner() {
  const { items } = useSupply();
  const banner = bannerText(items);
  if (!banner) return null;
  return (
    <View style={[styles.banner, banner.isAlert ? styles.alert : styles.info]}>
      <View style={styles.text} accessibilityLiveRegion="polite" role="status">
        <AppText variant="bodyStrong" tone={banner.isAlert ? 'alertStrong' : 'infoStrong'}>
          {banner.title}
        </AppText>
        <AppText>{banner.body}</AppText>
      </View>
      <Button variant="secondary" label="Go to Supply" onPress={() => router.push('/supply')} />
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
  text: { flexGrow: 1, flexShrink: 1, flexBasis: 200, gap: 2 },
});
