import { fireEvent, render, screen } from '@testing-library/react-native';

import type { Pairing } from '@/data/companion-types';
import { noticeText, sampleAlert } from '@/domain/companion-copy';

import { AcceptRequestDialog } from './AcceptRequestDialog';

const request: Pairing = {
  id: 'pairing-elena-request',
  role: 'invitee',
  status: 'invited',
  counterpartName: 'Elena',
  invitedPhone: null,
  invitedAt: new Date(),
  respondedAt: null,
  pausedAt: null,
  activeSince: null,
  isCounterpartActive: true,
};

/** A literal-text pattern in which any space (RNTL turns "8:00 pm"'s NBSP into a space) matches. */
function literal(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[\s\u00A0]/g, '\\s');
}

describe('AcceptRequestDialog (FR-23)', () => {
  it('shows what an alert contains and that the view is read only', async () => {
    await render(<AcceptRequestDialog pairing={request} isBusy={false} errorMessage={null} respond={jest.fn()} onClose={jest.fn()} />);
    expect(screen.getByText('Before you accept')).toBeTruthy();
    expect(screen.getByText(/An alert shows Elena's name, the medicine, its dose and its time/)).toBeTruthy();
    // The example is the real alert text (FR-34), not a paraphrase.
    const sample = noticeText(sampleAlert('Elena'));
    expect(screen.getByText(new RegExp(`${literal(sample.title)}\\.\\s${literal(sample.body ?? '')}`))).toBeTruthy();
    expect(screen.getByText(/You can't change anything or record doses for Elena/)).toBeTruthy();
    expect(screen.getByText(/alerts arrive inside Medify/)).toBeTruthy();
  });

  it('calls respond(id, true) once on Accept, and only closes on Not now', async () => {
    const respond = jest.fn();
    const onClose = jest.fn();
    await render(<AcceptRequestDialog pairing={request} isBusy={false} errorMessage={null} respond={respond} onClose={onClose} />);
    await fireEvent.press(screen.getByRole('button', { name: "Accept Elena's request" }));
    expect(respond).toHaveBeenCalledTimes(1);
    expect(respond).toHaveBeenCalledWith('pairing-elena-request', true);
    await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
