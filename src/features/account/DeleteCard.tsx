import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { ACCOUNT_COPY } from '@/domain/account-copy';

import { AccountSection } from './AccountSection';

/** "Delete your account" (164 / 183): opens the page that asks for the password. */
export function DeleteCard() {
  return (
    <AccountSection title={ACCOUNT_COPY.deleteTitle} isDanger>
      <AppText tone="alertStrong">{ACCOUNT_COPY.deleteBody}</AppText>
      <View style={styles.start}>
        <Button variant="danger-outline" label="Request deletion" onPress={() => router.push('/account/delete')} />
      </View>
    </AccountSection>
  );
}

const styles = StyleSheet.create({
  start: { alignSelf: 'flex-start' },
});
