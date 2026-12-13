// Materials for things that stand in the open, as the dry garden's do: lit
// by the sun and by the sky (a little emissive light, in the colour of the
// thing itself, that fades with the daylight), and in winter, if asked,
// whitened by snow wherever they face the sky. The snow is in the shader:
// it costs no geometry and no draw calls.

import { MeshStandardMaterial, Color, type IUniform, type WebGLProgramParametersWithUniforms } from 'three'

type Opts = ConstructorParameters<typeof MeshStandardMaterial>[0]
export type Shader = WebGLProgramParametersWithUniforms

export interface Outdoor {
  /**
   * A standard material with `sky` of the open sky's light. `key` names the
   * shader variant (materials with the same key must be patched the same
   * way); `snow` lets snow lie on it; `extra` patches its shader further.
   */
  mat (o: Opts, sky: number, key: string, x?: { snow?: boolean, extra?: (s: Shader) => void }): MeshStandardMaterial
  setSun (v: number): void
  /** How much snow lies on what faces the sky, 0..1. */
  snow: IUniform<number>
}

/** A little value noise, for the edges of snow and the like; `hash2` and `vnoise` in GLSL. */
export const GLSL_NOISE = [
  'float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
  'float vnoise(vec2 p) {',
  '  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);',
  '}'
].join('\n')

/**
 * Outdoor materials for one place; `floor` is the lowest height snow lies
 * at (it does not lie on water).
 */
export function outdoors (keep: <T extends { dispose(): void }>(x: T) => T, floor: number): Outdoor {
  const lit: MeshStandardMaterial[] = []
  const snow = { value: 0 }
  return {
    snow,
    mat (o, sky, key, x = {}) {
      const m = keep(new MeshStandardMaterial({ emissive: new Color('#ffffff'), ...o }))
      m.userData.sky = sky
      lit.push(m)
      m.customProgramCacheKey = () => 'outdoor:' + key
      m.onBeforeCompile = (shader) => {
        // The sky's light takes the colour of what it falls on.
        shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= diffuseColor.rgb;')
        if (x.snow) {
          shader.uniforms.uSnow = snow
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vSnowP;\nvarying vec3 vSnowN;')
            .replace('#include <project_vertex>', [
              '#include <project_vertex>',
              'vec4 snowW = vec4(transformed, 1.0);',
              'vec3 snowN = objectNormal;',
              '#ifdef USE_INSTANCING',
              'snowW = instanceMatrix * snowW; snowN = mat3(instanceMatrix) * snowN;',
              '#endif',
              'vSnowP = (modelMatrix * snowW).xyz;',
              'vSnowN = normalize(mat3(modelMatrix) * snowN);'
            ].join('\n'))
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>\nuniform float uSnow;\nvarying vec3 vSnowP;\nvarying vec3 vSnowN;\n${GLSL_NOISE}`)
            .replace('#include <color_fragment>', [
              '#include <color_fragment>',
              'float snowEdge = vnoise(vSnowP.xz * 3.1) * 0.5 + vnoise(vSnowP.xz * 11.0) * 0.25;',
              `float snowAmt = uSnow * smoothstep(0.42, 0.78, normalize(vSnowN).y + snowEdge * 0.5 - (1.0 - uSnow) * 0.6) * step(${floor.toFixed(3)}, vSnowP.y);`,
              'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.95), snowAmt);'
            ].join('\n'))
        }
        x.extra?.(shader)
      }
      return m
    },
    setSun (v: number) {
      for (const m of lit) { m.emissiveIntensity = (m.userData.sky as number) * (0.03 + 0.97 * v) }
    }
  }
}
