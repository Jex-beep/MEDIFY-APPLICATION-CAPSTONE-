import { fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { toDayKey } from '@/lib/dates';

import { DateField } from './DateField';
import { lastPicker, pickerCalls, setPick } from './test-date-picker';

jest.mock('expo-symbols', () => ({ SymbolView: () => null }));
jest.mock('@expo/ui/community/datetime-picker', () => jest.requireActual('./test-date-picker').pickerMock());

const TODAY = new Date(2026, 10, 20);

describe('DateField (it-19 F7)', () => {
  beforeEach(() => {
    pickerCalls.length = 0;
    setPick(() => new Date(2026, 10, 25));
  });

  it('is a button named by its label and the long date, that opens a calendar on that day', async () => {
    await render(<DateField label="Start date" value="2026-11-20" onChange={jest.fn()} today={TODAY} />);
    const field = screen.getByRole('button', { name: 'Start date: Friday, 20 November 2026' });
    expect(field.props.accessibilityHint).toBe('Opens a calendar to choose the day');
    await fireEvent.press(field);
    expect(lastPicker().mode).toBe('date');
    expect(toDayKey(lastPicker().value)).toBe('2026-11-20');
  });

  it('limits the calendar to the allowed days', async () => {
    await render(
      <DateField label="From" value="2026-11-20" onChange={jest.fn()} today={TODAY} minDays={-366} maxDays={0} />,
    );
    await fireEvent.press(screen.getByRole('button', { name: /^From:/ }));
    expect(toDayKey(lastPicker().minimumDate!)).toBe('2025-11-19');
    expect(toDayKey(lastPicker().maximumDate!)).toBe('2026-11-20');
  });

  it('passes minValue as the earliest day, so "To" cannot be before "From"', async () => {
    await render(
      <DateField label="To" value="2026-11-18" onChange={jest.fn()} today={TODAY} minDays={-366} maxDays={0}
        minValue="2026-11-10" />,
    );
    await fireEvent.press(screen.getByRole('button', { name: /^To:/ }));
    expect(toDayKey(lastPicker().minimumDate!)).toBe('2026-11-10');
  });

  it('a pick writes the day and announces it; cancelling changes nothing', async () => {
    const onChange = jest.fn();
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await render(<DateField label="Start date" value="2026-11-20" onChange={onChange} today={TODAY} />);
    await fireEvent.press(screen.getByRole('button', { name: /^Start date:/ }));
    await fireEvent.press(screen.getByText('Cancel picker'));
    expect(onChange).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: /^Start date:/ }));
    await fireEvent.press(screen.getByText('Pick'));
    expect(onChange).toHaveBeenCalledWith('2026-11-25');
    expect(announce).toHaveBeenCalledWith('Start date: Wednesday, 25 November 2026');
  });

  it('names and announces an error', async () => {
    await render(
      <DateField label="Start date" value="2026-11-20" onChange={jest.fn()} today={TODAY} error="Choose a later day." />,
    );
    expect(screen.getByRole('button', { name: 'Start date: Friday, 20 November 2026. Choose a later day.' })).toBeTruthy();
    let node = screen.getByText('Choose a later day.').parent;
    while (node && !node.props.accessibilityLiveRegion) node = node.parent;
    expect(node?.props.accessibilityLiveRegion).toBe('polite');
  });
});
