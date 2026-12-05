import { fireEvent, render, screen } from '@testing-library/react-native';

import { lastPicker, pickerCalls, setPick } from './test-date-picker';
import { TimeField } from './TimeField';

jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('@expo/ui/community/datetime-picker', () => jest.requireActual('./test-date-picker').pickerMock());

describe('TimeField (it-19 F6)', () => {
  beforeEach(() => {
    pickerCalls.length = 0;
    setPick(({ value }) => {
      const pick = new Date(value);
      pick.setHours(15, 58);
      return pick;
    });
  });

  it('is a button named by its label and time, that opens a 12-hour clock at that time', async () => {
    await render(<TimeField label="Time" value="8:00 pm" onChangeText={jest.fn()} />);
    const field = screen.getByRole('button', { name: 'Time: 8:00 pm' });
    expect(field.props.accessibilityHint).toBe('Opens a clock to choose the time');
    expect(screen.queryByText('Pick')).toBeNull();
    await fireEvent.press(field);
    expect(lastPicker().mode).toBe('time');
    expect(lastPicker().is24Hour).toBe(false);
    expect(lastPicker().value.getHours()).toBe(20);
    expect(lastPicker().value.getMinutes()).toBe(0);
  });

  it('a pick writes the time with pm', async () => {
    const onChangeText = jest.fn();
    await render(<TimeField label="Time" value="8:00 am" onChangeText={onChangeText} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Time: 8:00 am' }));
    await fireEvent.press(screen.getByText('Pick'));
    expect(onChangeText).toHaveBeenCalledWith('3:58 pm');
  });

  it('cancelling changes nothing and closes the clock', async () => {
    const onChangeText = jest.fn();
    await render(<TimeField label="Time" value="8:00 am" onChangeText={onChangeText} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Time: 8:00 am' }));
    await fireEvent.press(screen.getByText('Cancel picker'));
    expect(onChangeText).not.toHaveBeenCalled();
    expect(screen.queryByText('Pick')).toBeNull();
  });

  it('opens at 8:00 am when there is no time yet, and names an error', async () => {
    await render(<TimeField label="First dose" value="" onChangeText={jest.fn()} error="Choose a time." />);
    await fireEvent.press(screen.getByRole('button', { name: 'First dose: Choose a time. Choose a time.' }));
    expect(lastPicker().value.getHours()).toBe(8);
  });
});
