import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { spacing } from '@/theme';

import { SectionCard } from './SectionCard';
import { useInviteForm, type InviteCall } from './use-invite-form';

type InviteFormProps = {
  invite: InviteCall;
  /** The current companion's name, when there is one. */
  companionName: string | null;
  /** The outstanding request's masked number, when there is one. */
  requestPhone: string | null;
};

/** "Ask someone to be your companion" (163 / 181). */
export function InviteForm({ invite, companionName, requestPhone }: InviteFormProps) {
  const form = useInviteForm(invite);
  return (
    <SectionCard title="Ask someone to be your companion">
      <TextField
        label="Mobile number"
        hint="Enter their mobile number. They'll see your request when they open Medify with that number and choose whether to accept."
        value={form.value}
        onChangeText={form.change}
        error={form.error}
        keyboardType="phone-pad"
        inputMode="tel"
        autoComplete="tel"
        placeholder="0917 555 0134"
        returnKeyType="send"
        onSubmitEditing={() => void form.submit()}
      />
      {companionName && (
        <AppText tone="textMuted">
          If they accept, they replace {companionName}. {companionName} keeps getting alerts until then.
        </AppText>
      )}
      {requestPhone && <AppText tone="textMuted">This replaces your request to {requestPhone}.</AppText>}
      <View style={styles.actions}>
        <Button label="Send request" onPress={() => void form.submit()} isBusy={form.isBusy} />
      </View>
      {form.success && (
        <AppText tone="takenStrong" variant="bodyStrong" accessibilityLiveRegion="polite" role="status">
          {form.success}
        </AppText>
      )}
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xs },
});
