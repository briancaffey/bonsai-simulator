# Working in this repository

A standalone bonsai simulator: Vite, Vue 3, TypeScript, Three.js 0.187.
Private for now; intended to be served later under a sub-path of
briancaffey.github.io.

## Commands

- `npm run dev` (port 5180), `npm run lint`, `npm run typecheck`, `npm run build`.
- `npm run test:e2e` runs the Playwright tests against the production build
  (run `npm run build` first). `CHROME=1 npm run test:e2e` uses the installed
  Google Chrome when Playwright's own Chromium is missing. The tests that
  drive the scene need a real graphics card and skip themselves on CI.
- `npm run check` runs lint, build and tests in turn. All must pass.
- Tests run one at a time on purpose: several WebGL pages at once starve
  each other and time out.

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

## How we work

Read `PHILOSOPHY.md` before changing anything, and `docs/PLAN.md` for what is
growing now.
