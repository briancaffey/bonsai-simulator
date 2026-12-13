// Light the land shares: slow cloud shadows drifting over everything, a warm
// low sun that rims the crowns and roofs in the late light, and a cool fill
// so the shade stays readable instead of going muddy. One set of uniforms,
// added to the land's own materials (never the room's).

import { Color, type WebGLProgramParametersWithUniforms } from 'three'
import { smooth, lerp } from './rng'
import type { Wind } from './garden'

export interface LandShade {
  /** Add the land's light to a Lambert or Standard material's shader, after its own changes. */
  apply (shader: WebGLProgramParametersWithUniforms): void
  setSun (v: number): void
}

/** Value noise and the cloud shadow at a point on the ground (world xz). */
export const CLOUD_GLSL = `
float lsH (vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float lsN (vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lsH(i), lsH(i + vec2(1.0, 0.0)), f.x), mix(lsH(i + vec2(0.0, 1.0)), lsH(i + vec2(1.0, 1.0)), f.x), f.y); }
float landCloud (vec2 p, float t) {
  vec2 q = p / 340.0 + vec2(t * 0.0021, t * 0.0013);
  float n = lsN(q) * 0.55 + lsN(q * 2.07 + 3.1) * 0.3 + lsN(q * 4.3 + 7.7) * 0.15;
  return smoothstep(0.5, 0.68, n);
}
`

export function makeLandShade (wind: Wind): LandShade {
  const u = {
    uGold: { value: new Color(0, 0, 0) },
    uFill: { value: new Color(0, 0, 0) },
    uCloudAmt: { value: 0.3 }
  }
  return {
    apply (shader) {
      Object.assign(shader.uniforms, u, { uTime: wind.uTime, uSunDir: wind.uSunDir })
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLandW;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\nvLandW = (inverse(viewMatrix) * mvPosition).xyz;')
      const has = (name: string) => new RegExp(`uniform\\s+\\w+\\s+${name}\\b`).test(shader.fragmentShader)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', [
          '#include <common>',
          'varying vec3 vLandW;',
          'uniform vec3 uGold; uniform vec3 uFill; uniform float uCloudAmt;',
          has('uTime') ? '' : 'uniform float uTime;',
          has('uSunDir') ? '' : 'uniform vec3 uSunDir;',
          CLOUD_GLSL
        ].join('\n'))
        .replace('#include <opaque_fragment>', [
          '{',
          '  float cloudSh = landCloud(vLandW.xz, uTime) * uCloudAmt;',
          '  vec3 lsV = normalize(vViewPosition);',
          '  float lsSun = max(dot(normal, uSunDir), 0.0);',
          '  outgoingLight *= 1.0 - cloudSh;',
          '  outgoingLight += diffuseColor.rgb * (uGold * lsSun * (1.0 - cloudSh * 2.0) + uFill);',
          // A rim where the low sun grazes the edge of a crown or a roof.
          '  float lsRim = pow(1.0 - clamp(dot(normal, lsV), 0.0, 1.0), 3.0) * (0.25 + 0.75 * lsSun);',
          '  outgoingLight += mix(diffuseColor.rgb, vec3(1.0), 0.35) * uGold * lsRim * 0.5;',
          '}',
          '#include <opaque_fragment>'
        ].join('\n'))
    },
    setSun (v: number) {
      // Strongest when the sun is low but up: the golden hour.
      const gold = smooth(0.04, 0.16, v) * (1 - smooth(0.32, 0.6, v))
      u.uGold.value.set('#ffa860').multiplyScalar(gold * 1.3)
      u.uFill.value.set('#5a6c88').multiplyScalar(lerp(0.12, 0.03, smooth(0.2, 0.8, v)) * smooth(0.02, 0.12, v))
      u.uCloudAmt.value = lerp(0.12, 0.3, smooth(0.15, 0.6, v))
    }
  }
}
