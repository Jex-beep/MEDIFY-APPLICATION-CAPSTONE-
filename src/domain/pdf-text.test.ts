import { toPdfText, WINANSI } from './pdf-text';

describe('toPdfText', () => {
  it('keeps the characters the PDF fonts have', () => {
    expect(toPdfText('Peña José – a·b ’x’ “y” €5')).toBe('Peña José – a·b ’x’ “y” €5');
    expect(WINANSI.size).toBe(95 + 96 + 27);
  });

  it('turns odd spaces, controls and hyphens into plain ones', () => {
    expect(toPdfText('8:00 pm x')).toBe('8:00 pm x');
    expect(toPdfText('a\n\tb\r\nc')).toBe('a b c');
    expect(toPdfText('a‑b−c')).toBe('a-b-c');
  });

  it('drops emoji and joiners, strips marks, and uses ? for the rest', () => {
    expect(toPdfText('Rosa 💊🌸')).toBe('Rosa ');
    expect(toPdfText('a👩‍👩‍👧b')).toBe('ab');
    expect(toPdfText('❤️x')).toBe('?x');
    expect(toPdfText('ā ğ')).toBe('a g');
    expect(toPdfText('王')).toBe('?');
    expect(toPdfText('Медведев')).toBe('????????');
    expect(toPdfText('')).toBe('');
  });

  it('composes decomposed input, so e plus an accent stays é', () => {
    expect(toPdfText('José')).toBe('José');
  });
});
