import { router, type Href } from 'expo-router';
import { StyleSheet } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { PressableScale } from '@/components/ui/PressableScale';
import { spacing, touch } from '@/theme';

type BackLinkProps = {
  label: string;
  href: Href;
};

/** "‹ Companions": goes back when there is history, otherwise to `href`. */
export function BackLink({ label, href }: BackLinkProps) {
  const goBack = () => (router.canGoBack() ? router.back() : router.replace(href));
  return (
    <PressableScale accessibilityRole="link" accessibilityLabel={`Back to ${label}`} onPress={goBack} style={styles.link}>
      <AppText variant="label" tone="primary">
        ‹ {label}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: touch.min, justifyContent: 'center', alignSelf: 'flex-start', paddingRight: spacing.sm },
});
