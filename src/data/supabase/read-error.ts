import type { DbError } from './gateway';

/** A read failure, carrying a plain-language message for the screen. */
export class ReadError extends Error {
  readonly kind: DbError['kind'] | 'invalid';

  constructor(kind: DbError['kind'] | 'invalid', message: string) {
    super(message);
    this.name = 'ReadError';
    this.kind = kind;
  }
}
