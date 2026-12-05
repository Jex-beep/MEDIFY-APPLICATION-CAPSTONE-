import { fireEvent, render, screen } from '@testing-library/react-native';

import { TimeField } from './TimeField.web';

jest.mock('expo-symbols', () => ({ SymbolView: () => null }));

describe('TimeField on the web (it-19 D6)', () => {
  it('shows the hour, minute and AM/PM of the value', async () => {
    await render(<TimeField label="Time" value="3:58 pm" onChangeText={jest.fn()} />);
    expect(screen.getByLabelText('Time, hour').props.value).toBe('3');
    expect(screen.getByLabelText('Time, minute').props.value).toBe('58');
    expect(screen.getByRole('tab', { name: 'PM' }).props.accessibilityState).toMatchObject({ selected: true });
  });

  it('AM/PM always has a value: switching it writes the tidy time', async () => {
    const onChangeText = jest.fn();
    await render(<TimeField label="Time" value="8:00 am" onChangeText={onChangeText} />);
    await fireEvent.press(screen.getByRole('tab', { name: 'PM' }));
    expect(onChangeText).toHaveBeenLastCalledWith('8:00 pm');
  });

  it('passes an impossible time through as typed, so the form can explain it', async () => {
    const onChangeText = jest.fn();
    await render(<TimeField label="Time" value="8:00 am" onChangeText={onChangeText} />);
    await fireEvent.changeText(screen.getByLabelText('Time, hour'), '13');
    expect(onChangeText).toHaveBeenLastCalledWith('13:00 am');
    await fireEvent.changeText(screen.getByLabelText('Time, minute'), '5');
    expect(onChangeText).toHaveBeenLastCalledWith('13:5 am');
  });

  it('a one-digit minute is padded', async () => {
    const onChangeText = jest.fn();
    await render(<TimeField label="Time" value="8:00 am" onChangeText={onChangeText} />);
    await fireEvent.changeText(screen.getByLabelText('Time, minute'), '5');
    expect(onChangeText).toHaveBeenLastCalledWith('8:05 am');
  });
});
