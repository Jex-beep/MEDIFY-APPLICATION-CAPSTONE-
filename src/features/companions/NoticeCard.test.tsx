import { render, screen } from '@testing-library/react-native';

import type { Notice } from '@/data/companion-types';

import { NoticeCard } from './NoticeCard';

const notice: Notice = {
  id: 'n1',
  kind: 'doseNotConfirmed',
  createdAt: new Date(2026, 8, 14, 20, 15),
  readAt: null,
  pairingId: 'p1',
  primaryName: 'Rosa',
  medicationName: 'Metformin',
  dosage: '500 mg',
  scheduledAt: new Date(2026, 8, 14, 20),
  timing: { kind: 'fixed', time: '20:00' },
  stage: 1,
  isUnverified: true,
};

describe('NoticeCard', () => {
  it('uses the unverified wording (NFR-15), not "missed"', async () => {
    await render(<NoticeCard notice={notice} now={new Date(2026, 8, 14, 21)} isNew onViewPerson={jest.fn()} />);
    expect(screen.getByText("Medify couldn't verify Rosa's Metformin")).toBeTruthy();
    expect(screen.getByText(/could not be verified\. Rosa's phone hasn't synced, so it may have been taken/)).toBeTruthy();
    expect(screen.queryByText(/missed/)).toBeNull();
    expect(screen.getByText('New')).toBeTruthy();
    expect(screen.getByRole('button', { name: "View Rosa's medicines" })).toBeTruthy();
  });

  it('has no action without a viewable pairing', async () => {
    await render(<NoticeCard notice={{ ...notice, isUnverified: false }} now={new Date(2026, 8, 14, 21)} isNew={false} />);
    expect(screen.getByText("Rosa hasn't confirmed Metformin")).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByText('New')).toBeNull();
  });
});
