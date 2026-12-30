# StockSense AI

**AI-Driven Stock Market Analytics and Alerting System using Sentiment Analysis.**

[Krishna-Sahu0-0/StockSense-AI](https://github.com/Krishna-Sahu0-0/StockSense-AI) is a Next.js application for following companies, reading sourced news and managing threshold alerts. It uses React, TypeScript, Tailwind CSS 4, Radix, Better Auth, MongoDB and Inngest. The repository pins Node 24.24.0 and npm 11.21.3.

## Features and limits

| Area | Available | Dependencies and limits |
| --- | --- | --- |
| Dashboard | Industry, price movement and capitalization filters, attributed editorial updates, TradingView charts | A selected catalog of up to 12 US symbols. Provider coverage, quotes and embedded charts may be delayed or unavailable. |
| Company page | Recent news, source excerpts, sentiment, ratios, SEC filings, analyst counts and expected earnings | Optional Finnhub endpoints start disabled. Unavailable values stay distinct from zero. |
| Accounts | Email/password signup, session persistence, saved preferences and per-user watchlists | Requires a transaction-capable MongoDB replica set and working indexes. |
| Alerts | Price or percent versus previous close, cooldowns, pause/resume, history | Scheduled sampling can miss crossings. Volume alerts and automatic exchange-calendar updates are unavailable. |
| Email | Welcome, daily digest, alert and earnings workflows with category opt-outs | Requires synchronized jobs. Optional email categories default off. Provider acceptance leaves inbox delivery unconfirmed. |
| Administration | Catalog, plain-text news, aggregate activity and delivery counts, transactional audit | Server allowlist defaults to empty. |

Sentiment is a classification of source text. The bundled synthetic evaluation checks the metric calculations. Live model accuracy, live mail delivery and account-specific provider entitlements remain unverified.

## Architecture

- Next.js App Router serves the protected dashboard, watchlist, stocks, notifications and administration routes. Better Auth resolves the session on the server. Interactive actions derive the owner from that session. Registration stores the profile and pending welcome together.
- Server-only Finnhub requests use a fixed host, bounded retries and per-process quotas. Gemini receives bounded text and opaque references. Validated results feed stock details and the digest. TradingView embeds load separately in the browser.
- MongoDB stores accounts, watchlists, alert state, editorial content and delivery records. Inngest calls `/api/inngest` to run welcome reconciliation, the digest and enabled schedules. Workers recheck eligibility and use durable keys. Brevo and Resend use HTTPS. Development and release checks can use process-local mail capture.
- The signed public unsubscribe link opens a confirmation page. A same-origin POST changes only the selected category.

## Reproduce the release checks

Start from a clean checkout with no local environment files. Use a disposable checkout for these checks before setting up interactive development. Install Git, the pinned toolchain and MongoDB Community 8 with `mongod` on PATH. Each integration suite launches an isolated single-node replica set.

```sh
git clone --branch main https://github.com/Krishna-Sahu0-0/StockSense-AI.git
cd StockSense-AI
npm ci --include=dev
npm run verify
npm run test:alerts
npx --no-install playwright install chromium
npm install --prefix ../stocksense-tools --no-save --ignore-scripts=false inngest-cli@1.58.0
export INNGEST_CLI="$(cd ../stocksense-tools && pwd)/node_modules/inngest-cli/bin/inngest"
npm run test:release
npm run eval:sentiment
npm ls --omit=dev --all inngest zod
npm audit
npm audit --omit=dev
```

If the CLI installer stalls, use the matching platform archive from [Inngest CLI 1.58.0](https://github.com/inngest/inngest/releases/tag/v1.58.0), verify its published SHA-256 digest and point `INNGEST_CLI` at the extracted executable. On Windows set `$env:INNGEST_CLI` to the absolute path of the downloaded `bin\inngest.exe`. Set `RELEASE_CHROME` to a local Chromium-compatible executable to use an installed browser instead of the Playwright download. On Linux use `npx --no-install playwright install --with-deps chromium` if browser libraries are missing.

`verify` runs type checking, zero-warning lint, offline fixtures and a production build. CI preloads `scripts/loopback-only.mjs` for that command and supplies dummy variables. Installation downloads the pinned dependencies, browser, MongoDB and Inngest CLI. The application build requires no Atlas connection.

`test:alerts` covers database concurrency, delivery recovery, earnings, access denial and administration. `test:release` uses the built application, two Playwright browser contexts, synthetic accounts, a local Inngest Dev Server and controlled Finnhub/Gemini responses. It blocks external browser traffic, guards Node connections, replaces application configuration and rejects local environment files. It verifies signup and reload, search, ownership, alert creation and crossing, sentiment, admin denial, provider outages, captured messages and unsubscribe confirmation. It submits worker events directly to local Inngest to avoid waiting for a trading day or cron tick. Keep the test ports on loopback.

## Interactive development

1. Copy [.env.example](.env.example) to an ignored `.env.local` in a development checkout. Supply a local replica-set URI with a database name, a random auth secret and `BETTER_AUTH_URL=http://localhost:3000`.
2. Run `npm run dev` and open [localhost:3000](http://localhost:3000). Start with capture mode and optional schedules disabled.
3. To run workflows locally, set `INNGEST_DEV=1` and `INNGEST_BASE_URL=http://127.0.0.1:8288` in the development environment. Run `inngest dev --no-discovery -u http://localhost:3000/api/inngest` with the installed CLI on PATH. See [Inngest local development](https://www.inngest.com/docs/local-development). Local workflows can process pending database jobs. Use a dedicated development database.

## Server configuration

Keep deployment secrets in the host's secret store. Use independent credentials for each environment. Never expose keys through public Next.js variables.

| Setting | Purpose |
| --- | --- |
| `MONGODB_URI`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` | Database with transaction support, independent random secret and exact application origin |
| `FINNHUB_API_KEY`, `FINNHUB_FILINGS`, `FINNHUB_ANALYSTS`, `FINNHUB_EARNINGS` | Market access and optional feature gates. Confirm coverage, free-tier allowance and usage rights before enabling a feed. |
| `GEMINI_API_KEY`, `GEMINI_SENTIMENT_MODEL`, `WELCOME_AI_TIMEOUT_MS` | Optional AI access, model and welcome deadline |
| `MAIL_TRANSPORT`, `MAIL_FROM`, `BREVO_API_KEY` or `RESEND_API_KEY` | Local capture or production HTTPS with a verified sender. Brevo requires `BREVO_DELIVERY_ENABLED=true`. Set `DAILY_DIGEST_ENABLED=false` to pause bulk mail. `NODEMAILER_EMAIL` and `NODEMAILER_PASSWORD` are for optional local Gmail only. |
| `MAIL_APP_URL`, `MAIL_UNSUBSCRIBE_SECRET` | HTTPS origin for message links and an independent random secret of at least 32 characters. Required for rendering signed preferences. |
| `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` | Matching environment's event and signing keys |
| `ALERT_SCHEDULE_ENABLED`, `ALERT_POLL_MINUTES`, `ALERT_SESSION_WINDOWS` | Explicit enablement, cadence and manually verified exchange sessions |
| `EARNINGS_REMINDERS_ENABLED` | Enable only with calendar access and configured mail |
| `STOCKSENSE_ADMIN_IDS` | Exact trusted Better Auth IDs, comma separated |

### Diagnose configuration before rollout

Run `npm run check:config` in a shell with the intended server variables already exported. Use `npm run check:config -- --production` to check a deployment configuration locally. Production mode also applies under `NODE_ENV=production` or `RENDER=true`. The command checks the process environment only. It does not load Next.js environment files, contact providers, start jobs or print values. Keep credentials out of command arguments.

Each finding lists the feature, missing names and corrective action. Blank required values count as missing. An empty array means no findings. Exit code 1 indicates missing core database, authentication or market settings, a legacy public key, invalid checked settings or incomplete enabled features. Production requires Brevo or Resend, signed mail links and Inngest keys for the standard workflows. Local capture can omit mail links for web-only work. Disabled optional feeds, schedules, AI and administration are advisory. Presence cannot establish credential validity, sender verification, database access, feed entitlements or job synchronization. CI and builds need no production secrets. `npm test` exercises the checker with synthetic inputs.

**Render recovery.** Search, quotes, profiles and news use only `FINNHUB_API_KEY`. A service with only `NEXT_PUBLIC_FINNHUB_API_KEY` skips requests even when browser charts work. For an approved repair, record the last good revision and configuration, rotate the potentially exposed key, set the replacement as a private server variable and remove the public name. Rebuild to replace client assets. Verify search and dashboard data in staging before rollout. Leave optional feeds disabled until access is confirmed. If checks regress, restore the known-good revision and compatible private settings using the rollback procedure below. Never restore the public variable or a revoked key.

### Finnhub diagnostics

The dashboard and the open search dialog share the US symbol directory. Opening an empty search after the dashboard needs no extra profile requests. During directory outages, the empty search shows three known companies with an outage notice. Typed search still uses its own endpoint. The session owner and saved flags are read separately on each search.

Each Node runtime shares pending requests and the provider cache across routes. Up to 60 attempts can wait, with the last four places reserved for quotes and typed searches. Those requests take priority over queued bulk work. Each attempt waits at most 4.5 seconds within the original eight-second request deadline. A short burst can wait for the next rolling window. Longer waits and provider backoff return local throttling. Separate processes do not coordinate their budgets. Alert polling checks the quote timestamp and polling slot again after waiting.

The server-only `finnhubResults` client distinguishes unavailable configuration, invalid symbols, disabled feeds, local limits, HTTP failures, timeouts, network errors, provider error envelopes, malformed data and empty results. Existing `finnhub` callers still receive raw data or `undefined`. Only validated, nonempty responses enter the data cache. The bulk directory also has a short failure cooldown. Server warnings group repeated failures for one minute per process, with one shared warning for a missing key. A provider 429 can cause subsequent local throttling.

For an explicitly authorized staging check, inject a separate `FINNHUB_STAGING_API_KEY` into the shell and run `npm run probe:finnhub -- --staging`. This CLI makes up to three requests for NVDA search, AAPL profile and AAPL quote. It stops on 401 or 429 and prints only check names and statuses. It never loads environment files or falls back to the application key. A passing shape check does not establish quote freshness or access to optional feeds. Use `npm test` for offline coverage.

## Repair series release matrix

These are the local evidence requirements for the repair candidate. Record the
exact SHA and Verify run with each decision. A pass here uses synthetic inputs,
a disposable replica set and intercepted requests. Staging starts **untested**.

| Step | Local result | Evidence to reproduce |
| --- | --- | --- |
| 01 Configuration and CI | Pass | `verify` exercises missing, blank and legacy settings with redaction. Check the push run for the final SHA. |
| 02 Finnhub errors | Pass | Transport mocks plus authenticated dashboard requests with a legacy-only key and a rejected token. |
| 03 Quota and cache | Pass | Fake-clock priority, sharing, expiry, backoff and recovery. Browser fixture returns 429 before recovery. |
| 04 Search | Pass | Mobile menu, keyboard, NVDIA empty, NVIDIA fallback, rapid replacement, retry, JPM selection and ended session. |
| 05 Dashboard | Pass | Eight default rows, flat move, UTC stale label, filters and two custom rows with one denied quote. |
| 06 Watchlist writes | Pass | Replica-set checks cover concurrent adds, ownership, evidence, outages and disconnects. |
| 07 Watchlist and alerts | Pass | Reloaded membership and rule state, retry, pause on removal and owner isolation at 390 and 1440 pixels. |
| 08 Preferences | Pass | Focus and dismissal, direct link, save failure, eight combinations checked against MongoDB and reloads. |
| 09 Top Stories | Pass | Exact original href and intercepted new tab, rejected broken paths and duplicate filtering. |
| 10 Grouped quotes | Pass | Formatted positive prices, negative and flat moves, missing fields, mobile scrolling and request counts. |
| 11 Stock widgets | Pass | Mocked blocked, delayed and opaque frames with retries and AAPL/JPM/NVDA navigation. |
| 12 Insights | Pass | Disabled and denied feeds, missing values, fallback news and synthetic sentiment metrics. |
| 13 Scheduled alerts | Pass | Calendar boundaries, duplicate reservations, recovery and one captured crossing. Local worker events are injected. |
| 14 Mail and Inngest | Pass | Local sync, four captured message types, ledger checks, replay fixtures and signed opt-out confirmation. |
| 15 Authenticated release | Pass | Signup, real server-session expiry, sign-in, logout, admin grant and revocation, catalog and audited editorial changes across accounts. |

The release suite waits for separate minute windows so simulated outages do
not consume the quota needed by later scenarios. Run `npm audit` separately
and inspect the dependency chain before approving a release. A green Verify
run alone does not establish dependency safety or production readiness.

### Main release regression checks

Run the full suite in a fresh checkout. The release process starts its own
loopback replica set, checks the server PID and creates a conflicting fixture
index before the first alert write. It removes only that fixture index, checks
recovery and rejects a pause inside a removal transaction. The membership and
rule must both survive the rollback. Never reproduce these injections on a
shared database.

The browser checks cover two accounts, lost responses, JPM at +3% with a
60-minute cooldown, all eight opt-in combinations, revocation and logout.
The provider fixtures distinguish a failed directory from failed profiles,
unrelated AI evidence from valid scores, and rejected news items from a lost
company feed. Modal bounds and delayed frame dimensions are measured at
390, 768 and 1440 pixels. Only the external checklist can establish whether
real panel contents, mail delivery and provider access work.

### External staging checklist

Use only a separately authorized staging environment. Record pass, fail or
untested for each item, together with UTC time, revision and redacted evidence.

- [ ] Check the private Finnhub key with the staging probe, compare a timestamped
  quote and company profile with the provider, check optional feed permissions,
  and open a real article. Verify the configured Gemini model separately.
- [ ] Complete the [manual TradingView check](#manual-tradingview-check).
  Inspect the actual contents on phone and desktop, including provider errors.
- [ ] Confirm the intended Inngest environment and successful sync of
  `signalist`. Compare the registered functions and schedules to the flags,
  check verified exchange coverage and observe an authorized scheduled run.
- [ ] Verify the selected provider, sender and sending permissions, HTTPS
  origin and unsubscribe secret. With separate approval use controlled recipients
  and record provider acceptance, inbox receipt and category suppression separately.

## Staging and release runbook

1. Record the candidate SHA, the previous known-good SHA, its configuration and synchronized functions. Require a passing Verify workflow and review dependency findings. Check the rotation checklist below and confirm the data and source permissions needed for the intended use.
2. Use a separate staging database, identity secrets, Inngest environment and controlled recipients. Check indexes against an isolated copy with read-only credentials as described below. Test restoration of the staging backup. Leave optional schedules off. The automated capture suite runs locally. A production-mode web service requires a configured mail provider, so keep jobs disconnected until authorized to test delivery.
3. For an approved [Render Node web service](https://render.com/docs/deploy-nextjs-app), select the reviewed revision, repository root and Free instance. Check that `NODE_VERSION` agrees with `.node-version`. Build with `npm ci --include=dev && npm run build`. Start with `npm run start -- -H 0.0.0.0 -p "$PORT"`. Set both auth and mail origins to the assigned HTTPS origin. Keep local Inngest overrides unset. [Render Free](https://render.com/docs/free) can sleep after 15 minutes of inactivity. Cold starts can delay callbacks. Local files are ephemeral, and outbound SMTP is restricted.
4. Check sign-in, sign-out, owner isolation, empty states, mobile navigation, optional feed denial and admin denial with test accounts. Verify that logs contain only safe errors. For approved mail testing, confirm the sender, controlled audience, quotas and unsubscribe origin before syncing. Syncing registers scheduled work including the daily digest and welcome reconciliation.
5. In the intended [Inngest environment](https://www.inngest.com/docs/platform-and-operations/apps-and-syncs), open Apps and sync the service's HTTPS `/api/inngest` URL. Preserve app ID `signalist`, `app/user.created` and `app/send.daily.news`. Verify the welcome, reconciliation and digest functions. Enable alerts or earnings separately after prerequisites pass, resync and compare the function list. Review failed, unknown and accepted receipts and confirm deduplication on retry.
6. Record staging results, unresolved dependencies and approval before any production rollout. These instructions do not trigger a deployment.

### Render rollout

After separate approval, promote only the reviewed SHA with matching server configuration. Keep optional schedules off until the corresponding staging checks pass. Compare the running revision and public origin with the approved values, check startup logs for safe diagnostics and repeat the authorized smoke checks. Pause rollout on sign-in or ownership failures, unexpected dispatches or missing data across the catalog.

### Rollback

For a code rollback on main, identify the first bad SHA from Verify and Render.
Review `git show <affected-sha>` and dependent changes. On a clean, current
checkout prepare `git revert --no-commit <affected-sha>`, inspect the staged
diff and rerun all release checks before approving a separate revert commit
and ordinary push. Stop for conflicts or incompatible database changes. Never
reset or force-push shared history. Confirm the new SHA in Verify and Render.

Pause affected Inngest functions and prevent new dispatches. Record in-flight keys and uncertain provider outcomes. Disable optional schedules, restore the compatible configuration and use [Render rollback](https://render.com/docs/rollbacks) or redeploy the recorded good SHA. Re-sync the same app ID and check the registered functions. Keep account data, indexes, audit entries and delivery keys intact. Review database compatibility separately before any restoration. Smoke-test the restored routes and reconcile provider receipts before resuming schedules. Never blindly replay an accepted or uncertain delivery.

## Source credit and licensing

Based on the [JavaScript Mastery tutorial](https://www.youtube.com/watch?v=gu4pafNCXng) and [Signalist stock tracker](https://github.com/adrianhajdin/signalist_stock-tracker-app). The upstream [tree at 9701387](https://github.com/adrianhajdin/signalist_stock-tracker-app/tree/9701387182f352bdf42a4004b010735fc026abf6) contained no license, copying or notice file, and its package manifest specified no license. GitHub reported no detected license. This checkout also has no project license file. Credit alone does not establish permission to redistribute the upstream code or assets. Obtain clarification from the rights holders before redistribution. Preserve upstream notices and check third-party licenses and data rights separately.

## Operational reference

**Dependency review, 17 December 2026**

- Next and eslint-config-next share 15.5.31. React and React DOM share 19.1.10. Plan a Next upgrade before [15.x maintenance ends on January 31, 2027](https://nextjs.org/support-policy). Review ESLint 9 support during that migration.
- [Mongoose 9](https://mongoosejs.com/docs/migrating_to_9.html) and Better Auth now share MongoDB driver 7.9.1. The watchlist reads the model registry from the default Mongoose export for Node ESM compatibility. Check server compatibility with [driver 7](https://www.mongodb.com/docs/drivers/node/current/reference/upgrade/) before rollout. Better Auth may create indexes on first initialization. Have the database owner check for conflicting indexes or duplicate values and confirm index permissions before rollout. Nodemailer 10 retains the Gmail transport and sendMail calls used here.
- The Next override replaces its older PostCSS pin. The gcp-metadata override moves gaxios to 7.1.4 to drop the affected rimraf/glob chain. Revisit both when upstream pins change.
- On 2026-12-27 both full and runtime-only audits exited 1 with two high findings from [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5). The path is `inngest@3.54.2 → zod@3.25.76`. npm reports the vulnerable package and its parent. Better Auth uses a separate Zod 4.6.7. The advisory affects versions below 4.6.6. The SDK's direct dependency is `^3.25.0` even though its peer range also lists v4. No patched v3 was available. Avoid forcing Zod 4 or downgrading Inngest to 0.3.0. Recheck both audits when a compatible SDK ships and rerun local sync, concurrency and delivery tests before rollout. Oversized constrained collections can exhaust memory. Keep concurrency settings application-controlled and bound incoming payload sizes. Dependency risk remains open.

### Mail delivery

[Render Free blocks common SMTP ports](https://render.com/docs/free). Choose one HTTPS provider.
Set `DAILY_DIGEST_ENABLED=false` during setup to block both manual and scheduled bulk digests.
Leaving that flag unset preserves the existing daily workflow.

**Brevo** works with an individually verified sender.

1. Add a sender in Brevo, confirm its verification email and check that transactional sending is activated. Free mailbox domains such as Gmail may be rewritten by Brevo.
2. Set `MAIL_TRANSPORT=brevo`, the bare sender address in `MAIL_FROM` and an API key in `BREVO_API_KEY`. Never use an SMTP password here.
3. Keep `BREVO_DELIVERY_ENABLED=false` until the link settings below are complete and pending welcomes have been reviewed. While paused, welcome jobs retain their existing state. Enabling delivery can release that backlog on the next reconciliation.
4. For an isolated check while paused, set `BREVO_TEST_ID` to a new 32-character lowercase hex identifier. Sign in using the configured sender address, open Notification preferences and request one test. Only the configured sender can receive this fixed message. The MongoDB mailChecks collection reserves the identifier before sending. Concurrent clicks, restarts and lost responses cannot reuse it. After the request, reopen preferences as the sender. The button stays hidden. Review the mail.backlog count in Render, which includes pending accounts without due dates, leases and historical queued rows. A null count means unknown and 100 means at least 100. While paused with the test identifier configured, welcome.reconcile logs a blocked scheduled run when Inngest calls it. Check Brevo transactional logs and the mailbox before clearing the identifier. No workflow or opt-in changes occur.
5. Test with an isolated account before turning on production delivery. Use `BREVO_DELIVERY_ENABLED=true` to activate [transactional email](https://developers.brevo.com/reference/send-transac-email). A successful API response records a hash of the message ID. Only an explicit HTTP 429 qualifies for an automatic retry. A lost response or an interrupted send requires review in the provider logs.

**Resend** requires a [verified sending domain](https://resend.com/docs/dashboard/domains/introduction).
Publish the provider DNS records and confirm verification. Set `MAIL_TRANSPORT=resend`, a sending-only key scoped to that domain in `RESEND_API_KEY` and one address on the verified domain in `MAIL_FROM`.

**Local development** defaults to capture. Leave SMTP credentials unset in production.
For intentional local Gmail sends use `MAIL_TRANSPORT=gmail`, `NODEMAILER_EMAIL` and a Gmail app password in `NODEMAILER_PASSWORD`.

Run `npm run check:config -- --production` against the proposed server environment.
The check is offline. It validates sender syntax, key presence, the HTTPS origin
against `BETTER_AUTH_URL` and the unsubscribe secret against configured credentials.
It cannot confirm domain ownership, entropy or provider authorization.

In Render, configure the web service's server environment only after approval.
Use the same deployed HTTPS origin for `BETTER_AUTH_URL` and `MAIL_APP_URL`.
Generate an independent random `MAIL_UNSUBSCRIBE_SECRET` of at least 32 characters.
Configure the selected provider settings above and both Inngest keys below. Never
paste values into logs or tickets. Review pending welcomes and scheduled work
before activating delivery, since a sync can make existing jobs eligible.

For a live smoke test, first obtain explicit permission for **one** recipient.
Use isolated staging with a verified sender, no other queued users and schedules
disabled. Trigger a single welcome via signup. Compare its job outcome with
the provider log for that recipient and timestamp and confirm receipt with that recipient.
Never trigger the bulk digest as a test. Investigate unknown outcomes before retrying.

Use the production environment's `INNGEST_EVENT_KEY` for submitting events and
`INNGEST_SIGNING_KEY` for authenticating incoming calls. Remove local overrides
and test flags. After an approved deployment, follow the [Inngest sync guide](https://www.inngest.com/docs/platform-and-operations/apps-and-syncs)
to sync the production HTTPS `/api/inngest` URL. Confirm a successful sync of
`signalist` with `sign-up-email`, `reconcile-pending-welcomes` and
`daily-news-summary`. Expect `watchlist-earnings` and `deliver-earnings` only
with both `EARNINGS_REMINDERS_ENABLED=true` and `FINNHUB_EARNINGS=true`.
Check feed access and consent separately before enabling reminders.

Local development defaults to `capture`. Tests and CI force capture even with live transport settings.
The in-memory capture holds up to 100 previews per process and disappears on restart.
Run `npm test` for offline fixtures including a mocked lost acknowledgement.

Inspect each Inngest delivery step. Welcome, alert and earnings workers report
individual outcomes. The digest reports the initially opted-in audience as
`eligible`, recipients with no transport call as `skipped`, recipients with a
call as `attempted` and total calls including retries as `attempts`. Calls include
local capture. Local validation failures count as skipped and failed with zero
attempts. `rejected` counts permanent provider rejections, a subset of `failed`.
`accepted` counts provider acceptances recorded in this run. Captured, unknown and prior
outcomes are separate. A skipped retry after consent changes can still have
one earlier attempt. Queueing an event does not count as sending mail. A Resend acceptance ID means confirmation
is pending. Gmail records a hash of the SMTP Message-ID for correlation. Neither confirms
inbox placement. No delivery webhook is configured. Daily results count each outcome separately.
A retryable HTTPS digest gets one further attempt after one minute, only with
the same message fingerprint and within 23 hours of the claim. Older retry rows
without this evidence remain unknown. Gmail digest retries are disabled.
Permanent errors require correction.
Timeouts and lost receipts are unknown outcomes. Check provider history before any manual replay.
No transport fallback occurs.

[Resend idempotency keys](https://resend.com/docs/dashboard/emails/idempotency-keys) last 24 hours.
Welcome keys identify the account and daily keys identify the account and India calendar date.
Replay only identical payloads within that window. A changed payload can conflict and a late
replay can duplicate a message.

### Daily digest

The daily-news-summary function keeps app/send.daily.news and the noon UTC schedule
(17:30 in India). Each run freezes its Asia/Kolkata edition and processes groups of
three recipients. MongoDB uses the built-in unique _id in digestDeliveries for a
hashed account and edition key. The application needs read and write access to this
collection. Retain these records to prevent duplicate sends.

A failed or invalid AI response uses the original headlines and source excerpts.
General market coverage is labeled separately. Only an explicit transient response
gets a second attempt. A sending record without a receipt is treated as unknown on
replay. Check provider history before intervening. Counts distinguish new acceptances
from previously accepted deliveries. Neither indicates confirmed inbox placement.

### Notification content and opt-out links

Set `MAIL_APP_URL` to the application's public HTTPS origin, without a path, credentials,
query or fragment. Set `MAIL_UNSUBSCRIBE_SECRET` to a dedicated high-entropy secret
generated from at least 32 random bytes. Keep it server-side and stable across instances.
Changing the origin or secret invalidates existing links. Keep the public
`/unsubscribe` route accessible without signing in and redact query strings in access logs.

Digest links authorize disabling one optional category for 30 days. Opening the link
only displays a confirmation page. A same-origin form POST applies the change.
Repeated confirmations leave that category off. Anyone with a forwarded link can
disable that category until expiry. Sign in at `/notifications` to opt back in or
manage other choices. Account and security mail remains separate.

The model receives bounded source text and opaque references. The application
checks the JSON against the supplied articles and renders both formats from the
same content. Invalid summaries fall back to source text. An empty set of valid
articles produces no digest. Consent and the recipient address are checked again
immediately before each attempt. Mail already submitted cannot be recalled.

**External rotation checklist for owners**

- [ ] Restrict access to historical logs and artifacts. Review access, retention and copies. Get the logging fix live before supplying replacements.
- [ ] Inventory all consumers of the shared Atlas account with the E-Procurement owner. Create separate least-privilege database users scoped to each application's database.
- [ ] Update each application's secret store separately. Verify both applications with their owners before revoking the shared credential. Confirm the old login fails.
- [ ] Rotate the exposed Finnhub key, update the server secret, rebuild to remove old public values, retire cached bundles and verify the old key is revoked.
- [ ] Review other exposed secrets with their owners, rotate affected credentials and record completion without recording values.

**Profiles and email preferences**

Signup stores country, investment goals, risk tolerance and industry on the Better Auth user document. Daily news, earnings reminders and alerts are separate opt-ins. Missing choices are off. Use the account menu to edit notification preferences and view recent alert crossings. Alert and earnings emails require their corresponding schedules.

Use a transaction-capable MongoDB deployment (Atlas or a local replica set). Better Auth uses the existing client to commit the user, profile, pending welcome and credential together. If signup is interrupted after commit, sign in with the same credentials. Repeating signup cannot replace an existing profile.

The existing Inngest app publishes only the account ID in each app/user.created event.
Every ten minutes reconciliation recovers up to 20 overdue jobs and queues up to 20 pending
accounts. It preserves the original event ID. Keep the signed route synced. Email-only
events are skipped because the original account cannot be identified. Historical queued
rows without a retry deadline are excluded from bulk recovery.

Welcome personalization makes one optional Gemini request with a default 1500 ms deadline.
Set WELCOME_AI_TIMEOUT_MS between 100 and 5000 to override it. Missing credentials,
invalid content and provider failures use the built-in introduction. Daily summaries
keep their existing AI workflow.

The user record holds a welcome key, five-minute worker lease, generation and delivery
durations in milliseconds, and a sanitized receipt. Queued records await processing.
Accepted means provider acceptance with inbox confirmation pending. Retryable outcomes
get at most three delivery attempts including the first. Expired leases reuse the saved
introduction and provider key only for unchanged requests within 23 hours.
Review unknown, permanent or exhausted outcomes against provider history before taking
action. SMTP crash recovery stops for manual review. Do not reset jobs blindly.

**Finnhub data conventions**

- The [Finnhub API](https://finnhub.io/docs/api) quote example uses Unix seconds. The watchlist shows the provider's UTC quote time below each price. A quote older than 15 minutes is stale, including outside market hours. The watchlist updates that warning without fetching new prices. Missing, invalid or future timestamps and nonpositive prices make the quote unavailable. Missing change is distinct from 0.00%.
- The [provider schema](https://finnhub.io/static/swagger.json) distinguishes stock symbol price currency from Profile 2 filing currency. The US symbol directory supplies price currency. Conflicting evidence stays unknown. Missing currency can use the limited listing rules below. Only positive trailing P/E from an available peTTM field is displayed. Basic Financials uses metric=all.
- The [Profile 2 example](https://finnhub.io/docs/api/company-profile2) for AAPL gives marketCapitalization 1415993 and shareOutstanding about 4375.48. [Apple's quarterly filing](https://www.sec.gov/Archives/edgar/data/320193/000032019320000010/a10-qq1202012282019.htm) reports 4,375,480,000 shares. The schema omits the cap multiplier, so the fixture uses the sample's implied millions scale. 1415993 million USD becomes $1.42T. Caps are shown only with matching USD price and filing currencies.
- Per process, up to four requests run concurrently with 25 attempts per second and 55 per minute. A transient failure gets one retry within an eight-second budget. HTTP 429 pauses requests using Retry-After or one minute. Successful responses are cached for one minute for quotes, five for news, 30 for searches, one hour for profiles and metrics, and one day for the symbol directory.
- For directory outages, a confirmed quote/profile can render independently. Directory callers share a single attempt, with a 60-second cooldown after failure and up to seven days of last-good listing metadata after the original retrieval. The original fetch time is preserved. Quote and market-row rendering wait at most 650 ms for the directory; the in-flight refresh can finish for subsequent views. The bulk response is limited to 8 MiB and separates body read/abort errors from malformed JSON. No freshness claim is derived from directory timestamps.
- The offline listing fallback covers AAPL, MSFT, META, AMZN, GOOGL, INTC, NVDA and WMT on Nasdaq and JPM, WFC, HSBC, C, MA, ORCL, BABA, T, BAC and V on NYSE. Review the mapping against the [Nasdaq Trader directories](https://www.nasdaqtrader.com/trader.aspx?id=symboldirdefs) and [Walmart's current annual report](https://stock.walmart.com/sec-filings/all-sec-filings/content/0000104169-26-000055/wmt-20260131.htm). The curated quote groups use their exact USD listings when directory data is absent, without extra profile requests. Dashboard capitalization and watchlist fallback require the same canonical symbol, an explicit matching primary US venue in the Finnhub profile and USD filing/cap evidence. The Finnhub Profile 2 millions convention above still applies exactly once. A contrary directory entry prevents fallback. Other listings require directory currency, and grouped quotes no longer label unverified values as USD.
- News uses a five-day UTC window. The feed keeps the original validated HTTPS destination, including Google News redirects, without fetching individual articles. A separate canonical URL without fragments or common campaign tags identifies duplicates across tickers. Only a failed company feed alongside usable company coverage triggers a partial warning. Rejected records and expired stories are counted separately. General market fallback is labeled and excluded from sentiment. Run npm test for the offline fixtures.

### Diagnose alert and watchlist writes on Render

1. In Render, open StockSense-AI and confirm the live deploy's commit matches
   the tested `main` SHA. Record the deployment time in UTC. In GitHub Actions
   confirm Verify passed for that SHA.
2. For an observed failure after that deploy, record the UTC time and the
   reference shown in the alert form or watchlist notification. Search the
   service's runtime logs for that reference. Without a reference, filter by
   `alert.write`, `watchlist.set` or `database.connect` and narrow the time
   window. Keep only the timestamp, deployment SHA and diagnostic fields below.
   Avoid sharing full log lines, screenshots with account data or configuration.
3. Match `correlationId` to the UI reference. `ready` records whether the
   Mongoose connection was connected at action start. For a connection failure
   it records the state at rejection. `mongoCode` is an allowlisted numeric
   server code or null. A null code does not establish a network outage.

| Last stage | Evidence to check |
| --- | --- |
| `connection` | Database connection failed before the action could run. Check service connectivity and authentication. |
| `alert_init` | Alert model initialization failed. Compare index definitions and collection permissions. Codes 85 and 86 indicate index conflicts. Code 11000 here can indicate duplicates during index creation. |
| `session_start`, `transaction` | Mongoose entered the transaction wrapper. Before the callback starts, session and transaction startup share the same stage. Check topology and session support. |
| `membership_read`, `membership_write` | Existing membership lookup or upsert failed. |
| `membership_lock`, `membership_delete` | The revision update or removal failed. Transaction restrictions can surface on the first database command. |
| `rule_read`, `rule_write`, `rule_pause` | Rule lookup or count, save or delete, or pausing linked rules failed. |
| `commit`, `refresh` | The callback returned or the transaction completed. Check persisted state before any retry. |

Use `npm run check:alerts` and `npm run check:watchlist` on an isolated copy
as described below. Both inspect `hello`, collection presence, expected indexes
and normalized duplicate counts. `transactionCapable` estimates support from
replica-set or router metadata, session support and wire version. It cannot
verify write permissions or commit success. A missing collection, missing or
conflicting index, duplicates or unsupported topology returns a nonzero exit.
The checks never start a transaction or build an index. Use the disposable
replica set for failure injection. Earlier generic failures alone cannot
establish the stage. Keep the cause open until a matching diagnostic exists.

### Operator check after deployment

Confirm the deployed SHA before checking removal. Only the account owner should
perform this check, and only if JPM is still the temporary test entry. Confirm
AAPL is present, review JPM rules and remove JPM once from the watchlist.
Reload and confirm AAPL remains, JPM shows Add to Watchlist on its stock page,
and any linked JPM rules remain paused with their history intact. Stop if the
entry is ambiguous. For a lost response or `watchlist.refresh` warning,
reload before retrying. Record the UTC time and any reference on failure.

### Read-only watchlist check

Supply `WATCHLIST_CHECK_URI` through the process environment with a database name
and read-only access to an isolated MongoDB copy. Run `npm run check:watchlist`.
It checks the unique compound index on `userId, symbol` and counts duplicate
groups per owner after trimming and uppercasing symbols. A missing index,
duplicates or a failed check produces a nonzero exit. It never changes records
or indexes. Investigate any findings separately before relying on concurrent saves.

### Alert rules and permissions

The server derives the owner from Better Auth. Use `listAlerts(symbol?)` for the owner's
active and paused rules. Create with a watchlisted symbol and a complete rule.
Update replaces the rule settings on the same instrument. Update, pause, resume and
delete require the current ID and version. Reload after a stale or missing result.
State changes and edits advance the version. Client-supplied owners are rejected.

- Price rules use the instrument's quoted currency. Above and below specify upper
  and lower targets. Thresholds must be finite, positive and at most 1,000,000,000.
- Percent rules compare the current price with the previous close using
  `100 * (price / previousClose - 1)`. Require a valid positive previous close.
  Use a positive magnitude, up to 100 for drops and 10,000 for gains.
  The **±3% preset** in `lib/alert-rules.ts` is two independent rules, above 3
  for +3% and below 3 for -3%. No rules are created automatically.
- Volume is unsupported until a verified source and measurement interval are available.
- Cooldown is an integer from 1 to 10,080 minutes, default 60. Each owner may keep
  10 rules per instrument including paused rules. The per-process write limit is
  30 requests per minute per owner. Cooldown does not distinguish equivalent active rules.

Create, edit and resume write a watchlist revision inside a transaction so concurrent
removal cannot leave an active rule behind. Removal atomically pauses active rules
for that owner and symbol. Re-adding preserves paused rules. Resume is explicit and
can conflict with a newly created equivalent rule. Owners can still read and delete
paused rules after removal. Storage does not enable notification preferences or send mail.

### Market alert evaluator

`evaluateAlert` in `lib/alert-engine.ts` takes a rule, quote, exchange session,
evaluation time and optional prior state. All timestamps are Unix seconds. The
caller must supply the instrument's actual regular session, including holidays
and early closes, and use the exchange's quote timestamp. Both the quote and
evaluation must fall in that same session, from the open through just before the
close. A quote more than 15 minutes old, a future quote, or a repeated or older
timestamp leaves state unchanged.

- The first valid quote in each session establishes the baseline. A quote
  already at or beyond the threshold needs to return strictly inside before
  it can trigger. An upper rule crosses from below to at or above the boundary.
  A lower rule crosses from above to at or below it.
- Percent boundaries are the previous close multiplied by `(100 ± threshold) / 100`.
  The input close must be for the instrument's previous trading session on the
  same currency and adjustment basis as the current price. A changed close
  establishes a new baseline. Missing, zero and invalid closes leave percent
  rule state unchanged. Absolute price rules only require a valid current price.
- Cooldown uses exchange quote timestamps and allows a crossing at exact expiry.
  A crossing during cooldown is consumed and requires another move inside to
  rearm. Keep the last trigger timestamp across session and reference changes.
  Keep each state scoped to a single instrument and rule version, and start with
  a fresh baseline on edit or resume.
- Volume returns `unsupported` until data rights and comparable observation
  windows are documented.

Run `node scripts/test-redaction.mjs --alert-engine` for synthetic fixtures.
They measure evaluator behavior given the supplied inputs. A live exchange
calendar and quote feed have yet to be validated.

### Administration

The deployment owner can set `STOCKSENSE_ADMIN_IDS` on the server to a comma-separated
list of exact, independently verified Better Auth account IDs. Empty configuration
denies access. Remove an ID and reload the server configuration to revoke access.
Use Account menu → Administration to manage the dashboard or publish plain-text
news. Dashboard readers see the latest five published updates attributed to
StockSense AI. Market symbols are syntax-checked. Check provider coverage before
adding one. The default catalog applies until the first save.

Each change and its audit entry commit together on a transaction-capable MongoDB
deployment. `adminAudit` stores a hash of the actor ID, action, target, input
version and time. Account activity counts use current records. Job counts use
the latest stored outcome of each job across retained history.

### Dashboard and earnings

The default dashboard samples AAPL, MSFT, META, AMZN, WMT, JPM, BAC and V.
It filters Finnhub industry, the sign of daily percent change and USD market
capitalization. Missing values only appear under All for the affected filter.
Quote times are UTC. Profile and financial data can be cached for an hour.
The company check time records the application lookup. A provider observation
time for each financial ratio is unavailable. Analyst totals combine buy and
strong buy, and sell and strong sell. Filings link to SEC EDGAR only.

Check the account's [Finnhub access](https://finnhub.io/pricing) and usage rights
before enabling any optional endpoint. Set only confirmed, included feeds to
true in the server environment. Each defaults to false.

- `FINNHUB_FILINGS` enables `/stock/filings`.
- `FINNHUB_ANALYSTS` enables `/stock/recommendation`.
- `FINNHUB_EARNINGS` enables `/calendar/earnings` for company and US calendars.

Disabled, denied and incomplete feeds display as unavailable. Live entitlements,
coverage and third-party iframe contents require independent verification.
Each stock panel offers its own retry and a TradingView symbol link when the
exchange is verified. An embedded error can render inside a cross-origin
iframe even when the script and frame loaded successfully.

#### Manual TradingView check

On an authorized staging site with external widgets enabled, repeat at 1440px
desktop, 768px tablet and 390px phone width. Record browser, width, time, symbol and the
visible result for each panel.

1. Open AAPL, JPM and NVDA. Check the listing against NASDAQ:AAPL, NYSE:JPM
   and NASDAQ:NVDA. Check symbol info, candlesticks and the baseline chart
   for the correct company, axes and plotted data.
2. Inspect the actual iframe rectangles in browser developer tools. Expect
   450px for technical analysis, 440px for company profile and 500px for
   financials. Check that the entire gauge, ratings and interval controls are
   visible. Read the profile description and scroll the financial table to
   verify figures and periods are reachable. Check attribution, both 600px
   charts and the absence of page overflow. Record blank or clipped content
   and provider errors individually, even when frame dimensions are correct.
3. Retry one panel and verify neighboring charts retain their state. Follow
   its provider link and verify the destination symbol. Check phone scrolling
   and that controls fit within the viewport.
4. Switch quickly from AAPL to JPM to NVDA and back. Check for a single
   current instrument in each panel after delayed embeds finish.

For an intentional rollout, verify both earnings queries and the existing
Inngest, mail and unsubscribe settings, set `EARNINGS_REMINDERS_ENABLED=true`
and sync Inngest. The schedule checks at 13:00 and 18:00 UTC for the next
US Eastern calendar day. Each worker rechecks the symbol calendar (cached up
to five minutes), account consent and watchlist. The delivery key covers the
account, ticker, fiscal period and expected date. A new date can receive a new
reminder. A previous email cannot be recalled. A second daily pass can recover
an interrupted send using the same Resend key and content fingerprint.
Late calendar changes or provider limits can lead to missed reminders.
Run `npm test` for offline dashboard tests and `npm run test:alerts` with a
local mongod for reminder concurrency and opt-out tests.

### Company news sentiment

For an authorized staging check, set a separate `GEMINI_STAGING_API_KEY`
and the intended `GEMINI_SENTIMENT_MODEL` in the shell. Run
`npm run probe:gemini -- --staging` outside CI. The probe checks model
metadata and requests one synthetic JSON response. It prints only a check
name, status and elapsed milliseconds including metadata. It does not load
local environment files. Access depends
on the project and model. The default is `gemini-3.5-flash-lite`. Set `GEMINI_MAIL_MODEL` independently for welcome and digest text. Test each selected ID with the staging probe using `GEMINI_SENTIMENT_MODEL` before deployment.

The stock page displays the original metrics retrieval time across cache hits.
Reporting dates, analyst periods and news publication times come from the
provider when available. The earnings window includes today and the next
29 US Eastern calendar dates. General headlines are excluded from sentiment.

Stock details and the daily digest use the same server-side Gemini analysis.
Set `GEMINI_API_KEY` and optionally `GEMINI_SENTIMENT_MODEL` (default
`gemini-3.5-flash-lite`). Use a pinned model ID when comparing runs. The
`entity-v2` prompt treats each headline and summary as untrusted text. Only
opaque article IDs, symbols and bounded text go into the request. An accepted
label needs a matching ID and ticker and an exact, short source excerpt.
Excerpt matching checks provenance. Interpretation can still be wrong.

Each view samples the newest six distinct source URLs in its five-day feed,
up to 12 article/company pairs. Shared articles count once for each matched
company. A digest samples across the watchlist, so counts can differ from a
single stock page. General fallback stories are excluded. Dates use UTC
publication time. Positive scores +1, neutral (including balanced news) 0,
and negative −1. The arithmetic mean determines the sign, with ties neutral.
Counts show scored pairs over eligible sampled pairs. Missing, unrelated or
invalid responses are unavailable and excluded from the mean. With zero
scores the result is unavailable. The per-process cache holds up to 512
entries keyed by article, input text, symbol, model and prompt version.
Validated scores expire after an hour. Unavailable results have a one-minute
cooldown per input. A later view can retry a timeout, network error or
malformed response once during this window.
Concurrent requests share pending scores. Each batch shares an eight-second
deadline, 200 characters per source field and a 4096-token output limit.
A 500, 502, 503 or 504 response without Retry-After can trigger one retry
after 500 ms if over three seconds remain. Quota errors are never retried. A controlled 5.2-second response
exceeded the former five-second limit. Live provider latency remains unmeasured.

In Render search for `sentiment.batch` to see elapsed milliseconds, attempts, input count
and outcome counts per uncached batch. Check credentials for `missing_key` or
`access_denied`, model access for `model_unavailable`, and usage for `quota`.
Network, timeout, server, request, safety block, truncation and malformed output
are separate from `no_evidence`. Only completed responses are eligible. Missing
or duplicate ID and symbol pairs leave that pair unavailable. Other validated
pairs still count. Missing evidence and failed requests contribute no votes.

Run `npm run eval:sentiment` for a synthetic check with hand-written predictions.
For authorized offline data use `npm run eval:sentiment -- path/to/labels.json`.
Supply a JSON array like `scripts/sentiment-fixture.json` with unique
`id` and uppercase `symbol` pairs, gold `actual` labels and recorded
`predicted` labels from one model and prompt version. Use positive, neutral
or negative, plus unavailable for abstentions in predictions. The command
reads only local predictions. Matrix rows are actual labels and columns are
predictions. Abstentions reduce accuracy and recall. Coverage is the fraction
classified. Zero denominators score zero and macro F1 averages all three
class F1 scores. Keep synthetic checks, external baselines and measured
model runs separate, recording the dataset, date, model and prompt for each run.

### Read-only deployment check

For an authorized Render check, save the current UTC ISO timestamp as `MARKET_CHECK_AT`
immediately before building main. Only builds within 15 minutes of that timestamp can
run the check. Clear the variable afterwards. In the build log look for `market.access`.
The check uses the existing server token for three quotes (NVDA, AAPL, JPM) and
two earnings queries (upcoming 30 days and a single symbol). It stops on 401 or 429,
logs only status categories and never schedules work or sends mail. An older quote
outside market hours is expected. Verify freshness again during an open session.
An empty calendar does not confirm that usable events are available.

### Scheduled market alerts

Leave `ALERT_SCHEDULE_ENABLED=false` until an authorized rollout. The four
functions require exactly `true`, a supported `ALERT_POLL_MINUTES` (5, 10, 15 or 30,
default 15 when omitted) and the workflow, market and mail prerequisites below.
Saved email choices do not activate jobs. Notification settings report local
configuration and coverage for the signed-in user's active rules. They cannot
confirm Inngest sync, exchange accuracy, feed entitlement or inbox delivery.

1. Verify each canonical instrument against its listing venue. Use the dated
   regular sessions published by that venue, for example [NYSE](https://www.nyse.com/markets/hours-calendars)
   or [Nasdaq](https://www.nasdaq.com/market-activity/stock-market-holiday-schedule).
   Convert each date's local times using the exchange time zone (America/New_York
   for these US listings), including daylight saving and early closes. Omit
   holidays and verify exceptional closures. Never extrapolate weekday hours.
2. Supply `ALERT_SESSION_WINDOWS` as a JSON array of objects with `symbols`
   (nonempty array of uppercase instrument IDs), `opensAt` (inclusive) and
   `closesAt` (exclusive). Use ten-digit integer UTC Unix seconds, never
   milliseconds. Group only identical windows. Overlap for the same symbol,
   malformed entries or windows longer than 24 hours invalidate the calendar.
3. In an isolated shell supply just the three proposed variables and run
   `npm run check:alert-schedule -- AAPL JPM` with the actual expected symbols.
   This offline dry run reads the process environment only. It never contacts
   a service or changes registration. Without arguments it checks only listed
   symbols. Exit 1 means disabled, invalid, missing or expired coverage. Closed
   with future coverage is valid. Review remaining counts, next open and final
   close in UTC. Renew before the seven-day warning. A valid shape cannot prove
   exchange accuracy, intervening date coverage or Inngest sync. The dry run's
   registration field checks the flag and interval alone. A final open session
   sets `renewBeforeNextSession` even while it is usable. Replace windows
   before they expire. Verify the next dated opening for each expected symbol
   against the exchange calendar, including gaps around holidays.
4. Verify Finnhub, signed Inngest, unsubscribe links and the selected sender
   before enabling. After an approved deployment sync the intended HTTPS
   `/api/inngest` endpoint under `signalist` as described above. Confirm the
   latest sync succeeded and compare `schedule-market-alerts` (cron cadence),
   `poll-market-alerts`, `evaluate-market-rule` and `deliver-market-alert`
   against the intended registration. Expect all four absent when disabled.
   Recheck after each change. Inspect a scheduled run without manually replaying
   deliveries.

#### Activation order for optional jobs

1. Keep both schedule flags off. In staging verify the private Finnhub key,
   signed Inngest keys, verified sender and provider key, matching HTTPS mail and auth
   origins and separate unsubscribe secret. Run `npm run check:config -- --production`
   with proposed settings in a secure environment. Verify one authorized
   recipient before activating automated mail. Local release tests use capture.
2. Verify the dated alert calendar as above. For earnings verify calendar access
   separately before enabling both `FINNHUB_EARNINGS` and
   `EARNINGS_REMINDERS_ENABLED`. Analysts and filings are independent optional
   feeds. Keep them off without confirmed entitlements.
3. After explicit approval, activate one schedule at a time and sync the
   intended deployment. Compare the registered IDs against the four alert
   functions above and the two earnings functions `watchlist-earnings` and
   `deliver-earnings`. Expect exactly one of each enabled function and zero
   of each disabled function. Check the last sync and next scheduled times.
   Missing shared prerequisites omit both groups. Calendar expiry stops new
   evaluations while preserving recovery of reserved alerts.
4. Keep administration separate. Copy exact case-sensitive Better Auth user
   IDs from a trusted source only after authorization. A malformed list denies
   all access. Confirm a revoked session cannot read or save after the updated
   allowlist takes effect. No admin access is needed for scheduling.

Poll results distinguish calendar errors, closed sessions, absent rules or
coverage, and stale, unavailable or elapsed samples. Evaluation reports baseline,
no crossing, cooldown or trigger separately. Check delivery results and recent
history for rejection, suppression, retry or unknown outcomes. Missing, invalid
or expired calendars stop new evaluations while previously reserved deliveries
can still recover.

Each interval rotates through up to 20 eligible symbols and shares each quote
across its active rules. The Finnhub client enforces its shared request limits.
Polling can miss crossings between samples. A MongoDB transaction stores the
new evaluator state and unique occurrence together. Due records are reconciled
on subsequent polls, including outside market hours. Leased sends use the same
provider key and message fingerprint on recovery, with at most three attempts
within 23 hours of the observation. Unknown receipts remain available for review.
Provider acceptance is distinct from inbox delivery. Notifications shows the
latest 50 crossings for the signed-in account, including suppressed emails.

### Read-only alert migration rehearsal

1. Use an isolated snapshot and a read-only account. Supply the database name in
   `ALERT_CHECK_URI` and run `npm run check:alerts`. Also run the watchlist check above.
   The diagnostic bypasses Mongoose and reports index readiness and duplicate active
   groups after symbol normalization. A missing collection is expected before first use.
2. Review any existing alert documents for incompatible fields, unnormalized symbols,
   orphaned memberships and conflicting rules. Stop on conflicts. Do not drop indexes,
   merge records, delete documents or automatically reactivate rules.
3. On a separate disposable replica set, run `npm run test:alerts` with Node 24 and
   `mongod` on PATH. The script starts its own temporary loopback server and ignores
   database URLs. It tests Mongoose initialization and the read-only diagnostic.
4. For a future rollout, require transaction support and permission to create the
   collection and indexes. Mongoose initialization adds `unique_active_rule` on
   userId, symbol, kind, direction and threshold for active rows only, plus
   `owner_symbol_state` on userId, symbol and state. Verify the indexes before use.
   The optional watchlist revision starts on first alert mutation. No backfill is
   required. Rollback can disable the actions while preserving all records and indexes.
