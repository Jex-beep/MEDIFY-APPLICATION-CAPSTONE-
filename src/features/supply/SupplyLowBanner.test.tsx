import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import type { SupplyItem } from '@/data/supply-types';

import { supplyItem } from './supply-test-items';
import { SupplyLowBanner } from './SupplyLowBanner';
import { countLow, SupplyContext } from './use-supply';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

function renderWith(items: SupplyItem[]) {
  return render(
    <SupplyContext.Provider value={{ status: 'ready', items, lowCount: countLow(items), errorMessage: null, reload: async () => true }}>
      <SupplyLowBanner />
    </SupplyContext.Provider>,
  );
}

describe('SupplyLowBanner (it-5 D7)', () => {
  it('one medicine running low, with a way to Supply', async () => {
    await renderWith([supplyItem(), supplyItem({ medicationId: 'b', name: 'Amlodipine', state: 'ok' })]);
    expect(screen.getByText('Metformin is running low')).toBeTruthy();
    expect(screen.getByText('About 2 days left. Time to arrange a refill.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Go to Supply' }));
    expect(router.push).toHaveBeenCalledWith('/supply');
  });

  it('several', async () => {
    await renderWith([supplyItem(), supplyItem({ medicationId: 'b', name: 'Amlodipine' })]);
    expect(screen.getByText('2 medicines are running low')).toBeTruthy();
    expect(screen.getByText('Metformin and Amlodipine. Time to arrange a refill.')).toBeTruthy();
  });

  it('run out', async () => {
    await renderWith([supplyItem({ name: 'Amoxicillin', state: 'out', remaining: 0, daysLeft: 0 })]);
    expect(screen.getByText('Amoxicillin has run out')).toBeTruthy();
    expect(screen.getByText('Time to arrange a refill.')).toBeTruthy();
  });

  it('nothing low → nothing shown', async () => {
    await renderWith([supplyItem({ state: 'ok' })]);
    expect(screen.queryByRole('button', { name: 'Go to Supply' })).toBeNull();
  });
});
