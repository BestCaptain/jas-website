# JAS release checks

## Result

The application runs as a demo. Local verification used Node 24.22.3, Chromium 156 on Linux with software WebGL, Playwright, Wrangler and isolated Miniflare D1 databases. The GitHub workflow contains checks only. A remote workflow run, physical phone checks, real mail, Cloudflare Access enrollment, remote D1 and public deployment are outside these results.

| Check | Result |
| --- | --- |
| Kit integrity | Passed SHA-256 verification. The separate prompt matched the archived prompt. The five original JavaScript tests and original Python schema check passed before implementation. |
| Application checks | ESLint, strict TypeScript, five retained kit tests, eight application tests, Python SQLite schema check and Vite production build passed. |
| Storage | Both local migrations passed. Disposable D1 tests passed for simultaneous writes, rollback, replay across a revision, key conflict, rate limiting, zero demo writes, status races, cancellation, failed notification recovery and exhausted retries. |
| Browser | Nine Playwright scenarios passed in Chromium. |
| Packaging | Cloudflare preview and production dry runs passed. Preview has no D1 binding. Both configurations report demo. No deployment was performed. |

## Browser coverage

- Inspected desktop at 1440 × 900, mobile at 360 × 800 and 390 × 844, tablet at 768 × 1024 and short landscape at 844 × 390. Checked horizontal overflow, order visibility, touch scrolling, size changes, reduced viewport height while a field has focus, keyboard focus and 200% root text size. The keyboard simulation reduces viewport height without opening a native phone keyboard.
- Scrolled through 0, 22, 38, 54, 70, 82, 91 and 100 percent, then reversed. Checked the seam, anchors, drag, inspect, zoom, reset, previous, next, index, Escape, per-chapter color memory and browser Back. Checked the actual rendered desktop images for print contrast and stage changes.
- Selected all eight swatches, matched all 24 fallback images, tried an invalid HEX, previewed #356C8D and resolved the exact Chalk value. Verified a delayed model, failed load, missing poster, lost WebGL context, reduced motion, explicit list view, and empty, one-item and four-item catalogs.
- Checked the Shop heading, reveal, replay, immediate return, missing art and return to the second chapter. Checked policy links, invalid product and color links, no default size, disabled Chalk XL, missing size, invalid email, a non-Latin address, optional postal code, review edits and simulated receipt. Confirmed zero POST requests during the demo checkout.
- Intercepted API calls inside Playwright and passed synthetic submissions into the same Worker handlers with a disposable D1 binding and fake mail. Checked a withdrawn size, price change, lost response after commit, repeat tap, retry with the same key, one saved Chalk M, staff queue, detail, status and audit history. The demo SKU is DEMO-001-CHALK-M. The approved test-only equivalent uses the TEST prefix because the live validator rejects demo SKUs. Separate HTTP checks verified the actual compiled demo Worker rejects staff and order requests.
- Checked that the build excluded development documents, the studio, the original ZIP, Blender sources, fixtures and test code. Confirmed the compressed GLB decodes byte-for-byte to the kit model. No customer data was used.

## Performance and open verification

The first poster is 26,146 bytes. The initial compressed client JavaScript is about 81 KB, with the renderer deferred. Brotli reduces the GLB from 4,271,708 to 2,718,673 bytes. The movement-only index adds about 101 KB transferred. The original 207,311 triangles return after the user stops moving. The movement index uses 21,592 triangles.

A local 36-step requestAnimationFrame scroll sample on a two-CPU Cloud computer using software graphics measured about 18 fps at 390 × 844 and 12 fps at 1440 × 900 with the movement index. The full mesh alone had measured about 4 and 3 fps respectively. Observed median frame intervals after optimization were 63.5 ms and 86.7 ms. These measurements fall short of the 30 fps phone and 60 fps desktop targets. The walkthrough samples browser frames at a fixed playback rate. Use the measured frame intervals above to assess performance.

Before release, measure a cold load, sustained drag and scroll on real GPU-backed phones and desktop hardware. Check Safari and Android Chrome, screen readers, native keyboards, orientation, real network throttling, staff identity and authorization, mail delivery and database restore. The UI uses pending labels for prices and measurements. The logo, catalog, terms, destinations, customer support and production services require owner sign-off.

## Evidence

Running the browser suite regenerates desktop and mobile PNG files in the ignored `evidence/` directory. Examples include `collection-1440.png`, `collection-390.png`, `turn-91.png`, `shop.png`, `size.png`, `mobile-size.png` and the eight `color-*.png` frames. The original handoff also provides a separate walkthrough and evidence archive.

## Windows re-verification (2026-12-21)

Repeated on Windows 11 with Node 26.15.0, npm 11.21.3 and Google Chrome (GPU WebGL) through `CHROMIUM_PATH`. The kit again passed SHA-256 verification and its five starter tests.

| Check | Result |
| --- | --- |
| `npm run check` | Passed: ESLint, TypeScript, six Node tests (including the SQLite schema check, now `tests/schema.test.mjs` on `node:sqlite` instead of Python), eight application and D1 tests, asset validation and production build. |
| `npm run migrate` | Both migrations applied to the local D1 database only. |
| `npm run browser` | Nine Playwright scenarios passed in 34 s. |
| Dry runs | `wrangler deploy --env preview --dry-run` (no D1, demo) and `--env production --dry-run` (D1 placeholder, demo) passed. Nothing was deployed. |

Manual checks in the in-app browser against the local Worker: first view and 38 %, 91 % and 100 % scroll positions at 1024 × 768 and 1440 × 900; 360 × 800, 390 × 844, 768 × 1024 and 844 × 390 without horizontal overflow; Chalk → Back view → Shop → **SOON...** → return restored chapter 02, Chalk and Back; order form with no size, disabled Chalk XL, invalid email focus with entries kept, a Japanese address in kanji, review and **Demo complete** with zero POST requests; custom #356C8D showing **Preview color only** and **Choose an available color**; `GET /api/health` reports demo, order POST returns 403 `demo`, staff routes return 401, unknown API returns JSON 404, pages send `noindex` and `no-store`.

Fixes in this pass: the color divider no longer crosses the left sleeve on 901–1170 px desktops; address labels now follow the destination (State / ZIP code, Province or territory, County, Region, Prefecture, Emirate); the test suite no longer needs Python; the release guide names jasculture.online and the now-public repository.

## Showroom redesign (2026-12-21)

The collection page was rebuilt around the men's and women's models from the `JAS 3d hoodie` folder. Checked on Windows 11 with Chrome through Playwright, against the local Worker in demo mode.

- `npm run check`: lint, typecheck, 5/5 Node tests (story math, assets, model materials, order matching), 8/8 application and D1 tests, catalog verification and build pass.
- `npm run browser`: 9/9 pass. They cover the hero, the four chapters forward and back, the lamp dimming, hover focus and release, every fit and color, all four views, drag, Details and Size guide, the order flow from the panel, the no-3D fallback stills, reduced motion, mobile tap and bottom sheet, keyboard customize, Back restoring place and choice, zero/one/four chapters, and the Worker contract.
- Viewports 360×800, 390×844, 768×1024, 844×390, 1280×800 and 1440×900 have no horizontal overflow.
- Both Cloudflare dry runs still report `ORDER_MODE` `demo`.
- Not measured: frame rate on real phones, Safari, and touch on physical devices. The women's model is a 4 MB download the first time a women's chapter or the Women fit is shown.

## Showroom finale (2026-12-21)

- Removed the CSS halo behind the hoodie; brightness at the top now comes from the 3D lamp and rim light only.
- Added a dim cool-white neon ring on the podium rim (tube, glow on the top and spill down the side), steady and independent of the lamp.
- After the last chapter the hoodie lifts, lays flat and goes into a cardboard box; the flaps close, JAS tape runs over the seam, and the camera zooms to the shipping label. The order form then rises over the label (demo mode, no POSTs).
- "Order this hoodie" in the panel now plays the packing and opens that form for the hoodie on screen. Direct `/order/...` links still work.
- Fixed: ordering from an early chapter without picking a colour used to switch to the last chapter's colour on the way down.
- Fixed: the scroll position is now saved while scrolling (throttled), so a reload during checkout returns to the label.
- Evidence: `evidence/pack-*.png`, `evidence/checkout.png`. Checked at 1440×900 and 375×812.

## Fold, halo and label form (2026-12-21, supersedes the halo and form notes above)

- Models rebuilt with the PSD logo as its own print layer. The site wordmark, the tape and the printed label use a vector trace of the same logo (0.6% pixel difference from the PSD export).
- Hero halo: a wide light behind the hoodie with a physical falloff, no edge and fine noise against banding, plus two back lights on the fabric edges. It fades out as the story starts.
- Finale: `src/showroom/fold.js` (from `JAS 3d hoodie/web/fold.js`) folds the garment on the podium. The folded hoodie goes into the box, the flaps close, the tape runs, and the camera goes to the label.
- The order form is pinned to the label's four corners while the camera closes in and lies flat in the same place at the end. It no longer scrolls in from below. Long steps scroll inside the label.
- "Order this hoodie" plays the packing in 7 seconds. Scrolling or touching takes over. Reduced motion and missing 3D go straight to the form.
- Phone keyboards and address bars no longer move the story.
- Fold cost measured in desktop Chrome: about 90 ms to prepare, 1.3 ms per frame. Not measured on a physical phone.
- Form steps checked at 1440×900, 1280×680, 768×1024, 390×844 and 844×390.

## Phone speed (2026-12-22)

Measured in desktop Chrome with a phone profile (390×844, processor slowed 4 times, 9 Mbps, 150 ms). Not measured on a physical phone.

| | Before | After |
| --- | --- | --- |
| Downloaded in total | 3258 KB | 1932 KB |
| 3D hoodie on screen | 3.8 s | 2.5 to 2.7 s |
| Longest freeze while starting | 1175 ms | 355 to 412 ms |
| Processor time per frame: hero / story / fold / box / form | 6 / 14 / 18.2 / 10.1 / 6.4 ms | 2 / 7.7 / 7.9 / 10.1 / 2.5 ms (slowest of two runs) |
| Longest freeze while scrolling / folding | 346 / 112 ms | 96 ms at most / none over 50 ms |

- Before and after pictures were compared pixel by pixel for both fits at desktop and phone size (hero, story, five fold steps, box, tape, form). At most 0.02% of pixels differ clearly, or 0.15% where the hint button lost its background blur on phones.
- The stylesheet drops the blur behind the hint button and panel on touch screens.
- The security policy now allows WebAssembly (`wasm-unsafe-eval`) for the model decoder. Scripts still load from this site only.

## Order form, size guide and languages (2026-12-22)

- Prices: USD 89 for the men's zip-up, USD 79 for the women's pullover. Destinations: 47 countries and regions, including China. Payment is a new step between Delivery and Review, and the methods follow the destination.
- Ten languages, checked at 1440×900 and 375×780 through the hero, story, panel, size guide, all form steps and the receipt. A script looked for cut-off text and pages wider than the screen, and the main screens were compared by eye. The translations have not been read by native speakers.
- Unit tests cover missing or untranslated texts, the language choice, the price of every item, postal codes typed with full-width or Arabic digits, and payment methods that don't suit the country. The browser tests cover the language change in the middle of the form and the new step.
- The size guide holds example measurements. They have to be replaced with measurements of the real garments.
- The first form step now chooses the hoodie, color and size; a switch in the form also changes the 3D scene. The language list is a menu in the site's style that works with keyboard, touch and right-to-left pages.
- The size finder estimates the chest from height and weight. Unit tests check typical bodies, both unit systems and that a heavier person never gets a smaller size. It has not been compared with people wearing the real garments.
- Orders by email: the site sends the order itself. Checked in ten languages on a phone and in two on a desktop against Cloudflare’s local mail simulator, twelve orders in all. Tests cover the letter, refused and incomplete orders, a failed send, the retry with the same reference and the limit of five tries a minute per visitor. On 2026-12-22 Cloudflare accepted one real test order from the production Worker; its arrival in the inbox is for the owner to confirm.
