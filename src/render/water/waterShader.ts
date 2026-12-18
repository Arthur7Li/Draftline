export const WATER_VERTEX_GLSL = `
precision highp float;

attribute vec2 aPosition;
attribute vec2 aUV;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;

varying vec2 vUV;

void main(void) {
  vec2 pos = (uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0)).xy;
  gl_Position = vec4(pos, 0.0, 1.0);
  vUV = aUV;
}
`;

export const WATER_FRAGMENT_GLSL = `
precision highp float;

varying vec2 vUV;

uniform vec2 uCenter;
uniform float uPpm;
uniform vec2 uScreen;
uniform float uTime;
uniform float uOctaves;
uniform float uIslandCount;
uniform vec4 uIslands[48];
uniform vec3 uDeepOcean;
uniform vec3 uMidWater;
uniform vec3 uShallowWater;
uniform vec3 uHarborWater;
uniform vec3 uLightDir;
uniform vec3 uSpecColor;
uniform float uSwellScale;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float waterFbm(vec2 p, float t) {
  float sum = 0.0;
  float amp = 0.52;
  vec2 shift = vec2(0.32 * t, -0.21 * t);
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int o = 0; o < 4; o++) {
    if (float(o) >= uOctaves) break;
    float n = valueNoise(p + shift);
    sum += n * amp;
    p = rot * (p * 1.92);
    shift = rot * (-shift * 1.18);
    amp *= 0.5;
  }
  return sum;
}

float waveHeight(vec2 worldPos, float t) {
  vec2 p = mod(worldPos * 0.052, 512.0);
  return waterFbm(p + vec2(0.06 * t, -0.04 * t), t);
}

vec2 fastRippleGrad(vec2 p, float t) {
  vec2 rp = mod(p, 2048.0);
  float a = rp.x * 0.18 + rp.y * 0.11 + t * 1.15;
  float b = -rp.x * 0.13 + rp.y * 0.21 - t * 0.95;
  float c = rp.x * 0.31 - rp.y * 0.27 + t * 1.65;
  float gx = cos(a) * 0.18 - cos(b) * 0.13 + cos(c) * 0.22;
  float gy = cos(a) * 0.11 + cos(b) * 0.21 - cos(c) * 0.19;
  return vec2(gx, gy);
}

void main(void) {
  vec2 worldPos = uCenter + (vUV - 0.5) * uScreen / max(0.25, uPpm);
  float detailFade = smoothstep(1.2, 7.5, uPpm);

  // Broad deep-ocean swell + single-FBM wave surface + fast analytic normal
  vec2 sp = mod(worldPos, 2048.0);
  float swell = sin(sp.x * 0.022 + sp.y * 0.015 + uTime * 0.55) * 0.5 + 0.5;
  float h = waveHeight(worldPos, uTime);
  vec2 grad = fastRippleGrad(worldPos, uTime) * (0.28 + 0.45 * h) * detailFade * uSwellScale;
  vec3 normal = normalize(vec3(-grad.x * 1.6, -grad.y * 1.6, 1.0));

  vec3 lightDir = normalize(uLightDir);
  float diffuse = clamp(dot(normal, lightDir), 0.0, 1.0);
  vec3 halfVec = normalize(lightDir + vec3(0.0, 0.0, 1.0));
  float spec = pow(max(0.0, dot(normal, halfVec)), 36.0) * detailFade;

  float waveMix = mix(0.25, 0.78, h) * (0.65 + 0.35 * swell);
  vec3 color = mix(uDeepOcean, uMidWater, mix(0.35, waveMix, 0.35 + 0.65 * detailFade));
  color += uSpecColor * 0.085 * diffuse;
  color += uSpecColor * spec * 0.34;

  // Coastal bathymetry & animated shore surf foam around nearest islands & ports
  float shallowFactor = 0.0;
  float harborFactor = 0.0;
  float foamFactor = 0.0;
  for (int i = 0; i < 48; i++) {
    if (float(i) >= uIslandCount) break;
    vec4 entry = uIslands[i];
    float r = max(1.0, entry.z);
    float d = length(worldPos - entry.xy) / r;
    if (entry.w < 0.5) {
      float s = 1.0 - smoothstep(1.0, 1.65, d);
      shallowFactor = max(shallowFactor, s);
      if (d > 0.94 && d < 1.18) {
        float surfWave = sin((d - 1.0) * 42.0 - uTime * 2.2 + h * 4.5);
        float band = smoothstep(1.16, 1.0, d) * smoothstep(0.95, 1.01, d);
        foamFactor = max(foamFactor, band * smoothstep(0.05, 0.78, surfWave));
      }
    } else {
      float hb = 1.0 - smoothstep(0.7, 1.1, d);
      harborFactor = max(harborFactor, hb);
    }
  }

  color = mix(color, uShallowWater, shallowFactor * 0.65);
  color = mix(color, uHarborWater, harborFactor * 0.45);
  color = mix(color, vec3(0.76, 0.91, 0.97), foamFactor * 0.28 * (0.4 + 0.6 * detailFade) * mix(0.9, 1.25, clamp(uSwellScale - 0.9, 0.0, 1.0)));

  gl_FragColor = vec4(color, 1.0);
}
`;
