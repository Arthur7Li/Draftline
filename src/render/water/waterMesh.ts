import { Container, Mesh, MeshGeometry, Shader, UniformGroup } from 'pixi.js';
import type { GraphicsQuality } from '../../schemas/graphicsSettings';
import type { ReadonlyWorldState } from '../../sim/worldTypes';
import { QUALITY_PROFILES } from '../qualityProfiles';
import type { ReadonlyCameraView } from '../viewport';
import { WATER_FRAGMENT_GLSL, WATER_VERTEX_GLSL } from './waterShader';

const MAX_SHADER_ISLANDS = 48;
const REFRESH_MOVE_THRESHOLD_M = 12;

interface SpatialEntry {
  x_M: number;
  y_M: number;
  radius_M: number;
  kind: number;
  distSq: number;
}

/**
 * Full-screen WebGL water shader pass rendering animated ocean swell, wave specular glint,
 * zoom-adaptive wave detail, and coastal bathymetry / shore foam around islands and ports.
 */
export class WaterMesh {
  private readonly parentLayer: Container;
  private readonly geometry: MeshGeometry;
  private readonly uniforms: UniformGroup;
  private readonly shader: Shader;
  private readonly mesh: Mesh<MeshGeometry, Shader>;
  private readonly islandData = new Float32Array(MAX_SHADER_ISLANDS * 4);
  private readonly centerVec = new Float32Array(2);
  private readonly screenVec = new Float32Array(2);
  private readonly candidates: SpatialEntry[] = [];

  private lastTerrainRev = -1;
  private lastPortRev = -1;
  private lastRefreshX = Number.NaN;
  private lastRefreshY = Number.NaN;
  private lastRefreshPpm = Number.NaN;

  constructor(backgroundLayer: Container) {
    this.parentLayer = backgroundLayer;
    this.geometry = new MeshGeometry({
      positions: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
      uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
      indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
    });
    this.uniforms = new UniformGroup({
      uCenter: { value: this.centerVec, type: 'vec2<f32>' },
      uPpm: { value: 10, type: 'f32' },
      uScreen: { value: this.screenVec, type: 'vec2<f32>' },
      uTime: { value: 0, type: 'f32' },
      uOctaves: { value: 4, type: 'f32' },
      uIslandCount: { value: 0, type: 'f32' },
      uIslands: { value: this.islandData, type: 'vec4<f32>', size: MAX_SHADER_ISLANDS },
    });
    this.shader = Shader.from({
      gl: { vertex: WATER_VERTEX_GLSL, fragment: WATER_FRAGMENT_GLSL },
      resources: { waterUniforms: this.uniforms },
    });
    this.mesh = new Mesh({ geometry: this.geometry, shader: this.shader });
    for (let i = 0; i < MAX_SHADER_ISLANDS; i += 1) {
      this.candidates.push({ x_M: 0, y_M: 0, radius_M: 0, kind: 0, distSq: 0 });
    }
    this.parentLayer.addChild(this.mesh);
  }

  setVisible(visible: boolean): void {
    this.mesh.visible = visible;
  }

  resetCaches(): void {
    this.lastTerrainRev = -1;
    this.lastPortRev = -1;
    this.lastRefreshX = Number.NaN;
    this.lastRefreshY = Number.NaN;
    this.lastRefreshPpm = Number.NaN;
  }

  update(state: ReadonlyWorldState, cam: ReadonlyCameraView, quality: GraphicsQuality): void {
    if (!this.mesh.visible) return;
    const w = Math.max(1, cam.viewportWidthPx);
    const h = Math.max(1, cam.viewportHeightPx);
    if (this.mesh.scale.x !== w || this.mesh.scale.y !== h) {
      this.mesh.scale.set(w, h);
    }

    this.centerVec[0] = cam.centerX_M;
    this.centerVec[1] = cam.centerY_M;
    this.screenVec[0] = w;
    this.screenVec[1] = h;
    this.uniforms.uniforms.uPpm = cam.pixelsPerMeter;
    this.uniforms.uniforms.uTime = state.simTimeS;
    this.uniforms.uniforms.uOctaves = QUALITY_PROFILES[quality].waterOctaves;

    const moved =
      Number.isNaN(this.lastRefreshX) ||
      Math.hypot(cam.centerX_M - this.lastRefreshX, cam.centerY_M - this.lastRefreshY) > REFRESH_MOVE_THRESHOLD_M ||
      Math.abs(cam.pixelsPerMeter - this.lastRefreshPpm) / Math.max(1, this.lastRefreshPpm) > 0.15;

    if (moved || this.lastTerrainRev !== state.terrainRevision || this.lastPortRev !== state.portRevision) {
      this.refreshVisibleFeatures(state, cam);
    }
  }

  private insertCandidate(
    x: number,
    y: number,
    r: number,
    kind: number,
    cx: number,
    cy: number,
    viewRadius_M: number,
    used: number,
  ): number {
    const dx = x - cx;
    const dy = y - cy;
    const dSq = dx * dx + dy * dy;
    const maxRange = viewRadius_M + r * 1.8;
    if (dSq > maxRange * maxRange) return used;

    if (used < MAX_SHADER_ISLANDS) {
      const slot = this.candidates[used];
      if (slot !== undefined) {
        slot.x_M = x; slot.y_M = y; slot.radius_M = r; slot.kind = kind; slot.distSq = dSq;
      }
      return used + 1;
    }

    let farthestIdx = 0;
    let maxDistSq = -1;
    for (let i = 0; i < MAX_SHADER_ISLANDS; i += 1) {
      const entry = this.candidates[i];
      if (entry !== undefined && entry.distSq > maxDistSq) {
        maxDistSq = entry.distSq;
        farthestIdx = i;
      }
    }
    if (dSq < maxDistSq) {
      const target = this.candidates[farthestIdx];
      if (target !== undefined) {
        target.x_M = x; target.y_M = y; target.radius_M = r; target.kind = kind; target.distSq = dSq;
      }
    }
    return used;
  }

  private refreshVisibleFeatures(state: ReadonlyWorldState, cam: ReadonlyCameraView): void {
    this.lastTerrainRev = state.terrainRevision;
    this.lastPortRev = state.portRevision;
    this.lastRefreshX = cam.centerX_M;
    this.lastRefreshY = cam.centerY_M;
    this.lastRefreshPpm = cam.pixelsPerMeter;

    const viewRadius_M = Math.hypot(cam.viewportWidthPx, cam.viewportHeightPx) * 0.5 / Math.max(0.25, cam.pixelsPerMeter) + 90;
    let used = 0;

    for (let i = 0; i < state.obstacles.length; i += 1) {
      const obs = state.obstacles[i];
      if (obs !== undefined) {
        used = this.insertCandidate(obs.x_M, obs.y_M, obs.radius_M, 0, cam.centerX_M, cam.centerY_M, viewRadius_M, used);
      }
    }
    for (let i = 0; i < state.ports.length; i += 1) {
      const port = state.ports[i];
      if (port !== undefined) {
        used = this.insertCandidate(port.x_M, port.y_M, port.radius_M, 1, cam.centerX_M, cam.centerY_M, viewRadius_M, used);
      }
    }

    for (let i = 0; i < used; i += 1) {
      const c = this.candidates[i];
      if (c === undefined) continue;
      const base = i * 4;
      this.islandData[base] = c.x_M;
      this.islandData[base + 1] = c.y_M;
      this.islandData[base + 2] = c.radius_M;
      this.islandData[base + 3] = c.kind;
    }
    this.uniforms.uniforms.uIslandCount = used;
  }

  destroy(): void {
    this.parentLayer.removeChild(this.mesh);
    this.mesh.destroy({ children: false });
    this.geometry.destroy();
    this.shader.destroy();
  }
}
