'use client';

import { useEffect, useRef, useState } from 'react';
import { groupQuotes } from '@/lib/actions/quotes.actions';
import { QUOTE_GROUPS } from '@/lib/constants';
import QuoteTable from '@/components/QuoteTable';

type Rows = Awaited<ReturnType<typeof groupQuotes>>;
function GroupResults({ name }: { name: string }) {
    const [rows, setRows] = useState<Rows>([]);
    const [pending, setPending] = useState(true);
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        let active = true;
        groupQuotes(name).then(result => {
            if (!active) return;
            const available = result.some(row => row.quote);
            if (available) setRows(result);
            setFailed(!available);
        }).catch(() => {
            if (active) setFailed(true);
        }).finally(() => {
            if (active) setPending(false);
        });
        return () => { active = false; };
    }, [name, attempt]);

    const partial = rows.some(({ quote, currency }) => !currency || !quote || [quote.open, quote.high, quote.low,
        quote.previousClose, quote.change, quote.changePercent].includes(undefined));
    return <>
        <div className="flex min-h-14 px-4 items-center justify-between gap-3 text-sm">
            <p role="status">{pending ? 'Loading quotes…' : failed ? 'Quotes unavailable. Try again later.'
                : partial ? 'Some values are unavailable.' : 'All quotes available'}</p>
            <button className="text-primary underline disabled:opacity-50" disabled={pending}
                onClick={() => { setPending(true); setAttempt(value => value + 1); }}>
                {failed || partial ? 'Retry' : 'Refresh'}
            </button>
        </div>
        {rows.length > 0 && <QuoteTable grouped name={name + ' quotes'}
            rows={rows.map(({ symbol, displayName, quote, currency }) => ({
                symbol, company: displayName, currency, quotedAt: quote?.quotedAt,
                stale: quote?.quoteStatus === 'stale', change: quote?.changePercent,
                currentPrice: currency ? quote?.currentPrice : undefined,
                delta: currency ? quote?.change : undefined,
                open: currency ? quote?.open : undefined,
                high: currency ? quote?.high : undefined,
                low: currency ? quote?.low : undefined,
                previousClose: currency ? quote?.previousClose : undefined,
            }))} />}
    </>;
}

export default function GroupedQuotes() {
    const panel = useRef<HTMLElement>(null);
    const [visible, setVisible] = useState(false);
    const [selected, setSelected] = useState<string>('Financial');
    useEffect(() => {
        const observer = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) {
                setVisible(true);
                observer.disconnect();
            }
        });
        observer.observe(panel.current!);
        return () => observer.disconnect();
    }, []);
    return <section ref={panel} aria-label="Market quotes" className="min-w-0 panel">
        <h2 className="px-4 pt-4 text-xl font-semibold text-foreground">Market quotes</h2>
        <p className="mt-1 px-4 text-sm">Finnhub · UTC · Quotes may be delayed</p>
        <div className="mt-4 flex flex-wrap gap-2 px-4">
            {QUOTE_GROUPS.map(({ name }) => <button key={name} aria-pressed={selected === name}
                onClick={() => setSelected(name)}
                className="min-h-11 rounded-md border border-input px-3 py-2 text-sm text-foreground hover:border-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground">
                {name}
            </button>)}
        </div>
        {visible && <GroupResults key={selected} name={selected} />}
    </section>;
}
