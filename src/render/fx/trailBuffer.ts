export const TRAIL_CAPACITY = 48;
export const TRAIL_STRIDE = 4; // [x_M, y_M, birthTimeS, flag]

export interface TrailPointOut {
  x_M: number;
  y_M: number;
}

/**
 * Pure preallocated ring buffer storing persistent projectile trail samples
 * (missile/rocket smoke ribbons or torpedo bubble tracks).
 */
export class ProjectileTrailBuffer {
  readonly data = new Float32Array(TRAIL_CAPACITY * TRAIL_STRIDE);
  readonly times = new Float64Array(TRAIL_CAPACITY);
  private head = 0;
  private count = 0;
  private lastTimeS = -Infinity;

  record(x_M: number, y_M: number, simTimeS: number, flag: number, minIntervalS: number): boolean {
    if (simTimeS < this.lastTimeS) {
      this.clear();
    }
    if (this.count > 0 && simTimeS - this.lastTimeS < minIntervalS) {
      return false;
    }

    const base = this.head * TRAIL_STRIDE;
    this.data[base] = x_M;
    this.data[base + 1] = y_M;
    this.data[base + 2] = simTimeS;
    this.data[base + 3] = flag;
    this.times[this.head] = simTimeS;

    this.head = (this.head + 1) % TRAIL_CAPACITY;
    if (this.count < TRAIL_CAPACITY) this.count += 1;
    this.lastTimeS = simTimeS;
    return true;
  }

  getCount(): number {
    return this.count;
  }

  getSlotIndex(ageOrder: number): number {
    return (this.head - 1 - ageOrder + TRAIL_CAPACITY * 2) % TRAIL_CAPACITY;
  }

  getSlotOffset(ageOrder: number): number {
    return this.getSlotIndex(ageOrder) * TRAIL_STRIDE;
  }

  hasLiveSamples(simTimeS: number, maxAgeS: number): boolean {
    if (this.count === 0) return false;
    const newestT = this.times[this.getSlotIndex(0)] ?? -Infinity;
    return simTimeS >= newestT && simTimeS - newestT < maxAgeS;
  }

  clear(): void {
    this.head = 0;
    this.count = 0;
    this.lastTimeS = -Infinity;
  }
}

export function computeWindDriftedPos(
  x_M: number,
  y_M: number,
  ageS: number,
  windX_MS: number,
  windY_MS: number,
  out: TrailPointOut,
): TrailPointOut {
  const dt = Math.max(0, ageS);
  out.x_M = x_M + windX_MS * dt;
  out.y_M = y_M + windY_MS * dt;
  return out;
}
