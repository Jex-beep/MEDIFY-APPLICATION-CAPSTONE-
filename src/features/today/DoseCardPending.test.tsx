import { fireEvent, render, screen } from '@testing-library/react-native';

import type { DoseView } from '@/data/types';
import { OFFLINE_COPY, pendingLine } from '@/domain/offline-copy';
import { at, dose } from '@/domain/reminder-test-helpers';

import type { DoseActions } from './dose-actions';
import { DoseCard } from './DoseCard';
import { DoseCardCompact } from './DoseCardCompact';

const actions = (): DoseActions => ({
  now: at(20, 10),
  isWide: false,
  pendingId: null,
  onTake: jest.fn(),
  onSkip: jest.fn(),
  onUndo: jest.fn(),
});

const logged = (pendingSync?: DoseView['pendingSync']): DoseView => ({
  ...dose({ n: 1, state: 'loggedRecently', loggedAt: at(20, 5), guardEndsAt: at(22) }),
  ...(pendingSync ? { pendingSync } : {}),
});

const waitingConfirm = { action: 'confirm' as const, at: at(20, 5), canUndo: true };

describe('dose cards waiting to sync (it-11 Step 9)', () => {
  it('detailed card: "Waiting to sync" and the phone-only line, never the saved tick; Undo stays', async () => {
    const a = actions();
    const view = logged(waitingConfirm);
    await render(<DoseCard dose={view} actions={a} />);
    expect(screen.getByText(OFFLINE_COPY.waitingChip)).toBeTruthy();
    expect(screen.getByText(pendingLine(waitingConfirm))).toBeTruthy();
    expect(screen.queryByText(/^You logged this at/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: /^Undo Metformin/ }));
    expect(a.onUndo).toHaveBeenCalledWith(view);
  });

  it('detailed card once saved: the ordinary "You logged this" line, no waiting chip', async () => {
    await render(<DoseCard dose={logged()} actions={actions()} />);
    expect(screen.getByText(/^You logged this at/)).toBeTruthy();
    expect(screen.queryByText(OFFLINE_COPY.waitingChip)).toBeNull();
  });

  it('detailed card: a waiting skip says so, not "You chose to skip"', async () => {
    const skip = { action: 'skip' as const, at: at(20, 5), canUndo: false };
    await render(<DoseCard dose={{ ...dose({ state: 'skipped' }), pendingSync: skip }} actions={actions()} />);
    expect(screen.getByText(OFFLINE_COPY.waitingChip)).toBeTruthy();
    expect(screen.getByText(pendingLine(skip))).toBeTruthy();
    expect(screen.queryByText(/You chose to skip/)).toBeNull();
  });

  it('compact card: the waiting chip replaces "Taken", with the line', async () => {
    await render(<DoseCardCompact dose={logged(waitingConfirm)} actions={actions()} />);
    expect(screen.getByText(OFFLINE_COPY.waitingChip)).toBeTruthy();
    expect(screen.getByText(pendingLine(waitingConfirm))).toBeTruthy();
    expect(screen.queryByText(/^Taken \d/)).toBeNull();
    expect(screen.getByRole('button', { name: /^Undo Metformin/ })).toBeTruthy();
  });

  it('compact card once saved: "Taken", no waiting chip', async () => {
    await render(<DoseCardCompact dose={logged()} actions={actions()} />);
    expect(screen.getByText(/^Taken \d/)).toBeTruthy();
    expect(screen.queryByText(OFFLINE_COPY.waitingChip)).toBeNull();
  });

  it('a waiting confirmation already sent once: no Undo, the "still being sent" line instead', async () => {
    const sent = { ...waitingConfirm, canUndo: false };
    await render(<DoseCard dose={logged(sent)} actions={actions()} />);
    expect(screen.getByText(OFFLINE_COPY.syncPending)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Undo Metformin/ })).toBeNull();
    await render(<DoseCardCompact dose={logged(sent)} actions={actions()} />);
    expect(screen.getByText(OFFLINE_COPY.syncPending)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Undo Metformin/ })).toBeNull();
  });

  it('a waiting confirmation never sent: Undo, and no "still being sent" line', async () => {
    await render(<DoseCard dose={logged(waitingConfirm)} actions={actions()} />);
    expect(screen.getByRole('button', { name: /^Undo Metformin/ })).toBeTruthy();
    expect(screen.queryByText(OFFLINE_COPY.syncPending)).toBeNull();
    await render(<DoseCardCompact dose={logged(waitingConfirm)} actions={actions()} />);
    expect(screen.getByRole('button', { name: /^Undo Metformin/ })).toBeTruthy();
    expect(screen.queryByText(OFFLINE_COPY.syncPending)).toBeNull();
  });
});
