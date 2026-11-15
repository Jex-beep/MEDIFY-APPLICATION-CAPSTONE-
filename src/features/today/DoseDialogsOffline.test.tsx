import { render, screen } from '@testing-library/react-native';

import { OFFLINE_COPY } from '@/domain/offline-copy';
import { at, dose } from '@/domain/reminder-test-helpers';
import { fakeOfflineStatus } from '@/features/offline/offline-status-fixtures';
import type { OfflineStatus } from '@/features/offline/use-offline-status';

import { ConfirmDoseDialog } from './ConfirmDoseDialog';
import { SkipDoseDialog } from './SkipDoseDialog';

let mockStatus: OfflineStatus;
jest.mock('@/features/offline/use-offline-status', () => ({ useOfflineStatus: () => mockStatus }));

const due = dose({ state: 'due' });

async function renderBoth() {
  await render(
    <ConfirmDoseDialog
      dose={due}
      isLate={false}
      now={at(20, 5)}
      undoUntil={null}
      isBusy={false}
      errorMessage={null}
      onConfirm={jest.fn()}
      onClose={jest.fn()}
    />,
  );
  const confirmNotes = screen.queryAllByText(OFFLINE_COPY.dialogOfflineNote).length;
  await render(<SkipDoseDialog dose={due} isBusy={false} errorMessage={null} onSkip={jest.fn()} onClose={jest.fn()} />);
  const skipNotes = screen.queryAllByText(OFFLINE_COPY.dialogOfflineNote).length;
  return { confirmNotes, skipNotes };
}

describe('confirm and skip dialogs offline (it-11 Step 12)', () => {
  it('offline: both say the action will wait on this phone', async () => {
    mockStatus = fakeOfflineStatus({ isOffline: true });
    expect(await renderBoth()).toEqual({ confirmNotes: 1, skipNotes: 1 });
  });

  it('online: no offline note', async () => {
    mockStatus = fakeOfflineStatus();
    expect(await renderBoth()).toEqual({ confirmNotes: 0, skipNotes: 0 });
  });
});
