import { fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import type { Medicine } from '@/data/types';
import { fixed, medicine, version } from '@/domain/calendar-fixtures';
import { ROSA, TestAuth } from '@/features/account/test-auth';

import { MedicinesScreen } from './MedicinesScreen';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), setParams: jest.fn() },
  useLocalSearchParams: () => ({}),
}));
let mockIsWide = true;
jest.mock('@/hooks/use-layout', () => ({ useLayout: () => ({ isWide: mockIsWide, width: mockIsWide ? 1200 : 390 }) }));
let mockMedicines: Medicine[] = [];
jest.mock('./use-medicines', () => ({
  useMedicines: () => ({
    status: 'ready',
    medicines: mockMedicines,
    now: new Date(),
    errorMessage: null,
    pendingId: null,
    stop: jest.fn(),
    start: jest.fn(),
    retry: jest.fn(),
  }),
}));
jest.mock('./calendar/save-calendar', () => ({
  saveCalendar: jest.fn(async (_text: string, fileName: string) => ({ kind: 'shared', fileName })),
}));

const PAST = '2026-01-01T00:00:00Z';
const daily = (id: string, name: string) =>
  medicine(id, [version('v1', PAST, { type: 'daily', slots: [fixed('s', '21:00')] })], { name });

async function renderScreen() {
  await render(
    <TestAuth profile={ROSA} endSession={jest.fn()}>
      <MedicinesScreen />
    </TestAuth>,
  );
}

/** Where each text first appears in the rendered tree. */
const positionOf = (text: string) => JSON.stringify(screen.toJSON()).indexOf(text);

describe('MedicinesScreen calendar card (it-8 D7)', () => {
  beforeEach(() => {
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    mockMedicines = [daily('m1', 'Metformin'), daily('m2', 'Amlodipine')];
  });

  it('wide: the card comes before the first medicine, and the notice under the card', async () => {
    mockIsWide = true;
    await renderScreen();
    expect(positionOf('Add these times to your calendar')).toBeLessThan(positionOf('Metformin'));
    await fireEvent.press(screen.getByRole('button', { name: 'Save my schedule' }));
    expect(await screen.findByText('Your calendar file is ready.')).toBeTruthy();
    expect(positionOf('Add these times to your calendar')).toBeLessThan(positionOf('Your calendar file is ready.'));
    expect(positionOf('Your calendar file is ready.')).toBeLessThan(positionOf('Metformin'));
  });

  it('narrow: the card comes after the list and the notice on top', async () => {
    mockIsWide = false;
    await renderScreen();
    expect(positionOf('Add these times to your calendar')).toBeGreaterThan(positionOf('Metformin'));
    await fireEvent.press(screen.getByRole('button', { name: 'Save my schedule' }));
    expect(await screen.findByText('Your calendar file is ready.')).toBeTruthy();
    expect(positionOf('Your calendar file is ready.')).toBeLessThan(positionOf('Metformin'));
  });

  it('no card when every medicine is stopped or taken only when needed', async () => {
    mockMedicines = [
      { ...daily('m1', 'Metformin'), stoppedAt: PAST },
      medicine('m2', [version('v1', PAST, { type: 'asNeeded' })], { name: 'Paracetamol' }),
    ];
    await renderScreen();
    expect(screen.getByText('Paracetamol')).toBeTruthy();
    expect(screen.queryByText('Add these times to your calendar')).toBeNull();
  });
});
