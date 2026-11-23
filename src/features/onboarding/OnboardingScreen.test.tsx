import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AccessibilityInfo } from 'react-native';

import { getSnapshot, resetOnboardingFlagForTests, type FlagStorage } from '@/lib/onboarding-flag';

import { SLIDES } from './onboarding-copy';
import { OnboardingScreen } from './OnboardingScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

const storage = (): jest.Mocked<FlagStorage> => ({ read: jest.fn(async () => false), write: jest.fn(async () => {}) });

describe('OnboardingScreen (168, it-8 D11)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetOnboardingFlagForTests();
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  });

  it('starts on slide 1 with "Step 1 of 3"', async () => {
    await render(<OnboardingScreen storage={storage()} />);
    expect(screen.getByText('Welcome to Medify')).toBeTruthy();
    expect(screen.getByText('Step 1 of 3')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });

  it('Next moves on and announces; Back returns', async () => {
    await render(<OnboardingScreen storage={storage()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Stay connected')).toBeTruthy();
    expect(screen.getByText('Step 2 of 3')).toBeTruthy();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('Stay connected. Step 2 of 3');
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('Welcome to Medify')).toBeTruthy();
  });

  it('Skip remembers it and goes to Log in', async () => {
    const store = storage();
    await render(<OnboardingScreen storage={store} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Skip the introduction' }));
    expect(store.write).toHaveBeenCalledTimes(1);
    expect(getSnapshot()).toBe('seen');
    expect(router.replace).toHaveBeenCalledWith('/sign-in');
  });

  it('the last slide has Get started and no Skip', async () => {
    const store = storage();
    await render(<OnboardingScreen storage={store} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Confirm every dose')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Skip the introduction' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Get started' }));
    expect(store.write).toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith('/sign-in');
  });

  it('promises no reminders, and texts only as companion alerts (C59, it-16 D7)', () => {
    SLIDES.forEach((slide) => {
      const text = `${slide.title} ${slide.body}`;
      expect(text).not.toMatch(/SMS/);
      expect(text).not.toMatch(/reminder/i);
      const texts = text.match(/\btext\b/gi) ?? [];
      if (texts.length > 0) expect(text).toContain('an alert in Medify and by text message');
    });
  });
});
