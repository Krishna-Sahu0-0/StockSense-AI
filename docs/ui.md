# StockSense UI

## Route checklist

Check 320 and 390 px phones, 768 px tablet, 1440 px desktop and 1728 px for centering. Use 600 px height to test short dialogs. Tab through controls, try hover and reduced motion, check pending and disabled states, then close portals with Escape and check focus returns.

- [ ] `(auth)` — `/sign-in` and `/sign-up`, validation, country picker, selects and email choices.
- [ ] `(root)` — sticky navigation, account menu, Ctrl/Cmd+K, search loading, results, retry and session expiry.
- [ ] `/` — loading markets and stories, filters, scrollable quotes, flat, signed, stale and missing values, chart fallback.
- [ ] `/stocks/[symbol]` — chart bounds, attribution, retry, watchlist actions, loading fundamentals, news and sentiment.
- [ ] `/watchlist` — route loading, empty and populated views, news, alert editor and delete confirmation.
- [ ] `/notifications` and preferences dialog — history, scrolling, save and retry.
- [ ] `/admin` — authorized forms and denied access.

## UI 17 · Recovery and access checks

The checklist above is reusable. Checks for this step used the production build in Chrome with loopback services, synthetic accounts and provider fixtures.

- At 320, 390 and 1440 px, verify that the catalog and news desk stay inside the viewport. A rejected draft keeps both fields. Canceling unpublish leaves the article live. Confirmation returns it to drafts.
- Only an authorized account gets the administration link, with prefetch disabled. Regular users and former administrators see the missing-page screen. Guest requests for private pages still require sign-in.
- Check an unknown route and an invalid ticker such as `/stocks/NO%21` for a 404 and Back to markets. An unverified listing during an outage offers search without declaring the ticker invalid.
- In isolated checks, a malformed editorial record triggered the route error screen. After removing the fixture, Try again restored the admin page. Offline and reconnect events showed and cleared the connection notice.
- With reduced motion enabled, a delayed preferences read showed static placeholders. Interrupting logout kept the menu open with inline recovery and a visible toast. Session expiry, retry, Back after logout and simulated provider recovery were checked separately.

**Coverage limits.** No first-party page required production access. The public `/unsubscribe` handler was reviewed for compatibility only. It retains its standalone confirmation form, same-origin POST and link to `/notifications`. No real email links, production accounts, live jobs, live provider panels or physical devices were tested. The offline notice applies to loaded pages and does not provide offline startup.

## UI 06 · Guest market reads

`publicMarket()` in `lib/public-market.ts` is a server-only, zero-argument read with no public API or server action. The small directory selects AAPL and JPM from `MARKET_UNIVERSE` and adds NVDA from the project's verified listings. All three must pass symbol and listing checks. The signed-in universe stays unchanged.

**Public display is blocked pending approval.** The [provider configuration](../README.md) documents API access and unverified entitlements. It contains no approval to redistribute Finnhub quotes, profiles or news. Keep the three gates in `lib/public-market-rights.ts` off until the corresponding display, caching and attribution terms are documented and reviewed. The quote gate also covers directory access for currency checks. No credential or guest parameter enables a gate.

The fallback uses local company names and outbound Nasdaq links for [Apple](https://www.nasdaq.com/market-activity/stocks/aapl), [JPMorgan Chase](https://www.nasdaq.com/market-activity/stocks/jpm), [NVIDIA](https://www.nasdaq.com/market-activity/stocks/nvda) and [market news](https://www.nasdaq.com/news-and-insights). StockSense makes no requests to these links. Render missing quotes as unavailable. Never infer zero movement from missing data.

The fixture exercises the existing transport, in-flight sharing, quota limits and expiry rules. Only verified USD prices with valid quote times are projected. Quotes older than 15 minutes carry a stale flag. News uses the existing five-day general feed, up to six HTTPS links without queries or fragments. Each call builds a fresh projection. There is no public page cache, session read, editorial lookup, personal feed or model call.

| Offline scenario | Measured provider requests |
| --- | ---: |
| Anonymous visit with shipped gates | 0 |
| News only | 1 |
| Quotes only, including US directory | 4 |
| All feeds, 12 concurrent cold reads | 8 total (3 quotes, 3 profiles, 1 directory, 1 news) |
| Additional warm read after valid responses | 0 |
| Repeat after a future-dated JPM quote | 1 (JPM quote only) |
| All requests return HTTP 429 | 4 in flight, 0 additional during cooldown |

Run `npm test` for the synthetic counts. These are fixture observations. Transport retries, missing data and cache expiry can change request counts.

## UI 07 · Public homepage

`app/page.tsx` checks the session on each request. Guests see the directory and Nasdaq links. A failed session check also shows a warning and skips the signed-in dashboard. **Live public quotes and news remain blocked** under the UI 06 policy. Signed-in visitors keep their original dashboard and protected loaders.

In a private window open `/?symbol=NVDA`. Save to watchlist and Set alert carry the selected intent through sign-in or registration. The stock page requires another explicit action. Check that signing out and going Back shows no personalized data. Direct requests to private pages still require a session.

## Shared styles

One `next-themes` provider in `app/layout.tsx` sets `data-theme` on HTML before the page paints. Tailwind 4 maps midnight at `:root` and light at `:root[data-theme="light"]` in `app/globals.css`, including native controls and portals. Use `workspace` for centered 90rem content, `panel` for solid cards, and `Button`, `Input`, `action` and `field` for controls. Use 4px steps, 12–16px panel radii and 14–16px body text. Preserve tabular numerals, opaque tables and visible focus. Reserve blur for the sticky header and floating edges such as notification preferences. Keep reading surfaces opaque.

The old gray and blue overrides affected both layouts, route panels, tables, fields, menus and dialogs. Black and white also appeared in admin inputs, avatars, overlays and buttons. Use semantic foreground, muted, primary and destructive roles. `getChangeColorClass` distinguishes gain, loss, flat and unavailable. Sonner and supported TradingView embeds follow the resolved palette. The release suite checks embed settings and frame replacement with local fixtures. Live TradingView rendering remains unverified.

### Appearance · UI 18

Use Appearance beside Search on desktop, in Navigation on phones or beside the logo on either account form. New visitors start in Dark. Only System tracks OS changes. The browser stores the choice under `stocksense-appearance` across sign-in, logout and reload. With storage blocked, changes last until the next full load, which starts in Dark.

Chrome contrast checks used computed sign-in styles and market colors on the hover background.

| Pair | Dark | Light |
| --- | ---: | ---: |
| Body text on page | 17.61:1 | 14.80:1 |
| Primary action text | 12.10:1 | 6.71:1 |
| Input placeholder | 8.28:1 | 7.12:1 |
| Disabled action text | 7.32:1 | 6.24:1 |
| Focus outline on page | 12.10:1 | 6.24:1 |
| Gain / loss / flat on accent | 7.06 / 5.57 / 8.64 | 5.92 / 5.41 / 6.96 |

## Local baseline and UI 01

Production Chrome at 1440 × 960, isolated release fixtures, external traffic blocked. Measure navigation and resource timing through network idle with cache disabled. Keep screenshots and request logs outside Git.

| Revision and route | HTML bytes | CSS bytes | JS bytes | Next first load JS |
| --- | ---: | ---: | ---: | ---: |
| `0fbe7d5` `/sign-in` | 13,515 | 73,813 | 468,871 (11 files) | 141 kB |
| `0fbe7d5` `/` | 25,326 | 73,813 | 568,239 (15 files) | 119 kB |
| UI 01 `/sign-in` | 12,894 | 52,209 | 599,702 (15 files) | 140 kB |
| UI 01 `/` | 25,887 | 52,209 | 567,461 (14 files) | 119 kB |

Browser bytes are decoded. Both routes request the document, one global stylesheet, Next runtime, layout and page chunks, and `/icon.svg`. Separate prefetches include signup, watchlist and eight stock routes. The dashboard attempts async TradingView market overview and heatmap scripts. Blocked embeds contribute no payload here.

The UI 01 sign-in capture also loaded the `(root)` layout and four shared chunks. These account for 131,915 bytes. Compare network totals separately from Next's first-load estimate because the chunks requested by network idle varied between builds.
