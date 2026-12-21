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
