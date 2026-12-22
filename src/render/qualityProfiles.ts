import type { GraphicsQuality } from '../schemas/graphicsSettings';

export interface QualityProfile {
  readonly particleCap: number;
  readonly wakeSamples: number;
  readonly shadowBlur: boolean;
  readonly waterOctaves: number;
  readonly shakeScale: number;
}

export const QUALITY_PROFILES: Readonly<Record<GraphicsQuality, QualityProfile>> = {
  low: { particleCap: 450, wakeSamples: 32, shadowBlur: false, waterOctaves: 2, shakeScale: 0 },
  medium: { particleCap: 900, wakeSamples: 52, shadowBlur: false, waterOctaves: 3, shakeScale: 1 },
  high: { particleCap: 1800, wakeSamples: 76, shadowBlur: true, waterOctaves: 4, shakeScale: 1 },
};
