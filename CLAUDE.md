# Working in this repository

A standalone bonsai simulator: Vite, Vue 3, TypeScript, Three.js 0.187.
It is to be published as its own site, separate from Brian's blog (the blog
article will link to it or show it in a frame; it no longer carries a copy).
`.github/workflows/pages.yml` builds and deploys `dist/` to GitHub Pages on a
push to `main`; it does nothing until Pages is enabled, which is Brian's
decision: the repository is private and the plan does not allow Pages on a
private repository (`docs/CUTOVER.md`). The build has a relative base and
works at a domain's root or under any sub-path.

## Commands

- `npm run dev` (port 5180), `npm run lint`, `npm run typecheck`, `npm run build`.
- `npm run test:e2e` runs the Playwright tests against the production build
  (run `npm run build` first). `CHROME=1 npm run test:e2e` uses the installed
  Google Chrome when Playwright's own Chromium is missing (always, on A2).
  The tests that drive the scene need a real graphics card and skip
  themselves on CI. The flags that reach the card on each system are in
  `scripts/chrome.mjs`; what is true of the desktop is in `docs/A2.md`.
- `npm run check` runs lint, build and tests in turn. All must pass.
- `npm run measure` (after `npm run build`, on the desktop) measures frame time, draw calls and triangles at fixed viewpoints: `docs/MEASURE.md`.
  `npm run measure:load` measures the page standing up (first frame, long
  tasks, settle, texture memory), with the processor slowed as a laptop's;
  `npm run look-diff -- <dirA> <dirB>` says whether pictures changed. Every
  performance change is checked against these before and after, and the
  budgets in `BUDGET` (`src/lib/bonsai/perf.ts`) are not loosened to pass.
- Tests run one at a time on purpose: several WebGL pages at once starve
  each other and time out.

## Rules

- Everything is generated from code: no image or audio assets, and no new
  dependencies without a reason. A model file is allowed only under rule 4 of
  `PHILOSOPHY.md` (licence recorded in `docs/ASSETS.md`).
- It has to look real (rule 12). Study the real thing before building it.
- `src/lib/bonsai/` must not import Vue: Three.js loads on demand through
  `game.ts`, and the scene graph must never be wrapped in Vue proxies.
- Interface text exists in three languages (`i18n.ts`, `things.ts`). A new
  string is added to all three.
- `store.ts` owns the saved format; bump its version if the saved shape changes.
- It must hold 60 fps on a laptop GPU, and that is measured, not assumed
  (`docs/PLAN.md`, the measure). Share geometry and materials, instance
  repeats, dispose what you create.
- Conventional Commits. Do not rewrite history.
- Do not put private network details (addresses, hostnames) in commits or code.

## How we work

Read `PHILOSOPHY.md` before changing anything, `docs/BRIEF.md` for what Brian
asked for, and `docs/PLAN.md` for what is growing now and how the work is
divided among sub-agents. Heavy work (rendering, generating, filming, the
scene tests) runs on the desktop, not the laptop.
