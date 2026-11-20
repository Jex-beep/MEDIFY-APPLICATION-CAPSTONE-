import { render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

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
