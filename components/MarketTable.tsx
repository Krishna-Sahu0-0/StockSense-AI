'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { marketSorts, matchesMarket, sortMarket, type MarketRow } from '@/lib/market-filter';
import QuoteTable from '@/components/QuoteTable';

export default function MarketTable({ rows }: { rows: MarketRow[] }) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [cooldown, setCooldown] = useState(false);
    useEffect(() => {
        if (!cooldown) return;
        const timer = setTimeout(() => setCooldown(false), 10000);
        return () => clearTimeout(timer);
    }, [cooldown]);
    const missing = rows.some(row => !row.industry || row.currentPrice === undefined || row.cap === undefined || row.change === undefined || !row.quotedAt);
    const unavailable = rows.every(row => !row.industry && row.cap === undefined && !row.quotedAt);
    const [industry, setIndustry] = useState('');
    const [movement, setMovement] = useState('');
    const [size, setSize] = useState('');
    const [order, setOrder] = useState('');
    const industries = [...new Set(rows.flatMap(row => row.industry ? [row.industry] : []))].sort();
    const selectedIndustry = industries.includes(industry) ? industry : '';
    const visible = sortMarket(rows.filter(row => matchesMarket(row, selectedIndustry, movement, size)), order);
    function filter(label: string, choices: readonly string[], value: string, update: (value: string) => void) {
        return <label className="flex min-w-0 flex-col gap-1 text-sm">{label}
            <select className="field min-h-11 min-w-0 p-2 sm:text-sm"
                value={value} onChange={event => update(event.target.value)}>
                <option value="">{label === 'Sort by' ? 'Default' : 'All'}</option>
                {choices.map(choice => <option key={choice}>{choice}</option>)}
            </select>
        </label>;
    }
    return <section aria-label="Selected US stocks" className="w-full min-w-0 panel">
        {missing && <div className="flex flex-wrap items-center gap-3 px-4 pt-4 text-sm" role="status">
            <span>{unavailable ? 'Market data is temporarily unavailable.' : 'Some market data is unavailable.'}</span>
            <button type="button" className="min-h-11 font-medium text-primary underline disabled:opacity-70"
                disabled={pending || cooldown} onClick={() => {
                    setCooldown(true);
                    startTransition(() => router.refresh());
                }}>{pending ? 'Refreshing…' : cooldown ? 'Retry available shortly' : 'Retry market data'}</button>
        </div>}
        <div className="grid grid-cols-2 items-end gap-3 p-4 sm:grid-cols-4 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
            {filter('Industry', industries, selectedIndustry, setIndustry)}
            {filter('Daily move', ['Up', 'Flat', 'Down'], movement, setMovement)}
            {filter('Market cap', ['Under $100B', '$100B to < $1T', '$1T+'], size, setSize)}
            {filter('Sort by', marketSorts, order, setOrder)}
            <div className="col-span-full flex items-center justify-between gap-4 text-sm lg:col-span-1">
                <span role="status" className="tabular-nums">{visible.length} of {rows.length}</span>
                <button type="button" className="min-h-11 font-medium text-primary hover:underline"
                    disabled={!selectedIndustry && !movement && !size && !order}
                    onClick={() => { setIndustry(''); setMovement(''); setSize(''); setOrder(''); }}>Reset</button>
            </div>
        </div>
        {visible.length ? <QuoteTable name="Selected US stocks" rows={visible} />
            : <p role="status" className="border-t p-6 text-center">No stocks match these filters.</p>}
    </section>;
}
