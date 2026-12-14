// The driven vehicle's lamps on the land and the road, drawn in the shaders
// of what they fall on rather than by lights of the scene's own.
//
// A dipped beam is not a cone. Its lamps throw most of their light just
// under the horizon, a little to the kerb side, and almost none above a
// sharp cut-off: level toward oncoming traffic (the right, in Japan) and
// stepping up some fifteen degrees toward the kerb (the left). The road is
// lit evenly out to 25 or 30 m and then goes dark at once; the verge and the
// wall on the left are lit higher up than the lane on the right; the guard
// rail's reflectors answer from far beyond the pool. The tail lamps redden
// the road for a metre or two behind.
//
// One function gives the light a point receives (before its own cosine), and
// the direction it comes from; land.ts and road.ts add it where they light
// their materials. A few dozen operations a pixel on the ground, the road
// and its furniture; nothing at all while the lamps are off. No shadows: the
// car is the only lamp, so what it lights it also sees.

import { Vector3 } from 'three'

/** The beam and the tail lamps: where, which way, how bright (0 when off). drive.ts sets them each frame. */
export const CAR_LAMP = {
  /** Between the headlamps, in the scene; the vehicle's forward, level; the beam's strength. */
  uCarLampP: { value: new Vector3() },
  uCarLampF: { value: new Vector3(1, 0, 0) },
  uCarLampOn: { value: 0 },
  /** Between the tail lamps; their strength (more when braking). */
  uCarTailP: { value: new Vector3() },
  uCarTailOn: { value: 0 }
}

export const CAR_LAMP_GLSL = /* glsl */`
uniform vec3 uCarLampP; uniform vec3 uCarLampF; uniform float uCarLampOn;
uniform vec3 uCarTailP; uniform float uCarTailOn;
// The headlamps' light at p (scene units), as it arrives square on, and where from (world, toward the lamp).
vec3 carBeam (vec3 p, out vec3 toLamp) {
  toLamp = vec3(0.0, 1.0, 0.0);
  if (uCarLampOn < 0.001) { return vec3(0.0); }
  vec3 d = (p - uCarLampP) / 2.5;
  float along = dot(d, uCarLampF);
  if (along < 0.3) { return vec3(0.0); }
  toLamp = -normalize(d);
  vec3 R = normalize(cross(uCarLampF, vec3(0.0, 1.0, 0.0)));
  float h = dot(d, R) / along; float v = d.y / along;
  // The cut-off: just under level toward the right, stepping up toward the kerb on the left.
  float cut = mix(-0.008, 0.045, smoothstep(0.0, -0.14, h));
  float beam = smoothstep(cut + 0.01, cut - 0.004, v);
  // A broad, dim spread to the sides and down, and the hot spot just under the cut-off, a little left.
  float spread = exp(-h * h / 0.2) * smoothstep(-0.5, -0.05, v);
  float hot = exp(-pow((h + 0.06) / 0.16, 2.0)) * exp(-pow((v + 0.022) / 0.045, 2.0));
  float I = (0.05 * spread + hot) * beam;
  return vec3(1.0, 0.94, 0.82) * uCarLampOn * I / max(dot(d, d), 1.0);
}
// The tail lamps' red on what is close behind them.
vec3 carTail (vec3 p, out vec3 toLamp) {
  toLamp = vec3(0.0, 1.0, 0.0);
  if (uCarTailOn < 0.001) { return vec3(0.0); }
  vec3 d = (p - uCarTailP) / 2.5;
  float back = -dot(normalize(d), uCarLampF);
  if (back < 0.0) { return vec3(0.0); }
  toLamp = -normalize(d);
  return vec3(1.0, 0.06, 0.03) * uCarTailOn * back / max(dot(d, d), 0.25);
}
// All of it on a matte surface of albedo a and world normal n.
vec3 carLampOn (vec3 a, vec3 p, vec3 n) {
  vec3 l1; vec3 l2;
  vec3 e = carBeam(p, l1) * max(dot(n, l1), 0.0) + carTail(p, l2) * max(dot(n, l2), 0.0);
  return a * e;
}
`

/**
 * Hooks a standard material for the lamps: their light goes through the
 * material's own shading (so wet asphalt shines in them as it should).
 */
export function lampLit (shader: { uniforms: Record<string, unknown>, fragmentShader: string }) {
  Object.assign(shader.uniforms, CAR_LAMP)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\n' + CAR_LAMP_GLSL)
    .replace('#include <lights_fragment_end>', `{
      vec3 cwP = cameraPosition + (vec4(geometryPosition, 0.0) * viewMatrix).xyz;
      vec3 cl; vec3 ce = carBeam(cwP, cl);
      if (ce.r + ce.g > 0.0) {
        IncidentLight il; il.color = ce; il.direction = normalize((viewMatrix * vec4(cl, 0.0)).xyz); il.visible = true;
        RE_Direct(il, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      }
      ce = carTail(cwP, cl);
      if (ce.r > 0.0) {
        IncidentLight il; il.color = ce; il.direction = normalize((viewMatrix * vec4(cl, 0.0)).xyz); il.visible = true;
        RE_Direct(il, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      }
    }
    #include <lights_fragment_end>`)
}
