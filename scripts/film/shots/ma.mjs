// The shots of 「間」 Ma: The Pause (scripts/film/films/ma.mjs cuts them
// together). Late winter on the edge of spring: the plum by the wicket gate
// in flower, then the empty places of the house, held: the go board with
// its game half played, a cup on the low table, the clock's pendulum, the
// sandals at the step, the space between two trees on the table, and the
// plum's branches against the paper of the screens.
//
//   npm run film -- --audio --shots scripts/film/shots/ma.mjs --out film-out/ma-shots
//
// Every camera is still. The sound is the film: the warbler once, placed,
// and then nothing but the room; the clock where it can be heard.
//
// Places: the plum at (-3.2, 8.85), the bonsai room's west screens behind
// it at z 5; the go board in the living room at (7.0, 2.55); the low table
// at (8.25, -0.55), the cup on it; the clock on the wall at (12.47, 2.75,
// -0.1); the shoe stone in the entrance at (15.02, -1.48); the table's trees
// at x -1.45 and 0.

const soft = { grain: 0.35, vignette: 0.35, rolloff: 0.4 }
const still = (eye, at, lens) => [{ t: 0, eye, at, lens }]
/** A clear afternoon at the very end of winter, a little old snow about. */
const day = (extra = {}) => ({ day: 114, hour: 15.3, weather: 'clear', snow: 0.1, ...extra })
const room = (o = {}) => ({ season: 'winter', hour: 15.3, inside: 0.85, wind: 0.08, ...o })

export default [
  {
    // The old plum in flower by the wicket gate, against the house.
    name: 'plum',
    duration: 14,
    world: day(),
    camera: still([-3.0, 0.2, 15.6], [-3.2, 2.3, 8.85], 38),
    look: { ...soft, dof: 0.6, fstop: 4, exposure: 0.85 },
    sound: { season: 'winter', hour: 15.3, inside: 0, wind: 0.12, events: [[1.8, 'uguisu', -0.25]] }
  },
  {
    // Nearer, the flowers on the black wood.
    name: 'plum-near',
    duration: 10,
    world: day(),
    camera: still([-1.6, 1.5, 12.8], [-3.0, 2.7, 8.85], 70),
    look: { ...soft, dof: 1, fstop: 2.8, exposure: 0.85 },
    sound: { season: 'winter', hour: 15.3, inside: 0, wind: 0.1 }
  },
  {
    // The go board, a game left half played, the lids off the bowls.
    name: 'goban',
    duration: 10,
    world: day(),
    camera: still([9.1, 0.55, 2.7], [7.0, -0.35, 2.5], 38),
    look: { ...soft, dof: 0.6, fstop: 4 },
    sound: room({ clock: 0.12 })
  },
  {
    // A cup on the low table, gone cold.
    name: 'cup',
    duration: 8,
    world: day(),
    camera: still([10.2, 0.18, 0.95], [8.6, 0.02, 0.07], 62),
    look: { ...soft, dof: 1, fstop: 2.8 },
    sound: room({ clock: 0.18 })
  },
  {
    // The clock on the wall, its pendulum.
    name: 'clock',
    duration: 9,
    world: day(),
    camera: still([9.9, 1.8, -0.8], [12.4, 2.6, -0.1], 48),
    look: { ...soft, dof: 0.6, fstop: 4 },
    sound: room({ clock: 0.6 })
  },
  {
    // The sandals on the shoe stone at the step.
    name: 'shoes',
    duration: 8,
    world: day(),
    camera: still([13.7, -0.1, -0.2], [15.2, -1.05, -1.3], 35),
    look: { ...soft, dof: 0.6, fstop: 4 },
    sound: room({ inside: 0.6, clock: 0.05 })
  },
  {
    // The space between two trees on the table: the plum in the alcove in it.
    name: 'between',
    duration: 11,
    world: day({ hour: 10 }),
    camera: still([-0.72, 0.35, 3.6], [-0.72, 0.5, -0.22], 50),
    look: { ...soft, dof: 0.8, fstop: 4 },
    sound: room({ hour: 10, inside: 0.6 })
  },
  {
    // The plum's branches against the paper of the screens, close.
    name: 'branches',
    duration: 17,
    world: day(),
    camera: still([-2.6, 1.9, 13.0], [-1.6, 2.4, 5.0], 85),
    look: { ...soft, dof: 1, fstop: 4, exposure: 0.85 },
    sound: { season: 'winter', hour: 15.3, inside: 0, wind: 0.08, events: [[11.5, 'uguisu', 0.4]] }
  }
]
