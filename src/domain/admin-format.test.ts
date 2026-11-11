import { NBSP } from '@/lib/format';

import {
  actionFor,
  actionLabel,
  auditRangePreset,
  deletionSubLine,
  displayAccountName,
  displayAdminName,
  formatAuditTime,
  formatDayKey,
  isAuditStamp,
  registeredFromPreset,
  STATE_LABELS,
  stateLabel,
} from './admin-format';

describe('admin labels (it-7 D6)', () => {
  it('names all four states in words, with a tone', () => {
    expect(stateLabel('active')).toBe('Active');
    expect(stateLabel('deactivated')).toBe('Deactivated by the user');
    expect(stateLabel('adminDeactivated')).toBe('Deactivated by an administrator');
    expect(stateLabel('deletionRequested')).toBe('Deletion requested');
    expect(STATE_LABELS.deletionRequested.tone).toBe('alert');
    expect(STATE_LABELS.active.tone).toBe('success');
  });

  it('offers only the allowed action (C51)', () => {
    expect(actionFor('active')).toBe('deactivate');
    expect(actionFor('deactivated')).toBe('deactivate');
    expect(actionFor('adminDeactivated')).toBe('reactivate');
    expect(actionFor('deletionRequested')).toBeNull();
    expect(actionLabel('deactivate')).toBe('Deactivated account');
    expect(actionLabel('reactivate')).toBe('Reactivated account');
  });

  it('shows erased people without a name', () => {
    expect(displayAccountName(null)).toBe('Deleted account');
    expect(displayAccountName('Ana Lim')).toBe('Ana Lim');
    expect(displayAdminName(null)).toBe('Former administrator');
    expect(displayAdminName('Jo Dela Cruz')).toBe('Jo Dela Cruz');
  });

  it('formats days and the deletion sub-line', () => {
    expect(deletionSubLine('2026-11-15')).toBe('Deleted on 15 Nov 2026');
    expect(deletionSubLine(null)).toBeNull();
    expect(deletionSubLine('2026-02-30')).toBeNull();
    expect(formatDayKey('2026-08-14')).toBe('14 Aug 2026');
    expect(formatDayKey('bad')).toBe('bad');
  });

  it('formats an audit time from the server', () => {
    expect(formatAuditTime('2026-10-11T09:42')).toBe(`11 Oct 2026, 9:42${NBSP}am`);
    expect(formatAuditTime('2026-10-10T16:15')).toBe(`10 Oct 2026, 4:15${NBSP}pm`);
    expect(formatAuditTime('nope')).toBe('nope');
    expect(isAuditStamp('2026-10-11T09:42')).toBe(true);
    expect(isAuditStamp('2026-02-30T09:42')).toBe(false);
    expect(isAuditStamp(7)).toBe(false);
  });
});

describe('registeredFromPreset', () => {
  it('counts today as one of the days, across a month and a year boundary', () => {
    expect(registeredFromPreset('any', '2026-03-03')).toBeNull();
    expect(registeredFromPreset('last7', '2026-03-03')).toBe('2026-02-25');
    expect(registeredFromPreset('last30', '2026-01-10')).toBe('2025-12-12');
    expect(registeredFromPreset('last12Months', '2026-01-10')).toBe('2025-01-11');
  });
});

describe('auditRangePreset', () => {
  it('this month and last month, across a year boundary', () => {
    expect(auditRangePreset('thisMonth', '2026-10-11')).toEqual({ from: '2026-10-01', to: '2026-10-11' });
    expect(auditRangePreset('lastMonth', '2026-01-15')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
    expect(auditRangePreset('lastMonth', '2026-03-31')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
  });

  it('the last 3 and 12 months end today and stay within 366 days', () => {
    expect(auditRangePreset('last3Months', '2026-02-10')).toEqual({ from: '2025-11-11', to: '2026-02-10' });
    expect(auditRangePreset('last12Months', '2026-10-11')).toEqual({ from: '2025-10-12', to: '2026-10-11' });
  });
});
