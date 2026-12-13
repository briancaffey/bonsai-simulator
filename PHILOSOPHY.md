# How this project is grown

This project is tended the way a bonsai is. It grows, it is cut back, it is
wired a little, it is fed, and most days it is only looked at. These are the
rules of the bench. They apply to people and to agents alike.

## 1. The tree is the point

Everything else is the pot, the stand and the room. A house, a garden, the
weather, a koi pond, a camera: each earns its place by making the trees better
to look at and to work on. If a feature pulls the eye away from the bonsai and
gives nothing back, it goes in the basket.

## 2. Grow, then prune

Growth comes in seasons, and every season of growth is followed by a pruning.
After a feature lands, something is taken away: dead code, a control nobody
reaches for, a string that explains too much. A change that only adds is half
done. The empty space is part of the design (間, *ma*).

## 3. Choose the front

A bonsai has a front, and it is judged from there. So is this. Nothing is
finished until it has been looked at in the browser, from where a visitor
stands, at the size they see it. Passing tests say the tree is alive; they do
not say it is beautiful.

## 4. From seed

Everything on screen and everything heard is generated from code when the page
loads. No model files, no image textures, no audio files. What we do not
understand well enough to write down, we study until we can.

## 5. One branch at a time

Small cuts, each one leaving the tree healthy: it builds, it lints, it holds
60 frames a second on a laptop, the saved gardens still open. No cut is made
that cannot be lived with tomorrow. History is not rewritten; the scars are
part of the trunk.

## 6. Wire gently, and take the wire off

Guide the structure that is there before replacing it. Scaffolding, flags and
workarounds are wire: useful for a season, and they bite into the bark if they
are left on. Whoever puts wire on writes down when it comes off.

## 7. Quiet (静寂, *seijaku*)

No scores, no timers, no streaks, no rewards. Nothing blinks. The interface
stays out of the way and the room is allowed to be still. Sound is weather,
water, wood, birds and steel, at the volume they have in a real room.

## 8. Natural, not perfect (自然 *shizen*, 侘寂 *wabi-sabi*)

Asymmetry over symmetry, the worn over the new, the suggested over the shown.
Bark has seams and moss. A path does not run straight. When something looks
computed, it is not finished.

## 9. Waste nothing (もったいない, *mottainai*)

The device is the pot: it sets how big the tree can be. Geometry and materials
are shared, repeats are instanced, what is far away is simple, what cannot be
seen is not drawn, and what is created is disposed of. Detail is spent where
the eye rests: on the tree in front of you.

## 10. Teach lightly

The philosophy and the craft are in the simulator, but a visitor has to reach
for them: the book on the table, the "what is this?" question, the scroll in
the alcove, a line in the tour. Never a lecture, never a pop-up. Three
languages, always.

## 11. Someone lives here (気配, *kehai*)

No person is ever drawn. People are present the way they are in a house you
have just walked into: sandals on the shoe stone, a cup still warm, a cushion
pressed down, shears left open on the bench, a broom against the wall, washing
on a pole, smoke from the kitchen, a path worn across the moss. The trees
themselves are the clearest trace: every bend in them is decades of someone's
attention. Bonsai is what it looks like when people live with nature instead
of beside it, and the whole property says so without showing a face.

## How the work is done

- Brian sets the direction and judges by eye. Prompts are water and food.
- The plan lives in `docs/PLAN.md` and is pruned as it is carried out.
- Design is done first and written as a brief. Implementation is handed to
  sub-agents, each on its own branch with one piece of work; the result is
  reviewed, looked at in the browser, and merged only if it leaves the tree
  healthy.
- Be bold. Build forward with confidence; what is not right gets trimmed, and
  what should grow gets guided. A wrong branch costs little; no growth costs more.
- When a piece turns out wrong, it is cut off cleanly rather than patched over.
