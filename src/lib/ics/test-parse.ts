// Test-only iCalendar reader (it-8 D8; excluded from coverage). Just enough of RFC 5545 to
// check Medify's own files: unfolding, NAME;PARAMS:VALUE, TEXT unescaping and daily RRULEs.

export interface IcsProperty {
  name: string;
  params: Record<string, string>;
  value: string;
}

/** Physical lines back into content lines (CRLF followed by one space joins). */
export function unfold(text: string): string[] {
  return text.replace(/\r\n /g, '').split('\r\n').filter((line) => line !== '');
}

export function parseLine(line: string): IcsProperty {
  const colon = line.indexOf(':');
  const head = line.slice(0, colon);
  const [name, ...paramParts] = head.split(';');
  const params = Object.fromEntries(
    paramParts.map((p) => {
      const eq = p.indexOf('=');
      return [p.slice(0, eq), p.slice(eq + 1)];
    }),
  );
  return { name, params, value: line.slice(colon + 1) };
}

export function unescapeText(value: string): string {
  return value.replace(/\\([\\;,nN])/g, (_match, ch: string) => (ch === 'n' || ch === 'N' ? '\n' : ch));
}

/** Every component of `type` as its own property list (nested components included inline). */
export function components(text: string, type: string): IcsProperty[][] {
  const out: IcsProperty[][] = [];
  let current: IcsProperty[] | null = null;
  for (const property of unfold(text).map(parseLine)) {
    if (property.name === 'BEGIN' && property.value === type) current = [];
    else if (property.name === 'END' && property.value === type && current) {
      out.push(current);
      current = null;
    } else if (current) current.push(property);
  }
  return out;
}

export function prop(list: readonly IcsProperty[], name: string): IcsProperty | undefined {
  return list.find((p) => p.name === name);
}

const pad = (n: number) => String(n).padStart(2, '0');

export function addDayKey(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

function parseUtc(value: string): number {
  const n = (from: number, to: number) => Number(value.slice(from, to));
  return Date.UTC(n(0, 4), n(4, 6) - 1, n(6, 8), n(9, 11), n(11, 13), n(13, 15));
}

/**
 * Days ("yyyy-mm-dd") on which a FREQ=DAILY event with DTSTART `start` ("yyyymmddThhmmss")
 * occurs, from `fromKey` to `toKey`. UNTIL is compared with each occurrence's instant from
 * `toUtc`, so the caller supplies the zone conversion.
 */
export function expandDaily(
  start: string,
  rrule: string,
  fromKey: string,
  toKey: string,
  toUtc: (dayKey: string, hhmm: string) => Date,
): string[] {
  const rule: Record<string, string> = Object.fromEntries(rrule.split(';').map((part) => part.split('=')));
  if (rule.FREQ !== 'DAILY') throw new Error(`Unsupported RRULE ${rrule}`);
  const interval = Number(rule.INTERVAL ?? 1);
  const until = rule.UNTIL ? parseUtc(rule.UNTIL) : Infinity;
  const startKey = `${start.slice(0, 4)}-${start.slice(4, 6)}-${start.slice(6, 8)}`;
  const hhmm = `${start.slice(9, 11)}:${start.slice(11, 13)}`;
  const days: string[] = [];
  for (let key = startKey; key <= toKey; key = addDayKey(key, interval)) {
    if (toUtc(key, hhmm).getTime() > until) break;
    if (key >= fromKey) days.push(key);
  }
  return days;
}
