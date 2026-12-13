# The property

A design, not yet built. It follows `PHILOSOPHY.md`: the house and garden are
the pot and the stand. Every part of it is somewhere a bonsai can be looked
at, worked on or left to live.

## Where and what

A small single-storey house (平屋, *hiraya*) of the kind built for one family
in the 1930s, on a walled plot alone at the head of a small wooded valley in
the hills north of Kyoto: no neighbours, a lane that comes up through cedars
and stops at the gate, a stream heard before it is seen. A little magical,
and entirely possible. 35°N, hot wet summers, a rainy season in June, cold bright winters with a few
days of snow. That gives the sun its path (78° high at midsummer noon, 31° at
midwinter), the eaves their depth (they shade the rooms in summer and let the
sun reach the mats in winter), and the garden its plants.

Scale: one unit is 40 cm. The room that exists is 10 by 10 units (4 m), its
floor at y = -0.8, the ground outside at y = -1.35. The veranda and dry garden
that exist are on the -x side, which is **south**. So +x is north, +z is west,
-z is east.

## The house

```
                         north (+x)
        +-----------+-----------+
        |  kitchen  |  entrance |      front path and gate
        |  (earth   |  (genkan) |  <-- to the lane
        |   floor)  |           |
        +-----------+-----------+
   w  v |                       |
   e  e |      living room      |  closets
   s  r |      (chanoma)        |
   t  a +------- fusuma --------+
      n |                       |
   g  d |      bonsai room      |  alcove, shelf
   a  a |      (zashiki)        |  (east, -z)
   r  h |                       |
   d    +------- shoji ---------+
   e  +----- south veranda -----+
   n         dry garden
                         south (-x)
```

| Place | x | z | Floor | What it is for |
|---|---|---|---|---|
| Bonsai room (座敷) | -5..5 | -5..5 | tatami | Exists. The bench, the alcove, the shelf. |
| South veranda (縁側) | -6.9..-5 | -5..6.9 | boards | Exists; lengthened to turn the corner. Trees taking the sun. |
| West veranda | -5..12.5 | 5..6.9 | boards | New. Looks onto the pond. The closed shoji of the bonsai room open onto it. |
| Living room (茶の間) | 5..12.5 | -5..5 | tatami | Through the painted fusuma. A low table with a brazier, a tea chest, one place to show one tree. |
| Kitchen (台所) | 12.5..17.5 | 0..5 | earth, then boards | Earth-floored at the door (土間), a stove, a water jar. The back door to the well and the persimmon. |
| Entrance (玄関) | 12.5..17.5 | -5..0 | earth, a step up | Lattice door, shoe stone, a shelf for a single small tree to greet a visitor. |
| Closed doors | east side | | | Bath, privy and closets are doors that stay shut. |

Simple and elegant means few rooms, each complete. No second floor.

## The garden

Three gardens round one house, each with its own job.

- **South: the dry garden (枯山水).** Exists. Raked gravel, moss, stones, the
  lantern, the basin, the deer scarer. Kept as it is. For looking at.
- **West: the pond garden.** New, z from 6.9 to about 20. A pond of about
  6 by 4 m with koi, a slab bridge of two stones, a snow-viewing lantern at
  the edge, a maple leaning over the water, a cloud-pruned pine, an old plum
  by the wicket gate, moss and ferns, stepping stones that do not run
  straight. Along the sunny north wall, the **bonsai benches** (棚): two
  plank stands where trees live between showings, which is where bonsai
  really spend their lives. A potting bench under a lean-to with pots, soil
  sieves and wire.
- **North: the approach.** Small. A roofed gate, a stone path to the
  entrance, a hedge, a persimmon by the kitchen door, a well with a pulley.

Beyond the walls: the bamboo that exists, then the valley itself as borrowed
scenery (借景): cedar and cypress on the slopes, maples and wild cherry along
the stream, rice terraces gone back to meadow below, ridges fading into mist.
No other houses.

**Full-sized trees.** The gardens and the valley have real trees, made by the
same hand as the bonsai and left alone: a cloud-pruned pine, a maple over the
pond, an old plum, a persimmon, a great camphor or zelkova behind the house,
cedars up the slope. They are not worked on. They are what the bonsai are
portraits of, and a visitor should be able to see the likeness.

**From above.** The house has a real tiled roof and the land round it is
complete enough to be looked at from the air: a slow overhead view of the
whole property in its valley, for looking and for filming.

**Traces of people** (rule 11). Each place gets two or three: sandals, a cup,
a broom, an open book, washing on a pole, smoke from the kitchen vent, a
worn line across the moss, a ladder against the persimmon in autumn.

Koi are a few instanced fish on simple steering, a ripple shader, and one
action: scatter food, they come. That is all they need to be.

## Walking

- The house plan becomes data: floors (a rectangle, a height, a surface),
  walls (segments), openings (a segment that is passable when its door is
  open), and solids. `clear()` and the floor height in `game.ts` read it,
  replacing the hand-written rectangles. The surface under the feet picks
  the footstep: tatami, boards, earth, gravel, stone, moss.
- Sliding doors are objects with one number, how far open. Click to slide.
  A closed door blocks the way and hides what is behind it.
- Standing and kneeling heights, as built in the Hands piece.

## Trees go where the house goes

A tree stands on a **spot**. Today the spots are the table (3) and the shelf
(6). The property adds: the alcove (1, the formal display, with the scroll),
the living room (1), the entrance (1), the south veranda (3), the garden
benches (8), a stone by the pond (1).

- On foot, face a tree and pick it up; it is carried in front, low; face an
  empty spot and set it down. From the bench view, the tree list can send a
  tree to a spot.
- Where a tree stands matters, lightly: outside it gets the real sun, the
  rain waters it, snow settles on it, frost can hurt the tender ones.
- The saved format changes (`where` becomes a spot), so `store.ts` gets a
  new version and reads the old one.

## Keeping 60 frames a second

The room today is about 1.1 million triangles and 490 draw calls. The whole
property has to cost no more than that from any one place.

- The property is split into zones: each room, each veranda, each garden.
  Each zone knows which others can be seen from it and through which
  opening. Only those are drawn; a closed screen draws nothing behind it
  but its paper, lit from behind.
- A zone is built the first time it is needed, in idle time, not at load.
- Shadows are cast only in the zone the visitor is in.
- Garden trees use the bonsai foliage system at a coarser grain, instanced;
  far ones are a few cards. One timber material, one plaster, one tile roof
  for the whole house, as the room does now.
- Bonsai that are not near are drawn simply: wood plus a reduced leaf count.

## What a visitor can learn here

One short entry each in `things.ts`, found by asking "what is this?": the
veranda as the place between inside and outside, the alcove and why one tree
is shown at a time, borrowed scenery, the basin, why eaves are deep, why the
stepping stones wander, the benches, the persimmon left with one fruit for
the birds.

## Order of building

1. The plan as data, zones, and doors that slide: no new places, same picture.
2. The west veranda and the living room.
3. The pond garden, the benches, the koi.
4. Kitchen, entrance, the approach.
5. Spots, carrying, and the new saved format.
6. Then the sky: sun by date and hour, weather, birds, and snow on a tree.
