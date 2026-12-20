import assert from 'node:assert/strict';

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
            if (symbol === 'OUTAGE') return new Response(null, { status: 503 });
            const data = {
                search: { result: [{ symbol: 'JPM', description: 'Fixture Bank', exchange: 'NYSE' }] },
                symbol: [{ symbol: 'JPM', currency: 'USD' }],
                profile2: { ticker: symbol, name: 'Fixture Bank', currency: 'USD', marketCapitalization: 1000 },
                quote: { c: 100, pc: 100, dp: 0, t: Math.floor(Date.now() / 1000) },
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

export async function account(browser, base, name, subscribe) {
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
    await page.reload();
    await page.getByRole('heading', { name: 'Market dashboard' }).waitFor();
    await page.goto(base + '/admin');
    await page.getByText(/could not be found/i).waitFor();
    assert.equal(await page.getByText('Dashboard catalog').count(), 0);
    return page;
}

export async function exerciseWatchlist(alice, bob, base) {
    await alice.goto(base + '/');
    await alice.getByText('8 of 8').waitFor();
    await alice.getByRole('button', { name: 'Search', exact: true }).click();
    await alice.getByPlaceholder('Search stocks...').fill('JPM');
    await alice.getByRole('option', { name: /JPM/ }).click();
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
