import { describe, expect, it } from 'vitest';
import { GridCoordSchema, NamespacedIdSchema } from '../../src/schemas/identifiers';

describe('NamespacedIdSchema', () => {
  it('accepts valid namespace:id strings', () => {
    expect(NamespacedIdSchema.parse('core:hull_basic')).toBe('core:hull_basic');
    expect(NamespacedIdSchema.parse('mod_1:turret_mk2')).toBe('mod_1:turret_mk2');
  });

  it('rejects malformed, uppercase, or non-namespaced IDs', () => {
    const invalidIds = [
      'hull_basic',
      'Core:hull',
      'core:Hull',
      '123:abc',
      'core:',
      ':hull',
      'core:hull-1',
      '',
    ];
    for (const id of invalidIds) {
      expect(NamespacedIdSchema.safeParse(id).success).toBe(false);
    }
  });
});

describe('GridCoordSchema', () => {
  it('accepts integer grid coordinates', () => {
    expect(GridCoordSchema.parse({ gx: 0, gy: 0 })).toEqual({ gx: 0, gy: 0 });
    expect(GridCoordSchema.parse({ gx: -3, gy: 5 })).toEqual({ gx: -3, gy: 5 });
  });

  it('rejects fractional grid coordinates', () => {
    expect(GridCoordSchema.safeParse({ gx: 1.5, gy: 0 }).success).toBe(false);
    expect(GridCoordSchema.safeParse({ gx: 0, gy: -0.25 }).success).toBe(false);
  });
});
