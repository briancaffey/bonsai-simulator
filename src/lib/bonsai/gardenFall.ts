// What lets go of the garden's trees and drifts down: a maple's or a
// persimmon's leaves in autumn, a plum's petals at the end of its flowering.
// Only a handful at a time and only from the trees near the eye, in one
// instanced draw. Nothing moves on the CPU: each leaf's fall is a function of
// the time (a slow drop, a drift downwind, a side-to-side flutter, a tumble),
// and at the ground it starts again from its branch. The leaf's outline is
// drawn by the shader (a maple's seven lobes, a persimmon's oval, a petal
// with its notch), so there is no texture to hold. The leaves already down,
// lying on the moss under the crowns, are in the same draw: they do not move.

import {
  InstancedMesh, PlaneGeometry, MeshStandardMaterial, InstancedBufferAttribute, DoubleSide, Matrix4, Vector3, Color, Quaternion, Euler,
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

/** A leaf or petal lying on the ground: where (world), which way it points, how big. */
export interface Lying {
  at: Vector3
  yaw: number
  size: number
  color: Color
  shape: FallShape
}

export interface Fall {
  mesh: InstancedMesh
  /** Where things fall from now: replaces what was. */
  set (from: FallFrom[]): void
  /** What lies on the ground now: replaces what was. */
  lie (down: Lying[]): void
  dispose (): void
}

/** Falling at once, and lying on the ground. */
const MAX = 48
const MAX_DOWN = 2600

export function buildFall (wind: Record<'uTime' | 'uBreeze', IUniform>): Fall {
  const geo = new PlaneGeometry(1, 1)
  // seed, how long a fall takes (s), how far it falls, its shape
  // (A lying leaf has no fall: its time is 0.)
  const aFall = new InstancedBufferAttribute(new Float32Array((MAX + MAX_DOWN) * 4), 4)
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
      // The tumble is set where the normal begins (before the position, in three's order), and turns both.
      .replace('#include <beginnormal_vertex>', [
        '#include <beginnormal_vertex>',
        'float fSeed = aFall.x;',
        // A tumble about an axis of its own, faster as it falls.
        'mat3 fR = aFall.y > 0.0 ? fallRot(vec3(sin(fSeed * 31.0), 0.6 + 0.3 * cos(fSeed * 17.0), cos(fSeed * 23.0)), uTime * (1.4 + fSeed * 1.8) + fSeed * 40.0) : mat3(1.0);',
        'objectNormal = fR * objectNormal;'
      ].join('\n'))
      .replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        'vLeafUv = uv; vShape = aFall.w;',
        'if (aFall.y > 0.0) {',
        'float fT = fract(uTime / aFall.y + fSeed);',
        // Grows out of nothing at the branch, and is gone at the ground.
        'float fGrow = smoothstep(0.0, 0.04, fT) * (1.0 - smoothstep(0.94, 1.0, fT));',
        'transformed = fR * (transformed * fGrow);',
        'vec3 fOff = vec3(0.0, -fT * aFall.z, 0.0);',
        // Downwind, more in a breeze; and a flutter from side to side, as a leaf slips one way and then the other.
        'fOff.xz += vec2(0.62, 0.35) * fT * aFall.z * (0.25 + 0.6 * uBreeze);',
        'fOff.xz += vec2(sin(fT * 11.0 + fSeed * 20.0), cos(fT * 8.0 + fSeed * 13.0)) * 0.35 * min(1.0, fT * 4.0);',
        'transformed += fOff / max(length(instanceMatrix[0].xyz), 1e-4);',
        '}'
      ].join('\n'))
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
  const mesh = new InstancedMesh(geo, mat, MAX + MAX_DOWN)
  mesh.count = 0
  // Bounded by what lies under the trees and the crowns above it (lie(), below).
  mesh.frustumCulled = false
  mesh.userData.info = 'ochiba'
  mesh.castShadow = false
  const M = new Matrix4(); const Q = new Quaternion(); const S = new Vector3(); const E = new Euler()
  /** How many lie on the ground: the falling ones come after them. */
  let down = 0
  let last: FallFrom[] = []
  const set = (from: FallFrom[]) => {
    last = from
    const n = Math.min(MAX, from.length)
    for (let j = 0; j < n; j++) {
      const i = down + j
      const f = from[j] as FallFrom
      M.makeScale(f.size, f.size, f.size).setPosition(f.at)
      mesh.setMatrixAt(i, M)
      mesh.setColorAt(i, f.color)
      const drop = Math.max(0.5, f.at.y - f.ground)
      // A leaf falls about a metre a second, a petal slower; each its own.
      const speed = f.shape === 'petal' ? 0.9 : 1.6
      aFall.setXYZW(i, ((j * 0.6180339) % 1), drop / speed * (0.8 + ((j * 0.37) % 0.4)), drop, SHAPE[f.shape])
    }
    mesh.count = down + n
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) { mesh.instanceColor.needsUpdate = true }
    aFall.needsUpdate = true
    // With leaves lying, culled as a whole by them and the crowns above, with room for what falls; falling alone, never.
    mesh.frustumCulled = down > 0
    if (down) {
      mesh.computeBoundingSphere()
      if (mesh.boundingSphere) { mesh.boundingSphere.radius += 8 }
    }
  }
  return {
    mesh,
    set,
    lie (list: Lying[]) {
      down = Math.min(MAX_DOWN, list.length)
      for (let i = 0; i < down; i++) {
        const f = list[i] as Lying
        // Flat on the ground, a little tipped where one lies over another.
        E.set(-Math.PI / 2 + ((i * 0.377) % 0.24) - 0.12, f.yaw, 0, 'YXZ')
        M.compose(f.at, Q.setFromEuler(E), S.setScalar(f.size))
        mesh.setMatrixAt(i, M)
        mesh.setColorAt(i, f.color)
        aFall.setXYZW(i, 0, 0, 0, SHAPE[f.shape])
      }
      // What was falling, after them.
      set(last)
    },
    dispose () { geo.dispose(); mat.dispose(); mesh.dispose() }
  }
}
