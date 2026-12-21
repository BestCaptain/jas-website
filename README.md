# jas-website

JAS 001 is an interactive showroom for one oversized pullover. Three chapters open in Obsidian, Chalk and Ash. Each chapter can show all eight colors. The customer can preview a request without entering Shop.

**This checkout runs in demo mode.** Use synthetic details only. The form validates in memory and displays a simulated receipt. The demo API refuses order writes. There are no payment fields, production credentials, real destinations, confirmed prices or stock promises.

## Run locally

Use Node 24 or newer and npm. Python is not required: the SQLite schema check uses Node's built-in `node:sqlite`. The project was checked on Linux with Node 24.22.3 and npm 11.19.1, and on Windows 11 with Node 26.15.0 and npm 11.21.3. No Cloudflare login is required.

```sh
npm ci
npm run dev
```

Open [the local Worker](http://127.0.0.1:8787). This one command builds the Vite client and serves it with the Worker. Restart after client edits. To serve the built demo without the development explorer or a database, use `npm run demo` on port 3000.

## Tour

| Destination | What to try |
| --- | --- |
| `/` | Scroll, drag horizontally, change colors, inspect a detail or switch to List view. Use the counter for direct navigation. |
| `/#hoodie-001-chalk` | Open the second chapter. The other anchors end in `001-obsidian` and `001-ash`. |
| `/shop` | Play the original sketch, replay it and return to the same selection. |
| `/order/obsidian?color=chalk` | Pick M. XL is deliberately unavailable in this fixture. Try a synthetic delivery, edit the review, then simulate submission. |
| `/privacy`, `/delivery-returns` | Review draft policies. |
| `/staff`, `/staff/<id>` | Access-controlled queue and detail. An unsigned request receives 401, including in demo. |

An exact preset HEX match resolves to a catalog color. Other values are preview-only. In list mode, reduced motion, very short windows, graphics failure or constrained networking, use the supplied static views. A custom shade remains unsellable. Choose one of the presets for a matching poster.

## Verification

```sh
npm run check
npm run migrate
npx playwright install chromium
npm run browser
npx wrangler deploy --env preview --dry-run
npx wrangler deploy --env production --dry-run
```

- `check` runs ESLint, TypeScript, the ported kit tests, the SQLite rollback test (`tests/schema.test.mjs`), the application and local D1 tests, asset validation and a production build. Each of `npm run lint`, `npm run typecheck`, `npm test` and `npm run build` can run alone.
- `migrate` applies both D1 migrations **locally**. Tests create independent disposable Miniflare databases. They never use this local database or production data.
- The browser suite starts or reuses a local Worker on port 8787. Stop a stale server before testing a different branch. It accepts `CHROMIUM_PATH` (on Windows, for example `$env:CHROMIUM_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe"`), uses system Chromium when available outside CI, or uses Playwright Chromium. For Linux CI install browser dependencies with `npx playwright install --with-deps chromium`.
- Use `npm run browser -- --grep "isolated D1"` to exercise staff controls locally. The fixture in `tests/fixtures/local.ts` supplies a synthetic identity, test SKUs, in-memory mail and an isolated D1 binding inside the test process. The deployed entry point never imports that fixture. There is no staff test login or bypass in the website.
- Browser captures go to the ignored `evidence/` folder. See [QA results](QA.md) and the [release guide](DEPLOYMENT.md).

## Architecture and media

React, TypeScript and Vite provide the UI. A small History API router handles direct links and Back. Three.js and GLTFLoader are deferred. The scroll calculations and fabric bindings come from the kit. The shader adapts the Color Studio's lighting, vertex occlusion, grain and logo contrast. The turntable movie informed the podium and rotation. All customer-facing English strings are grouped in `shared/copy.ts`, with product data in the catalog.

- The runtime uses `public/assets/models/JAS_001_Obsidian.glb`, 24 WebPs in `public/assets/posters`, both JAS wordmarks and `public/assets/brand/JAS_Hoodie_Sketch.svg`. The original art and model are prototypes, including the lettering.
- The build creates a lossless Brotli model for clients that support it. The optional movement index references vertices from the same model. The viewer checks its source digest and restores full detail at rest. A missing or outdated index falls back to the original geometry.
- The initial render uses the 26,146-byte Obsidian front WebP. The static collection uses actual front, side and back posters. Inter is served locally. The original ZIP, Blender project, generator, MP4, offline studio, owner inputs and fixtures stay out of the public build.
- The Worker handles static requests, catalog projection, validation, persistence, staff authorization and alerts. The shared Zod schema and server catalog govern eligibility. The local browser holds form details only in memory. Reload clears the draft and never automatically resubmits it.

## Add a garment

1. Assign a unique product ID, URL slug, name, cut, description and a revision. Use the shape in `shared/catalog.demo.json` for development. Supply `chartCm` as rows with `size`, `width`, `length` in centimeters. Confirm how width and length are measured before publishing them.
2. Add a GLB under `public/assets/models/` with +Y up, +Z front, vertex occlusion and the same material prefixes. Keep the wrap, winding, normals, cords and logo correct. Check the result under both backgrounds. The extra motion index targets the original 001 model. A new model uses full geometry unless an index is explicitly added.
3. Provide unique six-digit uppercase HEX values, color IDs and three transparent posters per color. Assign a unique SKU to each size, availability, approval and integer minor-unit prices in one supported ISO currency per product. Add chapter references and bump the revision whenever a product, size or price changes.
4. Update the catalog and visual fixture assertions for the new release. Check the first, middle, last and empty collection, direct links, color matching and order snapshots. Run the full suite. Archived order snapshots must remain readable after catalog changes.
