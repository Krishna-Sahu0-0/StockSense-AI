import { RetryPanel } from '@/components/Recovery';
import Link from 'next/link';
import { ArrowUpRight, Bell, Bookmark, CandlestickChart, ChevronDown, Newspaper } from 'lucide-react';
import NewsList, { NewsJump, PublisherLink } from '@/components/NewsList';
import Header from '@/components/Header';
import GuestPreview from '@/components/GuestPreview';
import { resolveDestination } from '@/lib/auth-destination';
import { publicMarket } from '@/lib/public-market';
import { publicDisplay } from '@/lib/public-market-rights';
import { formatPrice } from '@/lib/utils';
import { Movement, QuoteTime } from '@/components/QuoteTable';

type Company = Awaited<ReturnType<typeof publicMarket>>['companies'][number];

function StockRow({ stock, selected }: { stock: Company; selected: boolean }) {
    const { symbol, company, industry, quote, sourceUrl } = stock;
    const signIn = (intent: 'save' | 'alert') => '/sign-in' + resolveDestination({ intent, symbol }).context;
    return (
        <li className={selected ? 'bg-primary/5' : undefined}>
            <Link href={selected ? '/' : '/?symbol=' + symbol} scroll={false} aria-expanded={selected}
                className="flex min-h-16 items-center gap-2 px-4 py-3 tabular-nums hover:bg-accent focus-visible:-outline-offset-2 sm:px-6">
                <span className="flex min-w-0 flex-1 flex-col wrap-anywhere sm:flex-row sm:items-baseline sm:gap-3">
                    <strong className="w-16 shrink-0">{symbol}</strong>
                    <span className="text-sm text-muted-foreground sm:text-base">{company}</span>
                </span>
                {quote ? <span className="grid max-w-[56%] grid-cols-1 text-right text-sm sm:grid-cols-2 sm:gap-x-4">
                    <strong>{formatPrice(quote.currentPrice, quote.currency)}</strong>
                    <Movement value={quote.changePercent} />
                    <span className="col-span-full"><QuoteTime seconds={quote.quotedAt} stale={quote.stale} /></span>
                </span> : publicDisplay.quotes && <span className="text-xs text-muted-foreground">Quote unavailable</span>}
                <ChevronDown aria-hidden className={selected ? 'size-5 rotate-180 text-primary' : 'size-5 text-muted-foreground'} />
            </Link>
            {selected && (
                <GuestPreview symbol={symbol}>
                    {industry && <p>{industry}</p>}
                    <a className="inline-flex items-center gap-2 font-medium text-primary hover:underline"
                        href={sourceUrl} target="_blank" rel="noopener noreferrer">
                        View {symbol} on Nasdaq <ArrowUpRight aria-hidden className="size-4" />
                    </a>
                    <div className="flex flex-wrap gap-3">
                        <Link className="action inline-flex min-h-11 items-center justify-center gap-2 px-4 hover:bg-primary-hover" href={signIn('save')}>
                            <Bookmark aria-hidden className="size-4" /> Save to watchlist
                        </Link>
                        <Link className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-input px-4 font-medium hover:bg-accent" href={signIn('alert')}>
                            <Bell aria-hidden className="size-4" /> Set alert
                        </Link>
                    </div>
                    <p className="text-muted-foreground">Sign in to continue. You’ll confirm your choice on the stock page.</p>
                </GuestPreview>
            )}
        </li>
    );
}

export default async function GuestMarkets({ symbol, sessionUnavailable }: { symbol?: string; sessionUnavailable: boolean }) {
    const { companies, news, newsSourceUrl } = await publicMarket();
    return (
        <>
            <Header companies={companies.map(({ symbol, company }) => ({ symbol, company }))} />
            <main className="workspace py-6 sm:py-10">
                <div className="flex items-center justify-between gap-4">
                    <h1 className="text-3xl font-semibold">Markets</h1>
                    <NewsJump />
                </div>
                <p className="mb-5 mt-1 text-sm text-muted-foreground">
                    {publicDisplay.quotes ? 'Finnhub · USD · Quote times in UTC · Prices may be delayed'
                        : 'Company directory · Quotes on Nasdaq · Times in UTC'}
                </p>
                {sessionUnavailable && <RetryPanel message="We couldn’t check your session. Showing public markets only." label="Retry session check" />}
                <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                    <section className="panel overflow-hidden" aria-labelledby="stocks">
                        <div className="space-y-2 border-b p-4 sm:p-6">
                            <h2 id="stocks" className="flex items-center gap-3 text-xl font-semibold">
                                <CandlestickChart aria-hidden className="size-5 text-primary" /> US stocks
                            </h2>
                            <p className="text-sm text-muted-foreground">
                                {!publicDisplay.quotes ? 'Live quotes are unavailable here. Select a company for its Nasdaq quote.'
                                    : 'Select a company for details.'}
                            </p>
                        </div>
                        <ul className="divide-y">
                            {companies.map(stock => <StockRow key={stock.symbol} stock={stock} selected={stock.symbol === symbol} />)}
                        </ul>
                    </section>
                    <section id="market-news" tabIndex={-1} className="panel min-w-0 p-4 sm:p-6" aria-labelledby="news-title">
                        <h2 id="news-title" className="flex items-center gap-3 text-xl font-semibold">
                            <Newspaper aria-hidden className="size-5 text-primary" /> Market news
                        </h2>
                        {news.length ? (
                            <NewsList articles={news.map(item => ({
                                headline: item.headline, url: item.url, datetime: item.publishedAt,
                            }))} />
                        ) : <p className="mt-2 text-sm text-muted-foreground">Live headlines are unavailable here.</p>}
                        <PublisherLink href={newsSourceUrl} className="mt-4 border-t pt-4 font-medium text-primary">
                            Read market news on Nasdaq
                        </PublisherLink>
                    </section>
                </div>
            </main>
        </>
    );
}
