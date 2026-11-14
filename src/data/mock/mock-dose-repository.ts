import { startOfDay } from '@/domain/dose-rules';
import { addDays, fromDayKey, isValidDayKey } from '@/lib/dates';
import { formatTime } from '@/lib/format';

import type { DoseRepository } from '../repository';
import type {
  DayDoses,
  DoseErrorCode,
  DoseEvent,
  DoseEventStatus,
  DoseView,
  Result,
} from '../types';

import { activeGuard, buildDayViews, medicineForDose, parseDoseId } from './build-day';
import { buildCompanionScenario } from './companion-scenarios';
import type { ScenarioClock } from './mock-clock';
import { MockCompanionStore } from './mock-companion-store';
import { MockStore } from './mock-store';
import { buildScenario, type ScenarioName } from './scenarios';

/** A dose write, so the mock supply can follow the log exactly (it-5 D2/D9). */
export interface DoseRecorded {
  medicationId: string;
  doseId: string;
  status: DoseEventStatus;
}

const STOPPED_MESSAGE =
  'This medicine has been stopped, so this dose can no longer be recorded.';

function fail(code: DoseErrorCode, message: string): Result<DoseView> {
  return { ok: false, error: { code, message } };
}

function alreadyLogged(view: DoseView): Result<DoseView> {
  const time = view.loggedAt ? formatTime(view.loggedAt) : 'earlier';
  return fail(
    'ALREADY_RECORDED',
    `This dose was already logged at ${time}. You do not need to take it again.`,
  );
}

/**
 * In-memory stand-in for the server. It decides each dose's state and enforces
 * duplicate-dose protection (D6). Events are append-only; the store is replaced on each write.
 * Shares its `MockStore` with the medicine repository.
 */
export class MockDoseRepository implements DoseRepository {
  private eventSeq = 0;
  private scenarioName: ScenarioName | null;
  private readonly clock: ScenarioClock;
  private readonly store: MockStore;
  /** The companion store's active-since (D15); none means no companion claim on any card. */
  private readonly companionActiveSince: () => Date | undefined;
  /** The day scenarios resolve against; fixed in tests so midnight cannot split a test. */
  private readonly scenarioDay: () => Date;
  private readonly onDoseRecorded: (event: DoseRecorded) => void;

  constructor(
    clock: ScenarioClock,
    store: MockStore,
    scenarioName: ScenarioName | null = null,
    companionActiveSince: () => Date | undefined = () => undefined,
    scenarioDay: () => Date = () => startOfDay(new Date()),
    onDoseRecorded: (event: DoseRecorded) => void = () => {},
  ) {
    this.clock = clock;
    this.store = store;
    this.scenarioName = scenarioName;
    this.companionActiveSince = companionActiveSince;
    this.scenarioDay = scenarioDay;
    this.onDoseRecorded = onDoseRecorded;
    this.clock.reset(store.get().baseTime);
  }

  /** A repository with its own store, loaded with a named scenario. */
  static forScenario(
    clock: ScenarioClock,
    name: ScenarioName,
    day: Date = startOfDay(new Date()),
  ): MockDoseRepository {
    const store = new MockStore(buildScenario(name, day));
    const companions = new MockCompanionStore(buildCompanionScenario(name, day));
    return new MockDoseRepository(clock, store, name, () => companions.companionActiveSince(), () => day);
  }

  /** Name of the loaded scenario, or null for custom test data. */
  currentScenario(): ScenarioName | null {
    return this.scenarioName;
  }

  /** Switches to another scenario and restarts the clock at its base time. */
  loadScenario(name: ScenarioName): void {
    this.scenarioName = name;
    const data = buildScenario(name, this.scenarioDay());
    this.clock.reset(data.baseTime);
    this.store.replace(data);
  }

  /** Read-only view of the event log, for tests and debugging. */
  getEvents(): readonly DoseEvent[] {
    return this.store.get().events;
  }

  async getDay(date: Date): Promise<DayDoses> {
    await Promise.resolve();
    const day = startOfDay(date);
    const data = this.store.get();
    return {
      date: day,
      profile: data.profile,
      doses: buildDayViews(data, day, this.clock.now(), this.companionActiveSince()),
    };
  }

  /** Every local day the period touches, built as Today builds it (it-10 D1). */
  async listBetween(from: Date, to: Date): Promise<DoseView[]> {
    await Promise.resolve();
    const data = this.store.get();
    const now = this.clock.now();
    const days: Date[] = [];
    for (let day = startOfDay(from); day.getTime() < to.getTime(); day = addDays(day, 1)) days.push(day);
    return days
      .flatMap((day) => buildDayViews(data, day, now, this.companionActiveSince()))
      .filter((d) => d.scheduledAt.getTime() >= from.getTime() && d.scheduledAt.getTime() < to.getTime());
  }

  async confirm(doseId: string, opts: { late: boolean }): Promise<Result<DoseView>> {
    await Promise.resolve();
    const now = this.clock.now();
    const view = this.findView(doseId, now);
    if (!view || !view.medication.isActive) return this.notFound(doseId);

    switch (view.state) {
      case 'due':
        return this.record(view, 'confirmed', now);
      case 'notConfirmed':
        if (!opts.late) {
          return fail(
            'ALREADY_RECORDED',
            'This dose was marked as not confirmed. Use "I took this late" to record it.',
          );
        }
        if (!view.lateDeadline || now.getTime() >= view.lateDeadline.getTime()) {
          return fail(
            'LATE_WINDOW_CLOSED',
            'It is now too late to record this dose as taken.',
          );
        }
        return this.guardError(view, now) ?? this.record(view, 'confirmedLate', now);
      case 'notYetOpen':
        return fail('NOT_OPEN_YET', `You can confirm this dose from ${formatTime(view.opensAt)}.`);
      case 'guardBlocked':
        return this.guardError(view, now) ?? this.record(view, 'confirmed', now);
      case 'skipped':
        return fail('ALREADY_RECORDED', 'This dose was already recorded as skipped.');
      default:
        return alreadyLogged(view);
    }
  }

  async skip(doseId: string): Promise<Result<DoseView>> {
    await Promise.resolve();
    const now = this.clock.now();
    const view = this.findView(doseId, now);
    if (!view || !view.medication.isActive) return this.notFound(doseId);

    switch (view.state) {
      case 'due':
        return this.record(view, 'skipped', now);
      case 'notYetOpen':
        return fail('NOT_OPEN_YET', `You can record this dose from ${formatTime(view.opensAt)}.`);
      case 'guardBlocked':
        return (
          this.guardError(view, now) ??
          fail('GUARD_ACTIVE', 'You do not need to take this again right now.')
        );
      case 'skipped':
        return fail('ALREADY_RECORDED', 'This dose was already recorded as skipped.');
      case 'notConfirmed':
        return fail('ALREADY_RECORDED', 'This dose was already marked as not confirmed.');
      default:
        return alreadyLogged(view);
    }
  }

  async withdraw(doseId: string): Promise<Result<DoseView>> {
    await Promise.resolve();
    const now = this.clock.now();
    const view = this.findView(doseId, now);
    if (!view || !view.medication.isActive) return this.notFound(doseId);
    if (view.state !== 'loggedRecently') {
      return fail(
        'UNDO_EXPIRED',
        'Undo is no longer available for this dose. It stays recorded as it is.',
      );
    }
    return this.record(view, 'withdrawn', now);
  }

  subscribe(listener: () => void): () => void {
    return this.store.subscribe(listener);
  }

  private findView(doseId: string, now: Date): DoseView | undefined {
    const parsed = parseDoseId(doseId);
    if (!parsed || !isValidDayKey(parsed.dayKey)) return undefined;
    const day = fromDayKey(parsed.dayKey);
    return buildDayViews(this.store.get(), day, now, this.companionActiveSince()).find((v) => v.id === doseId);
  }

  private guardError(view: DoseView, now: Date): Result<DoseView> | null {
    const guard = activeGuard(this.store.get(), view, now);
    if (!guard) return null;
    return fail(
      'GUARD_ACTIVE',
      `You logged ${view.medication.name} at ${formatTime(guard.loggedAt)}. You do not need to take it again right now.`,
    );
  }

  private record(view: DoseView, status: DoseEventStatus, now: Date): Result<DoseView> {
    this.eventSeq += 1;
    const event: DoseEvent = {
      id: `evt-${now.getTime()}-${this.eventSeq}`,
      medicationId: view.medication.id,
      scheduleId: view.schedule.id,
      scheduledFor: view.scheduledAt.toISOString(),
      status,
      recordedAt: now.toISOString(),
    };
    // Supply first, so Today and Supply reload on the same signal with the new count.
    this.onDoseRecorded({ medicationId: view.medication.id, doseId: view.id, status });
    this.store.update((data) => ({ ...data, events: [...data.events, event] }));
    const updated = this.findView(view.id, now);
    return updated ? { ok: true, data: updated } : this.notFound(view.id);
  }

  /** NOT_FOUND, with its own message when the dose belongs to a stopped medicine (D5). */
  private notFound(doseId: string): Result<DoseView> {
    const parsed = parseDoseId(doseId);
    const medicine =
      parsed && isValidDayKey(parsed.dayKey)
        ? medicineForDose(this.store.get(), parsed.scheduleId, fromDayKey(parsed.dayKey))
        : undefined;
    if (medicine?.stoppedAt) return fail('NOT_FOUND', STOPPED_MESSAGE);
    return fail('NOT_FOUND', 'We could not find this dose. Please refresh and try again.');
  }
}
