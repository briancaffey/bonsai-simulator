// A builder cut into steps: a generator that yields between its parts, so
// that the page can draw between them (game.ts `pump`), and returns what it
// built. `finish` runs one to the end at once, for whoever needs it now.

/** A builder's steps: nothing yielded but the pause, what it built at the end. */
export type Steps<T> = Generator<undefined, T>

/** Run a builder's steps to the end, at once: what it built. */
export function finish<T> (g: Generator<unknown, T>): T {
  for (;;) {
    const r = g.next()
    if (r.done) { return r.value }
  }
}
