// Test-only stand-in for `@expo/ui/community/datetime-picker`:
// jest.mock('@expo/ui/community/datetime-picker', () => jest.requireActual('@/components/ui/test-date-picker').pickerMock());
import { Pressable, Text } from 'react-native';

export type MockPickerProps = {
  value: Date;
  mode: 'date' | 'time';
  is24Hour?: boolean;
  minimumDate?: Date;
  maximumDate?: Date;
  onValueChange: (event: unknown, date: Date) => void;
  onDismiss: () => void;
};

/** Every render of the picker, newest last. */
export const pickerCalls: MockPickerProps[] = [];
let pickFor: (props: MockPickerProps) => Date = (props) => props.value;

/** What "Pick" chooses next. */
export function setPick(make: (props: MockPickerProps) => Date) {
  pickFor = make;
}

export function lastPicker(): MockPickerProps {
  return pickerCalls[pickerCalls.length - 1];
}

function MockPicker(props: MockPickerProps) {
  pickerCalls.push(props);
  return (
    <>
      <Pressable accessibilityRole="button" onPress={() => props.onValueChange({}, pickFor(props))}>
        <Text>Pick</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={props.onDismiss}>
        <Text>Cancel picker</Text>
      </Pressable>
    </>
  );
}

export function pickerMock() {
  return { __esModule: true, default: MockPicker, DateTimePicker: MockPicker };
}
