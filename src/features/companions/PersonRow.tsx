import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import type { Pairing } from '@/data/companion-types';
import { spacing } from '@/theme';

import { PairingStatusChip } from './PairingStatusChip';
import { SectionCard } from './SectionCard';

type PersonRowProps = {
  pairing: Pairing;
  isBusy: boolean;
  onView: (pairing: Pairing) => void;
  onEnd: (pairing: Pairing) => void;
};

/** Someone the user looks out for (163 bottom / 182 left), with the truthful alert status (D10). */
export function PersonRow({ pairing, isBusy, onView, onEnd }: PersonRowProps) {
  const name = pairing.counterpartName ?? 'This person';
  const canView = pairing.status === 'active' && pairing.isCounterpartActive;
  return (
    <SectionCard title={name}>
      <PairingStatusChip pairing={pairing} />
      {!pairing.isCounterpartActive && (
        <AppText tone="alertStrong">{name}&apos;s account isn&apos;t active, so you won&apos;t get alerts for {name}&apos;s doses.</AppText>
      )}
      {pairing.isCounterpartActive && pairing.status === 'paused' && (
        <AppText tone="lateStrong">{name} has paused alerts. You won&apos;t be told about {name}&apos;s doses for now.</AppText>
      )}
      <View style={styles.actions}>
        {canView && (
          <Button label="View medicines" accessibilityLabel={`View ${name}'s medicines`} onPress={() => onView(pairing)} />
        )}
        <Button
          variant="danger-outline"
          label="End"
          accessibilityLabel={`Stop looking out for ${name}`}
          onPress={() => onEnd(pairing)}
          isDisabled={isBusy}
        />
      </View>
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
});
