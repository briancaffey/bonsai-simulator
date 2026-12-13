// The first reel: twelve shots across the seasons, the weather, the hours
// and the places of the house. Mostly a still camera, low, at the height of
// someone kneeling; frames within frames; one big move. See docs/FILM.md.
//
// Places, roughly (a unit is 40 cm; -x south, +x north, +z west, -z east):
// the table at the middle of the bonsai room, its trees at x -1.45, 0, 1.45;
// the south screens at x = -5; the dry garden's bench at x -8.5..-11.3, z 7.6;
// the living room x 5..12.5; the pond's maple at (10.75, 10.45); the plum at
// (-3.2, 8.85); the kitchen stove at x 16-17.5, z 0-2.4; the gate at x 23.6.

const KNEEL = 1.15 // a kneeling eye on the mats
const soft = { grain: 0.35, vignette: 0.35, rolloff: 0.4 }

export default [
  {
    // Dawn. Kneeling at the back of the room; the screens slide open onto the
    // dry garden and the trees on the table become shapes against the light.
    name: 'dawn-screens',
    duration: 12,
    still: 10,
    world: { day: 8, hour: { keys: [[0, 5.9], [12, 6.15]], ease: 'linear' }, weather: 'clear', doors: { south: [[2.5, 0], [7.5, 1]] } },
    camera: [{ t: 0, eye: [4.3, KNEEL, -0.6], at: [-8, 0.45, -0.5], lens: 32 }],
    look: { ...soft, dof: 0.4, fstop: 5.6 }
  },
  {
    // Along the table at the height of the pots, slowly, past the three
    // trees; a long lens, the focus passing from one to the next.
    name: 'table-push',
    duration: 12,
    world: { day: 20, hour: 10, weather: 'fair' },
    camera: [
      { t: 0, eye: [-2.9, 0.4, 3.3], at: [-1.6, 0.62, -0.22], lens: 62 },
      { t: 6, eye: [0, 0.38, 3.2], at: [0, 0.62, -0.22], stop: false },
      { t: 12, eye: [2.9, 0.4, 3.3], at: [1.6, 0.62, -0.22] }
    ],
    look: { ...soft, dof: 1, fstop: 2.8 }
  },
  {
    // The black pine on the bench in the dry garden as the snow begins and
    // gathers on it. Nothing moves but the snow.
    name: 'pine-snow',
    duration: 12,
    still: 11,
    world: {
      day: 100, hour: 14.5, weather: 'snow',
      sky: { snow: [[0, 0.15], [5, 1]], wind: 0.2 },
      snow: { keys: [[0, 0.05], [12, 0.35]], ease: 'linear' },
      treeSnow: { keys: [[1, 0], [12, 0.75]], ease: 'linear' },
      trees: { 'bench:0': 'pine' }
    },
    camera: [{ t: 0, eye: [-8.4, 0.62, 2.9], at: [-8.55, 0.85, 7.56], lens: 70 }],
    look: { ...soft, dof: 1, fstop: 4 }
  },
  {
    // From the living room, kneeling, through the west screens: the maple
    // over the pond in autumn, its leaves on the water, the koi under them.
    name: 'maple-autumn',
    duration: 12,
    world: { day: 74, hour: 15.5, weather: 'clear', doors: { chanomaWest: 1 } },
    camera: [
      { t: 0, eye: [9.2, KNEEL, -2.8], at: [10.2, 0.4, 9], lens: 35 },
      { t: 12, eye: [9.2, KNEEL, -2.3], at: [10.2, 0.4, 9] }
    ],
    look: { ...soft, dof: 0.3, fstop: 5.6 }
  },
  {
    // Rain on the pond from the west veranda: rings on the water, the
    // snow-viewing lantern across it.
    name: 'rain-pond',
    duration: 10,
    world: { day: 36, hour: 16, weather: 'rain', wet: 1 },
    camera: [{ t: 0, eye: [4.4, 0.9, 6.4], at: [5.35, -0.5, 16], lens: 40 }],
    look: { ...soft, dof: 0.5, fstop: 4 }
  },
  {
    // The kitchen at the end of an autumn day, nobody there: the kettle and
    // the rice pot on the stove, the last light in the barred window,
    // persimmons in a basket on the earth floor.
    name: 'kitchen',
    duration: 10,
    world: { day: 70, hour: { keys: [[0, 17.6], [10, 17.9]], ease: 'linear' }, weather: 'fair' },
    camera: [
      { t: 0, eye: [13.2, 0.3, 3.8], at: [16.3, 0.1, 1.2], lens: 30 },
      { t: 10, eye: [13.5, 0.25, 3.6], at: [16.3, 0.1, 1.2] }
    ],
    look: { ...soft, dof: 0.4, fstop: 4 }
  },
  {
    // In at the gate and along the stepping stones toward the lattice door,
    // the bicycle against the wall under the kitchen window.
    name: 'approach',
    duration: 12,
    world: { day: 66, hour: 16.3, weather: 'fair', doors: { mon: 1 } },
    camera: [
      { t: 0, eye: [31, 1.0, -2.6], at: [17.5, 0.3, -2.3], lens: 40 },
      { t: 12, eye: [26.2, 0.95, -2.6], at: [17.5, 0.3, -2.2] }
    ],
    look: { ...soft, dof: 0.3, fstop: 5.6 }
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
    look: { ...soft, dof: 0.6, fstop: 4 }
  },
  {
    // The one big move: from low in the dry garden, looking in at the room,
    // straight up past the eaves until the roof lies below and the wooded hill
    // behind the house rises into view, with the kitchen's smoke.
    name: 'crane-valley',
    duration: 12,
    still: 11.5,
    world: { day: 18, hour: 9, weather: 'fair' },
    camera: [
      { t: 0, eye: [-12.6, -0.3, 2], at: [-5, 1.0, 1], lens: 28 },
      { t: 6, eye: [-13, 13, 2], at: [5, 7, 1], stop: false },
      { t: 12, eye: [-13.2, 30, 2], at: [40, 6, 0] }
    ],
    look: { ...soft, dof: 0 }
  },
  {
    // From the air in spring: the house small in its clearing, smoke from the
    // kitchen vent, a slow turn round it.
    name: 'aerial-spring',
    duration: 12,
    world: { day: 12, hour: 9.5, weather: 'fair' },
    camera: [
      // From the west, a sixth of the way round, the wood behind the house.
      ...[0, 1, 2, 3].map(i => {
        const a = -0.35 + i * 0.7 / 3
        return { t: i * 4, eye: [5 + 115 * Math.sin(a), 60, 3 + 115 * Math.cos(a)], at: [5, -2, 3], lens: 42, stop: false }
      })
    ],
    look: { ...soft, dof: 0 }
  },
  {
    // Night: the room lit by its lantern, seen from the dark garden through the open screens.
    name: 'night-lantern',
    duration: 10,
    world: { day: 50, hour: 21.5, weather: 'clear' },
    camera: [{ t: 0, eye: [-14, 0.2, -1.2], at: [0, 0.6, -0.6], lens: 35 }],
    look: { ...soft, dof: 0.3, fstop: 4 }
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
    look: { ...soft, dof: 1, fstop: 2.8 }
  }
]
