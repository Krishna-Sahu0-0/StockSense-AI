type Session = { opensAt: number; closesAt: number };
type Calendar = Map<string, Session[]>;

export function pollMinutes(value: string | undefined) {
    return value === undefined ? 15 : ['5', '10', '15', '30'].includes(value) ? Number(value) : null;
}

export function readCalendar(raw: string | undefined, now: number) {
    const sessions: Calendar = new Map();
    try {
        const rows = JSON.parse(raw?.trim() || '[]');
        if (!Array.isArray(rows)) throw new Error();
        for (const { opensAt, closesAt, symbols } of rows) {
            // Reject millisecond timestamps and windows outside the ten-digit epoch range.
            if (!Number.isSafeInteger(opensAt) || !Number.isSafeInteger(closesAt) ||
                opensAt < 1000000000 || closesAt > 9999999999 || opensAt >= closesAt ||
                closesAt - opensAt > 86400 || !Array.isArray(symbols) || !symbols.length) throw new Error();
            for (const symbol of symbols) {
                if (typeof symbol !== 'string' || !/^[A-Z0-9][A-Z0-9.-]{0,23}$/.test(symbol)) throw new Error();
                const list = sessions.get(symbol) ?? [];
                list.push({ opensAt, closesAt });
                sessions.set(symbol, list);
            }
        }
        for (const list of sessions.values()) {
            list.sort((a, b) => a.opensAt - b.opensAt);
            if (list.some((row, i) => i > 0 && row.opensAt < list[i - 1].closesAt)) throw new Error();
        }
    } catch {
        return { status: 'invalid-calendar', sessions: new Map() as Calendar } as const;
    }
    const lists = [...sessions.values()];
    const status = !sessions.size ? 'missing-calendar' :
        lists.every(list => list[list.length - 1].closesAt <= now) ? 'expired-calendar' :
        lists.some(list => currentSession(list, now)) ? 'active' : 'no-active-session';
    return { status, sessions } as const;
}

export function coverageAt(list: Session[] | undefined, now: number) {
    const expiry = list?.at(-1)?.closesAt;
    const next = list?.find(row => row.opensAt > now);
    const state = !expiry ? 'missing' : expiry <= now ? 'expired' :
        currentSession(list, now) ? 'active' : 'closed';
    return { state, expiry, next, lastSession: state === 'active' && !next };
}

export function currentSession(list: Session[] | undefined, now: number) {
    return list?.find(row => row.opensAt <= now && now < row.closesAt);
}

export function openSymbols(active: string[], now: number, sessions: Calendar, minutes: number) {
    const eligible = [...new Set(active)].sort().flatMap(symbol => {
        const session = currentSession(sessions.get(symbol), now);
        return session ? [{ symbol, session }] : [];
    });
    // Leave headroom under the shared Finnhub client's 55 requests/minute budget.
    const limit = 20;
    if (eligible.length <= limit) return eligible;
    const offset = Math.floor(now / (minutes * 60)) * limit % eligible.length;
    return Array.from({ length: limit }, (_, i) => eligible[(i + offset) % eligible.length]);
}
