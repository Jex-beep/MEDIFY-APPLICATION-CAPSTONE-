import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking } from 'react-native';

import { FEATURES_HEADING, FOOTER, GET_APP, HOW_HEADING, PROBLEM_HEADING } from './landing-copy';
import { LandingScreen } from './LandingScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-router/head', () => ({ __esModule: true, default: () => null }));
let mockIsWide = true;
jest.mock('@/hooks/use-layout', () => ({ useLayout: () => ({ isWide: mockIsWide, width: mockIsWide ? 1440 : 320 }) }));

describe('LandingScreen (143, it-8 D10)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('renders every section heading and the footer disclaimer', async () => {
    await render(<LandingScreen apk={null} />);
    expect(screen.getByText('Medication tracking with companion alerts for independent adults')).toBeTruthy();
    [FEATURES_HEADING, HOW_HEADING, PROBLEM_HEADING, GET_APP.heading].forEach((heading) =>
      expect(screen.getByText(heading)).toBeTruthy(),
    );
    expect(screen.getByText(FOOTER.disclaimer)).toBeTruthy();
    expect(screen.getByText(`© ${new Date().getFullYear()} Medify.`)).toBeTruthy();
  });

  it('Log in and Create account navigate', async () => {
    await render(<LandingScreen apk={null} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Log in' }));
    expect(router.push).toHaveBeenCalledWith('/sign-in');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Create account' })[0]);
    expect(router.push).toHaveBeenCalledWith('/create-account');
  });

  it('without an APK link: the "being tested" text and no link', async () => {
    await render(<LandingScreen apk={null} />);
    expect(screen.getByText(GET_APP.apkPending)).toBeTruthy();
    expect(screen.queryByRole('button', { name: GET_APP.apkLink })).toBeNull();
  });

  it('with an APK link: the download button opens it', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<LandingScreen apk="https://example.com/medify.apk" />);
    expect(screen.queryByText(GET_APP.apkPending)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: GET_APP.apkLink }));
    expect(open).toHaveBeenCalledWith('https://example.com/medify.apk');
  });

  it('narrow: no section anchors in the bar, but both account buttons', async () => {
    mockIsWide = false;
    await render(<LandingScreen apk={null} />);
    // The footer still lists the sections once.
    expect(screen.getAllByRole('button', { name: 'Features' })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();
    mockIsWide = true;
  });
});
