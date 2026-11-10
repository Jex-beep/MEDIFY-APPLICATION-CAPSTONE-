import type { DbError } from './gateway';

/**
 * Why a read failed. `invalid`: a bad row or a rejected argument (MDV01); `accessLost`: a
 * companion's pairing is no longer usable (MDP01).
 */
export type ReadErrorKind = DbError['kind'] | 'invalid' | 'accessLost';

/** A read failure, carrying a plain-language message for the screen. */
export class ReadError extends Error {
  readonly kind: ReadErrorKind;

  constructor(kind: ReadErrorKind, message: string) {
    super(message);
    this.name = 'ReadError';
    this.kind = kind;
  }
}
