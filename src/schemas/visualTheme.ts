import { z } from 'zod';

export const ColorSchema = z.number().int().nonnegative().max(0xffffff);

export const CamoPatternSchema = z.enum(['none', 'dazzle', 'splinter', 'digital']);
export type CamoPattern = z.infer<typeof CamoPatternSchema>;

export const HullEdgeStyleSchema = z.enum(['chined', 'rounded', 'slab']);
export type HullEdgeStyle = z.infer<typeof HullEdgeStyleSchema>;

export const FactionVisualThemeSchema = z.object({
  hullBase: ColorSchema,
  deck: ColorSchema,
  trim: ColorSchema,
  camo: CamoPatternSchema.default('none'),
  camoAlt: ColorSchema.optional(),
  edgeStyle: HullEdgeStyleSchema.default('chined'),
  engineTint: ColorSchema.optional(),
  wakeTint: ColorSchema.optional(),
});

export type FactionVisualTheme = z.infer<typeof FactionVisualThemeSchema>;
