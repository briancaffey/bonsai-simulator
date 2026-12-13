# Working in this repository

A standalone bonsai simulator: Vite, Vue 3, TypeScript, Three.js 0.187.
Private for now; intended to be served later under a sub-path of
briancaffey.github.io.

## Commands

- `npm run dev` (port 5180), `npm run typecheck`, `npm run build`.
- There is no linter or test suite yet. Typecheck and build must pass.

## Rules

- Everything is generated from code. No model, image or audio assets, and no
  new dependencies without a reason.
- `src/lib/bonsai/` must not import Vue: Three.js loads on demand through
  `game.ts`, and the scene graph must never be wrapped in Vue proxies.
- Interface text exists in three languages (`i18n.ts`, `things.ts`). A new
  string is added to all three.
- `store.ts` owns the saved format; bump its version if the saved shape changes.
- It must hold 60 fps on a laptop GPU. Share geometry and materials, instance
  repeats, dispose what you create.
- Conventional Commits. Do not rewrite history.
- Do not put private network details (addresses, hostnames) in commits or code.
