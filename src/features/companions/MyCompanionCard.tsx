import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import type { Pairing } from '@/data/companion-types';
import { spacing } from '@/theme';

import { PairingStatusChip } from './PairingStatusChip';
import { SectionCard } from './SectionCard';

type MyCompanionCardProps = {
  pairing: Pairing | null;
  isBusy: boolean;
  onPause: (pairing: Pairing) => void;
  onResume: (pairing: Pairing) => void;
  onEnd: (pairing: Pairing) => void;
};

/** "Your companion" (163 / 181): who is told, and the controls to pause or end it (FR-24). */
export function MyCompanionCard({ pairing, isBusy, onPause, onResume, onEnd }: MyCompanionCardProps) {
  if (!pairing) {
    return (
      <SectionCard title="Your companion">
        <AppText>You don&apos;t have a companion yet, so no one is told when a dose isn&apos;t confirmed.</AppText>
      </SectionCard>
    );
  }
  const name = pairing.counterpartName ?? 'Your companion';
  const isPaused = pairing.status === 'paused';
  return (
    <SectionCard title="Your companion">
      <View style={styles.row}>
        <AppText variant="bodyStrong">{name}</AppText>
        <PairingStatusChip pairing={pairing} />
      </View>
      {!pairing.isCounterpartActive && (
        <AppText tone="alertStrong">
          {name}&apos;s account isn&apos;t active, so no one is told when you don&apos;t confirm a dose.
        </AppText>
      )}
      {pairing.isCounterpartActive && isPaused && (
        <AppText tone="lateStrong">{name} isn&apos;t told about doses while alerts are paused.</AppText>
      )}
      <View style={styles.actions}>
        {isPaused ? (
          <Button variant="secondary" label="Resume alerts" accessibilityLabel={`Resume alerts to ${name}`} onPress={() => onResume(pairing)} isBusy={isBusy} />
        ) : (
          <Button variant="secondary" label="Pause alerts" accessibilityLabel={`Pause alerts to ${name}`} onPress={() => onPause(pairing)} isDisabled={isBusy} />
        )}
        <Button variant="danger-outline" label="End" accessibilityLabel={`End ${name} as your companion`} onPress={() => onEnd(pairing)} isDisabled={isBusy} />
      </View>
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
});
