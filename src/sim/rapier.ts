import RAPIER from '@dimforge/rapier2d-compat';

let initPromise: Promise<typeof RAPIER> | null = null;
let initialized = false;

/**
 * Initializes the Rapier2D WASM module once and caches the result.
 * Safe to call multiple times in browser startup and Vitest beforeAll hooks.
 */
export async function initRapier(): Promise<typeof RAPIER> {
  if (initialized) {
    return RAPIER;
  }
  if (initPromise === null) {
    initPromise = RAPIER.init().then(() => {
      initialized = true;
      return RAPIER;
    });
  }
  return initPromise;
}

/** Returns the initialized Rapier module or throws if initRapier() has not resolved. */
export function getRapier(): typeof RAPIER {
  if (!initialized) {
    throw new Error('Rapier2D is not initialized. Await initRapier() before constructing World.');
  }
  return RAPIER;
}
