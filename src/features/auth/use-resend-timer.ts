import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { countdownLabel, RESEND_SECONDS, secondsLeft } from './resend-timer';

const TICK_MS = 1000;

export interface ResendTimer {
  seconds: number;
  label: string;
  canResend: boolean;
  restart(): void;
}

/** Counts down from 60 s; announced once when it starts, not every second. */
export function useResendTimer(): ResendTimer {
  const [sentAt, setSentAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const seconds = secondsLeft(sentAt, now);

  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(
      `You can send a new code in ${RESEND_SECONDS} seconds.`,
    );
  }, [sentAt]);

  useEffect(() => {
    if (seconds === 0) return;
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, [seconds]);

  return {
    seconds,
    label: countdownLabel(seconds),
    canResend: seconds === 0,
    restart: () => {
      const at = Date.now();
      setSentAt(at);
      setNow(at);
    },
  };
}
