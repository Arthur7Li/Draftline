import type { GraphicsQuality } from '../schemas/graphicsSettings';

export interface QualityProfile {
  readonly particleCap: number;
  readonly wakeSamples: number;
  readonly shadowBlur: boolean;
  readonly waterOctaves: number;
  readonly shakeScale: number;
}

export const QUALITY_PROFILES: Readonly<Record<GraphicsQuality, QualityProfile>> = {
  low: { particleCap: 600, wakeSamples: 40, shadowBlur: false, waterOctaves: 2, shakeScale: 0 },
  medium: { particleCap: 1500, wakeSamples: 80, shadowBlur: true, waterOctaves: 3, shakeScale: 1 },
  high: { particleCap: 3000, wakeSamples: 120, shadowBlur: true, waterOctaves: 4, shakeScale: 1 },
};
