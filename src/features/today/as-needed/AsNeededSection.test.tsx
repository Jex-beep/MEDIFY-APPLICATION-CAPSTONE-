import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { AS_NEEDED_COPY } from '@/domain/as-needed-copy';
import { OFFLINE_COPY } from '@/domain/offline-copy';
import type { TodayFilter } from '@/domain/today';
import { fakeOfflineStatus } from '@/features/offline/offline-status-fixtures';
import type { OfflineStatus } from '@/features/offline/use-offline-status';

import { asNeededDay, at, fakeAsNeeded, paracetamol } from './as-needed-fixtures';
import { AsNeededSection } from './AsNeededSection';
import type { UseAsNeededResult } from './use-as-needed';

let mockOffline: OfflineStatus = fakeOfflineStatus({ isSupported: false });
jest.mock('@/features/offline/use-offline-status', () => ({ useOfflineStatus: () => mockOffline }));

beforeEach(() => {
  mockOffline = fakeOfflineStatus({ isSupported: false });
});

async function renderSection(asNeeded: UseAsNeededResult = fakeAsNeeded(), filter: TodayFilter = 'toTake') {
  await render(<AsNeededSection asNeeded={asNeeded} filter={filter} isWide={false} />);
  return asNeeded;
}

describe('AsNeededSection (it-9 D7)', () => {
  it('shows the heading, the line about companions, and one card per medicine', async () => {
    await renderSection();
    expect(screen.getByRole('heading', { name: 'As needed' })).toBeTruthy();
    expect(screen.getByText(AS_NEEDED_COPY.intro)).toBeTruthy();
    expect(screen.getByText('Paracetamol')).toBeTruthy();
  });

  it('shows on "Taken" and not on "Not confirmed"', async () => {
    await renderSection(fakeAsNeeded(), 'taken');
    expect(screen.getByText('Paracetamol')).toBeTruthy();
    await renderSection(fakeAsNeeded(), 'notConfirmed');
    expect(screen.queryByText('Paracetamol')).toBeNull();
  });

  it('is absent with no as-needed medicine, and while the first load runs', async () => {
    await renderSection(fakeAsNeeded({ day: asNeededDay([]) }));
    expect(screen.queryByText('As needed')).toBeNull();
    await renderSection(fakeAsNeeded({ status: 'loading', day: null }));
    expect(screen.queryByText('As needed')).toBeNull();
  });

  it('a failed first load says so, with Try again', async () => {
    const asNeeded = await renderSection(
      fakeAsNeeded({ status: 'error', day: null, errorMessage: AS_NEEDED_COPY.loadFailed }),
    );
    expect(screen.getByRole('alert')).toHaveTextContent(AS_NEEDED_COPY.loadFailed);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(asNeeded.retry).toHaveBeenCalledTimes(1);
  });

  it('a failed refresh keeps the cards and says they may be out of date', async () => {
    await renderSection(fakeAsNeeded({ status: 'error', errorMessage: AS_NEEDED_COPY.refreshFailed }));
    expect(screen.getByText(AS_NEEDED_COPY.refreshFailed)).toBeTruthy();
    expect(screen.getByText('Paracetamol')).toBeTruthy();
  });

  it('records through the dialog and closes it', async () => {
    const asNeeded = await renderSection(
      fakeAsNeeded({ day: asNeededDay([paracetamol({ todayIntakes: [], lastTakenAt: null })]) }),
    );
    await fireEvent.press(screen.getByRole('button', { name: /^Record a dose of Paracetamol/ }));
    expect(screen.getByText('Record a dose of Paracetamol?')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Record dose of Paracetamol' }));
    expect(asNeeded.record).toHaveBeenCalledWith('para', expect.any(String), false);
    await waitFor(() => expect(screen.queryByText('Record a dose of Paracetamol?')).toBeNull());
  });

  it('opening the record dialog calls onOpenDialog once (Today stops listening, it-12)', async () => {
    const onOpenDialog = jest.fn();
    await render(
      <AsNeededSection
        asNeeded={fakeAsNeeded({ day: asNeededDay([paracetamol({ todayIntakes: [], lastTakenAt: null })]) })}
        filter="toTake"
        isWide={false}
        onOpenDialog={onOpenDialog}
      />,
    );
    expect(onOpenDialog).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: /^Record a dose of Paracetamol/ }));
    expect(screen.getByText('Record a dose of Paracetamol?')).toBeTruthy();
    expect(onOpenDialog).toHaveBeenCalledTimes(1);
  });

  it('opens the record dialog without onOpenDialog', async () => {
    await renderSection(fakeAsNeeded({ day: asNeededDay([paracetamol({ todayIntakes: [], lastTakenAt: null })]) }));
    await fireEvent.press(screen.getByRole('button', { name: /^Record a dose of Paracetamol/ }));
    expect(screen.getByText('Record a dose of Paracetamol?')).toBeTruthy();
  });

  it('shows "recorded, not refreshed" as a notice after the dialog closes', async () => {
    const record = jest.fn(async () => ({
      ok: false as const,
      error: { code: 'RECORDED_NOT_REFRESHED' as const, message: AS_NEEDED_COPY.recordedNotRefreshed },
    }));
    await renderSection(fakeAsNeeded({ record, day: asNeededDay([paracetamol({ todayIntakes: [], lastTakenAt: null })]) }));
    await fireEvent.press(screen.getByRole('button', { name: /^Record a dose of Paracetamol/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Record dose of Paracetamol' }));
    expect(await screen.findByText(AS_NEEDED_COPY.recordedNotRefreshed)).toBeTruthy();
    expect(screen.queryByText('Record a dose of Paracetamol?')).toBeNull();
  });

  it('Undo withdraws the newest intake once, and shows a refusal', async () => {
    let finish: (value: { ok: false; error: { code: 'UNDO_EXPIRED'; message: string } }) => void = () => {};
    const withdraw = jest.fn(() => new Promise<Awaited<ReturnType<UseAsNeededResult['withdraw']>>>((resolve) => { finish = resolve; }));
    await renderSection(fakeAsNeeded({ withdraw, now: at(8) }));
    const undo = screen.getByRole('button', { name: 'Undo Paracetamol, recorded at 7:40 am' });
    await fireEvent.press(undo);
    await fireEvent.press(undo);
    finish({ ok: false, error: { code: 'UNDO_EXPIRED', message: AS_NEEDED_COPY.undoExpired } });
    expect(await screen.findByText(AS_NEEDED_COPY.undoExpired)).toBeTruthy();
    expect(withdraw).toHaveBeenCalledTimes(1);
    expect(withdraw).toHaveBeenCalledWith('i1');
  });
});

describe('AsNeededSection offline on the phone (it-11 Step 12)', () => {
  it('a network failure while offline: says recording needs a connection, not the error', async () => {
    mockOffline = fakeOfflineStatus({ isOffline: true });
    await renderSection(
      fakeAsNeeded({ status: 'error', day: null, errorMessage: AS_NEEDED_COPY.loadFailed, isNetworkError: true }),
    );
    expect(screen.getByText(OFFLINE_COPY.asNeededOffline)).toBeTruthy();
    expect(screen.queryByText(AS_NEEDED_COPY.loadFailed)).toBeNull();
  });

  it('a failed refresh while offline keeps the cards with the same note', async () => {
    mockOffline = fakeOfflineStatus({ isOffline: true });
    await renderSection(
      fakeAsNeeded({ status: 'error', errorMessage: AS_NEEDED_COPY.refreshFailed, isNetworkError: true }),
    );
    expect(screen.getByText(OFFLINE_COPY.asNeededOffline)).toBeTruthy();
    expect(screen.queryByText(AS_NEEDED_COPY.refreshFailed)).toBeNull();
    expect(screen.getByText('Paracetamol')).toBeTruthy();
  });

  it('another error while offline, or a network error while online: the usual error', async () => {
    mockOffline = fakeOfflineStatus({ isOffline: true });
    await renderSection(fakeAsNeeded({ status: 'error', day: null, errorMessage: AS_NEEDED_COPY.loadFailed }));
    expect(screen.getByRole('alert')).toHaveTextContent(AS_NEEDED_COPY.loadFailed);
    mockOffline = fakeOfflineStatus();
    await renderSection(
      fakeAsNeeded({ status: 'error', day: null, errorMessage: AS_NEEDED_COPY.loadFailed, isNetworkError: true }),
    );
    expect(screen.queryByText(OFFLINE_COPY.asNeededOffline)).toBeNull();
  });
});
