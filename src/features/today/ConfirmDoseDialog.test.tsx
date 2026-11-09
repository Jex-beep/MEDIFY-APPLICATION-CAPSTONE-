import { fireEvent, render, screen } from '@testing-library/react-native';

import type { DoseView } from '@/data/types';

import { ConfirmDoseDialog } from './ConfirmDoseDialog';

const scheduledAt = new Date(2026, 8, 16, 7, 30);

const dose: DoseView = {
  id: 'glimepiride-am@2026-09-16',
  medication: {
    id: 'glimepiride',
    accountId: 'acc',
    name: 'Glimepiride',
    dosage: '2 mg',
    form: 'tablet',
    regimenType: 'daily',
    priority: 'high',
    mealRelation: 'beforeMeal',
    isAsNeeded: false,
    isActive: true,
  },
  schedule: { id: 'glimepiride-am', medicationId: 'glimepiride', timing: { kind: 'fixed', time: '07:30' } },
  scheduledAt,
  period: 'morning',
  mealRelation: 'beforeMeal',
  state: 'due',
  opensAt: new Date(2026, 8, 16, 6, 30),
  graceEndsAt: new Date(2026, 8, 16, 7, 45),
};

async function renderDialog(overrides: Partial<Parameters<typeof ConfirmDoseDialog>[0]> = {}) {
  const onConfirm = jest.fn();
  const onClose = jest.fn();
  await render(
    <ConfirmDoseDialog
      dose={dose}
      isLate={false}
      now={new Date(2026, 8, 16, 7, 20)}
      undoUntil={null}
      isBusy={false}
      errorMessage={null}
      onConfirm={onConfirm}
      onClose={onClose}
      {...overrides}
    />,
  );
  return { onConfirm, onClose };
}

// Times and dosages contain non-breaking spaces, which RNTL's text normalizer collapses to a
// plain space. Exact strings therefore use plain spaces and regexes use \s.
describe('ConfirmDoseDialog', () => {
  it('shows the title and the two-hour undo wording', async () => {
    await renderDialog();
    expect(screen.getByText('Glimepiride — 7:30 am')).toBeTruthy();
    expect(screen.getByText(/2\smg tablet, before a meal\. Confirming records/)).toBeTruthy();
    expect(screen.getByText(/Undo stays on the card for two hours/)).toBeTruthy();
  });

  it('calls onConfirm once when Confirm is pressed', async () => {
    const { onConfirm, onClose } = await renderDialog();
    await fireEvent.press(screen.getByRole('button', { name: 'Confirm Glimepiride taken' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('disables Confirm while busy', async () => {
    const { onConfirm } = await renderDialog({ isBusy: true });
    const confirm = screen.getByRole('button', { name: 'Confirm Glimepiride taken' });
    expect(confirm).toBeDisabled();
    await fireEvent.press(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('closes without confirming on "Not now"', async () => {
    const { onConfirm, onClose } = await renderDialog();
    await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('uses the late wording and shows errors', async () => {
    await renderDialog({
      isLate: true,
      errorMessage: 'This dose was already logged at 8:03 pm. You do not need to take it again.',
    });
    expect(screen.getByText(/records the dose as taken late, at 7:20\sam/)).toBeTruthy();
    expect(screen.getByText(/already logged at 8:03 pm/)).toBeTruthy();
  });

  it('says nothing about a companion when none will hear (it-4 D12)', async () => {
    await renderDialog({ isLate: true });
    expect(screen.queryByText(/Your companion will be told/)).toBeNull();
  });

  it('mentions the companion only when one will hear about it (it-4 D12)', async () => {
    await renderDialog({ isLate: true, dose: { ...dose, state: 'notConfirmed', companionWillHearLate: true } });
    expect(screen.getByText(/Your companion will be told it has now been taken\./)).toBeTruthy();
  });

  it('says until when undo is shorter than two hours', async () => {
    await renderDialog({ undoUntil: new Date(2026, 8, 16, 8, 15) });
    expect(screen.getByText(/Undo stays on the card until 8:15\sam/)).toBeTruthy();
  });
});
