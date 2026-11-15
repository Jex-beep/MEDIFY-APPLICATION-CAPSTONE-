import type { AttentionItem } from '@/data/offline/offline-types';
import type { DoseView } from '@/data/types';

import {
  attentionBody,
  attentionTitle,
  OFFLINE_COPY,
  pendingLine,
  queueLabel,
  queuedAnnouncement,
  savedAtLine,
  signOutWarningBody,
  waitingLine,
} from './offline-copy';

const plain = (text: string) => text.replace(/ | /g, ' ');
const at = (h: number, m = 0) => new Date(2026, 10, 15, h, m);

const dose = (timing: DoseView['schedule']['timing']) =>
  ({
    id: 'd1',
    medication: { name: 'Metformin', dosage: '500 mg' },
    schedule: { id: 'd1', medicationId: 'm1', timing },
    scheduledAt: at(8),
  }) as unknown as DoseView;

const item = (over: Partial<AttentionItem> = {}): AttentionItem => ({
  requestId: 'r1',
  doseId: 'd1',
  action: 'confirm',
  actedAt: at(8, 5).toISOString(),
  label: 'Metformin 500 mg, 8:00 am',
  kind: 'refused',
  code: 'MDG01',
  ...over,
});

describe('offline copy (it-11)', () => {
  it('labels a dose by name, strength and time or window', () => {
    expect(plain(queueLabel(dose({ kind: 'fixed', time: '08:00' })))).toBe('Metformin 500 mg, 8:00 am');
    expect(queueLabel(dose({ kind: 'window', window: 'evening' }))).toBe('Metformin 500 mg, evening');
  });

  it('never says a waiting dose was saved to Medify', () => {
    const pending = { action: 'confirm' as const, at: at(8, 5), canUndo: true };
    expect(plain(pendingLine(pending))).toBe(
      'Taken at 8:05 am, saved on this phone. It will be sent to Medify when you are back online.',
    );
    expect(pendingLine({ ...pending, action: 'skip' })).toMatch(/^Skipped/);
    expect(queuedAnnouncement(dose({ kind: 'fixed', time: '08:00' }), pending)).toContain('on this phone');
    expect(queuedAnnouncement(dose({ kind: 'fixed', time: '08:00' }), { ...pending, action: 'skip' })).toContain('skipped');
    expect(OFFLINE_COPY.waitingChip).toBe('Waiting to sync');
  });

  it('counts and the saved time', () => {
    expect(waitingLine(1)).toBe('1 confirmation is waiting to be sent to Medify.');
    expect(waitingLine(3)).toBe('3 confirmations are waiting to be sent to Medify.');
    expect(plain(savedAtLine(at(8, 2)))).toBe('Showing the list saved at 8:02 am.');
    expect(savedAtLine(null)).toBe(OFFLINE_COPY.noSavedList);
    expect(signOutWarningBody(2)).toContain('stay on this phone');
  });

  it('explains a refusal and a dose already logged elsewhere', () => {
    expect(attentionTitle(item())).toBe('Metformin 500 mg, 8:00 am: your confirmation was not saved');
    expect(plain(attentionBody(item()))).toBe(
      'You tapped at 8:05 am on this phone. This medicine was already logged around that time, so a second entry was not added. Check this dose on Today.',
    );
    expect(attentionBody(item({ code: 'ZZZ', action: 'skip' }))).toContain('Medify could not save it.');
    expect(attentionTitle(item({ action: 'skip' }))).toContain('skip');
    const logged = item({ kind: 'alreadyRecorded', code: 'MDS02', detail: at(8, 10).toISOString() });
    expect(attentionTitle(logged)).toBe('Metformin 500 mg, 8:00 am: already logged');
    expect(plain(attentionBody(logged))).toContain('already logged at 8:10 am on another device');
    expect(attentionBody({ ...logged, detail: undefined })).toContain('already logged on another device');
  });
});
