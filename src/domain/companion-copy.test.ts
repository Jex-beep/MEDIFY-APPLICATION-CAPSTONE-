import type { CompanionDose, CompanionDoseState, Notice, Pairing } from '@/data/companion-types';

import {
  acceptCopy,
  companionDoseChip,
  inviteSuccess,
  noticePrimaryName,
  noticeText,
  noticeTimeLabel,
  pairingDialogCopy,
  pairingStatusLabel,
  resumedMessage,
  sampleAlert,
  type PairingAction,
} from './companion-copy';

// Times use a non-breaking space ("8:00 pm"); compare with plain spaces.
const plain = (text: string | null) => (text ?? '').replace(/ /g, ' ');

const BASE = { id: 'n1', createdAt: new Date(2026, 8, 14, 20, 15), readAt: null, pairingId: 'p1' };
const DOSE = {
  primaryName: 'Rosa',
  medicationName: 'Metformin',
  dosage: '500 mg',
  scheduledAt: new Date(2026, 8, 14, 20, 0),
  timing: { kind: 'fixed', time: '20:00' } as const,
};
const notConfirmed = (over: Partial<Extract<Notice, { kind: 'doseNotConfirmed' }>> = {}): Notice => ({
  ...BASE,
  ...DOSE,
  kind: 'doseNotConfirmed',
  stage: 1,
  isUnverified: false,
  ...over,
});

/** Shared with server/src/alertCopy.test.js: the push and the card say the same. */
const ALERT_COPY_FIXTURE = {
  verified: {
    title: "Rosa hasn't confirmed Metformin",
    body: "Metformin 500 mg, due 8:00 pm, wasn't confirmed in time. You may want to check in with Rosa.",
  },
  unverified: {
    title: "Medify couldn't verify Rosa's Metformin",
    body: "Metformin 500 mg, due 8:00 pm, could not be verified. Rosa's phone hasn't synced, so it may have been taken. You may want to check in with Rosa.",
  },
  stage2Title: "Still not confirmed: Rosa hasn't confirmed Metformin",
  windowBody: "Metformin 500 mg, due this morning, wasn't confirmed in time. You may want to check in with Rosa.",
};

const ALL_NOTICES: Notice[] = [
  notConfirmed(),
  notConfirmed({ isUnverified: true, stage: 2 }),
  { ...BASE, ...DOSE, kind: 'doseConfirmedLate', confirmedAt: new Date(2026, 8, 14, 20, 40) },
  { ...BASE, kind: 'primarySuspended', primaryName: 'Ana', reason: 'deactivated' },
  { ...BASE, kind: 'primarySuspended', primaryName: 'Ana', reason: 'deletionRequested' },
  { ...BASE, kind: 'primarySuspended', primaryName: 'Ana', reason: 'adminDeactivated' },
  { ...BASE, kind: 'primaryResumed', primaryName: 'Ana' },
  { ...BASE, kind: 'companionSuspended', companionName: 'Miguel' },
  { ...BASE, kind: 'companionResumed', companionName: 'Miguel' },
  { ...BASE, kind: 'companionLeft', companionName: 'Miguel' },
  { id: 'u', kind: 'unreadable', createdAt: BASE.createdAt, readAt: null, pairingId: null },
];

describe('noticeText (D14)', () => {
  it('matches the server push copy for verified, unverified, stage 2 and window doses', () => {
    const verified = noticeText(notConfirmed());
    expect({ title: verified.title, body: plain(verified.body) }).toEqual(ALERT_COPY_FIXTURE.verified);
    const unverified = noticeText(notConfirmed({ isUnverified: true }));
    expect({ title: unverified.title, body: plain(unverified.body) }).toEqual(ALERT_COPY_FIXTURE.unverified);
    expect(noticeText(notConfirmed({ stage: 2 })).title).toBe(ALERT_COPY_FIXTURE.stage2Title);
    expect(noticeText(notConfirmed({ isUnverified: true, stage: 2 })).title).toBe(
      "Still not confirmed: Medify couldn't verify Rosa's Metformin",
    );
    const window = noticeText(notConfirmed({ timing: { kind: 'window', window: 'morning' } }));
    expect(plain(window.body)).toBe(ALERT_COPY_FIXTURE.windowBody);
    expect(plain(noticeText(notConfirmed({ timing: { kind: 'window', window: 'afternoon' } })).body)).toMatch(
      /due this afternoon/,
    );
    expect(plain(noticeText(notConfirmed({ timing: { kind: 'window', window: 'evening' } })).body)).toMatch(
      /due this evening/,
    );
  });

  it('describes a late confirmation', () => {
    const text = noticeText(ALL_NOTICES[2]);
    expect(text.title).toBe('Rosa has now confirmed the dose');
    expect(plain(text.body)).toBe('The 8:00 pm Metformin dose you were told about was confirmed at 8:40 pm.');
    const windowed = noticeText({ ...BASE, ...DOSE, timing: { kind: 'window', window: 'morning' }, kind: 'doseConfirmedLate', confirmedAt: new Date(2026, 8, 14, 11, 30) });
    expect(plain(windowed.body)).toBe('The morning Metformin dose you were told about was confirmed at 11:30 am.');
    const offline = noticeText({
      ...BASE,
      ...DOSE,
      kind: 'doseConfirmedLate',
      confirmedAt: new Date(2026, 8, 14, 20, 5),
      receivedOfflineAt: new Date(2026, 8, 14, 21, 30),
    });
    expect(plain(offline.body)).toBe(
      `The 8:00 pm Metformin dose you were told about was confirmed at 8:05 pm on Rosa's phone. The phone was offline, so this reached Medify at 9:30 pm.`,
    );
  });

  it('covers every suspension reason and companion kind', () => {
    expect(ALL_NOTICES.slice(3).map((n) => noticeText(n).title)).toEqual([
      "Ana has deactivated their account, so you won't get alerts for Ana's doses. If Ana signs in again, alerts resume.",
      "Ana has asked to delete their account, so you won't get alerts for Ana's doses.",
      "Ana's account isn't active, so you won't get alerts for Ana's doses.",
      "Ana's account is active again, so alerts for Ana's doses are back on.",
      "Miguel's account isn't active, so no one is told when you don't confirm a dose.",
      "Miguel's account is active again, so Miguel is told when you don't confirm a dose.",
      "Miguel stopped being your companion, so no one is told when you don't confirm a dose. You can ask someone else on Companions.",
      "Medify couldn't show this alert. Update the app, or check Companions.",
    ]);
  });

  it('never uses a gendered pronoun', () => {
    const texts = ALL_NOTICES.flatMap((n) => [noticeText(n).title, noticeText(n).body ?? '']);
    const actions: PairingAction[] = ['pause', 'end', 'cancelRequest', 'decline', 'leave'];
    const dialogs = actions.flatMap((a) => Object.values(pairingDialogCopy(a, 'Elena')).map(String));
    const all = [...texts, ...dialogs, ...acceptCopy('Elena').paragraphs].join(' ');
    expect(all).not.toMatch(/\b(her|his|she|he|him|hers)\b/i);
  });

  it('names the person a dose notice is about', () => {
    expect(noticePrimaryName(ALL_NOTICES[0])).toBe('Rosa');
    expect(noticePrimaryName(ALL_NOTICES[2])).toBe('Rosa');
    expect(noticePrimaryName(ALL_NOTICES[3])).toBeNull();
  });
});

describe('noticeTimeLabel', () => {
  it('says Today or the short date', () => {
    const now = new Date(2026, 10, 9, 21, 0);
    expect(plain(noticeTimeLabel(new Date(2026, 10, 9, 20, 15), now))).toBe('Today, 8:15 pm');
    expect(plain(noticeTimeLabel(new Date(2026, 10, 2, 20, 15), now))).toBe('Mon 2 Nov, 8:15 pm');
  });
});

describe('dialog copy (D14)', () => {
  it('has every dialog', () => {
    expect(pairingDialogCopy('pause', 'Miguel')).toEqual({
      title: 'Pause alerts to Miguel?',
      body: "Miguel won't be told about doses you don't confirm, and can't see your medicines, until you resume. Doses missed while paused are never sent later.",
      keepLabel: 'Keep alerts on',
      confirmLabel: 'Pause alerts',
      isDestructive: false,
    });
    expect(pairingDialogCopy('end', 'Miguel').title).toBe('End Miguel as your companion?');
    expect(pairingDialogCopy('end', 'Miguel').keepLabel).toBe('Keep Miguel');
    expect(pairingDialogCopy('cancelRequest', '0917 *** 4567').title).toBe('Cancel your request to 0917 *** 4567?');
    expect(pairingDialogCopy('cancelRequest', 'x').body).toBe("They won't see it any more.");
    expect(pairingDialogCopy('decline', 'Elena').body).toBe('Elena will see that you said no.');
    expect(pairingDialogCopy('leave', 'Elena').title).toBe('Stop looking out for Elena?');
    expect(pairingDialogCopy('leave', 'Elena').body).toMatch(/Elena will be told you stepped back\.$/);
    expect(acceptCopy('Elena').title).toBe('Before you accept');
    const sample = noticeText(sampleAlert('Elena'));
    expect(acceptCopy('Elena').paragraphs[0]).toContain(`"${sample.title}. ${sample.body}"`);
    expect(plain(acceptCopy('Elena').paragraphs[0])).toContain(
      "\"Elena hasn't confirmed Metformin. Metformin 500 mg, due 8:00 pm, wasn't confirmed in time. You may want to check in with Elena.\"",
    );
    expect(acceptCopy('Elena').paragraphs.slice(1)).toEqual([
      "You'll be able to see Elena's medicines, schedule and dose record, including doses from before you were paired. You can't change anything or record doses for Elena.",
      "Alerts appear in Medify and are also sent as a text message to your mobile number. A text message stays in your phone's inbox as plain text, so anyone who can read your messages could see it.",
      "If an alert says Medify couldn't verify a dose, Elena's phone hadn't synced, so the dose may have been taken.",
    ]);
    expect(acceptCopy('Elena').paragraphs.join(' ')).not.toMatch(/later version|today's doses/);
    expect(resumedMessage('Miguel')).toBe('Alerts to Miguel are on again.');
    expect(inviteSuccess('0917 *** 0011')).toBe('Request sent to 0917 *** 0011.');
  });
});

describe('status labels and dose chips', () => {
  const pairing = (over: Partial<Pairing>): Pairing => ({
    id: 'p',
    role: 'primary',
    status: 'active',
    counterpartName: 'Miguel',
    invitedPhone: null,
    invitedAt: new Date(),
    respondedAt: null,
    pausedAt: null,
    activeSince: null,
    isCounterpartActive: true,
    ...over,
  });

  it('labels a pairing in text, not colour alone', () => {
    expect(pairingStatusLabel(pairing({})).label).toBe('Active');
    expect(pairingStatusLabel(pairing({ status: 'paused' })).label).toBe('Paused');
    expect(pairingStatusLabel(pairing({ status: 'paused', role: 'companion' })).label).toBe('Alerts paused');
    expect(pairingStatusLabel(pairing({ isCounterpartActive: false })).label).toBe('Account not active');
  });

  it('labels every companion dose state', () => {
    const dose = (state: CompanionDoseState, at: Date | null): CompanionDose => ({
      id: 'd',
      medicationName: 'Metformin',
      dosage: '500 mg',
      scheduledAt: new Date(2026, 8, 14, 8),
      timing: { kind: 'fixed', time: '08:00' },
      state,
      at,
    });
    const t = new Date(2026, 8, 14, 8, 4);
    expect(plain(companionDoseChip(dose('taken', t)).label)).toBe('Taken 8:04 am');
    expect(plain(companionDoseChip(dose('takenLate', new Date(2026, 8, 14, 20, 40))).label)).toBe('Taken late 8:40 pm');
    expect(companionDoseChip(dose('skipped', t)).label).toBe('Skipped');
    expect(companionDoseChip(dose('notConfirmed', null))).toEqual({ label: 'Not confirmed', tone: 'alert' });
    expect(plain(companionDoseChip(dose('notYetOpen', new Date(2026, 8, 14, 20))).label)).toBe('Opens 8:00 pm');
    expect(companionDoseChip(dose('due', null))).toEqual({ label: 'Due now', tone: 'neutral' });
    expect(companionDoseChip(dose('taken', null)).label).toBe('Taken');
    expect(companionDoseChip(dose('takenLate', null)).label).toBe('Taken late');
    expect(companionDoseChip(dose('notYetOpen', null)).label).toBe('Not open yet');
  });
});

describe('deleted-account notices (it-7 D7, FR-06)', () => {
  const base = { id: 'n', createdAt: new Date(2026, 10, 11), readAt: null, pairingId: null };
  it('says the account was deleted, for both sides', () => {
    expect(noticeText({ ...base, kind: 'primaryDeleted', primaryName: 'Dante Cruz' } as Notice)).toEqual({
      title: "Dante Cruz's account has been deleted, so you will no longer get alerts for their doses.",
      body: null,
    });
    expect(noticeText({ ...base, kind: 'companionDeleted', companionName: 'Miguel' } as Notice).title).toBe(
      "Miguel's account has been deleted, so they are no longer your companion. You can ask someone else on Companions.",
    );
  });
});
