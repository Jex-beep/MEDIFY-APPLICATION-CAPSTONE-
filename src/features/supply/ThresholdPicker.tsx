import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { PressableScale } from '@/components/ui/PressableScale';
import { RadioGroup } from '@/components/ui/RadioGroup';
import type { SupplyErrorCode, SupplyItem } from '@/data/supply-types';
import type { Result } from '@/data/types';
import { THRESHOLD_OPTIONS, thresholdLabel, thresholdOptionLabel } from '@/domain/supply-copy';
import { palette, radii, spacing, touch } from '@/theme';

export type SetThresholdCall = (medicationId: string, days: number) => Promise<Result<SupplyItem, SupplyErrorCode>>;

type ThresholdPickerProps = {
  item: SupplyItem;
  setThreshold: SetThresholdCall;
  /** Saved, but the card could not refresh: the dialog closes and the card says so. */
  onSavedNotRefreshed: (message: string) => void;
};

/** The standard options, plus a stored value outside them (e.g. set elsewhere), in order. */
export function thresholdOptions(current: number): { value: string; label: string }[] {
  const days = (THRESHOLD_OPTIONS as readonly number[]).includes(current)
    ? [...THRESHOLD_OPTIONS]
    : [...THRESHOLD_OPTIONS, current].sort((a, b) => a - b);
  return days.map((d) => ({ value: String(d), label: thresholdOptionLabel(d) }));
}
const UNEXPECTED = 'Something went wrong and this was not saved. Please try again.';

/** "3 days before it runs out ▾" opening a "Warn me" dialog (179; D1 per-medicine threshold). */
export function ThresholdPicker({ item, setThreshold, onSavedNotRefreshed }: ThresholdPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [choice, setChoice] = useState(String(item.thresholdDays));
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isSaving = useRef(false);
  const current = thresholdLabel(item.thresholdDays);

  const open = () => {
    setChoice(String(item.thresholdDays));
    setError(null);
    setIsOpen(true);
  };
  const close = () => {
    if (!isSaving.current) setIsOpen(false);
  };
  const save = async () => {
    if (isSaving.current) return;
    isSaving.current = true;
    setIsBusy(true);
    try {
      const result = await setThreshold(item.medicationId, Number(choice));
      if (result.ok) setIsOpen(false);
      else if (result.error.code === 'SAVED_NOT_REFRESHED') {
        setIsOpen(false);
        onSavedNotRefreshed(result.error.message);
      } else setError(result.error.message);
    } catch {
      setError(UNEXPECTED);
    } finally {
      isSaving.current = false;
      setIsBusy(false);
    }
  };

  return (
    <>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`Warn me for ${item.name}: ${current}`}
        onPress={open}
        style={styles.select}
        pressedStyle={styles.pressed}>
        <AppText style={styles.value}>{current}</AppText>
        <AppIcon
          name={{ ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }}
          size={20}
          tintColor={palette.light.textMuted}
          fallback={<AppText tone="textMuted">▾</AppText>}
        />
      </PressableScale>
      <Dialog
        isVisible={isOpen}
        onClose={close}
        title="Warn me"
        actions={
          <>
            <Button label="Cancel" variant="secondary" onPress={close} isDisabled={isBusy} />
            <Button label="Save" onPress={() => void save()} isBusy={isBusy} />
          </>
        }>
        <View style={styles.body}>
          <RadioGroup
            label={`When should Medify warn you about ${item.name}?`}
            options={thresholdOptions(item.thresholdDays)}
            value={choice}
            onChange={setChoice}
            error={error}
          />
        </View>
      </Dialog>
    </>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  select: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    minHeight: touch.min,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: c.controlBorder,
    backgroundColor: c.surface,
  },
  pressed: { backgroundColor: c.surfaceMuted },
  value: { flexShrink: 1 },
  body: { alignSelf: 'stretch' },
});
