import type { OutcomeCounts } from '@/data/record-types';
import { escapeHtml } from '@/lib/html-escape';
import { palette } from '@/theme/tokens';

import { OUTCOME_LABELS, OUTCOME_ORDER } from './record-copy';
import type { ReportModel, ReportTableRow } from './record-report';

/**
 * The printable A4 report (161 / 162). Blocking safety rules (D8): every dynamic string is
 * escaped, there is no script, a CSP forbids loading anything, the logo is static inline SVG,
 * and no font, image or other resource is fetched, so no data leaves the device.
 */

const C = {
  text: palette.light.text,
  muted: palette.light.textMuted,
  border: palette.light.border,
  surfaceMuted: palette.light.surfaceMuted,
  brand: palette.light.brandDark,
  accent: palette.light.accent,
  white: palette.light.surface,
  takenSoft: palette.light.takenSoft,
  takenStrong: palette.light.takenStrong,
  lateBorder: palette.light.lateBorder,
  lateSoft: palette.light.lateSoft,
  lateStrong: palette.light.lateStrong,
  skipped: palette.light.skippedStrong,
  alert: palette.light.alertBorder,
  alertStrong: palette.light.alertStrong,
} as const;

const SEGMENT_COLOURS: Readonly<Record<keyof OutcomeCounts, string>> = {
  onTime: C.takenStrong,
  late: C.lateBorder,
  skipped: C.skipped,
  notConfirmed: C.alert,
};

const LOGO =
  `<svg width="40" height="40" viewBox="0 0 36 36" role="img" aria-label="Medify">` +
  `<rect width="36" height="36" rx="10" fill="${C.brand}"/><circle cx="18" cy="9" r="3" fill="${C.white}"/>` +
  `<path d="M13 19a5 5 0 0 1 10 0v4H13z" fill="${C.accent}"/><path d="M13 23h10v4a5 5 0 0 1-10 0z" fill="${C.white}"/></svg>`;

const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">`;

const STYLE = `
@page { size: A4; margin: 16mm; }
* { box-sizing: border-box; }
body { margin: 0; color: ${C.text}; font: 11pt/1.45 -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; }
header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1px solid ${C.border}; padding-bottom: 10px; }
.brand { display: flex; align-items: center; gap: 8px; font-size: 18pt; font-weight: 700; color: ${C.brand}; }
.title { text-align: right; } .title h1 { margin: 0; font-size: 14pt; } .muted { color: ${C.muted}; font-size: 9pt; }
.facts { display: flex; gap: 24px; margin: 14px 0; } .facts div { flex: 1; } .facts strong { display: block; font-size: 11pt; }
.hero { display: flex; gap: 20px; align-items: center; background: ${C.takenSoft}; border-radius: 8px; padding: 14px 20px; }
.hero .pct { font-size: 28pt; font-weight: 700; color: ${C.takenStrong}; }
h2 { font-size: 12pt; margin: 18px 0 6px; }
table { width: 100%; border-collapse: collapse; font-size: 10pt; }
th { text-align: left; background: ${C.surfaceMuted}; color: ${C.muted}; font-weight: 600; padding: 5px 8px; }
td { padding: 6px 8px; border-bottom: 1px solid ${C.border}; } td.n, th.n { text-align: right; }
tr.total td { font-weight: 700; } .nc { color: ${C.alertStrong}; }
.bars { margin-top: 10px; } .bar-row { display: flex; align-items: center; gap: 8px; margin: 4px 0; font-size: 9pt; }
.bar-row .name { width: 25%; } .bar-row .pct { width: 10%; text-align: right; font-weight: 700; color: ${C.takenStrong}; }
.bar { flex: 1; display: flex; gap: 2px; height: 8px; } .bar span { display: block; height: 8px; border-radius: 2px; }
.legend { font-size: 8.5pt; color: ${C.muted}; margin-top: 4px; } .legend i { display: inline-block; width: 8px; height: 8px; border-radius: 4px; margin: 0 4px 0 10px; }
.pattern { background: ${C.lateSoft}; color: ${C.lateStrong}; border-radius: 6px; padding: 8px 12px; margin-top: 10px; font-size: 10pt; }
footer { margin-top: 24px; border-top: 1px solid ${C.border}; padding-top: 8px; font-size: 8.5pt; color: ${C.muted}; }
tr, .bar-row, .hero { break-inside: avoid; }
`;

const e = escapeHtml;

function bar(counts: OutcomeCounts): string {
  const total = OUTCOME_ORDER.reduce((sum, o) => sum + counts[o], 0);
  if (total === 0) return '<div class="bar"></div>';
  const segments = OUTCOME_ORDER.filter((o) => counts[o] > 0)
    .map((o) => `<span style="width:${((100 * counts[o]) / total).toFixed(2)}%;background:${SEGMENT_COLOURS[o]}"></span>`)
    .join('');
  return `<div class="bar">${segments}</div>`;
}

function row(r: ReportTableRow, cls = ''): string {
  return (
    `<tr class="${cls}"><td>${e(r.name)}</td><td class="n">${r.onTime}</td><td class="n">${r.late}</td>` +
    `<td class="n">${r.skipped}</td><td class="n${r.notConfirmed > 0 ? ' nc' : ''}">${r.notConfirmed}</td>` +
    `<td class="n">${e(r.percent)}</td></tr>`
  );
}

function notConfirmedSection(m: ReportModel): string {
  if (!m.notConfirmed) return '';
  const rows = m.notConfirmed.rows
    .map((r) => `<tr><td>${e(r.medicine)}</td><td>${e(r.day)}</td><td>${e(r.time)}</td></tr>`)
    .join('');
  const body =
    m.notConfirmed.rows.length === 0
      ? '<p>No doses were left unconfirmed in this period.</p>'
      : `<table><thead><tr><th>Medicine</th><th>Day</th><th>Scheduled time</th></tr></thead><tbody>${rows}</tbody></table>`;
  const more = m.notConfirmed.moreText ? `<p class="muted">${e(m.notConfirmed.moreText)}</p>` : '';
  return `<section><h2>Doses not confirmed</h2>${body}${more}</section>`;
}

/** The whole document. Safe to hand to a printer or a sandboxed frame as is. */
export function renderReportHtml(m: ReportModel): string {
  const legend = OUTCOME_ORDER.map((o) => `<i style="background:${SEGMENT_COLOURS[o]}"></i>${e(OUTCOME_LABELS[o])}`).join('');
  const bars = m.bars
    .map((b) => `<div class="bar-row"><span class="name">${e(b.name)}</span>${bar(b.counts)}<span class="pct">${e(b.percent)}</span></div>`)
    .join('');
  const pattern = m.pattern === null ? '' : `<div class="pattern">${e(m.pattern)}</div>`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">${CSP}
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(m.documentTitle)}</title><style>${STYLE}</style></head>
<body>
<header><div class="brand">${LOGO}<span>Medify</span></div>
<div class="title"><h1>${e(m.title)}</h1><div class="muted">${e(m.generated)}</div></div></header>
<div class="facts">${m.name === null ? '' : `<div><span class="muted">Name</span><strong>${e(m.name)}</strong></div>`}
<div><span class="muted">Period</span><strong>${e(m.periodLabel)}</strong></div>
<div><span class="muted">Medicines</span><strong>${e(m.medicinesLabel)}</strong></div></div>
<div class="hero"><div class="pct">${e(m.percent)}</div><div><strong>${e(m.headline)}</strong><div>${e(m.percentLine)}</div></div></div>
<section><h2>By medicine</h2>
<table><thead><tr><th>Medicine</th><th class="n">Taken</th><th class="n">Late</th><th class="n">Skipped</th><th class="n">Not confirmed</th><th class="n">On time</th></tr></thead>
<tbody>${m.table.map((r) => row(r)).join('')}${row(m.total, 'total')}</tbody></table>
<div class="bars">${bars}</div><div class="legend">${legend}</div></section>
${notConfirmedSection(m)}${pattern}
<section><h2>How to read this summary</h2><p class="muted">${e(m.howToRead)}</p></section>
<footer>${e(m.footer)}</footer>
</body></html>`;
}
