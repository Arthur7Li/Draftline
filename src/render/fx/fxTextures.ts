import { Rectangle, Texture } from 'pixi.js';

export interface FxAtlas {
  readonly baseTexture: Texture;
  readonly softDot: Texture;
  readonly streak: Texture;
  readonly smokePuff: Texture;
  readonly ring: Texture;
  readonly shard: Texture;
  destroy(): void;
}

const TILE = 64;
const ATLAS_W = TILE * 5;

function drawSoftDot(ctx: CanvasRenderingContext2D, ox: number): void {
  const cx = ox + TILE * 0.5;
  const cy = TILE * 0.5;
  const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, TILE * 0.45);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.82)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(ox, 0, TILE, TILE);
}

function drawStreak(ctx: CanvasRenderingContext2D, ox: number): void {
  const cy = TILE * 0.5;
  const cx = ox + TILE * 0.5;
  const grad = ctx.createLinearGradient(ox + 4, cy, ox + TILE - 4, cy);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.65, 'rgba(255,255,255,1)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(cx, cy, TILE * 0.44, TILE * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawSmokePuff(ctx: CanvasRenderingContext2D, ox: number): void {
  const blobs: readonly [number, number, number, number][] = [
    [0.50, 0.50, 0.34, 0.72],
    [0.36, 0.46, 0.23, 0.55],
    [0.64, 0.44, 0.22, 0.52],
    [0.44, 0.64, 0.21, 0.48],
    [0.60, 0.62, 0.20, 0.46],
  ];
  for (let i = 0; i < blobs.length; i += 1) {
    const b = blobs[i];
    if (b === undefined) continue;
    const bx = ox + b[0] * TILE;
    const by = b[1] * TILE;
    const br = b[2] * TILE;
    const grad = ctx.createRadialGradient(bx, by, 1, bx, by, br);
    grad.addColorStop(0, `rgba(255,255,255,${b[3]})`);
    grad.addColorStop(0.6, `rgba(255,255,255,${b[3] * 0.45})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawRing(ctx: CanvasRenderingContext2D, ox: number): void {
  const cx = ox + TILE * 0.5;
  const cy = TILE * 0.5;
  const grad = ctx.createRadialGradient(cx, cy, TILE * 0.22, cx, cy, TILE * 0.47);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.7, 'rgba(255,255,255,0.95)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, TILE * 0.47, 0, Math.PI * 2);
  ctx.fill();
}

function drawShard(ctx: CanvasRenderingContext2D, ox: number): void {
  ctx.fillStyle = 'rgba(255,255,255,0.96)';
  ctx.beginPath();
  ctx.moveTo(ox + 16, 20);
  ctx.lineTo(ox + 46, 15);
  ctx.lineTo(ox + 52, 36);
  ctx.lineTo(ox + 34, 49);
  ctx.lineTo(ox + 14, 40);
  ctx.closePath();
  ctx.fill();
}

/**
 * Generates a single 320x64 procedural sprite atlas shared across all ParticleContainer sprites
 * so PixiJS v8 batches every FX particle in one base texture.
 */
export function createFxAtlas(): FxAtlas {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = TILE;
  const ctx = canvas.getContext('2d');
  if (ctx !== null) {
    drawSoftDot(ctx, 0);
    drawStreak(ctx, TILE);
    drawSmokePuff(ctx, TILE * 2);
    drawRing(ctx, TILE * 3);
    drawShard(ctx, TILE * 4);
  }

  const baseTexture = Texture.from(canvas);
  const sub = (idx: number): Texture =>
    new Texture({ source: baseTexture.source, frame: new Rectangle(idx * TILE, 0, TILE, TILE) });

  const softDot = sub(0);
  const streak = sub(1);
  const smokePuff = sub(2);
  const ring = sub(3);
  const shard = sub(4);

  return {
    baseTexture,
    softDot,
    streak,
    smokePuff,
    ring,
    shard,
    destroy(): void {
      softDot.destroy(false);
      streak.destroy(false);
      smokePuff.destroy(false);
      ring.destroy(false);
      shard.destroy(false);
      baseTexture.destroy(true);
    },
  };
}
