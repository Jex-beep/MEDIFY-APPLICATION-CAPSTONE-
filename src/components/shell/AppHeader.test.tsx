import { render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';

import { TextScaleProvider } from '@/theme';

import { AppHeader } from './AppHeader';

let mockIsWide = true;
jest.mock('@/hooks/use-layout', () => ({ useLayout: () => ({ isWide: mockIsWide }) }));
jest.mock('@/hooks/use-profile', () => ({ useProfile: () => ({ id: 'rosa', displayName: 'Rosa Santos' }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-router', () => ({ Link: ({ children }: { children: ReactNode }) => children }));
jest.mock('./SignOutDialog', () => ({ SignOutDialog: () => null }));

describe('AppHeader account link (it-13 accessibility)', () => {
  it('on a wide screen, the spoken name starts with the visible name (WCAG 2.5.3)', async () => {
    mockIsWide = true;
    await render(<AppHeader />);
    expect(screen.getByRole('link', { name: 'Rosa Santos, My Account' })).toHaveTextContent('Rosa Santos');
    expect(screen.getByRole('button', { name: 'Sign Out' })).toBeTruthy();
  });

  it('on a phone, the link says My Account', async () => {
    mockIsWide = false;
    await render(<AppHeader />);
    expect(screen.getByRole('link', { name: 'My Account' })).toHaveTextContent('My Account');
  });
});

describe('AppHeader at Extra large on a phone (it-19 review)', () => {
  it('"Sign out" stays whole: its label is capped at 1.15, it never shrinks, and it is a 48 dp target', async () => {
    mockIsWide = false;
    const store = { read: () => Promise.resolve('extraLarge'), write: () => Promise.resolve() };
    await render(
      <TextScaleProvider store={store}>
        <AppHeader />
      </TextScaleProvider>,
    );
    const label = screen.getByText('Sign out');
    expect(StyleSheet.flatten(label.props.style).fontSize).toBeCloseTo(16 * 1.15);
    expect(label.props.maxFontSizeMultiplier).toBe(1);
    const button = StyleSheet.flatten(screen.getByRole('button', { name: 'Sign out' }).props.style);
    expect(button.flexShrink).toBe(0);
    expect(button.minHeight).toBeGreaterThanOrEqual(48);
    expect(StyleSheet.flatten(screen.getByText('My Account').props.style).fontSize).toBeCloseTo(16 * 1.15);
  });
});
