# Release guide

## Current boundary

The intended Cloudflare zone is **jasculture.online**. Choose the canonical hostname (apex `jasculture.online` or `www.jasculture.online`) and redirect the other one to it. Confirm control of the zone and inventory its existing records before any change. The domain stays out of source files: it is supplied only through the production `PUBLIC_ORIGIN` setting (for example `https://jasculture.online`) and a Custom Domain on the production Worker. There is no hostname binding in this project.

**Status, 2026-12-21:** the owner approved publishing the demo. `jas-storefront-production` serves it at the apex domain with `ORDER_MODE=demo`, no database, no cron job and `noindex`. The Worker redirects plain http to https, except on local addresses, and any `www.` hostname to the same address without it. No remote D1 database or outbound notification service was provisioned. The checked-in configuration sets demo mode everywhere, disables workers.dev and preview URLs, and has no automatic deploy job. To publish an approved update, build and pass the hostname on the command line:

```sh
npm run check
npx wrangler deploy --env production --domain jasculture.online --domain www.jasculture.online
```

The phone speed update of 2026-12-22 is live as Cloudflare version `5a60543b-0020-48b2-8da0-6092bd68c742`. The site before it is kept on the local branch `backup/before-phone-speed` and as version `0bf850f8-c868-44eb-9564-f08dc4f98ddf`. To go back to it:

```sh
npx wrangler rollback 0bf850f8-c868-44eb-9564-f08dc4f98ddf --env production
```

The owner must approve the production configuration and live order collection before those actions. Do not put credentials in a commit, browser variable, screenshot or issue.

## GitHub and protected preview

1. Review the `build/storefront` branch of `BestCaptain/jas-website` against `main` in a pull request. The repository is **public**: never commit `.dev.vars`, the filled owner-input file, a live catalog, customer data or credentials. Public pull requests from forks receive no secrets and only run the read-only checks. The Actions workflow runs checks on pull requests or manual dispatch. Its Cloudflare commands are dry runs. A merge does not enable sales.
2. From a clean checkout run the commands in [README](README.md). Check `dist` for application files only. Verify `GET /api/health` reports demo and an order POST is denied.
3. For an approved remote preview, use one deployment mechanism. Configure Workers Builds with the repository root, Node 24, `npm ci && npm run check` and the preview Worker name in `wrangler.jsonc`. The preview release command is `npx wrangler deploy --env preview`. Only use it after approval for that environment. Keep any preview route behind Cloudflare Access. Never attach production D1, production secrets, real email or a public hostname to the preview.
4. For persistence checks, prefer the disposable local fixture. Any future hosted staging environment needs a separate Access application, database identifier, test catalog and fake inbox. Do not reuse preview or production bindings.

## Owner sign-off

- Confirm the wordmarks, chest print, product names, descriptions, eight color samples, photos, real SKU inventory and size chart for each cut.
- Measure one real garment of every size and fit, and replace the example numbers in `chartCm`. They were written from a typical size chart, not measured. The size finder uses the same numbers, so have a few people of known height and weight try the real garments and adjust `shared/sizing.ts` if it suggests the wrong size.
- Have a native speaker read each translation, above all the policy and payment texts.
- Decide which payment methods JAS can really collect, open the merchant accounts for them, and list only those in `PAYMENTS`. The site saves the customer’s choice; staff send the payment instructions. Collecting payment on the site itself needs a payment provider and a separate change. Russian is offered as a language, but Russia is not a destination, because the listed payment services do not work there.
- Confirm price and currency (the demo shows USD 89 for men and USD 79 for women), destinations and postal rules, final shipping process, taxes, payment arrangement, refunds, exchanges and cancellations. This first release collects one request and takes no payment or stock reservation.
- Replace the draft policy text and draft label in `shared/copy.ts` and `src/main.tsx`. Approve the support email, controller contact, retention schedule, deletion process, staff roles and incident contact. Keep the filled owner-input file private.
- Choose a verified mail sender, alert recipient and provider. The included optional live adapter uses Resend. Replace it in `worker/services.ts` if a different provider is approved.
- Verify production D1 backups and restore in an isolated environment. Agree on an interval to review failed alerts and pending orders. Test on physical mobile devices and desktop browsers before sign-off.

## Production preparation after authorization

Create a dedicated production D1 database. Uncomment `d1_databases` and `triggers` in the `production` environment of `wrangler.jsonc`: the demo runs without them. Put the database identifier in the production environment in place of `REPLACE_AFTER_APPROVAL`. Never substitute a real ID into the local binding. Review the SQL and take a backup before remote migrations. Run the following only after authorization and review the pending list before applying it.

```sh
npx wrangler d1 migrations list DB --env production --remote
npx wrangler d1 migrations apply DB --env production --remote
npx wrangler deploy --env production --dry-run
```

Keep nonsecret configuration in the specific environment. Use the Cloudflare secret store for confidential values. The blank names are in `.dev.vars.example`. Keep .dev.vars local and in demo mode. Never use a VITE_ prefix for server settings.

| Setting | Purpose |
| --- | --- |
| `ORDER_MODE`, `LAUNCH_APPROVED` | Demo is the default. The live path requires the exact values `live` and `yes`, a database, an approved catalog and complete settings. |
| `PUBLIC_ORIGIN` | Exact canonical HTTPS origin with no path or trailing slash. Used for protected links and origin checks. |
| `ACCESS_ISSUER`, `ACCESS_AUD`, `STAFF_EMAILS` | Cloudflare Access team HTTPS issuer, application audience, and comma-separated approved staff emails. |
| `MAIL_TOKEN`, `MAIL_FROM`, `ALERT_TO` | Secret Resend token, verified sender address and restricted staff inbox. |
| `SUPPORT_EMAIL` | Owner-approved public support address, and the sender of orders by email. Every visitor can see it. |
| `ORDER_INBOX` | Orders by email only. The owner’s private inbox, which must be a verified Email Routing destination. Set it as a secret (`npx wrangler secret put ORDER_INBOX --env production`), never in a file. Without it, the site shows the plain demo. |
| `DESTINATIONS` | Approved comma-separated uppercase country codes. The demo offers all of `shared/validation.ts`, including CN. List only countries JAS ships to, and verify the rules for each. |
| `PAYMENTS` | Approved comma-separated method ids from `shared/payments.ts`, for example `card,paypal,alipay,wechat`. Every destination needs at least one. |
| `LIVE_CATALOG` | Separate compact JSON in the catalog shape. Strip supplier and cost information. Set demo flags false, approve each product, color and size, provide actual non-demo SKUs, positive minor-unit prices and all required measurements. Bump revision on every change. |

Use an Access application covering both `/staff` and `/api/staff` including subpaths, with the same audience and an explicit allowlist. Require MFA through the identity provider. The Worker verifies the signed assertion, issuer, expiry, audience, staff allowlist and exact origin before granting access. Test anonymous requests, signed authorized requests and denied accounts. Restrict alternate hostnames, disable caching on HTML and APIs, and ensure production logs never collect form bodies, email, addresses or phone numbers. The production cron runs once per minute and does nothing in demo.

Validate the approved catalog as a private build input to `npm run build` along with the destination and support settings. Confirm asset paths in the build. Cloudflare limits apply to binding sizes. For a larger collection, move the server catalog to a versioned private store. Never embed it in a public browser bundle.

## Attaching jasculture.online (after approval only)

1. In the Cloudflare dashboard confirm `jasculture.online` is an active zone on the owner's account. Export the DNS records first. Keep any MX, TXT (SPF, DKIM, DMARC, verification) and unrelated records untouched.
2. Remove or rename any existing `A`, `AAAA` or `CNAME` record on the chosen hostname only after the owner agrees, because a Custom Domain cannot share a hostname with an existing record.
3. Attach the hostname to `jas-storefront-production` in **Workers & Pages → jas-storefront-production → Settings → Domains & Routes → Add → Custom domain**. A dashboard binding keeps the domain out of the public repository. If the owner prefers configuration in code, add `"routes": [{ "pattern": "jasculture.online", "custom_domain": true }]` to the `production` environment in `wrangler.jsonc` in the approved release commit.
4. Set `PUBLIC_ORIGIN` for production to the exact canonical origin, for example `https://jasculture.online`, with no path or trailing slash. The Worker already sends `www` to the apex, so no Redirect Rule is needed.
5. Add a Cloudflare Access application for `jasculture.online/staff*` and `jasculture.online/api/staff*` before any live order setting is entered.
6. Verify `https://jasculture.online/api/health` reports `demo`, a `POST /api/order-requests` is refused, `/staff` returns 401 without Access, deep links such as `/shop` and `/order/mens-hoodie?color=black` load, and the pages still send `noindex` until the policies are approved.

## Cutover and rollback

1. Save existing DNS records, proxy settings, redirects, Worker versions and origin configuration. Resolve hostname conflicts deliberately. Preserve MX, TXT, mail routing and unrelated hosts. Deploy only the approved revision with `npx wrangler deploy --env production` after explicit authorization. Begin with demo mode. Protect staging access and then associate the approved hostname through Custom Domains. Verify HTTPS, canonical redirects, all deep links, asset delivery, no-store headers and access controls.
2. After policy approval, remove the three indexing blocks in `public/robots.txt`, `index.html` and Worker responses **only** for the approved public customer pages. Keep staff, API and test pages private and excluded. Do not turn on orders as part of the domain change.
3. With explicit approval for a controlled smoke test, verify the complete live path with synthetic data on the restricted origin. Confirm one row, one job, the correct staff alert, an authenticated read, history and retry behavior. Obtain launch approval before allowing customer traffic. Monitor 429/5xx rates, failed or stale jobs and uncontacted requests.
4. To stop intake, return `ORDER_MODE` to `demo` and verify new requests are rejected. Keep staff settings and the database intact for existing requests. Cron delivery is paused in demo, so check pending jobs manually. Roll back the Worker to the saved version. Restore DNS only if it changed and the owner authorizes recovery. Do not undo migrations or delete orders to roll back code.
5. For approved deletions, a designated administrator verifies identity, resolves open obligations and removes the specific record by internal ID with a prepared statement under the agreed policy. Cascades cover jobs and history. Honor backup retention and record only a non-personal deletion audit. Restrict database and backup access separately from dashboard access.

## Operations

`GET /api/catalog` and `GET /api/health` are public. `POST /api/order-requests` accepts a strict JSON payload with a random Idempotency-Key. Same-key identical retries return the original reference, including after a catalog revision. A reused key with different data returns 409. The Worker enforces an origin check, a 12 KiB limit and 20 attempts per minute per hashed client bucket. Configure edge abuse controls for the approved traffic profile.

Staff list and filter via `GET /api/staff/requests?status=received&page=0` with optional UTC date (YYYY-MM-DD). View a request at `/staff/<id>`. Contact the customer, record the agreed delivery amount before confirming and mark fulfilled only after shipment. Received, contacted and confirmed requests may be cancelled. The PATCH endpoint requires the current version, next status and shipping amount in minor units. An atomic update records the staff subject and status history.

Notifications carry a reference, item, size and protected link. A lease prevents concurrent processing. Retries occur after 1, 5, 30 and 120 minutes. The queue displays failed alerts. Check delivery with the provider using the reference before requeuing an exhausted job. Resolve the cause, then have an authorized operator reset only that failed job to pending, reset attempts to zero and set its next attempt to the current timestamp. Never create another customer order to resend a notification.
