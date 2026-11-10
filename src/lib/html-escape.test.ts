import { escapeHtml } from './html-escape';

describe('escapeHtml', () => {
  it('escapes the five characters', () => {
    expect(escapeHtml(`<img src=x onerror="alert('1')">&`)).toBe(
      '&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;',
    );
  });

  it('leaves ordinary text alone', () => {
    expect(escapeHtml('Metformin 500 mg')).toBe('Metformin 500 mg');
    expect(escapeHtml('')).toBe('');
  });
});
