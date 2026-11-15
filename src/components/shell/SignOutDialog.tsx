import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { dataSource } from '@/data';
import { OFFLINE_COPY, signOutWarningBody } from '@/domain/offline-copy';
import { useAuth } from '@/features/auth/use-auth';
import { useOfflineStatus } from '@/features/offline/use-offline-status';

type SignOutDialogProps = {
  isVisible: boolean;
  onClose: () => void;
};

/** What the dialog is doing: asking, checking the phone's queue, or signing out. */
type Busy = 'none' | 'checking' | 'signingOut';

/**
 * "Sign out of Medify?" (148 / 176), shared by the app header and the administrator header.
 * Before signing out, what waits on this phone is sent first; if some still waits, the dialog
 * warns instead (it-11 D8 / Step 11).
 */
export function SignOutDialog({ isVisible, onClose }: SignOutDialogProps) {
  const { signOut, prepareSignOut } = useAuth();
  const { pendingCount } = useOfflineStatus();
  const [busy, setBusy] = useState<Busy>('none');
  /** Confirmations still waiting after the send was tried; null while not warning. */
  const [waiting, setWaiting] = useState<number | null>(null);
  const isBusy = busy !== 'none';

  const close = () => {
    if (isBusy) return;
    setWaiting(null);
    onClose();
  };
  const finishSignOut = async () => {
    setBusy('signingOut');
    try {
      // The route guards take the person to Log in once the session has ended.
      await signOut();
    } finally {
      setBusy('none');
      setWaiting(null);
      onClose();
    }
  };
  const confirmSignOut = async () => {
    if (isBusy) return;
    setBusy('checking');
    // A failed check falls back to what the phone's queue holds, so it still warns (it-11 D8).
    const count = await prepareSignOut().catch(() => pendingCount);
    if (count > 0) {
      setBusy('none');
      setWaiting(count);
      return;
    }
    await finishSignOut();
  };
  const signOutAnyway = () => {
    if (!isBusy) void finishSignOut();
  };

  if (dataSource === 'mock') {
    return (
      <Dialog isVisible={isVisible} onClose={close} title="Sign out of Medify?" actions={<Button label="OK" onPress={close} />}>
        <AppText style={styles.center}>You are using demo data, so there is no account to sign out of.</AppText>
      </Dialog>
    );
  }
  if (waiting !== null) {
    return (
      <Dialog
        isVisible={isVisible}
        onClose={close}
        title={OFFLINE_COPY.signOutWarningTitle}
        actions={
          <>
            <Button
              variant="danger-outline"
              label={OFFLINE_COPY.signOutAnyway}
              onPress={signOutAnyway}
              isBusy={busy === 'signingOut'}
              style={styles.action}
            />
            <Button label={OFFLINE_COPY.stayButton} onPress={close} isDisabled={isBusy} style={styles.action} />
          </>
        }>
        <AppText style={styles.center}>{signOutWarningBody(waiting)}</AppText>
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
          <Button variant="ghost" label="Stay signed in" onPress={close} isDisabled={isBusy} />
          <Button
            label="Sign out"
            accessibilityHint={busy === 'checking' ? OFFLINE_COPY.signOutChecking : undefined}
            onPress={confirmSignOut}
            isBusy={isBusy}
          />
        </>
      }>
      <AppText style={styles.center}>You can sign in again with your mobile number and password.</AppText>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  action: { flex: 1 },
});
