import { MAX_NAME_SLUG, nameSlug, recordFileName, timestampSegment, type FileNameInput } from './record-file-name';

const NAME_RE = /^Medify-record-[A-Za-z0-9-]+\.pdf$/;
const NOW = new Date(2026, 10, 11, 3, 5, 12);

const input = (over: Partial<FileNameInput> = {}): FileNameInput => ({
  range: { from: '2026-11-09', to: '2026-11-11' },
  displayName: 'Rosa Dela Cruz',
  generatedLocal: '2026-11-11T03:05',
  seconds: 12,
  fallbackNow: NOW,
  ...over,
});

describe('nameSlug', () => {
  it.each([
    ['Rosa Dela Cruz', 'Rosa-Dela-Cruz'],
    ['  José  Peña ', 'Jose-Pena'],
    ['Ñoño Ibáñez', 'Nono-Ibanez'],
    ['Mañalac-Dela Rosa', 'Manalac-Dela-Rosa'],
    ["O'Brien", 'OBrien'],
    ['O’Brien', 'OBrien'],
    ['Straße', 'Strasse'],
    ['Søren Łukasz Æsir', 'Soren-Lukasz-Aesir'],
    ['Rosa 💊🌸', 'Rosa'],
    ['a/b\\c:d*e?f"g<h>i|j.k', 'a-b-c-d-e-f-g-h-i-j-k'],
  ])('%s to %s', (name, slug) => {
    expect(nameSlug(name)).toBe(slug);
  });

  it.each(['', '   ', 'Medify user', 'MEDIFY USER', '+63 917 000 0001', 'Медведев', '王', '💊'])('%s has no usable name', (name) => {
    expect(nameSlug(name)).toBeNull();
  });

  it('caps the length at whole words, or cuts one very long word', () => {
    expect(nameSlug('a'.repeat(80))).toBe('a'.repeat(MAX_NAME_SLUG));
    const long = nameSlug('Aaaa Bbbb Cccc Dddd Eeee Ffff Gggg Hhhh Iiii Jjjj');
    expect(long).toBe('Aaaa-Bbbb-Cccc-Dddd-Eeee-Ffff-Gggg-Hhhh');
    expect(long!.length).toBeLessThanOrEqual(MAX_NAME_SLUG);
    expect(long).not.toMatch(/-$/);
  });
});

describe('timestampSegment', () => {
  it('owner-local minute plus padded device seconds', () => {
    expect(timestampSegment('2026-11-11T03:05', 7, NOW)).toBe('20261111-030507');
    expect(timestampSegment('2026-11-11T03:05', 99, NOW)).toBe('20261111-030559');
  });

  it.each(['nonsense', '2026-13-01T03:05', '2026-11-11T25:00', ''])('falls back to the device clock for %s', (bad) => {
    expect(timestampSegment(bad, 12, NOW)).toBe('20261111-030512');
  });
});

describe('recordFileName', () => {
  it('the full shape', () => {
    expect(recordFileName(input())).toBe('Medify-record-Rosa-Dela-Cruz-9-11-Nov-2026-20261111-030512.pdf');
  });

  it('no usable name, a cross-year range and a bad generated time', () => {
    expect(recordFileName(input({ displayName: 'Medify user', range: { from: '2026-09-14', to: '2026-09-20' } }))).toBe(
      'Medify-record-14-20-Sep-2026-20261111-030512.pdf',
    );
    expect(
      recordFileName(input({ displayName: 'José Peña', range: { from: '2026-12-28', to: '2027-01-03' }, generatedLocal: '2027-01-05T09:15', seconds: 0 })),
    ).toBe('Medify-record-Jose-Pena-28-Dec-2026-3-Jan-2027-20270105-091500.pdf');
    expect(recordFileName(input({ generatedLocal: 'x', fallbackNow: new Date(2026, 0, 2, 4, 5, 6) }))).toBe(
      'Medify-record-Rosa-Dela-Cruz-9-11-Nov-2026-20260102-040506.pdf',
    );
  });

  it('is always safe and short, and two exports a second apart differ', () => {
    const names = [
      recordFileName(input()),
      recordFileName(input({ seconds: 13 })),
      recordFileName(input({ displayName: 'W'.repeat(80), range: { from: '2026-12-28', to: '2027-01-03' } })),
      recordFileName(input({ displayName: '<script>/../0917 000 0001' })),
    ];
    names.forEach((n) => {
      expect(n).toMatch(NAME_RE);
      expect(n.length).toBeLessThanOrEqual(110);
    });
    expect(names[0]).not.toBe(names[1]);
    expect(names[3]).toBe('Medify-record-script-9-11-Nov-2026-20261111-030512.pdf');
  });
});
