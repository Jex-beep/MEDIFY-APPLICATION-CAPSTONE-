import { fireEvent, render, screen } from '@testing-library/react-native';

import type { AsNeededMedicine } from '@/data/as-needed-types';

import { at, intake, paracetamol } from './as-needed-fixtures';
import { AsNeededCard } from './AsNeededCard';

async function renderCard(medicine: AsNeededMedicine, now = at(8), pendingId: string | null = null) {
  const onRecord = jest.fn();
  const onUndo = jest.fn();
  await render(
    <AsNeededCard medicine={medicine} now={now} pendingId={pendingId} onRecord={onRecord} onUndo={onUndo} />,
  );
  return { onRecord, onUndo };
}

// Times contain non-breaking spaces, which RNTL normalises to plain spaces.
describe('AsNeededCard (175, it-9 D7)', () => {
  it('shows the name, "As needed", the strength and the record button with its hint', async () => {
    const { onRecord } = await renderCard(paracetamol());
    expect(screen.getByText('Paracetamol')).toBeTruthy();
    expect(screen.getByText('As needed')).toBeTruthy();
    expect(screen.getByText('500 mg tablet')).toBeTruthy();
    expect(screen.getByText('You can record another whenever you need one.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Record a dose of Paracetamol 500 mg tablet' }));
    expect(onRecord).toHaveBeenCalledWith(expect.objectContaining({ medicationId: 'para' }));
  });

  it('says "Last recorded today" and offers Undo inside the window', async () => {
    const { onUndo } = await renderCard(paracetamol(), at(8));
    expect(screen.getByText('Last recorded today at 7:40 am.')).toBeTruthy();
    expect(screen.getByText('Available until 9:40 am.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Undo Paracetamol, recorded at 7:40 am' }));
    expect(onUndo).toHaveBeenCalledWith(expect.objectContaining({ id: 'i1' }));
  });

  it('hides Undo once the window has passed', async () => {
    await renderCard(paracetamol(), at(9, 40));
    expect(screen.queryByRole('button', { name: /Undo/ })).toBeNull();
    expect(screen.getByText('Last recorded today at 7:40 am.')).toBeTruthy();
  });

  it('shows the yesterday, dated and empty forms', async () => {
    await renderCard(paracetamol({ todayIntakes: [], lastTakenAt: at(21, 10, 12) }));
    expect(screen.getByText('Last recorded yesterday at 9:10 pm.')).toBeTruthy();
    await renderCard(paracetamol({ todayIntakes: [], lastTakenAt: at(21, 10, 11) }));
    expect(screen.getByText('Last recorded on 11 Nov at 9:10 pm.')).toBeTruthy();
    await renderCard(paracetamol({ todayIntakes: [], lastTakenAt: null }));
    expect(screen.getByText('Nothing recorded yet.')).toBeTruthy();
  });

  it('counts two or more today and shows the meal chip', async () => {
    await renderCard(
      paracetamol({ mealRelation: 'afterMeal', todayIntakes: [intake('i2', at(13)), intake('i1', at(7, 40))] }),
      at(14),
    );
    expect(screen.getByText('Recorded 2 times today.')).toBeTruthy();
    expect(screen.getByText('After a meal')).toBeTruthy();
    expect(screen.getByText('Available until 3:00 pm.')).toBeTruthy();
  });

  it('marks the record button busy while this medicine is pending', async () => {
    await renderCard(paracetamol(), at(8), 'para');
    expect(screen.getByRole('button', { name: /Record a dose of Paracetamol/ })).toBeDisabled();
  });
});
