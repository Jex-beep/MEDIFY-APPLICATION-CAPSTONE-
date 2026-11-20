import { periodOf } from '@/domain/dose-rules';
import { queryHistory, summarize, trendBuckets } from '@/domain/record-aggregate';
import { outcomeFromCardState } from '@/domain/record-outcome';
import { daysIn, type DayRange } from '@/domain/record-range';
import { fromDayKey, toDayKey } from '@/lib/dates';

import type { CompanionDose, PersonView } from '../companion-types';
import type { MissedReport } from '../missed-report-types';
import type {
  DoseOutcome,
  HistoryPage,
  HistoryQuery,
  HistoryRow,
  RecordContext,
  RecordScope,
  RecordSummary,
  TrendBucket,
  TrendSeries,
} from '../record-types';
import type { Clock, RecordRepository } from '../repository';
import { ReadError } from '../supabase/read-error';
import {
  accessLostMessage,
  assertPairing,
  assertRange,
  assertTrend,
  assertWeekStart,
  checkHistoryQuery,
} from '../supabase/record-errors';
import type { DayKey, DoseView, Medicine } from '../types';

import { buildDayViews } from './build-day';
import type { MockCompanionStore } from './mock-companion-store';
import { MockMissedReports } from './mock-missed-report';
import { hhmm, intakeRow } from './mock-record-rows';
import type { MockStore } from './mock-store';
import { MOCK_TIMEZONE } from './mock-timezone';

const COMPANION_OUTCOMES: Partial<Record<CompanionDose['state'], DoseOutcome>> = {
  taken: 'onTime',
  takenLate: 'late',
  skipped: 'skipped',
  notConfirmed: 'notConfirmed',
};

const isScheduled = (m: Medicine) => m.versions.some((v) => v.regimen.type !== 'asNeeded');

/**
 * The mock Record (it-6 D5). Self scope plays the server from the shared dose store, day by
 * day, with the same card states as Today, so a confirm on Today moves these counts at once.
 * Companion scope uses the companion store's view of today only (a mock limitation).
 */
export class MockRecordRepository implements RecordRepository {
  private readonly store: MockStore;
  private readonly companions: MockCompanionStore;
  private readonly clock: Clock;
  private readonly reports = new MockMissedReports();

  constructor(store: MockStore, companions: MockCompanionStore, clock: Clock) {
    this.store = store;
    this.companions = companions;
    this.clock = clock;
  }

  async context(scope: RecordScope): Promise<RecordContext> {
    await Promise.resolve();
    const today = toDayKey(this.clock.now());
    if (scope.kind === 'companion') {
      const person = this.person(scope.pairingId);
      return {
        displayName: person.name,
        timezone: MOCK_TIMEZONE,
        localToday: today,
        earliestDay: person.doses.length > 0 ? today : null,
        medicines: person.medicines.map((m) => ({ id: m.id, name: m.name, dosage: m.dosage, isStopped: false })),
      };
    }
    const data = this.store.get();
    // Medicines with scheduled doses, or with an intake that still stands (it-9 D6).
    const intakes = this.intakeRows(scope);
    const intakeDays = intakes.map((r) => r.day);
    const taken = new Set(intakes.map((r) => r.medicationId));
    const scheduled = data.medicines.filter((m) => isScheduled(m) || taken.has(m.id));
    const starts = [
      ...data.medicines.filter(isScheduled).map((m) => toDayKey(new Date(m.versions[0].effectiveFrom))),
      ...intakeDays,
    ].sort();
    return {
      displayName: data.profile.displayName,
      timezone: MOCK_TIMEZONE,
      localToday: today,
      earliestDay: starts[0] ?? null,
      medicines: [...scheduled]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((m) => ({ id: m.id, name: m.name, dosage: m.dosage, isStopped: m.stoppedAt !== null })),
    };
  }

  async summary(scope: RecordScope, from: DayKey, to: DayKey): Promise<RecordSummary> {
    await Promise.resolve();
    assertRange(from, to);
    const now = this.clock.now();
    const dosage = (id: string) => this.store.get().medicines.find((m) => m.id === id)?.dosage;
    return summarize(this.rows(scope, { from, to }), { from, to }, `${toDayKey(now)}T${hhmm(now)}`, dosage);
  }

  async history(scope: RecordScope, query: HistoryQuery): Promise<HistoryPage> {
    await Promise.resolve();
    checkHistoryQuery(query);
    // History alone lists as-needed intakes; summary and trend never see them.
    return queryHistory([...this.rows(scope, query), ...this.intakeRows(scope)], query);
  }

  async trend(from: DayKey, to: DayKey, bucket: TrendBucket): Promise<TrendSeries[]> {
    await Promise.resolve();
    assertTrend(from, to, bucket);
    return trendBuckets(this.rows({ kind: 'self' }, { from, to }), { from, to }, bucket);
  }

  /** The user's own last complete week only, with the live not-confirmed count (it-14 D4). */
  async missedReport(): Promise<MissedReport | null> {
    await Promise.resolve();
    return this.reports.current(this.clock.now(), (week) =>
      this.rows({ kind: 'self' }, week).filter((r) => r.outcome === 'notConfirmed').length,
    );
  }

  async markMissedReportRead(weekStart: DayKey): Promise<void> {
    await Promise.resolve();
    assertWeekStart(weekStart);
    this.reports.markRead(weekStart, this.clock.now());
  }

  subscribe(listener: () => void): () => void {
    const offStore = this.store.subscribe(listener);
    const offCompanions = this.companions.subscribe(listener);
    return () => {
      offStore();
      offCompanions();
    };
  }

  private rows(scope: RecordScope, range: DayRange): HistoryRow[] {
    if (scope.kind === 'companion') return this.companionRows(this.person(scope.pairingId), range);
    const now = this.clock.now();
    const today = toDayKey(now);
    const data = this.store.get();
    return daysIn(range)
      .filter((day) => day <= today)
      .flatMap((day) =>
        buildDayViews(data, fromDayKey(day), now)
          .filter((v) => !v.medication.isAsNeeded)
          .flatMap((v) => this.rowFrom(v)),
      );
  }

  /** Intakes that still stand, for the person's own record (the mock has no companion history). */
  private intakeRows(scope: RecordScope): HistoryRow[] {
    if (scope.kind === 'companion') return [];
    const data = this.store.get();
    return data.intakes.flatMap((intake) => {
      const medicine = data.medicines.find((m) => m.id === intake.medicationId);
      return medicine && intake.withdrawnAt === null ? [intakeRow(intake, medicine)] : [];
    });
  }

  private rowFrom(view: DoseView): HistoryRow[] {
    const outcome = outcomeFromCardState(view.state);
    if (!outcome) return [];
    const day = toDayKey(view.scheduledAt);
    const withdrawn = this.store
      .get()
      .events.filter(
        (e) => e.status === 'withdrawn' && e.scheduleId === view.schedule.id && toDayKey(new Date(e.scheduledFor)) === day,
      )
      .map((e) => new Date(e.recordedAt))
      .sort((a, b) => b.getTime() - a.getTime())[0];
    const isTaken = outcome === 'onTime' || outcome === 'late';
    const { timing } = view.schedule;
    return [
      {
        id: view.id,
        medicationId: view.medication.id,
        medicationName: view.medication.name,
        dosage: view.medication.dosage,
        form: view.medication.form,
        day,
        localTime: hhmm(view.scheduledAt),
        window: timing.kind === 'window' ? timing.window : null,
        period: view.period,
        outcome,
        confirmedDay: isTaken && view.loggedAt ? toDayKey(view.loggedAt) : null,
        confirmedTime: isTaken && view.loggedAt ? hhmm(view.loggedAt) : null,
        skippedTime: outcome === 'skipped' && view.loggedAt ? hhmm(view.loggedAt) : null,
        withdrawnTime: withdrawn ? hhmm(withdrawn) : null,
      },
    ];
  }

  private person(pairingId: string): PersonView {
    assertPairingId(pairingId);
    const data = this.companions.get();
    const pairing = data.pairings.find((p) => p.id === pairingId && p.role === 'companion');
    const person = data.people[pairingId];
    if (!pairing || pairing.status !== 'active' || !pairing.isCounterpartActive || !person) {
      throw new ReadError('accessLost', accessLostMessage(pairing?.counterpartName ?? undefined));
    }
    return { pairingId, ...person };
  }

  private companionRows(person: PersonView, range: DayRange): HistoryRow[] {
    return person.doses.flatMap((d) => {
      const outcome = COMPANION_OUTCOMES[d.state];
      const day = toDayKey(d.scheduledAt);
      if (!outcome || day < range.from || day > range.to) return [];
      const medicine = person.medicines.find((m) => m.name === d.medicationName);
      const at = d.at && outcome !== 'notConfirmed' ? d.at : null;
      return [
        {
          id: d.id,
          medicationId: medicine?.id ?? d.medicationName,
          medicationName: d.medicationName,
          dosage: d.dosage,
          form: medicine?.form ?? '',
          day,
          localTime: hhmm(d.scheduledAt),
          window: d.timing.kind === 'window' ? d.timing.window : null,
          period: d.timing.kind === 'window' ? d.timing.window : periodOf(d.scheduledAt),
          outcome,
          confirmedDay: at && outcome !== 'skipped' ? toDayKey(at) : null,
          confirmedTime: at && outcome !== 'skipped' ? hhmm(at) : null,
          skippedTime: at && outcome === 'skipped' ? hhmm(at) : null,
          withdrawnTime: null,
        },
      ];
    });
  }
}

/** Mock pairing ids are not uuids; only an empty id is refused (as lost access) before the lookup. */
function assertPairingId(pairingId: string): void {
  if (pairingId.length === 0) assertPairing(pairingId);
}
