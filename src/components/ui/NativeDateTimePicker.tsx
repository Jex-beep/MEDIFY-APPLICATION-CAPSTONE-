import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { Platform, StyleSheet, View } from 'react-native';

import { palette, spacing } from '@/theme';

import { Button } from './Button';

type NativeDateTimePickerProps = {
  mode: 'date' | 'time';
  value: Date;
  minimumDate?: Date;
  maximumDate?: Date;
  /** A day or time was chosen (local time). */
  onPick: (date: Date) => void;
  /** Closed: chosen on Android, cancelled, or "Done" on iOS. Unmount the picker then. */
  onClose: () => void;
};

const IS_ANDROID = Platform.OS === 'android';

/**
 * The installed `@expo/ui` picker (it-19 D6, D7): a Material 3 dialog on Android (12-hour
 * clock with AM/PM), shown inline with a "Done" button on iOS, where it has no dialog.
 */
export function NativeDateTimePicker({ mode, value, minimumDate, maximumDate, onPick, onClose }: NativeDateTimePickerProps) {
  const picker = (
    <DateTimePicker
      value={value}
      mode={mode}
      presentation="dialog"
      is24Hour={false}
      minimumDate={minimumDate}
      maximumDate={maximumDate}
      accentColor={palette.light.primary}
      onValueChange={(_event, date) => {
        onPick(date);
        if (IS_ANDROID) onClose();
      }}
      onDismiss={onClose}
    />
  );
  if (IS_ANDROID) return picker;
  return (
    <View style={styles.inline}>
      {picker}
      <Button variant="secondary" label="Done" onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  inline: { gap: spacing.sm, alignItems: 'flex-start' },
});
