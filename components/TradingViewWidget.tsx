'use client';

import { memo, useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, CircleHelp, RefreshCw } from 'lucide-react';
import useTradingViewWidget from '@/hooks/useTradingViewWidget';

interface TradingViewWidgetProps {
    title: string;
    widget: 'market-overview' | 'stock-heatmap' | 'symbol-info' | 'advanced-chart' |
        'technical-analysis' | 'symbol-profile' | 'financials';
    config: Record<string, unknown>;
    height: number;
    stock?: string;
    eager?: boolean;
    theme?: 'dark' | 'light';
}

function TradingViewWidget({ title, widget, config, height, stock, eager, theme }: TradingViewWidgetProps) {
    const router = useRouter();
    const [help, setHelp] = useState(false);
    const helpId = useId();
    const id = typeof config.symbol === 'string' ? config.symbol : '';
    const qualified = /^(NYSE|NASDAQ):[A-Z][A-Z0-9.-]{0,23}$/.test(id) && id.split(':')[1] === stock;
    const unresolved = Boolean(stock && !qualified);
    const scriptUrl = 'https://s3.tradingview.com/external-embedding/embed-widget-' + widget + '.js';
    const settings = { ...config };
    if (theme) {
        settings['theme' in config ? 'theme' : 'colorTheme'] = theme;
        if (theme === 'light') {
            // Let the embed use its own light palette instead of the dark overrides.
            delete settings.backgroundColor;
            delete settings.gridColor;
            delete settings.scaleFontColor;
        }
    }
    const { containerRef, phase, retry } = useTradingViewWidget(unresolved ? '' : scriptUrl, settings, title, eager);
    const failed = phase === 'failed' || unresolved;
    const destination = qualified ? 'symbols/' + id.replace(':', '-') + '/'
        : widget === 'stock-heatmap' ? 'heatmap/stock/' : 'markets/';

    return (
        <section className="w-full min-w-0" aria-label={title}>
            <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">{title}</h2>
                <div className="flex shrink-0 gap-1">
                    <button type="button" aria-label={'Help for ' + title} aria-expanded={help} aria-controls={helpId}
                        className="grid size-11 place-items-center rounded-md hover:bg-accent hover:text-primary"
                        onClick={() => setHelp(value => !value)}>
                        <CircleHelp aria-hidden className="size-5" />
                    </button>
                    <button type="button" aria-label={'Retry ' + title} onClick={unresolved ? () => router.refresh() : retry}
                        className="flex min-h-11 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-primary hover:bg-accent">
                        <RefreshCw aria-hidden className="size-4" />Retry
                    </button>
                </div>
            </div>
            <p id={helpId} hidden={!help} className="mb-3 max-w-prose text-sm leading-6 text-muted-foreground">
                {unresolved ? 'Retry to check the listing again. A verified exchange is required for this panel.'
                    : 'If the panel is blank, shows an error or feels cramped, retry it or open TradingView below. Scroll along the page edges to move past the chart.'}
            </p>
            <div className="relative overflow-hidden rounded-xl bg-card" style={{ height: failed ? undefined : height }}>
                <div ref={containerRef} className="h-full w-full" hidden={failed} />
                {failed ? <p role="status" className="px-4 py-6 text-sm text-muted-foreground">
                    {unresolved ? 'Exchange unconfirmed for ' + stock + '.' : 'TradingView widget unavailable.'}
                </p> : phase !== 'mounted' && <div className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-muted-foreground">
                    {phase === 'waiting' ? 'TradingView' : 'Loading ' + title + '…'}
                </div>}
            </div>
            {!unresolved && <a href={'https://www.tradingview.com/' + destination} target="_blank" rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline">
                {stock ? 'View ' + stock + ' on TradingView' : 'Open on TradingView'}
                <ArrowUpRight aria-hidden className="size-4" />
                <span className="sr-only"> (opens in a new tab)</span>
            </a>}
        </section>
    );
}

export default memo(TradingViewWidget);
