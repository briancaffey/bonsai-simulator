// The shots of 「一年」 One Year (scripts/film/films/ichinen.mjs cuts them
// together). One maple on the work table, the west screens open on the pond
// garden behind it, filmed from one place that never moves, in each season
// of a year; and the pond's big maple from the living room, the same frame
// four times.
//
//   npm run film -- --audio --shots scripts/film/shots/ichinen.mjs --out film-out/ichinen-shots
//
// Each shot starts from the same garden, so the tree's year is made again
// before each one (`prepare`): grown through a summer by the game's own
// growth, one branch taken off by the game's own cut, and for the last
// spring grown on again, so it really is a little different. The leaves come
// out of the bud and let go as the shot runs (`leaves`).

const soft = { grain: 0.35, vignette: 0.35, rolloff: 0.4 }
/** The table: the maple seen against the open west screens, the pine out of the frame to the left. */
const TABLE = [{ t: 0, eye: [-2.05, 0.5, -3.9], at: [-1.3, 0.7, 2], lens: 49 }]
const tableLook = (exposure = 1) => ({ ...soft, dof: 0.6, fstop: 4, exposure })
/** The pond's maple from the living room, kneeling. */
const POND = [{ t: 0, eye: [9.2, 1.15, -2.6], at: [10.2, 0.6, 9], lens: 35 }]
const pondLook = (exposure = 1) => ({ ...soft, dof: 0.3, fstop: 5.6, exposure })
const at = (day, extra = {}) => ({ day, hour: 11, weather: 'fair', doors: { west: 1 }, ...extra })
const maple = ['maple']

// Run in the page: they must not use anything from this module.
/** A summer's growth: the maple grows on until it is overgrown. */
function summer () {
  const g = window.__bonsai
  g.state.focus = g.trees.find(t => t.speciesId === 'maple').id
  g.debug.days(30)
}
/** The summer's growth, and one branch cut by the game's own cut, the sprig left on the table in front. */
function pruned () {
  const g = window.__bonsai
  g.state.focus = g.trees.find(t => t.speciesId === 'maple').id
  g.debug.days(30)
  const s = g.debug.spec()
  const size = (n) => { let c = 0; const st = [n]; while (st.length) { const m = st.pop(); c++; st.push(...m.children) } return c }
  const ns = s.tree.nodes.filter(n => n.order === 2 && n.parent && n.children.length > 0).sort((a, b) => size(b) - size(a) || a.id - b.id)
  g.debug.cut(ns[Math.floor(ns.length * 0.2)], 0.3)
  const b = g.pieces[g.pieces.length - 1].body
  b.pos.set(-0.75, 0.3, -0.75); b.vel.set(0, 0, 0); b.ang.set(0, 0.5, 0); b.sleeping = false
}
/** As `pruned`, the sprig long since taken away. */
function prunedTidy () {
  const g = window.__bonsai
  g.state.focus = g.trees.find(t => t.speciesId === 'maple').id
  g.debug.days(30)
  const s = g.debug.spec()
  const size = (n) => { let c = 0; const st = [n]; while (st.length) { const m = st.pop(); c++; st.push(...m.children) } return c }
  const ns = s.tree.nodes.filter(n => n.order === 2 && n.parent && n.children.length > 0).sort((a, b) => size(b) - size(a) || a.id - b.id)
  g.debug.cut(ns[Math.floor(ns.length * 0.2)], 0.3)
  for (const p of g.pieces.splice(0)) { g.disposePiece(p) }
}
/** A year on: pruned, then grown through another spring. */
function yearOn () {
  const g = window.__bonsai
  g.state.focus = g.trees.find(t => t.speciesId === 'maple').id
  g.debug.days(30)
  const s = g.debug.spec()
  const size = (n) => { let c = 0; const st = [n]; while (st.length) { const m = st.pop(); c++; st.push(...m.children) } return c }
  const ns = s.tree.nodes.filter(n => n.order === 2 && n.parent && n.children.length > 0).sort((a, b) => size(b) - size(a) || a.id - b.id)
  g.debug.cut(ns[Math.floor(ns.length * 0.2)], 0.3)
  for (const p of g.pieces.splice(0)) { g.disposePiece(p) }
  g.debug.days(18)
}

export default [
  {
    // Early spring: the buds open and the first leaves come.
    name: 'spring',
    duration: 15,
    world: at(5, { leaves: { out: { keys: [[0, 0.04], [15, 0.55]], ease: 'linear' }, species: maple } }),
    camera: TABLE,
    look: tableLook(),
    sound: { season: 'spring', hour: 11, inside: 0.5, wind: 0.2, events: [[3.5, 'uguisu', 0.5], [11.5, 'suzume', -0.4]] }
  },
  {
    // High summer: grown thick, past its shape.
    name: 'summer',
    duration: 10,
    prepare: summer,
    world: at(45),
    camera: TABLE,
    look: tableLook(),
    sound: { season: 'summer', hour: 11, inside: 0.5, wind: 0.3, events: [[1, 'semi', 0.6], [5, 'semi', -0.5]] }
  },
  {
    // The same, one branch taken off, the sprig on the table where it was left.
    name: 'summer-cut',
    duration: 10,
    prepare: pruned,
    settle: 4,
    world: at(46),
    camera: TABLE,
    look: tableLook(),
    sound: { season: 'summer', hour: 11, inside: 0.5, wind: 0.3, events: [[0.2, 'snip', 0.2], [4, 'semi', 0.5]] }
  },
  {
    // Autumn: red, and the leaves letting go one by one.
    name: 'autumn',
    duration: 18,
    prepare: prunedTidy,
    settle: 1,
    world: at(74, { leaves: { fall: { keys: [[0, 0], [1.5, 0.01], [18, 0.42]], ease: 'linear' }, species: maple } }),
    camera: TABLE,
    look: tableLook(),
    sound: { season: 'autumn', hour: 11, inside: 0.5, wind: 0.35, events: [[2, 'karasu', 0.6], [9, 'mushi', -0.3]] }
  },
  {
    // Winter: only the branches, snow in the garden beyond.
    name: 'winter',
    duration: 12,
    prepare: prunedTidy,
    settle: 1,
    world: at(100, { weather: 'snow', sky: { snow: 0.5, wind: 0.1 }, snow: 0.7 }),
    camera: TABLE,
    look: tableLook(1.1),
    sound: { season: 'winter', hour: 11, snow: 0.6, inside: 0.5, wind: 0.1 }
  },
  {
    // Spring again: the same tree a year on, its leaves coming out.
    name: 'spring-again',
    duration: 20,
    prepare: yearOn,
    settle: 1,
    world: at(7, { leaves: { out: { keys: [[0, 0.1], [14, 0.85]], ease: 'linear' }, species: maple } }),
    camera: TABLE,
    look: tableLook(),
    sound: { season: 'spring', hour: 11, inside: 0.5, wind: 0.2, events: [[4, 'uguisu', -0.4], [13, 'uguisu', 0.5]] }
  },
  // The pond's maple, the same frame in each season.
  ...[
    ['pond-spring', 8, 'spring', pondLook(), {}, [[2, 'uguisu', 0.3]]],
    ['pond-summer', 45, 'summer', pondLook(), {}, [[1, 'semi', 0.4]]],
    ['pond-autumn', 74, 'autumn', pondLook(), {}, [[3, 'karasu', -0.6]]],
    ['pond-winter', 100, 'winter', pondLook(1.1), { weather: 'snow', sky: { snow: 0.5, wind: 0.1 }, snow: 0.75 }, []]
  ].map(([name, day, season, look, extra, events]) => ({
    name,
    duration: 8,
    world: at(day, { doors: { chanomaWest: 1 }, ...extra }),
    camera: POND,
    look,
    sound: { season, hour: 11, inside: 0.45, wind: 0.25, trickle: 0.15, fish: season === 'winter' ? 0 : 3, snow: season === 'winter' ? 0.5 : 0, events }
  }))
]
