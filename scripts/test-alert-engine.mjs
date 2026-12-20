import assert from 'node:assert/strict';

export async function testAlertEngine(load) {
    const { evaluateAlert } = await load('lib/alert-engine.ts');
    const open = Date.parse('2026-01-05T14:30:00Z') / 1000;
    const session = { opensAt: open, closesAt: open + 6.5 * 3600 };
    const defaultRule = { kind: 'percent', direction: 'above', threshold: 3, cooldownMinutes: 1 };
    const observe = (price, time, overrides = {}) => evaluateAlert({
        rule: defaultRule,
        session,
        quote: { price, quotedAt: time, previousClose: 100 },
        now: time,
        ...overrides,
    });
    const ordinary = [
        [100, 103, true], [102.99, 103, true], [100, 104, true],
        [97, 103, true], [99, 106, true], [102, 103.01, true],
        [101, 110, true], [99, 102.99, false], [103, 104, false],
        [104, 103, false], [103, 102, false], [100, 100, false],
    ];
    let triggers = 0;
    let nonTriggers = 0;
    for (const direction of ['above', 'below']) {
        const rule = { ...defaultRule, direction };
        const price = value => direction === 'above' ? value : 200 - value;
        for (const [first, second, shouldTrigger] of ordinary) {
            const initial = observe(price(first), open, { rule });
            assert.equal(initial.status, 'baseline');
            const result = observe(price(second), open + 1, { rule, state: initial.state });
            assert.equal(result.status, shouldTrigger ? 'triggered' : 'no-crossing',
                `${direction} ${price(first)} -> ${price(second)}`);
            if (result.status === 'triggered') triggers++;
            else nonTriggers++;
        }
    }
    assert.equal(triggers, 14);
    assert.equal(nonTriggers, 10);

    const baseline = observe(100, open + 2).state;
    Object.freeze(baseline);
    const guards = [
        ['missing quote', { quote: null }, 'missing-quote'],
        ['missing exchange session', { session: null }, 'market-closed'],
        ['at early close', { session: { ...session, closesAt: open + 3 } }, 'market-closed'],
        ['before opening', { now: open - 1 }, 'market-closed'],
        ['previous session quote', { quote: { price: 104, quotedAt: open - 1 } }, 'outside-session'],
        ['future quote', { quote: { price: 104, quotedAt: open + 4 } }, 'invalid-quote'],
        ['timestamp in milliseconds', { quote: { price: 104, quotedAt: (open + 3) * 1000 } }, 'invalid-quote'],
        ['delayed quote', { now: open + 904 }, 'stale-quote'],
        ['repeated timestamp', { quote: { price: 104, quotedAt: open + 2 } }, 'out-of-order'],
        ['out of order quote', { quote: { price: 104, quotedAt: open + 1 } }, 'out-of-order'],
        ['zero price', { quote: { price: 0, quotedAt: open + 3 } }, 'invalid-quote'],
        ['negative price', { quote: { price: -2, quotedAt: open + 3 } }, 'invalid-quote'],
        ['nonfinite price', { quote: { price: Infinity, quotedAt: open + 3 } }, 'invalid-quote'],
        ['missing reference', { quote: { price: 104, quotedAt: open + 3 } }, 'invalid-reference'],
        ['zero reference', { quote: { price: 104, quotedAt: open + 3, previousClose: 0 } }, 'invalid-reference'],
        ['negative reference', { quote: { price: 104, quotedAt: open + 3, previousClose: -1 } }, 'invalid-reference'],
        ['nonfinite reference', { quote: { price: 104, quotedAt: open + 3, previousClose: NaN } }, 'invalid-reference'],
        ['volume', { rule: { kind: 'volume' } }, 'unsupported'],
        ['invalid rule', { rule: { ...defaultRule, threshold: 0 } }, 'invalid-rule'],
    ];
    for (const [name, overrides, status] of guards) {
        const result = observe(104, open + 3, { state: baseline, ...overrides });
        assert.equal(result.status, status, name);
        assert.equal(result.state, baseline, name);
    }

    assert.equal(observe(103, open + 3, { state: baseline, now: open + 903 }).status,
        'triggered', 'maximum allowed age is inclusive');
    const first = observe(103, open + 3, { state: baseline });
    assert.equal(first.status, 'triggered');
    const rearmed = observe(102, open + 4, { state: first.state });
    const suppressed = observe(103, open + 62, { state: rearmed.state, now: open + 90 });
    assert.equal(suppressed.status, 'cooldown');
    assert.equal(suppressed.state.triggeredAt, open + 3);
    assert.equal(observe(104, open + 63, { state: suppressed.state }).status, 'no-crossing');
    assert.equal(observe(103, open + 63, { state: rearmed.state }).status, 'triggered', 'exact cooldown expiry');
    const insideAgain = observe(102, open + 64, { state: suppressed.state });
    assert.equal(observe(103, open + 65, { state: insideAgain.state }).status, 'triggered');

    const nextOpen = open + 86400;
    const nextDay = observe(110, nextOpen, {
        state: rearmed.state, session: { opensAt: nextOpen, closesAt: nextOpen + 3600 },
    });
    assert.equal(nextDay.status, 'baseline', 'overnight gap');
    assert.equal(nextDay.state.triggeredAt, first.state.triggeredAt);
    assert.equal(observe(104, open + 3, {
        state: baseline, quote: { price: 104, quotedAt: open + 3, previousClose: 95 },
    }).status, 'baseline', 'changed reference');

    const quote = { price: 72.1, quotedAt: open, previousClose: 70 };
    const pricedFromClose = observe(0, open, { quote: { ...quote, price: 72 } });
    assert.equal(observe(0, open + 1, {
        state: pricedFromClose.state, quote: { ...quote, quotedAt: open + 1 },
    }).status, 'triggered', '3% of previous close, inclusive');
    for (const direction of ['above', 'below']) {
        const rule = { ...defaultRule, kind: 'price', direction, threshold: 42 };
        const start = observe(0, open, { rule, quote: { price: direction === 'above' ? 41 : 43, quotedAt: open } });
        assert.equal(observe(0, open + 1, {
            rule, state: start.state, quote: { price: 42, quotedAt: open + 1 },
        }).status, 'triggered', 'absolute rule needs no previous close');
    }
    return `Alert evaluator fixtures passed: 24 ordinary (14 triggers, 10 non-triggers), ${guards.length} guards, plus cooldown, session, reference and price checks`;
}
