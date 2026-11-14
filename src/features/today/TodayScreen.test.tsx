import { render, screen } from '@testing-library/react-native';

import { AS_NEEDED_COPY } from '@/domain/as-needed-copy';

import { asNeededDay, at, fakeAsNeeded } from './as-needed/as-needed-fixtures';
import type { UseAsNeededResult } from './as-needed/use-as-needed';
import { TodayScreen } from './TodayScreen';
import type { UseTodayResult } from './use-today';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/features/auth/AccountStatusBanner', () => ({ AccountStatusBanner: () => null }));
jest.mock('@/features/companions/CompanionAlertBanner', () => ({ CompanionAlertBanner: () => null }));
jest.mock('@/features/supply/SupplyLowBanner', () => ({ SupplyLowBanner: () => null }));

let mockToday: UseTodayResult;
let mockAsNeeded: UseAsNeededResult;
jest.mock('./use-today', () => ({ useToday: () => mockToday }));
jest.mock('./as-needed/use-as-needed', () => ({ useAsNeeded: () => mockAsNeeded }));

const emptyDay: UseTodayResult = {
  status: 'ready',
  day: { date: at(0), profile: { id: 'rosa', displayName: 'Rosa' }, doses: [] },
  now: at(14),
  errorMessage: null,
  pendingId: null,
  confirm: jest.fn(),
  skip: jest.fn(),
  withdraw: jest.fn(),
  retry: jest.fn(),
};

describe('TodayScreen with as-needed medicines (it-9 D7)', () => {
  it('with only as-needed medicines: the short line and the section, not the "Add a medicine" card', async () => {
    mockToday = emptyDay;
    mockAsNeeded = fakeAsNeeded();
    await render(<TodayScreen />);
    expect(screen.getByText(AS_NEEDED_COPY.noScheduled)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'As needed' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add a medicine' })).toBeNull();
  });

  it('with no medicine at all: the "Add a medicine" card and no section', async () => {
    mockToday = emptyDay;
    mockAsNeeded = fakeAsNeeded({ day: asNeededDay([]) });
    await render(<TodayScreen />);
    expect(screen.getByRole('button', { name: 'Add a medicine' })).toBeTruthy();
    expect(screen.queryByText('As needed')).toBeNull();
  });

  it('shows neither while the as-needed medicines are still loading', async () => {
    mockToday = emptyDay;
    mockAsNeeded = fakeAsNeeded({ status: 'loading', day: null });
    await render(<TodayScreen />);
    expect(screen.queryByRole('button', { name: 'Add a medicine' })).toBeNull();
    expect(screen.queryByText(AS_NEEDED_COPY.noScheduled)).toBeNull();
  });
});
