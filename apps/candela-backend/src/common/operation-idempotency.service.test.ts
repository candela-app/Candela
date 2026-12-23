import { describe, expect, it } from 'vitest';
import { hashCanonicalJson } from './operation-idempotency.service';

describe('canonical operation payload hashing', () => {
  it('ignores object key insertion order at every depth', () => {
    expect(hashCanonicalJson({ b: 2, a: { y: true, x: [1, 'two'] } }))
      .toBe(hashCanonicalJson({ a: { x: [1, 'two'], y: true }, b: 2 }));
  });

  it('preserves array ordering and rejects non-JSON values', () => {
    expect(hashCanonicalJson([1, 2])).not.toBe(hashCanonicalJson([2, 1]));
    expect(hashCanonicalJson({ value: null })).not.toBe(hashCanonicalJson({}));
    expect(hashCanonicalJson({ value: 1 })).toBe(hashCanonicalJson({ value: 1.0 }));
    expect(hashCanonicalJson({ value: 1 })).not.toBe(hashCanonicalJson({ value: 2 }));
    expect(hashCanonicalJson({ at: '2026-12-13T00:00:00.000Z' }))
      .not.toBe(hashCanonicalJson({ at: '2026-12-13T00:00:00Z' }));
    expect(() => hashCanonicalJson({ date: new Date() } as never)).toThrow();
    expect(() => hashCanonicalJson({ value: Number.NaN } as never)).toThrow();
    expect(() => hashCanonicalJson({ value: undefined } as never)).toThrow();
    expect(() => hashCanonicalJson({ value: BigInt(1) } as never)).toThrow();
    const sparse: unknown[] = [];
    sparse.length = 1;
    expect(() => hashCanonicalJson(sparse as never)).toThrow(/Sparse arrays/);
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(() => hashCanonicalJson(cyclic as never)).toThrow(/Cyclic/);
    expect(() => hashCanonicalJson(Object.defineProperty({}, 'value', { enumerable: true, get: () => 1 }) as never)).toThrow(/data properties/);
  });
});
