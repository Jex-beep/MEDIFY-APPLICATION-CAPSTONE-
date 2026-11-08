import { startOfDay } from '@/domain/dose-rules';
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

import { activeGuard, buildDayViews, parseDoseId } from './build-day';
import type { ScenarioClock } from './mock-clock';
import { buildScenario, type ScenarioData, type ScenarioName } from './scenarios';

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
 * duplicate-dose protection (D6). Events are append-only; the array is replaced on each write.
 */
export class MockDoseRepository implements DoseRepository {
  private data: ScenarioData;
  private listeners: ReadonlySet<() => void> = new Set();
  private eventSeq = 0;
  private scenarioName: ScenarioName | null;
  private readonly clock: ScenarioClock;

  constructor(clock: ScenarioClock, initial: ScenarioName | ScenarioData) {
    this.clock = clock;
    const isNamed = typeof initial === 'string';
    this.scenarioName = isNamed ? initial : null;
    this.data = isNamed ? buildScenario(initial, startOfDay(new Date())) : initial;
    this.clock.reset(this.data.baseTime);
  }

  /** Name of the loaded scenario, or null for custom test data. */
  currentScenario(): ScenarioName | null {
    return this.scenarioName;
  }

  /** Switches to another scenario and restarts the clock at its base time. */
  loadScenario(name: ScenarioName): void {
    this.scenarioName = name;
    this.data = buildScenario(name, startOfDay(new Date()));
    this.clock.reset(this.data.baseTime);
    this.notify();
  }

  /** Read-only view of the event log, for tests and debugging. */
  getEvents(): readonly DoseEvent[] {
    return this.data.events;
  }

  async getDay(date: Date): Promise<DayDoses> {
    await Promise.resolve();
    const day = startOfDay(date);
    return {
      date: day,
      profile: this.data.profile,
      doses: buildDayViews(this.data, day, this.clock.now()),
    };
  }

  async confirm(doseId: string, opts: { late: boolean }): Promise<Result<DoseView>> {
    await Promise.resolve();
    const now = this.clock.now();
    const view = this.findView(doseId, now);
    if (!view) return this.notFound();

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
            'It is now too late to record this dose as taken. Your companion has been told it was missed.',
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
    if (!view) return this.notFound();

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
    if (!view) return this.notFound();
    if (view.state !== 'loggedRecently') {
      return fail(
        'UNDO_EXPIRED',
        'Undo is no longer available for this dose. It stays recorded as it is.',
      );
    }
    return this.record(view, 'withdrawn', now);
  }

  subscribe(listener: () => void): () => void {
    this.listeners = new Set([...this.listeners, listener]);
    return () => {
      this.listeners = new Set([...this.listeners].filter((l) => l !== listener));
    };
  }

  private findView(doseId: string, now: Date): DoseView | undefined {
    const parsed = parseDoseId(doseId);
    if (!parsed) return undefined;
    const [y, m, d] = parsed.dayKey.split('-').map(Number);
    return buildDayViews(this.data, new Date(y, m - 1, d), now).find((v) => v.id === doseId);
  }

  private guardError(view: DoseView, now: Date): Result<DoseView> | null {
    const guard = activeGuard(this.data, view, now);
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
    this.data = { ...this.data, events: [...this.data.events, event] };
    const updated = this.findView(view.id, now);
    this.notify();
    return updated ? { ok: true, data: updated } : this.notFound();
  }

  private notFound(): Result<DoseView> {
    return fail('NOT_FOUND', 'We could not find this dose. Please refresh and try again.');
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }
}
