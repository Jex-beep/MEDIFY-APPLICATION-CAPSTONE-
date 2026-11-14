import { router } from 'expo-router';
import { useEffect, useRef } from 'react';

import { repositories } from '@/data';
import { tapDecision, type ReminderTap } from '@/domain/reminder-tap';
import { useAuth } from '@/features/auth/use-auth';

import { setDoseIntent } from './dose-intent';
import { reminderBinding, tapAuthFrom } from './reminder-account';
import { onReminderTap, reminders } from './reminders';

/** While the app stays open, the two-day window is topped up this often (it-10 D3). */
const TOP_UP_MS = 15 * 60_000;

/**
 * Connects dose reminders to the session (it-10 D5, D9). Renders nothing. Mounted once, inside
 * AuthProvider:
 *  - binds the active signed-in account, clears for anyone else, keeps while loading;
 *  - syncs on every dose signal (this phone's writes, another device, coming to the foreground);
 *  - turns a tap on a reminder into "open this dose on Today", only for the account it is for.
 */
export function ReminderBridge() {
  const { status, profile, needsWelcome } = useAuth();
  /** A tap that arrived while the session was still loading (a cold start from a reminder). */
  const waitingTap = useRef<ReminderTap | null>(null);
  const binding = reminderBinding({ status, profile });
  const ownerId = binding.kind === 'bind' ? binding.ownerId : null;

  useEffect(() => {
    if (binding.kind === 'bind' && ownerId) void reminders.bind(ownerId);
    if (binding.kind === 'clear') void reminders.clear();
  }, [binding.kind, ownerId]);

  useEffect(() => {
    const unsubscribe = repositories.doses.subscribe(() => void reminders.sync());
    const timer = setInterval(() => void reminders.sync(), TOP_UP_MS);
    return () => {
      unsubscribe();
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const auth = tapAuthFrom({ status, profile, needsWelcome });
    const handle = (tap: ReminderTap) => {
      const decision = tapDecision(tap, auth);
      waitingTap.current = decision.kind === 'wait' ? tap : null;
      if (decision.kind !== 'open') return;
      setDoseIntent(decision, repositories.clock.now());
      try {
        router.navigate('/');
      } catch {
        // The navigator is not mounted yet (a cold start): Today is the first screen anyway.
      }
    };
    // The session has changed: decide a waiting tap now. Signed out drops it for good.
    if (waitingTap.current) handle(waitingTap.current);
    return onReminderTap(handle);
  }, [status, profile, needsWelcome]);

  return null;
}
