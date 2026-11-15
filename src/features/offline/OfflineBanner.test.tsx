import { fireEvent, render, screen } from '@testing-library/react-native';

import { OFFLINE_COPY, savedAtLine, waitingLine } from '@/domain/offline-copy';

import { OfflineBanner } from './OfflineBanner';
import { fakeOfflineStatus, on, queued } from './offline-status-fixtures';
import type { OfflineStatus } from './use-offline-status';

let mockStatus: OfflineStatus;
jest.mock('./use-offline-status', () => ({ useOfflineStatus: () => mockStatus }));

describe('OfflineBanner (it-11 Step 8)', () => {
  it('offline: says so and when the shown list was saved, as a status', async () => {
    mockStatus = fakeOfflineStatus({ isOffline: true, savedAt: on(8, 2) });
    await render(<OfflineBanner />);
    expect(screen.getByText(OFFLINE_COPY.offlineTitle)).toBeTruthy();
    expect(screen.getByText(savedAtLine(on(8, 2)))).toBeTruthy();
    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    // Nothing waits: no "Try again".
    expect(screen.queryByRole('button', { name: OFFLINE_COPY.tryAgainLabel })).toBeNull();
  });

  it('with confirmations waiting: the count and "Try again", which sends them', async () => {
    mockStatus = fakeOfflineStatus({ waiting: [queued(), queued({ requestId: 'req-2' })] });
    await render(<OfflineBanner />);
    expect(screen.getByText(waitingLine(2))).toBeTruthy();
    expect(screen.queryByText(OFFLINE_COPY.offlineTitle)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: OFFLINE_COPY.tryAgainLabel }));
    expect(mockStatus.syncNow).toHaveBeenCalledTimes(1);
  });

  it('online with nothing waiting: nothing is shown', async () => {
    mockStatus = fakeOfflineStatus();
    await render(<OfflineBanner />);
    expect(screen.queryByText(OFFLINE_COPY.offlineTitle)).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('web and mock mode (unsupported): nothing, even if a state were set', async () => {
    mockStatus = fakeOfflineStatus({ isSupported: false, isOffline: true, waiting: [queued()] });
    await render(<OfflineBanner />);
    expect(screen.queryByText(OFFLINE_COPY.offlineTitle)).toBeNull();
    expect(screen.queryByText(waitingLine(1))).toBeNull();
  });
});
