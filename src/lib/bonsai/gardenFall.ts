// What lets go of the garden's trees and drifts down: a maple's or a
// persimmon's leaves in autumn, a plum's petals at the end of its flowering.
// Only a handful at a time and only from the trees near the eye, in one
// instanced draw. Nothing moves on the CPU: each leaf's fall is a function of
// the time (a slow drop, a drift downwind, a side-to-side flutter, a tumble),
// and at the ground it starts again from its branch. The leaf's outline is
// drawn by the shader (a maple's seven lobes, a persimmon's oval, a petal
// with its notch), so there is no texture to hold.

import {
  InstancedMesh, PlaneGeometry, MeshStandardMaterial, InstancedBufferAttribute, DoubleSide, Matrix4, Vector3, Color,
  type IUniform, type WebGLProgramParametersWithUniforms
} from 'three'

/** The outline a falling thing has. */
export type FallShape = 'maple' | 'oval' | 'petal'
const SHAPE: Record<FallShape, number> = { maple: 0, oval: 1, petal: 2 }

export interface FallFrom {
  /** Where on the crown it lets go (world), and the ground below it. */
  at: Vector3
  ground: number
  color: Color
  shape: FallShape
  /** Its size in world units. */
  size: number
}

export interface Fall {
  mesh: InstancedMesh
  /** Where things fall from now: replaces what was. */
  set (from: FallFrom[]): void
  dispose (): void
}

const MAX = 48

export function buildFall (wind: Record<'uTime' | 'uBreeze', IUniform>): Fall {
  const geo = new PlaneGeometry(1, 1)
  // seed, how long a fall takes (s), how far it falls, its shape
  const aFall = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4)
  geo.setAttribute('aFall', aFall)
  const mat = new MeshStandardMaterial({ side: DoubleSide, roughness: 0.7, alphaTest: 0.5, transparent: false })
  mat.customProgramCacheKey = () => 'gardenFall'
  mat.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    Object.assign(shader.uniforms, { uTime: wind.uTime, uBreeze: wind.uBreeze })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', [
        '#include <common>',
        'uniform float uTime; uniform float uBreeze;',
        'attribute vec4 aFall;',
        'varying vec2 vLeafUv; varying float vShape;',
        'mat3 fallRot (vec3 a, float ang) { a = normalize(a); float s = sin(ang); float c = cos(ang); float oc = 1.0 - c;',
        '  return mat3(oc * a.x * a.x + c, oc * a.x * a.y + a.z * s, oc * a.z * a.x - a.y * s,',
        '              oc * a.x * a.y - a.z * s, oc * a.y * a.y + c, oc * a.y * a.z + a.x * s,',
        '              oc * a.z * a.x + a.y * s, oc * a.y * a.z - a.x * s, oc * a.z * a.z + c); }'
      ].join('\n'))
      .replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        'vLeafUv = uv; vShape = aFall.w;',
        'float fSeed = aFall.x;',
        'float fT = fract(uTime / aFall.y + fSeed);',
        // A tumble about an axis of its own, faster as it falls.
        'mat3 fR = fallRot(vec3(sin(fSeed * 31.0), 0.6 + 0.3 * cos(fSeed * 17.0), cos(fSeed * 23.0)), uTime * (1.4 + fSeed * 1.8) + fSeed * 40.0);',
        // Grows out of nothing at the branch, and is gone at the ground.
        'float fGrow = smoothstep(0.0, 0.04, fT) * (1.0 - smoothstep(0.94, 1.0, fT));',
        'transformed = fR * (transformed * fGrow);',
        'vec3 fOff = vec3(0.0, -fT * aFall.z, 0.0);',
        // Downwind, more in a breeze; and a flutter from side to side, as a leaf slips one way and then the other.
        'fOff.xz += vec2(0.62, 0.35) * fT * aFall.z * (0.25 + 0.6 * uBreeze);',
        'fOff.xz += vec2(sin(fT * 11.0 + fSeed * 20.0), cos(fT * 8.0 + fSeed * 13.0)) * 0.35 * min(1.0, fT * 4.0);',
        'transformed += fOff / max(length(instanceMatrix[0].xyz), 1e-4);'
      ].join('\n'))
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\ntransformedNormal = normalize(normalMatrix * (fR * objectNormal));')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vLeafUv; varying float vShape;')
      .replace('#include <alphatest_fragment>', [
        '{',
        '  vec2 q = vLeafUv - 0.5;',
        '  float inside;',
        '  if (vShape < 0.5) {',
        // Seven lobes, the longest at the tip, cut deep between them.
        '    float ang = atan(q.x, q.y + 0.08);',
        '    float rr = length(vec2(q.x, q.y + 0.08));',
        '    float lobe = pow(abs(cos(ang * 3.5)), 0.7);',
        '    float rmax = 0.16 + 0.3 * lobe * (1.0 - 0.35 * abs(ang) / 3.1416);',
        '    inside = step(rr, rmax) + step(abs(q.x), 0.012) * step(q.y, -0.05) * step(-0.5, q.y);',
        '  } else if (vShape < 1.5) {',
        '    vec2 e = q / vec2(0.3, 0.47);',
        '    inside = step(dot(e, e), 1.0);',
        '  } else {',
        // A petal: round, with a notch at its outer edge.
        '    vec2 e = q / vec2(0.42, 0.46);',
        '    inside = step(dot(e, e), 1.0) * (1.0 - step(length(q - vec2(0.0, 0.46)), 0.1));',
        '  }',
        '  if (inside < 0.5) discard;',
        '}',
        '#include <alphatest_fragment>'
      ].join('\n'))
  }
  const mesh = new InstancedMesh(geo, mat, MAX)
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.userData.info = 'ochiba'
  mesh.castShadow = false
  const M = new Matrix4()
  return {
    mesh,
    set (from: FallFrom[]) {
      const n = Math.min(MAX, from.length)
      for (let i = 0; i < n; i++) {
        const f = from[i] as FallFrom
        M.makeScale(f.size, f.size, f.size).setPosition(f.at)
        mesh.setMatrixAt(i, M)
        mesh.setColorAt(i, f.color)
        const drop = Math.max(0.5, f.at.y - f.ground)
        // A leaf falls about a metre a second, a petal slower; each its own.
        const speed = f.shape === 'petal' ? 0.9 : 1.6
        aFall.setXYZW(i, ((i * 0.6180339) % 1), drop / speed * (0.8 + ((i * 0.37) % 0.4)), drop, SHAPE[f.shape])
      }
      mesh.count = n
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) { mesh.instanceColor.needsUpdate = true }
      aFall.needsUpdate = true
    },
    dispose () { geo.dispose(); mat.dispose(); mesh.dispose() }
  }
}
