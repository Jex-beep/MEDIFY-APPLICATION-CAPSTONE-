import { MISSED_REPORT_ACTION, MISSED_REPORT_TITLE, missedReportBody } from './record-copy';

// The push the server sends for the same report (it-14 D5): the card must say the same.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const server = require('../../server/src/missedReportCopy.js') as {
  MISSED_REPORT_TITLE: string;
  missedReportBody: (n: number) => string;
};

describe('weekly missed-dose report copy (it-14, 175)', () => {
  it('says how many, one or many', () => {
    expect(MISSED_REPORT_TITLE).toBe('Your weekly missed-dose report is ready');
    expect(missedReportBody(3)).toBe("3 doses weren't confirmed in time last week.");
    expect(missedReportBody(1)).toBe("1 dose wasn't confirmed in time last week.");
    expect(MISSED_REPORT_ACTION).toBe('See which ones');
  });

  it('has the same words as the server push, with the tap line as the button', () => {
    expect(MISSED_REPORT_TITLE).toBe(server.MISSED_REPORT_TITLE);
    for (const n of [1, 2, 3, 14]) {
      expect(server.missedReportBody(n)).toBe(`${missedReportBody(n)} Tap to ${MISSED_REPORT_ACTION.toLowerCase()}.`);
    }
  });
});
