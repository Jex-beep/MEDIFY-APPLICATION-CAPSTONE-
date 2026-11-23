import { render, screen } from '@testing-library/react-native';

import type { Pairing } from '@/data/companion-types';

import { IncomingRequestCard } from './IncomingRequestCard';

const request: Pairing = {
  id: 'p1',
  role: 'invitee',
  status: 'invited',
  counterpartName: 'Rosa',
  invitedPhone: null,
  invitedAt: new Date(2026, 10, 20),
  respondedAt: null,
  pausedAt: null,
  activeSince: null,
  isCounterpartActive: true,
};

describe('IncomingRequestCard (it-16 D7)', () => {
  it('says alerts come in Medify and by text message', async () => {
    await render(<IncomingRequestCard request={request} isBusy={false} onAccept={jest.fn()} onDecline={jest.fn()} />);
    expect(
      screen.getByText(
        "If you accept, you'll get an alert in Medify and by text message if one of Rosa's doses isn't confirmed in time, and you'll be able to see Rosa's medicines, schedule and dose record. You can't change them.",
      ),
    ).toBeTruthy();
  });
});
