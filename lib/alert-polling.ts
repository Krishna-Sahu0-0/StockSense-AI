export function pollMinutes() {
    const value = Number(process.env.ALERT_POLL_MINUTES);
    return [5, 10, 15, 30].includes(value) ? value : 15;
}

// Explicit dated UTC windows allow holidays, early closes and different exchanges.
export function openSymbols(active: string[], now: number, calendar: string) {
    const windows: unknown = JSON.parse(calendar || '[]');
    if (!Array.isArray(windows)) throw new Error('Invalid alert calendar');
    const eligible = new Map<string, { opensAt: number; closesAt: number }>();
    for (const window of windows) {
        const { opensAt, closesAt, symbols } = window ?? {};
        if (!Number.isSafeInteger(opensAt) || !Number.isSafeInteger(closesAt) ||
            opensAt >= closesAt || closesAt - opensAt > 86400 || !Array.isArray(symbols)) {
            throw new Error('Invalid alert session');
        }
        if (now < opensAt || now >= closesAt) continue;
        for (const symbol of symbols) {
            if (eligible.has(symbol)) throw new Error('Overlapping alert sessions');
            eligible.set(symbol, { opensAt, closesAt });
        }
    }
    const symbols = [...new Set(active)].filter(symbol => eligible.has(symbol)).sort();
    // Leave headroom under the shared Finnhub client's 55 requests/minute budget.
    const limit = 20;
    const offset = Math.floor(now / (pollMinutes() * 60)) * limit % symbols.length;
    return Array.from({ length: Math.min(limit, symbols.length) }, (_, index) => {
        const symbol = symbols[(index + offset) % symbols.length];
        return { symbol, session: eligible.get(symbol)! };
    });
}
