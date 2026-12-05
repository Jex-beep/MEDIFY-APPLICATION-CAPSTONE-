import { isSafeName } from '@/data/offline/text-store';

/** The three file steps of a safe write, adapted from the platform's file API. */
export interface AtomicFs {
  writeTemp(temp: string, text: string): Promise<void>;
  /** Replaces `target` with `temp`. */
  moveOver(temp: string, target: string): Promise<void>;
  /** Removing a missing name is not an error. */
  removeIfExists(name: string): Promise<void>;
}

export interface SerialWriter {
  write(name: string, text: string): Promise<void>;
}

const TEMP_SUFFIX = '.tmp';

function checked(name: string): string {
  if (!isSafeName(name)) throw new Error('Unsafe offline file name');
  return name;
}

/**
 * Safe whole-file writes (it-19 D4, F4). Each write goes to its own temporary file, then is
 * moved over the old one, so a crash never leaves half a file. Writes to the same name run one
 * at a time (two writes used to share one temporary name and race); different names still run
 * side by side. A failed write removes its temporary file and rejects only its own caller.
 */
export function createSerialWriter(fs: AtomicFs): SerialWriter {
  let counter = 0;
  let tails = new Map<string, Promise<void>>();

  const writeOnce = async (target: string, temp: string, text: string): Promise<void> => {
    try {
      await fs.writeTemp(temp, text);
      await fs.moveOver(temp, target);
    } catch (error) {
      await fs.removeIfExists(temp).catch(() => undefined);
      throw error;
    }
  };

  return {
    write: async (name, text) => {
      const target = checked(name);
      counter += 1;
      const temp = checked(`${target}.${counter}${TEMP_SUFFIX}`);
      const previous = tails.get(target) ?? Promise.resolve();
      const run = previous.then(() => writeOnce(target, temp, text));
      // The chain itself never rejects, so a failure doesn't stop later writes or go unhandled.
      const tail = run.catch(() => undefined);
      tails = new Map(tails).set(target, tail);
      void tail.then(() => {
        if (tails.get(target) === tail) {
          const next = new Map(tails);
          next.delete(target);
          tails = next;
        }
      });
      return run;
    },
  };
}

/** True for a temporary file a write left behind (a crash between its two steps). */
export function isTempName(name: string): boolean {
  return name.endsWith(TEMP_SUFFIX);
}
