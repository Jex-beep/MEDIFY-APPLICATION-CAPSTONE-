import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import type { Pairing } from '@/data/companion-types';
import { spacing } from '@/theme';

import { SectionCard } from './SectionCard';

type IncomingRequestCardProps = {
  request: Pairing;
  isBusy: boolean;
  onDecline: (request: Pairing) => void;
  onAccept: (request: Pairing) => void;
};

/**
 * "Someone has asked you to be their companion" (181). Alerts arrive in Medify and as a text
 * message (it-16 D7), the same promise as the "Before you accept" text.
 */
export function IncomingRequestCard({ request, isBusy, onDecline, onAccept }: IncomingRequestCardProps) {
  const name = request.counterpartName ?? 'Someone';
  return (
    <SectionCard title="Someone has asked you to be their companion">
      <AppText variant="bodyStrong">{name}</AppText>
      <AppText>
        If you accept, you&apos;ll get an alert in Medify and by text message if one of {name}&apos;s doses isn&apos;t
        confirmed in time,
        and you&apos;ll be able to see {name}&apos;s medicines, schedule and dose record. You can&apos;t change them.
      </AppText>
      <View style={styles.actions}>
        <Button variant="secondary" label="Decline" accessibilityLabel={`Decline ${name}'s request`} onPress={() => onDecline(request)} isDisabled={isBusy} />
        <Button label="Accept" accessibilityLabel={`Accept ${name}'s request`} onPress={() => onAccept(request)} isDisabled={isBusy} />
      </View>
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
});
