import type { CombatRenderer } from '../render/combatRenderer';
import type { ShipRenderer } from '../render/shipRenderer';
import type { Viewport } from '../render/viewport';
import type { World } from '../sim/world';

/**
 * Binds keyboard helm (WASD / Arrows), mouse aim & firing (LMB / Space),
 * autopilot toggle (G), camera mode switch (C), F1 debug, and Alt+Click break tool.
 */
export class InputController {
  private readonly world: World;
  private readonly viewport: Viewport;
  private readonly shipRenderer: ShipRenderer;
  private readonly combatRenderer: CombatRenderer;
  private readonly heldKeys = new Set<string>();

  private lastThrottle = 0;
  private lastTurn = 0;
  private mouseFiring = false;
  private spaceFiring = false;
  private lastFiringSent = false;
  private lastAimX = Number.NaN;
  private lastAimY = Number.NaN;
  private enabled = true;
  private readonly onOpenDrydock?: () => void;

  constructor(
    world: World,
    viewport: Viewport,
    shipRenderer: ShipRenderer,
    combatRenderer: CombatRenderer,
    onOpenDrydock?: () => void,
  ) {
    this.world = world;
    this.viewport = viewport;
    this.shipRenderer = shipRenderer;
    this.combatRenderer = combatRenderer;
    this.onOpenDrydock = onOpenDrydock;

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.viewport.setPrimaryFireHandler(this.onMouseFireChange);
    this.viewport.setDebugBreakHandler(this.onDebugBreakClick);
  }

  private readonly onMouseFireChange = (firing: boolean): void => {
    this.mouseFiring = firing;
    this.syncFiring();
  };

  private readonly onDebugBreakClick = (worldX_M: number, worldY_M: number): void => {
    this.world.enqueueCommand({
      type: 'destroy_block_at_point',
      worldX_M,
      worldY_M,
    });
    if (this.world.getState().paused) {
      this.world.drainCommands();
    }
  };

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.onBlur();
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.enabled) return;
    const tag = (event.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (event.code === 'KeyB' && !event.repeat) {
      event.preventDefault();
      this.onOpenDrydock?.();
      return;
    }
    if (event.code === 'F1') {
      event.preventDefault();
      const next = this.shipRenderer.toggleDebug();
      this.combatRenderer.setDebugEnabled(next);
      return;
    }
    if (event.code === 'KeyC' && !event.repeat) {
      this.viewport.toggleFollow();
      return;
    }
    if (event.code === 'KeyG' && !event.repeat) {
      const currentlyAi = this.world.getState().flagship?.aiControlled ?? false;
      this.world.enqueueCommand({ type: 'set_flagship_ai', enabled: !currentlyAi });
      return;
    }
    if (event.code === 'Space') {
      event.preventDefault();
      this.spaceFiring = true;
      this.syncFiring();
      return;
    }
    this.heldKeys.add(event.code);
    this.syncHelm();
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (event.code === 'Space') {
      this.spaceFiring = false;
      this.syncFiring();
      return;
    }
    this.heldKeys.delete(event.code);
    this.syncHelm();
  };

  private readonly onBlur = (): void => {
    this.heldKeys.clear();
    this.mouseFiring = false;
    this.spaceFiring = false;
    this.syncHelm();
    this.syncFiring();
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

  private syncFiring(): void {
    const firing = this.mouseFiring || this.spaceFiring;
    if (firing !== this.lastFiringSent) {
      this.lastFiringSent = firing;
      this.world.enqueueCommand({ type: 'set_firing', firing });
    }
  }

  /** Updates turret world aim from cursor position when flagship is under manual control. */
  syncFrameAim(): void {
    if (!this.enabled || this.world.getState().flagship?.aiControlled === true) {
      return;
    }
    const cursor = this.viewport.getCursorWorldPosition();
    if (cursor === null) {
      return;
    }
    if (
      Number.isNaN(this.lastAimX) ||
      Math.hypot(cursor.worldX_M - this.lastAimX, cursor.worldY_M - this.lastAimY) > 0.02
    ) {
      this.lastAimX = cursor.worldX_M;
      this.lastAimY = cursor.worldY_M;
      this.world.enqueueCommand({
        type: 'set_aim',
        worldX_M: cursor.worldX_M,
        worldY_M: cursor.worldY_M,
      });
    }
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.viewport.setPrimaryFireHandler(null);
    this.viewport.setDebugBreakHandler(null);
  }
}
