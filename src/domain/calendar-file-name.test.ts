import { scheduleFileName } from './calendar-file-name';

const AT = new Date('2026-11-12T01:30:07Z'); // 09:30:07 in Manila
const SHAPE = /^Medify-schedule-[A-Za-z0-9-]+\.ics$/;

describe('scheduleFileName (it-8 D5)', () => {
  it('names the file after the person and the Manila time', () => {
    expect(scheduleFileName('Rosa Dela Cruz', AT, 'Asia/Manila')).toBe('Medify-schedule-Rosa-Dela-Cruz-20261112-093007.ics');
  });

  it('leaves the name out when nothing usable is left', () => {
    expect(scheduleFileName('', AT, 'Asia/Manila')).toBe('Medify-schedule-20261112-093007.ics');
    expect(scheduleFileName('0917 000 0001', AT, 'Asia/Manila')).toBe('Medify-schedule-20261112-093007.ics');
  });

  it.each(['José Peña', '李', 'Lola "C"; 1,000', '../etc'])('always matches the safe shape (%s)', (name) => {
    expect(scheduleFileName(name, AT, 'Asia/Manila')).toMatch(SHAPE);
  });

  it('stamps in the given zone', () => {
    expect(scheduleFileName('Rosa', AT, 'UTC')).toBe('Medify-schedule-Rosa-20261112-013007.ics');
  });
});
