'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { matchesMarket, type MarketRow } from '@/lib/market-filter';
import { formatChangePercent, formatMarketCapValue, getChangeColorClass } from '@/lib/utils';

export default function MarketTable({ rows }: { rows: MarketRow[] }) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [cooldown, setCooldown] = useState(false);
    useEffect(() => {
        if (!cooldown) return;
        const timer = setTimeout(() => setCooldown(false), 10000);
        return () => clearTimeout(timer);
    }, [cooldown]);
    const missing = rows.some(row => !row.industry || row.cap === undefined || row.change === undefined || !row.quotedAt);
    const unavailable = rows.every(row => !row.industry && row.cap === undefined && !row.quotedAt);
    const [industry, setIndustry] = useState('');
    const [movement, setMovement] = useState('');
    const [size, setSize] = useState('');
    const industries = [...new Set(rows.flatMap(row => row.industry ? [row.industry] : []))].sort();
    const selectedIndustry = industries.includes(industry) ? industry : '';
    const visible = rows.filter(row => matchesMarket(row, selectedIndustry, movement, size));
    function filter(label: string, choices: string[], value: string, update: (value: string) => void) {
        return <label className="flex flex-col gap-1 text-sm">{label}
            <select className="field p-2"
                value={value} onChange={event => update(event.target.value)}>
                <option value="">All</option>
                {choices.map(choice => <option key={choice}>{choice}</option>)}
            </select>
        </label>;
    }
    return <section className="min-w-0 w-full panel p-4 md:p-5">
        <h2 className="text-xl font-semibold text-foreground">Selected US stocks</h2>
        <p className="mt-1 text-sm">Finnhub · {rows.map(row => row.symbol).join(', ')} · USD capitalization</p>
        {missing && <div className="mt-3 flex flex-wrap items-center gap-3 text-sm" role="status">
            <span>{unavailable ? 'Market data is temporarily unavailable.' : 'Some market data is unavailable.'}</span>
            <button type="button" className="text-primary underline disabled:opacity-70"
                disabled={pending || cooldown} onClick={() => {
                    setCooldown(true);
                    startTransition(() => router.refresh());
                }}>{pending ? 'Refreshing…' : cooldown ? 'Retry available shortly' : 'Retry market data'}</button>
        </div>}
        <div className="my-4 flex flex-wrap items-end gap-3">
            {filter('Industry', industries, selectedIndustry, setIndustry)}
            {filter('Daily move', ['Up', 'Flat', 'Down'], movement, setMovement)}
            {filter('Market cap', ['Under $100B', '$100B to < $1T', '$1T+'], size, setSize)}
            <span role="status">{visible.length} of {rows.length}</span>
        </div>
        <div className="overflow-x-auto rounded-md"><table className="w-full whitespace-nowrap text-left text-sm">
            <thead><tr>{['Stock', 'Industry', 'Daily move', 'Market cap', 'Quote time (UTC)'].map(title =>
                <th key={title} className="px-3 py-2 font-medium">{title}</th>)}</tr></thead>
            <tbody>{visible.map(row => <tr key={row.symbol} className="border-t">
                <th className="px-3 py-3"><Link className="text-foreground underline decoration-input underline-offset-4 hover:text-primary" href={'/stocks/' + row.symbol}>{row.symbol}</Link></th>
                <td className="px-3">{row.industry ?? 'Unavailable'}</td>
                <td className={'px-3 ' + getChangeColorClass(row.change)}>{row.change === undefined ? 'Unavailable' : formatChangePercent(row.change)}</td>
                <td className="px-3">{row.cap ? formatMarketCapValue(row.cap) : 'Unavailable'}</td>
                <td className="px-3 text-muted-foreground">{row.quotedAt ? new Date(row.quotedAt * 1000).toISOString().slice(0, 19).replace('T', ' ') + ' UTC' : 'Unavailable'}
                    {row.stale && ' · Stale'}</td>
            </tr>)}</tbody>
        </table></div>
        {!visible.length && <p className="py-4">No stocks match these filters.</p>}
    </section>;
}
