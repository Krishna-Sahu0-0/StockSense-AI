import assert from 'node:assert/strict';

export const article = {
    id: 'https://example.org/story?a=1&b=2', url: 'https://example.org/story?b=2&a=1',
    headline: 'Markets <img onerror="test"> & gains', summary: 'Source fallback.',
};

export async function testNotifications({ load, modules, address, user, writes }) {
    const { digestArticles, summaries } = modules['@/lib/nodemailer/content'];
    const { renderNews, renderWelcome } = modules['@/lib/nodemailer/render'];
    const prefs = modules['@/lib/notification-preferences'];
    const route = await load('app/unsubscribe/route.ts');
    const origin = process.env.MAIL_APP_URL;
    const sources = digestArticles([article]);
    const [{ id }] = sources;
    const base = { email: address, preferenceId: 's-B', issuedAt: Date.now(), articles: [article] };
    const reply = item => JSON.stringify({ items: [item] });
    const summary = 'A & B gained.';
    const valid = reply({ id, summary });
    const message = renderNews({ ...base, response: valid });
    assert.match(message.html, /Markets &lt;img onerror=&quot;test&quot;&gt; &amp; gains/);
    assert.match(message.html, /A &amp; B gained/);
    assert.ok(message.text.includes(summary) && message.text.includes(article.headline));
    assert.ok(message.text.includes(article.url));
    assert.ok(message.html.includes('href="https://example.org/story?b=2&amp;a=1"'));
    assert.ok(message.html.includes(origin + '/notifications') && message.text.includes(origin + '/notifications'));
    assert.doesNotMatch(message.html, /href="#"|<img/);
    assert.doesNotMatch(message.html + message.text, /SENTINEL/);
    assert.equal(renderNews({ ...base, articles: [], response: valid }), null);
    const google = 'https://news.google.com/rss/articles/CBMiExample?oc=5&hl=en-US';
    const googleArticle = { ...article, url: google, id: 'https://news.google.com/rss/articles/CBMiExample?hl=en-US&oc=5',
        source: 'Example Wire', category: 'company', companySymbols: ['AAPL', 'JPM'],
        datetime: Date.parse('2025-01-02T01:00:00+05:30') / 1000 };
    const links = renderNews({ ...base, articles: [googleArticle, ...[
        'https://example.org/undefined/news', 'https://example.org/[label](https://example.net/story)',
        'http://example.org/insecure',
    ].map(url => ({ ...article, id: url, url }))] });
    assert.ok(links.text.includes(google));
    assert.ok(links.html.includes('href="' + google.replace('&', '&amp;') + '"'));
    for (const format of [links.text, links.html]) {
        assert.match(format, /Example Wire · 2025-01-01 19:30 UTC · AAPL, JPM/);
        assert.doesNotMatch(format, /\/undefined\/|\]\(|\/insecure/);
    }
    assert.equal(renderNews({ ...base, articles: [{ ...article, url: 'javascript:alert(1)' }], response: valid }), null);
    assert.equal(renderNews({ ...base, articles: [{ ...article, id: 'other' }], response: valid }), null);
    const emailUrl = 'https://example.org/?email=person%40example.org';
    assert.equal(digestArticles([{ ...article, id: emailUrl, url: emailUrl }]).length, 0);
    const two = digestArticles([article, { ...article, id: 'https://example.org/b', url: 'https://example.org/b' }]);
    assert.equal(summaries(valid, two), null);
    assert.equal(summaries(JSON.stringify({ items: [{ id, summary }, { id, summary }] }), two), null);
    for (const raw of ['not JSON', '```json\n' + valid + '\n```', reply({ id: 'other', summary }),
        reply({ id, summary, url: 'https://invented.invalid' }), reply({ id, summary: 'a'.repeat(321) }),
        ...['[more](https://invented.invalid)', '**strong**', '<script>alert(1)</script>',
            'https://invented.invalid', 'invented.invalid', 'javascript:alert(1)'].map(summary => reply({ id, summary }))]) {
        assert.equal(summaries(raw, sources), null);
        const fallback = renderNews({ ...base, response: raw });
        for (const body of [fallback.html, fallback.text]) {
            assert.ok(body.includes(article.summary));
            assert.doesNotMatch(body, /invented|<script>|javascript:|\*\*strong/);
        }
    }
    const welcome = renderWelcome({ email: address, name: 'Sam', intro: JSON.stringify({ intro: 'Start here.' }) });
    assert.ok(welcome.html.includes('Start here.') && welcome.text.includes('Start here.'));
    const link = message.text.split('\n').find(line => line.startsWith(origin + '/unsubscribe?'));
    assert.ok(message.html.includes(link));
    const token = new URL(link).searchParams.get('token');
    const post = (value, confirm = 'yes', from = origin) => route.POST(new Request(origin + '/unsubscribe', {
        method: 'POST', headers: { origin: from }, body: new URLSearchParams({ token: value, confirm }),
    }));
    const preview = route.GET(new Request(link));
    assert.equal(preview.status, 200);
    assert.match(await preview.text(), /Confirm unsubscribe/);
    assert.equal(preview.headers.get('cache-control'), 'private, no-store');
    assert.equal(writes.length, 0);
    const expired = new URL(prefs.unsubscribeUrl('s-B', 'dailyNews', Date.now() - 31 * 86400000)).searchParams.get('token');
    for (const bad of [expired, token.replace('dailyNews', 'alerts'), token.replace('s-B', 's-A'),
        token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A')]) {
        assert.equal(route.GET(new Request(origin + '/unsubscribe?token=' + bad)).status, 400);
        assert.equal((await post(bad)).status, 400);
    }
    assert.equal((await post(token, 'no')).status, 400);
    assert.equal((await post(token, 'yes', 'https://invented.invalid')).status, 403);
    assert.equal(writes.length, 0);
    assert.equal(user.dailyNews, true);
    for (let i = 0; i < 2; i++) assert.equal((await post(token)).status, 200);
    assert.equal(user.dailyNews, false);
    assert.equal(user.alerts, true);
    assert.equal(user.earnings, true);
    assert.equal(await prefs.stillSubscribed('s-B', address, 'dailyNews'), false);
    for (const invalid of ['http://example.org', 'https://me@example.org', 'https://example.org/?x=1']) {
        process.env.MAIL_APP_URL = invalid;
        assert.throws(() => prefs.mailOrigin(), { code: 'INVALID_MAIL_APP_URL' });
    }
    process.env.MAIL_APP_URL = origin;
}
