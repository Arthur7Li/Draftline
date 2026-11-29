export interface SpatialCircle {
  readonly x_M: number;
  readonly y_M: number;
  readonly radius_M: number;
}

const DEFAULT_CELL_SIZE_M = 256;
const CELL_BIAS = 32768;

function packCellKey(cx: number, cy: number): number {
  return ((cx + CELL_BIAS) << 16) | ((cy + CELL_BIAS) & 0xffff);
}

/**
 * Uniform spatial hash grid for circular terrain obstacles/islands.
 * Supports O(1) placement clearance checks and zero-allocation radius queries.
 */
export class SpatialCircleGrid<T extends SpatialCircle> {
  private readonly cellSizeM: number;
  private readonly invCellSize: number;
  private readonly cells = new Map<number, number[]>();
  private readonly items: T[] = [];
  private readonly stamps: number[] = [];
  private queryStamp = 0;
  private maxRadiusM = 0;

  constructor(cellSizeM = DEFAULT_CELL_SIZE_M) {
    this.cellSizeM = Math.max(16, cellSizeM);
    this.invCellSize = 1 / this.cellSizeM;
  }

  get size(): number {
    return this.items.length;
  }

  clear(): void {
    this.cells.clear();
    this.items.length = 0;
    this.stamps.length = 0;
    this.queryStamp = 0;
    this.maxRadiusM = 0;
  }

  insert(item: T): void {
    const idx = this.items.length;
    this.items.push(item);
    this.stamps.push(0);
    if (item.radius_M > this.maxRadiusM) this.maxRadiusM = item.radius_M;

    const r = Math.max(0, item.radius_M);
    const minCx = Math.floor((item.x_M - r) * this.invCellSize);
    const maxCx = Math.floor((item.x_M + r) * this.invCellSize);
    const minCy = Math.floor((item.y_M - r) * this.invCellSize);
    const maxCy = Math.floor((item.y_M + r) * this.invCellSize);

    for (let cy = minCy; cy <= maxCy; cy += 1) {
      for (let cx = minCx; cx <= maxCx; cx += 1) {
        const key = packCellKey(cx, cy);
        let bucket = this.cells.get(key);
        if (bucket === undefined) {
          bucket = [];
          this.cells.set(key, bucket);
        }
        bucket.push(idx);
      }
    }
  }

  isClear(x_M: number, y_M: number, radius_M: number, gapM: number): boolean {
    if (this.items.length === 0) return true;
    const reach = radius_M + gapM + this.maxRadiusM;
    const minCx = Math.floor((x_M - reach) * this.invCellSize);
    const maxCx = Math.floor((x_M + reach) * this.invCellSize);
    const minCy = Math.floor((y_M - reach) * this.invCellSize);
    const maxCy = Math.floor((y_M + reach) * this.invCellSize);

    for (let cy = minCy; cy <= maxCy; cy += 1) {
      for (let cx = minCx; cx <= maxCx; cx += 1) {
        const bucket = this.cells.get(packCellKey(cx, cy));
        if (bucket === undefined) continue;
        for (let i = 0; i < bucket.length; i += 1) {
          const idx = bucket[i];
          const item = idx === undefined ? undefined : this.items[idx];
          if (item === undefined) continue;
          const minDist = item.radius_M + radius_M + gapM;
          const dx = x_M - item.x_M;
          const dy = y_M - item.y_M;
          if (dx * dx + dy * dy < minDist * minDist) return false;
        }
      }
    }
    return true;
  }

  fillInRadius(cx_M: number, cy_M: number, queryRadiusM: number, out: T[]): void {
    out.length = 0;
    if (this.items.length === 0) return;
    this.queryStamp += 1;
    const stamp = this.queryStamp;
    const reach = queryRadiusM + this.maxRadiusM;
    const minCx = Math.floor((cx_M - reach) * this.invCellSize);
    const maxCx = Math.floor((cx_M + reach) * this.invCellSize);
    const minCy = Math.floor((cy_M - reach) * this.invCellSize);
    const maxCy = Math.floor((cy_M + reach) * this.invCellSize);

    for (let cy = minCy; cy <= maxCy; cy += 1) {
      for (let cx = minCx; cx <= maxCx; cx += 1) {
        const bucket = this.cells.get(packCellKey(cx, cy));
        if (bucket === undefined) continue;
        for (let i = 0; i < bucket.length; i += 1) {
          const idx = bucket[i];
          if (idx === undefined || this.stamps[idx] === stamp) continue;
          this.stamps[idx] = stamp;
          const item = this.items[idx];
          if (item === undefined) continue;
          const maxD = queryRadiusM + item.radius_M;
          const dx = item.x_M - cx_M;
          const dy = item.y_M - cy_M;
          if (dx * dx + dy * dy <= maxD * maxD) out.push(item);
        }
      }
    }
  }
}
