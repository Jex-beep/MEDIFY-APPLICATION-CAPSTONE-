import { render, screen } from '@testing-library/react-native';

import { PeopleScreen } from './PeopleScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true), replace: jest.fn() } }));
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('./use-companions', () => ({
  useCompanions: () => ({
    status: 'ready',
    overview: { myCompanion: null, myRequest: null, incoming: [], lookingOutFor: [] },
    errorMessage: null,
    unreadCount: 0,
    reload: jest.fn(),
  }),
}));
jest.mock('./use-pairing-actions', () => ({
  usePairingActions: () => ({ busyId: null, end: jest.fn() }),
}));

describe('PeopleScreen notice (it-16 D7)', () => {
  it('says alerts come in Medify and by text message, and the dose record is readable', async () => {
    await render(<PeopleScreen />);
    expect(
      screen.getByText(
        "You're alerted in Medify and by text message when one of their doses isn't confirmed in time. You can view their medicines, schedule and dose record, but not change them.",
      ),
    ).toBeTruthy();
  });
});
