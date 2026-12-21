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
            <select className="rounded-md border border-gray-600 bg-gray-800 p-2 text-white"
                value={value} onChange={event => update(event.target.value)}>
                <option value="">All</option>
                {choices.map(choice => <option key={choice}>{choice}</option>)}
            </select>
        </label>;
    }
    return <section className="min-w-0 w-full rounded-xl border border-gray-600 p-5">
        <h2 className="text-xl font-semibold text-white">Selected US stocks</h2>
        <p className="mt-1 text-sm">Finnhub · {rows.map(row => row.symbol).join(', ')} · USD capitalization</p>
        {missing && <div className="mt-3 flex flex-wrap items-center gap-3 text-sm" role="status">
            <span>{unavailable ? 'Market data is temporarily unavailable.' : 'Some market data is unavailable.'}</span>
            <button type="button" className="text-teal-400 underline disabled:opacity-70"
                disabled={pending || cooldown} onClick={() => {
                    setCooldown(true);
                    startTransition(() => router.refresh());
                }}>{pending ? 'Refreshing…' : cooldown ? 'Retry available shortly' : 'Retry market data'}</button>
        </div>}
        <div className="my-4 flex flex-wrap items-end gap-4">
            {filter('Industry', industries, selectedIndustry, setIndustry)}
            {filter('Daily move', ['Up', 'Flat', 'Down'], movement, setMovement)}
            {filter('Market cap', ['Under $100B', '$100B to < $1T', '$1T+'], size, setSize)}
            <span role="status">{visible.length} of {rows.length}</span>
        </div>
        <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm">
            <thead><tr>{['Stock', 'Industry', 'Daily move', 'Market cap', 'Quote time (UTC)'].map(title =>
                <th key={title} className="py-2 pr-5">{title}</th>)}</tr></thead>
            <tbody>{visible.map(row => <tr key={row.symbol} className="border-t border-gray-700">
                <th className="py-3 pr-5"><Link className="text-white underline" href={'/stocks/' + row.symbol}>{row.symbol}</Link></th>
                <td className="pr-5">{row.industry ?? 'Unavailable'}</td>
                <td className={getChangeColorClass(row.change)}>{row.change === undefined ? 'Unavailable' : formatChangePercent(row.change)}</td>
                <td className="pr-5">{row.cap ? formatMarketCapValue(row.cap) : 'Unavailable'}</td>
                <td>{row.quotedAt ? new Date(row.quotedAt * 1000).toISOString().slice(0, 19).replace('T', ' ') + ' UTC' : 'Unavailable'}
                    {row.stale && ' · Stale'}</td>
            </tr>)}</tbody>
        </table></div>
        {!visible.length && <p className="py-4">No stocks match these filters.</p>}
    </section>;
}
