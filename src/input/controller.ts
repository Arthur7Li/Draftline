import type { ShipRenderer } from '../render/shipRenderer';
import type { Viewport } from '../render/viewport';
import type { World } from '../sim/world';

/**
 * Binds keyboard helm (WASD / Arrows), F1 debug toggle, and click-to-destroy block tool.
 * Sends simulation mutations exclusively via World.enqueueCommand(...).
 */
export class InputController {
  private readonly world: World;
  private readonly viewport: Viewport;
  private readonly shipRenderer: ShipRenderer;
  private readonly heldKeys = new Set<string>();

  private lastThrottle = 0;
  private lastTurn = 0;

  constructor(world: World, viewport: Viewport, shipRenderer: ShipRenderer) {
    this.world = world;
    this.viewport = viewport;
    this.shipRenderer = shipRenderer;

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.viewport.setWorldClickHandler(this.onWorldClick);
  }

  private readonly onWorldClick = (worldX_M: number, worldY_M: number): void => {
    this.world.enqueueCommand({
      type: 'destroy_block_at_point',
      worldX_M,
      worldY_M,
    });
    if (this.world.getState().paused) {
      this.world.drainCommands();
    }
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'F1') {
      event.preventDefault();
      this.shipRenderer.toggleDebug();
      return;
    }
    this.heldKeys.add(event.code);
    this.syncHelm();
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.heldKeys.delete(event.code);
    this.syncHelm();
  };

  private readonly onBlur = (): void => {
    this.heldKeys.clear();
    this.syncHelm();
  };

  private syncHelm(): void {
    const up = this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp');
    const down = this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown');
    const right = this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight');
    const left = this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft');

    const throttle = (up ? 1 : 0) - (down ? 1 : 0);
    const turn = (right ? 1 : 0) - (left ? 1 : 0);

    if (throttle !== this.lastThrottle || turn !== this.lastTurn) {
      this.lastThrottle = throttle;
      this.lastTurn = turn;
      this.world.enqueueCommand({ type: 'set_helm', throttle, turn });
    }
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.viewport.setWorldClickHandler(null);
  }
}
