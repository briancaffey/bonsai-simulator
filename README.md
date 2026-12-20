# Bonsai simulator

A quiet Japanese room with nine bonsai in it. Prune, wire, water, strip
deadwood, walk out into the garden. Everything on screen and everything you
hear is generated from code when the page loads: there are no model files, no
image textures and no audio files.

Built with Three.js and Vue 3. It began as a widget embedded in an article on
briancaffey.github.io and now lives here as its own site, to be published
separately from the blog (`docs/CUTOVER.md`; not yet published).

## Run it

```bash
npm install
npm run dev        # http://localhost:5180
```

| Task | Command |
|---|---|
| Dev server | `npm run dev` |
| Lint | `npm run lint` |
| Typecheck | `npm run typecheck` |
| Production build | `npm run build` (output in `dist/`) |
| Preview the build | `npm run preview` |
| End-to-end tests | `npm run build && npm run test:e2e` (add `CHROME=1` to use installed Chrome) |
| Frame measure | `npm run build && npm run measure` (`docs/MEASURE.md`) |
| Load measure | `npm run build && npm run measure:load` |
| Did the pictures change | `npm run look-diff -- <dirA> <dirB>` |

Node version is in `.nvmrc`.

## Layout

- `src/lib/bonsai/` is the simulator: tree model (`tree.ts`), care (`care.ts`),
  meshing (`treeMesh.ts`), the room, garden and tools, physics, audio, saving
  (`store.ts`), tree codes (`code.ts`), and its interface text in English,
  Japanese and Chinese (`i18n.ts`, `things.ts`). `game.ts` ties it together.
- `src/components/BonsaiGarden.vue` is the interface. With the `page` prop it
  takes the whole page; without it, it is a figure that can sit in an article.
- `src/App.vue` and `src/main.ts` are the page around it.

The build uses a relative base, so `dist/` works at the root of a domain or
under a sub-path such as `/bonsai-simulator/` (checked by serving it under one:
`npm run check:subpath`). `.github/workflows/pages.yml` publishes it with
GitHub Pages once Pages is enabled for the repository.

A garden is saved in the visitor's browser (IndexedDB, with a copy in
localStorage), per origin.
