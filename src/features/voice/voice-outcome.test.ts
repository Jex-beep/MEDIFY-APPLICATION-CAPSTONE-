import type { DoseCardState } from '@/data/types';
import { at, dose } from '@/domain/reminder-test-helpers';
import { VOICE_COPY } from '@/domain/voice-copy';

import { voiceOutcome } from './voice-outcome';

const NOW = at(20, 5);

const dueMetformin = () => dose({ n: 1, state: 'due', scheduledAt: at(20) });
const dueAmlodipine = () => dose({ n: 2, name: 'Amlodipine', dosage: '5 mg', state: 'due', scheduledAt: at(20) });
const lateMetformin = () =>
  dose({ n: 3, state: 'notConfirmed', scheduledAt: at(8), graceEndsAt: at(8, 15), lateDeadline: at(23) });

describe('voice outcome (it-12 D11, FR-45, FR-46)', () => {
  it('opens the confirmation prompt for the one due dose of the medicine heard', () => {
    const doses = [dueMetformin(), dueAmlodipine()];
    expect(voiceOutcome(['metformin'], doses, NOW)).toEqual({ kind: 'confirm', dose: doses[0] });
    expect(voiceOutcome(['amlodipine'], doses, NOW)).toEqual({ kind: 'confirm', dose: doses[1] });
  });

  it('opens the late prompt for a dose that was not confirmed in time and still can be', () => {
    const doses = [lateMetformin()];
    expect(voiceOutcome(['metformin'], doses, NOW)).toEqual({ kind: 'confirmLate', dose: doses[0] });
  });

  it('only ever answers "open a prompt" or "notice": nothing that writes', () => {
    const doses = [dueMetformin(), dueAmlodipine(), lateMetformin()];
    const said = ['metformin', 'amlodipine', 'skip metformin', 'undo amlodipine', 'yes I took it', 'confirm', ''];
    for (const phrase of said) {
      expect(['confirm', 'confirmLate', 'notice']).toContain(voiceOutcome([phrase], doses, NOW).kind);
    }
  });

  it('"yes", "confirm" or "I took it" alone open nothing', () => {
    const doses = [dueMetformin()];
    for (const phrase of ['yes', 'confirm', 'I took it', 'yes I took it']) {
      expect(voiceOutcome([phrase], doses, NOW)).toEqual({ kind: 'notice', message: VOICE_COPY.notHeard });
    }
  });

  it('does not choose between two doses of the same medicine that are both open', () => {
    const doses = [lateMetformin(), dueMetformin()];
    expect(voiceOutcome(['metformin'], doses, NOW)).toEqual({
      kind: 'notice',
      message: 'More than one dose of Metformin can be confirmed now. Tap the one you mean.',
    });
  });

  it('chooses the open dose when the medicine’s other doses cannot be confirmed', () => {
    const taken = dose({ n: 4, state: 'confirmed', scheduledAt: at(8), loggedAt: at(8, 3) });
    const later = dose({ n: 5, state: 'notYetOpen', scheduledAt: at(23) });
    const due = dueMetformin();
    expect(voiceOutcome(['metformin'], [taken, due, later], NOW)).toEqual({ kind: 'confirm', dose: due });
  });

  it.each<DoseCardState>(['notYetOpen', 'guardBlocked', 'loggedRecently', 'confirmed', 'confirmedLate', 'skipped'])(
    'opens nothing for a %s dose',
    (state) => {
      expect(voiceOutcome(['metformin'], [dose({ state })], NOW)).toEqual({
        kind: 'notice',
        message: 'No dose of Metformin can be confirmed right now. Its card shows why.',
      });
    },
  );

  it('opens nothing for a late dose whose time to confirm has passed', () => {
    const closed = dose({ state: 'notConfirmed', scheduledAt: at(8), lateDeadline: at(20) });
    expect(voiceOutcome(['metformin'], [closed], NOW).kind).toBe('notice');
  });

  it('two medicines heard: names them and opens nothing', () => {
    expect(voiceOutcome(['metformin and amlodipine'], [dueMetformin(), dueAmlodipine()], NOW)).toEqual({
      kind: 'notice',
      message: 'That could be Amlodipine or Metformin. Tap the one you mean.',
    });
  });

  it('a medicine that is not on today’s list is not heard', () => {
    expect(voiceOutcome(['losartan'], [dueMetformin()], NOW)).toEqual({ kind: 'notice', message: VOICE_COPY.notHeard });
    expect(voiceOutcome(['metformin'], [], NOW)).toEqual({ kind: 'notice', message: VOICE_COPY.notHeard });
  });

  it('a stopped medicine is not heard', () => {
    expect(voiceOutcome(['metformin'], [dose({ state: 'due', isActive: false })], NOW)).toEqual({
      kind: 'notice',
      message: VOICE_COPY.notHeard,
    });
  });

  it('a close-sounding name opens nothing', () => {
    expect(voiceOutcome(['met forming', 'metformi'], [dueMetformin()], NOW)).toEqual({
      kind: 'notice',
      message: VOICE_COPY.notHeard,
    });
  });
});
