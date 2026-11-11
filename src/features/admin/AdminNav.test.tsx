import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { AdminNav } from './AdminNav';

let mockPath = '/admin';
jest.mock('expo-router', () => ({
  router: { navigate: jest.fn() },
  usePathname: () => mockPath,
}));

describe('AdminNav (166 / 167)', () => {
  beforeEach(() => jest.mocked(router.navigate).mockClear());

  it('renders both tabs with Accounts selected on /admin, and goes to the audit log', async () => {
    mockPath = '/admin';
    await render(<AdminNav />);
    expect(screen.getByRole('tab', { name: 'Accounts', selected: true })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Audit Log', selected: false })).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: 'Audit Log' }));
    expect(router.navigate).toHaveBeenCalledWith('/admin/audit');
  });

  it('selects Audit Log on /admin/audit; pressing the selected tab does nothing', async () => {
    mockPath = '/admin/audit';
    await render(<AdminNav />);
    expect(screen.getByRole('tab', { name: 'Audit Log', selected: true })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Accounts', selected: false })).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: 'Audit Log' }));
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
