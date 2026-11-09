import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PlaceholderScreen } from '@/components/shell/PlaceholderScreen';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/features/auth/use-auth';
import { formatLocalPhone } from '@/lib/phone';
import { palette, spacing } from '@/theme';

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** My Account placeholder (D13): the person's own name and number, unmasked. */
export default function AccountRoute() {
  const { profile } = useAuth();
  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <PlaceholderScreen
        title="My Account"
        description="Changing your details, deactivating and deleting your account arrive in the next version of Medify.">
        {profile && (
          <View style={styles.details}>
            <AppText>Name: {profile.displayName}</AppText>
            {profile.phone && <AppText>Mobile number: {formatLocalPhone(profile.phone)}</AppText>}
          </View>
        )}
        <View style={styles.back}>
          <Button variant="secondary" label="Back" onPress={goBack} />
        </View>
      </PlaceholderScreen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.light.background },
  details: { gap: spacing.xs },
  back: { alignSelf: 'flex-start' },
});
