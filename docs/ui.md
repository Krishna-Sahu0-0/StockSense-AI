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

## Shared styles

`app/layout.tsx` keeps dark on the HTML element so portals inherit the palette. Light values live in `:root`. Tailwind 4 maps both in `app/globals.css`. Use `workspace` for centered 90rem content, `panel` for solid cards, and `Button`, `Input`, `action` and `field` for controls. Use 4px steps, 12–16px panel radii and 14–16px body text. Preserve tabular numerals, opaque tables and visible focus. Only the sticky header currently uses blur.

The old gray and blue overrides affected both layouts, route panels, tables, fields, menus and dialogs. Black and white also appeared in admin inputs, avatars, overlays and buttons. Use semantic foreground, muted, primary and destructive roles. `getChangeColorClass` distinguishes gain, loss, flat and unavailable. TradingView iframe content uses its own dark configuration.

Chrome measured 12.1:1 for dark ink on mint and 8.3:1 for muted text on cards. Hovered losses measured 5.6:1 in dark and 5.4:1 in light.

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
