import { MockMissedReports } from './mock-missed-report';

// Wednesday 16 September 2026: the last complete week is 7 to 13 September.
const WEDNESDAY = new Date(2026, 8, 16, 10, 0);

describe('MockMissedReports (it-14)', () => {
  it('compiles the last complete week once and then shows the live count', () => {
    const reports = new MockMissedReports();
    expect(reports.current(WEDNESDAY, () => 3)).toEqual({
      weekStart: '2026-09-07',
      weekEnd: '2026-09-13',
      compiledCount: 3,
      missedCount: 3,
      readAt: null,
    });
    expect(reports.current(WEDNESDAY, () => 2)).toMatchObject({ compiledCount: 3, missedCount: 2 });
  });

  it('is none when nothing is still missed, even once compiled', () => {
    const reports = new MockMissedReports();
    expect(reports.current(WEDNESDAY, () => 1)).not.toBeNull();
    expect(reports.current(WEDNESDAY, () => 0)).toBeNull();
    expect(new MockMissedReports().current(WEDNESDAY, () => 0)).toBeNull();
  });

  it('is not compiled before 08:00 on Monday', () => {
    const reports = new MockMissedReports();
    const count = jest.fn(() => 2);
    expect(reports.current(new Date(2026, 8, 21, 7, 59), count)).toBeNull();
    expect(count).not.toHaveBeenCalled();
    expect(reports.current(new Date(2026, 8, 21, 8, 0), count)).toMatchObject({ weekStart: '2026-09-14', weekEnd: '2026-09-20' });
  });

  it('marks a compiled week read once; an unknown week is a no-op', () => {
    const reports = new MockMissedReports();
    reports.markRead('2026-09-07', WEDNESDAY);
    expect(reports.current(WEDNESDAY, () => 1)?.readAt).toBeNull();
    reports.markRead('2026-09-07', WEDNESDAY);
    const later = new Date(2026, 8, 17, 9, 0);
    reports.markRead('2026-09-07', later);
    expect(reports.current(later, () => 1)?.readAt).toEqual(WEDNESDAY);
  });
});
