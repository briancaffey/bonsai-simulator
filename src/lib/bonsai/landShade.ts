// The light the land shares. The valley has its own sun, from the south-west,
// lower and warmer as the slider goes toward evening; the room keeps its own.
// Every surface of the land is lit by the same few lines: a wrapped sun, a
// sky above and a warm bounce below, slow cloud shadows drifting over all of
// it, a rim where the low sun grazes an edge, and a haze that lies thicker in
// the valley bottom. One set of uniforms for all of it.

import { Color, Vector3, type IUniform, type WebGLProgramParametersWithUniforms } from 'three'
import { smooth, lerp } from './rng'
import type { Wind } from './garden'
import { CAR_LAMP, CAR_LAMP_GLSL } from './carLamp'

export interface LandShade {
  /**
   * Light a Lambert or Standard material of the land's. With `relight` its
   * own lighting is replaced by the land's (wrap: how far the light reaches
   * round, 0 for ground, more for foliage); without it the land's light is
   * only added (the house, which the room's sun already lights).
   */
  apply (shader: WebGLProgramParametersWithUniforms, relight?: { wrap: number, sunlit?: string }): void
  /** The uniforms the land's own shaders use with `LAND_GLSL`. */
  uniforms: Record<string, IUniform>
  /** Toward the land's sun, in world space. */
  sunDir: Vector3
  /**
   * The day's light (0 night .. 1 full day), and where it comes from: the
   * sun, or the moon at night. `sky` greys and hazes it for the weather.
   */
  setSun (v: number, dir?: Vector3, sky?: { grey: number, cloud: number, haze: number, wet?: number }): void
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

/** The land's light: albedo, world normal, world position, view direction (toward the eye), wrap, occlusion. */
export const LAND_GLSL = `
uniform vec3 uLandSun; uniform vec3 uSunCol; uniform vec3 uSkyCol; uniform vec3 uBounce; uniform vec3 uGold;
uniform vec3 uHaze; uniform float uCloudAmt; uniform float uLandTime; uniform float uLandWet;
/** How much of the sun reaches this point (the shade of the wood on the ground). */
float landSunVis = 1.0;
${CLOUD_GLSL}
vec3 landLight (vec3 albedo, vec3 n, vec3 p, vec3 v, float wrap, float ao) {
  float cl = landCloud(p.xz, uLandTime) * uCloudAmt;
  // Wet ground and leaves are darker.
  albedo *= 1.0 - 0.3 * uLandWet * smoothstep(-0.2, 0.6, n.y);
  float d = dot(n, uLandSun);
  float lit = max(0.0, (d + wrap) / (1.0 + wrap));
  lit = pow(lit, 1.0 + wrap);
  vec3 sky = mix(uBounce, uSkyCol, n.y * 0.5 + 0.5) * ao;
  vec3 c = albedo * (uSunCol * lit * (1.0 - cl) * landSunVis + sky * (1.0 - cl * 0.25));
  // The low sun catches the edges turned toward it, most when it is behind them.
  float rim = landSunVis * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0) * max(d, 0.0) * (0.3 + 0.7 * smoothstep(-0.3, 0.7, -dot(v, uLandSun)));
  c += mix(albedo, vec3(1.0), 0.3) * uGold * rim * (1.0 - cl);
  return c;
}
/** Haze that lies in the valley bottom, deeper with distance; the fog does the rest. */
vec3 landHaze (vec3 c, vec3 p, float dist) {
  float low = 1.0 - smoothstep(-22.0, 10.0, p.y);
  return mix(c, uHaze, low * (1.0 - exp(-dist * 0.0014)) * 0.32);
}
`

export function makeLandShade (wind: Wind): LandShade {
  const sunDir = new Vector3(-0.55, 0.64, 0.53).normalize()
  const u = {
    uLandSun: { value: sunDir },
    uSunCol: { value: new Color() },
    uSkyCol: { value: new Color() },
    uBounce: { value: new Color() },
    uGold: { value: new Color(0, 0, 0) },
    uHaze: { value: new Color('#b8c4cc') },
    uCloudAmt: { value: 0.3 },
    uLandWet: { value: 0 },
    uLandTime: wind.uTime
  }
  return {
    uniforms: u as Record<string, IUniform>,
    sunDir,
    apply (shader, relight) {
      Object.assign(shader.uniforms, u, CAR_LAMP)
      const sunlit = relight?.sunlit
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLandW;' + (sunlit ? `\nattribute float ${sunlit};\nvarying float vLandSun;` : ''))
        .replace('#include <fog_vertex>', '#include <fog_vertex>\nvLandW = (inverse(viewMatrix) * mvPosition).xyz;' + (sunlit ? `\nvLandSun = ${sunlit};` : ''))
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vLandW;\n' + (sunlit ? 'varying float vLandSun;\n' : '') + LAND_GLSL + CAR_LAMP_GLSL)
        .replace('#include <opaque_fragment>', [
          '{',
          '  vec3 lsV = normalize(cameraPosition - vLandW);',
          '  vec3 lsN_ = normalize((vec4(normal, 0.0) * viewMatrix).xyz);',
          sunlit ? '  landSunVis = vLandSun;' : '',
          // Near the eye the sun's shadow map says where its beam is cut off (light.ts fits it there).
          relight
            ? [
              '#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0',
              '  if ( receiveShadow ) { landSunVis *= getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowIntensity, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] ); }',
              '#endif'
            ].join('\n')
            : '',
          relight
            ? `  outgoingLight = landLight(diffuseColor.rgb, lsN_, vLandW, lsV, ${relight.wrap.toFixed(2)}, 1.0) + totalEmissiveRadiance;`
            : [
              '  float cloudSh = landCloud(vLandW.xz, uLandTime) * uCloudAmt;',
              '  outgoingLight *= 1.0 - cloudSh * 0.6;',
              '  float lsRim = pow(1.0 - clamp(dot(lsN_, lsV), 0.0, 1.0), 3.0) * (0.25 + 0.75 * max(dot(lsN_, uLandSun), 0.0));',
              '  outgoingLight += mix(diffuseColor.rgb, vec3(1.0), 0.35) * uGold * lsRim * 0.5;'
            ].join('\n'),
          // A driven vehicle's lamps (carLamp.ts), at night.
          '  outgoingLight += carLampOn(diffuseColor.rgb, vLandW, lsN_);',
          '  outgoingLight = landHaze(outgoingLight, vLandW, length(vViewPosition));',
          '}',
          '#include <opaque_fragment>'
        ].join('\n'))
    },
    setSun (v: number, dir?: Vector3, sky?: { grey: number, cloud: number, haze: number, wet?: number }) {
      const grey = sky?.grey ?? 0; const cloud = sky?.cloud ?? 0.3; const haze = sky?.haze ?? 0
      const day = smooth(0.04, 0.7, v)
      if (dir) {
        // Below the horizon the light still has to come from somewhere: keep it just above.
        sunDir.copy(dir)
        if (sunDir.y < 0.03) { sunDir.y = 0.03 }
        sunDir.normalize()
      } else {
        // Noon-ish at 0.75 and over: the sun at about 40 degrees from the south-west.
        // Toward evening it sinks and swings west, and goes gold.
        const el = lerp(4, 40, day) * Math.PI / 180
        const az = lerp(292, 225, day) * Math.PI / 180
        // Compass bearing from north (+x) through east (-z): south is 180, west 270.
        sunDir.set(Math.cos(az) * Math.cos(el), Math.sin(el), -Math.sin(az) * Math.cos(el)).normalize()
      }
      const gold = smooth(0.04, 0.14, v) * (1 - smooth(0.3, 0.55, v)) * (1 - grey)
      const up = smooth(0.0, 0.2, v)
      // Under a closed sky the sun is gone and the sky itself gives the light.
      u.uSunCol.value.set('#fff4e2').lerp(new Color('#ffc080'), gold * 0.55).multiplyScalar(lerp(0.05, 1.6, up) * lerp(0.8, 1, day) * Math.pow(1 - grey, 1.6))
      u.uSkyCol.value.set('#a8bcd4').lerp(new Color('#8a96b8'), gold * 0.6).lerp(new Color('#b4b8bc'), grey).multiplyScalar(lerp(0.06, 0.7, up) * (1 + 0.85 * grey))
      u.uBounce.value.set('#7a7458').multiplyScalar(lerp(0.03, 0.34, up))
      u.uGold.value.set('#ffb070').multiplyScalar(gold * 0.7)
      u.uHaze.value.set('#b4c2cc').lerp(new Color('#d8b898'), gold * 0.6).lerp(new Color('#c4c8ca'), Math.max(grey, haze) * 0.8).multiplyScalar(lerp(0.08, 1, up))
      u.uCloudAmt.value = (lerp(0.1, 0.26, smooth(0.15, 0.6, v)) + cloud * 0.45) * (1 - grey)
      u.uLandWet.value = sky?.wet ?? 0
    }
  }
}
