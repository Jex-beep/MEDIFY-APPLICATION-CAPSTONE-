import { fireEvent, render, screen } from '@testing-library/react-native';

import { attentionBody, attentionTitle, dismissLabel } from '@/domain/offline-copy';

import { attentionItem, fakeOfflineStatus } from './offline-status-fixtures';
import { SyncAttentionList } from './SyncAttentionList';
import type { OfflineStatus } from './use-offline-status';

let mockStatus: OfflineStatus;
jest.mock('./use-offline-status', () => ({ useOfflineStatus: () => mockStatus }));

describe('SyncAttentionList (it-11 Step 10)', () => {
  it('one notice per item, each with its own Dismiss', async () => {
    const refused = attentionItem();
    const already = attentionItem({
      requestId: 'req-2',
      kind: 'alreadyRecorded',
      code: 'MDS02',
      label: 'Lisinopril 10 mg, 9:00 am',
    });
    mockStatus = fakeOfflineStatus({ attention: [refused, already] });
    await render(<SyncAttentionList />);
    expect(screen.getByText(attentionTitle(refused))).toBeTruthy();
    expect(screen.getByText(attentionBody(refused))).toBeTruthy();
    expect(screen.getByText(attentionTitle(already))).toBeTruthy();
    expect(screen.getByText(attentionBody(already))).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: dismissLabel(already) }));
    expect(mockStatus.dismiss).toHaveBeenCalledWith('req-2');
    expect(mockStatus.dismiss).toHaveBeenCalledTimes(1);
  });

  it('nothing when no item needs attention, or when offline mode is unsupported', async () => {
    mockStatus = fakeOfflineStatus();
    await render(<SyncAttentionList />);
    expect(screen.queryByRole('button')).toBeNull();
    mockStatus = fakeOfflineStatus({ isSupported: false, attention: [attentionItem()] });
    await render(<SyncAttentionList />);
    expect(screen.queryByText(attentionTitle(attentionItem()))).toBeNull();
  });
});
