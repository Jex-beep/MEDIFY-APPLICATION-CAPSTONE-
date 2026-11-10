import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import type { SupplyItem } from '@/data/supply-types';
import { refillSavedText } from '@/domain/supply-copy';
import { spacing } from '@/theme';

import { RefillSavedDialog } from './RefillSavedDialog';
import { useRefillEntry, type RecordCountCall } from './use-refill-entry';

type RefillEntryProps = {
  item: SupplyItem;
  recordCount: RecordCountCall;
  /** Cancel, or "Got it" after a save. */
  onClose: () => void;
};

/**
 * "How many do you have now?" inline in the card (156 / 179). The absolute count, no date:
 * the date is now (D10). Any failure keeps the entry open with the number.
 */
export function RefillEntry({ item, recordCount, onClose }: RefillEntryProps) {
  const [saved, setSaved] = useState<{ title: string; body: string } | null>(null);
  const entry = useRefillEntry(item, recordCount, (fresh, isFirstCount) =>
    setSaved(refillSavedText(fresh, isFirstCount)),
  );
  return (
    <View style={styles.entry}>
      <TextField
        label="How many do you have now?"
        hint="Count what you have in hand, including any left over."
        accessibilityLabel={`How many ${item.name} you have now`}
        value={entry.value}
        onChangeText={entry.change}
        error={entry.error}
        keyboardType="number-pad"
        inputMode="numeric"
        returnKeyType="done"
        onSubmitEditing={() => void entry.save()}
      />
      <View style={styles.actions}>
        <Button label="Save" onPress={() => void entry.save()} isBusy={entry.isBusy} />
        <Button label="Cancel" variant="ghost" onPress={onClose} isDisabled={entry.isBusy} />
      </View>
      {saved && <RefillSavedDialog title={saved.title} body={saved.body} onClose={onClose} />}
    </View>
  );
}

const styles = StyleSheet.create({
  entry: { gap: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
});
