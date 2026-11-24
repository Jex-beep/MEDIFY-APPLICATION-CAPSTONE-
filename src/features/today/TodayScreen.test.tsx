import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { DoseView } from '@/data/types';
import { AS_NEEDED_COPY } from '@/domain/as-needed-copy';
import { OFFLINE_COPY } from '@/domain/offline-copy';
import { REMINDER_COPY } from '@/domain/reminder-copy';
import { VOICE_COPY } from '@/domain/voice-copy';
import { at as on, dose, doseId, OTHER_OWNER, OWNER } from '@/domain/reminder-test-helpers';
import { clearDoseIntent, getDoseIntent, setDoseIntent } from '@/features/reminders/dose-intent';
import type { Recognizer, RecognizerListeners } from '@/lib/voice/recognizer';
import { palette } from '@/theme';

import { asNeededDay, at, fakeAsNeeded } from './as-needed/as-needed-fixtures';
import type { UseAsNeededResult } from './as-needed/use-as-needed';
import { TodayScreen } from './TodayScreen';
import type { UseTodayResult } from './use-today';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/features/auth/AccountStatusBanner', () => ({ AccountStatusBanner: () => null }));
jest.mock('@/features/companions/CompanionAlertBanner', () => ({ CompanionAlertBanner: () => null }));
jest.mock('@/features/supply/SupplyLowBanner', () => ({ SupplyLowBanner: () => null }));
jest.mock('@/features/reminders/ReminderPromptCard', () => ({ ReminderPromptCard: () => null }));

// Voice (it-12): Expo Go and jsdom have no recognizer, so each voice test brings its own.
let mockAccountState = 'active';
jest.mock('@/features/auth/use-auth', () => ({ useAuth: () => ({ profile: { state: mockAccountState } }) }));
let mockRecognizer: Recognizer = { isSupported: false, start: () => undefined, stop: () => undefined };
jest.mock('@/lib/voice/recognizer', () => ({ createRecognizer: () => mockRecognizer }));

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

describe('TodayScreen opening a dose from a tapped reminder (it-10 D9)', () => {
  const NOW = on(20, 5);

  function dayWith(doses: DoseView[]): UseTodayResult {
    return {
      ...emptyDay,
      day: { date: on(0), profile: { id: OWNER, displayName: 'Rosa' }, doses },
      now: NOW,
      confirm: jest.fn(async (_id: string) => ({ ok: true as const, data: doses[0] })),
      skip: jest.fn(),
      retry: jest.fn(),
    };
  }

  beforeEach(() => {
    mockAsNeeded = fakeAsNeeded({ day: asNeededDay([]) });
  });
  afterEach(() => clearDoseIntent());

  it('opens the confirm dialog for that dose and records nothing until Confirm', async () => {
    mockToday = dayWith([dose({ n: 1, state: 'due' })]);
    setDoseIntent({ doseId: doseId(1), ownerId: OWNER }, NOW);
    await render(<TodayScreen />);
    expect(await screen.findByText(/^Metformin — 8:00\spm$/)).toBeTruthy();
    expect(getDoseIntent()).toBeNull();
    expect(mockToday.confirm).not.toHaveBeenCalled();
    expect(mockToday.skip).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Confirm Metformin taken' }));
    expect(mockToday.confirm).toHaveBeenCalledWith(doseId(1), false);
  });

  it('shows a notice, not a dialog, for a dose already logged', async () => {
    mockToday = dayWith([dose({ n: 1, state: 'confirmed', loggedAt: on(20, 1) })]);
    setDoseIntent({ doseId: doseId(1), ownerId: OWNER }, NOW);
    await render(<TodayScreen />);
    expect(await screen.findByText(REMINDER_COPY.tapAlreadyLogged)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Confirm Metformin/ })).toBeNull();
    expect(mockToday.confirm).not.toHaveBeenCalled();
  });

  it('ignores a tap meant for another account and drops it', async () => {
    mockToday = dayWith([dose({ n: 1, state: 'due' })]);
    setDoseIntent({ doseId: doseId(1), ownerId: OTHER_OWNER }, NOW);
    await render(<TodayScreen />);
    await act(async () => {});
    expect(getDoseIntent()).toBeNull();
    expect(screen.queryByRole('button', { name: /^Confirm Metformin/ })).toBeNull();
    expect(screen.queryByText(REMINDER_COPY.tapGone)).toBeNull();
    expect(mockToday.confirm).not.toHaveBeenCalled();
  });

  it('waits for a load made after the tap: a stale "not open yet" never answers the tap', async () => {
    // Loaded at 7:55 pm, before the evening window opened; the reminder was tapped at 8:05 pm.
    const stale = dayWith([dose({ n: 1, state: 'notYetOpen', window: 'evening' })]);
    mockToday = { ...stale, now: on(19, 55) };
    setDoseIntent({ doseId: doseId(1), ownerId: OWNER }, NOW);
    const view = await render(<TodayScreen />);
    await act(async () => {});
    expect(screen.queryByText(REMINDER_COPY.tapNotOpen)).toBeNull();
    expect(getDoseIntent()).not.toBeNull();
    expect(mockToday.retry).toHaveBeenCalledTimes(1);
    // The reload arrives: the dose is due now.
    const retry = mockToday.retry;
    mockToday = { ...dayWith([dose({ n: 1, state: 'due', window: 'evening' })]), now: new Date(NOW.getTime() + 30_000), retry };
    await view.rerender(<TodayScreen />);
    expect(await screen.findByRole('button', { name: 'Confirm Metformin taken' })).toBeTruthy();
    expect(retry).toHaveBeenCalledTimes(1);
    expect(mockToday.confirm).not.toHaveBeenCalled();
  });

  it('opens an intent that arrives while Today is already showing', async () => {
    mockToday = dayWith([dose({ n: 1, state: 'due' })]);
    await render(<TodayScreen />);
    expect(screen.queryByRole('button', { name: /^Confirm Metformin/ })).toBeNull();
    await act(async () => setDoseIntent({ doseId: doseId(1), ownerId: OWNER }, NOW));
    expect(await screen.findByRole('button', { name: 'Confirm Metformin taken' })).toBeTruthy();
  });
});

describe('TodayScreen when a confirmation is kept (it-11 Step 12)', () => {
  async function confirmWith(code: 'SAVED_ON_PHONE' | 'RECORDED_NOT_REFRESHED', message: string) {
    const due = dose({ n: 1, state: 'due' });
    const confirm = jest.fn(async () => ({ ok: false as const, error: { code, message } }));
    mockAsNeeded = fakeAsNeeded({ day: asNeededDay([]) });
    mockToday = {
      ...emptyDay,
      day: { date: on(0), profile: { id: OWNER, displayName: 'Rosa' }, doses: [due] },
      now: on(20, 5),
      confirm,
    };
    await render(<TodayScreen />);
    await fireEvent.press(screen.getByRole('button', { name: /^I took Metformin/ }));
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Confirm Metformin taken' })));
    return confirm;
  }

  it('SAVED_ON_PHONE closes the dialog and shows the message in the late tone, with no retry', async () => {
    const confirm = await confirmWith('SAVED_ON_PHONE', OFFLINE_COPY.savedOnPhone);
    expect(confirm).toHaveBeenCalledTimes(1);
    // Only on this phone: never the green "saved" strip.
    expect(screen.getByText(OFFLINE_COPY.savedOnPhone)).toHaveStyle({ color: palette.light.lateStrong });
    expect(screen.queryByRole('button', { name: 'Confirm Metformin taken' })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('RECORDED_NOT_REFRESHED stays green: it is on Medify', async () => {
    const message = 'Recorded, but the list could not be refreshed.';
    await confirmWith('RECORDED_NOT_REFRESHED', message);
    expect(screen.getByText(message)).toHaveStyle({ color: palette.light.takenStrong });
    expect(screen.queryByRole('button', { name: 'Confirm Metformin taken' })).toBeNull();
  });
});

describe('TodayScreen opening a dose by voice (it-12, 184)', () => {
  const NOW = on(20, 5);
  let listeners: RecognizerListeners | null = null;

  function dayWith(doses: DoseView[]): UseTodayResult {
    return {
      ...emptyDay,
      day: { date: on(0), profile: { id: OWNER, displayName: 'Rosa' }, doses },
      now: NOW,
      confirm: jest.fn(async (_id: string) => ({ ok: true as const, data: doses[0] })),
      skip: jest.fn(),
      withdraw: jest.fn(),
    };
  }

  /** The first press only shows the privacy line (D12); the second listens. */
  async function startListening() {
    const button = () => screen.getByRole('button', { name: VOICE_COPY.startLabel });
    await fireEvent.press(button());
    expect(screen.getByText(VOICE_COPY.privacyThenPress)).toBeTruthy();
    expect(listeners).toBeNull();
    await fireEvent.press(button());
    expect(screen.getByText(VOICE_COPY.listening)).toBeTruthy();
    expect(listeners).not.toBeNull();
  }

  async function say(...alternatives: string[]) {
    await startListening();
    await act(async () => listeners?.onResult(alternatives));
  }

  beforeEach(() => {
    listeners = null;
    mockAccountState = 'active';
    mockRecognizer = {
      isSupported: true,
      start: (next) => {
        listeners = next;
      },
      stop: jest.fn(),
    };
    mockAsNeeded = fakeAsNeeded({ day: asNeededDay([]) });
  });
  afterEach(() => {
    mockRecognizer = { isSupported: false, start: () => undefined, stop: () => undefined };
  });

  it('a heard name opens the 184 prompt; only "Yes, I took it" records', async () => {
    mockToday = dayWith([dose({ n: 1, state: 'due' }), dose({ n: 2, state: 'due', name: 'Amlodipine', dosage: '5 mg', scheduledAt: on(21) })]);
    await render(<TodayScreen />);
    await say('metformin');
    expect(screen.getByText(/^Did you take Metformin, 500\smg\?$/)).toBeTruthy();
    expect(screen.getByText(VOICE_COPY.promptNote)).toBeTruthy();
    expect(mockToday.confirm).not.toHaveBeenCalled();
    expect(mockToday.skip).not.toHaveBeenCalled();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Yes, I took Metformin' })));
    expect(mockToday.confirm).toHaveBeenCalledTimes(1);
    expect(mockToday.confirm).toHaveBeenCalledWith(doseId(1), false);
  });

  it('Cancel closes the prompt and records nothing', async () => {
    mockToday = dayWith([dose({ n: 1, state: 'due' })]);
    await render(<TodayScreen />);
    await say('metformin');
    await fireEvent.press(screen.getByRole('button', { name: VOICE_COPY.promptCancel }));
    expect(screen.queryByText(/^Did you take Metformin/)).toBeNull();
    expect(mockToday.confirm).not.toHaveBeenCalled();
    expect(mockToday.skip).not.toHaveBeenCalled();
    expect(mockToday.withdraw).not.toHaveBeenCalled();
  });

  it('something that is not a medicine shows a notice and opens nothing', async () => {
    mockToday = dayWith([dose({ n: 1, state: 'due' })]);
    await render(<TodayScreen />);
    await say('yes', 'I took it');
    expect(screen.getByText(VOICE_COPY.notHeard)).toBeTruthy();
    expect(screen.queryByText(/^Did you take/)).toBeNull();
    expect(mockToday.confirm).not.toHaveBeenCalled();
  });

  it('a medicine with no dose open shows why, and opens nothing', async () => {
    mockToday = dayWith([dose({ n: 1, state: 'notYetOpen' })]);
    await render(<TodayScreen />);
    await say('metformin');
    expect(screen.getByText(VOICE_COPY.nothingOpen('Metformin'))).toBeTruthy();
    expect(screen.queryByText(/^Did you take/)).toBeNull();
  });

  it('a listening error becomes its notice', async () => {
    mockToday = dayWith([dose({ n: 1, state: 'due' })]);
    await render(<TodayScreen />);
    await startListening();
    await act(async () => listeners?.onError('blocked'));
    // Jest runs as a phone, so the phone wording is shown (it-18 D6).
    expect(screen.getByText(VOICE_COPY.micBlockedPhone)).toBeTruthy();
  });

  it('a dialog opened by a tap stops listening, and a late spoken name cannot replace it', async () => {
    const amlodipine = dose({ n: 2, state: 'due', name: 'Amlodipine', dosage: '5 mg', scheduledAt: on(20) });
    mockToday = dayWith([dose({ n: 1, state: 'due' }), amlodipine]);
    await render(<TodayScreen />);
    await startListening();
    await fireEvent.press(screen.getByRole('button', { name: /^I took Amlodipine/ }));
    expect(mockRecognizer.stop).toHaveBeenCalled();
    await act(async () => listeners?.onResult(['metformin']));
    expect(screen.getByRole('button', { name: 'Confirm Amlodipine taken' })).toBeTruthy();
    expect(screen.queryByText(/^Did you take Metformin/)).toBeNull();
    expect(mockToday.confirm).not.toHaveBeenCalled();
    expect(mockToday.skip).not.toHaveBeenCalled();
  });

  it('a spoken name heard while a dialog is open is dropped', async () => {
    const amlodipine = dose({ n: 2, state: 'due', name: 'Amlodipine', dosage: '5 mg', scheduledAt: on(20) });
    mockToday = dayWith([dose({ n: 1, state: 'due' }), amlodipine]);
    await render(<TodayScreen />);
    await say('amlodipine');
    expect(screen.getByText(/^Did you take Amlodipine, 5\smg\?$/)).toBeTruthy();
    // Listening again under the open prompt: what it hears is dropped, not opened.
    const first = listeners;
    await fireEvent.press(screen.getByRole('button', { name: VOICE_COPY.startLabel }));
    expect(listeners).not.toBe(first);
    await act(async () => listeners?.onResult(['metformin']));
    expect(screen.getByText(/^Did you take Amlodipine, 5\smg\?$/)).toBeTruthy();
    expect(mockToday.confirm).not.toHaveBeenCalled();
  });

  it('no voice bar where the browser cannot listen (Expo Go, Firefox)', async () => {
    mockRecognizer = { isSupported: false, start: () => undefined, stop: () => undefined };
    mockToday = dayWith([dose({ n: 1, state: 'due' })]);
    await render(<TodayScreen />);
    expect(screen.queryByRole('button', { name: VOICE_COPY.startLabel })).toBeNull();
  });

  it('no voice bar while the account is not active', async () => {
    mockAccountState = 'deactivated';
    mockToday = dayWith([dose({ n: 1, state: 'due' })]);
    await render(<TodayScreen />);
    expect(screen.queryByRole('button', { name: VOICE_COPY.startLabel })).toBeNull();
  });
});
