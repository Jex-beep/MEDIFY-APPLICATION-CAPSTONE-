import { useRef, useState } from 'react';

export interface SingleFlight {
  isBusy: boolean;
  /** Runs `task` unless one is already running, so a double tap makes one call. */
  run(task: () => Promise<void>): Promise<void>;
}

export function useSingleFlight(): SingleFlight {
  const [isBusy, setIsBusy] = useState(false);
  const isRunning = useRef(false);
  return {
    isBusy,
    run: async (task) => {
      if (isRunning.current) return;
      isRunning.current = true;
      setIsBusy(true);
      try {
        await task();
      } finally {
        isRunning.current = false;
        setIsBusy(false);
      }
    },
  };
}
