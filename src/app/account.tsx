import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PlaceholderScreen } from '@/components/shell/PlaceholderScreen';
import { Button } from '@/components/ui/Button';
import { palette } from '@/theme';

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export default function AccountRoute() {
  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <PlaceholderScreen
        title="My Account"
        description="You will manage your name, phone number and sign-in details here.">
        <View style={styles.back}>
          <Button variant="secondary" label="Back" onPress={goBack} />
        </View>
      </PlaceholderScreen>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.light.background },
  back: { alignSelf: 'flex-start' },
});
