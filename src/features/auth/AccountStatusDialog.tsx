import { StyleSheet } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { palette } from '@/theme';

import { useAuth } from './use-auth';
import { useStatusAction } from './use-status-action';

/**
 * Shown once per session over Today when the account is deactivated or set for deletion
 * (145 / 169). [SIGN-OFF] the mockups ask first; signing in alone changes nothing.
 */
export function AccountStatusDialog() {
  const auth = useAuth();
  const { copy, isBusy, error, run } = useStatusAction();
  if (!copy || auth.isStatusPromptDismissed) return null;
  const notNow = () => auth.dismissStatusPrompt();
  return (
    <Dialog
      isVisible
      onClose={notNow}
      title={copy.title}
      actions={
        <>
          <Button label={copy.action} onPress={run} isBusy={isBusy} style={styles.full} />
          <Button variant="secondary" label="Not now" onPress={notNow} style={styles.full} />
        </>
      }>
      <AppText style={styles.centre}>{copy.body}</AppText>
      {error && (
        <AppText tone="alertStrong" role="alert" style={styles.centre}>
          {error}
        </AppText>
      )}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  full: { alignSelf: 'stretch', flexGrow: 1 },
  centre: { textAlign: 'center', color: palette.light.text },
});
