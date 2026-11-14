import { isUuid } from '@/data/supabase/gateway';

import { newRequestId, requestIdFrom } from './request-id';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('request ids (it-9 D5)', () => {
  it('builds an RFC 4122 version 4 id from the random source', () => {
    expect(requestIdFrom(() => 0)).toBe('00000000-0000-4000-8000-000000000000');
    expect(requestIdFrom(() => 0.999999)).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
    const id = requestIdFrom(Math.random);
    expect(id).toMatch(V4);
    expect(isUuid(id)).toBe(true);
  });

  it('two ids differ', () => {
    expect(newRequestId()).not.toBe(newRequestId());
    expect(requestIdFrom(Math.random)).not.toBe(requestIdFrom(Math.random));
  });

  it('uses crypto.randomUUID when the platform has it, and the fallback when it does not', () => {
    const holder = globalThis as { crypto?: unknown };
    const original = Object.getOwnPropertyDescriptor(holder, 'crypto');
    try {
      Object.defineProperty(holder, 'crypto', {
        configurable: true,
        value: { randomUUID: () => '0b6c3c2e-1111-4a8e-9a54-6a1f7a0e0001' },
      });
      expect(newRequestId()).toBe('0b6c3c2e-1111-4a8e-9a54-6a1f7a0e0001');
      Object.defineProperty(holder, 'crypto', { configurable: true, value: undefined });
      expect(newRequestId(() => 0.5)).toBe('80808080-8080-4080-8080-808080808080');
    } finally {
      if (original) Object.defineProperty(holder, 'crypto', original);
      else delete holder.crypto;
    }
  });
});
