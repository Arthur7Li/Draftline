import { ALL_MANUAL_GROUPS_MASK } from '../data/weaponGroups';
import type { GameWorldHandle } from '../net/worldHandle';
import type { SceneRenderer } from '../render/sceneRenderer';
import type { Viewport } from '../render/viewport';

/**
 * Binds keyboard helm (WASD / Arrows), mouse aim & multi-group weapon firing
 * (LMB: Grp 1, RMB: Grp 2, Space: Grp 3, 1-3 direct, R: Fire All),
 * target lock (T / Shift+T), countermeasures (F), range rings (X),
 * autopilot (G), camera follow (C), Drydock (B), Chart (M), Take Command (Tab), F1 debug, and Alt+Click break.
 */
export class InputController {
  private world: GameWorldHandle | null;
  private readonly viewport: Viewport;
  private readonly sceneRenderer: SceneRenderer;
  private readonly heldKeys = new Set<string>();

  private lastThrottle = 0;
  private lastTurn = 0;
  private lmbFiring = false;
  private rmbFiring = false;
  private lastGroupsMaskSent = 0;
  private lastAimX = Number.NaN;
  private lastAimY = Number.NaN;
  private enabled = false;
  private chartOpen = false;
  private readonly onOpenDrydock?: () => void;
  private readonly onToggleChart?: () => void;
  private readonly onTakeCommand?: () => void;
  private readonly onToggleSettings?: () => void;

  constructor(
    world: GameWorldHandle | null,
    viewport: Viewport,
    sceneRenderer: SceneRenderer,
    onOpenDrydock?: () => void,
    onToggleChart?: () => void,
    onTakeCommand?: () => void,
    onToggleSettings?: () => void,
  ) {
    this.world = world;
    this.viewport = viewport;
    this.sceneRenderer = sceneRenderer;
    this.onOpenDrydock = onOpenDrydock;
    this.onToggleChart = onToggleChart;
    this.onTakeCommand = onTakeCommand;
    this.onToggleSettings = onToggleSettings;

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.viewport.setPrimaryFireHandler(this.onPrimaryFireChange);
    this.viewport.setSecondaryFireHandler(this.onSecondaryFireChange);
    this.viewport.setDebugBreakHandler(this.onDebugBreakClick);
  }

  private readonly onVisibilityChange = (): void => { if (document.hidden) this.onBlur(); };

  setWorld(world: GameWorldHandle | null): void {
    this.onBlur();
    this.world = world;
    this.lastAimX = Number.NaN;
    this.lastAimY = Number.NaN;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.onBlur();
  }

  setChartOpen(open: boolean): void {
    if (this.chartOpen === open) return;
    this.chartOpen = open;
    if (open) { this.onBlur(); this.viewport.resetInteraction(); }
  }

  private readonly onPrimaryFireChange = (firing: boolean): void => {
    this.lmbFiring = firing;
    this.syncFiring();
  };

  private readonly onSecondaryFireChange = (firing: boolean): void => {
    this.rmbFiring = firing;
    this.syncFiring();
  };

  private readonly onDebugBreakClick = (worldX_M: number, worldY_M: number): void => {
    if (this.world === null) return;
    this.world.enqueueCommand({ type: 'destroy_block_at_point', worldX_M, worldY_M });
    if (this.world.getState().paused) this.world.drainCommands();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.enabled || this.world === null) return;
    const tag = (event.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (event.key === 'Meta') { this.heldKeys.clear(); this.syncHelm(); return; }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (this.chartOpen) {
      if ((event.code === 'KeyM' || event.code === 'Escape') && !event.repeat) {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.onToggleChart?.();
      }
      return;
    }
    if (event.code === 'Escape' && !event.repeat) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.onToggleSettings?.();
      return;
    }
    if (event.code === 'KeyB' && !event.repeat) {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.onOpenDrydock?.();
      return;
    }
    if (event.code === 'KeyM' && !event.repeat) {
      event.preventDefault();
      this.onToggleChart?.();
      return;
    }
    if (event.code === 'Tab' && !event.repeat) {
      event.preventDefault();
      this.onTakeCommand?.();
      return;
    }
    if (event.code === 'F1' && !event.repeat) {
      event.preventDefault();
      this.sceneRenderer.toggleDebug();
      return;
    }
    if (event.code === 'KeyC' && !event.repeat) {
      this.viewport.toggleFollow();
      return;
    }
    if (event.code === 'KeyG' && !event.repeat) {
      const st = this.world.getState();
      this.world.enqueueCommand({ type: 'set_flagship_ai', enabled: !(st.flagship?.aiControlled ?? false) });
      if (st.paused) this.world.drainCommands();
      return;
    }
    if (event.code === 'KeyX' && !event.repeat) {
      event.preventDefault();
      this.sceneRenderer.toggleRangeRings();
      return;
    }
    if (event.code === 'KeyF' && !event.repeat) {
      event.preventDefault();
      this.world.enqueueCommand({ type: 'deploy_countermeasures' });
      return;
    }
    if (event.code === 'KeyT' && !event.repeat) {
      event.preventDefault();
      if (event.shiftKey) {
        this.world.enqueueCommand({ type: 'set_target_lock', targetShipId: null });
        if (this.world.getState().paused) this.world.drainCommands();
        return;
      }
      const st = this.world.getState();
      const fs = st.flagship;
      if (fs === null) return;
      const cursor = this.viewport.getCursorWorldPosition();
      let bestId: number | null = null;
      let bestDistSq = cursor !== null ? 120 * 120 : Infinity;
      if (cursor !== null) {
        for (let i = 0; i < st.ships.length; i += 1) {
          const s = st.ships[i];
          if (s === undefined || s.faction === fs.faction) continue;
          const dSq = (s.x_M - cursor.worldX_M) ** 2 + (s.y_M - cursor.worldY_M) ** 2;
          if (dSq < bestDistSq) { bestDistSq = dSq; bestId = s.id; }
        }
      }
      if (bestId === null) {
        let nearSq = 420 * 420;
        for (let i = 0; i < st.ships.length; i += 1) {
          const s = st.ships[i];
          if (s === undefined || s.faction === fs.faction) continue;
          const dSq = (s.x_M - fs.x_M) ** 2 + (s.y_M - fs.y_M) ** 2;
          if (dSq < nearSq) { nearSq = dSq; bestId = s.id; }
        }
      }
      this.world.enqueueCommand({ type: 'set_target_lock', targetShipId: bestId === fs.lockedTargetShipId ? null : bestId });
      if (st.paused) this.world.drainCommands();
      return;
    }
    if (event.code === 'KeyP' && !event.repeat && this.world.coop !== undefined) {
      event.preventDefault();
      const cursor = this.viewport.getCursorWorldPosition();
      const cam = this.viewport.getCameraView();
      this.world.coop.sendContextPing(cursor?.worldX_M ?? cam.centerX_M, cursor?.worldY_M ?? cam.centerY_M);
      return;
    }
    if (event.code === 'Space') event.preventDefault();
    this.heldKeys.add(event.code);
    this.syncHelm();
    this.syncFiring();
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.heldKeys.delete(event.code);
    this.syncHelm();
    this.syncFiring();
  };

  private readonly onBlur = (): void => {
    this.heldKeys.clear();
    this.lmbFiring = false;
    this.rmbFiring = false;
    this.syncHelm();
    this.syncFiring();
  };

  private syncHelm(): void {
    if (this.world === null) return;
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
    if (this.world === null) return;
    const fireAll = this.heldKeys.has('KeyR');
    const g1 = this.lmbFiring || this.heldKeys.has('Digit1') || fireAll ? 1 : 0;
    const g2 = this.rmbFiring || this.heldKeys.has('Digit2') || fireAll ? 2 : 0;
    const g3 = this.heldKeys.has('Space') || this.heldKeys.has('Digit3') || fireAll ? 4 : 0;
    const groupsMask = fireAll ? ALL_MANUAL_GROUPS_MASK : g1 | g2 | g3;
    if (groupsMask !== this.lastGroupsMaskSent) {
      this.lastGroupsMaskSent = groupsMask;
      this.world.enqueueCommand({ type: 'set_firing', groupsMask });
    }
  }

  /** Updates turret world aim from cursor position when flagship is under manual control. */
  syncFrameAim(): void {
    if (!this.enabled || this.chartOpen || !this.viewport.isCursorOverCanvas() || this.world === null || this.world.getState().flagship?.aiControlled === true) return;
    const cursor = this.viewport.getCursorWorldPosition();
    if (cursor === null) return;
    if (
      Number.isNaN(this.lastAimX) ||
      Math.hypot(cursor.worldX_M - this.lastAimX, cursor.worldY_M - this.lastAimY) > 0.02
    ) {
      this.lastAimX = cursor.worldX_M;
      this.lastAimY = cursor.worldY_M;
      this.world.enqueueCommand({ type: 'set_aim', worldX_M: cursor.worldX_M, worldY_M: cursor.worldY_M });
    }
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.viewport.setPrimaryFireHandler(null);
    this.viewport.setSecondaryFireHandler(null);
    this.viewport.setDebugBreakHandler(null);
  }
}
