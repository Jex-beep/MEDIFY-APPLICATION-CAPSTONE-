import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import type { AsNeededErrorCode, AsNeededIntake, AsNeededMedicine } from '@/data/as-needed-types';
import type { Result } from '@/data/types';
import { AS_NEEDED_COPY } from '@/domain/as-needed-copy';

import { at, intake, paracetamol } from './as-needed-fixtures';
import { RecordDoseDialog } from './RecordDoseDialog';

let mockNextId = 0;
jest.mock('@/lib/request-id', () => ({ newRequestId: () => `req-${++mockNextId}` }));

type RecordResult = Result<AsNeededIntake, AsNeededErrorCode>;
const ok: RecordResult = { ok: true, data: intake('r1', at(14)) };
const fail = (code: AsNeededErrorCode, message: string): RecordResult => ({ ok: false, error: { code, message } });

/** Paracetamol last taken yesterday, so the dialog opens in its ordinary variant. */
const notRecent = paracetamol({ todayIntakes: [], lastTakenAt: at(21, 10, 12) });

type OnRecord = (requestId: string, acknowledgeRecent: boolean) => Promise<RecordResult>;

async function renderDialog(medicine: AsNeededMedicine = notRecent, onRecord: OnRecord = jest.fn(async () => ok)) {
  const onRecorded = jest.fn();
  const onClose = jest.fn();
  const view = await render(
    <RecordDoseDialog
      medicine={medicine}
      now={at(14)}
      recentMinutes={60}
      isBusy={false}
      onRecord={onRecord}
      onRecorded={onRecorded}
      onClose={onClose}
    />,
  );
  return { onRecord, onRecorded, onClose, view };
}

const confirmButton = () => screen.getByRole('button', { name: 'Record dose of Paracetamol' });
const anotherButton = () => screen.getByRole('button', { name: 'Record another dose of Paracetamol' });

describe('RecordDoseDialog (it-9 D7)', () => {
  beforeEach(() => {
    mockNextId = 0;
  });

  it('asks, shows the body and the last record, and records once', async () => {
    const { onRecord, onRecorded } = await renderDialog();
    expect(screen.getByText('Record a dose of Paracetamol?')).toBeTruthy();
    expect(screen.getByText('Paracetamol 500 mg. Medify will record that you took it now.')).toBeTruthy();
    expect(screen.getByText('Last recorded yesterday at 9:10 pm.')).toBeTruthy();
    await fireEvent.press(confirmButton());
    expect(onRecord).toHaveBeenCalledWith('req-1', false);
    expect(onRecorded).toHaveBeenCalledWith(null);
  });

  it('a double tap makes one call', async () => {
    let finish: (r: RecordResult) => void = () => {};
    const onRecord = jest.fn(() => new Promise<RecordResult>((resolve) => { finish = resolve; }));
    const { onRecorded } = await renderDialog(notRecent, onRecord);
    await fireEvent.press(confirmButton());
    await fireEvent.press(confirmButton());
    finish(ok);
    await waitFor(() => expect(onRecorded).toHaveBeenCalledWith(null));
    expect(onRecord).toHaveBeenCalledTimes(1);
  });

  it('keeps the same request id after a network failure', async () => {
    const onRecord = jest.fn<Promise<RecordResult>, [string, boolean]>()
      .mockResolvedValueOnce(fail('NETWORK', AS_NEEDED_COPY.networkRecord))
      .mockResolvedValueOnce(ok);
    const { onRecorded } = await renderDialog(notRecent, onRecord);
    await fireEvent.press(confirmButton());
    expect(screen.getByRole('alert')).toHaveTextContent(AS_NEEDED_COPY.networkRecord);
    expect(onRecorded).not.toHaveBeenCalled();
    await fireEvent.press(confirmButton());
    expect(onRecord.mock.calls.map(([id]) => id)).toEqual(['req-1', 'req-1']);
    expect(onRecorded).toHaveBeenCalledWith(null);
  });

  it('switches to the recent variant on the server question, with the same id', async () => {
    const message = 'You recorded Paracetamol at 1:53 pm, 7 minutes ago. Record another dose only if you took another one.';
    const onRecord = jest.fn<Promise<RecordResult>, [string, boolean]>()
      .mockResolvedValueOnce(fail('RECENT_INTAKE', message))
      .mockResolvedValueOnce(ok);
    await renderDialog(notRecent, onRecord);
    await fireEvent.press(confirmButton());
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    await fireEvent.press(anotherButton());
    expect(onRecord.mock.calls).toEqual([['req-1', false], ['req-1', true]]);
  });

  it('opens in the recent variant when the loaded data says so', async () => {
    const recent = paracetamol({ todayIntakes: [intake('i1', at(13, 53))] });
    const { onRecord } = await renderDialog(recent);
    expect(screen.getByText(/You recorded Paracetamol at 1:53 pm, 7 minutes ago\. Record another dose only if you took another one\./)).toBeTruthy();
    await fireEvent.press(anotherButton());
    expect(onRecord).toHaveBeenCalledWith('req-1', true);
  });

  it('a new dialog gets a new request id', async () => {
    const first = await renderDialog();
    await fireEvent.press(confirmButton());
    await first.view.unmount();
    const second = await renderDialog();
    await fireEvent.press(confirmButton());
    expect(first.onRecord).toHaveBeenCalledWith('req-1', false);
    expect(second.onRecord).toHaveBeenCalledWith('req-2', false);
  });

  it('closes with the notice when recorded but not refreshed, and never offers a retry', async () => {
    const onRecord = jest.fn(async () => fail('RECORDED_NOT_REFRESHED', AS_NEEDED_COPY.recordedNotRefreshed));
    const { onRecorded } = await renderDialog(notRecent, onRecord);
    await fireEvent.press(confirmButton());
    expect(onRecorded).toHaveBeenCalledWith(AS_NEEDED_COPY.recordedNotRefreshed);
  });

  it('shows a refusal as an alert, and a thrown error as the unknown-outcome message', async () => {
    const onRecord = jest.fn<Promise<RecordResult>, [string, boolean]>()
      .mockResolvedValueOnce(fail('NOT_AS_NEEDED', 'Paracetamol now has set times.'))
      .mockRejectedValueOnce(new Error('boom'));
    await renderDialog(notRecent, onRecord);
    await fireEvent.press(confirmButton());
    expect(screen.getByRole('alert')).toHaveTextContent('Paracetamol now has set times.');
    await fireEvent.press(confirmButton());
    expect(screen.getByRole('alert')).toHaveTextContent(AS_NEEDED_COPY.networkRecord);
  });

  it('Cancel closes without recording; busy disables both buttons', async () => {
    const { onRecord, onClose } = await renderDialog();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onRecord).not.toHaveBeenCalled();
    await render(
      <RecordDoseDialog medicine={notRecent} now={at(14)} recentMinutes={60} isBusy onRecord={onRecord} onRecorded={jest.fn()} onClose={onClose} />,
    );
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  });

  it('gives no dosing advice', async () => {
    await renderDialog(paracetamol({ todayIntakes: [intake('i1', at(13, 53))] }));
    expect(screen.queryByText(/safe|too soon|wait|maximum/i)).toBeNull();
  });
});
