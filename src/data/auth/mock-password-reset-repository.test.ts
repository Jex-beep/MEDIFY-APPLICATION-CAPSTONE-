import { MOCK_RESET_CODE, MockPasswordResetRepository } from './mock-password-reset-repository';

describe('MockPasswordResetRepository (it-16 D3)', () => {
  test('the whole flow with the mock code', async () => {
    const repo = new MockPasswordResetRepository();
    expect(await repo.requestCode('09175550134')).toEqual({ ok: true, data: null });
    expect(await repo.verifyCode('09175550134', '000000')).toMatchObject({ ok: false, error: { code: 'CODE_INVALID' } });
    expect(await repo.verifyCode('09175550134', MOCK_RESET_CODE)).toEqual({ ok: true, data: null });
    expect(await repo.setPassword('short')).toMatchObject({ ok: false, error: { code: 'WEAK_PASSWORD' } });
    expect(await repo.setPassword('new-password-1')).toEqual({ ok: true, data: { phone: '+639175550134' } });
    expect(await repo.setPassword('new-password-1')).toMatchObject({ ok: false, error: { code: 'NO_CODE_SESSION' } });
  });

  test('an invalid number, and cancel drops the verified code', async () => {
    const repo = new MockPasswordResetRepository();
    expect(await repo.requestCode('12345')).toMatchObject({ ok: false, error: { code: 'UNKNOWN' } });
    await repo.verifyCode('09175550134', MOCK_RESET_CODE);
    await repo.cancel();
    expect(await repo.setPassword('new-password-1')).toMatchObject({ ok: false, error: { code: 'NO_CODE_SESSION' } });
  });
});
