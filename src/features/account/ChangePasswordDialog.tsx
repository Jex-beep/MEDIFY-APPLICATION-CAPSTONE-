import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import type { AccountRepository } from '@/data/account/account-repository';
import { PasswordField } from '@/features/auth/PasswordField';
import { spacing } from '@/theme';

import { useChangePassword } from './use-account-actions';

type ChangePasswordDialogProps = {
  repository: AccountRepository;
  onClose: () => void;
  /** Called with "Your password is changed." after a success; the dialog then closes. */
  onChanged: (message: string) => void;
};

/**
 * [SIGN-OFF, minor] C46: the current and the new password in a dialog. Mount it to open it, so
 * the fields start empty every time. Other signed-in devices stay signed in (D4).
 */
export function ChangePasswordDialog({ repository, onClose, onChanged }: ChangePasswordDialogProps) {
  const form = useChangePassword(repository, (message) => {
    onChanged(message);
    onClose();
  });
  const close = () => {
    if (!form.isBusy) onClose();
  };
  return (
    <Dialog
      isVisible
      onClose={close}
      title="Change password"
      actions={
        <>
          <Button variant="secondary" label="Cancel" onPress={close} />
          <Button label="Change password" onPress={form.run} isBusy={form.isBusy} />
        </>
      }>
      <View style={styles.fields}>
        <PasswordField
          label="Current password"
          value={form.currentPassword}
          onChangeText={form.setCurrentPassword}
          error={form.errors.currentPassword}
        />
        <PasswordField
          label="New password"
          hint="At least 8 characters."
          isNew
          value={form.newPassword}
          onChangeText={form.setNewPassword}
          error={form.errors.newPassword}
          onSubmitEditing={form.run}
        />
        {form.formError && (
          <AppText tone="alertStrong" role="alert">
            {form.formError}
          </AppText>
        )}
      </View>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  fields: { alignSelf: 'stretch', gap: spacing.md },
});
