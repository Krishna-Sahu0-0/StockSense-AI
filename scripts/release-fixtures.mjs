import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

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
            calls.add(endpoint);
            if (calls.has('dashboard outage')) return new Response(null, { status: 403 });
            if (symbol === 'OUTAGE') return new Response(null, { status: 503 });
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
                symbol: ['AAPL', 'MSFT', 'META', 'AMZN', 'WMT', 'JPM', 'BAC', 'V'].map(symbol => ({ symbol, currency: 'USD' })),
                profile2: { ticker: symbol, name: 'Fixture Bank', currency: 'USD',
                    finnhubIndustry: ['JPM', 'BAC'].includes(symbol) ? 'Banks' : 'Other',
                    marketCapitalization: symbol === 'JPM' ? 125000 : 1000 },
                quote: { c: symbol === 'BAC' ? 99 : 100, pc: 100, dp: symbol === 'BAC' ? -1 : 0,
                    t: Math.floor(Date.now() / 1000) - (symbol === 'AAPL' ? 86400 : 0) },
                metric: { symbol, metric: { peTTM: 12 } },
                'company-news': [{ headline, related: symbol, summary: 'New business for JPM.',
                    url: 'https://example.invalid/article', datetime: Math.floor(Date.now() / 1000) }],
                news: [],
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
            return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ items }) }] } }] });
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
    calls.delete('dashboard outage');
    await retry.click();
    const table = page.getByRole('table');
    const jpm = table.getByRole('row', { name: /JPM/ });
    await jpm.getByText('$125.00B', { exact: true }).waitFor();
    await jpm.getByText('0.00%', { exact: true }).waitFor();
    await table.getByRole('row', { name: /AAPL/ }).getByText(/UTC.*Stale/).waitFor();
    assert.equal(await table.locator('tbody tr').count(), 8);
    assert.equal(await table.getByText('Unavailable').count(), 0);
    await page.getByLabel('Industry').selectOption({ label: 'Banks' });
    await page.getByText('2 of 8').waitFor();
    await page.getByLabel('Daily move').selectOption({ label: 'Flat' });
    await page.getByText('1 of 8').waitFor();
    await page.getByLabel('Market cap').selectOption({ label: 'Under $100B' });
    await page.getByText('0 of 8').waitFor();
    await page.getByLabel('Daily move').selectOption({ label: 'Down' });
    await table.getByText('-1.00%', { exact: true }).waitFor();
    console.log('Dashboard outage recovery, numeric cells, UTC freshness and filter counts passed');
}

export async function account(browser, base, name, subscribe, calls) {
    const page = await browser.newPage();
    await page.route('**/*', route => route.request().url().startsWith(base + '/') ? route.continue() : route.abort());
    page.setDefaultTimeout(15000);
    await page.goto(base + '/sign-up');
    await page.waitForFunction(() => Object.keys(document.querySelector('form') ?? {}).some(key => key.startsWith('__reactProps')));
    await page.fill('#fullName', name);
    await page.fill('#email', name + '@example.invalid');
    await page.fill('#password', 'fixture-only-password');
    if (subscribe) {
        for (const field of ['dailyNews', 'earnings', 'alerts']) await page.check('input[name="' + field + '"]');
    }
    await page.getByRole('button', { name: 'Start Your Investing Journey' }).click();
    await page.waitForURL(base + '/');
    if (calls) await exerciseDashboard(page, calls);
    await page.reload();
    await page.getByRole('heading', { name: 'Market dashboard' }).waitFor();
    await page.goto(base + '/admin');
    await page.getByText(/could not be found/i).waitFor();
    assert.equal(await page.getByText('Dashboard catalog').count(), 0);
    return page;
}

export async function exerciseSearch(page, base, calls) {
    await page.goto(base + '/');
    await page.getByText('8 of 8').waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('menuitem', { name: 'Search' }).click();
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
        await button('Add to Watchlist').click();
        await button('Retry adding').waitFor();
        assert.equal(await rows.countDocuments(key), 0);
        await button('Retry adding').evaluate(element => {
            element.click();
            element.click();
        });
        await button('Remove from Watchlist').waitFor();
        assert.equal(writes, 2);
        assert.equal(await rows.countDocuments(key), 1);
    } finally {
        await alice.unroute(detail, intercept);
    }
    await alice.reload();
    await button('Remove from Watchlist').waitFor();
    await alice.goto(base + '/watchlist');
    const addAlert = button('Add alert for AAPL');
    await addAlert.waitFor();
    assert.ok(await addAlert.evaluate(el => el.getBoundingClientRect().right <= innerWidth));
    await addAlert.click();
    const dialog = alice.getByRole('dialog');
    await dialog.getByLabel('Threshold').fill('4.5');
    await dialog.getByLabel('Cooldown').fill('30');
    await button('Save alert').click();
    await button('Pause').waitFor();
    assert.equal(await rules.countDocuments({ ...key, kind: 'percent', direction: 'above',
        threshold: 4.5, cooldownMinutes: 30, state: 'active' }), 1);
    await bob.goto(base + '/watchlist');
    await bob.getByText('Your watchlist is empty').waitFor();
    await bob.getByText(/No alerts yet/).waitFor();

    await alice.setViewportSize({ width: 1440, height: 900 });
    await button('Edit').click();
    await dialog.getByLabel('Threshold').fill('5');
    await button('Save alert').click();
    await alice.getByText(/Up 5% from previous close/).waitFor();
    await button('Pause').click();
    await button('Resume').waitFor();
    await alice.reload();
    await button('Resume').click();
    await button('Pause').waitFor();
    assert.equal(await rules.countDocuments({ ...key, state: 'active', threshold: 5 }), 1);
    await alice.getByRole('link', { name: 'AAPL', exact: true }).click();
    await alice.waitForURL(detail);
    await button('Remove from Watchlist').click();
    await button('Add to Watchlist').waitFor();
    await alice.reload();
    await button('Add to Watchlist').waitFor();
    assert.equal(await rows.countDocuments(key), 0);
    assert.equal(await rules.countDocuments({ ...key, state: 'paused', threshold: 5 }), 1);
    await alice.goto(base + '/watchlist');
    await alice.getByText('Your watchlist is empty').waitFor();
    await alice.getByText('Re-add this stock to edit or resume.').waitFor();
    await button('Delete').click();
    await button('Confirm delete').click();
    await alice.getByText(/No alerts yet/).waitFor();
    assert.equal(await rules.countDocuments(key), 0);
    console.log('AAPL retry, double-click, persisted membership, alert lifecycle and removal passed at 390 and 1440px');
}

export async function exerciseWatchlist(alice, bob, base) {
    await alice.goto(base + '/');
    await alice.getByText('8 of 8').waitFor();
    await alice.getByRole('button', { name: 'Search', exact: true }).click();
    await alice.getByPlaceholder('Search stocks...').fill('JPM');
    await alice.getByRole('option').and(alice.locator('[data-value="JPM" i]')).click();
    await alice.waitForURL(base + '/stocks/JPM');
    await alice.getByText(/JPM · positive/).waitFor();
    const add = alice.getByRole('button', { name: 'Add to Watchlist', exact: true });
    // As on signup, wait for hydration before interacting with streamed HTML.
    await add.waitFor();
    await alice.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(button =>
        button.textContent.trim() === 'Add to Watchlist' &&
        Object.keys(button).some(key => key.startsWith('__reactProps') && typeof button[key]?.onClick === 'function')));
    const [saved] = await Promise.all([
        alice.waitForResponse(response => response.url() === base + '/stocks/JPM' &&
            response.request().method() === 'POST' && Boolean(response.request().headers()['next-action'])),
        add.click(),
    ]);
    assert.ok(saved.ok(), 'Watchlist action returned HTTP ' + saved.status());
    const removed = alice.getByRole('button', { name: 'Remove from Watchlist', exact: true });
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
    await alice.getByRole('button', { name: 'Add alert for JPM' }).click();
    await alice.getByRole('button', { name: 'Save alert' }).click();
    await alice.getByRole('button', { name: 'Pause' }).waitFor();
    await alice.reload();
    await alice.getByRole('button', { name: 'Pause' }).waitFor();
    await bob.goto(base + '/watchlist');
    await bob.getByText('Your watchlist is empty').waitFor();
    await bob.getByText(/No alerts yet/).waitFor();
    await bob.goto(base + '/stocks/OUTAGE');
    await bob.getByText('Company news unavailable').waitFor();
    await bob.getByText(/Unavailable · 0 company articles/).waitFor();
}
