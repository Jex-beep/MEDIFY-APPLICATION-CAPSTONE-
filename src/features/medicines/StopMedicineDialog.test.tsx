import { fireEvent, render, screen } from '@testing-library/react-native';

import { StopMedicineDialog } from './StopMedicineDialog';

async function renderDialog(overrides: Partial<Parameters<typeof StopMedicineDialog>[0]> = {}) {
  const onConfirm = jest.fn();
  const onClose = jest.fn();
  await render(
    <StopMedicineDialog
      name="Amlodipine"
      isBusy={false}
      errorMessage={null}
      onConfirm={onConfirm}
      onClose={onClose}
      {...overrides}
    />,
  );
  return { onConfirm, onClose };
}

describe('StopMedicineDialog', () => {
  it('shows the title, consequences and the prescriber note', async () => {
    await renderDialog();
    expect(screen.getByText('Stop taking Amlodipine?')).toBeTruthy();
    expect(screen.getByText(/will no longer appear on your Today list/)).toBeTruthy();
    expect(
      screen.getByText('Only stop a medicine if the person who prescribed it told you to.'),
    ).toBeTruthy();
  });

  it('calls onConfirm once when "Stop taking this" is pressed', async () => {
    const { onConfirm, onClose } = await renderDialog();
    await fireEvent.press(screen.getByRole('button', { name: 'Stop taking Amlodipine' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('is disabled while busy', async () => {
    const { onConfirm } = await renderDialog({ isBusy: true });
    const stop = screen.getByRole('button', { name: 'Stop taking Amlodipine' });
    expect(stop).toBeDisabled();
    await fireEvent.press(stop);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('only closes on "Keep taking it", and shows errors', async () => {
    const { onConfirm, onClose } = await renderDialog({ errorMessage: 'Amlodipine is already stopped.' });
    await fireEvent.press(screen.getByRole('button', { name: 'Keep taking it' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByText('Amlodipine is already stopped.')).toBeTruthy();
  });
});
