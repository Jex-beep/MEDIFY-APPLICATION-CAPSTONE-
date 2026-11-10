import { fireEvent, render, screen } from '@testing-library/react-native';

import { SupplyCard } from './SupplyCard';
import { supplyItem } from './supply-test-items';

function renderCard(overrides: Parameters<typeof supplyItem>[0] = {}, isWide = false) {
  return render(
    <SupplyCard item={supplyItem(overrides)} isWide={isWide} recordCount={jest.fn()} setThreshold={jest.fn()} />,
  );
}

describe('SupplyCard (it-5 D10)', () => {
  it('low: "4 left", days left, the refill line, and a labelled picker', async () => {
    await renderCard();
    expect(screen.getByText('4 left')).toBeTruthy();
    expect(screen.getByText('About 2 days left')).toBeTruthy();
    expect(screen.getByText('Time to arrange a refill.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'I collected a refill of Metformin' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Warn me for Metformin: 3 days before it runs out' })).toBeTruthy();
  });

  it('not counted: "Enter how many you have", no chip and no Warn me', async () => {
    await renderCard({ state: 'notCounted', remaining: null, daysLeft: null, name: 'Amoxicillin' });
    expect(screen.getByText('Enter how many you have')).toBeTruthy();
    expect(screen.getByText(/Not counted yet/)).toBeTruthy();
    expect(screen.queryByText('Warn me')).toBeNull();
    expect(screen.queryByText(/left$/)).toBeNull();
  });

  it('as needed: count, the as-needed line, and no picker', async () => {
    await renderCard({ state: 'asNeeded', isAsNeeded: true, remaining: 20, daysLeft: null, dosesPerDay: null, name: 'Paracetamol' });
    expect(screen.getByText('20 left')).toBeTruthy();
    expect(screen.getByText(/You take this when needed/)).toBeTruthy();
    expect(screen.queryByText('Warn me')).toBeNull();
  });

  it('out and ok wording; the refill button opens the entry', async () => {
    const out = await renderCard({ state: 'out', remaining: 0, daysLeft: 0 }, true);
    expect(screen.getByText('None left')).toBeTruthy();
    expect(screen.getByText('You have none left. Time to arrange a refill.')).toBeTruthy();
    await out.unmount();
    await renderCard({ state: 'ok', remaining: 42, daysLeft: 42, name: 'Amlodipine', thresholdDays: 5 });
    expect(screen.getByText('About 6 weeks left')).toBeTruthy();
    expect(screen.getByText('5 days before it runs out')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'I collected a refill of Amlodipine' }));
    expect(screen.getByText('How many do you have now?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('How many do you have now?')).toBeNull();
  });
});
