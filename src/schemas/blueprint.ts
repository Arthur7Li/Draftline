import { z } from 'zod';
import { BlockRotationSchema } from './block';
import { NamespacedIdSchema } from './identifiers';

export const WeaponGroupSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal('auto'),
]);

export type WeaponGroup = z.infer<typeof WeaponGroupSchema>;

export const BlueprintBlockSchema = z.object({
  gx: z.number().int().min(-32).max(32),
  gy: z.number().int().min(-24).max(24),
  blockId: NamespacedIdSchema,
  rotation: BlockRotationSchema.default(0),
  fireGroup: WeaponGroupSchema.optional(),
});

export type BlueprintBlock = z.infer<typeof BlueprintBlockSchema>;

export function isCoreBlockId(blockId: string): boolean {
  return blockId.endsWith(':command');
}

export const ShipBlueprintSchema = z
  .object({
    id: NamespacedIdSchema,
    name: z.string().min(1).max(64),
    blocks: z.array(BlueprintBlockSchema).min(1),
  })
  .superRefine((bp, ctx) => {
    const seen = new Set<string>();
    let coreCount = 0;

    for (let i = 0; i < bp.blocks.length; i += 1) {
      const b = bp.blocks[i];
      if (b === undefined) {
        continue;
      }
      const key = `${b.gx},${b.gy}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['blocks', i],
          message: `Duplicate block coordinate (${b.gx}, ${b.gy})`,
        });
      }
      seen.add(key);

      if (isCoreBlockId(b.blockId)) {
        coreCount += 1;
        if (b.gx !== 0 || b.gy !== 0) {
          ctx.addIssue({
            code: 'custom',
            path: ['blocks', i],
            message: `Command core must be anchored at (0, 0), got (${b.gx}, ${b.gy})`,
          });
        }
      }
    }

    if (coreCount !== 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['blocks'],
        message: `Blueprint must contain exactly 1 command core block (*:command), found ${coreCount}`,
      });
    }
  });

export type ShipBlueprint = z.infer<typeof ShipBlueprintSchema>;
