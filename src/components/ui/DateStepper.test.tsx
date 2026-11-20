import { fireEvent, render, screen } from '@testing-library/react-native';

import { DateStepper } from './DateStepper';

const TODAY = new Date(2026, 10, 20);

describe('DateStepper (it-13 accessibility)', () => {
  it('each button names the field it changes, and the ends of the range are disabled', async () => {
    const onChange = jest.fn();
    await render(<DateStepper label="Start date" value="2026-11-20" onChange={onChange} today={TODAY} minDays={0} />);
    expect(screen.getByRole('button', { name: 'Start date: earlier day' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Start date: today' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Start date: later day' }));
    expect(onChange).toHaveBeenCalledWith('2026-11-21');
  });

  it('announces an error when it appears', async () => {
    await render(
      <DateStepper label="Start date" value="2026-11-20" onChange={jest.fn()} today={TODAY} error="Choose a later day." />,
    );
    expect(screen.getByText('Choose a later day.').props.accessibilityLiveRegion).toBe('polite');
  });
});
