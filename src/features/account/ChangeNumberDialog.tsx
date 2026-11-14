import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { NoticeBox } from '@/components/ui/NoticeBox';
import { TextField } from '@/components/ui/TextField';
import type { AccountRepository } from '@/data/account/account-repository';
import { ACCOUNT_COPY } from '@/domain/account-copy';
import { OtpInput } from '@/features/auth/OtpInput';
import { PasswordField } from '@/features/auth/PasswordField';
import { useResendTimer } from '@/features/auth/use-resend-timer';
import { maskPhone } from '@/lib/phone';
import { spacing } from '@/theme';

import { useChangeNumber } from './use-change-number';

type ChangeNumberDialogProps = {
  repository: AccountRepository;
  onClose: () => void;
  /** Called with the new E.164 number after the code is confirmed; the dialog then closes. */
  onChanged: (phone: string) => void;
};

/** The 60 s countdown starts when this mounts, that is when the code step opens. */
function ResendRow({ isBusy, onResend }: { isBusy: boolean; onResend: () => Promise<boolean> }) {
  const timer = useResendTimer();
  const resend = async () => {
    if (await onResend()) timer.restart();
  };
  return timer.canResend ? (
    <Button variant="ghost" label={ACCOUNT_COPY.sendNewCode} onPress={() => void resend()} isDisabled={isBusy} />
  ) : (
    <AppText tone="textMuted" style={styles.center}>
      Send a new code in {timer.label}
    </AppText>
  );
}

/**
 * [SIGN-OFF] C70 / D9: change the mobile number. Step 1 asks for the password and the new
 * number; step 2 for the code texted to it. Mount it to open it, so every field starts empty;
 * closing at step 2 changes nothing.
 */
export function ChangeNumberDialog({ repository, onClose, onChanged }: ChangeNumberDialogProps) {
  const form = useChangeNumber(repository, (phone) => {
    onChanged(phone);
    onClose();
  });
  const close = () => {
    if (!form.isBusy) onClose();
  };
  const isCodeStep = form.step === 'code' && form.sentTo !== null;

  return (
    <Dialog
      isVisible
      onClose={close}
      title={isCodeStep ? ACCOUNT_COPY.checkPhoneTitle : ACCOUNT_COPY.changeNumberTitle}
      actions={
        <>
          <Button variant="secondary" label="Cancel" onPress={close} isDisabled={form.isBusy} style={styles.action} />
          <Button
            label={isCodeStep ? ACCOUNT_COPY.confirmNumber : ACCOUNT_COPY.sendCode}
            onPress={isCodeStep ? form.confirm : form.sendCode}
            isBusy={form.isBusy}
            style={styles.action}
          />
        </>
      }>
      {isCodeStep ? (
        <View style={styles.fields}>
          <AppText tone="textMuted" style={styles.center}>
            {`We sent a 6-digit code by SMS to ${maskPhone(form.sentTo ?? '')}. Enter it below.`}
          </AppText>
          <OtpInput value={form.code} onChange={form.setCode} error={form.errors.code} />
          <View style={styles.links}>
            <ResendRow isBusy={form.isBusy} onResend={form.resend} />
            {form.notice && (
              <AppText tone="takenStrong" role="status" accessibilityLiveRegion="polite">
                {form.notice}
              </AppText>
            )}
            <Button
              variant="ghost"
              label={ACCOUNT_COPY.useDifferentNumber}
              onPress={form.chooseDifferentNumber}
              isDisabled={form.isBusy}
            />
          </View>
        </View>
      ) : (
        <View style={styles.fields}>
          <PasswordField
            label={ACCOUNT_COPY.changeNumberPasswordLabel}
            value={form.password}
            onChangeText={form.setPassword}
            error={form.errors.password}
          />
          <TextField
            label={ACCOUNT_COPY.newPhoneLabel}
            hint={ACCOUNT_COPY.newPhoneHint}
            value={form.newPhone}
            onChangeText={form.setNewPhone}
            error={form.errors.newPhone}
            keyboardType="phone-pad"
            inputMode="tel"
            autoComplete="tel"
            textContentType="telephoneNumber"
            onSubmitEditing={form.sendCode}
          />
          <NoticeBox tone="info">{ACCOUNT_COPY.changeNumberNotice}</NoticeBox>
        </View>
      )}
      {form.formError && (
        <AppText tone="alertStrong" role="alert" accessibilityLiveRegion="assertive" style={styles.center}>
          {form.formError}
        </AppText>
      )}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  fields: { alignSelf: 'stretch', gap: spacing.md },
  links: { alignItems: 'center', gap: spacing.xs },
  center: { textAlign: 'center' },
  action: { flex: 1 },
});
