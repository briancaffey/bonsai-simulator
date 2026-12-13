// The shots of 「雪持ち」 Snow on the Pine (scripts/film/films/yukimochi.mjs
// cuts them together). One long look at the black pine on the bench in the
// dry garden, from a bare afternoon to a heavy dusk, and three places seen
// while it snows: the stone lantern, the lit room from the garden, the white
// roof from above.
//
//   npm run film -- --audio --shots scripts/film/shots/yukimochi.mjs --out film-out/yukimochi-shots
//
// The pine's shot is longer than any one piece of it the film uses: the film
// leaves it for the other places and comes back later in the same shot, so
// the snow has gone on gathering while we were away. The load on the tree
// follows `treeSnow`; what slides off at the `shed` times is not put back,
// and fills again only as the snow falls. The same moments are in its sound.
//
// Places (a unit is 40 cm; -x south, +x north, +z west, -z east): the bench
// against the west wall of the dry garden at z 7.1..8, its first tree at
// x -8.55, top at y 0.15; the stone lantern at (-10.2, -1.9); the basin and
// the deer scarer by the veranda at z 1..2; the south screens at x = -5.

const soft = { grain: 0.35, vignette: 0.35, rolloff: 0.4 }
/** The pine's shot runs this long; the film takes two pieces of it. */
const PINE = 97
/** When a clump lets go, in the pine's shot. */
const SHEDS = [45.2, 91]

/** A snowy late afternoon, as the cutaways have it: snow falling hard, lying deep, the trees loaded. */
const snowing = (hour, extra = {}) => ({
  day: 102, hour, weather: 'snow',
  sky: { snow: 1, wind: 0.15 },
  snow: 0.5, treeSnow: 0.68,
  trees: { 'bench:0': 'pine' },
  ...extra
})

export default [
  {
    // The pine on the bench, the wall and its little roof behind: from no snow
    // at all to a heavy load as the afternoon goes. Nothing moves but the snow.
    name: 'pine',
    duration: PINE,
    still: 50,
    world: {
      day: 102,
      hour: { keys: [[0, 14.6], [PINE, 16.9]], ease: 'linear' },
      weather: 'snow',
      sky: { snow: [[0, 0], [6, 0], [10, 0.1], [17, 0.3], [32, 0.6], [48, 0.85], [62, 1]], wind: 0.12 },
      snow: { keys: [[0, 0.03], [12, 0.03], [60, 0.3], [PINE, 0.62]], ease: 'linear' },
      treeSnow: { keys: [[0, 0], [10, 0], [22, 0.15], [40, 0.42], [60, 0.62], [79, 0.72], [PINE, 0.8]], ease: 'linear' },
      shed: SHEDS,
      trees: { 'bench:0': 'pine' }
    },
    camera: [{ t: 0, eye: [-8.3, 0.5, 0.1], at: [-8.55, 0.78, 7.56], lens: 85 }],
    look: { ...soft, dof: 1, fstop: 4, exposure: 1.12 },
    sound: { season: 'winter', hour: 15, snow: 0.6, inside: 0, wind: 0.12, events: [[2.5, 'karasu', 0.8], ...SHEDS.map(t => [t + 0.25, 'clump', 0.05, 1])] }
  },
  {
    // The stone lantern in the dry garden, its little window lit, the rocks
    // and the raked gravel under snow; low, from by the veranda.
    name: 'lantern',
    duration: 10,
    world: snowing(16.0),
    camera: [{ t: 0, eye: [-6.3, -0.55, 2.4], at: [-10.4, -0.1, -2.1], lens: 40 }],
    look: { ...soft, dof: 0.6, fstop: 4, exposure: 0.8 },
    sound: { season: 'winter', hour: 16, snow: 1, inside: 0, wind: 0.15, events: [[5.2, 'thock']] }
  },
  {
    // The room from the garden, through the open screens, lit; the lantern
    // in front with its light, the snow coming down between.
    name: 'room',
    duration: 10,
    world: snowing(16.7),
    camera: [{ t: 0, eye: [-14, 0.2, -1.2], at: [0, 0.6, -0.6], lens: 35 }],
    look: { ...soft, dof: 0.3, fstop: 4 },
    sound: { season: 'winter', hour: 16.7, snow: 1, inside: 0.1, wind: 0.1, clock: 0.08 }
  },
  {
    // From high over the west: the white roof in its clearing, the valley's
    // wood grey behind the snow.
    name: 'roof',
    duration: 10,
    world: snowing(16.8, { snow: 0.75 }),
    camera: [
      { t: 0, eye: [5 + 100 * Math.sin(0.08), 55, 3 + 100 * Math.cos(0.08)], at: [7, -2, -17], lens: 60 },
      { t: 10, eye: [5 + 100 * Math.sin(0.12), 54, 3 + 100 * Math.cos(0.12)], at: [7, -2, -17] }
    ],
    look: { ...soft, dof: 0, exposure: 1.15 },
    sound: { season: 'winter', hour: 16.8, snow: 1, inside: 0, wind: 0.45 }
  }
]
