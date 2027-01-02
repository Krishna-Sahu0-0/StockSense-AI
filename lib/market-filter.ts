export type MarketRow = {
    symbol: string;
    company?: string;
    currency?: string;
    currentPrice?: number;
    industry?: string;
    change?: number;
    cap?: number;
    quotedAt?: number;
    stale: boolean;
};

export const marketSorts = ['Symbol A–Z', 'Biggest gain', 'Biggest loss', 'Largest cap', 'Latest quote'] as const;

export function sortMarket(rows: MarketRow[], order: string) {
    if (order === 'Symbol A–Z') return [...rows].sort((a, b) => a.symbol.localeCompare(b.symbol, 'en'));
    if (!order) return rows;
    const field = order === 'Largest cap' ? 'cap' : order === 'Latest quote' ? 'quotedAt' : 'change';
    return [...rows].sort((a, b) => {
        const left = a[field], right = b[field];
        if (left === undefined || right === undefined) return Number(left === undefined) - Number(right === undefined);
        return order === 'Biggest loss' ? left - right : right - left;
    });
}

export function matchesMarket(row: MarketRow, industry: string, movement: string, size: string) {
    if (industry && row.industry !== industry) return false;
    if (movement) {
        if (row.change === undefined) return false;
        const direction = row.change > 0 ? 'Up' : row.change < 0 ? 'Down' : 'Flat';
        if (direction !== movement) return false;
    }
    if (!size) return true;
    if (row.cap === undefined) return false;
    return size === (row.cap >= 1e12 ? '$1T+' : row.cap >= 1e11 ? '$100B to < $1T' : 'Under $100B');
}
