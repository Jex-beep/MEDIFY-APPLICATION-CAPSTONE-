import { apkUrl } from './apk-link';

describe('apkUrl (it-8 D10)', () => {
  it('accepts an https URL', () => {
    expect(apkUrl('https://example.com/medify.apk')).toBe('https://example.com/medify.apk');
    expect(apkUrl('  https://example.com/a.apk ')).toBe('https://example.com/a.apk');
  });

  it.each(['http://example.com/a.apk', 'javascript:alert(1)', '', '   ', 'not a url', undefined])(
    'gives null for %p',
    (raw) => {
      expect(apkUrl(raw)).toBeNull();
    },
  );
});
