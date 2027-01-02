import { ArrowUpRight, Newspaper } from 'lucide-react';
import { useId, type ReactNode } from 'react';

type Story = Pick<MarketNewsArticle, 'headline' | 'url' | 'datetime'> &
    Partial<Pick<MarketNewsArticle, 'source' | 'companySymbols' | 'summary'>>;

export function NewsJump({ target = 'market-news' }: { target?: string }) {
    return <a href={'#' + target} className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary hover:underline">
        <Newspaper aria-hidden className="size-4" />News
    </a>;
}

export function NewsTime({ date }: { date: Date }) {
    const iso = date.toISOString();
    return <time dateTime={iso} className="whitespace-nowrap">{iso.slice(0, 16).replace('T', ' ')} UTC</time>;
}

// Only use original links supplied by the validated news feeds.
export function PublisherLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
    const hint = useId();
    return <>
        <a href={href} target="_blank" rel="noopener noreferrer" aria-describedby={hint}
            className={`group flex items-start gap-3 rounded-sm hover:text-primary focus-visible:text-primary ${className ?? ''}`}>
            <span className="min-w-0 flex-1 wrap-anywhere group-hover:underline group-hover:underline-offset-4">{children}</span>
            <ArrowUpRight aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground group-hover:text-primary" />
        </a>
        <span id={hint} hidden>Opens in a new tab</span>
    </>;
}

export default function NewsList({ articles, summaries = false }: { articles: Story[]; summaries?: boolean }) {
    return <ul className="mt-3 divide-y border-t">
        {articles.map(article => (
            <li key={article.url} className="py-4 last:pb-0">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs leading-5 text-muted-foreground">
                    {article.companySymbols?.length ? <span className="font-semibold text-primary wrap-anywhere">
                        {article.companySymbols.join(' · ')}
                    </span> : null}
                    <span className="font-medium wrap-anywhere">{article.source || new URL(article.url).hostname}</span>
                    <NewsTime date={new Date(article.datetime * 1000)} />
                </div>
                <PublisherLink href={article.url} className="mt-1 text-base leading-6 font-semibold text-foreground">
                    {article.headline}
                </PublisherLink>
                {summaries && article.summary && <p className="mt-2 text-sm leading-6 wrap-anywhere text-muted-foreground">
                    {article.summary}
                </p>}
            </li>
        ))}
    </ul>;
}
