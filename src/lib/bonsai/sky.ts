// The sky over the house: where the sun is, what the weather is doing, and
// how much snow is lying. Pure arithmetic, no Three.js scene: the game asks
// it once a frame and hands the answer to the room, the garden and the land.
//
// The house is at 35°N. Directions are the house's: -x south, +x north,
// +z west, -z east, y up. The game's year is 120 days, spring first; it is
// laid over the calendar from the first of March.

import { Vector3 } from 'three'
import { makeRng, clamp, lerp, smooth } from './rng'
import { YEAR_DAYS, SEASON_DAYS, seasonOf } from './care'
import type { Season } from './species'

export const LATITUDE = 35
const RAD = Math.PI / 180

/** Day of the calendar year (0 is the first of January) for a day of the game. */
export function dayOfYear (day: number): number {
  const d = ((day % YEAR_DAYS) + YEAR_DAYS) % YEAR_DAYS
  return (59 + d * 365 / YEAR_DAYS) % 365
}

/** The sun's declination on a day of the calendar year, in degrees. */
export const declination = (doy: number) => -23.44 * Math.cos(2 * Math.PI * (doy + 10) / 365)

/**
 * Altitude and azimuth (degrees; azimuth from south, positive toward the
 * west) of a body at `decl` for a local solar hour, and the unit direction
 * toward it in the house's frame.
 */
export function position (decl: number, hour: number, out = new Vector3()) {
  const phi = LATITUDE * RAD; const d = decl * RAD; const h = (hour - 12) * 15 * RAD
  const sinA = Math.sin(phi) * Math.sin(d) + Math.cos(phi) * Math.cos(d) * Math.cos(h)
  const alt = Math.asin(clamp(sinA, -1, 1))
  // Components on the ground: toward the south and toward the west.
  const south = Math.sin(phi) * Math.cos(d) * Math.cos(h) - Math.cos(phi) * Math.sin(d)
  const west = Math.cos(d) * Math.sin(h)
  out.set(-south, sinA, west).normalize()
  return { alt: alt / RAD, az: Math.atan2(west, south) / RAD, dir: out }
}

// ---------------------------------------------------------------- weather

export type WeatherId = 'clear' | 'fair' | 'overcast' | 'mist' | 'drizzle' | 'rain' | 'snow'
export type WeatherChoice = 'auto' | WeatherId
export const WEATHERS: WeatherId[] = ['clear', 'fair', 'overcast', 'mist', 'drizzle', 'rain', 'snow']
export const WEATHER_CHOICES: WeatherChoice[] = ['auto', ...WEATHERS]

/** What a kind of weather does to everything, each 0..1. */
export interface Look {
  /** Broken cloud in the sky and its shadows on the land. */
  cloud: number
  /** The sky closed over: no sun, flat grey light. */
  grey: number
  /** Haze in the distance. */
  haze: number
  /** Mist lying in the valley and the garden. */
  mist: number
  /** Rain falling. */
  rain: number
  /** Snow falling. */
  snow: number
  /** Wind in the trees. */
  wind: number
}

export const LOOKS: Record<WeatherId, Look> = {
  clear: { cloud: 0.08, grey: 0, haze: 0.1, mist: 0, rain: 0, snow: 0, wind: 0.35 },
  fair: { cloud: 0.55, grey: 0.12, haze: 0.2, mist: 0, rain: 0, snow: 0, wind: 0.5 },
  overcast: { cloud: 1, grey: 0.75, haze: 0.45, mist: 0.15, rain: 0, snow: 0, wind: 0.55 },
  mist: { cloud: 0.7, grey: 0.6, haze: 1, mist: 1, rain: 0, snow: 0, wind: 0.12 },
  drizzle: { cloud: 1, grey: 0.85, haze: 0.6, mist: 0.35, rain: 0.35, snow: 0, wind: 0.4 },
  rain: { cloud: 1, grey: 1, haze: 0.75, mist: 0.3, rain: 1, snow: 0, wind: 0.85 },
  snow: { cloud: 1, grey: 0.85, haze: 0.7, mist: 0.2, rain: 0, snow: 1, wind: 0.3 }
}

/** How much of the day's light the trees get under each sky, as care reads it. */
const DAYLIGHT: Record<WeatherId, number> = { clear: 1, fair: 0.95, overcast: 0.78, mist: 0.82, drizzle: 0.72, rain: 0.62, snow: 0.66 }

/** The weather a season tends to, as weights. Early summer is the rainy season (梅雨). */
const CLIMATE: Record<Season | 'tsuyu', Partial<Record<WeatherId, number>>> = {
  spring: { clear: 0.24, fair: 0.34, overcast: 0.14, mist: 0.1, drizzle: 0.12, rain: 0.06 },
  tsuyu: { overcast: 0.24, drizzle: 0.26, rain: 0.36, mist: 0.1, fair: 0.04 },
  summer: { clear: 0.38, fair: 0.4, overcast: 0.1, rain: 0.08, mist: 0.04 },
  autumn: { clear: 0.46, fair: 0.28, overcast: 0.1, mist: 0.09, drizzle: 0.07 },
  winter: { clear: 0.34, fair: 0.2, overcast: 0.2, snow: 0.2, mist: 0.06 }
}

/** A run of the same weather: from day `from` for `len` days. */
interface Spell { from: number, len: number, w: WeatherId, shower: boolean }

const spellCache = new Map<number, Spell[]>()

/** The year's weather, laid out in spells of two to six days from a seed tied to the year. */
function spells (year: number): Spell[] {
  const hit = spellCache.get(year)
  if (hit) { return hit }
  const r = makeRng(0x5eed + year * 7919)
  const out: Spell[] = []
  let d = 0
  let last: WeatherId = 'fair'
  while (d < YEAR_DAYS) {
    const day = year * YEAR_DAYS + d
    const season = seasonOf(day)
    const tsuyu = season === 'summer' && d % YEAR_DAYS - SEASON_DAYS < 11
    const table = CLIMATE[tsuyu ? 'tsuyu' : season]
    let roll = r() * Object.values(table).reduce((a, b) => a + (b ?? 0), 0)
    let w: WeatherId = 'fair'
    for (const [k, p] of Object.entries(table) as Array<[WeatherId, number]>) { roll -= p; if (roll <= 0) { w = k; break } }
    // The same twice running is fine; snow follows a grey day more often than a clear one.
    if (w === 'snow' && last === 'clear' && r() < 0.5) { w = 'overcast' }
    const len = w === 'snow' ? 2 + Math.floor(r() * 3) : 2 + Math.floor(r() * 5)
    out.push({ from: d, len, w, shower: season === 'summer' && !tsuyu && r() < 0.45 })
    last = w
    d += len
  }
  spellCache.set(year, out)
  if (spellCache.size > 6) { spellCache.delete(spellCache.keys().next().value as number) }
  return out
}

/**
 * The weather on a day of the game at an hour, as it comes by itself: the
 * June rains, a shower on some summer afternoons, morning mist in spring
 * and autumn, a few days of snow in winter. Snow only in winter.
 */
export function weatherOn (day: number, hour: number): WeatherId {
  const year = Math.floor(day / YEAR_DAYS)
  const d = day - year * YEAR_DAYS
  const list = spells(year)
  let s = list[0] as Spell
  for (const x of list) { if (x.from <= d) { s = x } else { break } }
  const season = seasonOf(day)
  let w = s.w
  if (w === 'snow' && season !== 'winter') { w = 'overcast' }
  if (w === 'rain' && season === 'winter') { w = 'overcast' }
  // Summer evening showers (夕立) on the days that build up to them.
  if (s.shower && (w === 'fair' || w === 'clear') && hour >= 15.5 && hour < 18.5) { w = 'rain' }
  // Clear nights in spring and autumn leave mist in the valley at dawn.
  if ((season === 'spring' || season === 'autumn') && w === 'clear' && hour >= 4.5 && hour < 8) { w = 'mist' }
  return w
}

export const daylight = (w: WeatherId) => DAYLIGHT[w]

// ---------------------------------------------------------------- the sky now

export interface SkyNow {
  /** Toward the sun, and its altitude in degrees. */
  sunDir: Vector3
  sunAlt: number
  /** Toward the moon, its altitude, and how full it is (0 new, 1 full). */
  moonDir: Vector3
  moonAlt: number
  moonFull: number
  /** The day's light as the rest of the house reads it: 0 night, 0.15 dusk, 0.75 and over full day. */
  light: number
  /** How much of the sun's own beam gets through the cloud, 0..1. */
  direct: number
  /** Golden light of a low sun, 0..1. */
  gold: number
  /** Night, 0..1, for stars and lamps. */
  night: number
  /** The weather as it is now, eased between states. */
  look: Look
  /** Snow lying on everything outside, 0..1. */
  snow: number
  /** How wet everything outside is, 0..1. */
  wet: number
}

/** Light from the sun's height: dark below -8°, dusk at the horizon, full day by about 40°. */
export function lightOf (alt: number) {
  if (alt <= 0) { return 0.13 * smooth(-9, 0, alt) }
  return 0.13 + 0.85 * (1 - Math.exp(-alt / 17))
}

/**
 * The weather as a living thing: it eases from one state to the next over a
 * minute or so, snow builds up while it falls and melts slowly after, and
 * the ground dries after rain.
 */
export class Weather {
  choice: WeatherChoice = 'auto'
  /** What the sky is heading for. */
  target: WeatherId = 'clear'
  readonly look: Look = { ...LOOKS.clear }
  snow = 0
  wet = 0
  private sunDir = new Vector3()
  private moonDir = new Vector3()

  /** What the weather should be now, for this day and hour. */
  want (day: number, hour: number): WeatherId {
    const season = seasonOf(day)
    if (this.choice === 'auto') { return weatherOn(day, hour) }
    // Snow chosen outside winter falls as cold rain; rain chosen in winter as sleet-grey drizzle.
    if (this.choice === 'snow' && season !== 'winter') { return 'rain' }
    return this.choice
  }

  /** Go straight to the weather, without easing, with the snow and wetness it would have left. */
  settle (day: number, hour: number) {
    this.target = this.want(day, hour)
    Object.assign(this.look, LOOKS[this.target])
    // A few days back, at a day each twelve seconds: what is lying now.
    this.snow = 0; this.wet = 0
    for (let d = Math.floor(day) - 4; d <= Math.floor(day); d++) {
      const w = this.choice === 'auto' ? weatherOn(d, hour) : this.target
      this.accumulate(LOOKS[w], 12, seasonOf(d), 0.8)
    }
  }

  /** Advance by `dt` real seconds. */
  step (dt: number, day: number, hour: number, sunLight: number) {
    this.target = this.want(day, hour)
    const goal = LOOKS[this.target]
    // About a minute from one weather to the next; rain starts and stops a little quicker.
    const k = 1 - Math.exp(-dt / 16)
    const kr = 1 - Math.exp(-dt / 9)
    const l = this.look as unknown as Record<string, number>
    for (const key of Object.keys(goal) as Array<keyof Look>) {
      l[key] = lerp(l[key] as number, goal[key], key === 'rain' || key === 'snow' ? kr : k)
    }
    this.accumulate(this.look, dt, seasonOf(day), sunLight)
  }

  private accumulate (look: Look, dt: number, season: Season, sunLight: number) {
    // Snow: about two minutes of steady fall to lie deep; it melts over several minutes, faster in sun and out of winter.
    if (look.snow > 0.05) {
      this.snow = Math.min(1, this.snow + dt * look.snow / 120)
    } else {
      const melt = season === 'winter' ? (0.15 + 0.85 * sunLight * (1 - look.grey)) / 420 : 1 / 45
      this.snow = Math.max(0, this.snow - dt * melt)
    }
    // Wet: soaked in half a minute of rain, dry in a few minutes after.
    if (look.rain > 0.05) {
      this.wet = Math.min(1, this.wet + dt * look.rain / 30)
    } else {
      const dry = (0.3 + 0.7 * sunLight * (1 - look.grey)) * (season === 'summer' ? 1.6 : season === 'winter' ? 0.5 : 1) / 200
      this.wet = Math.max(0, this.wet - dt * dry)
    }
    // Snow melting leaves things wet.
    if (this.snow > 0.02 && look.snow < 0.05 && season === 'winter') { this.wet = Math.max(this.wet, this.snow * 0.5) }
  }

  /** The sky for a day of the game and an hour. */
  now (day: number, hour: number): SkyNow {
    const doy = dayOfYear(day)
    const sun = position(declination(doy), hour, this.sunDir)
    // The moon: a month of about ten of the game's days, rising later each day.
    const month = YEAR_DAYS / 12.37
    const phase = ((day / month) % 1 + 1) % 1
    const moon = position(declination(doy) * Math.cos(phase * 2 * Math.PI), hour - phase * 24, this.moonDir)
    const look = this.look
    const light = lightOf(sun.alt) * (1 - 0.3 * look.grey - 0.08 * look.mist)
    const direct = clamp(1 - look.grey * 0.95 - look.cloud * 0.15 - look.mist * 0.25) * smooth(-1, 3, sun.alt)
    return {
      sunDir: sun.dir,
      sunAlt: sun.alt,
      moonDir: moon.dir,
      moonAlt: moon.alt,
      moonFull: 0.5 - 0.5 * Math.cos(phase * 2 * Math.PI),
      light,
      direct,
      gold: smooth(-3, 4, sun.alt) * (1 - smooth(8, 26, sun.alt)) * (1 - look.grey),
      night: 1 - smooth(-12, -2, sun.alt),
      look,
      snow: this.snow,
      wet: this.wet
    }
  }
}
