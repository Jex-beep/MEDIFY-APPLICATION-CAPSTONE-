import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { RadioGroup, type RadioOption } from '@/components/ui/RadioGroup';

type ChoiceDialogProps<T extends string> = {
  title: string;
  options: readonly RadioOption<T>[];
  value: T;
  onClose: () => void;
  /** Called with the chosen value on Apply. Return false to keep the dialog open (e.g. an invalid range). */
  onApply: (value: T) => boolean | void;
  /** Extra content under the options for the selected value (e.g. two date steppers). */
  extra?: (selected: T) => ReactNode;
};

const MAX_SHARE = 0.6;

/** A picker as a dialog with radio options, then Apply or Cancel. Mount it to open it. */
export function ChoiceDialog<T extends string>({ title, options, value, onClose, onApply, extra }: ChoiceDialogProps<T>) {
  const [selected, setSelected] = useState<T>(value);
  const { height } = useWindowDimensions();
  const apply = () => {
    if (onApply(selected) !== false) onClose();
  };
  return (
    <Dialog
      isVisible
      onClose={onClose}
      title={title}
      actions={
        <>
          <Button label="Apply" onPress={apply} />
          <Button label="Cancel" variant="secondary" onPress={onClose} />
        </>
      }>
      <ScrollView style={[styles.scroll, { maxHeight: height * MAX_SHARE }]}>
        <RadioGroup label={title} options={options} value={selected} onChange={setSelected} />
        {extra?.(selected)}
      </ScrollView>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  scroll: { alignSelf: 'stretch' },
});
