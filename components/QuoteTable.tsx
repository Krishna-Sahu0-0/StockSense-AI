import Link from 'next/link';
import type { ReactNode } from 'react';
import type { MarketRow } from '@/lib/market-filter';
import { formatMarketCapValue, formatPrice, getChangeColorClass } from '@/lib/utils';

function Missing() {
    return <span className="text-muted-foreground" aria-label="Unavailable">—</span>;
}

export function Movement({ value, percent = true }: { value?: number; percent?: boolean }) {
    if (value === undefined) return <Missing />;
    const sign = value > 0 ? '+' : value < 0 ? '−' : '';
    const magnitude = Math.abs(value);
    const digits = magnitude > 0 && magnitude < 0.005 ? magnitude.toPrecision(2) : magnitude.toFixed(2);
    return <span className={getChangeColorClass(value) + ' font-medium'} title={value === 0 ? 'Flat' : undefined}>
        {sign}{digits}{percent && '%'}
    </span>;
}

export function QuoteTime({ seconds, stale }: { seconds?: number; stale: boolean }) {
    if (!seconds) return <span className="text-muted-foreground">Quote unavailable</span>;
    const iso = new Date(seconds * 1000).toISOString();
    const full = iso.slice(0, 19).replace('T', ' ') + ' UTC';
    return <span className="inline-flex flex-wrap items-center justify-end gap-x-2 text-xs text-muted-foreground">
        <time dateTime={iso} title={full} aria-label={full}>{iso.slice(5, 10)} · {iso.slice(11, 16)} UTC</time>
        {stale && <span className="font-medium text-warning">Stale</span>}
    </span>;
}

type QuoteRow = MarketRow & {
    open?: number;
    high?: number;
    low?: number;
    previousClose?: number;
    delta?: number;
};

const groupedColumns = ['Change', 'Open', 'High', 'Low', 'Prev close'];
const marketColumns = ['Industry', 'Market cap'];

function secondary(row: QuoteRow, grouped: boolean): ReactNode[] {
    if (!grouped) return [
        row.industry ?? <Missing key="industry" />,
        row.cap !== undefined ? formatMarketCapValue(row.cap) : <Missing key="cap" />,
    ];
    return [
        <Movement key="delta" value={row.delta} percent={false} />,
        ...[row.open, row.high, row.low, row.previousClose].map(value => value?.toFixed(2) ?? '—'),
    ];
}

export default function QuoteTable({ rows, name, grouped = false }: {
    rows: QuoteRow[];
    name: string;
    grouped?: boolean;
}) {
    const columns = grouped ? groupedColumns : marketColumns;
    return <div className="quote-surface">
        <table aria-label={name} className="w-full text-right text-sm tabular-nums">
            <thead><tr>
                <th scope="col" className="text-left">Stock</th>
                <th scope="col">Last price</th>
                <th scope="col">Daily move</th>
                {columns.map(label => <th scope="col" key={label} className={label === 'Industry' ? 'text-left' : ''}>{label}</th>)}
                <th scope="col">Quote time</th>
            </tr></thead>
            <tbody>{rows.map(row => {
                const values = secondary(row, grouped);
                return <tr key={row.symbol} className="border-t">
                    <th scope="row" className="quote-stock text-left">
                        {grouped ? row.symbol : <Link className="underline decoration-input underline-offset-4 hover:text-primary"
                            href={'/stocks/' + row.symbol}>{row.symbol}</Link>}
                        <span className="block text-xs font-normal text-muted-foreground">{row.company}</span>
                    </th>
                    <td className="quote-price font-semibold">
                        {row.currentPrice !== undefined && row.currency
                            ? formatPrice(row.currentPrice, row.currency) : <Missing />}
                        {grouped && row.currentPrice !== undefined && <span className="block text-xs font-normal text-muted-foreground">{row.currency}</span>}
                        {row.quotedAt && !row.currency && <span className="block text-xs font-normal text-muted-foreground">Currency unavailable</span>}
                    </td>
                    <td className="quote-move"><Movement value={row.change} /></td>
                    {columns.map((label, index) => <td key={label}
                        className={label === 'Industry' ? 'quote-extra text-left' : 'quote-extra'}>{values[index]}</td>)}
                    <td className="quote-time"><QuoteTime seconds={row.quotedAt} stale={row.stale} /></td>
                    <td className="quote-disclosure text-left">
                        <details>
                            <summary className="w-fit cursor-pointer py-3 font-medium text-primary">
                                Details<span className="sr-only"> for {row.symbol}</span>
                            </summary>
                            <dl className="grid gap-2 pb-3">
                                {columns.map((label, index) => <div key={label} className="flex justify-between gap-4">
                                    <dt className="text-muted-foreground">{label}</dt>
                                    <dd className="text-right">{values[index]}</dd>
                                </div>)}
                            </dl>
                        </details>
                    </td>
                </tr>;
            })}</tbody>
        </table>
    </div>;
}
