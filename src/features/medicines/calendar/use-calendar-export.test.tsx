import { act, renderHook } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import type { MedicineRepository } from '@/data/repository';
import type { Medicine } from '@/data/types';
import { LOAD_FAILED, NOTHING_TO_ADD, SAVE_FAILED } from '@/domain/calendar-copy';
import { fixed, medicine, NOW, version } from '@/domain/calendar-fixtures';

import type { SaveCalendar } from './save-calendar';
import { TIMEZONE_FAILED, useCalendarExport } from './use-calendar-export';

const PAST = '2026-10-01T00:00:00Z';
const DAILY = medicine('m1', [version('v1', PAST, { type: 'daily', slots: [fixed('s', '21:00')] })], { name: 'Metformin' });
const PROFILE = { displayName: 'Rosa Dela Cruz', timezone: 'Asia/Manila' };
const clock = { now: () => NOW };

function repoWith(list: () => Promise<Medicine[]>): MedicineRepository {
  return { list: jest.fn(list) } as unknown as MedicineRepository;
}

async function setup(over: { list?: () => Promise<Medicine[]>; saver?: SaveCalendar; profile?: typeof PROFILE | null } = {}) {
  const saver = jest.fn(over.saver ?? (async (_text: string, fileName: string) => ({ kind: 'downloaded' as const, fileName })));
  const repo = repoWith(over.list ?? (async () => [DAILY]));
  const profile = over.profile === undefined ? PROFILE : over.profile;
  const hook = await renderHook(() => useCalendarExport({ profile, repo, clock, saver }));
  return { ...hook, saver, repo };
}

describe('useCalendarExport (it-8 D7)', () => {
  beforeEach(() => {
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  });

  it('a double tap makes one file with a safe name and calendar text', async () => {
    const { result, saver } = await setup();
    await act(async () => {
      await Promise.all([result.current.run(), result.current.run()]);
    });
    expect(saver).toHaveBeenCalledTimes(1);
    const [text, fileName] = saver.mock.calls[0];
    expect(fileName).toBe('Medify-schedule-Rosa-Dela-Cruz-20261112-093000.ics');
    expect(fileName).toMatch(/^Medify-schedule-[A-Za-z0-9-]+\.ics$/);
    expect(text.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(text).toContain('SUMMARY:Metformin 10 mg');
    expect(result.current.result).toEqual({ kind: 'downloaded', fileName });
    expect(result.current.isBusy).toBe(false);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('Your schedule is downloading as a calendar file.');
  });

  it('a failed load says so and makes no file', async () => {
    const { result, saver } = await setup({ list: async () => Promise.reject(new Error('offline')) });
    await act(() => result.current.run());
    expect(result.current.errorMessage).toBe(LOAD_FAILED);
    expect(saver).not.toHaveBeenCalled();
  });

  it('only stopped or as-needed medicines: explains and makes no file', async () => {
    const stopped = { ...DAILY, stoppedAt: PAST };
    const asNeeded = medicine('m2', [version('v1', PAST, { type: 'asNeeded' })]);
    const { result, saver } = await setup({ list: async () => [stopped, asNeeded] });
    await act(() => result.current.run());
    expect(result.current.errorMessage).toBe(NOTHING_TO_ADD);
    expect(saver).not.toHaveBeenCalled();
  });

  it('a failing save gives the error message, and Dismiss clears it', async () => {
    const { result } = await setup({ saver: async () => Promise.reject(new Error('disk')) });
    await act(() => result.current.run());
    expect(result.current.errorMessage).toBe(SAVE_FAILED);
    await act(async () => result.current.dismiss());
    expect(result.current.errorMessage).toBeNull();
  });

  it('a phone that cannot share gets its own result', async () => {
    const { result } = await setup({ saver: async () => ({ kind: 'shareUnavailable' }) });
    await act(() => result.current.run());
    expect(result.current.result).toEqual({ kind: 'shareUnavailable' });
  });

  it('a planning failure is reported as a timezone problem', async () => {
    const broken = { ...DAILY, versions: [{ ...DAILY.versions[0], regimen: { type: 'daily', slots: [fixed('s', 'xx')] } }] } as Medicine;
    const { result, saver } = await setup({ list: async () => [broken] });
    await act(() => result.current.run());
    expect(result.current.errorMessage).toBe(TIMEZONE_FAILED);
    expect(saver).not.toHaveBeenCalled();
  });

  it('makes no file when the account timezone cannot be used on this phone', async () => {
    const { result, saver } = await setup({ profile: { displayName: 'Rosa Dela Cruz', timezone: 'Mars/Base' } });
    await act(() => result.current.run());
    expect(result.current.errorMessage).toBe(TIMEZONE_FAILED);
    expect(saver).not.toHaveBeenCalled();
  });

  it('uses the device zone when the account has none', async () => {
    const { result, saver } = await setup({ profile: { displayName: 'Rosa Dela Cruz', timezone: null as unknown as string } });
    await act(() => result.current.run());
    expect(result.current.errorMessage).toBeNull();
    expect(saver).toHaveBeenCalledTimes(1);
  });

  it('is not available without a profile and does nothing', async () => {
    const { result, repo } = await setup({ profile: null });
    expect(result.current.isAvailable).toBe(false);
    await act(() => result.current.run());
    expect(repo.list).not.toHaveBeenCalled();
  });
});
