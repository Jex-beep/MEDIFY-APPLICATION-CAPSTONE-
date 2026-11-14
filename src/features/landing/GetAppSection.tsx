import { router } from 'expo-router';
import { Linking, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { apkUrl } from '@/lib/apk-link';
import { palette, radii, spacing } from '@/theme';

import { GET_APP } from './landing-copy';
import { SectionHeader } from './SectionHeader';

type GetAppSectionProps = {
  /** The validated APK link, or null (no link at all, C61). */
  apk?: string | null;
};

/** "Get the app" (143): the web app always; the Android APK only when one is configured. */
export function GetAppSection({ apk = apkUrl() }: GetAppSectionProps) {
  return (
    <View style={styles.panel}>
      <SectionHeader eyebrow="Get the app" title={GET_APP.heading} tone="onPrimary" isCentred />
      <View style={styles.buttons}>
        <Button variant="secondary" label={GET_APP.useWeb} onPress={() => router.push('/sign-in')} />
        {apk && (
          <Button
            variant="secondary"
            label={GET_APP.apkLink}
            accessibilityHint="Opens the download in your browser"
            onPress={() => Linking.openURL(apk)}
          />
        )}
      </View>
      {!apk && (
        <AppText tone="onPrimary" style={styles.centre}>
          {GET_APP.apkPending}
        </AppText>
      )}
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  panel: {
    gap: spacing.xl,
    marginVertical: spacing.xxl,
    paddingVertical: spacing.xxxl,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.lg,
    backgroundColor: c.brandDark,
    alignItems: 'center',
  },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.md },
  centre: { textAlign: 'center' },
});
