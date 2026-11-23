import { render, screen } from '@testing-library/react-native';

import { NumberConfirmedScreen } from './NumberConfirmedScreen';
import { AuthContext, type AuthContextValue } from './use-auth';

jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

const SMS_LINE = 'Dose reminders will be texted to this number, and so will alerts about anyone you agree to look out for.';

async function renderWith(extra: Partial<AuthContextValue>) {
  const value = {
    status: 'signedIn',
    profile: null,
    pendingPhone: null,
    pendingName: 'Rosa',
    sessionWarning: null,
    finishWelcome: jest.fn(),
    ...extra,
  } as unknown as AuthContextValue;
  await render(
    <AuthContext.Provider value={value}>
      <NumberConfirmedScreen />
    </AuthContext.Provider>,
  );
}

describe('NumberConfirmedScreen (147 / 170, it-16 D7)', () => {
  it('names the number and says what it will be texted', async () => {
    await renderWith({ pendingPhone: '+639170000013' });
    expect(screen.getByText(/Your account is ready, Rosa\. Your number .+ is confirmed\./)).toBeTruthy();
    expect(screen.getByText(SMS_LINE)).toBeTruthy();
  });

  it('leaves the text-message line out when no number is known', async () => {
    await renderWith({});
    expect(screen.getByText('Your account is ready, Rosa.')).toBeTruthy();
    expect(screen.queryByText(SMS_LINE)).toBeNull();
  });
});
