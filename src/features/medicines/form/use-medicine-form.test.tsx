import { act, renderHook } from '@testing-library/react-native';
import { router } from 'expo-router';

import { repositories } from '@/data';

import { isSavedNotRefreshedNotice, SAVED_NOT_REFRESHED_MESSAGE } from '../medicine-copy';

import { useMedicineForm } from './use-medicine-form';

jest.mock('expo-router', () => ({ router: { dismissTo: jest.fn() } }));

const SAVED_NOT_REFRESHED = {
  ok: false as const,
  error: {
    code: 'SAVED_NOT_REFRESHED' as const,
    message: 'Your medicine was saved, but we could not refresh the list. Go back to your list to see it.',
  },
};

describe('useMedicineForm after a save whose answer was lost (review round 2)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('leaves the form and never lets Save run again', async () => {
    const create = jest.spyOn(repositories.medicines, 'create').mockResolvedValue(SAVED_NOT_REFRESHED);
    const { result } = await renderHook(() => useMedicineForm({ kind: 'add' }));

    await act(async () => {
      await result.current.submit();
    });
    await act(async () => {
      await result.current.submit();
    });

    expect(create).toHaveBeenCalledTimes(1);
    // The list shows a visible banner for it (review round 2 follow-up).
    expect(router.dismissTo).toHaveBeenCalledWith({
      pathname: '/medicines',
      params: { notice: 'savedNotRefreshed' },
    });
    expect(result.current.submitError).toBeNull();
    expect(result.current.isBusy).toBe(true);
  });

  it('stays locked after a normal successful save too', async () => {
    const create = jest.spyOn(repositories.medicines, 'create').mockResolvedValue({
      ok: true,
      data: { medicine: { id: 'med-9' } as never, changesStartTomorrow: false, nextDoseAt: null },
    });
    const { result } = await renderHook(() => useMedicineForm({ kind: 'add' }));

    await act(async () => {
      await result.current.submit();
    });
    await act(async () => {
      await result.current.submit();
    });

    expect(create).toHaveBeenCalledTimes(1);
    expect(router.dismissTo).toHaveBeenCalledWith({
      pathname: '/medicines',
      params: { notice: 'added', id: 'med-9' },
    });
    expect(result.current.isBusy).toBe(true);
  });

    it('a plain failure still shows the error and allows another try', async () => {
    const create = jest
      .spyOn(repositories.medicines, 'create')
      .mockResolvedValue({ ok: false, error: { code: 'VALIDATION', message: 'Some details could not be saved.' } });
    const { result } = await renderHook(() => useMedicineForm({ kind: 'add' }));

    await act(async () => {
      await result.current.submit();
    });
    expect(result.current.submitError).toBe('Some details could not be saved.');
    await act(async () => {
      await result.current.submit();
    });
    expect(create).toHaveBeenCalledTimes(2);
  });
});

describe('the savedNotRefreshed notice', () => {
  it('is validated like the other notices', () => {
    expect(isSavedNotRefreshedNotice('savedNotRefreshed')).toBe(true);
    expect(isSavedNotRefreshedNotice('saved')).toBe(false);
    expect(isSavedNotRefreshedNotice(undefined)).toBe(false);
    expect(SAVED_NOT_REFRESHED_MESSAGE).not.toMatch(/try again/i);
  });
});
