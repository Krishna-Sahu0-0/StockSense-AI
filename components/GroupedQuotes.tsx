'use client';

import { useEffect, useRef, useState } from 'react';
import { groupQuotes } from '@/lib/actions/quotes.actions';
import { QUOTE_GROUPS } from '@/lib/constants';
import { formatChangePercent, getChangeColorClass } from '@/lib/utils';

type Rows = Awaited<ReturnType<typeof groupQuotes>>;
const columns = ['Name', 'Value', 'Change', 'Chg%', 'Open', 'High', 'Low', 'Prev', 'Quote time (UTC)'];

function numberCell(value?: number) {
    return value === undefined ? '—' : value.toFixed(2);
}

function QuoteTable({ name }: { name: string }) {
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

    const partial = rows.some(({ quote }) => !quote || [quote.open, quote.high, quote.low,
        quote.previousClose, quote.change, quote.changePercent].includes(undefined));
    return <>
        <div className="my-4 flex items-center justify-between gap-3 text-sm">
            <p role="status">{pending ? 'Loading quotes…' : failed ? 'Quotes unavailable. Try again later.'
                : partial ? 'Some values are unavailable.' : 'Finnhub'}</p>
            <button className="text-primary underline disabled:opacity-50" disabled={pending}
                onClick={() => { setPending(true); setAttempt(value => value + 1); }}>
                {failed || partial ? 'Retry' : 'Refresh'}
            </button>
        </div>
        {rows.length > 0 && <div role="region" aria-label="Scrollable market quotes" tabIndex={0} className="overflow-x-auto">
            <table aria-label={name + ' quotes'} className="w-full whitespace-nowrap text-right text-sm tabular-nums text-foreground">
                <thead><tr>{columns.map(column => <th key={column} className="px-3 py-3 first:text-left">{column}</th>)}</tr></thead>
                <tbody>{rows.map(({ symbol, displayName, quote, currency }) => (
                    <tr key={symbol} className="border-t">
                        <th scope="row" className="px-3 py-4 text-left font-medium">{displayName}{quote && <span className="block text-xs">{currency ?? 'Currency unavailable'}</span>}</th>
                        {quote && quote.quotedAt ? <>
                            <td className="px-3">{numberCell(quote.currentPrice)}</td>
                            <td className={'px-3 ' + getChangeColorClass(quote.change)}>
                                {quote.change !== undefined && quote.change > 0 ? '+' : ''}{numberCell(quote.change)}
                            </td>
                            <td className={'px-3 ' + getChangeColorClass(quote.changePercent)}>{formatChangePercent(quote.changePercent)}</td>
                            <td className="px-3">{numberCell(quote.open)}</td>
                            <td className="px-3">{numberCell(quote.high)}</td>
                            <td className="px-3">{numberCell(quote.low)}</td>
                            <td className="px-3">{numberCell(quote.previousClose)}</td>
                            <td className="px-3">{new Date(quote.quotedAt * 1000).toISOString().slice(0, 19).replace('T', ' ')}
                                <div className="text-xs">{quote.quoteStatus === 'stale' ? 'Stale' : 'Within 15 min at fetch'}</div>
                            </td>
                        </> : <td colSpan={8} className="px-3 text-left">Quote unavailable</td>}
                    </tr>
                ))}</tbody>
            </table>
        </div>}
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
    return <section ref={panel} aria-label="Market quotes" className="min-h-[600px] panel p-4">
        <h2 className="text-xl font-semibold text-foreground">Market quotes</h2>
        <div className="mt-4 flex flex-wrap gap-2">
            {QUOTE_GROUPS.map(({ name }) => <button key={name} aria-pressed={selected === name}
                onClick={() => setSelected(name)}
                className="rounded-md border border-input px-3 py-2 text-sm text-foreground hover:border-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground">
                {name}
            </button>)}
        </div>
        {visible && <QuoteTable key={selected} name={selected} />}
    </section>;
}
