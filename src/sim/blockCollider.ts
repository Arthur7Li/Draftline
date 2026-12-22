import type RAPIER from '@dimforge/rapier2d-compat';
import { getWedgeVertices } from '../data/blocks';
import type { BlockDef, BlockRotation } from '../schemas/block';
import { CELL_SIZE_M } from './constants';
import { getSlotLocalGeometry } from './footprint';

/**
 * Builds a Rapier2D ColliderDesc for a rectangular multi-cell or 1x1 wedge block at its ship-local offset.
 * Uses explicit block mass (metric tons) and zero surface friction to avoid edge snagging.
 */
export function createBlockColliderDesc(
  rapier: typeof RAPIER,
  def: BlockDef,
  rotation: BlockRotation,
  localX_M: number,
  localY_M: number,
): RAPIER.ColliderDesc {
  const halfM = CELL_SIZE_M * 0.5;
  let desc: RAPIER.ColliderDesc;

  if (def.shape === 'wedge') {
    const [v0, v1, v2] = getWedgeVertices(halfM, rotation);
    desc = rapier.ColliderDesc.triangle(v0, v1, v2);
  } else {
    const geom = getSlotLocalGeometry(0, 0, def, rotation);
    desc = rapier.ColliderDesc.cuboid(geom.halfW_M, geom.halfH_M);
  }

  return desc
    .setTranslation(localX_M, localY_M)
    .setMass(def.massT)
    .setFriction(0)
    .setRestitution(0.15);
}
