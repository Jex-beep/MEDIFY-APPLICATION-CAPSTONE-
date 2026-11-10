import { fireEvent, render, screen } from '@testing-library/react-native';

import { RefillEntry } from './RefillEntry';
import { supplyItem } from './supply-test-items';

const saved = () => ({ ok: true as const, data: supplyItem({ remaining: 60, daysLeft: 30, state: 'ok' }) });

describe('RefillEntry (it-5 D10)', () => {
  it.each([
    ['', 'Enter how many you have now.'],
    ['abc', 'Enter a whole number, like 60.'],
  ])('%j shows the error and makes no call', async (typed, error) => {
    const recordCount = jest.fn();
    await render(<RefillEntry item={supplyItem()} recordCount={recordCount} onClose={jest.fn()} />);
    await fireEvent.changeText(screen.getByLabelText('How many Metformin you have now'), typed);
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText(error)).toBeTruthy();
    expect(recordCount).not.toHaveBeenCalled();
  });

  it('a double tap makes one call, then "Refill saved" says what you now have', async () => {
    let finish: (value: ReturnType<typeof saved>) => void = () => undefined;
    const recordCount = jest.fn(() => new Promise<ReturnType<typeof saved>>((resolve) => (finish = resolve)));
    const onClose = jest.fn();
    await render(<RefillEntry item={supplyItem()} recordCount={recordCount} onClose={onClose} />);
    await fireEvent.changeText(screen.getByLabelText('How many Metformin you have now'), '60');
    const button = screen.getByRole('button', { name: 'Save' });
    await fireEvent.press(button);
    await fireEvent.press(button);
    finish(saved());
    expect(await screen.findByText('Refill saved')).toBeTruthy();
    expect(screen.getByText('You now have 60 tablets of Metformin. About 30 days left.')).toBeTruthy();
    expect(recordCount).toHaveBeenCalledTimes(1);
    expect(recordCount).toHaveBeenCalledWith(supplyItem().medicationId, 60);
    await fireEvent.press(screen.getByRole('button', { name: 'Got it' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('the first count says "Supply saved"; a failure keeps the number and shows the message', async () => {
    const recordCount = jest
      .fn()
      .mockResolvedValueOnce({ ok: false, error: { code: 'NETWORK', message: 'We could not reach Medify, so this may not have been saved.' } })
      .mockResolvedValueOnce(saved());
    await render(<RefillEntry item={supplyItem({ state: 'notCounted', remaining: null })} recordCount={recordCount} onClose={jest.fn()} />);
    const field = screen.getByLabelText('How many Metformin you have now');
    await fireEvent.changeText(field, '60');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('We could not reach Medify, so this may not have been saved.')).toBeTruthy();
    expect(screen.getByDisplayValue('60')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Supply saved')).toBeTruthy();
  });
});
