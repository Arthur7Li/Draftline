import { Container, Mesh, MeshGeometry, Shader, UniformGroup } from 'pixi.js';
import type { GraphicsQuality } from '../../schemas/graphicsSettings';
import type { ReadonlyWorldState } from '../../sim/worldTypes';
import type { EnvironmentFrameState } from '../environment';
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
  private readonly deepVec = new Float32Array([0.028, 0.082, 0.132]);
  private readonly midVec = new Float32Array([0.042, 0.128, 0.192]);
  private readonly shallowVec = new Float32Array([0.078, 0.275, 0.325]);
  private readonly harborVec = new Float32Array([0.022, 0.068, 0.115]);
  private readonly lightVec = new Float32Array([-0.48, -0.68, 0.55]);
  private readonly specVec = new Float32Array([0.24, 0.44, 0.56]);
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
      uDeepOcean: { value: this.deepVec, type: 'vec3<f32>' },
      uMidWater: { value: this.midVec, type: 'vec3<f32>' },
      uShallowWater: { value: this.shallowVec, type: 'vec3<f32>' },
      uHarborWater: { value: this.harborVec, type: 'vec3<f32>' },
      uLightDir: { value: this.lightVec, type: 'vec3<f32>' },
      uSpecColor: { value: this.specVec, type: 'vec3<f32>' },
      uSwellScale: { value: 1.0, type: 'f32' },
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

  update(
    state: ReadonlyWorldState,
    cam: ReadonlyCameraView,
    quality: GraphicsQuality,
    env: EnvironmentFrameState,
  ): void {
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
    this.deepVec[0] = env.deepOcean[0]; this.deepVec[1] = env.deepOcean[1]; this.deepVec[2] = env.deepOcean[2];
    this.midVec[0] = env.midWater[0]; this.midVec[1] = env.midWater[1]; this.midVec[2] = env.midWater[2];
    this.shallowVec[0] = env.shallowWater[0]; this.shallowVec[1] = env.shallowWater[1]; this.shallowVec[2] = env.shallowWater[2];
    this.harborVec[0] = env.harborWater[0]; this.harborVec[1] = env.harborWater[1]; this.harborVec[2] = env.harborWater[2];
    this.lightVec[0] = env.lightDir[0]; this.lightVec[1] = env.lightDir[1]; this.lightVec[2] = env.lightDir[2];
    this.specVec[0] = env.specColor[0]; this.specVec[1] = env.specColor[1]; this.specVec[2] = env.specColor[2];
    this.uniforms.uniforms.uPpm = cam.pixelsPerMeter;
    this.uniforms.uniforms.uTime = state.simTimeS % 3600;
    this.uniforms.uniforms.uOctaves = QUALITY_PROFILES[quality].waterOctaves;
    this.uniforms.uniforms.uSwellScale = env.swellScale;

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
