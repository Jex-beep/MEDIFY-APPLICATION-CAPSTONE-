import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { dataSource } from '@/data';
import { useAuth } from '@/features/auth/use-auth';

type SignOutDialogProps = {
  isVisible: boolean;
  onClose: () => void;
};

/** "Sign out of Medify?" (148 / 176), shared by the app header and the administrator header. */
export function SignOutDialog({ isVisible, onClose }: SignOutDialogProps) {
  const { signOut } = useAuth();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const close = () => {
    if (!isSigningOut) onClose();
  };
  const confirmSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      // The route guards take the person to Log in once the session has ended.
      await signOut();
    } finally {
      setIsSigningOut(false);
      onClose();
    }
  };

  if (dataSource === 'mock') {
    return (
      <Dialog isVisible={isVisible} onClose={close} title="Sign out of Medify?" actions={<Button label="OK" onPress={close} />}>
        <AppText style={styles.center}>You are using demo data, so there is no account to sign out of.</AppText>
      </Dialog>
    );
  }
  return (
    <Dialog
      isVisible={isVisible}
      onClose={close}
      title="Sign out of Medify?"
      actions={
        <>
          <Button variant="ghost" label="Stay signed in" onPress={close} />
          <Button label="Sign out" onPress={confirmSignOut} isBusy={isSigningOut} />
        </>
      }>
      <AppText style={styles.center}>You can sign in again with your mobile number and password.</AppText>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
});
