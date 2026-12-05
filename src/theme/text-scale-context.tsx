import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useWindowDimensions } from 'react-native';

import { parseTextSize, TEXT_SIZES, type TextSize } from './text-scale';

/** Where the chosen size is kept (per device, D8). Injected so tests use a fake. */
export interface TextSizeStore {
  read(): Promise<string | null>;
  write(value: TextSize): Promise<void>;
}

type TextScaleState = {
  size: TextSize;
  setSize: (size: TextSize) => void;
  /** False until the stored size has been read, so the start-up gate can wait for it. */
  isReady: boolean;
};

export interface TextScale {
  size: TextSize;
  /** The app's own scale for the chosen size. */
  appScale: number;
  /** The phone's font size setting (1 on the web). */
  systemFontScale: number;
  /** appScale × systemFontScale, for layout choices (see `effectiveWidth`). */
  combined: number;
  setSize: (size: TextSize) => void;
  isReady: boolean;
}

const NO_STORE: TextSizeStore = {
  read: () => Promise.resolve(null),
  write: () => Promise.resolve(),
};

const TextScaleContext = createContext<TextScaleState | null>(null);

/** Holds the device's text size and reads it once at start-up. */
export function TextScaleProvider({ store = NO_STORE, children }: { store?: TextSizeStore; children: ReactNode }) {
  const [size, setSizeState] = useState<TextSize>('default');
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    store
      .read()
      .then((raw) => {
        if (isCurrent) setSizeState(parseTextSize(raw));
      })
      // An unreadable setting is not an error for the person: the default size is used.
      .catch(() => undefined)
      .finally(() => {
        if (isCurrent) setIsReady(true);
      });
    return () => {
      isCurrent = false;
    };
  }, [store]);

  const setSize = (next: TextSize) => {
    setSizeState(next);
    // The choice still applies now if it cannot be saved; it is only lost after a restart.
    store.write(next).catch(() => undefined);
  };

  return <TextScaleContext.Provider value={{ size, setSize, isReady }}>{children}</TextScaleContext.Provider>;
}

const FALLBACK: TextScaleState = { size: 'default', setSize: () => undefined, isReady: true };

/** The current text scale. Outside a provider (tests, isolated screens) it is the default. */
export function useTextScale(): TextScale {
  const state = useContext(TextScaleContext) ?? FALLBACK;
  const { fontScale } = useWindowDimensions();
  const systemFontScale = fontScale > 0 ? fontScale : 1;
  const appScale = TEXT_SIZES[state.size];
  return {
    size: state.size,
    appScale,
    systemFontScale,
    combined: appScale * systemFontScale,
    setSize: state.setSize,
    isReady: state.isReady,
  };
}
