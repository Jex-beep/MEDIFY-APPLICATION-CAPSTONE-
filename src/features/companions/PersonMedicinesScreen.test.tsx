import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import type { PersonView } from '@/data/companion-types';
import type { CompanionRepository } from '@/data/repository';

import { PersonMedicinesScreen } from './PersonMedicinesScreen';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true },
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  useFocusEffect: (effect: () => void) => require('react').useEffect(effect, [effect]),
}));

const day = new Date();
const at = (h: number, m = 0) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);

const VIEW: PersonView = {
  pairingId: 'p1',
  name: 'Elena',
  medicines: [
    {
      id: 'm1',
      name: 'Metformin',
      dosage: '500 mg',
      form: 'tablet',
      priority: 'high',
      regimen: { type: 'daily', slots: [{ id: 's1', timing: { kind: 'fixed', time: '08:00' } }] },
    },
  ],
  doses: [
    {
      id: 'd1',
      medicationName: 'Metformin',
      dosage: '500 mg',
      scheduledAt: at(8),
      timing: { kind: 'fixed', time: '08:00' },
      state: 'taken',
      at: at(8, 4),
    },
    {
      id: 'd2',
      medicationName: 'Metformin',
      dosage: '500 mg',
      scheduledAt: at(20),
      timing: { kind: 'fixed', time: '20:00' },
      state: 'notConfirmed',
      at: null,
    },
  ],
};

type ViewResult = Awaited<ReturnType<CompanionRepository['viewPerson']>>;

function fakeRepo(result: ViewResult): jest.Mocked<CompanionRepository> {
  const refuse = jest.fn(() => {
    throw new Error('no writes from the companion view');
  });
  return {
    overview: refuse,
    invite: refuse,
    respond: refuse,
    pause: refuse,
    resume: refuse,
    end: refuse,
    viewPerson: jest.fn(async () => result),
    subscribe: jest.fn(() => () => {}),
  } as unknown as jest.Mocked<CompanionRepository>;
}

describe('PersonMedicinesScreen (FR-25, view only)', () => {
  it('shows the view-only notice, medicines and chips; only the back link and the dose record link are pressable', async () => {
    const repo = fakeRepo({ ok: true, data: VIEW });
    await render(<PersonMedicinesScreen pairingId="p1" repository={repo} />);
    expect(await screen.findByText("Elena's medicines")).toBeTruthy();
    expect(screen.getByText("View only. You can't add, edit, confirm or skip anything.")).toBeTruthy();
    expect(screen.getByText(/Taken 8:04/)).toBeTruthy();
    expect(screen.getByText('Not confirmed')).toBeTruthy();
    expect(screen.getByText('High priority')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(2);
    const record = screen.getByRole('link', { name: "See Elena's dose record ›" });
    await fireEvent.press(record);
    expect(router.push).toHaveBeenCalledWith({ pathname: '/companions/record/[pairingId]', params: { pairingId: 'p1' } });
    expect(repo.respond).not.toHaveBeenCalled();
    expect(repo.pause).not.toHaveBeenCalled();
    expect(repo.end).not.toHaveBeenCalled();
  });

  it('shows the access-lost text on NOT_FOUND', async () => {
    const repo = fakeRepo({ ok: false, error: { code: 'NOT_FOUND', message: 'x' } });
    await render(<PersonMedicinesScreen pairingId="p1" repository={repo} />);
    expect(await screen.findByText(/You can no longer see this person's medicines/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back to people' })).toBeTruthy();
  });

  it('says when there are no doses today', async () => {
    const repo = fakeRepo({ ok: true, data: { ...VIEW, doses: [] } });
    await render(<PersonMedicinesScreen pairingId="p1" repository={repo} />);
    expect(await screen.findByText('Elena has no doses scheduled today.')).toBeTruthy();
  });

  it('shows a read error with Try again', async () => {
    const repo = fakeRepo({ ok: false, error: { code: 'NETWORK', message: 'We could not reach Medify.' } });
    await render(<PersonMedicinesScreen pairingId="p1" repository={repo} />);
    expect(await screen.findByText('We could not reach Medify.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
