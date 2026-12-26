'use client';

import React, { memo } from 'react';
import { useRouter } from 'next/navigation';
import useTradingViewWidget from "@/hooks/useTradingViewWidget";
import {cn} from "@/lib/utils";

interface TradingViewWidgetProps {
    title?: string;
    scriptUrl: string;
    config: Record<string, unknown>;
    height?: number;
    className?: string;
    stock?: string;
    fitPanel?: boolean;
}

const TradingViewWidget = ({ title, scriptUrl, config, height = 600, className, stock, fitPanel }: TradingViewWidgetProps) => {
    const router = useRouter();
    const id = typeof config.symbol === 'string' ? config.symbol : '';
    const qualified = /^(NYSE|NASDAQ):[A-Z][A-Z0-9.-]{0,23}$/.test(id) && id.split(':')[1] === stock;
    const unresolved = Boolean(stock && !qualified);
    const { containerRef, failed, retry } = useTradingViewWidget(unresolved ? '' : scriptUrl, config, height);

    return (
        <div className="w-full min-w-0" role="region" aria-label={title}>
            {title && <h3 className="font-semibold text-2xl text-gray-100 mb-5">{title}</h3>}
            <div className={cn(className, fitPanel && 'stock-panel-embed', (failed || unresolved) && 'hidden')}
                style={fitPanel ? { height } : undefined} ref={containerRef} />
            {(failed || unresolved) && <p role="status" className="rounded-lg border border-gray-600 p-4">
                {unresolved ? 'Exchange unconfirmed for ' + stock + '.' : 'TradingView widget unavailable.'}
            </p>}
            {(stock || failed) && <div className="mt-2 flex flex-wrap items-center gap-4 text-sm">
                {qualified && <a href={`https://www.tradingview.com/symbols/${id.replace(':', '-')}/`}
                    target="_blank" rel="noopener noreferrer" className="text-teal-400 underline">
                    View {stock} on TradingView
                </a>}
                <button type="button" className="underline" aria-label={'Retry ' + title}
                    onClick={unresolved ? () => router.refresh() : retry}>Retry</button>
            </div>}
        </div>
    );
}

export default memo(TradingViewWidget);
