import { utf8Length } from '@/lib/ics/ics-format';
import { addDayKey, components, expandDaily, prop, unescapeText, unfold } from '@/lib/ics/test-parse';
import { zonedParts, zonedToUtc } from '@/lib/ics/zoned-time';
import { fromDayKey } from '@/lib/dates';

import { everyRegimen, fixed, medicine, NOW, TZ, version } from './calendar-fixtures';
import { buildIcs, formatDuration } from './calendar-ics';
import { planCalendar } from './calendar-plan';
import { scheduledAtFor } from './dose-rules';
import { filterDosesForDay, generateDay } from './regimen';

const build = (medicines = everyRegimen()) =>
  buildIcs({ specs: planCalendar({ medicines, now: NOW, timeZone: TZ }), timeZone: TZ, now: NOW });

const pad = (n: number) => String(n).padStart(2, '0');

describe('buildIcs (it-8 D3)', () => {
  it('balances BEGIN and END and has one VTIMEZONE matching every DTSTART', () => {
    const lines = unfold(build());
    const begins = lines.filter((l) => l.startsWith('BEGIN:')).map((l) => l.slice(6));
    const ends = lines.filter((l) => l.startsWith('END:')).map((l) => l.slice(4));
    expect([...begins].sort()).toEqual([...ends].sort());
    expect(lines[0]).toBe('BEGIN:VCALENDAR');
    expect(lines[lines.length - 1]).toBe('END:VCALENDAR');
    const zones = components(build(), 'VTIMEZONE');
    expect(zones).toHaveLength(1);
    expect(prop(zones[0], 'TZID')?.value).toBe(TZ);
    const events = components(build(), 'VEVENT');
    expect(events.length).toBeGreaterThan(0);
    events.forEach((e) => expect(prop(e, 'DTSTART')?.params.TZID).toBe(TZ));
  });

  it('gives every event the required properties and an alarm', () => {
    const text = build();
    components(text, 'VEVENT').forEach((event) => {
      ['UID', 'DTSTAMP', 'DTSTART', 'DURATION', 'SUMMARY', 'RRULE', 'TRANSP', 'SEQUENCE'].forEach((name) =>
        expect(prop(event, name)).toBeDefined(),
      );
      expect(prop(event, 'TRANSP')?.value).toBe('TRANSPARENT');
      expect(event.some((p) => p.name === 'BEGIN' && p.value === 'VALARM')).toBe(true);
      const until = /UNTIL=([^;]+)/.exec(prop(event, 'RRULE')?.value ?? '');
      if (until) expect(until[1]).toMatch(/^\d{8}T\d{6}Z$/);
    });
    expect(components(text, 'VALARM')).toHaveLength(components(text, 'VEVENT').length);
  });

  it('round-trips a hard medicine name exactly', () => {
    const name = 'Lola\'s "Vitamin" C; 1,000 mg\nwith food \\ water';
    const text = build([medicine('m', [version('v', '2026-10-01T00:00:00Z', { type: 'daily', slots: [fixed('s', '21:00')] })], { name, dosage: '' })]);
    const [event] = components(text, 'VEVENT');
    expect(unescapeText(prop(event, 'SUMMARY')?.value ?? '')).toBe(name);
  });

  it('keeps every physical line within 75 octets with CRLF only', () => {
    const text = build();
    expect(text.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    text.split('\r\n').forEach((line) => expect([...line].reduce((n, ch) => n + utf8Length(ch), 0)).toBeLessThanOrEqual(75));
  });

  it('an empty schedule is still a valid calendar', () => {
    const text = buildIcs({ specs: [], timeZone: TZ, now: NOW });
    expect(text.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(components(text, 'VEVENT')).toEqual([]);
  });

  it('writes durations', () => {
    expect(formatDuration(15)).toBe('PT15M');
    expect(formatDuration(300)).toBe('PT5H');
    expect(formatDuration(90)).toBe('PT1H30M');
    expect(formatDuration(0)).toBe('PT0M');
  });
});

describe('the file matches what Today generates (cross-check)', () => {
  const medicines = everyRegimen();
  const today = zonedParts(NOW, TZ).dayKey;
  const from = addDayKey(today, 1);
  const to = addDayKey(today, 21);

  function fromFile(): Set<string> {
    const set = new Set<string>();
    for (const event of components(build(medicines), 'VEVENT')) {
      const start = prop(event, 'DTSTART')?.value ?? '';
      const rule = (prop(event, 'RRULE')?.value ?? '').replace(/^RRULE:/, '');
      const hhmm = `${start.slice(9, 11)}:${start.slice(11, 13)}`;
      const days = expandDaily(start, rule, from, to, (k, t) => zonedToUtc(k, `${t}:00`, TZ));
      const summary = unescapeText(prop(event, 'SUMMARY')?.value ?? '');
      days.forEach((day) => set.add(`${summary}|${day}|${hhmm}`));
    }
    return set;
  }

  function fromApp(): Set<string> {
    const set = new Set<string>();
    for (let key = from; key <= to; key = addDayKey(key, 1)) {
      const day = fromDayKey(key);
      for (const med of medicines) {
        const generated = generateDay(med, day);
        if (!generated) continue;
        const candidates = generated.schedules.map((schedule) => ({ schedule, hasEvent: false }));
        for (const { schedule } of filterDosesForDay(med, generated, day, candidates)) {
          const at = scheduledAtFor(schedule, day);
          const summary = `${med.name} ${generated.medication.dosage}`;
          set.add(`${summary}|${key}|${pad(at.getHours())}:${pad(at.getMinutes())}`);
        }
      }
    }
    return set;
  }

  it('gives the same (medicine, day, time) set for 21 days of every regimen type', () => {
    const file = fromFile();
    expect(file.size).toBeGreaterThan(50);
    expect([...file].sort()).toEqual([...fromApp()].sort());
  });
});
