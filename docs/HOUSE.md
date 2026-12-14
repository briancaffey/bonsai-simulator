# The house: what such a house is, and how this one grows

Brian asked what the usual layout is of a house in a place like this. This
is the answer, and the plan for enlarging ours. The numbers are in
`src/lib/bonsai/layout.ts`, and `scripts/layout-check.mjs` checks them;
the order of building is in `docs/PLAN.md`, branch 5. Scale as elsewhere:
a unit is about 40 cm. -x is south, +x north, +z west, -z east.

## A country house of this kind

The house of a comfortable rural family, built before the war and kept up
since, is a single-storey timber house (平屋 *hiraya*) under a big tiled
roof, set at the north of its plot so the garden lies to the south. By the
1980s it has been added to: a tiled bathroom, a kitchen with a steel sink,
a place for the car.

**It is entered in two ways.** The front entrance (玄関 *genkan*) is for
guests: a lowered floor where shoes come off, a broad wooden step (式台
*shikidai*), then a small hall (取次 *toritsugi*) with a screen or a
flower, from which the rooms open. The family uses the kitchen door (勝手口
*katteguchi*).

**The rooms are a grid of mats.** The classic plan is four rooms meeting
at one post, like the character 田 (田の字型 *ta-no-ji*), divided by
sliding paper doors that lift out to make one hall for a funeral or a
feast:

- 座敷 *zashiki*, the best room, at the far end from the entrance, with the
  alcove (床の間 *tokonoma*), staggered shelves and a low writing window.
- 次の間 *tsugi-no-ma*, the room before it, which doubles its size.
- 仏間 *butsuma*, where the family altar and the photographs of the dead
  are.
- 茶の間 *chanoma*, the family's living room, by the kitchen.

**A veranda runs along the south** (縁側 *engawa*), boards between the
rooms and the garden, closed by glass and storm shutters. It is where the
house is lived in: sitting, mending, looking at trees.

**Service is at the north and the entrance end**: the kitchen; a store
room without windows (納戸 *nando*); and, reached by a corridor so the
smell and damp stay away, the washroom, the bath and the toilet at the
very end.

**Around the house**: a storehouse (蔵 *kura*); a shed or lean-to for
work; a tap with a stone basin; a vegetable patch; a drying pole; the
gate; by the 1980s a carport of steel pipe and corrugated sheet. A
grower's house adds benches of trees in the sun, a potting place, soil
bins, stacks of pots.

## The tradition followed, and why it grows east

Our rooms are the garden side of a ta-no-ji house: the bonsai room (the
zashiki, with the alcove), the living room, and the kitchen and entrance
at the north end. The four-room square cannot be finished, because the
bonsai room's only solid wall faces east, and it carries the alcove (x
-3.85..-0.55), the stepped shelf (x 0.45..4.75, whose spots are saved) and
the round paper window (centre x 2.6). The other three sides of that room
are shoji, shoji and fusuma.

So the house grows the way country houses were added to from the 1950s to
the 1970s, in the type with rooms en suite and a back corridor:

- a wing with two formal rooms en suite along a sunny engawa on its south
  side;
- a back corridor (北廊下) along its north side, under a lean-to (下屋
  *geya*);
- the washroom, bath and toilet at the corridor's end;
- the nando behind the altar room, and a workroom with an earth floor on
  the yard side.

It grows **east** because nothing else is open. The dry garden holds the
south and the pond garden the west. The approach on the north is only
about 6 units deep between the house and the plot wall. East of the house
there was a closed strip, the plot wall at z -9.45, and the level yard
that was left open for this.

- **Sun.** The bonsai room keeps its south and west. The new formal rooms
  and the workroom face south onto a court with full winter sun. The
  corridor and the wet rooms take the north light.
- **From the gate.** The irimoya gable and the lattice door are as they
  were. To the left the wing's eave stands back over a lower lean-to with
  the corridor's windows; the plastered wall runs on east; the bath and
  its tin chimney are at the far end.
- **Least disturbance.** No room moves. The bonsai room's and the living
  room's east walls stay solid. The gardens and the road are untouched.

Checked against the type: guests have their own step and hall; the bonsai
room stays at the far end from the entrance; the living room stays by the
kitchen; the engawa runs along the south; the bath is down a corridor; the
nando has no window. **One deviation**: the tsugi-no-ma doubles the
butsuma, not the zashiki, because the alcove wall faces the wing. The kura
is left for later.

## As built

| Place | x | z | Floor y | Doors (id) | Outside |
|---|---|---|---|---|---|
| Bonsai room (zashiki), 8 mats | -5..5 | -5..5 | -0.8, tatami | `south` shoji (starts open), `west` shoji, `fusuma` to the living room | S: veranda, dry garden. W: veranda, pond. E: closed strip, plot wall, yard |
| Living room (chanoma), 6 mats | 5..12.5 | -5..5 | -0.8, tatami | `fusuma`, `chanomaWest`, `genkanChanoma`, `chanomaDaidokoro` | W: veranda, pond. E: strip |
| Entrance (genkan) | 12.5..17.53 | -5..0 | hall boards -0.82 (x < 14.6); earth -1.3 | `genkan` lattice door (x 17.53, z -4.4..-0.6), `genkanChanoma`, `genkanDaidokoro` | N: approach and gate. E: strip under the tiled pent |
| Kitchen (daidokoro) | 12.5..17.53 | 0..5 | boards -0.82; earth -1.3 | `katte` back door (z 5), `genkanDaidokoro`, `chanomaDaidokoro` | N: approach. W: back door, potting bench |
| South veranda | -6.9..-5 | -7..6.9 | -0.82, boards | `south`; open air round the corner | Dry garden x -13.4..-6.9, z -9.2..8.2 |
| West veranda | -5..12.5 | 5..6.9 | -0.82, boards | `west`, `chanomaWest`; wicket `shiorido` | Pond garden to z 20 |
| Approach (`north`) | 17.45..23.4 | -9.3..4.4 | -1.35, earth | gate `mon` (x 23.6, z -4.2..-1.0) | The road |

A tatami is 5 by 2.5 units, so a ken is 5 units, and every room sits on the
2.5 grid. Outer wall faces stand 0.06 outside it (x -5.06 and 17.56, z
±5.06).

**The roof today.** Hip-and-gable (irimoya) over the walls. The wall top is
6.25; the eaves stand 2.3 out (eave lines x -7.36..19.86, z ±7.36); the
tiles' seat at the eave is 5.31 and the rafters' undersides 0.28 lower;
pitch 0.56; the ridge at 9.43 runs along z 0 from x -3.86 to 16.36. The
kitchen's smoke vent rides the ridge (its roof x 12.9..15.5, z ±0.85).
Copper pents cover the south and west verandas (base 3.765 at the eave,
pitch 0.1614, 3.16 deep). A tiled pent (top 4.35, 1.6 deep) runs along the
whole east wall and turns over the entrance.

```
as built: a cell is 2.5 by 2.5 units (1 by 1 m); a row is labelled by its
south edge, a column by its west edge; north up, west on the left
z:        7.5     5   2.5     0  -2.5    -5  -7.5   -10
x 23.6    ===   ===   ===  gate  gate   ===   ===     +
    20     bd    ap    ap    ap    ap    ap    ap    yd
  17.5     bd    ap    ap    ap    ap    ap    ap    KT
    15     bd    KI    KI    GD    GD    st    st    KT
  12.5     bd    KI    KI    GH    GH    st    st    yd
    10     WV    CH    CH    CH    CH    st    st    yd
   7.5     WV    CH    CH    CH    CH    st    st    yd
     5     WV    CH    CH    CH    CH    st    st    yd
   2.5     WV    ZS    ZS    ZS    ZS    st    st    yd
     0     WV    ZS    ZS    ZS    ZS    st    st    yd
  -2.5     WV    ZS    ZS    ZS    ZS    st    st    nu
    -5     WV    ZS    ZS    ZS    ZS    st    st    nu
  -7.5     SV    SV    SV    SV    SV    SV    gr    nu
   -10     DG    DG    DG    DG    DG    DG    DG    bb
 -12.5     DG    DG    DG    DG    DG    DG    DG    bb

=== plot wall (it turns east at z -9.45, +); ap approach; bd back door;
KI kitchen; GH, GD entrance hall and earth floor; CH living room;
ZS bonsai room; WV, SV west and south verandas; st closed strip;
DG dry garden; gr gravel; bb bamboo bank; yd yard; KT kei truck;
nu nursery. The Crown stands further east, at (9.2, -17.2).
```

## The enlarged plan

### The new places

| Zone | What it is | x | z | Floor y, surface |
|---|---|---|---|---|
| `higashi` | Glazed east veranda: corridor A behind the bonsai room (its round window now lights it), then the engawa along the wing | -5..4.94, then 3.1..4.94 | -6.9..-5.06, then -27.5..-6.9 | -0.82 boards |
| `toritsugi` | Entry passage with a cupboard (x < 7.5), then the guests' hall, 3 mats | 4.94..15.06 | -10..-5.06 | passage -0.82 boards; hall -0.8 tatami |
| `tsuginoma` | The second formal room, 8 mats | 4.94..15.06 | -20..-10 | -0.8 tatami |
| `butsuma` | The altar room, 4.5 mats, and a band of boards (x 12.5..15.06) with the butsudan facing south and cupboards | 4.94..15.06 | -27.5..-20 | -0.8 |
| `nando` | The store, 3 mats, one small barred window | 10..15.06 | -35.06..-27.5 | -0.8 tatami |
| `sagyoba` | The workroom: 3 mats of boards in the wing (x > 4.94), 3 of earth floor under the south lean-to | -0.06..10 | -35.06..-27.5 | -0.82 boards; -1.3 earth |
| `roka` | The north corridor, with the shikidai landing at z -5.06..-7.5 | 15.06..17.53 | -25..-5.06 | -0.82 boards |
| `furo` | Washroom (z -25..-30), bath (z -30..-35.06), and the toilet in its own box (x 17.53..20, z -25..-22.5) | 15.06..20 | -35.06..-25 | washroom and toilet -0.82; bath tiles -1.0 |
| `naka` | The grower's court: benches, the nursery, a tap | -5..3.1 | -27.5..-6.9 | -1.35 gravel and moss |
| `yard` | The yard: south of the court, east of the wing, and the north strip past z -12 | box -40..60 | box -60..-12 | -1.35 earth |

The wing is two ken wide and six long (x 4.94..15.06, z -5.06..-35.06),
its long walls on the same lines as the house's own. Zones are looked up
rooms first, then the court, the gardens, and the yard last. `south` and
`north` stop at z -12.

### Doors

Every new door starts shut but one. A new kind, `garasu`, is a glazed
sliding door. Doors that face the open air start behind storm shutters
(`shut` in `layout.ts`) until their room is built.

| Id | Line, span | Zones | Kind |
|---|---|---|---|
| `higashiS` | x -5, z -6.85..-5.15 | south, higashi | garasu, shuttered |
| `shiori2` | x -5, z -9.0..-7.15 | south, naka | wicket gate |
| `higashiNaka` | z -6.9, x -1..1 | naka, higashi | garasu, shuttered |
| `higashiToritsugi` | x 4.94, z -6.9..-5.15 | higashi, toritsugi | shoji, starts open |
| `shikidai` | z -5.06, x 15.15..17.35 | roka, genkan | shoji; a wall until the entrance is opened |
| `toritsugiRoka` | x 15.06, z -9.8..-5.3 | toritsugi, roka | shoji |
| `toritsugiTsugi` | z -10, x 10..15 | tsuginoma, toritsugi | fusuma |
| `tsuginomaEn` | x 4.94, z -19.9..-10.1 | higashi, tsuginoma | snow-viewing shoji |
| `tsuginomaRoka` | x 15.06, z -17.5..-12.5 | tsuginoma, roka | fusuma |
| `ranmaA`, `ranmaB` | z -20, x 5..10 and 10..15 | butsuma, tsuginoma | four fusuma under the carved transom |
| `butsumaEn` | x 4.94, z -27.3..-20.2 | higashi, butsuma | shoji |
| `butsumaNando` | z -27.5, x 10.1..12.4 | nando, butsuma | fusuma |
| `nandoSagyo` | x 10, z -34.6..-31.4 | sagyoba, nando | itado |
| `enSagyo` | z -27.5, x 3.2..4.85 | sagyoba, higashi | itado |
| `sagyoNaka` | z -27.5, x 0.3..2.9 | sagyoba, naka | garasu, shuttered |
| `sagyoYard` | x -0.06, z -34.5..-28.5 | yard, sagyoba | big board doors, shuttered |
| `datsui` | z -25, x 15.2..17.4 | furo, roka | itado |
| `yudono` | z -30, x 16..18 | inside furo | frosted garasu |
| `benjo` | z -25, x 17.9..19.6 | inside furo | itado |
| `nakaYard` | z -27.5, x -4.5..-2.5 | yard, naka | gate, swinging into the court |

The windows are in the outer walls only: three sash windows in the
corridor's north wall, the toilet's, the washroom's and the bath's in the
annex, the store's barred one and the workroom's two in the east end
(`WINDOWS` in `layout.ts`). Each has a dark backing, so nothing is seen
through it from outside while its room is not drawn.

**Where the old house opens.** Only two places:

- The earth floor's east wall (z -5.06) opens at x 15.15..17.35 for the
  shikidai. The shoe cupboard moves from that wall to the earth floor's
  west wall, the partition with the kitchen (x 15.0..16.9, z -0.9..-0.06);
  the umbrella stand moves to (17.15, -1.25).
- The walker's wall along x = -5, from the dry garden's wall to the
  bonsai room's corner, becomes a glazed door (`higashiS`), a post, and a
  wicket (`shiori2`).

No other existing room gets a hole. There is no link from the bonsai room
into anything new: its round window is paper.

**Seeing between places.** Through the engawa's glass (`higashi` and
`naka`), over the court's east fence (`naka` and `yard`), and along the
north strip at z -12 (`north` and `yard`). Windows are seen through only
from near and square to the glass.

```
enlarged: as above, a cell is 1 by 1 m
z:        7.5     5   2.5     0  -2.5    -5  -7.5   -10 -12.5   -15 -17.5   -20 -22.5   -25 -27.5   -30 -32.5   -35 -37.5   -40 -42.5   -45 -47.5
x 23.6    ===   ===   ===  gate  gate   ===   ===   ===   ===   ===   ===   ===   ===   ===   ===   ===   ===   ===   ...   ...   ...   ...   hhh
    20     bd    ap    ap    ap    ap    ns    ns    ns    yd    yd    yd    yd    yd    yd    yd    yd    yd    yd    yd    CP    CP    CP    yd
  17.5     bd    ap    ap    ap    ap    ns    ns    ns    yd    yd    yd    yd    WC    WS    WS    BA    BA    yd    yd    CP    CP    CP    yd
    15     bd    KI    KI    GD    GD    RK    RK    RK    RK    RK    RK    RK    RK    WS    WS    BA    BA    yd    yd    CP    CP    CP    yd
  12.5     bd    KI    KI    GH    GH    TR    TR    TS    TS    TS    TS    BD    BD    BD    NA    NA    NA    yd    yd    CP    CP    CP    yd
    10     WV    CH    CH    CH    CH    TR    TR    TS    TS    TS    TS    BU    BU    BU    NA    NA    NA    yd    yd    CP    CP    CP    yd
   7.5     WV    CH    CH    CH    CH    TR    TR    TS    TS    TS    TS    BU    BU    BU    WB    WB    WB    yd    yd    CP    CP    CP    yd
     5     WV    CH    CH    CH    CH    PA    PA    TS    TS    TS    TS    BU    BU    BU    WB    WB    WB    yd    yd    yd    yd    yd    yd
   2.5     WV    ZS    ZS    ZS    ZS    EV    EN    EN    EN    EN    EN    EN    EN    EN    WD    WD    WD    yd    yd    yd    yd    yd    yd
     0     WV    ZS    ZS    ZS    ZS    EV    co    co    nu    nu    nu    nu    co    co    WD    WD    WD    yd    yd    yd    yd    yd    yd
  -2.5     WV    ZS    ZS    ZS    ZS    EV    co    co    nu    nu    nu    nu    co    co    yd    yd    yd    yd    yd    yd    yd    yd    yd
    -5     WV    ZS    ZS    ZS    ZS    EV    co    co    co    co    co    co    co    co    KT    KT    KT    yd    yd    yd    yd    yd    yd
  -7.5     SV    SV    SV    SV    SV    SV    gr    bb    yd    yd    yd    yd    yd    yd    KT    KT    KT    yd    yd    yd    yd    yd    yd
   -10     DG    DG    DG    DG    DG    DG    DG    bb    yd    yd    yd    yd    yd    yd    KT    KT    KT    yd    yd    yd    yd    yd    yd
 -12.5     DG    DG    DG    DG    DG    DG    DG    bb    yd    yd    yd    yd    yd    yd    yd    yd    yd    yd    yd    yd    yd    yd    yd

... the drive-in (z -38..-48); hhh hedge; ns north strip; EV corridor A;
EN the wing's engawa; PA passage; TR hall; TS tsugi-no-ma; BU butsuma;
BD its butsudan band; NA nando; WB, WD workroom boards and earth floor;
RK corridor; WS, BA, WC washroom, bath, toilet; co court; nu nursery;
CP carport with the Crown. The court's fence runs along x -5 (the wicket
at its west end) and along z -27.5 (the court's gate).
```

## How one walks

- **Guests**: gate, lattice door, earth floor; turn left up the shikidai
  onto the landing; south into the three-mat hall; the passage; the
  glazed veranda; the south veranda; the bonsai room's south shoji. Or
  from the hall into the tsugi-no-ma, and through the transom doors to
  the butsuma.
- **The family**: the old step, to the living room or the kitchen.
- **The old man**: along the engawa to his workroom's earth floor, then
  out to the court or the yard.
- **The bath**: east along the corridor to the washroom and the bath; the
  toilet at the end.
- **Outside, all the way round**: gate, north strip, yard, the court's
  gate, the court, the wicket, the dry garden's gravel, the pond garden's
  wicket (`shiorido`), the back door, the kitchen, the entrance.

## What each room holds

The house of one grower, about 1985. Draw calls and triangles are
estimates, by comparison with the rooms that exist (a room's frame is about
5 calls).

| Room | What makes it his | Calls | Triangles |
|---|---|---|---|
| Hall and shikidai | A board shikidai; three mats; a two-fold screen of ink bamboo; a camellia in a bamboo vase; the black dial telephone on a lace-covered table with the phone book; calligraphy over the lintel; guests' slippers at the step | 15-19 | 50-90k |
| Tsugi-no-ma | The carved transom (pine and crane) over four fusuma; snow-viewing shoji, so the court's trees are seen from the mats; cushions stacked under a cloth; a folded lacquer table; a kotatsu in winter | 20-25 | 80-140k |
| Butsuma | The black and gold butsudan, doors open; memorial tablets; photographs of the dead along the rail; the day's rice in a brass cup, tea, mandarins, chrysanthemums; a bell on its cushion; a candle; a thread of incense; a cushion before it | 20-28 | 100-180k |
| Nando | Paulownia chests; futon in a half-open cupboard; a treadle sewing machine under its cover; a sewing box; a mirror stand; good pots in their boxes; tied bundles of show catalogues | 10-13 | 40-80k |
| Washroom, bath, toilet | A twin-tub washer; basin and mirror with the toothbrush cup; towels on a rail. A square hinoki tub with its lid boards, small blue tiles, a wooden stool and bucket, a frosted window; the kerosene boiler outside with its tin chimney and smoke at dusk. A squat toilet with its slippers | 15-20 | 60-110k |
| Workroom | The bench with a turntable; wire on pegs; shelves of pots (instanced); tools; soil bins and sieves on the earth floor; the fertiliser merchant's calendar; a 1984 show poster; ribbons on a post; a radio; a kettle on a small stove; a tree half wired on a new spot, `sagyo:0` | 25-35 | 120-220k |
| North corridor | Polished boards catching the window light; sash windows on the north strip (nandina, a stone basin); a height chart pencilled on a post | 7-9 | 20-40k |
| East engawa | Wavy glass doors; worn boards; a cushion and a teapot; the shutter box with a cat door cut in it; a wind chime | 8-10 | 30-60k |
| Court | Benches on concrete blocks; the nursery; a tap and hose reel; a watering can; gravel and moss; the bamboo fence and its wickets | 10-12 | 80-200k |
| Yard | The carport of galvanised pipe and corrugated sheet; the hedge; a drying pole with washing; rows of daikon and negi; soil under a tarp | 10-15 | 80-150k |
| Shell and roofs | Merged into the existing shell meshes and tile field | 0-2 more | 150-250k more close to, about 20k from the air |

## The roof

| Roof | Walls | Eave lines | Pitch | Eave / ridge y | How it joins |
|---|---|---|---|---|---|
| Main (kept) | x -5.06..17.56, z ±5.06; wall top 6.25 | as now | 0.56 | 5.31 / 9.43 | The east eave, soffit, rafters and gutter are cut between x 2.64 and 17.36. The east run of the tiled pent goes; its run over the entrance stays (x 17.56..19.16, z -5.06..0.5) |
| Wing (the L) | x 4.94..15.06, z -5.06..-35.06; wall top **6.11** | x 2.64 and 17.36; a hipped east end at z -37.36 | 0.5 | 5.31 / 8.99 | Its ridge on x 10 runs from z -30 (where the end's hips meet) to z -0.74, where it dies into the main east slope 0.44 below the main ridge. Valleys run from (2.64, -7.36) and (17.36, -7.36) up to (10, -0.74). The main east eave is kept over the landing as an "ear", x 17.36..19.86 |
| North lean-to (下屋) | the corridor's wall at x 17.53 (z -5.06..-22.5), the annex's at x 20 (z -22.5..-35.06) | x 18.7, stepping out to 21.2 at the annex (z -21.66); verges at z -5.06 and -35.6 | 0.3 | head 5.4 on the wing's wall; eave 4.31, and 3.56 at the annex | A separate roof under the wing's eave, its head on the wing's north wall. It passes under the main roof's ear over the landing (4.71 at x 17.36, under a soffit of 5.10). Its west verge stands over the end of the kept entrance pent |
| Workroom lean-to | x -0.06..4.94, z -27.5..-35.06 | x -1.2; verges at z -26.9 and -35.6 | 0.3 | head 5.4 on the wing's south wall; eave 3.56 | Under the wing's south eave; its west verge stands over the end of the engawa's copper pent |
| East copper pent ("the veranda carried round") | over corridor A (head in the wall at z -4.92) and the wing's engawa (head at x 5.08) | z -8.08 and x 1.92 | 0.1614 | 3.765 at the eave, 4.33 at the head, as the south pent | A hip roll at the south-east corner, (-8.08, -8.08) to (-4.92, -4.92), like the south-west one; the south pent's verge at z -7 goes. A copper valley in the inside corner, (1.92, -8.08) to (5.08, -4.92). It ends at z -27.5 under the workroom lean-to |

The eaves of the wing and the main roof meet level at the valleys' feet,
5.31. At the wing's lower pitch that needs the wing's wall top 0.14 under
the main's, because the rafters rest on the wall top. Both lean-tos are
single flat planes: nothing has a kinked slope.

The kerosene boiler stands outside the bath's north wall, at about (20.8,
-32.6); its tin chimney rises past the lean-to's eave to about 6.6.

## What moves outside

- **The plot wall.** Its east run along z -9.45 goes. The run along x 23.6
  carries on east to z -38, coping and all, and ends at a post by the
  drive-in (z -38..-48). A hedge closes the rest: along x 23.6 to z -50,
  along z -50, and along x -13.8 back to the dry garden's corner.
- **`PLOT` in `landform.ts` stays as it is.** `land.ts` tests it before
  later random draws, so changing it would re-roll the forest. The walls
  are drawn from `layout.ts` instead.
- **`YARD.z0`** goes from -44 to -50, a small cut into the foot of the
  hill, so the east yard is about 5 m deep.
- **The vehicles** both stand inside the new wing now, so they move: the
  Crown to (14, -44.5), yaw 0.02, under the carport (x 7..21.5, z
  -48..-41), nose to the drive-in; the kei truck to (-6, -31.5), yaw 0.3,
  outside the workroom's big doors. `scripts/car-look.mjs` has a copy of
  these numbers. The truck comes and goes along a lane about 2.4 m wide
  between the wing's east end and the carport.
- **Walking and driving outside** (on `main` since walking outside and
  driving landed) treat everything past `PLOT` as open ground, and the
  yard as `north`. Once the wing stands, the wing, the lean-tos and the
  court must stop being ground for feet and wheels (but for the court,
  on foot); the new plot wall and the hedge become walls; driving's rule
  that the yard's south part (x < 3) is not driven over becomes "not into
  the court"; the nursery's solid moves with the nursery. A car saved
  where the wing now stands is sent home to its place by drive.ts.
- **The nursery** moves into the court, out of the bamboo's winter shade
  (the culms stand at x -14.5..-7.4, z -13.2..-10.4). Its runs turn to run
  along z, at x 0.2 (z -21.6..-14.3) and x -1.6 (z -18.4..-14.3), with the
  growing box at (-1.7, -20). There they face the engawa and the
  tsugi-no-ma's shoji, and stay clear of the copper pent's drip at x 1.92.
- **Unchanged**: the gate and its stones, the garden trees, the road. A
  stone and gravel path runs along the north strip to the yard (x
  20.6..23.0).

## Risks

- **The roof joins**: the two valleys, the ear over the landing, the
  lean-to's 0.18 of clearance under the wing's eave edge and the ear, the
  wing's ridge meeting the main slope 0.74 from the main ridge. The north
  valley's top comes within 1.86 of the vent's roof (the ridge itself is
  2.9 from it).
- **The low bath.** Under the wing's full eave the annex's outer wall is
  about 1.8 m under the rafters in the washroom, 1.86 m in the bath: a
  sloping ceiling. Taller would need the annex's own roof, or the wing's
  slope carried down over it, with a step against the wing's eave.
- **The veranda corner.** The south pent ends at z -7, and `room.ts` owns
  its eave's underside. Spot `south:2` at (-6.25, -6.2) stands by the new
  door.
- **Culling.** Every room is its own zone behind doors that start shut: a
  shut door draws nothing behind it. The table view (331 calls) does not
  change, because no link leaves the bonsai room and `south` reaches the
  new places only through two shut doors; opening either by default would
  be the costliest mistake. The aerial view (307) gains the court, the
  yard and the carport: keep them under about 25 calls. New views: court
  and yard about 200-290, tsugi-no-ma about 200-250 (estimates).
- **Light and weather by place**: `indoors()` in `light.ts` (it also
  drives shadows and exposure), the `ROOFS` boxes in `precip.ts`
  (otherwise it rains in the wing), the aerial view's centre and the
  lists of what is seen from outside.
- **The forest.** `PLOT` must not change. The forest's trees are kept off
  the plot, not off `YARD`, and the hill wood begins about where the new
  yard ends (z -45..-50). Look for trees and weeds inside the new yard and
  keep them out by a test made after the random draws, so the land does
  not re-roll.
- **Build time.** Ten new builders in one idle pass would hitch, so the
  wing is built in a second pass.
- **The saved format.** Doors are not saved; new spots only add. No
  version bump.
- **Words.** "What is this?" names for the lean-to, the valley, the
  transom, the butsudan, the tub, the carport; the tour.
