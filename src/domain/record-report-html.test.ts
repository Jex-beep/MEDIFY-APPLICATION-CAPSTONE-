import { buildReportModel, type ReportInput } from './record-report';
import { renderReportHtml } from './record-report-html';
import { CONTEXT, historyRow, summary157 } from './test-helpers';

const FILE_NAME = 'Medify-record-Rosa-14-20-Sep-2026-20260921-081512.pdf';

const notConfirmed = [
  historyRow({ day: '2026-09-17', localTime: '20:00', outcome: 'notConfirmed' }),
  historyRow({ day: '2026-09-19', localTime: '09:00', outcome: 'notConfirmed', medicationName: 'Amlodipine' }),
];

const input = (over: Partial<ReportInput> = {}): ReportInput => ({
  context: CONTEXT,
  summary: summary157(),
  notConfirmed,
  notConfirmedTotal: 2,
  options: { includeNotConfirmed: true, includePeriods: true },
  fileName: FILE_NAME,
  ...over,
});

describe('renderReportHtml', () => {
  const html = renderReportHtml(buildReportModel(input()));

  it('is A4, locked down by CSP, with no script and no URL', () => {
    expect(html).toContain('size: A4');
    expect(html).toContain(
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">`,
    );
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/https?:\/\//i);
    expect(html).not.toMatch(/\bsrc=/i);
    expect(html).toContain('<title>Medify-record-Rosa-14-20-Sep-2026-20260921-081512</title>');
  });

  it('escapes user input everywhere', () => {
    const evil = '<img src=x onerror=alert(1)>';
    const out = renderReportHtml(
      buildReportModel(
        input({
          context: { ...CONTEXT, displayName: `"${evil}` },
          summary: { ...summary157(), byMedicine: [{ ...summary157().byMedicine[0], name: evil }] },
          notConfirmed: [{ ...notConfirmed[0], medicationName: evil }],
        }),
      ),
    );
    expect(out).not.toContain(evil);
    expect(out).not.toContain('<img');
    expect(out).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(out).toContain('&quot;&lt;img');
  });

  it.each(['<b>x</b>', '"><img src=x onerror=alert(1)>'])('a medicine named %s prints literally', (name) => {
    const s = summary157();
    const out = renderReportHtml(
      buildReportModel(
        input({
          summary: { ...s, byMedicine: [{ ...s.byMedicine[0], name }] },
          notConfirmed: [{ ...notConfirmed[0], medicationName: name }],
        }),
      ),
    );
    const escaped = name.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    expect(out).not.toContain(name);
    expect(out).toContain(`<td>${escaped}</td>`);
    expect(out).toContain(`<span class="name">${escaped}</span>`);
    expect(out).not.toMatch(/<b>|<img/);
  });

  it('toggling the options removes their sections', () => {
    const plain = renderReportHtml(
      buildReportModel(input({ options: { includeNotConfirmed: false, includePeriods: false } })),
    );
    expect(plain).not.toContain('Doses not confirmed');
    expect(plain).not.toContain('Most unconfirmed doses');
    expect(html).toContain('Doses not confirmed');
    expect(html).toContain('Most unconfirmed doses');
  });

  it('says so when nothing was left unconfirmed, and the footer has no pronoun', () => {
    const none = renderReportHtml(buildReportModel(input({ notConfirmed: [], notConfirmedTotal: 0 })));
    expect(none).toContain('No doses were left unconfirmed in this period.');
    const footer = /<footer>(.*)<\/footer>/.exec(html)?.[1] ?? '';
    expect(footer).toContain('Prepared by Rosa');
    expect(footer).not.toMatch(/\b(her|his|their|she|he)\b/i);
  });
});
