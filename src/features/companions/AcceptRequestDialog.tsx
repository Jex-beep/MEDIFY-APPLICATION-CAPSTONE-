import { StyleSheet } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import type { Pairing } from '@/data/companion-types';
import { acceptCopy } from '@/domain/companion-copy';

import { DialogError } from './PairingActionDialog';

type AcceptRequestDialogProps = {
  pairing: Pairing;
  isBusy: boolean;
  errorMessage: string | null;
  respond: (pairingId: string, accept: boolean) => void;
  onClose: () => void;
};

/** FR-23: before accepting, the invitee sees exactly what an alert contains and what they can see. */
export function AcceptRequestDialog({ pairing, isBusy, errorMessage, respond, onClose }: AcceptRequestDialogProps) {
  const name = pairing.counterpartName ?? 'this person';
  const copy = acceptCopy(name);
  return (
    <Dialog
      isVisible
      onClose={isBusy ? () => undefined : onClose}
      title={copy.title}
      actions={
        <>
          <Button variant="secondary" label="Not now" onPress={onClose} isDisabled={isBusy} style={styles.action} />
          <Button
            label="Accept"
            accessibilityLabel={`Accept ${name}'s request`}
            onPress={() => respond(pairing.id, true)}
            isBusy={isBusy}
            style={styles.action}
          />
        </>
      }>
      {copy.paragraphs.map((text) => (
        <AppText key={text} tone="textMuted">
          {text}
        </AppText>
      ))}
      {errorMessage && <DialogError message={errorMessage} />}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  action: { flexGrow: 1 },
});
