import { fireEvent, render, screen } from '@testing-library/react-native';

import { InviteForm } from './InviteForm';

const sent = (invitedPhone: string) => ({ ok: true as const, data: { invitedPhone } });

describe('InviteForm (it-4 D14)', () => {
  it('shows the empty-field error and makes no call', async () => {
    const invite = jest.fn();
    await render(<InviteForm invite={invite} companionName={null} requestPhone={null} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Send request' }));
    expect(screen.getByText('Enter their mobile number.')).toBeTruthy();
    expect(invite).not.toHaveBeenCalled();
  });

  it.each([
    ['an unregistered number', '0917 000 0011'],
    ['a registered number', '09170000011'],
  ])('says the same thing for %s', async (_label, typed) => {
    const invite = jest.fn(async (phone: string) => sent(phone));
    await render(<InviteForm invite={invite} companionName="Miguel" requestPhone="0917 *** 4567" />);
    await fireEvent.changeText(screen.getByLabelText('Mobile number'), typed);
    await fireEvent.press(screen.getByRole('button', { name: 'Send request' }));
    expect(invite).toHaveBeenCalledWith('+639170000011');
    expect(await screen.findByText('Request sent to 0917 *** 0011.')).toBeTruthy();
    expect(screen.getByText(/If they accept, they replace Miguel/)).toBeTruthy();
    expect(screen.getByText('This replaces your request to 0917 *** 4567.')).toBeTruthy();
  });

  it('makes one call for a double tap', async () => {
    let finish: (value: ReturnType<typeof sent>) => void = () => {};
    const invite = jest.fn(() => new Promise<ReturnType<typeof sent>>((resolve) => (finish = resolve)));
    await render(<InviteForm invite={invite} companionName={null} requestPhone={null} />);
    await fireEvent.changeText(screen.getByLabelText('Mobile number'), '0917 000 0011');
    const button = screen.getByRole('button', { name: 'Send request' });
    await fireEvent.press(button);
    await fireEvent.press(button);
    finish(sent('+639170000011'));
    expect(await screen.findByText('Request sent to 0917 *** 0011.')).toBeTruthy();
    expect(invite).toHaveBeenCalledTimes(1);
  });

  it('shows the server message on failure', async () => {
    const invite = jest.fn(async () => ({ ok: false as const, error: { code: 'OWN_NUMBER' as const, message: "That's your own number. Ask someone else to be your companion." } }));
    await render(<InviteForm invite={invite} companionName={null} requestPhone={null} />);
    await fireEvent.changeText(screen.getByLabelText('Mobile number'), '0917 000 0001');
    await fireEvent.press(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByText("That's your own number. Ask someone else to be your companion.")).toBeTruthy();
  });
});
