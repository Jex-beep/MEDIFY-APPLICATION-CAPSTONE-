import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { accountError } from '@/data/account/account-errors';

import { AccountScreen } from './AccountScreen';
import { fakeAccountRepo, ROSA, TestAuth } from './test-auth';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));

const NEW_PHONE = '+639170000023';

async function open(repo = fakeAccountRepo()) {
  await render(
    <TestAuth profile={ROSA} endSession={jest.fn()}>
      <AccountScreen repository={repo} />
    </TestAuth>,
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Change number' }));
  return repo;
}

async function fillDetails(password = 'medify-demo', phone = '0917 000 0023') {
  await fireEvent.changeText(screen.getByLabelText(/^Your password/), password);
  await fireEvent.changeText(screen.getByLabelText(/^New mobile number/), phone);
  await fireEvent.press(screen.getByRole('button', { name: 'Send code' }));
}

describe('ChangeNumberDialog (it-9 D9)', () => {
  beforeEach(() => {
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  });

  it('step 1 shows the fields and the notice; empty fields make no call', async () => {
    const repo = await open();
    expect(screen.getByText('Change your mobile number')).toBeTruthy();
    expect(screen.getByText(/Companion requests sent to your old number will no longer reach you/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Send code' }));
    expect(screen.getByText('Enter your password.')).toBeTruthy();
    expect(screen.getByText('Enter your new mobile number.')).toBeTruthy();
    expect(repo.requestPhoneChange).not.toHaveBeenCalled();
  });

  it('refuses the current number before any call', async () => {
    const repo = await open();
    await fillDetails('medify-demo', '0917 555 0134');
    expect(screen.getByText('That is already your number.')).toBeTruthy();
    expect(repo.requestPhoneChange).not.toHaveBeenCalled();
  });

  it('a wrong password clears the field and no code step opens', async () => {
    const repo = await open(
      fakeAccountRepo({ requestPhoneChange: jest.fn(async () => ({ ok: false as const, error: accountError('WRONG_PASSWORD', 'phone') })) }),
    );
    await fillDetails('nope-nope');
    expect(await screen.findByText('That is not your password. Try again.')).toBeTruthy();
    expect(screen.getByLabelText(/^Your password/).props.value).toBe('');
    expect(screen.queryByText('Check your new phone')).toBeNull();
    expect(repo.requestPhoneChange).toHaveBeenCalledWith({ password: 'nope-nope', newPhone: NEW_PHONE });
  });

  it('a registered number is refused on the number field', async () => {
    await open(
      fakeAccountRepo({ requestPhoneChange: jest.fn(async () => ({ ok: false as const, error: accountError('PHONE_TAKEN', 'phone') })) }),
    );
    await fillDetails();
    expect(await screen.findByText('That number already has a Medify account.')).toBeTruthy();
  });

  it('the three steps: code, a wrong code, the right code, then the notice and the new field value', async () => {
    const confirmPhoneChange = jest.fn()
      .mockResolvedValueOnce({ ok: false, error: accountError('CODE_INVALID', 'phone') })
      .mockResolvedValueOnce({ ok: true, data: { phone: NEW_PHONE } });
    const repo = await open(fakeAccountRepo({ confirmPhoneChange }));
    await fillDetails();
    expect(await screen.findByText('Check your new phone')).toBeTruthy();
    expect(screen.getByText(/We sent a 6-digit code by SMS to 0917 \*\*\* 0023/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('6-digit code'), '000000');
    await fireEvent.press(screen.getByRole('button', { name: 'Confirm number' }));
    expect(await screen.findByText('That code is not right, or it has expired. Check it, or send a new code.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(/^6-digit code/), '123456');
    await fireEvent.press(screen.getByRole('button', { name: 'Confirm number' }));
    expect(await screen.findByText('Your mobile number is now 0917 000 0023. Use it the next time you sign in.')).toBeTruthy();
    expect(screen.getByLabelText('Mobile number, 0917 000 0023')).toBeTruthy();
    expect(screen.queryByText('Check your new phone')).toBeNull();
    expect(repo.confirmPhoneChange).toHaveBeenLastCalledWith({ newPhone: NEW_PHONE, code: '123456' });
  });

  it('closing at the code step changes nothing, and reopening starts empty', async () => {
    const repo = await open();
    await fillDetails();
    expect(await screen.findByText('Check your new phone')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByText('Check your new phone')).toBeNull());
    expect(repo.confirmPhoneChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Mobile number, 0917 555 0134')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Change number' }));
    expect(screen.getByLabelText(/^Your password/).props.value).toBe('');
    expect(screen.getByLabelText(/^New mobile number/).props.value).toBe('');
  });

  it('"Use a different number" goes back with the password cleared', async () => {
    await open();
    await fillDetails();
    await fireEvent.press(await screen.findByRole('button', { name: 'Use a different number' }));
    expect(screen.getByText('Change your mobile number')).toBeTruthy();
    expect(screen.getByLabelText(/^Your password/).props.value).toBe('');
    expect(screen.getByLabelText(/^New mobile number/).props.value).toBe('0917 000 0023');
  });

  it('a second Send code too soon shows the rate limit as a form error', async () => {
    await open(
      fakeAccountRepo({ requestPhoneChange: jest.fn(async () => ({ ok: false as const, error: accountError('RATE_LIMITED', 'phone') })) }),
    );
    await fillDetails();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('Check your new phone')).toBeNull();
  });
});
