import { describe, expect, it } from 'vitest';
import { SeededPrng } from '../../src/sim/prng';

describe('SeededPrng', () => {
  it('produces identical sequences for identical seeds', () => {
    const a = new SeededPrng(42);
    const b = new SeededPrng(42);

    for (let i = 0; i < 100; i += 1) {
      expect(a.next()).toBe(b.next());
    }
  });

  it('diverges for different seeds', () => {
    const a = new SeededPrng(42);
    const b = new SeededPrng(43);

    expect(a.next()).not.toBe(b.next());
  });

  it('keeps nextRange and nextInt within bounds', () => {
    const prng = new SeededPrng(123456);
    for (let i = 0; i < 500; i += 1) {
      const r = prng.nextRange(-10, 25);
      expect(r).toBeGreaterThanOrEqual(-10);
      expect(r).toBeLessThan(25);

      const n = prng.nextInt(0, 6);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(6);
    }
  });
});
