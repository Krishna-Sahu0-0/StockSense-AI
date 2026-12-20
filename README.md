<div align="center">
  <br />
    <a href="https://youtu.be/gu4pafNCXng" target="_blank">
      Original JavaScript Mastery tutorial
    </a>
  <br />

  <div>
    <img src="https://img.shields.io/badge/-Next.js-black?style=for-the-badge&logoColor=white&logo=next.js&color=black"/>
    <img src="https://img.shields.io/badge/-Better Auth-black?style=for-the-badge&logoColor=white&logo=betterauth&color=black"/>
<img src="https://img.shields.io/badge/-Shadcn-black?style=for-the-badge&logoColor=white&logo=shadcnui&color=black"/>
<img src="https://img.shields.io/badge/-Inngest-black?style=for-the-badge&logoColor=white&logo=inngest&color=black"/><br/>

<img src="https://img.shields.io/badge/-MongoDB-black?style=for-the-badge&logoColor=white&logo=mongodb&color=00A35C"/>
<img src="https://img.shields.io/badge/-CodeRabbit-black?style=for-the-badge&logoColor=white&logo=coderabbit&color=9146FF"/>
<img src="https://img.shields.io/badge/-TailwindCSS-black?style=for-the-badge&logoColor=white&logo=tailwindcss&color=38B2AC"/>
<img src="https://img.shields.io/badge/-TypeScript-black?style=for-the-badge&logoColor=white&logo=typescript&color=3178C6"/>

  </div>

  <h3 align="center">StockSense AI — Alerts, Charts, AI Insights</h3>

</div>

## 📋 <a name="table">Table of Contents</a>

1. ✨ [Introduction](#introduction)
2. ⚙️ [Tech Stack](#tech-stack)
3. 🔋 [Features](#features)
4. 🤸 [Quick Start](#quick-start)


## <a name="introduction">✨ Introduction</a>

AI-powered modern stock market app built with Next.js, Shadcn, Better Auth, and Inngest! Track real-time prices, set personalized alerts, explore company insights, and manage watchlists. The admin dashboard allows managing stocks, publishing news, and monitoring user activity, while event-driven workflows power automated alerts, AI-driven daily digests, earnings notifications, and sentiment analysis—perfect for devs who want a dynamic, real-time financial platform.


## <a name="tech-stack">⚙️ Tech Stack</a>

- **[Better Auth](https://www.better-auth.com/)** is a framework-agnostic authentication and authorization library for TypeScript. It provides built-in support for email/password login, social sign-on (Google, GitHub, Apple, and more), and multi-factor authentication, simplifying user authentication and account management.

- **[CodeRabbit](https://jsm.dev/stocks-coderabbit)** is an AI-powered code review assistant that integrates with GitHub. It helps developers catch bugs, enforce best practices, and maintain consistent code quality across pull requests, reducing manual review effort and speeding up the development workflow.


- **[Finnhub](https://finnhub.io/)** is a real-time financial data API that provides stock, forex, and cryptocurrency market data. It offers developers access to fundamental data, economic indicators, and news, making it useful for building trading apps, dashboards, and financial analysis tools.

- **[Inngest](https://jsm.dev/stocks-inngest)** is a platform for event-driven workflows and background jobs. It allows developers to build reliable, scalable automated processes such as real-time alerts, notifications, and AI-powered workflows.

- **[MongoDB](https://www.mongodb.com/)** is a flexible, high-performance NoSQL database. It stores data in JSON-like documents, supports dynamic schemas, and provides robust features for scalability, replication, and querying.

- **[Nodemailer](https://nodemailer.com/)** is a Node.js library for sending emails easily. It supports various transport methods such as SMTP, OAuth2, and third-party services, making it a reliable tool for handling transactional emails, notifications, and contact forms in applications.

- **[Next.js](https://nextjs.org/docs)** is a powerful React framework for building full-stack web applications. It provides server-side rendering, static site generation, and API routes, allowing developers to create optimized and scalable apps quickly.

- **[Shadcn](https://ui.shadcn.com/docs)** is an open-source library of fully customizable, accessible React components. It helps teams rapidly build consistent, visually appealing UIs while allowing full control over design and layout.

- **[TailwindCSS](https://tailwindcss.com/)** is a utility-first CSS framework that allows developers to build custom, responsive designs quickly without leaving their HTML. It provides pre-defined classes for layout, typography, colors, and more.

- **[TypeScript](https://www.typescriptlang.org/)** is a statically typed superset of JavaScript that improves code quality, tooling, and error detection. It is ideal for building large-scale applications and enhances maintainability.

## <a name="features">🔋 Features</a>

👉 **Stock Dashboard**: Track real-time stock prices with interactive line and candlestick charts, including historical data, and filter stocks by industry, performance, or market cap.

👉 **Search**: Find companies and instruments by name or ticker in StockSense AI.

👉 **Watchlist & Alerts**: Save instruments, set price or percent thresholds, and opt in to email about crossings observed during scheduled checks.

👉 **Company Insights**: Explore detailed financial data such as PE ratio, EPS, revenue, recent news, filings, analyst ratings, and sentiment scores for informed decision-making.

👉 **Real-Time Workflows**: Powered by **Inngest**, automate event-driven processes like price updates, alert scheduling, automated reporting, and AI-driven insights.

👉 **AI-Powered Alerts & Summaries**: Generate personalized market summaries, daily digests, and earnings report notifications, helping users track performance and make data-driven decisions.

👉 **Customizable Notifications**: Fine-tune alerts and notifications based on user watchlists and preferences for a highly personalized experience.

👉 **Analytics & Insights**: Gain insights into user behavior, stock trends, and engagement metrics, enabling smarter business and trading decisions.

And many more, including code architecture and reusability.

## <a name="quick-start">🤸 Quick Start</a>

Follow these steps to set up the project locally on your machine.

**Prerequisites**

Make sure you have the following installed on your machine:

- [Git](https://git-scm.com/)
- [Node.js](https://nodejs.org/en) 24.24.0 LTS with npm 11.21.3

**Cloning the Repository**

```bash
git clone https://github.com/Krishna-Sahu0-0/StockSense-AI.git
cd StockSense-AI
```

**Installation**

Install the project dependencies using npm:

```bash
npm ci --include=dev
```

Use the same toolchain locally and on Render. The root `.node-version` pins Node. Check for a higher-priority `NODE_VERSION` setting on existing services before deployment. The build needs dev dependencies for Tailwind 4 and PostCSS. Run `npm run build` after installation.

**Dependency review, 17 December 2026**

- Next and eslint-config-next share 15.5.31. React and React DOM share 19.1.10. Plan a Next upgrade before [15.x maintenance ends on January 31, 2027](https://nextjs.org/support-policy). Review ESLint 9 support during that migration.
- [Mongoose 9](https://mongoosejs.com/docs/migrating_to_9.html) and Better Auth now share MongoDB driver 7.9.1. The watchlist reads the model registry from the default Mongoose export for Node ESM compatibility. Check server compatibility with [driver 7](https://www.mongodb.com/docs/drivers/node/current/reference/upgrade/) before rollout. Better Auth may create indexes on first initialization. Have the database owner check for conflicting indexes or duplicate values and confirm index permissions before rollout. Nodemailer 10 retains the Gmail transport and sendMail calls used here.
- The Next override replaces its older PostCSS pin. The gcp-metadata override moves gaxios to 7.1.4 to drop the affected rimraf/glob chain. Revisit both when upstream pins change.
- Full npm audit dropped from 24 findings to two high findings for Inngest and its nested Zod 3.25.76, both from [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5). Oversized constrained collections can exhaust memory. The SDK uses the v3 API for concurrency configuration. Keep that configuration application-controlled and bound incoming payload sizes. Recheck when Inngest ships a patched dependency. The suggested downgrade to 0.3.0 would break the current SDK API.

**Set Up Environment Variables**

Developers own their ignored local `.env` file. Copy [.env.example](.env.example) and use separate development credentials. Next.js also loads `.env.local`. The standalone database check reads `.env` or the process environment and connects to that database. Run `node scripts/test-redaction.mjs` for an offline check with fake providers.

The deployment owner manages server variables in the host's secret settings. Use the deployed origin for BETTER_AUTH_URL and independent secrets for each environment. The database owner supplies MONGODB_URI. The integration owners supply Finnhub, Gemini, mail and Inngest credentials. Keep FINNHUB_API_KEY server-side. Remove legacy public key variables and keep secrets out of client configuration, build output and logs.

### Mail delivery

[Render Free blocks common SMTP ports](https://render.com/docs/free). Production uses
[Resend over HTTPS](https://resend.com/docs/api-reference/emails/send-email).
The deployment owner must [verify the sending domain](https://resend.com/docs/dashboard/domains/introduction)
and provision a sending-only key scoped to that domain. Set these server variables before enabling jobs.

- Set `MAIL_TRANSPORT=resend` and `RESEND_API_KEY` in the server secret store.
- Set `MAIL_FROM` to one bare address on the verified domain. Resend enforces domain ownership.
  A missing sender returns `INVALID_SENDER` before any request.
- Leave Gmail credentials unset in production. For intentional local Gmail sends only,
  run in development with `MAIL_TRANSPORT=gmail`, `NODEMAILER_EMAIL` and a Gmail app password
  in `NODEMAILER_PASSWORD`. SMTP has no provider deduplication guarantee.

Local development defaults to `capture`. Tests and CI force capture even with live transport settings.
The in-memory capture holds up to 100 previews per process and disappears on restart.
Run `npm test` for offline fixtures including a mocked lost acknowledgement.

Inspect the Inngest delivery step for each attempt. A Resend acceptance ID means confirmation
is pending. Gmail records a hash of the SMTP Message-ID for correlation. Neither confirms
inbox placement. No delivery webhook is configured. Daily results count each outcome separately.
A retryable daily digest gets one further attempt after one minute. Permanent errors require correction.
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

- The [Finnhub API](https://finnhub.io/docs/api) quote example uses Unix seconds. StockSense marks quotes older than 15 minutes stale, including outside market hours. It rejects nonpositive prices and timestamps more than one minute ahead. Missing change is distinct from 0.00%.
- The [provider schema](https://finnhub.io/static/swagger.json) distinguishes stock symbol price currency from Profile 2 filing currency. The US symbol directory supplies price currency. Missing currency stays unknown. Only positive trailing P/E from an available peTTM field is displayed. Basic Financials uses metric=all.
- The [Profile 2 example](https://finnhub.io/docs/api/company-profile2) for AAPL gives marketCapitalization 1415993 and shareOutstanding about 4375.48. [Apple's quarterly filing](https://www.sec.gov/Archives/edgar/data/320193/000032019320000010/a10-qq1202012282019.htm) reports 4,375,480,000 shares. The schema omits the cap multiplier, so the fixture uses the sample's implied millions scale. 1415993 million USD becomes $1.42T. Caps are shown only with matching USD price and filing currencies.
- Per process, up to four requests run concurrently with 25 attempts per second and 55 per minute. A transient failure gets one retry within an eight-second budget. HTTP 429 pauses requests using Retry-After or one minute. Successful responses are cached for one minute for quotes, five for news, 30 for searches, one hour for profiles and metrics, and one day for the symbol directory.
- News uses a five-day window. A canonical HTTP(S) URL without fragments or common campaign tags identifies each story across tickers. General market news is labeled when company stories are missing. Run npm test for the offline fixtures.

**Running the Project**

```bash
npm run dev
npx inngest-cli@latest dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser to view the project.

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
TradingView script errors and missing frames offer a retry after a failed load.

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

Stock details and the daily digest use the same server-side Gemini analysis.
Set `GEMINI_API_KEY` and optionally `GEMINI_SENTIMENT_MODEL` (default
`gemini-2.5-flash-lite`). Use a pinned model ID when comparing runs. The
`entity-v1` prompt treats each headline and summary as untrusted text. Only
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
Results expire after an hour, unavailable entries after one minute.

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

### Scheduled market alerts

The four Inngest alert functions register only with `ALERT_SCHEDULE_ENABLED=true`.
For an intentional rollout, configure the existing Finnhub, signed Inngest,
unsubscribe and verified Resend settings, then sync the functions. Set
`ALERT_POLL_MINUTES` to 5, 10, 15 (default) or 30. Supply verified exchange
sessions in `ALERT_SESSION_WINDOWS`, a JSON array of objects with `symbols`
(canonical instrument strings), `opensAt` and `closesAt` (UTC Unix seconds).
Maintain dated regular sessions for each instrument, including early closes,
and omit closed days. An empty or expired calendar skips quote polling.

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
