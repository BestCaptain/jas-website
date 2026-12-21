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
