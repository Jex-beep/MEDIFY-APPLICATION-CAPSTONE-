import { fireEvent, render, screen } from '@testing-library/react-native';

import { CONTEXT, summary157 } from '@/domain/test-helpers';

import { CompareScreen } from './CompareScreen';
import { fakeRecordRepo } from './test-repo';

jest.mock('expo-router', () => jest.requireActual('./test-repo').routerMock());
// The jest preset reports a font scale of 2; use a phone at its default size.
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 412, height: 915, scale: 2, fontScale: 1 }),
}));

function repo(localToday = CONTEXT.localToday) {
  const later = { ...summary157(), totals: { onTime: 20, late: 0, skipped: 1, notConfirmed: 1 } };
  return fakeRecordRepo({
    context: jest.fn(async () => ({ ...CONTEXT, localToday })),
    summary: jest.fn(async (_who, from: string) => (from === '2026-09-21' ? later : summary157())),
  });
}

async function showAt(width: number, localToday?: string) {
  await render(<CompareScreen repository={repo(localToday)} />);
  await fireEvent(await screen.findByTestId('compare-frame'), 'layout', {
    nativeEvent: { layout: { width, height: 400, x: 0, y: 0 } },
  });
  await screen.findByText('Confirmed late');
}

describe('CompareScreen (180, it-19 F8)', () => {
  it('on a phone shows three columns with short period heads, and the change below', async () => {
    await showAt(380);
    expect(screen.getByTestId('compare-phone')).toBeTruthy();
    expect(screen.getByText('14 – 20 Sep')).toBeTruthy();
    expect(screen.getByText('21 – 27 Sep')).toBeTruthy();
    expect(screen.queryByText('Change')).toBeNull();
    expect(screen.getByText('Taken on time: +9 points')).toBeTruthy();
  });

  it('keeps the change in every row label', async () => {
    await showAt(380);
    expect(screen.getByLabelText('Taken: 19, then 20. Change +1')).toBeTruthy();
    expect(screen.getByLabelText('Taken on time: 86%, then 95%. Change +9 points')).toBeTruthy();
    expect(screen.getByLabelText('Period: 14 – 20 September 2026, then 21 – 27 September 2026')).toBeTruthy();
  });

  it('shows the change column on a wide card', async () => {
    await showAt(700);
    expect(screen.getByTestId('compare-wide')).toBeTruthy();
    expect(screen.getByText('Change')).toBeTruthy();
    expect(screen.getByText('14 – 20 Sep 2026')).toBeTruthy();
    expect(screen.queryByText('Taken on time: +9 points')).toBeNull();
  });

  it('stacks each outcome on a narrow card', async () => {
    await showAt(300);
    expect(screen.getByTestId('compare-stacked')).toBeTruthy();
    expect(screen.getByText('14 – 20 Sep: 19')).toBeTruthy();
    expect(screen.getByText('21 – 27 Sep: 20')).toBeTruthy();
    expect(screen.getByLabelText('Taken: 19, then 20. Change +1')).toBeTruthy();
  });

  it('labels months with the short month', async () => {
    await showAt(380);
    await fireEvent.press(screen.getByRole('tab', { name: 'Months' }));
    expect(await screen.findByText('Aug 2026')).toBeTruthy();
    expect(screen.getAllByText('Sep 2026').length).toBeGreaterThan(0);
  });

  it.each([
    ['2026-10-01', '21 – 27 Sep', '28 Sep – 4 Oct'],
    ['2027-01-01', '21 – 27 Dec', '28 Dec 2026 – 3 Jan 2027'],
  ])('period heads that cross a month (%s) wrap at spaces, never cut or shrunk', async (today, first, second) => {
    await showAt(380, today);
    const heads = screen.getAllByTestId('compare-head');
    expect(heads.map((h) => h.props.children)).toEqual([first, second]);
    for (const head of heads) {
      expect(head.props.numberOfLines).toBeUndefined();
      expect(head.props.adjustsFontSizeToFit).toBeUndefined();
    }
  });

  it('number cells stay on one line', async () => {
    await showAt(380);
    expect(screen.getByText('19').props.numberOfLines).toBe(1);
  });
});
