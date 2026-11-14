import { NBSP } from '@/lib/format';

import {
  AS_NEEDED_COPY,
  countLine,
  dialogBody,
  dialogTitle,
  lastRecordedLine,
  notAsNeededText,
  recentNotice,
  recordedAnnouncement,
  undoAvailableLine,
  withdrawnAnnouncement,
} from './as-needed-copy';

const at = (h: number, m = 0, day = 13) => new Date(2026, 10, day, h, m);
const t = (text: string) => text.replace(/ (am|pm)/g, `${NBSP}$1`);

describe('lastRecordedLine (it-9 D7)', () => {
  it.each<[Date | null, string]>([
    [null, 'Nothing recorded yet.'],
    [at(14, 5), 'Last recorded today at 2:05 pm.'],
    [at(21, 10, 12), 'Last recorded yesterday at 9:10 pm.'],
    [at(21, 10, 11), 'Last recorded on 11 Nov at 9:10 pm.'],
  ])('%s', (last, expected) => {
    expect(lastRecordedLine(last, at(15))).toBe(t(expected));
  });

  it('goes by calendar days, not by 24 hours', () => {
    expect(lastRecordedLine(at(23, 50, 12), at(0, 5))).toBe(t('Last recorded yesterday at 11:50 pm.'));
  });
});

describe('the card and dialog lines', () => {
  it('counts only from two intakes today', () => {
    expect(countLine(0)).toBeNull();
    expect(countLine(1)).toBeNull();
    expect(countLine(2)).toBe('Recorded 2 times today.');
    expect(countLine(5)).toBe('Recorded 5 times today.');
  });

  it('says until when Undo is available', () => {
    expect(undoAvailableLine(at(16, 5))).toBe(t('Available until 4:05 pm.'));
  });

  it('names the medicine in the dialog', () => {
    expect(dialogTitle('Paracetamol')).toBe('Record a dose of Paracetamol?');
    expect(dialogBody('Paracetamol', '500 mg')).toBe(
      `Paracetamol 500${NBSP}mg. Medify will record that you took it now.`,
    );
  });

  it('the recent notice gives the last time and how long ago', () => {
    expect(recentNotice('Paracetamol', at(13, 53), at(14, 5))).toBe(
      t('You recorded Paracetamol at 1:53 pm, 12 minutes ago. Record another dose only if you took another one.'),
    );
    expect(recentNotice('Paracetamol', at(14, 4), at(14, 5))).toMatch(/, 1 minute ago\./);
    expect(recentNotice('Paracetamol', at(14, 5), at(14, 5))).toMatch(/, less than a minute ago\./);
    expect(recentNotice('Paracetamol', null, at(14, 5))).toBe(
      'You recorded Paracetamol a short while ago. Record another dose only if you took another one.',
    );
  });

  it('announces a record and an Undo', () => {
    expect(recordedAnnouncement('Paracetamol', '500 mg', at(14, 5))).toBe(t('Paracetamol 500 mg recorded at 2:05 pm.'));
    expect(withdrawnAnnouncement('Paracetamol', '500 mg', at(14, 5))).toBe(
      t('Paracetamol 500 mg at 2:05 pm is no longer recorded.'),
    );
  });

  it('says nothing was recorded when the medicine has set times now', () => {
    expect(notAsNeededText('Metformin')).toBe(
      'Metformin now has set times, so its doses are on your schedule. Nothing was recorded.',
    );
  });
});

describe('fixed copy', () => {
  it('matches the plan', () => {
    expect(AS_NEEDED_COPY.heading).toBe('As needed');
    expect(AS_NEEDED_COPY.intro).toBe('These have no set times, so your companion is never alerted about them.');
    expect(AS_NEEDED_COPY.record).toBe('Record a dose');
    expect(AS_NEEDED_COPY.recordHint).toBe('You can record another whenever you need one.');
    expect(AS_NEEDED_COPY.confirm).toBe('Record dose');
    expect(AS_NEEDED_COPY.confirmAnother).toBe('Record another dose');
    expect(AS_NEEDED_COPY.undoExpired).toBe('Undo is no longer available for this dose. It stays recorded.');
    expect(AS_NEEDED_COPY.networkRecord).toMatch(/Trying again will not record it twice\.$/);
    expect(AS_NEEDED_COPY.refreshFailed).toBe(
      'We could not refresh your as-needed medicines. Check your connection.',
    );
    expect(AS_NEEDED_COPY.noScheduled).toBe('No doses scheduled for today.');
  });

  it('never gives dosing advice', () => {
    const samples = [
      ...Object.values(AS_NEEDED_COPY),
      lastRecordedLine(at(14, 5), at(15)),
      recentNotice('Paracetamol', at(13, 53), at(14, 5)),
      recentNotice('Paracetamol', null, at(14, 5)),
      dialogBody('Paracetamol', '500 mg'),
      notAsNeededText('Paracetamol'),
      countLine(3) ?? '',
    ];
    for (const sample of samples) {
      expect(sample).not.toMatch(/safe|too soon|wait|maximum|overdose/i);
    }
  });
});
