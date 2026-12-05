/**
 * A tiny named-text store (it-11 D13). The phone implementation is a folder of files in the
 * app's private storage (`src/lib/offline/file-text-store.ts`, writes via `serial-writer.ts`);
 * tests use the memory store.
 * Names are plain file names (letters, digits, '-', '.'); never paths.
 */
export interface TextStore {
  read(name: string): Promise<string | null>;
  /**
   * Replaces the whole text. The phone writes its own temporary file per write, then moves it in
   * place; writes to one name run in order, and a failed write rejects (it-19 D4).
   */
  write(name: string, text: string): Promise<void>;
  /** Removing a missing name is not an error. */
  remove(name: string): Promise<void>;
  list(): Promise<string[]>;
}

const SAFE_NAME = /^[A-Za-z0-9.-]{1,120}$/;

export function isSafeName(name: string): boolean {
  return SAFE_NAME.test(name) && !name.includes('..');
}

export function memoryTextStore(initial: Record<string, string> = {}): TextStore & {
  snapshot(): Record<string, string>;
} {
  let files: Record<string, string> = { ...initial };
  return {
    read: async (name) => files[name] ?? null,
    write: async (name, text) => {
      files = { ...files, [name]: text };
    },
    remove: async (name) => {
      files = Object.fromEntries(Object.entries(files).filter(([key]) => key !== name));
    },
    list: async () => Object.keys(files),
    snapshot: () => ({ ...files }),
  };
}
