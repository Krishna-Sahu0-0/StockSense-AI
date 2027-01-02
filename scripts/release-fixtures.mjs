import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

const storyUrl = 'https://publisher.example.invalid/markets/story?edition=us&article=42&utm_source=fixture';
const longCompany = 'North Valley Design and Analytics International Semiconductor Manufacturing Corporation';
const longHeadline = 'Companies report higher demand for components as manufacturers review their supply agreements and set production targets for the second half of the year';
let newsRequests = 0;
const quoteRequests = [];

export function installProviders(tomorrow) {
    const localFetch = globalThis.fetch;
    const calls = new Set();
    const headline = 'JPM wins a contract';
    globalThis.fetch = async (input, options) => {
        const url = new URL(input.url ?? input);
        if (url.hostname === '127.0.0.1' || url.hostname === 'localhost') return localFetch(input, options);
        const symbol = url.searchParams.get('symbol');
        if (url.hostname === 'finnhub.io') {
            const endpoint = url.pathname.split('/').at(-1);
            if (endpoint === 'news' || endpoint === 'company-news') newsRequests++;
            calls.add(endpoint);
            if (symbol === 'KO' || symbol === 'PEP') {
                calls.add('catalog request');
                if (new Headers(options?.headers ?? input.headers).get('X-Finnhub-Token') === 'invalid-fixture') {
                    calls.add('unauthorized');
                    return new Response(null, { status: 401 });
                }
                if (calls.has('quota exhausted')) {
                    calls.add('rate limited');
                    return new Response(null, { status: 429, headers: { 'Retry-After': '1' } });
                }
                if (calls.has('partial data') && symbol === 'PEP' && endpoint === 'quote') {
                    return new Response(null, { status: 403 });
                }
            }
            if (calls.has('dashboard outage')) return new Response(null, { status: 403 });
            if (endpoint === 'symbol' && calls.has('directory outage')) {
                calls.add('directory denied');
                return new Response(null, { status: 503 });
            }
            if (endpoint === 'company-news' && symbol === 'ORCL') {
                calls.add('company feed denied');
                return new Response(null, { status: 403 });
            }
            if (symbol === 'OUTAGE') return new Response(null, { status: 503 });
            if (endpoint === 'quote') {
                quoteRequests.push(symbol);
                const t = Math.floor(Date.now() / 1000);
                if (symbol === 'WFC') return Response.json({ c: 90, pc: 100, o: 98, h: 101, l: 89, t: t - 3600 });
                if (symbol === 'HSBC') return Response.json({ c: 42, o: 40, h: 44, l: 39, pc: 0, t });
                if (symbol === 'C' && !calls.has('retry quotes')) return Response.json({ c: 0, t: 0 });
            }
            if (endpoint === 'search') {
                const query = url.searchParams.get('q').toUpperCase();
                if (query === 'NVIDIA') return new Response(null, { status: 403 });
                if (query === 'NVDA' || query === 'APPLE') {
                    calls.add('slow ' + query);
                    await delay(800);
                }
                const stocks = [
                    { symbol: 'NVDA', description: 'NVIDIA Corporation' },
                    { symbol: 'AAPL', description: 'Apple Inc.' },
                    { symbol: 'JPM.DE', description: 'Fixture Bank Europe' },
                    { symbol: ' jpm ', description: 'Fixture Bank', exchange: 'NYSE' },
                    { symbol: 'JPM', description: 'Duplicate' },
                ];
                return Response.json({ result: stocks.filter(stock =>
                    stock.symbol.trim().startsWith(query) || stock.description.toUpperCase().startsWith(query)) });
            }
            const data = {
                symbol: ['AAPL', 'MSFT', 'META', 'AMZN', 'WMT', 'JPM', 'BAC', 'V', 'KO', 'PEP'].map(symbol => ({ symbol, currency: 'USD' })),
                profile2: { ticker: symbol, name: symbol === 'NVDA' ? longCompany : 'Fixture Bank', currency: 'USD',
                    exchange: ['JPM', 'BAC', 'V'].includes(symbol) ? 'NEW YORK STOCK EXCHANGE, INC.' : 'NASDAQ NMS - GLOBAL MARKET',
                    finnhubIndustry: ['JPM', 'BAC'].includes(symbol) ? 'Banks' : 'Other',
                    marketCapitalization: symbol === 'JPM' ? 125000 : 1000 },
                quote: { c: symbol === 'BAC' ? 99 : 100, pc: 100, dp: symbol === 'BAC' ? -1 : 0,
                    d: symbol === 'BAC' ? -1 : 0, o: 98, h: 101, l: 97,
                    t: Math.floor(Date.now() / 1000) - (symbol === 'AAPL' ? 86400 : 0) },
                metric: { symbol, metric: { peTTM: 12 } },
                'company-news': [{ headline: symbol + ' wins a contract', related: symbol, summary: 'New business for ' + symbol + '.',
                    url: 'https://example.invalid/article', datetime: Math.floor(Date.now() / 1000) },
                    { headline: 'Invalid destination', summary: 'Discard this row', datetime: Math.floor(Date.now() / 1000),
                        url: 'https://example.invalid/undefined/news' }],
                news: [
                    { headline: longHeadline, summary: 'Industry update', url: 'https://wire.example.invalid/industry',
                        datetime: Math.floor(Date.now() / 1000) - 3600 },
                    { headline: 'Fixture market story', source: 'Fixture Publisher', summary: 'Market update',
                        datetime: Math.floor(Date.now() / 1000), url: storyUrl },
                    ...[
                        ['Duplicate market story', 'https://publisher.example.invalid/markets/story?article=42&edition=us&gclid=duplicate'],
                        ['Broken widget story', 'https://tradingview-widget.com/embed-widget/timeline/undefined/news/example'],
                        ['Malformed market story', 'https:///publisher.example.invalid/markets/story-other'],
                        ['Nested destination', 'https://publisher.example.invalid/[story](https://example.invalid/news)'],
                    ].map(([headline, url]) => ({ headline, url, summary: 'Market update',
                        datetime: Math.floor(Date.now() / 1000) - 1 })),
                ],
                earnings: { earningsCalendar: [tomorrow] },
            };
            return Response.json(data[endpoint] ?? []);
        }
        if (url.hostname === 'generativelanguage.googleapis.com') {
            const prompt = JSON.parse(options.body).contents[0].parts[0].text;
            if (!prompt.startsWith('Classify')) {
                calls.add('AI outage');
                return new Response(null, { status: 503 });
            }
            calls.add('sentiment');
            const items = JSON.parse(prompt.split('\n').at(-1)).map(({ id, symbol }) =>
                ({ id, symbol, label: 'positive', evidence: headline }));
            // AAPL deliberately receives JPM evidence. The UI must reject the attribution.
            if (items.some(item => item.symbol === 'AAPL')) calls.add('invalid evidence');
            if (items.some(item => item.symbol === 'NVDA')) {
                calls.add('scoring unavailable');
                return new Response(null, { status: 503 });
            }
            return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ items }) }] } }] });
        }
        calls.add('unexpected');
        throw new Error('Unexpected provider');
    };
    return calls;
}

async function exerciseDashboard(page, calls) {
    const retry = page.getByRole('button', { name: 'Retry market data' });
    await retry.waitFor();
    assert.equal(await retry.count(), 1);
    await page.getByText('Market data is temporarily unavailable.').waitFor();
    const stories = page.getByRole('region', { name: 'Top Stories' });
    await stories.getByText('Market news is temporarily unavailable.').waitFor();
    // Signup can render the failed dashboard more than once. Give the retry
    // its own 55-request window so the mail fixtures run with predictable quotas.
    await delay(61000);
    calls.delete('dashboard outage');
    calls.add('directory outage');
    await retry.click();
    const table = page.getByRole('table', { name: 'Selected US stocks' });
    const jpm = table.getByRole('row', { name: /JPM/ });
    await jpm.getByRole('cell', { name: '$125.00B' }).waitFor();
    await jpm.getByText('$100.00', { exact: true }).waitFor();
    await jpm.getByText('Fixture Bank').waitFor();
    await jpm.getByText('0.00%', { exact: true }).waitFor();
    assert.deepEqual(await table.evaluate(el => {
        const style = getComputedStyle(el);
        return [style.backgroundColor, style.fontVariantNumeric, style.backdropFilter];
    }), ['rgb(16, 27, 41)', 'tabular-nums', 'none']);
    const color = cell => cell.evaluate(el => getComputedStyle(el).color);
    assert.equal(await color(jpm.getByText('0.00%', { exact: true })), 'rgb(196, 212, 229)');
    assert.equal(await color(table.getByText('−1.00%', { exact: true })), 'rgb(255, 132, 146)');
    const apple = table.getByRole('row', { name: /AAPL/ });
    await apple.getByText('Stale').waitFor();
    const time = apple.locator('time');
    assert.equal(await time.getAttribute('aria-label'), (await time.getAttribute('datetime')).slice(0, 19).replace('T', ' ') + ' UTC');
    assert.match(await time.innerText(), /UTC$/);
    assert.ok(calls.has('directory denied'));
    assert.equal(await table.locator('tbody tr').count(), 8);
    assert.equal(await table.getByRole('cell', { name: '$1.00B', exact: true }).count(), 7);
    assert.equal(await table.getByLabel('Unavailable').count(), 0);
    assert.equal(await table.getByText('Quote unavailable').count(), 0);
    await page.getByLabel('Industry').selectOption({ label: 'Banks' });
    await page.getByText('2 of 8').waitFor();
    await page.getByLabel('Daily move').selectOption({ label: 'Flat' });
    await page.getByText('1 of 8').waitFor();
    await page.getByLabel('Market cap').selectOption({ label: 'Under $100B' });
    await page.getByText('0 of 8').waitFor();
    await page.getByText('No stocks match these filters.').waitFor();
    await page.getByLabel('Daily move').selectOption({ label: 'Down' });
    await table.getByText('−1.00%', { exact: true }).waitFor();
    const reset = page.getByRole('button', { name: 'Reset', exact: true });
    await reset.press('Enter');
    await page.getByText('8 of 8').waitFor();
    await page.getByLabel('Sort by').selectOption({ label: 'Biggest loss' });
    assert.equal(await table.getByRole('link').first().innerText(), 'BAC');
    await reset.press('Enter');
    assert.equal(await table.getByRole('link').first().innerText(), 'AAPL');
    console.log('Dashboard outage recovery, numeric cells, UTC freshness and filter counts passed');

    const article = stories.getByRole('link', { name: 'Fixture market story', exact: true });
    await article.waitFor();
    const headlines = stories.getByRole('link');
    assert.deepEqual(await headlines.allTextContents(), ['Fixture market story', longHeadline]);
    assert.equal(await stories.getByRole('link', { name: 'Fixture market story', exact: true }).count(), 1);
    assert.equal(await article.evaluate(el => document.getElementById(el.getAttribute('aria-describedby')).textContent),
        'Opens in a new tab');
    assert.equal(await article.getAttribute('href'), storyUrl);
    assert.equal(await article.getAttribute('target'), '_blank');
    assert.equal(await article.getAttribute('rel'), 'noopener noreferrer');
    assert.equal(await page.locator('script[src$="/timeline.js"]').count(), 0);
    await stories.getByText('Market news via Finnhub').waitFor();
    await stories.getByText(/Fixture Publisher/).waitFor();
    await stories.getByText('wire.example.invalid').waitFor();
    const dates = await stories.locator('time').evaluateAll(times => times.map(time => Date.parse(time.dateTime)));
    assert.ok(dates.length === 2 && dates.every(Number.isFinite) && dates[0] > dates[1]);
    const requests = newsRequests;
    await page.setViewportSize({ width: 320, height: 640 });
    await page.getByRole('link', { name: 'News', exact: true }).press('Enter');
    await stories.and(page.locator(':focus')).waitFor();
    await page.keyboard.press('Tab');
    await article.and(page.locator(':focus-visible')).waitFor();
    assert.ok(await headlines.last().evaluate(el => el.scrollWidth <= el.clientWidth &&
        el.firstElementChild.scrollHeight <= el.firstElementChild.clientHeight && el.getBoundingClientRect().right <= innerWidth));
    assert.ok(await stories.evaluate(el => el.getBoundingClientRect().bottom <=
        document.getElementById('market-charts').getBoundingClientRect().top));
    await page.setViewportSize({ width: 1280, height: 720 });
    assert.deepEqual(await headlines.allTextContents(), ['Fixture market story', longHeadline]);
    assert.equal(newsRequests, requests);

    const context = page.context();
    const intercept = async route => {
        if (route.request().url() === storyUrl) return route.fulfill({ body: 'Publisher fixture' });
        return route.abort();
    };
    const external = url => url.origin !== new URL(page.url()).origin;
    await context.route(external, intercept);
    try {
        const [tab] = await Promise.all([context.waitForEvent('page'), article.press('Enter')]);
        try {
            await tab.getByText('Publisher fixture').waitFor();
            assert.equal(tab.url(), storyUrl);
            assert.equal(await tab.evaluate(() => window.opener === null), true);
        } finally {
            await tab.close();
        }
    } finally {
        await context.unroute(external, intercept);
    }
    console.log('Top Stories attribution, deduplication, rendered URL and intercepted publisher tab passed');
    await exerciseQuotes(page, calls);
    calls.delete('directory outage');
}

async function exerciseQuotes(page, calls) {
    const panel = page.getByRole('region', { name: 'Market quotes', exact: true });
    const table = name => panel.getByRole('table', { name: name + ' quotes' });
    const row = name => panel.getByRole('row', { name });
    const values = async name => (await row(name).getByRole('cell').allTextContents()).slice(0, 7);
    await panel.scrollIntoViewIfNeeded();
    // Layout shifts can expose the lazy panel during the simulated dashboard
    // outage. Its independent retry must still satisfy every request count.
    const unavailable = panel.getByText('Quotes unavailable. Try again later.');
    await table('Financial').or(unavailable).waitFor();
    if (await unavailable.isVisible()) {
        assert.equal(quoteRequests.length, 8);
        await panel.getByRole('button', { name: 'Retry' }).click();
        console.log('Retried independently unavailable Financial panel after dashboard recovery');
    }
    await table('Financial').waitFor();
    await row(/JPMorgan/).getByText('USD', { exact: true }).waitFor();
    assert.deepEqual(await values(/JPMorgan/), ['$100.00USD', '0.00%', '0.00', '98.00', '101.00', '97.00', '100.00']);
    assert.deepEqual(await values(/Wells Fargo/), ['$90.00USD', '−10.00%', '−10.00', '98.00', '101.00', '89.00', '100.00']);
    assert.deepEqual(await values(/Hsbc/), ['$42.00USD', '—', '—', '40.00', '44.00', '39.00', '—']);
    await row(/Wells Fargo/).getByText('Stale').waitFor();
    await row(/Citigroup/).getByText('Quote unavailable').waitFor();
    await panel.getByText('Some values are unavailable.').waitFor();
    assert.deepEqual(quoteRequests.slice(8).sort(), ['C', 'HSBC', 'MA', 'WFC']);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth));
    const wells = row(/Wells Fargo/);
    await wells.getByText('−10.00%').waitFor();
    await wells.locator('time').waitFor();
    await wells.locator('summary').press('Enter');
    await wells.locator('details').getByText('89.00').waitFor();
    await wells.locator('summary').press('Enter');
    for (let i = 0; i < 3; i++) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await panel.scrollIntoViewIfNeeded();
    }
    assert.equal(quoteRequests.length, 12);
    calls.add('retry quotes');
    await panel.getByRole('button', { name: 'Retry' }).click();
    await row(/Citigroup/).getByText('$100.00').first().waitFor();
    assert.equal(quoteRequests.length, 13);
    const dashboard = page.url().split('#')[0];
    const offline = route => route.request().headers()['next-action']
        ? route.abort('internetdisconnected') : route.fallback();
    await page.route(dashboard, offline);
    try {
        await panel.getByRole('button', { name: 'Technology' }).press('Enter');
        await panel.getByText('Quotes unavailable. Try again later.').waitFor();
        assert.equal(await panel.getByRole('table').count(), 0);
    } finally {
        await page.unroute(dashboard, offline);
    }
    await panel.getByRole('button', { name: 'Retry' }).click();
    await table('Technology').waitFor();
    assert.equal(quoteRequests.length, 16);
    for (const [group, count] of [['Services', 18], ['Financial', 18]]) {
        await panel.getByRole('button', { name: group }).press('Enter');
        await table(group).waitFor();
        assert.equal(quoteRequests.length, count);
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    console.log('Grouped quotes passed. Extra fetches: Financial 4, scroll 0, retry 1, Technology 3, Services 2, revisit 0');
}

async function checkBrand(page, href, size) {
    const link = page.getByRole('link', { name: 'StockSense AI', exact: true });
    assert.equal(await link.count(), 1);
    assert.equal(await link.getAttribute('href'), href);
    const mark = link.locator('svg');
    assert.equal(await mark.getAttribute('aria-hidden'), 'true');
    assert.deepEqual(await mark.evaluate(el => {
        const box = el.getBoundingClientRect();
        return [box.width, box.height, el.querySelectorAll('rect').length];
    }), [size, size, 6]);
    assert.equal(await mark.evaluate(el => el.hasAttribute('id') || !!el.querySelector('[id], image, title')), false);
}

async function exercisePassword(page, autocomplete) {
    const input = page.locator('#password');
    const original = await input.elementHandle();
    const show = page.getByRole('button', { name: 'Show password', exact: true });
    const hide = page.getByRole('button', { name: 'Hide password', exact: true });
    assert.equal(await page.locator('form button[aria-label$="password"]').count(), 1);
    assert.equal(await show.getAttribute('type'), 'button');
    assert.equal(await input.getAttribute('type'), 'password');
    assert.equal(await input.getAttribute('autocomplete'), autocomplete);
    await input.fill('fixture-only-');
    await input.evaluate(el => el.setSelectionRange(2, 6));
    await show.click();
    assert.ok(await input.evaluate((el, initial) =>
        el === initial && el === document.activeElement && el.type === 'text' &&
        el.selectionStart === 2 && el.selectionEnd === 6, original));
    await hide.click();
    await input.press('Tab');
    await show.and(page.locator(':focus-visible')).waitFor();
    await page.keyboard.press('Space');
    await hide.and(page.locator(':focus-visible')).waitFor();
    await page.keyboard.press('Enter');
    assert.equal(await input.getAttribute('type'), 'password');
    await input.press('End');
    await page.keyboard.type('password');
    assert.ok(await input.evaluate(el => el.name === 'password' && el.value === 'fixture-only-password'));
}

async function chooseAppearance(page, name, mobile = false) {
    await page.getByRole('button', { name: mobile ? 'Navigation menu' : 'Appearance', exact: true }).click();
    await page.getByRole('menuitemradio', { name, exact: true }).click();
    await page.getByRole('menu').waitFor({ state: 'hidden' });
}

async function expectPalette(page, theme) {
    await page.waitForFunction(value => document.documentElement.dataset.theme === value &&
        getComputedStyle(document.documentElement).colorScheme === value, theme);
}

export async function exerciseAppearance(browser, base) {
    const page = await browser.newPage({ colorScheme: 'light' });
    page.setDefaultTimeout(15000);
    await page.route('**/*', route => route.request().url().startsWith(base + '/') ? route.continue() : route.abort());
    let errors = 0;
    page.on('pageerror', () => errors++);
    page.on('console', msg => {
        if (/hydrat|Minified React error #4(18|23|25)/i.test(msg.text())) errors++;
    });
    // Sample the palette as soon as the page shell appears, before client effects can correct it.
    await page.addInitScript(() => {
        const observer = new MutationObserver(() => {
            if (!document.querySelector('header, main')) return;
            window.firstPalette = getComputedStyle(document.documentElement).colorScheme;
            observer.disconnect();
        });
        observer.observe(document, { childList: true, subtree: true });
    });
    const trigger = page.getByRole('button', { name: 'Appearance', exact: true });
    const option = name => page.getByRole('menuitemradio', { name, exact: true });
    try {
        await page.goto(base + '/');
        assert.equal(await page.evaluate(() => window.firstPalette), 'dark');
        await page.waitForFunction(() => Object.keys(document.querySelector('header button') ?? {}).some(key => key.startsWith('__reactProps')));
        await trigger.press('Enter');
        await option('Dark').and(page.locator(':focus')).waitFor();
        assert.equal(await option('Dark').getAttribute('aria-checked'), 'true');
        await page.keyboard.press('ArrowDown');
        await option('Light').and(page.locator(':focus')).waitFor();
        await page.keyboard.press('Enter');
        await expectPalette(page, 'light');
        await page.reload();
        assert.equal(await page.evaluate(() => window.firstPalette), 'light');
        await page.emulateMedia({ colorScheme: 'dark' });
        await trigger.press('Enter');
        assert.equal(await option('Light').getAttribute('aria-checked'), 'true');
        await page.keyboard.press('Escape');
        await trigger.and(page.locator(':focus')).waitFor();
        await expectPalette(page, 'light');
        for (const width of [1440, 768, 390, 320]) {
            await page.setViewportSize({ width, height: 640 });
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
            assert.equal(await trigger.isVisible(), width >= 768);
        }
        await chooseAppearance(page, 'System', true);
        await expectPalette(page, 'dark');
        await page.emulateMedia({ colorScheme: 'light' });
        await expectPalette(page, 'light');
        await page.getByRole('link', { name: 'Sign in', exact: true }).click();
        await page.locator('#email').waitFor();
        await expectPalette(page, 'light');
        assert.equal(await page.evaluate(() => localStorage.getItem('stocksense-appearance')), 'system');
        await page.emulateMedia({ colorScheme: 'dark' });
        await expectPalette(page, 'dark');
        await chooseAppearance(page, 'Light');
        await expectPalette(page, 'light');
        await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
            configurable: true, get() { throw new DOMException('Blocked', 'SecurityError'); },
        }));
        await page.reload();
        assert.equal(await page.evaluate(() => window.firstPalette), 'dark');
        await expectPalette(page, 'dark');
        await chooseAppearance(page, 'Light');
        await expectPalette(page, 'light');
        assert.equal(errors, 0, 'Unexpected browser or hydration error');
        console.log('Appearance first render, reload, keyboard, mobile, OS changes, navigation and blocked storage passed');
    } finally {
        await page.close();
    }
}

async function checkGuestHeader(page, base) {
    const header = page.locator('header');
    const search = header.getByRole('button', { name: 'Search', exact: true });
    const menu = header.getByRole('button', { name: 'Navigation menu' });
    const dialog = page.getByRole('dialog', { name: 'Search stocks' });
    const input = dialog.getByPlaceholder('Search stocks...');
    await page.waitForFunction(() => Object.keys(document.querySelector('header button') ?? {}).some(key => key.startsWith('__reactProps')));
    const height = (min, max) => header.evaluate((el, [min, max]) =>
        el.offsetHeight >= min && el.offsetHeight <= max && el.scrollWidth <= innerWidth, [min, max]);
    assert.ok(await height(56, 60));
    assert.equal(await search.count(), 1);
    assert.equal(await search.innerText(), '');
    await header.getByRole('link', { name: 'StockSense AI' }).press('Tab');
    await search.and(page.locator(':focus-visible')).waitFor();
    await page.keyboard.press('Tab');
    await header.getByRole('link', { name: 'Sign in' }).and(page.locator(':focus-visible')).waitFor();
    await page.keyboard.press('Tab');
    await menu.and(page.locator(':focus-visible')).waitFor();
    await page.keyboard.press('Enter');
    const item = name => page.getByRole('menuitem', { name, exact: true });
    assert.equal(await item('Markets').getAttribute('aria-current'), 'page');
    assert.equal(await item('Watchlist').getAttribute('href'), '/sign-in?intent=watchlist');
    assert.equal(await item('Create account').getAttribute('href'), '/sign-up');
    await page.keyboard.press('Escape');
    await menu.and(page.locator(':focus')).waitFor();

    let actions = 0;
    const count = request => { if (request.method() === 'POST') actions++; };
    page.on('request', count);
    await search.click();
    await input.and(page.locator(':focus')).waitFor();
    await dialog.getByText(/Featured stocks/).waitFor();
    await input.fill(' jpm ');
    await dialog.getByRole('option', { name: /JPM/ }).waitFor();
    await input.dispatchEvent('compositionstart');
    await input.fill(' nvidia ');
    await input.press('Enter');
    assert.equal(await dialog.getByRole('option').count(), 0);
    await input.dispatchEvent('compositionend');
    await dialog.getByRole('option', { name: /NVDA/ }).waitFor();
    await input.fill(' apple ');
    await dialog.getByRole('option', { name: /AAPL/ }).waitFor();
    assert.equal(await dialog.getByRole('option').count(), 1);
    await input.fill('UNKNOWN');
    await dialog.getByText('No results found').waitFor();
    await dialog.getByText(/featured stocks only/).waitFor();
    assert.equal(await dialog.getByRole('link', { name: 'Create account' }).getAttribute('href'), '/sign-up');
    await input.press('Escape');
    await search.and(page.locator(':focus')).waitFor();
    await page.setViewportSize({ width: 1280, height: 720 });
    assert.ok(await height(64, 72));
    assert.equal(await header.getByRole('link', { name: 'Markets' }).getAttribute('aria-current'), 'page');
    assert.equal(await header.getByRole('link', { name: 'Watchlist' }).getAttribute('href'), '/sign-in?intent=watchlist');
    assert.ok(await menu.isHidden());
    await search.hover();
    await page.getByRole('tooltip').waitFor();
    await page.keyboard.press('Control+k');
    await dialog.getByText(/Esc Close/).waitFor();
    assert.ok(await dialog.evaluate(el => el.offsetWidth <= 640));
    await input.press('Escape');
    await search.and(page.locator(':focus')).waitFor();
    await page.getByRole('tooltip').waitFor({ state: 'hidden' });
    await page.setViewportSize({ width: 320, height: 260 });
    await page.keyboard.press('Meta+k');
    await input.waitFor();
    const register = dialog.getByRole('link', { name: 'Create account' });
    assert.ok(await register.evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
    assert.ok(await dialog.getByRole('option').first().evaluate(el => {
        const row = el.getBoundingClientRect();
        const list = el.closest('[role=listbox]').getBoundingClientRect();
        return row.top >= list.top && row.bottom <= list.bottom && list.bottom <= innerHeight;
    }));
    await input.fill('nvda');
    assert.equal(await page.getByRole('dialog').count(), 1);
    await dialog.getByRole('option', { name: /NVDA/ }).waitFor();
    await input.press('Enter');
    await page.waitForURL(base + '/?symbol=NVDA');
    await dialog.waitFor({ state: 'hidden' });
    const focused = page.getByRole('region', { name: 'NVDA preview' }).and(page.locator(':focus'));
    await focused.waitFor();
    await page.reload();
    await focused.waitFor();
    await search.click();
    await dialog.getByRole('option', { name: /NVDA/ }).click();
    await focused.waitFor();
    page.off('request', count);
    assert.equal(actions, 0);
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(base + '/');
}

async function checkAccountForms(page, base) {
    const desktop = page.viewportSize();
    await page.setViewportSize({ width: 320, height: 568 });
    const response = await page.goto(base + '/');
    assert.equal(response.status(), 200);
    assert.equal(page.url(), base + '/');
    assert.match(response.headers()['cache-control'], /no-store/);
    assert.equal(await page.locator('header').count(), 1);
    assert.equal(await page.locator('[data-account-trigger]').count(), 0);
    assert.equal(await page.getByRole('region', { name: 'Selected US stocks' }).count(), 0);
    assert.equal(await page.getByRole('region', { name: 'Market quotes' }).count(), 0);
    await page.getByRole('heading', { name: 'Market news' }).waitFor();
    assert.equal(newsRequests, 0);
    assert.equal(await page.locator('.watchlist-news, #editorial').count(), 0);
    await page.getByRole('link', { name: 'News', exact: true }).press('Enter');
    await page.locator('#market-news:focus').waitFor();
    await page.keyboard.press('Tab');
    await page.getByRole('link', { name: 'Read market news on Nasdaq' }).and(page.locator(':focus-visible')).waitFor();
    await checkGuestHeader(page, base);
    await page.getByRole('link', { name: /NVDA/ }).click();
    await page.waitForURL(base + '/?symbol=NVDA');
    const preview = page.getByRole('region', { name: 'NVDA preview' });
    assert.equal(await preview.getByText('Save to watchlist').getAttribute('href'), '/sign-in?intent=save&symbol=NVDA');
    assert.equal(await preview.getByText('Set alert').getAttribute('href'), '/sign-in?intent=alert&symbol=NVDA');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.goto(base + '/?symbol=NVDA&symbol=AAPL');
    assert.equal(await page.getByRole('region', { name: /preview/ }).count(), 0);
    for (const path of ['/watchlist', '/notifications', '/stocks/NVDA', '/admin']) {
        await page.goto(base + path);
        await page.waitForURL(base + '/sign-in');
        assert.equal(await page.locator('[data-account-trigger]').count(), 0);
    }
    await page.getByRole('link', { name: 'Back to markets' }).click();
    await page.waitForURL(base + '/');
    await page.getByRole('link', { name: 'Sign in', exact: true }).click();
    await page.waitForURL(base + '/sign-in');
    await page.waitForFunction(() => Object.keys(document.querySelector('form') ?? {}).some(key => key.startsWith('__reactProps')));
    const submit = page.locator('form button[type="submit"]');
    await submit.click();
    await page.locator('#email-error').waitFor();
    await page.locator('#password-error').waitFor();
    await page.fill('#email', 'missing@example.invalid');
    await page.fill('#password', 'fixture-only-password');
    let requests = 0;
    const pending = Promise.withResolvers();
    const holdSignIn = async route => {
        if (route.request().method() === 'POST') {
            requests++;
            await pending.promise;
        }
        await route.fallback();
    };
    await page.route(base + '/sign-in', holdSignIn);
    await submit.click();
    try {
        await page.locator('form [role="status"]').filter({ hasText: 'Signing in' }).waitFor({ state: 'attached' });
        assert.ok(await submit.isDisabled());
        await page.locator('form').evaluate(form => form.requestSubmit());
    } finally {
        pending.resolve();
    }
    await page.getByRole('alert').filter({ hasText: 'Could not sign in. Check your email and password and try again.' }).waitFor();
    await page.unroute(base + '/sign-in', holdSignIn);
    assert.equal(requests, 1);
    assert.equal(await page.inputValue('#email'), 'missing@example.invalid');
    assert.ok(await page.locator('#password').evaluate(el => el.value === 'fixture-only-password'));
    assert.ok(await submit.isEnabled());
    await page.getByRole('link', { name: 'Create account' }).click();
    await page.fill('#fullName', 'Long fixture name '.repeat(5));
    assert.equal(await page.locator('#fullName').getAttribute('aria-describedby'), 'fullName-hint');
    assert.equal(await page.locator('#password').getAttribute('aria-describedby'), 'password-hint');
    assert.equal(await page.getByRole('heading').count(), 1);
    assert.ok(await page.locator('aside').isHidden());
    assert.ok(await page.locator('form input:not([type=checkbox])').evaluateAll(inputs =>
        inputs.every(input => getComputedStyle(input).fontSize === '16px')));
    await page.locator('#country').click();
    await page.getByRole('combobox', { name: 'Search countries' }).fill('South Georgia');
    await page.getByRole('option', { name: /South Georgia/ }).click();
    assert.match(await page.locator('#country').innerText(), /South Georgia/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize(desktop);
}

export async function account(browser, base, name, subscribe, calls) {
    const page = await browser.newPage();
    await page.route('**/*', route => route.request().url().startsWith(base + '/') ? route.continue() : route.abort());
    page.setDefaultTimeout(15000);
    if (calls) {
        await checkAccountForms(page, base);
        await page.goto(base + '/sign-up');
    } else {
        await page.goto(base + '/?symbol=NVDA');
        await page.getByRole('link', { name: 'Save to watchlist' }).click();
        await page.getByRole('link', { name: 'Create account' }).click();
        await page.waitForURL(base + '/sign-up?intent=save&symbol=NVDA');
    }
    await page.waitForFunction(() => Object.keys(document.querySelector('form') ?? {}).some(key => key.startsWith('__reactProps')));
    if (calls) {
        await checkBrand(page, '/', 40);
        assert.ok(await page.locator('aside svg[aria-hidden="true"][width="160"]').isVisible());
        const icon = await page.locator('link[rel="icon"][type="image/svg+xml"]').evaluate(async link => {
            const image = new Image();
            image.src = link.href;
            await image.decode();
            return new URL(image.src).pathname;
        });
        assert.equal(icon, '/icon.svg');
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.getByRole('link', { name: 'StockSense AI' }).focus();
        await page.keyboard.press('Tab');
        await page.getByRole('button', { name: 'Appearance' }).and(page.locator(':focus-visible')).waitFor();
        await page.keyboard.press('Tab');
        assert.deepEqual(await page.locator('#fullName:focus-visible').evaluate(el => {
            const style = getComputedStyle(el);
            return [style.outlineStyle, style.outlineWidth, style.outlineColor, style.transitionDuration];
        }), ['solid', '2px', 'rgb(83, 227, 194)', '0s']);
        const submit = page.locator('form button[type="submit"]');
        assert.deepEqual(await submit.evaluate(el => {
            const style = getComputedStyle(el);
            return [style.backgroundColor, style.color];
        }), ['rgb(83, 227, 194)', 'rgb(8, 14, 23)']);
        await page.emulateMedia({ reducedMotion: 'no-preference' });
    }
    await page.fill('#fullName', name);
    await page.fill('#email', name + '@example.invalid');
    await exercisePassword(page, 'new-password');
    if (calls) {
        const country = page.getByRole('combobox', { name: 'Country', exact: true });
        await country.press('Enter');
        await page.getByRole('combobox', { name: 'Search countries' }).waitFor();
        await page.keyboard.press('Escape');
        await country.and(page.locator(':focus-visible')).waitFor();
        for (const name of ['Investment Goals', 'Risk Tolerance', 'Preferred Industry']) {
            const trigger = page.getByRole('combobox', { name, exact: true });
            await trigger.press('Enter');
            await page.getByRole('listbox').waitFor();
            await page.keyboard.press('Escape');
            await trigger.and(page.locator(':focus-visible')).waitFor();
        }
    }
    if (subscribe) {
        for (const field of ['dailyNews', 'earnings', 'alerts']) await page.check('input[name="' + field + '"]');
    }
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    if (!calls) {
        await page.waitForURL(base + '/stocks/NVDA?intent=save');
        await page.getByRole('button', { name: 'Save to watchlist' }).and(page.locator(':focus')).waitFor();
        assert.equal(await page.getByRole('link', { name: 'Back to markets' }).getAttribute('href'), '/');
        await page.getByRole('link', { name: 'StockSense AI' }).click();
    }
    await page.waitForURL(base + '/');
    if (calls) await exerciseDashboard(page, calls);
    await page.reload();
    await page.getByRole('region', { name: 'Selected US stocks' }).waitFor();
    if (calls) await checkBrand(page, '/', 32);
    await page.goto(base + '/admin');
    await page.getByText(/could not be found/i).waitFor();
    assert.equal(await page.getByText('Dashboard catalog').count(), 0);
    return page;
}

export async function exerciseSearch(page, base, calls) {
    await page.goto(base + '/');
    await page.getByText('8 of 8').waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    const search = page.getByRole('button', { name: 'Search', exact: true });
    assert.equal(await search.count(), 1);
    await page.getByRole('button', { name: 'Navigation menu' }).click();
    assert.equal(await page.getByRole('menuitem', { name: 'Watchlist' }).getAttribute('href'), '/watchlist');
    await page.keyboard.press('Escape');
    await search.click();
    const dialog = page.getByRole('dialog', { name: 'Search stocks' });
    const input = dialog.getByPlaceholder('Search stocks...');
    await input.waitFor();
    assert.equal(await page.getByRole('dialog').count(), 1);
    await input.fill('NVDIA');
    await dialog.getByText('No results found').waitFor();
    assert.equal(await input.inputValue(), 'NVDIA');
    await input.fill('NVIDIA');
    await dialog.getByText(/Known stock matches/).waitFor();
    await dialog.getByRole('option', { name: /NVDA/ }).waitFor();

    await input.fill('NVDA');
    for (let i = 0; !calls.has('slow NVDA') && i < 100; i++) await delay(20);
    assert.ok(calls.has('slow NVDA'));
    await input.fill('');
    assert.equal(await dialog.getByRole('option', { name: /NVDA/ }).count(), 0);
    await input.fill(' aapl ');
    await dialog.getByRole('option', { name: /AAPL/ }).waitFor();
    assert.equal(await dialog.getByRole('option', { name: /NVDA/ }).count(), 0);
    await input.fill('Apple');
    for (let i = 0; !calls.has('slow APPLE') && i < 100; i++) await delay(20);
    assert.ok(calls.has('slow APPLE'));
    await input.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await search.and(page.locator(':focus')).waitFor();
    await delay(1000);
    assert.equal(await dialog.count(), 0);

    await page.keyboard.press('Control+k');
    await input.waitFor();
    await page.keyboard.press('Meta+k');
    await dialog.waitFor({ state: 'hidden' });
    await page.keyboard.press('Meta+k');
    await input.waitFor();
    let offline = false;
    const simulateOffline = async route => {
        if (offline && route.request().method() === 'POST' && route.request().headers()['next-action']) {
            offline = false;
            await route.abort('internetdisconnected');
        } else await route.fallback();
    };
    await page.route(base + '/', simulateOffline);
    try {
        await dialog.getByText(/Popular stocks/).waitFor();
        offline = true;
        await input.fill(' jpm ');
        await dialog.getByText('Could not reach search.').waitFor();
        await dialog.getByRole('button', { name: 'Retry search' }).click();
        await dialog.getByText('Search results (2)').waitFor();
        assert.match(await dialog.getByRole('option').first().innerText(), /\bJPM \|/);
        assert.equal(await page.getByRole('dialog').count(), 1);
        await input.press('ArrowDown');
        await input.press('ArrowUp');
        await input.press('Enter');
        await page.waitForURL(base + '/stocks/JPM');
        await dialog.waitFor({ state: 'hidden' });
    } finally {
        await page.unroute(base + '/', simulateOffline);
        await page.setViewportSize({ width: 1280, height: 720 });
    }
}

export async function exerciseWidgets(page, base) {
    const scripts = 'https://s3.tradingview.com/external-embedding/embed-widget-*.js';
    let blocked = true;
    let requests = 0;
    await page.route(scripts, async route => {
        requests++;
        const url = route.request().url();
        if (blocked && url.endsWith('symbol-profile.js')) return route.abort();
        await route.fulfill({ contentType: 'application/javascript', body: `
            (() => {
                const script = document.currentScript;
                const host = script.parentElement;
                const settings = JSON.parse(script.textContent);
                const palette = document.documentElement.dataset.theme;
                if (!['light', 'dark'].includes(palette) || (settings.theme ?? settings.colorTheme) !== palette) throw new Error('Unexpected chart theme');
                const frame = document.createElement('iframe');
                frame.dataset.theme = palette;
                frame.dataset.symbol = settings.symbol;
                frame.dataset.script = script.src.split('/').pop();
                frame.setAttribute('sandbox', '');
                frame.srcdoc = '<p>Internal provider error</p>';
                const detail = /(?:technical-analysis|symbol-profile|financials)[.]js$/.test(script.src);
                // Detail embeds deliberately omit dimensions (browser default 300 x 150).
                if (!detail) frame.height = settings.height;
                setTimeout(() => {
                    const wrapper = document.createElement('div');
                    wrapper.append(frame);
                    host.firstElementChild.append(wrapper);
                }, script.src.endsWith('financials.js') ? 1200 : 100);
            })();
        ` });
    });
    const panel = name => page.getByRole('region', { name, exact: true });
    async function reveal(name) {
        const region = panel(name);
        await region.scrollIntoViewIfNeeded();
        await region.locator('iframe').waitFor();
    }
    async function checkSizes(id) {
        const [exchange, ticker] = id.split(':');
        const heading = page.getByRole('heading', { level: 1 });
        await heading.getByText(ticker, { exact: true }).waitFor();
        if (ticker === 'NVDA') await heading.filter({ hasText: longCompany }).waitFor();
        const sizes = [['Technical analysis', 450], ['Company profile', 440], ['Financials', 500]];
        for (const name of ['Symbol info', 'Baseline chart', ...sizes.map(([name]) => name)]) await reveal(name);
        await panel('Financials').locator('iframe[data-symbol="' + id + '"]').waitFor();
        const mounted = requests;
        for (const width of [320, 390, 768, 1440]) {
            await page.setViewportSize({ width, height: 900 });
            assert.equal(await page.locator('iframe').count(), 6);
            assert.equal(await page.locator('.tradingview-widget-container').count(), 6);
            assert.equal(await page.locator('.tradingview-widget-container script').count(), 6);
            assert.equal(await page.locator('iframe[data-symbol="' + id + '"]').count(), 6);
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
            for (const [name, height] of sizes) {
                const region = panel(name);
                assert.equal(await region.locator('script').count(), 1);
                const frame = region.locator('iframe');
                const dimensions = await frame.evaluate(el => {
                    const boxes = [];
                    const section = el.closest('section[aria-label]');
                    for (let node = el; node !== section; node = node.parentElement) {
                        const box = node.getBoundingClientRect();
                        boxes.push([parseFloat(getComputedStyle(node).height), box.height, box.width, box.left, box.right]);
                    }
                    return boxes;
                });
                const label = id + ' ' + width + 'px ' + name + ' ' + JSON.stringify(dimensions);
                assert.ok(await frame.evaluate(el => el.clientHeight >= el.getBoundingClientRect().height - 4 &&
                    el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })), label);
                assert.ok(dimensions.length >= 5, label);
                for (const [computed, actual, w, left, right] of dimensions) {
                    assert.equal(computed, height, label);
                    assert.equal(actual, height, label);
                    assert.ok(w > 250 && Math.abs(w - dimensions.at(-1)[2]) < 1 && left >= 0 && right <= width, label);
                }
                const link = region.getByRole('link');
                assert.equal(await link.getAttribute('href'), 'https://www.tradingview.com/symbols/' + exchange + '-' + ticker + '/');
                for (const control of [link, region.getByRole('button', { name: 'Retry ' + name })]) {
                    const box = await control.boundingBox();
                    assert.ok(box && box.x >= 0 && box.x + box.width <= width && box.height > 0, label);
                }
            }
            for (const chart of ['Candlestick chart', 'Baseline chart']) {
                assert.equal((await panel(chart).locator('iframe').boundingBox()).height, 600);
            }
            const plot = await panel('Candlestick chart').locator('iframe').boundingBox();
            const data = await panel('Company data').boundingBox();
            assert.ok(plot.x >= 16);
            if (width >= 1024) {
                assert.ok(plot.width > data.width && plot.x + plot.width <= data.x);
            } else {
                assert.ok(plot.width >= width - 64);
                const order = ['Candlestick chart', 'Symbol info', 'Company data', 'Recent company news',
                    'Gemini news sentiment', 'Research tools'];
                const boxes = await Promise.all(order.map(name => panel(name).boundingBox()));
                assert.ok(boxes.every((box, i) => !i || box.y >= boxes[i - 1].y + boxes[i - 1].height));
            }
            assert.equal(requests, mounted);
            console.log(id, width, 'verified frame and wrapper heights 450/440/500, controls and chart heights');
        }
    }
    await page.setViewportSize({ width: 390, height: 700 });
    const beforeResearch = quoteRequests.length;
    const invalid = await page.goto(base + '/stocks/NO%21');
    assert.equal(invalid.status(), 404);
    await page.getByRole('heading', { name: /could not be found/i }).waitFor();
    assert.equal(await page.getByRole('link', { name: 'Back to markets' }).getAttribute('href'), '/');
    assert.equal(await page.locator('.watchlist-btn, .tradingview-widget-container').count(), 0);
    await page.goto(base + '/stocks/AAPL');
    const main = panel('Candlestick chart');
    await panel('Company data').getByText('12.00', { exact: true }).waitFor();
    await panel('Company data').getByText('Quarterly current ratio').locator('..').getByText('Unavailable').waitFor();
    await main.locator('iframe[data-symbol="NASDAQ:AAPL"]').waitFor();
    const original = await main.locator('iframe').elementHandle();
    assert.equal(await panel('Financials').locator('script').count(), 0);
    await main.getByRole('button', { name: 'Help for Candlestick chart' }).press('Enter');
    await main.getByText(/If the panel is blank/).waitFor();
    await main.getByRole('button', { name: 'Help for Candlestick chart' }).press('Enter');
    const profile = panel('Company profile');
    await reveal('Technical analysis');
    await profile.scrollIntoViewIfNeeded();
    await profile.getByText('TradingView widget unavailable.').waitFor();
    assert.equal(await profile.locator('script, iframe').count(), 0);
    assert.ok(await original.evaluate(frame => frame.isConnected));
    await panel('Technical analysis').locator('iframe').waitFor();
    const technical = await panel('Technical analysis').locator('iframe').elementHandle();
    blocked = false;
    await profile.getByRole('button', { name: 'Retry Company profile' }).press('Enter');
    await profile.locator('iframe[data-symbol="NASDAQ:AAPL"]').waitFor();
    assert.ok(await technical.evaluate(frame => frame.isConnected));
    assert.ok(await original.evaluate(frame => frame.isConnected));
    await checkSizes('NASDAQ:AAPL');
    await page.getByText(/AAPL · unavailable · 0\/1 scored/).waitFor();
    await page.getByRole('link', { name: 'AAPL wins a contract' }).waitFor();
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const [symbol, id] of [['JPM', 'NYSE:JPM'], ['NVDA', 'NASDAQ:NVDA']]) {
        // Navigate while a delayed embed from the previous symbol is pending.
        await panel('Financials').getByRole('button', { name: 'Retry Financials' }).press('Enter');
        await page.keyboard.press('Control+k');
        await page.getByPlaceholder('Search stocks...').fill(symbol);
        await page.locator('[role="option"][data-value="' + symbol + '" i]').click();
        await page.waitForURL(base + '/stocks/' + symbol);
        await main.locator('iframe[data-symbol="' + id + '"]').waitFor();
        await profile.scrollIntoViewIfNeeded();
        await profile.locator('iframe[data-symbol="' + id + '"]').waitFor();
        await checkSizes(id);
    }
    await panel('Financials').locator('iframe[data-symbol="NASDAQ:NVDA"]').waitFor();
    await page.getByText(/NVDA · unavailable · 0\/1 scored/).waitFor();
    await panel('Gemini news sentiment').getByText(/could not score/).waitFor();
    await page.getByRole('link', { name: 'NVDA wins a contract' }).waitFor();
    const expected = [
        ['Symbol info', 'symbol-info'], ['Candlestick chart', 'advanced-chart'],
        ['Baseline chart', 'advanced-chart'], ['Technical analysis', 'technical-analysis'],
        ['Company profile', 'symbol-profile'], ['Financials', 'financials'],
    ];
    assert.equal(await page.locator('iframe').count(), expected.length);
    for (const [title, script] of expected) {
        const region = panel(title);
        const frame = region.locator('iframe');
        assert.equal(await frame.getAttribute('data-script'), 'embed-widget-' + script + '.js');
        assert.equal(await frame.getAttribute('data-theme'), 'dark');
        assert.equal(await frame.getAttribute('data-symbol'), 'NASDAQ:NVDA');
        assert.equal(await frame.getAttribute('sandbox'), '');
        assert.equal(await frame.getAttribute('title'), title + ' · TradingView');
        assert.equal(await region.getByRole('link').getAttribute('href'), 'https://www.tradingview.com/symbols/NASDAQ-NVDA/');
        assert.ok(await region.getByRole('button', { name: 'Retry ' + title }).isVisible());
    }
    await chooseAppearance(page, 'Light');
    for (const [title] of expected) {
        await reveal(title);
        await panel(title).locator('iframe[data-theme="light"]').waitFor();
    }
    const chart = await main.locator('iframe').elementHandle();
    const lightRequests = requests;
    await page.emulateMedia({ colorScheme: 'light' });
    await chooseAppearance(page, 'System');
    await expectPalette(page, 'light');
    assert.ok(await chart.evaluate(frame => frame.isConnected));
    assert.equal(requests, lightRequests);
    assert.equal(quoteRequests.length, beforeResearch);
    await page.goto(base + '/');
    for (const title of ['Market Overview', 'Stock Heatmap']) {
        await reveal(title);
        await panel(title).locator('iframe[data-theme="light"]').waitFor();
        const region = panel(title);
        assert.equal(await region.locator('iframe').count(), 1);
        assert.equal(await region.locator('script').count(), 1);
        assert.ok(await region.getByRole('button', { name: 'Retry ' + title }).isVisible());
        assert.ok(await region.getByRole('button', { name: 'Help for ' + title }).isVisible());
        assert.equal(await region.getByRole('link').getAttribute('rel'), 'noopener noreferrer');
    }
    await chooseAppearance(page, 'Dark');
    await expectPalette(page, 'dark');
    console.log('Deferred dashboard and stock panels, blocked profile, independent retry, delayed and opaque frames, AAPL/JPM/NVDA navigation passed');
}

export async function exerciseNotifications(page, base, db) {
    const user = await db.collection('user').findOne({ email: 'alice@example.invalid' });
    const userId = String(user._id);
    const occurrences = db.collection('alertOccurrences');
    const history = Array.from({ length: 30 }, (_, index) => ({
        _id: 'preference-fixture-' + index, userId, symbol: 'NVDA', direction: 'below', threshold: 3,
        kind: 'percent', price: 97, quotedAt: 1704067200 + index, status: 'suppressed',
    }));
    await occurrences.insertMany(history);
    try {
        await checkPreferences(page, base, db);
    } finally {
        await occurrences.deleteMany({ userId, _id: { $in: history.map(row => row._id) } });
    }
}

async function checkPreferences(page, base, db) {
    await page.setViewportSize({ width: 390, height: 600 });
    const account = page.getByRole('button', { name: 'Account menu' });
    const dialog = page.getByRole('dialog', { name: 'Notification preferences' });
    const labels = ['Daily market news', 'Earnings reminders', 'Stock alerts'];
    const keys = ['dailyNews', 'earnings', 'alerts'];
    const checkbox = (index, scope = dialog) => scope.getByRole('checkbox', { name: labels[index] });
    async function open(keyboard = false) {
        if (keyboard) {
            await account.focus();
            await account.press('Enter');
            await page.getByRole('menuitem', { name: 'Notification preferences' }).press('Enter');
        } else {
            await account.click();
            await page.getByRole('menuitem', { name: 'Notification preferences' }).click();
        }
        await checkbox(0).waitFor();
        assert.equal(await page.getByRole('dialog').count(), 1);
    }
    async function closed(url) {
        await dialog.waitFor({ state: 'hidden' });
        await page.waitForFunction(() => document.activeElement?.hasAttribute('data-account-trigger') &&
            getComputedStyle(document.body).pointerEvents !== 'none' &&
            !document.body.hasAttribute('data-scroll-locked'));
        assert.equal(page.url(), url);
    }

    await page.goto(base + '/');
    const filter = page.getByLabel('Daily move');
    await filter.selectOption({ label: 'Down' });
    await page.evaluate(() => window.scrollTo({ top: 120, behavior: 'instant' }));
    const scroll = await page.evaluate(() => scrollY);
    assert.ok(scroll > 0);
    await open(true);
    await dialog.getByText('Recent market alerts').waitFor();
    const close = dialog.getByRole('button', { name: 'Close', exact: true });
    for (const width of [320, 390, 768, 1440, 390]) {
        await page.setViewportSize({ width, height: 600 });
        const box = await dialog.boundingBox();
        assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= 600);
        assert.ok(await dialog.evaluate(node => {
            const list = node.querySelector('[role="region"]').getBoundingClientRect();
            const footer = node.querySelector('button[type="submit"].action').closest('form').getBoundingClientRect();
            return list.bottom <= footer.top + 1 && Math.abs(node.getBoundingClientRect().bottom - footer.bottom) < 10;
        }), 'The save controls must sit below the scrolling list at ' + width);
        assert.ok(await close.evaluate(el => {
            const r = el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }));
    }
    await page.setViewportSize({ width: 320, height: 568 });
    const region = dialog.getByRole('region', { name: 'Email choices and activity' });
    const oldest = dialog.locator('time[datetime="2024-01-01T00:00:00.000Z"]');
    await oldest.scrollIntoViewIfNeeded();
    assert.equal(await oldest.textContent(), '2024-01-01 00:00:00 UTC');
    assert.ok(await region.evaluate(node => node.scrollTop > 0 && node.scrollWidth <= node.clientWidth));
    for (const item of [close, dialog.getByRole('heading', { name: 'Notification preferences' }),
        dialog.getByRole('button', { name: 'Save preferences' }), dialog.getByRole('button', { name: 'Cancel' })]) {
        assert.ok(await item.evaluate(node => {
            const box = node.getBoundingClientRect();
            return box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth &&
                node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        }));
    }
    assert.equal(await dialog.getByRole('button', { name: /Brevo/ }).count(), 0);
    await page.setViewportSize({ width: 390, height: 600 });
    await dialog.getByText('Saving email choices does not activate schedules.').waitFor();
    await dialog.getByText(/Earnings reminders are configured/).waitFor();
    for (let index = 0; index < 8; index++) {
        await page.keyboard.press(index < 4 ? 'Tab' : 'Shift+Tab');
        assert.ok(await dialog.evaluate(node => node.contains(document.activeElement)));
    }
    const saved = await checkbox(0).isChecked();
    await checkbox(0).setChecked(!saved);
    await dialog.getByText('Unsaved changes', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await closed(base + '/');
    assert.equal(await filter.inputValue(), 'Down');
    assert.equal(await page.evaluate(() => scrollY), scroll);
    await open();
    assert.equal(await checkbox(0).isChecked(), saved);
    await checkbox(0).setChecked(!saved);
    await dialog.getByRole('button', { name: 'Cancel' }).press('Enter');
    await closed(base + '/');
    await open(true);
    assert.equal(await checkbox(0).isChecked(), saved);
    await page.mouse.click(3, 3);
    await closed(base + '/');

    for (const path of ['/stocks/JPM', '/watchlist']) {
        await page.goto(base + path);
        await open();
        await dialog.getByRole('button', { name: 'Close', exact: true }).click();
        await closed(base + path);
    }
    await page.goto(base + '/watchlist');
    await open();
    await checkbox(0).setChecked(!saved);
    const failSave = route => route.request().method() === 'POST' && route.request().headers()['next-action']
        ? route.abort('internetdisconnected') : route.fallback();
    await page.route(base + '/watchlist', failSave);
    await dialog.getByRole('button', { name: 'Save preferences' }).click();
    const retry = dialog.getByRole('button', { name: 'Retry saving preferences' });
    await retry.waitFor();
    assert.equal(await checkbox(0).isChecked(), !saved);
    await page.unroute(base + '/watchlist', failSave);
    await retry.click();
    await page.getByText('Notification preferences saved', { exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await closed(base + '/watchlist');
    await open();
    assert.equal(await checkbox(0).isChecked(), !saved);

    await page.goto(base + '/notifications');
    await page.getByRole('link', { name: 'Close notification preferences' }).click();
    await page.waitForURL(base + '/');
    await page.goto(base + '/notifications');
    await page.getByRole('link', { name: 'Back to markets' }).click();
    await page.waitForURL(base + '/');
    await page.goto(base + '/notifications');
    const user = await db.collection('user').findOne({ email: 'alice@example.invalid' });
    for (let mask = 0; mask < 8; mask++) {
        const expected = keys.map((_, index) => Boolean(mask & (1 << index)));
        const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Save preferences', exact: true }) });
        await page.waitForFunction(() => Array.from(document.forms).some(form =>
            form.elements.namedItem('dailyNews') && Object.keys(form).some(key => key.startsWith('__reactProps'))));
        for (let index = 0; index < 3; index++) {
            await checkbox(index, page).setChecked(expected[index]);
        }
        await form.getByRole('button', { name: 'Save preferences', exact: true }).click();
        await page.getByText('Notification preferences saved', { exact: true }).waitFor();
        const updated = await db.collection('user').findOne({ _id: user._id });
        assert.deepEqual(keys.map(key => updated[key]), expected);
        await page.reload();
        for (let index = 0; index < 3; index++) {
            await checkbox(index, page).waitFor();
            assert.equal(await checkbox(index, page).isChecked(), expected[index]);
        }
    }
    console.log('Notification dialog focus, dismissal, scroll, retry, direct close and all eight persisted choices passed');
}

async function checkWatchlistTime(page, symbol, stale) {
    const row = page.locator('.watchlist-table tbody tr').filter({ has: page.getByRole('link', { name: symbol, exact: true }) });
    const time = row.locator('time');
    await time.waitFor();
    const iso = await time.getAttribute('datetime');
    const age = Date.now() - Date.parse(iso);
    assert.ok(age >= 0 && (stale ? age >= 86400000 : age <= 900000));
    assert.equal(await time.textContent(), iso.slice(0, 19).replace('T', ' ') + ' UTC');
    assert.equal((await row.innerText()).includes('Stale'), stale);
    assert.ok(await time.evaluate(el => el.getBoundingClientRect().right <= innerWidth));
}

export async function exerciseMembership(alice, bob, base, db) {
    const user = await db.collection('user').findOne({ email: 'alice@example.invalid' });
    const key = { userId: String(user._id), symbol: 'AAPL' };
    const rows = db.collection('watchlists');
    const rules = db.collection('alerts');
    const button = name => alice.getByRole('button', { name, exact: true });
    const detail = base + '/stocks/AAPL';
    await alice.setViewportSize({ width: 390, height: 844 });
    await alice.goto(detail);
    await alice.waitForFunction(() => Array.from(document.querySelectorAll('button.watchlist-btn')).some(button =>
        Object.keys(button).some(key => key.startsWith('__reactProps') && typeof button[key]?.onClick === 'function')));
    let writes = 0;
    const intercept = async route => {
        if (route.request().method() !== 'POST' || !route.request().headers()['next-action']) return route.fallback();
        writes++;
        if (writes === 1) return route.abort('internetdisconnected');
        return route.fallback();
    };
    await alice.route(detail, intercept);
    try {
        await button('Save to watchlist').click();
        await button('Retry saving').waitFor();
        assert.equal(await rows.countDocuments(key), 0);
        await button('Retry saving').evaluate(element => {
            element.click();
            element.click();
        });
        await button('Saved · Remove AAPL from watchlist').waitFor();
        assert.equal(writes, 2);
        assert.equal(await rows.countDocuments(key), 1);
    } finally {
        await alice.unroute(detail, intercept);
    }
    await alice.reload();
    await button('Saved · Remove AAPL from watchlist').waitFor();
    const manage = alice.getByRole('link', { name: 'Set alert for AAPL' });
    assert.equal(await manage.getAttribute('href'), '/watchlist#alert-AAPL');
    await alice.goto(detail + '?intent=alert');
    await manage.and(alice.locator(':focus')).waitFor();
    await manage.press('Enter');
    await alice.waitForURL(base + '/watchlist#alert-AAPL');
    const addAlert = button('Set alert for AAPL');
    await addAlert.and(alice.locator(':focus')).waitFor();
    assert.equal(await rules.countDocuments(key), 0);
    await checkWatchlistTime(alice, 'AAPL', true);
    await alice.getByRole('heading', { name: 'Watchlist 1 saved stock' }).waitFor();
    const addStock = button('Add stock');
    await addStock.click();
    await alice.getByPlaceholder('Search stocks...').fill('AAPL');
    await alice.getByRole('option', { name: /AAPL/ }).getByText('Saved').waitFor();
    await alice.keyboard.press('Escape');
    await addStock.and(alice.locator(':focus')).waitFor();
    assert.ok(await addAlert.evaluate(el => el.getBoundingClientRect().right <= innerWidth));
    await addAlert.click();
    const dialog = alice.getByRole('dialog');
    await dialog.getByText(/No scheduled coverage/).waitFor();
    await button('Down 3%').click();
    await dialog.getByText(/fall by at least 3% from the previous close/).waitFor();
    await dialog.getByLabel('Threshold').fill('101');
    await button('Save alert').click();
    await dialog.getByRole('alert').filter({ hasText: 'positive threshold up to 100' }).waitFor();
    await dialog.getByLabel('Threshold').and(alice.locator(':focus')).waitFor();
    await button('Up 3%').click();
    await dialog.getByLabel('Metric').selectOption('price');
    await dialog.getByLabel('Threshold').fill('123.45');
    await dialog.getByText(/rise to or above 123.45 USD/).waitFor();
    await dialog.getByLabel('Metric').selectOption('percent');
    assert.equal(await dialog.getByLabel('Threshold').inputValue(), '3');
    await dialog.getByLabel('Metric').selectOption('price');
    assert.equal(await dialog.getByLabel('Threshold').inputValue(), '123.45');
    await dialog.getByLabel('Cooldown').fill('1.5');
    await button('Save alert').click();
    await dialog.getByRole('alert').filter({ hasText: 'whole cooldown' }).waitFor();
    await button('Close').click();
    await addAlert.and(alice.locator(':focus')).waitFor();
    await addAlert.press('Enter');
    await button('Cancel').click();
    await addAlert.and(alice.locator(':focus')).waitFor();
    assert.equal(await rules.countDocuments(key), 0);
    await addAlert.click();
    await dialog.getByLabel('Threshold').fill('4.5');
    await dialog.getByLabel('Cooldown').fill('30');
    // A conflicting index must fail safely before writing. A second submission
    // after removing only our synthetic conflict must rebuild readiness.
    const conflict = (await rules.indexes()).find(index => index.name === 'unique_active_rule');
    assert.deepEqual(conflict.key, { releaseFixture: 1 });
    await button('Save alert').click();
    await dialog.getByRole('alert').filter({ hasText: /Change not found.*Reference [a-f0-9-]{36}/ }).waitFor();
    // A completed read-back must release the editor even while the page refreshes.
    await button('Save alert').and(dialog.locator('button:enabled')).waitFor();
    assert.ok(await dialog.getByLabel('Threshold').isEnabled());
    assert.equal(await rules.countDocuments(key), 0);
    assert.equal(await dialog.getByLabel('Threshold').inputValue(), '4.5');
    await rules.dropIndex(conflict.name);
    let submissions = 0;
    const countSave = request => {
        if (request.method() === 'POST' && request.headers()['next-action']) submissions++;
    };
    alice.on('request', countSave);
    await button('Save alert').evaluate(target => { target.click(); target.click(); });
    await button('Pause').waitFor();
    alice.off('request', countSave);
    assert.equal(submissions, 1);
    await addAlert.click();
    await dialog.getByLabel('Threshold').fill('4.5');
    await button('Save alert').click();
    await dialog.getByRole('alert').filter({ hasText: 'equivalent active rule' }).waitFor();
    assert.equal(await dialog.getByLabel('Threshold').inputValue(), '4.5');
    await alice.keyboard.press('Escape');
    await addAlert.and(alice.locator(':focus')).waitFor();
    assert.equal(await rules.countDocuments({ ...key, kind: 'percent', direction: 'above',
        threshold: 4.5, cooldownMinutes: 30, state: 'active' }), 1);
    await bob.goto(base + '/watchlist');
    await bob.getByRole('heading', { level: 1, name: 'Your watchlist is empty', exact: true }).waitFor();
    await bob.getByText(/No alerts yet/).waitFor();

    await alice.setViewportSize({ width: 1440, height: 900 });
    await button('Edit').click();
    await dialog.getByLabel('Threshold').fill('5');
    // Lose the response after MongoDB commits. The editor must read back the
    // owner's state and close without submitting the edit a second time.
    let lost = false;
    const watchlist = base + '/watchlist';
    const loseResponse = async route => {
        if (lost || route.request().method() !== 'POST') return route.continue();
        lost = true;
        await route.fetch();
        await route.abort('failed');
    };
    await alice.route(watchlist, loseResponse);
    try {
        await button('Save alert').click();
        await dialog.waitFor({ state: 'hidden' });
        assert.ok(lost);
        assert.equal(await rules.countDocuments({ ...key, threshold: 5, version: 2 }), 1);
    } finally {
        await alice.unroute(watchlist, loseResponse);
    }
    await alice.getByText(/Up 5% from previous close/).waitFor();
    await button('Pause').click();
    await button('Resume').waitFor();
    await alice.getByText('Checks paused for this rule').waitFor();
    await button('Edit').click();
    await dialog.getByText('This alert will stay paused.').waitFor();
    await button('Cancel').click();
    await alice.reload();
    await button('Resume').click();
    await button('Pause').waitFor();
    assert.equal(await rules.countDocuments({ ...key, state: 'active', threshold: 5 }), 1);
    await alice.getByRole('link', { name: 'AAPL', exact: true }).click();
    await alice.waitForURL(detail);
    // Reject the pause after the transactional delete, then verify both records rolled back.
    const prior = await rules.findOne(key);
    const savedApple = button('Saved · Remove AAPL from watchlist');
    await savedApple.click();
    await dialog.getByText(/pauses all active alerts for AAPL/).waitFor();
    await button('Cancel').press('Enter');
    await savedApple.and(alice.locator(':focus')).waitFor();
    assert.deepEqual(await rules.findOne(key), prior);
    assert.equal(await rows.countDocuments(key), 1);
    await db.command({ collMod: 'alerts', validator: { state: { $ne: 'paused' } } });
    try {
        await savedApple.click();
        await button('Remove').click();
        await button('Retry removal').waitFor();
        assert.equal(await rows.countDocuments(key), 1);
        assert.deepEqual(await rules.findOne(key), prior);
    } finally {
        await db.command({ collMod: 'alerts', validator: {} });
    }
    await alice.reload();
    await savedApple.click();
    await button('Remove').click();
    await button('Save to watchlist').waitFor();
    await alice.reload();
    await button('Save to watchlist').waitFor();
    assert.equal(await rows.countDocuments(key), 0);
    assert.equal(await rules.countDocuments({ ...key, state: 'paused', threshold: 5 }), 1);
    const paused = await rules.findOne(key);
    await button('Save to watchlist').click();
    await button('Saved · Remove AAPL from watchlist').waitFor();
    assert.equal(await rows.countDocuments(key), 1);
    await alice.goto(watchlist);
    const remove = button('Saved · Remove AAPL from watchlist');
    await remove.waitFor();
    // Commit the table removal but lose its response. Refresh must reconcile
    // membership without another click or another version increment.
    lost = false;
    await alice.route(watchlist, loseResponse);
    try {
        await remove.click();
        await button('Remove').click();
        await alice.getByRole('heading', { level: 1, name: 'Your watchlist is empty', exact: true }).waitFor();
        assert.ok(lost);
    } finally {
        await alice.unroute(watchlist, loseResponse);
    }
    await alice.reload();
    await alice.getByRole('heading', { level: 1, name: 'Your watchlist is empty', exact: true }).waitFor();
    assert.equal(await rows.countDocuments(key), 0);
    assert.deepEqual(await rules.findOne(key), paused);
    await alice.goto(base + '/watchlist');
    await alice.getByRole('heading', { level: 1, name: 'Your watchlist is empty', exact: true }).waitFor();
    await alice.getByText('Re-add this stock to edit or resume.').waitFor();
    await button('Delete').click();
    await button('Cancel').click();
    await button('Delete').and(alice.locator(':focus')).waitFor();
    assert.deepEqual(await rules.findOne(key), paused);
    await button('Delete').click();
    await button('Confirm delete').click();
    await alice.getByText(/No alerts yet/).waitFor();
    assert.equal(await rules.countDocuments(key), 0);
    // The provider refuses every OUTAGE request. The owner's row must still be removable.
    const owner = await db.collection('user').findOne({ email: 'bob@example.invalid' });
    const unavailable = { userId: String(owner._id), symbol: 'OUTAGE' };
    await rows.insertOne({ ...unavailable, company: longCompany, addedAt: new Date() });
    await bob.goto(watchlist);
    const table = bob.getByRole('table', { name: 'Saved stocks' });
    await table.getByText('Quote time unavailable').waitFor();
    const previousViewport = bob.viewportSize();
    for (const width of [1440, 320, 390]) {
        await bob.setViewportSize({ width, height: 844 });
        if (width === 320) await table.locator('summary').click();
        await table.getByText(longCompany).filter({ visible: true }).waitFor();
        assert.ok(await bob.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        for (const control of await table.getByRole('button').all()) {
            const box = await control.boundingBox();
            assert.ok(box.height >= 44 && box.width >= 44 && box.x + box.width <= width);
        }
    }
    await bob.getByText('Alert emails off').waitFor();
    await table.getByRole('button', { name: 'Set alert for OUTAGE' }).click();
    const cookies = await bob.context().cookies();
    await bob.context().clearCookies();
    await bob.getByRole('button', { name: 'Save alert' }).click();
    await bob.waitForURL(base + '/sign-in');
    assert.equal(await rules.countDocuments(unavailable), 0);
    await bob.context().addCookies(cookies);
    await bob.goto(watchlist);
    await table.getByRole('button', { name: 'Saved · Remove OUTAGE from watchlist' }).click();
    await bob.getByRole('button', { name: 'Remove', exact: true }).click();
    await bob.getByRole('heading', { name: 'Your watchlist is empty' }).waitFor();
    assert.equal(await rows.countDocuments(unavailable), 0);
    await bob.setViewportSize(previousViewport);
    console.log('AAPL retry, double-click, persisted membership, alert lifecycle and removal passed at 390 and 1440px');
}

export async function exercisePartialNews(page, base, db, userId, calls) {
    const rows = db.collection('watchlists');
    const { insertedId } = await rows.insertOne({ userId, symbol: 'ORCL', company: 'Fixture', addedAt: new Date() });
    const news = page.locator('.watchlist-news');
    try {
        await page.goto(base + '/watchlist');
        await news.getByText('Some company feeds are temporarily unavailable.').waitFor();
        assert.ok(calls.has('company feed denied'));
        assert.equal(await news.getByRole('link').count(), 1);
        assert.equal(await news.getByRole('link', { name: /JPM wins a contract/ }).getAttribute('href'),
            'https://example.invalid/article');
    } finally {
        await rows.deleteOne({ _id: insertedId, userId });
    }
    await page.reload();
    await news.getByText('JPM wins a contract').waitFor();
    assert.doesNotMatch(await news.innerText(), /temporarily unavailable|Invalid destination/);
    console.log('Partial company feed, preserved original link and recovery passed');
}

export async function exerciseWatchlist(alice, bob, base) {
    await alice.goto(base + '/');
    await alice.getByText('8 of 8').waitFor();
    await alice.getByRole('button', { name: 'Search', exact: true }).click();
    await alice.getByPlaceholder('Search stocks...').fill('JPM');
    await alice.getByRole('option').and(alice.locator('[data-value="JPM" i]')).click();
    await alice.waitForURL(base + '/stocks/JPM');
    await alice.getByText(/JPM · positive/).waitFor();
    const evidence = alice.getByRole('region', { name: 'Gemini news sentiment' });
    await evidence.locator('summary').press('Enter');
    await evidence.locator('blockquote').getByText(/JPM wins a contract/).waitFor();
    assert.equal(await evidence.getByRole('link').getAttribute('href'), 'https://example.invalid/article');
    await evidence.locator('time').waitFor();
    assert.equal(await alice.getByRole('link', { name: 'JPM wins a contract' }).getAttribute('href'),
        'https://example.invalid/article');
    assert.equal(await alice.getByText('Invalid destination').count(), 0);
    const add = alice.getByRole('button', { name: 'Save to watchlist', exact: true });
    // As on signup, wait for hydration before interacting with streamed HTML.
    await add.waitFor();
    await alice.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(button =>
        button.textContent.trim() === 'Save to watchlist' &&
        Object.keys(button).some(key => key.startsWith('__reactProps') && typeof button[key]?.onClick === 'function')));
    const [saved] = await Promise.all([
        alice.waitForResponse(response => response.url() === base + '/stocks/JPM' &&
            response.request().method() === 'POST' && Boolean(response.request().headers()['next-action'])),
        add.click(),
    ]);
    assert.ok(saved.ok(), 'Watchlist action returned HTTP ' + saved.status());
    const removed = alice.getByRole('button', { name: 'Saved · Remove JPM from watchlist', exact: true });
    const savedState = () => removed.and(alice.locator('button:enabled')).waitFor();
    try {
        await savedState();
    } catch (error) {
        console.error('Watchlist state after save', {
            addVisible: await add.isVisible(), removeVisible: await removed.isVisible(),
            failed: await alice.getByText(/could not update your watchlist/i).count(),
            pending: await alice.locator('button.watchlist-btn:disabled').count(),
            stockRoute: alice.url() === base + '/stocks/JPM',
        });
        throw error;
    }
    await alice.reload();
    await savedState();
    await alice.goto(base + '/watchlist');
    const news = alice.locator('.watchlist-news');
    await news.getByText('JPM wins a contract').waitFor();
    assert.equal(await news.getByRole('link').count(), 1);
    await news.getByText('example.invalid', { exact: true }).waitFor();
    await news.getByText('JPM', { exact: true }).waitFor();
    assert.equal(await news.getByRole('link').getAttribute('rel'), 'noopener noreferrer');
    assert.equal(await news.getByRole('link').getAttribute('href'), 'https://example.invalid/article');
    assert.doesNotMatch(await news.innerText(), /could not be loaded|unavailable|undefined|\]\(/i);
    await checkWatchlistTime(alice, 'JPM', false);
    const viewport = alice.viewportSize();
    await alice.setViewportSize({ width: 1024, height: 800 });
    const cap = alice.getByRole('table', { name: 'Saved stocks' }).getByText('$125.00B', { exact: true });
    assert.ok(await cap.evaluate(cell => {
        const range = document.createRange();
        range.selectNodeContents(cell);
        return range.getClientRects().length === 1;
    }), 'Market cap must fit on one line');
    await alice.setViewportSize(viewport);
    await alice.getByText('Alert emails opted in').waitFor();
    await alice.getByRole('button', { name: 'Set alert for JPM' }).click();
    await alice.getByRole('dialog').getByText(/Configured every 15 min during covered sessions/).waitFor();
    await alice.getByRole('button', { name: 'Save alert' }).click();
    await alice.getByRole('button', { name: 'Pause' }).waitFor();
    await alice.reload();
    await alice.getByRole('button', { name: 'Pause' }).waitFor();
    await bob.goto(base + '/watchlist');
    await bob.getByRole('heading', { level: 1, name: 'Your watchlist is empty', exact: true }).waitFor();
    await bob.getByText(/No alerts yet/).waitFor();
    await bob.goto(base + '/stocks/OUTAGE');
    await bob.getByText('Company news unavailable').waitFor();
    await bob.getByText(/Insufficient evidence · 0 company articles/).waitFor();
    await bob.getByText('General market news · fallback').waitFor();
    assert.equal(await bob.getByRole('region', { name: 'Gemini news sentiment' }).getByRole('link').count(), 0);
    await bob.getByRole('link', { name: 'Fixture market story' }).waitFor();
}

// Keep the cookie in place while expiring the corresponding server record.
export async function exerciseSessions(page, base, db) {
    const email = 'bob@example.invalid';
    const user = await db.collection('user').findOne({ email });
    const sessions = db.collection('session');
    const active = () => ({ userId: { $in: [user._id, String(user._id)] }, expiresAt: { $gt: new Date() } });
    const signIn = async (stock = false) => {
        await page.waitForURL(base + '/sign-in');
        if (stock) {
            await page.goto(base + '/stocks/NVDA?intent=alert');
            await page.waitForURL(base + '/sign-in?intent=alert&symbol=NVDA');
            await page.goto(base + '/sign-in?intent=alert&symbol=%4Evda');
            assert.equal(await page.getByRole('link', { name: 'Create account' }).getAttribute('href'), '/sign-up?intent=alert&symbol=NVDA');
            await page.getByRole('link', { name: 'StockSense AI' }).click();
            await page.getByRole('link', { name: /NVDA/ }).click();
            await page.getByRole('link', { name: 'Set alert' }).click();
            await page.getByRole('link', { name: 'Create account' }).click();
            await page.waitForURL(base + '/sign-up?intent=alert&symbol=NVDA');
            await page.getByRole('button', { name: 'Create account' }).click();
            await page.locator('#fullName-error').waitFor();
            await page.getByRole('link', { name: 'Sign in', exact: true }).click();
            await page.waitForURL(base + '/sign-in?intent=alert&symbol=NVDA');
        }
        await page.waitForFunction(() => Object.keys(document.querySelector('form') ?? {}).some(key => key.startsWith('__reactProps')));
        await page.fill('#email', email);
        await exercisePassword(page, 'current-password');
        await page.getByRole('button', { name: 'Sign in', exact: true }).click();
        if (stock) {
            await page.waitForURL(base + '/stocks/NVDA?intent=alert');
            const add = page.getByRole('button', { name: 'Save to watchlist', exact: true });
            await add.and(page.locator(':focus')).waitFor();
            await page.reload();
            await add.and(page.locator(':focus')).waitFor();
            await page.getByText('Add NVDA to your watchlist before setting an alert.').waitFor();
            const key = { userId: String(user._id), symbol: 'NVDA' };
            for (const collection of ['watchlists', 'alerts']) assert.equal(await db.collection(collection).countDocuments(key), 0);
            await page.goto(base + '/sign-in?intent=save&symbol=NVDA&symbol=AAPL');
        }
        await page.waitForURL(base + '/');
        await page.reload();
        await page.getByRole('region', { name: 'Selected US stocks' }).waitFor();
        assert.equal(await sessions.countDocuments(active()), 1);
    };
    await page.setViewportSize({ width: 390, height: 740 });
    await chooseAppearance(page, 'Light', true);
    await expectPalette(page, 'light');
    await page.setViewportSize({ width: 1280, height: 800 });
    const expired = await sessions.updateOne(active(), { $set: { expiresAt: new Date(0) } });
    assert.equal(expired.modifiedCount, 1);
    await page.goto(base + '/watchlist');
    await signIn(true);
    await expectPalette(page, 'light');
    await page.goto(base + '/watchlist');
    assert.equal(await page.locator('header').getByRole('link', { name: 'Watchlist' }).getAttribute('aria-current'), 'page');
    await page.getByRole('heading', { name: 'Your watchlist is empty' }).waitFor();
    await page.getByRole('button', { name: 'Account menu' }).click();
    const logout = page.getByRole('menuitem', { name: 'Logout' });
    const dropLogout = route => route.request().method() === 'POST' && route.request().headers()['next-action']
        ? route.abort('internetdisconnected') : route.fallback();
    await page.route(base + '/watchlist', dropLogout);
    await logout.click();
    await page.getByRole('alert').filter({ hasText: 'Logout unconfirmed' }).waitFor();
    assert.equal(await sessions.countDocuments(active()), 1);
    await page.unroute(base + '/watchlist', dropLogout);
    await logout.click();
    await page.waitForURL(base + '/sign-in');
    await expectPalette(page, 'light');
    assert.equal(await sessions.countDocuments(active()), 0);
    await page.goBack();
    await page.waitForURL(base + '/');
    await page.getByRole('link', { name: 'Sign in', exact: true }).waitFor();
    assert.equal(await page.locator('[data-account-trigger]').count(), 0);
    assert.doesNotMatch(await page.locator('body').innerText(), /Retry market data|Daily move|bob@example\.invalid|Fixture market story/);
    await page.goto(base + '/notifications');
    await signIn();
    await expectPalette(page, 'light');
    console.log('Server-side expiry, sign-in, session persistence and logout passed');
}

export async function exerciseAdministration(editor, reader, base, db, calls) {
    const owner = await db.collection('user').findOne({ email: 'alice@example.invalid' });
    const news = db.collection('editorialNews');
    const title = 'Release fixture bulletin';
    const body = 'Verified by the fixture team. ' + 'LongCopy'.repeat(40);
    const button = name => editor.getByRole('button', { name, exact: true });
    const dashboard = async () => {
        await reader.goto(base + '/');
        await reader.getByText('2 of 2', { exact: true }).waitFor();
    };
    process.env.STOCKSENSE_ADMIN_IDS = String(owner._id);
    try {
        const unknown = await reader.goto(base + '/not-a-market-page');
        assert.equal(unknown.status(), 404);
        await reader.getByRole('heading', { name: /could not be found/i }).waitFor();
        await reader.getByRole('link', { name: 'Back to markets' }).click();
        await reader.waitForURL(base + '/');
        await reader.getByRole('button', { name: 'Account menu' }).click();
        assert.equal(await reader.locator('a[href="/admin"]').count(), 0);
        await reader.keyboard.press('Escape');
        await reader.goto(base + '/admin');
        await reader.getByText(/could not be found/i).waitFor();
        assert.equal(await reader.getByText('Dashboard catalog').count(), 0);
        await editor.setViewportSize({ width: 320, height: 600 });
        await editor.goto(base + '/admin');
        await editor.getByRole('heading', { name: 'Administration', exact: true }).waitFor();
        assert.doesNotMatch(await editor.locator('main').innerText(), /@example\.invalid/);
        const catalog = editor.getByLabel('US symbols in display order');
        await catalog.fill('ko, pep');
        await button('Save catalog').click();
        await catalog.locator('xpath=ancestor::form').getByText('Saved.').waitFor();
        await editor.reload();
        assert.equal(await catalog.inputValue(), 'KO, PEP');
        assert.deepEqual((await db.collection('dashboardCatalog').findOne({ _id: 'dashboard' })).symbols, ['KO', 'PEP']);
        await editor.getByLabel('Headline').fill(title);
        const update = editor.getByLabel('Update (plain text)');
        await update.fill('<invalid>');
        await button('Save draft').click();
        await editor.getByRole('alert').filter({ hasText: 'Check your input' }).waitFor();
        assert.equal(await editor.getByLabel('Headline').inputValue(), title);
        assert.equal(await update.inputValue(), '<invalid>');
        assert.equal(await news.countDocuments({ title }), 0);
        await update.fill(body);
        await button('Save draft').click();
        await button('Publish').waitFor();
        assert.equal(await news.countDocuments({ title, body, published: false }), 1);
        for (const width of [320, 390, 1440]) {
            await editor.setViewportSize({ width, height: 700 });
            assert.ok(await editor.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
            for (const field of await editor.locator('main input:not([type=hidden]), main textarea').all()) {
                const rect = await field.boundingBox();
                assert.ok(rect.width > 0 && rect.x + rect.width <= width && rect.height >= 44);
            }
        }
        await exerciseProviderRecovery(reader, dashboard, calls);
        assert.equal(await reader.getByText(title).count(), 0);
        await button('Publish').click();
        await button('Unpublish').waitFor();
        await reader.reload();
        await reader.getByText('StockSense AI editorial updates').waitFor();
        await reader.getByText(title).waitFor();
        await reader.getByText(body).waitFor();
        await reader.getByRole('region', { name: 'StockSense AI editorial updates' }).getByText(title).waitFor();
        assert.equal(await reader.locator('#market-news').getByText(title).count(), 0);
        assert.equal(await news.countDocuments({ title, published: true, version: 2 }), 1);
        await button('Unpublish').click();
        await button('Cancel').press('Enter');
        await button('Unpublish').and(editor.locator(':focus')).waitFor();
        assert.equal(await news.countDocuments({ title, published: true, version: 2 }), 1);
        await button('Unpublish').click();
        await button('Confirm unpublish').click();
        await button('Publish').waitFor();
        await reader.reload();
        await reader.getByText('2 of 2', { exact: true }).waitFor();
        assert.equal(await reader.getByText(title).count(), 0);
        assert.equal(await news.countDocuments({ title, published: false, version: 3 }), 1);
        const audit = await db.collection('adminAudit').find().sort({ updated: 1 }).toArray();
        assert.deepEqual(audit.map(row => row.operation), ['catalog', 'draft', 'publish', 'unpublish']);
        assert.ok(audit.every(row => /^[a-f0-9]{64}$/.test(row.actor)));
    } finally {
        delete process.env.STOCKSENSE_ADMIN_IDS;
    }
    await editor.reload();
    await editor.getByText(/could not be found/i).waitFor();
    console.log('Admin allowlist, denial, catalog, draft, publish, unpublish, audit and revocation passed');
}

async function exerciseProviderRecovery(page, dashboard, calls) {
    const unavailable = page.getByText('Market data is temporarily unavailable.');
    const row = symbol => page.getByRole('row', { name: new RegExp('^' + symbol + ' ') });
    try {
        delete process.env.FINNHUB_API_KEY;
        // Assign dynamically so Next cannot inline this synthetic legacy setting.
        process.env['NEXT_PUBLIC_' + 'FINNHUB_API_KEY'] = 'legacy-fixture';
        await dashboard();
        await unavailable.waitFor();
        assert.ok(!calls.has('catalog request'));
        delete process.env['NEXT_PUBLIC_' + 'FINNHUB_API_KEY'];
        process.env.FINNHUB_API_KEY = 'invalid-fixture';
        await dashboard();
        await unavailable.waitFor();
        assert.ok(calls.has('unauthorized'));
        process.env.FINNHUB_API_KEY = 'fixture';
        calls.add('quota exhausted');
        await dashboard();
        await unavailable.waitFor();
        assert.ok(calls.has('rate limited'));
        calls.delete('quota exhausted');
        await delay(1200);
        calls.add('partial data');
        await dashboard();
        await page.getByText('Some market data is unavailable.').waitFor();
        await row('KO').getByText('0.00%').waitFor();
        await row('PEP').getByRole('cell', { name: 'Other' }).waitFor();
        await row('PEP').getByText('Quote unavailable').waitFor();
        assert.equal(await row('PEP').getByLabel('Unavailable').count(), 2);
        calls.delete('partial data');
        await page.getByRole('button', { name: 'Retry market data' }).click();
        await row('PEP').getByText('0.00%').waitFor();
        await page.reload();
        await row('PEP').getByText('0.00%').waitFor();
        assert.equal(await row('PEP').getByLabel('Unavailable').count(), 0);
        assert.equal(await row('PEP').getByText('Quote unavailable').count(), 0);
    } finally {
        process.env.FINNHUB_API_KEY = 'fixture';
        delete process.env['NEXT_PUBLIC_' + 'FINNHUB_API_KEY'];
        calls.delete('quota exhausted');
        calls.delete('partial data');
    }
    console.log('Legacy-only key, HTTP 401, quota exhaustion, partial quote denial and recovery passed');
}
