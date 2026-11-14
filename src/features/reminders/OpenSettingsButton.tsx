import * as Linking from 'expo-linking';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { REMINDER_COPY } from '@/domain/reminder-copy';
import { spacing } from '@/theme';

/**
 * "Open phone settings" for blocked reminders (it-10 D6). The system will not ask again, so
 * only the phone's own settings can allow notifications. If they cannot be opened, says how.
 */
export function OpenSettingsButton() {
  const [hasFailed, setHasFailed] = useState(false);
  const open = async () => {
    setHasFailed(false);
    try {
      await Linking.openSettings();
    } catch {
      setHasFailed(true);
    }
  };
  return (
    <View style={styles.wrap}>
      <View style={styles.start}>
        <Button variant="secondary" label={REMINDER_COPY.openSettings} onPress={() => void open()} />
      </View>
      {hasFailed && (
        <AppText tone="alertStrong" role="alert">
          {REMINDER_COPY.openSettingsFailed}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  start: { alignSelf: 'flex-start' },
});
