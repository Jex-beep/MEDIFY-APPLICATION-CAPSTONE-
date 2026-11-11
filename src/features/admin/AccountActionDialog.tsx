import { useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import type { AdminRepository } from '@/data/admin/admin-repository';
import type { AdminAccountRow, AdminActionKind } from '@/data/admin/admin-types';
import { ADMIN_COPY } from '@/domain/admin-format';

export interface PendingAction {
  account: AdminAccountRow;
  action: AdminActionKind;
}

type AccountActionDialogProps = {
  pending: PendingAction;
  repository: AdminRepository;
  onClose: () => void;
  /** After a change, or when the status changed meanwhile: the list reloads. */
  onChanged: () => void;
};

function copyFor({ account, action }: PendingAction) {
  const name = account.displayName;
  return action === 'deactivate'
    ? {
        title: `Deactivate ${name}'s account?`,
        body: "They are signed out and can't sign in until an administrator reactivates the account. Their reminders and their companions' alerts stop, and anyone they are paired with is told. Their records are kept.",
        confirm: 'Deactivate',
        done: `${name}'s account is deactivated.`,
      }
    : {
        title: `Reactivate ${name}'s account?`,
        body: "They can sign in again, and their reminders and companions' alerts start again.",
        confirm: 'Reactivate',
        done: `${name}'s account is reactivated.`,
      };
}

/** Confirm an administrator action (166). One call per tap. */
export function AccountActionDialog({ pending, repository, onClose, onChanged }: AccountActionDialogProps) {
  const copy = copyFor(pending);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  const confirm = async () => {
    if (running.current) return;
    running.current = true;
    setIsBusy(true);
    setError(null);
    try {
      const result = await repository.setAccountState(pending.account.id, pending.action);
      if (result.ok) {
        AccessibilityInfo.announceForAccessibility(copy.done);
        onChanged();
        onClose();
        return;
      }
      const message = result.error.code === 'STATE_CHANGED' ? ADMIN_COPY.stateChanged : result.error.message;
      if (result.error.code === 'STATE_CHANGED' || result.error.code === 'NOT_FOUND') onChanged();
      setError(message);
      AccessibilityInfo.announceForAccessibility(message);
    } finally {
      running.current = false;
      setIsBusy(false);
    }
  };
  const cancel = () => {
    if (!isBusy) onClose();
  };

  return (
    <Dialog
      isVisible
      onClose={cancel}
      title={copy.title}
      actions={
        <>
          <Button variant="secondary" label="Cancel" onPress={cancel} />
          <Button label={copy.confirm} onPress={confirm} isBusy={isBusy} />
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
  centre: { textAlign: 'center' },
});
