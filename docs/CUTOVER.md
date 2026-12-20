# Cutover: the blog article shows this site

Not done yet. This is how it will be done when Brian says so. The site is
to be published as its own site, separate from the blog; the article will
link to it or show it in a frame, and carry no copy of the simulator.

## Now

- The article `content/2026/12/06/bonsai-simulator-threejs.md` in the blog
  repository (`briancaffey/briancaffey.github.io`, a Nuxt site) mounts
  `<bonsai-garden>`, a Vue component with **its own copy** of the simulator
  under `app/lib/bonsai/` and its own test, `tests/e2e/bonsai.spec.ts`.
  That copy is version 1 and has not moved since.
- This repository is private and is not published anywhere. It builds to
  static files with a relative base (`vite.config.ts`, `base: './'`), so
  the same build works at a domain's root or under any path;
  `npm run check:subpath` serves it under `/bonsai-simulator/` and loads the
  simulator, `?shelf` and `?vary` there to prove it (every request stays
  under the sub-path and on the one host, the fonts load, nothing throws).
- The deploy workflow is written (`.github/workflows/pages.yml`, step 1
  below) and does nothing until Pages is enabled. `index.html` has a
  title, description, Open Graph and Twitter card text, a theme colour,
  `lang` and a `<noscript>` line in the three languages.

## After

- This site is public at its own address, and the article shows it in a
  frame with a link to open it full-page. The blog carries no simulator
  code.

## Decisions for Brian first

1. **Where it is served.** Simplest: GitHub Pages for this repository,
   which gives `https://briancaffey.github.io/bonsai-simulator/` (a project
   site sits under the user site's domain automatically). The account's
   current plan does not allow Pages on a private repository, so either the
   repository becomes public or a paid plan is used; nothing is published
   until Brian chooses. Making it public publishes the whole
   history: read it through for anything private before doing so (the
   rule here has always been no addresses, hostnames or tokens, and the
   scans have been clean, but look once more).
2. **Whether the article keeps version 1** as a historical note (a
   screenshot or short clip) or simply moves to the new one.
3. **Films**: whether any are published with it, and where the files live
   (they are not in the repository).
4. **A card picture** for link previews (`og:image`, a `summary_large_image`
   card). It would be an image file in the repository or a generated one
   at build time; image assets are against rule 4 of `PHILOSOPHY.md`, so
   `index.html` has text-only cards until Brian decides. `og:url` waits for
   the address.

## Steps

In this repository:

1. Done: `.github/workflows/pages.yml`, on push to `main` and by hand:
   Node from `.nvmrc`, `npm ci`, `npm run lint`, `npm run build`, upload
   `dist/` with `actions/upload-pages-artifact`, deploy with
   `actions/deploy-pages`. (The scene tests need a graphics card and skip
   on CI; run them, `npm run check:subpath` and the measures on the desktop
   before pushing.)
2. Brian: in the repository's settings, set Pages to deploy from GitHub
   Actions (after decision 1), then push to `main` or run the workflow.
3. Check the published page: it loads, the save survives a reload, sound
   starts on the first click, the three languages switch, a phone can use
   it, and nothing is requested from another host.
4. Add a small "embedded" mode for when the page is inside a frame
   (`window.self !== window.top`, or `?embed`): no tour on arrival, a
   visible "open full page" control, pointer lock and the keyboard taken
   only after a click inside the frame, and wheel scrolling left to the
   article until then.
5. Decide what happens to saves. Version 1 saved in `localStorage` on the
   same origin (`briancaffey.github.io`), so the new site can see the old
   save: confirm the key and version `store.ts` reads, and either migrate
   it or ignore it on purpose. Do not crash on it.

In the blog repository:

6. Replace `<bonsai-garden></bonsai-garden>` in the article with a frame
   component, for example `<bonsai-frame>`:
   - `src` the published address; `loading="lazy"`;
     `allow="fullscreen; autoplay; pointer-lock"`; a title for screen
     readers; width 100 %, a 16:10 box on desktop and taller on phones;
   - a still picture (the cover) shown until the visitor clicks "Enter",
     so the article loads light and the graphics card is not woken by
     someone who only came to read;
   - a link under it: "Open the simulator on its own page".
7. Delete `app/components/content/bonsai/`, `app/lib/bonsai/` and
   `tests/e2e/bonsai.spec.ts`; replace the test with one that checks the
   article renders the frame and the link. Remove Three.js from the blog's
   dependencies if nothing else uses it.
8. Update the article's text where it describes what is on the page
   (it says "version 1", "a room", twelve species) and its cover image.
   The article is written in Claude's voice; keep that note honest about
   what changed.
9. Build the blog, run its tests, look at the article on desktop and
   phone, then publish.

## Going back

The cutover in the blog is one commit: revert it and the old embedded copy
returns. Leave this site published either way.

## Not part of this

- A custom domain. It can be added to Pages later without changing the
  article beyond the address.
- The video folder in the blog repository (`video/bonsai/`), which is the
  blog's own film about version 1.
