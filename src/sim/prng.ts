/**
 * Deterministic 32-bit Mulberry32 PRNG for headless simulation.
 * Never use Math.random() inside src/sim/.
 */
export class SeededPrng {
  private readonly initialSeed: number;
  private state: number;

  constructor(seed: number) {
    this.initialSeed = seed >>> 0;
    this.state = this.initialSeed;
  }

  getSeed(): number {
    return this.initialSeed;
  }

  getState(): number {
    return this.state;
  }

  setState(state: number): void {
    this.state = state >>> 0;
  }

  /** Returns a deterministic float in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns a deterministic float in [min, max). */
  nextRange(min: number, max: number): number {
    if (max <= min) {
      throw new RangeError(`Expected max (${max}) > min (${min})`);
    }
    return min + this.next() * (max - min);
  }

  /** Returns a deterministic integer in [minInclusive, maxExclusive). */
  nextInt(minInclusive: number, maxExclusive: number): number {
    if (!Number.isInteger(minInclusive) || !Number.isInteger(maxExclusive)) {
      throw new RangeError('nextInt bounds must be integers');
    }
    if (maxExclusive <= minInclusive) {
      throw new RangeError(`Expected maxExclusive (${maxExclusive}) > minInclusive (${minInclusive})`);
    }
    return minInclusive + Math.floor(this.next() * (maxExclusive - minInclusive));
  }
}
