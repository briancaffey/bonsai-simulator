// The shots of 「一枝ずつ」 One Branch at a Time (scripts/film/films/one-branch.mjs
// cuts them together). Taken from the first reel and mended: the dawn room
// lighter, the kitchen framed by its window in the afternoon, the crane's
// rise moved clear of the bamboo and the red pine, the aerial turned to the
// west, where the pine stands behind the bamboo. Two shots are new: the cut
// sprig lying on the tool roll, and nothing else.
//
// Each shot's `sound` is its place, rendered offline by the simulator's own
// audio (`npm run film -- --audio`, BonsaiAudio.renderPlace): weather and
// the season's birds and insects, the fire and the clock, the pond, and
// events laid along the shot (a screen sliding, a snip, a wind bell).
//
// Places, roughly (a unit is 40 cm; -x south, +x north, +z west, -z east):
// the table at the middle of the bonsai room, its trees at x -1.45, 0, 1.45,
// z -0.22, the tool roll in front at z 0.7; the south screens at x = -5;
// the dry garden's bench at x -8.5..-11.3, z 7.6; the bamboo behind its wall
// from x -11.6 south; the red pine at (-17.2, -4.5) leaning in over the dry
// garden; the living room x 5..12.5; the pond's maple at (10.75, 10.45); the
// plum at (-3.2, 8.85); the kitchen stove at x 16-17.5, z 0-2.4, its window
// at z 2.6-4; the gate at x 23.6.

const KNEEL = 1.15 // a kneeling eye on the mats
const soft = { grain: 0.35, vignette: 0.35, rolloff: 0.4 }

/**
 * Before the pine on the table is filmed, one of its branches is cut, by the
 * game's own cut, and the sprig laid on the cloth beside the shears to settle.
 * Runs in the page; it must not use anything from this module.
 */
function cutOneBranch () {
  const g = window.__bonsai
  g.state.focus = 2
  const s = g.debug.spec()
  const size = (n) => { let c = 0; const st = [n]; while (st.length) { const m = st.pop(); c++; st.push(...m.children) } return c }
  const ns = s.tree.nodes.filter(n => n.order === 2 && n.parent && n.children.length > 0).sort((a, b) => size(b) - size(a) || a.id - b.id)
  g.debug.cut(ns[Math.floor(ns.length * 0.2)], 0.3)
  const b = g.pieces[g.pieces.length - 1].body
  b.pos.set(0.05, 0.3, 0.62); b.vel.set(0, 0, 0); b.ang.set(0, 0.5, 0); b.sleeping = false
}

export default [
  {
    // Morning. Kneeling at the back of the room; the screens slide open onto
    // the dry garden and the trees on the table become shapes against the light.
    name: 'dawn-screens',
    duration: 12,
    still: 9,
    world: { day: 8, hour: { keys: [[0, 6.95], [12, 7.25]], ease: 'linear' }, weather: 'clear', doors: { south: [[3, 0], [4.8, 1]] } },
    camera: [{ t: 0, eye: [4.3, KNEEL, -0.6], at: [-8, 0.45, -0.5], lens: 32 }],
    look: { ...soft, dof: 0.4, fstop: 5.6, exposure: 1.25 },
    sound: { season: 'spring', hour: 7, inside: 0.55, wind: 0.15, events: [[3, 'screen', 'shoji', true], [3.55, 'screen', 'shoji', true], [6.8, 'uguisu', 0.35], [10.2, 'suzume', -0.4]] }
  },
  {
    // Along the table at the height of the pots, slowly, past the three
    // trees; a long lens, the focus passing from one to the next.
    name: 'table-push',
    duration: 11,
    world: { day: 20, hour: 10, weather: 'fair' },
    camera: [
      { t: 0, eye: [-2.9, 0.4, 3.3], at: [-1.6, 0.62, -0.22], lens: 62 },
      { t: 5.5, eye: [0, 0.38, 3.2], at: [0, 0.62, -0.22], stop: false },
      { t: 11, eye: [2.9, 0.4, 3.3], at: [1.6, 0.62, -0.22] }
    ],
    look: { ...soft, dof: 1, fstop: 2.8 },
    sound: { season: 'spring', hour: 10, inside: 0.55, wind: 0.2, events: [[4.5, 'uguisu', -0.5]] }
  },
  {
    // Summer noon, close: bark and moss on a trunk, the light moving through the leaves.
    name: 'bark-moss',
    duration: 10,
    world: { day: 45, hour: 12.3, weather: 'clear', sky: { wind: 0.7 }, trees: { 'pond:0': 'pine' } },
    camera: [
      { t: 0, eye: [6.0, -0.5, 7.9], at: [6.3, -0.75, 9.55], lens: 100 },
      { t: 10, eye: [6.3, -0.48, 7.9], at: [6.3, -0.75, 9.55] }
    ],
    look: { ...soft, dof: 1, fstop: 2.8 },
    sound: { season: 'summer', hour: 12.3, inside: 0, wind: 0.5, trickle: 0.35, fish: 3, events: [[0.3, 'semi', 0.5], [3.5, 'semi', -0.4]] }
  },
  {
    // The pine on the table with one branch gone, and the branch on the
    // cloth by the shears. Nobody; the cut has just been made.
    name: 'cut-branch',
    duration: 10,
    prepare: cutOneBranch,
    settle: 4,
    world: { day: 25, hour: 11, weather: 'fair' },
    camera: [
      { t: 0, eye: [0.86, 0.5, 1.92], at: [0.0, 0.27, 0.42], lens: 42, focus: [0.05, 0.06, 0.62] },
      { t: 10, eye: [0.8, 0.49, 1.84], at: [0.0, 0.27, 0.42], focus: [0.05, 0.06, 0.62] }
    ],
    look: { ...soft, dof: 1, fstop: 4 },
    sound: { season: 'spring', hour: 11, inside: 0.6, wind: 0.2, events: [[0.4, 'snip', 0.35]] }
  },
  {
    // Rain on the pond from the west veranda: rings on the water, the
    // snow-viewing lantern across it.
    name: 'rain-pond',
    duration: 8,
    world: { day: 36, hour: 16, weather: 'rain', wet: 1 },
    camera: [{ t: 0, eye: [4.4, 0.9, 6.4], at: [5.35, -0.5, 16], lens: 40 }],
    look: { ...soft, dof: 0.5, fstop: 4 },
    sound: { season: 'summer', hour: 16, rain: 0.9, inside: 0.25, wind: 0.3, trickle: 0.3 }
  },
  {
    // From the living room, kneeling, through the west screens: the maple
    // over the pond in autumn, its leaves on the water, the koi under them.
    name: 'maple-autumn',
    duration: 8,
    world: { day: 74, hour: 15.5, weather: 'clear', doors: { chanomaWest: 1 } },
    camera: [
      { t: 0, eye: [9.2, KNEEL, -2.8], at: [10.2, 0.4, 9], lens: 35 },
      { t: 8, eye: [9.2, KNEEL, -2.45], at: [10.2, 0.4, 9] }
    ],
    look: { ...soft, dof: 0.3, fstop: 5.6 },
    sound: { season: 'autumn', hour: 15.5, inside: 0.45, wind: 0.35, trickle: 0.15, fish: 4, events: [[2.5, 'karasu', 0.6]] }
  },
  {
    // The black pine on the bench in the dry garden as the snow begins and
    // gathers on it. Nothing moves but the snow.
    name: 'pine-snow',
    duration: 9,
    still: 8,
    world: {
      day: 100, hour: 14.5, weather: 'snow',
      sky: { snow: [[0, 0.3], [4, 1]], wind: 0.2 },
      snow: { keys: [[0, 0.1], [9, 0.35]], ease: 'linear' },
      treeSnow: { keys: [[0, 0.15], [9, 0.75]], ease: 'linear' },
      trees: { 'bench:0': 'pine' }
    },
    camera: [{ t: 0, eye: [-8.4, 0.62, 2.9], at: [-8.55, 0.85, 7.56], lens: 70 }],
    look: { ...soft, dof: 1, fstop: 4 },
    sound: { season: 'winter', hour: 14.5, snow: 1, inside: 0, wind: 0.15 }
  },
  {
    // In at the gate and along the stepping stones toward the lattice door,
    // the bicycle against the wall under the kitchen window.
    name: 'approach',
    duration: 11,
    world: { day: 66, hour: 15.6, weather: 'fair', doors: { mon: 1 } },
    camera: [
      { t: 0, eye: [31, 1.0, -2.6], at: [17.5, 0.3, -2.3], lens: 40 },
      { t: 11, eye: [27.6, 0.95, -2.6], at: [17.5, 0.3, -2.2] }
    ],
    look: { ...soft, dof: 0.3, fstop: 5.6 },
    sound: { season: 'autumn', hour: 15.6, inside: 0, wind: 0.35, events: [[1.5, 'karasu', -0.7], [7.5, 'tobi', 0.3]] }
  },
  {
    // The kitchen in the afternoon, nobody there: the kettle and the rice pot
    // on the stove under the barred window, the leaves' shadows on the wall,
    // the fire low in its mouths.
    name: 'kitchen',
    duration: 10,
    world: { day: 70, hour: { keys: [[0, 14.4], [10, 14.6]], ease: 'linear' }, weather: 'fair' },
    camera: [
      { t: 0, eye: [14.05, 0.62, 4.25], at: [16.9, 0.55, 2.1], lens: 36 },
      { t: 10, eye: [14.3, 0.6, 4.05], at: [16.9, 0.55, 2.1] }
    ],
    look: { ...soft, dof: 0.4, fstop: 4 },
    sound: { season: 'autumn', hour: 14.5, inside: 0.9, wind: 0.2, fire: 0.85, clock: 0.12 }
  },
  {
    // The old plum by the wicket gate in late winter, in flower against the wall.
    name: 'plum-winter',
    duration: 10,
    world: { day: 113, hour: 15, weather: 'clear', snow: 0.15 },
    camera: [
      { t: 0, eye: [-3.0, 0.2, 15.6], at: [-3.2, 2.3, 8.85], lens: 38 },
      { t: 10, eye: [-3.05, 0.2, 15.1], at: [-3.2, 2.3, 8.85] }
    ],
    look: { ...soft, dof: 0.6, fstop: 4, exposure: 0.85 },
    sound: { season: 'winter', hour: 15, inside: 0, wind: 0.25, events: [[3.2, 'uguisu', -0.3]] }
  },
  {
    // Night: the room lit by its lantern, seen from the dark garden through the open screens.
    name: 'night-lantern',
    duration: 9,
    world: { day: 50, hour: 21.5, weather: 'clear' },
    camera: [{ t: 0, eye: [-14, 0.2, -1.2], at: [0, 0.6, -0.6], lens: 35 }],
    look: { ...soft, dof: 0.3, fstop: 4 },
    sound: { season: 'summer', hour: 21.5, inside: 0, wind: 0.1, events: [[1, 'mushi', 0.4], [2.2, 'mushi', -0.5], [4.6, 'chime'], [5.5, 'mushi', 0.2]] }
  },
  {
    // The one big move: from low in the dry garden, looking in at the room,
    // up past the eaves until the roof lies below and the wooded hill behind
    // the house rises into view, with the kitchen's smoke. It rises nearer
    // the house than the first reel's, clear of the bamboo and the red pine.
    name: 'crane-valley',
    duration: 12,
    still: 11.5,
    world: { day: 18, hour: 9, weather: 'fair' },
    camera: [
      { t: 0, eye: [-10.2, -0.3, 4.5], at: [-5, 1.0, 3], lens: 28 },
      { t: 6, eye: [-10.6, 13, 6], at: [5, 7, 3], stop: false },
      { t: 12, eye: [-12, 30, 6.5], at: [40, 6, 1] }
    ],
    look: { ...soft, dof: 0 },
    sound: { season: 'spring', hour: 9, inside: 0, wind: 0.6, events: [[1.2, 'suzume', 0.5], [7, 'uguisu', -0.4]] }
  },
  {
    // From the air in spring, from the west: the house in its clearing, the
    // pond garden before it, smoke from the kitchen vent; a slow turn. The
    // house low in the frame, the quiet ground above it kept for the title.
    name: 'aerial-spring',
    duration: 14,
    world: { day: 12, hour: 9.5, weather: 'fair' },
    camera: [
      ...[0, 1, 2].map(i => {
        const a = -0.02 + i * 0.12
        return { t: i * 7, eye: [5 + 100 * Math.sin(a), 55, 3 + 100 * Math.cos(a)], at: [7, -2, -17], lens: 60, stop: false }
      })
    ],
    look: { ...soft, dof: 0 },
    sound: { season: 'spring', hour: 9.5, inside: 0, wind: 0.75, events: [[2.5, 'tobi', 0.2], [9, 'uguisu', -0.6]] }
  }
]
