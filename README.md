# jas-website

The JAS showroom opens on one hoodie under a bright lamp. As the visitor scrolls, the hoodie settles onto a podium, the lamp dims, it turns slowly, and a four-part story plays beside it. Moving the cursor near the hoodie (or tapping it on a phone) stops the turn, zooms in, brightens the lamp and opens a panel. The panel switches between the men’s and women’s fit, changes color, shows the front, side, back or logo, and links to an order request.

**This checkout runs in demo mode.** Use synthetic details only. The form validates in memory and displays a simulated receipt. The demo API refuses order writes. Customers choose how they would like to pay, but the site never asks for card or bank details and takes no payment. Prices, sizes, measurements, destinations and stock are examples until the owner confirms them.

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
| `/` | Scroll through the hero and the four chapters. Move the cursor onto the hoodie, drag to turn it, and use the panel. Keep scrolling: the hoodie is folded and boxed, and the order form appears on the shipping label. |
| `/#fits` | Open the third chapter. The anchors are `origin`, `fleece`, `fits` and `yours`. |
| `/shop` | Play the original sketch, replay it and return to the same selection. |
| `/order/mens-hoodie?color=white` | Pick M. XL is deliberately unavailable for men’s and women’s White in this fixture. Try a synthetic delivery, edit the review, then simulate submission. |
| `/privacy`, `/delivery-returns` | Review draft policies. |
| `/staff`, `/staff/<id>` | Access-controlled queue and detail. An unsigned request receives 401, including in demo. |

Reduced motion stops the automatic turn and jumps between poses instead of easing. If 3D is unavailable, the stage shows a rendered still of the current fit, color and view.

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
- `migrate` applies the D1 migrations **locally**. Tests create independent disposable Miniflare databases. They never use this local database or production data.
- The browser suite starts or reuses a local Worker on port 8787. Stop a stale server before testing a different branch. It accepts `CHROMIUM_PATH` (on Windows, for example `$env:CHROMIUM_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe"`), uses system Chromium when available outside CI, or uses Playwright Chromium. For Linux CI install browser dependencies with `npx playwright install --with-deps chromium`.
- Use `npm run browser -- --grep "isolated D1"` to exercise staff controls locally. The fixture in `tests/fixtures/local.ts` supplies a synthetic identity, test SKUs, in-memory mail and an isolated D1 binding inside the test process. The deployed entry point never imports that fixture. There is no staff test login or bypass in the website.
- Browser captures go to the ignored `evidence/` folder. See [QA results](QA.md) and the [release guide](DEPLOYMENT.md).

## Architecture and media

React, TypeScript and Vite provide the UI. A small History API router handles direct links and Back. The Three.js stage in `src/showroom/engine.ts` loads on demand: a spot lamp, rim and fill lights, a room environment, soft shadows and a podium. React writes the wanted pose (scale, offset, lamp, spin, yaw, logo close-up, podium) and the stage eases toward it every frame. The scroll story is the pure `storyAt` function in `shared/collection.mjs`. All customer text is in `shared/copy.ts` (English) and `shared/lang/` (Chinese, Japanese, Korean, Russian, Uzbek, Arabic, Thai, French, German); the story copy is a draft for the owner.

- `src/language.ts` picks the language: the visitor’s earlier choice, else the first browser language the site has, else English. The globe in the menu changes it and the browser remembers the choice (`jas-language` in local storage). Each language is a separate download of about 4 KB. Arabic mirrors the page. Staff pages stay in English. To change a text, change it in every file; a test fails if a language lacks an entry.
- `shared/payments.ts` lists the payment methods and the countries each one is for. `shared/validation.ts` lists the destinations with their postal code and address rules. The page and the Worker use the same rules. The method and the customer’s language are saved with the request for staff.
- `src/MailOrder.tsx` is the notice on the payment step until the site can take payments. "Send my information" posts the order to `/api/email-orders`; `worker/email.ts` checks it and sends it to the owner as one email through Cloudflare. Nothing is stored. It works only in demo mode with `SUPPORT_EMAIL`, `ORDER_INBOX` and the `MAILER` binding. To try it without sending anything: `npx wrangler dev --local --port 8788 --var SUPPORT_EMAIL:orders@example.com --var ORDER_INBOX:owner@example.com`. The emails are then written to `.wrangler/tmp/email`.
- `src/SizeGuide.tsx` draws the size guide from `chartCm` in the catalog, in centimeters or inches. `src/SizeFinder.tsx` suggests a size from height and weight; the estimate is in `shared/sizing.ts`. Height and weight stay in the page and are never stored or sent.

- Models come from the `JAS 3d hoodie` folder. After changing them there, run `node scripts/models.mjs "<path>/JAS 3d hoodie/web/models"`. It copies the optimized mesh and textures unchanged and gives each men’s color its own file (about 180 KB), so a visitor only downloads the colors they see. The women’s fit ships one file (1.5 MB, 1.3 MB with Brotli). The stage sets its fabric, trim and logo colors. The chest logo is its own print layer (`JAS_Logo`) in every model.
- The men’s base model is “Casual Zipped Hoodie” by itsgreggg on Sketchfab, licensed CC BY 4.0. The site shows that credit under the story. The licence for the women’s Style3D source model is not recorded here; confirm it before launch.
- `npx tsx scripts/posters.ts` (with `CHROMIUM_PATH` set) renders transparent front, side and back WebP stills of every catalog color with the same stage, through `tools/posters.html`. They serve as the no-3D fallback and on the order page. Re-run it after changing a model or color.
- `src/showroom/fold.js` holds the fold from `web/fold.js` in the `JAS 3d hoodie` folder. It measures the garment once in a worker (`fold.worker.ts`). `foldrig.ts` repeats its `pose` and `bend` in a shader, so change both together. `box.ts` builds the box, tape and printed label, and `label.ts` pins the HTML order form to that label.
- The stage draws only when something changes. It lowers the resolution only if drawing stays slow after loading has finished.
- The build writes a Brotli copy of each model for clients that accept it. Inter is served locally. The kit, the 3D hoodie source folder, owner inputs and fixtures stay out of the public build.
- The Worker handles static requests, catalog projection, validation, persistence, staff authorization and alerts. The shared Zod schema and server catalog govern eligibility. The local browser holds form details only in memory. Reload clears the draft and never automatically resubmits it.

## Add a garment

1. Assign a unique product ID, URL slug, name, cut, description and a revision. Use the shape in `shared/catalog.demo.json` for development. Supply `chartCm` as rows with `size`, `width`, `length`, `sleeve` (from the center back of the neck), `chest` (the wearer’s chest, from and to) and `eu`, in centimeters. Measure the real garment before publishing them. Add the product and any new color to `products` and `colorNames` in each file of `shared/lang/`; without that, the catalog’s English words are shown.
2. Add a GLB under `public/assets/models/` with +Y up and +Z front. Set `fit` on the product, `model` on the product and optionally on each color, and add the chest-logo position for a new fit in `src/showroom/engine.ts`. A model recolored in the browser needs its colorway in the `fabrics` table there.
3. Provide unique six-digit uppercase HEX values and color IDs, then run the poster script for three transparent posters per color. Assign a unique SKU to each size, availability, approval and integer minor-unit prices in one supported ISO currency per product. Add chapter references and bump the revision whenever a product, size or price changes.
4. Update the catalog and visual fixture assertions for the new release. Check the first, middle, last and empty collection, direct links, color matching and order snapshots. Run the full suite. Archived order snapshots must remain readable after catalog changes.
